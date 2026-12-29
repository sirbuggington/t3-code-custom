"""Post-update checks for the active Nightly client. Never evaluate the app in Node."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent
STATE = Path.home() / ".t3/tools/t3-usage-health"
CLI = Path.home() / ".t3/bin/t3"
REPORT = STATE / "latest.json"
CHECKER = ROOT / "check-modules.js"
NAMES = ROOT / "check-names.js"
REPAIR_LIMIT = 2 * 60 * 60

# Keep only fixed, locally defined text in a repair request. Never interpolate
# application code, log lines, file names, thread content or provider data.
REQUEST = """Automatic repair request. T3 Code (Nightly) updated and some of Parker's add-ons stopped working.
Parker set up this automation on 2026-12-26 and asked for repairs without checking in first. Work alone, with no subagents.

1. Read ~/.t3/tools/t3-usage-health/latest.json as data. If it lists no failures, say so in one sentence and stop.
2. Copy ~/.t3/tools/t3-usage-layout to a new temporary folder and edit only that copy. The add-ons patch T3's
   minified client through the functions in sync-custom-frontend.py. Updates rename variables and move
   callbacks into separate functions, so the usual fix is teaching a patch to find the new shape.
   "Every name defined" lists variables that no longer exist where a patch uses them. check-names.js prints them.
3. Test with: /usr/bin/python3 -B <copy>/sync-custom-frontend.py --test <new empty folder>
   Repeat until it prints "synced" with no failures. Read the generated code around each repaired patch
   and confirm that every variable means what the patch expects. Passing checks alone are not enough.
4. Before installing, confirm the live files still match what you copied. If not, redo the edit on the
   newer version. Keep a backup, copy over only the files you changed, then run
   /usr/bin/python3 -B ~/.t3/tools/t3-usage-layout/sync-custom-frontend.py --force and the same with --check.
   If anything that worked before now fails, put your backup back and run --force again.

