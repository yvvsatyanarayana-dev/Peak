package expo.modules.focuslockblocker

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.os.Handler
import android.os.Looper
import android.service.wallpaper.WallpaperService
import android.view.SurfaceHolder

/**
 * Monochrome Living Mountain live wallpaper.
 * Climber & beacon move higher toward the summit as Peak focus hours grow.
 */
class FocusLockWallpaperService : WallpaperService() {
  override fun onCreateEngine(): Engine = MountainEngine()

  inner class MountainEngine : Engine() {
    private val handler = Handler(Looper.getMainLooper())
    private var visible = false

    private val drawTask = object : Runnable {
      override fun run() {
        val progress = FocusLockRuleEngine.getMountainProgress(this@FocusLockWallpaperService)
        if (progress != lastDrawnProgress) {
          drawFrame(progress)
        }
        if (visible) {
          handler.postDelayed(this, 120_000L) // ultra low battery refresh (only redraws if changed)
        }
      }
    }

    private var lastDrawnProgress = -1f

    override fun onVisibilityChanged(isVisible: Boolean) {
      visible = isVisible
      if (isVisible) {
        val progress = FocusLockRuleEngine.getMountainProgress(this@FocusLockWallpaperService)
        drawFrame(progress)
        handler.postDelayed(drawTask, 120_000L)
      } else {
        handler.removeCallbacks(drawTask)
      }
    }

    override fun onSurfaceChanged(holder: SurfaceHolder?, format: Int, width: Int, height: Int) {
      super.onSurfaceChanged(holder, format, width, height)
      drawFrame(FocusLockRuleEngine.getMountainProgress(this@FocusLockWallpaperService))
    }

    override fun onSurfaceDestroyed(holder: SurfaceHolder?) {
      visible = false
      handler.removeCallbacks(drawTask)
      super.onSurfaceDestroyed(holder)
    }

    private fun drawFrame(progress: Float = FocusLockRuleEngine.getMountainProgress(this@FocusLockWallpaperService)) {
      val holder = surfaceHolder ?: return
      var canvas: Canvas? = null
      try {
        canvas = holder.lockCanvas() ?: return
        lastDrawnProgress = progress
        val w = canvas.width.toFloat()
        val h = canvas.height.toFloat()

        // Pure OLED black backdrop
        canvas.drawColor(Color.BLACK)

        // Subtle altitude grid lines
        val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.argb(26, 255, 255, 255)
          strokeWidth = 2f
          style = Paint.Style.STROKE
          pathEffect = DashPathEffect(floatArrayOf(10f, 14f), 0f)
        }
        val baseY = h * 0.78f
        val peakY = h * 0.30f
        for (step in 0..4) {
          val y = baseY - (baseY - peakY) * (step / 4f)
          canvas.drawLine(w * 0.08f, y, w * 0.92f, y, gridPaint)
        }

        // Secondary rear ridge
        val ridgePath = Path().apply {
          moveTo(w * 0.56f, baseY)
          lineTo(w * 0.74f, h * 0.48f)
          lineTo(w * 0.96f, baseY)
          close()
        }
        val ridgePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.rgb(18, 18, 20)
          style = Paint.Style.FILL
        }
        canvas.drawPath(ridgePath, ridgePaint)

        // Main obsidian peak
        val baseX = w * 0.08f
        val peakX = w * 0.50f
        val rightX = w * 0.90f
        val peakPath = Path().apply {
          moveTo(baseX, baseY)
          lineTo(peakX, peakY)
          lineTo(rightX, baseY)
          close()
        }
        val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.rgb(12, 12, 14)
          style = Paint.Style.FILL
        }
        val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.rgb(64, 64, 70)
          strokeWidth = 3f
          style = Paint.Style.STROKE
        }
        canvas.drawPath(peakPath, fillPaint)
        canvas.drawPath(peakPath, strokePaint)

        // Full planned climb dashed line
        val routePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.argb(90, 255, 255, 255)
          strokeWidth = 4f
          style = Paint.Style.STROKE
          pathEffect = DashPathEffect(floatArrayOf(12f, 12f), 0f)
        }
        canvas.drawLine(baseX, baseY, peakX, peakY, routePaint)

        // Completed solid climb line
        val climberX = baseX + (peakX - baseX) * progress
        val climberY = baseY + (peakY - baseY) * progress
        val donePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.WHITE
          strokeWidth = 7f
          strokeCap = Paint.Cap.ROUND
        }
        canvas.drawLine(baseX, baseY, climberX, climberY, donePaint)

        // Summit beacon glow
        val beaconPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = if (progress >= 1f) Color.WHITE else Color.rgb(160, 160, 170)
          style = Paint.Style.FILL
        }
        canvas.drawCircle(peakX, peakY, if (progress >= 1f) 16f else 10f, beaconPaint)

        // Climber marker
        val outerDot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
        val innerDot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK }
        canvas.drawCircle(climberX, climberY, 15f, outerDot)
        canvas.drawCircle(climberX, climberY, 6f, innerDot)

        // Minimal percent label
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.argb(180, 255, 255, 255)
          textSize = w * 0.042f
          textAlign = Paint.Align.CENTER
          letterSpacing = 0.14f
        }
        canvas.drawText("PEAK · ${(progress * 100).toInt()}%", w / 2f, baseY + h * 0.07f, textPaint)
      } catch (_: Exception) {
        // Ignore transient surface lock issues
      } finally {
        if (canvas != null) {
          try {
            holder.unlockCanvasAndPost(canvas)
          } catch (_: Exception) {}
        }
      }
    }
  }
}
