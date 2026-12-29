// T3's native message components own the attachment URL, text and action IDs.
const promptFile = file => /^(?:Voice prompt [0-9a-f]{8}|recording-\d{13})\.wav$/i.test(file?.name);
const clock = seconds => Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
const styles = `
.t3-note{
  --hint:color-mix(in srgb,currentColor 65%,transparent);
  --wash:color-mix(in srgb,currentColor 8%,transparent);
  --tone:color-mix(in srgb,var(--t3pc-c,#72aafb) 55%,currentColor);
  display:block;box-sizing:border-box;inline-size:min(32.5rem,76cqw);max-inline-size:100%;
  border-radius:inherit;font-size:14px;line-height:1.45;white-space:normal;text-align:left;
  padding:12px 15px 10px;container-type:inline-size;overflow-wrap:anywhere
}
.t3-note.bg-message{border-radius:16px;box-shadow:inset 0 0 0 1px var(--wash)}
.t3-note button,.t3-simplify{font:inherit;display:inline-flex;align-items:center;justify-content:center;
  cursor:pointer;gap:5px;padding:4px;border:0;border-radius:6px;background:none;color:inherit}
.t3-note button:hover,.t3-simplify:hover{background:color-mix(in srgb,currentColor 8%,transparent)}
.t3-note :is(input,button):focus:not(:focus-visible),.t3-simplify:focus:not(:focus-visible){outline:none;box-shadow:none}
.t3-note button:focus-visible,.t3-simplify:focus-visible{outline:1px solid currentColor}
.t3-note :disabled{opacity:.4;cursor:default}
.t3-note svg,.t3-simplify svg{flex:none}
.t3-simplify{font-size:12px;color:var(--contrast-muted-foreground,var(--muted-foreground));line-height:16px;padding:4px 6px}
.t3-simplify:disabled{cursor:progress}
.t3-simplify[aria-busy=true]{color:var(--foreground);font-variant-numeric:tabular-nums;background:
  linear-gradient(90deg,color-mix(in srgb,currentColor 18%,transparent) var(--done),color-mix(in srgb,currentColor 8%,transparent) var(--done))}
.t3-simple-switch{display:flex;width:fit-content;margin-bottom:10px;padding:2px;border-radius:8px;
  background:color-mix(in srgb,var(--foreground) 8%,transparent)}
.t3-simple-switch button{padding:4px 10px}
.t3-simple-switch [aria-pressed=true]{color:var(--foreground);background:color-mix(in srgb,var(--foreground) 14%,transparent)}
.t3-note-head,.t3-note-controls,.t3-note-line,.t3-note-point,.t3-note-search,.t3-note-tabs{
  display:flex;align-items:center;gap:8px;min-width:0
}
.t3-note-head{justify-content:space-between;height:32px;font-size:12px;color:var(--hint);margin-bottom:7px}
.t3-note-tabs{border-radius:8px;gap:1px;padding:2px;background:color-mix(in srgb,currentColor 9%,transparent)}
.t3-note-tabs button{padding:4px 10px;font-weight:500;color:inherit}
.t3-note-tabs [aria-pressed=true]{background:color-mix(in srgb,currentColor 13%,transparent);color:var(--message-foreground,var(--foreground))}
.t3-note-head>button{padding:7px}
.t3-note-line{min-height:31px;align-items:baseline}
.t3-note-number{color:var(--tone);font-size:12px;font-weight:600;text-align:center;min-width:1.2em;font-variant-numeric:tabular-nums}
.t3-note-line .t3-note-title{flex:1;text-align:left;justify-content:space-between;gap:8px;padding:5px;font-weight:500}
.t3-note-title svg{color:var(--hint);transition:transform .15s}
.t3-note-title[aria-expanded=true] svg{transform:rotate(180deg)}
.t3-note-point{align-items:baseline;padding:1px 0 1px 23px;font-size:13px;color:color-mix(in srgb,currentColor 86%,transparent)}
.t3-note-point:before{content:"•";color:var(--hint)}
.t3-note-point>span{flex:1}
.t3-note .t3-note-time{font-size:12px;font-variant-numeric:tabular-nums;color:var(--hint);min-width:3em;flex:none}
.t3-note button.t3-note-time:hover{color:var(--tone)}
.t3-note-content{display:block}
.t3-note .t3-more{margin:3px 0 0 20px;gap:6px;color:var(--hint);font-size:12px;padding:4px 8px}
.t3-note .t3-more[aria-expanded=true] svg{transform:rotate(180deg)}
.t3-note-pending{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:4px;color:var(--hint)}
.t3-note-text{display:block;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-gutter:stable}
.t3-note-text>span{display:flex;gap:10px;padding:5px 3px;border-radius:6px}
.t3-note-text>span[data-target=true]{background:var(--wash)}
.t3-note-text mark{background:#e8bc6344;color:inherit;border-radius:2px}
.t3-note-text mark[data-active=true]{background:#f7ce73;color:#272011}
.t3-note-search{flex:1;gap:2px}
.t3-note-search input{width:0;flex:1;font:inherit;font-size:13px;padding:3px;background:none;
  border:0;outline:none;box-shadow:none;color:var(--foreground);user-select:text}
.t3-note-search output{font-variant-numeric:tabular-nums}
.t3-note-status{display:block;padding:8px 4px;color:var(--hint);font-size:13px;font-variant-numeric:tabular-nums}
.t3-note-status button{text-decoration:underline}
.t3-note-controls{border-top:1px solid var(--wash);margin-top:9px;padding-top:9px}
.t3-note-controls>button:first-child{padding:6px}
.t3-note-wave{display:block;position:relative;flex:1;height:30px;min-width:0}
.t3-note-wave svg,.t3-note-wave input{width:100%;height:100%;position:absolute;inset:0}
.t3-note-wave input[type=range]{margin:0;opacity:0;cursor:pointer;appearance:none;outline:0;box-shadow:none;touch-action:pan-y}
.t3-note-wave input[type=range]::-webkit-slider-thumb{appearance:none;width:1px;height:30px}
.t3-note-wave:has(input:focus-visible):not(:active){border-bottom:1px solid var(--tone)}
@container(max-width:310px){.t3-note-tabs button{padding:4px 6px}.t3-note-line{gap:3px}.t3-note-point{padding-left:13px}.t3-note-controls{gap:4px}}
`;

