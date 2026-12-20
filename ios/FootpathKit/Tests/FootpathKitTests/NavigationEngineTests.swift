import XCTest
@testable import FootpathKit

final class NavigationEngineTests: XCTestCase {
    // Test route: 300 m north, then 200 m east (made up geometry for the test, not map data).
    let start = Coordinate(latitude: 52.5200, longitude: 13.4000)
    let metresPerDegree = 2 * Double.pi * Geo.earthRadius / 360

    func north(_ m: Double) -> Coordinate { Coordinate(latitude: start.latitude + m / metresPerDegree, longitude: start.longitude) }
    func east(_ m: Double) -> Coordinate {
        let corner = north(300)
        return Coordinate(latitude: corner.latitude, longitude: corner.longitude + m / (metresPerDegree * cos(corner.latitude * .pi / 180)))
    }

    func makeRoute() throws -> Route {
        let coords = (0...10).map { north(Double($0) * 30) } + (1...10).map { east(Double($0) * 20) }
        let maneuvers = [
            Maneuver(shapeIndex: 0, text: "Walk north.", pre: "Walk north."),
            Maneuver(shapeIndex: 10, text: "Turn right onto Parkweg.", alert: "Turn right onto Parkweg.", pre: "Turn right onto Parkweg.", angle: 90),
            Maneuver(shapeIndex: 20, text: "You have arrived.", pre: "You have arrived at Cafe.", kind: "arrive")
        ]
        return try Route(coordinates: coords, maneuvers: maneuvers, duration: 360, destinationName: "Cafe")
    }

    func fix(_ c: Coordinate, acc: Double = 5, speed: Double = 1.4, t: TimeInterval = 0) -> LocationFix {
        LocationFix(coordinate: c, accuracy: acc, speed: speed, timestamp: Date(timeIntervalSince1970: 1_000_000 + t))
    }

    func testRouteLengthAndInitialSnapshot() throws {
        let route = try makeRoute()
        XCTAssertEqual(route.length, 500, accuracy: 1)
        let s = NavigationEngine(route: route).initialSnapshot()
        XCTAssertEqual(s.instruction, "Turn right onto Parkweg.")
        XCTAssertEqual(s.distanceToManeuver, 300, accuracy: 1)
        XCTAssertEqual(s.symbol, "arrow.turn.up.right")
        XCTAssertFalse(s.arrived)
    }

    func testWalkingProducesOneAlertOnePromptThenArrival() throws {
        let engine = NavigationEngine(route: try makeRoute())
        var events: [NavigationEvent] = []
        var t: TimeInterval = 0
        for m in stride(from: 0.0, through: 300, by: 5) { t += 3.6; events += engine.update(fix(north(m), t: t)).events }
        for m in stride(from: 5.0, through: 200, by: 5) { t += 3.6; events += engine.update(fix(east(m), t: t)).events }

        let alerts = events.compactMap { e -> (Int, String)? in if case let .alert(i, s) = e { return (i, s) } else { return nil } }
        let prompts = events.compactMap { e -> (Int, String)? in if case let .prompt(i, s) = e { return (i, s) } else { return nil } }
        XCTAssertEqual(alerts.count, 1)
        XCTAssertEqual(alerts.first?.0, 1)
        XCTAssertEqual(alerts.first?.1, "In 70 meters, Turn right onto Parkweg.")
        XCTAssertEqual(prompts.count, 1)
        XCTAssertEqual(prompts.first?.1, "Turn right onto Parkweg.")
        XCTAssertEqual(events.filter { if case .arrived = $0 { return true } else { return false } }.count, 1)
        XCTAssertEqual(events.last, .arrived(speech: "You have arrived at Cafe."))
        XCTAssertFalse(events.contains(.offRoute))
    }

    func testSnapshotDuringWalk() throws {
        let engine = NavigationEngine(route: try makeRoute())
        let r = engine.update(fix(north(100)))
        XCTAssertEqual(r.snapshot.distanceToManeuver, 200, accuracy: 1)
        XCTAssertEqual(r.snapshot.remainingDistance, 400, accuracy: 1)
        XCTAssertEqual(r.snapshot.progress, 0.2, accuracy: 0.01)
        XCTAssertFalse(r.snapshot.weakGPS)
        // route speed 500 m / 360 s until a walking pace has been measured
        XCTAssertEqual(r.snapshot.eta.timeIntervalSince(Date(timeIntervalSince1970: 1_000_000)), 288, accuracy: 2)
    }

    func testOffRouteNeedsThreeGoodFixesAndRecovers() throws {
        let engine = NavigationEngine(route: try makeRoute())
        _ = engine.update(fix(north(50)))
        let away = Coordinate(latitude: north(60).latitude, longitude: east(80).longitude)   // ~80 m east of the path
        XCTAssertEqual(engine.update(fix(away, acc: 10)).events, [])
        XCTAssertEqual(engine.update(fix(away, acc: 10)).events, [])
        let third = engine.update(fix(away, acc: 10))
        XCTAssertEqual(third.events, [.offRoute])
        XCTAssertTrue(third.snapshot.offRoute)
        XCTAssertEqual(engine.update(fix(away, acc: 10)).events, [])          // reported once
        XCTAssertEqual(engine.update(fix(north(70))).events, [.backOnRoute])
    }

