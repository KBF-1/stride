import FootpathKit
import WatchConnectivity

/// Sends the current instruction to the Footpath Watch app.
/// - `updateApplicationContext` always holds the latest state (delivered when the Watch app next runs).
/// - `sendMessage` gives instant updates and wrist taps while the Watch app is open.
final class WatchConnector: NSObject, WCSessionDelegate {
    static let shared = WatchConnector()

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private var ready: Bool {
        guard WCSession.isSupported() else { return false }
        let s = WCSession.default
        return s.activationState == .activated && s.isPaired && s.isWatchAppInstalled
    }

    func send(_ payload: WatchPayload) {
        guard ready, let dict = try? payload.encoded() else { return }
        try? WCSession.default.updateApplicationContext(dict)
        if WCSession.default.isReachable { WCSession.default.sendMessage(dict, replyHandler: nil, errorHandler: nil) }
    }

    func haptic(for maneuver: Maneuver?) {
        guard let m = maneuver else { return haptic(kind: "straight") }
        haptic(kind: m.kind == "arrive" || m.kind == "stop" ? "arrive" : m.angle < -10 ? "left" : m.angle > 10 ? "right" : "straight")
    }

    func haptic(kind: String) {
        guard ready, WCSession.default.isReachable else { return }
        WCSession.default.sendMessage(["haptic": kind], replyHandler: nil, errorHandler: nil)
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }   // after switching to another Watch
}
