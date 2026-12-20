import Foundation

/// The `route` message the web app posts to `window.webkit.messageHandlers.footpath` when navigation
/// starts or after a reroute. Coordinates are [longitude, latitude] pairs (GeoJSON order).
public struct RouteMessage: Decodable {
    public struct ManeuverBody: Decodable {
        public let idx: Double
        public let text: String
        public let alert: String?
        public let pre: String?
        public let kind: String?
        public let angle: Double?
    }
    public struct RouteBody: Decodable {
        public let coords: [[Double]]
        public let maneuvers: [ManeuverBody]
        public let time: Double?
        public let dist: Double?
    }
    public struct Destination: Decodable {
        public let name: String?
        public let lon: Double?
        public let lat: Double?
    }
    public let route: RouteBody
    public let destination: Destination?
    public let muted: Bool?
}

public struct Maneuver: Equatable, Sendable {
    /// Index into the route's coordinates where this maneuver happens.
    public var shapeIndex: Int
    public var text: String
    public var alert: String?
    public var pre: String?
    /// turn, arrive, stop, uturn, round, stairs
    public var kind: String
    /// Signed turn angle in degrees: negative = left, positive = right.
    public var angle: Double

    public init(shapeIndex: Int, text: String, alert: String? = nil, pre: String? = nil, kind: String = "turn", angle: Double = 0) {
        self.shapeIndex = shapeIndex
        self.text = text
        self.alert = alert
        self.pre = pre
        self.kind = kind
        self.angle = angle
    }
}

public enum RouteError: Error, Equatable {
    case tooShort
    case badManeuver
}

public struct Route: Sendable {
    public let coordinates: [Coordinate]
    /// Distance along the route to each coordinate, metres.
    public let cumulative: [Double]
    public let maneuvers: [Maneuver]
    public let length: Double
    public let duration: TimeInterval
    public let destinationName: String
    public let destination: Coordinate

    public init(coordinates: [Coordinate], maneuvers: [Maneuver], duration: TimeInterval, destinationName: String, destination: Coordinate? = nil) throws {
        guard coordinates.count >= 2 else { throw RouteError.tooShort }
        guard !maneuvers.isEmpty, maneuvers.allSatisfy({ $0.shapeIndex >= 0 && $0.shapeIndex < coordinates.count }) else { throw RouteError.badManeuver }
        var cum = [0.0]
        for i in 1..<coordinates.count { cum.append(cum[i - 1] + Geo.distance(coordinates[i - 1], coordinates[i])) }
        self.coordinates = coordinates
        self.cumulative = cum
        self.maneuvers = maneuvers
        self.length = cum[cum.count - 1]
        self.duration = duration
        self.destinationName = destinationName
        self.destination = destination ?? coordinates[coordinates.count - 1]
    }

    public init(message: RouteMessage) throws {
        let coords = message.route.coords.compactMap { pair -> Coordinate? in
            pair.count >= 2 ? Coordinate(latitude: pair[1], longitude: pair[0]) : nil
        }
        let maneuvers = message.route.maneuvers.map {
            Maneuver(shapeIndex: Int($0.idx), text: $0.text, alert: $0.alert, pre: $0.pre, kind: $0.kind ?? "turn", angle: $0.angle ?? 0)
        }
        var dest: Coordinate?
        if let lat = message.destination?.lat, let lon = message.destination?.lon { dest = Coordinate(latitude: lat, longitude: lon) }
        try self.init(coordinates: coords, maneuvers: maneuvers, duration: message.route.time ?? 0,
                      destinationName: message.destination?.name ?? "Destination", destination: dest)
    }
}
