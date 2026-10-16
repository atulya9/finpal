package site.finpal.sms

import android.content.Context
import org.json.JSONObject

/** Schedule and tap payloads. The ledger itself stays in SQLite. */
internal object NotifyStore {
  private const val NAME = "finpal-notify"
  private val lock = Any()

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(NAME, Context.MODE_PRIVATE)

  fun readPrefs(context: Context): String? =
    prefs(context).getString("prefs", null)?.ifBlank { null }

  fun writePrefs(context: Context, json: String) {
    prefs(context).edit().putString("prefs", json).apply()
  }

  fun perTransactionEnabled(context: Context): Boolean {
    val raw = readPrefs(context) ?: return false
    return try {
      JSONObject(raw).optBoolean("perTransaction", false)
    } catch (_: Exception) {
      false
    }
  }

  fun alarms(context: Context): String? = prefs(context).getString("alarms", null)?.ifBlank { null }

  fun setAlarms(context: Context, json: String) {
    prefs(context).edit().putString("alarms", json).apply()
  }

  fun drainPending(context: Context): Boolean = prefs(context).getBoolean("drain_pending", false)

  fun setDrainPending(context: Context, pending: Boolean) {
    prefs(context).edit().putBoolean("drain_pending", pending).apply()
  }

  fun setOpen(context: Context, kind: String, transactionId: String, from: String, to: String) {
    synchronized(lock) {
      prefs(context).edit()
        .putString("openKind", kind)
        .putString("transactionId", transactionId)
        .putString("from", from)
        .putString("to", to)
        .commit()
    }
  }

  fun takeOpen(context: Context): Map<String, String>? {
    synchronized(lock) {
      val stored = prefs(context)
      val kind = stored.getString("openKind", null) ?: return null
      val out = mapOf(
        "openKind" to kind,
        "transactionId" to (stored.getString("transactionId", "") ?: ""),
        "from" to (stored.getString("from", "") ?: ""),
        "to" to (stored.getString("to", "") ?: ""),
      )
      stored.edit().remove("openKind").remove("transactionId").remove("from").remove("to").commit()
      return out
    }
  }
}
