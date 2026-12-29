package expo.modules.peakblocker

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
class PeakWallpaperService : WallpaperService() {
  override fun onCreateEngine(): Engine = MountainEngine()

  inner class MountainEngine : Engine() {
    private val handler = Handler(Looper.getMainLooper())
    private var visible = false

    private val drawTask = object : Runnable {
      override fun run() {
        val progress = PeakRuleEngine.getMountainProgress(this@PeakWallpaperService)
        if (progress != lastDrawnProgress) {
          drawFrame(progress)
        }
        if (visible) {
          handler.postDelayed(this, 120_000L) // ultra low battery refresh (only redraws if changed)
        }
      }
    }

    private var lastDrawnProgress = -1f
    private var cachedW = -1f
    private var cachedH = -1f
    private val ridgePath = Path()
    private val peakPath = Path()

    private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(26, 255, 255, 255)
      strokeWidth = 2f
      style = Paint.Style.STROKE
      pathEffect = DashPathEffect(floatArrayOf(10f, 14f), 0f)
    }
    private val ridgePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(18, 18, 20)
      style = Paint.Style.FILL
    }
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(12, 12, 14)
      style = Paint.Style.FILL
    }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(64, 64, 70)
      strokeWidth = 3f
      style = Paint.Style.STROKE
    }
    private val routePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(90, 255, 255, 255)
      strokeWidth = 4f
      style = Paint.Style.STROKE
      pathEffect = DashPathEffect(floatArrayOf(12f, 12f), 0f)
    }
    private val donePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      strokeWidth = 7f
      strokeCap = Paint.Cap.ROUND
    }
    private val beaconPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
    }
    private val outerDot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    private val innerDot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK }
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(180, 255, 255, 255)
      textAlign = Paint.Align.CENTER
      letterSpacing = 0.14f
    }

    override fun onVisibilityChanged(isVisible: Boolean) {
      visible = isVisible
      if (isVisible) {
        val progress = PeakRuleEngine.getMountainProgress(this@PeakWallpaperService)
        drawFrame(progress)
        handler.postDelayed(drawTask, 120_000L)
      } else {
        handler.removeCallbacks(drawTask)
      }
    }

    override fun onSurfaceChanged(holder: SurfaceHolder?, format: Int, width: Int, height: Int) {
      super.onSurfaceChanged(holder, format, width, height)
      drawFrame(PeakRuleEngine.getMountainProgress(this@PeakWallpaperService))
    }

    override fun onSurfaceDestroyed(holder: SurfaceHolder?) {
      visible = false
      handler.removeCallbacks(drawTask)
      super.onSurfaceDestroyed(holder)
    }

    private fun drawFrame(progress: Float = PeakRuleEngine.getMountainProgress(this@PeakWallpaperService)) {
      val holder = surfaceHolder ?: return
      var canvas: Canvas? = null
      try {
        canvas = holder.lockCanvas() ?: return
        lastDrawnProgress = progress
        val w = canvas.width.toFloat()
        val h = canvas.height.toFloat()

        // Pure OLED black backdrop
        canvas.drawColor(Color.BLACK)

        val baseY = h * 0.78f
        val peakY = h * 0.30f
        val baseX = w * 0.08f
        val peakX = w * 0.50f
        val rightX = w * 0.90f
        if (w != cachedW || h != cachedH) {
          cachedW = w
          cachedH = h
          ridgePath.reset()
          ridgePath.moveTo(w * 0.56f, baseY)
          ridgePath.lineTo(w * 0.74f, h * 0.48f)
          ridgePath.lineTo(w * 0.96f, baseY)
          ridgePath.close()
          peakPath.reset()
          peakPath.moveTo(baseX, baseY)
          peakPath.lineTo(peakX, peakY)
          peakPath.lineTo(rightX, baseY)
          peakPath.close()
          textPaint.textSize = w * 0.042f
        }

        // Subtle altitude grid lines
        for (step in 0..4) {
          val y = baseY - (baseY - peakY) * (step / 4f)
          canvas.drawLine(baseX, y, w * 0.92f, y, gridPaint)
        }

        // Secondary rear ridge
        canvas.drawPath(ridgePath, ridgePaint)

        // Main obsidian peak
        canvas.drawPath(peakPath, fillPaint)
        canvas.drawPath(peakPath, strokePaint)

        // Full planned climb dashed line
        canvas.drawLine(baseX, baseY, peakX, peakY, routePaint)

        // Completed solid climb line
        val climberX = baseX + (peakX - baseX) * progress
        val climberY = baseY + (peakY - baseY) * progress
        canvas.drawLine(baseX, baseY, climberX, climberY, donePaint)

        // Summit beacon glow
        beaconPaint.color = if (progress >= 1f) Color.WHITE else Color.rgb(160, 160, 170)
        canvas.drawCircle(peakX, peakY, if (progress >= 1f) 16f else 10f, beaconPaint)

        // Climber marker
        canvas.drawCircle(climberX, climberY, 15f, outerDot)
        canvas.drawCircle(climberX, climberY, 6f, innerDot)

        // Minimal percent label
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
