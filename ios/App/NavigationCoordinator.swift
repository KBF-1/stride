import FootpathKit
import Foundation
import UIKit

/// Runs native guidance for the route the web app is navigating.
/// - Foreground: the web app speaks, draws and vibrates; this keeps the Live Activity and Watch in sync.
/// - Background / screen locked: the web view is suspended, so this also delivers turn notifications and
///   spoken prompts. Rerouting needs the web app, so off-route only tells you to open Footpath.
final class NavigationCoordinator {
    static let shared = NavigationCoordinator()

    var muted = false
    /// Lets the CI self-test observe guidance events.
    var eventObserver: ((NavigationEvent) -> Void)?
    private(set) var engine: NavigationEngine?
    private let liveActivity = LiveActivityController()
    private var lastSnapshot: NavigationSnapshot?
    private var lastWatchSend = Date.distantPast

    /// .inactive (an alert or Control Center over the app) is not background: the web app is still guiding then.
    private var inBackground: Bool { UIApplication.shared.applicationState == .background }

    /// Called for a new route and after every reroute.
    func start(route: Route, muted: Bool) {
        self.muted = muted
        let isNewTrip = engine == nil
        let engine = NavigationEngine(route: route)
        self.engine = engine
        let snap = engine.initialSnapshot()
        lastSnapshot = snap
        LocationService.shared.beginNavigation()
        if isNewTrip {
            TurnNotifications.requestAuthorization()
            liveActivity.start(destination: route.destinationName, snapshot: snap)
        } else {
            liveActivity.update(snap, force: true)
        }
        WatchConnector.shared.send(WatchPayload(active: true, snapshot: snap))
    }

    func handle(_ fix: LocationFix) {
        guard let engine else { return }
        let (snap, events) = engine.update(fix)
        lastSnapshot = snap
        liveActivity.update(snap, force: !events.isEmpty)
        if !events.isEmpty || Date().timeIntervalSince(lastWatchSend) > 5 {
            lastWatchSend = Date()
            WatchConnector.shared.send(WatchPayload(active: true, snapshot: snap))
        }
        for event in events {
            eventObserver?(event)
            deliver(event, snapshot: snap)
        }
    }

    /// The web app ended navigation (End button or its own arrival check).
    func end(arrived: Bool) { finish(arrived: arrived) }

    private func deliver(_ event: NavigationEvent, snapshot: NavigationSnapshot) {
        switch event {
        case let .alert(_, speech):
            if inBackground { notifyAndSpeak(title: "In \(DistanceFormat.short(snapshot.distanceToManeuver))", body: speech) }
        case let .prompt(index, speech):
            WatchConnector.shared.haptic(for: engine?.route.maneuvers[index])
            if inBackground { notifyAndSpeak(title: "Now", body: speech) }
        case .offRoute:
            if inBackground { notifyAndSpeak(title: "Off route", body: "You're off the route. Open Footpath to get a new walking route.") }
        case .backOnRoute:
            break
        case let .arrived(speech):
            WatchConnector.shared.haptic(kind: "arrive")
            if inBackground { notifyAndSpeak(title: "Arrived", body: speech) }
            finish(arrived: true)
        }
    }

    private func notifyAndSpeak(title: String, body: String) {
        TurnNotifications.post(title: title, body: body, sound: muted)
        if !muted { SpeechOutput.shared.speak(body) }
    }

    private func finish(arrived: Bool) {
        guard engine != nil else { return }
        var lastState = lastSnapshot
        lastState?.arrived = arrived
        liveActivity.end(finalState: lastState, arrived: arrived)
        WatchConnector.shared.send(WatchPayload(active: false, snapshot: lastState))
        LocationService.shared.endNavigation()
        engine = nil
    }
}

extension NavigationActivityAttributes.ContentState {
    init(_ s: NavigationSnapshot) {
        self.init(instruction: s.instruction, distanceToManeuver: s.distanceToManeuver, remainingDistance: s.remainingDistance,
                  eta: s.eta, symbol: s.symbol, mode: "walk", offRoute: s.offRoute, weakGPS: s.weakGPS, arrived: s.arrived)
    }
}
