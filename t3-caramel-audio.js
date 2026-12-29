// Pitch-synchronous overlap-add (PICOLA) with closed-loop adaptive pacing,
// natural pause floor, plosive onset protection, and deep-male pitch coverage.
const MIN_P = Math.round(sampleRate * .0025); // 60 samples (400 Hz)
const MAX_P = Math.round(sampleRate * .0165); // 396 samples (60.6 Hz)
const M24 = Math.round(sampleRate * .0120);   // 288 samples (12 ms fixed correlation window)
const M12 = M24 >> 1;
const RAMP = Math.round(sampleRate * .005);
const UNVOICED_P = [132, 168, 196, 152];
const PAUSE_FLOOR = Math.round(sampleRate * .095); // 95 ms input pause floor before fast compress
const STALL_FRAMES = 3 * MAX_P + M24 + 32;    // ~62.8 ms (inside prime()'s 75 ms reserve)

class CaramelAudio extends AudioWorkletProcessor {
  constructor({processorOptions}) {
    super();
    this.speed = processorOptions.speed;
    this.queue = [];
    this.chunk = 0;
    this.total = 0;
    this.seekId = 0;
    this.reportIn = 0;
    this.frames = 0;
    this.offset = 0;
    this.primed = false;
    this.ended = false;
    this.input = new Int16Array(4 * MAX_P + M24 + 64);
    this.decim = new Float32Array((4 * MAX_P + M24 + 64) >> 1);
    this.filled = 0;
    this.advance = 0;
    this.consumed = 0;
    this.debt = 0;
    this.prevP = 180;
    this.uvIdx = 0;
    this.prevRms = 0;
    this.quietIn = 0;
    this.shieldLeft = 0;
    this.smoothSpeed = processorOptions.speed;
    this.totalIn = 0;
    this.totalOut = 0;
    this.output = new Float32Array(2 * MAX_P + 32);
    this.pos = this.length = 0;
    this.started = false;
    this.port.onmessage = ({data}) => {
      if (data === 'end') this.ended = true;
      else if (data === 'start') this.primed = true;
      else if (typeof data === 'number') {
        this.speed = data;
        this.smoothSpeed = data;
        this.debt = 0;
        this.totalIn = this.totalOut = 0;
      }
      else if (data.curve) return; // Sent by windows opened before pacing curves were removed.
      else if (data.hold != null) this.held = data.hold;
      else if (data.reset != null) this.reset(data.reset);
      else {
        this.queue.push(data);
        this.total += data.length;
        this.frames += data.length;
      }
    };
  }

  // The renderer owns the sparse replay cache. A seek starts a fresh queue
  // at the selected sample, without restarting the device or pitch processor.
  reset(id) {
    this.held = false;
    this.ended = false;
    this.seekId = id;
    this.queue.length = 0;
    this.chunk = this.offset = this.frames = this.total = 0;
    this.advance = this.consumed = this.pos = this.length = this.reportIn = 0;
    this.debt = 0;
    this.prevP = 180;
    this.prevRms = 0;
    this.quietIn = 0;
    this.shieldLeft = 0;
    this.smoothSpeed = this.speed;
    this.totalIn = this.totalOut = 0;
    this.filled = 0;
    this.input.fill(0);
    this.started = false;
    this.primed = false;
  }

  refill() {
    const input = this.input;
    if (this.advance > 0) {
      input.copyWithin(0, this.advance, this.filled);
      this.filled -= this.advance;
      this.advance = 0;
    }
    while (this.chunk < this.queue.length && this.filled < input.length) {
      const chunk = this.queue[this.chunk];
      const n = Math.min(input.length - this.filled, chunk.length - this.offset);
      input.set(chunk.subarray(this.offset, this.offset + n), this.filled);
      this.filled += n;
      this.offset += n;
      if (this.offset === chunk.length) {
        this.queue[this.chunk++] = null;
        if (this.chunk >= 128) {
          this.queue.splice(0, this.chunk);
          this.chunk = 0;
        }
        this.offset = 0;
      }
    }
    if (this.filled < input.length) input.fill(0, this.filled);
  }

  ncc24(lag) {
    const x = this.input;
    let sA = 0, sB = 0;
    for (let j = 0; j < M24; j++) { sA += x[j]; sB += x[lag + j]; }
    const mA = sA / M24, mB = sB / M24;
    let cov = 0, vA = 0, vB = 0;
    for (let j = 0; j < M24; j++) {
      const a = x[j] - mA, b = x[lag + j] - mB;
      cov += a * b; vA += a * a; vB += b * b;
    }
    return (2 * cov) / (vA + vB + 1e4 * M24);
  }

