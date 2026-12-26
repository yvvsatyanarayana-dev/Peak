package expo.modules.peakblocker

import android.app.AppOpsManager
import android.app.NotificationManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.os.PowerManager
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.concurrent.atomic.AtomicInteger

data class RuleEvaluation(
  val blocked: Boolean,
  val reason: String,
  val itemId: String?,
  val itemName: String,
  val itemType: String,
  val remainingSec: Long
)

object PeakRuleEngine {
  private const val PREFS_NAME = "peak_engine_prefs"
  private const val KEY_RULES_JSON = "rules_json"
  private const val KEY_EVENTS_QUEUE = "events_queue"
  private const val KEY_VAULT_QUEUE = "vault_queue"
  private const val KEY_QUICK_BLOCK_UNTIL = "quick_block_until"
  private const val KEY_CHARGER_LOCK_ACTIVE = "charger_lock_active"
  private const val KEY_PENDING_SCROLL_COUNT = "pending_scroll_count"
  private const val KEY_MOUNTAIN_PROGRESS = "mountain_progress"

  private val EMERGENCY_PACKAGES = setOf(
    "com.android.dialer",
    "com.google.android.dialer",
    "com.android.phone",
    "com.android.mms",
    "com.google.android.apps.messaging",
    "com.android.emergency",
    "com.android.settings",
    "com.peak.offline"
  )

  private fun prefs(context: Context): SharedPreferences =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private data class CompiledWebRule(
    val item: JSONObject,
    val id: String?,
    val name: String,
    val type: String,
    val rawId: String,
    val cleanLower: String,
    val regex: Regex?
  )

  @Volatile private var cachedRulesRaw: String = ""
  @Volatile private var cachedRulesObj: JSONObject = JSONObject()
  @Volatile private var cachedItemsByPkg: Map<String, JSONObject> = emptyMap()
  @Volatile private var cachedWebRules: List<CompiledWebRule> = emptyList()
  @Volatile private var cachedAutoBlockCategories: Set<String> = emptySet()
  private val appCategoryCache = java.util.concurrent.ConcurrentHashMap<String, String>()
  @Volatile private var cachedRulesLoaded: Boolean = false
  @Volatile private var hasPendingBlockEvents: Boolean = true
  @Volatile private var hasPendingVaultNotifications: Boolean = true
  @Volatile private var cachedQuickBlockUntil: Long = -1L
  @Volatile private var cachedChargerActive: Boolean? = null
  @Volatile private var cachedUsageMap: Map<String, Long> = emptyMap()
  @Volatile private var cachedUsageAtMs: Long = 0L
  @Volatile var lastForegroundPkg: String = ""
  @Volatile private var activeSessionPkg: String = ""
  @Volatile private var activeSessionStartMs: Long = 0L
  @Volatile private var lastSessionHeartbeatMs: Long = 0L
  private val sessionCapCooldownUntil = java.util.concurrent.ConcurrentHashMap<String, Long>()
  private val pendingScrollCounter = AtomicInteger(0)
  @Volatile private var lastAntiHopBlockMs: Long = 0L
  @Volatile private var lastAntiHopPkg: String = ""
  @Volatile private var lastWidgetRefreshMs: Long = 0L

  fun recordAntiHopTrigger(pkg: String) {
    lastAntiHopBlockMs = System.currentTimeMillis()
    lastAntiHopPkg = pkg.lowercase()
  }

  private fun nativeLaunchPrefKey(pkg: String): String {
    return "native_launches_${todayDateKey()}_${pkg.lowercase()}"
  }

  fun getNativeLaunchesToday(context: Context, pkg: String): Int {
    return prefs(context).getInt(nativeLaunchPrefKey(pkg), 0)
  }

  fun getAllNativeLaunchesToday(context: Context): Map<String, Int> {
    val prefix = "native_launches_${todayDateKey()}_"
    val all = prefs(context).all
    val out = HashMap<String, Int>()
    for ((k, v) in all) {
      if (k.startsWith(prefix) && v is Int && v > 0) {
        out[k.removePrefix(prefix)] = v
      }
    }
    return out
  }

  fun recordAllowedAppLaunch(context: Context, pkg: String) {
    val clean = pkg.lowercase()
    val p = prefs(context)
    val k = nativeLaunchPrefKey(clean)
    p.edit().putInt(k, p.getInt(k, 0) + 1).apply()
    if (activeSessionPkg != clean) {
      val now = System.currentTimeMillis()
      activeSessionPkg = clean
      activeSessionStartMs = now
      lastSessionHeartbeatMs = now
    }
  }

  private fun normalizeActiveSessionWindow(cleanPkg: String, now: Long) {
    if (activeSessionPkg == cleanPkg && lastSessionHeartbeatMs > 0L && now - lastSessionHeartbeatMs > 45_000L) {
      // Screen was off or app was idle >45s — reset window so pocket time never falsely trips sessionCapMin
      activeSessionStartMs = now
      lastSessionHeartbeatMs = now
    }
  }

  fun touchActiveSession(pkg: String) {
    val clean = pkg.lowercase()
    val now = System.currentTimeMillis()
    if (activeSessionPkg == clean) {
      normalizeActiveSessionWindow(clean, now)
      lastSessionHeartbeatMs = now
    }
  }

  fun clearActiveSessionIfDifferent(pkg: String) {
    val clean = pkg.lowercase()
    if (activeSessionPkg.isNotEmpty() && activeSessionPkg != clean) {
      activeSessionPkg = ""
      activeSessionStartMs = 0L
      lastSessionHeartbeatMs = 0L
    }
  }

