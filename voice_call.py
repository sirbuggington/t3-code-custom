"""Bridge ChatGPT Voice Call into T3 Code Nightly's client bundles.

Each patch requires a unique structural match and returns stock/prior bytes
unchanged if a future Nightly renames or restructures an anchor.
"""
import hashlib
from pathlib import Path
import re
import sys

SOURCE = Path(__file__).with_name("t3-voice-call.js")
HELPER = Path(__file__).with_name("t3-voice-call.py")
N = rb"[\w$]+"


def _one(pattern: bytes, data: bytes):
    found = list(re.finditer(pattern, data, re.S))
    if len(found) != 1:
        raise ValueError(f"{len(found)} matches for {pattern[:72].decode('ascii', 'replace')}")
    return found[0]


def _unique_ident(pattern: bytes, data: bytes, label: str) -> bytes:
    found = set(re.findall(pattern, data, re.S))
    if len(found) != 1:
        raise ValueError(f"{len(found)} distinct bindings for {label}")
    return found.pop()


def bridge_chat(data: bytes) -> bytes:
    """Insert a separate Voice Call button in ChatView and wire module-scope T3 hooks."""
    if not SOURCE.exists():
        return data
    try:
        # Capture module-scope T3 runtime imports (never shadowed composer locals).
        registry, thread_details = _one(
            rb"(" + N + rb")\.get\((" + N + rb")\.threadAtom\(", data
        ).groups()
        env_reg, env_state = _one(
            rb"(" + N + rb")\.get\((" + N + rb")\.stateValueAtom\(", data
        ).groups()
        if env_reg != registry:
            raise ValueError("registry mismatch on stateValueAtom")
        server_config = _unique_ident(
            re.escape(registry) + rb"\.get\((" + N + rb")\.configValueAtom\(",
            data,
            "serverConfig",
        )
        thread_shells = _unique_ident(
            re.escape(registry) + rb"\.get\((" + N + rb")\.threadShellAtom\(",
            data,
            "threadShells",
        )
        composer_drafts = _unique_ident(
            rb"\b(" + N + rb")\.getState\(\)\.getComposerDraft\(",
            data,
            "composerDrafts",
        )
        fresh_match = _one(
            rb"function (" + N + rb")\(" + N + rb"\)\{" + re.escape(registry)
            + rb"\.set\((" + N + rb"),\{\.\.\." + re.escape(registry)
            + rb"\.get\(\2\),\[[\w$]+\]:Date\.now\(\)\}\)\}function (" + N
            + rb")\([\w$]+,[\w$]+\)\{let [\w$]+=" + re.escape(registry)
            + rb"\.get\(\2\);if\([\w$]+\[[\w$]+\]===void 0\|\|[\w$]+!==void 0&&[\w$]+\[[\w$]+\]!==[\w$]+\)return;"
            + rb"let\{\[[\w$]+\]:[\w$]+,\.\.\.[\w$]+\}=[\w$]+;" + re.escape(registry)
            + rb"\.set\(\2,[\w$]+\)\}function (" + N + rb")\([\w$]+\)\{return "
            + re.escape(registry) + rb"\.get\(\2\)\[[\w$]+\]\}",
            data,
        )
        clear_fresh, get_fresh = fresh_match.group(3), fresh_match.group(4)
        run_cmd, cmd_reg, thread_cmds = _one(
            rb"(" + N + rb")\((" + N + rb"),(" + N + rb")\.loadEarlierHistory,", data
        ).groups()
        if cmd_reg != registry:
            raise ValueError("registry mismatch on loadEarlierHistory")
        can_operate = _unique_ident(
            rb"(?<![\w$.])(" + N + rb")\(" + N + rb",`orchestration:operate`\)",
            data,
            "canOperate",
        )
        new_msg_id = _unique_ident(rb"messageId:(" + N + rb")\(\)", data, "newMessageId")
        read_aloud = _one(
            rb"function " + N + rb"\(\)\{return (" + N + rb")\.stop\(\)\}", data
        )[1]
        owner_win_hook = _one(
            rb"function " + N + rb"\(\)\{let " + N + rb"=\(0," + N + rb"\.c\)\(\d+\)," + N
            + rb"=(" + N + rb")\(\),.{0,220}?" + re.escape(read_aloud) + rb"\.subscribe",
            data,
        )[1]
        react = _unique_ident(rb"\(0,(" + N + rb")\.useSyncExternalStore\)\(", data, "react")
        notice = _unique_ident(rb"(" + N + rb")\.add\(\{type:`info`,title:", data, "notice")

        # Composer-scope props in sJ.
        env_id, can_op_prop, route_kind, thread_id, active_thread = _one(
            rb"composerDraftTarget:" + N + rb",environmentId:(" + N + rb"),canOperateThread:(" + N
            + rb"),[^{}]{1,400}?routeKind:(" + N + rb"),routeThreadRef:" + N
            + rb",[^{}]{1,260}?activeThreadId:(" + N + rb"),activeThread:(" + N
            + rb"),activeThreadRuns:",
            data,
        ).groups()

        # Track 0-message server threads explicitly toggled to New Worktree mode.
        pending_env_match = _one(
            rb"canOverrideServerThreadEnvMode:" + N
            + rb",setPendingServerThreadEnvModeEntry:(" + N
            + rb"),setPendingServerThreadStartFromOriginByThreadId:" + N
            + rb",scheduleComposerFocus:" + N + rb"\}\)",
            data,
        )

        # Guard native speech controller (including ⌘⇧D dictation shortcut & buttons) right after creation.
        speech_destructure = _one(
            rb"(,\{blocksSubmission:" + N + rb",submitAfterDictation:" + N + rb"\}=(" + N + rb"),)",
            data,
        )
        speech_var = speech_destructure.group(2)

        # Exact composer right-actions slot right before Jl (leaving Jl and L5 untouched).
        slot_match = _one(
            rb"followUpBehavior:(" + N + rb"),canSteer:(" + N + rb"),.{1,260}?"
            rb"sendDisabledReason:(" + N + rb"),isEnvironmentUnavailable:(" + N
            + rb"),isPreparingWorktree:(" + N + rb"),hasSendableContent:" + N
            + rb"\|\|(" + N + rb"),.{1,450}?"
            rb"onToggleKeepFullHistory:e\.onToggleKeepFullHistory,children:\[(" + N
            + rb"),\(0,(" + N + rb")\.jsx\)\(",
            data,
        )
        (
            follow_up,
            can_steer,
            send_disabled,
            unavailable,
            preparing_worktree,
            speech_active,
            _speech_slot,
            jsx,
        ) = slot_match.groups()

        # Apply composer edits in reverse offset order so spans never shift.
        btn = (
            b"(0," + jsx + b".jsx)(T3VoiceCallButton,{environmentId:" + env_id
            + b",threadId:" + thread_id
            + b",routeKind:" + route_kind
            + b",canOperate:" + can_op_prop
            + b",unavailable:" + unavailable
            + b",sendDisabledReason:" + send_disabled
            + b",isPreparingWorktree:" + preparing_worktree
            + b",followUpBehavior:" + follow_up
            + b",canSteer:" + can_steer
            + b",speechActive:" + speech_active + b"||" + speech_var + b".busyElsewhere"
            + b",title:" + active_thread + b"?.title??``},`t3-vc-btn`),"
        )
        guard_stmt = (
            b";t3GuardNativeSpeech(" + speech_var + b");let " + speech_destructure.group(1)[1:]
        )
        env_mode_wrap = b"t3TrackPendingEnvMode(" + pending_env_match.group(1) + b")"
        edits = sorted(
            [
                (pending_env_match.start(1), pending_env_match.end(1), env_mode_wrap),
                (speech_destructure.start(1), speech_destructure.end(1), guard_stmt),
                (slot_match.start(7), slot_match.start(7), btn),
            ],
            reverse=True,
        )
        patched = data
        for start, end, repl in edits:
            patched = patched[:start] + repl + patched[end:]

        has_astra = (
            b"function t3WatchAstraRoute(" in patched
            and b"function t3AstraInputs(" in patched
            and b"function t3AstraSubscribe(" in patched
            and b"t3AstraAudio" in patched
            and b"let t3AstraTake" in patched
        )
        astra_bridge = (
            b"watchAstraRoute:t3WatchAstraRoute,"
            b"astraInputs:t3AstraInputs,"
            b"subscribeAstra:t3AstraSubscribe,"
            b"getPreferredMicId:()=>t3AstraAudio.getAstraMicrophoneId(),"
            b"isRecordingActive:()=>Boolean(t3AstraTake||t3NativeTake),"
            if has_astra
            else b"watchAstraRoute:null,astraInputs:null,subscribeAstra:null,getPreferredMicId:null,isRecordingActive:()=>false,"
        )

        version = hashlib.sha256(SOURCE.read_bytes()).hexdigest()[:12].encode("ascii")
        footer = (
            b'\nimport {createVoiceCallHost as t3CreateVoiceCallHost} from "/t3-voice-call.js?v='
            + version
            + b'";\n'
            b"const {T3VoiceCallButton,guardNativeSpeech:t3GuardNativeSpeech,"
            b"trackPendingEnvMode:t3TrackPendingEnvMode}=t3CreateVoiceCallHost({"
            b"React:" + react
            + b",registry:" + registry
            + b",threadDetails:" + thread_details
            + b",threadShells:" + thread_shells
            + b",envState:" + env_state
            + b",serverConfig:" + server_config
            + b",composerDrafts:" + composer_drafts
            + b",getFreshContext:" + get_fresh
            + b",clearFreshContext:" + clear_fresh
            + b",runCommand:" + run_cmd
            + b",threadCommands:" + thread_cmds
            + b",canOperate:" + can_operate
            + b",newMessageId:" + new_msg_id
            + b",useOwnerWindow:" + owner_win_hook
            + b",stopReadAloud:()=>" + read_aloud + b".stop(),"
            b"notify:title=>" + notice + b".add({type:`info`,title}),"
            + astra_bridge
            + b"});\n"
        )
        return patched + footer
    except ValueError as error:
        print(f"Voice call ChatView bridge unavailable. Keeping existing chat: {error}", file=sys.stderr)
        return data


