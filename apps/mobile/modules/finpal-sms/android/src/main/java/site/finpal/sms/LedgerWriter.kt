package site.finpal.sms

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import java.io.File
import java.time.Instant
import java.time.format.DateTimeFormatter

/**
 * Shade actions write the same columns the editor does.
 * The file path is expo-sqlite's default directory, `files/SQLite/finpal.db`.
 */
internal object LedgerWriter {
  fun ignoreTransaction(context: Context, id: String) {
    if (id.isEmpty()) return
    val now = nowIso()
    write(
      context,
      """
      UPDATE transactions
      SET ignored_at = ?, updated_at = ?
      WHERE id = ? AND origin = 'sms' AND ignored_at IS NULL
      """.trimIndent(),
      arrayOf<Any>(now, now, id),
    )
  }

  fun confirmTransaction(context: Context, id: String) {
    if (id.isEmpty()) return
    val now = nowIso()
    write(
      context,
      """
      UPDATE transactions
      SET confirmed_at = ?, updated_at = ?
      WHERE id = ? AND origin = 'sms' AND confirmed_at IS NULL
      """.trimIndent(),
      arrayOf<Any>(now, now, id),
    )
  }

  /** Parsed texts in the summary window only. An entry the user typed is left alone. */
  fun ignoreSmsWindow(context: Context, from: String, to: String) {
    if (from.isEmpty() || to.isEmpty()) return
    val now = nowIso()
    write(
      context,
      """
      UPDATE transactions
      SET ignored_at = ?, updated_at = ?
      WHERE origin = 'sms' AND ignored_at IS NULL AND received_at >= ? AND received_at < ?
      """.trimIndent(),
      arrayOf<Any>(now, now, from, to),
    )
  }

  private fun write(context: Context, sql: String, args: Array<Any>) {
    val file = File(context.filesDir, "SQLite/finpal.db")
    if (!file.exists()) return
    val db = try {
      SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READWRITE)
    } catch (_: Exception) {
      return
    }
    try {
      db.enableWriteAheadLogging()
      // A PRAGMA that returns a row must go through rawQuery: execSQL throws on it, and that
      // used to make every shade action fail silently.
      db.rawQuery("PRAGMA busy_timeout = 3000", null).use { it.moveToFirst() }
      db.execSQL(sql, args)
    } catch (error: Exception) {
      // The row stays as it was.
      android.util.Log.w("FinpalNotify", "Shade action write failed", error)
    } finally {
      db.close()
    }
  }

  private fun nowIso(): String =
    DateTimeFormatter.ISO_INSTANT.format(Instant.ofEpochMilli(System.currentTimeMillis()))
}
