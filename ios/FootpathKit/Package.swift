// swift-tools-version:5.9
// Platform-independent navigation logic shared by the iPhone app, the Live Activity widget and the Watch app.
// Only uses Foundation, so `swift test` runs it on macOS (and Linux) without a simulator.
import PackageDescription

let package = Package(
    name: "FootpathKit",
    platforms: [.iOS(.v17), .watchOS(.v10), .macOS(.v13)],
    products: [.library(name: "FootpathKit", targets: ["FootpathKit"])],
    targets: [
        .target(name: "FootpathKit"),
        .testTarget(name: "FootpathKitTests", dependencies: ["FootpathKit"])
    ]
)
