package site.finpal.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.provider.Telephony

/**
 * New texts only. Do not abort the broadcast: the user's messaging app still
 * needs it. Reading the existing inbox is a separate, later step.
 */
class SmsReceiveReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    try {
      if (intent?.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
      val items = messagesFrom(intent)
      if (items.isEmpty()) return
      val app = context.applicationContext
      SmsQueue.append(app, items)
      val alerts = NotifyStore.perTransactionEnabled(app)
      if (FinpalSmsModule.uiReady && FinpalSmsModule.shared != null) {
        Handler(Looper.getMainLooper()).post {
          FinpalSmsModule.shared?.emitPending()
        }
      } else if (alerts) {
        // Parse first, so the parsed card is the only card. A raw-text preview is only
        // the fallback when the wake cannot start: it is a guess, and an OTP or a
        // promo from a bank would flash up and then be withdrawn.
        if (!FinpalNotifyService.start(app, "drain", 0L)) {
          for (item in items) NotifyPoster.preview(app, item)
        }
        NotifyScheduler.scheduleDrain(app)
      }
    } catch (_: Exception) {
      // A bad PDU must not take the process down. The text stays in the inbox.
    }
  }
}

internal fun messagesFrom(intent: Intent): List<SmsQueue.Item> {
  val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return emptyList()
  val bodies = linkedMapOf<String, StringBuilder>()
  val times = hashMapOf<String, Long>()
  for (sms in parts) {
    val sender = sms.originatingAddress ?: ""
    val text = sms.messageBody ?: ""
    bodies.getOrPut(sender) { StringBuilder() }.append(text)
    val stamp = sms.timestampMillis
    if (stamp > 0L && sender !in times) times[sender] = stamp
  }
  val now = System.currentTimeMillis()
  return bodies.mapNotNull { (sender, body) ->
    val text = body.toString().take(SmsQueue.MAX_BODY).trim()
    if (text.isEmpty()) return@mapNotNull null
    SmsQueue.Item(
      id = smsIdentity(sender, text, times[sender] ?: now),
      sender = sender,
      body = text,
      receivedAt = times[sender] ?: now,
    )
  }
}
