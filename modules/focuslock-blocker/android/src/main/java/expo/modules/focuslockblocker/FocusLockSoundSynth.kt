package expo.modules.focuslockblocker

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.media.MediaPlayer
import android.net.Uri
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.sin
import kotlin.random.Random

/**
 * Pure offline study music & ambient sound engine for Android.
 * - Procedural AudioTrack synthesis: Lo-Fi Rhodes chords, Rainy Cafe, Forest Breeze,
 *   Night Rain, Alpha Study Waves (10Hz), Warm Brown & Soft Pink noise.
 * - Native MediaPlayer playback for user-uploaded MP3/WAV/M4A/OGG study tracks.
 */
object FocusLockSoundSynth {
  private const val SAMPLE_RATE = 22050
  @Volatile private var running = false
  @Volatile private var volume = 0.45f
  private var worker: Thread? = null
  private var track: AudioTrack? = null
  private var mediaPlayer: MediaPlayer? = null

  // Warm Lo-Fi chord progression: Fmaj7 -> Em7 -> Dm7 -> Cmaj7 (Hz)
  private val LOFI_CHORDS = arrayOf(
    doubleArrayOf(174.61, 220.00, 261.63, 329.63),
    doubleArrayOf(164.81, 196.00, 246.94, 293.66),
    doubleArrayOf(146.83, 174.61, 220.00, 261.63),
    doubleArrayOf(130.81, 164.81, 196.00, 246.94)
  )

  fun setVolume(vol: Float) {
    volume = vol.coerceIn(0f, 1f)
    try {
      track?.setVolume(volume)
    } catch (_: Exception) {
    }
    try {
      mediaPlayer?.setVolume(volume, volume)
    } catch (_: Exception) {
    }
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
  fun play(preset: String) {
    stopInternal()
    if (preset == "off" || preset.isBlank()) return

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

    worker = thread(start = true, isDaemon = true, name = "FocusLockSoundSynth") {
      val chunkFrames = 1024
      val pcm = ShortArray(chunkFrames * 2)
      var lastOut = 0.0
      var lpRain = 0.0
      var b0 = 0.0
      var b1 = 0.0
      var b2 = 0.0
      var phaseL = 0.0
      var phaseR = 0.0
      var sampleIndex = 0L
      val chordLenSamples = (SAMPLE_RATE * 3.8).toLong()
      val chordPhases = DoubleArray(4)

      val alphaBase = 180.0
      val alphaBeat = if (preset == "binaural") 14.0 else 10.0 // soothing Alpha/SMR
      val incL = (2.0 * PI * alphaBase) / SAMPLE_RATE
      val incR = (2.0 * PI * (alphaBase + alphaBeat)) / SAMPLE_RATE

      while (running) {
        for (i in 0 until chunkFrames) {
          val sampleL: Double
          val sampleR: Double
          val white = Random.nextDouble() * 2.0 - 1.0

          when (preset) {
            "lofi" -> {
              val chordIdx = ((sampleIndex / chordLenSamples) % LOFI_CHORDS.size).toInt()
              val posInChord = (sampleIndex % chordLenSamples).toDouble() / chordLenSamples.toDouble()
              // Gentle Rhodes bell envelope: soft fade-in, warm slow decay
              val env = when {
                posInChord < 0.06 -> posInChord / 0.06
                posInChord > 0.88 -> (1.0 - posInChord) / 0.12
                else -> 1.0 - (posInChord - 0.06) * 0.42
              }
              val chord = LOFI_CHORDS[chordIdx]
              var pad = 0.0
              for (n in 0 until 4) {
                // Warm slight stereo detune & mellow second harmonic
                pad += sin(chordPhases[n]) * 0.11 + sin(chordPhases[n] * 2.0) * 0.015
                chordPhases[n] = (chordPhases[n] + (2.0 * PI * chord[n]) / SAMPLE_RATE) % (2.0 * PI)
              }
              // Subtle vinyl warmth bed
              lastOut = (lastOut + 0.018 * white) / 1.018
              val crackle = if (Random.nextInt(14000) == 0) white * 0.18 else 0.0
              val sig = pad * env + lastOut * 0.25 + crackle
              sampleL = sig
              sampleR = sig * 0.96 + lastOut * 0.08
            }
            "alpha", "binaural" -> {
              // Gentle undulating Alpha study wave mixed with subtle warm air
              lastOut = (lastOut + 0.015 * white) / 1.015
              sampleL = sin(phaseL) * 0.20 + lastOut * 0.35
              sampleR = sin(phaseR) * 0.20 + lastOut * 0.35
              phaseL = (phaseL + incL) % (2.0 * PI)
              phaseR = (phaseR + incR) % (2.0 * PI)
            }
            "cafe" -> {
              // Cozy rainy cafe: soft rain + gentle warm room murmur
              lastOut = (lastOut + 0.045 * white) / 1.045
              val swell = 0.82 + 0.18 * sin(sampleIndex.toDouble() / (SAMPLE_RATE * 2.4))
              lpRain = (lpRain + 0.11 * white) / 1.11
              val mono = (lastOut * 1.9 * swell + lpRain * 0.65) * 0.85
              sampleL = mono
              sampleR = mono * 0.98
            }
            "forest" -> {
              // Slow breathing breeze through leaves
              val windEnv = 0.55 + 0.45 * sin(sampleIndex.toDouble() / (SAMPLE_RATE * 3.1))
              b0 = 0.996 * b0 + white * 0.03
              b1 = 0.982 * b1 + white * 0.03
              val breeze = (b0 + b1) * 1.65 * windEnv
              sampleL = breeze
              sampleR = breeze * 0.94 + b0 * 0.2
            }
            "brown" -> {
              lastOut = (lastOut + 0.02 * white) / 1.02
              val mono = lastOut * 2.8
              sampleL = mono
              sampleR = mono
            }
            "pink" -> {
              b0 = 0.997 * b0 + white * 0.029
              b1 = 0.985 * b1 + white * 0.032
              b2 = 0.950 * b2 + white * 0.048
              val mono = (b0 + b1 + b2 + white * 0.14) * 1.1
              sampleL = mono
              sampleR = mono
            }
            else -> {
              // Soothing night rain
              lastOut = (lastOut + 0.06 * white) / 1.06
              val mono = (lastOut * 1.8 + white * 0.04) * 0.85
              sampleL = mono
              sampleR = mono
            }
          }

          pcm[i * 2] = (sampleL.coerceIn(-1.0, 1.0) * Short.MAX_VALUE).toInt().toShort()
          pcm[i * 2 + 1] = (sampleR.coerceIn(-1.0, 1.0) * Short.MAX_VALUE).toInt().toShort()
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

  private fun stopInternal() {
    running = false
    val oldTrack = track
    val oldWorker = worker
    val oldMp = mediaPlayer
    track = null
    worker = null
    mediaPlayer = null
    try {
      oldMp?.stop()
    } catch (_: Exception) {
    }
    try {
      oldMp?.release()
    } catch (_: Exception) {
    }
    try {
      oldTrack?.pause()
      oldTrack?.flush()
    } catch (_: Exception) {
    }
    try {
      oldWorker?.join(80)
    } catch (_: Exception) {
    }
    try {
      oldTrack?.stop()
      oldTrack?.release()
    } catch (_: Exception) {
    }
  }
}
