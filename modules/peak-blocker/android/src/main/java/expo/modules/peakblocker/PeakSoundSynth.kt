package expo.modules.peakblocker

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.media.MediaPlayer
import android.net.Uri
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin
import kotlin.random.Random

/**
 * Pure offline Lo-Fi & Relaxed Music Engine for Android (zero Hz tones, zero harsh noise).
 * - Built-in warm instrumental loops: Lo-Fi Rhodes, Midnight Piano, Calm Warm Pad, Soft Guitar, Sunset Drift.
 * - Native MediaPlayer playback for user-uploaded MP3/WAV/M4A/OGG study tracks.
 */
object PeakSoundSynth {
  private const val SAMPLE_RATE = 22050
  @Volatile private var running = false
  @Volatile private var volume = 0.45f
  private var worker: Thread? = null
  private var track: AudioTrack? = null
  private var mediaPlayer: MediaPlayer? = null

  private val LOFI_CHORDS = arrayOf(
    doubleArrayOf(174.61, 220.00, 261.63, 329.63), // Fmaj7
    doubleArrayOf(164.81, 196.00, 246.94, 293.66), // Em7
    doubleArrayOf(146.83, 174.61, 220.00, 261.63), // Dm7
    doubleArrayOf(130.81, 164.81, 196.00, 246.94)  // Cmaj7
  )

  private val PIANO_CHORDS = arrayOf(
    doubleArrayOf(130.81, 196.00, 246.94, 293.66), // Cmaj9
    doubleArrayOf(110.00, 164.81, 196.00, 261.63), // Am7
    doubleArrayOf(174.61, 220.00, 261.63, 329.63), // Fmaj7
    doubleArrayOf(196.00, 246.94, 293.66, 329.63)  // G6
  )

  private val PAD_CHORDS = arrayOf(
    doubleArrayOf(130.81, 164.81, 196.00, 246.94), // Cmaj7
    doubleArrayOf(174.61, 220.00, 261.63, 329.63), // Fmaj7
    doubleArrayOf(110.00, 130.81, 164.81, 196.00), // Am7
    doubleArrayOf(146.83, 196.00, 246.94, 329.63)  // Gmaj6
  )

  private val ACOUSTIC_CHORDS = arrayOf(
    doubleArrayOf(146.83, 220.00, 277.18, 369.99), // Dmaj7
    doubleArrayOf(123.47, 185.00, 220.00, 293.66), // Bm7
    doubleArrayOf(196.00, 246.94, 293.66, 369.99), // Gmaj7
    doubleArrayOf(110.00, 164.81, 220.00, 277.18)  // A6
  )

  private val AMBIENT_CHORDS = arrayOf(
    doubleArrayOf(164.81, 207.65, 246.94, 311.13), // Emaj7
    doubleArrayOf(138.59, 164.81, 207.65, 246.94), // C#m7
    doubleArrayOf(110.00, 164.81, 207.65, 277.18), // Amaj7
    doubleArrayOf(123.47, 185.00, 246.94, 311.13)  // B6
  )

  fun setVolume(vol: Float) {
    volume = vol.coerceIn(0f, 1f)
    try { track?.setVolume(volume) } catch (_: Exception) {}
    try { mediaPlayer?.setVolume(volume, volume) } catch (_: Exception) {}
  }

