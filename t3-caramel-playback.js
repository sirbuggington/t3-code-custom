// Bounded, local diagnostics for this window. Never log prompts, identifiers,
// audio, device labels or credentials.
function t3VoiceEvent(event, stats={}) {
  const history = window.t3VoiceDiagnostics ??= [];
  if (history.length>=80) history.shift();
  history.push({event, atMs:Math.round(performance.now()), ...stats});
}

const t3CueCache = new WeakMap();
function t3EdgeCues(block, matches, cue) {
  if (t3CueCache.has(block)) return t3CueCache.get(block);
  const words = matches();
  let first, last;
  for (let i=0; i<words.length && first===undefined; i++) first = cue(words[i]);
  for (let i=words.length-1; i>=0 && last===undefined; i--) last = cue(words[i]);
  const result = [first,last];
  t3CueCache.set(block,result);
  return result;
}

function t3LocalWords(text, offset, rate) {
  const words = [];
  const segments = new Intl.Segmenter(undefined, {granularity:'word'});
  for (const {segment, index, isWordLike} of segments.segment(text)) {
    if (!isWordLike) continue;
    const syllables = (segment.match(/[aeiouy]+/gi) || []).length;
    const weight = .09 + Math.min(16,segment.length)*.026 + Math.max(1,syllables)*.05;
    words.push({start:index+offset, end:index+offset+segment.length, weight, gap:0, at:0});
  }
  for (let i=0; i<words.length-1; i++) {
    const between = text.slice(words[i].end-offset,words[i+1].start-offset);
    words[i].gap = /[.!?。！？\n]/u.test(between) ? .31 : /[,;:，、；：—]/u.test(between) ? .15 : 0;
  }

  // Fit in speech time. Keep the pauses in the audio clock, but don't
  // distribute their duration among the words on either side.
  const gaps = [];
  let omitted = 0;
  let frames = 0, quiet = 0, energy = 0, windowSize = 0, onset, duration = 0;
  let anchors = [];
  const prefix = [0];
  for (const word of words) prefix.push(prefix.at(-1)+word.weight);
  function align(complete) {
    const n = words.length;
    const start = onset ?? 0;
    const end = (frames-quiet)/rate;
    const voiced = end-start-omitted;
    let pace = complete && voiced>0 && n ? voiced/prefix[n] : 1;
    let first = 0, from = start, speech = 0, gapIndex = 0;
    function fit(last,j,until) {
      const scale = until===undefined ? pace : (until-speech)/(prefix[last]-prefix[first]);
      let at = from;
      for (let i=first; i<last; i++) {
        while (gapIndex<j && gaps[gapIndex].begin<=at+.035) {
          const gap = gaps[gapIndex++];
          at = gap.end + Math.max(0,at-gap.begin);
        }
        words[i].at = at;
        at += scale*words[i].weight + (until===undefined ? words[i].gap : 0);
      }
      return at;
    }
    // Anchor sentence and clause boundaries to detected rests. Refit from
    // scratch when generation ends, so an early pace guess cannot persist.
    for (let k=0;k<gaps.length;k++) {
      const gap = gaps[k], length = gap.end-gap.begin;
      const elapsed = gap.speech-speech;
      if (elapsed<.09) continue;
      // Short rests are useful for fast speakers, but can occur inside
      // words too. Require closer timing and prefer a better nearby rest.
      let best = .4 + 7*length, split = first;
      const next = gaps[k+1];
      for (let i=first; i<n-1; i++) {
        const expected = (prefix[i+1]-prefix[first])*pace;
        if (expected>elapsed*2) break;
        if (!words[i].gap) continue;
        const distance = Math.abs(elapsed-expected);
        if (next && next.speech-speech<expected*1.6 &&
            Math.abs(next.speech-speech-expected)<distance*(next.end-next.begin>=length ? 1.1 : .78)) continue;
        const cost = distance/(.18+expected*.11);
        if (cost<best) { best=cost; split=i+1; }
      }
      if (split===first) continue;
      fit(split,k,gap.speech);
      if (!complete && split-first>=3) {
        const measured = elapsed/(prefix[split]-prefix[first]);
        pace = .25*pace+.75*Math.max(.55,Math.min(1.6,measured));
      }
      first = split;
      from = gap.end;
      gapIndex = k+1;
      speech = gap.speech;
      if (complete) pace = (voiced-speech)/(prefix[n]-prefix[first]);
    }
    duration = fit(n,gaps.length,complete ? voiced : undefined);
    // Keep measured starts fixed as new pauses arrive. Interpolate unmatched
    // words (numbers, abbreviations) using their relative local durations.
    if (anchors.length) {
      let next = 0, guess = 0, actual = 0;
      for (const [i,t] of anchors) {
        const old = words[i].at;
        const scale = (t-actual) / Math.max(.001,old-guess);
        while (next<i) {
          words[next].at = actual+(words[next].at-guess)*scale;
          next++;
        }
        words[i].at = t;
        next = i+1;
        guess = old;
        actual = t;
      }
      const scale = complete ? (frames/rate-actual)/Math.max(.001,duration-guess) : 1;
      for (;next<n;next++) words[next].at = actual+(words[next].at-guess)*scale;
    }
  }
  align(false);
  function samples(pcm) {
    // Carry the unfinished 10 ms window across arbitrary HTTP packet cuts.
    for (let i=0; i<pcm.length; i++) {
      energy += pcm[i]*pcm[i];
      if (++windowSize<rate*.01) continue;
      if (energy < 155*155*windowSize) quiet += windowSize;
      else {
        if (onset===undefined) onset=frames/rate;
        else if (quiet>=rate*.03) {
          const begin = (frames-quiet)/rate;
          gaps.push({begin, end:frames/rate, speech:begin-onset-omitted});
          omitted += quiet/rate;
          align(false);
        }
        quiet = 0;
      }
      frames += windowSize;
      energy = windowSize = 0;
    }
  }
  function finish() {
    frames += windowSize;
    if (onset!==undefined) align(true);
    duration = frames/rate;
  }
  function indexAt(seconds) {
    let lo=0, hi=words.length;
    while (lo<hi) {
      const mid = (lo+hi)>>1;
      if (words[mid].at <= seconds) lo=mid+1;
      else hi=mid;
    }
    return lo-1;
  }
  function calibrate(points,complete) {
    if (!Array.isArray(points) || points.length<2 || !points.every(([i,t],k)=>
      Number.isInteger(i) && i>=0 && i<words.length && Number.isFinite(t) && t>=0 && t<frames/rate &&
      (!k || (i>points[k-1][0] && t>points[k-1][1])))) return false;
    anchors = points;
    align(complete);
    if (complete) duration = frames/rate;
    return true;
  }
  return {samples, finish, calibrate, indexAt, words,
    get quiet() { return quiet/rate; }, get duration() { return duration; }};
}