def bridge_main(data: bytes) -> bytes:
    """Expose synchronous read-only project lookup, visibility, and thread/side-chat/popout navigation."""
    if not SOURCE.exists():
        return data
    try:
        nme = _one(
            rb"function (" + N + rb")\(" + N + rb"\)\{let " + N + rb"=\(\)=>" + N
            + rb"\.state\.matches\.some\(" + N + rb"=>(" + N + rb")\.routeId===`/guest`\),("
            + N + rb")=(" + N + rb")\(" + N + rb"\),.{1,450}?(" + N + rb")\.get\((" + N
            + rb")\.quietThreadShellAtom\(" + N + rb"\)\),.{1,80}?(" + N
            + rb")\.projectAtom\((" + N + rb")\(" + N + rb"\.environmentId," + N
            + rb"\.projectId\)\)\)",
            data,
        )
        nme_fn, get_ref, reg, shells, proj_store, scope_proj = (
            nme.group(1),
            nme.group(4),
            nme.group(5),
            nme.group(6),
            nme.group(7),
            nme.group(8),
        )
        boot = _one(
            rb"(return " + N + rb"\(\)\.then\(\(\)=>" + re.escape(nme_fn) + rb"\((" + N + rb")\)\),)",
            data,
        )
        router = boot.group(2)

        parse_route = _one(
            rb"function " + re.escape(get_ref) + rb"\(" + N + rb"\)\{let " + N + rb"=(" + N
            + rb")\(" + N + rb"\.state\.matches\.at\(-1\)\?\.params\?\?\{\}\)",
            data,
        )[1]
        route_params = _unique_ident(
            rb"navigate\(\{to:`/\$environmentId/\$threadId`,params:(" + N + rb")\(" + N + rb"\)",
            data,
            "routeParams",
        )
        side_chat_params = _one(
            rb"params:(" + N + rb")\([\w$]+,[\w$]+,!1\)", data
        )[1]
        popout_match = _one(
            rb"buildLocation\(" + N + rb"\)," + N + rb"=(" + N
            + rb")\.getState\(\)\.popouts\.find\(.{1,120}?revealWindow\(\)," + N
            + rb"\.navigate\(" + N + rb"\)\):\((" + N + rb")\(" + N
            + rb"\.threadRef\),Promise\.resolve\(\)\)",
            data,
        )
        popout_store, focus_popout = popout_match.group(1), popout_match.group(2)
        rp_match = _one(
            rb"=\(" + N + rb"=(" + N
            + rb")\.getState\(\)\.byThreadKey\)=>\{let\{environmentId:" + N
            + rb",threadId:" + N + rb"\}=" + N + rb"\(\);if\(" + N
            + rb"===void 0\|\|" + N + rb"===void 0\)return null;let " + N
            + rb"=\{environmentId:" + N + rb",threadId:" + N + rb"\};if\((" + N
            + rb")\(" + N + rb"\)\)return null;let " + N + rb"=(" + N + rb")\(" + N
            + rb"," + N + rb"\);return " + N + rb"\?\.kind===`thread`\?" + N
            + rb"\.threadId:null\}",
            data,
        )
        right_panel_store, is_popped_out, read_right_panel = rp_match.groups()
        draft_store = _unique_ident(
            rb"\b(" + N + rb")\.getState\(\)\.getDraftSession\(",
            data,
            "draftStore",
        )

        # Inject synchronously inside Ime() before Eu().then(()=>Nme(router)) so t3VoiceNav is
        # always available before React mounts and initial subscribers attach.
        nav_hook = (
            b"globalThis.t3VoiceNav={"
            b"projectTitle:(eId,pId)=>{const p=" + reg + b".get(" + proj_store + b".projectAtom("
            + scope_proj + b"(eId,pId)));return !p||p.isScratch?null:p.title??null;},"
            b"currentKey:()=>{const r=" + get_ref + b"(" + router + b");"
            b"return r?`${r.environmentId}\\0${r.threadId}`:null;},"
            b"currentRouteKind:()=>" + parse_route + b"(" + router + b".state.matches.at(-1)?.params??{})?.kind??null,"
            b"isVisible:ref=>{if(!ref)return!1;"
            b"const r=" + get_ref + b"(" + router + b");"
            b"if(!r)return!1;"
            b"if(r.environmentId===ref.environmentId&&r.threadId===ref.threadId)return!" + is_popped_out + b"(r);"
            b"if(r.environmentId===ref.environmentId&&!" + is_popped_out + b"(r)){"
            b"const panel=" + read_right_panel + b"(" + right_panel_store + b".getState().byThreadKey,r);"
            b"if(panel?.kind===`thread`&&panel.threadId===ref.threadId&&!" + is_popped_out + b"(ref))return!0;}"
            b"return!1;},"
            b"subscribeRoute:fn=>{"
            b"const u1=" + router + b".subscribe(`onResolved`,fn);"
            b"const u2=" + right_panel_store + b".subscribe(fn);"
            b"const u3=" + popout_store + b".subscribe(fn);"
            b"const u4=" + draft_store + b".subscribe(fn);"
            b"return()=>{try{u1?.()}catch{}try{u2?.()}catch{}try{u3?.()}catch{}try{u4?.()}catch{}};},"
            b"openThread:ref=>{if(!ref)return;"
            b"const pop=" + popout_store + b".getState().popouts.find("
            b"p=>p.threadRef?.environmentId===ref.environmentId&&p.threadRef?.threadId===ref.threadId);"
            b"if(pop){" + focus_popout + b"(pop.threadRef);return;}"
            b"const sh=" + reg + b".get(" + shells + b".quietThreadShellAtom(ref));"
            b"if(sh?.lineage?.sideChat===!0){"
            b"return " + router + b".navigate({to:`/$environmentId/$threadId`,params:"
            + side_chat_params + b"(ref,sh,!1)});}"
            b"return " + router + b".navigate({to:`/$environmentId/$threadId`,params:"
            + route_params + b"({environmentId:ref.environmentId,threadId:ref.threadId})});}"
            b"};globalThis.__t3VoiceNavReady?.();"
        )
        return data[:boot.start(1)] + nav_hook + data[boot.start(1):]
    except ValueError as error:
        print(f"Voice call main navigation bridge unavailable: {error}", file=sys.stderr)
        return data


