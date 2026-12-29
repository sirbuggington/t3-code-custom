#!/usr/bin/env python3
"""On-demand local loopback helper for T3 Code ChatGPT Voice Calls.

Binds strictly to 127.0.0.1:49677 via a socket-activated LaunchAgent (Wait=True).
Every request must come from Origin: t3code://app with matching Host. The helper
owns Codex process creation, startup lockdown, RPC allowlisting, tool-call
correlation, and full process-group teardown on hangup or client disconnect.
"""
import collections
import fcntl
import hmac
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import select
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time

HOME = Path.home()
ROOT = HOME / ".t3/tools/t3-voice-call"
LOCK_PATH = ROOT / "active.lock"
LOG_PATH = ROOT / "helper.log"
ORIGIN = "t3code://app"
PORT = 49677
LABEL = "com.parker.t3.voice-call"
IDLE_TIMEOUT_S = 120.0
PING_INTERVAL_S = 5.0
REQUEST_TIMEOUT_S = 10.0
MAX_WORKERS = 16
MAX_HEADER_BYTES = 16 * 1024
MAX_CALL_BODY_BYTES = 4 * 1024
MAX_SEND_BODY_BYTES = 256 * 1024
MAX_SDP_BYTES = 64 * 1024
MAX_PROMPT_CHARS = 16 * 1024
MAX_INITIAL_ITEMS = 128
MAX_INITIAL_BYTES = 24 * 1024
MAX_APPEND_CHARS = 16 * 1024
MAX_TOOL_RESULT_CHARS = 32 * 1024
STDERR_TAIL_BYTES = 4096
MAX_LOG_BYTES = 64 * 1024
REALTIME_MODEL = "gpt-live-1.1-codex"

ALLOWED_TOOLS = frozenset({"read_chat", "send_to_chat", "stop_chat"})
ALLOWED_ROLES = frozenset({"developer", "user", "assistant"})
FATAL_CODEX_ERRORS = frozenset({
    "unauthorized",
    "usageLimitExceeded",
    "modelNotFound",
    "badRequest",
    "invalidApiKey",
})

DISABLED_FEATURES = (
    "apps",
    "plugins",
    "hooks",
    "memories",
    "chronicle",
    "shell_tool",
    "unified_exec",
    "multi_agent",
    "multi_agent_v2",
    "image_generation",
    "shell_snapshot",
    "goals",
    "sleep_tool",
    "view_image",
    "browser_use",
    "browser_use_external",
    "browser_use_full_cdp_access",
    "computer_use",
    "tool_suggest",
    "remote_plugin",
    "plugin_sharing",
    "skill_mcp_dependency_install",
    "tool_call_mcp_elicitation",
    "in_app_local_automation",
    "guardian_approval",
    "request_permissions_tool",
    "default_mode_request_user_input",
    "send_message_to_user_async",
    "artifact",
    "context_management",
    "current_time_reminder",
    "standalone_web_search",
    "deferred_executor",
    "token_budget",
    "network_proxy",
)