    func testPoorAccuracyNeverCountsAsOffRoute() throws {
        let engine = NavigationEngine(route: try makeRoute())
        let away = Coordinate(latitude: north(60).latitude, longitude: east(80).longitude)
        for _ in 0..<6 { XCTAssertFalse(engine.update(fix(away, acc: 65)).events.contains(.offRoute)) }
        XCTAssertTrue(engine.update(fix(away, acc: 65)).snapshot.weakGPS)
    }

    func testSlightBendGetsNoEarlyWarning() throws {
        let coords = (0...10).map { north(Double($0) * 30) }
        let route = try Route(coordinates: coords, maneuvers: [
            Maneuver(shapeIndex: 0, text: "Walk north."),
            Maneuver(shapeIndex: 5, text: "Bear right.", pre: "Bear right.", angle: 20),
            Maneuver(shapeIndex: 10, text: "Arrive", kind: "arrive")
        ], duration: 220, destinationName: "X")
        let engine = NavigationEngine(route: route)
        var events: [NavigationEvent] = []
        for m in stride(from: 0.0, through: 150, by: 5) { events += engine.update(fix(north(m))).events }
        XCTAssertFalse(events.contains { if case .alert = $0 { return true } else { return false } })
        XCTAssertTrue(events.contains(.prompt(maneuver: 1, speech: "Bear right.")))
    }

    func testDecodesTheWebAppRouteMessage() throws {
        // Same shape index.html posts via nativeRoute()
        let json = """
        {"type":"route","muted":true,
         "route":{"coords":[[13.4,52.52],[13.4,52.5227],[13.4029,52.5227]],"time":360,"dist":496.3,
           "maneuvers":[{"idx":0,"text":"Walk north.","alert":null,"pre":"Walk north.","kind":"turn","angle":0},
                        {"idx":1,"text":"Turn right.","alert":"Turn right.","pre":"Turn right.","kind":"turn","angle":90},
                        {"idx":2,"text":"Arrive","alert":null,"pre":null,"kind":"arrive","angle":0}]},
         "destination":{"name":"Cafe","lon":13.4029,"lat":52.5227}}
        """
        let msg = try JSONDecoder().decode(RouteMessage.self, from: Data(json.utf8))
        let route = try Route(message: msg)
        XCTAssertEqual(msg.muted, true)
        XCTAssertEqual(route.coordinates.count, 3)
        XCTAssertEqual(route.coordinates[0], Coordinate(latitude: 52.52, longitude: 13.4))
        XCTAssertEqual(route.maneuvers[1].shapeIndex, 1)
        XCTAssertEqual(route.maneuvers[1].angle, 90)
        XCTAssertEqual(route.destinationName, "Cafe")
        XCTAssertEqual(route.length, 497, accuracy: 3)
    }

    func testRejectsBrokenRoutes() {
        XCTAssertThrowsError(try Route(coordinates: [start], maneuvers: [Maneuver(shapeIndex: 0, text: "x")], duration: 0, destinationName: "x")) {
            XCTAssertEqual($0 as? RouteError, .tooShort)
        }
        XCTAssertThrowsError(try Route(coordinates: [start, north(10)], maneuvers: [Maneuver(shapeIndex: 5, text: "x")], duration: 0, destinationName: "x")) {
            XCTAssertEqual($0 as? RouteError, .badManeuver)
        }
    }

    func testSymbolsAndDistanceText() {
        XCTAssertEqual(NavigationEngine.symbol(kind: "turn", angle: -90), "arrow.turn.up.left")
        XCTAssertEqual(NavigationEngine.symbol(kind: "turn", angle: 15), "arrow.up.right")
        XCTAssertEqual(NavigationEngine.symbol(kind: "turn", angle: 0), "arrow.up")
        XCTAssertEqual(NavigationEngine.symbol(kind: "arrive", angle: 0), "flag.checkered")
        XCTAssertEqual(DistanceFormat.short(64), "60 m")
        XCTAssertEqual(DistanceFormat.short(7.4), "7 m")
        XCTAssertEqual(DistanceFormat.short(1234), "1.2 km")
        XCTAssertEqual(DistanceFormat.spoken(66), "70 meters")
        XCTAssertEqual(DistanceFormat.spoken(1500), "1.5 kilometers")
    }

    func testWatchPayloadRoundTrip() throws {
        let snap = NavigationEngine(route: try makeRoute()).initialSnapshot(now: Date(timeIntervalSince1970: 5))
        let payload = WatchPayload(active: true, snapshot: snap)
        XCTAssertEqual(WatchPayload.decode(try payload.encoded()), payload)
        XCTAssertNil(WatchPayload.decode(["other": 1]))
    }
}
