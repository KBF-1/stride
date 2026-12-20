import Foundation

public struct Coordinate: Codable, Equatable, Hashable, Sendable {
    public var latitude: Double
    public var longitude: Double
    public init(latitude: Double, longitude: Double) {
        self.latitude = latitude
        self.longitude = longitude
    }
}

public enum Geo {
    public static let earthRadius = 6_371_008.8

    static func rad(_ degrees: Double) -> Double { degrees * .pi / 180 }

    /// Great-circle distance in metres (haversine).
    public static func distance(_ a: Coordinate, _ b: Coordinate) -> Double {
        let dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude)
        let h = sin(dLat / 2) * sin(dLat / 2) + cos(rad(a.latitude)) * cos(rad(b.latitude)) * sin(dLon / 2) * sin(dLon / 2)
        return 2 * earthRadius * asin(min(1, sqrt(h)))
    }

    /// Initial bearing from a to b, degrees clockwise from north (0..<360).
    public static func bearing(_ a: Coordinate, _ b: Coordinate) -> Double {
        let y = sin(rad(b.longitude - a.longitude)) * cos(rad(b.latitude))
        let x = cos(rad(a.latitude)) * sin(rad(b.latitude)) - sin(rad(a.latitude)) * cos(rad(b.latitude)) * cos(rad(b.longitude - a.longitude))
        let deg = atan2(y, x) * 180 / .pi
        return (deg + 360).truncatingRemainder(dividingBy: 360)
    }

    /// Closest point to `p` on segment a–b, using a local flat projection (accurate at walking scale).
    public static func closestPoint(to p: Coordinate, onSegment a: Coordinate, _ b: Coordinate) -> Coordinate {
        let k = cos(rad(a.latitude))
        let bx = (b.longitude - a.longitude) * k, by = b.latitude - a.latitude
        let px = (p.longitude - a.longitude) * k, py = p.latitude - a.latitude
        let len2 = bx * bx + by * by
        let t = len2 > 0 ? max(0, min(1, (px * bx + py * by) / len2)) : 0
        return Coordinate(latitude: a.latitude + by * t, longitude: a.longitude + (b.longitude - a.longitude) * t)
    }
}

/// Metric distance text, matching the web app.
public enum DistanceFormat {
    public static func short(_ metres: Double) -> String {
        let m = max(0, metres)
        if m < 10 { return "\(Int(m.rounded())) m" }
        if m < 1000 { return "\(Int((m / 10).rounded()) * 10) m" }
        return String(format: "%.1f km", m / 1000)
    }

    public static func spoken(_ metres: Double) -> String {
        let m = max(0, metres)
        if m < 1000 { return "\(max(10, Int((m / 10).rounded()) * 10)) meters" }
        return String(format: "%.1f kilometers", m / 1000)
    }
}