  findPitch(maxLag) {
    const x = this.input, d = this.decim;
    const minL = MIN_P >> 1;
    const maxL = Math.min(MAX_P, maxLag) >> 1;
    const need = maxL + M12 + 2;
    for (let i = 0; i < need; i++) d[i] = x[2*i] + x[2*i + 1];

    let sA = 0;
    for (let j = 0; j < M12; j++) sA += d[j];
    const mA = sA / M12;
    let vA = 0;
    for (let j = 0; j < M12; j++) { const a = d[j] - mA; vA += a * a; }
    const floor = 4e4 * M12;

    const rawNcc = (lag) => {
      let sB = 0;
      for (let j = 0; j < M12; j++) sB += d[lag + j];
      const mB = sB / M12;
      let cov = 0, vB = 0;
      for (let j = 0; j < M12; j++) {
        const a = d[j] - mA, b = d[lag + j] - mB;
        cov += a * b; vB += b * b;
      }
      return (2 * cov) / (vA + vB + floor);
    };

    const prevL = this.prevP >> 1;
    let bestL = minL, bestPen = -Infinity, bestRaw = -Infinity;
    for (let lag = minL; lag <= maxL; lag += 2) {
      const r = rawNcc(lag);
      const pen = r - 0.032 * Math.abs(lag - prevL) / 198;
      if (pen > bestPen) { bestPen = pen; bestRaw = r; bestL = lag; }
    }
    for (let lag = Math.max(minL, bestL - 1); lag <= Math.min(maxL, bestL + 1); lag++) {
      const r = rawNcc(lag);
      const pen = r - 0.032 * Math.abs(lag - prevL) / 198;
      if (pen > bestPen) { bestPen = pen; bestRaw = r; bestL = lag; }
    }
    if (bestRaw > 0.55) {
      for (const div of [2, 3]) {
        const sub = Math.round(bestL / div);
        if (sub < minL) continue;
        let subBest = -Infinity, subL = sub;
        for (let l = Math.max(minL, sub - 2); l <= Math.min(maxL, sub + 2); l++) {
          const r = rawNcc(l);
          if (r > subBest) { subBest = r; subL = l; }
        }
        if (subBest >= 0.90 * bestRaw && subBest > 0.55) {
          bestL = subL; bestRaw = subBest; break;
        }
      }
    }
    let bestP = bestL * 2, rMax = -Infinity;
    const lo = Math.max(MIN_P, bestP - 3), hi = Math.min(Math.min(MAX_P, maxLag), bestP + 3);
    for (let p = lo; p <= hi; p++) {
      const r = this.ncc24(p);
      if (r > rMax) { rMax = r; bestP = p; }
    }
    if (rMax < 0.40) {
      return { P: UNVOICED_P[this.uvIdx++ & 3], voiced: false };
    }
    this.prevP = bestP;
    return { P: bestP, voiced: true };
  }

