# T3 Code Customizations

Personal UI & workflow customizations for **T3 Code Desktop (Nightly)**, loaded via T3 Code's built-in **View → Use Custom Frontend…** directory (`~/.t3/custom-frontend`) with zero modification to the signed `.app` bundle.

## Install on macOS

Use **T3 Code (Nightly)** in `/Applications`, Git and `/usr/bin/python3`. The sync script reads the client from your installed app. Nightly 6600 was checked in an isolated client. The compatibility checker uses Node.js from `/usr/local/bin/node` or `/opt/homebrew/bin/node`.

1. Check `~/.t3/tools/t3-usage-layout` and `~/.t3/custom-frontend` first. If you already have this checkout, use **Update** below. Back up any other setup before proceeding. The script writes directly to the second directory.
2. For a fresh install, use these exact paths. The script looks for its source files here.

   ```bash
   mkdir -p "$HOME/.t3/tools" &&
   git clone https://github.com/sirbuggington/t3-code-custom.git "$HOME/.t3/tools/t3-usage-layout" &&
   /usr/bin/python3 "$HOME/.t3/tools/t3-usage-layout/sync-custom-frontend.py" --force
   ```

3. In T3 Code, choose **View → Use Custom Frontend…**. Press **⌘⇧G**, enter `~/.t3/custom-frontend` and select that folder. The sidebar should show **Working** and **Usage → Limits** should have a **Layout** control.

The scripts run inside T3 and use your existing accounts, threads and usage data. This repo contains the customizations only. Your settings stay local.

## What's Inside

| File | Purpose |
| --- | --- |
| `sync-custom-frontend.py` | Extracts Nightly's bundled web client into `~/.t3/custom-frontend`, injects the six scripts and stylesheet below, and connects native Snooze presets when available. |
| `t3-usage-layout.js` | Interactive **Usage → Limits** **Layout** control (drag-to-reorder, show/hide, 5-hour toggle, tier-weighted `%` & pace icons, Stock/Compact/Ultra density, duplicate mirror deduplication), active-chat spotlight highlight, and low-quota dot + 8s toast alert. |
| `t3-sidebar-power.js` | Fused top pill (**Group**, **Unread / Unreplied**, **Working**) with sliding highlight thumb, animated Folder/Recent mode morph, auto-collapse folders on Project mode entry, smooth-expanding Working drawer with exact native T3 states/timers/subagent counts, persistent Unread/Unreplied toggle with native hover Snooze + Settle, 1s hover reply-peek side popover, 10s "Just finished" pop-up cards, last-message sorting that respects recent manual placements, same-project bracketed thread groups, native right-click menus, auto-focus reply box on thread switch, and monochrome **MacBook Pro**, **Desktop** and **Mac mini** machine tags. |
| `t3-project-colors.js` | Automatic per-project accent colors extracted from project logos (keeping `No project` neutral), subtle sidebar accents, top header accent bar, and calibrated dark-Ocean user chat bubbles with high-contrast links. |
| `t3-model-picker.css` | Minimal Ocean model picker styling, quota rail and account header. Keeps the native mic available when the Astra recorder is unavailable. |
| `t3-astra-voice.js` and `t3-astra-capture.js` | Tap Control or click the GPT-6.3 Astra mic to start recording. Tap Control again or click Stop to attach the WAV. Esc or × asks before discarding a recording longer than 10 seconds. The mic stays on while you decide. Press Esc again to keep recording. A composer refresh preserves the take. Leaving the chat stops the mic and keeps an interrupted clip in the original draft in this window. |
| `t3-codex-handoff.js` | When you send from a different Codex account during a reply, T3 interrupts that run and sends your message as the next turn in the same chat. Picking an account alone, switching models on one account and explicitly queueing a message keep their usual behavior. |
| `t3-model-picker.js` | Keeps click-to-open behavior, shows weekly quota and reset countdowns, and toggles Fast Mode with **⌘E** on supported models. |
| `t3-jump-to-reply.js` | Minimal floating bottom-right icon button (expands on hover to "Top of reply") that jumps straight to the start of the latest assistant reply when scrolled past it. |
| `t3-activity.js` | Written progress stays in chat while work or child agents are active. When the answer arrives, open **Updates** in the activity bar to read earlier progress. Steers and automatic follow-ups share one bar above the first update. Its status and timer stay on the left, with full labels on the right where space permits. The bar scrolls with the conversation. This works with **Settings → Labs → Fold background updates** on or off. |
| `t3-update-steps.js`, `update_steps.py` | While an agent works, its updates are grouped under the steps it names. An update names a step with a bold first line of its own, such as `**Release version 35**`. One step is open at a time, starting with the current one. Updates without step names become single lines with their age, one open at a time. The newest stays in full, the last three stay in view, and older ones share one row. Replies to a message you sent, questions, requests it recognizes, images and longer messages stay in full. A blue dot marks where unread updates begin. When the work is done, T3's own layout returns. |
| `t3-caramel-reader.js`, `t3-caramel-playback.js`, `t3-caramel-audio.js` | Local Caramel 2 speech, voice selection, highlighting and playback controls. |
| `t3-caramel.py`, `install-caramel.sh` | Install and serve the Apple Silicon speech model on demand. |
| `t3-voice-call.js`, `t3-voice-call.py`, `voice_call.py` | Live two-way ChatGPT Voice Call button and draggable floating dock over OpenAI Realtime WebRTC via a locked-down loopback Codex helper (`127.0.0.1:49677`). |
| `t3-blockquote-copy.js` | Turns assistant quote blocks into clean copy cards with a header strip and 1-click Copy button that preserves numbered lists, bullets, and inline code. |

