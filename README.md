# T3 Code Customizations

Personal UI & workflow customizations for **T3 Code Desktop (Nightly)**, loaded via T3 Code's built-in **View → Use Custom Frontend…** directory (`~/.t3/custom-frontend`) with zero modification to the signed `.app` bundle.

## What's Inside

| File | Purpose |
| --- | --- |
| `sync-custom-frontend.py` | Incrementally extracts T3 Code Nightly's bundled web client into `~/.t3/custom-frontend` (including unpacked assets) and injects the custom scripts/CSS below. Auto-runs on T3 updates via LaunchAgent. |
| `t3-usage-layout.js` | Interactive **Usage → Limits** **Layout** control (drag-to-reorder, show/hide, 5-hour toggle, tier-weighted `%` & pace icons, Stock/Compact/Ultra density, duplicate mirror deduplication), active-chat spotlight highlight, and low-quota dot + 8s toast alert. |
| `t3-sidebar-power.js` | Fused top pill (**Group**, **Unread / Unreplied**, **Working**) with sliding highlight thumb, animated Folder/Recent mode morph, auto-collapse folders on Project mode entry, smooth-expanding Working drawer with exact native T3 states/timers/subagent counts, persistent Unread/Unreplied toggle with native hover Snooze + Settle, 1s hover reply-peek side popover, 10s "Just finished" pop-up cards, last-message sorting everywhere, same-project bracketed thread groups, native right-click menus, auto-focus reply box on thread switch, and monochrome **Mac mini** remote tags (hiding primary **MacBook Pro** tags). |
| `t3-project-colors.js` | Automatic per-project accent colors extracted from project logos (keeping `No project` neutral), subtle sidebar accents, top header accent bar, and calibrated dark-Ocean user chat bubbles with high-contrast links. |
| `t3-model-picker.css` | Minimal Ocean model picker styling + live weekly quota % rail & account header layout. |
| `t3-model-picker.js` | Auto-opens the model picker on 0.2s hover and displays live weekly quota % under every account icon plus exact remaining % and reset countdown above the model list. |
| `t3-jump-to-reply.js` | Minimal floating bottom-right icon button (expands on hover to "Top of reply") that jumps straight to the start of the latest assistant reply when scrolled past it. |
| `t3-blockquote-copy.js` | Turns assistant quote blocks into clean copy cards with a header strip and 1-click Copy button that preserves numbered lists, bullets, and inline code. |

## Deploying Changes

After editing any file here, run:

```bash
/usr/bin/python3 sync-custom-frontend.py
```

T3 Code watches `~/.t3/custom-frontend/index.html` and reloads automatically when `index.html` updates.

## Auto-Sync on Nightly Updates

A macOS LaunchAgent (`~/Library/LaunchAgents/com.parker.t3-custom-frontend-sync.plist`) watches `/Applications/T3 Code (Nightly).app` and `~/.t3/userdata/desktop-last-started-version` (plus an hourly fallback check) and runs `sync-custom-frontend.py` whenever T3 Code updates.

## Reverting to Stock T3 Code

In T3 Code's menu bar, click **View → Restore Bundled Frontend**.
