package expo.modules.focuslockblocker

import android.app.AppOpsManager
import android.app.NotificationManager
import android.app.StatusBarManager
import android.app.admin.DevicePolicyManager
import android.app.usage.UsageStatsManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

class FocusLockBlockerModule : Module() {
  private val ctx: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context unavailable")

  override fun definition() = ModuleDefinition {
    Name("FocusLockBlocker")

    Function("syncRules") { rulesJson: String ->
      FocusLockRuleEngine.saveRules(ctx, rulesJson)
      true
    }

    Function("setQuickBlock") { untilMs: Double ->
      FocusLockRuleEngine.setQuickBlockUntil(ctx, untilMs.toLong())
      true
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
        "battery" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        "dnd" -> Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
        "deviceAdmin" -> Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
          putExtra(
            DevicePolicyManager.EXTRA_DEVICE_ADMIN,
            ComponentName(ctx, FocusLockDeviceAdmin::class.java)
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
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function false
      try {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (!nm.isNotificationPolicyAccessGranted) return@Function false
        val prefs = ctx.getSharedPreferences("focuslock_engine_prefs", Context.MODE_PRIVATE)
        if (enabled) {
          if (!prefs.contains("dnd_prev_filter")) {
            prefs.edit().putInt("dnd_prev_filter", nm.currentInterruptionFilter).apply()
          }
          // PRIORITY keeps alarms and emergency/starred callers ringing safely
          nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        } else {
          val prev = prefs.getInt("dnd_prev_filter", NotificationManager.INTERRUPTION_FILTER_ALL)
          nm.setInterruptionFilter(prev)
          prefs.edit().remove("dnd_prev_filter").apply()
        }
        true
      } catch (_: Exception) {
        false
      }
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
      FocusLockRuleEngine.lastForegroundPkg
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
      val pm = ctx.packageManager
      val apps = pm.getInstalledApplications(0)
      val arr = JSONArray()
      apps.filter { (it.flags and ApplicationInfo.FLAG_SYSTEM) == 0 && it.packageName != ctx.packageName }
        .sortedBy { pm.getApplicationLabel(it).toString().lowercase() }
        .forEach { info ->
          arr.put(
            JSONObject().apply {
              put("packageName", info.packageName)
              put("name", pm.getApplicationLabel(info).toString())
            }
          )
        }
      arr.toString()
    }

    Function("getUsageStatsToday") {
      if (!hasUsageStatsPermission()) return@Function "[]"
      val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val usageMap = FocusLockRuleEngine.queryExactTodayUsageMs(ctx)
      val arr = JSONArray()
      usageMap.forEach { (pkg, totalMs) ->
        if (totalMs > 0L) {
          arr.put(
            JSONObject().apply {
              put("packageName", pkg)
              put("totalTimeMs", totalMs)
            }
          )
        }
      }
      arr.toString()
    }

    Function("drainPendingBlockEvents") {
      FocusLockRuleEngine.drainBlockEvents(ctx)
    }

    Function("drainPendingVaultNotifications") {
      FocusLockRuleEngine.drainVaultNotifications(ctx)
    }

    Function("showBlockOverlay") { title: String, reason: String, remainingSec: Double ->
      FocusLockOverlayManager.show(ctx, "manual_preview", title, reason, remainingSec.toLong())
      true
    }

    Function("hideBlockOverlay") {
      FocusLockOverlayManager.hide(ctx)
      true
    }

    Function("showStudyPill") { label: String, untilMs: Double, isDark: Boolean, accentPreset: String, totalMs: Double ->
      FocusLockOverlayManager.showStudyPill(ctx, label, untilMs.toLong(), isDark, accentPreset, totalMs.toLong())
      true
    }

    Function("hideStudyPill") {
      FocusLockOverlayManager.hideStudyPill(ctx)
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
      FocusLockSoundSynth.play(preset)
      true
    }

    Function("playAudioFile") { uri: String, loop: Boolean ->
      val ctx = appContext.reactContext ?: return@Function false
      FocusLockSoundSynth.playFileUri(ctx, uri, loop)
    }

    Function("stopFocusSound") {
      FocusLockSoundSynth.stop()
      true
    }

    Function("setFocusSoundVolume") { volume: Double ->
      FocusLockSoundSynth.setVolume(volume.toFloat())
      true
    }

    // ---------- Section 6 Native Features ----------
    Function("drainPendingScrollEvents") {
      FocusLockRuleEngine.drainScrollCount(ctx)
    }

    Function("syncMountainProgress") { progress: Double ->
      FocusLockRuleEngine.setMountainProgress(ctx, progress.toFloat())
      true
    }

    Function("openLiveWallpaperPicker") {
      try {
        val intent = Intent(android.app.WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER).apply {
          putExtra(
            android.app.WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT,
            ComponentName(ctx, FocusLockWallpaperService::class.java)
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
      FocusLockNfcReader.readTagId(appContext.currentActivity?.intent)
    }

    Function("startBleFocusRoom") { roomCode: String, focusing: Boolean, remainingMin: Int, strict: Boolean ->
      FocusLockBleRooms.start(ctx, roomCode, focusing, remainingMin, strict)
    }

    Function("stopBleFocusRoom") {
      FocusLockBleRooms.stop()
      true
    }

    Function("getNearbyFocusPeers") {
      FocusLockBleRooms.getPeersJson()
    }

    Function("getCognitiveTwinState") {
      FocusLockRuleEngine.getCognitiveTwinJson()
    }

    Function("requestAddQuickTile") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        try {
          val sbm = ctx.getSystemService(StatusBarManager::class.java)
          if (sbm != null) {
            val comp = ComponentName(ctx, FocusLockQuickTileService::class.java)
            val icon = Icon.createWithResource(ctx, ctx.applicationInfo.icon)
            sbm.requestAddTileService(
              comp,
              "Peak Focus",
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
              "quicklock" -> FocusLockQuickLockWidgetProvider::class.java
              "streak" -> FocusLockStreakWidgetProvider::class.java
              "stats" -> FocusLockStatsWidgetProvider::class.java
              "intent" -> FocusLockIntentWidgetProvider::class.java
              else -> FocusLockWidgetProvider::class.java
            }
            val comp = ComponentName(ctx, providerClass)
            return@Function awm.requestPinAppWidget(comp, null, null)
          }
        } catch (_: Exception) {
          return@Function false
        }
      }
      false
    }
  }

  private fun isAccessibilityEnabled(): Boolean {
    return try {
      val mine = ComponentName(ctx, FocusLockAccessibilityService::class.java)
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
    return dpm.isAdminActive(ComponentName(ctx, FocusLockDeviceAdmin::class.java))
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
