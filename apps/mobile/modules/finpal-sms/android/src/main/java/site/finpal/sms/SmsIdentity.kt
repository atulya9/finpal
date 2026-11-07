package site.finpal.sms

import java.security.MessageDigest
import java.util.Locale

/** Network timestamp is shared by SMS_RECEIVED and the provider's date_sent field. */
internal fun smsIdentity(sender: String, body: String, sentAt: Long): String {
  val input = "${sender.trim().uppercase(Locale.ROOT)}\n${body.trim()}\n$sentAt"
  return "sms:" + MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    .joinToString("") { "%02x".format(it.toInt() and 0xff) }
}
