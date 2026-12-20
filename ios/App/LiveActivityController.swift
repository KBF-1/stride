import ActivityKit
import FootpathKit
import Foundation

/// Starts, updates and ends the navigation Live Activity (Lock Screen + Dynamic Island).
/// Updates are sent from the app while it runs (including in the background during navigation);
/// no push server is involved.
final class LiveActivityController {
    private var activity: Activity<NavigationActivityAttributes>?
    private var lastSent: NavigationActivityAttributes.ContentState?
    private var lastSentAt = Date.distantPast

    func start(destination: String, snapshot: NavigationSnapshot) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }   // user turned Live Activities off
        for old in Activity<NavigationActivityAttributes>.activities {
            Task { await old.end(nil, dismissalPolicy: .immediate) }
        }
        let state = NavigationActivityAttributes.ContentState(snapshot)
        do {
            activity = try Activity.request(
                attributes: NavigationActivityAttributes(destinationName: destination),
                content: ActivityContent(state: state, staleDate: Date().addingTimeInterval(120)),
                pushType: nil)
            lastSent = state
            lastSentAt = Date()
        } catch {
            print("Footpath: Live Activity not started: \(error)")
        }
    }

    /// Throttled: a new instruction, 10 m of progress, or 15 s – whichever comes first.
    func update(_ snapshot: NavigationSnapshot, force: Bool) {
        guard let activity else { return }
        let state = NavigationActivityAttributes.ContentState(snapshot)
        let moved = abs((lastSent?.distanceToManeuver ?? .infinity) - state.distanceToManeuver) >= 10
        guard force || moved || state.instruction != lastSent?.instruction || state.offRoute != lastSent?.offRoute
                || Date().timeIntervalSince(lastSentAt) > 15 else { return }
        lastSent = state
        lastSentAt = Date()
        // staleDate: if updates stop (no GPS), iOS marks the activity stale and the view says so
        Task { await activity.update(ActivityContent(state: state, staleDate: Date().addingTimeInterval(120))) }
    }

    func end(finalState snapshot: NavigationSnapshot?, arrived: Bool) {
        guard let activity else { return }
        let content = snapshot.map { ActivityContent(state: NavigationActivityAttributes.ContentState($0), staleDate: nil) }
        Task { await activity.end(content, dismissalPolicy: arrived ? .after(Date().addingTimeInterval(300)) : .immediate) }
        self.activity = nil
        lastSent = nil
    }
}
