package expo.modules.focuslockblocker

import android.accessibilityservice.AccessibilityService
import android.os.PowerManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class FocusLockAccessibilityService : AccessibilityService() {

  private var lastEventTime = 0L
  private var lastSwipeTime = 0L
  private var lastSwipeResetDay = 0L
  private var lastBlockedPkg: String? = null
  private val swipeCounts = mutableMapOf<String, Int>()
  private val powerManager: PowerManager? by lazy { getSystemService(PowerManager::class.java) }

  private val browsers = setOf(
    "com.android.chrome",
    "org.mozilla.firefox",
    "com.brave.browser",
    "com.microsoft.emmx",
    "com.opera.browser",
    "com.sec.android.app.sbrowser",
    "com.duckduckgo.mobile.android",
    "com.mi.globalbrowser",
    "com.vivo.browser"
  )

  private val reelsKeywords = listOf("reels", "shorts", "clips_viewer", "reel_viewer", "short_video")
  private val exploreKeywords = listOf("explore", "search_feed", "discover_feed", "for you")

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    // Battery Saver: ignore events completely while the screen is off
    if (powerManager?.isInteractive == false) return

    val pkg = event.packageName?.toString()
      ?: try { rootInActiveWindow?.packageName?.toString() } catch (_: Exception) { null }
      ?: return
    val now = System.currentTimeMillis()
    if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
        event.eventType != AccessibilityEvent.TYPE_VIEW_SCROLLED &&
        now - lastEventTime < 300L) return
    lastEventTime = now

    if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED && pkg != "com.android.systemui") {
      FocusLockRuleEngine.lastForegroundPkg = pkg
    }

    // Prevent overlay flicker loop:
    // 1) When our own overlay (LinearLayout) appears, Android fires events with pkg == packageName.
    //    Only hide the overlay if the user genuinely switched into Peak's MainActivity.
    if (pkg == packageName) {
      val cls = event.className?.toString() ?: ""
      val openedMainApp =
        event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
          cls.contains("Activity", ignoreCase = true)
      if (openedMainApp) {
        lastBlockedPkg = null
        FocusLockOverlayManager.hide(this)
        FocusLockOverlayManager.hideTempCountdown(this)
        FocusLockOverlayManager.setDimVeil(this, 0f)
      }
      return
    }

    // 2) Ignore ambient SystemUI updates (clock, battery, signal bar, gesture pill) while an overlay
    //    is already showing — otherwise Samsung/Android status bar updates flicker the overlay off/on.
    if (pkg == "com.android.systemui") {
      if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
        val cls = event.className?.toString()?.lowercase() ?: ""
        val userLeftApp =
          cls.contains("recents") ||
            cls.contains("shade") ||
            cls.contains("quicksettings") ||
            cls.contains("volume")
        if (userLeftApp && !FocusLockOverlayManager.isJustShown()) {
          lastBlockedPkg = null
          FocusLockOverlayManager.hide(this)
          FocusLockOverlayManager.setDimVeil(this, 0f)
        }
      }
      return
    }

    // 3) For launchers / dialer / keyboards / emergency apps:
    //    Only dismiss on real window switch (TYPE_WINDOW_STATE_CHANGED) to avoid IME/input flicker.
    if (FocusLockRuleEngine.isSafePackage(pkg)) {
      if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
          !FocusLockOverlayManager.isJustShown()) {
        // Don't let an overlaid keyboard event hide the blocker on top of Instagram
        val isKeyboard = pkg.lowercase().let {
          it.contains("inputmethod") || it.contains("honeyboard") || it.contains("gboard")
        }
        if (!isKeyboard) {
          lastBlockedPkg = null
          FocusLockOverlayManager.hide(this)
          FocusLockOverlayManager.setDimVeil(this, 0f)
        }
      }
      return
    }

    // Respect brief grace window after user taps "Go Back" so closing animations never re-lock
    if (FocusLockOverlayManager.isInCooldown()) return

    // 0. Settings Guard during strict lockdown
    if (FocusLockRuleEngine.isSettingsGuardBlocked(this, pkg)) {
      performGlobalAction(GLOBAL_ACTION_HOME)
      return
    }

    // Daily reset for scroll swipe counters
    val todayDay = now / 86_400_000L
    if (todayDay != lastSwipeResetDay) {
      swipeCounts.clear()
      lastSwipeResetDay = todayDay
    }

    // Track scroll swipes for Scroll Budget, Fading Screen & Scroll Altitude
    if (event.eventType == AccessibilityEvent.TYPE_VIEW_SCROLLED && now - lastSwipeTime > 700L) {
      lastSwipeTime = now
      val nextSwipes = (swipeCounts[pkg] ?: 0) + 1
      swipeCounts[pkg] = nextSwipes
      FocusLockRuleEngine.incrementScrollCount(this)

      val rules = FocusLockRuleEngine.getRulesJson(this).optJSONArray("blockedItems")
      if (rules != null) {
        for (i in 0 until rules.length()) {
          val item = rules.optJSONObject(i) ?: continue
          if (item.optString("identifier") != pkg) continue
          val budget = item.optInt("swipeBudget", 0)
          if (budget > 0) {
            if (nextSwipes >= budget) {
              val scrollEval = RuleEvaluation(true, "Scroll budget ($budget swipes) reached", item.optString("id"), item.optString("name", pkg), "app", 300L)
              FocusLockRuleEngine.enqueueBlockEvent(this, scrollEval)
              FocusLockOverlayManager.setDimVeil(this, 0f)
              FocusLockOverlayManager.show(this, pkg, "${scrollEval.itemName} Paused", scrollEval.reason, 300L)
              return
            }
            val ratio = nextSwipes.toFloat() / budget
            if (ratio > 0.5f) {
              FocusLockOverlayManager.setDimVeil(this, minOf(0.7f, (ratio - 0.5f) * 1.4f))
            } else {
              FocusLockOverlayManager.setDimVeil(this, 0f)
            }
          }
        }
      }
    }

    // 1. Whole-app check (plus split-screen multi-window scan when splitScreenBlock is ON)
    val eval = FocusLockRuleEngine.evaluateApp(this, pkg)
    if (eval.blocked) {
      FocusLockOverlayManager.hideTempCountdown(this)
      if (lastBlockedPkg != pkg) {
        FocusLockRuleEngine.enqueueBlockEvent(this, eval)
        lastBlockedPkg = pkg
      }
      FocusLockOverlayManager.show(this, pkg, "${eval.itemName} is Blocked", eval.reason, eval.remainingSec)
      return
    }

    val rulesObj = FocusLockRuleEngine.getRulesJson(this)
    if (rulesObj.optBoolean("splitScreenBlock", false)) {
      val allWindows = try { windows } catch (_: Exception) { null }
      if (!allWindows.isNullOrEmpty() && allWindows.size > 1) {
        for (win in allWindows) {
          val wPkg = try { win.root?.packageName?.toString() } catch (_: Exception) { null } ?: continue
          if (wPkg == pkg || wPkg == packageName || wPkg == "com.android.systemui" || FocusLockRuleEngine.isSafePackage(wPkg)) continue
          val wEval = FocusLockRuleEngine.evaluateApp(this, wPkg)
          if (wEval.blocked) {
            FocusLockRuleEngine.enqueueBlockEvent(this, wEval)
            FocusLockOverlayManager.show(this, wPkg, "${wEval.itemName} is Blocked", "Split-screen block · ${wEval.reason}", wEval.remainingSec)
            return
          }
        }
      }
    }

    // 1b. Show non-blocking floating countdown pill when app is on a Temp Unlock
    val itemsArr = FocusLockRuleEngine.getRulesJson(this).optJSONArray("blockedItems")
    var tempUnlockMatchUntil = 0L
    var tempUnlockMatchName = ""
    if (itemsArr != null) {
      for (i in 0 until itemsArr.length()) {
        val it = itemsArr.optJSONObject(i) ?: continue
        if (it.optString("identifier") != pkg) continue
        val u = it.optLong("tempUnlockUntil", 0L)
        if (u > now) {
          tempUnlockMatchUntil = u
          tempUnlockMatchName = it.optString("name", pkg)
        }
        break
      }
    }
    if (tempUnlockMatchUntil > now) {
      FocusLockOverlayManager.showTempCountdown(this, tempUnlockMatchName, tempUnlockMatchUntil)
    } else {
      FocusLockOverlayManager.hideTempCountdown(this)
    }

    // App is allowed — only dismiss the overlay on a real window switch (not background content churn)
    // or when the currently blocked app itself became allowed (e.g. temp unlock / whitelist / timer ended).
    if (lastBlockedPkg != null) {
      val sameAppUnblocked = pkg == lastBlockedPkg
      val realSwitch =
        event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
          !FocusLockOverlayManager.isJustShown()
      if (sameAppUnblocked || realSwitch) {
        FocusLockOverlayManager.hide(this)
        lastBlockedPkg = null
      }
    }

    val root = try {
      rootInActiveWindow
    } catch (_: Exception) {
      null
    } ?: return

    // 2. Website & keyword blocking in supported browsers AND in-app WebViews (when enabled)
    val clsLower = event.className?.toString()?.lowercase() ?: ""
    val isInAppWebView =
      rulesObj.optBoolean("inAppBrowserBlock", false) &&
        (clsLower.contains("webview") || clsLower.contains("customtab"))
    if (browsers.contains(pkg) || isInAppWebView) {
      val urlText = extractBrowserUrl(root) ?: if (isInAppWebView) event.text?.joinToString(" ") else null
      if (!urlText.isNullOrBlank()) {
        val webEval = FocusLockRuleEngine.evaluateUrlOrKeyword(this, urlText)
        if (webEval.blocked) {
          FocusLockRuleEngine.enqueueBlockEvent(this, webEval)
          FocusLockOverlayManager.show(this, pkg, "Site Blocked", webEval.reason, webEval.remainingSec)
          return
        }
      }
    }

    // 3. Precision section blocking (Reels / Shorts / Explore) — skip during rapid scroll flicks to save CPU/battery
    if (event.eventType != AccessibilityEvent.TYPE_VIEW_SCROLLED) {
      val shouldBlockReels = FocusLockRuleEngine.shouldBlockSection(this, pkg, "reels")
      val shouldBlockExplore = FocusLockRuleEngine.shouldBlockSection(this, pkg, "explore")
      if (shouldBlockReels || shouldBlockExplore) {
        val budget = intArrayOf(60)
        if (containsSectionNode(root, shouldBlockReels, shouldBlockExplore, 0, budget)) {
          performGlobalAction(GLOBAL_ACTION_BACK)
          val sectionEval = RuleEvaluation(
            true,
            if (shouldBlockReels) "Reels/Shorts section blocked" else "Explore feed blocked",
            null,
            pkg.substringAfterLast('.'),
            "app",
            0L
          )
          FocusLockRuleEngine.enqueueBlockEvent(this, sectionEval)
        }
      }
    }
  }

  private fun extractBrowserUrl(root: AccessibilityNodeInfo): String? {
    val urlBarIds = listOf(
      "com.android.chrome:id/url_bar",
      "org.mozilla.firefox:id/mozac_browser_toolbar_url_view",
      "com.brave.browser:id/url_bar",
      "com.microsoft.emmx:id/url_bar",
      "com.sec.android.app.sbrowser:id/location_bar_edit_text",
      "com.opera.browser:id/url_field",
      "com.duckduckgo.mobile.android:id/omnibarTextInput",
      "com.mi.globalbrowser:id/url",
      "com.vivo.browser:id/url_bar"
    )
    for (id in urlBarIds) {
      val nodes = try { root.findAccessibilityNodeInfosByViewId(id) } catch (_: Exception) { null }
      if (!nodes.isNullOrEmpty()) {
        val text = nodes[0].text?.toString()
        if (!text.isNullOrBlank()) return text
      }
    }
    return null
  }

  private fun containsSectionNode(
    node: AccessibilityNodeInfo?,
    checkReels: Boolean,
    checkExplore: Boolean,
    depth: Int = 0,
    budget: IntArray = intArrayOf(60)
  ): Boolean {
    if (node == null || depth > 5 || budget[0] <= 0) return false
    budget[0] -= 1
    val viewId = node.viewIdResourceName?.lowercase() ?: ""
    val desc = node.contentDescription?.toString()?.lowercase() ?: ""
    val combined = "$viewId $desc"

    if (checkReels && node.isSelected && reelsKeywords.any { combined.contains(it) }) return true
    if (checkReels && reelsKeywords.any { viewId.contains(it) }) return true
    if (checkExplore && node.isSelected && exploreKeywords.any { combined.contains(it) }) return true

    for (i in 0 until node.childCount) {
      if (budget[0] <= 0) return false
      val child = try { node.getChild(i) } catch (_: Exception) { null }
      if (containsSectionNode(child, checkReels, checkExplore, depth + 1, budget)) return true
    }
    return false
  }

  override fun onInterrupt() {
    FocusLockOverlayManager.hide(this)
    FocusLockOverlayManager.hideTempCountdown(this)
    FocusLockOverlayManager.setDimVeil(this, 0f)
  }

  override fun onDestroy() {
    FocusLockOverlayManager.hide(this)
    FocusLockOverlayManager.hideTempCountdown(this)
    FocusLockOverlayManager.setDimVeil(this, 0f)
    super.onDestroy()
  }
}
