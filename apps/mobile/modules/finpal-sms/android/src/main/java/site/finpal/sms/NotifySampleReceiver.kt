package site.finpal.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Debug-only. Posts the sample shade cards.
 * adb shell am broadcast -a site.finpal.sms.SAMPLE -n site.finpal.app/site.finpal.sms.NotifySampleReceiver
 * Buttons do not change the ledger: there is no transaction id and no date window.
 */
class NotifySampleReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (!BuildConfig.DEBUG || intent?.action != ACTION) return
    val app = context.applicationContext
    // Newest is shown first, so the credit card ends up at the top.
    NotifyPoster.present(
      app,
      summary(
        80106,
        "Today",
        "16 Oct · −₹1,240.00 · +₹500.00 · Needs Review",
        """[{"text":"−₹1,240.00","colorLight":"#9E3D3D","colorDark":"#F0A8A8"},{"text":"+₹500.00","colorLight":"#1C6B48","colorDark":"#9AD4B4"}]""",
      ),
    )
    NotifyPoster.present(
      app,
      summary(
        80105,
        "This month",
        "1–16 Oct · −₹42,180.00 · +₹85,000.00 · 2 Needs Review",
        """[{"text":"−₹42,180.00","colorLight":"#9E3D3D","colorDark":"#F0A8A8"},{"text":"+₹85,000.00","colorLight":"#1C6B48","colorDark":"#9AD4B4"}]""",
      ),
    )
    NotifyPoster.present(
      app,
      summary(
        80104,
        "This week",
        "10–16 Oct · −₹12,480.00 · +₹85,000.00",
        """[{"text":"−₹12,480.00","colorLight":"#9E3D3D","colorDark":"#F0A8A8"},{"text":"+₹85,000.00","colorLight":"#1C6B48","colorDark":"#9AD4B4"}]""",
      ),
    )
    NotifyPoster.present(app, txn(80103, "₹25,000.00", "Transfer", "#1C2430", "#F4F0E6", false))
    NotifyPoster.present(app, txn(80102, "−₹240.00", "Swiggy", "#9E3D3D", "#F0A8A8", false))
    NotifyPoster.present(app, txn(80101, "+₹85,000.00", "Salary", "#1C6B48", "#9AD4B4", false))
    NotifyPoster.present(app, txn(80107, "−₹640.00", "Needs Review · Uber", "#9E3D3D", "#F0A8A8", true))
  }

  private fun txn(
    id: Int,
    title: String,
    body: String,
    colorLight: String,
    colorDark: String,
    review: Boolean,
  ): String {
    val actions = if (review) {
      """[{"id":"confirm","title":"Confirm"},{"id":"ignore","title":"Mark as ignored"}]"""
    } else {
      """[{"id":"ignore","title":"Mark as ignored"}]"""
    }
    return """{"notificationId":$id,"channel":"transaction","title":"$title","body":"$body","titleColorLight":"$colorLight","titleColorDark":"$colorDark","spans":[],"group":"","openKind":"transaction","transactionId":"","from":"","to":"","actions":$actions}"""
  }

  private fun summary(id: Int, title: String, body: String, spans: String): String {
    return """{"notificationId":$id,"channel":"summary","title":"$title","body":"$body","titleColorLight":"","titleColorDark":"","spans":$spans,"group":"","openKind":"range","transactionId":"","from":"","to":"","actions":[]}"""
  }

  companion object {
    const val ACTION = "site.finpal.sms.SAMPLE"
  }
}