  private fun rebuildRuleIndex(obj: JSONObject) {
    val map = HashMap<String, JSONObject>()
    val web = ArrayList<CompiledWebRule>()
    val items = obj.optJSONArray("blockedItems")
    if (items != null) {
      for (i in 0 until items.length()) {
        val it = items.optJSONObject(i) ?: continue
        val type = it.optString("type")
        if (type == "app") {
          val id = it.optString("identifier").trim().lowercase()
          if (id.isNotEmpty()) {
            val prev = map[id]
            // Never let a disabled duplicate rule overwrite an enabled rule
            if (prev == null || it.optBoolean("isEnabled", true) || !prev.optBoolean("isEnabled", true)) {
              map[id] = it
            }
          }
        } else if (type == "website" || type == "keyword" || type == "url_path" || type == "regex") {
          if (!it.optBoolean("isEnabled", true)) continue
          val rawId = it.optString("identifier").trim()
          if (rawId.length < 2) continue
          val cleanLower = rawId.lowercase()
            .removePrefix("https://")
            .removePrefix("http://")
            .removePrefix("www.")
          val compiledRegex = if (type == "regex") {
            try {
              Regex(rawId, RegexOption.IGNORE_CASE)
            } catch (_: Exception) {
              null
            }
          } else null
          web.add(
            CompiledWebRule(
              item = it,
              id = it.optString("id"),
              name = it.optString("name", rawId),
              type = type,
              rawId = rawId,
              cleanLower = cleanLower,
              regex = compiledRegex
            )
          )
        }
      }
    }
    val cats = HashSet<String>()
    val catArr = obj.optJSONArray("autoBlockCategories")
    if (catArr != null) {
      for (i in 0 until catArr.length()) {
        val c = catArr.optString(i, "").trim()
        if (c.isNotEmpty()) cats.add(c)
      }
    }
    cachedAutoBlockCategories = cats
    cachedItemsByPkg = map
    cachedWebRules = web
  }

  fun getAppRule(context: Context, packageName: String): JSONObject? {
    if (!cachedRulesLoaded) getRulesJson(context)
    return cachedItemsByPkg[packageName.trim().lowercase()]
  }

  /**
   * Computes exact foreground usage (in ms) from local midnight (00:00:00) until now
   * using UsageEvents instead of INTERVAL_DAILY buckets (which bleed yesterday's UTC bucket
   * into morning usage in non-UTC timezones).
   */
  fun queryExactTodayUsageMs(context: Context): Map<String, Long> {
    return try {
      val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      @Suppress("DEPRECATION")
      val mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
      if (mode != AppOpsManager.MODE_ALLOWED) {
        return emptyMap()
      }
      val now = System.currentTimeMillis()
      val cal = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      val midnightMs = cal.timeInMillis
      val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val events = usm.queryEvents(midnightMs, now) ?: return emptyMap()
      val activeStart = HashMap<String, Long>()
      val totalsMs = HashMap<String, Long>()
      val ev = UsageEvents.Event()
      while (events.hasNextEvent()) {
        events.getNextEvent(ev)
        val pkg = ev.packageName ?: continue
        val ts = maxOf(midnightMs, ev.timeStamp)
        when (ev.eventType) {
          UsageEvents.Event.ACTIVITY_RESUMED -> {
            if (!activeStart.containsKey(pkg)) {
              activeStart[pkg] = ts
            }
          }
          UsageEvents.Event.ACTIVITY_PAUSED,
          UsageEvents.Event.ACTIVITY_STOPPED -> {
            val start = activeStart.remove(pkg)
            if (start != null && ts > start) {
              totalsMs[pkg] = (totalsMs[pkg] ?: 0L) + (ts - start)
            }
          }
          UsageEvents.Event.SCREEN_NON_INTERACTIVE -> {
            for ((activePkg, start) in activeStart) {
              if (ts > start) {
                totalsMs[activePkg] = (totalsMs[activePkg] ?: 0L) + (ts - start)
              }
            }
            activeStart.clear()
          }
        }
      }
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
      if (pm?.isInteractive != false) {
        for ((pkg, start) in activeStart) {
          if (now > start) {
            totalsMs[pkg] = (totalsMs[pkg] ?: 0L) + (now - start)
          }
        }
      }
      totalsMs
    } catch (_: Exception) {
      emptyMap()
    }
  }

  /**
   * Counts real-world app opens today from Android UsageEvents (ACTIVITY_RESUMED after >2s away or switching apps)
   * so Opens/Day stays accurate even for opens before AccessibilityService started.
   */
  fun queryExactTodayLaunches(context: Context): Map<String, Int> {
    return try {
      val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      @Suppress("DEPRECATION")
      val mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
      if (mode != AppOpsManager.MODE_ALLOWED) return emptyMap()
      val now = System.currentTimeMillis()
      val cal = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val events = usm.queryEvents(cal.timeInMillis, now) ?: return emptyMap()
      val counts = HashMap<String, Int>()
      val lastResumeAt = HashMap<String, Long>()
      var lastFgPkg = ""
      val ev = UsageEvents.Event()
      while (events.hasNextEvent()) {
        events.getNextEvent(ev)
        val pkg = ev.packageName?.lowercase() ?: continue
        if (ev.eventType == UsageEvents.Event.ACTIVITY_RESUMED) {
          val prevAt = lastResumeAt[pkg] ?: 0L
          if (pkg != lastFgPkg && ev.timeStamp - prevAt > 3_000L) {
            counts[pkg] = (counts[pkg] ?: 0) + 1
          }
          lastResumeAt[pkg] = ev.timeStamp
          lastFgPkg = pkg
        } else if (ev.eventType == UsageEvents.Event.SCREEN_NON_INTERACTIVE) {
          lastFgPkg = ""
        }
      }
      counts
    } catch (_: Exception) {
      emptyMap()
    }
  }

  @Volatile private var cachedSystemLaunches: Map<String, Int> = emptyMap()
  @Volatile private var cachedSystemLaunchesAtMs: Long = 0L

  private fun getCachedSystemLaunchesToday(context: Context, pkg: String): Int {
    val now = System.currentTimeMillis()
    if (now - cachedSystemLaunchesAtMs > 15_000L) {
      cachedSystemLaunches = queryExactTodayLaunches(context)
      cachedSystemLaunchesAtMs = now
    }
    return cachedSystemLaunches[pkg.lowercase()] ?: 0
  }

  fun getLiveUsageTodaySec(context: Context, packageName: String): Long {
    val now = System.currentTimeMillis()
    val usageTtlMs = 4_000L
    if (now - cachedUsageAtMs > usageTtlMs) {
      cachedUsageAtMs = now
      val msMap = queryExactTodayUsageMs(context)
      val secMap = HashMap<String, Long>(msMap.size)
      for ((pkg, ms) in msMap) {
        secMap[pkg] = ms / 1000L
      }
      cachedUsageMap = secMap
    }
    val baseSec = cachedUsageMap[packageName] ?: cachedUsageMap[packageName.lowercase()] ?: 0L
    val cleanPkg = packageName.lowercase()
    val liveExtraSec =
      if (activeSessionPkg == cleanPkg && activeSessionStartMs > 0L && now > cachedUsageAtMs) {
        val startSinceCache = maxOf(activeSessionStartMs, cachedUsageAtMs)
        maxOf(0L, (now - startSinceCache) / 1000L)
      } else {
        0L
      }
    return baseSec + liveExtraSec
  }

