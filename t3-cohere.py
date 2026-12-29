"""Local 16 kHz transcription and read-aloud word timing with Scribe's MLX runtime."""
from difflib import SequenceMatcher
import json
from pathlib import Path
import sys

import numpy as np
from mlx_audio.stt.utils import load_model

# The decoder may write a spoken number as a digit or vice versa. Missing
# the final word makes playback wait for the server to confirm the ending.
NUMBER_WORDS = {word: str(i) for i, word in enumerate((
    "zero one two three four five six seven eight nine ten eleven twelve "
    "thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty"
).split())}
ALIASES = {
    "ms": "milliseconds", "millisecond": "milliseconds",
    "gb": "gigabytes", "gigabyte": "gigabytes",
    "mb": "megabytes", "megabyte": "megabytes",
    "kb": "kilobytes", "kilobyte": "kilobytes",
    "tb": "terabytes", "terabyte": "terabytes",
    "khz": "kilohertz", "mhz": "megahertz", "ghz": "gigahertz", "hz": "hertz",
    "db": "decibels", "decibel": "decibels", "dbfs": "decibels",
    "px": "pixels", "pixel": "pixels",
    "s": "seconds", "sec": "seconds", "secs": "seconds", "second": "seconds",
    "sql": "sequel", "json": "jason", "vs": "versus",
    "x": "times",
}


def local_model():
    cache = (Path.home() / "Library/Application Support/Minute Desk/models/hf/hub"
             / "models--mlx-community--cohere-transcribe-2.0-nano-bf16/snapshots")
    # Load a local snapshot directly. Do not contact Scribe's private server
    # or let the model loader download anything.
    snapshot = max(cache.glob("*/model.safetensors"), key=lambda p: p.stat().st_mtime).parent
    return load_model(str(snapshot))


def align(audio, words, model=None):
    # The audio may still be arriving, or the reader may skip/rephrase words.
    # Only use timestamps for words that actually match the spoken section.
    if model is None:
        model = local_model()
    result = model.generate(audio, sample_rate=16000, language="auto",
                            transcript_mode="verbatim", word_timestamps=True, max_tokens=256)
    heard = [w for segment in result.segments for w in segment["words"]]

    def key(text):
        word = "".join(c for c in text.casefold() if c.isalnum())
        word = NUMBER_WORDS.get(word, word)
        return ALIASES.get(word, word)

    source = [key(w) for w in words.split()]
    spoken = [key(w["word"]) for w in heard]
    matcher = SequenceMatcher(None, source, spoken, autojunk=False)
    matches = matcher.get_matching_blocks()
    points = [[i+k, heard[j+k]["start"]] for i, j, n in matches for k in range(n) if source[i+k]]
    spans = [[i+k, heard[j+k]["start"], heard[j+k]["end"]] for i, j, n in matches for k in range(n) if source[i+k]]
    if len(points) < max(2, len(heard) // 2):
        points = []
        spans = []
    # Only completed audition requests opt in. A leading tab is whitespace
    # to older workers, so the same request still provides usable anchors.
    if words.startswith("\t"):
        # Count both missing and extra words. A repeated phrase otherwise
        # looks perfect since the surrounding words still align.
        errors = sum(max(i2-i1, j2-j1) for op, i1, i2, j1, j2 in
                     matcher.get_opcodes() if op != "equal" and
                     "".join(source[i1:i2]) != "".join(spoken[j1:j2]))
        dur = len(audio) / 16000.0
        lead_gap = float(heard[0]["start"]) if heard else dur
        tail_gap = max(0.0, dur - float(heard[-1]["end"])) if heard else dur
        return {"points": points, "spans": spans, "errors": errors,
                "leadGap": round(lead_gap, 3), "tailGap": round(tail_gap, 3)}
    return points


def passages(audio, model=None):
    if model is None:
        model = local_model()
    result = model.generate(audio, sample_rate=16000, language="en",
                            transcript_mode="verbatim", word_timestamps=True)
    rows = []
    for segment in result.segments:
        words = segment["words"]
        text = segment["text"].split()
        if not words or not text:
            continue
        # Preserve the original punctuation even when the aligner merges
        # apostrophes or drops a stand-alone punctuation token.
        def timing(index):
            return words[min(len(words)-1, round(index * len(words) / len(text)))]

        start = 0
        for i in range(1, len(text)+1):
            if (i == len(text) or i-start >= 22
                    or timing(i)["start"] - timing(i-1)["end"] > 1.35
                    or (i-start >= 8 and text[i-1].endswith((".", "?", "!")))):
                rows.append({"time": timing(start)["start"], "text": " ".join(text[start:i])})
                start = i
    return rows


def worker():
    import mlx.core as mx
    model = local_model()
    while header := sys.stdin.buffer.read(4):
        # Negative lengths carry a line of known words followed by PCM.
        # Positive lengths remain ordinary voice prompts, zero warms the model.
        size = int.from_bytes(header, "little", signed=True)
        if not size:
            # Compile the encoder, decoder and timing heads before Stop.
            audio = np.sin(np.arange(8000, dtype=np.float32) * .16) * .05
            model.generate(audio, sample_rate=16000, language="en", max_tokens=4,
                           transcript_mode="verbatim", word_timestamps=True)
            result = True
        else:
            data = sys.stdin.buffer.read(abs(size))
            if size < 0:
                words, _, data = data.partition(b"\n")
            audio = np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768
            if size < 0:
                result = align(audio, words.decode(), model)
                del words
            else:
                result = passages(audio, model)
            del data
        print(json.dumps(result), flush=True)
        del audio, result
        mx.clear_cache()


if __name__ == "__main__" and "--worker" in sys.argv:
    worker()
elif __name__ == "__main__":
    words = sys.stdin.buffer.readline(4096).decode().rstrip("\r\n") if "--align" in sys.argv else None
    samples = np.frombuffer(sys.stdin.buffer.read(), dtype="<i2").astype(np.float32) / 32768
    json.dump(align(samples, words) if words is not None else passages(samples), sys.stdout)

