// Per-recording route monitor. Compile with Scribe's AirPodsAudioRouter.
// T3 owns microphone permission and capture. This process never reads audio.
import Foundation
import CoreAudio
import Darwin

// Scribe's only FlowCore/UI dependencies. Do not open Scribe's settings or logs.
public enum MicrophoneRoutingMode { case automatic, builtInOnly, preferBluetooth }
struct DiagnosticLogger {
    static let shared = DiagnosticLogger()
    func info(_ category: String, _ message: String, fields: [String: String]) {}
}
final class AirPodsStemControl {
    enum Action: UInt32 { case pause = 1, toggle = 2 }
    func start(outputUID: String, onAction: @escaping (Action) -> Void) {}
    func stop() {}
}
enum MediaPlaybackController {
    static func handleAirPodsPressIfMicIdle(_ action: AirPodsStemControl.Action) {}
}

private typealias Audio = CadenceCoreAudio
private struct Route: Encodable, Equatable {
    let builtIn: String?
    let headset: String?
    let wired: String?
    let safeDefault: Bool
}

private final class Monitor {
    private var router: AirPodsAudioRouter?
    private var attempted: AudioDeviceID?
    private var lastOutput: AudioDeviceID?

    func route(prepare: Bool = true) -> Route {
        let output = Audio.defaultOutputDeviceID()
        let builtIn = Audio.findBuiltInInputDevice()
        let wired = Audio.findWiredExternalInputDevice()
        if lastOutput != output {
            release()
            lastOutput = output
        }
        var headset: String?
        var usable = Set([builtIn?.id, wired?.id].compactMap { $0 })
        if Audio.isBluetoothTransport(Audio.transportType(output)),
           let device = Audio.discoverBluetoothHeadsets().first(where: { $0.outputDeviceID == output }),
           let mic = device.inputDeviceID, Audio.isAlive(mic) {
            // If Scribe/Airband already owns a high-quality route, borrow it.
            // Otherwise Scribe's automatic policy may upgrade an idle output
            // once per connection. Never interrupt busy media to try a switch.
            if prepare, !device.isInSCO, device.canUseStereoHFP, !device.isOutputRunning, !device.isInputRunning,
               attempted != output {
                attempted = output
                let owner = AirPodsAudioRouter()
                router = owner
                _ = owner.prepareForCapture()
            }
            if Audio.defaultOutputDeviceID() == output,
               Audio.currentAudioProfile(output) == BTAudioProperty.profileSCO,
               Audio.nominalSampleRate(output) >= 44_100,
               Audio.stereoHFPAllowed(output) != false, Audio.isAlive(mic) {
                headset = Audio.deviceName(mic) ?? device.name
                usable.insert(mic)
            } else if router != nil {
                // Release degraded (<44.1 kHz or HID-blocked) SCO instead of trapping AirPods in muffled mode.
                release()
            }
        }
        return Route(builtIn: builtIn?.name, headset: headset, wired: wired?.name,
                     safeDefault: usable.contains(Audio.defaultInputDeviceID()))
    }

    func release() {
        guard let active = router else {
            attempted = nil
            return
        }
        let outID = lastOutput ?? Audio.defaultOutputDeviceID()
        let savedVol: Float? = (outID != 0 && Audio.isAlive(outID) &&
            Audio.currentAudioProfile(outID) == BTAudioProperty.profileSCO)
            ? Audio.getOutputVolume(outID).flatMap { $0 >= 0.02 ? $0 : nil }
            : nil
        active.shutdownSynchronously()
        router = nil
        attempted = nil
        // shutdownSynchronously() uses waitForA2DP:false and may fade SCO volume to 0 while
        // audio is playing. Wait briefly for A2DP handoff and restore the user's volume.
        if let vol = savedVol, outID != 0, Audio.isAlive(outID) {
            let deadline = DispatchTime.now() + .milliseconds(800)
            while DispatchTime.now() < deadline && Audio.isAlive(outID) &&
                  Audio.currentAudioProfile(outID) != BTAudioProperty.profileA2DP {
                Thread.sleep(forTimeInterval: 0.02)
            }
            if Audio.isAlive(outID), Audio.currentAudioProfile(outID) == BTAudioProperty.profileA2DP {
                _ = Audio.setCenteredOutputVolume(outID, volume: vol, expectedProfile: BTAudioProperty.profileA2DP)
                Audio.rebalanceIfDrifted(outID, expectedProfile: BTAudioProperty.profileA2DP, preferredVolume: vol)
            }
        }
    }
}

@main
struct AstraMicRoute {
    static func main() {
        do { try run() } catch { exit(1) }
    }

    static func run() throws {
        let monitor = Monitor()
        defer { monitor.release() }
        let encoder = JSONEncoder()
        if CommandLine.arguments.dropFirst().first == "--check" {
            print(String(decoding: try encoder.encode(monitor.route(prepare:false)), as: UTF8.self))
            return
        }
        // launchd supplies a single accepted, IPv4 loopback-only socket on stdin.
        guard CommandLine.arguments.dropFirst().first == "--serve" else { return }
        signal(SIGPIPE, SIG_IGN)
        var request = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        var socket = pollfd(fd: STDIN_FILENO, events: Int16(POLLIN), revents: 0)
        let end = Data("\r\n\r\n".utf8)
        while request.range(of: end) == nil {
            guard request.count < buffer.count, poll(&socket, 1, 1500) > 0 else { return }
            let count = read(STDIN_FILENO, &buffer, buffer.count - request.count)
            guard count > 0 else { return }
            request.append(contentsOf: buffer.prefix(count))
        }
        guard request.range(of: end)?.upperBound == request.endIndex else { return }
        let lines = String(decoding: request, as: UTF8.self).lowercased().components(separatedBy: "\r\n")
        let isCallRoute = lines.first == "post /route?mode=call http/1.1"
        guard (lines.first == "post /route http/1.1" || isCallRoute),
              lines.filter({ $0.hasPrefix("host:") }) == ["host: 127.0.0.1:49674"],
              lines.filter({ $0.hasPrefix("origin:") }) == ["origin: t3code://app"],
              lines.filter({ $0.hasPrefix("content-length:") }) == ["content-length: 0"],
              !lines.contains(where: { $0.hasPrefix("transfer-encoding:") }) else { return }
        // Only the browser's T3 app origin can read the selected input labels.
        let output = FileHandle.standardOutput
        let response = "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: t3code://app\r\nCache-Control: no-store\r\nContent-Type: application/x-ndjson\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"
        try output.write(contentsOf: Data(response.utf8))
        var last: Route?
        let deadline = DispatchTime.now() + .seconds(isCallRoute ? 3660 : 1210)
        repeat {
            let route = monitor.route()
            if route != last {
                try output.write(contentsOf: encoder.encode(route) + Data([10]))
                last = route
            }
            // A closed window, aborted fetch or normal stop ends the session.
        } while poll(&socket, 1, 350) == 0 && DispatchTime.now() < deadline
    }
}
