package expo.modules.focuslockblocker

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

class FocusLockDeviceAdmin : DeviceAdminReceiver()

class FocusLockBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_POWER_CONNECTED -> {
        val rules = FocusLockRuleEngine.getRulesJson(context)
        if (rules.optBoolean("chargerLockEnabled", false)) {
          FocusLockRuleEngine.setChargerLockActive(context, true)
        }
      }
      Intent.ACTION_POWER_DISCONNECTED -> {
        FocusLockRuleEngine.setChargerLockActive(context, false)
      }
      Intent.ACTION_BOOT_COMPLETED -> {
        val rules = FocusLockRuleEngine.getRulesJson(context)
        if (!rules.optBoolean("rebootResume", true)) {
          FocusLockRuleEngine.setQuickBlockUntil(context, 0L)
        }
        FocusLockWidgetProvider.refreshAll(context)
      }
    }
  }
}

class FocusLockPackageAddedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_PACKAGE_ADDED) {
      // Ignore app updates — only auto-block genuinely newly installed apps
      if (intent.getBooleanExtra(Intent.EXTRA_REPLACING, false)) return
      val pkg = intent.data?.schemeSpecificPart ?: return
      if (pkg == context.packageName) return
      FocusLockRuleEngine.registerNewAppInstall(context, pkg)
    }
  }
}

class FocusLockQuickTileService : TileService() {
  override fun onStartListening() {
    super.onStartListening()
    val tile = qsTile ?: return
    val active = FocusLockRuleEngine.isQuickBlockActive(this)
    val remMin = FocusLockRuleEngine.getQuickBlockRemainingMin(this)
    val rules = FocusLockRuleEngine.getRulesJson(this)
    val focusMin = rules.optInt("todayFocusMin", 0)
    tile.state = if (active) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
    tile.label = if (active) "Peak · ${remMin}m" else "Peak Focus"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      tile.subtitle = if (active) "Shield active · Tap to unlock" else "${focusMin}m today"
    }
    tile.updateTile()
  }

  override fun onClick() {
    super.onClick()
    val rules = FocusLockRuleEngine.getRulesJson(this)
    val lockdown = FocusLockRuleEngine.isLockdownActiveNow(this)
    val active = FocusLockRuleEngine.isQuickBlockActive(this)
    if (active) {
      // Never allow Quick Settings tile to bypass active Lockdown
      if (!lockdown) {
        FocusLockRuleEngine.setQuickBlockUntil(this, 0L)
      }
    } else {
      // 30-minute instant quick block from Android Quick Settings shade
      FocusLockRuleEngine.setQuickBlockUntil(this, System.currentTimeMillis() + 30L * 60L * 1000L)
    }
    onStartListening()
    FocusLockWidgetProvider.refreshAll(this)
  }
}

class FocusLockWidgetActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val rules = FocusLockRuleEngine.getRulesJson(context)
    val lockdown = FocusLockRuleEngine.isLockdownActiveNow(context)
    when (intent.action) {
      FocusLockWidgetProvider.ACTION_TOGGLE_LOCK -> {
        val active = FocusLockRuleEngine.isQuickBlockActive(context)
        if (active) {
          // Refuse unlocking from widget while Lockdown is active
          if (!lockdown) {
            FocusLockRuleEngine.setQuickBlockUntil(context, 0L)
          }
        } else {
          FocusLockRuleEngine.setQuickBlockUntil(context, System.currentTimeMillis() + 30L * 60L * 1000L)
        }
        FocusLockWidgetProvider.refreshAll(context)
      }
      FocusLockWidgetProvider.ACTION_LOCK_DURATION -> {
        val minutes = intent.getIntExtra("minutes", 30).coerceIn(5, 240)
        val until = System.currentTimeMillis() + minutes.toLong() * 60L * 1000L
        FocusLockRuleEngine.setQuickBlockUntil(context, until)
        FocusLockWidgetProvider.refreshAll(context)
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

class FocusLockWidgetProvider : AppWidgetProvider() {
  companion object {
    const val ACTION_TOGGLE_LOCK = "expo.modules.focuslockblocker.ACTION_TOGGLE_LOCK"
    const val ACTION_LOCK_DURATION = "expo.modules.focuslockblocker.ACTION_LOCK_DURATION"

    private fun refreshProvider(context: Context, manager: AppWidgetManager, cls: Class<*>) {
      val ids = manager.getAppWidgetIds(ComponentName(context, cls))
      if (ids.isEmpty()) return
      val intent = Intent(context, cls).apply {
        action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
      }
      context.sendBroadcast(intent)
    }

    fun refreshAll(context: Context) {
      try {
        val manager = AppWidgetManager.getInstance(context)
        refreshProvider(context, manager, FocusLockWidgetProvider::class.java)
        refreshProvider(context, manager, FocusLockQuickLockWidgetProvider::class.java)
        refreshProvider(context, manager, FocusLockStreakWidgetProvider::class.java)
        refreshProvider(context, manager, FocusLockStatsWidgetProvider::class.java)
        refreshProvider(context, manager, FocusLockIntentWidgetProvider::class.java)
      } catch (_: Exception) {
        // non-fatal
      }
    }
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val active = FocusLockRuleEngine.isQuickBlockActive(context)
    val remMin = FocusLockRuleEngine.getQuickBlockRemainingMin(context)
    val rules = FocusLockRuleEngine.getRulesJson(context)
    val lockdown = FocusLockRuleEngine.isLockdownActiveNow(context)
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

    val toggleIntent = Intent(context, FocusLockWidgetActionReceiver::class.java).apply {
      action = ACTION_TOGGLE_LOCK
      `package` = context.packageName
    }
    val togglePending = PendingIntent.getBroadcast(
      context,
      1,
      toggleIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    for (appWidgetId in appWidgetIds) {
      val views = RemoteViews(context.packageName, R.layout.focuslock_widget_layout)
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
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class FocusLockQuickLockWidgetProvider : AppWidgetProvider() {
  private fun makeLockPending(context: Context, requestCode: Int, minutes: Int): PendingIntent {
    val intent = Intent(context, FocusLockWidgetActionReceiver::class.java).apply {
      action = FocusLockWidgetProvider.ACTION_LOCK_DURATION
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

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val active = FocusLockRuleEngine.isQuickBlockActive(context)
    val remMin = FocusLockRuleEngine.getQuickBlockRemainingMin(context)
    val lockdown = FocusLockRuleEngine.isLockdownActiveNow(context)
    val dotRes = when {
      lockdown -> R.drawable.peak_widget_dot_crimson
      active -> R.drawable.peak_widget_dot_emerald
      else -> R.drawable.peak_widget_dot_muted
    }
    val openAppPending = makeOpenAppPendingIntent(context, 10)
    val p25 = makeLockPending(context, 25, 25)
    val p45 = makeLockPending(context, 45, 45)
    val p90 = makeLockPending(context, 90, 90)

    for (appWidgetId in appWidgetIds) {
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
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class FocusLockStreakWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val rules = FocusLockRuleEngine.getRulesJson(context)
    val focusMin = rules.optInt("todayFocusMin", 0)
    val goalMin = rules.optInt("dailyGoalMinutes", 120).coerceAtLeast(1)
    val streak = rules.optInt("streakDays", 0)
    val pct = ((focusMin.toFloat() / goalMin.toFloat()) * 100f).toInt().coerceIn(0, 100)
    val openAppPending = makeOpenAppPendingIntent(context, 20)

    for (appWidgetId in appWidgetIds) {
      val views = RemoteViews(context.packageName, R.layout.peak_widget_streak)
      views.setTextViewText(R.id.streak_pct_badge, "$pct%")
      views.setTextViewText(R.id.streak_value, "${streak}d")
      views.setTextViewText(R.id.streak_goal_text, "$focusMin / ${goalMin}m today")
      views.setProgressBar(R.id.streak_progress, 100, pct, false)
      if (openAppPending != null) {
        views.setOnClickPendingIntent(R.id.streak_widget_root, openAppPending)
      }
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class FocusLockStatsWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val rules = FocusLockRuleEngine.getRulesJson(context)
    val focusMin = rules.optInt("todayFocusMin", 0)
    val goalMin = rules.optInt("dailyGoalMinutes", 120).coerceAtLeast(1)
    val streak = rules.optInt("streakDays", 0)
    val blocked = rules.optInt("todayBlockedCount", 0)
    val pct = ((focusMin.toFloat() / goalMin.toFloat()) * 100f).toInt().coerceIn(0, 100)
    val openAppPending = makeOpenAppPendingIntent(context, 30)

    for (appWidgetId in appWidgetIds) {
      val views = RemoteViews(context.packageName, R.layout.peak_widget_stats)
      views.setTextViewText(R.id.stats_goal_badge, "$pct% GOAL")
      views.setTextViewText(R.id.stats_focus_val, "${focusMin}m")
      views.setTextViewText(R.id.stats_streak_val, "${streak}d")
      views.setTextViewText(R.id.stats_blocked_val, "$blocked")
      views.setProgressBar(R.id.stats_progress, 100, pct, false)
      if (openAppPending != null) {
        views.setOnClickPendingIntent(R.id.stats_widget_root, openAppPending)
      }
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

class FocusLockIntentWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val active = FocusLockRuleEngine.isQuickBlockActive(context)
    val remMin = FocusLockRuleEngine.getQuickBlockRemainingMin(context)
    val rules = FocusLockRuleEngine.getRulesJson(context)
    val lockdown = FocusLockRuleEngine.isLockdownActiveNow(context)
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

    for (appWidgetId in appWidgetIds) {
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
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}
