#!/usr/bin/env python3
"""Unit and security tests for t3-voice-call.py using a fake Codex app-server stub."""
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import socket
import sys
import tempfile
import threading
import time
import unittest

MOD_PATH = Path(__file__).with_name("t3-voice-call.py")
spec = importlib.util.spec_from_file_location("t3_voice_call", MOD_PATH)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


FAKE_CODEX = r'''
import json, os, sys, time
pid_file = os.environ.get("FAKE_CODEX_PID_FILE")
log_file = os.environ.get("FAKE_CODEX_LOG_FILE")
if pid_file:
    open(pid_file, "w").write(str(os.getpid()))

def log(obj):
    if log_file:
        with open(log_file, "a") as f:
            f.write(json.dumps(obj) + "\n")

def send(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()

for line in sys.stdin:
    msg = json.loads(line)
    log(msg)
    method = msg.get("method")
    rid = msg.get("id")
    params = msg.get("params") or {}
    if method == "initialize":
        send({"id": rid, "result": {"userAgent": "fake"}})
    elif method == "account/voiceSettings/read":
        send({"id": rid, "result": {"selected": "glimmer", "voices": [{"voice": "glimmer", "name": "Sol"}]}})
    elif method == "thread/start":
        send({"id": rid, "result": {"thread": {"id": "thr-fake-1", "ephemeral": True}, "instructionSources": []}})
    elif method == "thread/realtime/start":
        send({"id": rid, "result": {}})
        send({"method": "thread/realtime/started", "params": {"threadId": params["threadId"], "version": "v3"}})
        send({"method": "thread/realtime/sdp", "params": {"threadId": params["threadId"], "sdp": "v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n"}})
        # Emit one allowed dynamic tool call and one disallowed server RPC
        send({"id": 701, "method": "item/tool/call", "params": {"tool": "read_chat", "arguments": {}}})
        send({"id": 702, "method": "command/exec", "params": {"cmd": "whoami"}})
        send({"id": 703, "method": "item/tool/call", "params": {"tool": "evil_shell", "arguments": {}}})
        send({"method": "thread/realtime/transcript/delta", "params": {"role": "assistant", "delta": "Hello "}})
        send({"method": "thread/realtime/transcript/done", "params": {"role": "assistant", "text": "Hello Parker"}})
    elif method == "thread/realtime/appendText":
        send({"id": rid, "result": {}})
    elif method == "thread/realtime/stop":
        send({"id": rid, "result": {}})
        break
    elif method is None and rid == 701:
        send({"method": "thread/realtime/transcript/done", "params": {"role": "user", "text": "TOOL_ACK"}})
'''


def raw_http(port: int, request_bytes: bytes) -> bytes:
    with socket.create_connection(("127.0.0.1", port), timeout=5) as s:
        s.sendall(request_bytes)
        chunks = []
        while True:
            try:
                data = s.recv(4096)
            except socket.timeout:
                break
            if not data:
                break
            chunks.append(data)
        return b"".join(chunks)


def read_chunked_ndjson_event(sock: socket.socket, buf: bytearray):
    while True:
        idx = buf.find(b"\r\n")
        if idx >= 0:
            size = int(buf[:idx].decode("ascii"), 16)
            if size == 0:
                return None
            total = idx + 2 + size + 2
            if len(buf) >= total:
                chunk = bytes(buf[idx + 2:idx + 2 + size])
                del buf[:total]
                return json.loads(chunk.decode("utf-8"))
        data = sock.recv(4096)
        if not data:
            return None
        buf.extend(data)


class VoiceCallHelperTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="vc-test-")
        self.stub = Path(self.tmp.name) / "fake_codex.py"
        self.stub.write_text(FAKE_CODEX)
        self.pid_file = Path(self.tmp.name) / "codex.pid"
        self.log_file = Path(self.tmp.name) / "codex.log"
        self.lock_file = Path(self.tmp.name) / "active.lock"

        self.listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.listener.bind(("127.0.0.1", 0))
        self.port = self.listener.getsockname()[1]
        self.listener.listen(16)

        def cmd_builder(folder, env):
            env["FAKE_CODEX_PID_FILE"] = str(self.pid_file)
            env["FAKE_CODEX_LOG_FILE"] = str(self.log_file)
            return [sys.executable, "-u", str(self.stub)]

        self.server = mod.VoiceCallServer(
            f"127.0.0.1:{self.port}",
            command_builder=cmd_builder,
            lock_path=self.lock_file,
            idle_timeout=30.0,
        )
        self.thread = threading.Thread(target=self.server.serve, args=(self.listener,), daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.stop()
        self.listener.close()
        self.thread.join(timeout=4)
        self.tmp.cleanup()

    def _post_send(self, payload: dict, origin=mod.ORIGIN, host=None):
        body = json.dumps(payload).encode("utf-8")
        h = host if host is not None else f"127.0.0.1:{self.port}"
        lines = [f"POST /send HTTP/1.1", f"Host: {h}"]
        if origin is not None:
            lines.append(f"Origin: {origin}")
        lines.extend(["Content-Type: text/plain", f"Content-Length: {len(body)}", "", ""])
        resp = raw_http(self.port, "\r\n".join(lines).encode("ascii") + body)
        head, _, raw_body = resp.partition(b"\r\n\r\n")
        status = int(head.split(b" ")[1])
        return status, json.loads(raw_body.decode("utf-8"))

    def test_send_origin_follows_its_turn_across_overlapping_handoffs(self):
        session = mod.VoiceCallSession("fixture", "test", lock_path=self.lock_file)
        self.addCleanup(session.teardown)
        session.thread_id = "test-thread"
        events = []

        def forward(method, **params):
            ev = {"method": method, "params": params}
            if method == "item/tool/call":
                ev["id"] = len(events) + 1
            session._forward_codex_event(lambda e: events.append(e) or True, ev)

        def handoff(name):
            forward("thread/realtime/itemAdded", item={"type": "handoff_request", "item_id": name})

        handoff("first")
        forward("turn/started", turn={"id": "a"})
        forward("thread/realtime/itemAdded", item={"type": "handoff_request", "handoff_id": "second"})
        forward("turn/started", turn={"id": "b"})
        handoff("third")
        handoff("fourth")
        forward("turn/started", turn={"id": "ambiguous"})
        for turn in ("b", "a", "ambiguous", "missing"):
            forward("item/tool/call", tool="send_to_chat", turnId=turn, arguments={"message": "Go"})
        self.assertEqual([e.get("delegationId") for e in events], ["second", "first", None, None])

    def test_security_rejections_spawn_no_codex(self):
        # Missing Origin
        r1 = raw_http(self.port, f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nContent-Length: 2\r\n\r\n{{}}".encode())
        self.assertIn(b"403 Forbidden", r1)
        # Wrong Origin
        r2 = raw_http(self.port, f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: https://evil.example\r\nContent-Length: 2\r\n\r\n{{}}".encode())
        self.assertIn(b"403 Forbidden", r2)
        # Wrong Host
        r3 = raw_http(self.port, f"POST /call HTTP/1.1\r\nHost: localhost:{self.port}\r\nOrigin: t3code://app\r\nContent-Length: 2\r\n\r\n{{}}".encode())
        self.assertIn(b"403 Forbidden", r3)
        # GET rejected
        r4 = raw_http(self.port, f"GET /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: t3code://app\r\n\r\n".encode())
        self.assertIn(b"405 Method Not Allowed", r4)
        self.assertFalse(self.pid_file.exists(), "Rejected requests must never spawn Codex")

    def test_full_call_lifecycle_lockdown_correlation_409_and_teardown(self):
        s = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        try:
            req = (
                f"POST /call HTTP/1.1\r\n"
                f"Host: 127.0.0.1:{self.port}\r\n"
                f"Origin: {mod.ORIGIN}\r\n"
                f"Content-Type: text/plain\r\n"
                f"Content-Length: 2\r\n\r\n{{}}"
            ).encode("ascii")
            s.sendall(req)
            buf = bytearray()
            while b"\r\n\r\n" not in buf:
                buf.extend(s.recv(4096))
            head, rest = bytes(buf).split(b"\r\n\r\n", 1)
            self.assertIn(b"200 OK", head)
            self.assertIn(b"X-Content-Type-Options: nosniff", head)
            self.assertIn(b"Transfer-Encoding: chunked", head)
            buf = bytearray(rest)

            ready = read_chunked_ndjson_event(s, buf)
            self.assertEqual(ready["type"], "ready")
            self.assertEqual(ready["voice"], "Sol")
            call_id, token = ready["callId"], ready["token"]

            # Active flock held while call is open (blocks auto-sync safely)
            fd = os.open(str(self.lock_file), os.O_RDONLY)
            try:
                with self.assertRaises(BlockingIOError):
                    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            finally:
                os.close(fd)

            # Competing call rejected with 409 (no silent replacement)
            comp = raw_http(
                self.port,
                f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {mod.ORIGIN}\r\nContent-Length: 2\r\n\r\n{{}}".encode(),
            )
            self.assertIn(b"409 Conflict", comp)

            # Wrong token rejected
            st, _ = self._post_send({"callId": call_id, "token": "wrong", "action": "stop"})
            self.assertEqual(st, 403)

            # Disallowed action rejected
            st, _ = self._post_send({"callId": call_id, "token": token, "action": "command/exec"})
            self.assertEqual(st, 400)

            # realtime_start enforces includeStartupContext=False and v3/audio/webrtc
            st, _ = self._post_send({
                "callId": call_id,
                "token": token,
                "action": "realtime_start",
                "sdp": "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n",
                "prompt": "Voice prompt",
                "initialItems": [{"role": "developer", "text": "Context"}],
            })
            self.assertEqual(st, 200)

            # Duplicate realtime_start rejected
            st, _ = self._post_send({
                "callId": call_id,
                "token": token,
                "action": "realtime_start",
                "sdp": "v=0\r\n",
                "prompt": "Again",
            })
            self.assertEqual(st, 409)

            events = []
            tool_call = None
            while True:
                ev = read_chunked_ndjson_event(s, buf)
                events.append(ev)
                if ev["type"] == "tool_call":
                    tool_call = ev
                if ev["type"] == "transcript_done" and ev["text"] == "Hello Parker":
                    break

            types = [e["type"] for e in events]
            self.assertIn("started", types)
            self.assertIn("sdp", types)
            self.assertIsNotNone(tool_call)
            self.assertEqual(tool_call["tool"], "read_chat")

            # Answer correlated tool call once; second replay must fail with 409
            st, _ = self._post_send({
                "callId": call_id,
                "token": token,
                "action": "tool_result",
                "callKey": tool_call["callKey"],
                "success": True,
                "text": "All tests pass.",
            })
            self.assertEqual(st, 200)
            st_dup, _ = self._post_send({
                "callId": call_id,
                "token": token,
                "action": "tool_result",
                "callKey": tool_call["callKey"],
                "success": True,
                "text": "Replay",
            })
            self.assertEqual(st_dup, 409)

            ack = read_chunked_ndjson_event(s, buf)
            self.assertEqual(ack["text"], "TOOL_ACK")

            # Stop call
            st, _ = self._post_send({"callId": call_id, "token": token, "action": "stop"})
            self.assertEqual(st, 200)
        finally:
            s.close()

        # Wait briefly for teardown; Codex process must exit and flock must be released
        codex_pid = int(self.pid_file.read_text().strip())
        deadline = time.monotonic() + 3.0
        alive = True
        while time.monotonic() < deadline:
            try:
                os.kill(codex_pid, 0)
            except ProcessLookupError:
                alive = False
                break
            time.sleep(0.05)
        self.assertFalse(alive, "Codex stub process should be terminated after stop")

        # Flock released
        fd = os.open(str(self.lock_file), os.O_RDONLY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(fd, fcntl.LOCK_UN)
        finally:
            os.close(fd)

        # Verify Codex received includeStartupContext=False and rejected disallowed RPCs 702 & 703
        logged = [json.loads(line) for line in self.log_file.read_text().splitlines()]
        rt_start = next(m for m in logged if m.get("method") == "thread/realtime/start")
        self.assertIs(rt_start["params"]["includeStartupContext"], False)
        self.assertEqual(rt_start["params"]["version"], "v3")
        self.assertEqual(rt_start["params"]["outputModality"], "audio")
        rej_702 = next(m for m in logged if m.get("id") == 702)
        rej_703 = next(m for m in logged if m.get("id") == 703)
        self.assertEqual(rej_702["error"]["code"], -32601)
        self.assertEqual(rej_703["error"]["code"], -32601)

    def test_client_disconnect_tears_down_codex_promptly(self):
        s = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        s.sendall(
            f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {mod.ORIGIN}\r\nContent-Length: 2\r\n\r\n{{}}".encode()
        )
        buf = bytearray()
        while b"\r\n\r\n" not in buf:
            buf.extend(s.recv(4096))
        _, rest = bytes(buf).split(b"\r\n\r\n", 1)
        ready = read_chunked_ndjson_event(s, bytearray(rest))
        self.assertEqual(ready["type"], "ready")
        codex_pid = int(self.pid_file.read_text().strip())

        # Abruptly drop client socket (simulates renderer reload/close)
        s.close()
        deadline = time.monotonic() + 3.0
        alive = True
        while time.monotonic() < deadline:
            try:
                os.kill(codex_pid, 0)
            except ProcessLookupError:
                alive = False
                break
            time.sleep(0.05)
        self.assertFalse(alive, "Codex process must exit promptly on client socket EOF")

    def test_mcp_inventory_failure_fails_closed(self):
        failing_bin = Path(self.tmp.name) / "fail-codex"
        failing_bin.write_text("#!/bin/sh\nexit 1\n")
        os.chmod(failing_bin, 0o700)
        with self.assertRaises(Exception):
            mod.build_codex_command(self.tmp.name, mod.codex_env(), binary=failing_bin)

    def test_immediate_redial_after_stop_succeeds_without_409(self):
        s1 = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        s1.sendall(
            f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {mod.ORIGIN}\r\nContent-Length: 2\r\n\r\n{{}}".encode()
        )
        buf1 = bytearray()
        while b"\r\n\r\n" not in buf1:
            buf1.extend(s1.recv(4096))
        _, rest1 = bytes(buf1).split(b"\r\n\r\n", 1)
        ready1 = read_chunked_ndjson_event(s1, bytearray(rest1))
        self.assertEqual(ready1["type"], "ready")

        # Send stop and IMMEDIATELY open a second call (simulates instant Retry/redial)
        st_stop, _ = self._post_send({"callId": ready1["callId"], "token": ready1["token"], "action": "stop"})
        self.assertEqual(st_stop, 200)
        s1.close()

        s2 = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        try:
            s2.sendall(
                f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {mod.ORIGIN}\r\nContent-Length: 2\r\n\r\n{{}}".encode()
            )
            buf2 = bytearray()
            while b"\r\n\r\n" not in buf2:
                buf2.extend(s2.recv(4096))
            head2, rest2 = bytes(buf2).split(b"\r\n\r\n", 1)
            self.assertIn(b"200 OK", head2)
            ready2 = read_chunked_ndjson_event(s2, bytearray(rest2))
            self.assertEqual(ready2["type"], "ready")
            self.assertNotEqual(ready2["callId"], ready1["callId"])
            self._post_send({"callId": ready2["callId"], "token": ready2["token"], "action": "stop"})
        finally:
            s2.close()

    def test_disconnect_during_slow_startup_allows_immediate_redial(self):
        # Stub that delays initialize response by 1.2s
        slow_stub = Path(self.tmp.name) / "slow_codex.py"
        slow_stub.write_text(
            "import json, sys, time\n"
            "for line in sys.stdin:\n"
            "    m = json.loads(line)\n"
            "    if m.get('method') == 'initialize':\n"
            "        time.sleep(1.2)\n"
            "        sys.stdout.write(json.dumps({'id': m['id'], 'result': {}}) + '\\n')\n"
            "        sys.stdout.flush()\n"
            "    elif m.get('method') == 'account/voiceSettings/read':\n"
            "        sys.stdout.write(json.dumps({'id': m['id'], 'result': {}}) + '\\n')\n"
            "        sys.stdout.flush()\n"
            "    elif m.get('method') == 'thread/start':\n"
            "        sys.stdout.write(json.dumps({'id': m['id'], 'result': {'thread': {'id': 't-slow'}, 'instructionSources': []}}) + '\\n')\n"
            "        sys.stdout.flush()\n"
        )
        orig_builder = self.server.command_builder
        calls = {"n": 0}
        def switching_builder(folder, env):
            calls["n"] += 1
            if calls["n"] == 1:
                return [sys.executable, "-u", str(slow_stub)]
            return orig_builder(folder, env)
        self.server.command_builder = switching_builder

        s1 = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        s1.sendall(
            f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {mod.ORIGIN}\r\nContent-Length: 2\r\n\r\n{{}}".encode()
        )
        time.sleep(0.15)
        # Drop s1 while slow_codex is still sleeping inside initialize
        s1.close()

        t0 = time.monotonic()
        s2 = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        try:
            s2.sendall(
                f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {mod.ORIGIN}\r\nContent-Length: 2\r\n\r\n{{}}".encode()
            )
            buf2 = bytearray()
            while b"\r\n\r\n" not in buf2:
                buf2.extend(s2.recv(4096))
            head2, rest2 = bytes(buf2).split(b"\r\n\r\n", 1)
            self.assertIn(b"200 OK", head2, f"Expected 200 after startup cancel, got {head2[:120]}")
            self.assertLess(time.monotonic() - t0, 1.0, "Startup disconnect should release call quickly")
            ready2 = read_chunked_ndjson_event(s2, bytearray(rest2))
            self.assertEqual(ready2["type"], "ready")
            self._post_send({"callId": ready2["callId"], "token": ready2["token"], "action": "stop"})
        finally:
            s2.close()

    def test_dotted_mcp_and_surrogate_and_unicode_creds(self):
        fake_bin = Path(self.tmp.name) / "mcp-codex"
        fake_bin.write_text(
            "#!/usr/bin/env python3\n"
            "import json, sys\n"
            "print(json.dumps([{'name':'node_repl','enabled':True},{'name':'acme.docs','enabled':True}]))\n"
        )
        os.chmod(fake_bin, 0o700)
        cmd, mcps = mod.build_codex_launch(self.tmp.name, mod.codex_env(), binary=fake_bin)
        self.assertEqual(mcps, ["node_repl", "acme.docs"])
        self.assertIn("mcp_servers.node_repl.enabled=false", cmd)
        self.assertIn("agents.enabled=false", cmd)

        # Lone UTF-16 surrogate must be sanitized, never throwing UnicodeEncodeError
        items = mod.validate_initial_items([{"role": "developer", "text": "ok \ud83d end"}])
        self.assertEqual(len(items), 1)
        items[0]["text"].encode("utf-8")

        # Non-ASCII credentials must return structured 403, not 500
        st, body = self._post_send({"callId": "bad-\u2603", "token": "tok-\u2603", "action": "stop"})
        self.assertEqual(st, 403)
        self.assertIn("error", body)

        # Malformed MCP inventory entries ([null] or missing bool enabled) must fail closed
        for bad_json in ("[null]", json.dumps([{"name": "node_repl"}])):
            bad_bin = Path(self.tmp.name) / "bad-mcp-codex"
            bad_bin.write_text(f"#!/usr/bin/env python3\nprint({bad_json!r})\n")
            os.chmod(bad_bin, 0o700)
            with self.assertRaises(ValueError):
                mod.build_codex_launch(self.tmp.name, mod.codex_env(), binary=bad_bin)

        # Diagnostic sanitization must strip auth headers, cookies, camelCase/snake_case JSON secrets, and tokens
        san = mod.sanitize_diag(
            'Authorization: Bearer TOPSECRET123\nCookie: a=1; sid=SESS_99\n'
            '{"api_key":"JSON_DIAG_99","accessToken":"ACC_TOK_88","refreshToken":"REF_TOK_77","clientSecret":"CLI_SEC_66"}\n'
            'sk-proj1234567890'
        )
        for leaked in ("TOPSECRET123", "SESS_99", "JSON_DIAG_99", "ACC_TOK_88", "REF_TOK_77", "CLI_SEC_66", "sk-proj1234567890"):
            self.assertNotIn(leaked, san)

        # Non-empty OR missing instructionSources from thread/start must fail closed
        for label, result_obj in (
            ("nonempty", {"thread": {"id": "t-leak"}, "instructionSources": ["/Users/x/.codex/AGENTS.md"]}),
            ("missing", {"thread": {"id": "t-miss"}}),
        ):
            leak_stub = Path(self.tmp.name) / f"leak_inst_{label}.py"
            leak_stub.write_text(
                "import json, sys\n"
                "for line in sys.stdin:\n"
                "    m = json.loads(line)\n"
                "    meth = m.get('method')\n"
                "    if meth == 'initialize': print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
                "    elif meth == 'account/voiceSettings/read': print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
                f"    elif meth == 'thread/start': print(json.dumps({{'id': m['id'], 'result': {result_obj!r}}}), flush=True)\n"
            )
            sess = mod.VoiceCallSession(f"iso-{label}", "tok-iso", command_builder=lambda f, e, p=leak_stub: [sys.executable, "-u", str(p)], lock_path=Path(self.tmp.name) / f"iso-{label}.lock")
            try:
                with self.assertRaises(RuntimeError):
                    sess.start()
            finally:
                sess.teardown()

    def test_wedged_codex_stdin_does_not_block_stop_and_backing_errors_forward(self):
        # Stub that emits a non-fatal turn failure and a fatal usageLimitExceeded error
        err_stub = Path(self.tmp.name) / "err_codex.py"
        err_stub.write_text(
            "import json, sys, time\n"
            "for line in sys.stdin:\n"
            "    m = json.loads(line)\n"
            "    meth = m.get('method')\n"
            "    if meth == 'initialize':\n"
            "        print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
            "    elif meth == 'account/voiceSettings/read':\n"
            "        print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
            "    elif meth == 'thread/start':\n"
            "        print(json.dumps({'id': m['id'], 'result': {'thread': {'id': 't-err'}, 'instructionSources': []}}), flush=True)\n"
            "    elif meth == 'thread/realtime/start':\n"
            "        print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
            "        print(json.dumps({'method': 'turn/completed', 'params': {'threadId': 't-err', 'turn': {'status': 'failed', 'error': {'message': 'Backing turn failed'}}}}), flush=True)\n"
            "        print(json.dumps({'method': 'error', 'params': {'threadId': 't-err', 'willRetry': False, 'error': {'message': 'Usage limit reached', 'codexErrorInfo': 'usageLimitExceeded'}}}), flush=True)\n"
            "        time.sleep(5)\n"
        )
        self.server.command_builder = lambda f, e: [sys.executable, "-u", str(err_stub)]
        s = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        try:
            s.sendall(
                f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {mod.ORIGIN}\r\nContent-Length: 2\r\n\r\n{{}}".encode()
            )
            buf = bytearray()
            while b"\r\n\r\n" not in buf:
                buf.extend(s.recv(4096))
            _, rest = bytes(buf).split(b"\r\n\r\n", 1)
            buf = bytearray(rest)
            ready = read_chunked_ndjson_event(s, buf)
            self._post_send({
                "callId": ready["callId"],
                "token": ready["token"],
                "action": "realtime_start",
                "sdp": "v=0\r\n",
                "prompt": "hi",
            })
            ev1 = read_chunked_ndjson_event(s, buf)
            ev2 = read_chunked_ndjson_event(s, buf)
            self.assertEqual(ev1["type"], "warning")
            self.assertIn("Backing turn failed", ev1["message"])
            self.assertEqual(ev2["type"], "error")
            self.assertIn("Usage limit reached", ev2["message"])
        finally:
            s.close()

        # Verify request_stop completes immediately even when Codex stdin pipe is completely full/wedged
        wedged_stub = Path(self.tmp.name) / "wedged_codex.py"
        wedged_stub.write_text(
            "import json, sys, time\n"
            "for _ in range(4):\n"
            "    line = sys.stdin.readline()\n"
            "    m = json.loads(line)\n"
            "    meth = m.get('method')\n"
            "    if meth == 'initialize': print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
            "    elif meth == 'account/voiceSettings/read': print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
            "    elif meth == 'thread/start': print(json.dumps({'id': m['id'], 'result': {'thread': {'id': 't-w'}, 'instructionSources': []}}), flush=True)\n"
            "time.sleep(30)\n"
        )
        sess = mod.VoiceCallSession("w1", "t1", command_builder=lambda f, e: [sys.executable, "-u", str(wedged_stub)], lock_path=Path(self.tmp.name) / "w.lock")
        sess.start()
        sess.realtime_started = True
        # Fill stdin pipe so a blocking write would deadlock forever
        fd = sess.proc.stdin.fileno()
        os.set_blocking(fd, False)
        try:
            while True:
                os.write(fd, b" " * 8192)
        except BlockingIOError:
            pass
        os.set_blocking(fd, True)
        t0 = time.monotonic()
        sess.teardown()
        elapsed = time.monotonic() - t0
        self.assertLess(elapsed, 3.0, f"Teardown hung on wedged Codex stdin ({elapsed:.2f}s)")

    def test_chatty_unforwarded_events_do_not_starve_ping_keepalive(self):
        chatty_stub = Path(self.tmp.name) / "chatty_codex.py"
        chatty_stub.write_text(
            "import json, sys, time\n"
            "for line in sys.stdin:\n"
            "    m = json.loads(line)\n"
            "    meth = m.get('method')\n"
            "    if meth == 'initialize': print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
            "    elif meth == 'account/voiceSettings/read': print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
            "    elif meth == 'thread/start': print(json.dumps({'id': m['id'], 'result': {'thread': {'id': 't-chat'}, 'instructionSources': []}}), flush=True)\n"
            "    elif meth == 'thread/realtime/start':\n"
            "        print(json.dumps({'id': m['id'], 'result': {}}), flush=True)\n"
            "        for i in range(25):\n"
            "            print(json.dumps({'method': 'turn/internal/noise', 'params': {'i': i}}), flush=True)\n"
            "            time.sleep(0.05)\n"
            "        break\n"
        )
        orig_ping = mod.PING_INTERVAL_S
        mod.PING_INTERVAL_S = 0.2
        self.server.command_builder = lambda f, e: [sys.executable, "-u", str(chatty_stub)]
        s = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        try:
            s.sendall(
                f"POST /call HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nOrigin: {mod.ORIGIN}\r\nContent-Length: 2\r\n\r\n{{}}".encode()
            )
            buf = bytearray()
            while b"\r\n\r\n" not in buf:
                buf.extend(s.recv(4096))
            _, rest = bytes(buf).split(b"\r\n\r\n", 1)
            buf = bytearray(rest)
            ready = read_chunked_ndjson_event(s, buf)
            self._post_send({
                "callId": ready["callId"],
                "token": ready["token"],
                "action": "realtime_start",
                "sdp": "v=0\r\n",
                "prompt": "hi",
            })
            ev = read_chunked_ndjson_event(s, buf)
            self.assertEqual(ev["type"], "ping", f"Expected ping during chatty unforwarded stream, got {ev}")
            self._post_send({"callId": ready["callId"], "token": ready["token"], "action": "stop"})
        finally:
            mod.PING_INTERVAL_S = orig_ping
            s.close()


if __name__ == "__main__":
    unittest.main()
