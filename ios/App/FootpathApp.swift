import SwiftUI
import UserNotifications

/// Footpath for iPhone: the existing Footpath web app in a WKWebView, plus the native features a web app
/// can't have – background location, Live Activity / Dynamic Island, Apple Watch, haptics and turn notifications.
@main
struct FootpathApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        WindowGroup {
            WebContainer()
                .ignoresSafeArea()
                .background(Color.black)
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        WatchConnector.shared.activate()
        return true
    }

    // While Footpath is open the web app shows and speaks guidance itself, so turn notifications stay silent.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([])
    }
}

enum AppConfig {
    /// The web app to load. Change FootpathWebURL in project.yml (and WKAppBoundDomains) to host it elsewhere.
    static var webURL: URL {
        if let s = Bundle.main.object(forInfoDictionaryKey: "FootpathWebURL") as? String, let url = URL(string: s) { return url }
        return URL(string: "https://kbf-1.github.io/stride/")!
    }
}
