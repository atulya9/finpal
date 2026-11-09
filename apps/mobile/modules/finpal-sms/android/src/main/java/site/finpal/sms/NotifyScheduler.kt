package site.finpal.sms

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

internal object NotifyScheduler {
  fun canExact(context: Context): Boolean {
    val manager = context.getSystemService(AlarmManager::class.java) ?: return false
    if (Build.VERSION.SDK_INT < 31) return true
    return manager.canScheduleExactAlarms()
  }

  fun sync(context: Context, json: String) {
    val manager = context.getSystemService(AlarmManager::class.java) ?: return
    for (cadence in listOf("daily", "weekly", "monthly", "bills")) cancel(context, manager, cadence)
    val stored = JSONArray()
    val alarms = try {
      JSONArray(json)
    } catch (_: Exception) {
      JSONArray()
    }
    for (index in 0 until alarms.length()) {
      val row = alarms.optJSONObject(index) ?: continue
      val cadence = row.optString("cadence")
      val at = row.optLong("at")
      if (cadence.isEmpty() || at <= 0L || cadence == "drain") continue
      stored.put(JSONObject().put("cadence", cadence).put("at", at))
      setAlarm(context, manager, cadence, at, at)
    }
    NotifyStore.setAlarms(context, stored.toString())
  }

  /** Moves the bill reminder alarm earlier to [at], e.g. after a snooze. A later one is kept. */
  fun armBillsBy(context: Context, at: Long) {
    val stored = try {
      JSONArray(NotifyStore.alarms(context) ?: "[]")
    } catch (_: Exception) {
      JSONArray()
    }
    val next = JSONArray()
    var bills = at
    val now = System.currentTimeMillis()
    for (index in 0 until stored.length()) {
      val row = stored.optJSONObject(index) ?: continue
      if (row.optString("cadence") == "bills") {
        val current = row.optLong("at")
        if (current > now && current < bills) bills = current
        continue
      }
      next.put(row)
    }
    next.put(JSONObject().put("cadence", "bills").put("at", bills))
    sync(context, next.toString())
  }

  /** Re-arm after reboot. A slot that was missed fires once, for that slot's window. */
  fun restore(context: Context) {
    val raw = NotifyStore.alarms(context) ?: return
    sync(context, raw)
  }

  fun scheduleDrain(context: Context) {
    // Re-arm every text. A pending flag that never fired used to drop later texts.
    NotifyStore.setDrainPending(context, true)
    val manager = context.getSystemService(AlarmManager::class.java) ?: return
    setAlarm(context, manager, "drain", System.currentTimeMillis() + 3_000L, 0L)
  }

  fun clearDrain(context: Context) {
    NotifyStore.setDrainPending(context, false)
    val manager = context.getSystemService(AlarmManager::class.java) ?: return
    cancel(context, manager, "drain")
  }

  private fun setAlarm(
    context: Context,
    manager: AlarmManager,
    cadence: String,
    triggerAt: Long,
    windowAt: Long,
  ) {
    val pending = pending(context, cadence, windowAt)
    val whenAt = if (triggerAt <= System.currentTimeMillis()) {
      System.currentTimeMillis() + 5_000L
    } else {
      triggerAt
    }
    try {
      if (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()) {
        manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, whenAt, pending)
      } else {
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, whenAt, pending)
      }
    } catch (_: Exception) {
      // The next open arms the alarm again.
    }
  }

  private fun cancel(context: Context, manager: AlarmManager, cadence: String) {
    val pending = pending(context, cadence, 0L)
    manager.cancel(pending)
    pending.cancel()
  }

  private fun pending(context: Context, cadence: String, windowAt: Long): PendingIntent {
    val intent = Intent(context, NotifyAlarmReceiver::class.java).apply {
      action = "site.finpal.sms.ALARM_$cadence"
      putExtra(NotifyContract.EXTRA_CADENCE, cadence)
      putExtra(NotifyContract.EXTRA_WINDOW_AT, windowAt)
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    return PendingIntent.getBroadcast(context, requestCode(cadence), intent, flags)
  }

  private fun requestCode(cadence: String): Int = when (cadence) {
    "daily" -> 71001
    "weekly" -> 71002
    "monthly" -> 71003
    "drain" -> 71004
    "bills" -> 71005
    else -> 71009
  }
}
