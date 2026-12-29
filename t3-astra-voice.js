// Linked into T3's ChatView by sync-custom-frontend.py. Audio stays local until Send.
let t3AstraTake = null;
let t3NativeTake = null;
const T3_DISCARD_AFTER_MS = 10000;

// Keep collecting audio while the user decides. A stop, lost mic or draft
// change must retire the prompt before it can affect another recording.
function t3RequestDiscard(ms, discard, signal, recovered = false) {
  if (ms <= T3_DISCARD_AFTER_MS) return discard();
  if (signal?.aborted || document.querySelector(".t3-discard-voice[open]")) return;
  const dialog = document.createElement("dialog");
  dialog.className = "t3-discard-voice";
  dialog.setAttribute("aria-labelledby", "t3-discard-title");
  dialog.setAttribute("aria-describedby", "t3-discard-note");
  dialog.innerHTML = `
    <strong id="t3-discard-title">Discard recording?</strong>
    <p id="t3-discard-note"></p>
    <div><button type="button" autofocus></button><button type="button">Discard</button></div>`;
  const [keep, remove] = dialog.querySelectorAll("button");
  keep.textContent = recovered ? "Keep clip" : "Continue recording";
  dialog.querySelector("p").textContent = recovered
    ? "This recovered recording will be permanently deleted."
    : "Your microphone is still on. Discarding will delete the entire recording.";
  const close = () => {
    signal?.removeEventListener("abort", close);
    dialog.close();
    dialog.remove();
  };
  keep.onclick = close;
  remove.onclick = () => { close(); discard(); };
  dialog.oncancel = close;
  signal?.addEventListener("abort", close, {once:true});
  document.body.append(dialog);
  dialog.showModal();
}

// Register before Nightly mounts its own dictation shortcut.
window.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !event.isTrusted || event.isComposing || event.defaultPrevented) return;
  const prompt = document.querySelector(".t3-discard-voice[open]");
  if (prompt) {
    event.stopImmediatePropagation();
    if (event.repeat) event.preventDefault();
    return; // Normal dialog Escape keeps the recording.
  }
  const take = t3NativeTake;
  if (!take || Date.now() - take.started <= T3_DISCARD_AFTER_MS ||
      document.querySelector('dialog[open],:popover-open,[role="menu"],[data-slot="dialog-popup"]')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) take.cancel();
}, true);

// Scribe's SoundFeedbackPlayer.swift, including the 44.1 kHz envelope,
// harmonics and 16-bit rounding. Never feed the cue into the PCM graph.
function t3AstraChime(start) {
  let output;
  const close = () => output?.close().catch(()=>{});
  try {
    const [notes,offset,duration,gain] = start
      ? [[261.63,349.23],.042,.092,.24] : [[311.13,233.08],.040,.088,.22];
    const rate = 44100;
    const wave = new Float64Array(Math.floor((offset+duration+.015)*rate));
    notes.forEach((frequency,index) => {
      const at = Math.floor(index*offset*rate);
      for (let i=0; i<Math.floor(duration*rate); i++) {
        const t = i/rate, phase = 2*Math.PI*frequency*t;
        const decay = (t-.008)/(duration-.008);
        const env = t<.008 ? .5-.5*Math.cos(Math.PI*t/.008)
          : Math.exp(-4.8*decay)*(1-decay**6);
        wave[at+i] += gain*env*(Math.sin(phase)
          + .2*Math.sin(2*phase)*Math.exp(-6.6*t/duration)
          + .04*Math.sin(3*phase)*Math.exp(-9.2*t/duration));
      }
    });
    output = new AudioContext({latencyHint:"interactive"});
    const cue = output.createBufferSource();
    cue.buffer = output.createBuffer(1,wave.length,rate);
    cue.buffer.copyToChannel(Float32Array.from(wave,x=>Math.round(x*32767)/32768),0);
    cue.connect(output.destination);
    cue.onended = close;
    cue.start();
    output.resume().catch(close);
  } catch { close(); } // Missing output must never prevent a recording.
}

