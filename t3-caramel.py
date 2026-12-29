"""Socket-activated local speech for the T3 desktop reader. No text or audio logs."""
from collections import deque
from http.server import BaseHTTPRequestHandler
import math
import os
from pathlib import Path
import plistlib
import re
import select
import socket
import subprocess
import sys

ROOT = Path.home() / ".t3/tools/t3-caramel"
PORT = "49676"
ORIGIN = "t3code://app"
VOICES = {"/female": "caramel-2-female", "/male": "caramel-2-male"}
IDLE_SECONDS = 900
# Ear-verified per-voice delivery: (flow_steps, style_key, seed_pool).
# Both streaming (prefix-pruned across seeds[0..1]) and multi-take batches use
# identical delivery so switching paths never shifts tone or speaking style.
DELIVERY = {
    "caramel-2-female": (14, "reader", (303, 101, 703, 202)),
    "caramel-2-male": (14, "normal", (703, 101, 404, 700)),
}
REST = 28  # Longest inter-clause/sentence rest, in 10 ms steps (280 ms).

UNIT_MAP = {
    "ms": ("millisecond", "milliseconds"),
    "us": ("microsecond", "microseconds"),
    "µs": ("microsecond", "microseconds"),
    "μs": ("microsecond", "microseconds"),
    "ns": ("nanosecond", "nanoseconds"),
    "sec": ("second", "seconds"),
    "secs": ("second", "seconds"),
    "min": ("minute", "minutes"),
    "mins": ("minute", "minutes"),
    "hr": ("hour", "hours"),
    "hrs": ("hour", "hours"),
    "kb": ("kilobyte", "kilobytes"),
    "kib": ("kibibyte", "kibibytes"),
    "mb": ("megabyte", "megabytes"),
    "mib": ("mebibyte", "mebibytes"),
    "gb": ("gigabyte", "gigabytes"),
    "gib": ("gibibyte", "gibibytes"),
    "tb": ("terabyte", "terabytes"),
    "hz": ("hertz", "hertz"),
    "khz": ("kilohertz", "kilohertz"),
    "mhz": ("megahertz", "megahertz"),
    "ghz": ("gigahertz", "gigahertz"),
    "db": ("decibel", "decibels"),
    "dbfs": ("decibels full scale", "decibels full scale"),
    "px": ("pixel", "pixels"),
    "fps": ("frames per second", "frames per second"),
    "mm": ("millimeter", "millimeters"),
    "cm": ("centimeter", "centimeters"),
    "km": ("kilometer", "kilometers"),
}

# Ear-verified hybrid initialisms: avoids Caramel collapsing spaced "S",
# reading word-initial "aitch-" as "itch", merging bare spaced letters ("L L M" -> "Bella"),
# or turning "API" into "ATI".
INIT_OVERRIDES = {
    "SSH": "ess-ess-aitch",
    "CSS": "see-ess-ess",
    "TTS": "tee-tee-ess",
    "LLM": "el-el-em",
    "HTTP": "H-tee-tee-pee",
    "HTTPS": "H-tee-tee-pee-ess",
}
INITS = (
    "HTTPS", "HTTP", "API", "CLI", "URL", "SSH", "CSS", "CPU", "GPU",
    "SDK", "IDE", "DNS", "TCP", "LLM", "TTS", "MLX", "MCP", "UI", "PR",
)


def install():
    label = "com.parker.t3.caramel-read-aloud"
    agent = Path.home() / "Library/LaunchAgents" / (label + ".plist")
    spec = {"Label": label, "ProgramArguments": [str(ROOT / ".venv/bin/python"), "-I", str(Path(__file__).resolve())],
            "inetdCompatibility": {"Wait": True}, "ThrottleInterval": 1,
            "Sockets": {"Listener": {"SockNodeName": "127.0.0.1", "SockServiceName": PORT,
                                     "SockType": "stream", "SockFamily": "IPv4"}}}
    if agent.exists() and plistlib.loads(agent.read_bytes()) != spec:
        raise SystemExit("Another Caramel service is installed.")
    agent.parent.mkdir(parents=True, exist_ok=True)
    if not agent.exists():
        with agent.open("xb") as f:
            plistlib.dump(spec, f)
    domain = f"gui/{os.getuid()}"
    if subprocess.call(["launchctl", "print", domain + "/" + label],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL):
        subprocess.run(["launchctl", "bootstrap", domain, str(agent)], check=True)


