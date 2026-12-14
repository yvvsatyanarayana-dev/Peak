package expo.modules.focuslockblocker

import kotlin.math.pow

/**
 * Pure standout blocking rules (no Android imports, directly testable).
 * Implements: Scroll budget, Fading screen dim alpha, Shorts eject,
 * Shrinking weekly limit, Breathing pause, Growing unlock wait, and Clock-proof timer.
 */
data class StandoutRule(
  val blocked: Boolean = false,
  val dailyLimitMin: Int = 0,
  val maxOpens: Int = 0,
  val swipeBudget: Int = 0,
  val blockShorts: Boolean = false,
  val pauseSec: Int = 0,
  val taperPercent: Int = 0,
  val taperStartDay: Long = 0
)

data class StandoutUsage(
  var usedMs: Long = 0,
  var opens: Int = 0,
  var swipes: Int = 0,
  var unlocks: Int = 0,
  var unlockUntil: Long = 0,
  var passUntil: Long = 0
)

data class ClockProofFocus(
  val wallEnd: Long,
  val elapsedEnd: Long,
  val boot: Int,
  val strict: Boolean
) {
  fun remainingMs(wall: Long, elapsed: Long, currentBoot: Int): Long =
    maxOf(0L, if (currentBoot == boot) elapsedEnd - elapsed else wallEnd - wall)
}

sealed class StandoutDecision {
  object Allow : StandoutDecision()
  data class Block(val reason: String, val canUnlock: Boolean) : StandoutDecision()
  data class Pause(val seconds: Int) : StandoutDecision()
  data class Dim(val alpha: Float) : StandoutDecision()
  object LeaveShorts : StandoutDecision()
}

object StandoutEngine {
  fun limitMinutes(r: StandoutRule, epochDay: Long): Int {
    if (r.dailyLimitMin == 0 || r.taperPercent == 0) return r.dailyLimitMin
    val weeks = maxOf(0L, epochDay - r.taperStartDay) / 7
    val factor = (1 - r.taperPercent / 100.0).pow(weeks.toDouble())
    return maxOf(5, (r.dailyLimitMin * factor).toInt()).coerceAtMost(r.dailyLimitMin)
  }

  // Growing unlock wait: 30s -> 60s -> 120s -> 240s -> 300s
  fun unlockWaitSec(unlocks: Int): Int =
    minOf(300, 30 * (1 shl unlocks.coerceIn(0, 4)))

  fun decide(
    rule: StandoutRule?,
    u: StandoutUsage,
    epochDay: Long,
    nowWall: Long,
    focusActive: Boolean,
    inSchedule: Boolean,
    strict: Boolean,
    onShorts: Boolean
  ): StandoutDecision {
    if (rule == null) return StandoutDecision.Allow

    val isStrict = focusActive && strict
    val unlocked = !isStrict && nowWall < u.unlockUntil

    if (!unlocked) {
      if (rule.blocked && (focusActive || inSchedule)) {
        return StandoutDecision.Block("Focus time", !isStrict)
      }
      val limit = limitMinutes(rule, epochDay)
      if (limit > 0 && u.usedMs >= limit * 60_000L) {
        return StandoutDecision.Block("Daily limit of $limit min reached", !isStrict)
      }
      if (rule.maxOpens > 0 && u.opens > rule.maxOpens) {
        return StandoutDecision.Block("Opened ${rule.maxOpens} times today", !isStrict)
      }
      if (rule.swipeBudget > 0 && u.swipes >= rule.swipeBudget) {
        return StandoutDecision.Block("Scroll budget used up", !isStrict)
      }
    }

    if (rule.blockShorts && onShorts) return StandoutDecision.LeaveShorts
    if (rule.pauseSec > 0 && nowWall >= u.passUntil) return StandoutDecision.Pause(rule.pauseSec)

    // Fading screen after 50% of scroll budget is used
    if (rule.swipeBudget > 0) {
      val used = u.swipes.toFloat() / rule.swipeBudget
      if (used > 0.5f) return StandoutDecision.Dim(minOf(0.7f, (used - 0.5f) * 1.4f))
    }

    return StandoutDecision.Allow
  }
}
