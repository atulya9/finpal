import CryptoKit
import Foundation

/// Durable queue shared by the App Intent and the Expo module.
/// The file lives in this app's container. Nothing is uploaded.
public enum ShortcutSmsQueue {
  public static let didAppend = Notification.Name("finpal.shortcutSms.didAppend")
  public static let bodyLimit = 4000
  public static let senderLimit = 80

  public struct Item: Codable {
    public var id: String
    public var sender: String
    public var body: String
    public var receivedAt: Double
    public var source: String
  }

  private static let lock = NSLock()

  /// Returns nil when the text is empty. A repeat of the same id is left queued.
  public static func append(sender: String, body: String) -> Item? {
    let text = clip(body.replacingOccurrences(of: "\u{00a0}", with: " "), bodyLimit)
    if text.isEmpty { return nil }
    let from = clip(sender, senderLimit)
    let millis = Int64((Date().timeIntervalSince1970 * 1000).rounded())
    let item = Item(
      id: smsIdentity(sender: from, body: text, sentAt: millis),
      sender: from,
      body: text,
      receivedAt: Double(millis),
      source: "shortcut"
    )
    lock.lock()
    var items = readUnlocked()
    if !items.contains(where: { $0.id == item.id }) {
      items.append(item)
      writeUnlocked(items)
    }
    lock.unlock()
    NotificationCenter.default.post(name: didAppend, object: nil)
    return item
  }

  public static func peek() -> [Item] {
    lock.lock()
    defer { lock.unlock() }
    return readUnlocked()
  }

  public static func ack(_ ids: [String]) {
    if ids.isEmpty { return }
    let drop = Set(ids)
    lock.lock()
    var items = readUnlocked()
    items.removeAll { drop.contains($0.id) }
    writeUnlocked(items)
    lock.unlock()
  }

  public static func clear() {
    lock.lock()
    writeUnlocked([])
    lock.unlock()
  }

  /// `perform()` waits so iOS does not suspend the app before JavaScript books the text.
  public static func waitUntilAbsent(id: String, timeout: TimeInterval) async {
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      if !peek().contains(where: { $0.id == id }) { return }
      try? await Task.sleep(nanoseconds: 200_000_000)
    }
  }

  private static func clip(_ value: String, _ limit: Int) -> String {
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.count <= limit { return trimmed }
    return String(trimmed.prefix(limit))
  }

  private static func fileURL() -> URL {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    let dir = base.appendingPathComponent("finpal", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir.appendingPathComponent("shortcut-sms.json")
  }

  /// Decodes one entry without failing the whole list.
  private struct LossyItem: Decodable {
    let item: Item?
    init(from decoder: Decoder) throws {
      item = try? Item(from: decoder)
    }
  }

  /// Texts that cannot be decoded are kept in a side file before the next write
  /// replaces the queue, so a bad entry or a changed format does not lose them.
  private static func readUnlocked() -> [Item] {
    let url = fileURL()
    guard let data = try? Data(contentsOf: url) else { return [] }
    if let entries = try? JSONDecoder().decode([LossyItem].self, from: data) {
      let items = entries.compactMap(\.item)
      if items.count < entries.count { keepUnreadable(data, beside: url) }
      return items
    }
    keepUnreadable(data, beside: url)
    return []
  }

  /// Named by content: `peek` polls every 200 ms, and the same bytes are saved once.
  private static func keepUnreadable(_ data: Data, beside url: URL) {
    let digest = SHA256.hash(data: data).prefix(8).map { String(format: "%02x", $0) }.joined()
    let aside = url.deletingLastPathComponent()
      .appendingPathComponent("shortcut-sms.unreadable-\(digest).json")
    if FileManager.default.fileExists(atPath: aside.path) { return }
    try? data.write(to: aside, options: .atomic)
  }

  private static func writeUnlocked(_ items: [Item]) {
    guard let data = try? JSONEncoder().encode(items) else { return }
    try? data.write(to: fileURL(), options: .atomic)
  }
}

/// Same bytes as `smsIdentity` in apps/mobile/src/sms/identity.ts.
/// smsIdentity("VM-HDFCBK-S", "Hello", 1000) = sms:f1e87f835a69bb9abb95a722b38334eedf9e215e012ed101433602c6febd22f3
func smsIdentity(sender: String, body: String, sentAt: Int64) -> String {
  let from = sender.trimmingCharacters(in: .whitespacesAndNewlines)
    .uppercased(with: Locale(identifier: "en_US_POSIX"))
  let text = body.trimmingCharacters(in: .whitespacesAndNewlines)
  let digest = SHA256.hash(data: Data("\(from)\n\(text)\n\(sentAt)".utf8))
  return "sms:" + digest.map { String(format: "%02x", $0) }.joined()
}
