package expo.modules.focuslockblocker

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
import java.util.UUID

/**
 * Offline Bluetooth LE Focus Rooms manager (zero internet, zero servers).
 * Uses safe try/catch guards so missing permissions or disabled Bluetooth never crash.
 */
object FocusLockBleRooms {
  private val SERVICE_UUID: ParcelUuid =
    ParcelUuid(UUID.fromString("0000F0C5-0000-1000-8000-00805F9B34FB"))

  private var advertiser: BluetoothLeAdvertiser? = null
  private var scanner: BluetoothLeScanner? = null
  private val discoveredPeers = mutableMapOf<String, Long>()

  private val advertiseCallback = object : AdvertiseCallback() {}

  private val scanCallback = object : ScanCallback() {
    override fun onScanResult(callbackType: Int, result: ScanResult?) {
      val data = result?.scanRecord?.getServiceData(SERVICE_UUID) ?: return
      val label = String(data, Charset.forName("UTF-8")).trim()
      if (label.isNotEmpty()) {
        synchronized(discoveredPeers) {
          discoveredPeers[label] = System.currentTimeMillis()
        }
      }
    }
  }

  fun start(context: Context, roomCode: String): Boolean {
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
      val payload = roomCode.take(8).toByteArray(Charset.forName("UTF-8"))
      val advData = AdvertiseData.Builder()
        .setIncludeDeviceName(false)
        .addServiceUuid(SERVICE_UUID)
        .addServiceData(SERVICE_UUID, payload)
        .build()
      advertiser?.startAdvertising(advSettings, advData, advertiseCallback)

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
  }

  fun getPeersJson(): String {
    val now = System.currentTimeMillis()
    val arr = JSONArray()
    synchronized(discoveredPeers) {
      discoveredPeers.entries.removeIf { now - it.value > 60_000L }
      discoveredPeers.forEach { (code, lastSeen) ->
        arr.put(
          JSONObject().apply {
            put("code", code)
            put("lastSeenMs", lastSeen)
          }
        )
      }
    }
    return arr.toString()
  }
}
