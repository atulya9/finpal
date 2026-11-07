import AppIntents
// Expo's generated provider imports this module as internal. A plain import fails the build.
internal import FinpalSms

/// Compiled into the Finpal app target, not the FinpalSms pod.
/// Apple's metadata extractor does not see an App Intent inside a static pod.
struct LogBankTextIntent: AppIntent {
  static var title: LocalizedStringResource = "Log bank text"
  static var description = IntentDescription(
    "Adds one bank text to Finpal. Finpal cannot read the Messages inbox."
  )

  /// Stay in the background. The text is queued even if JavaScript is not up yet.
  static var openAppWhenRun: Bool = false

  @Parameter(title: "Text", description: "The bank text. Use Shortcut Input from a Message automation.")
  var text: String

  @Parameter(
    title: "Sender",
    description: "Bank header such as HDFCBK. Leave empty when Shortcuts only has the message.",
    default: ""
  )
  var sender: String

  func perform() async throws -> some IntentResult {
    guard let item = ShortcutSmsQueue.append(sender: sender, body: text) else {
      return .result()
    }
    await ShortcutSmsQueue.waitUntilAbsent(id: item.id, timeout: 25)
    return .result()
  }
}
