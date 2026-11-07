package site.finpal.sms

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import java.io.File

/** Durable, acknowledged queue. Unprocessed texts are never evicted for newer SMS. */
internal object SmsQueue {
  const val MAX_BODY = 4000
  private val lock = Any()
  private var helper: Store? = null

  data class Item(val id: String, val sender: String, val body: String, val receivedAt: Long)

  private class Store(context: Context) : SQLiteOpenHelper(context, "finpal-sms-queue.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
      db.execSQL("CREATE TABLE pending (id TEXT PRIMARY KEY, sender TEXT NOT NULL, body TEXT NOT NULL, received_at INTEGER NOT NULL)")
    }
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
  }

  private fun database(context: Context): SQLiteDatabase {
    val store = helper ?: Store(context.applicationContext).also { helper = it }
    val db = store.writableDatabase
    val legacy = File(context.filesDir, "finpal-sms-pending.json")
    if (legacy.exists()) {
      // Commit every old message before removing the old queue file.
      val items = JSONArray(legacy.readText())
      db.beginTransaction()
      try {
        for (i in 0 until items.length()) {
          val item = items.getJSONObject(i)
          insert(db, Item(item.getString("id"), item.optString("sender"), item.optString("body"), item.optLong("receivedAt")))
        }
        db.setTransactionSuccessful()
      } finally { db.endTransaction() }
      legacy.delete()
    }
    return db
  }

  private fun insert(db: SQLiteDatabase, item: Item) {
    // Ignore an already queued identity, but propagate storage failures so the
    // legacy file is never deleted after an unsuccessful migration.
    db.execSQL("INSERT OR IGNORE INTO pending (id, sender, body, received_at) VALUES (?, ?, ?, ?)",
      arrayOf(item.id, item.sender, item.body, item.receivedAt))
  }

  fun append(context: Context, incoming: List<Item>) = synchronized(lock) {
    val db = database(context)
    db.beginTransaction()
    try {
      incoming.forEach { insert(db, it) }
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }

  fun peek(context: Context): List<Item> = synchronized(lock) {
    database(context).query("pending", arrayOf("id", "sender", "body", "received_at"), null, null, null, null, "received_at ASC, id ASC", "100").use { cursor ->
      buildList {
        while (cursor.moveToNext()) add(Item(cursor.getString(0), cursor.getString(1), cursor.getString(2), cursor.getLong(3)))
      }
    }
  }

  fun ack(context: Context, ids: Set<String>) = synchronized(lock) {
    val db = database(context)
    db.beginTransaction()
    try {
      ids.forEach { db.delete("pending", "id = ?", arrayOf(it)) }
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }

  fun clear(context: Context) = synchronized(lock) { database(context).delete("pending", null, null); Unit }
}