def spoken(text):
    from num2words import num2words

    def n2w(n):
        s = num2words(n).replace(",", "")
        return re.sub(r"\b(hundred|thousand|million|billion) and ", r"\1 ", s)

    def number(match):
        digits = match[1].replace(",", "")
        if len(digits) > 12:
            return " ".join(n2w(int(n)) for n in digits)
        value = n2w(int(digits))
        if match[2]:
            value += " point " + " ".join(n2w(int(n)) for n in match[2])
        return " " + value + " "

    def money(match):
        whole = int(match[1].replace(",", ""))
        cents = int(match[2] or 0)
        parts = []
        if whole or not cents:
            parts.append(f"{whole} dollar" + ("" if whole == 1 else "s"))
        if cents:
            parts.append(f"{cents} cent" + ("" if cents == 1 else "s"))
        return " and ".join(parts)

    # Strip markdown ticks and normalize quotes, arrows, dashes, and inline parens.
    # Parentheses MUST be converted because Caramel-2 parses (...) as style directives.
    text = text.replace("`", "").replace("’", "'").replace("“", '"').replace("”", '"')
    text = re.sub(r"\s*(?:->|=>|→)\s*", " to ", text)
    text = re.sub(r"\s*—\s*", ", ", text)
    text = re.sub(r"\s*\(([^()]{1,160})\)\s*", r", \1, ", text)
    text = text.replace("(", ", ").replace(")", ", ")
    text = re.sub(r"\be\.g\.\s*", "for example, ", text, flags=re.I)
    text = re.sub(r"\bi\.e\.\s*", "that is, ", text, flags=re.I)
    text = re.sub(r"\betc\.", "et cetera", text, flags=re.I)
    text = re.sub(r"\bvs\.?\b", "versus", text, flags=re.I)

    # Protect ISO dates before range/sign rules.
    text = re.sub(r"\b(\d{4})-(\d{2})-(\d{2})\b", r"\1 \2 \3", text)
    text = re.sub(r"[~≈]\s*(?=[$\d\.])", "about ", text)
    text = re.sub(r"(?<!\d)\.(\d+)", r"0.\1", text)
    text = re.sub(r"(?<![\w\)])[-−](?=\d)", "minus ", text)
    text = re.sub(r"(?<!\w)\+(?=\d)", "plus ", text)
    text = re.sub(r"(\d+(?:\.\d+)?)\s*[x×]\b", r"\1 times", text, flags=re.I)

    # Expand technical units before number expansion.
    unit_pat = "|".join(sorted(map(re.escape, UNIT_MAP), key=len, reverse=True))
    def expand_unit(m):
        num_s, u = m[1], m[2]
        sing, plur = UNIT_MAP[u.lower()]
        try:
            is_one = float(num_s.replace(",", "")) == 1.0
        except ValueError:
            is_one = False
        return f"{num_s} {sing if is_one else plur}"
    text = re.sub(rf"\b(\d+(?:,\d{{3}})*(?:\.\d+)?)\s*({unit_pat})\b", expand_unit, text, flags=re.I)
    text = re.sub(r"\b(0\.\d+|[1-9](?:\.\d+)?)\s*s\b",
                  lambda m: f"{m[1]} {'second' if float(m[1]) == 1.0 else 'seconds'}", text)

    # Fixed tech pronunciations and initialisms (uniform 's pluralization avoids "A-P-is").
    text = re.sub(r"\bmacOS\b", "mac O-S", text)
    text = re.sub(r"\biOS\b", "I-O-S", text)
    text = re.sub(r"\bT3\b", "T three", text)
    text = re.sub(r"\bJSON\b", "Jason", text)
    text = re.sub(r"\bSQL\b", "sequel", text)
    text = re.sub(r"\b(" + "|".join(INITS) + r")(s?)\b",
                  lambda m: INIT_OVERRIDES.get(m[1], "-".join(m[1])) + ("'s" if m[2] else ""), text)

    # Handle ordinals, versions, times, currency, and general numbers.
    text = re.sub(r"\b([0-9]{1,9})(?:st|nd|rd|th)\b", lambda m: num2words(int(m[1]), to="ordinal"), text, flags=re.I)
    text = re.sub(r"[0-9]+(?:\.[0-9]+){2,}", lambda m: m[0].replace(".", " dot "), text)
    text = re.sub(r"(?<!:)\b([0-9]|[01][0-9]|2[0-3]):([0-5][0-9])\b(?!:)",
                  lambda m: m[1] + (" o'clock" if m[2] == "00" else (" oh " if m[2][0] == "0" else " ") + m[2]), text)
    text = re.sub(r"(?<=\d)\s*[–-]\s*(?=\$[0-9])", " to ", text)
    text = re.sub(r"\$([0-9]+(?:\.[0-9]+)?)\s+(million|billion|trillion)\b", r"\1 \2 dollars", text, flags=re.I)
    text = re.sub(r"\$([0-9]{1,3}(?:,[0-9]{3}){0,3}|[0-9]{1,12})(?:\.([0-9]{2}))?(?![0-9]|\.[0-9])", money, text)
    text = re.sub(r"(?<=\d)\s*[–-]\s*(?=\d)", " to ", text)
    text = re.sub(r"\$([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)", r"\1 dollars", text)
    text = re.sub(r"([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.([0-9]+))?", number, text)
    text = text.replace("%", " percent ").replace("&", " and ")
    text = re.sub(r"\s+([.,!?;:])", r"\1", text)
    text = re.sub(r",\s*,+", ",", text)
    return " ".join(text.split())


