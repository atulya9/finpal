package site.finpal.sms

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Texts waiting for the JS parser. The body is deleted once JS acks it.
 * This is not the ledger.
 */
internal object SmsQueue {
  const val MAX_BODY = 4000
  private const val FILE_NAME = "finpal-sms-pending.json"
  private const val MAX_ITEMS = 50
  private val lock = Any()

  data class Item(
    val id: String,
    val sender: String,
    val body: String,
    val receivedAt: Long,
  )

  fun append(context: Context, incoming: List<Item>) {
    if (incoming.isEmpty()) return
    synchronized(lock) {
      val items = read(context)
      for (item in incoming) {
        items.put(
          JSONObject()
            .put("id", item.id)
            .put("sender", item.sender)
            .put("body", item.body)
            .put("receivedAt", item.receivedAt),
        )
      }
      while (items.length() > MAX_ITEMS) {
        items.remove(0)
      }
      write(context, items)
    }
  }

  fun peek(context: Context): List<Item> {
    synchronized(lock) {
      val items = read(context)
      val out = ArrayList<Item>(items.length())
      for (i in 0 until items.length()) {
        val obj = items.optJSONObject(i) ?: continue
        val id = obj.optString("id")
        if (id.isEmpty()) continue
        out.add(
          Item(
            id = id,
            sender = obj.optString("sender"),
            body = obj.optString("body"),
            receivedAt = obj.optLong("receivedAt"),
          ),
        )
      }
      return out
    }
  }

  fun ack(context: Context, ids: Set<String>) {
    if (ids.isEmpty()) return
    synchronized(lock) {
      val items = read(context)
      val next = JSONArray()
      for (i in 0 until items.length()) {
        val obj = items.optJSONObject(i) ?: continue
        if (obj.optString("id") !in ids) next.put(obj)
      }
      write(context, next)
    }
  }

  fun clear(context: Context) {
    synchronized(lock) {
      write(context, JSONArray())
    }
  }

  private fun read(context: Context): JSONArray {
    val file = File(context.filesDir, FILE_NAME)
    if (!file.exists()) return JSONArray()
    return try {
      JSONArray(file.readText())
    } catch (_: Exception) {
      JSONArray()
    }
  }

  private fun write(context: Context, items: JSONArray) {
    val dir = context.filesDir
    val target = File(dir, FILE_NAME)
    val tmp = File(dir, "$FILE_NAME.tmp")
    val text = items.toString()
    tmp.writeText(text)
    if (!tmp.renameTo(target)) {
      target.writeText(text)
      tmp.delete()
    }
  }
}
