import AVFoundation
import UIKit
import UserNotifications

/// Taptic Engine patterns requested by the web app at each turn (only possible while the app is on screen).
/// left = two taps, right = one firm tap, arrival = success pattern.
enum Haptics {
    static func play(style: String, strong: Bool) {
        switch style {
        case "left":
            let g = UIImpactFeedbackGenerator(style: .medium)
            g.impactOccurred()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) { g.impactOccurred() }
        case "right":
            UIImpactFeedbackGenerator(style: strong ? .heavy : .medium).impactOccurred()
        case "arrive":
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        default:
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }
}

/// Local notifications for turns while the screen is locked. They also appear on a paired Apple Watch
/// (iOS forwards iPhone notifications to the Watch when the iPhone is locked).
enum TurnNotifications {
    static let identifier = "footpath.navigation"

    static func requestAuthorization() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    /// One notification at a time: each new turn replaces the previous one.
    static func post(title: String, body: String, sound: Bool) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = sound ? .default : nil      // when voice is on, the spoken prompt is the sound
        content.interruptionLevel = .active
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: identifier, content: content, trigger: nil))
    }
}

/// Spoken prompts while Footpath is in the background (the `audio` background mode lets them play
/// with the screen locked; other audio is ducked while speaking).
final class SpeechOutput: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = SpeechOutput()
    private let synthesizer = AVSpeechSynthesizer()

    override init() {
        super.init()
        synthesizer.delegate = self
    }

    func speak(_ text: String) {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
        try? session.setActive(true)
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: Locale.preferredLanguages.first ?? "en-US")
        synthesizer.speak(utterance)
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        if !synthesizer.isSpeaking { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
    }
}
