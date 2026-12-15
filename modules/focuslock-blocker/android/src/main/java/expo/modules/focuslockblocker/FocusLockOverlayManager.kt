package expo.modules.focuslockblocker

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
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

object FocusLockOverlayManager {
  private var overlayView: View? = null
  private var currentPkg: String? = null
  private var dimVeilView: View? = null
  private var countdownPill: TextView? = null
  private var countdownRunnable: Runnable? = null
  @Volatile private var dismissCooldownUntil = 0L
  @Volatile private var shownAtMs = 0L
  private val handler = Handler(Looper.getMainLooper())

  fun isShowing(): Boolean = overlayView != null
  fun isInCooldown(): Boolean = System.currentTimeMillis() < dismissCooldownUntil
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
    if (isInCooldown()) return

    val rules = FocusLockRuleEngine.getRulesJson(context)
    val isDark = rules.optBoolean("isDarkTheme", true)
    val personalMsg = rules.optString("personalMessage", "").trim()

    val bgColor = if (isDark) Color.parseColor("#000000") else Color.parseColor("#F4F4F5")
    val cardBg = if (isDark) Color.parseColor("#0C0C0E") else Color.parseColor("#FFFFFF")
    val cardBorder = if (isDark) Color.parseColor("#24242A") else Color.parseColor("#E4E4E7")
    val textPrimary = if (isDark) Color.parseColor("#FAFAFA") else Color.parseColor("#09090B")
    val textSecondary = if (isDark) Color.parseColor("#C4C4CC") else Color.parseColor("#52525B")
    val textMuted = if (isDark) Color.parseColor("#8E8E98") else Color.parseColor("#71717A")
    val btnBg = if (isDark) Color.parseColor("#FFFFFF") else Color.parseColor("#09090B")
    val btnFg = if (isDark) Color.parseColor("#000000") else Color.parseColor("#FFFFFF")

    handler.post {
      // Do NOT recreate the overlay if it is already displaying for this exact app
      // (prevents flicker and swallowed button taps!).
      if (overlayView != null && currentPkg == pkg) return@post
      hideInternal(context)
      removeDimVeilInternal(context)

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
        setTextColor(textMuted)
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

      if (remainingSec > 0) {
        val m = remainingSec / 60
        val s = remainingSec % 60
        val timerView = TextView(context).apply {
          text = String.format("%02d:%02d", m, s)
          setTextColor(textPrimary)
          textSize = 42f
          typeface = Typeface.DEFAULT_BOLD
          gravity = Gravity.CENTER
          setPadding(0, dp(4), 0, dp(22))
        }
        card.addView(timerView)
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
          dismissCooldownUntil = System.currentTimeMillis() + 1800L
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
          dismissCooldownUntil = System.currentTimeMillis() + 1800L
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
      card.addView(openPeakBtn)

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