TOOLS = [
    {
        "type": "function",
        "name": "read_chat",
        "description": (
            "Read this chat as it is now: its latest messages, the plan and steps of the "
            "current work, and whether it is working, waiting for the user, or done."
        ),
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "type": "function",
        "name": "send_to_chat",
        "description": (
            "Start work in this chat, with the user's request as its next message. The code "
            "and all the work are there. Pass on everything the user asked for, in their "
            "language. The chat does not hear this call, so include what a word like 'it' or "
            "'yes' refers to. Add nothing else."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {"message": {"type": "string"}},
            "required": ["message"],
            "additionalProperties": False,
        },
    },
    {
        "type": "function",
        "name": "stop_chat",
        "description": "Stop the active work in this chat. Only when the user asks to stop.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
]

BACKEND_INSTRUCTIONS = """You are the agent of one chat in T3 Code, a coding app. The user is talking to you out loud. The chat is where you work: it has the code, your earlier messages and everything you did. You reach it only through three tools: read_chat, send_to_chat and stop_chat.
- If the user asks for work, a change, a check, or anything that needs the code or a decision, call send_to_chat once, then say in a few words that you are on it. Do not wait for the result. It is reported to you later.
- If the user asks what happened, what was said, or how it is going, call read_chat and answer from it.
- If the user asks to stop or cancel the work, call stop_chat. If queued messages are held after stopping, mention that briefly.
- If something waits for an approval, an answer, a secret, or a link on screen, say so. Only the user can respond there.
- Speak as the one who does the work: "I fixed it", "I'm on it". Never mention tools, another agent, or passing anything on.
- Never claim something was done, started or stopped unless a tool or a report said so. Never guess.
- Answer in one or two short spoken sentences, in the user's language. No markdown, code, paths or links."""


def clean_utf8(text: str) -> str:
    """Replace lone UTF-16 surrogates so JSON/UTF-8 encoding never raises UnicodeEncodeError."""
    return text.encode("utf-8", "replace").decode("utf-8")


def sanitize_diag(message: str) -> str:
    """Redact credentials/headers/JSON secrets before writing any diagnostic line to helper.log."""
    s = clean_utf8(message)
    s = re.sub(r"(?i)\b([a-z][a-z0-9+.-]*://)[^/\s@]*:[^/\s@]+@", r"\1[redacted]@", s)
    s = re.sub(
        r"""(?i)(?<!\w)(\\"|["']?)(authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token)\1\s*[:=]\s*(?:\\"(?:\\.|[^"\\])*\\"|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[^\r\n]+)""",
        r"\2: [redacted]",
        s,
    )
    s = re.sub(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{6,}", r"\1 [redacted]", s)
    s = re.sub(
        r"""(?i)(?<!\w)(\\"|["']?)(?:[A-Za-z0-9_-]{0,40})?(?:api[_-]?key|secret(?:[_-]?key)?|token|password|passwd|pwd|credential)\1\s*[:=]\s*(?:\\"(?:\\.|[^"\\])*\\"|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\S+)""",
        "[redacted]",
        s,
    )
    s = re.sub(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b", "[redacted]", s)
    s = re.sub(r"\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{12,}|xox[baprs]-[A-Za-z0-9-]{8,}|AIza[A-Za-z0-9_-]{12,}|(?:AKIA|ASIA)[0-9A-Z]{16})\b", "[redacted]", s)
    return s


def log_diag(message: str) -> None:
    """Append a bounded, secret-free diagnostic line to helper.log."""
    try:
        ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
        line = f"{time.strftime('%Y-%m-%dT%H:%M:%S')} {sanitize_diag(message).strip()[:600]}\n".encode("utf-8")
        if LOG_PATH.exists() and LOG_PATH.stat().st_size > MAX_LOG_BYTES:
            existing = LOG_PATH.read_bytes()[-(MAX_LOG_BYTES // 2):]
            fd = os.open(str(LOG_PATH), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            try:
                os.write(fd, existing + line)
            finally:
                os.close(fd)
        else:
            fd = os.open(str(LOG_PATH), os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
            try:
                os.write(fd, line)
            finally:
                os.close(fd)
    except OSError:
        pass


def resolve_codex_binary() -> Path:
    tools = HOME / ".t3/tools/codex"
    active = json.loads((tools / "active.json").read_bytes())
    version = active.get("version")
    if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+(?:-[\w.-]+)?", version):
        raise ValueError("Invalid Codex version in active.json")
    binary = tools / version / "bin/codex"
    if not binary.is_file() or not os.access(binary, os.X_OK):
        raise FileNotFoundError(f"Missing Codex binary: {binary}")
    return binary


def list_enabled_mcps(codex: Path, folder: str, env: dict, cancel_check=None) -> list:
    """List enabled Codex MCP servers while isolating stdin (never inheriting launchd fd 0)."""
    proc = subprocess.Popen(
        [str(codex), "mcp", "list", "--json", "--disable", "plugins", "--disable", "apps"],
        cwd=folder,
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    chunks = []
    stdout_fd = proc.stdout.fileno()
    deadline = time.monotonic() + 5.0
    try:
        while True:
            if cancel_check is not None and cancel_check():
                raise RuntimeError("Client disconnected during startup")
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise subprocess.TimeoutExpired(proc.args, 5.0)
            ready, _, _ = select.select([stdout_fd], [], [], min(0.1, remaining))
            if stdout_fd in ready:
                chunk = os.read(stdout_fd, 65536)
                if not chunk:
                    break
                chunks.append(chunk)
            elif proc.poll() is not None:
                while True:
                    tail = os.read(stdout_fd, 65536)
                    if not tail:
                        break
                    chunks.append(tail)
                break
        rc = proc.wait(timeout=max(0.1, deadline - time.monotonic()))
        if rc != 0:
            raise subprocess.CalledProcessError(rc, proc.args)
    except Exception:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError, OSError):
            pass
        try:
            proc.wait(timeout=1.0)
        except subprocess.TimeoutExpired:
            pass
        raise
    finally:
        try:
            if proc.stdout:
                proc.stdout.close()
        except OSError:
            pass

    parsed = json.loads(b"".join(chunks).decode("utf-8"))
    if not isinstance(parsed, list):
        raise ValueError("Unexpected codex mcp list output")
    enabled = []
    for server in parsed:
        if not isinstance(server, dict):
            raise ValueError("Malformed MCP inventory entry")
        name = server.get("name")
        is_enabled = server.get("enabled")
        if not isinstance(name, str) or not name or len(name) > 256 or not isinstance(is_enabled, bool):
            raise ValueError("Malformed MCP server record")
        if is_enabled:
            enabled.append(name)
    return enabled


def build_codex_launch(folder: str, env: dict, binary: Path = None, cancel_check=None) -> tuple:
    """Return (argv, enabled_mcp_names) for a locked-down Codex app-server."""
    codex = binary or resolve_codex_binary()
    enabled_mcps = list_enabled_mcps(codex, folder, env, cancel_check=cancel_check)
    args = [str(codex), "app-server", "--stdio"]
    for feature in DISABLED_FEATURES:
        args.extend(["--disable", feature])
    # Disable simple-named MCPs at CLI startup AND pass all enabled MCPs (including dotted names)
    # in thread/start's config.mcp_servers dict so Codex never activates any user MCP server.
    for name in enabled_mcps:
        if re.fullmatch(r"[a-zA-Z0-9_-]+", name):
            args.extend(["-c", f"mcp_servers.{name}.enabled=false"])
    args.extend([
        "-c", "agents.enabled=false",
        "-c", "tools.experimental_request_user_input.enabled=false",
        "-c", "tools.update_plan.enabled=false",
        "-c", "project_doc_max_bytes=0",
        "-c", 'web_search="disabled"',
        "-c", "skills.include_instructions=false",
        "-c", "cloud.skills.enabled=false",
        "-c", "daybreak=false",
        "-c", 'history.persistence="none"',
        "-c", "notify=[]",
        "-c", "analytics.enabled=false",
        "-c", 'otel.exporter="none"',
        "-c", 'otel.trace_exporter="none"',
        "-c", 'otel.metrics_exporter="none"',
        "-c", "otel.log_user_prompt=false",
        "-c", "otel.log_agent_responses=false",
        "-c", 'developer_instructions=""',
        "-c", "include_permissions_instructions=false",
        "-c", "include_apps_instructions=false",
        "-c", "include_collaboration_mode_instructions=false",
        "-c", 'experimental_realtime_ws_backend_prompt=""',
        "-c", 'experimental_realtime_start_instructions=""',
        "-c", 'realtime.type="conversational"',
    ])
    return args, enabled_mcps


def build_codex_command(folder: str, env: dict, binary: Path = None) -> list:
    cmd, _ = build_codex_launch(folder, env, binary=binary)
    return cmd


def codex_env(isolated_home: str = None) -> dict:
    return {
        "HOME": str(HOME),
        "PATH": "/usr/bin:/bin",
        "CODEX_HOME": isolated_home or str(HOME / ".codex"),
        "LANG": "en_US.UTF-8",
        "BROWSER": "/usr/bin/false",
    }


def prepare_isolated_codex_home(tempdir: str) -> str:
    """Always create a clean ephemeral CODEX_HOME (linking only auth.json when present) so global AGENTS.md/config.toml never leak."""
    iso = Path(tempdir) / "codex-home"
    iso.mkdir(mode=0o700, parents=True, exist_ok=True)
    src_auth = HOME / ".codex/auth.json"
    if src_auth.exists():
        os.symlink(str(src_auth), str(iso / "auth.json"))
    return str(iso)


def parse_http_request(conn: socket.socket, expected_host: str):
    """Read and strictly validate one HTTP/1.1 request with a hard wall-clock deadline."""
    deadline = time.monotonic() + REQUEST_TIMEOUT_S

    def recv_bounded(limit: int) -> bytes:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise socket.timeout("Request timed out")
        conn.settimeout(remaining)
        return conn.recv(limit)

    buf = bytearray()
    header_end = -1
    try:
        while header_end < 0:
            if len(buf) >= MAX_HEADER_BYTES:
                return None, 431, "Headers too large"
            chunk = recv_bounded(4096)
            if not chunk:
                return None, 400, "Empty request"
            buf.extend(chunk)
            header_end = buf.find(b"\r\n\r\n")
    except socket.timeout:
        return None, 408, "Request timed out"

    head_bytes = bytes(buf[:header_end])
    rest = bytes(buf[header_end + 4:])
    try:
        lines = head_bytes.decode("iso-8859-1").split("\r\n")
    except UnicodeDecodeError:
        return None, 400, "Bad header encoding"
    if not lines or len(lines[0].split(" ")) != 3:
        return None, 400, "Malformed request line"
    method, target, version = lines[0].split(" ")
    if version not in ("HTTP/1.1", "HTTP/1.0"):
        return None, 400, "Unsupported HTTP version"

    headers = {}
    for line in lines[1:]:
        if ":" not in line:
            return None, 400, "Malformed header"
        k, v = line.split(":", 1)
        key = k.strip().lower()
        val = v.strip()
        if key in headers:
            if key in ("host", "origin", "content-length", "transfer-encoding"):
                return None, 400, f"Duplicate {key} header"
            headers[key] = headers[key] + ", " + val
        else:
            headers[key] = val

    if "transfer-encoding" in headers:
        return None, 400, "Transfer-Encoding not accepted"
    if headers.get("host") != expected_host:
        return None, 403, "Invalid Host"
    if headers.get("origin") != ORIGIN:
        return None, 403, "Invalid Origin"
    if method != "POST":
        return None, 405, "Method not allowed"
    if target not in ("/call", "/send"):
        return None, 404, "Not found"

    max_body = MAX_CALL_BODY_BYTES if target == "/call" else MAX_SEND_BODY_BYTES
    raw_len = headers.get("content-length", "0")
    if not (raw_len.isascii() and raw_len.isdigit()):
        return None, 400, "Invalid Content-Length"
    content_length = int(raw_len)
    if content_length > max_body:
        return None, 413, "Payload too large"

    body = bytearray(rest)
    try:
        while len(body) < content_length:
            chunk = recv_bounded(min(16384, content_length - len(body)))
            if not chunk:
                return None, 400, "Truncated body"
            body.extend(chunk)
    except socket.timeout:
        return None, 408, "Request timed out"
    if len(body) > content_length:
        body = body[:content_length]

    return {"method": method, "path": target, "headers": headers, "body": bytes(body)}, 200, ""


def send_json_response(conn: socket.socket, status: int, payload: dict) -> None:
    reasons = {
        200: "OK",
        400: "Bad Request",
        403: "Forbidden",
        404: "Not Found",
        405: "Method Not Allowed",
        408: "Request Timeout",
        409: "Conflict",
        413: "Payload Too Large",
        431: "Request Header Fields Too Large",
        500: "Internal Server Error",
        503: "Service Unavailable",
    }
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8", "replace")
    head = (
        f"HTTP/1.1 {status} {reasons.get(status, 'Error')}\r\n"
        f"Access-Control-Allow-Origin: {ORIGIN}\r\n"
        f"Vary: Origin\r\n"
        f"Cache-Control: no-store\r\n"
        f"X-Content-Type-Options: nosniff\r\n"
        f"Content-Type: application/json; charset=utf-8\r\n"
        f"Content-Length: {len(body)}\r\n"
        f"Connection: close\r\n\r\n"
    ).encode("ascii")
    try:
        conn.sendall(head + body)
    except OSError:
        pass


def send_chunk(conn: socket.socket, payload: dict) -> bool:
    line = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8", "replace")
    frame = f"{len(line):x}\r\n".encode("ascii") + line + b"\r\n"
    try:
        conn.sendall(frame)
        return True
    except OSError:
        return False


def validate_initial_items(raw) -> list:
    if raw is None:
        return []
    if not isinstance(raw, list) or len(raw) > MAX_INITIAL_ITEMS:
        raise ValueError("Invalid initialItems")
    items = []
    total_bytes = 0
    for entry in raw:
        if not isinstance(entry, dict):
            raise ValueError("Invalid initialItem entry")
        role = entry.get("role")
        text = entry.get("text")
        if role not in ALLOWED_ROLES or not isinstance(text, str):
            raise ValueError("Invalid initialItem role or text")
        safe_text = clean_utf8(text)
        b = len(safe_text.encode("utf-8"))
        if total_bytes + b > MAX_INITIAL_BYTES:
            break
        total_bytes += b
        items.append({"role": role, "text": safe_text})
    return items


def _extract_codex_error_kind(info) -> str:
    if isinstance(info, str):
        return info
    if isinstance(info, dict) and len(info) == 1:
        return str(next(iter(info.keys())))
    return ""


class VoiceCallSession:
    """Owns one ephemeral locked-down Codex app-server process for one live call."""

    def __init__(self, call_id: str, token: str, command_builder=None, lock_path: Path = LOCK_PATH):
        self.call_id = call_id
        self.token = token
        self.command_builder = command_builder
        self.lock_path = lock_path
        self.lock_fd = None
        self.tempdir = None
        self.proc = None
        self.thread_id = None
        self.voice_name = None
        self.realtime_started = False
        self._client_conn = None
        self.closed = threading.Event()
        self.teardown_done = threading.Event()
        self._wake_r, self._wake_w = os.pipe()
        os.set_blocking(self._wake_r, False)
        os.set_blocking(self._wake_w, False)
        self._stdin_lock = threading.Lock()
        self._state_lock = threading.Lock()
        self._next_rpc_id = 10
        self._pending_tools = {}  # callKey -> codex json-rpc id
        self._pending_rpcs = {}   # rpc_id -> method name
        # Realtime emits handoff_request just before starting the backing turn.
        # Associate tools by their own turnId, never by the most recent handoff.
        self._pending_handoffs = set()
        self._turn_handoffs = {}
        self._stdout_buf = bytearray()
        self._stderr_tail = collections.deque(maxlen=64)
        self._stderr_bytes = 0
        self._stderr_thread = None

    def acquire_call_lock(self) -> None:
        self.lock_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd = os.open(str(self.lock_path), os.O_CREAT | os.O_RDWR, 0o600)
        for attempt in range(4):
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.lock_fd = fd
                return
            except BlockingIOError:
                if attempt < 3:
                    time.sleep(0.02)
        os.close(fd)
        raise RuntimeError("A voice call is already active.")

    def client_disconnected(self) -> bool:
        conn = self._client_conn
        if conn is None:
            return False
        try:
            fd = conn.fileno()
            if fd < 0:
                return True
            ready, _, _ = select.select([fd], [], [], 0)
            if not ready:
                return False
            peek = conn.recv(1, socket.MSG_PEEK)
            return not peek
        except (OSError, ValueError):
            return True

    def _pump_stderr(self, stream) -> None:
        try:
            fd = stream.fileno()
            while True:
                chunk = os.read(fd, 2048)
                if not chunk:
                    break
                text = chunk.decode("utf-8", "replace")
                self._stderr_tail.append(text)
                self._stderr_bytes += len(text)
                while self._stderr_bytes > STDERR_TAIL_BYTES and len(self._stderr_tail) > 1:
                    dropped = self._stderr_tail.popleft()
                    self._stderr_bytes -= len(dropped)
        except (OSError, ValueError):
            pass

    def _stderr_summary(self) -> str:
        raw = "".join(self._stderr_tail).strip()
        if not raw:
            return ""
        lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]
        return " | ".join(lines[-3:])[:400]

    def start(self, conn: socket.socket = None) -> None:
        self._client_conn = conn
        self.acquire_call_lock()
        cancel_check = lambda: self.closed.is_set() or self.client_disconnected()
        if cancel_check():
            raise RuntimeError("Client disconnected during startup")
        self.tempdir = tempfile.TemporaryDirectory(prefix="t3-voice-call-")
        iso_home = prepare_isolated_codex_home(self.tempdir.name)
        env = codex_env(iso_home)
        disabled_mcps = []
        if self.command_builder is not None:
            cmd = self.command_builder(self.tempdir.name, env)
        else:
            cmd, disabled_mcps = build_codex_launch(self.tempdir.name, env, cancel_check=cancel_check)
        if cancel_check():
            raise RuntimeError("Client disconnected during startup")
        self.proc = subprocess.Popen(
            cmd,
            cwd=self.tempdir.name,
            env=env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            bufsize=0,
            start_new_session=True,
        )
        self._stderr_thread = threading.Thread(target=self._pump_stderr, args=(self.proc.stderr,), daemon=True)
        self._stderr_thread.start()

        init_res = self._call_sync(
            1,
            "initialize",
            {
                "clientInfo": {"name": "t3code_voice", "title": "T3 Code voice", "version": "1"},
                "capabilities": {"experimentalApi": True, "requestAttestation": False},
            },
            timeout=12.0,
        )
        if "error" in init_res:
            raise RuntimeError(init_res["error"].get("message") or "Codex initialize failed")
        self._write_rpc({"method": "initialized"})

        # Read available ChatGPT voices (best-effort if RPC unsupported, but never swallow crashes/disconnects).
        try:
            vs_res = self._call_sync(2, "account/voiceSettings/read", {}, timeout=5.0)
            result = vs_res.get("result") or {}
            selected = result.get("selected")
            raw_voices = result.get("voices") or []
            if isinstance(selected, str) and selected:
                match = next(
                    (v.get("name") for v in raw_voices if isinstance(v, dict) and v.get("voice") == selected),
                    None,
                )
                self.voice_name = str(match or selected)
        except Exception as exc:
            if (
                "disconnected" in str(exc).lower()
                or "exited" in str(exc).lower()
                or "stopped" in str(exc).lower()
                or self.closed.is_set()
                or (self.proc is not None and self.proc.poll() is not None)
            ):
                raise
            self.voice_name = None

        thread_config = {
            "model_reasoning_effort": "low",
            "web_search": "disabled",
        }
        if disabled_mcps:
            thread_config["mcp_servers"] = {name: {"enabled": False} for name in disabled_mcps}

        started = self._call_sync(
            3,
            "thread/start",
            {
                "ephemeral": True,
                "environments": [],
                "modelProvider": "openai",
                "sandbox": "read-only",
                "approvalPolicy": "never",
                "approvalsReviewer": "user",
                "cwd": self.tempdir.name,
                "baseInstructions": BACKEND_INSTRUCTIONS,
                "developerInstructions": "",
                "dynamicTools": TOOLS,
                "config": thread_config,
            },
            timeout=12.0,
        )
        if "error" in started:
            raise RuntimeError(started["error"].get("message") or "Codex thread/start failed")
        result = started.get("result") or {}
        if result.get("instructionSources") != []:
            raise RuntimeError("Codex loaded unexpected instruction files during voice call")
        thread = result.get("thread") or {}
        tid = thread.get("id")
        if not isinstance(tid, str) or not tid:
            raise RuntimeError("Codex returned invalid thread id")
        self.thread_id = tid

    def _write_rpc(self, msg: dict, write_timeout: float = None) -> None:
        raw = (json.dumps(msg, ensure_ascii=False) + "\n").encode("utf-8", "replace")
        if write_timeout is not None:
            acquired = self._stdin_lock.acquire(timeout=write_timeout)
            if not acquired:
                raise RuntimeError("Codex stdin busy")
        else:
            self._stdin_lock.acquire()
        try:
            if (write_timeout is None and self.closed.is_set()) or not self.proc or not self.proc.stdin:
                raise RuntimeError("Call closed")
            fd = self.proc.stdin.fileno()
            if write_timeout is not None:
                # Non-blocking bounded write so a wedged Codex process never hangs shutdown.
                was_blocking = os.get_blocking(fd)
                os.set_blocking(fd, False)
                try:
                    view = memoryview(raw)
                    deadline = time.monotonic() + write_timeout
                    while view:
                        rem = deadline - time.monotonic()
                        if rem <= 0:
                            raise TimeoutError("Codex stdin write timed out")
                        _, writable, _ = select.select([], [fd], [], rem)
                        if not writable:
                            raise TimeoutError("Codex stdin write timed out")
                        written = os.write(fd, view)
                        if written <= 0:
                            raise OSError("Codex stdin closed")
                        view = view[written:]
                finally:
                    try:
                        os.set_blocking(fd, was_blocking)
                    except OSError:
                        pass
            else:
                self.proc.stdin.write(raw)
                self.proc.stdin.flush()
        finally:
            self._stdin_lock.release()

    def _pop_stdout_line(self):
        idx = self._stdout_buf.find(b"\n")
        if idx < 0:
            return None
        line = bytes(self._stdout_buf[:idx + 1])
        del self._stdout_buf[:idx + 1]
        return line

    def _read_stdout_chunk(self) -> bool:
        chunk = os.read(self.proc.stdout.fileno(), 65536)
        if not chunk:
            return False
        self._stdout_buf.extend(chunk)
        return True

    def _call_sync(self, rpc_id: int, method: str, params: dict, timeout: float) -> dict:
        self._write_rpc({"id": rpc_id, "method": method, "params": params})
        deadline = time.monotonic() + timeout
        stdout_fd = self.proc.stdout.fileno()
        conn = self._client_conn
        while time.monotonic() < deadline:
            if self.closed.is_set() or self.client_disconnected():
                self.request_stop()
                raise RuntimeError("Client disconnected during startup")
            line = self._pop_stdout_line()
            if line is None:
                remaining = max(0.05, deadline - time.monotonic())
                watch = [stdout_fd]
                wake_fd = self._wake_r
                if wake_fd is not None:
                    watch.append(wake_fd)
                conn_fd = None
                if conn is not None:
                    try:
                        fd = conn.fileno()
                        if fd >= 0:
                            conn_fd = fd
                            watch.append(fd)
                    except OSError:
                        self.request_stop()
                        raise RuntimeError("Client disconnected during startup")
                ready, _, _ = select.select(watch, [], [], min(0.25, remaining))
                if wake_fd is not None and wake_fd in ready:
                    raise RuntimeError("Call stopped during startup")
                if conn_fd is not None and conn_fd in ready:
                    if self.client_disconnected():
                        self.request_stop()
                        raise RuntimeError("Client disconnected during startup")
                    try:
                        conn.recv(4096)
                    except OSError:
                        self.request_stop()
                        raise RuntimeError("Client disconnected during startup")
                if stdout_fd not in ready:
                    if self.proc.poll() is not None:
                        raise RuntimeError("Codex exited during startup")
                    continue
                if not self._read_stdout_chunk():
                    raise RuntimeError("Codex stopped unexpectedly")
                continue
            try:
                ev = json.loads(line)
            except (UnicodeDecodeError, ValueError):
                continue
            if not isinstance(ev, dict):
                continue
            if "id" in ev and "method" in ev:
                # Reject any unexpected server-initiated RPC during startup.
                self._write_rpc({
                    "id": ev["id"],
                    "error": {"code": -32601, "message": "Not available in a voice call."},
                })
                continue
            if ev.get("id") == rpc_id:
                return ev
        raise TimeoutError(f"Codex timed out on {method}")

    def handle_action(self, payload: dict) -> tuple:
        action = payload.get("action")
        if action == "stop":
            self.request_stop()
            return 200, {"ok": True}

        if action == "realtime_start":
            sdp = payload.get("sdp")
            prompt = payload.get("prompt")
            if not isinstance(sdp, str) or not sdp.startswith("v=0") or len(clean_utf8(sdp).encode("utf-8")) > MAX_SDP_BYTES:
                return 400, {"error": "Invalid SDP offer"}
            if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > MAX_PROMPT_CHARS:
                return 400, {"error": "Invalid voice prompt"}
            try:
                initial_items = validate_initial_items(payload.get("initialItems"))
            except ValueError as exc:
                return 400, {"error": str(exc)}
            with self._state_lock:
                if self.closed.is_set():
                    return 409, {"error": "Call closed"}
                if self.realtime_started:
                    return 409, {"error": "Realtime session already started"}
                self.realtime_started = True
                rpc_id = self._next_rpc_id
                self._next_rpc_id += 1
                self._pending_rpcs[rpc_id] = "thread/realtime/start"
            self._write_rpc({
                "id": rpc_id,
                "method": "thread/realtime/start",
                "params": {
                    "threadId": self.thread_id,
                    "outputModality": "audio",
                    "version": "v3",
                    "model": REALTIME_MODEL,
                    "delegationAckFiller": False,
                    "includeStartupContext": False,
                    "prompt": clean_utf8(prompt),
                    "transport": {"type": "webrtc", "sdp": clean_utf8(sdp)},
                    "initialItems": initial_items,
                },
            })
            return 200, {"ok": True}

        if action == "append_text":
            text = payload.get("text")
            if not isinstance(text, str) or not text.strip() or len(text) > MAX_APPEND_CHARS:
                return 400, {"error": "Invalid append_text payload"}
            with self._state_lock:
                if self.closed.is_set() or not self.realtime_started:
                    return 409, {"error": "Realtime session not active"}
                rpc_id = self._next_rpc_id
                self._next_rpc_id += 1
                self._pending_rpcs[rpc_id] = "thread/realtime/appendText"
            self._write_rpc({
                "id": rpc_id,
                "method": "thread/realtime/appendText",
                "params": {
                    "threadId": self.thread_id,
                    "role": "developer",
                    "text": clean_utf8(text),
                },
            })
            return 200, {"ok": True}

        if action == "tool_result":
            call_key = payload.get("callKey")
            success = payload.get("success")
            text = payload.get("text")
            if (
                not isinstance(call_key, str)
                or not isinstance(success, bool)
                or not isinstance(text, str)
                or len(text) > MAX_TOOL_RESULT_CHARS
            ):
                return 400, {"error": "Invalid tool_result payload"}
            with self._state_lock:
                if self.closed.is_set():
                    return 409, {"error": "Call closed"}
                rpc_id = self._pending_tools.pop(call_key, None)
            if rpc_id is None:
                return 409, {"error": "Unknown or already answered tool call"}
            self._write_rpc({
                "id": rpc_id,
                "result": {
                    "success": success,
                    "contentItems": [{"type": "inputText", "text": clean_utf8(text)}],
                },
            })
            return 200, {"ok": True}

        return 400, {"error": "Unsupported action"}

    def request_stop(self) -> None:
        # Mark closed and wake the event loop FIRST so a wedged Codex stdin pipe can never
        # block shutdown, process termination, lock release, or redial.
        already_closed = self.closed.is_set()
        self.closed.set()
        with self._state_lock:
            was_started = self.realtime_started
            w = self._wake_w
            if w is not None:
                try:
                    os.write(w, b"x")
                except OSError:
                    pass
        if not already_closed and was_started and self.thread_id:
            try:
                self._write_rpc(
                    {
                        "id": 999999,
                        "method": "thread/realtime/stop",
                        "params": {"threadId": self.thread_id},
                    },
                    write_timeout=0.15,
                )
            except Exception:
                pass

    def stream_events(self, conn: socket.socket) -> None:
        head = (
            f"HTTP/1.1 200 OK\r\n"
            f"Access-Control-Allow-Origin: {ORIGIN}\r\n"
            f"Vary: Origin\r\n"
            f"Cache-Control: no-store\r\n"
            f"X-Content-Type-Options: nosniff\r\n"
            f"Content-Type: application/x-ndjson; charset=utf-8\r\n"
            f"Transfer-Encoding: chunked\r\n"
            f"Connection: close\r\n\r\n"
        ).encode("ascii")
        conn.settimeout(5.0)
        conn.sendall(head)

        if not send_chunk(conn, {
            "type": "ready",
            "callId": self.call_id,
            "token": self.token,
            "voice": self.voice_name,
        }):
            return

        stdout_fd = self.proc.stdout.fileno()
        conn_fd = conn.fileno()
        wake_fd = self._wake_r
        last_sent = [time.monotonic()]

        def emit_chunk(payload: dict) -> bool:
            if send_chunk(conn, payload):
                last_sent[0] = time.monotonic()
                return True
            return False

        while not self.closed.is_set():
            # Drain any already-buffered lines before waiting on select().
            drained = False
            while not self.closed.is_set():
                line = self._pop_stdout_line()
                if line is None:
                    break
                drained = True
                try:
                    ev = json.loads(line)
                except (UnicodeDecodeError, ValueError):
                    continue
                if not isinstance(ev, dict):
                    continue
                if not self._forward_codex_event(emit_chunk, ev):
                    self.closed.set()
                    break
                # Keep fixed-schedule pings alive even while Codex emits chatty un-forwarded events.
                if time.monotonic() - last_sent[0] >= PING_INTERVAL_S:
                    if not emit_chunk({"type": "ping"}):
                        self.closed.set()
                        break
            if self.closed.is_set():
                break

            try:
                watch = [stdout_fd, conn_fd] + ([wake_fd] if wake_fd is not None else [])
                readable, _, _ = select.select(watch, [], [], 0.5)
            except (OSError, ValueError):
                break

            if wake_fd is not None and wake_fd in readable:
                break

            if conn_fd in readable:
                try:
                    peek = conn.recv(1, socket.MSG_PEEK)
                except OSError:
                    peek = b""
                if not peek:
                    # Client closed/aborted the stream; tear down immediately.
                    break
                try:
                    conn.recv(4096)
                except OSError:
                    break

            if stdout_fd in readable:
                if not self._read_stdout_chunk():
                    emit_chunk({"type": "closed", "reason": "codex_exited"})
                    break
            elif not drained and self.proc.poll() is not None:
                emit_chunk({"type": "closed", "reason": "codex_exited"})
                break

            if time.monotonic() - last_sent[0] >= PING_INTERVAL_S:
                if not emit_chunk({"type": "ping"}):
                    break

        try:
            conn.sendall(b"0\r\n\r\n")
        except OSError:
            pass

    def _forward_codex_event(self, emit_chunk, ev: dict) -> bool:
        method = ev.get("method")
        params = ev.get("params") or {}
        if not isinstance(params, dict):
            params = {}
        rpc_id = ev.get("id")

        if method is None:
            if rpc_id is not None:
                with self._state_lock:
                    origin_method = self._pending_rpcs.pop(rpc_id, None)
                if origin_method and "error" in ev:
                    msg = (ev.get("error") or {}).get("message") or f"{origin_method} failed"
                    if origin_method == "thread/realtime/start":
                        emit_chunk({"type": "error", "message": str(msg)})
                        return False
                    emit_chunk({"type": "warning", "source": "rpc", "message": str(msg)})
            return True

        # Reject events targeting an unrelated thread id if present.
        ev_thread_id = params.get("threadId")
        if self.thread_id and isinstance(ev_thread_id, str) and ev_thread_id and ev_thread_id != self.thread_id:
            if rpc_id is not None:
                try:
                    self._write_rpc({
                        "id": rpc_id,
                        "error": {"code": -32601, "message": "Wrong thread in voice call."},
                    })
                except Exception:
                    pass
            return True

        if rpc_id is None and method == "thread/realtime/itemAdded":
            item = params.get("item")
            if isinstance(item, dict) and item.get("type") == "handoff_request":
                # Codex labels the WebRTC delegation item id as handoff_id
                # on some versions. Prefer the explicit item id when present.
                handoff = item.get("item_id") or item.get("handoff_id")
                if isinstance(handoff, str) and handoff:
                    self._pending_handoffs.add(handoff)
            return True
        if rpc_id is None and method == "turn/started":
            turn = params.get("turn")
            turn_id = turn.get("id") if isinstance(turn, dict) else None
            # Coalesced or overlapping requests have no unique origin. Don't guess.
            if isinstance(turn_id, str) and turn_id and len(self._pending_handoffs) == 1:
                self._turn_handoffs.setdefault(turn_id, next(iter(self._pending_handoffs)))
            self._pending_handoffs.clear()
            return True

        if method == "item/tool/call" and rpc_id is not None:
            tool = params.get("tool")
            if tool not in ALLOWED_TOOLS:
                try:
                    self._write_rpc({
                        "id": rpc_id,
                        "error": {"code": -32601, "message": "Tool not permitted in a voice call."},
                    })
                except Exception:
                    pass
                return True
            call_key = secrets.token_hex(12)
            with self._state_lock:
                self._pending_tools[call_key] = rpc_id
            turn_id = params.get("turnId")
            handoff = self._turn_handoffs.get(turn_id) if isinstance(turn_id, str) else None
            return emit_chunk({
                "type": "tool_call",
                **({"delegationId": handoff} if handoff and tool == "send_to_chat" else {}),
                "callKey": call_key,
                "tool": tool,
                "arguments": params.get("arguments") if isinstance(params.get("arguments"), dict) else {},
            })

        if rpc_id is not None:
            # Reject any other server-initiated Codex RPC.
            try:
                self._write_rpc({
                    "id": rpc_id,
                    "error": {"code": -32601, "message": "Not available in a voice call."},
                })
            except Exception:
                pass
            return True

        if method == "thread/realtime/started":
            return emit_chunk({"type": "started"})
        if method == "thread/realtime/sdp" and isinstance(params.get("sdp"), str):
            return emit_chunk({"type": "sdp", "sdp": params["sdp"]})
        if method == "thread/realtime/transcript/delta":
            role = "user" if params.get("role") == "user" else "assistant"
            delta = params.get("delta")
            if isinstance(delta, str):
                return emit_chunk({"type": "transcript_delta", "role": role, "delta": delta})
        if method == "thread/realtime/transcript/done":
            role = "user" if params.get("role") == "user" else "assistant"
            text = params.get("text")
            if isinstance(text, str):
                return emit_chunk({"type": "transcript_done", "role": role, "text": text})
        if method == "thread/realtime/error":
            emit_chunk({"type": "error", "message": str(params.get("message") or "Realtime error")})
            return False
        if method == "thread/realtime/closed":
            emit_chunk({"type": "closed", "reason": params.get("reason")})
            return False
        if method == "thread/closed":
            emit_chunk({"type": "closed", "reason": "thread_closed"})
            return False
        if method == "error":
            if params.get("willRetry") is False:
                err = params.get("error") or {}
                msg = str(err.get("message") or "Codex backing turn failed")
                kind = _extract_codex_error_kind(err.get("codexErrorInfo"))
                if kind in FATAL_CODEX_ERRORS:
                    emit_chunk({"type": "error", "message": msg})
                    return False
                return emit_chunk({"type": "warning", "message": msg})
            return True
        if method == "turn/completed":
            turn = params.get("turn") or {}
            if isinstance(turn, dict) and turn.get("status") == "failed":
                err = turn.get("error") or {}
                msg = str(err.get("message") or "Voice backing turn failed")
                return emit_chunk({"type": "warning", "message": msg})
            return True
        return True

    def teardown(self) -> None:
        self.request_stop()
        proc = self.proc
        if proc is not None:
            try:
                if self._stdin_lock.acquire(timeout=0.15):
                    try:
                        if proc.stdin:
                            proc.stdin.close()
                    finally:
                        self._stdin_lock.release()
                elif proc.stdin:
                    proc.stdin.close()
            except OSError:
                pass
            if self.realtime_started:
                try:
                    proc.wait(timeout=0.5)
                except subprocess.TimeoutExpired:
                    pass
            # Always signal the entire process group so no descendant survives even if leader exited.
            if proc.poll() is None:
                try:
                    os.killpg(proc.pid, signal.SIGTERM)
                except (ProcessLookupError, PermissionError, OSError):
                    pass
                try:
                    proc.wait(timeout=1.0)
                except subprocess.TimeoutExpired:
                    try:
                        os.killpg(proc.pid, signal.SIGKILL)
                    except (ProcessLookupError, PermissionError, OSError):
                        pass
                    try:
                        proc.wait(timeout=1.0)
                    except subprocess.TimeoutExpired:
                        pass
            else:
                try:
                    os.killpg(proc.pid, signal.SIGTERM)
                except (ProcessLookupError, PermissionError, OSError):
                    pass
            rc = proc.poll()
            try:
                if proc.stdout:
                    proc.stdout.close()
            except OSError:
                pass
            try:
                if proc.stderr:
                    proc.stderr.close()
            except OSError:
                pass
            if self._stderr_thread is not None:
                self._stderr_thread.join(timeout=0.2)
                self._stderr_thread = None
            stderr_summary = self._stderr_summary()
            if rc not in (None, 0, -signal.SIGTERM, -signal.SIGKILL) and stderr_summary:
                log_diag(f"codex exit={rc}: {stderr_summary}")
            self.proc = None
        if self.tempdir is not None:
            try:
                self.tempdir.cleanup()
            except OSError:
                pass
            self.tempdir = None
        if self.lock_fd is not None:
            try:
                fcntl.flock(self.lock_fd, fcntl.LOCK_UN)
            except OSError:
                pass
            try:
                os.close(self.lock_fd)
            except OSError:
                pass
            self.lock_fd = None
        with self._state_lock:
            for attr in ("_wake_r", "_wake_w"):
                fd = getattr(self, attr, None)
                if fd is not None:
                    setattr(self, attr, None)
                    try:
                        os.close(fd)
                    except OSError:
                        pass


class VoiceCallServer:
    """Multi-threaded loopback HTTP/1.1 server enforcing one active call and clean idle exit."""

    def __init__(self, expected_host: str, command_builder=None, lock_path: Path = LOCK_PATH, idle_timeout: float = IDLE_TIMEOUT_S):
        self.expected_host = expected_host
        self.command_builder = command_builder
        self.lock_path = lock_path
        self.idle_timeout = idle_timeout
        self._lock = threading.Lock()
        self._active_call = None
        self._active_requests = 0
        self._last_activity = time.monotonic()
        self._stop_event = threading.Event()

    def stop(self) -> None:
        self._stop_event.set()
        with self._lock:
            call = self._active_call
        if call is not None:
            call.request_stop()

    def handle_connection(self, conn: socket.socket) -> None:
        try:
            with conn:
                req, status, err = parse_http_request(conn, self.expected_host)
                if req is None:
                    send_json_response(conn, status, {"error": err})
                    return
                if req["path"] == "/call":
                    self._handle_call(conn)
                else:
                    self._handle_send(conn, req["body"])
        except Exception as exc:
            log_diag(f"connection error: {type(exc).__name__}: {exc}")
        finally:
            with self._lock:
                self._active_requests = max(0, self._active_requests - 1)
                self._last_activity = time.monotonic()

    def _handle_call(self, conn: socket.socket) -> None:
        call_id = secrets.token_hex(12)
        token = secrets.token_hex(24)
        session = VoiceCallSession(
            call_id,
            token,
            command_builder=self.command_builder,
            lock_path=self.lock_path,
        )
        while True:
            stop_existing = None
            with self._lock:
                existing = self._active_call
                if existing is None:
                    self._active_call = session
                    break
                if existing.client_disconnected():
                    stop_existing = existing
                elif not existing.closed.is_set():
                    session.teardown()
                    send_json_response(conn, 409, {"error": "A voice call is already active."})
                    return
            if stop_existing is not None:
                stop_existing.request_stop()
            # Wait briefly for an already-stopping/disconnected call to finish teardown.
            if not existing.teardown_done.wait(timeout=3.0):
                session.teardown()
                send_json_response(conn, 409, {"error": "Previous voice call is still closing."})
                return
        try:
            try:
                session.start(conn)
            except Exception as exc:
                detail = str(exc)
                stderr_hint = session._stderr_summary()
                if stderr_hint and "disconnected" not in detail.lower():
                    log_diag(f"startup failed ({detail}): {stderr_hint}")
                code = 409 if "already active" in detail.lower() else 503
                send_json_response(conn, code, {"error": detail})
                return
            session.stream_events(conn)
        finally:
            session.teardown()
            with self._lock:
                if self._active_call is session:
                    self._active_call = None
                self._last_activity = time.monotonic()
            session.teardown_done.set()

    def _handle_send(self, conn: socket.socket, body: bytes) -> None:
        try:
            payload = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            send_json_response(conn, 400, {"error": "Invalid JSON body"})
            return
        if not isinstance(payload, dict):
            send_json_response(conn, 400, {"error": "Expected JSON object"})
            return
        call_id = payload.get("callId")
        token = payload.get("token")
        if (
            not isinstance(call_id, str)
            or not isinstance(token, str)
            or not call_id
            or not token
            or not call_id.isascii()
            or not token.isascii()
        ):
            send_json_response(conn, 403, {"error": "Missing or invalid call credentials"})
            return
        with self._lock:
            session = self._active_call
        if session is None or not hmac.compare_digest(session.call_id.encode("ascii"), call_id.encode("ascii")):
            send_json_response(conn, 404, {"error": "No matching active call"})
            return
        if not hmac.compare_digest(session.token.encode("ascii"), token.encode("ascii")):
            send_json_response(conn, 403, {"error": "Invalid call token"})
            return
        try:
            status, result = session.handle_action(payload)
        except Exception as exc:
            status, result = 500, {"error": str(exc)}
        send_json_response(conn, status, result)

    def serve(self, listener: socket.socket) -> None:
        listener.setblocking(False)
        workers = []
        try:
            while not self._stop_event.is_set():
                try:
                    ready, _, _ = select.select([listener], [], [], 1.0)
                except (OSError, ValueError):
                    break
                if ready:
                    try:
                        conn, _ = listener.accept()
                    except OSError:
                        continue
                    with self._lock:
                        if self._active_requests >= MAX_WORKERS:
                            overloaded = True
                        else:
                            overloaded = False
                            self._active_requests += 1
                            self._last_activity = time.monotonic()
                    if overloaded:
                        try:
                            with conn:
                                conn.settimeout(1.0)
                                send_json_response(conn, 503, {"error": "Too many concurrent requests"})
                        except OSError:
                            pass
                        continue
                    t = threading.Thread(target=self.handle_connection, args=(conn,), daemon=True)
                    try:
                        t.start()
                    except RuntimeError:
                        with self._lock:
                            self._active_requests = max(0, self._active_requests - 1)
                        try:
                            conn.close()
                        except OSError:
                            pass
                        continue
                    workers.append(t)
                    workers = [w for w in workers if w.is_alive()]
                with self._lock:
                    idle = (
                        self._active_call is None
                        and self._active_requests == 0
                        and (time.monotonic() - self._last_activity) >= self.idle_timeout
                    )
                if idle:
                    break
        finally:
            self.stop()
            for w in workers:
                w.join(timeout=3.0)


def install() -> None:
    resolve_codex_binary()
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    agent = HOME / "Library/LaunchAgents" / (LABEL + ".plist")
    spec = {
        "Label": LABEL,
        "ProgramArguments": ["/usr/bin/python3", "-IB", str(Path(__file__).resolve())],
        "inetdCompatibility": {"Wait": True},
        "ThrottleInterval": 1,
        "Sockets": {
            "Listener": {
                "SockNodeName": "127.0.0.1",
                "SockServiceName": str(PORT),
                "SockType": "stream",
                "SockFamily": "IPv4",
            }
        },
    }
    previous = plistlib.loads(agent.read_bytes()) if agent.exists() else None
    domain = f"gui/{os.getuid()}"
    loaded = subprocess.call(
        ["launchctl", "print", f"{domain}/{LABEL}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    ) == 0
    if previous != spec:
        agent.parent.mkdir(parents=True, exist_ok=True)
        temp = agent.with_suffix(f".plist.{os.getpid()}")
        with temp.open("xb") as out:
            plistlib.dump(spec, out)
        subprocess.run(["plutil", "-lint", str(temp)], check=True, stdout=subprocess.DEVNULL)
        if loaded:
            subprocess.run(["launchctl", "bootout", f"{domain}/{LABEL}"], check=True)
            loaded = False
        os.replace(temp, agent)
    if not loaded:
        subprocess.run(["launchctl", "bootstrap", domain, str(agent)], check=True)
    print(f"Installed {LABEL} on 127.0.0.1:{PORT}")


def main() -> int:
    os.umask(0o077)
    if sys.argv[1:2] == ["--install"]:
        install()
        return 0
    if sys.argv[1:2] == ["--serve-port"] and len(sys.argv) == 3:
        port = int(sys.argv[2])
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
            srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            srv.bind(("127.0.0.1", port))
            actual_port = srv.getsockname()[1]
            srv.listen(16)
            print(f"T3VOICELISTEN={actual_port}", flush=True)
            server = VoiceCallServer(f"127.0.0.1:{actual_port}")
            signal.signal(signal.SIGTERM, lambda *_: server.stop())
            signal.signal(signal.SIGINT, lambda *_: server.stop())
            server.serve(srv)
        return 0

    with socket.socket(fileno=0) as listener:
        server = VoiceCallServer(f"127.0.0.1:{PORT}")
        signal.signal(signal.SIGTERM, lambda *_: server.stop())
        signal.signal(signal.SIGINT, lambda *_: server.stop())
        server.serve(listener)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