const icons = {
  spark: "M10 4l2.4 6.6L19 13l-6.6 2.4L10 22l-2.4-6.6L1 13l6.6-2.4L10 4ZM19 1v6m-3-3h6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  down: "m6 9 6 6 6-6", up: "m6 15 6-6 6 6", close:"m6 6 12 12M18 6 6 18",
  play: "M6 4v16l13-8Z", pause:"M6 4h3v16H6ZM15 4h3v16h-3Z"
};

// The local helper handles speech locally and forwards Simplify text to Terra.
// A committed child keeps the T3 origin
// header intact, just like the separate Astra audio routing helper.
async function local(path, data, signal = AbortSignal.timeout(300000), consume) {
  if (signal.aborted) throw signal.reason;
  const frame = document.createElement("iframe");
  frame.hidden = true;
  let onAbort;
  const ready = new Promise((resolve, reject) => {
    onAbort = () => reject(signal.reason);
    frame.onload = resolve;
    signal.addEventListener("abort", onAbort, {once: true});
  });
  frame.srcdoc = "<!doctype html><title>Local message tools</title>";
  document.body.append(frame);
  try {
    await ready;
    const response = await frame.contentWindow.fetch("http://127.0.0.1:49675/" + path, {
      method: "POST", headers: {"Content-Type": "text/plain"}, body: data,
      cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal
    });
    if (!response.ok) throw Error(response.status===413 ? "Message too long." : "Message helper unavailable.");
    if (consume) return await consume(response);
    return await response.json();
  } finally {
    signal.removeEventListener("abort", onAbort);
    frame.remove();
  }
}

export function warmReading(signal) {
  return local("warm-reading", "1", signal);
}

export function alignReading(words, chunks, signal) {
  return local("align", new Blob([words + "\n", ...chunks]), signal);
}

// Private to this renderer. Deduplicate across virtualized remounts without
// retaining audio, storing transcripts on disk or changing T3's message data.
const notes = new Map();
const replies = new Map();
function remember(cache, key, value) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > 100) cache.delete(cache.keys().next().value);
}
// Start work locally at capture time. Only the original WAV goes into T3.
// Match the decoder's 35-second windows and choose a quiet cut in the last
// five seconds so finishing a long take normally needs just the final window.
const prepared = new Map();
const draftNotes = new WeakMap();
const draftByName = new Map();
function startVoice(chunks, signal, wav) {
  void local("warm","1").catch(()=>{});
  let index = 0, tail = new Int16Array(), offset = 0;
  const parts = [];
  function decode(samples) {
    const base = offset / 16000;
    offset += samples.length;
    parts.push(local("transcribe",wav([samples]))
      .then(rows=>rows.map(row=>({...row,time:row.time+base}))).catch(()=>null));
  }
  const timer = setInterval(()=>{
    let length = tail.length;
    for (let i=index;i<chunks.length;i++) length += chunks[i].length;
    if (length < 36*16000) return;
    const pcm = new Int16Array(length);
    pcm.set(tail);
    let at = tail.length;
    while (index < chunks.length) {
      pcm.set(chunks[index],at);
      at += chunks[index++].length;
    }
    let best = Infinity, cut = 30*16000;
    for (let i=cut;i<35*16000-1600;i+=1600) {
      let power = 0;
      for (let j=i;j<i+1600;j++) power += pcm[j] ** 2;
      if (power < best) { best = power; cut = i; }
    }
    decode(pcm.subarray(0,cut));
    tail = pcm.slice(cut);
  },500);
  signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
  return clip=>{
    clearInterval(timer);
    prepareVoice(clip,async bytes=>{
      if (offset) {
        const start = 44 + offset * 2;
        const remaining = Math.floor((bytes.byteLength - start) / 2);
        if (remaining > 0) decode(new Int16Array(bytes,start,remaining));
        const rows = await Promise.all(parts);
        if (rows.every(Boolean)) return rows.flat();
      }
      return local("transcribe",bytes);
    });
  };
}

