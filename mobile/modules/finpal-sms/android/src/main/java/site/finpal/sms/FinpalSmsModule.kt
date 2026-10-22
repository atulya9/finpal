package site.finpal.sms

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.provider.Telephony
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FinpalSmsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FinpalSms")

    Events("onSms", "onSummaryDue", "onOpen", "onLedger")

    OnCreate {
      shared = this@FinpalSmsModule
    }

    OnDestroy {
      if (shared === this@FinpalSmsModule) shared = null
    }

    AsyncFunction("getGoogleAccessTokenNoUi") { email: String, scope: String, forceRefresh: Boolean ->
      val context = appContext.reactContext ?: throw IllegalStateException("No React context")
      GoogleAccessToken.get(context, email, scope, forceRefresh)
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

    AsyncFunction("readPrefs") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      NotifyStore.readPrefs(context)
    }

    AsyncFunction("writePrefs") { json: String ->
      val context = appContext.reactContext ?: return@AsyncFunction null
      NotifyStore.writePrefs(context, json)
      null
    }

    AsyncFunction("syncSchedule") { json: String ->
      val context = appContext.reactContext ?: return@AsyncFunction null
      NotifyScheduler.sync(context, json)
      null
    }

    AsyncFunction("present") { json: String ->
      val context = appContext.reactContext ?: return@AsyncFunction null
      NotifyPoster.present(context, json)
      null
    }

    AsyncFunction("cancel") { id: Int ->
      val context = appContext.reactContext ?: return@AsyncFunction null
      NotifyPoster.cancel(context, id)
      null
    }

    AsyncFunction("takeOpen") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      NotifyStore.takeOpen(context)
    }

    AsyncFunction("setUiReady") { ready: Boolean ->
      FinpalSmsModule.uiReady = ready
      null
    }

    AsyncFunction("canNotify") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      NotifyPoster.canNotify(context)
    }

    AsyncFunction("canExactAlarm") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      NotifyScheduler.canExact(context)
    }

    AsyncFunction("openExactAlarmSettings") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      if (Build.VERSION.SDK_INT >= 31) {
        val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
          data = Uri.parse("package:${context.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
      }
      null
    }

    AsyncFunction("openNotificationSettings") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
        putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      null
    }

    AsyncFunction("clearDrain") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      NotifyScheduler.clearDrain(context)
      null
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

  fun emitSummary(cadence: String, windowAt: Double) {
    sendEvent("onSummaryDue", mapOf("cadence" to cadence, "windowAt" to windowAt))
  }

  fun emitOpen() {
    sendEvent("onOpen")
  }

  fun emitLedger() {
    sendEvent("onLedger")
  }

  companion object {
    @Volatile
    var shared: FinpalSmsModule? = null

    @Volatile
    var uiReady: Boolean = false
  }
}
