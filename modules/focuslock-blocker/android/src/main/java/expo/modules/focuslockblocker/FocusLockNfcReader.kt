package expo.modules.focuslockblocker

import android.content.Intent
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.os.Build

/**
 * Extracts NFC hardware tag IDs from Android NFC launch/foreground intents.
 */
object FocusLockNfcReader {
  @Suppress("DEPRECATION")
  private val validActions = setOf(
    NfcAdapter.ACTION_NDEF_DISCOVERED,
    NfcAdapter.ACTION_TECH_DISCOVERED,
    NfcAdapter.ACTION_TAG_DISCOVERED
  )

  fun readTagId(intent: Intent?): String? {
    if (intent == null || intent.action !in validActions) return null
    return try {
      val tag: Tag? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(NfcAdapter.EXTRA_TAG, Tag::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra(NfcAdapter.EXTRA_TAG)
      }
      val idBytes = tag?.id ?: return null
      idBytes.joinToString(":") { b -> "%02X".format(b) }
    } catch (_: Exception) {
      null
    }
  }
}