function waveform(bytes) {
  const count = Math.max(0, Math.floor((bytes.byteLength - 44) / 2));
  const samples = new Int16Array(bytes,44,count);
  const bars = Array.from({length:104},(_,i)=>{
    const start = Math.floor(samples.length*i/104), end = Math.floor(samples.length*(i+1)/104);
    let sum = 0;
    for (let j=start;j<end;j+=4) sum += samples[j]**2;
    return Math.sqrt(sum/Math.max(1,end-start));
  });
  const peak = Math.max(1,...bars);
  return {bars:bars.map(x=>2+22*Math.sqrt(x/peak)),duration:samples.length/16000};
}

function prepareVoice(file, decode=bytes=>local("transcribe",bytes)) {
  const name = promptFile(file) ? file.name.toLowerCase() : null;
  if (draftNotes.has(file)) return draftNotes.get(file);
  if (name && draftByName.has(name)) return draftByName.get(name);
  const bytes = Promise.resolve().then(()=>file.arrayBuffer());
  const segments = bytes.then(decode);
  const chapters = segments.then(rows=>local("chapters",JSON.stringify(rows)));
  const item = {wave:bytes.then(waveform),segments,chapters};
  draftNotes.set(file,item);
  if (name) remember(draftByName,name,item);
  Promise.all([item.wave,chapters]).then(([,headings])=>{
    if (headings.length===1) item.title = headings[0].title;
  }).catch(()=>{
    draftNotes.delete(file);
    if (name && draftByName.get(name)===item) draftByName.delete(name);
  });
  return item;
}

const voiceKey = (environment,id)=>JSON.stringify([environment,id]);
const voiceNameKey = (environment,name)=>name && voiceKey(environment,"name:"+name.toLowerCase());
async function voiceTitle(items,text) {
  const parts = await Promise.all(items.map(item=>item.segments));
  const lines = parts.flat().map(row=>row.text);
  if (text) lines.unshift(text);
  const chapters = await items[0].chapters.catch(()=>[]);
  const first = chapters[0]?.title;
  if (first && chapters.length===1 && items.length===1 && !text) return first;
  try { return await local("voice-title",JSON.stringify({parts:lines})); }
  catch { return first || lines.join(" ").slice(0,72); }
}

// Associate each draft with its final host, attachment id and random prompt
// filename (the server rewrites upload ids). Never replace the message text.
function sendVoice(start, rename, registry, threads, files, text, request) {
  const {environmentId,input} = request;
  const {threadId,bootstrap,message} = input;
  const jobs = [];
  files.forEach((entry,index)=>{
    const id = message.attachments[index]?.id;
    if (!promptFile(entry) || !id) return;
    const keys = [voiceKey(environmentId,id),voiceNameKey(environmentId,entry.name)].filter(Boolean);
    if (entry.file?.arrayBuffer) {
      const item = prepareVoice(entry.file);
      keys.forEach(key=>remember(prepared,key,item));
      jobs.push(item);
    } else if (bootstrap?.createThread) {
      // A restored draft has an upload id but no File. Use the sent card.
      const pending = Promise.withResolvers();
      keys.forEach(key=>remember(prepared,key,pending));
      jobs.push(pending.promise);
    }
  });
  if (!bootstrap?.createThread || !jobs.length) return start(request);
  const typed = text.trim();
  const ready = !typed && jobs.length===1 && jobs[0].title;
  const pending = ready || "Voice prompt";
  const launch = start({...request,input:{...input,titleSeed:undefined,
    bootstrap:{...bootstrap,createThread:{...bootstrap.createThread,title:pending}}}});
  if (ready) return launch;
  // Don't delay Send for speech or title generation, including background sends.
  const title = Promise.all(jobs).then(items=>voiceTitle(items,typed));
  Promise.all([launch,title]).then(async ([result,value])=>{
    if (result._tag!=="Success" || !value?.trim()) return;
    const atom = threads.threadShellAtom({environmentId,threadId});
    let live = registry.get(atom);
    for (let i=0;!live && i<50;i++) {
      await new Promise(resolve=>setTimeout(resolve,100));
      live = registry.get(atom);
    }
    if (live?.title!==pending || live.titleRenamed || live.titleRegeneration || live.archivedAt || live.deletedAt) return;
    await rename({environmentId,input:{threadId,title:value.trim().slice(0,80)}});
  }).catch(()=>{});
  return launch;
}