def phrases(text):
    # Number/unit expansion can grow a 240-char client section past 280 chars;
    # 360 stays comfortably inside _t3_noise's 21.76s window without mid-section splits.
    while len(text) > 360:
        limit = min(330, len(text) - 40)
        end = next((m.end() for pattern in (r"[.!?] +", r"[,;:] +", " +")
                    for m in reversed(list(re.finditer(pattern, text[:limit]))) if m.end() >= 70), limit)
        yield text[:end].rstrip()
        text = text[end:].lstrip()
    if text:
        yield text


class Voicing:
    """Halve 48 kHz to 24 kHz, condition voice, and keep speech level packet by packet.

    Caramel starts each line loud and fades. Track active voiced speech in log-dB
    with fast attack and slow gated release so rests, breaths, and vocoder startup
    transients never pump gain. Zero extra latency: look-ahead stays inside each
    arrived packet.
    """
    TARGET, LOWEST, HIGHEST = -16.0, -10.0, 14.0
    WINDOW = 240  # 10 ms @ 24 kHz
    LIM_BLK = 48  # 2 ms @ 24 kHz
    CEILING = 10.0 ** (-1.5 / 20.0)

    def __init__(self):
        import numpy as np
        from scipy.signal import butter, firwin, lfilter, sosfilt
        self.np = np
        self.lfilter = lfilter
        self.sosfilt = sosfilt
        # 81-tap anti-aliasing FIR: -0.1 dB @ 10 kHz, -31.4 dB @ 12 kHz, <= -79.8 dB >= 13 kHz.
        self.taps = firwin(81, 0.46, window=("kaiser", 7.5))

        def peaking(freq, gain_db, q):
            w = 2.0 * math.pi * freq / 24000.0
            a = 10.0 ** (gain_db / 40.0)
            alpha = math.sin(w) / (2.0 * q)
            mid = -2.0 * math.cos(w)
            a0 = 1.0 + alpha / a
            return np.array([[(1.0 + alpha * a) / a0, mid / a0, (1.0 - alpha * a) / a0,
                              1.0, mid / a0, (1.0 - alpha / a) / a0]], dtype=np.float64)

        # 72 Hz HPF + gentle +0.6 dB presence @ 2.7 kHz + gentle -1.2 dB sibilance tamer @ 6.8 kHz.
        hpf = butter(2, 72.0, btype="highpass", fs=24000, output="sos")
        self.sos = np.vstack([hpf, peaking(2700.0, 0.6, 0.8), peaking(6800.0, -1.2, 1.4)])
        self.alpha_atk = 1.0 - math.exp(-0.01 / 0.12)
        self.alpha_rel = 1.0 - math.exp(-0.01 / 0.40)
        self.alpha_gain_dn = 1.0 - math.exp(-0.01 / 0.015)
        self.alpha_gain_up = 1.0 - math.exp(-0.01 / 0.070)
        self.alpha_lim_rel = 1.0 - math.exp(-0.002 / 0.050)
        self.prior_db = self.TARGET
        self.phrase_init_db = None
        self.reset_phrase()

    def reset_phrase(self):
        np = self.np
        if self.phrase_init_db is not None:
            self.prior_db = 0.5 * self.prior_db + 0.5 * self.phrase_init_db
        self.fir_zi = np.zeros(len(self.taps) - 1, dtype=np.float64)
        self.sos_zi = np.zeros((self.sos.shape[0], 2), dtype=np.float64)
        self.frame_idx = 0
        self.level_db = None
        self.phrase_init_db = None
        self.gain = None
        self.lim_gr = 0.0
        self.tracked_db = None
        self.inact_run = 0

    def __call__(self, audio):
        np = self.np
        x = np.asarray(audio, dtype=np.float64).reshape(-1) * 2.5
        x, self.fir_zi = self.lfilter(self.taps, 1.0, x, zi=self.fir_zi)
        x = x[::2]
        x, self.sos_zi = self.sosfilt(self.sos, x, zi=self.sos_zi)

        windows = x.reshape(-1, self.WINDOW)
        n_frames = len(windows)
        power = np.mean(windows * windows, axis=1)
        db = 10.0 * np.log10(np.maximum(power, 1e-12))
        # High-frequency ratio helps trimmed() ignore isolated pre-speech breath inhales.
        diffs = np.diff(windows, axis=1)
        self.hf_ratio = np.mean(diffs * diffs, axis=1) / np.maximum(power, 1e-12)

        f_idx = self.frame_idx + np.arange(n_frames)
        self.frame_idx += n_frames
        startup = (f_idx < 2) & (db < -28.0)

        voiced = (db > -32.0) & (~startup)
        if self.level_db is None and voiced.any():
            n_v = int(voiced.sum())
            if n_v >= 3 or float(db[voiced].max()) >= -24.0:
                est = float(np.percentile(db[voiced], 60))
                w_init = min(1.0, n_v / 8.0)
                self.level_db = float(np.clip(w_init * est + (1.0 - w_init) * self.prior_db, -28.0, -10.0))
                self.phrase_init_db = self.level_db

        tracked = np.empty(n_frames, dtype=np.float64)
        active = np.zeros(n_frames, dtype=bool)
        for i in range(n_frames):
            if self.level_db is None:
                tracked[i] = self.TARGET
            else:
                if not startup[i]:
                    if db[i] > self.level_db and db[i] > -32.0:
                        self.level_db += (db[i] - self.level_db) * self.alpha_atk
                        active[i] = True
                    elif db[i] > max(-38.0, self.level_db - 12.0):
                        self.level_db += (db[i] - self.level_db) * self.alpha_rel
                        active[i] = True
                tracked[i] = self.level_db
        self.tracked_db = tracked

        wanted = np.empty(n_frames, dtype=np.float64)
        prev_w = self.gain if self.gain is not None else 0.0
        for i in range(n_frames):
            if self.level_db is None:
                wanted[i] = 0.0
            else:
                ahead = tracked[min(i + 8, n_frames - 1)]
                w_target = float(np.clip(self.TARGET - ahead, self.LOWEST, self.HIGHEST))
                if active[i]:
                    self.inact_run = 0
                    wanted[i] = w_target
                else:
                    self.inact_run += 1
                    w = min(prev_w, w_target) if (i or self.gain is not None) else w_target
                    # Prevent boosting long-pause inhale breaths up to +14 dB.
                    if self.inact_run > 6 and w > 3.0:
                        w = max(3.0, w - 0.6)
                    wanted[i] = w
            prev_w = wanted[i]

        gains = np.empty(n_frames + 1, dtype=np.float64)
        gains[0] = self.gain if self.gain is not None else wanted[0]
        for i, g in enumerate(wanted):
            a = self.alpha_gain_dn if g < gains[i] else self.alpha_gain_up
            gains[i + 1] = gains[i] + (g - gains[i]) * a
        self.gain = float(gains[-1]) if self.level_db is not None else None

        curve = np.interp(np.arange(x.size) / self.WINDOW, np.arange(len(gains)), gains)
        y = x * (10.0 ** (curve / 20.0))

        # 2 ms envelope peak limiter (-1.5 dBFS ceiling) with 4 ms within-packet lookahead.
        peaks = np.max(np.abs(y.reshape(-1, self.LIM_BLK)), axis=1)
        raw_gr = np.minimum(0.0, 20.0 * np.log10(self.CEILING / np.maximum(peaks, 1e-9)))
        look_gr = raw_gr.copy()
        if len(look_gr) > 1:
            look_gr[:-1] = np.minimum(look_gr[:-1], raw_gr[1:])
        if len(look_gr) > 2:
            look_gr[:-2] = np.minimum(look_gr[:-2], raw_gr[2:])
        lim = np.empty(len(look_gr) + 1, dtype=np.float64)
        lim[0] = self.lim_gr
        for j, gr in enumerate(look_gr):
            lim[j + 1] = gr if gr < lim[j] else lim[j] + (gr - lim[j]) * self.alpha_lim_rel
        self.lim_gr = float(lim[-1])
        lim_curve = np.interp(np.arange(y.size) / self.LIM_BLK, np.arange(len(lim)), lim)
        y = y * (10.0 ** (lim_curve / 20.0))

        # Safety soft-knee at 0.90 (-0.9 dBFS) — untouched in normal speech.
        ay = np.abs(y)
        y = np.where(ay > 0.90, np.sign(y) * (0.90 + 0.08 * np.tanh((ay - 0.90) / 0.08)), y)
        pcm = np.clip(np.rint(y * 32767.0), -32768, 32767).astype("<i2").reshape(-1, self.WINDOW)
        return pcm, power


