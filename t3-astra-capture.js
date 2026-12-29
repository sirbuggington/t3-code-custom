// Only the input label and routing status travel over the local connection.
// The microphone stream, worklet and WAV all stay in the T3 renderer.
async function t3WatchAstraRoute(signal, update, mode) {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  // T3 strips the main frame's Origin. A committed child retains t3code://app.
  frame.srcdoc = "<!doctype html><title>Astra microphone routing</title>";
  const loaded = new Promise(resolve => {
    frame.onload = resolve;
    signal.addEventListener("abort", resolve, {once:true});
  });
  const remove = () => frame.remove();
  signal.addEventListener("abort", remove, { once:true });
  document.body.append(frame);
  try {
    await loaded;
    signal.throwIfAborted();
    const url = mode === "call"
      ? "http://127.0.0.1:49674/route?mode=call"
      : "http://127.0.0.1:49674/route";
    const response = await frame.contentWindow.fetch(url, {
      method:"POST", body:"", cache:"no-store", credentials:"omit", redirect:"error",
      referrerPolicy:"no-referrer", signal
    });
    if (!response.ok) throw Error("No microphone route");
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    while (!signal.aborted) {
      const {value,done} = await reader.read();
      if (done) break;
      const lines = (buffer + value).split("\n");
      buffer = lines.pop();
      for (const line of lines) update(JSON.parse(line));
    }
  } catch {
    // The fallback below deliberately does not open an unverified headset.
  } finally {
    signal.removeEventListener("abort", remove);
    remove();
    if (!signal.aborted) update({});
  }
}

function t3AstraInputs(devices, route, preference) {
  const inputs = devices.filter(d => d.kind==="audioinput" && d.deviceId &&
    d.deviceId!=="default" && d.deviceId!=="communications");
  const clean = name => name?.normalize("NFC").replace(/[’‘]/g,"'").replace(/ \((Bluetooth|Built-in)\)$/i,"").trim().toLowerCase();
  const named = name => name && inputs.find(d => clean(d.label)===clean(name));
  const mac = named(route.builtIn) || inputs.find(d => /^(macbook|built-in).*mic/i.test(d.label));
  const wired = named(route.wired);
  const headset = named(route.headset);
  const choices = [];
  if (wired && preference===wired.deviceId) choices.push(wired);
  if (headset) choices.push(headset);
  if (mac) choices.push(mac);
  if (wired && !choices.includes(wired)) choices.push(wired);
  // macOS can hide labels until the first grant. Only request the system
  // default if CoreAudio has independently verified that input.
  if (!choices.length && route.safeDefault && !inputs.some(d=>d.label)) {
    choices.push({deviceId:"",label:"System microphone"});
  }
  return choices;
}

// Resolve the built-in input without opening it. Prepare the silent worklet
// on intent only. Neither Control shortcuts nor hover request mic access.
let t3AstraDevices, t3AstraGraph;
function t3AstraListInputs() {
  return t3AstraDevices ??= navigator.mediaDevices.enumerateDevices().catch(() => {
    t3AstraDevices = null;
    return [];
  });
}
navigator.mediaDevices?.addEventListener("devicechange", () => { t3AstraDevices = null; });

function t3PrepareAstra() {
  if (t3AstraGraph) return t3AstraGraph;
  const context = new AudioContext({sinkId:{type:"none"},latencyHint:"interactive"});
  const graph = {context, ready:Promise.all([context.suspend(),
    context.audioWorklet.addModule(t3AstraAudio.astraPCMWorklet)])};
  const dispose = () => {
    if (t3AstraGraph !== graph) return;
    t3AstraGraph = null;
    context.close().catch(()=>{});
  };
  t3AstraGraph = graph;
  graph.timer = setTimeout(dispose, 8000);
  graph.ready.catch(dispose);
  return graph;
}

