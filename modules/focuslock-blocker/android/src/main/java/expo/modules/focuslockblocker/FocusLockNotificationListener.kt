package expo.modules.focuslockblocker

import android.app.Notification
import android.content.pm.PackageManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class FocusLockNotificationListener : NotificationListenerService() {
  private val appLabelCache = HashMap<String, String>()

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null || sbn.isOngoing) return
    val pkg = sbn.packageName ?: return
    if (pkg == packageName) return
    if (!FocusLockRuleEngine.isPackageBlockedForNotifications(this, pkg)) return

    val extras = sbn.notification.extras
    val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
    val body = extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
    if (title.isBlank() && body.isBlank()) return

    val appName = appLabelCache[pkg] ?: try {
      val info = packageManager.getApplicationInfo(pkg, 0)
      packageManager.getApplicationLabel(info).toString().also { appLabelCache[pkg] = it }
    } catch (_: PackageManager.NameNotFoundException) {
      pkg.substringAfterLast('.')
    }

    FocusLockRuleEngine.enqueueVaultNotification(this, pkg, appName, title, body)
    try {
      cancelNotification(sbn.key)
    } catch (_: Exception) {
    }
  }
}
