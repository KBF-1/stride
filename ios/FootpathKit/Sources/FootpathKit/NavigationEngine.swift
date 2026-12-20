import Foundation

/// One location reading from Core Location.
public struct LocationFix: Sendable {
    public var coordinate: Coordinate
    /// Horizontal accuracy in metres.
    public var accuracy: Double
    /// Metres per second; negative when unknown (as Core Location reports it).
    public var speed: Double
    public var timestamp: Date

    public init(coordinate: Coordinate, accuracy: Double, speed: Double = -1, timestamp: Date = Date()) {
        self.coordinate = coordinate
        self.accuracy = accuracy
        self.speed = speed
        self.timestamp = timestamp
    }
}

public enum NavigationEvent: Equatable, Sendable {
    /// Early warning ("In 70 meters, turn right …").
    case alert(maneuver: Int, speech: String)
    /// At the turn.
    case prompt(maneuver: Int, speech: String)
    case offRoute
    case backOnRoute
    case arrived(speech: String)
}

/// What the Lock Screen, Dynamic Island and Watch show.
public struct NavigationSnapshot: Codable, Equatable, Hashable, Sendable {
    public var instruction: String
    public var distanceToManeuver: Double
    public var remainingDistance: Double
    public var eta: Date
    public var symbol: String
    public var maneuverKind: String
    public var maneuverIndex: Int
    public var progress: Double
    public var offRoute: Bool
    public var weakGPS: Bool
    public var arrived: Bool
    public var destinationName: String
}

/// The same guidance rules as the web app (index.html navUpdate), so prompts keep coming while the
/// iPhone is locked and the web view is suspended. It never invents a position: it only reacts to fixes.
public final class NavigationEngine {
    public let route: Route
    private var hint = 0
    private var spoken = Set<String>()
    private var offCount = 0
    private var isOffRoute = false
    private var hasArrived = false
    private var pace: Double?
    private var paceSamples = 0

    public init(route: Route) { self.route = route }

    /// Before the first fix: the first upcoming turn, measured from the start of the route.
    public func initialSnapshot(now: Date = Date()) -> NavigationSnapshot {
        let ni = nextManeuverIndex(along: 0)
        let m = route.maneuvers[ni]
        return snapshot(maneuverIndex: ni, maneuver: m, toTurn: route.cumulative[m.shapeIndex], remaining: route.length,
                        along: 0, now: now, accuracy: 0)
    }

    public func update(_ fix: LocationFix) -> (snapshot: NavigationSnapshot, events: [NavigationEvent]) {
        var events: [NavigationEvent] = []
        let p = fix.coordinate, acc = max(0, fix.accuracy)
        let s = snap(p)
        let onRoute = s.distance <= max(25, 1.5 * acc)
        if onRoute {
            offCount = 0
            hint = s.index
            if isOffRoute { isOffRoute = false; events.append(.backOnRoute) }
        } else if acc <= 40 {                       // never call a poor fix "off route"
            offCount += 1
            if offCount >= 3 && !isOffRoute { isOffRoute = true; events.append(.offRoute) }
        }
        let walking = fix.speed >= 0.4 && fix.speed < 3
        if walking && acc <= 20 {
            pace = pace.map { $0 * 0.95 + fix.speed * 0.05 } ?? fix.speed
            paceSamples += 1
        }
        let remaining = max(0, route.length - s.along)
        if !hasArrived && (Geo.distance(p, route.destination) < 15 || (onRoute && remaining < 10)) {
            hasArrived = true
            events.append(.arrived(speech: route.maneuvers.last?.pre ?? "You have arrived at your destination"))
        }

        let ni = nextManeuverIndex(along: s.along)
        let m = route.maneuvers[ni]
        let toTurn = max(0, route.cumulative[m.shapeIndex] - s.along)
        if !hasArrived {
            // warn ~45 s and prompt ~12 s ahead at the measured walking speed (never tighter than 70 m / 18 m)
            let v = walking ? fix.speed : 1.35
            let alertAt = min(110, max(70, v * 45)), promptAt = min(30, max(18, v * 12))
            let slight = m.kind == "turn" && abs(m.angle) <= 30
            if toTurn <= alertAt && toTurn > promptAt + 10 && !slight && m.kind != "arrive" && !spoken.contains("a\(ni)") {
                spoken.insert("a\(ni)")
                events.append(.alert(maneuver: ni, speech: "In \(DistanceFormat.spoken(toTurn)), \(m.alert ?? m.text)"))
            }
            if toTurn <= promptAt && !spoken.contains("p\(ni)") {
                spoken.insert("p\(ni)"); spoken.insert("a\(ni)")
                if m.kind != "arrive" { events.append(.prompt(maneuver: ni, speech: m.pre ?? m.text)) }
            }
        }
        var result = snapshot(maneuverIndex: ni, maneuver: m, toTurn: toTurn, remaining: remaining, along: s.along, now: fix.timestamp, accuracy: acc)
        result.arrived = hasArrived
        return (result, events)
    }

