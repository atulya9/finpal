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
      val context = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any>>()
      val safeOffset = offset.coerceAtLeast(0)
      val safeLimit = limit.coerceIn(1, 200)
      val cursor = context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
        null,
        null,
        "${Telephony.Sms.DATE} ASC",
      ) ?: throw SecurityException("SMS inbox is not readable")
      try {
        val idCol = cursor.getColumnIndexOrThrow(Telephony.Sms._ID)
        val addressCol = cursor.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
        val bodyCol = cursor.getColumnIndexOrThrow(Telephony.Sms.BODY)
        val dateCol = cursor.getColumnIndexOrThrow(Telephony.Sms.DATE)
        val out = mutableListOf<Map<String, Any>>()
        var index = 0
        val end = safeOffset + safeLimit
        while (cursor.moveToNext()) {
          if (index >= end) break
          if (index >= safeOffset) {
            val body = cursor.getString(bodyCol) ?: ""
            out.add(
              mapOf(
                "id" to cursor.getLong(idCol).toString(),
                "sender" to (cursor.getString(addressCol) ?: ""),
                "body" to body,
                "receivedAt" to cursor.getLong(dateCol).toDouble(),
              ),
            )
          }
          index += 1
        }
        out
      } finally {
        cursor.close()
      }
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
