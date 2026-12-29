package expo.modules.peakblocker

import android.app.AppOpsManager
import android.app.NotificationManager
import android.app.StatusBarManager
import android.app.admin.DevicePolicyManager
import android.app.usage.UsageStatsManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.ApplicationInfo
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

class PeakBlockerModule : Module() {
  private val ctx: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context unavailable")

  @Volatile private var cachedInstalledAppsJson: String = ""
  @Volatile private var cachedInstalledAppsAtMs: Long = 0L

  override fun definition() = ModuleDefinition {
    Name("PeakBlocker")

    OnActivityEntersForeground {
      PeakNfcReader.enableReaderMode(appContext.currentActivity)
    }

    OnActivityEntersBackground {
      PeakNfcReader.disableReaderMode(appContext.currentActivity)
    }

    OnDestroy {
      try {
        PeakBleRooms.stop()
        PeakSoundSynth.stop()
      } catch (_: Exception) {
      }
    }

    OnNewIntent { intent ->
      PeakNfcReader.captureIntent(intent)
    }

    Function("syncRules") { rulesJson: String ->
      PeakRuleEngine.saveRules(ctx, rulesJson)
      PeakRuleEngine.syncAutoDndIfAllowed(ctx)
      true
    }

    Function("setQuickBlock") { untilMs: Double ->
      PeakRuleEngine.setQuickBlockUntil(ctx, untilMs.toLong())
      PeakRuleEngine.syncAutoDndIfAllowed(ctx)
      true
    }

    Function("getQuickBlockUntil") {
      PeakRuleEngine.getQuickBlockUntil(ctx).toDouble()
    }

    Function("getPermissionStatus") {
      val accessibility = isAccessibilityEnabled()
      val usageStats = hasUsageStatsPermission()
      val overlay = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(ctx) else true
      val notificationListener = isNotificationListenerEnabled()
      val deviceAdmin = isDeviceAdminEnabled()
      val batteryUnrestricted = isIgnoringBatteryOptimizations()
      val dndAccess = isDndAccessGranted()

      mapOf(
        "accessibility" to accessibility,
        "usageStats" to usageStats,
        "overlay" to overlay,
        "notificationListener" to notificationListener,
        "deviceAdmin" to deviceAdmin,
        "batteryUnrestricted" to batteryUnrestricted,
        "dndAccess" to dndAccess
      )
    }

    Function("openPermissionSettings") { type: String ->
      val intent = when (type) {
        "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
        "usageStats" -> Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
        "overlay" -> Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:${ctx.packageName}")
        )
        "notificationListener" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        "battery" -> Intent(
          Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
          Uri.parse("package:${ctx.packageName}")
        )
        "dnd" -> Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
        "deviceAdmin" -> Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
          putExtra(
            DevicePolicyManager.EXTRA_DEVICE_ADMIN,
            ComponentName(ctx, PeakDeviceAdmin::class.java)
          )
          putExtra(
            DevicePolicyManager.EXTRA_ADD_EXPLANATION,
            "Helps prevent accidental uninstall during strict Peak lockdown sessions."
          )
        }
        else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))
      }
      try {
        val activity = appContext.currentActivity
        if (type == "deviceAdmin" && activity != null) {
          activity.startActivity(intent)
        } else {
          intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          ctx.startActivity(intent)
        }
      } catch (_: Exception) {
        // Double fallback so Samsung / Xiaomi / Oppo / Vivo / Realme ROMs never crash on deep links
        try {
          val fallback = Intent(Settings.ACTION_SECURITY_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          ctx.startActivity(fallback)
        } catch (_: Exception) {
          try {
            val rootSettings = Intent(Settings.ACTION_SETTINGS).apply {
              addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(rootSettings)
          } catch (_: Exception) {}
        }
      }
      true
    }

    Function("setDndEnabled") { enabled: Boolean ->
      PeakRuleEngine.setDndEnabled(ctx, enabled)
    }

    Function("isDndActive") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function false
      try {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.currentInterruptionFilter != NotificationManager.INTERRUPTION_FILTER_ALL
      } catch (_: Exception) {
        false
      }
    }

    Function("getForegroundPackage") {
      val cached = PeakRuleEngine.lastForegroundPkg
      if (cached.isNotEmpty()) cached else PeakRuleEngine.queryCurrentForegroundPackage(ctx)
    }

    Function("launchApp") { pkg: String ->
      try {
        val intent = ctx.packageManager.getLaunchIntentForPackage(pkg) ?: return@Function false
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    Function("isBluetoothAudioConnected") { targetName: String ->
      try {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
        val devices = am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS)
        val filter = targetName.trim().lowercase()
        devices.any { dev ->
          val isBt = dev.type == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
            dev.type == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
              dev.type == android.media.AudioDeviceInfo.TYPE_BLE_HEADSET)
          if (!isBt) return@any false
          if (filter.isEmpty()) return@any true
          val product = dev.productName?.toString()?.lowercase() ?: ""
          product.contains(filter)
        }
      } catch (_: Exception) {
        false
      }
    }

    Function("getInstalledApps") {
      val now = System.currentTimeMillis()
      if (cachedInstalledAppsJson.isNotEmpty() && now - cachedInstalledAppsAtMs < 3_000L) {
        return@Function cachedInstalledAppsJson
      }
      val pm = ctx.packageManager
      val selfPkg = ctx.packageName
      val launcherIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val activities = pm.queryIntentActivities(launcherIntent, 0)
      val seen = HashSet<String>(activities.size)
      val resolved = ArrayList<Pair<String, String>>(activities.size)
      for (ri in activities) {
        val pkg = ri.activityInfo?.packageName ?: continue
        if (pkg == selfPkg || !seen.add(pkg)) continue
        val label = try {
          ri.loadLabel(pm)?.toString() ?: pkg
        } catch (_: Exception) {
          pkg
        }
        resolved.add(Pair(pkg, label))
      }
      resolved.sortBy { it.second.lowercase() }
      val arr = JSONArray()
      for ((pkg, label) in resolved) {
        arr.put(
          JSONObject().apply {
            put("packageName", pkg)
            put("name", label)
          }
        )
      }
      val result = arr.toString()
      cachedInstalledAppsJson = result
      cachedInstalledAppsAtMs = now
      result
    }

    Function("getUsageStatsToday") {
      val hasStats = hasUsageStatsPermission()
      val (usageMap, systemLaunchesMap) = if (hasStats) {
        PeakRuleEngine.queryExactTodayUsageAndLaunches(ctx)
      } else {
        Pair(emptyMap(), emptyMap())
      }
      val nativeLaunchesMap = PeakRuleEngine.getAllNativeLaunchesToday(ctx)
      val allPkgs = LinkedHashSet<String>(usageMap.size + nativeLaunchesMap.size + systemLaunchesMap.size).apply {
        addAll(usageMap.keys)
        addAll(nativeLaunchesMap.keys)
        addAll(systemLaunchesMap.keys)
      }
      val arr = JSONArray()
      allPkgs.forEach { pkg ->
        val totalMs = usageMap[pkg] ?: 0L
        val pkgLower = pkg.lowercase()
        val launches = maxOf(nativeLaunchesMap[pkgLower] ?: 0, systemLaunchesMap[pkgLower] ?: 0)
        if (totalMs > 0L || launches > 0) {
          arr.put(
            JSONObject().apply {
              put("packageName", pkg)
              put("totalTimeMs", totalMs)
              put("launchesToday", launches)
            }
          )
        }
      }
      arr.toString()
    }

    Function("drainPendingBlockEvents") {
      PeakRuleEngine.drainBlockEvents(ctx)
    }

    Function("drainPendingVaultNotifications") {
      PeakRuleEngine.drainVaultNotifications(ctx)
    }

    Function("showBlockOverlay") { title: String, reason: String, remainingSec: Double ->
      PeakOverlayManager.show(ctx, "manual_preview", title, reason, remainingSec.toLong())
      true
    }

    Function("hideBlockOverlay") {
      PeakOverlayManager.hide(ctx)
      true
    }

    Function("showStudyPill") { label: String, untilMs: Double, isDark: Boolean, accentPreset: String, totalMs: Double ->
      PeakOverlayManager.showStudyPill(ctx, label, untilMs.toLong(), isDark, accentPreset, totalMs.toLong(), forceShow = true)
      true
    }

    Function("hideStudyPill") {
      PeakOverlayManager.hideStudyPill(ctx)
      true
    }

    Function("getCurrentWifiSsid") {
      try {
        val wm = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as android.net.wifi.WifiManager
        @Suppress("DEPRECATION")
        val raw = wm.connectionInfo?.ssid ?: ""
        val cleaned = raw.trim().removePrefix("\"").removeSuffix("\"")
        if (cleaned == "<unknown ssid>" || cleaned.isBlank()) null else cleaned
      } catch (_: Exception) {
        null
      }
    }

    Function("getNfcStatus") {
      try {
        val adapter = android.nfc.NfcAdapter.getDefaultAdapter(ctx)
        mapOf(
          "supported" to (adapter != null),
          "enabled" to (adapter?.isEnabled == true)
        )
      } catch (_: Exception) {
        mapOf("supported" to false, "enabled" to false)
      }
    }

    Function("playFocusSound") { preset: String ->
      PeakSoundSynth.play(preset)
      true
    }

    Function("playAudioFile") { uri: String, loop: Boolean ->
      val ctx = appContext.reactContext ?: return@Function false
      PeakSoundSynth.playFileUri(ctx, uri, loop)
    }

    Function("stopFocusSound") {
      PeakSoundSynth.stop()
      true
    }

    Function("setFocusSoundVolume") { volume: Double ->
      PeakSoundSynth.setVolume(volume.toFloat())
      true
    }

    // ---------- Section 6 Native Features ----------
    Function("drainPendingScrollEvents") {
      PeakRuleEngine.drainScrollCount(ctx)
    }

    Function("syncMountainProgress") { progress: Double ->
      PeakRuleEngine.setMountainProgress(ctx, progress.toFloat())
      true
    }

    Function("openLiveWallpaperPicker") {
      try {
        val intent = Intent(android.app.WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER).apply {
          putExtra(
            android.app.WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT,
            ComponentName(ctx, PeakWallpaperService::class.java)
          )
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        ctx.startActivity(intent)
        true
      } catch (_: Exception) {
        try {
          val fallback = Intent(android.app.WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          ctx.startActivity(fallback)
          true
        } catch (_: Exception) {
          false
        }
      }
    }

    Function("readLastNfcTag") {
      PeakNfcReader.readTagId(appContext.currentActivity?.intent)
    }

    Function("startBleFocusRoom") { roomCode: String, focusing: Boolean, remainingMin: Int, strict: Boolean ->
      PeakBleRooms.start(ctx, roomCode, focusing, remainingMin, strict)
    }

    Function("stopBleFocusRoom") {
      PeakBleRooms.stop()
      true
    }

    Function("getNearbyFocusPeers") {
      PeakBleRooms.getPeersJson()
    }

    Function("getCognitiveTwinState") {
      PeakRuleEngine.getCognitiveTwinJson()
    }

    Function("requestAddQuickTile") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        try {
          val sbm = ctx.getSystemService(StatusBarManager::class.java)
          if (sbm != null) {
            val comp = ComponentName(ctx, PeakQuickTileService::class.java)
            val icon = Icon.createWithResource(ctx, R.drawable.peak_qs_tile_icon)
            sbm.requestAddTileService(
              comp,
              "Peak",
              icon,
              ctx.mainExecutor
            ) {}
            return@Function "requested"
          }
        } catch (_: Exception) {
          return@Function "error"
        }
      }
      "manual"
    }

    Function("requestPinWidget") { kind: String ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        try {
          val awm = AppWidgetManager.getInstance(ctx)
          if (awm != null && awm.isRequestPinAppWidgetSupported) {
            val providerClass = when (kind) {
              "quicklock" -> PeakQuickLockWidgetProvider::class.java
              "streak" -> PeakStreakWidgetProvider::class.java
              "stats" -> PeakStatsWidgetProvider::class.java
              "intent" -> PeakIntentWidgetProvider::class.java
              else -> PeakWidgetProvider::class.java
            }
            val comp = ComponentName(ctx, providerClass)
            val extras = Bundle().apply {
              PeakWidgetProvider.buildPreviewViews(ctx, kind)?.let {
                putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, it)
              }
            }
            return@Function awm.requestPinAppWidget(comp, extras, null)
          }
        } catch (_: Exception) {
          return@Function false
        }
      }
      false
    }

    Function("setZenOrientation") { mode: String ->
      val activity = appContext.currentActivity ?: return@Function false
      val target = when (mode) {
        "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        "sensor" -> ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
        else -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
      }
      activity.runOnUiThread {
        activity.requestedOrientation = target
      }
      true
    }
  }

  private fun isAccessibilityEnabled(): Boolean {
    return try {
      val mine = ComponentName(ctx, PeakAccessibilityService::class.java)
      val enabled = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: ""
      enabled.split(':').any { entry ->
        ComponentName.unflattenFromString(entry) == mine
      }
    } catch (_: Exception) {
      false
    }
  }

  private fun hasUsageStatsPermission(): Boolean {
    val appOps = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun isNotificationListenerEnabled(): Boolean {
    val flat = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
    return flat?.contains(ctx.packageName) == true
  }

  private fun isDeviceAdminEnabled(): Boolean {
    val dpm = ctx.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
    return dpm.isAdminActive(ComponentName(ctx, PeakDeviceAdmin::class.java))
  }

  private fun isIgnoringBatteryOptimizations(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
      pm.isIgnoringBatteryOptimizations(ctx.packageName)
    } else {
      true
    }
  }

  private fun isDndAccessGranted(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.isNotificationPolicyAccessGranted
    } else {
      true
    }
  }
}