function t3AstraWarm() {
  if (!t3AstraTake) {
    try { t3PrepareAstra(); } catch {} // Retry on click, with normal error handling.
  }
}

const T3_NATIVE_VOICE_SELECTOR = [
  'button[aria-label="Record audio"]:enabled',
  'button[aria-label="Start voice input"]:enabled',
  'button[aria-label="Stop voice input"]:enabled',
  'button[aria-label="Retry transcription"]:enabled',
].join(',');

// Resolve the active chat composer on both edges of a standalone Control tap.
// Waiting for keyup leaves Control shortcuts, clicks and scrolling alone.
function t3AstraToggleTarget() {
  if (globalThis.t3VoiceCall?.isActive?.()) return;
  const focus = document.activeElement;
  const visible = el => !el.closest('[inert],[aria-hidden="true"]') &&
    el.checkVisibility({visibilityProperty:true,opacityProperty:true});
  const overlay = 'dialog[open],[data-model-picker-content],[data-slot="dialog-popup"],[data-slot="popover-popup"],[role=menu]';
  if (!focus || focus.closest("input,textarea,select,.xterm,[role=dialog],[role=menu],.t3-vc-dock") ||
      (focus.isContentEditable && !focus.closest('[data-testid="composer-editor"],[data-chat-composer-form]')) ||
      [...document.querySelectorAll(overlay)].some(visible)) return;
  const scope = focus.closest("[data-chat-composer-form],[data-side-chat-pane],[data-chat-column]") || document;
  let forms = scope.matches?.("[data-chat-composer-form]")
    ? [scope]
    : [...scope.querySelectorAll("[data-chat-composer-form]")];
  forms = forms.filter(visible);
  if (forms.length > 1 && scope === document) {
    const main = forms.filter(f => !f.closest("[data-side-chat-pane]"));
    if (main.length === 1) forms = main;
  }
  if (forms.length !== 1) return;
  const form = forms[0];
  // Never fall through to native speech-to-text if the raw-audio recorder owns this composer.
  if (form.querySelector(".t3-astra-mic, .t3-astra-recording, button[data-astra-toggle]")) {
    return [...form.querySelectorAll("button[data-astra-toggle]:enabled")].find(visible);
  }
  return [...form.querySelectorAll(T3_NATIVE_VOICE_SELECTOR)].find(visible);
}

