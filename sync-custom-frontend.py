#!/usr/bin/env python3
"""
In-place incremental sync of T3 Code Desktop's bundled web client into a user-owned
Custom Frontend directory, injecting t3-usage-layout.js with zero modification to the .app.
"""
import fcntl
import hashlib
import agent_dock
import voice_call
import update_steps
import update_notes
import compatibility as health
import json
import os
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import time
from pathlib import Path

APP_BUNDLE = Path("/Applications/T3 Code (Nightly).app")
ASAR_PATH = APP_BUNDLE / "Contents/Resources/app.asar"
UNPACKED_CLIENT = APP_BUNDLE / "Contents/Resources/app.asar.unpacked/apps/server/dist/client"
INFO_PLIST = APP_BUNDLE / "Contents/Info.plist"

HOME = Path.home()
TARGET_DIR = HOME / ".t3/custom-frontend"
SCRIPT_SRC = HOME / ".t3/tools/t3-usage-layout/t3-usage-layout.js"
SCRIPT_NAME = "t3-usage-layout.js"
PROJ_COLORS_SRC = HOME / ".t3/tools/t3-usage-layout/t3-project-colors.js"
PROJ_COLORS_NAME = "t3-project-colors.js"
SIDEBAR_POWER_SRC = HOME / ".t3/tools/t3-usage-layout/t3-sidebar-power.js"
SIDEBAR_POWER_NAME = "t3-sidebar-power.js"
PICKER_CSS_SRC = HOME / ".t3/tools/t3-usage-layout/t3-model-picker.css"
PICKER_CSS_NAME = "t3-model-picker.css"
PICKER_JS_SRC = HOME / ".t3/tools/t3-usage-layout/t3-model-picker.js"
PICKER_JS_NAME = "t3-model-picker.js"
JUMP_REPLY_SRC = HOME / ".t3/tools/t3-usage-layout/t3-jump-to-reply.js"
JUMP_REPLY_NAME = "t3-jump-to-reply.js"
BQ_COPY_SRC = HOME / ".t3/tools/t3-usage-layout/t3-blockquote-copy.js"
BQ_COPY_NAME = "t3-blockquote-copy.js"
READER_SRC = Path(__file__).with_name("t3-caramel-reader.js")
PLAYBACK_SRC = Path(__file__).with_name("t3-caramel-playback.js")
AUDIO_SRC = Path(__file__).with_name("t3-caramel-audio.js")
NOTES_SRC = Path(__file__).with_name("t3-message-tools.js")
NOTES_AGENT = HOME / "Library/LaunchAgents/com.parker.t3.message-tools.plist"
PROJECT_PICKER_SRC = Path(__file__).with_name("t3-thread-project.js")
ASTRA_SRC = Path(__file__).with_name("t3-astra-voice.js")
ASTRA_CAPTURE_SRC = Path(__file__).with_name("t3-astra-capture.js")
HANDOFF_SRC = Path(__file__).with_name("t3-codex-handoff.js")
ACTIVITY_SRC = Path(__file__).with_name("t3-activity.js")
VOICE_CALL_SRC = Path(__file__).with_name("t3-voice-call.js")
VOICE_CALL_LOCK = HOME / ".t3/tools/t3-voice-call/active.lock"
STAMP_FILE = TARGET_DIR / ".t3-sync-stamp.json"
MANIFEST_FILE = TARGET_DIR / ".t3-sync-manifest.json"
LOCK_DIR = HOME / ".t3/tools/t3-usage-layout/.sync.lock"


def acquire_lock() -> bool:
    LOCK_DIR.parent.mkdir(parents=True, exist_ok=True)
    for _ in range(10):
        try:
            os.mkdir(LOCK_DIR)
            (LOCK_DIR / "pid").write_text(str(os.getpid()))
            return True
        except FileExistsError:
            try:
                pid_txt = (LOCK_DIR / "pid").read_text().strip()
                pid = int(pid_txt)
                os.kill(pid, 0)
            except (FileNotFoundError, ValueError, ProcessLookupError):
                shutil.rmtree(LOCK_DIR, ignore_errors=True)
                continue
            except PermissionError:
                pass
            time.sleep(0.3)
    return False


def release_lock() -> None:
    shutil.rmtree(LOCK_DIR, ignore_errors=True)


def compute_stamp() -> dict:
    app_ver = ""
    if INFO_PLIST.exists():
        with INFO_PLIST.open("rb") as f:
            pl = plistlib.load(f)
            app_ver = str(pl.get("CFBundleShortVersionString", ""))
    st = ASAR_PATH.stat()
    script_bytes = SCRIPT_SRC.read_bytes()
    script_hash = hashlib.sha256(script_bytes).hexdigest()
    proj_colors_hash = hashlib.sha256(PROJ_COLORS_SRC.read_bytes()).hexdigest() if PROJ_COLORS_SRC.exists() else ""
    sidebar_power_hash = hashlib.sha256(SIDEBAR_POWER_SRC.read_bytes()).hexdigest() if SIDEBAR_POWER_SRC.exists() else ""
    picker_css_hash = hashlib.sha256(PICKER_CSS_SRC.read_bytes()).hexdigest() if PICKER_CSS_SRC.exists() else ""
    picker_js_hash = hashlib.sha256(PICKER_JS_SRC.read_bytes()).hexdigest() if PICKER_JS_SRC.exists() else ""
    jump_reply_hash = hashlib.sha256(JUMP_REPLY_SRC.read_bytes()).hexdigest() if JUMP_REPLY_SRC.exists() else ""
    bq_copy_hash = hashlib.sha256(BQ_COPY_SRC.read_bytes()).hexdigest() if BQ_COPY_SRC.exists() else ""
    return {
        "appVersion": app_ver,
        "activitySha256": hashlib.sha256(ACTIVITY_SRC.read_bytes()).hexdigest(),
        "checksSha256": health.digest(),
        "agentDockSha256": hashlib.sha256(Path(agent_dock.__file__).read_bytes() + (agent_dock.SOURCE.read_bytes() if agent_dock.SOURCE.exists() else b"")).hexdigest(),
        "threadProjectSha256": hashlib.sha256(PROJECT_PICKER_SRC.read_bytes()).hexdigest() if PROJECT_PICKER_SRC.exists() else "",
        "astraSha256": hashlib.sha256(ASTRA_SRC.read_bytes()).hexdigest() if ASTRA_SRC.exists() else "",
        "astraCaptureSha256": hashlib.sha256(ASTRA_CAPTURE_SRC.read_bytes()).hexdigest() if ASTRA_CAPTURE_SRC.exists() else "",
        "voiceCallSha256": hashlib.sha256(
            Path(voice_call.__file__).read_bytes()
            + (VOICE_CALL_SRC.read_bytes() if VOICE_CALL_SRC.exists() else b"")
            + (voice_call.HELPER.read_bytes() if voice_call.HELPER.exists() else b"")
        ).hexdigest(),
        "codexHandoffSha256": hashlib.sha256(HANDOFF_SRC.read_bytes()).hexdigest() if HANDOFF_SRC.exists() else "",
        "updateStepsSha256": hashlib.sha256(Path(update_steps.__file__).read_bytes() + (update_steps.SOURCE.read_bytes() if update_steps.SOURCE.exists() else b"")).hexdigest(),
        "syncSha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "asarSize": st.st_size,
        "asarMtimeNs": st.st_mtime_ns,
        "scriptSha256": script_hash,
        "projColorsSha256": proj_colors_hash,
        "sidebarPowerSha256": sidebar_power_hash,
        "pickerCssSha256": picker_css_hash,
        "pickerJsSha256": picker_js_hash,
        "jumpReplySha256": jump_reply_hash,
        "bqCopySha256": bq_copy_hash,
        "readerSha256": hashlib.sha256(READER_SRC.read_bytes()).hexdigest() if READER_SRC.exists() else "",
        "playbackSha256": hashlib.sha256(PLAYBACK_SRC.read_bytes()).hexdigest() if PLAYBACK_SRC.exists() else "",
        "notesSha256": hashlib.sha256(NOTES_SRC.read_bytes()).hexdigest() if NOTES_SRC.exists() and NOTES_AGENT.exists() else "",
        "audioSha256": hashlib.sha256(AUDIO_SRC.read_bytes()).hexdigest() if AUDIO_SRC.exists() else "",
    }


def read_asar_header(f):
    raw = f.read(16)
    if len(raw) < 16:
        raise RuntimeError("Truncated asar header")
    _, header_size, _, json_size = struct.unpack("<IIII", raw)
    hdr = json.loads(f.read(json_size).decode("utf-8"))
    base_offset = 8 + header_size
    return hdr, base_offset


def walk_asar_tree(node: dict, prefix: str = ""):
    for name, entry in node.get("files", {}).items():
        rel = f"{prefix}/{name}" if prefix else name
        if "files" in entry:
            yield from walk_asar_tree(entry, rel)
        else:
            yield rel, entry


def atomic_write_bytes(dest: Path, data: bytes) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.parent / f".{dest.name}.tmp.{os.getpid()}"
    with tmp.open("wb") as out:
        out.write(data)
    os.replace(tmp, dest)


