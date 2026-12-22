// Runs a detector over a recorded session in arrival order, as if it were happening now.
//
// The detector never sees a frame or a block of sound before it would exist in real life.
// `latency` adds the delay of a live camera: with 0.06, the picture of a contact reaches
// the detector 60 ms after its knock, although our phone files store the sound 0.1 s late.

import fs from 'node:fs';
import path from 'node:path';
import { OnsetStatistic, HOP } from '../src/onset.js';
import { score } from './metrics.mjs';

const floats = file => { const b = fs.readFileSync(file); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };

export function load(dir, name) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'));
  const raw = floats(path.join(dir, `${name}.hands.f32`)), W = raw.length / meta.times.length / 2;
  const frames = meta.times.map((time, i) => {
    const hands = [], extra = [], slots = [];
    for (const h of [0, 1]) {
      const at = (i * 2 + h) * W; if (!Number.isFinite(raw[at])) continue;
      hands.push(Array.from({ length: 21 }, (_, j) => ({ x: raw[at + j * 3], y: raw[at + j * 3 + 1], z: raw[at + j * 3 + 2] })));
      const flow = Array.from({ length: 21 }, (_, j) => { const dx = raw[at + 63 + j * 2], dy = raw[at + 64 + j * 2]; return { dx, dy, ok: Number.isFinite(dx) && Number.isFinite(dy) }; });
      extra.push({ flow, grow: Array.from({ length: 5 }, (_, k) => Number.isFinite(raw[at + 105 + k]) ? raw[at + 105 + k] : null) }); slots.push(h);
    }
    return { time, hands, extra, slots };
  });
  return { ...meta, frames, sound: floats(path.join(dir, `${name}.audio.f32`)) };
}

// Loudest high-passed sample per frame interval: what the first tracker receives in the app.
export function peaks(session, hz = 170) {
  const { sound, rate, frames } = session, w = Math.tan(Math.PI * hz / rate), n = 1 / (1 + Math.SQRT2 * w + w * w);
  const a1 = 2 * (w * w - 1) * n, a2 = (1 - Math.SQRT2 * w + w * w) * n; let x = 0, y = 0;
  const f = new Float32Array(sound.length);
  for (let i = 0; i < f.length; i++) { const v = sound[i], u = n * v + x; x = -2 * n * v - a1 * u + y; y = n * v - a2 * u; f[i] = Math.abs(u); }
  return (from, to) => { let p = 0; for (let i = Math.max(0, Math.round(from * rate)); i < Math.min(f.length, to * rate); i++) if (f[i] > p) p = f[i]; return p; };
}

// Feeds a ContactDetector. stamp(t): the camera clock the detector is told, equal to the
// moment the frame arrives. Returns attack times in the clock of the sound.
export function run(session, detector, { latency = null, picture = true, hearing = true, sensitivity = .5, requireTap = false, every = 1, block = HOP } = {}) {
  const { frames, sound, rate, lag } = session, hits = [], offs = [];
  // Offline order: file time. Live order: everything moves to the clock of the sound.
  const shift = latency === null ? 0 : lag + latency; let at = 0;
  const hear = until => { if (hearing) while (at < sound.length && at / rate < until) { detector.listen(sound.subarray(at, at + block), at / rate); at += block; } };
  detector.onHit = h => hits.push({ time: h.time, decided: h.decided, id: h.id, p: h.p, confirmed: h.confirmed, x: h.x, y: h.y, amp: h.amp, level: h.level });
  // A slower camera skips frames, not motion: the displacement of the skipped ones adds up.
  const gather = i => every === 1 || i < every ? frames[i].extra : frames[i].extra.map((e, j) => {
    const past = []; for (let k = 0; k < every; k++) { const g = frames[i - k], at = g.slots.indexOf(frames[i].slots[j]); if (at < 0 || !g.extra[at]?.flow) return {}; past.push(g.extra[at]); }
    return { flow: e.flow.map((_, q) => ({ dx: past.reduce((s, p) => s + p.flow[q].dx, 0), dy: past.reduce((s, p) => s + p.flow[q].dy, 0), ok: past.every(p => p.flow[q].ok) })),
      grow: e.grow.map((_, q) => past.some(p => p.grow[q] == null) ? null : past.reduce((s, p) => s + p.grow[q], 0)) };
  });
  if (picture) frames.forEach((f, i) => {
    if (i % every) return;
    const t = f.time + shift; hear(t);
    const answer = detector.update(f.hands, t, 0, sensitivity, requireTap, gather(i)); offs.push(...answer.offs.map(id => ({ id, time: t })));
  });
  hear(Infinity); return { hits, offs };
}

// Attacks closer than `gap` are one musical attack (a chord), as the brief asks.
export function merge(times, gap = .035) {
  const out = []; for (const t of times.slice().sort((a, b) => a - b)) if (!out.length || t - out.at(-1) > gap) out.push(t); return out;
}

export function evaluate(session, times, options = {}) {
  const end = session.frames.at(-1).time, from = options.from ?? session.attacks[0] - .3, to = options.to ?? session.attacks.at(-1) + .5;
  return score({
    reference: merge(session.attacks).map(t => ({ t, soft: session.soft?.includes(t) })), optional: session.doubtful,
    found: merge(times).filter(t => (t >= from && t <= to) || session.rest.some(([a, b]) => t >= a && t < b)), rest: session.rest, ...options, end,
  });
}

export { OnsetStatistic };