def bridge_speech(data: bytes) -> bytes:
    """Centrally block all native speech controllers (composer, citations, diff comments) during a voice call."""
    if not SOURCE.exists():
        return data
    try:
        m = _one(
            rb"(return async\(\)=>\{)(?=if\(" + N + rb"\.current\.input\.disabled\|\|" + N + rb"&&" + N
            + rb"\(" + N + rb"\.state\)\)return;if\(" + N + rb"!==" + N + rb"&&" + N
            + rb"\?\.state\.phase===`error`&&)",
            data,
        )
        guard = b"if(globalThis.t3VoiceCall?.isActive?.()){globalThis.t3VoiceCall?.notifyBlocked?.();return}"
        return data[:m.end(1)] + guard + data[m.end(1):]
    except ValueError as error:
        print(f"Voice call shared speech guard unavailable: {error}", file=sys.stderr)
        return data


def bridge_speech_registry(data: bytes) -> bytes:
    """Expose global native speech activity, reactive subscription, and session-level call guard."""
    if not SOURCE.exists():
        return data
    try:
        m = _one(
            rb",(" + N + rb")=new Map,(" + N + rb")=new Set;function " + N + rb"\(" + N
            + rb"\)\{for\(let (" + N + rb") of \1\.keys\(\)\)if\(\3\.ownerKey===[\w$]+&&("
            + N + rb")\(\3\.state\)\)return!0;return!1\}",
            data,
        )
        sessions_map, registry_listeners, is_active = m.group(1), m.group(2), m.group(4)
        start_m = _one(
            rb"(start\(" + N + rb"," + N + rb"\)\{)(?=if\(this\.disposed\|\|" + re.escape(is_active)
            + rb"\(this\.controller\.currentState\)&&this\.target\?\.ownerKey!==)",
            data,
        )
        guard = (
            b"if(globalThis.t3VoiceCall?.isActive?.()){"
            b"globalThis.t3VoiceCall?.notifyBlocked?.();return Promise.resolve()}"
        )
        patched = data[:start_m.end(1)] + guard + data[start_m.end(1):]
        return patched + (
            b"\nglobalThis.t3NativeSpeechBusy=()=>{for(const s of "
            + sessions_map
            + b".keys())if("
            + is_active
            + b"(s.state))return true;return false;};\n"
            b"globalThis.t3SubscribeNativeSpeech=fn=>{"
            b"const perSession=new Map();"
            b"const sync=()=>{for(const s of " + sessions_map + b".keys()){"
            b"if(!perSession.has(s)&&typeof s.subscribe===`function`)perSession.set(s,s.subscribe(fn));}"
            b"for(const [s,u] of perSession){if(!" + sessions_map + b".has(s)){perSession.delete(s);try{u?.()}catch{}}}"
            b"fn();};"
            + registry_listeners + b".add(sync);sync();"
            b"return()=>{" + registry_listeners + b".delete(sync);"
            b"for(const u of perSession.values()){try{u?.()}catch{}}perSession.clear();};};\n"
        )
    except ValueError as error:
        print(f"Voice call shared speech registry unavailable: {error}", file=sys.stderr)
        return data