{
  let pending, pendingForm;
  const reset = () => { pending = null; pendingForm = null; };
  window.addEventListener("keydown", event => {
    if (event.key === "Control" && event.repeat) return;
    reset();
    if (event.key === "Control" && event.isTrusted && !event.isComposing && !event.defaultPrevented &&
        !event.metaKey && !event.altKey && !event.shiftKey) {
      pending = t3AstraToggleTarget();
      pendingForm = pending?.closest("[data-chat-composer-form]") || null;
      if (pending?.hasAttribute("data-astra-toggle") && !pending.closest(".t3-astra-recording")) t3AstraWarm();
    }
  }, true);
  window.addEventListener("keyup", event => {
    const button = pending;
    const form = pendingForm;
    reset();
    if (!button || event.key !== "Control" || !event.isTrusted || event.defaultPrevented ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = t3AstraToggleTarget();
    if (target && (target === button || (form && target.closest("[data-chat-composer-form]") === form))) {
      target.click();
    }
  }, true);
  for (const type of ["pointerdown","contextmenu","wheel","blur","pagehide"]) {
    window.addEventListener(type, reset, {capture:true, passive:true});
  }
}

function t3AstraSelected(provider, model, multiple, models) {
  if (multiple != null || !model) return false;
  const list = Array.isArray(models) ? models : [];
  const entry = list.find(item =>
    item && (item.slug === model || (Array.isArray(item.aliases) && item.aliases.includes(model)))
  );
  if (entry?.supportsAudioInput === true) return true;
  if (entry?.supportsAudioInput === false) return false;
  // Antigravity ACP always supports audio/wav even before onSessionStarted sets supportsAudioInput on a host.
  if (provider === "antigravity" && /^(?:gemini-|antigravity-default)/i.test(model)) return true;
  return false;
}

function t3AstraClip(file) {
  return /^(?:Voice prompt [0-9a-f]{8}|recording-\d{13})\.wav$/i.test(file?.name || "");
}

function t3AstraWav(chunks) {
  const size = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
  if (!size) throw new Error("Empty capture");
  const header = new DataView(new ArrayBuffer(44));
  const label = (offset, text) => {
    for (let i = 0; i < text.length; i++) header.setUint8(offset + i, text.charCodeAt(i));
  };
  label(0, "RIFF");
  header.setUint32(4, 36 + size, true);
  label(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true); // Linear PCM
  header.setUint16(22, 1, true);
  header.setUint32(24, 16000, true);
  header.setUint32(28, 32000, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  label(36, "data");
  header.setUint32(40, size, true);
  const stamp = (t3AstraWav.seq = Math.max(Date.now(), (t3AstraWav.seq || 0) + 1));
  return new File([header, ...chunks], "recording-" + stamp + ".wav",
    { type: "audio/wav" });
}

// The composer toolbar is replaced when the turn state changes. Own the take
// outside React and let a replacement for the same draft adopt the live input.
const t3AstraDrafts = new Map();
const t3AstraViews = new Set();
function t3AstraSubscribe(callback) {
  t3AstraViews.add(callback);
  return () => t3AstraViews.delete(callback);
}
function t3AstraShow(owner, state) {
  if (state) t3AstraDrafts.set(owner, state);
  else t3AstraDrafts.delete(owner);
  for (const callback of t3AstraViews) callback();
}

function t3AstraMic({ react: React, owner, attach, notify, limit, disabled, supported }) {
  const h = React.createElement;
  const state = React.useSyncExternalStore(t3AstraSubscribe, () => t3AstraDrafts.get(owner));
  const {phase="idle",seconds=0,device="",file} = state || {};
  const meter = React.useRef(null);
  const view = React.useRef(null);
  React.useLayoutEffect(() => {
    view.current = { attach, notify, meter };
  });
  React.useLayoutEffect(() => {
    const live = t3AstraTake;
    if (live?.owner === owner) {
      clearTimeout(live.detach);
      live.view = view;
    } else if (live && !live.view) {
      live.park();
    }
    return () => {
      const take = t3AstraTake;
      if (take?.view !== view) return;
      take.view = null;
      // Allow a commit that swaps the toolbar, including a short suspense
      // boundary. If the composer really left, stop and retain the WAV here.
      take.detach = setTimeout(() => {
        if (!take.view) take.park();
      }, 300);
    };
  }, [owner]);
  React.useEffect(() => {
    if (supported && navigator.mediaDevices) void t3AstraListInputs();
  }, [supported]);

  async function stage(clip, target) {
    const hold = { phase:"held", file:clip };
    if (!target) return t3AstraShow(owner, hold);
    t3AstraShow(owner, { phase:"saving" });
    try {
      const result = await target.attach([clip]);
      if (result.staged) return t3AstraShow(owner, null);
    } catch {}
    t3AstraShow(owner, hold);
    target.notify("Recording kept in this window. Retry attaching or save the WAV.");
  }

  async function start() {
    if (globalThis.t3VoiceCall?.isActive?.()) return notify("End the active voice call first.");
    if (t3AstraTake) return notify("Finish the current voice recording first.");
    if (t3AstraDrafts.has(owner)) return;
    if (!supported) return notify("This connection doesn’t support audio input. Check for a T3 update.");
    const take = { owner, view, controller: new AbortController() };
    const chunks = [];
    const current = () => t3AstraTake === take;
    const show = patch => {
      if (current()) t3AstraShow(owner, {...t3AstraDrafts.get(owner), ...patch});
    };
    function release() {
      clearTimeout(take.detach);
      clearInterval(take.timer);
      take.controller.abort();
      take.capture.close();
      if (take.started != null) t3AstraChime(false);
      t3AstraTake = null;
    }
    function cancel() {
      if (!current()) return;
      release();
      t3AstraShow(owner, null);
    }
    function fail(message) {
      if (!current()) return;
      cancel();
      take.view?.current.notify(message);
    }
    async function finish() {
      if (!current() || take.stopping || take.started == null) return;
      take.stopping = true;
      clearInterval(take.timer);
      show({phase:"saving"});
      try {
        await take.capture.stop();
      } catch {
        // Even if the final worklet flush failed, keep all earlier frames.
        take.view?.current.notify("Microphone stopped early. Keeping the audio already captured.");
      }
      if (!current()) return;
      if (!chunks.length) return fail("No audio received. Check your microphone in Settings → Voice.");
      const clip = t3AstraWav(chunks);
      take.notes?.(clip);
      release();
      await stage(clip, take.view?.current);
    }

    const { signal } = take.controller;
    take.cancel = () => {
      if (!current() || take.stopping) return;
      t3RequestDiscard(take.started == null ? 0 : performance.now() - take.started, cancel, signal);
    };
    take.finish = finish;
    take.park = () => {
      if (take.started == null) cancel();
      else void finish();
    };
    const keydown = event => {
      if (event.key !== "Escape" || !event.isTrusted || take.stopping || !take.view ||
          document.querySelector('dialog[open],:popover-open,[role="menu"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) take.cancel();
    };
    const levels = new Float32Array(24);
    take.capture = t3AstraCapture({
      onDevice: device => show({device}),
      onLevel(value) {
        const bars = take.view?.current.meter.current?.children;
        if (!current() || !bars) return;
        levels.copyWithin(0, 1);
        levels[levels.length - 1] = Math.min(1, Math.sqrt(value) * 1.3);
        levels.forEach((level, i) => { bars[i].style.height = (2 + Math.round(level * 16)) + "px"; });
      },
      onSamples(samples) {
        if (current()) chunks.push(Int16Array.from(samples, v => Math.round(Math.max(-1, Math.min(1, v)) * 32767)));
      },
      onError() {
        if (!current() || take.stopping) return;
        if (!chunks.length) return fail("Microphone disconnected. Check your input and try again.");
        take.view?.current.notify("Microphone disconnected. Attaching the audio recorded so far.");
        void finish();
      }
    });
    t3AstraTake = take;
    window.addEventListener("keydown", keydown, { capture: true, signal });
    window.addEventListener("pagehide", cancel, { signal });
    show({phase:"opening"});
    try {
      await take.capture.start();
      signal.throwIfAborted();
      take.started = performance.now();
      if (typeof t3Notes !== "undefined") take.notes = t3Notes.startVoice(chunks, signal, t3AstraWav);
      t3AstraChime(true);
      show({phase:"recording"});
      const maxSeconds = Math.min(1199, Math.floor((limit - 44) / 32000) - 1);
      take.timer = setInterval(() => {
        const elapsed = Math.floor((performance.now() - take.started) / 1000);
        if (elapsed !== t3AstraDrafts.get(owner)?.seconds) show({seconds:elapsed});
        if (elapsed >= maxSeconds) {
          take.view?.current.notify("Recording limit reached. Attaching the clip to your draft.");
          void finish();
        }
      }, 250);
    } catch (error) {
      fail(error.name === "NotAllowedError"
        ? "Allow T3 Code under System Settings → Privacy & Security → Microphone."
        : "Couldn’t start recording. Check your microphone in Settings → Voice.");
    }
  }

  const {icon, button} = t3RecorderButtons(h, supported);
  if (phase === "idle") {
    return button("Record voice prompt", start,
      icon("M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3"), disabled, true);
  }
  if (phase === "held") {
    function save() {
      const link = document.createElement("a");
      link.download = file.name;
      link.href = URL.createObjectURL(file);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }
    return h("span", { className:"t3-astra-recording", "aria-label":"Recovered voice prompt", role:"group" },
      button("Discard recovered recording", () => t3RequestDiscard((file.size - 44) / 32, () => {
        if (t3AstraDrafts.get(owner)?.file === file) t3AstraShow(owner, null);
      }, null, true), icon("M6 6l12 12M6 18L18 6")),
      button("Save recording as WAV", save, icon("M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5")),
      h("button", { type:"button", className:"cursor-pointer px-2", disabled:disabled || !supported,
        onClick:() => stage(file, view.current) }, "Attach recording"));
  }
  return t3RecordingBar(h, {phase, seconds, meter, device,
    cancel: () => t3AstraTake?.cancel(), stop: () => t3AstraTake?.finish()});
}

function t3RecorderButtons(h, warm = false) {
  const icon = path => h("svg", { width: 17, height: 17, viewBox: "0 0 24 24", fill: "none",
    stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", "aria-hidden": true }, h("path", { d: path }));
  const button = (label, onClick, content, inactive, toggle = false) => h("button", {
    type: "button", className: "t3-astra-mic", title: toggle ? label + " (Control)" : label,
    "aria-label": label, disabled: inactive,
    "data-astra-toggle": toggle ? "" : undefined, "aria-keyshortcuts": toggle ? "Control" : undefined,
    onPointerEnter: toggle && warm ? t3AstraWarm : undefined,
    onPointerDown: e => e.preventDefault(), onClick
  }, content);
  return {icon, button};
}

function t3NativeRecording({react: React, speech, wave}) {
  const started = speech.recordingStartedAt;
  const [now, setNow] = React.useState(Date.now);
  const latest = React.useRef(speech);
  React.useLayoutEffect(() => { latest.current = speech; });
  React.useLayoutEffect(() => {
    if (started == null) return;
    const controller = new AbortController();
    const take = {started, cancel: () => t3RequestDiscard(Date.now() - started,
      () => latest.current.cancel(), controller.signal)};
    t3NativeTake = take;
    for (const callback of t3AstraViews) callback();
    return () => {
      controller.abort();
      if (t3NativeTake === take) {
        t3NativeTake = null;
        for (const callback of t3AstraViews) callback();
      }
    };
  }, [started]);
  React.useEffect(() => {
    if (started == null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [started]);
  return t3RecordingBar(React.createElement, {
    phase: speech.state.phase, seconds: started == null ? 0 : Math.max(0, Math.floor((now - started) / 1000)),
    wave, raw: speech.rawAudio, cancel: () => started == null ? speech.cancel() : t3NativeTake?.cancel(), stop: () => speech.stop()
  });
}

function t3RecordingBar(h, {phase, seconds, meter, device, wave, raw = true, cancel, stop}) {
  const {icon, button} = t3RecorderButtons(h);
  const clock = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  return h("span", { className: "t3-astra-recording", "aria-label": raw ? "Voice prompt" : "Dictation", role: "group" },
    button("Discard recording (Esc)", cancel, icon("M6 6l12 12M6 18L18 6"), phase === "saving"),
    h("span", { ref: meter, className: "t3-astra-wave", role: "img",
      title: device, "aria-label": device ? "Microphone level · " + device : "Microphone level" },
      wave ?? Array.from({length:24}, (_, key) => h("span", {key}))),
    h("span", { role: "timer" }, phase === "recording" ? clock : phase === "opening" ? "Mic…" : raw ? "Saving…" : "Transcribing…"),
    button(raw ? "Stop and attach recording" : "Stop voice input", stop,
      h("span", { className: "t3-astra-stop" }), phase !== "recording", true));
}
