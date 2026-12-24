#!/usr/bin/env python3
"""
In-place incremental sync of T3 Code Desktop's bundled web client into a user-owned
Custom Frontend directory, injecting t3-usage-layout.js with zero modification to the .app.
"""
import hashlib
import json
import os
import plistlib
import re
import shutil
import struct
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
PROJECT_PICKER_SRC = Path(__file__).with_name("t3-thread-project.js")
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
        "threadProjectSha256": hashlib.sha256(PROJECT_PICKER_SRC.read_bytes()).hexdigest() if PROJECT_PICKER_SRC.exists() else "",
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


def bridge_snooze(data: bytes) -> bytes:
    # Capture the same pair used by the native row menu. Nightly renames both.
    pair = re.search(
        rb'onSnooze:[$\w]+,timestampFormat:[$\w]+,environmentId:[$\w]+\}=\w.{0,400}?'
        rb'\?([$\w]+)\(new Date,[$\w]+,[$\w]+,[$\w]+\):\[\].{0,1600}?'
        rb'stopPropagation\(\);let [$\w]+=([$\w]+)\([$\w]+,[$\w]+\.id,[$\w]+,[$\w]+\)',
        data,
    )
    if not pair:
        print("Native snooze helpers unavailable; sidebar will offer Custom only", file=sys.stderr)
        return data
    return data + b"\n;window.t3SidebarSnooze={list:%s,resolve:%s};\n" % pair.groups()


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
        send_local, workspace_local = unique(rb'([\w$]+)\(([\w$]+)\.moveThreadWorkspace,')
        workspace, library = imported(workspace_local)
        send, send_mod = imported(send_local)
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
        body = data[picker.start():end]
        react = one(rb'([\w$]+)\.useState\)\(``\)',body)[1]
        palette = one(rb'([\w$]+)\(\{open:`add-project`,draftId:[\w$]+\}\)')[1]
        trigger = one(rb'render:\(0,[\w$]+\.jsx\)\(([\w$]+),\{render:[\w$]+,"aria-label":[\w$]+,"data-draft-project-trigger"',body)[1]
        scratch = one(rb'isScratchDraft:([\w$]+),showProjectEnvironments:',body)[1]
        # Keep the draft picker unmodified for new chats. In a live thread
        # Add new project comes first and No project last (omitted when
        # already there).
        def edit(pattern, replacement):
            nonlocal body
            match = one(pattern,body)
            body = body[:match.start()] + match.expand(replacement) + body[match.end():]
        edit(rb'^(function [\w$]+\([\w$]+\)\{)let ', rb'\1const t3Header='+picker[1]+b'.t3Header;let ')
        edit(rb'\[(\.\.\.[\w$]+\.map\([\w$]+\)),([\w$]+)\]',
             rb'[...(t3Header?["t3-add-project"]:[]),\1,...(t3Header&&'+scratch+rb'?[]:[\2])]')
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
import {%s as t3UseMoveCommand} from "%s";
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
  useCommand:t3UseMoveCommand,toast:t3ProjectToast,failure:t3ProjectFailure,openPalette:%s});
''' % (allowed,action_module,workspace,library,send,send_mod,toast,toast_mod,failure,failure_mod,
       react,hero[1],react,react,call[2],trigger,registry,threads,palette) + PROJECT_PICKER_SRC.read_bytes() + b'\n'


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
    return data + b'\nglobalThis.t3ProjectMoves=new Map();\n'


def sync_once(force: bool = False) -> str:
    if not ASAR_PATH.exists():
        raise FileNotFoundError(f"Missing {ASAR_PATH}")
    if not SCRIPT_SRC.exists():
        raise FileNotFoundError(f"Missing {SCRIPT_SRC}")

    TARGET_DIR.mkdir(parents=True, exist_ok=True)
    stamp = compute_stamp()

    if not force and STAMP_FILE.exists() and (TARGET_DIR / "index.html").exists() and (TARGET_DIR / SCRIPT_NAME).exists():
        try:
            old_stamp = json.loads(STAMP_FILE.read_text())
            if old_stamp == stamp:
                return "up-to-date"
        except Exception:
            pass

    prev_manifest = {}
    if MANIFEST_FILE.exists():
        try:
            prev_manifest = json.loads(MANIFEST_FILE.read_text())
        except Exception:
            prev_manifest = {}

    index_entry = None
    module_imports = {}
    current_files = set()
    written = 0
    skipped = 0
    unpacked_copied = 0

    with ASAR_PATH.open("rb") as asar_f:
        hdr, base_offset = read_asar_header(asar_f)
        client_node = hdr
        for part in ("apps", "server", "dist", "client"):
            client_node = client_node["files"][part]

        # The module with T3's native move command also supplies its guard.
        actions_name, actions, actions_allowed, actions_export = "", b"", None, b""
        for name, entry in client_node["files"]["assets"]["files"].items():
            if not name.endswith(".js") or entry.get("unpacked"):
                continue
            asar_f.seek(base_offset + int(entry["offset"]))
            data = asar_f.read(int(entry["size"]))
            if b"moveThreadWorkspace" in data and b"Thread workspace updated" in data:
                actions_name, actions = name, data
                actions_allowed, actions_export = resolve_project_picker_can_move(data)
                break
        actions_export_rel = "assets/" + actions_name if actions_export else None

        for rel, entry in walk_asar_tree(client_node):
            if rel == "index.html":
                index_entry = entry
                current_files.add(rel)
                continue

            current_files.add(rel)
            dest = TARGET_DIR / rel
            expected_size = int(entry.get("size", 0))

            if rel == actions_export_rel or re.fullmatch(r"assets/(?:main|ChatView)-[\w-]+\.js", rel):
                if entry.get("unpacked"):
                    original = (UNPACKED_CLIENT / rel).read_bytes()
                else:
                    asar_f.seek(base_offset + int(entry["offset"]))
                    original = asar_f.read(expected_size)
                if len(original) != expected_size:
                    raise IOError(f"Short read for {rel}")
                if rel.startswith("assets/ChatView-"):
                    patched = bridge_project_picker(original, actions, actions_name, actions_allowed)
                elif rel.startswith("assets/main-"):
                    patched = bridge_project_moves(bridge_snooze(original))
                else:
                    patched = original
                if rel == actions_export_rel:
                    patched += actions_export
                # Give every importer the same fresh copy of a patched module.
                if patched != original:
                    version = hashlib.sha256(patched).hexdigest()[:12]
                    module_imports[f"/{rel}"] = f"/{rel}?v={version}"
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
        if module_imports:
            import_map = json.dumps({"imports": module_imports}, sort_keys=True)
            patched_html = patched_html.replace(
                "<head>", f'<head>\n    <script type="importmap">{import_map}</script>', 1
            )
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
    atomic_write_bytes(STAMP_FILE, json.dumps(stamp, indent=2).encode("utf-8"))

    return (
        f"synced v={stamp['appVersion']} total={len(current_files)} "
        f"written={written} skipped={skipped} unpacked={unpacked_copied} pruned={pruned}"
    )


def main() -> int:
    force = "--force" in sys.argv[1:]
    if not acquire_lock():
        return 0
    try:
        last_err = None
        for attempt in range(5):
            try:
                msg = sync_once(force=force)
                print(msg)
                return 0
            except Exception as exc:
                last_err = exc
                time.sleep(0.5 * (attempt + 1))
        print(f"sync failed: {last_err}", file=sys.stderr)
        return 1
    finally:
        release_lock()


if __name__ == "__main__":
    raise SystemExit(main())
