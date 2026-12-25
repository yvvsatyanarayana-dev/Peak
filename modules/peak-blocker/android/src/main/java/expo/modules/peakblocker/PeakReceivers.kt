package expo.modules.peakblocker

import android.app.PendingIntent
import android.app.admin.DeviceAdminReceiver
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.widget.RemoteViews

class PeakDeviceAdmin : DeviceAdminReceiver()

class PeakBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_POWER_CONNECTED -> {
        val rules = PeakRuleEngine.getRulesJson(context)
        if (rules.optBoolean("chargerLockEnabled", false)) {
          PeakRuleEngine.setChargerLockActive(context, true)
          PeakRuleEngine.syncAutoDndIfAllowed(context)
          PeakWidgetProvider.refreshAll(context)
        }
      }
      Intent.ACTION_POWER_DISCONNECTED -> {
        PeakRuleEngine.setChargerLockActive(context, false)
        PeakRuleEngine.syncAutoDndIfAllowed(context)
        PeakWidgetProvider.refreshAll(context)
      }
      Intent.ACTION_BOOT_COMPLETED -> {
        val rules = PeakRuleEngine.getRulesJson(context)
        if (!rules.optBoolean("rebootResume", true)) {
          PeakRuleEngine.setQuickBlockUntil(context, 0L)
        }
        PeakRuleEngine.syncAutoDndIfAllowed(context)
        PeakWidgetProvider.refreshAll(context)
      }
    }
  }
}

class PeakPackageAddedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_PACKAGE_ADDED) {
      // Ignore app updates — only auto-block genuinely newly installed apps
      if (intent.getBooleanExtra(Intent.EXTRA_REPLACING, false)) return
      val pkg = intent.data?.schemeSpecificPart ?: return
      if (pkg == context.packageName) return
      PeakRuleEngine.registerNewAppInstall(context, pkg)
    }
  }
}

class PeakQuickTileService : TileService() {
  override fun onStartListening() {
    super.onStartListening()
    val tile = qsTile ?: return
    val rules = PeakRuleEngine.getRulesJson(this)
    val now = System.currentTimeMillis()
    val lockdown = PeakRuleEngine.isLockdownActiveNow(this)
    val sessionEndMs = rules.optLong("sessionEndMs", 0L)
    val liveSession = rules.optBoolean("sessionActive", false) && sessionEndMs > now
    val quickActive = PeakRuleEngine.isQuickBlockActive(this)
    val curfew = PeakRuleEngine.isNightCurfewActiveNow(this)
    val morningGate = PeakRuleEngine.isMorningGateActiveNow(this)
    val focusMin = rules.optInt("todayFocusMin", 0)

    val anyActive = lockdown || liveSession || quickActive || curfew || morningGate
    tile.state = if (anyActive) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE

    when {
      lockdown -> {
        val lockRemMin = maxOf(1L, (rules.optLong("lockdownUntil", now) - now + 59_999L) / 60_000L)
        tile.label = "Lockdown · ${lockRemMin}m"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          tile.subtitle = "Strict lock active"
        }
      }
      liveSession -> {
        val sessRemMin = maxOf(1L, (sessionEndMs - now + 59_999L) / 60_000L)
        tile.label = "Focus · ${sessRemMin}m"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          tile.subtitle = rules.optString("sessionLabel", "Focus session")
        }
      }
      quickActive -> {
        val remMin = PeakRuleEngine.getQuickBlockRemainingMin(this)
        tile.label = "Peak · ${remMin}m"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          tile.subtitle = if (curfew || morningGate) "Strict shield active" else "Shield active · Tap to unlock"
        }
      }
      curfew -> {
        tile.label = "Bedtime Lock"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          tile.subtitle = "Curfew active"
        }
      }
      morningGate -> {
        tile.label = "Morning Gate"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          tile.subtitle = "Focus to unlock"
        }
      }
      else -> {
        tile.label = "Peak Focus"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          tile.subtitle = "${focusMin}m today"
        }
      }
    }
    tile.updateTile()
  }

  override fun onClick() {
    super.onClick()
    val rules = PeakRuleEngine.getRulesJson(this)
    val now = System.currentTimeMillis()
    val lockdown = PeakRuleEngine.isLockdownActiveNow(this)
    val liveSession = rules.optBoolean("sessionActive", false) && rules.optLong("sessionEndMs", 0L) > now
    val strictBlocked =
      lockdown ||
        liveSession ||
        PeakRuleEngine.isNightCurfewActiveNow(this) ||
        PeakRuleEngine.isMorningGateActiveNow(this)
    val active = PeakRuleEngine.isQuickBlockActive(this)
    if (active) {
      // Never allow Quick Settings tile to bypass Lockdown, Focus Session, Night Curfew, or Morning Gate
      if (!strictBlocked) {
        PeakRuleEngine.setQuickBlockUntil(this, 0L)
      }
    } else {
      // 30-minute instant quick block from Android Quick Settings shade
      PeakRuleEngine.setQuickBlockUntil(this, System.currentTimeMillis() + 30L * 60L * 1000L)
    }
    onStartListening()
    PeakRuleEngine.syncAutoDndIfAllowed(this)
    PeakWidgetProvider.refreshAll(this)
  }
}

class PeakWidgetActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val rules = PeakRuleEngine.getRulesJson(context)
    val now = System.currentTimeMillis()
    val lockdown = PeakRuleEngine.isLockdownActiveNow(context)
    val liveSession = rules.optBoolean("sessionActive", false) && rules.optLong("sessionEndMs", 0L) > now
    val strictBlocked =
      lockdown ||
        liveSession ||
        PeakRuleEngine.isNightCurfewActiveNow(context) ||
        PeakRuleEngine.isMorningGateActiveNow(context)
    when (intent.action) {
      PeakWidgetProvider.ACTION_TOGGLE_LOCK -> {
        val active = PeakRuleEngine.isQuickBlockActive(context)
        if (active) {
          // Refuse unlocking from widget while Lockdown, Focus Session, Night Curfew, or Morning Gate is active
          if (!strictBlocked) {
            PeakRuleEngine.setQuickBlockUntil(context, 0L)
          }
        } else {
          PeakRuleEngine.setQuickBlockUntil(context, System.currentTimeMillis() + 30L * 60L * 1000L)
        }
        PeakRuleEngine.syncAutoDndIfAllowed(context)
        PeakWidgetProvider.refreshAll(context)
      }
      PeakWidgetProvider.ACTION_LOCK_DURATION -> {
        if (!lockdown) {
          val minutes = intent.getIntExtra("minutes", 30).coerceIn(5, 240)
          val until = System.currentTimeMillis() + minutes.toLong() * 60L * 1000L
          val currentRemMs = PeakRuleEngine.getQuickBlockRemainingMin(context).toLong() * 60_000L
          if (until > System.currentTimeMillis() + currentRemMs) {
            PeakRuleEngine.setQuickBlockUntil(context, until)
          }
        }
        PeakRuleEngine.syncAutoDndIfAllowed(context)
        PeakWidgetProvider.refreshAll(context)
      }
    }
  }
}

private fun makeOpenAppPendingIntent(context: Context, requestCode: Int): PendingIntent? {
  val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
  return PendingIntent.getActivity(
    context,
    requestCode,
    launchIntent,
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  )
}

class PeakWidgetProvider : AppWidgetProvider() {
  companion object {
    const val ACTION_TOGGLE_LOCK = "expo.modules.peakblocker.ACTION_TOGGLE_LOCK"
    const val ACTION_LOCK_DURATION = "expo.modules.peakblocker.ACTION_LOCK_DURATION"

    private fun refreshProvider(
      context: Context,
      manager: AppWidgetManager,
      cls: Class<out AppWidgetProvider>,
      provider: AppWidgetProvider
    ) {
      val ids = manager.getAppWidgetIds(ComponentName(context, cls))
      if (ids.isEmpty()) return
      try {
        provider.onUpdate(context, manager, ids)
      } catch (_: Exception) {
        val intent = Intent(context, cls).apply {
          action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        context.sendBroadcast(intent)
      }
    }

    fun buildPreviewViews(context: Context, kind: String): RemoteViews? {
      return try {
        when (kind) {
          "quicklock" -> PeakQuickLockWidgetProvider().buildViews(context)
          "streak" -> PeakStreakWidgetProvider().buildViews(context)
          "stats" -> PeakStatsWidgetProvider().buildViews(context)
          "intent" -> PeakIntentWidgetProvider().buildViews(context)
          else -> PeakWidgetProvider().buildViews(context)
        }
      } catch (_: Exception) {
        null
      }
    }

    fun refreshAll(context: Context) {
      try {
        val manager = AppWidgetManager.getInstance(context)
        refreshProvider(context, manager, PeakWidgetProvider::class.java, PeakWidgetProvider())
        refreshProvider(context, manager, PeakQuickLockWidgetProvider::class.java, PeakQuickLockWidgetProvider())
        refreshProvider(context, manager, PeakStreakWidgetProvider::class.java, PeakStreakWidgetProvider())
        refreshProvider(context, manager, PeakStatsWidgetProvider::class.java, PeakStatsWidgetProvider())
        refreshProvider(context, manager, PeakIntentWidgetProvider::class.java, PeakIntentWidgetProvider())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
          TileService.requestListeningState(
            context,
            ComponentName(context, PeakQuickTileService::class.java)
          )
        }
      } catch (_: Exception) {
        // non-fatal
      }
    }
  }

