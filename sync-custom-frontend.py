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
ACTIVITY_SRC = Path(__file__).with_name("t3-activity.js")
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
                    + name + rb') of ' + name + rb'\)(' + name + rb')\.set\(\2\.id,\2\);(?=let '
                    + name + rb'=new Set\()')
        entry = one(rb'groupId:' + name + rb',hiddenCount:(' + name + rb')\.length,expanded:' + name + rb',(?=summary:)')
        builder = one(rb'let (' + name + rb')=(' + name + rb'\(' + name + rb'\(' + name + rb','
                      + name + rb',' + name + rb'\)\));return \1\.map\(\((' + name + rb'),(' + name
                      + rb')\)=>\{if\(' + name + rb'\(\3\)&&' + name + rb'\(\1\[\4\+1\]\)\)'
                      + rb'return\{\.\.\.\3,continuesWorkLog:!0\}')
        render = one(rb'\.jsx\)\((' + name + rb'),\{anchorKey:(' + name + rb')\.id,groupedEntries:\2\.groupedEntries,isExpandedToolGroup:')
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

    edits = [(m.start(1), m.end(1), b't3ActivityHidden') for m in (initial, later)]
    edits += [
        (folds.end(), folds.end(), b't3ActivityFolds(' + folds[1] + b',' + folds[3] + b');'),
        (entry.end(), entry.end(), b't3Entries:' + entry[1] + b','),
        (*builder.span(2), b't3ActivityRows(' + builder[2] + b')'),
        (*render.span(1), render[2] + b'.t3Activity?T3Activity:' + render[1]),
    ]
    for start, end, patch in sorted(edits, reverse=True):
        data = data[:start] + patch + data[end:]
    bind = (b'\nconst T3Activity=t3MakeActivity({React:%s,Context:%s,useText:%s,Thought:%s,Inspector:%s,labelFor:%s,Answer:%s,hasFailure:%s,Update:%s});\n'
            % (*context.groups(), thought[1], inspect[1], label[1], answer[1], failure[1], update[1]))
    bind += b'function t3ActivityHidden(e,mode){return !(mode==="hideSuccessful"&&t3ActivityEligible(e))&&' + initial[1] + b'(e,mode)}\n'
    return data + b'\n' + ACTIVITY_SRC.read_bytes() + bind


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
    current_files = set()
    written = 0
    skipped = 0
    unpacked_copied = 0

    with ASAR_PATH.open("rb") as asar_f:
        hdr, base_offset = read_asar_header(asar_f)
        client_node = hdr
        for part in ("apps", "server", "dist", "client"):
            client_node = client_node["files"][part]

        for rel, entry in walk_asar_tree(client_node):
            if rel == "index.html":
                index_entry = entry
                current_files.add(rel)
                continue

            current_files.add(rel)
            dest = TARGET_DIR / rel
            expected_size = int(entry.get("size", 0))

            if re.fullmatch(r"assets/(?:main|ReadOnlyThreadTimeline)-[\w-]+\.js", rel):
                if entry.get("unpacked"):
                    original = (UNPACKED_CLIENT / rel).read_bytes()
                else:
                    asar_f.seek(base_offset + int(entry["offset"]))
                    original = asar_f.read(expected_size)
                if len(original) != expected_size:
                    raise IOError(f"Short read for {rel}")
                patched = bridge_activity(original) if rel.startswith("assets/ReadOnlyThreadTimeline-") else bridge_snooze(original)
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
