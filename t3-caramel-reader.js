// Appended to the custom desktop copy of Nightly's readAloud module.
function t3CreateCaramelReader(player) {
  t3VoiceStyle();
  let active, replay, replayExpiry;
  player.t3CaramelBar = (React, row) => t3PlaybackRow(React, row, active);
  const rate = 24000;
  const preference = 't3.readAloud.caramel.voice';
  const voice = () => localStorage.getItem(preference)==='male' ? 'male' : 'female';
  const names = {female:'Female', male:'Male'};
  function clearReplay() {
    clearTimeout(replayExpiry);
    replay = null;
  }
  function changed() {
    clearReplay();
    player.stop();
    updateSettings();
  }
  window.addEventListener('storage', event => {
    if (event.key===preference) changed();
  });

  function voiceMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    const anchor = event.currentTarget;
    const menu = document.createElement('div');
    menu.popover = 'auto';
    menu.setAttribute('role','menu');
    menu.setAttribute('aria-label','Caramel 2 voice');
    menu.className = 'rounded-lg border border-border bg-popover text-popover-foreground shadow-lg p-1 text-sm';
    menu.style.cssText = 'position:fixed;inset:auto;margin:0;width:156px';
    for (const [id,label] of Object.entries(names)) {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role','menuitemradio');
      item.setAttribute('aria-checked', String(id===voice()));
      item.className = 'flex w-full items-center justify-between rounded-md px-2 py-1.5 hover:bg-accent focus-visible:bg-accent cursor-pointer';
      item.textContent = label;
      const check = document.createElement('span');
      check.setAttribute('aria-hidden','true');
      check.textContent = id===voice() ? '✓' : '';
      item.append(check);
      item.onclick = () => {
        menu.hidePopover();
        anchor.focus({preventScroll:true});
        if (id===voice()) return;
        localStorage.setItem(preference,id);
        changed();
      };
      menu.append(item);
    }
    menu.onkeydown = e => {
      if (e.key==='ArrowDown' || e.key==='ArrowUp') {
        e.preventDefault();
        (document.activeElement===menu.firstChild ? menu.lastChild : menu.firstChild).focus();
      }
    };
    menu.ontoggle = e => {
      if (e.newState==='closed') {
        anchor.setAttribute('aria-expanded','false');
        menu.remove();
      }
    };
    document.body.append(menu);
    menu.showPopover({source:anchor});
    anchor.setAttribute('aria-expanded','true');
    const rect = anchor.getBoundingClientRect();
    menu.style.left = Math.max(6,Math.min(window.innerWidth-menu.offsetWidth-6,rect.right-menu.offsetWidth))+'px';
    menu.style.top = (rect.bottom+menu.offsetHeight+10<window.innerHeight ?
      rect.bottom+4 : rect.top-menu.offsetHeight-4)+'px';
    menu.querySelector('[aria-checked="true"]').focus({preventScroll:true});
  }

  function updateSettings() {
    const header = document.querySelector('#read-aloud-section > [data-settings-scroll-target]');
    if (!header) return;
    let button = header.querySelector('[data-t3-caramel]');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.dataset.t3Caramel = '';
      button.setAttribute('aria-haspopup','menu');
      button.className = 'cursor-pointer rounded-md border border-border px-2 py-1 text-xs hover:bg-accent';
      button.onclick = voiceMenu;
      button.onpointerenter = button.onfocus = warm;
      header.append(button);
    }
    const label = 'Caramel 2 · '+names[voice()];
    if (button.textContent!==label) button.textContent = label;
  }
  new MutationObserver(() => {
    if (document.getElementById('read-aloud-section')) updateSettings();
  }).observe(document.body, {childList:true,subtree:true});
  updateSettings();

  // A fixed input primes MLX without submitting any message text.
  let warmedAt = 0;
  function warm() {
    if (active || Date.now()-warmedAt<60000) return;
    warmedAt = Date.now();
    generate('1','warm',AbortSignal.timeout(30000)).catch(()=>{ warmedAt = 0; });
  }
  if (document.visibilityState==='visible') window.requestIdleCallback(warm,{timeout:1500});

  player.t3VoiceControls = (React, speaker) => {
    const h = React.createElement;
    return h('span', {className:'inline-flex items-center',onPointerEnter:warm,onFocus:warm}, speaker, h('button', {
      type:'button', 'aria-label':'Choose Caramel 2 voice', 'aria-haspopup':'menu',
      title:'Choose Caramel 2 voice',
      className:'inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer',
      style:{width:18,height:24}, onClick:voiceMenu
    }, h('svg', {
      width:12,height:12,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',
      strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true
    }, h('path',{d:'M3.5 6 8 10.5 12.5 6'}))));
  };

  // Use the same committed child frame as the on-device word aligner so
  // Electron preserves the desktop origin on the loopback request.
  async function generate(text, chosen, signal, samples, count) {
    signal.throwIfAborted();
    const frame = document.createElement('iframe');
    frame.hidden = true;
    const ready = Promise.withResolvers();
    const abort = () => ready.reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    frame.onload = () => ready.resolve();
    frame.srcdoc = '<!doctype html><title>Caramel 2</title>';
    document.body.append(frame);
    try {
      await ready.promise;
      const response = await frame.contentWindow.fetch('http://127.0.0.1:49676/'+chosen+(count ? '?takes='+count : ''),{
        method:'POST', headers:{'Content-Type':'text/plain'}, body:text, signal,
        cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer'
      });
      if (!response.ok) throw Error();
      if (chosen==='warm') return;
      if (count) {
        const data = await response.arrayBuffer();
        const readings = [];
        for (let at=0; at<data.byteLength;) {
          const size = new DataView(data).getUint32(at,true);
          if (!size || size%2 || at+4+size>data.byteLength) throw Error();
          readings.push(new Int16Array(data.slice(at+4,at+4+size)));
          at += 4+size;
        }
        if (!readings.length || readings.length>count || !readings.every(r=>r.length)) throw Error();
        return readings;
      }
      const reader = response.body.getReader();
      let odd;
      while (true) {
        const {done,value} = await reader.read();
        if (done) break;
        let bytes = value;
        if (odd!==undefined) {
          bytes = new Uint8Array(value.length+1);
          bytes[0] = odd;
          bytes.set(value,1);
        }
        odd = bytes.length%2 ? bytes.at(-1) : undefined;
        const size = bytes.length & ~1;
        if (size) samples(new Int16Array(bytes.slice(0,size).buffer));
      }
      if (odd!==undefined) throw Error();
    } catch {
      signal.throwIfAborted();
      throw Error('Unable to read aloud. Check the local Caramel 2 service on this Mac.');
    } finally {
      signal.removeEventListener('abort',abort);
      frame.remove();
    }
  }

  async function synthesize(text, options, signal, offset = 0) {
    signal.throwIfAborted();
    if (globalThis.t3VoiceCall?.isActive?.()) {
      globalThis.t3VoiceCall.notifyBlocked?.();
      throw Error("End the active voice call first.");
    }
    const chosen = voice();
    const id = player.getSnapshot().id;
    const speed = t3VoiceSpeed(options.speed);
    clearTimeout(replayExpiry);
    if (replay?.id!==id || replay.text!==text || replay.voice!==chosen) {
      replay = {id,text,voice:chosen,book:t3VoiceBook(text,rate)};
    }
    const session = replay;
    const {book} = session;
    const context = new AudioContext({sampleRate: rate, latencyHint: 'interactive'});
    const notes = '__NOTES_HASH__';
    warmedAt = Date.now();
    let output;
    try {
      await context.audioWorklet.addModule('/t3-caramel-audio.js?v=__AUDIO_HASH__');
      signal.throwIfAborted();
      output = new AudioWorkletNode(context,'t3-caramel-audio',{
        numberOfInputs:0,outputChannelCount:[1],processorOptions:{speed}
      });
      output.connect(context.destination);
    } catch (error) {
      await context.close();
      if (replay===session) replayExpiry = setTimeout(clearReplay,600000);
      throw error;
    }
    const finished = Promise.withResolvers();
    const streams = new AbortController();
    finished.promise.catch(()=>{});
    let warmAligner = !!notes;
    function fetchPart(text, partSignal, samples, count) {
      const signal = AbortSignal.any([partSignal,streams.signal,AbortSignal.timeout(60000)]);
      if (count) return generate(text,chosen,signal,null,count);
      return generate(text,chosen,signal,pcm => {
        samples(pcm);
        if (!warmAligner) return;
        warmAligner = false;
        // Give speech the first GPU dispatch before preparing word timing.
        import('/t3-message-tools.js?v='+notes).then(m =>
          m.warmReading(AbortSignal.any([streams.signal,AbortSignal.timeout(6000)]))).catch(()=>{});
      });
    }
    // Align *known* spoken words with the PCM on this Mac. Neither
    // playback nor a seek has to wait for the optional acoustic timing.
    async function align(part, score=false) {
      if (part.frames>rate*35) return;
      const {alignReading} = await import('/t3-message-tools.js?v='+notes);
      streams.signal.throwIfAborted();
      const words = part.timing.words.map(w=>text.slice(w.start,w.end)).join(' ');
      return alignReading((score ? "\t" : "") + words, part.chunks, AbortSignal.any([streams.signal,AbortSignal.timeout(7000)]));
    }
    let stopped = false;
    const playback = t3Playback(book,offset,rate,names[chosen],speed,output.port,fetchPart,stop,
      {resolve:()=>stop()},notes ? align : null);
    const abort = () => stop(signal.reason);
    function stop(error) {
      if (stopped) return;
      stopped = true;
      signal.removeEventListener('abort',abort);
      playback.close();
      streams.abort();
      if (active===playback) {
        active = null;
        document.documentElement.removeAttribute('data-caramel-reading');
      }
      output.port.close();
      output.disconnect();
      context.close().catch(()=>{});
      if (replay===session) {
        // Keep just this message in memory. Do not retain very large reads.
        if (book.parts.reduce((n,p)=>n+p.frames*2,0)>128*1024*1024) clearReplay();
        else replayExpiry = setTimeout(clearReplay,600000);
      }
      if (error) finished.reject(error);
      else finished.resolve();
    }
    signal.addEventListener('abort',abort,{once:true});
    output.onprocessorerror = () => stop(Error('Caramel audio playback stopped unexpectedly.'));
    output.port.onmessage = ({data}) => {
      if (stopped) return;
      // The worklet renders ahead of the device, particularly over Bluetooth.
      const stamp = context.getOutputTimestamp();
      const lag = stamp.contextTime>0
        ? stamp.performanceTime + (data.time-stamp.contextTime)*1000 - performance.now()
        : (context.baseLatency+context.outputLatency)*1000;
      playback.tick(data,Math.max(0,Math.min(600,lag || 0)));
    };
    // Give the user pause, seek and speed controls while the stream fills.
    active = playback;
    document.documentElement.setAttribute('data-caramel-reading','');
    return {
      ...playback.controls,
      play: () => { playback.pause(false); return context.resume(); },
      pause: () => { playback.pause(true); return context.suspend(); },
      stop: () => stop(),
      finished: finished.promise
    };
  }
  return {synthesize};
}
