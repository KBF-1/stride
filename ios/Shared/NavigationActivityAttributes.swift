import ActivityKit
import Foundation

/// Live Activity data, shared by the app (which starts and updates it) and the widget extension (which draws it
/// on the Lock Screen and in the Dynamic Island).
struct NavigationActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var instruction: String
        var distanceToManeuver: Double
        var remainingDistance: Double
        var eta: Date
        var symbol: String
        /// "walk" today. Train legs need a transit journey planner, which Footpath doesn't have yet.
        var mode: String
        var offRoute: Bool
        var weakGPS: Bool
        var arrived: Bool
    }

    var destinationName: String
}
