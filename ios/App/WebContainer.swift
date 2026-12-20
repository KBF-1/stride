import SwiftUI
import UIKit
import WebKit

/// Hosts the Footpath web app and wires up the `footpath` message handler (see NativeBridge).
struct WebContainer: UIViewRepresentable {
    func makeCoordinator() -> WebCoordinator { WebCoordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let bridge = NativeBridge()
        let config = WKWebViewConfiguration()
        config.userContentController.add(bridge, name: "footpath")
        config.allowsInlineMediaPlayback = true                 // AR arrow view plays the camera inline
        config.mediaTypesRequiringUserActionForPlayback = []
        config.limitsNavigationsToAppBoundDomains = true        // needed for the web app's service worker (offline maps)

        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never  // the page handles safe areas itself
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true } // Safari › Develop menu on a Mac
        #endif

        bridge.webView = web
        context.coordinator.bridge = bridge
        LocationService.shared.bridge = bridge
        web.load(URLRequest(url: AppConfig.webURL))
        #if DEBUG
        SelfTest.start(webView: web)
        #endif
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

final class WebCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
    var bridge: NativeBridge?

    // Links to other sites (Street View, developer.odpt.org, …) open in Safari.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url, let host = url.host, host != AppConfig.webURL.host,
           navigationAction.navigationType == .linkActivated || navigationAction.targetFrame == nil {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url { UIApplication.shared.open(url) }
        return nil
    }

    // Camera for the AR arrow view: iOS still shows its own camera permission prompt the first time.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == AppConfig.webURL.host && type == .camera ? .grant : .deny)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}