const t3VoiceSpeedKey = 't3.readAloud.caramel.fastSpeed';
const t3ValidSpeed = n => Number.isFinite(n) && n>=.75 && n<=3;
function t3VoiceSpeed(base) {
  const fast = Number(localStorage.getItem(t3VoiceSpeedKey));
  return t3ValidSpeed(fast) ? fast : t3ValidSpeed(base) ? base : 1;
}
// Short, sentence-aligned requests let a seek bypass the unvisited middle of
// a message. Parts are indexed in T3's cleaned text, even for Read from here.
function t3VoiceBook(text, rate) {
  const parts = [];
  function section(start,end) {
    const timing = t3LocalWords(text.slice(start,end),start,rate);
    return {start,end,timing,duration:timing.duration || .5,frames:0,chunks:[],done:false};
  }
  // Prefer a complete sentence over cutting the next one in half. Keep
  // offsets in the source string, even when it contains links or code.
  const sentences = new Intl.Segmenter('en', {granularity:'sentence'});
  let start = 0;
  for (const {index,segment} of sentences.segment(text)) {
    if (index>start && index+segment.length-start>205) {
      parts.push(section(start,index));
      start = index;
    }
    while (index+segment.length-start>240) {
      const span = text.slice(start,start+210);
      const clause = [...span.matchAll(/[,;:—]\s+/gu)].at(-1);
      const space = span.lastIndexOf(' ');
      const size = clause && clause.index>=70 ? clause.index+clause[0].length :
        space>=70 ? space+1 : 210;
      parts.push(section(start,start+size));
      start += size;
    }
    if (index+segment.length-start>=100 && text.length-index-segment.length>=28) {
      parts.push(section(start,index+segment.length));
      start = index+segment.length;
    }
  }
  if (start<text.length || !parts.length) parts.push(section(start,text.length));
  function layout() {
    let at = 0;
    for (const part of parts) {
      part.at = at;
      at += part.duration;
    }
    return at;
  }
  // Cut only at word boundaries. On interruption keep the received PCM
  // and resume later from the estimated next word, without repeating the prefix.
  function split(part, at, joinShort=false) {
    if (at<=part.start || at>=part.end) return part;
    const index = parts.indexOf(part)+1;
    const after = parts[index];
    const join = joinShort && part.end-at<95 && after && !after.frames && after.end-at<=240;
    const next = section(at,join ? after.end : part.end);
    parts.splice(index,join ? 1 : 0,next);
    part.end = at;
    part.timing = t3LocalWords(text.slice(part.start,at),part.start,rate);
    part.duration = part.timing.duration;
    return next;
  }
  function seal(part, partial=false) {
    if (!part.frames) return;
    const length = part.frames/rate;
    if (partial) {
      const i = part.timing.indexAt(length);
      const next = part.timing.words[Math.max(1,i+1)];
      if (next) {
        split(part,next.start);
        for (const chunk of part.chunks) part.timing.samples(chunk);
      }
    }
    part.done = true;
    part.timing.finish();
    part.duration = length;
  }
  return {text,parts,layout,split,seal};
}

