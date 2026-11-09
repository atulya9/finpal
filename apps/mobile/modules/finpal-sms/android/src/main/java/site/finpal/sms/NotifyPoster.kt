package site.finpal.sms

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.content.res.Resources
import android.graphics.Color
import android.os.Build
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.widget.RemoteViews
import org.json.JSONObject

internal object NotifyPoster {
  private const val TRANSACTION = "finpal-transaction"
  private const val SUMMARY = "finpal-summary"
  private const val UPKEEP = "finpal-upkeep"
  private const val BILLS = "finpal-bills"

  fun canNotify(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 33) return true
    return context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
      PackageManager.PERMISSION_GRANTED
  }

  fun upkeep(context: Context): Notification {
    ensureChannels(context)
    return builder(context, UPKEEP)
      .setSmallIcon(R.drawable.finpal_stat)
      .setContentTitle("Finpal")
      .setContentText("Adding up parsed texts")
      .setOngoing(true)
      .build()
  }

  /** Shade card posted before JavaScript has parsed the text. No ledger actions yet. */
  fun preview(context: Context, item: SmsQueue.Item) {
    val header = BankAlert.admit(item.sender, item.body) ?: return
    val body = BankAlert.firstLine(item.body)
    if (body.isEmpty()) return
    val request = JSONObject()
      .put("notificationId", transactionNotificationId(item.id))
      .put("channel", "transaction")
      .put("title", header)
      .put("body", body)
      .put("group", "finpal-txn")
      .put("openKind", "")
      .put("transactionId", "")
      .put("from", "")
      .put("to", "")
    present(context, request.toString())
  }

  fun present(context: Context, json: String) {
    if (!canNotify(context)) return
    val request = try {
      JSONObject(json)
    } catch (_: Exception) {
      return
    }
    val id = request.optInt("notificationId")
    if (id == 0) return
    ensureChannels(context)
    val channel = when (request.optString("channel")) {
      "summary" -> SUMMARY
      "bills" -> BILLS
      else -> TRANSACTION
    }
    val night = (Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
      Configuration.UI_MODE_NIGHT_YES
    val plainTitle = request.optString("title")
    val plainBody = request.optString("body")
    val base = textColor("", night)
    val titleHex = if (night) request.optString("titleColorDark") else request.optString("titleColorLight")
    val titleColor = if (titleHex.isEmpty()) base else textColor(titleHex, night)
    val bodyText = coloredSpans(plainBody, request.optJSONArray("spans"), night)
    val line = accountLine(context, request)
    val content = notificationText(context, R.layout.finpal_notification_text, plainTitle, bodyText, line, base, titleColor)
    val expanded = notificationText(context, R.layout.finpal_notification_text_big, plainTitle, bodyText, line, base, titleColor)
    val notification = builder(context, channel)
      .setSmallIcon(R.drawable.finpal_stat)
      .setContentTitle(plainTitle)
      .setContentText(plainBody)
      .setCustomContentView(content)
      .setCustomBigContentView(expanded)
      .setStyle(Notification.DecoratedCustomViewStyle())
      .setAutoCancel(true)
      // The parsed card reuses the arrival preview's id. Replacing it must not ring again.
      // Summaries reuse one id per cadence, so a new one must still ring over an old card.
      .setOnlyAlertOnce(channel == TRANSACTION)
      .setColor(0xFF0E6A60.toInt())
      .setContentIntent(openActivity(context, request, id))
      .apply {
        val group = request.optString("group")
        if (group.isNotEmpty()) setGroup(group)
        val actions = request.optJSONArray("actions") ?: return@apply
        for (index in 0 until actions.length()) {
          val action = actions.optJSONObject(index) ?: continue
          val actionId = action.optString("id")
          val label = action.optString("title")
          if (actionId.isEmpty() || label.isEmpty()) continue
          addAction(
            Notification.Action(
              0,
              label,
              pending(context, request, id, NotifyContract.ACTION_BUTTON, id + 2_000_000 + index, actionId),
            ),
          )
        }
      }
      .build()
    context.getSystemService(NotificationManager::class.java)?.notify(id, notification)
  }

  fun cancel(context: Context, id: Int) {
    if (id == 0) return
    context.getSystemService(NotificationManager::class.java)?.cancel(id)
  }

  /** One account side of a transaction line: its caption and bank mark, if bundled. */
  private class AccountSide(val label: String, val mark: Int)

  /** Transaction body split around its accounts. Null keeps the plain body. */
  private class AccountLine(val lead: String, val sides: List<AccountSide>)

  private fun accountLine(context: Context, request: JSONObject): AccountLine? {
    val accounts = request.optJSONArray("accounts") ?: return null
    val sides = mutableListOf<AccountSide>()
    for (index in 0 until minOf(accounts.length(), 2)) {
      val side = accounts.optJSONObject(index) ?: continue
      val label = side.optString("label").trim()
      if (label.isEmpty()) continue
      sides.add(AccountSide(label, accountMark(context, side.optString("iconKey"))))
    }
    // Without a mark the plain body already says the same thing.
    if (sides.none { it.mark != 0 }) return null
    return AccountLine(request.optString("bodyLead").trim(), sides)
  }

  /**
   * `finpal_acct_<icon_key>`, copied from apps/mobile/assets/accounts at build time
   * (kept from resource shrinking by res/raw/finpal_keep.xml). 0 when none.
   */
  private fun accountMark(context: Context, iconKey: String): Int {
    if (!Regex("""^[a-z0-9_]{1,40}$""").matches(iconKey)) return 0
    return context.resources.getIdentifier("finpal_acct_$iconKey", "drawable", context.packageName)
  }

  private fun notificationText(
    context: Context,
    layout: Int,
    title: String,
    body: CharSequence,
    line: AccountLine?,
    base: Int,
    titleColor: Int,
  ): RemoteViews {
    return RemoteViews(context.packageName, layout).apply {
      setTextViewText(R.id.finpal_notify_title, title)
      setTextColor(R.id.finpal_notify_title, titleColor)
      setTextColor(R.id.finpal_notify_body, base)
      setTextViewText(R.id.finpal_notify_body, body)
      if (line == null) return@apply
      setViewVisibility(R.id.finpal_notify_body, android.view.View.GONE)
      setViewVisibility(R.id.finpal_notify_line, android.view.View.VISIBLE)
      setTextViewText(R.id.finpal_notify_lead, line.lead)
      val leadShown = if (line.lead.isEmpty()) android.view.View.GONE else android.view.View.VISIBLE
      setViewVisibility(R.id.finpal_notify_lead, leadShown)
      setViewVisibility(R.id.finpal_notify_sep, leadShown)
      for (id in listOf(R.id.finpal_notify_lead, R.id.finpal_notify_sep, R.id.finpal_notify_account_from, R.id.finpal_notify_arrow, R.id.finpal_notify_account_to)) {
        setTextColor(id, base)
      }
      side(this, line.sides[0], R.id.finpal_notify_mark_from, R.id.finpal_notify_account_from)
      val to = line.sides.getOrNull(1)
      setViewVisibility(R.id.finpal_notify_arrow, if (to == null) android.view.View.GONE else android.view.View.VISIBLE)
      setViewVisibility(R.id.finpal_notify_account_to, if (to == null) android.view.View.GONE else android.view.View.VISIBLE)
      if (to != null) side(this, to, R.id.finpal_notify_mark_to, R.id.finpal_notify_account_to)
    }
  }

  private fun side(views: RemoteViews, side: AccountSide, markView: Int, labelView: Int) {
    views.setTextViewText(labelView, side.label)
    if (side.mark == 0) {
      views.setViewVisibility(markView, android.view.View.GONE)
    } else {
      views.setImageViewResource(markView, side.mark)
      views.setViewVisibility(markView, android.view.View.VISIBLE)
    }
  }

  /** Colors each listed amount inside the line. The rest stays the normal text color. */
  private fun coloredSpans(body: String, spans: org.json.JSONArray?, night: Boolean): CharSequence {
    if (spans == null || spans.length() == 0) return body
    val styled = SpannableString(body)
    for (index in 0 until spans.length()) {
      val span = spans.optJSONObject(index) ?: continue
      val text = span.optString("text")
      if (text.isEmpty()) continue
      val start = body.indexOf(text)
      if (start < 0) continue
      val hex = if (night) span.optString("colorDark") else span.optString("colorLight")
      val color = textColor(hex, night)
      styled.setSpan(
        ForegroundColorSpan(color),
        start,
        start + text.length,
        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
      )
    }
    return styled
  }

  private fun textColor(hex: String, night: Boolean): Int {
    if (hex.isNotEmpty()) {
      try {
        return Color.parseColor(hex)
      } catch (_: IllegalArgumentException) {
        // Fall through to a readable default.
      }
    }
    return if (night) 0xFFF4F0E6.toInt() else 0xFF1C2430.toInt()
  }

  private fun builder(context: Context, channel: String): Notification.Builder {
    return if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, channel) else Notification.Builder(context)
  }

  private fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    manager.createNotificationChannel(
      NotificationChannel(TRANSACTION, "Transactions", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "A bank text Finpal saved"
      },
    )
    manager.createNotificationChannel(
      NotificationChannel(SUMMARY, "Summaries", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "Daily, weekly, and monthly totals"
      },
    )
    manager.createNotificationChannel(
      NotificationChannel(BILLS, "Bill reminders", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Recurring bills that are due soon or overdue"
      },
    )
    manager.createNotificationChannel(
      NotificationChannel(UPKEEP, "Updating", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shown briefly while Finpal adds up a summary"
      },
    )
  }

  private fun openActivity(context: Context, request: JSONObject, notificationId: Int): PendingIntent {
    val intent = Intent(context, NotifyOpenActivity::class.java).apply {
      putExtra(NotifyContract.EXTRA_NOTIFICATION_ID, notificationId)
      putExtra(NotifyContract.EXTRA_OPEN_KIND, request.optString("openKind"))
      putExtra(NotifyContract.EXTRA_TXN, request.optString("transactionId"))
      putExtra(NotifyContract.EXTRA_FROM, request.optString("from"))
      putExtra(NotifyContract.EXTRA_TO, request.optString("to"))
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    return PendingIntent.getActivity(context, notificationId, intent, flags)
  }

  private fun pending(
    context: Context,
    request: JSONObject,
    notificationId: Int,
    action: String,
    requestCode: Int,
    actionId: String = "",
  ): PendingIntent {
    val intent = Intent(context, NotifyActionReceiver::class.java).apply {
      this.action = action
      putExtra(NotifyContract.EXTRA_NOTIFICATION_ID, notificationId)
      putExtra(NotifyContract.EXTRA_OPEN_KIND, request.optString("openKind"))
      putExtra(NotifyContract.EXTRA_TXN, request.optString("transactionId"))
      putExtra(NotifyContract.EXTRA_FROM, request.optString("from"))
      putExtra(NotifyContract.EXTRA_TO, request.optString("to"))
      if (actionId.isNotEmpty()) putExtra(NotifyContract.EXTRA_ACTION, actionId)
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    return PendingIntent.getBroadcast(context, requestCode, intent, flags)
  }
}