  @Synchronized
  fun playFileUri(context: Context, uriString: String, loop: Boolean = true): Boolean {
    stopInternal()
    return try {
      val mp = MediaPlayer().apply {
        setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()
        )
        setDataSource(context, Uri.parse(uriString))
        isLooping = loop
        setVolume(volume, volume)
        setOnPreparedListener { it.start() }
        setOnErrorListener { _, _, _ ->
          stopInternal()
          true
        }
        prepareAsync()
      }
      mediaPlayer = mp
      true
    } catch (_: Exception) {
      stopInternal()
      false
    }
  }

  @Synchronized
  fun play(rawPreset: String) {
    stopInternal()
    val preset = when (rawPreset) {
      "off", "" -> return
      "lofi", "piano", "pad", "acoustic", "ambient" -> rawPreset
      else -> "lofi" // Map legacy removed Hz/noise presets gracefully to Lo-Fi Rhodes
    }

    val minBuf = AudioTrack.getMinBufferSize(
      SAMPLE_RATE,
      AudioFormat.CHANNEL_OUT_STEREO,
      AudioFormat.ENCODING_PCM_16BIT
    ).coerceAtLeast(4096)

    val audioTrack = try {
      AudioTrack.Builder()
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()
        )
        .setAudioFormat(
          AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(SAMPLE_RATE)
            .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
            .build()
        )
        .setBufferSizeInBytes(minBuf * 2)
        .setTransferMode(AudioTrack.MODE_STREAM)
        .build()
    } catch (_: Exception) {
      return
    }

    track = audioTrack
    running = true
    audioTrack.setVolume(volume)
    audioTrack.play()

    val chords = when (preset) {
      "piano" -> PIANO_CHORDS
      "pad" -> PAD_CHORDS
      "acoustic" -> ACOUSTIC_CHORDS
      "ambient" -> AMBIENT_CHORDS
      else -> LOFI_CHORDS
    }
    val chordDurSec = when (preset) {
      "pad" -> 5.2
      "ambient" -> 4.8
      "piano" -> 3.2
      else -> 3.8
    }

    worker = thread(start = true, isDaemon = true, name = "PeakSoundSynth") {
      val chunkFrames = 1024
      val pcm = ShortArray(chunkFrames * 2)
      var sampleIndex = 0L
      val chordLenSamples = (SAMPLE_RATE * chordDurSec).toLong()
      val phases = DoubleArray(4)
      val phasesR = DoubleArray(4)
      var vinylLp = 0.0
      var lastChordIdx = -1
      val incs = DoubleArray(4)
      val incsR = DoubleArray(4)

      while (running) {
        for (i in 0 until chunkFrames) {
          val chordIdx = ((sampleIndex / chordLenSamples) % chords.size).toInt()
          val posSamples = (sampleIndex % chordLenSamples)
          val posSec = posSamples.toDouble() / SAMPLE_RATE
          val posNorm = posSamples.toDouble() / chordLenSamples.toDouble()
          val chord = chords[chordIdx]
          if (chordIdx != lastChordIdx) {
            lastChordIdx = chordIdx
            for (n in 0 until 4) {
              val detune = if (n % 2 == 0) 1.0016 else 0.9984
              val inc = (2.0 * PI * chord[n]) / SAMPLE_RATE
              incs[n] = inc
              incsR[n] = inc * detune
            }
          }

          var sigL = 0.0
          var sigR = 0.0

          for (n in 0 until 4) {
            val delaySec = when (preset) {
              "piano" -> n * 0.36
              "acoustic" -> n * 0.14
              else -> 0.0
            }
            val localT = posSec - delaySec
            val env = when {
              localT < 0.0 -> 0.0
              preset == "pad" -> when {
                posNorm < 0.22 -> posNorm / 0.22
                posNorm > 0.78 -> (1.0 - posNorm) / 0.22
                else -> 1.0
              }
              preset == "ambient" -> when {
                posNorm < 0.15 -> posNorm / 0.15
                posNorm > 0.80 -> (1.0 - posNorm) / 0.20
                else -> 0.92 - posNorm * 0.22
              }
              preset == "piano" -> {
                val att = (localT / 0.025).coerceIn(0.0, 1.0)
                att * exp(-localT * 1.15)
              }
              preset == "acoustic" -> {
                val att = (localT / 0.012).coerceIn(0.0, 1.0)
                att * exp(-localT * 1.55)
              }
              else -> when { // lofi rhodes
                posNorm < 0.05 -> posNorm / 0.05
                posNorm > 0.88 -> (1.0 - posNorm) / 0.12
                else -> 1.0 - (posNorm - 0.05) * 0.42
              }
            }

            val voiceL = when (preset) {
              "pad" -> sin(phases[n]) * 0.12
              "piano" -> (sin(phases[n]) * 0.13 + sin(phases[n] * 2.0) * 0.028)
              "acoustic" -> (sin(phases[n]) * 0.11 + sin(phases[n] * 2.0) * 0.036 + sin(phases[n] * 3.0) * 0.012)
              "ambient" -> (sin(phases[n]) * 0.10 + sin(phases[n] * 2.0) * 0.022)
              else -> (sin(phases[n]) * 0.11 + sin(phases[n] * 2.0) * 0.016)
            }
            val voiceR = when (preset) {
              "pad" -> sin(phasesR[n]) * 0.12
              "piano" -> (sin(phasesR[n]) * 0.13 + sin(phasesR[n] * 2.0) * 0.024)
              "acoustic" -> (sin(phasesR[n]) * 0.11 + sin(phasesR[n] * 2.0) * 0.032)
              "ambient" -> (sin(phasesR[n]) * 0.10 + sin(phasesR[n] * 2.0) * 0.025)
              else -> (sin(phasesR[n]) * 0.11 + sin(phasesR[n] * 2.0) * 0.014)
            }

            sigL += voiceL * env
            sigR += voiceR * env

            phases[n] = (phases[n] + incs[n]) % (2.0 * PI)
            phasesR[n] = (phasesR[n] + incsR[n]) % (2.0 * PI)
          }

          // Very gentle analog vinyl warmth ONLY on Lo-Fi Rhodes
          if (preset == "lofi") {
            val w = Random.nextDouble() * 2.0 - 1.0
            vinylLp = (vinylLp + 0.015 * w) / 1.015
            val crackle = if (Random.nextInt(22000) == 0) w * 0.10 else 0.0
            sigL += vinylLp * 0.12 + crackle
            sigR += vinylLp * 0.12 + crackle
          }

          pcm[i * 2] = (sigL.coerceIn(-1.0, 1.0) * Short.MAX_VALUE).toInt().toShort()
          pcm[i * 2 + 1] = (sigR.coerceIn(-1.0, 1.0) * Short.MAX_VALUE).toInt().toShort()
          sampleIndex++
        }
        try {
          audioTrack.write(pcm, 0, pcm.size)
        } catch (_: Exception) {
          break
        }
      }
    }
  }

  @Synchronized
  fun stop() {
    stopInternal()
  }

  @Synchronized
  private fun stopInternal() {
    running = false
    val oldTrack = track
    val oldWorker = worker
    val oldMp = mediaPlayer
    track = null
    worker = null
    mediaPlayer = null
    try { oldMp?.stop() } catch (_: Exception) {}
    try { oldMp?.release() } catch (_: Exception) {}
    try {
      oldTrack?.pause()
      oldTrack?.flush()
    } catch (_: Exception) {}
    try { oldWorker?.join(80) } catch (_: Exception) {}
    try {
      oldTrack?.stop()
      oldTrack?.release()
    } catch (_: Exception) {}
  }
}