// Compare delivery only after word accuracy. Uses exact word spans when
// available to catch slurred/stretched words, unprompted mid-clause stalls,
// in-gap breaths/laughs, and real loudness spikes (post-Voicing).
function t3Delivery(words, points, pcm, rate, spans, leadGap, tailGap) {
  const items = Array.isArray(spans) && spans.length >= 2 ? spans : null;
  const src = items || points;
  const pace = [], levels = [];
  let pausePen = 0, gapNoisePen = 0;

  function rmsDb(aSec, bSec) {
    const a = Math.max(0, Math.round(aSec * rate));
    const b = Math.min(pcm.length, Math.round(bSec * rate));
    if (b - a < Math.round(rate * .015)) return -90;
    let p = 0;
    for (let j = a; j < b; j++) p += pcm[j] * pcm[j];
    return 10 * Math.log10(Math.max(1e-9, p / ((b - a) * 32768 * 32768)));
  }

  for (let k = 0; k < src.length; k++) {
    const row = src[k];
    const i = row[0], from = row[1];
    const nextRow = src[k + 1];
    const to = items ? row[2] : (nextRow ? nextRow[1] : pcm.length / rate);
    if (!(to > from) || !words[i]) continue;
    if (items) {
      pace.push(Math.log2(Math.max(.02, to - from) / words[i].weight));
      if (nextRow && nextRow[0] === i + 1) {
        const gap = nextRow[1] - to;
        if (!words[i].gap && gap > .22) pausePen += Math.min(1.5, (gap - .22) * 3.0);
        else if (words[i].gap >= .30 && gap < .07) pausePen += (.07 - gap) * 5.0;
        if (gap > .09) {
          const gdb = rmsDb(to + .025, nextRow[1] - .025);
          if (gdb > -30) gapNoisePen += (gdb + 30) * .08;
        }
      }
    } else if (nextRow && nextRow[0] === i + 1 && !words[i].gap) {
      pace.push(Math.log2((to - from) / words[i].weight));
    }
    // Strongest 40 ms per word so a trailing pause doesn't count as a fade.
    const block = Math.round(rate * .04), end = Math.min(pcm.length, Math.round(to * rate));
    let peak = 1;
    for (let j = Math.max(0, Math.round(from * rate)); j < end;) {
      const stop = Math.min(j + block, end);
      let power = 0;
      for (; j < stop; j++) power += pcm[j] * pcm[j];
      peak = Math.max(peak, power / block);
    }
    levels.push(10 * Math.log10(peak));
  }
  const firstStart = src[0]?.[1] ?? 0;
  if (firstStart > .14 && rmsDb(0, firstStart - .02) > -32) gapNoisePen += 1.2;
  else if (leadGap > .12 && rmsDb(0, leadGap - .02) > -32) gapNoisePen += .5;
  if (items && src[0]?.[0] === 0 && words[0] && (src[0][2] - src[0][1]) > Math.max(.32, words[0].weight * 2.1)) {
    gapNoisePen += .9;
  }
  if (tailGap > .18 && rmsDb(pcm.length / rate - tailGap + .02, pcm.length / rate) > -32) gapNoisePen += .4;

  if (pace.length < 2) return 2;
  const sortedPace = [...pace].sort((a, b) => a - b);
  const medPace = sortedPace[sortedPace.length >> 1];
  const outlierPen = pace.reduce((s, r) => s + Math.max(0, Math.abs(r - medPace) - 1.15), 0) / pace.length;

  const local = [];
  for (let i = 0; i + 4 <= pace.length; i++) local.push((pace[i] + pace[i+1] + pace[i+2] + pace[i+3]) / 4);
  const mean = local.length ? local.reduce((a, b) => a + b, 0) / local.length : medPace;
  const drift = local.length ? Math.sqrt(local.reduce((a, b) => a + (b - mean) ** 2, 0) / local.length) : 0;

  let levelPen = 0;
  if (levels.length >= 2) {
    const sortedLvl = [...levels].sort((a, b) => a - b);
    const median = sortedLvl[sortedLvl.length >> 1];
    const devs = levels.map(x => Math.max(0, Math.abs(x - median) - 4.5)).sort((a, b) => b - a);
    levelPen += (devs[0] + (devs[1] || 0)) * .08;
    for (let k = 1; k < levels.length; k++) {
      const jmp = Math.abs(levels[k] - levels[k - 1]);
      if (jmp > 6.5) levelPen += (jmp - 6.5) * .05;
    }
  }
  return drift + Math.max(0, -.35 - mean) + outlierPen * .8 + pausePen * .5 + gapNoisePen + levelPen;
}

