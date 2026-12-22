'use strict';
// How late is the sound against the picture? Measured from the playing itself.
//
// A finger that stops on the table and the knock it makes are one physical event, so the
// difference between both clocks must be the same for every note. Wrong pairs scatter,
// right pairs pile up. The pile is the lag; its height against the scatter is the trust.
//
// The lag is a property of the device, not of the music. Phone recordings of this project
// have the sound 0.10 to 0.12 s late. A live browser has the opposite sign, because camera
// frames take longer to arrive than microphone samples.

const BIN = .002, SPAN = .3, N = Math.round(2 * SPAN / BIN) + 1, KERNEL = .007;

export class LagClock {
  // guess, spread: what we believe before listening. A regular rhythm repeats itself, so
  // without a prior a lag of 100 ms and one of 100 ms plus a semiquaver look alike.
  constructor({ guess = 0, spread = .08, memory = 90 } = {}) {
    Object.assign(this, { guess, spread, memory });
    this.bins = new Float64Array(N); this.touches = []; this.taps = []; this.time = 0;
    this.lag = guess; this.pairs = 0; this.trust = 0;
  }
  // A contact seen by the camera, in its own clock. weight: probability that it is real.
  touch(time, weight = 1) { this.touches.push([time, weight]); for (const [t, w] of this.taps) this.add(t - time, w * weight); this.trim(time); }
  // A transient heard by the microphone, in its own clock.
  tap(time, weight = 1) { this.taps.push([time, weight]); for (const [t, w] of this.touches) this.add(time - t, w * weight); this.trim(time); }
  trim(now) {
    const old = now - 2 * SPAN - .5;
    while (this.touches.length && this.touches[0][0] < old) this.touches.shift();
    while (this.taps.length && this.taps[0][0] < old) this.taps.shift();
    const fade = Math.exp(-Math.max(0, now - this.time) / this.memory);
    if (fade < .98) { for (let i = 0; i < N; i++) this.bins[i] *= fade; this.pairs *= fade; this.time = now; }
  }
  add(difference, weight) {
    const c = (difference + SPAN) / BIN; if (c < -8 || c > N + 8) return;
    for (let i = Math.max(0, Math.floor(c - 10)); i <= Math.min(N - 1, c + 10); i++) this.bins[i] += weight * Math.exp(-.5 * ((i - c) * BIN / KERNEL) ** 2);
    if (Math.abs(difference - this.guess) < .15) this.pairs += weight;
    this.dirty = true;
  }
  // Returns {lag, trust}. trust grows with the number of coincidences above the scatter,
  // in standard deviations. Below 4 the caller should keep its previous value.
  estimate() {
    if (!this.dirty) return this;
    let best = -Infinity, at = 0, mean = 0;
    for (let i = 0; i < N; i++) {
      mean += this.bins[i] / N;
      const v = Math.log(this.bins[i] + 1e-3 + .15 * this.pairs * KERNEL * 2.5 / .3) - .5 * ((i * BIN - SPAN - this.guess) / this.spread) ** 2;
      if (v > best) { best = v; at = i; }
    }
    let s = 0, m = 0; for (let i = Math.max(0, at - 5); i <= Math.min(N - 1, at + 5); i++) { s += this.bins[i]; m += this.bins[i] * i; }
    this.trust = s ? (this.bins[at] - mean) / Math.sqrt(Math.max(.5, mean)) : 0;
    if (s && this.trust > 4) this.lag = m / s * BIN - SPAN;
    this.dirty = false; return this;
  }
}
