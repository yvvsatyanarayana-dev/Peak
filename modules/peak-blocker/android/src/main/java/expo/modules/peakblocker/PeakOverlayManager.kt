package expo.modules.peakblocker

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

object PeakOverlayManager {
  private var overlayView: View? = null
  private var currentPkg: String? = null
  private var currentTitle: String? = null
  private var dimVeilView: View? = null
  private var countdownPill: TextView? = null
  private var countdownRunnable: Runnable? = null
  private var regretCountdownRunnable: Runnable? = null
  private var blockCountdownRunnable: Runnable? = null
  private var studyPill: LinearLayout? = null
  private var studyPillDotView: View? = null
  private var studyPillLabelView: TextView? = null
  private var studyPillClockView: TextView? = null
  private var studyPillProgressFill: View? = null
  private var studyPillProgressTrack: View? = null
  private var studyPillDrawer: LinearLayout? = null
  private var studyPillPctView: TextView? = null
  private var studyPillOpenBtn: TextView? = null
  private var studyPillHideBtn: TextView? = null
  private var studyPillExpanded = false
  private var studyPillExpandedAtMs = 0L
  private var studyPillThemeKey = ""
  private var studyPillRunnable: Runnable? = null
  @Volatile private var activeStudyPillEndMs = 0L
  @Volatile private var activeStudyPillLabel = ""
  @Volatile private var dismissedStudyPillEndMs = 0L
  @Volatile private var dismissedStudyPillLabel = ""
  @Volatile private var dismissCooldownUntil = 0L
  @Volatile private var dismissCooldownPkg: String? = null
  @Volatile private var shownAtMs = 0L
  private val handler = Handler(Looper.getMainLooper())

  fun isShowing(): Boolean = overlayView != null
  fun isStudyPillShowing(): Boolean = studyPill != null
  fun isInCooldown(pkg: String? = null): Boolean =
    System.currentTimeMillis() < dismissCooldownUntil &&
      (pkg == null || dismissCooldownPkg == null || dismissCooldownPkg == pkg)
  fun isJustShown(windowMs: Long = 700L): Boolean =
    overlayView != null && (System.currentTimeMillis() - shownAtMs) < windowMs

