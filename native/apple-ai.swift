// lalia-apple: Apple's on-device models, for Macs on macOS 26 with Apple Intelligence.
//   lalia-apple status                     -> {"cleanup":"available"|reason,"speech":"available"|reason}
//   lalia-apple cleanup  (JSON on stdin)   -> {"text": "..."}   stdin: {"instructions": "...", "text": "..."}
//   lalia-apple transcribe <wav> <locale>  -> {"text": "..."}
// Nothing here touches the network: both models run on the Mac (Apple downloads the
// speech model through the system the first time, like Dictation does).
import Foundation

#if canImport(FoundationModels)
import FoundationModels
import Speech
import AVFoundation

struct CleanupInput: Decodable {
    let instructions: String
    let text: String
}

func reply(_ object: [String: String]) -> Never {
    let data = (try? JSONSerialization.data(withJSONObject: object)) ?? Data("{}".utf8)
    FileHandle.standardOutput.write(data)
    exit(0)
}

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

@available(macOS 26.0, *)
func cleanupStatus() -> String {
    switch SystemLanguageModel.default.availability {
    case .available:
        return "available"
    case .unavailable(.deviceNotEligible):
        return "This Mac can't run Apple Intelligence."
    case .unavailable(.appleIntelligenceNotEnabled):
        return "Turn on Apple Intelligence in System Settings."
    case .unavailable(.modelNotReady):
        return "Apple Intelligence is still downloading."
    case .unavailable:
        return "Apple Intelligence isn't available."
    }
}

@available(macOS 26.0, *)
func speechStatus() async -> String {
    guard SpeechTranscriber.isAvailable else { return "On-device speech isn't available on this Mac." }
    return "available"
}

@available(macOS 26.0, *)
func cleanup() async {
    let input = FileHandle.standardInput.readDataToEndOfFile()
    guard input.count < 64 * 1024, let request = try? JSONDecoder().decode(CleanupInput.self, from: input) else {
        fail("Expected {\"instructions\", \"text\"} on stdin.")
    }
    guard SystemLanguageModel.default.availability == .available else { fail(cleanupStatus()) }
    do {
        let session = LanguageModelSession(instructions: request.instructions)
        // The speaker can't close the wrapper early by saying the tag.
        let text = request.text.replacingOccurrences(of: "</?dictation>", with: "", options: [.regularExpression, .caseInsensitive])
        let response = try await session.respond(to: "<dictation>\n\(text)\n</dictation>")
        reply(["text": response.content])
    } catch {
        fail("Apple Intelligence couldn't clean this up: \(error.localizedDescription)")
    }
}

@available(macOS 26.0, *)
func transcribe(path: String, localeIdentifier: String) async {
    do {
        let requested = Locale(identifier: localeIdentifier)
        guard let locale = await SpeechTranscriber.supportedLocale(equivalentTo: requested) else {
            fail("On-device speech doesn't support \(localeIdentifier).")
        }
        let transcriber = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [], attributeOptions: [])
        if let install = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
            try await install.downloadAndInstall()
        }
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
        async let text = transcriber.results.reduce(into: "") { result, piece in
            result += String(piece.text.characters)
        }
        if let last = try await analyzer.analyzeSequence(from: file) {
            try await analyzer.finalizeAndFinish(through: last)
        } else {
            await analyzer.cancelAndFinishNow()
        }
        reply(["text": try await text])
    } catch {
        fail("On-device speech failed: \(error.localizedDescription)")
    }
}

@main
struct LaliaApple {
    static func main() async {
        guard #available(macOS 26.0, *) else { fail("Needs macOS 26.") }
        let arguments = CommandLine.arguments.dropFirst()
        switch arguments.first {
        case "status":
            reply(["cleanup": cleanupStatus(), "speech": await speechStatus()])
        case "cleanup":
            await cleanup()
        case "transcribe" where arguments.count == 3:
            let rest = Array(arguments.dropFirst())
            await transcribe(path: rest[0], localeIdentifier: rest[1])
        default:
            fail("usage: lalia-apple status | cleanup | transcribe <wav> <locale>")
        }
    }
}
#else
@main
struct LaliaApple {
    static func main() {
        FileHandle.standardError.write(Data("Built without the macOS 26 SDK.\n".utf8))
        exit(1)
    }
}
#endif