  makeGrain() {
    this.refill();
    const speed = this.speed;
    const avail = this.frames;
    this.pos = 0;

    if (speed === 1 || avail < MIN_P + M24) {
      const n = Math.min(256, avail);
      this.length = n;
      for (let i = 0; i < n; i++) {
        const gain = Math.min(1, this.started ? 1 : (i+1)/RAMP, this.ended && n === avail ? (n-i)/RAMP : 1);
        this.output[i] = this.input[i] * gain / 32768;
      }
      this.consumed = this.advance = n;
      this.frames -= n;
      this.started = true;
      return;
    }

    const { P } = this.findPitch(Math.min(MAX_P, avail - M24));
    let localSpeed = speed;
    let isPauseFast = false;
    let isShielded = false;

    if (speed > 1) {
      const wN = Math.min(192, avail);
      let sq = 0;
      for (let i = 0; i < wN; i++) { const v = this.input[i] / 32768; sq += v * v; }
      const rms = Math.sqrt(sq / wN);
      const quietFloor = 0.013;
      const lagSec = (this.totalOut * speed - this.totalIn) / sampleRate;
      const trim = Math.max(-0.10, Math.min(0.28, lagSec * 0.60));
      if (rms < quietFloor) {
        if (this.quietIn < PAUSE_FLOOR) {
          localSpeed = 1 + 0.45 * (speed - 1);
        } else {
          localSpeed = Math.min(3.4, 1 + 2.2 * (speed - 1));
          isPauseFast = true;
        }
        this.shieldLeft = 0;
        this.smoothSpeed = 0.70 * this.smoothSpeed + 0.30 * localSpeed;
        localSpeed = this.smoothSpeed;
      } else {
        this.quietIn = 0;
        if (rms > this.prevRms * 2.1 && rms > 0.028 && this.prevRms < 0.038) {
          this.shieldLeft = 360; // 15 ms plosive onset protection
        }
        if (this.shieldLeft > 0) {
          localSpeed = 1 + 0.45 * (speed - 1);
          isShielded = true;
        } else {
          const target = Math.max(1.04, 1 + (0.98 + trim) * (speed - 1));
          this.smoothSpeed = 0.80 * this.smoothSpeed + 0.20 * target;
          localSpeed = this.smoothSpeed;
        }
      }
      this.prevRms = 0.65 * this.prevRms + 0.35 * rms;
    }

    const x = this.input;
    if (speed > 1) {
      this.debt += P * (localSpeed - 1);
      const trigger = isShielded ? 1.4 * P : 0.85 * P;
      if (isPauseFast && this.debt >= P && avail >= 2 * P) {
        const skip = Math.min(avail - P, Math.min(2 * P, Math.round(this.debt)));
        const fadeN = Math.min(P, 144);
        this.length = P;
        for (let i = 0; i < P; i++) {
          let s;
          if (i < fadeN) {
            const w = 0.5 - 0.5 * Math.cos(Math.PI * (i + 0.5) / fadeN);
            s = x[i] * (1 - w) + x[skip + i] * w;
          } else s = x[skip + i];
          const gain = Math.min(1, this.started ? 1 : (i+1)/RAMP);
          this.output[i] = s * gain / 32768;
        }
        this.consumed = this.advance = P + skip;
        this.debt -= skip;
      } else if (this.debt >= trigger && avail >= 2 * P) {
        let skip = P;
        if (this.debt >= 1.65 * P && (localSpeed >= 1.80 || speed >= 1.85) && avail >= 3 * P + 12) {
          let bestS = 2 * P, bestR = -Infinity;
          for (let s = Math.max(P + 1, 2*P - 12); s <= Math.min(avail - P, 2*P + 12); s++) {
            const r = this.ncc24(s);
            if (r > bestR) { bestR = r; bestS = s; }
          }
          skip = bestS;
        }
        this.length = P;
        for (let i = 0; i < P; i++) {
          const w = 0.5 - 0.5 * Math.cos(Math.PI * (i + 0.5) / P);
          const s = x[i] * (1 - w) + x[skip + i] * w;
          const gain = Math.min(1, this.started ? 1 : (i+1)/RAMP);
          this.output[i] = s * gain / 32768;
        }
        this.consumed = this.advance = P + skip;
        this.debt -= skip;
      } else {
        this.length = P;
        for (let i = 0; i < P; i++) {
          const gain = Math.min(1, this.started ? 1 : (i+1)/RAMP);
          this.output[i] = x[i] * gain / 32768;
        }
        this.consumed = this.advance = P;
      }
      if (isPauseFast || this.prevRms < 0.013) this.quietIn += this.consumed;
      if (this.shieldLeft > 0) this.shieldLeft = Math.max(0, this.shieldLeft - this.consumed);
      this.totalIn += this.consumed;
      this.totalOut += this.length;
    } else {
      // speed < 1.0 (0.75x .. 0.99x): C1-continuous repeat
      this.debt -= P * (1 / speed - 1);
      if (this.debt <= -0.85 * P && avail >= 2 * P) {
        this.length = 2 * P;
        for (let i = 0; i < P; i++) {
          const gain = Math.min(1, this.started ? 1 : (i+1)/RAMP);
          this.output[i] = x[i] * gain / 32768;
        }
        for (let i = 0; i < P; i++) {
          const w = 0.5 - 0.5 * Math.cos(Math.PI * (i + 0.5) / P);
          const s = x[P + i] * (1 - w) + x[i] * w;
          this.output[P + i] = s / 32768;
        }
        this.consumed = this.advance = P;
        this.debt += P;
      } else {
        this.length = P;
        for (let i = 0; i < P; i++) {
          const gain = Math.min(1, this.started ? 1 : (i+1)/RAMP);
          this.output[i] = x[i] * gain / 32768;
        }
        this.consumed = this.advance = P;
      }
    }

    this.frames -= this.consumed;
    this.started = true;
  }

  process(_, outputs) {
    if (this.held || !this.primed) return true;
    const out = outputs[0][0];
    for (let i = 0; i < out.length; i++) {
      if (this.pos === this.length) {
        if (!this.frames && this.ended) {
          this.held = true;
          this.port.postMessage({finished:true,id:this.seekId,time:currentTime+i/sampleRate});
          return true;
        }
        if (!this.ended && this.frames < STALL_FRAMES) {
          this.primed = false;
          this.started = false;
          this.port.postMessage({stall:true,id:this.seekId,time:currentTime+i/sampleRate,
            frame:this.total-this.frames,level:0});
          return true;
        }
        this.makeGrain();
      }
      out[i] = this.output[this.pos++];
    }
    // Report the source sample heard, not the amount received or wall time.
    // This follows PICOLA, pauses, buffering and local seeks.
    this.reportIn -= out.length;
    if (this.reportIn <= 0 && this.started) {
      const pending = this.length ? this.consumed * (1 - this.pos / this.length) : 0;
      let power = 0;
      for (let i = 0; i < out.length; i++) power += out[i] * out[i];
      this.port.postMessage({id:this.seekId, time:currentTime+out.length/sampleRate,
        frame:Math.round(this.total-this.frames-pending),
        level:Math.min(1, 5*Math.sqrt(power/out.length))});
      this.reportIn = sampleRate * (this.speed > 1.5 ? .02 : .035);
    }
    return true;
  }
}

registerProcessor('t3-caramel-audio', CaramelAudio);
