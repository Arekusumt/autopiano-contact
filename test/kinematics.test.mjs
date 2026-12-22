import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandMotion } from '../src/kinematics.js';
import { session } from '../bench/synth.mjs';

const read = (s, hand = 0) => { const m = new HandMotion(s.width, s.height), out = []; for (const f of s.frames) { const r = m.update(f.hands[hand], f.time, f.extra[hand].flow, f.extra[hand].grow); if (r) out.push(r); } return out; };
const peak = (rows, channel) => Math.max(...rows.flatMap(r => r.rows.map(v => Math.abs(v[channel]))));
const clean = { jitter: 0, seconds: 2.2 };

test('moving, turning and scaling the whole hand leaves the fingers still', () => {
  const s = session({ ...clean, gestures: [] }), base = s.frames[0].hands[0].map(p => [p.x * s.width, p.y * s.height]), m = new HandMotion(s.width, s.height); let worst = 0, palm = 0;
  for (let i = 0; i < 60; i++) {
    const a = .4 * Math.sin(i / 9), k = 1 + .15 * Math.sin(i / 7), c = Math.cos(a), d = Math.sin(a), hand = base.map(([x, y]) => ({ x: (k * (c * x - d * y) + 9 * i) / s.width, y: (k * (d * x + c * y) + 4 * i) / s.height, z: 0 }));
    const r = m.update(hand, i / 60); if (!r) continue; palm = Math.max(palm, Math.abs(r.rows[0][5]), Math.abs(r.rows[0][6]));
    for (const row of r.rows) for (const j of [0, 1, 3, 4]) worst = Math.max(worst, Math.abs(row[j]));
  }
  assert.ok(palm > 2, 'the palm did move'); assert.ok(worst < .25, `fingers moved ${worst}`);
});
test('a strike runs towards the palm and stops', () => {
  const s = session({ ...clean, gestures: [{ kind: 'tap', at: 1.5, hand: 0, finger: 1 }] }), m = new HandMotion(s.width, s.height), along = [];
  for (const f of s.frames) { const r = m.update(f.hands[0], f.time, f.extra[0].flow, f.extra[0].grow); if (r) along.push([f.time, r.rows[1][0]]); }
  const at = t => along.find(v => v[0] >= t - 1e-6)[1]; assert.ok(at(1.483) < -2, `before contact ${at(1.483)}`); assert.ok(Math.abs(at(1.534)) < .4, `after contact ${at(1.534)}`);
});
test('a camera turned upside down sees the same motion', () => {
  const g = [{ kind: 'tap', at: 1.2, hand: 0, finger: 3 }], a = read(session({ ...clean, flow: false, gestures: g })), b = read(session({ ...clean, flow: false, gestures: g, turned: true }));
  a.forEach((r, i) => r.rows.forEach((row, f) => row.forEach((v, c) => assert.ok(Math.abs(v - b[i].rows[f][c]) < 1e-3, `channel ${c}: ${v} and ${b[i].rows[f][c]}`))));
});
test('both hands produce the same numbers for the same gesture', () => {
  const strike = hand => read(session({ ...clean, flow: false, gestures: [{ kind: 'tap', at: 1.2, hand, finger: 1 }] }), hand), a = strike(0), b = strike(1);
  const low = rows => Math.min(...rows.map(r => r.rows[1][0])), side = rows => Math.max(...rows.map(r => r.rows[1][1])); assert.ok(Math.abs(low(a) - low(b)) < .4, `${low(a)} and ${low(b)}`); assert.ok(Math.abs(side(a) - side(b)) < .4, `${side(a)} and ${side(b)}`);
});
test('a gap in tracking starts again instead of inventing a jump', () => {
  const s = session({ ...clean, gestures: [] }), m = new HandMotion(s.width, s.height); m.update(s.frames[0].hands[0], 0); assert.ok(m.update(s.frames[1].hands[0], 1 / 60)); assert.equal(m.update(s.frames[2].hands[0], .5), null);
});