  /**
   * Returns exact milliseconds until either dailyLimitMin or sessionCapMin expires for this app,
   * or -1L if the app has no active time limit/cap.
   */
  fun getExactRemainingLimitMs(context: Context, packageName: String): Long {
    val item = getAppRule(context, packageName) ?: return -1L
    if (!item.optBoolean("isEnabled", true) || item.optBoolean("isWhitelisted", false)) return -1L
    val now = System.currentTimeMillis()
    val tempUntil = item.optLong("tempUnlockUntil", 0L)
    if (tempUntil > now) return maxOf(300L, tempUntil - now)

    var minRemMs = Long.MAX_VALUE
    val sameDay = isItemUsageFromToday(item)
    val dailyLimitMin = item.optInt("dailyLimitMin", 0)
    if (dailyLimitMin > 0) {
      val syncedUsedSec = if (sameDay) item.optInt("usedTodaySec", 0).toLong() else 0L
      val liveUsedSec = getLiveUsageTodaySec(context, packageName)
      val effectiveUsedSec = maxOf(syncedUsedSec, liveUsedSec)
      val remMs = (dailyLimitMin * 60_000L) - (effectiveUsedSec * 1000L)
      if (remMs < minRemMs) minRemMs = remMs
    }

    val sessionCapMin = item.optInt("sessionCapMin", 0)
    val cleanPkg = packageName.lowercase()
    normalizeActiveSessionWindow(cleanPkg, now)
    if (sessionCapMin > 0 && activeSessionPkg == cleanPkg && activeSessionStartMs > 0L) {
      val remCapMs = (sessionCapMin * 60_000L) - (now - activeSessionStartMs)
      if (remCapMs < minRemMs) minRemMs = remCapMs
    }

    val sharedBudgetMin = getRulesJson(context).optInt("sharedDailyBudgetMin", 0)
    if (sharedBudgetMin > 0) {
      val sharedUsedSec = getSharedUsedTodaySec(context)
      val remSharedMs = (sharedBudgetMin * 60_000L) - (sharedUsedSec * 1000L)
      if (remSharedMs < minRemMs) minRemMs = remSharedMs
    }

    return if (minRemMs == Long.MAX_VALUE) -1L else maxOf(0L, minRemMs)
  }

  private fun getSharedUsedTodaySec(context: Context): Long {
    val rules = getRulesJson(context)
    val arr = rules.optJSONArray("blockedItems") ?: return 0L
    var totalSec = 0L
    for (i in 0 until arr.length()) {
      val it = arr.optJSONObject(i) ?: continue
      if (it.optString("type", "app") != "app") continue
      if (!it.optBoolean("isEnabled", true) || it.optBoolean("isWhitelisted", false)) continue
      val pkg = it.optString("identifier", "").trim()
      if (pkg.isEmpty()) continue
      val sameDay = isItemUsageFromToday(it)
      val syncedSec = if (sameDay) it.optInt("usedTodaySec", 0).toLong() else 0L
      val liveSec = getLiveUsageTodaySec(context, pkg)
      totalSec += maxOf(syncedSec, liveSec)
    }
    return totalSec
  }

  fun saveRules(context: Context, json: String) {
    prefs(context).edit().putString(KEY_RULES_JSON, json).apply()
    cachedRulesRaw = json
    val parsed = try {
      JSONObject(json)
    } catch (_: Exception) {
      JSONObject()
    }
    rebuildRuleIndex(parsed)
    cachedRulesObj = parsed
    cachedRulesLoaded = true
    PeakWidgetProvider.refreshAll(context)
  }

  fun getRulesJson(context: Context): JSONObject {
    // Serve directly from memory after initial load (zero SharedPreferences reads per AccessibilityEvent)
    if (cachedRulesLoaded) return cachedRulesObj
    val raw = prefs(context).getString(KEY_RULES_JSON, "{}") ?: "{}"
    cachedRulesRaw = raw
    val parsed = try {
      JSONObject(raw)
    } catch (_: Exception) {
      JSONObject()
    }
    cachedRulesObj = parsed
    cachedRulesLoaded = true
    rebuildRuleIndex(parsed)
    return parsed
  }

  fun setQuickBlockUntil(context: Context, untilMs: Long) {
    cachedQuickBlockUntil = untilMs
    prefs(context).edit().putLong(KEY_QUICK_BLOCK_UNTIL, untilMs).apply()
    PeakWidgetProvider.refreshAll(context)
  }

  fun getQuickBlockUntil(context: Context): Long {
    val c = cachedQuickBlockUntil
    if (c >= 0L) return c
    val v = prefs(context).getLong(KEY_QUICK_BLOCK_UNTIL, 0L)
    cachedQuickBlockUntil = v
    return v
  }

  fun isQuickBlockActive(context: Context): Boolean {
    return getQuickBlockUntil(context) > System.currentTimeMillis()
  }

  fun getQuickBlockRemainingMin(context: Context): Int {
    val diff = getQuickBlockUntil(context) - System.currentTimeMillis()
    return if (diff > 0L) ((diff + 59_999L) / 60_000L).toInt().coerceAtLeast(1) else 0
  }

  fun setChargerLockActive(context: Context, active: Boolean) {
    cachedChargerActive = active
    prefs(context).edit().putBoolean(KEY_CHARGER_LOCK_ACTIVE, active).apply()
  }

  private fun getChargerLockActive(context: Context): Boolean {
    val c = cachedChargerActive
    if (c != null) return c
    val v = prefs(context).getBoolean(KEY_CHARGER_LOCK_ACTIVE, false)
    cachedChargerActive = v
    return v
  }

  fun incrementScrollCount(@Suppress("UNUSED_PARAMETER") context: Context) {
    // Pure in-memory atomic increment (zero disk/SharedPreferences churn per swipe!)
    pendingScrollCounter.incrementAndGet()
  }

  fun drainScrollCount(@Suppress("UNUSED_PARAMETER") context: Context): Int {
    return pendingScrollCounter.getAndSet(0)
  }

  fun setMountainProgress(context: Context, progress: Float) {
    prefs(context).edit().putFloat(KEY_MOUNTAIN_PROGRESS, progress.coerceIn(0f, 1f)).apply()
  }

  fun getMountainProgress(context: Context): Float {
    return prefs(context).getFloat(KEY_MOUNTAIN_PROGRESS, 0f).coerceIn(0f, 1f)
  }

