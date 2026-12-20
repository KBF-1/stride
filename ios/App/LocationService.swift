import CoreLocation
import FootpathKit

/// Core Location for the web app (foreground) and the navigation engine (foreground and background).
/// Only "While Using" permission is requested: navigation started in the app keeps receiving locations
/// when the screen locks thanks to the `location` background mode (iOS shows the blue location indicator).
final class LocationService: NSObject, CLLocationManagerDelegate {
    static let shared = LocationService()

    weak var bridge: NativeBridge?
    private let manager = CLLocationManager()
    private var wantsUpdates = false
    private var backgroundSession: CLBackgroundActivitySession?
    /// Turned off only by the CI self-test, which feeds its own fixes through `inject`.
    var acceptsDeviceFixes = true

    override init() {
        super.init()
        manager.delegate = self
        manager.activityType = .fitness
        manager.distanceFilter = kCLDistanceFilterNone
        manager.headingFilter = 2
    }

    func start(highAccuracy: Bool) {
        wantsUpdates = true
        manager.desiredAccuracy = highAccuracy ? kCLLocationAccuracyBest : kCLLocationAccuracyNearestTenMeters
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .denied, .restricted: bridge?.sendLocationError(code: 1)
        default: manager.startUpdatingLocation()
        }
    }

    func startHeading() {
        if CLLocationManager.headingAvailable() { manager.startUpdatingHeading() }
    }

    func beginNavigation() {
        wantsUpdates = true
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.pausesLocationUpdatesAutomatically = false
        manager.allowsBackgroundLocationUpdates = true          // requires UIBackgroundModes: location
        manager.showsBackgroundLocationIndicator = true
        if backgroundSession == nil { backgroundSession = CLBackgroundActivitySession() }
        manager.startUpdatingLocation()
    }

    func endNavigation() {
        manager.allowsBackgroundLocationUpdates = false
        backgroundSession?.invalidate()
        backgroundSession = nil
    }

    // MARK: CLLocationManagerDelegate

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            if wantsUpdates { manager.startUpdatingLocation() }
        case .denied, .restricted:
            bridge?.sendLocationError(code: 1)
        default:
            break
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        for l in locations where l.horizontalAccuracy >= 0 && acceptsDeviceFixes { process(l) }
    }

    func inject(_ location: CLLocation) { process(location) }

    private func process(_ l: CLLocation) {
        bridge?.sendFix(l)
        NavigationCoordinator.shared.handle(LocationFix(
            coordinate: Coordinate(latitude: l.coordinate.latitude, longitude: l.coordinate.longitude),
            accuracy: l.horizontalAccuracy, speed: l.speed, timestamp: l.timestamp))
    }

    func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
        bridge?.sendHeading(newHeading.trueHeading >= 0 ? newHeading.trueHeading : newHeading.magneticHeading)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard let code = (error as? CLError)?.code else { return }
        if code == .denied { bridge?.sendLocationError(code: 1) }
        else if code != .locationUnknown { bridge?.sendLocationError(code: 2) }   // locationUnknown is temporary
    }
}