const AUDIO_STALL_MS = 15000;
const AUDIO_MAX_MS = 120000;
const AUDIO_RETRY_MS = 1000;

async function fetchAudioOnce(url) {
  const controller = new AbortController();
  let stallTimer = null;
  let reader = null;
  const abort = reason => {
    if (!controller.signal.aborted) controller.abort(Error(reason));
    reader?.cancel().catch(()=>{});
  };
  const touch = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => abort("Audio download stalled"), AUDIO_STALL_MS);
  };
  const maxTimer = setTimeout(() => abort("Audio download timed out"), AUDIO_MAX_MS);
  touch();
  try {
    const res = await fetch(url, {cache: "no-store", signal: controller.signal});
    if (!res.ok) {
      res.body?.cancel?.().catch(()=>{});
      const err = Error("Audio HTTP " + res.status);
      err.status = res.status;
      throw err;
    }
    const encoding = res.headers.get("content-encoding");
    const lengthHeader = !encoding && res.headers.get("content-length");
    const expected = lengthHeader && /^\d+$/.test(lengthHeader.trim()) ? Number(lengthHeader) : NaN;
    const type = res.headers.get("content-type") || "audio/wav";
    let blob, received;
    if (res.body?.getReader) {
      reader = res.body.getReader();
      const chunks = [];
      received = 0;
      while (true) {
        touch();
        const {done, value} = await reader.read();
        if (done) break;
        if (value?.byteLength) {
          chunks.push(value);
          received += value.byteLength;
        }
      }
      blob = new Blob(chunks, {type});
    } else {
      touch();
      const buf = await res.arrayBuffer();
      received = buf.byteLength;
      blob = new Blob([buf], {type});
    }
    if (controller.signal.aborted) throw controller.signal.reason;
    if (Number.isFinite(expected) && expected > 0 && received !== expected) {
      throw Error("Audio truncated");
    }
    if (received < 44) throw Error("Empty audio");
    return blob;
  } finally {
    clearTimeout(stallTimer);
    clearTimeout(maxTimer);
  }
}

async function fetchAudio(getSrc, active) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      if (!active()) throw lastError;
      await new Promise(resolve => setTimeout(resolve, AUDIO_RETRY_MS));
      if (!active()) throw lastError;
    }
    try {
      return await fetchAudioOnce(getSrc());
    } catch (error) {
      lastError = error;
      const status = error?.status;
      if (status && status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429) {
        throw error;
      }
    }
  }
  throw lastError;
}

const voiceQueue = [];
// Count just the remaining audio for a freshly recorded prompt.
// Adjust from successful requests this session, limiting the effect of stalls.
let transcriptionScale = 1;
let analyzing = false;
async function runNext() {
  if (analyzing) return;
  analyzing = true;
  try {
    // Prefer a newly sent recording over older cards mounted during scrolling.
    while (voiceQueue.length) await voiceQueue.pop()();
  } finally { analyzing = false; }
}
function analyze(id, src, keys) {
  const saved = notes.get(id);
  if (saved && !saved.error) {
    saved.src = src;
    return saved;
  }
  const base = saved?.state ? {...saved.state, error: false, preparing: false, deadline: null} : {};
  const job = {src, state: base, listeners: new Set()};
  remember(notes, id, job);
  function update(changes) {
    job.state = {...job.state, ...changes};
    job.listeners.forEach(notify => notify(job.state));
  }
  job.details = async index => {
    const {chapters,segments} = job.state;
    const item = chapters[index];
    if (item.points || item.loading) return;
    const set = patch => update({chapters:job.state.chapters.map((entry,i)=>
      i===index ? {...entry,...patch} : entry)});
    set({loading:true,failed:false});
    try {
      const result = await local("details",JSON.stringify(segments.slice(item.at,item.end)));
      set({loading:false,points:result.map(p=>({...p,at:p.at+item.at}))});
    } catch { set({loading:false,failed:true}); }
  };
  const keyList = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  const cached = keyList.map(k => prepared.get(k)).find(Boolean);
  const run = async () => {
    if (!job.listeners.size) {
      if (notes.get(id) === job) notes.delete(id);
      return;
    }
    let item = cached;
    try {
      update({error:false,preparing:true});
      if (!job.state.segments) {
        if (!item || item.resolve) {
          const blob = await fetchAudio(() => job.src, () => job.listeners.size > 0);
          item = prepareVoice(blob);
          cached?.resolve?.(item);
          if (cached) keyList.forEach(k => remember(prepared, k, item));
        }
        const {duration,bars} = await item.wave;
        const baselineMs = 130 + 10 * (cached?.wave ? Math.min(duration,36) : duration);
        const start = performance.now();
        const deadline = start + Math.ceil(baselineMs * transcriptionScale / 1000) * 1000;
        update({bars,duration,preparing:false,deadline});
        const segments = await item.segments;
        job.headings = item.chapters;
        const ratio = (performance.now()-start) / baselineMs;
        transcriptionScale = .75 * transcriptionScale + .25 * Math.min(3, Math.max(.5,ratio));
        update({segments,deadline:null});
      }
      update({chapters:await (job.headings || local("chapters",JSON.stringify(job.state.segments))),preparing:false});
    } catch (error) {
      cached?.reject?.(error);
      for (const k of keyList) {
        const current = prepared.get(k);
        if (current === cached || current === item) prepared.delete(k);
      }
      job.error = true;
      update({error:true,preparing:false,deadline:null});
    }
  };
  if (cached) queueMicrotask(run);
  else {
    voiceQueue.push(run);
    queueMicrotask(runNext);
  }
  return job;
}