def trimmed(packets, line, voicing=None):
    # Preserve 50 ms before the first word, reject vocoder thumps and leading inhales,
    # cap pauses cleanly with 30 ms pre-roll + crossfade splice, and fade out tails.
    if voicing is None:
        voicing = Voicing()
    else:
        voicing.reset_phrase()
    np = voicing.np

    fade_n = 72    # 3 ms onset ramp
    splice_n = 120 # 5 ms rest-resume crossfade
    fade_in = 0.5 - 0.5 * np.cos(np.pi * (np.arange(fade_n) + 0.5) / fade_n)
    splice_in_w = 0.5 - 0.5 * np.cos(np.pi * (np.arange(splice_n) + 0.5) / splice_n)
    tail_fade = 0.5 + 0.5 * np.cos(np.pi * (np.arange(voicing.WINDOW) + 0.5) / voicing.WINDOW)
    onset_lead = 5     # 50 ms pre-roll before first word
    resume_lead_n = 3  # 30 ms pre-roll after REST pause truncation
    emit_rest = REST - resume_lead_n

    started = False
    frame_idx = 0
    quiet = 0
    lead = deque(maxlen=onset_lead)
    pending_onset = None
    resume_lead = deque(maxlen=resume_lead_n)
    dropped_rest = False
    pending_tail = None

    def ramp_in(frame_i16):
        f = frame_i16.astype(np.float64)
        f[:fade_n] *= fade_in
        return np.clip(np.rint(f), -32768, 32767).astype("<i2")

    def splice_in(frame_i16, prev_s):
        f = frame_i16.astype(np.float64)
        f[:splice_n] = prev_s * (1.0 - splice_in_w) + f[:splice_n] * splice_in_w
        return np.clip(np.rint(f), -32768, 32767).astype("<i2")

    def emit(frame_i16, buf):
        nonlocal pending_tail
        if pending_tail is not None:
            buf.extend(pending_tail.tobytes())
        pending_tail = frame_i16

    for audio in packets:
        frames, levels = voicing(audio)
        tracked = voicing.tracked_db
        hf_ratios = voicing.hf_ratio
        out = bytearray()
        for frame, power, trk_db, hfr in zip(frames, levels, tracked, hf_ratios):
            idx = frame_idx
            frame_idx += 1
            if not started:
                if idx < 2 and power < 0.03**2:
                    continue
                # Reject soft high-frequency pre-speech breath hiss (< -32 dB with high diff ratio).
                is_breath_hiss = power < 0.025**2 and hfr > 0.35
                if power >= 0.015**2 and not is_breath_hiss:
                    started = True
                    pre = list(lead)
                    if pending_onset is not None:
                        pre.append(pending_onset)
                        pending_onset = None
                    lead.clear()
                    if pre:
                        pre[0] = ramp_in(pre[0])
                        for pf in pre:
                            emit(pf, out)
                        emit(frame, out)
                    else:
                        emit(ramp_in(frame), out)
                    quiet = 0
                    continue
                if power >= 0.005**2 and not is_breath_hiss:
                    if pending_onset is None:
                        pending_onset = frame
                    else:
                        started = True
                        pre = list(lead)
                        lead.clear()
                        pre.append(pending_onset)
                        pending_onset = None
                        pre[0] = ramp_in(pre[0])
                        for pf in pre:
                            emit(pf, out)
                        emit(frame, out)
                        quiet = 0
                    continue
                if pending_onset is not None:
                    lead.append(pending_onset)
                    pending_onset = None
                lead.append(frame)
                continue

            q_thresh = 10.0 ** (min(-52.0, trk_db - 32.0) / 10.0)
            if power < q_thresh:
                quiet += 1
                if quiet <= emit_rest:
                    emit(frame, out)
                else:
                    if len(resume_lead) == resume_lead_n:
                        dropped_rest = True
                    resume_lead.append(frame)
            else:
                if resume_lead:
                    pre = list(resume_lead)
                    resume_lead.clear()
                    if dropped_rest:
                        pre[0] = splice_in(pre[0], int(pending_tail[-1]))
                        dropped_rest = False
                    for pf in pre:
                        emit(pf, out)
                quiet = 0
                emit(frame, out)
        if out:
            yield bytes(out)

    tail_out = bytearray()
    if pending_tail is not None:
        f = pending_tail.astype(np.float64) * tail_fade
        tail_out.extend(np.clip(np.rint(f), -32768, 32767).astype("<i2").tobytes())
    # Avoid running consecutive sentences together after trimming.
    if started and quiet < 24 and line.endswith((".", "!", "?")):
        tail_out.extend(bytes((24 - quiet) * 480))
    if tail_out:
        yield bytes(tail_out)


