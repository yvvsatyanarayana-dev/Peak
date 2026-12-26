package expo.modules.peakblocker

import android.accessibilityservice.AccessibilityService
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class PeakAccessibilityService : AccessibilityService() {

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
  private var lastSilentRedirectAtMs: Long = 0L
  private var lastSilentRedirectPkg: String = ""
  private var lastDndSyncMs: Long = 0L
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
    val remMs = PeakRuleEngine.getExactRemainingLimitMs(this, pkg)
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
      if (PeakRuleEngine.lastForegroundPkg != pkg) {
        watchdogTargetPkg = null
        return@Runnable
      }
      val eval = PeakRuleEngine.evaluateApp(this, pkg)
      if (eval.blocked) {
        watchdogTargetPkg = null
        PeakOverlayManager.hideTempCountdown(this)
        PeakOverlayManager.hideStudyPill(this)
        if (lastBlockedPkg != pkg) {
          PeakRuleEngine.enqueueBlockEvent(this, eval)
          lastBlockedPkg = pkg
        }
        PeakOverlayManager.show(this, pkg, "${eval.itemName} is Blocked", eval.reason, eval.remainingSec)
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
    "com.microsoft.emmx.canary" to "com.microsoft.emmx.canary:id/url_bar",
    "com.sec.android.app.sbrowser" to "com.sec.android.app.sbrowser:id/location_bar_edit_text",
    "com.opera.browser" to "com.opera.browser:id/url_field",
    "com.duckduckgo.mobile.android" to "com.duckduckgo.mobile.android:id/omnibarTextInput",
    "com.mi.globalbrowser" to "com.mi.globalbrowser:id/url",
    "com.vivo.browser" to "com.vivo.browser:id/url_bar",
    "com.vivaldi.browser" to "com.vivaldi.browser:id/url_bar",
    "com.kiwibrowser.browser" to "com.kiwibrowser.browser:id/url_bar",
    "com.yandex.browser" to "com.yandex.browser:id/bro_omnibar_address_title_text"
  )

  private val browsers = browserUrlBarMap.keys

  private val reelsKeywords = listOf(
    "reels",
    "shorts",
    "clips_viewer",
    "reel_viewer",
    "short_video",
    "reel_watch",
    "shorts_pivot",
    "shorts_container",
    "clips_video",
    "reel_player",
    "spotlight"
  )
  private val exploreKeywords = listOf("explore", "search_feed", "discover_feed", "for you")
  private val rabbitHoleKeywords = listOf("prank", "meme", "gameplay", "gaming", "trailer", "gossip", "celebrity", "reaction")
  private val fullscreenReelsViewerIds = listOf(
    "clips_viewer_view_pager",
    "clips_viewpager",
    "reel_viewer_root",
    "shorts_reel_recycler_view",
    "reel_watch_fragment"
  )

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    // Battery Saver: ignore events completely while the screen is off
    if (powerManager?.isInteractive == false) {
      cancelLimitWatchdog()
      PeakRuleEngine.lastForegroundPkg = ""
      PeakRuleEngine.clearActiveSessionIfDifferent("")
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

    val prevForegroundPkg = PeakRuleEngine.lastForegroundPkg
    val isInputMethod = pkg.lowercase().let {
      it.contains("inputmethod") || it.contains("honeyboard") || it.contains("gboard") || it.contains("swiftkey") || it.contains("touchtype")
    }
    if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
        pkg != "com.android.systemui" &&
        pkg != packageName &&
        !isInputMethod) {
      PeakRuleEngine.lastForegroundPkg = pkg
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
        PeakOverlayManager.hide(this)
        PeakOverlayManager.hideTempCountdown(this)
        PeakOverlayManager.hideStudyPill(this)
        PeakOverlayManager.setDimVeil(this, 0f)
      } else if (
        PeakOverlayManager.isStudyPillShowing() &&
        (isScroll || event.eventType == AccessibilityEvent.TYPE_VIEW_CLICKED || event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED)
      ) {
        PeakOverlayManager.hideStudyPill(this)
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
            cls.contains("quicksettings")
        if (userLeftApp && !PeakOverlayManager.isJustShown()) {
          PeakRuleEngine.lastForegroundPkg = ""
          PeakRuleEngine.clearActiveSessionIfDifferent("")
          lastBlockedPkg = null
          PeakOverlayManager.hide(this)
          PeakOverlayManager.setDimVeil(this, 0f)
        }
      }
      return
    }

    // 0. Settings Guard & Clock Guard MUST run before isSafePackage() (com.android.settings is in EMERGENCY_PACKAGES)
    if (PeakRuleEngine.isSettingsGuardBlocked(this, pkg)) {
      performGlobalAction(GLOBAL_ACTION_HOME)
      return
    }

    if (isWindowChange && now - lastDndSyncMs >= 30_000L) {
      lastDndSyncMs = now
      PeakRuleEngine.syncAutoDndIfAllowed(this)
    }

    // 0b. Clock Guard: detect manual system clock rollback/jumps & lock Date & Time settings while shield active
    val rulesObjEarly = PeakRuleEngine.getRulesJson(this)
    if (rulesObjEarly.optBoolean("clockTamperGuard", false)) {
      val wallNow = System.currentTimeMillis()
      val elapsedNow = SystemClock.elapsedRealtime()
      if (lastWallClockMs > 0L && lastElapsedRtMs > 0L) {
        val wallDelta = wallNow - lastWallClockMs
        val elapsedDelta = elapsedNow - lastElapsedRtMs
        if (wallDelta < -90_000L || (elapsedDelta > 0L && kotlin.math.abs(wallDelta - elapsedDelta) > 180_000L)) {
          PeakRuleEngine.setQuickBlockUntil(this, wallNow + 15L * 60_000L)
        }
      }
      lastWallClockMs = wallNow
      lastElapsedRtMs = elapsedNow

      val clockShieldActive =
        PeakRuleEngine.isLockdownActiveNow(this) ||
          PeakRuleEngine.isQuickBlockActive(this) ||
          PeakRuleEngine.isNightCurfewActiveNow(this) ||
          PeakRuleEngine.isMorningGateActiveNow(this) ||
          PeakRuleEngine.isWindDownActiveNow(this) ||
          rulesObjEarly.optBoolean("earnedOnlyAccessEnabled", false) ||
          (rulesObjEarly.optBoolean("sessionActive", false) && rulesObjEarly.optLong("sessionEndMs", 0L) > wallNow)
      if (isWindowChange && pkg == "com.android.settings" && clockShieldActive) {
        val dtBuf = StringBuilder()
        collectNodeText(rootInActiveWindow, dtBuf, 0, intArrayOf(20))
        val rootText = dtBuf.toString().lowercase()
        if (rootText.contains("date & time") || rootText.contains("set time") || rootText.contains("time zone")) {
          performGlobalAction(GLOBAL_ACTION_BACK)
          PeakOverlayManager.show(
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

    // 3) For launchers / dialer / keyboards / emergency apps:
    //    Only dismiss on real window switch (TYPE_WINDOW_STATE_CHANGED) to avoid IME/input flicker.
    if (PeakRuleEngine.isSafePackage(pkg)) {
      if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
          !PeakOverlayManager.isJustShown()) {
        // Don't let an overlaid keyboard event hide the blocker on top of Instagram
        val isKeyboard = pkg.lowercase().let {
          it.contains("inputmethod") || it.contains("honeyboard") || it.contains("gboard") || it.contains("swiftkey") || it.contains("touchtype")
        }
        if (!isKeyboard) {
          cancelLimitWatchdog()
          PeakRuleEngine.clearActiveSessionIfDifferent("")
          lastBlockedPkg = null
          PeakOverlayManager.hide(this)
          PeakOverlayManager.hideTempCountdown(this)
          PeakOverlayManager.setDimVeil(this, 0f)
          val rulesSafe = PeakRuleEngine.getRulesJson(this)
          val nowSafe = System.currentTimeMillis()
          val studyEndSafe = if (
            rulesSafe.optBoolean("floatingStudyPillEnabled", true) &&
            rulesSafe.optBoolean("sessionActive", false)
          ) rulesSafe.optLong("sessionEndMs", 0L) else 0L
          if (studyEndSafe > nowSafe) {
            PeakOverlayManager.showStudyPill(
              this,
              rulesSafe.optString("sessionLabel", "FOCUS"),
              studyEndSafe,
              rulesSafe.optBoolean("isDarkTheme", true),
              rulesSafe.optString("accentPreset", "white"),
              rulesSafe.optLong("sessionTotalMs", 25 * 60_000L)
            )
          } else {
            PeakOverlayManager.hideStudyPill(this)
          }
        }
      }
      return
    }

    // Respect brief grace window after user taps "Go Back" for that specific app only
    if (PeakOverlayManager.isInCooldown(pkg)) return

    // Daily reset for scroll swipe counters at local midnight
    val calToday = java.util.Calendar.getInstance()
    val todayDay = calToday.get(java.util.Calendar.YEAR) * 1000L + calToday.get(java.util.Calendar.DAY_OF_YEAR)
    if (todayDay != lastSwipeResetDay) {
      swipeCounts.clear()
      lastSwipeResetDay = todayDay
    }

    // Fetch cached rules & O(1) app rule ONCE per event
    val rulesObj = PeakRuleEngine.getRulesJson(this)
    val appRule = PeakRuleEngine.getAppRule(this, pkg)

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
        PeakRuleEngine.recordTwinSwitch(pkg, distinctCount)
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
          PeakRuleEngine.enqueueBlockEvent(this, loopEval)
          PeakOverlayManager.show(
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
      PeakRuleEngine.incrementScrollCount(this)

      // #9 Scroll Speed Penalty Meter: detect 5+ frantic swipes within 5.5s (autopilot doomscrolling)
      swipeBurstTimes.addLast(now)
      while (swipeBurstTimes.isNotEmpty() && now - swipeBurstTimes.first() > 5500L) {
        swipeBurstTimes.removeFirst()
      }
      PeakRuleEngine.recordTwinScrollBurst(swipeBurstTimes.size)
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
        PeakRuleEngine.enqueueBlockEvent(this, fastEval)
        PeakOverlayManager.setDimVeil(this, 0.38f)
      }

      val budget = appRule?.optInt("swipeBudget", 0) ?: 0
      if (budget > 0) {
        if (nextSwipes >= budget) {
          val scrollEval = RuleEvaluation(true, "Scroll budget ($budget swipes) reached", appRule?.optString("id"), appRule?.optString("name", pkg) ?: pkg, "app", 300L)
          PeakRuleEngine.recordAntiHopTrigger(pkg)
          PeakRuleEngine.enqueueBlockEvent(this, scrollEval)
          PeakOverlayManager.setDimVeil(this, 0f)
          PeakOverlayManager.show(this, pkg, "${scrollEval.itemName} Paused", scrollEval.reason, 300L)
          return
        }
        val ratio = nextSwipes.toFloat() / budget
        if (ratio > 0.5f) {
          PeakOverlayManager.setDimVeil(this, minOf(0.7f, (ratio - 0.5f) * 1.4f))
        } else {
          PeakOverlayManager.setDimVeil(this, 0f)
        }
      }
    }

    // 1. Fast-path: only skip if overlay is actually visible for this blocked package
    if (lastBlockedPkg == pkg && !isWindowChange && PeakOverlayManager.isShowing()) return

    // Whole-app check (plus split-screen multi-window scan ONLY on real window switches)
    val eval = PeakRuleEngine.evaluateApp(this, pkg)
    if (eval.blocked) {
      cancelLimitWatchdog()
      PeakRuleEngine.recordTwinBlockSignal()
      if (!eval.reason.startsWith("Anti-Hopping")) {
        PeakRuleEngine.recordAntiHopTrigger(pkg)
      }
      PeakOverlayManager.hideTempCountdown(this)
      if (lastBlockedPkg != pkg) {
        PeakRuleEngine.enqueueBlockEvent(this, eval)
        lastBlockedPkg = pkg
      }
      // #3 Decoy / "Boring Redirect" Hijack: silently launch substitute productive app instead of block overlay
      val silentRedirect = rulesObj.optBoolean("silentRedirectEnabled", false)
      val subPkg = appRule?.optString("redirectPackage", "")?.trim() ?: ""
      if (silentRedirect && subPkg.isNotEmpty() && subPkg != pkg &&
        !(lastSilentRedirectPkg == pkg && now - lastSilentRedirectAtMs < 2500L) &&
        !PeakRuleEngine.evaluateApp(this, subPkg).blocked
      ) {
        val subIntent = try { packageManager.getLaunchIntentForPackage(subPkg) } catch (_: Exception) { null }
        if (subIntent != null) {
          lastSilentRedirectPkg = pkg
          lastSilentRedirectAtMs = now
          subIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
          try {
            startActivity(subIntent)
            return
          } catch (_: Exception) {
          }
        }
      }
      PeakOverlayManager.show(this, pkg, "${eval.itemName} is Blocked", eval.reason, eval.remainingSec)
      return
    }

    if ((isWindowChange || now - lastSectionCheckMs > 1500L) && rulesObj.optBoolean("splitScreenBlock", false)) {
      val allWindows = try { windows } catch (_: Exception) { null }
      if (!allWindows.isNullOrEmpty() && allWindows.size > 1) {
        for (win in allWindows) {
          if (win.type != android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION) continue
          val wPkg = try { win.root?.packageName?.toString() } catch (_: Exception) { null } ?: continue
          if (PeakRuleEngine.isSettingsGuardBlocked(this, wPkg)) {
            performGlobalAction(GLOBAL_ACTION_HOME)
            return
          }
          if (wPkg == pkg || wPkg == packageName || wPkg == "com.android.systemui" || PeakRuleEngine.isSafePackage(wPkg)) continue
          val wEval = PeakRuleEngine.evaluateApp(this, wPkg)
          if (wEval.blocked) {
            PeakRuleEngine.enqueueBlockEvent(this, wEval)
            PeakOverlayManager.show(this, wPkg, "${wEval.itemName} is Blocked", "Split-screen block · ${wEval.reason}", wEval.remainingSec)
            return
          }
        }
      }
    }

    // Cognitive Digital Twin: 3s OS-level Pre-Emptive Breathing Pause when risk >= 72%
    if (isWindowChange && rulesObj.optBoolean("cognitiveTwinEnabled", false) && PeakRuleEngine.shouldPreemptApp(this, pkg)) {
      PeakOverlayManager.show(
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
      PeakOverlayManager.hideStudyPill(this)
      PeakOverlayManager.showTempCountdown(this, appRule?.optString("name", pkg) ?: pkg, tempUnlockMatchUntil)
    } else if (studyPillEndMs > now) {
      PeakOverlayManager.hideTempCountdown(this)
      val sLabel = rulesObj.optString("sessionLabel", "FOCUS")
      val isDarkTheme = rulesObj.optBoolean("isDarkTheme", true)
      val accentPreset = rulesObj.optString("accentPreset", "white")
      val totalMs = rulesObj.optLong("sessionTotalMs", 25 * 60_000L)
      PeakOverlayManager.showStudyPill(this, sLabel, studyPillEndMs, isDarkTheme, accentPreset, totalMs)
    } else {
      PeakOverlayManager.hideTempCountdown(this)
      PeakOverlayManager.hideStudyPill(this)
    }

    // App is allowed — track real-time launches and continuous session cap
    // Never clear active session when keyboard (IME) or SystemUI overlay appears
    if (!isInputMethod && pkg != "com.android.systemui") {
      if (isWindowChange && appRule != null && prevForegroundPkg != pkg) {
        PeakRuleEngine.recordAllowedAppLaunch(this, pkg)
      }
      PeakRuleEngine.clearActiveSessionIfDifferent(pkg)
      if (appRule != null) {
        PeakRuleEngine.touchActiveSession(pkg)
        scheduleLimitWatchdog(pkg)
      } else {
        cancelLimitWatchdog()
      }
    }

    // App is allowed — only dismiss the overlay on a real window switch (not background content churn)
    // or when the currently blocked app itself became allowed (e.g. temp unlock / whitelist / timer ended).
    if (lastBlockedPkg != null) {
      val sameAppUnblocked = pkg == lastBlockedPkg
      val realSwitch = isWindowChange && !PeakOverlayManager.isJustShown()
      if (sameAppUnblocked || realSwitch) {
        PeakOverlayManager.hide(this)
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
    val shouldBlockReels = !isScroll && PeakRuleEngine.shouldBlockSection(this, pkg, "reels")
    val shouldBlockExplore = !isScroll && PeakRuleEngine.shouldBlockSection(this, pkg, "explore")
    if (!isBrowser && !isInAppWebView && !shouldBlockReels && !shouldBlockExplore && !(semanticEnabled && isYouTube)) return

    val root = try {
      rootInActiveWindow
    } catch (_: Exception) {
      null
    } ?: return

    // 2. Website, keyword & Semantic Content Firewall (single targeted view-ID lookup per browser — 89% fewer IPC calls!)
    if (isBrowser || isInAppWebView || (semanticEnabled && isYouTube)) {
      val urlText = extractBrowserUrl(root, pkg, isInAppWebView) ?: if (isInAppWebView) event.text?.joinToString(" ") else null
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
        val webEval = PeakRuleEngine.evaluateUrlOrKeyword(this, urlText)
        if (webEval.blocked) {
          PeakRuleEngine.enqueueBlockEvent(this, webEval)
          PeakOverlayManager.show(this, pkg, "Site Blocked", webEval.reason, webEval.remainingSec)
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
        val hitsDistraction = rabbitHoleKeywords.any { lower.contains(it) }
        if (hitsDistraction && !matchesStudy) {
          val semEval = RuleEvaluation(true, "Semantic Firewall · Off-topic content blocked", null, "Semantic Firewall", "keyword", 0L)
          PeakRuleEngine.enqueueBlockEvent(this, semEval)
          PeakOverlayManager.show(this, pkg, "Semantic Firewall", semEval.reason, 0L)
          return
        }
      }
    }

    // 3. Precision section blocking (Reels / Shorts / Explore) — throttled on content churn to save CPU/battery
    if ((shouldBlockReels || shouldBlockExplore) && (isWindowChange || now - lastSectionCheckMs >= 900L)) {
      lastSectionCheckMs = now
      val budget = intArrayOf(95)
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
        PeakRuleEngine.enqueueBlockEvent(this, sectionEval)
      }
    }
  }

  private fun extractBrowserUrl(root: AccessibilityNodeInfo, pkg: String, isInAppWebView: Boolean): String? {
    val specificId = browserUrlBarMap[pkg]
    if (specificId != null) {
      val nodes = try { root.findAccessibilityNodeInfosByViewId(specificId) } catch (_: Exception) { null }
      val text = nodes?.firstOrNull()?.text?.toString()
      if (!text.isNullOrBlank()) return text
    }
    if (isInAppWebView) {
      val customTabNodes = try { root.findAccessibilityNodeInfosByViewId("com.android.chrome:id/url_bar") } catch (_: Exception) { null }
      val customTabUrl = customTabNodes?.firstOrNull()?.text?.toString()
      if (!customTabUrl.isNullOrBlank()) return customTabUrl
      return findUrlInNodes(root, 0, intArrayOf(25))
    }
    return null
  }

  private fun findUrlInNodes(node: AccessibilityNodeInfo?, depth: Int, budget: IntArray): String? {
    if (node == null || depth > 4 || budget[0] <= 0) return null
    budget[0] -= 1
    val viewId = node.viewIdResourceName?.lowercase() ?: ""
    val cls = node.className?.toString()?.lowercase() ?: ""
    if (viewId.contains("url") || viewId.contains("address") || cls.contains("edittext")) {
      val txt = node.text?.toString()?.trim()
      if (!txt.isNullOrBlank() && (txt.contains(".") || txt.startsWith("http", ignoreCase = true))) {
        return txt
      }
    }
    for (i in 0 until node.childCount) {
      if (budget[0] <= 0) return null
      val child = try { node.getChild(i) } catch (_: Exception) { null }
      val found = findUrlInNodes(child, depth + 1, budget)
      if (found != null) return found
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
    budget: IntArray = intArrayOf(95)
  ): Boolean {
    if (node == null || depth > 8 || budget[0] <= 0) return false
    budget[0] -= 1
    val viewId = node.viewIdResourceName?.lowercase() ?: ""
    val desc = node.contentDescription?.toString()?.lowercase() ?: ""
    val combined = "$viewId $desc"

    if (checkReels && node.isSelected && reelsKeywords.any { combined.contains(it) }) return true
    if (checkReels && fullscreenReelsViewerIds.any { viewId.contains(it) }) return true
    if (checkExplore && node.isSelected && exploreKeywords.any { combined.contains(it) }) return true

    for (i in 0 until node.childCount) {
      if (budget[0] <= 0) return false
      val child = try { node.getChild(i) } catch (_: Exception) { null }
      if (containsSectionNode(child, checkReels, checkExplore, depth + 1, budget)) return true
    }
    return false
  }

  override fun onInterrupt() {
    PeakOverlayManager.hide(this)
    PeakOverlayManager.hideTempCountdown(this)
    PeakOverlayManager.setDimVeil(this, 0f)
  }

  override fun onDestroy() {
    cancelLimitWatchdog()
    PeakOverlayManager.hide(this)
    PeakOverlayManager.hideTempCountdown(this)
    PeakOverlayManager.setDimVeil(this, 0f)
    super.onDestroy()
  }
}
