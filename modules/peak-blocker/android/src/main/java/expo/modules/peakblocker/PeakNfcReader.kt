package expo.modules.peakblocker

import android.app.Activity
import android.content.Intent
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.os.Build

/**
 * Extracts NFC hardware tag IDs from Android NFC launch/foreground intents
 * and real-time foreground ReaderMode callbacks.
 */
object PeakNfcReader {
  @Suppress("DEPRECATION")
  private val validActions = setOf(
    NfcAdapter.ACTION_NDEF_DISCOVERED,
    NfcAdapter.ACTION_TECH_DISCOVERED,
    NfcAdapter.ACTION_TAG_DISCOVERED
  )

  @Volatile private var lastScannedTagId: String? = null
  @Volatile private var lastScannedAtMs: Long = 0L

  private fun formatTagId(tag: Tag?): String? {
    val idBytes = tag?.id ?: return null
    return idBytes.joinToString(":") { b -> "%02X".format(b) }
  }

  fun enableReaderMode(activity: Activity?) {
    if (activity == null) return
    try {
      val adapter = NfcAdapter.getDefaultAdapter(activity) ?: return
      if (!adapter.isEnabled) return
      val flags =
        NfcAdapter.FLAG_READER_NFC_A or
          NfcAdapter.FLAG_READER_NFC_B or
          NfcAdapter.FLAG_READER_NFC_F or
          NfcAdapter.FLAG_READER_NFC_V
      adapter.enableReaderMode(
        activity,
        { tag ->
          val uid = formatTagId(tag)
          if (!uid.isNullOrBlank()) {
            lastScannedTagId = uid
            lastScannedAtMs = System.currentTimeMillis()
          }
        },
        flags,
        null
      )
    } catch (_: Exception) {
    }
  }

  fun disableReaderMode(activity: Activity?) {
    if (activity == null) return
    try {
      NfcAdapter.getDefaultAdapter(activity)?.disableReaderMode(activity)
    } catch (_: Exception) {
    }
  }

  fun captureIntent(intent: Intent?): String? {
    val uid = readTagIdFromIntent(intent)
    if (!uid.isNullOrBlank()) {
      lastScannedTagId = uid
      lastScannedAtMs = System.currentTimeMillis()
    }
    return uid
  }

  fun readTagId(intent: Intent?): String? {
    val fresh = lastScannedTagId
    if (!fresh.isNullOrBlank() && System.currentTimeMillis() - lastScannedAtMs < 15_000L) {
      lastScannedTagId = null
      lastScannedAtMs = 0L
      return fresh
    }
    return readTagIdFromIntent(intent)
  }

  private fun readTagIdFromIntent(intent: Intent?): String? {
    if (intent == null || intent.action !in validActions) return null
    return try {
      val tag: Tag? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(NfcAdapter.EXTRA_TAG, Tag::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra(NfcAdapter.EXTRA_TAG)
      }
      formatTagId(tag)
    } catch (_: Exception) {
      null
    }
  }
}