def bridge_read_aloud(data: bytes) -> bytes:
    """Block starting, toggling, seeking, or resuming native/Caramel Read Aloud while a Voice Call is active."""
    if not SOURCE.exists():
        return data
    try:
        m = _one(
            rb"(async resume\(\)\{)(.{1,700}?)(start:(" + N + rb"),async toggle\()",
            data,
        )
        start_fn = m.group(4)
        start_impl = _one(
            rb"(" + re.escape(start_fn) + rb"=async\([^)]*\)=>\{)(?=let " + N + rb"=\+\+" + N
            + rb";" + N + rb"\.provider!==`off`)",
            data,
        )
        guard = b"if(globalThis.t3VoiceCall?.isActive?.()){globalThis.t3VoiceCall?.notifyBlocked?.();return}"
        edits = sorted(
            [
                (start_impl.end(1), start_impl.end(1), guard),
                (m.end(1), m.end(1), guard),
            ],
            reverse=True,
        )
        patched = data
        for start, end, repl in edits:
            patched = patched[:start] + repl + patched[end:]
        return patched
    except ValueError as error:
        print(f"Voice call read-aloud guard unavailable: {error}", file=sys.stderr)
        return data


def bridge_settings_voice(data: bytes) -> bytes:
    """Mutually exclude Settings -> Voice -> Test microphone with Voice Call in both directions."""
    if not SOURCE.exists():
        return data
    try:
        start_m = _one(
            rb"(return async\(\)=>\{)(?=if\(" + N + rb"\(\)," + N + rb"\(\)," + N
            + rb"\(null\)," + N + rb"\(0\)," + N + rb"\(0\)," + N
            + rb"\(`starting`\),!navigator\.mediaDevices\?\.getUserMedia)",
            data,
        )
        mark_m = _one(
            rb"(let (" + N + rb")=\{\};(" + N + rb")\.current=\2;)(?=try\{let " + N + rb"=await )",
            data,
        )
        clear_m = _one(
            rb"(function " + N + rb"\((" + N + rb")\)\{return\(\)=>\{let (" + N
            + rb")=\2\.current;\3&&\(\2\.current=null,)(?=clearTimeout\(\3\.timer\),clearInterval\(\3\.elapsedTimer\),)",
            data,
        )
        guard = b"if(globalThis.t3VoiceCall?.isActive?.()){globalThis.t3VoiceCall?.notifyBlocked?.();return}"
        mark = b"globalThis.t3SettingsMicTestActive=!0,globalThis.__t3SettingsMicTestChanged?.();"
        clear = b"globalThis.t3SettingsMicTestActive=!1,globalThis.__t3SettingsMicTestChanged?.(),"
        edits = sorted(
            [
                (start_m.end(1), start_m.end(1), guard),
                (mark_m.end(1), mark_m.end(1), mark),
                (clear_m.end(1), clear_m.end(1), clear),
            ],
            reverse=True,
        )
        patched = data
        for start, end, repl in edits:
            patched = patched[:start] + repl + patched[end:]
        return patched
    except ValueError as error:
        print(f"Voice call Settings mic-test bridge unavailable: {error}", file=sys.stderr)
        return data