Click the project name or **No project** in a thread header to open the new-chat project dropdown. Search or choose a project on the thread’s machine to move the conversation. **Add new project** at the top opens the normal Add project flow for that machine, then moves the conversation into the new project. Files stay in their current folder. If T3 is still working, or background agents or commands are still running, the choice waits and the thread moves once T3 allows it. Pick another destination to replace it. Pick the current one or click **×** beside the pending destination to cancel. You can switch chats while you wait. Pending choices survive reloads and restarts, but T3 has to be open for the move to happen. New drafts keep their original shortcut.

The effort picker omits Max and marks Ultra with amber chevrons and Persistent with a violet infinity symbol. Existing saved choices stay unchanged.

The chat header also includes **Settle** and **Snooze** on eligible threads. If Nightly's native preset helpers are unavailable, Snooze still offers **Custom…**.

## Smart Settle preview

Run `/usr/bin/python3 -B smart_settle.py` from this checkout to generate a private snapshot of open Mac-hosted chats. Open the printed HTML file to compare 12 and 24 hours of quiet across all chats or just those with one or two messages from you. **Keep** marks an exception for that reply in the preview. Review or undo it under **Protected**.

The tool opens the T3 database read-only. It runs on demand and leaves the live sidebar, unread flags and native two-day setting alone. A matching chat is only a possibility. The snapshot cannot verify actual reading, departure, drafts, live terminal and watch activity, local unread flags or unsynced devices.

The generated file contains chat and project titles. Keep it private. It stays outside the repo in a new private directory under `~/.t3`. A browser that allows local storage saves only opaque identifiers for replies you mark. Run `/usr/bin/python3 -B smart_settle.test.py` for synthetic checks.

## Astra voice prompts

Requires Nightly 6106 or newer with native WAV support. The composer integration was tested with Nightly 6120. The Control shortcut works in T3 with one Astra model selected. It fires on key release so other Control shortcuts still work. Hover over the live waveform to see the input name.

The rising Scribe chime means audio is reaching the recorder. The falling chime means capture stopped, including when you discard a take. Hovering over the button or pressing Control prepares the audio code without opening the mic. Capture starts on click or Control release and can use the built-in mic while the route check finishes.

The recorder uses T3’s mono 16 kHz PCM worklet. Once you stop, the clip uses T3’s normal file attachment handling, including draft uploads and storage. Sending shares the recording with Astra. When you send just a voice clip, T3 adds “Please respond to my recorded voice prompt.” Any text you type takes its place. Remove the clip before switching to another model to send text alone.

A reply finishing can replace the composer controls. The replacement reconnects to the recording in the same draft. When the composer goes away or attachment fails, return to that draft with Astra selected and choose **Attach recording**, save the WAV, or discard it. These recovery clips live only in this window’s memory. Closing or manually reloading the window clears them. No recovery path sends a message.