function t3Playback(book,offset,rate,name,speed,port,generate,fail,finished,align) {
  const {parts,layout,split,seal} = book;
  const listeners = new Set(), wordListeners = new Set(), meters = new Set();
  const jobs = new Map();
  let duration = layout(), current, tail, endTimer, lastFrame = -1;
  let origin = 0, position = 0, seekId = 0, waiting = false, paused = true, held = false;
  let played = 0, stoppedAt = 0, stalls = 0;
  let closed = false, snapshot, aligning = Promise.resolve();
  function update() {
    const ranges = [];
    let done = true;
    for (const part of parts) {
      if (!part.done) done = false;
      if (!part.frames) continue;
      const end = part.at+part.frames/rate;
      if (ranges.length && part.at<=ranges.at(-1)[1]+.001) ranges.at(-1)[1] = end;
      else ranges.push([part.at,end]);
    }
    snapshot = {position,duration,speed,done,waiting,ranges};
    for (const notify of listeners) notify();
  }
  function cursor(at, reset=false) {
    position = Math.max(0,Math.min(duration,at));
    const part = parts.findLast(p=>p.at<=position);
    const word = part.timing.words[part.timing.indexAt(position-part.at)];
    // A corrected alignment can move estimates. Don't replay highlights
    // for words we've already heard. Only an explicit seek can move back.
    if (reset || (word && (!current || word.start>current.start))) {
      current = word;
      for (const notify of wordListeners) notify(word || null);
    }
  }
  function alignPart(part) {
    if (!align || part.aligned || part.aligning || part.timing.words.length<3) return;
    const id = seekId;
    part.aligning = true;
    aligning = aligning.then(async () => {
      const complete = part.done, timing = part.timing, frames = part.frames;
      try {
        if (closed || id!==seekId) return;
        const start = performance.now();
        const points = await align(part);
        if (closed || id!==seekId || timing!==part.timing) return;
        if (!timing.calibrate(points,part.done)) return t3VoiceEvent('timing fallback');
        part.aligned = complete;
        t3VoiceEvent('aligned', {ms:Math.round(performance.now()-start),words:points.length,complete});
      } catch {
        if (!closed) t3VoiceEvent('timing fallback');
      } finally {
        part.aligning = false;
        if (!complete && !closed && id===seekId &&
            (part.done || (part.frames!==frames && timing.quiet>=.15))) alignPart(part);
      }
    });
  }
  function cancelRequests(keep) {
    for (const [part,job] of jobs) {
      if (part===keep) continue;
      jobs.delete(part);
      clearTimeout(job.timer);
      job.controller.abort();
      seal(part,true);
    }
    duration = layout();
  }
  function completePart(part) {
    jobs.delete(part);
    seal(part);
    duration = layout();
    alignPart(part);
    if (part===tail && part===parts.at(-1)) port.postMessage('end');
  }
  const slack = part => (part.at-Math.max(played,stoppedAt))/speed;
  // Extra takes are only for sections that aren't due yet. Ask for fewer as
  // the queue gets shorter, or when this Mac turns out to be busy.
  let throughput = 3.6; // Effective single-stream RTF (seconds of audio per second).
  function takesFor(part) {
    if (!align || waiting || stalls || part===tail || part.timing.words.length<4) return 0;
    // Shared-prefill GPU batching scales sublinearly (~1 + 0.38*(n-1)), and server
    // pre-ranks down to top 3 takes so Cohere cost stays bounded.
    for (let n=4; n>1; n--) if (part.duration*(1+.38*(n-1))/throughput+.35+1.5 < slack(part)) return n;
    return 0;
  }
  async function steadiest(part, readings, job) {
    let best = {pcm:readings[0],errors:Infinity,score:Infinity};
    for (let r=0; r<readings.length; r++) {
      const pcm = readings[r];
      let timer;
      try {
        // Never let a slow word timer hold up the audio.
        const late = new Promise((_,reject) => { timer = setTimeout(reject,Math.max(0,slack(part)-1.2)*1000); });
        const result = await Promise.race([align({timing:part.timing,frames:pcm.length,chunks:[pcm]},true),late]);
        const points = Array.isArray(result) ? result : result?.points;
        if (points?.length) {
          const errors = result.errors ?? part.timing.words.length-points.length;
          // Server already sorted readings best-acoustic-first; give #1 a small tie-break bonus.
          const score = t3Delivery(part.timing.words,points,pcm,rate,result?.spans,result?.leadGap,result?.tailGap) - (r===0 ? .12 : 0);
          if (errors<best.errors || (errors===best.errors && score<best.score)) best = {pcm,points,errors,score};
        }
      } catch { /* Try the next take if there is still time. */ } finally { clearTimeout(timer); }
      if (jobs.get(part)!==job || waiting || slack(part)<1.2) break;
    }
    return best;
  }
  function load(part, delay=0, single=false) {
    if (jobs.has(part)) return;
    const job = {controller:new AbortController()};
    jobs.set(part,job);
    async function run() {
      const start = performance.now();
      try {
        const text = book.text.slice(part.start,part.end).replace(/\n/g,' ').trim();
        const count = single ? 0 : takesFor(part);
        if (count) {
          job.takes = true;
          const readings = await generate(text,job.controller.signal,null,count);
          if (jobs.get(part)!==job) return;
          job.takes = false;
          const made = readings[0].length/rate*(1+.38*(count-1));
          throughput = Math.min(5.5,.7*throughput+.3*made/((performance.now()-start)/1000));
          const {pcm,points} = await steadiest(part,readings,job);
          if (jobs.get(part)!==job) return;
          part.chunks.push(pcm);
          part.timing.samples(pcm);
          part.frames = pcm.length;
          if (part===tail) port.postMessage(pcm);
          jobs.delete(part);
          seal(part);
          part.aligned = !!points && part.timing.calibrate(points,true);
          duration = layout();
          alignPart(part);
          if (part===tail && part===parts.at(-1)) port.postMessage('end');
          t3VoiceEvent('takes',{ms:Math.round(performance.now()-start),count});
          pump();
          update();
          return;
        }
        await generate(text,job.controller.signal, pcm => {
          if (jobs.get(part)!==job) return;
          const now = performance.now();
          if (job.first==null) {
            job.first = now;
            t3VoiceEvent('first packet', {ms:Math.round(now-start)});
          }
          part.chunks.push(pcm);
          part.timing.samples(pcm);
          part.frames += pcm.length;
          if (part===tail) port.postMessage(pcm);
          const elapsed = (now-job.first)/1000;
          // A real-time stream may take most of a sentence to finish. Align
          // its prefix while it is useful, without waiting for the final PCM.
          // Reserve the GPU for speech when the stream barely keeps up.
          const spare = !stalls && (elapsed<=.6 || part.frames/rate>=elapsed*speed*1.25);
          if (spare && job.nextFit==null && part.timing.quiet>=.15 && part.frames/rate>part.duration*.58) {
            job.nextFit = part.frames/rate+3.5;
            alignPart(part);
          } else if (spare && elapsed>.6 && part.frames/rate >= (job.nextFit ?? 2.3) &&
              part.duration-part.frames/rate>1.2 && part.at-position<speed*2.5) {
            job.nextFit = part.frames/rate+3.5;
            alignPart(part);
          }
          if (part.frames/rate>part.duration) {
            part.duration = part.frames/rate;
            duration = layout();
          }
          if (waiting || part===tail) pump();
        });
        if (jobs.get(part)!==job) return;
        if (!part.frames) throw Error('Caramel returned empty audio.');
        const streamRtf = (part.frames/rate)/Math.max(.2,(performance.now()-start)/1000);
        throughput = Math.min(5.5,.7*throughput+.3*streamRtf);
        completePart(part);
        pump();
        update();
      } catch (error) {
        if (jobs.get(part)!==job) return;
        if (job.takes) {
          // A failed batch has not queued any PCM. Retry once as a stream.
          jobs.delete(part);
          load(part,0,true);
        } else if (part===tail) fail(error);
        else {
          job.error = error;
          if (waiting) pump();
        }
      }
    }
    if (delay) job.timer = setTimeout(run,delay);
    else void run();
  }
  function enqueue(part,frame=0) {
    tail = part;
    if (jobs.get(part)?.error) return fail(jobs.get(part).error);
    for (const chunk of part.chunks) {
      if (frame<chunk.length) port.postMessage(frame ? chunk.subarray(frame) : chunk);
      frame = Math.max(0,frame-chunk.length);
    }
    if (part.done && part===parts.at(-1)) port.postMessage('end');
    if (part.done) alignPart(part);
  }
  // Local generation is faster than playback. Start as soon as a short
  // cushion is ready, and increase it only if this device actually stalls.
  function prime() {
    const ahead = tail.at+tail.frames/rate-stoppedAt;
    // A new local stream normally delivers 320 ms at a time. Leave enough
    // to cover the worklet's 68 ms window plus the next packet at speed.
    // When the GPU falls behind, refill once with a meaningful cushion
    // instead of repeatedly resuming for fractions of a second.
    const reserve = stalls ? Math.min(3,1.25*stalls) : .075;
    if (!(tail.done && tail===parts.at(-1)) && ahead < .07 + speed*reserve) return;
    waiting = false;
    port.postMessage('start');
    t3VoiceEvent('playing',{speed,bufferMs:Math.round(ahead*1000)});
    update();
  }
  function pump() {
    if (closed || held || paused || !tail) return;
    const head = Math.max(played,stoppedAt);
    // A faster speed or a busy Mac can bring a section due before its takes
    // are ready. Stream one reading instead of letting the voice stop.
    for (const [part,job] of jobs) {
      if (!job.takes || slack(part)>2.0) continue;
      jobs.delete(part);
      job.controller.abort();
      t3VoiceEvent('takes dropped');
      throughput = Math.min(throughput,2.4);
      load(part,0,true);
    }
    // Only queue continuous PCM, even if later streams finish out of order.
    let index = parts.indexOf(tail)+1;
    while (tail.done && index<parts.length && tail.at+tail.duration-head<=speed*4) {
      const next = parts[index++];
      if (!next.done && !jobs.has(next)) {
        load(next);
      }
      if (jobs.get(next)?.error && !waiting && tail.at+tail.duration-head>speed*.1) return;
      enqueue(next);
      if (closed) return;
    }
    if (waiting) prime();
    // A single MLX engine serves every window. Avoid queuing competing
    // requests for sections the user may never reach.
    if (!jobs.size && index<parts.length && parts[index].at-head<=speed*(align ? 14 : 5)
        && !parts[index].done) load(parts[index]);
  }

  function seek(seconds, index, initial=false) {
    if (closed) return;
    clearTimeout(endTimer);
    const target = Math.max(0,Math.min(duration,seconds));
    let part = parts.findLast(p=>index!=null ? p.start<=index : p.at<=target);
    const words = part.timing.words;
    const word = index!=null ? words.find(w=>w.end>index) : words[part.timing.indexAt(target-part.at)];
    let local = index!=null ? word?.at ?? 0 : target-part.at;
    // At the far edge, play the final word instead of closing the player.
    if (target===duration && word) local = word.at;
    let frame = Math.max(0,Math.round(local*rate));
    const buffered = part.done || frame<part.frames;
    // A seek inside the unbuffered first word must not seal a one-sample stub.
    const restart = !buffered && (!word || word.at<=0);
    if (restart) frame = 0;
    cancelRequests(buffered || restart || !part.frames ? part : null);
    if (!buffered && word && word.at>0) {
      // Cancellation may have divided the requested section into a cached
      // prefix and an unspoken suffix. Start a cold request at the target.
      part = parts.findLast(p=>p.start<=word.start);
      if (!part.done) {
        if (part.start!==word.start) cancelRequests();
        part = split(part,word.start,true);
        duration = layout();
        frame = 0;
      } else frame = Math.round((part.timing.words.at(-1)?.at || 0)*rate);
    }
    frame = Math.min(frame,Math.max(0,part.frames-1));
    held = false;
    waiting = true;
    stalls = 0;
    port.postMessage({reset:++seekId});
    lastFrame = -1;
    origin = part.at+frame/rate;
    played = stoppedAt = origin;
    if (initial) position = origin; // Wait for audible samples to highlight.
    else cursor(origin,true);
    enqueue(part,frame);
    update();
    if (!part.done) load(part,initial ? 0 : 110);
    pump();
  }
  function subscribe(set, callback) {
    set.add(callback);
    return () => set.delete(callback);
  }
  seek(0,offset,true);
  return {
    name,seek,
    hold(value) { held = value; port.postMessage({hold:value}); if (!value) pump(); },
    pause(value) { paused = value; if (!value) pump(); },
    close() {
      closed = true;
      clearTimeout(endTimer);
      cancelRequests();
    },
    subscribe: callback => subscribe(listeners,callback),
    snapshot: () => snapshot,
    tick(data, latency) {
      if (data.id!==seekId || closed) return;
      if (data.stall) {
        waiting = true;
        stoppedAt = origin + data.frame/rate;
        t3VoiceEvent('underrun',{speed,at:Math.round(stoppedAt*1000),count:++stalls});
        pump();
        update();
      }
      if (data.finished) {
        endTimer = setTimeout(finished.resolve,latency);
        return;
      }
      // Keep the device supplied immediately. Only the visible highlights
      // and meter should wait for speaker or Bluetooth output latency.
      if (!data.stall) {
        played = origin+data.frame/rate;
        pump();
      }
      function heard() {
        if (closed || held || paused || data.id!==seekId || data.frame<=lastFrame) return;
        lastFrame = data.frame;
        cursor(origin+data.frame/rate);
        update();
        for (const notify of meters) notify(data.level);
      }
      if (latency>4) setTimeout(heard,latency);
      else heard();
    },
    controls: {
      words(callback) {
        if (current) callback(current);
        return subscribe(wordListeners,callback);
      },
      levels: callback => subscribe(meters,callback),
      setSpeed(value) {
        if (!t3ValidSpeed(value) || value===speed || closed) return;
        speed = value;
        t3VoiceEvent('speed',{speed});
        port.postMessage(value);
        update();
        pump();
      },
      seek(index) {
        seek(0,index);
        return true;
      }
    }
  };
}

