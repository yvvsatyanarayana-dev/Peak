package expo.modules.peakblocker

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.ParcelUuid
import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.Charset
import java.security.MessageDigest
import java.util.UUID

/**
 * Offline Bluetooth LE Focus Rooms manager (zero internet, zero servers).
 * Uses safe try/catch guards so missing permissions or disabled Bluetooth never crash.
 */
object PeakBleRooms {
  private val SERVICE_UUID: ParcelUuid =
    ParcelUuid(UUID.fromString("0000F0C5-0000-1000-8000-00805F9B34FB"))

  data class BlePeerInfo(
    val code: String,
    val focusing: Boolean,
    val remainingMin: Int,
    val strict: Boolean,
    val commitment: String,
    val zkVerified: Boolean,
    val lastSeenMs: Long
  )

  private fun computeCommitment(code: String, focusing: Boolean, remainingMin: Int, strict: Boolean): String {
    val payload = "$code|${if (focusing) 1 else 0}|$remainingMin|${if (strict) 1 else 0}|PEAK_ZK_V1"
    val digest = MessageDigest.getInstance("SHA-256").digest(payload.toByteArray(Charset.forName("UTF-8")))
    return digest.take(3).joinToString("") { "%02x".format(it) }
  }

  private var advertiser: BluetoothLeAdvertiser? = null
  private var scanner: BluetoothLeScanner? = null
  private val discoveredPeers = mutableMapOf<String, BlePeerInfo>()
  private val lastPeerRawPayloads = mutableMapOf<String, String>()

  private val advertiseCallback = object : AdvertiseCallback() {}

  private val scanCallback = object : ScanCallback() {
    override fun onScanResult(callbackType: Int, result: ScanResult?) {
      val data = result?.scanRecord?.getServiceData(SERVICE_UUID) ?: return
      val raw = String(data, Charset.forName("UTF-8")).trim()
      if (raw.isEmpty()) return
      val parts = raw.split('|')
      val code = parts.getOrNull(0)?.ifBlank { "PEAK" } ?: "PEAK"
      val focusing = parts.getOrNull(1) == "1"
      val remainingMin = parts.getOrNull(2)?.toIntOrNull() ?: 0
      val strict = parts.getOrNull(3) == "1"
      val peerKey = result.device?.address ?: "$code:$raw"
      synchronized(discoveredPeers) {
        val existing = discoveredPeers[peerKey]
        if (existing != null && lastPeerRawPayloads[peerKey] == raw) {
          discoveredPeers[peerKey] = existing.copy(lastSeenMs = System.currentTimeMillis())
          return
        }
        val commit = parts.getOrNull(4)?.trim() ?: ""
        val zkVerified = commit.isNotEmpty() && commit == computeCommitment(code, focusing, remainingMin, strict)
        lastPeerRawPayloads[peerKey] = raw
        discoveredPeers[peerKey] = BlePeerInfo(
          code = code,
          focusing = focusing,
          remainingMin = remainingMin,
          strict = strict,
          commitment = commit,
          zkVerified = zkVerified,
          lastSeenMs = System.currentTimeMillis()
        )
      }
    }
  }

  fun start(
    context: Context,
    roomCode: String,
    focusing: Boolean = false,
    remainingMin: Int = 0,
    strict: Boolean = false
  ): Boolean {
    return try {
      val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager ?: return false
      val adapter: BluetoothAdapter = manager.adapter ?: return false
      if (!adapter.isEnabled) return false

      stop()

      advertiser = adapter.bluetoothLeAdvertiser
      val advSettings = AdvertiseSettings.Builder()
        .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER)
        .setConnectable(false)
        .setTimeout(0)
        .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_LOW)
        .build()
      val cleanCode = roomCode.replace("|", "").take(6).ifBlank { "PEAK" }
      val remClamped = remainingMin.coerceIn(0, 999)
      val commit = computeCommitment(cleanCode, focusing, remClamped, strict)
      val encoded = "$cleanCode|${if (focusing) 1 else 0}|$remClamped|${if (strict) 1 else 0}|$commit"
      val payload = encoded.toByteArray(Charset.forName("UTF-8"))
      val advData = AdvertiseData.Builder()
        .setIncludeDeviceName(false)
        .addServiceUuid(SERVICE_UUID)
        .build()
      val scanRespData = AdvertiseData.Builder()
        .setIncludeDeviceName(false)
        .addServiceData(SERVICE_UUID, payload)
        .build()
      advertiser?.startAdvertising(advSettings, advData, scanRespData, advertiseCallback)

      scanner = adapter.bluetoothLeScanner
      val filter = ScanFilter.Builder().setServiceUuid(SERVICE_UUID).build()
      val scanSettings = ScanSettings.Builder()
        .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
        .build()
      scanner?.startScan(listOf(filter), scanSettings, scanCallback)
      true
    } catch (_: SecurityException) {
      false
    } catch (_: Exception) {
      false
    }
  }

  fun stop() {
    try {
      advertiser?.stopAdvertising(advertiseCallback)
    } catch (_: Exception) {}
    try {
      scanner?.stopScan(scanCallback)
    } catch (_: Exception) {}
    advertiser = null
    scanner = null
    synchronized(discoveredPeers) {
      discoveredPeers.clear()
      lastPeerRawPayloads.clear()
    }
  }

  fun getPeersJson(): String {
    val now = System.currentTimeMillis()
    val arr = JSONArray()
    synchronized(discoveredPeers) {
      // Keep Focus Ghost silhouettes for 30 minutes (1_800_000ms) after peer leaves
      discoveredPeers.entries.removeIf { now - it.value.lastSeenMs > 1_800_000L }
      discoveredPeers.values.forEach { peer ->
        val isGhost = (now - peer.lastSeenMs) > 60_000L
        val elapsedMin = ((now - peer.lastSeenMs) / 60_000L).toInt().coerceAtLeast(0)
        val liveRemMin = maxOf(0, peer.remainingMin - elapsedMin)
        arr.put(
          JSONObject().apply {
            put("code", peer.code)
            put("focusing", peer.focusing && !isGhost)
            put("remainingMin", liveRemMin)
            put("strict", peer.strict)
            put("commitment", peer.commitment)
            put("zkVerified", peer.zkVerified)
            put("isGhost", isGhost)
            put("lastSeenMs", peer.lastSeenMs)
          }
        )
      }
    }
    return arr.toString()
  }
}
