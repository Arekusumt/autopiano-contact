'use strict';
// The eye: ten small predictions per video frame, "will this finger touch in d frames?".
//
// One hidden layer shared by all fingers and all lead times. Its main teacher was the
// microphone: a tap says that some finger landed, never which one, and a noisy-OR
// likelihood lets the network find the finger by itself. The hand came from the score in
// Bach. In Liszt a first network, trained on Bach, helped to choose the taps and the hand.
//
// Leads run from -3 (the contact is already 50 ms old, all evidence is in) to +12
// (it is still 200 ms away). The live camera is late, so the application must read
// positive leads; a recording has the future on disk and may read negative ones.

import { HandMotion, CHANNELS } from './kinematics.js';

const STEP = 1 / 60, C = CHANNELS.length;

function unpack({ shape, scale, data }) {            // little-endian int16, base64
  const raw = typeof atob === 'function' ? Uint8Array.from(atob(data), c => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(data, 'base64'));
  const q = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), out = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) out[i] = q[i] * scale;
  out.shape = shape; return out;
}

export class Network {
  constructor(model) {
    this.leads = model.leads; this.past = model.past;
    [this.A, this.b, this.c, this.d, this.l] = model.layers.map(unpack);
    [this.D, this.H] = this.A.shape; this.K = this.leads.length;
    this.hidden = new Float32Array(this.H);
  }
  // Adds nothing, remembers nothing: the same window always gives the same answer.
  run(x, out) {
    const { A, b, c, d, l, D, H, K, hidden } = this;
    hidden.set(b); out.set(d);
    for (let i = 0; i < D; i++) {
      const v = x[i]; if (!v) continue;
      for (let h = 0, at = i * H; h < H; h++) hidden[h] += v * A[at + h];
      for (let k = 0, at = i * K; k < K; k++) out[k] += v * l[at + k];
    }
    for (let h = 0; h < H; h++) {
      const v = Math.tanh(hidden[h]);
      for (let k = 0, at = h * K; k < K; k++) out[k] += v * c[at + k];
    }
    return out;
  }
}

// Keeps the last 200 ms of motion of one hand and reads it through the network.
export class HandEye {
  constructor(network, width, height) {
    this.net = network; this.motion = new HandMotion(width, height);
    this.x = new Float32Array(network.D); this.reset();
  }
  reset() { this.motion.reset(); this.segments = []; }
  // Returns {tips, reach, odds: [5 x leads], rows} or null while there is no motion yet.
  update(hand, time, flow, grow) {
    const m = this.motion.update(hand, time, flow, grow);
    if (!m) { this.segments = []; return null; }
    this.segments.push({ from: time - m.dt, to: time, rows: m.rows });
    while (this.segments.length && this.segments[0].to < time - (this.net.past + 1) * STEP) this.segments.shift();
    const odds = [];
    for (let f = 0; f < 5; f++) odds.push(this.net.run(this.window(f, time, m.reach[f]), new Float32Array(this.net.K)));
    return { ...m, odds };
  }
  // The network thinks in steps of 1/60 s. Whatever the camera delivers, each step gets
  // the mean velocity over exactly that interval, so a dropped frame is not a stop.
  window(finger, time, reach) {
    const { x } = this, { past, D } = this.net; x.fill(0);
    for (let j = 0; j < past; j++) {
      const hi = time - j * STEP, lo = hi - STEP;
      for (let s = this.segments.length - 1; s >= 0; s--) {
        const g = this.segments[s], w = (Math.min(hi, g.to) - Math.max(lo, g.from)) / STEP;
        if (g.to <= lo) break;
        if (w > 1e-6) for (let c = 0; c < C; c++) x[j * C + c] += w * Math.max(-8, Math.min(8, g.rows[finger][c])) / 1.5;
      }
    }
    x[past * C + finger] = 1; x[D - 1] = Math.max(-1, Math.min(1, reach)) * 2;
    return x;
  }
}

// Strike log-odds of one finger for a contact `lead` seconds ahead of the frame.
export function oddsAt(odds, leads, lead) {
  const d = lead / STEP, n = leads.length;
  if (d <= leads[0]) return odds[0];
  if (d >= leads[n - 1]) return odds[n - 1];
  let i = 1; while (leads[i] < d) i++;
  const w = (d - leads[i - 1]) / (leads[i] - leads[i - 1]);
  return odds[i - 1] * (1 - w) + odds[i] * w;
}

export { STEP };