  fun buildViews(context: Context): RemoteViews {
    val active = PeakRuleEngine.isQuickBlockActive(context)
    val remMin = PeakRuleEngine.getQuickBlockRemainingMin(context)
    val rules = PeakRuleEngine.getRulesJson(context)
    val lockdown = PeakRuleEngine.isLockdownActiveNow(context)
    val focusMin = rules.optInt("todayFocusMin", 0)
    val goalMin = rules.optInt("dailyGoalMinutes", 120).coerceAtLeast(1)
    val streak = rules.optInt("streakDays", 0)
    val blocked = rules.optInt("todayBlockedCount", 0)
    val pct = ((focusMin.toFloat() / goalMin.toFloat()) * 100f).toInt().coerceIn(0, 100)

    val dotRes = when {
      lockdown -> R.drawable.peak_widget_dot_crimson
      active -> R.drawable.peak_widget_dot_emerald
      else -> R.drawable.peak_widget_dot_muted
    }

    val openAppPending = makeOpenAppPendingIntent(context, 0)

    val toggleIntent = Intent(context, PeakWidgetActionReceiver::class.java).apply {
      action = ACTION_TOGGLE_LOCK
      `package` = context.packageName
    }
    val togglePending = PendingIntent.getBroadcast(
      context,
      1,
      toggleIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val views = RemoteViews(context.packageName, R.layout.peak_widget_layout)
    views.setImageViewResource(R.id.widget_dot, dotRes)
    views.setTextViewText(
      R.id.widget_status,
      if (lockdown) "LOCKDOWN ON" else if (active) "SHIELD · ${remMin}M" else "SHIELD STANDBY"
    )
    views.setTextViewText(R.id.widget_meta, "${focusMin}m focus · ${streak}d streak · $blocked blk")
    views.setTextViewText(R.id.widget_goal_pct, "$pct%")
    views.setProgressBar(R.id.widget_progress, 100, pct, false)
    views.setTextViewText(
      R.id.widget_action_btn,
      if (lockdown) "LOCKED" else if (active) "UNLOCK" else "LOCK 30M"
    )
    if (openAppPending != null) {
      views.setOnClickPendingIntent(R.id.widget_root, openAppPending)
    }
    views.setOnClickPendingIntent(R.id.widget_action_btn, togglePending)
    return views
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val views = buildViews(context)
    for (appWidgetId in appWidgetIds) {
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class PeakQuickLockWidgetProvider : AppWidgetProvider() {
  private fun makeLockPending(context: Context, requestCode: Int, minutes: Int): PendingIntent {
    val intent = Intent(context, PeakWidgetActionReceiver::class.java).apply {
      action = PeakWidgetProvider.ACTION_LOCK_DURATION
      `package` = context.packageName
      putExtra("minutes", minutes)
    }
    return PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  fun buildViews(context: Context): RemoteViews {
    val active = PeakRuleEngine.isQuickBlockActive(context)
    val remMin = PeakRuleEngine.getQuickBlockRemainingMin(context)
    val lockdown = PeakRuleEngine.isLockdownActiveNow(context)
    val dotRes = when {
      lockdown -> R.drawable.peak_widget_dot_crimson
      active -> R.drawable.peak_widget_dot_emerald
      else -> R.drawable.peak_widget_dot_muted
    }
    val openAppPending = makeOpenAppPendingIntent(context, 10)
    val p25 = makeLockPending(context, 25, 25)
    val p45 = makeLockPending(context, 45, 45)
    val p90 = makeLockPending(context, 90, 90)

    val views = RemoteViews(context.packageName, R.layout.peak_widget_quicklock)
    views.setImageViewResource(R.id.ql_dot, dotRes)
    views.setTextViewText(
      R.id.ql_status_badge,
      if (lockdown) "LOCKDOWN" else if (active) "LOCKED · ${remMin}M" else "STANDBY"
    )
    views.setTextViewText(
      R.id.ql_footer_text,
      if (lockdown) "Lockdown armed · Bypass protection active"
      else if (active) "Shield armed · ${remMin}m remaining"
      else "Tap a preset to arm shield immediately"
    )
    if (openAppPending != null) {
      views.setOnClickPendingIntent(R.id.ql_widget_root, openAppPending)
    }
    views.setOnClickPendingIntent(R.id.ql_btn_25, p25)
    views.setOnClickPendingIntent(R.id.ql_btn_45, p45)
    views.setOnClickPendingIntent(R.id.ql_btn_90, p90)
    return views
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val views = buildViews(context)
    for (appWidgetId in appWidgetIds) {
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class PeakStreakWidgetProvider : AppWidgetProvider() {
  fun buildViews(context: Context): RemoteViews {
    val rules = PeakRuleEngine.getRulesJson(context)
    val focusMin = rules.optInt("todayFocusMin", 0)
    val goalMin = rules.optInt("dailyGoalMinutes", 120).coerceAtLeast(1)
    val streak = rules.optInt("streakDays", 0)
    val pct = ((focusMin.toFloat() / goalMin.toFloat()) * 100f).toInt().coerceIn(0, 100)
    val openAppPending = makeOpenAppPendingIntent(context, 20)

    val views = RemoteViews(context.packageName, R.layout.peak_widget_streak)
    views.setTextViewText(R.id.streak_pct_badge, "$pct%")
    views.setTextViewText(R.id.streak_value, "${streak}d")
    views.setTextViewText(R.id.streak_goal_text, "$focusMin / ${goalMin}m today")
    views.setProgressBar(R.id.streak_progress, 100, pct, false)
    if (openAppPending != null) {
      views.setOnClickPendingIntent(R.id.streak_widget_root, openAppPending)
    }
    return views
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val views = buildViews(context)
    for (appWidgetId in appWidgetIds) {
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class PeakStatsWidgetProvider : AppWidgetProvider() {
  fun buildViews(context: Context): RemoteViews {
    val rules = PeakRuleEngine.getRulesJson(context)
    val focusMin = rules.optInt("todayFocusMin", 0)
    val goalMin = rules.optInt("dailyGoalMinutes", 120).coerceAtLeast(1)
    val streak = rules.optInt("streakDays", 0)
    val blocked = rules.optInt("todayBlockedCount", 0)
    val pct = ((focusMin.toFloat() / goalMin.toFloat()) * 100f).toInt().coerceIn(0, 100)
    val openAppPending = makeOpenAppPendingIntent(context, 30)

    val views = RemoteViews(context.packageName, R.layout.peak_widget_stats)
    views.setTextViewText(R.id.stats_goal_badge, "$pct% GOAL")
    views.setTextViewText(R.id.stats_focus_val, "${focusMin}m")
    views.setTextViewText(R.id.stats_streak_val, "${streak}d")
    views.setTextViewText(R.id.stats_blocked_val, "$blocked")
    views.setProgressBar(R.id.stats_progress, 100, pct, false)
    if (openAppPending != null) {
      views.setOnClickPendingIntent(R.id.stats_widget_root, openAppPending)
    }
    return views
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val views = buildViews(context)
    for (appWidgetId in appWidgetIds) {
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class PeakIntentWidgetProvider : AppWidgetProvider() {
  fun buildViews(context: Context): RemoteViews {
    val active = PeakRuleEngine.isQuickBlockActive(context)
    val remMin = PeakRuleEngine.getQuickBlockRemainingMin(context)
    val rules = PeakRuleEngine.getRulesJson(context)
    val lockdown = PeakRuleEngine.isLockdownActiveNow(context)
    val rawIntent = rules.optString("dailyIntentText", "").trim()
    val intentText = if (rawIntent.isNotEmpty()) rawIntent else "Stay locked in. Zero distractions."
    val focusMin = rules.optInt("todayFocusMin", 0)
    val blocked = rules.optInt("todayBlockedCount", 0)
    val dotRes = when {
      lockdown -> R.drawable.peak_widget_dot_crimson
      active -> R.drawable.peak_widget_dot_emerald
      else -> R.drawable.peak_widget_dot_muted
    }
    val openAppPending = makeOpenAppPendingIntent(context, 40)

    val views = RemoteViews(context.packageName, R.layout.peak_widget_intent)
    views.setImageViewResource(R.id.intent_dot, dotRes)
    views.setTextViewText(
      R.id.intent_shield_badge,
      if (lockdown) "LOCKDOWN" else if (active) "SHIELD · ${remMin}M" else "STANDBY"
    )
    views.setTextViewText(R.id.intent_text, intentText)
    views.setTextViewText(R.id.intent_meta, "${focusMin}m focus · $blocked blocked · Tap to focus")
    if (openAppPending != null) {
      views.setOnClickPendingIntent(R.id.intent_widget_root, openAppPending)
    }
    return views
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val views = buildViews(context)
    for (appWidgetId in appWidgetIds) {
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}