def atomic_copy_file(src: Path, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.parent / f".{dest.name}.tmp.{os.getpid()}"
    shutil.copyfile(src, tmp)
    os.replace(tmp, dest)


def patch_index_html(html: str, short_hash: str, picker_css_hash: str, proj_colors_hash: str, sidebar_power_hash: str, picker_js_hash: str = "", jump_reply_hash: str = "", bq_copy_hash: str = "") -> str:
    if picker_css_hash:
        css_tag = f'<link rel="stylesheet" href="/{PICKER_CSS_NAME}?v={picker_css_hash}" />'
        if "</head>" in html:
            html = html.replace("</head>", f"    {css_tag}\n  </head>", 1)
        else:
            html = f"{css_tag}\n{html}"
    tags = [f'<script defer src="/{SCRIPT_NAME}?v={short_hash}"></script>']
    if proj_colors_hash:
        tags.append(f'<script defer src="/{PROJ_COLORS_NAME}?v={proj_colors_hash}"></script>')
    if sidebar_power_hash:
        tags.append(f'<script defer src="/{SIDEBAR_POWER_NAME}?v={sidebar_power_hash}"></script>')
    if picker_js_hash:
        tags.append(f'<script defer src="/{PICKER_JS_NAME}?v={picker_js_hash}"></script>')
    if jump_reply_hash:
        tags.append(f'<script defer src="/{JUMP_REPLY_NAME}?v={jump_reply_hash}"></script>')
    if bq_copy_hash:
        tags.append(f'<script defer src="/{BQ_COPY_NAME}?v={bq_copy_hash}"></script>')
    tag_block = "\n  ".join(tags)
    if "</body>" in html:
        return html.replace("</body>", f"  {tag_block}\n</body>", 1)
    return html + f"\n{tag_block}\n"


def bridge_thread_copy(data: bytes) -> bytes:
    # Both shortcut and palette handlers share this success branch. Leave clipboard
    # writes, errors and all other native notifications untouched.
    pattern = rb'notifySuccess&&([$\w]+\(([$\w]+)\.successTitle,\2\.description\))'
    patched, count = re.subn(
        pattern,
        rb'notifySuccess&&((\2.kind===`thread`&&window.t3ThreadCopied?.(\2.fragment?.records?.[0],\2.successTitle))||\1)',
        data,
    )
    if count != 2:
        print("Thread copy hook changed; retaining native notifications", file=sys.stderr)
        return data
    return patched


def bridge_project_icons(data: bytes) -> bytes:
    # The native sidebar and breadcrumb share this renderer, including its
    # lazy-loaded Lucide set and palette. Resolve aliases for each Nightly.
    renderers = set(re.findall(
        rb'\(0,([\w$]+)\.jsx\)\(([\w$]+),\{project:[^,{}]+,fallbackProjects:', data))
    roots = set(re.findall(rb'([\w$]+)\.createRoot\(document\.getElementById\(`root`\)\)', data))
    if len(renderers) != 1 or len(roots) != 1:
        print("Native project icon renderer changed. Using mounted icons.", file=sys.stderr)
        return data
    jsx, icon = renderers.pop()
    return data + b'''
;window.t3ProjectIconRenderer = host => {
  const root = %s.createRoot(host);
  const jsx = %s.jsx;
  return icons => root.render(icons.map((projectIcon, index) =>
    jsx("span", {children:jsx(%s, {project:{projectIcon},className:"size-4"})}, index)));
};
''' % (roots.pop(), jsx, icon)


def bridge_gallery_errors(data: bytes) -> bytes:
    # Extend only the standalone image failure branch. Retain native permission
    # explanations, loading placeholders, and regular Markdown media behavior.
    props = list(re.finditer(rb'sourceFailed:[\w$]+,unavailableDetail:[\w$]+,alt:[\w$]+,copyMarkdown:[\w$]+,standalone:[\w$]+,className:[\w$]+,style:[\w$]+,frameStyle:[\w$]+,imageProps:([\w$]+)\.imageProps,', data))
    failed = list(re.finditer(rb'if\(!([\w$]+)\.standalone\)\{let [\w$]+;return .{1,40}?!==([\w$]+)\|\|.{1,180}?\.unavailableDetail\?', data))
    loader = list(re.finditer(rb'loading:`lazy`,draggable:!1,className:`invisible absolute inset-0 size-full`', data))
    if (len(props) != 1 or len(failed) != 1 or len(loader) != 1 or
            not failed[0].start() < loader[0].start() < props[0].start()):
        print("Gallery preview hook unavailable on this build", file=sys.stderr)
        return data
    at = props[0].end()
    data = data[:at] + b't3Unavailable:%s.t3Unavailable,t3Preload:%s.t3Preload,' % (props[0][1], props[0][1]) + data[at:]
    image, error = failed[0].groups()
    # The standalone loader is the first img to receive the pixels. Its
    # replacement may be hidden behind "more" and never fire a lazy load.
    at = loader[0].end()
    data = data[:at] + b',...' + image + b'.t3Preload' + data[at:]
    at = failed[0].start()
    hook = b'if(%s&&!%s.unavailableDetail&&%s.t3Unavailable)return %s.t3Unavailable();' % (error, image, image, image)
    return data[:at] + hook + data[at:]


def bridge_activity(data: bytes) -> bytes:
    # Resolve Nightly's local component names. If an anchor changes, leave the
    # entire native timeline intact instead of publishing a partial replacement.
    name = rb'[\w$]+'

    def one(pattern):
        matches = list(re.finditer(pattern, data))
        if len(matches) != 1:
            raise ValueError(pattern[:65])
        return matches[0]

    try:
        # Keep eligible successes inside our collapsed bar at both filter passes.
        initial = one(rb'\.kind!==`work`\|\|!(' + name + rb')\((' + name + rb'\.entry),(' + name
                      + rb')\)\|\|' + name + rb'\.entry\.projectedItem\?\.item\.deferredWork')
        later = one(rb'\.toolCallVisibility!==`zen`&&(' + re.escape(initial[1]) + rb')\((' + name
                    + rb'),(' + name + rb'\.toolCallVisibility)\)')
        update = one(rb'\.kind===`message`&&' + name + rb'\.message\.role===`assistant`\?\(0,'
                     + name + rb'\.jsx\)\((' + name + rb'),\{row:' + name + rb'\}\):null')
        failure = one(rb'hasFailure:' + name + rb'!==void 0&&(' + name + rb')\(')
        answer = one(rb'\.jsx\)\((' + name + rb'),\{answer:' + name + rb'\.questionAnswer,questions:')
        folds = one(rb'if\((' + name + rb')\.size>0\|\|' + name + rb'\.size>0\)for\(let ('
                    + name + rb') of (' + name + rb')\)(' + name + rb')\.set\(\2\.id,\2\);(?=let '
                    + name + rb'=new Set\()')
        # Use the same action classifier as the native timeline's search labels.
        classify = one(rb'let (' + name + rb')=(' + name + rb')\(' + name + rb'\),' + name
                       + rb'=\1===`file-search`\|\|\1===`code-search`\|\|\1===`search`')
        entry = one(rb'groupId:' + name + rb',hiddenCount:(' + name + rb')\.length,expanded:' + name + rb',(?=summary:)')
        # Failed trailing work lives on Nightly's expandable Thinking row.
        thinking = one(rb'(' + name + rb')=' + name + rb'\.map\(' + name + rb'=>' + name
                       + rb'\.entry\);' + name + rb'\.push\(\{kind:`thinking`,(?=id:)')
        find = one(rb',(' + name + rb')=' + name + rb'&&(' + name + rb')\?' + name + rb'\?\.get\(\2\.entryId\):void 0')
        projection = one(rb't3AgentDock\.open\([^;]+\);(?=let ' + name + rb'=' + name + rb'\(' + name
                         + rb'\(`[^`]*?\$\{[^}]+\}[^;]{1,90}?\`,(' + name + rb')\),)')
        builder = one(rb'let (' + name + rb')=(' + name + rb'\(' + name + rb'\(' + name + rb','
                      + name + rb',' + name + rb'\)\));return \1\.map\(\((' + name + rb'),(' + name
                      + rb')\)=>\{if\(' + name + rb'\(\3\)&&' + name + rb'\(\1\[\4\+1\]\)\)'
                      + rb'return\{\.\.\.\3,continuesWorkLog:!0\}')
        active = one(rb'let (' + name + rb')=' + name + rb'\((' + name + rb')\.latestRun\?\?null,'
                     + rb'\2\.runningRunId\?\?null\),' + name + rb'=' + name + rb'=>')
        equal = one(rb'case`work`:\{let (' + name + rb')=' + name + rb';return ('
                    + name + rb')\.isExpandedToolGroup===\1\.isExpandedToolGroup&&')
        status = one(rb'\{awaitingUser:' + name + rb'\}=\(0,' + name + rb'\.use\)\((' + name + rb')\)')
        # Keep the native clock, agent disclosure and worktree status when
        # the active bar occupies the Working row.
        working = one(rb'children:\[\x60Working for \x60,\(0,' + name + rb'\.jsx\)\((' + name
                      + rb'),\{createdAt:' + name + rb'\.createdAt\}\).{0,1150}?\.jsx\)\((' + name
                      + rb'),\{label:' + name + rb',expanded:' + name + rb'\.expanded,agents:' + name
                      + rb',onToggle:.{0,730}?\.jsx\)\((' + name + rb'),\{snapshot:')
        compact = one(rb'\.kind===`context-compaction`\?\(0,' + name + rb'\.jsx\)\((' + name + rb'),\{row:')
        gallery = one(rb'\.kind===`viewed-images`\?\(0,' + name + rb'\.jsx\)\((' + name + rb'),\{row:')
        source = one(rb'let ' + name + rb'=' + name + rb'\((' + name + rb')\);return ' + name
                     + rb'\.length===0\?\[\]:\[\{kind:`viewed-images`,')
        author = one(rb'\.message\.role===`user`&&(' + name + rb')\(' + name + rb'\.message\)\.attribution===null\}')
        render = one(rb'\.jsx\)\((' + name + rb'),\{anchorKey:(' + name + rb')\.id,(?P<props>groupedEntries):\2\.groupedEntries,isExpandedToolGroup:')
        context = one(rb'groupAnchorKey:' + name + rb'\}=' + name + rb',' + name + rb'=\(0,(' + name
                      + rb')\.use\)\((' + name + rb')\),.{1,100}?=(' + name + rb')\(\),\{threadRef:')
        thought = one(rb'\.jsx\)\((' + name + rb'),\{entry:(' + name + rb'),isStreaming:' + name + rb'\(\2\)\},\2\.id\)')
        inspect = one(rb'\.jsx\)\((' + name + rb'),\{projectedItem:' + name + rb'\.projectedItem,environmentId:'
                      + name + rb'\.activeThreadEnvironmentId,cwd:' + name + rb'\.markdownCwd,workspaceRoot:' + name + rb',onOpenToolDiff:')
        label = one(rb'function (' + name + rb')\((' + name + rb'),' + name + rb',' + name + rb'=' + name
                    + rb'\)\{if\(\2\.itemType===`system_notice`\)return \2\.label;if\(\2\.itemType===`reasoning`')
    except ValueError as error:
        print(f"Timeline changed. Keeping T3's native activity rows: {error}", file=sys.stderr)
        return data

    # Attach the native footer only after work and its message have moved.
    footer, inner = builder[2][:-1].split(b'(', 1)
    rows = b't3Notes.linkRequests(' + inner + b')' if b't3Notes.actions(' in data else inner
    dock = b't3Hidden' if b't3Hidden=t3AgentDock.hide(' in data else b'null'
    edits = [(m.start(1), m.end(1), b't3ActivityHidden') for m in (initial, later)]
    edits += [
        (folds.end(), folds.end(), b'const t3Folds=t3ActivityFolds(%s,%s,%s,%s);t3Folds.footer=%s;'
         b't3Folds.liveRows=%s;t3Folds.classify=%s;' % (folds[1], folds[4], dock, active[2], footer, folds[3], classify[2])),
        (source.end(), source.end(), b't3Source:t3GallerySource(%s),' % source[1]),
        (*gallery.span(1), b'T3Gallery'),
        (entry.end(), entry.end(), b't3Entries:' + entry[1] + b','),
        (thinking.end(), thinking.end(), b't3Entries:' + thinking[1] + b','),
        (projection.end(), projection.end(), b'%s=t3UseActivityInput(%s,%s,%s?.entryId);'
         % (projection[1], context[1], projection[1], find[2])),
        (*builder.span(2), b't3ActivityRows(%s,%s,%s,t3Folds,%s)' % (rows, active[2], active[1], author[1])),
        (equal.end(), equal.end(), b't3SameActivity(%s,%s)&&' % (equal[2], equal[1])),
        (render.start('props'), render.start('props'), b't3Live:%s.t3Live,t3Recovery:%s.t3Recovery,'
         b't3Agents:%s.t3Agents,t3Timing:%s.t3Timing,t3Working:%s.t3Working,'
         b't3Start:%s.t3Start,t3End:%s.t3End,t3Status:%s.t3Status,' % ((render[2],) * 8)),
        (*render.span(1), b'%s.t3Recovery?T3Recovery:%s.t3Activity?T3Activity:%s' % (render[2], render[2], render[1])),
    ]
    for start, end, patch in sorted(edits, reverse=True):
        data = data[:start] + patch + data[end:]
    bind = (b'\nconst T3Activity=t3MakeActivity({React:%s,Context:%s,useText:%s,Status:%s,Thought:%s,Inspector:%s,'
            b'labelFor:%s,Answer:%s,hasFailure:%s,Update:%s,Elapsed:%s,AgentToggle:%s,BackgroundSetup:%s});\n'
            % (*context.groups(), status[1], thought[1], inspect[1], label[1], answer[1], failure[1], update[1], *working.groups()))
    # Match the native tool gallery only. Other media never opts into caching.
    frame = re.search(rb'function ' + re.escape(gallery[1]) + rb'\([\w$]+\)\{.{1,420}?\{path:[\w$]+,pending:[\w$]+,dimensions:[\w$]+\}=([\w$]+),.{1,320}?maxHeightRem:10,', data)
    if frame:
        data = data[:frame.end()] + b'...' + frame[1] + b'.t3Preview,' + data[frame.end():]
    else:
        print("Gallery image hook unavailable on this build", file=sys.stderr)
    bind += b'const T3Gallery=t3MakeGallery(%s,%s,%s);\n' % (context[1], context[2], gallery[1])
    # Use the same T3 mark as Nightly's system notifications.
    logo = re.search(rb'case`t3-code`:.{0,100}?\.jsx\)\((' + name + rb'),\{className:', data)
    bind += b'const T3Recovery=t3MakeRecovery(%s,%s,%s,%s);\n' % (
        context[1], render[1], compact[1], logo[1] if logo else b'null')
    bind += b'function t3ActivityHidden(e,mode){return !(mode==="hideSuccessful"&&t3ActivityEligible(e))&&' + initial[1] + b'(e,mode)}\n'
    return data + b'\n' + ACTIVITY_SRC.read_bytes() + bind


def bridge_snooze(data: bytes) -> bytes:
    # Capture the same pair used by the native row menu. Nightly renames both.
    pair = re.search(
        rb'onSnooze:[$\w]+,timestampFormat:[$\w]+,environmentId:[$\w]+(?:,[$\w]+:[$\w]+)*\}=\w.{0,600}?'
        rb'\?([$\w]+)\(new Date,[$\w]+,[$\w]+,[$\w]+\):\[\].{0,3000}?'
        rb'stopPropagation\(\);let [$\w]+=([$\w]+)\([$\w]+,[$\w]+\.id,[$\w]+,[$\w]+(?:,[$\w]+)?\)',
        data,
    )
    if not pair:
        print("Native snooze helpers unavailable; sidebar will offer Custom only", file=sys.stderr)
        return data
    return data + b"\n;window.t3SidebarSnooze={list:%s,resolve:%s};\n" % pair.groups()


def bridge_settle_next(data: bytes) -> bytes:
    # After Settle or Snooze, open the next finished thread, never a working one.
    patched, count = re.subn(
        rb'(let ([$\w]+)=[$\w]+\([$\w]+\);return \2!==null&&\2\.settledOverride!==`settled`)(&&![$\w]+\(\2,\{now:)',
        rb'\1&&!globalThis.t3ThreadBusy?.(\2)\3', data)
    if count != 1:
        print("Settle order changed. Keeping T3's next thread.", file=sys.stderr)
        return data
    # Only Settle supplies a visual order. Leave Snooze and other callers alone.
    helper = re.search(
        rb'([\w$]+)=\(([\w$]+),[\w$]+,([\w$]+)\)=>\{let [\w$]+=\3===void 0\|\|\3;'
        rb'if\([\w$]+\([\w$]+\)!==\2\)return null;let [\w$]+=[\w$]+\.current\.get\(\2\),'
        rb'[\w$]+=([\w$]+\.current),.{1,240}?\.indexOf\(([\w$]+\?\?\2)\)(?=.{1,480}?globalThis\.t3ThreadBusy)', patched)
    if not helper:
        return patched
    name = re.escape(helper[1])
    single = re.search(name + rb'\(([\w$]+),([\w$]+\.coSettlingKeys)\)', patched)
    bulk = re.search(rb'case`settle`:\{[^;]+;let [\w$]+=(' + name + rb'\(([\w$]+)\))', patched)
    if not single or not bulk:
        return patched
    head = helper[0].replace(b')=>{', b',t3Order)=>{').replace(
        b'=' + helper[4] + b',', b'=t3Order??' + helper[4] + b',')
    # A visible child row takes precedence over the native group anchor.
    head = head.replace(b".indexOf(", b".indexOf(t3Order?" + helper[2] + b":")
    patched = patched.replace(helper[0], head, 1)
    patched = patched.replace(single[0], single[0][:-1] + b',true,globalThis.t3SettleOrder?.(' + single[1] + b'))', 1)
    return patched.replace(bulk[0], bulk[0][:-1] + b',void 0,true,globalThis.t3SettleOrder?.(' + bulk[2] + b'))', 1)


def bridge_read_aloud(data: bytes) -> bytes:
    # The speaker, Read from here and settings preview share this factory.
    # Other providers and explicitly disabled speech stay native.
    if not all(path.exists() for path in (READER_SRC, PLAYBACK_SRC, AUDIO_SRC)):
        return data
    factory = re.compile(
        rb'([\w$]+)=[\w$]+\(async\(([\w$]+),([\w$]+),([\w$]+),([\w$]+)\)=>\{'
        rb'(?=if\(\3\.provider===`system`\)return [\w$]+\()'
    )
    matches = list(factory.finditer(data))
    if len(matches) != 1:
        print("Read aloud hook changed. Retaining native speech only", file=sys.stderr)
        return data
    # T3 normally makes a separate player for each 3,500-character slice.
    # Give Caramel one seekable timeline over T3's cleaned text. Keep native
    # source offsets, actor cancellation, and the other providers' chunking.
    loop = re.search(
        rb'([\w$]+)=[\w$]+\(([\w$]+)\.text\.slice\([\w$]+\),([\w$]+)\.provider===`system`\?void 0:[\w$]+\)'
        rb'\.map\(.{1,95}?\);if\(!\1\.length\)return;.{1,140}?([\w$]+)=new AbortController;'
        rb'([\w$]+)=\4;try\{for\(let ([\w$]+) of \1\)\{[\w$]+\(\{id:[\w$]+,status:[\w$]+\?`paused`:`loading`\}\);',
        data)
    if loop:
        parts, source, settings, controller, current, part = loop.groups()
        merge = (b'if(%s.provider===`system`){'
                 b'if(%s!==%s)return;%s={start:0,text:%s.text};%s.length=0;}'
                 % (settings, current, controller, part, source, parts))
        data = data[:loop.end()] + merge + data[loop.end():]
    else:
        loop2 = re.search(
            rb'([\w$]+)=new AbortController;([\w$]+)=\1;.{1,260}?'
            rb'([\w$]+)\.provider===`system`\?void 0:[\w$]+\?\?[\w$]+,'
            rb'([\w$]+)=[\w$]+\(([\w$]+)\.text\.slice\([\w$]+\),[\w$]+\)'
            rb'\.map\(.{1,95}?\)(?:\.filter\(.{1,80}?\))?;'
            rb'for\(let\[[\w$]+,([\w$]+)\]of \4\.entries\(\)\)\{[\w$]+\(\{id:[\w$]+,status:[\w$]+\?`paused`:`loading`\}\);',
            data)
        if loop2:
            controller, current, settings, parts, source, part = loop2.groups()
            merge = (b'if(%s.provider===`system`){'
                     b'if(%s!==%s)return;%s={start:0,text:%s.text};%s.length=0;}'
                     % (settings, current, controller, part, source, parts))
            data = data[:loop2.end()] + merge + data[loop2.end():]
        else:
            print("Read aloud timeline changed. Keeping native segment boundaries.", file=sys.stderr)
    # The highlighter consumes just the first and last valid cue in a block.
    # Generating every word's occurrence count on each tick is quadratic.
    cues = re.compile(
        rb'([\w$]+)=(\[\.\.\.[\w$]+\.text\.slice\(([\w$]+)\.spokenStart,\3\.spokenEnd\)'
        rb'\.replace\(.{1,90}?\)\.matchAll\(/\\S\+/g\)\])\.map\(([\w$]+=>.{1,115}?\[0\]\.length\))\)'
        rb'\.filter\(([\w$]+)=>\5!==void 0\)(?=,.{1,180}?first:\1\[0\]\?\?null,last:\1\.at\(-1\))')
    if len(cues.findall(data)) == 1:
        data = cues.sub(rb'\1=t3EdgeCues(\3,()=>\2,\4)', data)
    patched = factory.sub(
        rb'\g<0>if(\3.provider===`system`)return t3Reader.synthesize(\2,\3,\4,\5);', data)
    version = hashlib.sha256(AUDIO_SRC.read_bytes()).hexdigest()[:12].encode()
    reader = READER_SRC.read_bytes().replace(b"__AUDIO_HASH__", version)
    notes = hashlib.sha256(NOTES_SRC.read_bytes()).hexdigest()[:12] if NOTES_SRC.exists() and NOTES_AGENT.exists() else ""
    reader = reader.replace(b"__NOTES_HASH__", notes.encode())
    return (patched + b"\n" + PLAYBACK_SRC.read_bytes() + b"\n" + reader
            + b"\nconst t3Reader=t3CreateCaramelReader(" + matches[0][1] + b");\n")


def bridge_read_bar(data: bytes) -> bytes:
    # Nightly renames its React, player and UI imports on every build. Wrap the
    # actual native row and reuse its controls instead of hardcoding aliases.
    speed = b'$_tree:`Read-aloud speed`'
    if data.count(speed) != 1:
        return data
    start = data.rfind(b'function ', 0, data.index(speed))
    end = data.find(b'}function ', data.index(speed))
    section = data[start:end]
    store = re.search(rb'([\w$]+)\.useSyncExternalStore\)\(([\w$]+)\.subscribe,\2\.getSnapshot\)', section)
    row = re.search(rb'role:`toolbar`,"aria-label":[\w$]+,children:'
                    rb'(\(0,[\w$]+\.jsxs\)\([\w$]+\.Row,\{children:\[.{1,1200}?\]\}\))\}\)\}\)$', section)
    # The speed handler may be hoisted right after the component.
    speeds = store and store[2] + b'.setSpeed(' in data[start:end+2000]
    if not store or not row or not speeds or b'.Actions,' not in row[1]:
        print("Read-aloud toolbar changed. Retaining native controls.", file=sys.stderr)
        return data
    react, player = store.groups()
    wrapped = b'(%s.t3CaramelBar??((_,row)=>row))(%s,%s)' % (player, react, row[1])
    return data[:start+row.start(1)] + wrapped + data[start+row.end(1):]


def bridge_speed(data: bytes) -> bytes:
    store = re.findall(rb'([\w$]+)\.getState\(\)\.setProviderModelOptions\(', data)
    slot = b'isComposerOwned:!0,'
    if len(store) != 1 or data.count(slot) != 1 or b'onDraftModelOptionsChange:' not in data:
        return data
    return data.replace(slot, slot + b't3DraftStore:' + store[0] + b',')


def bridge_effort_picker(data: bytes) -> bytes:
    # Filter the visible choices before T3 computes tab stops and keyboard
    # navigation. Leave provider descriptors and saved selections unchanged.
    row = re.search(rb'label:([\w$]+)\.label,selected:\1\.id===[\w$]+,tabStop:', data)
    if not row:
        print("Effort picker changed. Retaining native choices.", file=sys.stderr)
        return data
    start = data.rfind(b'function ', 0, row.start())
    section = data[start:row.start()]
    lister = re.compile(rb'let ([\w$]+)=([\w$]+\([\w$]+\.descriptor\)),[\w$]+;')
    choices = lister.search(section)
    hoisted = re.match(rb'function ([\w$]+)\([^)]*\)\{return\(', section)
    if not choices and hoisted:
        # Newer builds hoist the row itself. Its caller lists the choices.
        use = data.find(b'.map(' + hoisted[1] + b'(')
        start = data.rfind(b'function ', 0, use)
        section = data[start:use+6]
        choices = lister.search(section)
    if not choices or choices[1] + b'.some(' not in section or choices[1] + b'.map(' not in section:
        print("Effort choices changed. Retaining native choices.", file=sys.stderr)
        return data
    filtered = choices[2] + rb'.filter(o=>!/^max(?: effort)?$/i.test(o.label)&&o.id!=="max")'
    data = data[:start+choices.start(2)] + filtered + data[start+choices.end(2):]
    data = data.replace(row[0], row[0].replace(row[1]+b'.label', b't3EffortLabel('+row[1]+b'.label)'), 1)
    data = re.sub(rb'("data-composer-control-label":!0,className:`max-w-24 truncate`,children:)([\w$]+)(?=\})',
                  rb'\1t3EffortLabel(\2)', data, count=1)
    return data + b'\nfunction t3EffortLabel(label){return label==="persistent"?"Persistent":label==="ultra"?"Ultra":label}\n'


def resolve_project_picker_can_move(actions: bytes):
    """Locate the thread-move guard in actions and export it if kept local."""
    found = list(re.finditer(
        rb'function ([\w$]+)\(([\w$]+)\)\{return \2\.lineage\.relationshipToParent!==`subagent`'
        rb'&&[\w$]+\(\2\.handoff\)&&[\w$]+\(\2\.environmentId\)\}', actions))
    if not found:
        # Use the same eligibility guard as both native workspace menu items.
        guards = set(re.findall(rb'canMoveWorkspace:([\w$]+)\([\w$]+\),canContinueElsewhere:', actions))
        if len(guards) != 1:
            return None, b""
        found = list(re.finditer(rb'function (' + re.escape(guards.pop()) +
            rb')\(([\w$]+)\)\{return [\w$]+\(\2\)&&[\w$]+\.get\([\w$]+\(\2\.environmentId\)\)\}', actions))
    if len(found) != 1:
        return None, b""
    can_move = found[0][1]
    exports = actions[actions.rfind(b'export{'):]
    existing = re.search(rb'[{,]' + re.escape(can_move) + rb'(?: as ([\w$]+))?[,}]', exports)
    if existing:
        return existing[1] or can_move, b""
    return b't3CanMoveThread', b'\nexport {%s as t3CanMoveThread};\n' % can_move


def bridge_project_picker(data: bytes, actions: bytes, actions_name: str = "", allowed=None) -> bytes:
    # Reuse both Nightly's new-thread project list and its native command for
    # existing threads. Resolve the current bundle's names, or leave it intact.
    if not PROJECT_PICKER_SRC.exists() or not actions:
        return data

    def one(pattern, source=data):
        match, = re.finditer(pattern, source)
        return match

    def unique(pattern, source=actions):
        found = set(re.findall(pattern, source))
        if len(found) != 1:
            raise ValueError(pattern[:50])
        return found.pop()

    def imported(name):
        hits = []
        for imp in re.finditer(rb'import\{([^}]+)\}from"(\./[^"]+\.js)"', actions):
            m = re.search(
                rb'(?:^|,)(?:([\w$]+) as ' + re.escape(name) + rb'|(' + re.escape(name) + rb'))(?:,|$)',
                imp[1],
            )
            if m:
                hits.append((m[1] or m[2], imp[2]))
        if len(hits) != 1:
            raise ValueError(f"import {name!r}: {len(hits)}")
        return hits[0]

    try:
        if actions_name:
            action_module = b"./" + actions_name.encode()
        else:
            action_module = one(rb'from"(\./ServerUpdateAction-[\w-]+\.js)"')[1]
        if not allowed:
            can_move = one(rb'function ([\w$]+)\(([\w$]+)\)\{return \2\.lineage\.relationshipToParent!==`subagent`'
                           rb'&&[\w$]+\(\2\.handoff\)&&[\w$]+\(\2\.environmentId\)\}', actions)[1]
            m_exp = one(rb'[{,]' + re.escape(can_move) + rb'(?: as ([\w$]+))?[,}]', actions[actions.rfind(b'export{'):])
            allowed = m_exp[1] or can_move
        workspace_local = unique(rb'[\w$]+\(([\w$]+)\.moveThreadWorkspace,')
        workspace, library = imported(workspace_local)
        run = one(rb'([\w$]+)\([\w$]+,[\w$]+\.visit,[\w$]+,\{reportFailure:!1\}\)')[1]
        registry, threads = one(rb'([\w$]+)\.get\(([\w$]+)\.threadShellAtom\([\w$]+\)\)\?\.title').groups()
        toast_local = unique(rb'([\w$]+)\.add\(\{type:`success`,title:[\w$]+\(\{\$_hash:`[\w$]+`,\$_tree:`Thread workspace updated`')
        toast, toast_mod = imported(toast_local)
        failure_local = unique(rb'([\w$]+)\([\w$]+\),[\w$]+\)\?\?[\w$]+\(\{\$_hash:`[\w$]+`,\$_tree:`Could not change the workspace\.`')
        failure, failure_mod = imported(failure_local)

        # Take the already sorted groups, environments, shortcuts and scratch
        # metadata from the draft screen without running its selection action.
        hero = one(rb'function ([\w$]+)\(([\w$]+)\)\{[^{}]{0,55}\{draftId:[\w$]+,activeProjectRef:[\w$]+,activeProjectTitle:')
        call = one(rb'\(0,([\w$]+)\.jsx\)\(([\w$]+),(\{pickableGroups:[\w$]+,activeProjectRef:.{1,340}?onOpenAddProject:[\w$]+\})\)')
        seam = data.rindex(b';',hero.end(),call.start())+1
        picker = one(rb'function '+re.escape(call[2])+rb'\(([\w$]+)\)\{.{0,100}?\{pickableGroups:')
        end = data.index(b'}function ',picker.end())
        main = data[picker.start():end]
        # Newer builds hoist the picker's callbacks into functions right after it.
        while True:
            helper = re.match(rb'\}function ([\w$]+)\(',data[end:end+80])
            if not helper or not re.search(rb'(?<![\w$.])'+re.escape(helper[1])+rb'[()]',main):
                break
            end = data.index(b'}function ',end+1)
        body = data[picker.start():end]
        react = one(rb'([\w$]+)\.useState\)\(``\)',body)[1]
        palette = one(rb'([\w$]+)\(\{open:`add-project`,draftId:[\w$]+\}\)')[1]
        trigger = one(rb'render:\(0,[\w$]+\.jsx\)\(([\w$]+),\{render:[\w$]+,"aria-label":[\w$]+,"data-draft-project-trigger"',body)[1]
        scratch = one(rb'isScratchDraft:([\w$]+),showProjectEnvironments:',body)[1]
        # Keep the draft picker unmodified for new chats. In a live thread
        # Add new project comes first and No project last (omitted when
        # already there, unless choosing it would cancel a pending move).
        def edit(pattern, replacement):
            nonlocal body
            match = one(pattern,body)
            body = body[:match.start()] + match.expand(replacement) + body[match.end():]
            owner = list(re.finditer(rb'function ([\w$]+)\(([^()]*)\)\{',body[:match.start()]))[-1:]
            owner = owner and owner[0]
            if owner and owner[1]!=call[2] and b't3Header' in replacement and b't3Header' not in owner[2]:
                # A hoisted callback cannot see the header, so hand it over.
                use = one(rb'(?<![\w$.])(?<!function )'+re.escape(owner[1])+rb'\(([^()]*)\)',body)
                for at in sorted((owner.end(2),use.end(1)),reverse=True):
                    body = body[:at] + b',t3Header' + body[at:]
        edit(rb'^(function [\w$]+\([\w$]+\)\{)let ', rb'\1const t3Header='+picker[1]+b'.t3Header,t3Pending='+picker[1]+b'.t3Pending;let ')
        edit(rb'\[(\.\.\.[\w$]+\.map\([\w$]+\)),([\w$]+)\]',
             rb'[...(t3Header?["t3-add-project"]:[]),\1,...(t3Header&&!t3Pending&&'+scratch+rb'?[]:[\2])]')
        edit(rb'(([\w$]+)=>)(\2===[\w$]+\?)([\w$]+\(\{\$_hash:`[\w$]+`,\$_tree:`Add project`\}\)):',
             rb'\1\2==="t3-add-project"?"Add new project":\3(t3Header?"No project":\4):')
        edit(rb'([\w$]+)(===[\w$]+)\)\{([\w$]+)\(\);return\}', rb'\1\2||\1==="t3-add-project"){\3(\1);return}')
        edit(rb'(if\(([\w$]+)===[\w$]+\)return)!1(;let [\w$]+=[\w$]+\.get\([\w$]+\);return [\w$]+!==void 0&&([\w$]+)\.contains\([^,]+,([\w$]+)\))',
             rb'if(\2==="t3-add-project")return \4.contains("Add new project",\5);'
             rb'\1!!t3Header&&\4.contains("No project",\5)\3')
        edit(rb'([\w$]+)(===[\w$]+\?)(\(0,[\w$]+\.jsx\)\([\w$]+,\{className:`size-4 shrink-0`\}\)):',
             rb'\1==="t3-add-project"?\3:\1\2(t3Header?t3EmptyProjectIcon():\3):')
        edit(rb'align:`center`,className:`w-72 overflow-hidden`',b'align:t3Header?"start":"center",className:`w-72 overflow-hidden`')
        edit(rb'(onValueChange:[\w$]+,children:\[)([\w$]+),',rb'\1t3Header??\2,')
        cached = re.search(rb'return (?=[\w$]+\[\d+\]!==[^;?]{1,900}\?\([\w$]+=\(0,[\w$]+\.jsxs\)\([\w$]+,\{items:)',body)
        if cached:
            # That cache does not know about the header.
            body = body[:cached.end()] + b'!0||' + body[cached.end():]

        header = one(rb'activeThreadEnvironmentId:([\w$]+)\.environmentId,activeThreadId:\1\.id,'
                     rb'isServerThread:([\w$]+),.{1,470}?\.\.\.([\w$]+\?\{\}:\{onNewThreadInProject:[\w$]+\})')
        crumb = one(rb'children:(([\w$]+)===void 0\?)\(0,[\w$]+\.jsx\)\([\w$]+,\{render:\(0,[\w$]+\.jsx\)'
                    rb'\(`span`,\{className:`inline-flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground`\}\),'
                    rb'label:([\w$]+),children:([\w$]+)\}\):.{1,170}?\$_tree:\[`New thread in `')
    except ValueError:
        print("Project picker changed. Retaining native header.",file=sys.stderr)
        return data

    thread, server, draft = header.groups()
    handler, title, content = crumb.groups()[1:]
    action = b'%s?{onNewThreadInProject:t3CanMove(%s)?{t3Thread:%s}:void 0}:%s' % (server,thread,thread,draft)
    mount = (b'%s?.t3Thread?t3ProjectHeader(%s.t3Thread,%s,%s):' % (handler,handler,title,content))
    branch = (b'if(%s.t3Header)return (0,%s.jsx)(T3ThreadProject,{...%s.t3Header,choices:%s});'
              % (hero[2],call[1],hero[2],call[3]))
    for start, stop, value in sorted([
        (header.start(3),header.end(3),action), (crumb.start(1),crumb.start(1),mount),
        (seam,seam,branch), (picker.start(),end,body)
    ],reverse=True):
        data = data[:start]+value+data[stop:]
    return data + b'''
import {%s as t3CanMove} from "%s";
import {%s as t3Workspace} from "%s";
import {%s as t3ProjectToast} from "%s";
import {%s as t3ProjectFailure} from "%s";
function t3ProjectHeader(thread,title,content) {
  const activeProjectRef = {environmentId:thread.environmentId,projectId:thread.projectId};
  return %s.createElement(%s,{draftId:null,activeProjectRef,activeProjectTitle:title,
    key:JSON.stringify([thread.environmentId,thread.id,thread.projectId]),t3Header:{thread,title,content}});
}
function t3EmptyProjectIcon(){
  return %s.createElement("span",{className:"size-4 shrink-0 rounded-sm border border-dashed border-current opacity-60"});
}
const T3ThreadProject=t3CreateThreadPicker({React:%s,Picker:%s,Trigger:%s,registry:%s,threads:%s,
  run:%s,toast:t3ProjectToast,failure:t3ProjectFailure,openPalette:%s});
''' % (allowed,action_module,workspace,library,toast,toast_mod,failure,failure_mod,
       react,hero[1],react,react,call[2],trigger,registry,threads,run,palette) + PROJECT_PICKER_SRC.read_bytes() + b'\n'



def bridge_project_moves(data: bytes) -> bytes:
    # The header picker opens the native Add project palette with a move id in
    # place of a draft id. Return the project to that thread instead of opening
    # a new chat, and offer only the thread's own machine.
    source = data
    try:
        draft, = re.findall(rb'\[([\w$]+)\]=\(0,[\w$]+\.useState\)\(\(\)=>[\w$]+\.openIntent\?\.kind===`add-project`', data)
        name = re.escape(draft)
        move = b'globalThis.t3ProjectMoves?.get(' + draft + b')'
        for pattern, replacement in (
            (rb'(=async\(([\w$]+),[\w$]+\)=>)(' + name + rb'===null\|\|![\w$]+\(' + name + rb',\2\)\?!1:)',
             rb'\1' + move + rb'?(' + move + rb'.select(\2),!0):\3'),
            (rb'(=async\(([\w$]+),([\w$]+),([\w$]+)\)=>\{)(\4\.isCurrent\(\)&&\(\3!==null&&await )',
             rb'\1\3===null&&' + move + rb'&&(\3={id:\2.projectId,environmentId:\2.environmentId,title:"the new project"});\5'),
            (rb'(=\(\(\)=>\{let [\w$]+=[\w$]+\.filter\(([\w$]+)=>)([\w$]+\(\2\.connection\.phase\)\)'
             rb'\.map\([\w$]+=>\{let [\w$]+=[\w$]+\.entry\.target\._tag===`PrimaryConnectionTarget`)',
             rb'\1(' + move + rb'?.environmentId??\2.environmentId)===\2.environmentId&&\3'),
        ):
            match, = re.finditer(pattern, data)
            data = data[:match.start()] + match.expand(replacement) + data[match.end():]
    except ValueError:
        print("Add project palette changed. New projects open in a new chat.", file=sys.stderr)
        return source
    return data


def bridge_limit_cards(data: bytes) -> bytes:
    # Adapt Nightly's ledger before the React compiler caches its section.
    # Guard every local binding we consume. Unknown builds keep their native UI.
    if b'@container/ledger' not in data:
        return data
    start = data.find(b'let{rows:e,fields:l,names:u}=Te(n,r,o)')
    end = b'l.map(vn)]}),t[0]=a,t[1]=o,t[2]=r'
    block = data[start:data.find(end, start)] if start >= 0 else b''
    if data.count(end) != 1 or not all(x in block for x in (
            b'let m=p,h=e.some', b'c=(0,$.jsxs)(`section`',
            b'C=(0,$.jsx)(`div`,{role:`columnheader`', b'children:[C,l.map(yn)',
            b'used:s,now:r,color:')) or b'(0,Z.useState)(' not in data:
        print('Limits renderer changed. Keeping native table.', file=sys.stderr)
        return data
    hook = (b'window.__t3LimitCards&&(c=Z.createElement(window.__t3LimitCards,'
            b'{React:Z,rows:e,fields:l,names:u,now:r,color:m,heading:C.props.children,used:s,native:c})),')
    # Normalize before both the cards and the expandable native account table.
    source = b'Te(n,r,o)'
    at = data.index(source, start)
    data = data[:at] + b'(window.__t3LimitRows??(v=>v))(Te(n,r,o),n.driver)' + data[at+len(source):]
    return data.replace(end, end.replace(b't[0]=a', hook + b't[0]=a'))


def bridge_speaker(data: bytes) -> bytes:
    # Wrap the native Read aloud component's return value. Resolve Nightly's
    # local React, player and settings names from that component alone.
    marker = data.find(b'$_tree:`Read aloud`')
    start = data.rfind(b'function ', 0, marker)
    boundary = re.search(rb'}(?:function |var )', data[marker:marker+4000])
    end = marker + boundary.start() if boundary else -1
    if marker < 0 or start < 0 or end < 0 or end - start > 4000:
        return data
    component = data[start:end]
    store = re.search(rb'([\w$]+)\.useSyncExternalStore\)\(([\w$]+)\.subscribe,(?:\2\.getSnapshot|[\w$]+)\)', component)
    settings = re.search(rb'if\(([\w$]+)\.provider===`off`\)return null', component)
    if not settings:
        settings = re.search(rb'\{id:[\w$]+,text:[\w$]+,settings:([\w$]+)(?:,environmentId:[\w$]+)?,windowsDrivePaths:',component)
    result = re.search(rb',([\w$]+)$', component)
    if not store or not settings or not result:
        print("Read aloud control changed; use Settings > Voice for Caramel setup", file=sys.stderr)
        return data
    react, player = store.groups()
    identity = re.search(rb'\{id:([\w$]+),text:[\w$]+(?:,settings:[\w$]+(?:,environmentId:[\w$]+)?,windowsDrivePaths:[\w$]+)?\}=', component)
    speaker = result[1] + (b',' + identity[1] if identity else b'')
    wrapped = (b'%s.provider===`system`&&%s.t3VoiceControls?%s.t3VoiceControls(%s,%s):%s'
               % (settings[1], player, player, react, speaker, result[1]))
    return data[:start + result.start(1)] + wrapped + data[end:]


def bridge_voice_titles(data: bytes) -> bytes:
    """Use the compose action and its native metadata command on the same host."""
    def one(pattern):
        match, = re.finditer(pattern, data)
        return match

    try:
        registry, threads = one(rb'([\w$]+)\.get\(([\w$]+)\.threadShellAtom\([\w$]+\)\)\?\.title').groups()
        start = one(rb'let [\w$]+=([\w$]+)\([\w$]+(?:\.startTurn)?,([\w$]+)\),'
                    rb'[\w$]+;.{0,160}?\1\(([\w$]+)\.uploadFeedback,')
        hook, flags, actions = start.groups()
        one(re.escape(actions) + rb'\.updateMetadata,`thread metadata update`')
        prompt = one(rb'([\w$]+)\.some\(t3AstraClip\)&&!t3AstraStripRefs\(([\w$]+)\)\.trim\(\)\?')
        call = one(rb'(?:let |,)[\w$]+=([\w$]+)\(\{environmentId:[\w$]+,input:\{threadId:[\w$]+,'
                   rb'message:\{messageId:[\w$]+,role:`user`,attachments:[\w$]+\.value,.{1,180}?titleSeed:[\w$]+,'
                   rb'.{1,220}?(?:\.\.\.[\w$]+\?\{bootstrap:[\w$]+\}:\{\}|bootstrap:[\w$]+)')
        # Both names below must belong to the function that sends.
        if b'}function ' in data[min(prompt.start(),call.start()):max(prompt.end(),call.end())]:
            raise ValueError("send moved")
    except ValueError:
        print("Voice title hook unavailable. Keeping native send.", file=sys.stderr)
        return data
    wrapped = b't3Notes.sendVoice(%s,t3RenameVoice,%s,%s,%s,t3AstraStripRefs(%s),' % (
        call[1], registry, threads, prompt[1], prompt[2])
    # Sending may live outside the component, so share the hook by module.
    rename = b't3RenameVoice=%s(%s.updateMetadata,%s);' % (hook, actions, flags)
    data = data[:call.start(1)] + wrapped + data[call.end(1)+1:]
    return data[:start.start()] + rename + data[start.start():] + b'\nvar t3RenameVoice;\n'


def bridge_notes(data: bytes, audio=False, composer=False) -> bytes:
    """Wrap the resolved attachment and the existing message body/action slots."""
    if not NOTES_SRC.exists() or not NOTES_AGENT.exists():
        return data
    playback = b''
    if composer:
        props = re.search(rb'function\(([\w$]+)\)\{let [^;]{1,160}\{composerDraftTarget:[\w$]+,environmentId:[\w$]+,canOperateThread:', data)
        part = data[props.start():props.start()+100000] if props else b''
        react = re.search(rb'\(0,([\w$]+)\.useImperativeHandle\)\([\w$]+,[\w$]+,[\w$]+\);', part)
        if not react:
            print("Composer hook changed, keeping native voice send", file=sys.stderr)
            return data
        data = bridge_voice_titles(data)
    elif audio:
        clip = re.search(rb'\(0,[\w$]+\.jsx\)\([\w$]+,\{compact:!0,(?:voice:[\w$]+,)?variant:[\w$]+,name:([\w$]+)\.name,'
                         rb'src:[\w$]+,revision:[\w$]+,failed:[\w$]+,onOpen:\1\.onOpen,onRetry:[\w$]+,onError:[\w$]+\}\)', data)
        component = data[data.rfind(b'function ', 0, clip.start()):clip.start()] if clip else b''
        react = re.search(rb'\(0,([\w$]+)\.useRef\)\(null\)', component)
        if not clip or not react:
            print("Voice attachment hook changed, keeping native audio", file=sys.stderr)
            return data
        # Share the native player's active element and its detached-element cleanup.
        handlers = re.search(
            rb'function ([\w$]+)\(([\w$]+)\)\{([\w$]+)!==\2&&\3\?\.pause\(\),\3=\2\}'
            rb'function ([\w$]+)\(([\w$]+)\)\{queueMicrotask\(\(\)=>\{\5\.isConnected\|\|\(\3===\5&&\(\3=null\),', data)
        if handlers:
            playback = b',{claimAudio:%s,releaseAudio:%s}' % (handlers[1], handlers[4])
        data = data[:clip.start()] + b't3Notes.voice(%s,%s)' % (clip[1], clip[0]) + data[clip.end():]
    else:
        body = re.search(rb'\(0,[\w$]+\.jsx\)\([\w$]+,\{text:[\w$]+,(?:speechOffsets:[\w$]+,)?renderInsights:!0,previewMarkdownFences:!0,'
                         rb'[^{}]{1,600}?headingLevelOffset:3,[^{}]{1,300}?onImageExpand:[\w$]+\.onImageExpand(?:,mediaSizes:[\w$]+\.message\.mediaSizes)?\}\)', data)
        action = re.search(rb'\(0,[\w$]+\.jsx\)\([\w$]+,\{id:`\$\{[\w$]+\.routeThreadKey\}:\$\{([\w$]+)\.id\}`,text:\1\.text(?:,environmentId:[\w$]+\.activeThreadEnvironmentId)?(?:,windowsDrivePaths:[\w$]+\.windowsDrivePaths)?\}\)', data)
        block = data[data.rfind(b'function ', 0, body.start()):body.start()] if body else b''
        identity = re.search(rb'([\w$]+)=`\$\{[\w$]+\.routeThreadKey\}:\$\{([\w$]+)\.message\.id\}`', block)
        react = re.search(rb'\(0,([\w$]+)\.use\)\(', block)
        files = re.search(rb'children:([\w$]+)\.map\([\w$]+=>\(0,[\w$]+\.jsx\)\([\w$]+,\{name:[\w$]+\.name,(?:voiceDuration:[^,]+,)?variant:[\w$]+\?`bubble`:`chip`', data)
        voice = files and re.search(rb'&&(' + re.escape(files[1]) + rb')\.length>0&&(?:[\w$]+\.length\+){3}[\w$]+\.length===0&&'
                                    rb'([\w$]+\([\w$]+\.text,[^;]{1,90}?&&\1\.some\([^;]{1,65}?\.attachmentId\)\)\?``:[\w$]+\.label\))\.trim\(\)===``', data)
        if not all((body, action, identity, react, voice)):
            print("Message hooks changed, retaining native timeline", file=sys.stderr)
            return data
        data = data.replace(body[0], b't3Notes.body(%s,%s.message.text,%s)' % (identity[1], identity[2], body[0]), 1)
        data = data.replace(action[0], b't3Notes.actions(%s,%s)' % (action[0], action[1]), 1)
        # Copy follows the version on screen. Without this hook it stays native.
        key = re.search(rb'id:(`\$\{[\w$]+\.routeThreadKey\}:\$\{[\w$]+\.id\}`)', action[0])[1]
        data = re.sub(rb'\(0,[\w$]+\.jsx\)\([\w$]+,\{message:' + re.escape(action[1]) + rb',showCopyButton:[\w$]+,streaming:[\w$]+\}\)',
                      lambda m: b't3Notes.copy(%s,%s)' % (key, m[0]), data, count=1)
        data = data.replace(voice[0], voice[0].split(voice[2])[0] + b't3Notes.voiceOnly(%s,%s)' % (voice[2], voice[1]), 1)
    version = hashlib.sha256(NOTES_SRC.read_bytes()).hexdigest()[:12].encode()
    return data + b'\nimport {messageTools} from "/t3-message-tools.js?v=%s";const t3Notes=messageTools(%s%s);\n' % (version, react[1], playback)


def bridge_astra(chat: bytes, voice: bytes, asset: str):
    # Resolve the same model, target and file handler as Send. If a Nightly
    # changes a boundary, leave both modules untouched rather than guess.
    def one(pattern, data=chat):
        found = list(re.finditer(pattern, data))
        if len(found) != 1:
            raise ValueError(pattern[:50])
        return found[0]

    mic = one(rb'getMicrophoneId:([\w$]+),onLevel:', voice)[1]
    pcm = one(rb'([\w$]+)=`/assets/pcmWorklet-[\w-]+\.js`', voice)[1]
    one(rb'new AudioWorkletNode\(\w,`t3-pcm-capture`,', voice)
    # Share T3's worklet and microphone preference. Astra keeps a single
    # worklet alive while its input changes and never starts transcription.
    patched_voice = voice + b'\nexport {%s as astraPCMWorklet,%s as getAstraMicrophoneId};\n' % (pcm, mic)

    selection = one(rb'selectedModelSelection:([\w$]+),multipleModelSelections:\w+===`draft`&&([\w$]+)!==null'
                    rb'.{1,220}?selectedProvider:([\w$]+),selectedModel:([\w$]+),selectedProviderModels:([\w$]+)\}\),setMultipleModelSelections:')
    # Newer builds hoist the composer handle, so its names are parameters.
    # Translate them to what the composer itself passes in.
    handle = re.search(rb'function ([\w$]+)\(([\w$,]*)\)\{return\(\)=>\(\{focusAtEnd:', chat)
    passed = {}
    if handle:
        names = handle[2].split(b',')
        values = one(rb'(?<![\w$.])(?<!function )' + re.escape(handle[1]) + rb'\(([^()]*)\)')[1].split(b',')
        if len(names) != len(values):
            raise ValueError("composer handle arguments")
        passed = dict(zip(names, values))
    _, multi, driver, model, models = (passed.get(name, name) for name in selection.groups())
    target, limit, files = one(
        rb'\?\([\w$]+=\{activeThreadId:[\w$]+,activePendingProgress:.{1,250}?'
        rb'attachmentTargetKey:([\w$]+),attachmentDraftTarget:\w+,fileStagingLimit:([\w$]+),'
        rb'.{0,90}?promptRef:\w+,composerImagesRef:\w+,composerFilesRef:([\w$]+),composerEditorRef:').groups()
    attach = one(rb'attachFilesToThread:\(.{1,160}?return (?:[\w$]+\.freezesEditor&&[\w$]+\?\.reservedDraftKey!==[\w$]+\?null:)?([\w$]+)\(\w,\w\)\.then\(\w=>\{let\{inserted:')[1]
    attach = passed.get(attach, attach)
    notices = set(re.findall(rb'([\w$]+)\.add\(\{type:`info`,title:',chat))
    if len(notices) != 1:
        raise ValueError("ambiguous composer toast")
    notice = notices.pop()
    speech, disabled = one(rb'keybindings:\w+,speech:([\w$]+),(?:menuOpen:[\w$]+,)?disabled:([\w$]+),terminalOpen:\w+,modelPickerOpen:').groups()
    # Nightly passes this waveform to both the composer portal and the open
    # menu. Give neither a floating pill. Reuse its live child in the Send row.
    pill = one(rb'([\w$]+)=[\w$]+\?\(0,[\w$]+\.jsx\)\(`div`,\{"data-chat-composer-dictation-pill":'
               rb'.{1,350}?live:' + re.escape(speech) + rb'\.state\.phase===`recording`\}\)\}\):null,'
               rb'.{1,300}?;let [\w$]+=(\1),[\w$]+=' + re.escape(speech) + rb'\.state\.phase===`idle`')
    action = one(
        re.escape(speech) + rb'\.available\|\|[\w$]+\|\|' + re.escape(speech) + rb'\.busyElsewhere'
        rb'.{1,1400}?floatingStatus:!0,.{1,600}?;let [\w$]+=([\w$]+),'
    )
    reacts = set(re.findall(rb'\(0,([\w$]+)\.useLayoutEffect\)\(', chat))
    if len(reacts) != 1:
        raise ValueError("ambiguous react binding")
    react = reacts.pop()
    submit = one(rb'[\w$]+=\(([\w$]+),[\w$]+,[\w$]+,([\w$]+)\)=>\{(?:let [^;]{1,80};)?(?=if\([\w$]+&&!\2\?\.afterDictation\))')
    event = submit.group(1)
    pending = one(rb'getSendContext:\(\)=>\(\{answeringPendingUserInput:([\w$]+)!==null,')[1]
    pending = passed.get(pending, pending)
    selected = b't3AstraSelected(%s,%s,%s,%s)' % (driver, model, multi, models)
    audio_limit = b'(%s===`antigravity`?Math.min(%s,20971520):%s)' % (driver, limit, limit)
    # Keep the native recording session and its callbacks when it owns the mic.
    # Otherwise use the custom recorder on models that accept audio input.
    slot = (
        b'(%s?%s.createElement(t3NativeRecording,{react:%s,speech:%s,wave:%s.props.children}):'
        b'(%s.state.phase!==`idle`&&%s.state.phase!==`error`)||!%s||%s!==null||!(%s>32044)?%s:'
        b'%s.createElement(t3AstraMic,{react:%s,key:%s,owner:%s,'
        b'attach:items=>%s(items),notify:title=>%s.add({type:`info`,title}),'
        b'limit:%s,supported:true,disabled:%s||%s.busyElsewhere}))'
        % (pill[1],react,react,speech,pill[1],speech,speech,selected,pending,limit,action[1],react,react,target,target,
           attach,notice,audio_limit,disabled,speech))
    block = (b'if(t3AstraTake?.owner===%s){%s?.preventDefault();t3AstraTake.finish();return false}'
             b'if(!%s&&%s.current.some(t3AstraClip)){%s?.preventDefault();'
             b'%s.add({type:`warning`,title:"Switch back to an audio-capable model or remove the voice prompt."});return false}'
             % (target, event, selected, files, event, notice))
    # A file-only prompt should be answered, not described as a sound file.
    strip_refs = one(rb'skipImageInlineChip.{1,100}?([\w$]+)\(\w\.current\)\.trim\(\)\.length>0')[1]
    fallback = one(rb'attachments:([\w$]+)\.map\(\(\w,\w\)=>\(\{attachment:.{1,320}?'
                   rb'text:(([\w$]+)\|\|`\[User attached one or more files without additional text\..{1,120}?\]`)\}\);if\(')
    attachments, original, text = fallback.groups()
    prompt = (b'(%s.some(t3AstraClip)&&!t3AstraStripRefs(%s).trim()?'
              b'("Please respond to my recorded voice prompt. "+%s).trim():%s)'
              % (attachments, text, text, original))
    for start, end, value in sorted([
        (pill.start(2), pill.end(2), b'null'),
        (action.start(1), action.end(1), slot),
        (submit.end(), submit.end(), block),
        (fallback.start(2), fallback.end(2), prompt),
    ], reverse=True):
        chat = chat[:start] + value + chat[end:]
    return (chat + b'\nimport * as t3AstraAudio from "./' + asset.encode() + b'";\n'
            + b'function t3AstraStripRefs(text){return %s(text)}\n' % strip_refs
            + ASTRA_CAPTURE_SRC.read_bytes() + b'\n' + ASTRA_SRC.read_bytes() + b'\n', patched_voice)


def bridge_codex_handoff(data: bytes) -> bytes:
    """Bind T3's own host-scoped RPCs. Leave an unfamiliar Nightly unchanged."""
    if not HANDOFF_SRC.exists():
        return data

    def one(pattern):
        match, = re.finditer(pattern, data)
        return match

    try:
        entry = one(rb'`EnvironmentCommands.dispatchMessage`\)\(function\*\((\w+),\w+(?:,\w+)?\)\{')
        config = one(rb'(?<![\w$])([\w$]+)=\w+\(`EnvironmentRpc.getInitialServerConfig`\)')
        read = one(rb'(?<![\w$])([\w$]+)=\(\w,\w\)=>([\w$]+)\(([\w$]+)\.getThreadProjection,\{threadId:\w,acceptPrunedOffWindowMessages:!0,')
        capture = one(rb'`EnvironmentCommands.resendAfterSocketLoss`.{0,200}?,\w=yield\*([\w$]+)\(\w\);if\(\w+\(\w\)\)return \w.value')
        sleep = one(rb'`runCachePersistence`.{0,130}?for\(yield\*([\w$]+)\(`500 millis`\)')
        one(rb'return yield\*' + re.escape(read[2] + b'(' + read[3] + b'.dispatchCommand,') + rb'\w\);')
    except ValueError:
        print("Codex handoff unavailable on this build", file=sys.stderr)
        return data
    hook = b'%s=yield*t3CodexHandoff(%s,%s,%s,cmd=>%s(%s.dispatchCommand,cmd),%s,%s);' % (
        entry[1], entry[1], config[1], read[1], read[2], read[3], capture[1], sleep[1])
    return data[:entry.end()] + hook + data[entry.end():] + b'\n' + HANDOFF_SRC.read_bytes() + b'\n'


def voice_call_active() -> bool:
    if not VOICE_CALL_LOCK.exists():
        return False
    try:
        fd = os.open(str(VOICE_CALL_LOCK), os.O_RDONLY)
    except OSError:
        return False
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(fd, fcntl.LOCK_UN)
        return False
    except BlockingIOError:
        return True
    except OSError:
        return False
    finally:
        os.close(fd)


def recording_active() -> bool:
    # Publishing index.html reloads every desktop window. Defer while either the
    # Astra route monitor or an active ChatGPT Voice Call is live.
    if voice_call_active():
        return True
    route = HOME / ".t3/tools/t3-astra-mic/route"
    return route.exists() and subprocess.run(
        ["/usr/bin/pgrep", "-fx", re.escape(str(route)) + " --serve"],
        stdout=subprocess.DEVNULL).returncode == 0


def client_assets(archive):
    tree, offset = read_asar_header(archive)
    for part in ("apps", "server", "dist", "client"):
        tree = tree["files"][part]
    assets = tree["files"]["assets"]["files"]

    def read(name):
        entry = assets[name]
        if entry.get("unpacked"):
            return (UNPACKED_CLIENT / "assets" / name).read_bytes()
        archive.seek(offset + int(entry["offset"]))
        return archive.read(int(entry["size"]))

    return tree, offset, assets, read


def verify():
    stamp = compute_stamp()
    files = health.load(MANIFEST_FILE).get('files', [])
    with ASAR_PATH.open("rb") as archive:
        _, _, assets, read = client_assets(archive)
        def stock(name):
            return read(name) if name in assets else b""
        checks, _ = health.check(TARGET_DIR, files, (TARGET_DIR / 'index.html').read_text(),
                                 bool(stamp['notesSha256']), stock)
    checks['Current Nightly and local sources'] = health.load(STAMP_FILE) == stamp
    return checks


def sync_once(force: bool = False, automatic: bool = False) -> str:
    if not ASAR_PATH.exists():
        raise FileNotFoundError(f"Missing {ASAR_PATH}")
    if not SCRIPT_SRC.exists():
        raise FileNotFoundError(f"Missing {SCRIPT_SRC}")

    TARGET_DIR.mkdir(parents=True, exist_ok=True)
    stamp = compute_stamp()

    if (not force and health.load(STAMP_FILE) == stamp and (TARGET_DIR / "index.html").is_file()
            and (TARGET_DIR / SCRIPT_NAME).is_file() and MANIFEST_FILE.is_file()):
        report = health.load(health.REPORT)
        if (report.get("build") == stamp["appVersion"] and report.get("checks")
                and "Frontend sync" not in report.get("failures", [])):
            if automatic and report.get("failures"):
                health.record(stamp["appVersion"], report["checks"], True)
            if report.get("failures"):
                return "degraded: " + ", ".join(report["failures"])
            return "up-to-date"

    if recording_active():
        return "deferred while a voice call is active" if voice_call_active() else "deferred while recording an Astra voice prompt"
    prev_manifest = {}
    if MANIFEST_FILE.exists():
        try:
            prev_manifest = json.loads(MANIFEST_FILE.read_text())
        except Exception:
            prev_manifest = {}

    index_entry = None
    reader_imports = {}
    current_files = set()
    written = 0
    skipped = 0
    unpacked_copied = 0

    with ASAR_PATH.open("rb") as asar_f:
        client_node, base_offset, assets, read_asset_bytes = client_assets(asar_f)

        def read_asset(prefix):
            name, = (n for n in assets if n.startswith(prefix + "-") and n.endswith(".js"))
            return name, read_asset_bytes(name)

        def find_asset(prefixes, *markers):
            for prefix in prefixes:
                for name in assets:
                    if name.startswith(prefix + "-") and name.endswith(".js"):
                        data = read_asset_bytes(name)
                        if all(m in data for m in markers):
                            return name, data
            found = []
            for name in assets:
                if not name.endswith(".js"):
                    continue
                data = read_asset_bytes(name)
                if all(m in data for m in markers):
                    found.append((name, data))
            if len(found) == 1:
                return found[0]
            raise ValueError(f"Expected 1 asset for {markers!r}, got {len(found)}")

        core_name, core_bytes = None, None
        try:
            core_name, core_bytes = find_asset(
                ("ownerWindow", "diffRendering"),
                b"EnvironmentCommands.dispatchMessage",
            )
        except (KeyError, ValueError):
            pass
        core_rel = ("assets/" + core_name) if core_name else None

        actions_name, actions, actions_allowed, actions_export = "", b"", None, b""
        try:
            actions_name, actions = find_asset(
                ("ServerUpdateAction", "main"),
                b"moveThreadWorkspace",
                b"Thread workspace updated",
            )
            actions_allowed, actions_export = resolve_project_picker_can_move(actions)
        except (KeyError, ValueError):
            actions_name, actions = "", b""
        actions_export_rel = ("assets/" + actions_name) if actions_export else None

        # The palette may load only after the header registers its move.
        # Initialize the map in main, and only when all palette hooks matched.
        palette_rel = None
        try:
            palette_name, palette = find_asset(("CommandPalette", "main"), b'openIntent?.kind===`add-project`')
            patched_palette = bridge_project_moves(palette)
            if patched_palette != palette:
                palette_rel = "assets/" + palette_name
        except (KeyError, ValueError):
            print("Add project palette unavailable.", file=sys.stderr)

        astra_chat = None
        astra_export_rel = None
        astra_export = b""
        if ASTRA_SRC.exists() and ASTRA_CAPTURE_SRC.exists():
            try:
                chat_name, chat = read_asset("ChatView")
                capture_name, capture = find_asset(
                    ("PierreEntryIcon", "collapsible"),
                    b"getMicrophoneId:",
                    b"t3-pcm-capture",
                )
                patched_chat, patched_voice = bridge_astra(chat, capture, capture_name)
                astra_chat = patched_chat
                astra_export_rel = "assets/" + capture_name
                astra_export = patched_voice[len(capture):]
            except (KeyError, ValueError) as error:
                print(f"Astra recorder unavailable on this build: {error}", file=sys.stderr)

        speech_reg_rel = None
        try:
            speech_reg_name, _ = find_asset(
                ("AttachmentImage", "PierreEntryIcon"),
                b"ownerKey!==null&&",
                b"this.controller.currentState",
            )
            speech_reg_rel = "assets/" + speech_reg_name
        except (KeyError, ValueError) as error:
            print(f"Voice call speech registry asset unavailable: {error}", file=sys.stderr)

        speech_btn_rel = None
        try:
            speech_btn_name, _ = find_asset(
                ("ComposerSpeechButton",),
                b"offerFirstRunSetup",
                b"busyElsewhere",
            )
            speech_btn_rel = "assets/" + speech_btn_name
        except (KeyError, ValueError) as error:
            print(f"Voice call speech controller asset unavailable: {error}", file=sys.stderr)

        settings_voice_rel = None
        try:
            settings_voice_name, _ = find_asset(
                ("_chat.settings.voice",),
                b"Cancel microphone test",
                b"new MediaRecorder(",
            )
            settings_voice_rel = "assets/" + settings_voice_name
        except (KeyError, ValueError) as error:
            print(f"Voice call settings voice asset unavailable: {error}", file=sys.stderr)

        for rel, entry in walk_asar_tree(client_node):
            if rel == "index.html":
                index_entry = entry
                current_files.add(rel)
                continue

            current_files.add(rel)
            dest = TARGET_DIR / rel
            expected_size = int(entry.get("size", 0))

            if (
                rel == core_rel
                or rel == astra_export_rel
                or rel == speech_reg_rel
                or rel == speech_btn_rel
                or rel == settings_voice_rel
                or rel == palette_rel
                or rel == actions_export_rel
                or re.fullmatch(r"assets/(?:main|diffRendering|collapsible|readAloud|ReadOnlyThreadTimeline|ChatMarkdown|ChatView|_chat\.usage)-[\w-]+\.js", rel)
            ):
                if entry.get("unpacked"):
                    original = (UNPACKED_CLIENT / rel).read_bytes()
                else:
                    asar_f.seek(base_offset + int(entry["offset"]))
                    original = asar_f.read(expected_size)
                if len(original) != expected_size:
                    raise IOError(f"Short read for {rel}")
                if rel == core_rel:
                    patched = bridge_codex_handoff(original)
                elif rel.startswith("assets/readAloud-"):
                    patched = voice_call.bridge_read_aloud(bridge_read_aloud(original))
                elif rel == speech_btn_rel:
                    patched = voice_call.bridge_speech(original)
                elif rel == settings_voice_rel:
                    patched = voice_call.bridge_settings_voice(original)
                elif rel.startswith("assets/ChatView-"):
                    chat = bridge_project_picker(
                        astra_chat if astra_chat is not None else original,
                        actions,
                        actions_name,
                        actions_allowed,
                    )
                    patched = bridge_notes(bridge_read_bar(bridge_effort_picker(bridge_speed(chat))), composer=True)
                    patched = agent_dock.bridge_composer(patched)
                    patched = voice_call.bridge_chat(patched)
                elif rel.startswith("assets/_chat.usage-"):
                    patched = bridge_limit_cards(original)
                elif rel.startswith("assets/ReadOnlyThreadTimeline-"):
                    patched = agent_dock.bridge_timeline(bridge_notes(bridge_speaker(original)))
                    patched = update_steps.bridge_timeline(bridge_activity(patched))
                elif rel.startswith("assets/ChatMarkdown-"):
                    patched = bridge_gallery_errors(bridge_notes(original, audio=True))
                elif rel.startswith("assets/main-"):
                    base = patched_palette if rel == palette_rel else original
                    patched = bridge_project_icons(bridge_settle_next(bridge_snooze(bridge_thread_copy(base))))
                    patched = agent_dock.bridge_sidebar(patched)
                    patched = voice_call.bridge_main(patched)
                    if palette_rel:
                        patched += b'\nglobalThis.t3ProjectMoves=new Map();\n'
                elif rel == palette_rel:
                    patched = patched_palette
                else:
                    patched = original
                if rel == astra_export_rel:
                    patched = patched + astra_export
                if rel == speech_reg_rel:
                    patched = voice_call.bridge_speech_registry(patched)
                if rel == actions_export_rel:
                    patched = patched + actions_export
                # Nightly's hashed filenames still identify the original bundles.
                # Give every importer the same fresh copy of each patched module.
                if patched != original:
                    version = hashlib.sha256(patched).hexdigest()[:12]
                    reader_imports[f"/{rel}"] = f"/{rel}?v={version}"
                atomic_write_bytes(dest, patched)
                written += 1
                continue

            # Incremental skip for unchanged content-hashed assets
            if rel.startswith("assets/") and dest.exists() and not dest.is_symlink():
                if dest.stat().st_size == expected_size:
                    skipped += 1
                    continue

            if entry.get("unpacked"):
                src = UNPACKED_CLIENT / rel
                if not src.exists():
                    raise FileNotFoundError(f"Missing unpacked asset: {src}")
                atomic_copy_file(src, dest)
                unpacked_copied += 1
                written += 1
            else:
                offset = int(entry["offset"])
                asar_f.seek(base_offset + offset)
                data = asar_f.read(expected_size)
                if len(data) != expected_size:
                    raise IOError(f"Short read for {rel}: {len(data)} != {expected_size}")
                atomic_write_bytes(dest, data)
                written += 1

        if index_entry is None:
            raise RuntimeError("index.html not found in app.asar client assets")

        # 1. Copy our real JS & CSS files before index.html cutover (never symlinks)
        script_bytes = SCRIPT_SRC.read_bytes()
        atomic_write_bytes(TARGET_DIR / SCRIPT_NAME, script_bytes)
        current_files.add(SCRIPT_NAME)

        if stamp["notesSha256"]:
            atomic_write_bytes(TARGET_DIR / NOTES_SRC.name, NOTES_SRC.read_bytes())
            current_files.add(NOTES_SRC.name)

        if AUDIO_SRC.exists():
            atomic_write_bytes(TARGET_DIR / AUDIO_SRC.name, AUDIO_SRC.read_bytes())
            current_files.add(AUDIO_SRC.name)

        if VOICE_CALL_SRC.exists():
            atomic_write_bytes(TARGET_DIR / VOICE_CALL_SRC.name, VOICE_CALL_SRC.read_bytes())
            current_files.add(VOICE_CALL_SRC.name)

        if PROJ_COLORS_SRC.exists():
            atomic_write_bytes(TARGET_DIR / PROJ_COLORS_NAME, PROJ_COLORS_SRC.read_bytes())
            current_files.add(PROJ_COLORS_NAME)

        if SIDEBAR_POWER_SRC.exists():
            atomic_write_bytes(TARGET_DIR / SIDEBAR_POWER_NAME, SIDEBAR_POWER_SRC.read_bytes())
            current_files.add(SIDEBAR_POWER_NAME)

        if PICKER_CSS_SRC.exists():
            atomic_write_bytes(TARGET_DIR / PICKER_CSS_NAME, PICKER_CSS_SRC.read_bytes())
            current_files.add(PICKER_CSS_NAME)

        if PICKER_JS_SRC.exists():
            atomic_write_bytes(TARGET_DIR / PICKER_JS_NAME, PICKER_JS_SRC.read_bytes())
            current_files.add(PICKER_JS_NAME)

        if JUMP_REPLY_SRC.exists():
            atomic_write_bytes(TARGET_DIR / JUMP_REPLY_NAME, JUMP_REPLY_SRC.read_bytes())
            current_files.add(JUMP_REPLY_NAME)

        if BQ_COPY_SRC.exists():
            atomic_write_bytes(TARGET_DIR / BQ_COPY_NAME, BQ_COPY_SRC.read_bytes())
            current_files.add(BQ_COPY_NAME)

        # 2. Extract and patch index.html LAST so DesktopCustomFrontend reloads after all assets exist
        asar_f.seek(base_offset + int(index_entry["offset"]))
        index_html = asar_f.read(int(index_entry["size"])).decode("utf-8")
        patched_html = patch_index_html(
            index_html,
            stamp["scriptSha256"][:12],
            stamp["pickerCssSha256"][:12],
            stamp["projColorsSha256"][:12],
            stamp["sidebarPowerSha256"][:12],
            stamp["pickerJsSha256"][:12],
            stamp["jumpReplySha256"][:12],
            stamp["bqCopySha256"][:12],
        )
        if reader_imports:
            import_map = json.dumps({"imports": reader_imports}, sort_keys=True)
            patched_html = patched_html.replace(
                "<head>", f'<head>\n    <script type="importmap">{import_map}</script>', 1
            )
        checks, linked = health.check(TARGET_DIR, current_files, patched_html,
                                      bool(stamp["notesSha256"]), read_asset_bytes)
        if not checks["Client files"]:
            raise RuntimeError("Incomplete client")
        if linked is False or not checks["Native labels and controls preserved"]:
            # A bad import can blank every window. Restore matching stock bytes
            # under their original names and omit all custom entry points.
            for url in reader_imports:
                atomic_write_bytes(TARGET_DIR / url[1:], read_asset_bytes(Path(url).name))
            patched_html = index_html
            checks["Custom frontend active"] = False
        if recording_active():
            return "deferred while a voice call is active" if voice_call_active() else "deferred while recording an Astra voice prompt"
        if stamp != compute_stamp():
            raise RuntimeError("App or customization changed during sync")
        atomic_write_bytes(TARGET_DIR / "index.html", patched_html.encode("utf-8"))

    # 3. Deferred pruning: only delete files that were ALREADY marked obsolete in the previous sync
    pruned = 0
    for stale_rel in prev_manifest.get("pendingPrune", []):
        if stale_rel not in current_files:
            stale_path = TARGET_DIR / stale_rel
            if stale_path.exists() and not stale_path.is_dir():
                try:
                    stale_path.unlink()
                    pruned += 1
                except OSError:
                    pass

    prev_files = set(prev_manifest.get("files", []))
    next_pending_prune = sorted(prev_files - current_files)

    atomic_write_bytes(
        MANIFEST_FILE,
        json.dumps({"files": sorted(current_files), "pendingPrune": next_pending_prune}, indent=2).encode("utf-8"),
    )
    report = health.record(stamp["appVersion"], checks, automatic)
    atomic_write_bytes(STAMP_FILE, json.dumps(stamp, indent=2).encode("utf-8"))
    if report["failures"]:
        return "degraded: " + ", ".join(report["failures"])
    return (
        f"synced v={stamp['appVersion']} total={len(current_files)} "
        f"written={written} skipped={skipped} unpacked={unpacked_copied} pruned={pruned}"
    )


def test_in(folder: Path) -> int:
    """Build with the sources beside this script into a scratch folder. Nothing live changes."""
    folder = folder.expanduser().resolve()
    live = TARGET_DIR.resolve()
    if folder == live or live in folder.parents or (folder.exists() and any(folder.iterdir())):
        print("Choose a new, empty folder", file=sys.stderr)
        return 1
    here = Path(__file__).resolve().parent
    names = globals()
    for key in [key for key in names if key.endswith("_SRC")]:
        names[key] = here / names[key].name
    site = folder / "site"
    names.update(TARGET_DIR=site, STAMP_FILE=site / STAMP_FILE.name, MANIFEST_FILE=site / MANIFEST_FILE.name,
                 recording_active=lambda: False)
    health.STATE, health.REPORT, health.notify = folder, folder / "latest.json", lambda detail: None
    message = sync_once(force=True)
    print(message)
    return 2 if message.startswith("degraded:") else 0


def main() -> int:
    if "--test" in sys.argv[1:]:
        return test_in(Path(sys.argv[sys.argv.index("--test") + 1]))
    if "--check" in sys.argv[1:]:
        checks = verify()
        print(json.dumps(checks, indent=2))
        return 0 if all(checks.values()) else 2
    force = "--force" in sys.argv[1:]
    automatic = "--auto" in sys.argv[1:]
    if not acquire_lock():
        return 0
    try:
        last_err = None
        for attempt in range(5):
            try:
                msg = sync_once(force=force, automatic=automatic)
                if msg != "up-to-date":
                    print(msg)
                if automatic and not msg.startswith("deferred "):
                    try:
                        with INFO_PLIST.open("rb") as f:
                            update_notes.announce(plistlib.load(f)["CFBundleShortVersionString"])
                    except Exception as exc:
                        print(f"Update summary waiting: {exc}", file=sys.stderr)
                return 2 if msg.startswith("degraded:") else 0
            except Exception as exc:
                last_err = exc
                time.sleep(0.5 * (attempt + 1))
        print(f"sync failed: {last_err}", file=sys.stderr)
        if automatic:
            build = "unknown"
            if INFO_PLIST.exists():
                with INFO_PLIST.open("rb") as f:
                    build = plistlib.load(f).get("CFBundleShortVersionString", build)
            health.record(build, {"Frontend sync":False}, True)
        return 1
    finally:
        release_lock()


if __name__ == "__main__":
    raise SystemExit(main())