def _score_takes(candidates, ref_vec, voice, onset_only=False):
    """Ear-calibrated acoustic quality ranker on raw 48 kHz audio + latent patches."""
    import numpy as np
    from scipy import signal

    sr = 48000
    sos_v = signal.butter(3, [80.0, 3400.0], btype="bandpass", fs=sr, output="sos")
    sos_h = signal.butter(3, [2500.0, 9000.0], btype="bandpass", fs=sr, output="sos")
    win, hop, nfft = int(0.030 * sr), int(0.010 * sr), 4096
    lag_lo, lag_hi, fry_lag = int(sr / 400), int(sr / 65), int(sr / 79)

    clean_durs = [len(w) / sr for _, w, st in candidates if st]
    all_durs = [len(w) / sr for _, w, _ in candidates]
    med_dur = float(np.median(clean_durs if clean_durs else all_durs))

    scores = []
    for pat_np, wav48, stopped in candidates:
        if (not onset_only and not stopped) or len(wav48) < win * 4:
            scores.append(-99.0)
            continue
        dur = len(wav48) / sr
        band = signal.sosfilt(sos_v, wav48).astype(np.float32)
        hib = signal.sosfilt(sos_h, wav48).astype(np.float32)
        n_f = (len(band) - win) // hop + 1
        frames = np.lib.stride_tricks.as_strided(band, shape=(n_f, win), strides=(band.strides[0] * hop, band.strides[0]))
        hframes = np.lib.stride_tricks.as_strided(hib, shape=(n_f, win), strides=(hib.strides[0] * hop, hib.strides[0]))
        frms = np.sqrt(np.mean(frames * frames, axis=1))
        hrms = np.sqrt(np.mean(hframes * hframes, axis=1))
        p90 = float(np.percentile(frms, 90)) + 1e-8
        hp90 = float(np.percentile(hrms, 90)) + 1e-8

        voiced = frames[frms > max(0.012, 0.25 * p90)]
        if len(voiced) >= 4:
            v = voiced - voiced.mean(axis=1, keepdims=True)
            spec = np.fft.rfft(v, n=nfft, axis=1)
            ac = np.fft.irfft(spec.real * spec.real + spec.imag * spec.imag, n=nfft, axis=1)
            r_win = ac[:, lag_lo:lag_hi] / (ac[:, 0:1] + 1e-8)
            peaks = r_win.max(axis=1)
            lags = r_win.argmax(axis=1) + lag_lo
            hnr = float(np.median(peaks))
            hnr_p10 = float(np.percentile(peaks, 10))
            fry_frac = float(np.mean(lags > fry_lag))
            strong = peaks > 0.55
            if strong.sum() >= 6:
                lf0 = np.log2(sr / lags[strong])
                up95 = float(12.0 * (np.percentile(lf0, 95) - np.median(lf0)))
                f0_jmp = float(np.mean(np.abs(12.0 * np.diff(lf0)) > 4.0))
            else:
                up95, f0_jmp = 0.0, 0.0
        else:
            hnr, hnr_p10, fry_frac, up95, f0_jmp = 0.0, 0.0, 1.0, 0.0, 0.0

        all_v = frames - frames.mean(axis=1, keepdims=True)
        spec_a = np.fft.rfft(all_v, n=nfft, axis=1)
        ac_a = np.fft.irfft(spec_a.real * spec_a.real + spec_a.imag * spec_a.imag, n=nfft, axis=1)
        r_all = (ac_a[:, lag_lo:lag_hi] / (ac_a[:, 0:1] + 1e-8)).max(axis=1)
        gasp_mask = (frms > 0.08 * p90) & (frms < 0.45 * p90) & (r_all < 0.30) & (hrms > 0.18 * hp90)
        gasps = 0
        run = 0
        for g in gasp_mask:
            if g:
                run += 1
                if run == 9:
                    gasps += 1
            else:
                run = 0

        quiet_frac = float(np.mean(frms < 0.05 * p90))
        pause_pen = 0.0 if onset_only else max(0.0, quiet_frac - 0.36) * 2.5

        flat = pat_np.reshape(-1, pat_np.shape[-1]).astype(np.float32)
        norms = np.linalg.norm(flat, axis=1)
        active = flat[norms >= np.percentile(norms, 25)] if len(flat) > 4 else flat
        cvec = active.mean(axis=0)
        sim = float(np.dot(cvec, ref_vec) / (np.linalg.norm(cvec) + 1e-8))

        dur_dev = 0.0 if onset_only else abs(dur - med_dur) / max(med_dur, 1.0)
        slow_pen = 0.0 if onset_only else max(0.0, (dur - med_dur) / max(med_dur, 1.0) - 0.12) * 3.0
        up_pen = max(0.0, up95 - (8.0 if "female" in voice else 5.8)) * 0.15
        jmp_pen = max(0.0, f0_jmp - (0.14 if "female" in voice else 0.04)) * 3.0

        scores.append(2.0 * hnr + 1.8 * hnr_p10 - 2.4 * fry_frac - up_pen - jmp_pen
                      - 0.45 * gasps - pause_pen - 1.8 * dur_dev - slow_pen + 1.5 * sim)
    return scores