function t3AstraCapture({onLevel, onSamples, onDevice, onError}) {
  const devices = navigator.mediaDevices;
  const controller = new AbortController();
  const {signal} = controller;
  const ready = Promise.withResolvers(), flushed = Promise.withResolvers();
  let context, node, source, stream, currentId, preference, graphReady, retry, muteTimer;
  let route = {}, opening, firstFrameTimer;
  let switching = false, dirty = false, failures = 0, stopping = false;
  const stopTracks = media => media?.getTracks().forEach(t=>t.stop());
  const alive = () => stream?.getAudioTracks()[0]?.readyState === "live";
  function close() {
    if (signal.aborted) return;
    stopping = true;
    clearTimeout(retry);
    clearTimeout(muteTimer);
    clearTimeout(firstFrameTimer);
    stopTracks(opening);
    source?.disconnect();
    stopTracks(stream);
    node?.disconnect();
    node?.port.close();
    controller.abort();
    context?.close().catch(()=>{});
    ready.resolve();
    flushed.resolve();
  }

  // Keep one PCM worklet for the whole take. Connect the new input before
  // releasing the old one, and never discard the earlier recorded samples.
  async function refresh(initial=false) {
    if (stopping) return;
    if (switching) { dirty = true; return; }
    switching = true;
    clearTimeout(retry);
    try {
      const list = await (initial ? t3AstraListInputs() : devices.enumerateDevices());
      const inputs = t3AstraInputs(list, route, preference);
      let error;
      for (const input of inputs) {
        if (stopping) return;
        if ((!input.deviceId || currentId===input.deviceId) && alive()) {
          if (!stream.getAudioTracks()[0].muted) return;
          if (inputs.length > 1) continue;
        }
        let next;
        try {
          const audio = {echoCancellation:false};
          if (input.deviceId) audio.deviceId = {exact:input.deviceId};
          next = await devices.getUserMedia({audio});
          if (stopping) { stopTracks(next); return; }
          opening = next;
          try { await graphReady; } finally { opening = null; }
          if (stopping) { stopTracks(next); return; }
          // A verified Bluetooth route may disappear while the OS opens it.
          // Keep the current input until the fresh device list confirms it.
          if (dirty && stream && !t3AstraInputs(list,route,preference).some(d=>d.deviceId===input.deviceId)) {
            stopTracks(next);
            return;
          }
          const track = next.getAudioTracks()[0];
          if (!track || track.readyState==="ended") throw Error("Input unavailable");
          const nextSource = context.createMediaStreamSource(next);
          nextSource.connect(node);
          if (!stream) firstFrameTimer = setTimeout(()=>ready.reject(Error("No audio input")),4000);
          source?.disconnect();
          stopTracks(stream);
          stream = next;
          source = nextSource;
          currentId = input.deviceId || track.getSettings().deviceId;
          failures = 0;
          clearTimeout(muteTimer);
          const changed = () => { if (stream===next) void refresh(); };
          track.addEventListener("ended",changed,{once:true});
          track.addEventListener("mute",()=>{ if (stream===next) muteTimer = setTimeout(changed,500); });
          track.addEventListener("unmute",()=>{ if (stream===next) clearTimeout(muteTimer); });
          onDevice(track.label || input.label);
          if (!input.deviceId) { t3AstraDevices = null; dirty = true; }
          return;
        } catch (err) {
          stopTracks(next);
          if (err.name==="NotAllowedError") throw err;
          error = err;
        }
      }
      if (!stopping && !dirty) throw error || Error("No suitable microphone");
    } catch (error) {
      if (stopping) return;
      if (error.name==="NotAllowedError") {
        dirty = false;
        if (!stream) ready.reject(error);
        else onError();
      } else if (++failures<=4) {
        retry = setTimeout(refresh,250);
      } else if (!stream) ready.reject(error);
      else onError();
    } finally {
      switching = false;
      if (dirty) { dirty = false; void refresh(); }
    }
  }

  return {
    close,
    async start() {
      const graph = t3PrepareAstra();
      t3AstraGraph = null;
      clearTimeout(graph.timer);
      context = graph.context;
      graphReady = graph.ready.then(async () => {
        signal.throwIfAborted();
        node = new AudioWorkletNode(context,"t3-pcm-capture",{channelCount:1});
        node.port.onmessage = ({data}) => {
          if (data==="stopped") return flushed.resolve();
          // Even silence produces meter samples. A live track alone doesn't
          // guarantee that CoreAudio has delivered input to the recorder.
          if (firstFrameTimer && alive() && !stream.getAudioTracks()[0].muted) {
            clearTimeout(firstFrameTimer);
            firstFrameTimer = null;
            ready.resolve();
          }
          if (typeof data==="number") onLevel(data);
          else onSamples(data);
        };
        node.onprocessorerror = onError;
        node.port.postMessage("start");
        node.connect(context.destination);
        await context.resume();
      });
      graphReady.catch(ready.reject);
      // Open a known Mac mic immediately, in parallel with the local route
      // monitor and worklet. Switch only once a better route is verified.
      devices.addEventListener("devicechange",()=>void refresh(),{signal});
      void refresh(true);
      void t3AstraAudio.getAstraMicrophoneId().then(wanted=>{
        preference = wanted;
        if (route.wired) void refresh();
      },()=>{});
      void t3WatchAstraRoute(signal,next => {
        if (stopping) return;
        route = next;
        void refresh();
      });
      await ready.promise;
      signal.throwIfAborted();
    },
    async stop() {
      stopping = true;
      node.port.postMessage("stop");
      const timer = setTimeout(()=>flushed.reject(Error("Audio flush timed out")),2000);
      try { await flushed.promise; }
      finally { clearTimeout(timer); close(); }
    }
  };
}
