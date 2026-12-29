"""Warm, local voice models owned by T3's socket-activated message helper."""
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
import os
from pathlib import Path
import select
import socket
import subprocess
import tempfile
import threading
import time


class LocalHTTP(http.client.HTTPConnection):
    def __init__(self, path, timeout):
        super().__init__("localhost", timeout=timeout)
        self.path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(self.path)


def stop(process):
    if process and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


class Voice:
    def __init__(self, python, weights):
        self.python = python
        self.weights = weights
        self.decoder = self.writer = self.channel = None
        self.speech_lock = threading.Lock()
        self.chapter_lock = threading.Lock()
        self.folder = tempfile.TemporaryDirectory(dir=weights.parent, prefix="voice-")
        self.path = str(Path(self.folder.name) / "q.sock")

    def close(self):
        stop(self.decoder)
        stop(self.writer)
        if self.channel:
            self.channel.close()
        self.folder.cleanup()

    def speech(self, samples, *, align=False):
        # One MLX stream. A private socket pair lets us time out a failed worker
        # without guessing where the next result begins.
        with self.speech_lock:
            if self.decoder is None or self.decoder.poll() is not None:
                if self.channel:
                    self.channel.close()
                parent, child = socket.socketpair()
                self.channel = parent
                with child:
                    self.decoder = subprocess.Popen(
                        [self.python, "-IB", Path(__file__).with_name("t3-cohere.py"), "--worker"],
                        stdin=child, stdout=child, stderr=subprocess.DEVNULL,
                        env={**os.environ, "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1",
                             "HF_HUB_DISABLE_TELEMETRY": "1"})
            try:
                self.channel.settimeout(6 if align else 90)
                size = -len(samples) if align else len(samples)
                self.channel.sendall(size.to_bytes(4, "little", signed=True))
                self.channel.sendall(samples)
                with self.channel.makefile("rb") as reply:
                    return json.loads(reply.readline())
            except (OSError, ValueError):
                self.channel.close()
                stop(self.decoder)
                raise

    def start_writer(self):
        # A mode-0700 directory and a Unix socket keep prompts off TCP.
        if self.writer is None or self.writer.poll() is not None:
            Path(self.path).unlink(missing_ok=True)
            self.writer = subprocess.Popen([
                "/opt/homebrew/bin/llama-server", "-m", self.weights, "--host", self.path,
                "--no-webui", "--no-slots", "-np", "1", "-c", "4096", "-cram", "0",
                "--no-cache-idle-slots", "--log-disable"
            ], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def warm(self):
        with self.chapter_lock:
            try:
                self.start_writer()
            except OSError:
                pass
        self.warm_speech()

    def warm_speech(self):
        if self.python.exists() and (not self.decoder or self.decoder.poll() is not None):
            self.speech(b"")

    def complete(self, instruction, source, tokens, options):
        body = json.dumps({"messages": [{"role": "system", "content": instruction},
                                       {"role": "user", "content": source.replace("<|", "< |")}],
                           "temperature": 0, "max_tokens": tokens, "grammar": options[1],
                           "cache_prompt": False})
        with self.chapter_lock:
            self.start_writer()
            deadline = time.monotonic() + 4
            while self.writer.poll() is None and time.monotonic() < deadline:
                conn = LocalHTTP(self.path, timeout=20)
                try:
                    conn.request("POST", "/v1/chat/completions", body, {"Content-Type":"application/json"})
                    response = conn.getresponse()
                    if response.status == 200:
                        return json.loads(response.read())["choices"][0]["message"]["content"]
                    if response.status != 503:
                        break
                except (FileNotFoundError, ConnectionRefusedError):
                    pass
                finally:
                    conn.close()
                time.sleep(.03)
            raise OSError("Local chapter model unavailable")


def serve(listener, handler, python, weights, idle=120):
    voice = Voice(python, weights)

    def handle(conn, peer):
        with conn:
            conn.settimeout(15)
            handler(conn, peer, voice)

    # launchd keeps the listening socket. Drain existing calls before giving
    # it back, including during an idle timeout in a long summary.
    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            while select.select([listener], [], [], idle)[0]:
                pool.submit(handle, *listener.accept())
    finally:
        voice.close()
