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
    val rules = FocusLockRuleEngine.getRulesJson(this)
    val focusMin = rules.optInt("todayFocusMin", 0)
    tile.state = if (active) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
    tile.label = if (active) "Peak LOCKED" else "Peak Focus"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      tile.subtitle = if (active) "Tap to unlock" else "${focusMin}m today"
    }
    tile.updateTile()
  }

  override fun onClick() {
    super.onClick()
    val rules = FocusLockRuleEngine.getRulesJson(this)
    val lockdown = rules.optBoolean("lockdownActive", false)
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
    if (intent.action != FocusLockWidgetProvider.ACTION_TOGGLE_LOCK) return
    val rules = FocusLockRuleEngine.getRulesJson(context)
    val lockdown = rules.optBoolean("lockdownActive", false)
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
}

class FocusLockWidgetProvider : AppWidgetProvider() {
  companion object {
    const val ACTION_TOGGLE_LOCK = "expo.modules.focuslockblocker.ACTION_TOGGLE_LOCK"

    fun refreshAll(context: Context) {
      try {
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager.getAppWidgetIds(ComponentName(context, FocusLockWidgetProvider::class.java))
        if (ids.isEmpty()) return
        val intent = Intent(context, FocusLockWidgetProvider::class.java).apply {
          action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        context.sendBroadcast(intent)
      } catch (_: Exception) {
        // non-fatal
      }
    }
  }

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val active = FocusLockRuleEngine.isQuickBlockActive(context)
    val rules = FocusLockRuleEngine.getRulesJson(context)
    val lockdown = rules.optBoolean("lockdownActive", false)
    val focusMin = rules.optInt("todayFocusMin", 0)
    val streak = rules.optInt("streakDays", 0)

    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val openAppPending = if (launchIntent != null) {
      PendingIntent.getActivity(
        context,
        0,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    } else null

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
      views.setTextViewText(
        R.id.widget_status,
        if (lockdown) "LOCKDOWN ON" else if (active) "SHIELD ACTIVE" else "SHIELD STANDBY"
      )
      views.setTextViewText(R.id.widget_meta, "${focusMin}m focus · ${streak}d streak")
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