The on-demand Mac helper builds with Scribe’s `AirPodsAudioRouter.swift`. While recording, the helper sends device names and routing status over loopback on port 49674. The routing helper receives no audio. The helper can engage High Stereo on idle AirPods or use an existing High Stereo connection. When it cannot verify high-quality duplex audio, T3 keeps the MacBook mic or a preferred wired input. With no helper it uses a recognized built-in mic. Input changes keep the same recording.

To rebuild after a router change, run these commands from this directory. The installer looks for Scribe under `~/Projects/Scribe` by default.

```bash
df -h /System/Volumes/Data
build_dir="$(mktemp -d)"
"$HOME/.local/bin/codex-resource-run" -- /usr/bin/python3 install-astra-route.py "$build_dir/route" &&
  /usr/bin/python3 install-astra-route.py --install "$build_dir/route"
```

Unloading `gui/$(id -u)/com.parker.t3.astra-mic-route` with `launchctl bootout` stops the listener. Move `~/Library/LaunchAgents/com.parker.t3.astra-mic-route.plist` out of LaunchAgents to keep it disabled after sign-in.

## Voice chapters and Simplify

With the local message helper installed, starting a recording warms the speech and chapter models. T3 transcribes longer takes in sections on this Mac while you speak. Stop starts the final section and chapter titles. Send does not wait for either. A new voice thread gets a title from the transcript and any typed instructions. Sending in an existing conversation leaves its title alone.

After sending an Astra recording, its card shows a waveform and up to three numbered chapters. **View more** reveals additional chapters. Expand a title to generate details. Click a time to read the matching passage without playing it. Search finds words in the transcript. Old recordings are processed as they come into view. The WAV sent to the agent stays unchanged.

Click **Simplify** beside Read aloud for a shorter version through GPT-6.1 Terra at Medium effort with Fast enabled. The Mac helper uses T3’s installed Codex runtime and the default Codex account. It sends the selected reply and up to 1,500 characters of its matching question when loaded, without attachments. When Simplify becomes available, T3 can prepare one empty session for up to 90 seconds. Only a click sends message text and starts generation. Each session streams one answer and is discarded. After success, T3 prepares a fresh empty session. It checks the model, effort and service tier before sending the text. The original chat and model stay in place. **Simple / Original** switches versions without requesting another summary. Copy and Read aloud follow the visible version. On error, retry from the message footer.

These controls use an on-demand Mac helper on IPv4 loopback port 49675 for the T3 app origin. English recordings use Scribe’s local Cohere Transcribe 2 Nano model with word timestamps when the Minute Desk MLX environment and weights are installed. Whisper is the fallback. Qwen creates chapter titles and details locally. These voice controls do not call a subscription model. Results can contain mistakes. The window keeps up to 100 results of each type in memory. The helper processes audio in memory and never opens the microphone. Its workers exit after two minutes without requests. The chapter model uses a private Unix socket.

To upgrade an existing installation, run `"$HOME/.local/bin/codex-resource-run" -- /usr/bin/python3 message-tools.py --install` once from this directory, then rerun the frontend sync. The installer reuses the local weights and updates the existing LaunchAgent. The fast chapter path uses Homebrew's `llama-server`.

To install on another Mac with Homebrew `whisper-cli` and `llama-completion` under `/opt/homebrew/bin`, use Minute Desk's `ggml-large-v3-turbo-q5_0.bin` and `ggml-silero-v6.2.0.bin` in `~/Library/Application Support/Minute Desk/models`. Download [Qwen3 4B Instruct Q4_K_M](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf) to Downloads. The installer checks the SHA-256 digest and moves it into `~/.t3/tools/t3-message-tools`.

```bash
df -h /System/Volumes/Data
"$HOME/.local/bin/codex-resource-run" -- /usr/bin/python3 message-tools.py --install "$HOME/Downloads/Qwen3-4B-Instruct-2507-Q4_K_M.gguf"
/usr/bin/python3 sync-custom-frontend.py
```

To turn it off, run `launchctl bootout "gui/$(id -u)/com.parker.t3.message-tools"`, move `~/Library/LaunchAgents/com.parker.t3.message-tools.plist` out of LaunchAgents and rerun the frontend sync. This restores the original audio card and footer.

## Read aloud