def speech(text, voice):
    voicing = Voicing()
    for line in phrases(text):
        yield from trimmed(engine.stream(line, voice), line, voicing)


def takes(text, voice, count):
    """Generate parallel takes, rank acoustically per phrase, and return top candidates for Cohere WER."""
    import numpy as np

    steps, style, seeds = DELIVERY[voice]
    ref_vec = engine.voices[voice]["vec"]
    lines = list(phrases(text))

    if len(lines) == 1:
        line = lines[0]
        batch = engine._patches_batch(line, voice, seeds[0], steps, style, "cosine125_180", count)
        decoded = []
        for patches, stopped in batch:
            if not stopped:
                continue
            wav48 = engine.vocoder.decode(patches)
            pat_np = np.array(patches.astype(engine._mx.float32), dtype=np.float32)
            decoded.append((pat_np, wav48, True))
        if not decoded:
            return
        sc = _score_takes(decoded, ref_vec, voice)
        order = sorted(range(len(decoded)), key=lambda i: -sc[i])
        best_sc = sc[order[0]]
        # Keep up to top 3 ranked takes (best acoustic first), only dropping true
        # acoustic collapses (< 0.0) so steadiest() always has strong Cohere WER diversity.
        keep = [i for i in order if sc[i] >= 0.0][:3] or [order[0]]
        for idx in keep:
            wav48 = decoded[idx][1]
            packets = (wav48[at:at + 15360] for at in range(0, len(wav48), 15360))
            pcm = b"".join(trimmed(packets, line, Voicing()))
            if pcm:
                yield len(pcm).to_bytes(4, "little") + pcm
        return

    # Multi-phrase fallback (>360 chars): select best acoustic take independently per phrase
    # so one bad phrase slot never contaminates another phrase.
    voicing = Voicing()
    out = bytearray()
    for line in lines:
        batch = engine._patches_batch(line, voice, seeds[0], steps, style, "cosine125_180", count)
        decoded = []
        for patches, stopped in batch:
            if not stopped:
                continue
            wav48 = engine.vocoder.decode(patches)
            pat_np = np.array(patches.astype(engine._mx.float32), dtype=np.float32)
            decoded.append((pat_np, wav48, True))
        if not decoded:
            return
        sc = _score_takes(decoded, ref_vec, voice)
        best_wav = decoded[max(range(len(decoded)), key=lambda i: sc[i])][1]
        packets = (best_wav[at:at + 15360] for at in range(0, len(best_wav), 15360))
        out.extend(b"".join(trimmed(packets, line, voicing)))
    if out:
        pcm = bytes(out)
        yield len(pcm).to_bytes(4, "little") + pcm