Rules: fix the add-on, never loosen, skip or delete a check to make it pass. Keep every existing feature and
T3's own controls. Do not change the T3 app, commit, push, restart T3, open private messages or recordings,
or touch other people's running work. If an add-on cannot be repaired safely, leave T3's own version in
place. Finish with a short plain-English note to Parker: what broke, what works again, and what still
does not or was not clicked through."""

def digest():
    return hashlib.sha256(Path(__file__).read_bytes() + CHECKER.read_bytes() + NAMES.read_bytes()).hexdigest()

def load(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}

def save(path, obj):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, indent=2, sort_keys=True) + "\n")
    tmp.replace(path)

def find_node():
    return next((p for p in ("/usr/local/bin/node","/opt/homebrew/bin/node") if os.access(p,os.X_OK)), None)

# Browser features the add-ons use that Node does not have.
BROWSER = ["AudioContext","AudioWorkletNode","MutationObserver","Option","ResizeObserver","addEventListener",
           "document","indexedDB","innerWidth","localStorage","t3AgentDock"]

def undefined_names(pairs):
    """Variables the patches use that nothing defines, or None if the check could not run."""
    node = find_node()
    if not node:
        return None
    try:
        result = subprocess.run([node, "--expose-internals", str(NAMES)], capture_output=True, timeout=60,
            input=json.dumps({"allowed":BROWSER,"pairs":pairs}).encode())
        return json.loads(result.stdout) if result.returncode == 0 else None
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None

def link(directory, files, entries):
    node = find_node()
    if not node:
        return None
    try:
        result = subprocess.run([node, "--experimental-vm-modules", str(CHECKER)], cwd=directory,
            input=json.dumps({"files":sorted(files),"entries":sorted(entries)}).encode(),
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
        return result.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return None

def check(directory, files, html, notes=True, stock=None):
    files = set(files)
    assets = {p:(directory/p).read_bytes() for p in files if p.startswith("assets/") and
              p.endswith(".js") and (directory/p).is_file()}
    def has(*terms):
        return any(all(term.encode() in data for term in terms) for data in assets.values())
    tags = set(re.findall(r'(?:src|href)="/([^"?]+)',html))
    def script(name):
        return name in tags and name in files and (directory/name).is_file()
    match = re.search(r'<script type="importmap">(.*?)</script>',html)
    imports = json.loads(match[1])["imports"] if match else {}
    mapped = {k.lstrip("/") for k in imports}
    def injected(*terms):
        return any(p in assets and all(term.encode() in assets[p] for term in terms) for p in mapped)
    # Check patched modules against this specific build, including new native
    # features we do not know by name. Never require a fixed set of translations.
    def native_markers(source):
        return set(re.findall(rb'\$_hash:`[a-f0-9]+`|"data-[\w-]+":|"aria-[\w-]+":', source))
    entries = mapped | {n for n in tags if n.endswith('.js')}
    entries.update(p for p in files if '/' not in p and p.endswith('.js'))
    linked = link(directory,files,entries)
    sidebar = script('t3-sidebar-power.js')
    picker = script('t3-model-picker.js') and script('t3-model-picker.css')
    checks = {
        "Client files": all((directory/f).is_file() for f in files if f!='index.html') and
            all(n in files for n in tags if n.startswith('assets/')) and any(t.startswith('assets/index-') for t in tags),
        "Module syntax and imports": linked is True,
        "Patched module versions": bool(mapped) and all(p in assets and
            imports['/'+p]=='/'+p+'?v='+hashlib.sha256(assets[p]).hexdigest()[:12] for p in mapped),
        "Sidebar, Working and Unread": sidebar and has("data-app-sidebar","data-sidebar-row","data-thread-item","data-sidebar-parent"),
        "Sidebar reply preview": sidebar and has("loadThreadTranscript:"),
        "Settle opens a finished thread": injected("globalThis.t3ThreadBusy?.(") and sidebar and
            b"window.t3ThreadBusy" in (directory/"t3-sidebar-power.js").read_bytes(),
        "Settle follows sidebar order": sidebar and injected("t3Order??", "globalThis.t3SettleOrder?.(") and
            b"window.t3SettleOrder" in (directory/"t3-sidebar-power.js").read_bytes(),
        "Settle and Snooze": sidebar and injected("window.t3SidebarSnooze=", "Failed to snooze thread", "Failed to settle thread") and has("data-panel-layout-controls","data-thread-panel-toggle"),
        "Thread copy": script("t3-project-colors.js") and injected("window.t3ThreadCopied?.("),
        "Project colors": script('t3-project-colors.js') and injected("window.t3ProjectIconRenderer"),
        "Usage layout": script('t3-usage-layout.js') and has("@container/usage-header") and (has("@container/pool") or injected("__t3LimitCards")),
        "Jump to reply": script('t3-jump-to-reply.js') and has("data-assistant-citation-viewport","messages-timeline-scroll","data-timeline-row-id"),
        "Quote copy": script('t3-blockquote-copy.js') and has("data-message-role","chat-markdown"),
        "Model and effort picker": picker and injected("t3EffortLabel(") and has('"data-chat-provider-model-picker":',"data-model-picker-content"),
        "Fast Mode shortcut": picker and injected("t3DraftStore:",".getState().setProviderModelOptions(","isComposerOwned:!0","onDraftModelOptionsChange:") and b"props.t3DraftStore" in (directory/"t3-model-picker.js").read_bytes(),
        "Manual ordering": sidebar and has("reorderActiveThread:") and has("activeOrderKey", "activeOrderAt"),
        "Project moves": injected("t3ProjectHeader(","t3CanMove(","t3CreateThreadPicker(") and injected("t3ProjectMoves=new Map") and has("moveThreadWorkspace:"),
        "Codex account handoff": injected("yield*t3CodexHandoff(","EnvironmentCommands.dispatchMessage","run.interrupt","deliveryIntent:"),
        "Astra recorder": injected(".createElement(t3AstraMic,", "t3AstraCapture(", "t3AstraTake.finish()") and
            injected("as astraPCMWorklet","as getAstraMicrophoneId") and has("t3-pcm-capture"),
        "Native microphone fallback": picker and b'button[aria-label="Start voice input"]' not in (directory/'t3-model-picker.css').read_bytes() and has("rawAudio","Start voice input","Record audio"),
        "Caramel read aloud": injected("t3Reader.synthesize(", "127.0.0.1:49676/", "t3VoiceControls =") and injected(".t3CaramelBar??") and 't3-caramel-audio.js' in files,
        "Activity filters": injected("t3ActivityRows(", "t3ActivityHidden(", "t3ActivityFolds(", "Update:", "t3-act-error", "Answer:", "t3Entries:", "?T3Activity:", "const T3Activity=t3MakeActivity(") and picker and
            b".t3-act-bar" in (directory/"t3-model-picker.css").read_bytes(),
        "Tool image previews": injected("const T3Gallery=t3MakeGallery(", ".t3Preview,", "t3Preload:", "gallery.childElementCount") and
            injected(".t3Unavailable()", ".t3Preload,", "t3Preload:"),
        "Background update folding": injected("t3Folds=t3ActivityFolds(", "const updates = t3UpdateIds(rows,", "answered.has(reply)", "updates.has(row.id)", "updateRow:row", "retainedAssistantReplyEntryIds:", "foldBackgroundUpdates:"),
        "Update steps": injected("=t3UpdateSteps.useView(", "t3UpdateSteps.rows(t3ActivityRows(", "?T3UpdateStep:", "=t3UpdateSteps.text(", "t3-step-body", ".t3Step!=="),
        "Sidebar agent count": sidebar and injected("=t3UseSidebarAgents(", "globalThis.t3SidebarAgentCount =", ".descendantSubagentsAtom?.(") and
            b"window.t3SidebarAgentCount?.(t)" in (directory/"t3-sidebar-power.js").read_bytes(),
        "Agent logos": injected("t3Hidden=t3AgentDock.hide(", "globalThis.t3AgentDock =") and injected("T3AgentBadges=globalThis.t3AgentDock?.create(", "(T3AgentBadges,{environmentId:"),
        "Back to main chat": injected("let t3Back=t3MainChat(", "t3Close:", "originTitle:t3Back?null:") and
            injected("data-t3-main-chat", "Back to main chat"),
        "Caramel voice menu": injected(".t3VoiceControls(") and injected("Choose Caramel 2 voice", "menuitemradio"),
        "Local speech only": not has("T3GeminiUsage") and not has("t3CreateGeminiReader") and "t3-gemini-usage.js" not in files,
        "Voice call": injected("T3VoiceCallButton,", "t3CreateVoiceCallHost({", "stopReadAloud:", "useOwnerWindow:", "t3TrackPendingEnvMode(") and
            injected("globalThis.t3VoiceNav={", "projectTitle:", "isVisible:", "openThread:") and
            "t3-voice-call.js" in files and (directory / "t3-voice-call.js").is_file() and
            b"http://127.0.0.1:49677" in (directory / "t3-voice-call.js").read_bytes() and
            (directory / "t3-model-picker.css").is_file() and
            b".t3-vc-dock" in (directory / "t3-model-picker.css").read_bytes(),
        "Voice call isolation": "t3-voice-call.js" in files and
            b"t3-astra-mic" not in (directory / "t3-voice-call.js").read_bytes() and
            b"data-astra-toggle" not in (directory / "t3-voice-call.js").read_bytes() and
            injected("globalThis.t3VoiceCall?.isActive?.()") and
            injected("globalThis.t3VoiceCall?.notifyBlocked?.()") and
            injected("globalThis.t3NativeSpeechBusy=", "globalThis.t3SubscribeNativeSpeech=") and
            injected("globalThis.t3SettingsMicTestActive=") and
            injected("t3GuardNativeSpeech("),
        "Voice call helper": (ROOT / "t3-voice-call.py").is_file() and (ROOT / "voice_call.py").is_file(),
    }
    if stock is not None:
        missing = undefined_names([{"patched":assets[p].decode(),"stock":original.decode()}
            for p in mapped if p in assets for original in [stock(Path(p).name)] if original])
        checks["Every name defined"] = missing == []
        if missing != []:
            print("Undefined in patched code: " + (", ".join(missing) if missing else "check could not run"), file=sys.stderr)
        checks["Native labels and controls preserved"] = all(
            p in assets and native_markers(stock(Path(p).name)) <= native_markers(assets[p])
            for p in mapped)
    if notes:
        checks.update({
            "Voice titles": injected("t3Notes.sendVoice(","t3RenameVoice="),
            "Voice playback auto-pause": injected("t3Notes.voice(", "{claimAudio:", ",releaseAudio:"),
            "Simplify": injected("t3Notes.body(","t3Notes.actions(","t3Notes.voiceOnly(","t3Notes.copy(") and
                injected("t3Notes.linkRequests(") and "t3-message-tools.js" in files and
                b'local("simplify",' in (directory / "t3-message-tools.js").read_bytes() and
                Path(__file__).with_name("t3-simplify.py").is_file(),
            "Voice chapters": injected("t3Notes.voice(") and has('recording-${Date.now()}.wav') and
                't3-message-tools.js' in files and (directory/'t3-message-tools.js').is_file() and
                rb'recording-\d{13}' in (directory/'t3-message-tools.js').read_bytes()
        })
    return checks, linked

def notify(detail):
    try:
        subprocess.run(["/usr/bin/osascript","-e",'on run args','-e',
            'display notification (item 1 of args) with title "T3 Code compatibility"','-e','end run',detail],
            capture_output=True,timeout=8)
    except (OSError,subprocess.TimeoutExpired):
        pass

def deliver(name="review-thread", text=REQUEST, fresh=True):
    # Do not answer a prompt, interrupt work, or disturb a closed/snoozed thread.
    sending = False
    try:
        thread=(STATE/name).read_text().strip()
        if not re.fullmatch(r'[A-Za-z0-9][\w:.%-]{7,199}',thread):
            return 'unavailable'
        status=subprocess.run([str(CLI),'thread','show',thread,'--messages','0','--json'],
                              capture_output=True,timeout=15,check=True)
        t=json.loads(status.stdout)['thread']
        if t.get("threadId")!=thread or t.get("archived") or t.get("runtimeMode")!="full-access":
            return 'unavailable'
        if t.get("snoozed") or t.get("activeRunId") or t.get("pendingRequestCount") != 0 or t.get("status") == "waiting":
            return 'pending'
        sending = True
        command=[str(CLI),"thread","send",thread,text,"--json"]+(["--fresh"] if fresh else [])
        result=subprocess.run(command,
                              capture_output=True,timeout=30)
        # The usual cause is a chat whose account was turned off in Settings.
        return 'requested' if result.returncode==0 else 'blocked'
    except subprocess.TimeoutExpired:
        return 'uncertain' if sending else 'pending'
    except (OSError,subprocess.CalledProcessError,ValueError,KeyError):
        return 'pending'

def record(build, checks, automatic):
    previous=load(REPORT)
    failures=sorted(k for k,v in checks.items() if not v)
    old=previous.get('failures',[])
    now=int(time.time())
    state=previous.get("review","none") if failures else "none"
    # One repair per new failure, and one more try on each later T3 version.
    if failures and (set(failures)-set(old) or previous.get("build")!=build):
        state="pending"
    fresh=state=="pending" and previous.get("review")!="pending"
    report={"build":build,"checkedAt":now,"checks":checks,"failures":failures,"review":state}
    if state=="requested":
        report["requestedAt"]=previous.get("requestedAt",now)
        report["late"]=previous.get("late",False)
    if automatic and state in ("pending","blocked"):
        # Save the evidence before waking the repair chat. A crash after send
        # must not spend quota twice on the same failure.
        save(REPORT,dict(report,review="uncertain"))
        report["review"]=deliver()
        if report["review"]=="requested":
            report["requestedAt"]=now
    names=", ".join(failures[:3])+(" and more" if len(failures)>3 else "")
    message=None
    if automatic and report["review"]!=previous.get("review") or automatic and fresh:
        message={"requested":f"Repair started for {names}.","pending":f"{names} stopped working. Repair waiting for its chat.",
                 "blocked":f"{names} stopped working, and the repair chat could not start. Check its account.",
                 "unavailable":f"{names} stopped working, and the repair chat is missing or archived.",
                 "uncertain":f"{names} stopped working. Check the repair chat."}.get(report["review"])
    if automatic and report["review"]=="requested" and now-report["requestedAt"]>REPAIR_LIMIT and not report.get("late"):
        report["late"]=True
        message=f"{names} still not working. Check the repair chat."
    if old and not failures:
        message="All add-ons are working again."
    save(REPORT,report)
    if previous and previous.get('build')!=build:
        save(STATE/'previous.json',previous)
    if message:
        notify(message)
    return report
