package expo.modules.focuslockblocker

import android.accessibilityservice.AccessibilityService
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class FocusLockAccessibilityService : AccessibilityService() {

  private var lastEventTime = 0L
  private var lastSwipeTime = 0L
  private var lastScrollPenaltyMs = 0L
  private var lastSectionCheckMs = 0L
  private var lastSwipeResetDay = 0L
  private var lastBlockedPkg: String? = null
  private val swipeCounts = mutableMapOf<String, Int>()
  private val swipeBurstTimes = ArrayDeque<Long>()
  private val appSwitchHistory = ArrayDeque<Pair<String, Long>>()
  private var lastSwitchedPkg: String? = null
  private var lastSwitchLoopTriggerMs: Long = 0L
  private var lastWallClockMs: Long = 0L
  private var lastElapsedRtMs: Long = 0L
  private val limitWatchdogHandler = Handler(Looper.getMainLooper())
  private var limitWatchdogRunnable: Runnable? = null
  private var watchdogTargetPkg: String? = null
  private val powerManager: PowerManager? by lazy { getSystemService(PowerManager::class.java) }

  private fun cancelLimitWatchdog() {
    limitWatchdogRunnable?.let { limitWatchdogHandler.removeCallbacks(it) }
    limitWatchdogRunnable = null
    watchdogTargetPkg = null
  }

  private fun scheduleLimitWatchdog(pkg: String) {
    val remMs = FocusLockRuleEngine.getExactRemainingLimitMs(this, pkg)
    if (remMs < 0L) {
      cancelLimitWatchdog()
      return
    }
    if (watchdogTargetPkg == pkg && limitWatchdogRunnable != null && remMs > 3000L) {
      return
    }
    cancelLimitWatchdog()
    watchdogTargetPkg = pkg
    val delayMs = remMs.coerceIn(300L, 10_000L)
    val task = Runnable {
      limitWatchdogRunnable = null
      if (powerManager?.isInteractive == false) {
        watchdogTargetPkg = null
        return@Runnable
      }
      if (FocusLockRuleEngine.lastForegroundPkg != pkg) {
        watchdogTargetPkg = null
        return@Runnable
      }
      val eval = FocusLockRuleEngine.evaluateApp(this, pkg)
      if (eval.blocked) {
        watchdogTargetPkg = null
        FocusLockOverlayManager.hideTempCountdown(this)
        FocusLockOverlayManager.hideStudyPill(this)
        if (lastBlockedPkg != pkg) {
          FocusLockRuleEngine.enqueueBlockEvent(this, eval)
          lastBlockedPkg = pkg
        }
        FocusLockOverlayManager.show(this, pkg, "${eval.itemName} is Blocked", eval.reason, eval.remainingSec)
      } else {
        scheduleLimitWatchdog(pkg)
      }
    }
    limitWatchdogRunnable = task
    limitWatchdogHandler.postDelayed(task, delayMs)
  }

  private val browserUrlBarMap = mapOf(
    "com.android.chrome" to "com.android.chrome:id/url_bar",
    "org.mozilla.firefox" to "org.mozilla.firefox:id/mozac_browser_toolbar_url_view",
    "com.brave.browser" to "com.brave.browser:id/url_bar",
    "com.microsoft.emmx" to "com.microsoft.emmx:id/url_bar",
    "com.sec.android.app.sbrowser" to "com.sec.android.app.sbrowser:id/location_bar_edit_text",
    "com.opera.browser" to "com.opera.browser:id/url_field",
    "com.duckduckgo.mobile.android" to "com.duckduckgo.mobile.android:id/omnibarTextInput",
    "com.mi.globalbrowser" to "com.mi.globalbrowser:id/url",
    "com.vivo.browser" to "com.vivo.browser:id/url_bar"
  )

  private val browsers = browserUrlBarMap.keys

  private val reelsKeywords = listOf("reels", "shorts", "clips_viewer", "reel_viewer", "short_video")
  private val exploreKeywords = listOf("explore", "search_feed", "discover_feed", "for you")

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    // Battery Saver: ignore events completely while the screen is off
    if (powerManager?.isInteractive == false) {
      cancelLimitWatchdog()
      return
    }

    val pkg = event.packageName?.toString()
      ?: try { rootInActiveWindow?.packageName?.toString() } catch (_: Exception) { null }
      ?: return
    val now = System.currentTimeMillis()
    val isWindowChange = event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
    val isScroll = event.eventType == AccessibilityEvent.TYPE_VIEW_SCROLLED
    // Battery Saver: coalesce rapid ambient content churn, but NEVER skip app switches or block checks
    if (!isWindowChange && !isScroll && now - lastEventTime < 300L) return
    lastEventTime = now

    val prevForegroundPkg = FocusLockRuleEngine.lastForegroundPkg
    val isInputMethod = pkg.lowercase().let {
      it.contains("inputmethod") || it.contains("honeyboard") || it.contains("gboard") || it.contains("swiftkey")
    }
    if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
        pkg != "com.android.systemui" &&
        pkg != packageName &&
        !isInputMethod) {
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
        cancelLimitWatchdog()
        lastBlockedPkg = null
        FocusLockOverlayManager.hide(this)
        FocusLockOverlayManager.hideTempCountdown(this)
        FocusLockOverlayManager.hideStudyPill(this)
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
          FocusLockRuleEngine.clearActiveSessionIfDifferent("")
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

    // Daily reset for scroll swipe counters at local midnight
    val calToday = java.util.Calendar.getInstance()
    val todayDay = calToday.get(java.util.Calendar.YEAR) * 1000L + calToday.get(java.util.Calendar.DAY_OF_YEAR)
    if (todayDay != lastSwipeResetDay) {
      swipeCounts.clear()
      lastSwipeResetDay = todayDay
    }

    // Fetch cached rules & O(1) app rule ONCE per event
    val rulesObj = FocusLockRuleEngine.getRulesJson(this)
    val appRule = FocusLockRuleEngine.getAppRule(this, pkg)

    // Compulsive App-Switch Loop Breaker: detect bouncing across 4+ distinct apps within 60s
    if (
      isWindowChange &&
      rulesObj.optBoolean("appSwitchLoopBreakerEnabled", false) &&
      !isInputMethod &&
      pkg != "com.android.systemui" &&
      !pkg.contains("launcher", ignoreCase = true)
    ) {
      if (pkg != lastSwitchedPkg) {
        lastSwitchedPkg = pkg
        appSwitchHistory.addLast(Pair(pkg, now))
        while (appSwitchHistory.isNotEmpty() && now - appSwitchHistory.first().second > 60_000L) {
          appSwitchHistory.removeFirst()
        }
        val distinctCount = appSwitchHistory.map { it.first }.distinct().size
        FocusLockRuleEngine.recordTwinSwitch(pkg, distinctCount)
        if (distinctCount >= 4 && now - lastSwitchLoopTriggerMs >= 90_000L) {
          lastSwitchLoopTriggerMs = now
          appSwitchHistory.clear()
          val loopEval = RuleEvaluation(
            true,
            "Compulsive app-switch loop ($distinctCount apps in 60s) · Pattern-Interrupt",
            null,
            "Loop Breaker",
            "app",
            30L
          )
          FocusLockRuleEngine.enqueueBlockEvent(this, loopEval)
          FocusLockOverlayManager.show(
            this,
            pkg,
            "Loop Breaker",
            "Bounced across $distinctCount apps in 60s. Pause 30s and return to your #1 Win.",
            30L
          )
          return
        }
      }
    }

    // Track scroll swipes for Scroll Budget, Fading Screen & Scroll Altitude (throttled independently)
    if (isScroll && now - lastSwipeTime >= 700L) {
      lastSwipeTime = now
      val nextSwipes = (swipeCounts[pkg] ?: 0) + 1
      swipeCounts[pkg] = nextSwipes
      FocusLockRuleEngine.incrementScrollCount(this)

      // #9 Scroll Speed Penalty Meter: detect 5+ frantic swipes within 5.5s (autopilot doomscrolling)
      swipeBurstTimes.addLast(now)
      while (swipeBurstTimes.isNotEmpty() && now - swipeBurstTimes.first() > 5500L) {
        swipeBurstTimes.removeFirst()
      }
      FocusLockRuleEngine.recordTwinScrollBurst(swipeBurstTimes.size)
      if (swipeBurstTimes.size >= 5 && now - lastScrollPenaltyMs >= 30_000L && appRule != null && !appRule.optBoolean("isWhitelisted", false)) {
        lastScrollPenaltyMs = now
        val fastEval = RuleEvaluation(
          true,
          "Fast scrolling detected (${swipeBurstTimes.size} rapid swipes) · slow down",
          appRule.optString("id"),
          appRule.optString("name", pkg),
          "app",
          0L
        )
        FocusLockRuleEngine.enqueueBlockEvent(this, fastEval)
        FocusLockOverlayManager.setDimVeil(this, 0.38f)
      }

      val budget = appRule?.optInt("swipeBudget", 0) ?: 0
      if (budget > 0) {
        if (nextSwipes >= budget) {
          val scrollEval = RuleEvaluation(true, "Scroll budget ($budget swipes) reached", appRule?.optString("id"), appRule?.optString("name", pkg) ?: pkg, "app", 300L)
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

    // 0. Clock Guard: detect manual system clock rollback/jumps & lock Date & Time settings while shield active
    if (rulesObj.optBoolean("clockTamperGuard", false)) {
      val wallNow = System.currentTimeMillis()
      val elapsedNow = SystemClock.elapsedRealtime()
      if (lastWallClockMs > 0L && lastElapsedRtMs > 0L) {
        val wallDelta = wallNow - lastWallClockMs
        val elapsedDelta = elapsedNow - lastElapsedRtMs
        if (wallDelta < -90_000L || (elapsedDelta > 0L && kotlin.math.abs(wallDelta - elapsedDelta) > 180_000L)) {
          FocusLockRuleEngine.setQuickBlockUntil(this, wallNow + 15L * 60_000L)
        }
      }
      lastWallClockMs = wallNow
      lastElapsedRtMs = elapsedNow

      if (isWindowChange && pkg == "com.android.settings" &&
        (FocusLockRuleEngine.isLockdownActiveNow(this) || FocusLockRuleEngine.isQuickBlockActive(this))
      ) {
        val dtBuf = StringBuilder()
        collectNodeText(rootInActiveWindow, dtBuf, 0, intArrayOf(20))
        val rootText = dtBuf.toString().lowercase()
        if (rootText.contains("date & time") || rootText.contains("set time") || rootText.contains("time zone")) {
          performGlobalAction(GLOBAL_ACTION_BACK)
          FocusLockOverlayManager.show(
            this,
            pkg,
            "Date & Time Locked",
            "Clock Guard · Time changes disabled while shield is armed",
            900L
          )
          return
        }
      }
    }

    // 1. Fast-path: if this app is already blocked and this isn't a window switch, skip redundant evaluation
    if (lastBlockedPkg == pkg && !isWindowChange) return

    // Whole-app check (plus split-screen multi-window scan ONLY on real window switches)
    val eval = FocusLockRuleEngine.evaluateApp(this, pkg)
    if (eval.blocked) {
      cancelLimitWatchdog()
      FocusLockRuleEngine.recordTwinBlockSignal()
      FocusLockOverlayManager.hideTempCountdown(this)
      if (lastBlockedPkg != pkg) {
        FocusLockRuleEngine.enqueueBlockEvent(this, eval)
        lastBlockedPkg = pkg
      }
      FocusLockOverlayManager.show(this, pkg, "${eval.itemName} is Blocked", eval.reason, eval.remainingSec)
      return
    }

    if (isWindowChange && rulesObj.optBoolean("splitScreenBlock", false)) {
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

    // Cognitive Digital Twin: 3s OS-level Pre-Emptive Breathing Pause when risk >= 72%
    if (isWindowChange && rulesObj.optBoolean("cognitiveTwinEnabled", false) && FocusLockRuleEngine.shouldPreemptApp(this, pkg)) {
      FocusLockOverlayManager.show(
        this,
        pkg,
        "Cognitive Twin · Pause",
        "High distraction susceptibility detected. Take a 3s breath before continuing.",
        3L
      )
      return
    }

    // 1b. Show non-blocking floating countdown pill for Temp Unlock OR Always-On-Top Study Pill
    val tempUnlockMatchUntil = appRule?.optLong("tempUnlockUntil", 0L) ?: 0L
    val studyPillEndMs = if (
      rulesObj.optBoolean("floatingStudyPillEnabled", true) &&
      rulesObj.optBoolean("sessionActive", false)
    ) rulesObj.optLong("sessionEndMs", 0L) else 0L
    if (tempUnlockMatchUntil > now) {
      FocusLockOverlayManager.hideStudyPill(this)
      FocusLockOverlayManager.showTempCountdown(this, appRule?.optString("name", pkg) ?: pkg, tempUnlockMatchUntil)
    } else if (studyPillEndMs > now) {
      FocusLockOverlayManager.hideTempCountdown(this)
      val sLabel = rulesObj.optString("sessionLabel", "FOCUS")
      val isDarkTheme = rulesObj.optBoolean("isDarkTheme", true)
      val accentPreset = rulesObj.optString("accentPreset", "white")
      val totalMs = rulesObj.optLong("sessionTotalMs", 25 * 60_000L)
      FocusLockOverlayManager.showStudyPill(this, sLabel, studyPillEndMs, isDarkTheme, accentPreset, totalMs)
    } else {
      FocusLockOverlayManager.hideTempCountdown(this)
      FocusLockOverlayManager.hideStudyPill(this)
    }

    // App is allowed — track real-time launches and continuous session cap
    // Never clear active session when keyboard (IME) or SystemUI overlay appears
    if (!isInputMethod && pkg != "com.android.systemui") {
      if (isWindowChange && appRule != null && prevForegroundPkg != pkg) {
        FocusLockRuleEngine.recordAllowedAppLaunch(this, pkg)
      }
      FocusLockRuleEngine.clearActiveSessionIfDifferent(pkg)
      if (appRule != null) {
        FocusLockRuleEngine.touchActiveSession(pkg)
        scheduleLimitWatchdog(pkg)
      } else {
        cancelLimitWatchdog()
      }
    }

    // App is allowed — only dismiss the overlay on a real window switch (not background content churn)
    // or when the currently blocked app itself became allowed (e.g. temp unlock / whitelist / timer ended).
    if (lastBlockedPkg != null) {
      val sameAppUnblocked = pkg == lastBlockedPkg
      val realSwitch = isWindowChange && !FocusLockOverlayManager.isJustShown()
      if (sameAppUnblocked || realSwitch) {
        FocusLockOverlayManager.hide(this)
        lastBlockedPkg = null
      }
    }

    // Battery Saver: skip expensive rootInActiveWindow IPC completely unless this event actually needs DOM inspection
    val isInAppWebView = if (rulesObj.optBoolean("inAppBrowserBlock", false)) {
      val clsLower = event.className?.toString()?.lowercase() ?: ""
      clsLower.contains("webview") || clsLower.contains("customtab")
    } else false
    val isBrowser = browsers.contains(pkg)
    val isYouTube = pkg.contains("youtube", ignoreCase = true)
    val semanticEnabled = rulesObj.optBoolean("semanticFirewallEnabled", false)
    val shouldBlockReels = !isScroll && FocusLockRuleEngine.shouldBlockSection(this, pkg, "reels")
    val shouldBlockExplore = !isScroll && FocusLockRuleEngine.shouldBlockSection(this, pkg, "explore")
    if (!isBrowser && !isInAppWebView && !shouldBlockReels && !shouldBlockExplore && !(semanticEnabled && isYouTube)) return

    val root = try {
      rootInActiveWindow
    } catch (_: Exception) {
      null
    } ?: return

    // 2. Website, keyword & Semantic Content Firewall (single targeted view-ID lookup per browser — 89% fewer IPC calls!)
    if (isBrowser || isInAppWebView || (semanticEnabled && isYouTube)) {
      val urlText = extractBrowserUrl(root, pkg) ?: if (isInAppWebView) event.text?.joinToString(" ") else null
      val pageText = buildString {
        if (!urlText.isNullOrBlank()) append(urlText).append(' ')
        if (semanticEnabled) {
          val evTxt = event.text?.joinToString(" ") ?: ""
          if (evTxt.isNotBlank()) append(evTxt).append(' ')
          if (isYouTube && (isWindowChange || now - lastSectionCheckMs >= 900L)) {
            val ytBuf = StringBuilder()
            collectNodeText(root, ytBuf, 0, intArrayOf(25))
            if (ytBuf.isNotEmpty()) append(ytBuf)
          }
        }
      }.trim()
      if (!urlText.isNullOrBlank()) {
        val webEval = FocusLockRuleEngine.evaluateUrlOrKeyword(this, urlText)
        if (webEval.blocked) {
          FocusLockRuleEngine.enqueueBlockEvent(this, webEval)
          FocusLockOverlayManager.show(this, pkg, "Site Blocked", webEval.reason, webEval.remainingSec)
          return
        }
      }
      if (semanticEnabled && pageText.isNotBlank()) {
        val lower = pageText.lowercase()
        val kwArr = rulesObj.optJSONArray("semanticSubjectKeywords")
        var matchesStudy = false
        if (kwArr != null) {
          for (i in 0 until kwArr.length()) {
            val kw = kwArr.optString(i, "").trim().lowercase()
            if (kw.length >= 3 && lower.contains(kw)) {
              matchesStudy = true
              break
            }
          }
        }
        val rabbitHole = listOf("shorts", "reels", "prank", "meme", "gameplay", "gaming", "trailer", "gossip", "celebrity", "reaction")
        val hitsDistraction = rabbitHole.any { lower.contains(it) }
        if (hitsDistraction && !matchesStudy) {
          val semEval = RuleEvaluation(true, "Semantic Firewall · Off-topic content blocked", null, "Semantic Firewall", "keyword", 0L)
          FocusLockRuleEngine.enqueueBlockEvent(this, semEval)
          FocusLockOverlayManager.show(this, pkg, "Semantic Firewall", semEval.reason, 0L)
          return
        }
      }
    }

    // 3. Precision section blocking (Reels / Shorts / Explore) — throttled on content churn to save CPU/battery
    if ((shouldBlockReels || shouldBlockExplore) && (isWindowChange || now - lastSectionCheckMs >= 900L)) {
      lastSectionCheckMs = now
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

  private fun extractBrowserUrl(root: AccessibilityNodeInfo, pkg: String): String? {
    val specificId = browserUrlBarMap[pkg]
    if (specificId != null) {
      val nodes = try { root.findAccessibilityNodeInfosByViewId(specificId) } catch (_: Exception) { null }
      val text = nodes?.firstOrNull()?.text?.toString()
      return if (text.isNullOrBlank()) null else text
    }
    return null
  }

  private fun collectNodeText(
    node: AccessibilityNodeInfo?,
    out: StringBuilder,
    depth: Int,
    budget: IntArray
  ) {
    if (node == null || depth > 4 || budget[0] <= 0) return
    budget[0] -= 1
    val txt = node.text?.toString()
    if (!txt.isNullOrBlank() && txt.length >= 3) {
      out.append(txt).append(' ')
    }
    val desc = node.contentDescription?.toString()
    if (!desc.isNullOrBlank() && desc.length >= 3) {
      out.append(desc).append(' ')
    }
    for (i in 0 until node.childCount) {
      if (budget[0] <= 0) return
      val child = try { node.getChild(i) } catch (_: Exception) { null }
      collectNodeText(child, out, depth + 1, budget)
    }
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
    cancelLimitWatchdog()
    FocusLockOverlayManager.hide(this)
    FocusLockOverlayManager.hideTempCountdown(this)
    FocusLockOverlayManager.setDimVeil(this, 0f)
    super.onDestroy()
  }
}