def load():
    import mlx.core as mx
    import numpy as np
    from caramel_t3 import CaramelEngine, STYLES
    STYLES["reader"] = "speaking clearly at an easy pace"

    class Engine(CaramelEngine):
        _mx = mx
        # Stop within one 160 ms patch when a seek abandons the request.
        abandoned = staticmethod(lambda: False)

        def _patches(self, text, voice, *_):
            steps, style, seeds = DELIVERY[voice]
            return super()._patches(text, voice, seeds[0], steps, style, "cosine125_180")

        def stream(self, text, voice="caramel-2-female"):
            """Speculative 4-patch b=2 prefix-prune on Section 0 (~260ms TTFB), then b=1 stream."""
            steps, style, seeds = DELIVERY[voice]
            lm_h, res_h, prefix_cond, caches, prefix_len, cap, cache_len = self._prepare_prefix(
                text, voice, style, "cosine125_180")
            m = self.model
            dts, ws, t_embs, zero = self._get_schedule(steps, "cosine125_180")

            # Run b=2 for up to 4 patches (640 ms) to screen out bad openings before first audio.
            n_pre = min(4, cap)
            b_lm = mx.repeat(lm_h, 2, axis=0)
            b_res = mx.repeat(res_h, 2, axis=0)
            b_cond = mx.repeat(prefix_cond, 2, axis=0)
            b_caches = tuple(mx.repeat(c, 2, axis=0) for c in caches)
            noises = []
            for s in seeds[:2]:
                mx.random.seed(int(s))
                noises.append(self._t3_noise(cap))
            noise = mx.concatenate(noises, axis=1)
            flow2, ar2 = self._get_flow_step(2), self._get_ar_step(cache_len, 2)
            mx.eval(b_lm, b_res, b_cond, noise, *b_caches)

            seqs = [[], []]
            done = [False, False]
            for i in range(n_pre):
                mu = mx.concatenate([m.lm_to_dit_proj(b_lm), m.res_to_dit_proj(b_res)], axis=-1).reshape(2, 2, -1)
                both_mu = mx.concatenate([mu, mx.zeros_like(mu)], axis=0)
                cp = m.estimator.cond_proj(b_cond)
                both_cond = mx.concatenate([cp, cp], axis=0)
                x = noise[i].astype(mx.float32)
                for j in range(zero, steps):
                    x = flow2(x, both_mu, t_embs[j], both_cond, ws[j], dts[j])
                pred = x.astype(mx.bfloat16)
                out = ar2(b_lm, pred, mx.array(prefix_len + i, dtype=mx.int32), *b_caches)
                stop, b_lm, b_res, b_caches = out[0], out[1], out[2], out[3:]
                b_cond = pred
                mx.eval(stop, pred, b_lm, b_res, *b_caches)
                stops = stop.tolist()
                for k in range(2):
                    if not done[k]:
                        seqs[k].append(pred[k:k + 1])
                        if i > 2 and int(stops[k]) == 1:
                            done[k] = True
                if all(done):
                    break

            states = [{}, {}]
            cands = []
            wavs = []
            for k in range(2):
                pk = mx.concatenate(seqs[k], axis=1)
                w48 = self.vocoder.decode(pk, states[k])
                wavs.append(w48)
                cands.append((np.array(pk.astype(mx.float32), dtype=np.float32), w48, done[k]))
            sc = _score_takes(cands, self.voices[voice]["vec"], voice, onset_only=True)
            # Only switch away from primary seed when secondary onset is clearly cleaner.
            win = 0 if sc[0] >= sc[1] - 0.15 else 1

            # Emit the winning 640 ms prefix in standard 15360-sample packets.
            w_pre = wavs[win]
            for at in range(0, len(w_pre), 15360):
                yield w_pre[at:at + 15360]
            if done[win] or n_pre >= cap:
                return

            # Slice KV caches and continue streaming at b=1 with seamless vocoder state.
            state = states[win]
            lm_h = b_lm[win:win + 1]
            res_h = b_res[win:win + 1]
            prefix_cond = b_cond[win:win + 1]
            caches = tuple(c[win:win + 1] for c in b_caches)
            noise1 = noise[:, win:win + 1]
            flow1, ar1 = self._get_flow_step(1), self._get_ar_step(cache_len, 1)
            mx.eval(lm_h, res_h, prefix_cond, noise1, *caches)

            pending = []
            for i in range(n_pre, cap):
                mu = mx.concatenate([m.lm_to_dit_proj(lm_h), m.res_to_dit_proj(res_h)], axis=-1).reshape(1, 2, -1)
                both_mu = mx.concatenate([mu, mx.zeros_like(mu)], axis=0)
                cp = m.estimator.cond_proj(prefix_cond)
                both_cond = mx.concatenate([cp, cp], axis=0)
                x = noise1[i].astype(mx.float32)
                for j in range(zero, steps):
                    x = flow1(x, both_mu, t_embs[j], both_cond, ws[j], dts[j])
                pred = x.astype(mx.bfloat16)
                out = ar1(lm_h, pred, mx.array(prefix_len + i, dtype=mx.int32), *caches)
                stop, lm_h, res_h, caches = out[0], out[1], out[2], out[3:]
                prefix_cond = pred
                mx.eval(stop, pred, lm_h, res_h, *caches)
                pending.append(pred)
                if len(pending) == 2:
                    yield self.vocoder.decode(mx.concatenate(pending, axis=1), state)
                    pending.clear()
                if i > 2 and int(stop[0].item()) == 1:
                    break
            if pending:
                yield self.vocoder.decode(pending[0], state)

        def _get_ar_step(self, *args):
            step = super()._get_ar_step(*args)

            def checked(*values):
                if self.abandoned():
                    raise ConnectionAbortedError
                return step(*values)
            return checked
    return Engine()