// Map the visible reply to its own request locally. No thread RPC or fork.
const requests = new WeakMap();
function linkRequests(rows) {
  const byRun = new Map();
  for (const {message:m} of rows) {
    if (m?.role==="user" && m.runId && !byRun.has(m.runId))
      byRun.set(m.runId, m.text?.trim().slice(0,1500));
  }
  for (const {message:m} of rows)
    if (m?.role==="assistant" && byRun.has(m.runId)) requests.set(m,byRun.get(m.runId));
  return rows;
}

// One content-free signal for the whole timeline, even if many rows mount at once.
let nextWarm = 0;
function warmSimplify() {
  if (document.hidden || Date.now() < nextWarm) return;
  nextWarm = Date.now() + 60000;
  local("warm-simplify","1",AbortSignal.timeout(10000)).catch(()=>{ nextWarm = 0; });
}

export async function tldr(reply, request, onText, signal = AbortSignal.timeout(30000)) {
  return local("simplify",JSON.stringify({reply,request}),signal,async response=>{
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer="", draft="";
    for (;;) {
      const {done,value} = await reader.read();
      if (done) throw Error("Terra disconnected before finishing.");
      buffer += decoder.decode(value,{stream:true});
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw Error(event.error);
        if (event.text) {
          draft += event.text;
          if (draft.trim()) onText?.(draft.trim());
        }
        if (event.done) {
          if (!draft.trim()) throw Error("Terra returned an empty reply.");
          return draft.trim();
        }
      }
    }
  });
}

const saved = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const save = (key, value) => { try { localStorage.setItem(key,JSON.stringify(value)); } catch {} };
// Waiting for the first words is timed against this model's earlier runs. After
// that, progress follows the text the agent has actually written.
const usualKey = "t3:simplify-times";
const usualTimes = () => saved(usualKey,{});
export function trackProgress(model, length, now = Date.now()) {
  const {wait=2800,write=350} = usualTimes()[model] || {};
  return {model,wait,write,started:now,expected:Math.min(750,length*.85),written:0};
}
export function progress(run, now = Date.now()) {
  const share = 100*Math.min(.9,Math.max(.4,run.wait/(run.wait+run.write)));
  if (run.written) return share+(97-share)*Math.min(1,run.written/run.expected);
  const part = Math.max(0,now-run.started)/run.wait;
  return share*(part<.8 ? part : 1-.2*Math.exp(4-5*part));
}
export function wrote(run, length, now = Date.now()) {
  if (length && !run.written) run.first = now;
  run.written = Math.max(run.written,length);
}
export function finish(run, now = Date.now()) {
  const wait = (run.first ?? now)-run.started, write = now-run.started-wait;
  save(usualKey,{...usualTimes(),
    [run.model]:{wait:Math.round((run.wait+wait)/2),write:Math.round((run.write+write)/2)}});
}

