import ActivityKit
import FootpathKit
import SwiftUI
import WidgetKit

@main
struct FootpathWidgetsBundle: WidgetBundle {
    var body: some Widget {
        NavigationLiveActivity()
    }
}

/// Lock Screen banner + Dynamic Island for an active walk.
struct NavigationLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: NavigationActivityAttributes.self) { context in
            LockScreenNavigationView(state: context.state, destination: context.attributes.destinationName, stale: context.isStale)
                .activityBackgroundTint(Color.black.opacity(0.78))
                .activitySystemActionForegroundColor(Color.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: context.state.symbol)
                        .font(.system(size: 34, weight: .bold))
                        .foregroundStyle(context.state.offRoute ? Color.orange : Color.blue)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(DistanceFormat.short(context.state.distanceToManeuver))
                        .font(.title2.bold())
                        .monospacedDigit()
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.attributes.destinationName)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(context.state.offRoute ? "Off route – open Footpath to reroute" : context.state.instruction)
                            .font(.headline)
                            .lineLimit(2)
                        HStack {
                            Text("Arrive ") + Text(context.state.eta, style: .time)
                            Spacer()
                            Text("\(DistanceFormat.short(context.state.remainingDistance)) left")
                        }
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    }
                }
            } compactLeading: {
                Image(systemName: context.state.symbol)
                    .foregroundStyle(context.state.offRoute ? Color.orange : Color.blue)
            } compactTrailing: {
                Text(DistanceFormat.short(context.state.distanceToManeuver))
                    .monospacedDigit()
            } minimal: {
                Image(systemName: context.state.symbol)
                    .foregroundStyle(Color.blue)
            }
            .keylineTint(Color.blue)
        }
    }
}

struct LockScreenNavigationView: View {
    let state: NavigationActivityAttributes.ContentState
    let destination: String
    let stale: Bool

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: state.arrived ? "flag.checkered" : state.symbol)
                .font(.system(size: 36, weight: .bold))
                .foregroundStyle(state.offRoute ? Color.orange : Color.blue)
                .frame(width: 52)
            VStack(alignment: .leading, spacing: 3) {
                if state.arrived {
                    Text("Arrived at \(destination)").font(.headline)
                } else {
                    Text(DistanceFormat.short(state.distanceToManeuver))
                        .font(.title2.bold())
                        .monospacedDigit()
                    Text(state.offRoute ? "Off route – open Footpath to reroute" : state.instruction)
                        .font(.subheadline)
                        .lineLimit(2)
                }
                HStack(spacing: 6) {
                    Image(systemName: state.mode == "train" ? "tram.fill" : "figure.walk")
                    Text("Arrive ") + Text(state.eta, style: .time)
                    Text("· \(DistanceFormat.short(state.remainingDistance)) left")
                    if stale || state.weakGPS {
                        Text(stale ? "· no recent GPS" : "· weak GPS").foregroundStyle(Color.orange)
                    }
                }
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .foregroundStyle(Color.white)
    }
}