class Request(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def disconnected(self):
        return bool(select.select([self.connection], [], [], 0)[0]) and not self.connection.recv(1, socket.MSG_PEEK)

    def do_POST(self):
        self.close_connection = True
        path, _, count = self.path.partition("?takes=")
        if (self.headers.get_all("Origin") != [ORIGIN] or
                self.headers.get_all("Host") != ["127.0.0.1:" + PORT] or
                (path not in VOICES and self.path != "/warm") or count not in ("", "2", "3", "4") or
                "Transfer-Encoding" in self.headers or
                len(self.headers.get_all("Content-Length", [])) != 1):
            return self.send_error(403)
        try:
            size = int(self.headers["Content-Length"])
            if not 0 < size <= 8192:
                return self.send_error(413)
            data = self.rfile.read(size)
            if len(data) != size:
                return
            text = spoken(data.decode())
            if not text:
                return self.send_error(400)
        except ValueError:
            return self.send_error(400)
        if self.disconnected():
            return
        global engine
        if engine is None:
            engine = load()
            if self.path == "/warm":
                # Compile b=2 and b=1 paths once on a short synthetic input.
                for _ in speech("Ready to play.", VOICES["/female"]):
                    pass
        engine.abandoned = lambda: False
        if self.path == "/warm":
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Connection", "close")
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()
        # Only send the terminator on success. A failed synthesis should never
        # leave a truncated section marked complete in the replay cache.
        engine.abandoned = self.disconnected
        for chunk in takes(text, VOICES[path], int(count)) if count else speech(text, VOICES[path]):
            if self.disconnected():
                return
            self.wfile.write(b"%x\r\n" % len(chunk) + chunk + b"\r\n")
        self.wfile.write(b"0\r\n\r\n")


if __name__ == "__main__":
    os.umask(0o077)
    sys.path.insert(0, str(ROOT))
    if sys.argv[1:] == ["--install"]:
        install()
    else:
        engine = None
        # One MLX stream at a time. launchd retains the listener across idle exits.
        with socket.socket(fileno=0) as listener:
            while select.select([listener], [], [], IDLE_SECONDS)[0]:
                conn, peer = listener.accept()
                with conn:
                    conn.settimeout(8)
                    try:
                        Request(conn, peer, None)
                    except (OSError, RuntimeError, ValueError):
                        pass
