# T3 Code Customizations

Personal UI & workflow customizations for **T3 Code Desktop (Nightly)**, loaded via T3 Code's built-in **View → Use Custom Frontend…** directory (`~/.t3/custom-frontend`) with zero modification to the signed `.app` bundle.

## Install on macOS

Use **T3 Code (Nightly)** in `/Applications`, Git and `/usr/bin/python3`. The sync script reads the client from your installed app. The last verified build was `0.1.16-nightly.20261211.6081`. Later builds can change internal hooks, especially Snooze presets and Fast Mode.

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
| `sync-custom-frontend.py` | Extracts Nightly's bundled web client into `~/.t3/custom-frontend`, injects the scripts and stylesheet below, and connects native Snooze presets and the header project dropdown when available. |
| `t3-usage-layout.js` | Interactive **Usage → Limits** **Layout** control (drag-to-reorder, show/hide, 5-hour toggle, tier-weighted `%` & pace icons, Stock/Compact/Ultra density, duplicate mirror deduplication), active-chat spotlight highlight, and low-quota dot + 8s toast alert. |
| `t3-sidebar-power.js` | Fused top pill (**Group**, **Unread / Unreplied**, **Working**) with sliding highlight thumb, animated Folder/Recent mode morph, auto-collapse folders on Project mode entry, smooth-expanding Working drawer with exact native T3 states/timers/subagent counts, persistent Unread/Unreplied toggle with native hover Snooze + Settle, 1s hover reply-peek side popover, 10s "Just finished" pop-up cards, last-message sorting everywhere, same-project bracketed thread groups, native right-click menus, auto-focus reply box on thread switch, and monochrome **Mac mini** remote tags (hiding primary **MacBook Pro** tags). |
| `t3-project-colors.js` | Automatic per-project accent colors extracted from project logos (keeping `No project` neutral), subtle sidebar accents, top header accent bar, and calibrated dark-Ocean user chat bubbles with high-contrast links. |
| `t3-model-picker.css` | Minimal Ocean model picker styling, quota rail and account header. Hides the voice input launcher while keeping active recording controls. |
| `t3-model-picker.js` | Opens the picker after 0.2s of hover, shows weekly quota and reset countdowns, and toggles Fast Mode with **⌘E** on supported models. |
| `t3-jump-to-reply.js` | Minimal floating bottom-right icon button (expands on hover to "Top of reply") that jumps straight to the start of the latest assistant reply when scrolled past it. |
| `t3-thread-project.js` | Turns the project name in a thread header into a dropdown that moves the chat to another project, No project or a newly added one. |
| `t3-blockquote-copy.js` | Turns assistant quote blocks into clean copy cards with a header strip and 1-click Copy button that preserves numbered lists, bullets, and inline code. |

Click the project name or **No project** in a thread header to open the new-chat project dropdown. Search or choose a project on the thread’s machine to move the conversation. **Add new project** at the top opens the normal Add project flow for that machine, then moves the conversation into the new project. Files stay in their current folder. If T3 is still working, the choice waits for the turn to finish. Pick another destination to replace it or click **×** beside the pending destination to cancel. You can switch chats while you wait. Pending choices are kept in the current window until it closes or reloads. New drafts keep their original shortcut.

The chat header also includes **Settle** and **Snooze** on eligible threads. If Nightly's native preset helpers are unavailable, Snooze still offers **Custom…**.

## Update

To get newer customizations, run the following from a clean checkout. After a local edit, run just the Python command from the repo directory.

```bash
cd "$HOME/.t3/tools/t3-usage-layout" &&
git pull --ff-only &&
/usr/bin/python3 sync-custom-frontend.py --force
```

T3 Code watches `~/.t3/custom-frontend/index.html` and reloads automatically when `index.html` updates.

## Optional auto-sync after Nightly updates

To match the original setup, install this user LaunchAgent once. It runs at login, watches the app and version marker, and checks hourly. It only rebuilds from your local checkout and installed app. Git updates remain manual. Skip this step if another agent already runs the same script.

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
        "ProgramArguments": ["/usr/bin/python3", str(script)],
        "WatchPaths": ["/Applications/T3 Code (Nightly).app",
                       str(home / ".t3/userdata/desktop-last-started-version")],
        "RunAtLoad": True,
        "StartInterval": 3600,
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