export function messageTools(React, {claimAudio,releaseAudio} = {}) {
  const {createElement:h, useEffect, useLayoutEffect, useRef, useState, useMemo} = React;
  if (!document.getElementById("t3-message-style")) {
    const sheet = document.createElement("style");
    sheet.id = "t3-message-style";
    sheet.textContent = styles;
    document.head.append(sheet);
  }
  const icon = (name,size=15) => h("svg", {viewBox:"0 0 24 24",width:size,height:size,
    fill:["play","pause"].includes(name)?"currentColor":"none",stroke:"currentColor",strokeWidth:1.7,
    strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true}, h("path",{d:icons[name]}));
  const button = (label, action, child, props={}) => h("button", {type:"button",title:label,
    "aria-label":label,onClick:action,...props},child);

  // The assistant body and footer can be mounted separately by the timeline.
  function useReply(id, text) {
    const current = () => {
      const value = replies.get(id);
      return value?.text===text ? value : null;
    };
    return React.useSyncExternalStore(notify => {
      const update = e => { if (e.detail===id) notify(); };
      window.addEventListener("t3:simplify",update);
      return () => window.removeEventListener("t3:simplify",update);
    },current);
  }
  function change(id, record) {
    remember(replies,id,record);
    window.dispatchEvent(new CustomEvent("t3:simplify",{detail:id}));
    return record;
  }
  // T3's own Markdown component draws the short version. Its saved streaming
  // and speech positions belong to the original text, so reset those.
  function Reply({id,text,children}) {
    const state = useReply(id,text);
    const short = state?.result || state?.draft;
    if (!short) return children;
    const choice = (label,show,child) => button(label,()=>change(id,{...replies.get(id),show}),child,
      {className:"t3-simplify","aria-pressed":state.show===show});
    return h(React.Fragment,null,
      h("div",{className:"t3-simple-switch",role:"group","aria-label":"Reply version"},
        choice("Show simple version",true,h(React.Fragment,null,icon("spark",14),"Simple")),
        choice("Show original reply",false,"Original")),
      // Separate keys keep each version's streaming state to itself.
      React.cloneElement(children,state.show ? {key:"simple",text:short,isStreaming:!state.result,
        streamingId:id+":simple",speechOffsets:false,lineBreaks:false} : {key:"original"}));
  }
  // Copy and Read aloud use the version on screen, once it is finished.
  function Shown({id,text,native,props}) {
    const state = useReply(id,text);
    if (!state?.show) return native;
    return state.result ? React.cloneElement(native,props(state.result)) : null;
  }
  function Progress({run}) {
    const [shown,show] = useState(()=>progress(run));
    useEffect(() => {
      // Glide between updates and never move backwards.
      const timer = setInterval(()=>show(old=>old+Math.max(0,progress(run)-old)*.35),100);
      return () => clearInterval(timer);
    },[run]);
    const done = Math.floor(shown)+"%";
    return button("Simplifying",undefined,h(React.Fragment,null,icon("spark",14),"Simplifying ",done),
      {title:"Waiting is estimated. Writing follows the agent's text.",className:"t3-simplify",
        disabled:true,"aria-busy":true,style:{"--done":done}});
  }
  async function simplify(id, text, message) {
    const run = trackProgress("terra-6.1-warm",text.length);
    const mine = () => replies.get(id)?.run===run;
    change(id,{text,busy:true,run});
    try {
      const result = await tldr(text,requests.get(message),draft=>{
        wrote(run,draft.length);
        const now = replies.get(id);
        if (mine() && now.draft!==draft) change(id,{...now,draft,show:now.draft?now.show:true});
      });
      finish(run);
      nextWarm = 0;
      warmSimplify();
      if (mine()) change(id,{text,result,show:replies.get(id).show ?? true});
    } catch (error) {
      if (mine()) change(id,{text,error:error?.name==="TimeoutError" ? "Terra timed out." : error?.message || "Simplify failed."});
    }
  }
  function Simplify({id,text,message}) {
    const state = useReply(id,text);
    useEffect(() => {
      if (state?.result || state?.busy) return;
      warmSimplify();
      window.addEventListener("focus",warmSimplify);
      return () => window.removeEventListener("focus",warmSimplify);
    },[id,state?.result,state?.busy]);
    function toggle() {
      if (state?.result) return change(id,{...state,show:!state.show});
      if (!replies.get(id)?.busy) return simplify(id,text,message);
    }
    if (state?.busy) return h(Progress,{run:state.run});
    // The switch above the short version takes over from here.
    if (state?.show) return null;
    const label = state?.error ? "Retry Simplify" : "Simplify";
    return button(label,toggle,h(React.Fragment,null,icon("spark",14),label,state?.error && h("span",{role:"alert"},state.error)),{
      title: state?.error?state.error+" Click to retry.":"Simplify with GPT-6.1 Terra Medium (Fast)",
      className:"t3-simplify",onPointerEnter:warmSimplify,onFocus:warmSimplify
    });
  }

  function Player({src,bars,duration,preload="none",onOpen}) {
    const audio = useRef(null);
    const pendingSeek = useRef(null);
    const [playing,play] = useState(false);
    const [time,seek] = useState(0);
    const [length,setLength] = useState(0);
    const [failed,fail] = useState(false);
    useLayoutEffect(()=>{
      const player = audio.current;
      if (player && releaseAudio) return ()=>releaseAudio(player);
    },[]);
    useEffect(()=>{
      pendingSeek.current = null;
      fail(false);
    },[src]);
    const total = length || duration || 0;
    function toggle() {
      const player = audio.current;
      if (!player) return;
      if (player.paused) {
        if (globalThis.t3VoiceCall?.isActive?.()) {
          globalThis.t3VoiceCall.notifyBlocked?.();
          return;
        }
        if (pendingSeek.current !== null && player.readyState >= 1) {
          player.currentTime = pendingSeek.current;
          pendingSeek.current = null;
        }
        player.play().catch(err=>{if (err.name!=="AbortError") fail(true);});
      }
      else player.pause();
    }
    return h("span",{className:"t3-note-controls"},
      h("audio",{ref:audio,src,preload,onPlay:e=>{
        claimAudio?.(e.currentTarget);
        play(true);
      },onPause:()=>play(false),
        onError:()=>fail(true),onEnded:()=>{play(false);seek(0);},
        onLoadedMetadata:e=>{
          if (Number.isFinite(e.target.duration)) setLength(e.target.duration);
          if (pendingSeek.current !== null) {
            const target = Number.isFinite(e.target.duration)
              ? Math.min(pendingSeek.current, e.target.duration)
              : pendingSeek.current;
            e.target.currentTime = target;
            pendingSeek.current = null;
          }
        },
        onTimeUpdate:e=>{if (pendingSeek.current === null) seek(e.target.currentTime);}}),
      failed?button("Open audio",onOpen,"Open audio"):
        button(playing?"Pause recording":"Play recording",toggle,icon(playing?"pause":"play",16)),
      h("span",{className:"t3-note-wave"},
        h("svg",{viewBox:"0 0 312 30",preserveAspectRatio:"none","aria-hidden":true},
          (bars || Array(104).fill(3)).map((value,i) => h("rect",{key:i,x:i*3,y:15-value/2,width:2,height:value,
            rx:1,fill:i*total<104*time?"var(--tone)":"currentColor",opacity:i*total<104*time?1:.45}))),
        h("input",{type:"range",min:0,max:total||1,step:"any",value:time,disabled:!total||failed,
          "aria-label":"Seek in recording","aria-valuetext":clock(time)+" of "+clock(total),
          onChange:e=>{
            const pos=e.target.valueAsNumber;
            seek(pos);
            const player=audio.current;
            if (!player) return;
            if (player.readyState>=1) {
              pendingSeek.current=null;
              player.currentTime=pos;
            } else {
              pendingSeek.current=pos;
            }
          }})),
      button("Open original recording",onOpen,time>0?clock(time)+" / "+clock(total):clock(total),{className:"t3-note-time"}));
  }

  function TranscriptionTime({deadline}) {
    // The deadline belongs to the job so scrolling away and back never resets it.
    const remaining = () => Math.ceil((deadline - performance.now()) / 1000);
    const [seconds,setSeconds] = useState(remaining);
    useEffect(()=>{
      const tick = () => {
        const left = remaining();
        setSeconds(left);
        if (left <= 0) clearInterval(timer);
      };
      const timer = setInterval(tick, 250);
      tick();
      return ()=>clearInterval(timer);
    },[deadline]);
    return h("span",{role:"timer"},seconds>0
      ? "Transcribing · about "+seconds+"s left"
      : "Still transcribing · taking longer than estimated");
  }

  function Voice({id,clip,attachment,nameKey}) {
    const {src,onOpen,variant} = clip;
    const [data,setData] = useState(()=>notes.get(id)?.state || {});
    const [attempt,retry] = useState(0);
    const [opened,expand] = useState([]);
    const [all,setAll] = useState(false);
    const [tab,setTab] = useState("Summary");
    const [search,find] = useState(false);
    const [query,type] = useState("");
    const [cursor,step] = useState(0);
    const [target,point] = useState(null);
    const [height,resize] = useState(160);
    const area = useRef(null);
    const magnifier = useRef(null);
    const {segments,chapters} = data;
    const showingText = search || tab==="Transcript";
    useEffect(()=>{
      const job = analyze(id,src,[attachment,nameKey]);
      job.listeners.add(setData);
      setData(job.state);
      return ()=>job.listeners.delete(setData);
    },[id,src,attempt,attachment,nameKey]);
    const hits = useMemo(()=>{
      const results = [];
      if (search && query.trim() && segments) {
        const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
        const re = new RegExp(escaped,"gi");
        segments.forEach((row,i)=>{
          for (const match of row.text.matchAll(re)) results.push({row:i,start:match.index,end:match.index+match[0].length});
        });
      }
      return results;
    },[segments,search,query]);
    useLayoutEffect(()=>{
      const box = area.current;
      if (!showingText || !box) return;
      const node = box.querySelector(search?"mark[data-active=true]":"[data-target=true]");
      if (node) box.scrollTop += node.getBoundingClientRect().top-box.getBoundingClientRect().top-12;
      else box.scrollTop = 0;
    },[showingText,search,cursor,hits,target]);
    function measure() {
      if (!showingText && area.current) resize(Math.max(136,Math.min(340,area.current.offsetHeight)));
    }
    function show(next, at=null) {
      measure();
      point(at);
      setTab(next);
    }
    function close() {
      find(false);type("");step(0);
      requestAnimationFrame(()=>magnifier.current?.focus({preventScroll:true}));
    }
    function move(by) {
      if (hits.length) step((cursor+by+hits.length)%hits.length);
    }
    const controls = search ? h("span",{className:"t3-note-search"},
      icon("search"),
      h("input",{autoFocus:true,placeholder:"Find in recording",value:query,"aria-label":"Find in transcript",
        onChange:e=>{type(e.target.value);step(0);},
        onKeyDown:e=>{
          e.stopPropagation();
          if (e.key==="Escape") {e.preventDefault();close();}
          if (e.key==="Enter") {e.preventDefault();move(e.shiftKey?-1:1);}
        }}),
      h("output",null,query.trim()?hits.length?(cursor+1)+" / "+hits.length:"0 / 0":""),
      button("Previous match",()=>move(-1),icon("up"),{disabled:!hits.length}),
      button("Next match",()=>move(1),icon("down"),{disabled:!hits.length}),
      button("Close search",close,icon("close"))) :
      h(React.Fragment,null,h("span",{className:"t3-note-tabs"},["Summary","Transcript"].map(label=>
        button(label,()=>show(label),label,{key:label,"aria-pressed":tab===label}))),
      button("Search transcript",()=>{measure();find(true);},icon("search",16),{ref:magnifier,disabled:!segments}));
    const timestamp = at => {
      const label = clock(segments[at].time);
      return button("Go to "+label+" in transcript",()=>show("Transcript",at),label,{className:"t3-note-time"});
    };
    function chapter({title,points,at,failed},i) {
      const open = opened.includes(i);
      function toggle() {
        expand(open?opened.filter(n=>n!==i):[...opened,i]);
        if (!open && !points) notes.get(id)?.details(i);
      }
      return h("span",{key:at},
        h("span",{className:"t3-note-line"},
          h("span",{className:"t3-note-number"},i+1),
          points?.length!==0 ? button(title,toggle,
            h(React.Fragment,null,title,icon("down",13)),{className:"t3-note-title","aria-expanded":open}) :
            h("span",{className:"t3-note-title"},title),
          timestamp(at)),
        open && (points ? points.map((p,j)=>h("span",{className:"t3-note-point",key:j},h("span",null,p.text),timestamp(p.at))) :
          h("span",{className:"t3-note-point",role:"status"},failed?
            button("Retry details",()=>notes.get(id)?.details(i),"Retry details"):"Loading details…")));
    }
    let hit = 0;
    function passage({text,time},i) {
      const pieces = [];
      let pos = 0;
      while (hits[hit]?.row===i) {
        const {start,end} = hits[hit];
        pieces.push(text.slice(pos,start),h("mark",{key:start,"data-active":cursor===hit},text.slice(start,end)));
        pos = end;
        hit++;
      }
      pieces.push(text.slice(pos));
      return h("span",{key:i,"data-target":!search&&target===i},
        h("span",{className:"t3-note-time"},clock(time)),h("span",null,pieces));
    }
    const status = h("span",{className:"t3-note-status",role:"status"},data.error?
      h(React.Fragment,null,segments?"Summary unavailable. ":"Transcription unavailable. ",
        button("Retry",()=>retry(n=>n+1),"Retry")):
      segments?"Organizing chapters…":
      data.deadline?h(TranscriptionTime,{deadline:data.deadline}):
      data.preparing?"Preparing recording…":"Waiting to transcribe…");
    return h("span",{className:"t3-note"+(variant==="bubble"?" bg-message":""),dir:"ltr",
        role:"group","aria-label":"Voice prompt"},
      h("span",{className:"t3-note-head"},controls),
      showingText && segments ?
        h("span",{ref:area,className:"t3-note-text",tabIndex:0,style:{maxHeight:height}},segments.map(passage)):
        h("span",{ref:area,className:"t3-note-content"},
          chapters ? (all?chapters:chapters.slice(0,3)).map(chapter) : status,
          !chapters && segments && h("span",{className:"t3-note-pending"},segments[0].text),
          chapters?.length>3 && button(all?"View less":"View more",()=>setAll(!all),
            h(React.Fragment,null,all?"View less":"View more",icon("down",13)),
            {className:"t3-more","aria-expanded":all})),
      h(Player,{src,onOpen,bars:data.bars,duration:data.duration,preload:data.error?"metadata":"none"}));
  }

  return {
    startVoice, sendVoice, linkRequests,
    voiceOnly(text,files) {
      return !text.trim() || (text.trim()==="Please respond to my recorded voice prompt." && files.every(promptFile));
    },
    voice(file,native) {
      if (!promptFile(file) || file.resource?._tag!=="attachment" || !native.props.src || native.props.failed) return native;
      const id = JSON.stringify([file.environmentId,file.resource.attachmentId,native.props.revision]);
      return h(Voice,{key:id,id,clip:native.props,
        attachment:voiceKey(file.environmentId,file.resource.attachmentId),
        nameKey:voiceNameKey(file.environmentId,file.name)});
    },
    body(id,text,native) {
      return h(Reply,{id,text},native);
    },
    copy(id,native) {
      const {message} = native.props;
      return h(Shown,{id,text:message.text,native,props:text=>({message:{...message,text}})});
    },
    actions(native,message) {
      const {id,text} = native.props;
      return h(React.Fragment,null,
        h(Shown,{id,text,native,props:text=>({id:id+":simple",text})}),
        h(Simplify,{id,text,message}));
    }
  };
}
