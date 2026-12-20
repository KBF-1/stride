#if DEBUG
import ActivityKit
import CoreLocation
import FootpathKit
import Foundation
import UIKit
import WebKit

/// End-to-end check used by CI on the iOS Simulator (launch argument -FootpathSelfTest; Debug builds only).
/// Uses the real web app, real Core Location (simulator location) and the real routing service.
/// Only the walk is simulated: locations are fed along the planned route at walking speed.
final class SelfTest {
    static var isEnabled: Bool { ProcessInfo.processInfo.arguments.contains("-FootpathSelfTest") }
    private static var current: SelfTest?

    static func start(webView: WKWebView) {
        guard isEnabled, current == nil else { return }
        let test = SelfTest(webView: webView)
        current = test
        test.run()
    }

    private weak var webView: WKWebView?
    private var failures: [String] = []
    private var events: [String] = []

    private init(webView: WKWebView) { self.webView = webView }

    private var appState: String {
        switch UIApplication.shared.applicationState {
        case .active: return "active"
        case .inactive: return "inactive (a system alert or sheet covers the app)"
        case .background: return "background"
        @unknown default: return "unknown"
        }
    }
    private func log(_ s: String) { print("SELFTEST \(s)"); fflush(stdout) }
    private func check(_ ok: Bool, _ what: String) {
        log((ok ? "ok   " : "FAIL ") + what)
        if !ok { failures.append(what) }
    }
    private func after(_ seconds: Double, _ f: @escaping () -> Void) { DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: f) }
    private func js(_ source: String, _ done: @escaping (String) -> Void) {
        webView?.evaluateJavaScript(source) { result, error in
            if let error { done("JS error: \(error.localizedDescription)") } else { done(result.map { "\($0)" } ?? "nil") }
        }
    }
    private func waitFor(_ condition: String, timeout: Double, _ done: @escaping (Bool) -> Void) {
        let deadline = Date().addingTimeInterval(timeout)
        func poll() {
            js("(() => { try { return (\(condition)) ? 'yes' : 'no' } catch (e) { return 'no' } })()") { r in
                if r == "yes" { done(true) } else if Date() > deadline { done(false) } else { self.after(1, poll) }
            }
        }
        poll()
    }

    private func run() {
        log("waiting for the web app and a Core Location fix")
        waitFor("S.pos", timeout: 45) { [self] gotFix in
            js("JSON.stringify({bridge: !!window.FootpathWeb, native: !!(window.webkit && webkit.messageHandlers && webkit.messageHandlers.footpath), pos: S.pos, acc: S.acc})") { [self] r in
                log("web state \(r)")
                check(gotFix, "Core Location fix reached the web app through the bridge")
                check(r.contains("\"native\":true"), "web app detected the native bridge")
                guard gotFix else { return finish() }
                planRoute()
            }
        }
    }

    private func planRoute() {
        js("(() => { const p = S.pos; openPlace({name: 'Self-test destination', sub: '', ll: [p[0] + 0.0035, p[1]]}); previewRoute(); return 'requested'; })()") { [self] r in
            log("route \(r)")
            waitFor("S.route && !document.querySelector('#vRoute').classList.contains('hidden')", timeout: 40) { [self] ok in
                check(ok, "web app planned a walking route (Valhalla)")
                guard ok else { return finish() }
                js("(() => { document.querySelector('#rStart').click(); return Math.round(S.route.dist) + ' m, ' + S.route.maneuvers.length + ' maneuvers'; })()") { [self] r in
                    log("navigation started: \(r)")
                    after(3) { [self] in checkStarted() }
                }
            }
        }
    }

    private func checkStarted() {
        let engine = NavigationCoordinator.shared.engine
        check(engine != nil, "route message decoded and native navigation engine started")
        check(!Activity<NavigationActivityAttributes>.activities.isEmpty, "Live Activity started")
        logActivity("at start")
        guard let route = engine?.route else { return finish() }
        NavigationCoordinator.shared.eventObserver = { [weak self] e in
            self?.events.append("\(e)")
            self?.log("event \(e)")
        }
        LocationService.shared.acceptsDeviceFixes = false
        walk(route: route)
    }

    private func walk(route: Route) {
        var points: [Coordinate] = []
        let c = route.coordinates
        for i in 0..<(c.count - 1) {
            let n = max(1, Int(Geo.distance(c[i], c[i + 1]) / 5))
            for k in 0..<n {
                let t = Double(k) / Double(n)
                points.append(Coordinate(latitude: c[i].latitude + (c[i + 1].latitude - c[i].latitude) * t,
                                         longitude: c[i].longitude + (c[i + 1].longitude - c[i].longitude) * t))
            }
        }
        points.append(c[c.count - 1])
        // a real walk keeps reporting GPS after arrival: stand at the end for a few more fixes
        points += Array(repeating: c[c.count - 1], count: 3)
        log("walking \(points.count) fixes along \(Int(route.length)) m; app state: \(appState)")
        let t0 = Date()
        var i = 0
        func step() {
            guard i < points.count else {
                after(4) { [self] in done() }
                return
            }
            let p = points[i]
            let course = i + 1 < points.count ? Geo.bearing(p, points[i + 1]) : -1
            let loc = CLLocation(coordinate: CLLocationCoordinate2D(latitude: p.latitude, longitude: p.longitude), altitude: 0,
                                 horizontalAccuracy: 5, verticalAccuracy: 5, course: course, speed: 1.4,
                                 timestamp: t0.addingTimeInterval(Double(i) * 3.6))
            LocationService.shared.inject(loc)
            if i == points.count / 2 { logActivity("halfway") }
            i += 1
            after(0.15, step)
        }
        step()
    }

    private func logActivity(_ label: String) {
        if let a = Activity<NavigationActivityAttributes>.activities.first {
            let s = a.content.state
            log("Live Activity \(label): [\(a.activityState)] \(s.symbol) \(DistanceFormat.short(s.distanceToManeuver)) · \(s.instruction) · \(DistanceFormat.short(s.remainingDistance)) left · arrived=\(s.arrived)")
        } else {
            log("Live Activity \(label): none")
        }
    }

    private func done() {
        logActivity("at the end")
        log("app state: \(appState)")
        log("native events: \(events.count) – \(events.map { String($0.prefix(40)) }.joined(separator: " | "))")
        check(NavigationCoordinator.shared.engine == nil, "native navigation finished at the destination")
        js("JSON.stringify({nav: S.nav, arrivedView: !document.querySelector('#vArrived').classList.contains('hidden'), pos: S.pos, lastFix: lastFixT})") { [self] r in
            log("web after walk \(r)")
            check(r.contains("\"arrivedView\":true"), "web app shows the arrival screen")
            finish()
        }
    }

    private func finish() {
        log(failures.isEmpty ? "PASS" : "FAIL: " + failures.joined(separator: "; "))
        after(1) { exit(0) }
    }
}
#endif