Choose **Settings → Voice → Read aloud → Speech provider → System voices**. Click the speaker beside Copy to hear a completed reply. Click it again to stop.

The down arrow beside the speaker lets you choose **Female** (default) or **Male**. Changing the voice stops active speech and clears the replay. The choice persists across windows and restarts and applies to Read from here and the settings preview. The Caramel 2 button in Settings opens the same menu.

Caramel 2 streams speech on this Mac. Text stays local and read-aloud has no usage meter. The on-device word aligner refines highlighting. When there is enough buffered audio, the reader compares up to four takes of upcoming sections. It favors complete readings with fewer word errors, then checks pacing and unusually loud or quiet words. The local transcriber can miss pronunciation errors. The first section always plays immediately from a single take. Loudness is evened out as speech arrives. Otherwise the player estimates timing from the words and pauses.

The bar covers the whole reply. It shows the voice, buffered sections, position and time remaining at the selected speed (≈ while estimated). Click or drag to seek, skip 10 seconds in either direction, or press **×** to close. Click the speed button to drag from 0.75× to 3× in 0.05× steps. Arrow keys adjust the slider, and **Reset to 1×** restores normal speed. The Mac voice setting stays separate.

Dragging previews a position. Releasing seeks to buffered audio or starts near the requested word. The point where an interrupted section resumes is estimated. T3 retains the current voice and reply’s audio in this window for up to ten minutes after playback, up to 128 MiB.

For troubleshooting, `window.t3VoiceDiagnostics` in the renderer keeps at most 80 recent timing events in memory, including first-packet delays, buffer depth, underruns, speed changes and local alignment counts. It contains no message text, audio, API keys or account IDs. Reloading clears it.

### First installation on a new Mac

