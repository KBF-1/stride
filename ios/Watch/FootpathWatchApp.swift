import FootpathKit
import SwiftUI
import WatchConnectivity
import WatchKit

/// Footpath on Apple Watch: shows the next turn sent by the iPhone and taps your wrist at each turn
/// while the Watch app is open. With the Watch app closed, turn notifications from the iPhone still
/// arrive on the Watch (when the iPhone is locked), and on watchOS 11+ the Live Activity appears in the Smart Stack.
@main
struct FootpathWatchApp: App {
    @StateObject private var model = WatchNavigationModel()

    var body: some Scene {
        WindowGroup {
            WatchNavigationView().environmentObject(model)
        }
    }
}

final class WatchNavigationModel: NSObject, ObservableObject, WCSessionDelegate {
    @Published var payload: WatchPayload?

    override init() {
        super.init()
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        let context = session.receivedApplicationContext
        DispatchQueue.main.async { self.apply(context) }
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        DispatchQueue.main.async { self.apply(applicationContext) }
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        DispatchQueue.main.async {
            if let kind = message["haptic"] as? String { Self.playHaptic(kind) }
            self.apply(message)
        }
    }

    private func apply(_ dict: [String: Any]) {
        if let p = WatchPayload.decode(dict) { payload = p }
    }

    static func playHaptic(_ kind: String) {
        let type: WKHapticType
        switch kind {
        case "left": type = .navigationLeftTurn
        case "right": type = .navigationRightTurn
        case "arrive": type = .success
        default: type = .navigationGenericManeuver
        }
        WKInterfaceDevice.current().play(type)
    }
}

struct WatchNavigationView: View {
    @EnvironmentObject var model: WatchNavigationModel

    var body: some View {
        if let s = model.payload?.snapshot, model.payload?.active == true {
            VStack(spacing: 6) {
                Image(systemName: s.symbol)
                    .font(.system(size: 44, weight: .bold))
                    .foregroundStyle(s.offRoute ? Color.orange : Color.blue)
                Text(DistanceFormat.short(s.distanceToManeuver))
                    .font(.title2.bold())
                    .monospacedDigit()
                Text(s.offRoute ? "Off route – reroute on iPhone" : s.instruction)
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .lineLimit(3)
                (Text("Arrive ") + Text(s.eta, style: .time))
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 4)
        } else if let s = model.payload?.snapshot, s.arrived {
            VStack(spacing: 6) {
                Image(systemName: "flag.checkered").font(.largeTitle)
                Text("Arrived").font(.headline)
                Text(s.destinationName).font(.footnote).multilineTextAlignment(.center)
            }
        } else {
            VStack(spacing: 8) {
                Image(systemName: "figure.walk").font(.largeTitle).foregroundStyle(Color.blue)
                Text("Start a walk in Footpath on your iPhone").font(.footnote).multilineTextAlignment(.center)
            }
        }
    }
}