  fun isSafePackage(packageName: String): Boolean {
    if (EMERGENCY_PACKAGES.contains(packageName)) return true
    val lower = packageName.lowercase()
    return lower.contains("dialer") ||
      lower.contains("telecom") ||
      lower.contains("telephonyui") ||
      lower.contains("emergency") ||
      lower.contains("launcher") ||
      lower.contains("miui.home") ||          // Xiaomi / Poco / Redmi home
      lower.contains("bbk.launcher") ||       // Vivo / iQOO home
      lower.contains("inputmethod") ||
      lower.contains("honeyboard") ||         // Samsung Keyboard
      lower.contains("gboard") ||             // Google Keyboard
      lower.contains("swiftkey") ||           // Microsoft SwiftKey
      lower.contains("touchtype") ||          // SwiftKey legacy pkg
      lower.contains("biometric") ||          // OS fingerprint prompt
      lower.contains("permissioncontroller") ||
      lower == "android"
  }

  fun isLockdownActiveNow(context: Context): Boolean {
    val rules = getRulesJson(context)
    return rules.optBoolean("lockdownActive", false) &&
      rules.optLong("lockdownUntil", 0L) > System.currentTimeMillis()
  }

  fun isMorningGateActiveNow(context: Context): Boolean {
    val rules = getRulesJson(context)
    if (!rules.optBoolean("morningDopamineGateEnabled", false)) return false
    val cleared = rules.optBoolean("morningGateClearedToday", false)
    val clearedDate = rules.optString("morningGateClearedDate", "")
    if (cleared && (clearedDate.isEmpty() || clearedDate == todayDateKey())) return false
    // Also treat Morning Gate as cleared if an earlier Timetable study/block window finished today
    val cal = Calendar.getInstance()
    val dow = cal.get(Calendar.DAY_OF_WEEK) - 1
    val curMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    val ttBlocks = rules.optJSONArray("timetableBlocks")
    if (ttBlocks != null) {
      for (i in 0 until ttBlocks.length()) {
        val b = ttBlocks.optJSONObject(i) ?: continue
        if (b.optInt("day", -1) != dow) continue
        val sMin = parseHHMMToMin(b.optString("startTime")) ?: continue
        val eMin = parseHHMMToMin(b.optString("endTime")) ?: continue
        if (sMin < eMin && eMin <= curMin) return false
      }
    }
    return true
  }

  fun isSettingsGuardBlocked(context: Context, packageName: String): Boolean {
    val rules = getRulesJson(context)
    val now = System.currentTimeMillis()
    val liveSession = rules.optBoolean("sessionActive", false) && rules.optLong("sessionEndMs", 0L) > now
    val shieldArmed =
      isLockdownActiveNow(context) ||
        isQuickBlockActive(context) ||
        liveSession ||
        isNightCurfewActiveNow(context) ||
        isMorningGateActiveNow(context) ||
        isWindDownActiveNow(context) ||
        getChargerLockActive(context) ||
        rules.optBoolean("earnedOnlyAccessEnabled", false) ||
        activeScheduleOrTimetable(rules) != null
    return rules.optBoolean("settingsGuard", false) &&
      shieldArmed &&
      (packageName == "com.android.settings" ||
        packageName == "com.samsung.android.settings" ||
        packageName.contains("packageinstaller", ignoreCase = true))
  }