function t3PlaybackRow(React, row, playback) {
  const [content, actions] = row.props.children ?? [];
  const children = actions?.props.children;
  if (!Array.isArray(children) || children.length!==4) return row;
  const [jump,level,box,button] = children;
  const h = React.createElement;
  const stop = React.cloneElement(button,{label:'Close read aloud'},
    h('svg',{viewBox:'0 0 24 24',width:16,height:16,'aria-hidden':true},
      h('path',{d:'M5 5l14 14M19 5L5 19',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round'})));
  const [play,status] = content?.props.children ?? [];
  if (!playback || !play || !status) {
    return React.cloneElement(row,{},content,React.cloneElement(actions,{},jump,level,box,stop));
  }
  const trigger = box?.props.children?.props.children?.[0];
  return h(T3CaramelTransport,{React,playback,play,label:status.props.children,jump,level,stop,
    speedLabel:trigger?.props['aria-label'] || 'Read-aloud speed'});
}

function T3CaramelSpeed({React,playback,speed,label}) {
  const h = React.createElement;
  const id = React.useId();
  const button = React.useRef(null);
  const popup = React.useRef(null);
  const [open,setOpen] = React.useState(false);
  function change(next) {
    if (!t3ValidSpeed(next)) return;
    playback.controls.setSpeed(next);
    // The native settings schema accepts only a few rates up to 1.5×.
    // Save the continuous range independently for Caramel.
    localStorage.setItem(t3VoiceSpeedKey,String(next));
  }
  React.useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const anchor = button.current.getBoundingClientRect();
      const box = popup.current;
      box.style.left = Math.max(8,Math.min(innerWidth-box.offsetWidth-8,anchor.right-box.offsetWidth+8))+'px';
      box.style.top = (anchor.top>box.offsetHeight+14 ? anchor.top-box.offsetHeight-8 : anchor.bottom+8)+'px';
    }
    place();
    popup.current.querySelector('input').focus({preventScroll:true});
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return () => {
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
    };
  },[open]);
  return h(React.Fragment,null,
    h('button',{ref:button,type:'button',className:'t3-voice-speed',popoverTarget:id,title:label,
      'aria-label':label,'aria-expanded':open,'aria-controls':id},speed+'×'),
    h('div',{id,ref:popup,popover:'auto',className:'t3-voice-rate',role:'group','aria-label':label,
      onToggle:e=>setOpen(e.currentTarget.matches(':popover-open'))},
      h('div',null,h('span',null,'Playback speed'),h('output',null,speed+'×')),
      h('input',{type:'range',min:.75,max:3,step:.05,value:speed,
        'aria-label':'Playback speed','aria-valuetext':speed+'×',
        style:{'--speed':(speed-.75)/2.25*100+'%'},
        onChange:e=>change(Number(e.target.value))}),
      h('div',null,'0.75×',h('button',{type:'button',onClick:()=>change(1)},'Reset to 1×'),'3×')));
}


function T3CaramelTransport({React, playback, play, label, jump, level, stop, speedLabel}) {
  const h = React.createElement;
  const {position, ranges, duration, speed, done, waiting} =
    React.useSyncExternalStore(playback.subscribe, playback.snapshot);
  const drag = React.useRef(null);
  const [preview,setPreview] = React.useState(null);
  const limit = drag.current?.duration ?? duration;
  const shown = drag.current ? preview ?? position : position;
  const stamp = s => Math.floor(s/60)+':'+String(Math.floor(s)%60).padStart(2,'0');
  const pct = s => (limit ? 100*Math.min(1,s/limit) : 0)+'%';
  const buffered = ranges.map(([a,b]) =>
    'transparent '+pct(a)+',currentColor '+pct(a)+' '+pct(b)+',transparent '+pct(b)).join(',');
  const remaining = Math.max(0,Math.ceil((limit-shown)/speed));
  function point(event) {
    const rect = drag.current?.rect ?? event.currentTarget.getBoundingClientRect();
    return Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width)) * (drag.current?.duration ?? duration);
  }
  function begin(event) {
    if (event.button!==0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({preventScroll:true});
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {id:event.pointerId,duration,rect:event.currentTarget.getBoundingClientRect()};
    playback.hold(true);
    setPreview(point(event));
  }
  function end(event) {
    if (drag.current?.id!==event.pointerId) return;
    const target = point(event);
    drag.current = null;
    setPreview(null);
    if (event.type==='pointerup') playback.seek(target);
    else playback.hold(false);
  }
  function skip(delta) {
    const back = delta < 0;
    const title = back ? 'Back 10 seconds' : 'Forward 10 seconds';
    return h('button',{type:'button',title,'aria-label':title,className:'t3-voice-skip',
      disabled:back ? position<=.1 : duration-position<.3,
      onClick:()=>playback.seek(Math.min(duration,position+delta))},
    h('svg',{width:20,height:20,viewBox:'0 0 24 24','aria-hidden':true},
      h('path',{d:'M4 8a9 9 0 1 1-.5 8M4 3v5h5',fill:'none',stroke:'currentColor',
        strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round',transform:back?undefined:'translate(24 0) scale(-1 1)'}),
      h('text',{x:12,y:15.9,fontSize:9,fontWeight:650,textAnchor:'middle',fill:'currentColor'},'10')));
  }
  const voice = 'Caramel 2 · '+playback.name;
  const estimate = done ? '' : '≈';
  return h('div',{className:'t3-voice-shell'},
    h('div',{className:'t3-voice-bar'+(jump?' has-jump':'')},
      play, h('span',{className:'t3-voice-name',title:label+' · '+voice}, playback.name),
      skip(-10), skip(10),
      h('div',{className:'t3-voice-time'},
        h('span',{title:'Position',style:{minWidth:stamp(limit).length+'ch'}},stamp(shown)),
        h('div',{className:'t3-voice-track'},
          h('input',{type:'range',min:0,max:Math.max(.1,limit),step:.01,value:shown,
            'aria-label':'Seek in audio','aria-valuetext':stamp(shown)+' of '+estimate+stamp(limit),
            style:{'--played':pct(shown),'--buffered':buffered ? 'linear-gradient(to right,'+buffered+')' : 'none'},
            onPointerDown:begin,onPointerUp:end,onPointerCancel:end,onLostPointerCapture:end,
            onPointerMove:event=>setPreview(point(event)),
            onPointerLeave:()=>{if (!drag.current) setPreview(null);},
            onKeyDown:event=>{
              const delta = {ArrowLeft:-5,ArrowRight:5,ArrowUp:5,ArrowDown:-5,Home:-limit,End:limit}[event.key];
              if (delta==null) return;
              event.preventDefault();event.stopPropagation();
              playback.seek(Math.min(limit,position+delta));
            },
            onChange:event=>{if (!drag.current) playback.seek(Number(event.target.value));}}),
          (preview!==null || waiting) && h('span',{className:'t3-voice-preview',
            style:{left:pct(preview ?? position)}},preview!==null ? stamp(preview) : 'Buffering…')),
        h('span',{style:{minWidth:(stamp(limit/speed).length+2)+'ch',textAlign:'right'},
          title:'Time remaining at '+speed+'× · '+estimate+stamp(limit)+' audio'},estimate+'−'+stamp(remaining))),
      jump,h('div',{className:'t3-voice-level'},level),
      h(T3CaramelSpeed,{React,playback,speed,label:speedLabel}),
      stop));
}

function t3VoiceStyle() {
  const style = document.createElement('style');
  style.textContent = `
  :root[data-caramel-reading][data-read-aloud-highlights]{
    --read-aloud-block:transparent;
    --read-aloud-word:color-mix(in srgb,var(--info,#79acff) 23%,transparent)
  }
  .t3-voice-shell{container-type:inline-size;width:100%;min-width:0}
  .t3-voice-bar,.t3-voice-time,.t3-voice-skip{display:flex;align-items:center}
  .t3-voice-bar{gap:5px;min-height:var(--composer-banner-icon-column,26px);font-variant-numeric:tabular-nums}
  .t3-voice-speed,.t3-voice-rate button{border:0;background:none;color:inherit;cursor:pointer;border-radius:6px;-webkit-app-region:no-drag}
  .t3-voice-speed{min-width:52px;min-height:26px;font-size:12px;font-weight:500}
  .t3-voice-speed:hover,.t3-voice-speed[aria-expanded=true],.t3-voice-rate button:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
  .t3-voice-rate{inset:auto;position:fixed;margin:0;width:min(224px,calc(100vw - 16px));padding:12px 14px 8px;
    color:var(--foreground);background:var(--popover);border:1px solid var(--border);border-radius:12px;box-shadow:0 6px 25px #0003;
    font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;-webkit-app-region:no-drag}
  .t3-voice-rate>div{display:flex;align-items:center;justify-content:space-between}
  .t3-voice-rate>div:last-child{font-size:11px;font-weight:400;color:var(--muted-foreground)}
  .t3-voice-rate button{padding:4px 6px;font-size:11px}
  .t3-voice-rate input{display:block;width:100%;height:26px;appearance:none;touch-action:none;cursor:pointer;background:none;margin:3px 0 0}
  .t3-voice-rate input::-webkit-slider-runnable-track{height:4px;border-radius:10px;background:linear-gradient(to right,
    var(--info,#79acff) var(--speed),color-mix(in srgb,currentColor 18%,transparent) var(--speed))}
  .t3-voice-rate input::-webkit-slider-thumb{appearance:none;background:var(--foreground);border-radius:50%;width:12px;height:12px;margin-top:-4px}
  .t3-voice-rate input:focus-visible{outline:none}
  .t3-voice-rate input:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 3px color-mix(in srgb,var(--info,#79acff) 28%,transparent)}
  .t3-voice-name{font-size:12px;font-weight:500;max-width:8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:6px}
  .t3-voice-skip{justify-content:center;background:none;border:none;border-radius:6px;color:inherit;width:26px;height:26px;flex:none;cursor:pointer}
  .t3-voice-skip:hover:not(:disabled){background:color-mix(in srgb,currentColor 10%,transparent)}
  .t3-voice-skip:disabled{opacity:.4;cursor:default}
  .t3-voice-time{flex:1;min-width:0;margin:0 8px;gap:10px;font-size:11.5px;color:var(--muted-foreground)}
  .t3-voice-track{position:relative;display:flex;flex:1;min-width:20px}
  .t3-voice-preview{position:absolute;bottom:calc(100% + 3px);transform:translateX(-50%);background:var(--popover);color:var(--foreground);border:1px solid var(--border);border-radius:6px;padding:3px 7px;pointer-events:none;white-space:nowrap;z-index:2}
  .t3-voice-time input{appearance:none;touch-action:none;-webkit-app-region:no-drag;min-width:0;width:100%;height:24px;cursor:pointer;background:transparent}
  .t3-voice-time input::-webkit-slider-runnable-track{height:4px;border-radius:9px;
    background:linear-gradient(to right,var(--info,#79acff) var(--played),transparent var(--played)),var(--buffered),color-mix(in srgb,currentColor 20%,transparent);
    color:color-mix(in srgb,var(--muted-foreground) 65%,transparent)}
  .t3-voice-time input::-webkit-slider-thumb{appearance:none;background:var(--foreground);border-radius:50%;width:9px;height:9px;margin-top:-2.5px}
  .t3-voice-bar :focus-visible{outline:2px solid var(--ring);outline-offset:1px}
  .t3-voice-bar.has-jump .t3-voice-level{display:none}
  @container (max-width:580px){.t3-voice-level,.t3-voice-bar.has-jump .t3-voice-name{display:none}}
  @container (max-width:465px){.t3-voice-name{display:none}.t3-voice-bar{gap:2px}.t3-voice-time{margin:0 4px;gap:5px}}
  @container (max-width:415px){.t3-voice-bar{flex-wrap:wrap;justify-content:space-between}.t3-voice-time{order:10;flex:1 0 95%;margin:0 4px}}
  `;
  document.head.append(style);
}
