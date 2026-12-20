import CoreLocation
import FootpathKit
import UIKit
import WebKit

/// Messages between the web app and iOS.
///
/// Web → native (`window.webkit.messageHandlers.footpath.postMessage({type, ...})`):
///   startLocation {highAccuracy}, startHeading, route {route, destination, muted}, navEnd {arrived},
///   haptic {style: left|right|straight|arrive, strong}, mute {muted}
/// Native → web (`window.FootpathWeb`): fix(lat, lon, accuracy, speed, course, timeMs), heading(deg), locationError(code)
final class NativeBridge: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "startLocation":
            LocationService.shared.start(highAccuracy: body["highAccuracy"] as? Bool ?? true)
        case "startHeading":
            LocationService.shared.startHeading()
        case "route":
            guard JSONSerialization.isValidJSONObject(body),
                  let data = try? JSONSerialization.data(withJSONObject: body),
                  let msg = try? JSONDecoder().decode(RouteMessage.self, from: data),
                  let route = try? Route(message: msg) else { return }
            NavigationCoordinator.shared.start(route: route, muted: msg.muted ?? false)
        case "navEnd":
            NavigationCoordinator.shared.end(arrived: body["arrived"] as? Bool ?? false)
        case "haptic":
            Haptics.play(style: body["style"] as? String ?? "", strong: body["strong"] as? Bool ?? false)
        case "mute":
            NavigationCoordinator.shared.muted = body["muted"] as? Bool ?? false
        default:
            break
        }
    }

    /// The web view keeps running while a system alert or Control Center covers the app (.inactive);
    /// only in the background is it suspended, so only then are fixes not forwarded.
    private var webViewRunning: Bool { UIApplication.shared.applicationState != .background }

    func sendFix(_ l: CLLocation) {
        guard webViewRunning else { return }       // the web view is suspended in the background
        let ms = Int64(l.timestamp.timeIntervalSince1970 * 1000)
        js("window.FootpathWeb&&FootpathWeb.fix(\(l.coordinate.latitude),\(l.coordinate.longitude),\(l.horizontalAccuracy),\(num(l.speed)),\(num(l.course)),\(ms))")
    }

    func sendHeading(_ degrees: Double) {
        guard webViewRunning, degrees.isFinite else { return }
        js("window.FootpathWeb&&FootpathWeb.heading(\(degrees))")
    }

    /// 1 = permission denied, 2 = position unavailable (same codes as the web Geolocation API).
    func sendLocationError(code: Int) { js("window.FootpathWeb&&FootpathWeb.locationError(\(code))") }

    private func num(_ v: Double) -> String { v.isFinite && v >= 0 ? String(v) : "-1" }
    private func js(_ source: String) { webView?.evaluateJavaScript(source, completionHandler: nil) }
}
