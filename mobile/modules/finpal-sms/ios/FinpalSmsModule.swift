import ExpoModulesCore
import Foundation

public final class FinpalSmsModule: Module {
  private var observer: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("FinpalSms")

    // onSms is the Shortcut queue. The other names match the Android module
    // so a listener for alerts does not fail on iPhone. iPhone does not post them.
    Events("onSms", "onSummaryDue", "onOpen", "onLedger")

    OnCreate { [self] in
      observer = NotificationCenter.default.addObserver(
        forName: ShortcutSmsQueue.didAppend,
        object: nil,
        queue: .main
      ) { [weak module = self] _ in
        module?.sendEvent("onSms")
      }
    }

    OnDestroy {
      if let observer {
        NotificationCenter.default.removeObserver(observer)
        self.observer = nil
      }
    }

    AsyncFunction("peekPending") { () -> [[String: Any]] in
      ShortcutSmsQueue.peek().map { item in
        [
          "id": item.id,
          "sender": item.sender,
          "body": item.body,
          "receivedAt": item.receivedAt,
          "source": item.source,
        ]
      }
    }

    AsyncFunction("ack") { (ids: [String]) in
      ShortcutSmsQueue.ack(ids)
    }

    AsyncFunction("clearPending") {
      ShortcutSmsQueue.clear()
    }
  }
}