On Apple silicon with `uv` and Python 3.12 available, run `/bin/bash install-caramel.sh` from the installed source folder before syncing. This installs [Caramel 2](https://huggingface.co/naklecha/caramel-2) and its dependencies under `~/.t3/tools/t3-caramel` and registers `com.parker.t3.caramel-read-aloud`. The service accepts T3 desktop requests on loopback port 49676, loads the model on demand and exits after 15 idle minutes. Opening the reader in a visible window, hovering over the speaker or focusing it prepares the model with a short synthetic phrase.

## ChatGPT Voice Call

Click the separate phone-wave button beside the microphone in any live chat to start a two-way ChatGPT Voice call. Unsent drafts and chats preparing a worktree keep the button disabled until ready. The floating dark call dock stays pinned to the original chat while you switch threads, open side chats, pop out windows, or visit Settings, shows live captions and the active ChatGPT voice name (read-only), can be minimized to a compact pill (with live status dot, timer, **Chat** jump-back, mute, hangup and expand), and offers **Chat** to jump back (or focus a popout/side chat), plus independent microphone mute (`M`), speaker mute, hangup and retry controls.

The call runs through an on-demand socket-activated LaunchAgent (`com.parker.t3.voice-call`) on IPv4 loopback port `49677`. It accepts only `Origin: t3code://app`, launches T3’s installed Codex CLI (`active.json`) in an isolated temporary folder with a clean ephemeral `CODEX_HOME` (so global `AGENTS.md` and `config.toml` are never sent to OpenAI) and shell, plugins, hooks, memories, subagents, notify hooks, telemetry and all MCP servers disabled, sets `includeStartupContext: false`, and allows only `read_chat`, `send_to_chat` and `stop_chat`. Your microphone audio, recent messages (with secret-pattern redaction), project name, branch and summarized activity go to OpenAI during a call, even in Claude or Gemini chats. Pending approvals, on-screen questions, secret prompts and link requests are announced but never answered automatically. Pending composer model/provider, permission mode, queue preference and `/clear` settings are honored when voice sends a message. Stopping cancels active runs and running helpers/background tasks and holds any queued messages until resumed.

Starting a call stops and blocks Caramel/native Read Aloud, Voice Chapters playback, and mutually excludes Astra/native recording and the Settings microphone test. If AirPods are idle, the call reuses `AstraMicRoute` (`POST /route?mode=call`, up to 61 minutes) to prefer 48 kHz Stereo HFP before opening WebRTC audio with echo cancellation enabled, drains CoreAudio cleanly on hangup, and restores A2DP playback volume when returning from call mode. Unexpected helper crashes write bounded, secret-free stderr diagnostics to `~/.t3/tools/t3-voice-call/helper.log`.

To install or update the helper:

```bash
/usr/bin/python3 "$HOME/.t3/tools/t3-usage-layout/t3-voice-call.py" --install
```

To turn it off, run `launchctl bootout "gui/$(id -u)/com.parker.t3.voice-call"` and move `~/Library/LaunchAgents/com.parker.t3.voice-call.plist` out of LaunchAgents.

## Update

To get newer customizations, run the following from a clean checkout. After a local edit, run just the Python command from the repo directory.

```bash
cd "$HOME/.t3/tools/t3-usage-layout" &&
git pull --ff-only &&
/usr/bin/python3 sync-custom-frontend.py --force
```

T3 Code watches `~/.t3/custom-frontend/index.html` and reloads automatically when `index.html` updates. Sync defers publication while the Astra microphone route or a Voice Call is active. If a manual sync says it deferred, run it again after recording or ending the call.

## After a Nightly update

The installed LaunchAgent runs the sync with `--auto` when the app or its bundled client changes. A five-minute fallback also retries deferred syncs and reviews. Unchanged builds reuse the last report. Git updates remain manual.

- Run `/usr/bin/python3 sync-custom-frontend.py --check` to recheck the published frontend without changing it. Exit 2 indicates a failed check. The checks look for installed hooks, native controls, current assets and usable imports. They cannot verify live audio or provider behavior.
- Reports live in `~/.t3/tools/t3-usage-health/latest.json` and `previous.json`. A broken module link or a missing native label or control in a modified module switches the install to the bundled client for that build. Fix the failing hook and run the sync with `--force` to restore the custom client.
- After each update, `update_notes.py` saves every change since the last one and asks the T3 conversation in the local `update-thread` file which of them matter for these add-ons. That conversation suggests changes and makes them only when asked. Its preferences live in `update-interests.md` in the report directory. Removing `update-thread` turns it off.
- A new failure triggers a Mac notification and one repair request in the T3 conversation identified by the local `review-thread` file in the report directory. That agent fixes a copy, tests it with `sync-custom-frontend.py --test <empty folder>` and installs it only when every check passes. Each later Nightly gets one more try. The request waits if that conversation is busy or snoozed. Keep it unarchived and on an account that is turned on. Repairs use that account's allowance. Removing `review-thread` disables automatic repairs while leaving local checks on.

For a new installation, skip this step if a LaunchAgent already runs the script. This example enables checks and notifications. To enable reviews, place the intended T3 conversation ID in `review-thread` on that Mac.

```bash
/usr/bin/python3 - <<'PY'
import plistlib
import subprocess
from pathlib import Path

home = Path.home()
repo = home / ".t3/tools/t3-usage-layout"
script = repo / "sync-custom-frontend.py"
if not script.is_file():
    raise SystemExit("Install the repo first")
label = "local.t3-custom-frontend-sync"
agent = home / "Library/LaunchAgents" / (label + ".plist")
agent.parent.mkdir(parents=True, exist_ok=True)
log = str(repo / "sync.log")
with agent.open("xb") as out:
    plistlib.dump({
        "Label": label,
        "ProgramArguments": ["/usr/bin/python3", "-B", str(script), "--auto"],
        "WatchPaths": ["/Applications/T3 Code (Nightly).app",
                       "/Applications/T3 Code (Nightly).app/Contents/Info.plist",
                       "/Applications/T3 Code (Nightly).app/Contents/Resources/app.asar"],
        "RunAtLoad": True,
        "StartInterval": 300,
        "StandardOutPath": log,
        "StandardErrorPath": log,
    }, out)
subprocess.run(["plutil", "-lint", str(agent)], check=True)
PY
```

After validation succeeds, load it and check its registration.

```bash
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/local.t3-custom-frontend-sync.plist" &&
launchctl print "gui/$(id -u)/local.t3-custom-frontend-sync"
```

## Reverting to Stock T3 Code

Choose **View → Restore Bundled Frontend**. To also stop the optional agent installed above, run `launchctl bootout "gui/$(id -u)/local.t3-custom-frontend-sync"` and move `~/Library/LaunchAgents/local.t3-custom-frontend-sync.plist` out of LaunchAgents.
