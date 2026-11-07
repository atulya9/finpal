package site.finpal.sms

/**
 * Same function as `transactionNotificationId` in `apps/mobile/src/notifications/alert.ts`.
 * The SMS receiver and the later parsed alert must share an id so the shade card is replaced.
 */
internal fun transactionNotificationId(id: String): Int {
  var hash = 0
  for (ch in id) {
    hash = hash * 31 + ch.code
  }
  val positive = if (hash == Int.MIN_VALUE) 0 else kotlin.math.abs(hash)
  return 80_000 + (positive % 1_000_000)
}