  fun setDndEnabled(context: Context, enabled: Boolean): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return false
    return try {
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (!nm.isNotificationPolicyAccessGranted) return false
      val p = prefs(context)
      if (enabled) {
        if (!p.contains("dnd_prev_filter")) {
          p.edit().putInt("dnd_prev_filter", nm.currentInterruptionFilter).apply()
        }
        nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
      } else if (p.contains("dnd_prev_filter")) {
        val prev = p.getInt("dnd_prev_filter", NotificationManager.INTERRUPTION_FILTER_ALL)
        nm.setInterruptionFilter(prev)
        p.edit().remove("dnd_prev_filter").apply()
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  fun syncAutoDndIfAllowed(context: Context) {
    val rules = getRulesJson(context)
    if (!rules.optBoolean("autoDndEnabled", false)) return
    val now = System.currentTimeMillis()
    val liveSession = rules.optBoolean("sessionActive", false) && rules.optLong("sessionEndMs", 0L) > now
    val shouldDnd =
      isLockdownActiveNow(context) ||
        isQuickBlockActive(context) ||
        liveSession ||
        isNightCurfewActiveNow(context) ||
        getChargerLockActive(context) ||
        activeScheduleOrTimetable(rules) != null
    setDndEnabled(context, shouldDnd)
  }

  fun isWindDownActiveNow(context: Context): Boolean {
    val rules = getRulesJson(context)
    if (!rules.optBoolean("windDownEnabled", false)) return false
    val startMin = parseHHMMToMin(rules.optString("windDownStart", "22:00")) ?: return false
    val cal = Calendar.getInstance()
    val nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    return if (startMin >= 360) {
      nowMin >= startMin || nowMin < 360
    } else {
      nowMin in startMin until 360
    }
  }

  fun isNightCurfewActiveNow(context: Context): Boolean {
    val rules = getRulesJson(context)
    if (!rules.optBoolean("nightCurfewEnabled", false)) return false
    val sMin = parseHHMMToMin(rules.optString("nightCurfewStart", "23:00")) ?: return false
    val eMin = parseHHMMToMin(rules.optString("nightCurfewEnd", "07:00")) ?: return false
    val cal = Calendar.getInstance()
    val nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    return if (sMin <= eMin) {
      nowMin in sMin until eMin
    } else {
      nowMin >= sMin || nowMin < eMin
    }
  }

  @Volatile private var cachedDateKey: String = ""
  @Volatile private var cachedDateMidnightEndMs: Long = 0L

  private fun todayDateKey(): String {
    val now = System.currentTimeMillis()
    val cached = cachedDateKey
    if (cached.isNotEmpty() && now < cachedDateMidnightEndMs) {
      return cached
    }
    val cal = Calendar.getInstance()
    val y = cal.get(Calendar.YEAR)
    val m = cal.get(Calendar.MONTH) + 1
    val d = cal.get(Calendar.DAY_OF_MONTH)
    val formatted = String.format(java.util.Locale.US, "%04d-%02d-%02d", y, m, d)
    cal.set(Calendar.HOUR_OF_DAY, 23)
    cal.set(Calendar.MINUTE, 59)
    cal.set(Calendar.SECOND, 59)
    cal.set(Calendar.MILLISECOND, 999)
    cachedDateMidnightEndMs = cal.timeInMillis + 1L
    cachedDateKey = formatted
    return formatted
  }

  private fun isItemUsageFromToday(item: JSONObject): Boolean {
    val lastDate = item.optString("lastUsageDate", "")
    return lastDate.isEmpty() || lastDate == todayDateKey()
  }

  private fun parseHHMMToMin(hhmm: String): Int? {
    val parts = hhmm.trim().split(":")
    if (parts.size != 2) return null
    val h = parts[0].toIntOrNull() ?: return null
    val m = parts[1].toIntOrNull() ?: return null
    if (h !in 0..23 || m !in 0..59) return null
    return h * 60 + m
  }

  private fun windowRemainingSec(startTime: String, endTime: String, curMin: Int, secIntoMin: Int): Long? {
    val s = parseHHMMToMin(startTime) ?: return null
    val e = parseHHMMToMin(endTime) ?: return null
    val active = if (s <= e) curMin in s until e else curMin >= s || curMin < e
    if (!active) return null
    val remMin = if (e > curMin) e - curMin else (1440 - curMin) + e
    return maxOf(0L, remMin * 60L - secIntoMin)
  }

  private fun activeScheduleOrTimetable(rules: JSONObject): Pair<String, Long>? {
    val cal = Calendar.getInstance()
    val dow = cal.get(Calendar.DAY_OF_WEEK) - 1 // 0=Sun..6=Sat
    val prevDow = (dow + 6) % 7
    val curMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    val secIntoMin = cal.get(Calendar.SECOND)

    val schedules = rules.optJSONArray("schedules")
    if (schedules != null) {
      for (i in 0 until schedules.length()) {
        val sch = schedules.optJSONObject(i) ?: continue
        val days = sch.optJSONArray("days") ?: continue
        val sTime = sch.optString("startTime")
        val eTime = sch.optString("endTime")
        val sMin = parseHHMMToMin(sTime) ?: continue
        val eMin = parseHHMMToMin(eTime) ?: continue
        val overnight = sMin > eMin
        var dayMatches = false
        for (j in 0 until days.length()) {
          val d = days.optInt(j, -1)
          if (d == dow || (overnight && curMin < eMin && d == prevDow)) {
            dayMatches = true
            break
          }
        }
        if (dayMatches) {
          val rem = windowRemainingSec(sTime, eTime, curMin, secIntoMin)
          if (rem != null) return Pair("Schedule: ${sch.optString("name", "Focus")}", rem)
        }
      }
    }

    val ttBlocks = rules.optJSONArray("timetableBlocks")
    if (ttBlocks != null) {
      for (i in 0 until ttBlocks.length()) {
        val b = ttBlocks.optJSONObject(i) ?: continue
        if (!b.optBoolean("autoBlock", true)) continue
        val bDay = b.optInt("day", -1)
        val sTime = b.optString("startTime")
        val eTime = b.optString("endTime")
        val sMin = parseHHMMToMin(sTime) ?: continue
        val eMin = parseHHMMToMin(eTime) ?: continue
        val overnight = sMin > eMin
        if (bDay == dow || (overnight && curMin < eMin && bDay == prevDow)) {
          val rem = windowRemainingSec(sTime, eTime, curMin, secIntoMin)
          if (rem != null) return Pair("Timetable: ${b.optString("title", "Class")}", rem)
        }
      }
    }
    return null
  }

  fun evaluateApp(context: Context, packageName: String): RuleEvaluation {
    if (isSafePackage(packageName)) {
      return RuleEvaluation(false, "", null, packageName, "app", 0L)
    }

    val rules = getRulesJson(context)
    val now = System.currentTimeMillis()
    val allowOnly = rules.optBoolean("allowOnlyMode", false)
    val quickBlockUntil = getQuickBlockUntil(context)
    val chargerActive = getChargerLockActive(context)
    val item = getAppRule(context, packageName)

    if (item != null) {

      if (item.optBoolean("isWhitelisted", false)) {
        return RuleEvaluation(false, "", null, item.optString("name", packageName), "app", 0L)
      }

      // Hard Blackout: Strict Night Curfew cannot be bypassed by temp unlocks
      if (item.optBoolean("isEnabled", true) && isNightCurfewActiveNow(context)) {
        val cStart = rules.optString("nightCurfewStart", "23:00")
        val cEnd = rules.optString("nightCurfewEnd", "07:00")
        return RuleEvaluation(
          true,
          "Strict Night Curfew ($cStart–$cEnd) · Hard blackout",
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          3600L
        )
      }

      val tempUntil = item.optLong("tempUnlockUntil", 0L)
      if (tempUntil > now) {
        return RuleEvaluation(false, "", item.optString("id"), item.optString("name", packageName), "app", 0L)
      }

      // New app 24h auto-block check
      val installedAt = item.optLong("installedAt", 0L)
      if (rules.optBoolean("newAppAutoBlock", false) && installedAt > 0L) {
        val elapsed = now - installedAt
        val dayMs = 24L * 60L * 60L * 1000L
        if (elapsed < dayMs) {
          return RuleEvaluation(
            true,
            "New app auto-locked for 24 hours",
            item.optString("id"),
            item.optString("name", packageName),
            "app",
            (dayMs - elapsed) / 1000L
          )
        }
      }

      val sameDay = isItemUsageFromToday(item)
      if (item.optBoolean("isEnabled", true)) {
      if (quickBlockUntil > now) {
        val syncedUsedSec = if (sameDay) item.optInt("usedTodaySec", 0).toLong() else 0L
        val syncedLaunches = if (sameDay) item.optInt("launchesToday", 0) else 0
        val mMin = maxOf(syncedUsedSec, getLiveUsageTodaySec(context, packageName)) / 60L
        val mLaunches = maxOf(syncedLaunches, getNativeLaunchesToday(context, packageName))
        val qReason = if (mMin > 0L || mLaunches > 0) {
          "Quick Block active · ${mLaunches}× opened · ${mMin}m today"
        } else {
          "Quick Block session active"
        }
        return RuleEvaluation(
          true,
          qReason,
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          (quickBlockUntil - now) / 1000L
        )
      }

      if (chargerActive) {
        return RuleEvaluation(
          true,
          "Night Charger Lock active",
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          3600L
        )
      }

      if (isWindDownActiveNow(context)) {
        return RuleEvaluation(
          true,
          "Bedtime Wind-Down active",
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          3600L
        )
      }

      if (isMorningGateActiveNow(context)) {
        return RuleEvaluation(
          true,
          "Morning Focus Gate · Complete a focus session first",
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          0L
        )
      }

      if (rules.optBoolean("earnedOnlyAccessEnabled", false)) {
        return RuleEvaluation(
          true,
          "Earned-Only Mode · Spend Wallet minutes from Focus",
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          0L
        )
      }

      val dailyLimitMin = item.optInt("dailyLimitMin", 0)
      if (dailyLimitMin > 0) {
        val syncedUsedSec = if (sameDay) item.optInt("usedTodaySec", 0).toLong() else 0L
        val liveUsedSec = getLiveUsageTodaySec(context, packageName)
        val effectiveUsedSec = maxOf(syncedUsedSec, liveUsedSec)
        if (effectiveUsedSec >= dailyLimitMin * 60L) {
          return RuleEvaluation(
            true,
            "Daily limit (${dailyLimitMin}m) reached · Resets at midnight",
            item.optString("id"),
            item.optString("name", packageName),
            "app",
            0L
          )
        }
      }

      val sharedBudgetMin = rules.optInt("sharedDailyBudgetMin", 0)
      if (sharedBudgetMin > 0) {
        val sharedUsedSec = getSharedUsedTodaySec(context)
        if (sharedUsedSec >= sharedBudgetMin * 60L) {
          return RuleEvaluation(
            true,
            "Shared daily budget (${sharedBudgetMin}m) used up · Locked until tomorrow",
            item.optString("id"),
            item.optString("name", packageName),
            "app",
            0L
          )
        }
      }

      val launchLimit = item.optInt("launchLimit", 0)
      val launchesToday = maxOf(
        if (sameDay) item.optInt("launchesToday", 0) else 0,
        getNativeLaunchesToday(context, packageName),
        if (launchLimit > 0) getCachedSystemLaunchesToday(context, packageName) else 0
      )
      val cleanPkg = packageName.lowercase()
      if (launchLimit > 0 && (launchesToday > launchLimit || (launchesToday == launchLimit && activeSessionPkg != cleanPkg))) {
        return RuleEvaluation(
          true,
          "Daily launch limit ($launchLimit) reached · Resets at midnight",
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          0L
        )
      }

      val sessionCapMin = item.optInt("sessionCapMin", 0)
      if (sessionCapMin > 0) {
        normalizeActiveSessionWindow(cleanPkg, now)
        val cooldownEnd = sessionCapCooldownUntil[cleanPkg] ?: 0L
        if (cooldownEnd > now) {
          return RuleEvaluation(
            true,
            "Session cap (${sessionCapMin}m) cooldown · Take a short break",
            item.optString("id"),
            item.optString("name", packageName),
            "app",
            (cooldownEnd - now) / 1000L
          )
        }
        if (activeSessionPkg == cleanPkg && activeSessionStartMs > 0L && (now - activeSessionStartMs) >= sessionCapMin * 60_000L) {
          sessionCapCooldownUntil[cleanPkg] = now + 120_000L
          activeSessionPkg = ""
          activeSessionStartMs = 0L
          return RuleEvaluation(
            true,
            "Session cap (${sessionCapMin}m) reached · 2m break",
            item.optString("id"),
            item.optString("name", packageName),
            "app",
            120L
          )
        }
      }

      val liveSessionActive = rules.optBoolean("sessionActive", false) && rules.optLong("sessionEndMs", 0L) > now
      if (liveSessionActive) {
        val rem = Math.max(0L, (rules.optLong("sessionEndMs", now) - now) / 1000L)
        return RuleEvaluation(
          true,
          "Blocked during active Focus session",
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          rem
        )
      }
      val activeWindow = activeScheduleOrTimetable(rules)
      if (activeWindow != null) {
        return RuleEvaluation(
          true,
          activeWindow.first,
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          activeWindow.second
        )
      }

      // #3 Dopamine-Loop Cooldown (Anti-Hopping): 90s cool-off across other blocked apps after any block
      if (rules.optBoolean("antiHoppingCooldownEnabled", false) &&
        lastAntiHopBlockMs > 0L &&
        now - lastAntiHopBlockMs < 90_000L &&
        packageName.lowercase() != lastAntiHopPkg
      ) {
        val hopRemSec = maxOf(1L, (90_000L - (now - lastAntiHopBlockMs)) / 1000L)
        return RuleEvaluation(
          true,
          "Anti-Hopping Shield · 90s dopamine cool-off",
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          hopRemSec
        )
      }

      // Full Block rule: when dailyLimitMin == 0 (and not whitelisted / paused / temp-unlocked),
      // block the app immediately so the UI's "FULL BLOCK" state always matches real blocking.
      if (dailyLimitMin == 0) {
        val syncedMirrorSec = if (sameDay) item.optInt("usedTodaySec", 0).toLong() else 0L
        val mirrorSec = maxOf(syncedMirrorSec, getLiveUsageTodaySec(context, packageName))
        val mirrorMin = mirrorSec / 60L
        val syncedLaunches = if (sameDay) item.optInt("launchesToday", 0) else 0
        val launches = maxOf(syncedLaunches, getNativeLaunchesToday(context, packageName))
        val mirrorMsg = if (mirrorMin > 0L || launches > 0) {
          "Blocked by your Peak rule · ${launches}× opened · ${mirrorMin}m today"
        } else {
          "Blocked by your Peak rule"
        }
        return RuleEvaluation(
          true,
          mirrorMsg,
          item.optString("id"),
          item.optString("name", packageName),
          "app",
          0L
        )
      }
      }
    }

    if (item == null && cachedAutoBlockCategories.isNotEmpty()) {
      val detectedCat = detectAppCategory(context, packageName)
      if (detectedCat != null && cachedAutoBlockCategories.contains(detectedCat)) {
        val appLabel = try {
          val pm = context.packageManager
          pm.getApplicationLabel(pm.getApplicationInfo(packageName, 0)).toString()
        } catch (_: Exception) {
          packageName.substringAfterLast('.')
        }
        return RuleEvaluation(
          true,
          "$detectedCat category auto-blocked",
          null,
          appLabel,
          "app",
          0L
        )
      }
    }

    val profileAllowOnly = rules.optBoolean("activeProfileAllowOnly", false)
    if (allowOnly) {
      val profName = rules.optString("activeProfileName", "").trim()
      val reason = if (profileAllowOnly && profName.isNotEmpty()) {
        "$profName profile (Allow-Only) active"
      } else {
        "Allow-Only Mode active"
      }
      return RuleEvaluation(
        true,
        reason,
        null,
        packageName,
        "app",
        Math.max(0L, (quickBlockUntil - now) / 1000L)
      )
    }

    return RuleEvaluation(false, "", null, packageName, "app", 0L)
  }

  fun evaluateUrlOrKeyword(context: Context, text: String): RuleEvaluation {
    if (!cachedRulesLoaded) getRulesJson(context)
    val webRules = cachedWebRules
    if (webRules.isEmpty()) return RuleEvaluation(false, "", null, "", "website", 0L)
    val rawTrimmed = text.trim()
    val normalized = rawTrimmed.lowercase()
      .removePrefix("https://")
      .removePrefix("http://")
      .removePrefix("www.")
    val now = System.currentTimeMillis()
    val rules = getRulesJson(context)
    val hardShield =
      isNightCurfewActiveNow(context) ||
        isQuickBlockActive(context) ||
        (rules.optBoolean("lockdownActive", false) && rules.optLong("lockdownUntil", 0L) > now)

    for (rule in webRules) {
      val tempUntil = rule.item.optLong("tempUnlockUntil", 0L)
      if (!hardShield && tempUntil > now) continue

      val matched = when (rule.type) {
        "url_path" -> normalized.startsWith(rule.cleanLower) || normalized.contains(rule.cleanLower)
        "regex" -> rule.regex != null && (rule.regex.containsMatchIn(normalized) || rule.regex.containsMatchIn(rawTrimmed))
        else -> normalized.contains(rule.cleanLower)
      }

      if (matched) {
        val reason = when (rule.type) {
          "url_path" -> "Blocked URL path: ${rule.rawId}"
          "regex" -> "Blocked by regex: ${rule.rawId}"
          "website" -> "Blocked website: ${rule.rawId}"
          else -> "Blocked keyword: ${rule.rawId}"
        }
        return RuleEvaluation(
          true,
          reason,
          rule.id,
          rule.name,
          rule.type,
          300L
        )
      }
    }
    return RuleEvaluation(false, "", null, "", "website", 0L)
  }

  fun shouldBlockSection(context: Context, packageName: String, section: String): Boolean {
    val item = getAppRule(context, packageName) ?: return false
    if (!item.optBoolean("isEnabled", true)) return false
    if (item.optBoolean("isWhitelisted", false)) return false
    val tempUntil = item.optLong("tempUnlockUntil", 0L)
    if (tempUntil > System.currentTimeMillis()) return false
    if (section == "reels" && item.optBoolean("blockReels", false)) return true
    if (section == "explore" && item.optBoolean("blockExplore", false)) return true
    return false
  }

  fun isPackageBlockedForNotifications(context: Context, packageName: String): Boolean {
    if (isSafePackage(packageName)) return false
    val rules = getRulesJson(context)
    // Fast O(1) skip: if app has no rule and Allow-Only Mode isn't active, never touch UsageStatsManager
    if (getAppRule(context, packageName) == null && !rules.optBoolean("allowOnlyMode", false)) {
      return false
    }
    return evaluateApp(context, packageName).blocked
  }

  fun enqueueBlockEvent(context: Context, eval: RuleEvaluation) {
    val arr = readQueue(context, KEY_EVENTS_QUEUE)
    val obj = JSONObject().apply {
      put("itemId", eval.itemId ?: JSONObject.NULL)
      put("itemName", eval.itemName)
      put("itemType", eval.itemType)
      put("reason", eval.reason)
      put("timestamp", System.currentTimeMillis())
    }
    arr.put(obj)
    val capped = if (arr.length() > 150) {
      JSONArray().apply {
        for (i in (arr.length() - 150) until arr.length()) {
          put(arr.get(i))
        }
      }
    } else arr
    hasPendingBlockEvents = true
    prefs(context).edit().putString(KEY_EVENTS_QUEUE, capped.toString()).apply()
    val nowMs = System.currentTimeMillis()
    if (nowMs - lastWidgetRefreshMs >= 15_000L) {
      lastWidgetRefreshMs = nowMs
      try {
        PeakWidgetProvider.refreshAll(context)
      } catch (_: Exception) {
      }
    }
  }

  fun drainBlockEvents(context: Context): String {
    if (!hasPendingBlockEvents) return "[]"
    hasPendingBlockEvents = false
    val raw = prefs(context).getString(KEY_EVENTS_QUEUE, "[]") ?: "[]"
    if (raw != "[]") {
      prefs(context).edit().putString(KEY_EVENTS_QUEUE, "[]").apply()
    }
    return raw
  }

  fun enqueueVaultNotification(context: Context, packageName: String, appName: String, title: String, body: String) {
    val arr = readQueue(context, KEY_VAULT_QUEUE)
    val obj = JSONObject().apply {
      put("packageName", packageName)
      put("appName", appName)
      put("title", title)
      put("body", body)
      put("timestamp", System.currentTimeMillis())
    }
    arr.put(obj)
    val capped = if (arr.length() > 150) {
      JSONArray().apply {
        for (i in (arr.length() - 150) until arr.length()) {
          put(arr.get(i))
        }
      }
    } else arr
    hasPendingVaultNotifications = true
    prefs(context).edit().putString(KEY_VAULT_QUEUE, capped.toString()).apply()
  }

  fun drainVaultNotifications(context: Context): String {
    if (!hasPendingVaultNotifications) return "[]"
    hasPendingVaultNotifications = false
    val raw = prefs(context).getString(KEY_VAULT_QUEUE, "[]") ?: "[]"
    if (raw != "[]") {
      prefs(context).edit().putString(KEY_VAULT_QUEUE, "[]").apply()
    }
    return raw
  }

  // Cognitive Digital Twin: real-time online attention model
  @Volatile private var twinSwitchCount60s: Int = 0
  @Volatile private var twinScrollBurstRate: Int = 0
  @Volatile private var twinSingleAppStartMs: Long = 0L
  @Volatile private var twinLastAppPkg: String = ""
  @Volatile private var twinLastBlockMs: Long = 0L
  @Volatile private var twinPreemptionsToday: Int = 0
  @Volatile private var twinLastPreemptPkg: String = ""
  @Volatile private var twinLastPreemptAtMs: Long = 0L
  @Volatile private var twinFlowActive: Boolean = false

  fun recordTwinSwitch(pkg: String, switchCount60s: Int) {
    val now = System.currentTimeMillis()
    twinSwitchCount60s = switchCount60s
    if (pkg != twinLastAppPkg) {
      twinLastAppPkg = pkg
      twinSingleAppStartMs = now
    } else if (twinSingleAppStartMs == 0L) {
      twinSingleAppStartMs = now
    }
    val depthSec = if (twinSingleAppStartMs > 0L) (now - twinSingleAppStartMs) / 1000L else 0L
    twinFlowActive = depthSec >= 180L && twinSwitchCount60s <= 2 && twinScrollBurstRate <= 2
  }

  fun recordTwinScrollBurst(burstCount: Int) {
    twinScrollBurstRate = burstCount
    if (burstCount >= 4) twinFlowActive = false
  }

  fun recordTwinBlockSignal() {
    twinLastBlockMs = System.currentTimeMillis()
    twinFlowActive = false
  }

  fun shouldPreemptApp(context: Context, pkg: String): Boolean {
    val item = getAppRule(context, pkg) ?: return false
    if (!item.optBoolean("isEnabled", true) || item.optBoolean("isWhitelisted", false)) return false
    val now = System.currentTimeMillis()
    if (item.optLong("tempUnlockUntil", 0L) > now) return false
    if (twinLastPreemptPkg == pkg && now - twinLastPreemptAtMs < 180_000L) return false
    val risk = computeDistractionRisk(now)
    if (risk >= 72) {
      twinLastPreemptPkg = pkg
      twinLastPreemptAtMs = now
      twinPreemptionsToday += 1
      return true
    }
    return false
  }

  private fun computeDistractionRisk(now: Long): Int {
    val switchScore = minOf(45, twinSwitchCount60s * 12)
    val scrollScore = minOf(35, twinScrollBurstRate * 8)
    val recentBlockBoost = if (twinLastBlockMs > 0L && now - twinLastBlockMs < 300_000L) 20 else 0
    val flowDampener = if (twinFlowActive) 25 else 0
    return (15 + switchScore + scrollScore + recentBlockBoost - flowDampener).coerceIn(5, 99)
  }

  fun getCognitiveTwinJson(): String {
    val now = System.currentTimeMillis()
    val depthSec = if (twinSingleAppStartMs > 0L) (now - twinSingleAppStartMs) / 1000L else 0L
    val risk = computeDistractionRisk(now)
    val cognitiveLoad = minOf(99, (twinSwitchCount60s * 14) + (twinScrollBurstRate * 9) + 18)
    val flowProb = if (twinFlowActive) {
      minOf(98, 75 + (depthSec / 60L).toInt() * 3)
    } else {
      maxOf(8, 72 - (twinSwitchCount60s * 13) - (twinScrollBurstRate * 8))
    }
    return JSONObject().apply {
      put("cognitiveLoad", cognitiveLoad)
      put("distractionRisk", risk)
      put("flowProbability", flowProb)
      put("flowActive", twinFlowActive)
      put("switchEntropy", twinSwitchCount60s)
      put("sessionDepthSec", depthSec)
      put("preemptionsToday", twinPreemptionsToday)
    }.toString()
  }

  private fun detectAppCategory(context: Context, pkg: String): String? {
    val cached = appCategoryCache[pkg]
    if (cached != null) return cached.ifEmpty { null }
    val low = pkg.lowercase()
    val map = listOf(
      "Social" to listOf("instagram", "facebook", "katana", "twitter", "reddit", "snapchat", "threads", "pinterest", "tumblr", "linkedin", "discord", "telegram", "bumble", "tinder"),
      "Video" to listOf("youtube", "tiktok", "musically", "netflix", "primevideo", "hotstar", "disney", "twitch", "vimeo", "dailymotion", "hulu", "jiocinema", "zee5", "sonyliv", "mxplayer"),
      "Games" to listOf("game", "pubg", "freefire", "supercell", "clash", "roblox", "minecraft", "callofduty", "brawlstars", "candycrush", "genshin", "valorant", "bgmi", "ludo", "chess", "epicgames"),
      "Shopping" to listOf("amazon", "flipkart", "myntra", "meesho", "ajio", "nykaa", "ebay", "shopify", "temu", "shein", "aliexpress", "walmart", "target", "etsy", "zara"),
      "News" to listOf("news", "flipboard", "feedly", "inshorts", "dailyhunt", "nytimes", "bbc", "cnn", "reuters", "theguardian", "timesofindia", "ndtv", "substack", "medium")
    )
    for ((cat, words) in map) {
      if (words.any { low.contains(it) }) {
        appCategoryCache[pkg] = cat
        return cat
      }
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      try {
        val info = context.packageManager.getApplicationInfo(pkg, 0)
        val osCat = when (info.category) {
          android.content.pm.ApplicationInfo.CATEGORY_GAME -> "Games"
          android.content.pm.ApplicationInfo.CATEGORY_SOCIAL -> "Social"
          android.content.pm.ApplicationInfo.CATEGORY_VIDEO -> "Video"
          android.content.pm.ApplicationInfo.CATEGORY_NEWS -> "News"
          else -> null
        }
        if (osCat != null) {
          appCategoryCache[pkg] = osCat
          return osCat
        }
      } catch (_: Exception) {
      }
    }
    appCategoryCache[pkg] = ""
    return null
  }

  fun registerNewAppInstall(context: Context, packageName: String) {
    if (packageName == context.packageName || isSafePackage(packageName)) return
    val rules = getRulesJson(context)
    val autoAll = rules.optBoolean("newAppAutoBlock", false)
    val catArr = rules.optJSONArray("autoBlockCategories") ?: JSONArray()
    val detectedCat = detectAppCategory(context, packageName)
    var categoryMatched = false
    if (detectedCat != null) {
      for (i in 0 until catArr.length()) {
        if (catArr.optString(i) == detectedCat) {
          categoryMatched = true
          break
        }
      }
    }
    if (!autoAll && !categoryMatched) return

    val items = rules.optJSONArray("blockedItems") ?: JSONArray()
    for (i in 0 until items.length()) {
      val existing = items.optJSONObject(i) ?: continue
      if (existing.optString("identifier") == packageName) return
    }
    val entry = JSONObject().apply {
      put("id", "new_${System.currentTimeMillis()}")
      put("type", "app")
      put("name", packageName.substringAfterLast('.'))
      put("identifier", packageName)
      put("category", detectedCat ?: "Other")
      put("isEnabled", true)
      put("installedAt", System.currentTimeMillis())
    }
    items.put(entry)
    rules.put("blockedItems", items)
    saveRules(context, rules.toString())
    PeakWidgetProvider.refreshAll(context)
  }

  private fun readQueue(context: Context, key: String): JSONArray {
    val raw = prefs(context).getString(key, "[]") ?: "[]"
    return try {
      JSONArray(raw)
    } catch (_: Exception) {
      JSONArray()
    }
  }
}
