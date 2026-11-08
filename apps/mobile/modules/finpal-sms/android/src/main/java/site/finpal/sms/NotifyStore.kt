package site.finpal.sms

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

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

  /**
   * "Remind me tomorrow" from a bill reminder. Adds the snooze to the shared prefs JSON
   * (JavaScript reads it on its next wake) and returns the bill reminder time as minutes.
   */
  fun snoozeBill(context: Context, seriesId: String, dueOn: String): Int {
    synchronized(lock) {
      val json = try {
        JSONObject(readPrefs(context) ?: "{}")
      } catch (_: Exception) {
        JSONObject()
      }
      val until = LocalDate.now().plusDays(1).toString()
      val before = json.optJSONArray("billSnoozes") ?: JSONArray()
      val after = JSONArray()
      for (index in 0 until before.length()) {
        val row = before.optJSONObject(index) ?: continue
        if (row.optString("seriesId") == seriesId && row.optString("dueOn") == dueOn) continue
        after.put(row)
      }
      after.put(JSONObject().put("seriesId", seriesId).put("dueOn", dueOn).put("until", until))
      json.put("billSnoozes", after)
      prefs(context).edit().putString("prefs", json.toString()).commit()
      val bills = json.optJSONObject("bills")
      return (bills?.optInt("hour", 9) ?: 9) * 60 + (bills?.optInt("minute", 0) ?: 0)
    }
  }

  /** "Mark paid" from a bill reminder, applied by JavaScript on its next open or wake. */
  fun queueBillPaid(context: Context, seriesId: String, dueOn: String) {
    if (seriesId.isEmpty() || dueOn.isEmpty()) return
    synchronized(lock) {
      val json = try {
        JSONObject(readPrefs(context) ?: "{}")
      } catch (_: Exception) {
        JSONObject()
      }
      val list = json.optJSONArray("billPaid") ?: JSONArray()
      list.put(JSONObject().put("seriesId", seriesId).put("dueOn", dueOn))
      json.put("billPaid", list)
      prefs(context).edit().putString("prefs", json.toString()).commit()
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
