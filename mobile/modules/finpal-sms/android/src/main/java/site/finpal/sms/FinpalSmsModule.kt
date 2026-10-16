package site.finpal.sms

import android.provider.Telephony
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FinpalSmsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FinpalSms")

    Events("onSms")

    OnCreate {
      shared = this@FinpalSmsModule
    }

    OnDestroy {
      if (shared === this@FinpalSmsModule) shared = null
    }

    AsyncFunction("peekPending") {
      val context = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any>>()
      SmsQueue.peek(context).map { item ->
        mapOf(
          "id" to item.id,
          "sender" to item.sender,
          "body" to item.body,
          "receivedAt" to item.receivedAt.toDouble(),
        )
      }
    }

    AsyncFunction("ack") { ids: List<String> ->
      val context = appContext.reactContext
      if (context != null) SmsQueue.ack(context, ids.toSet())
      null
    }

    AsyncFunction("clearPending") {
      val context = appContext.reactContext
      if (context != null) SmsQueue.clear(context)
      null
    }

    AsyncFunction("countInbox") {
      val context = appContext.reactContext ?: return@AsyncFunction 0
      val cursor = context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        arrayOf(Telephony.Sms._ID),
        null,
        null,
        null,
      ) ?: throw SecurityException("SMS inbox is not readable")
      try {
        cursor.count
      } finally {
        cursor.close()
      }
    }

    AsyncFunction("readInboxPage") { offset: Int, limit: Int ->
      inboxPage(0L, "0", limit, offset.coerceAtLeast(0))
    }

    AsyncFunction("readInboxAfter") { date: Double, id: String, limit: Int ->
      inboxPage(date.toLong().coerceAtLeast(0L), id, limit)
    }
  }

  private fun inboxPage(afterDate: Long, afterId: String, limit: Int, offset: Int = 0): List<Map<String, Any>> {
    val context = appContext.reactContext ?: return emptyList()
    val safeLimit = limit.coerceIn(1, 200)
    val cursor = context.contentResolver.query(
      Telephony.Sms.Inbox.CONTENT_URI,
      arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.DATE_SENT),
      "${Telephony.Sms.DATE} > ? OR (${Telephony.Sms.DATE} = ? AND ${Telephony.Sms._ID} > ?)",
      arrayOf(afterDate.toString(), afterDate.toString(), afterId),
      "${Telephony.Sms.DATE} ASC, ${Telephony.Sms._ID} ASC",
    ) ?: throw SecurityException("SMS inbox is not readable")
    cursor.use {
      val out = mutableListOf<Map<String, Any>>()
      var skipped = 0
      while (out.size < safeLimit && cursor.moveToNext()) {
        if (skipped++ < offset) continue
        val sender = cursor.getString(1) ?: ""
        val body = (cursor.getString(2) ?: "").take(SmsQueue.MAX_BODY).trim()
        val receivedAt = cursor.getLong(3)
        val sentAt = cursor.getLong(4).takeIf { it > 0L } ?: receivedAt
        out.add(mapOf(
          "id" to smsIdentity(sender, body, sentAt),
          "sender" to sender,
          "body" to body,
          "receivedAt" to sentAt.toDouble(),
          "cursorDate" to receivedAt.toDouble(),
          "cursorId" to cursor.getLong(0).toString(),
        ))
      }
      return out
    }
  }

  fun emitPending() {
    sendEvent("onSms")
  }

  companion object {
    @Volatile
    var shared: FinpalSmsModule? = null
  }
}