    // MARK: - internals

    func nextManeuverIndex(along: Double) -> Int {
        route.maneuvers.indices.first { $0 > 0 && route.cumulative[route.maneuvers[$0].shapeIndex] > along + 2 } ?? (route.maneuvers.count - 1)
    }

    /// Nearest point on the route, searching forward from the last known position first.
    func snap(_ p: Coordinate) -> (index: Int, along: Double, distance: Double) {
        let c = route.coordinates
        var best: (index: Int, along: Double, distance: Double) = (0, 0, .infinity)
        func scan(_ range: Range<Int>) {
            for i in range {
                let q = Geo.closestPoint(to: p, onSegment: c[i], c[i + 1])
                let d = Geo.distance(p, q)
                if d < best.distance { best = (i, route.cumulative[i] + Geo.distance(c[i], q), d) }
            }
        }
        scan(max(0, hint - 3)..<(c.count - 1))
        if best.distance > 50 { scan(0..<(c.count - 1)) }
        return best
    }

    private func snapshot(maneuverIndex ni: Int, maneuver m: Maneuver, toTurn: Double, remaining: Double, along: Double, now: Date, accuracy: Double) -> NavigationSnapshot {
        let routeSpeed = route.duration > 0 ? route.length / route.duration : 1.35
        let speed = paceSamples > 30 ? (pace ?? routeSpeed) : routeSpeed
        return NavigationSnapshot(
            instruction: m.text, distanceToManeuver: toTurn, remainingDistance: remaining,
            eta: now.addingTimeInterval(remaining / max(0.3, speed)),
            symbol: Self.symbol(kind: m.kind, angle: m.angle), maneuverKind: m.kind, maneuverIndex: ni,
            progress: route.length > 0 ? min(1, max(0, along / route.length)) : 0,
            offRoute: isOffRoute, weakGPS: accuracy > 30, arrived: hasArrived, destinationName: route.destinationName)
    }

    /// SF Symbol for a maneuver.
    public static func symbol(kind: String, angle: Double) -> String {
        switch kind {
        case "arrive": return "flag.checkered"
        case "stop": return "mappin.and.ellipse"
        case "uturn": return "arrow.uturn.down"
        case "round": return "arrow.triangle.turn.up.right.circle"
        case "stairs": return "figure.stairs"
        default:
            if angle > 30 { return "arrow.turn.up.right" }
            if angle < -30 { return "arrow.turn.up.left" }
            if angle > 10 { return "arrow.up.right" }
            if angle < -10 { return "arrow.up.left" }
            return "arrow.up"
        }
    }
}

/// What the iPhone sends to the Watch (as `["nav": Data]`, a property-list-safe WatchConnectivity payload).
public struct WatchPayload: Codable, Equatable, Sendable {
    public var active: Bool
    public var snapshot: NavigationSnapshot?

    public init(active: Bool, snapshot: NavigationSnapshot?) {
        self.active = active
        self.snapshot = snapshot
    }

    public func encoded() throws -> [String: Any] { ["nav": try JSONEncoder().encode(self)] }

    public static func decode(_ dict: [String: Any]) -> WatchPayload? {
        guard let data = dict["nav"] as? Data else { return nil }
        return try? JSONDecoder().decode(WatchPayload.self, from: data)
    }
}
