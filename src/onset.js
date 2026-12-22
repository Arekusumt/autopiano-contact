'use strict';
// Causal tap detection from raw microphone samples.
//
// A fingertip landing on a table raises the variance of the signal in several bands
// at once, for a few milliseconds. For one band with n degrees of freedom in the test
// window, the generalised log-likelihood ratio of "the variance rose by r" against
// "nothing changed" is n/2 (r - 1 - ln r), for r > 1. Independent bands add.
//
// Why not a peak threshold on the waveform? Loudness of the loudest sample says little
// about a pianissimo touch that adds two decibels across a wide band. The ratio is also
// self-normalising: the decay of the previous tap has r < 1, so ringing cannot fire.

const HOP = 128;                       // one AudioWorklet quantum, 2.67 ms at 48 kHz
const BANDS = [                        // [low Hz, high Hz, blocks in the test window]
  [60, 140, 6], [140, 300, 4], [300, 700, 2], [700, 1500, 2],
  [1500, 3000, 2], [3000, 6000, 2], [6000, 11000, 2], [11000, 16000, 2],
];
const PRE = 12, GAP = 1;               // background window and guard, in blocks
const KEEP = 32;                       // ring buffer length, a power of two

function section(kind, hz, rate) {     // second-order Butterworth, transposed form II
  const w = Math.tan(Math.PI * hz / rate), n = 1 / (1 + Math.SQRT2 * w + w * w);
  const a1 = 2 * (w * w - 1) * n, a2 = (1 - Math.SQRT2 * w + w * w) * n;
  return kind === 'high' ? { b0: n, b1: -2 * n, b2: n, a1, a2, x: 0, y: 0 }
    : { b0: w * w * n, b1: 2 * w * w * n, b2: w * w * n, a1, a2, x: 0, y: 0 };
}

export class OnsetStatistic {
  constructor(rate = 48000) {
    this.rate = rate;
    this.bands = BANDS.map(([lo, hi, post]) => {
      const top = Math.min(hi, rate * .46);
      return {
        post, dof: Math.max(1, 2 * (top - lo) * post * HOP / rate),
        hp: section('high', lo, rate), lp: section('low', top, rate),
        ring: new Float64Array(KEEP), sum: 0, floor: Infinity, slow: 0, on: lo < top,
      };
    });
    this.fill = 0; this.count = 0; this.value = 0; this.level = 0;
    this.parts = new Float64Array(BANDS.length);
    this.energy = new Float64Array(KEEP); this.square = 0;
  }
  // Feed any number of mono samples. Calls onBlock(statistic, samplesSoFar) per block.
  push(samples, onBlock) {
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      for (const b of this.bands) {
        const h = b.hp, l = b.lp;
        const u = h.b0 * v + h.x; h.x = h.b1 * v - h.a1 * u + h.y; h.y = h.b2 * v - h.a2 * u;
        const o = l.b0 * u + l.x; l.x = l.b1 * u - l.a1 * o + l.y; l.y = l.b2 * u - l.a2 * o;
        b.sum += o * o;
      }
      this.square += v * v;
      if (++this.fill === HOP) { this.fill = 0; this.close(); onBlock?.(this, this.count * HOP); }
    }
  }
  close() {
    const n = this.count++, at = k => (n - k + KEEP * 4) & (KEEP - 1);
    this.energy[n & (KEEP - 1)] = this.square / HOP; this.square = 0;
    let total = 0;
    this.bands.forEach((b, j) => {
      const e = b.sum + 1e-18; b.sum = 0;
      b.ring[n & (KEEP - 1)] = e;
      // Background floor: falls at once, climbs about 3 dB per second. Stops the ratio
      // from exploding in digital silence or in the hole after a loud decay.
      b.slow = n ? b.slow + .15 * (e - b.slow) : e;
      b.floor = b.floor === Infinity ? b.slow : Math.min(b.slow, b.floor * 1.0019);
      this.parts[j] = 0;
      if (n < PRE + GAP + b.post) return;
      let after = 0, before = 0;
      for (let k = 0; k < b.post; k++) after += b.ring[at(k)];
      for (let k = 0; k < PRE; k++) before += b.ring[at(b.post + GAP + k)];
      const r = after / b.post / Math.max(before / PRE, b.floor);
      if (r > 1) total += this.parts[j] = b.dof / 2 * (r - 1 - Math.log(r));
    });
    this.value = total;
  }
  // RMS over the last `blocks` blocks, before band filtering.
  rms(blocks = 4) {
    let s = 0; const n = Math.min(blocks, this.count);
    for (let k = 0; k < n; k++) s += this.energy[(this.count - 1 - k + KEEP * 4) & (KEEP - 1)];
    return Math.sqrt(s / Math.max(1, n));
  }
}

export { HOP, BANDS, PRE, GAP };