  /**
   * Non-touchable floating pill showing remaining temp-unlock time.
   * Respects system insets and never interferes with touches or navigation gestures.
   */
  fun showTempCountdown(context: Context, label: String, untilMs: Long) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) return
    handler.post {
      val remSec = ((untilMs - System.currentTimeMillis()) / 1000L)
      if (remSec <= 0L) {
        hideTempCountdownInternal(context)
        return@post
      }
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      val density = context.resources.displayMetrics.density
      fun dp(v: Int): Int = (v * density).toInt()

      val pill = countdownPill ?: TextView(context).apply {
        setTextColor(Color.WHITE)
        textSize = 11f
        typeface = Typeface.DEFAULT_BOLD
        letterSpacing = 0.08f
        gravity = Gravity.CENTER
        setPadding(dp(14), dp(6), dp(14), dp(6))
        background = GradientDrawable().apply {
          setColor(Color.argb(225, 11, 11, 14))
          cornerRadius = dp(999).toFloat()
          setStroke(dp(1), Color.rgb(63, 63, 70))
        }
      }.also { view ->
        val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
          @Suppress("DEPRECATION")
          WindowManager.LayoutParams.TYPE_PHONE
        }
        val params = WindowManager.LayoutParams(
          WindowManager.LayoutParams.WRAP_CONTENT,
          WindowManager.LayoutParams.WRAP_CONTENT,
          layoutType,
          WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
          PixelFormat.TRANSLUCENT
        ).apply {
          gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
          y = dp(10)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            fitInsetsTypes = android.view.WindowInsets.Type.statusBars() or android.view.WindowInsets.Type.displayCutout()
          }
        }
        try {
          wm.addView(view, params)
          countdownPill = view
        } catch (_: Exception) {
          countdownPill = null
          return@post
        }
      }

      countdownRunnable?.let { handler.removeCallbacks(it) }
      val pm = context.getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
      val task = object : Runnable {
        override fun run() {
          val left = (untilMs - System.currentTimeMillis()) / 1000L
          if (left <= 0L) {
            hideTempCountdownInternal(context)
            return
          }
          // Battery Saver: pause countdown ticks while screen is off
          if (pm?.isInteractive == false) {
            hideTempCountdownInternal(context)
            return
          }
          pill.text = String.format("%s · %02d:%02d", label, left / 60L, left % 60L)
          handler.postDelayed(this, 1000L)
        }
      }
      countdownRunnable = task
      handler.post(task)
    }
  }

  private fun resolveAccentColor(isDark: Boolean, accentPreset: String): Int {
    return when (accentPreset) {
      "emerald" -> Color.rgb(16, 185, 129)
      "cyan" -> Color.rgb(14, 165, 233)
      "amber" -> Color.rgb(245, 158, 11)
      "crimson" -> Color.rgb(239, 68, 68)
      else -> if (isDark) Color.WHITE else Color.rgb(9, 9, 11)
    }
  }

  /**
   * Theme-matched, draggable, tappable always-on-top Focus Timer pill shown when PEAK is closed/backgrounded.
   */
  fun showStudyPill(
    context: Context,
    label: String,
    untilMs: Long,
    isDark: Boolean,
    accentPreset: String,
    totalMs: Long = 25 * 60_000L,
    forceShow: Boolean = false
  ) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) return
    handler.post {
      val remSec = (untilMs - System.currentTimeMillis()) / 1000L
      if (remSec <= 0L) {
        dismissedStudyPillEndMs = 0L
        dismissedStudyPillLabel = ""
        hideStudyPillInternal(context)
        return@post
      }
      if (forceShow) {
        dismissedStudyPillEndMs = 0L
        dismissedStudyPillLabel = ""
      } else if (
        dismissedStudyPillEndMs > 0L &&
        kotlin.math.abs(untilMs - dismissedStudyPillEndMs) <= 10_000L &&
        label == dismissedStudyPillLabel
      ) {
        return@post
      } else if (
        dismissedStudyPillEndMs > 0L &&
        (kotlin.math.abs(untilMs - dismissedStudyPillEndMs) > 10_000L || label != dismissedStudyPillLabel)
      ) {
        dismissedStudyPillEndMs = 0L
        dismissedStudyPillLabel = ""
      }
      val cleanLabel = label.trim().ifEmpty { "FOCUS" }
      if (
        studyPill != null &&
        studyPillRunnable != null &&
        kotlin.math.abs(activeStudyPillEndMs - untilMs) <= 2_000L &&
        activeStudyPillLabel == cleanLabel &&
        studyPillThemeKey == "$isDark:$accentPreset"
      ) {
        return@post
      }
      activeStudyPillEndMs = untilMs
      activeStudyPillLabel = cleanLabel
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      val dm = context.resources.displayMetrics
      val density = dm.density
      fun dp(v: Int): Int = (v * density).toInt()

      val accentCol = resolveAccentColor(isDark, accentPreset)
      val bgCol = if (isDark) Color.argb(244, 11, 11, 14) else Color.argb(248, 255, 255, 255)
      val borderCol = if (isDark) Color.rgb(38, 38, 46) else Color.rgb(224, 224, 230)
      val textCol = if (isDark) Color.WHITE else Color.rgb(9, 9, 11)
      val mutedCol = if (isDark) Color.rgb(161, 161, 170) else Color.rgb(113, 113, 122)
      val trackCol = if (isDark) Color.rgb(39, 39, 42) else Color.rgb(228, 228, 231)
      val chipBg = if (isDark) Color.rgb(24, 24, 27) else Color.rgb(244, 244, 245)
      val accentSoftBg = Color.argb(28, Color.red(accentCol), Color.green(accentCol), Color.blue(accentCol))

      var pill = studyPill
      if (pill == null) {
        val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
          @Suppress("DEPRECATION")
          WindowManager.LayoutParams.TYPE_PHONE
        }
        val params = WindowManager.LayoutParams(
          WindowManager.LayoutParams.WRAP_CONTENT,
          WindowManager.LayoutParams.WRAP_CONTENT,
          layoutType,
          WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
          PixelFormat.TRANSLUCENT
        ).apply {
          gravity = Gravity.TOP or Gravity.END
          x = dp(12)
          y = dp(44)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            fitInsetsTypes = android.view.WindowInsets.Type.statusBars() or android.view.WindowInsets.Type.displayCutout()
          }
        }

        val dot = View(context).apply {
          layoutParams = LinearLayout.LayoutParams(dp(6), dp(6)).apply {
            marginEnd = dp(6)
          }
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(accentCol)
          }
        }
        val lblView = TextView(context).apply {
          textSize = 10.5f
          typeface = Typeface.DEFAULT_BOLD
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
          maxWidth = dp(86)
          setTextColor(mutedCol)
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
          ).apply { marginEnd = dp(6) }
        }
        val clkView = TextView(context).apply {
          textSize = 12f
          typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
          setTextColor(textCol)
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
          ).apply { marginEnd = dp(6) }
        }
        val pctView = TextView(context).apply {
          textSize = 9f
          typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
          setTextColor(accentCol)
          setPadding(dp(5), dp(2), dp(5), dp(2))
          background = GradientDrawable().apply {
            setColor(accentSoftBg)
            cornerRadius = dp(6).toFloat()
          }
        }
        val topRow = LinearLayout(context).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          addView(dot)
          addView(lblView)
          addView(clkView)
          addView(pctView)
        }

        val progFill = View(context).apply {
          layoutParams = LinearLayout.LayoutParams(dp(24), dp(2))
          background = GradientDrawable().apply {
            setColor(accentCol)
            cornerRadius = dp(1).toFloat()
          }
        }
        val progTrack = LinearLayout(context).apply {
          orientation = LinearLayout.HORIZONTAL
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(2)
          ).apply { topMargin = dp(4) }
          background = GradientDrawable().apply {
            setColor(trackCol)
            cornerRadius = dp(1).toFloat()
          }
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            clipToOutline = true
          }
          addView(progFill)
        }
        val openBtn = TextView(context).apply {
          text = "OPEN"
          textSize = 10f
          typeface = Typeface.DEFAULT_BOLD
          setTextColor(if (isDark && accentPreset == "white") Color.BLACK else Color.WHITE)
          setPadding(dp(9), dp(4), dp(9), dp(4))
          background = GradientDrawable().apply {
            setColor(accentCol)
            cornerRadius = dp(8).toFloat()
          }
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
          ).apply { marginEnd = dp(5) }
          setOnClickListener {
            studyPillExpanded = false
            studyPillDrawer?.visibility = View.GONE
            try {
              val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
              if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                context.startActivity(launch)
              }
            } catch (_: Exception) {}
          }
          isClickable = true
        }
        val hideBtn = TextView(context).apply {
          text = "HIDE"
          textSize = 10f
          typeface = Typeface.DEFAULT_BOLD
          setTextColor(mutedCol)
          setPadding(dp(8), dp(4), dp(8), dp(4))
          background = GradientDrawable().apply {
            setColor(chipBg)
            cornerRadius = dp(8).toFloat()
          }
          isClickable = true
          setOnClickListener {
            dismissedStudyPillEndMs = activeStudyPillEndMs
            dismissedStudyPillLabel = activeStudyPillLabel
            hideStudyPillInternal(context)
          }
        }
        val drawer = LinearLayout(context).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          visibility = View.GONE
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
          ).apply { topMargin = dp(6) }
          addView(openBtn)
          addView(hideBtn)
        }

        val container = LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          setPadding(dp(10), dp(6), dp(10), dp(6))
          elevation = dp(10).toFloat()
          background = GradientDrawable().apply {
            setColor(bgCol)
            cornerRadius = dp(14).toFloat()
            setStroke(dp(1).coerceAtLeast(1), borderCol)
          }
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            outlineProvider = ViewOutlineProvider.BACKGROUND
            clipToOutline = true
          }
          addView(topRow)
          addView(progTrack)
          addView(drawer)
        }

        var startX = 0
        var startY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false
        container.setOnTouchListener { _, ev ->
          when (ev.action) {
            MotionEvent.ACTION_DOWN -> {
              startX = params.x
              startY = params.y
              touchX = ev.rawX
              touchY = ev.rawY
              moved = false
              true
            }
            MotionEvent.ACTION_MOVE -> {
              val dx = (touchX - ev.rawX).toInt()
              val dy = (ev.rawY - touchY).toInt()
              if (kotlin.math.abs(dx) > dp(4) || kotlin.math.abs(dy) > dp(4)) moved = true
              params.x = (startX + dx).coerceIn(dp(6), (dm.widthPixels - container.width - dp(6)).coerceAtLeast(dp(6)))
              params.y = (startY + dy).coerceAtLeast(dp(8))
              try { wm.updateViewLayout(container, params) } catch (_: Exception) {}
              true
            }
            MotionEvent.ACTION_UP -> {
              if (moved) {
                // Magnetic snap to nearest horizontal screen edge
                val maxX = (dm.widthPixels - container.width - dp(12)).coerceAtLeast(dp(12))
                params.x = if (params.x < maxX / 2) dp(12) else maxX
                try { wm.updateViewLayout(container, params) } catch (_: Exception) {}
              } else {
                studyPillExpanded = !studyPillExpanded
                studyPillExpandedAtMs = System.currentTimeMillis()
                drawer.visibility = if (studyPillExpanded) View.VISIBLE else View.GONE
              }
              true
            }
            else -> false
          }
        }

        try {
          wm.addView(container, params)
          studyPill = container
          studyPillDotView = dot
          studyPillLabelView = lblView
          studyPillClockView = clkView
          studyPillProgressFill = progFill
          studyPillProgressTrack = progTrack
          studyPillDrawer = drawer
          studyPillPctView = pctView
          studyPillOpenBtn = openBtn
          studyPillHideBtn = hideBtn
          studyPillThemeKey = "$isDark:$accentPreset"
          pill = container
        } catch (_: Exception) {
          studyPill = null
          return@post
        }
      } else if (studyPillThemeKey != "$isDark:$accentPreset") {
        studyPillThemeKey = "$isDark:$accentPreset"
        pill.background = GradientDrawable().apply {
          setColor(bgCol)
          cornerRadius = dp(14).toFloat()
          setStroke(dp(1).coerceAtLeast(1), borderCol)
        }
        studyPillDotView?.background = GradientDrawable().apply {
          shape = GradientDrawable.OVAL
          setColor(accentCol)
        }
        studyPillLabelView?.setTextColor(mutedCol)
        studyPillClockView?.setTextColor(textCol)
        studyPillPctView?.setTextColor(accentCol)
        studyPillPctView?.background = GradientDrawable().apply {
          setColor(accentSoftBg)
          cornerRadius = dp(6).toFloat()
        }
        studyPillProgressTrack?.background = GradientDrawable().apply {
          setColor(trackCol)
          cornerRadius = dp(1).toFloat()
        }
        studyPillProgressFill?.background = GradientDrawable().apply {
          setColor(accentCol)
          cornerRadius = dp(1).toFloat()
        }
        studyPillOpenBtn?.setTextColor(if (isDark && accentPreset == "white") Color.BLACK else Color.WHITE)
        studyPillOpenBtn?.background = GradientDrawable().apply {
          setColor(accentCol)
          cornerRadius = dp(8).toFloat()
        }
        studyPillHideBtn?.setTextColor(mutedCol)
        studyPillHideBtn?.background = GradientDrawable().apply {
          setColor(chipBg)
          cornerRadius = dp(8).toFloat()
        }
      }

      studyPillLabelView?.text = cleanLabel

      val safeTotalMs = totalMs.coerceAtLeast(60_000L)
      studyPillRunnable?.let { handler.removeCallbacks(it) }
      val pm = context.getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
      val task = object : Runnable {
        override fun run() {
          val nowMs = System.currentTimeMillis()
          val leftMs = untilMs - nowMs
          val left = leftMs / 1000L
          if (left <= 0L || pm?.isInteractive == false) {
            hideStudyPillInternal(context)
            return
          }
          if (studyPillExpanded && nowMs - studyPillExpandedAtMs > 6000L) {
            studyPillExpanded = false
            studyPillDrawer?.visibility = View.GONE
          }
          studyPillDotView?.alpha = if (left % 2L == 0L) 1.0f else 0.35f
          val hrs = left / 3600L
          val mins = (left % 3600L) / 60L
          val secs = left % 60L
          studyPillClockView?.text = if (hrs > 0L) {
            String.format("%d:%02d:%02d", hrs, mins, secs)
          } else {
            String.format("%02d:%02d", mins, secs)
          }
          val progress = (1f - (leftMs.toFloat() / safeTotalMs.toFloat())).coerceIn(0.05f, 1f)
          studyPillPctView?.text = "${(progress * 100).toInt()}%"
          val trackW = studyPillProgressTrack?.width ?: 0
          if (trackW > 0) {
            val nextW = (trackW * progress).toInt().coerceAtLeast(dp(4))
            val fill = studyPillProgressFill
            val lp = fill?.layoutParams
            if (fill != null && lp != null && lp.width != nextW) {
              lp.width = nextW
              fill.layoutParams = lp
            }
          }
          handler.postDelayed(this, 1000L)
        }
      }
      studyPillRunnable = task
      handler.post(task)
    }
  }

  private fun hideStudyPillInternal(context: Context) {
    studyPillRunnable?.let { handler.removeCallbacks(it) }
    studyPillRunnable = null
    studyPillExpanded = false
    val view = studyPill ?: return
    try {
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      wm.removeView(view)
    } catch (_: Exception) {}
    studyPill = null
    studyPillDotView = null
    studyPillLabelView = null
    studyPillClockView = null
    studyPillProgressFill = null
    studyPillProgressTrack = null
    studyPillDrawer = null
    studyPillPctView = null
    studyPillOpenBtn = null
    studyPillHideBtn = null
  }

  fun hideStudyPill(context: Context) {
    if (studyPill == null && studyPillRunnable == null) return
    handler.post { hideStudyPillInternal(context) }
  }

  private fun hideTempCountdownInternal(context: Context) {
    countdownRunnable?.let { handler.removeCallbacks(it) }
    countdownRunnable = null
    val view = countdownPill ?: return
    try {
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      wm.removeView(view)
    } catch (_: Exception) {}
    countdownPill = null
  }

  fun hideTempCountdown(context: Context) {
    if (countdownPill == null && countdownRunnable == null) return
    handler.post { hideTempCountdownInternal(context) }
  }

  fun setDimVeil(context: Context, alpha: Float) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) return
    handler.post {
      if (alpha <= 0.01f) {
        removeDimVeilInternal(context)
        return@post
      }
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      val existing = dimVeilView
      if (existing != null) {
        existing.alpha = alpha.coerceIn(0f, 0.65f)
        return@post
      }
      val veil = View(context).apply {
        setBackgroundColor(Color.BLACK)
        this.alpha = alpha.coerceIn(0f, 0.65f)
      }
      val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
      } else {
        @Suppress("DEPRECATION")
        WindowManager.LayoutParams.TYPE_PHONE
      }
      val params = WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.MATCH_PARENT,
        layoutType,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
        PixelFormat.TRANSLUCENT
      )
      try {
        wm.addView(veil, params)
        dimVeilView = veil
      } catch (_: Exception) {
        dimVeilView = null
      }
    }
  }

  private fun removeDimVeilInternal(context: Context) {
    val veil = dimVeilView ?: return
    try {
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      wm.removeView(veil)
    } catch (_: Exception) {
    }
    dimVeilView = null
  }

  fun show(context: Context, pkg: String, title: String, reason: String, remainingSec: Long) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
      return
    }
    if (isInCooldown(pkg)) return

    val rules = PeakRuleEngine.getRulesJson(context)
    val isDark = rules.optBoolean("isDarkTheme", true)
    val accentPreset = rules.optString("accentPreset", "white")
    val accentColor = resolveAccentColor(isDark, accentPreset)
    val personalMsg = rules.optString("personalMessage", "").trim()

    val bgColor = if (isDark) Color.parseColor("#000000") else Color.parseColor("#F4F4F5")
    val cardBg = if (isDark) Color.parseColor("#0C0C0E") else Color.parseColor("#FFFFFF")
    val cardBorder = if (accentPreset != "white") accentColor else if (isDark) Color.parseColor("#24242A") else Color.parseColor("#E4E4E7")
    val textPrimary = if (isDark) Color.parseColor("#FAFAFA") else Color.parseColor("#09090B")
    val textSecondary = if (isDark) Color.parseColor("#C4C4CC") else Color.parseColor("#52525B")
    val textMuted = if (isDark) Color.parseColor("#8E8E98") else Color.parseColor("#71717A")
    val btnBg = if (isDark) Color.parseColor("#FFFFFF") else Color.parseColor("#09090B")
    val btnFg = if (isDark) Color.parseColor("#000000") else Color.parseColor("#FFFFFF")

    handler.post {
      if (isInCooldown(pkg)) return@post
      // Do NOT recreate the overlay if it is already displaying for this exact app & block reason
      // (allows real blocks to replace a transient Cognitive Twin 3s pause!).
      if (overlayView != null && currentPkg == pkg && currentTitle == title) return@post
      hideInternal(context)
      removeDimVeilInternal(context)
      currentTitle = title

      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      val density = context.resources.displayMetrics.density
      fun dp(v: Int): Int = (v * density).toInt()

      val root = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setBackgroundColor(bgColor)
        setPadding(dp(20), dp(40), dp(20), dp(40))
      }

      val card = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        background = GradientDrawable().apply {
          setColor(cardBg)
          cornerRadius = dp(24).toFloat()
          setStroke(dp(1), cardBorder)
        }
        setPadding(dp(24), dp(32), dp(24), dp(24))
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT
        )
      }

      val wordmark = TextView(context).apply {
        text = "PEAK  ·  SHIELD"
        setTextColor(if (accentPreset != "white") accentColor else textMuted)
        textSize = 10f
        typeface = Typeface.DEFAULT_BOLD
        letterSpacing = 0.22f
        gravity = Gravity.CENTER
      }

      val heading = TextView(context).apply {
        text = title
        setTextColor(textPrimary)
        textSize = 26f
        typeface = Typeface.DEFAULT_BOLD
        gravity = Gravity.CENTER
        setPadding(0, dp(16), 0, dp(8))
      }

      val sub = TextView(context).apply {
        text = reason
        setTextColor(textSecondary)
        textSize = 13f
        gravity = Gravity.CENTER
        setPadding(0, 0, 0, dp(18))
      }

      card.addView(wordmark)
      card.addView(heading)
      card.addView(sub)

      if (personalMsg.isNotEmpty()) {
        val quoteBox = TextView(context).apply {
          text = "“$personalMsg”"
          setTextColor(textPrimary)
          textSize = 13f
          typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
          gravity = Gravity.CENTER
          background = GradientDrawable().apply {
            setColor(if (isDark) Color.parseColor("#16161B") else Color.parseColor("#F0F0F2"))
            cornerRadius = dp(14).toFloat()
          }
          setPadding(dp(16), dp(12), dp(16), dp(12))
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
          ).apply {
            bottomMargin = dp(18)
          }
        }
        card.addView(quoteBox)
      }

      val blockedRule = PeakRuleEngine.getAppRule(context, pkg)
      val sameDay = blockedRule != null && PeakRuleEngine.isItemUsageFromToday(blockedRule)
      val regretEnabled = rules.optBoolean("regretReplayEnabled", true)
      val regretsArr = blockedRule?.optJSONArray("recentRegrets")
      val usedTodayMin = maxOf(
        if (sameDay) (blockedRule?.optInt("usedTodaySec", 0) ?: 0).toLong() else 0L,
        PeakRuleEngine.getLiveUsageTodaySec(context, pkg)
      ) / 60L
      val launchesToday = maxOf(
        if (sameDay) (blockedRule?.optInt("launchesToday", 0) ?: 0) else 0,
        PeakRuleEngine.getNativeLaunchesToday(context, pkg)
      )
      val hasRegretData =
        regretEnabled &&
          blockedRule != null &&
          ((regretsArr != null && regretsArr.length() > 0) || usedTodayMin > 0 || launchesToday > 0)

      if (hasRegretData) {
        val regretText = buildString {
          append("REGRET REPLAY · ${launchesToday}× TODAY · ${usedTodayMin}M LOST")
          if (regretsArr != null && regretsArr.length() > 0) {
            for (i in 0 until minOf(3, regretsArr.length())) {
              val line = regretsArr.optString(i, "").trim()
              if (line.isNotEmpty()) append("\n• ").append(line)
            }
          }
        }
        val regretBox = TextView(context).apply {
          text = regretText
          setTextColor(textSecondary)
          textSize = 11.5f
          background = GradientDrawable().apply {
            setColor(if (isDark) Color.parseColor("#131318") else Color.parseColor("#F3F3F6"))
            setStroke(dp(1).coerceAtLeast(1), cardBorder)
            cornerRadius = dp(14).toFloat()
          }
          setPadding(dp(14), dp(10), dp(14), dp(10))
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
          ).apply {
            bottomMargin = dp(14)
          }
        }
        card.addView(regretBox)
      }

      if (remainingSec > 0) {
        val endAtMs = System.currentTimeMillis() + remainingSec * 1000L
        fun formatCountdown(sec: Long): String {
          val s = maxOf(0L, sec)
          val h = s / 3600L
          val m = (s % 3600L) / 60L
          val r = s % 60L
          return if (h > 0L) String.format("%d:%02d:%02d", h, m, r) else String.format("%02d:%02d", m, r)
        }
        val timerView = TextView(context).apply {
          text = formatCountdown(remainingSec)
          setTextColor(textPrimary)
          textSize = 40f
          typeface = Typeface.DEFAULT_BOLD
          gravity = Gravity.CENTER
          setPadding(0, dp(4), 0, dp(22))
        }
        card.addView(timerView)

        val tickTask = object : Runnable {
          override fun run() {
            if (overlayView == null) return
            val left = (endAtMs - System.currentTimeMillis() + 999L) / 1000L
            if (left <= 0L) {
              hideInternal(context)
              return
            }
            timerView.text = formatCountdown(left)
            handler.postDelayed(this, 1000L)
          }
        }
        blockCountdownRunnable = tickTask
        handler.postDelayed(tickTask, 1000L)
      }

      val backBtn = Button(context).apply {
        text = "Go Back (Keep Streak Safe)"
        isAllCaps = false
        setTextColor(btnFg)
        textSize = 14f
        typeface = Typeface.DEFAULT_BOLD
        background = GradientDrawable().apply {
          setColor(btnBg)
          cornerRadius = dp(16).toFloat()
        }
        setPadding(dp(20), dp(14), dp(20), dp(14))
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          dp(50)
        )
        setOnClickListener {
          dismissCooldownPkg = currentPkg ?: pkg
          dismissCooldownUntil = System.currentTimeMillis() + 1200L
          hideInternal(context)
          try {
            val home = Intent(Intent.ACTION_MAIN).apply {
              addCategory(Intent.CATEGORY_HOME)
              flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            context.startActivity(home)
          } catch (_: Exception) {
          }
        }
      }

      val openPeakBtn = Button(context).apply {
        text = "Open Peak"
        isAllCaps = false
        setTextColor(textSecondary)
        textSize = 13f
        typeface = Typeface.DEFAULT_BOLD
        background = GradientDrawable().apply {
          setColor(Color.TRANSPARENT)
        }
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          dp(42)
        ).apply {
          topMargin = dp(8)
        }
        setOnClickListener {
          dismissCooldownPkg = currentPkg ?: pkg
          dismissCooldownUntil = System.currentTimeMillis() + 1200L
          hideInternal(context)
          try {
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
            if (launch != null) {
              launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
              context.startActivity(launch)
            }
          } catch (_: Exception) {
          }
        }
      }

      card.addView(backBtn)

      if (rules.optBoolean("boredomDeckEnabled", true)) {
        val microArr = rules.optJSONArray("microActions")
        val microTask = microArr?.optString(0, "")?.trim()?.ifEmpty { null }
          ?: "Take 5 slow breaths (30s reset)"
        val microBtn = Button(context).apply {
          text = "30s Micro-Task · $microTask"
          isAllCaps = false
          setTextColor(textPrimary)
          textSize = 12.5f
          typeface = Typeface.DEFAULT_BOLD
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
          background = GradientDrawable().apply {
            setColor(if (isDark) Color.parseColor("#16161D") else Color.parseColor("#F1F1F5"))
            setStroke(dp(1).coerceAtLeast(1), cardBorder)
            cornerRadius = dp(14).toFloat()
          }
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(44)
          ).apply {
            topMargin = dp(8)
          }
          setOnClickListener {
            dismissCooldownPkg = currentPkg ?: pkg
            dismissCooldownUntil = System.currentTimeMillis() + 1200L
            hideInternal(context)
            try {
              val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
              if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                context.startActivity(launch)
              }
            } catch (_: Exception) {
            }
          }
        }
        card.addView(microBtn)
      }

      val subPkg = blockedRule?.optString("redirectPackage", "")?.trim() ?: ""
      val subName = blockedRule?.optString("redirectName", "")?.trim()?.ifEmpty { "Substitute App" } ?: "Substitute App"
      if (subPkg.isNotEmpty()) {
        val subBtn = Button(context).apply {
          text = "Open $subName Instead"
          isAllCaps = false
          setTextColor(textPrimary)
          textSize = 13.5f
          typeface = Typeface.DEFAULT_BOLD
          background = GradientDrawable().apply {
            setColor(if (isDark) Color.parseColor("#18181F") else Color.parseColor("#EFEFF3"))
            setStroke(dp(1).coerceAtLeast(1), cardBorder)
            cornerRadius = dp(14).toFloat()
          }
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(46)
          ).apply {
            topMargin = dp(8)
          }
          setOnClickListener {
            dismissCooldownPkg = currentPkg ?: pkg
            dismissCooldownUntil = System.currentTimeMillis() + 1200L
            hideInternal(context)
            try {
              val subIntent = context.packageManager.getLaunchIntentForPackage(subPkg)
              if (subIntent != null) {
                subIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(subIntent)
              }
            } catch (_: Exception) {
            }
          }
        }
        card.addView(subBtn)
      }

      card.addView(openPeakBtn)

      regretCountdownRunnable?.let { handler.removeCallbacks(it) }
      regretCountdownRunnable = null
      if (regretEnabled) {
        var gateLeft = 5
        openPeakBtn.isEnabled = false
        openPeakBtn.alpha = 0.45f
        openPeakBtn.text = "Reflect ${gateLeft}s · Open Peak"
        val gateTask = object : Runnable {
          override fun run() {
            if (overlayView == null) return
            gateLeft -= 1
            if (gateLeft <= 0) {
              openPeakBtn.isEnabled = true
              openPeakBtn.alpha = 1f
              openPeakBtn.text = "Open Peak"
              regretCountdownRunnable = null
            } else {
              openPeakBtn.text = "Reflect ${gateLeft}s · Open Peak"
              handler.postDelayed(this, 1000L)
            }
          }
        }
        regretCountdownRunnable = gateTask
        handler.postDelayed(gateTask, 1000L)
      }

      val footer = TextView(context).apply {
        text = "Calls, SMS, and emergency apps are never blocked."
        setTextColor(textMuted)
        textSize = 11f
        gravity = Gravity.CENTER
        setPadding(0, dp(18), 0, 0)
      }

      root.addView(card)
      root.addView(footer)

      val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
      } else {
        @Suppress("DEPRECATION")
        WindowManager.LayoutParams.TYPE_PHONE
      }

      // Remove FLAG_LAYOUT_IN_SCREEN and fit strictly inside systemBars() so Android's
      // Home/Back/Recents buttons, status bar, and Samsung swipe gestures ALWAYS stay 100% usable.
      val params = WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.MATCH_PARENT,
        layoutType,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
        PixelFormat.TRANSLUCENT
      ).apply {
        gravity = Gravity.TOP or Gravity.START
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          fitInsetsTypes = android.view.WindowInsets.Type.systemBars() or
            android.view.WindowInsets.Type.displayCutout()
          fitInsetsSides = android.view.WindowInsets.Side.all()
        }
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        root.systemGestureExclusionRects = emptyList()
      }

      // On Android 10–16, allow tapping outside the card (or edge) safely without trapping user
      root.setOnClickListener {
        // Keep card centered and touch-responsive; navigation bar/gestures pass straight to OS
      }

      try {
        wm.addView(root, params)
        overlayView = root
        currentPkg = pkg
        shownAtMs = System.currentTimeMillis()
      } catch (_: Exception) {
        overlayView = null
        currentPkg = null
        shownAtMs = 0L
      }
    }
  }

  private fun hideInternal(context: Context) {
    regretCountdownRunnable?.let { handler.removeCallbacks(it) }
    regretCountdownRunnable = null
    blockCountdownRunnable?.let { handler.removeCallbacks(it) }
    blockCountdownRunnable = null
    val view = overlayView ?: return
    try {
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      wm.removeView(view)
    } catch (_: Exception) {
    }
    overlayView = null
    currentPkg = null
    shownAtMs = 0L
  }

  fun hide(context: Context) {
    handler.post {
      hideInternal(context)
    }
  }
}
