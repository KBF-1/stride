# Footpath for iPhone (native app)

The native app is a thin SwiftUI shell around the existing web app (https://kbf-1.github.io/stride/). The web app
keeps doing maps, search, routing and the screens. iOS adds what Safari can't do:

| Feature | How | Where in the code |
|---|---|---|
| Navigation with the screen locked | Core Location + `location` background mode. The native engine keeps tracking the route the web app planned | `App/LocationService.swift`, `FootpathKit/NavigationEngine.swift` |
| Lock Screen Live Activity | ActivityKit, updated by the app while it runs (no push server) | `App/LiveActivityController.swift`, `Widgets/` |
| Dynamic Island | Same Live Activity (compact, minimal and expanded views) | `Widgets/NavigationLiveActivity.swift` |
| Turn notifications while locked | Local notifications at about 45 s before and at each turn, plus off-route and arrival | `App/Feedback.swift` (`TurnNotifications`) |
| Spoken prompts while locked | AVSpeechSynthesizer + `audio` background mode; other audio is ducked | `App/Feedback.swift` (`SpeechOutput`) |
| Haptic turns on iPhone | UIImpactFeedbackGenerator: left = two taps, right = one firm tap, arrival = success. Only while the app is on screen | `App/Feedback.swift` (`Haptics`) |
| Apple Watch | Watch app shows the next turn, distance and ETA. Wrist taps (left/right turn haptics) while the Watch app is open | `Watch/`, `App/WatchConnector.swift` |
| Native GPS and compass for the web app | The web app's location requests go to Core Location | `App/NativeBridge.swift` ↔ `index.html` (`FootpathWeb`, `nativePost`) |

## What you need

- **A Mac with Xcode 16 or later.** iPhone apps can't be built on the iPhone itself.
- **An Apple ID.** A free account can install the app on your own iPhone, but it expires after 7 days and then has to
  be reinstalled from Xcode. The paid **Apple Developer Program** (USD 99/year) is needed for TestFlight, the App Store,
  or installs that don't expire.
- **XcodeGen**, which creates the Xcode project from `project.yml`: `brew install xcodegen`
- iPhone with **iOS 17** or later. Apple Watch with **watchOS 10** or later (optional).
- No API keys are needed for the native features. Japan train data uses the same ODPT key as the web app, entered inside
  the app (see the main README).

## Build and run on your iPhone

```sh
git clone https://github.com/KBF-1/stride.git
cd stride/ios
brew install xcodegen      # once
xcodegen generate          # creates Footpath.xcodeproj
open Footpath.xcodeproj
```

1. In `project.yml`, change `FOOTPATH_BUNDLE_ID` to your own reverse-domain id, e.g. `com.yourname.footpath`.
   Run `xcodegen generate` again. Or set the bundle ids and Team for all three targets in Xcode under
   **Signing & Capabilities**.
2. Select the **Footpath** scheme and your iPhone, then press Run.
   - The first time, turn on **Developer Mode** on the iPhone (Settings › Privacy & Security). If needed, trust your
     developer certificate in Settings › General › VPN & Device Management.
3. Allow **Location (While Using the App)**. When you start your first walk, allow **Notifications**.
4. For the Watch: with the Watch paired, the Watch app installs together with the iPhone app. If it doesn't, open the
   Watch app on the iPhone › Footpath › Install. Or select the **FootpathWatch** scheme and run it on the Watch.

No extra capabilities have to be added by hand. Background modes, Live Activities support and all permission texts
are in `project.yml`. The build doesn't use App Groups, push notifications or time-sensitive notifications.

## Permissions the app asks for

| Prompt | Why | Info.plist key |
|---|---|---|
| Location – While Using | Position, guidance, and guidance while locked during a walk you started | `NSLocationWhenInUseUsageDescription` + `UIBackgroundModes: location` |
| Notifications | Turn, off-route and arrival alerts while the screen is locked | (requested at the first walk) |
| Camera | AR arrow view | `NSCameraUsageDescription` |
| Live Activities | Lock Screen and Dynamic Island | `NSSupportsLiveActivities` (the user can turn it off in Settings › Footpath) |

"Always" location is **not** requested. iOS keeps delivering locations to a walk that was started in the app, and shows
the blue location indicator while it does.

## How it fits together

```
index.html (web app, also runs in Safari unchanged)
   │  nativePost('route' | 'navEnd' | 'haptic' | 'mute' | 'startLocation' | 'startHeading')
   ▼
NativeBridge ──► NavigationCoordinator ──► NavigationEngine (FootpathKit, unit-tested)
   ▲                 │        │        └─► LiveActivityController ─► Widgets (Lock Screen, Dynamic Island)
   │                 │        └─► WatchConnector ─► Watch app
   │                 └─► TurnNotifications / SpeechOutput (only when the app isn't on screen)
LocationService (Core Location) ─► FootpathWeb.fix()/heading() in the web app, and the engine
```

- **Foreground:** the web app does everything as in Safari. Location comes from Core Location instead of the browser.
  The native side keeps the Live Activity and Watch in sync, and plays the haptics the web app asks for.
- **Background / locked:** the web view is suspended. The native engine applies the same rules as the web app: warning
  about 45 s before a turn, prompt about 12 s before, off-route after 3 good fixes, arrival within 15 m. It sends
  notifications, speaks, and updates the Live Activity and Watch.
- **Native-only mode is detected automatically.** `window.webkit.messageHandlers.footpath` exists only inside the app,
  so the web app in Safari behaves exactly as before.

## Testing

- `cd FootpathKit && swift test` runs the navigation engine tests: route decoding, alert/prompt timing, slight-bend
  handling, off-route only on good GPS, arrival, ETA, Watch payload.
- The GitHub Actions workflow `.github/workflows/ios.yml` runs those tests on macOS. It also builds the iPhone app,
  the widget extension and the Watch app for the simulator (unsigned) on every change under `ios/`.
- The same workflow then runs an **end-to-end self-test on the iOS Simulator** (`App/SelfTest.swift`, Debug builds
  only, started with the launch argument `-FootpathSelfTest`):
  1. a simulator location passes through Core Location to the web app;
  2. the web app plans a real Valhalla route and starts navigation;
  3. the native engine receives the route and the Live Activity starts;
  4. a walk is simulated by feeding locations along that route;
  5. arrival is detected by both the native engine and the web app.

  The log and a screenshot are attached to each workflow run.
- **Not tested automatically:** behaviour on a real iPhone or Watch. This covers background location over a long walk,
  Live Activity rendering, Dynamic Island, notifications on the Watch, haptics and speech with the screen locked. These
  need a device and a signed build. Please test a short walk first.

## Known limitations

- **No rerouting while locked.** Routes come from the web app, which is suspended in the background. When you leave
  the route, you get an "Off route – open Footpath" alert. Rerouting happens as soon as the app is open again.
- **Watch wrist taps need the Watch app open.** With it closed, the turn *notifications* still reach the Watch (iOS
  forwards them when the iPhone is locked). On watchOS 11 and later, the Live Activity also appears in the Smart Stack.
  The Watch app doesn't run its own GPS.
- **iPhone haptics only work with the app on screen.** iOS doesn't allow haptics from the background. Notifications
  vibrate according to your notification settings.
- **Live Activity only on the device that started the walk.** There's no push server, so it can't be updated remotely.
  It's marked stale if no update arrives for 2 minutes (for example, no GPS).
- **Train legs aren't shown on the Live Activity.** The view supports a train mode, but Footpath has no transit journey
  planner yet, so every walk is shown as walking.
- **Online only.** The app loads the web app from `FootpathWebURL`. Offline use relies on the web app's service worker
  cache, the same as the installed web app. To host the web app elsewhere, change `FootpathWebURL` **and**
  `WKAppBoundDomains` in `project.yml`.
