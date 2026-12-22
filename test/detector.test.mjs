import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../../src/contact.js';
import { play } from '../bench/scenes.mjs';
import { random, session } from '../bench/synth.mjs';
import { run, merge } from '../bench/replay.mjs';
import { score } from '../bench/metrics.mjs';
import { ContactDetector } from '../src/detector.js';
import model from '../src/model.js';

// The network was trained on real hands only, so these scenes are also a transfer test.
for (const name of ['hands resting', 'reflex lifts', 'falls that stop above the table', 'wrist shifts', 'somebody knocks on the table'])
  test(`silence: ${name}`, () => assert.equal(play(name).ours.found, 0));
for (const name of ['single notes', 'held notes', 'one finger repeats', 'trill', 'semiquavers, ten per second', 'chords', 'bass before melody', 'through a loudspeaker', 'a neighbour rises with every note'])
  test(`every note once: ${name}`, () => { const { want, ours } = play(name); assert.deepEqual([ours.matched, ours.found], [want, want]); assert.ok(ours.mae < .01, `median error ${ours.mae}`); });
test('known limit: the softest notes of a diminuendo are still lost', () => { const { want, ours } = play('scale from loud to soft'); assert.equal(ours.found, ours.matched); assert.ok(ours.matched >= want - 4 && ours.matched < want, `${ours.matched} of ${want}`); });
test('answers in the shape the application already reads', () => {
  const s = session({ seconds: 2, gestures: [{ kind: 'tap', at: 1.2, hand: 0, finger: 1 }] }), old = new globalThis.ContactTracker(), now = new ContactDetector(model, { width: s.width, height: s.height }); let hit;
  for (const f of s.frames) { const peak = Math.abs(f.time - 1.2) < .012 ? .08 : .002, a = old.update(f.hands, f.time, peak, .5, false), b = now.update(f.hands, f.time, peak, .5, false); for (const k of Object.keys(a)) assert.ok(k in b, k); assert.equal(b.tips.every(t => /^[01]:(4|8|12|16|20)$/.test(t.id)), true); hit ??= b.hits[0]; }
  for (const k of ['id', 'x', 'y', 'state', 'speed', 'phase', 'score', 'confirmed', 'amp']) assert.ok(k in hit, k); assert.equal(hit.id, '0:8');
});
test('a camera that loses a hand now and then neither crashes nor invents notes', () => {
  const s = session({ seed: 3, seconds: 14, gestures: Array.from({ length: 20 }, (_, i) => ({ kind: 'tap', at: 1 + i * .6, hand: i & 1, finger: 1 + i % 4 })) }), dice = random(9);
  s.frames.forEach((f, i) => {
    let keep = [0, 1].filter(() => dice() > .06); if (i > 300 && i < 330) keep = []; if (dice() < .3) keep.reverse();       // short losses, half a second of nothing, hands listed in any order
    for (const k of ['hands', 'extra', 'slots']) f[k] = keep.map(j => f[k][j]);
  });
  const found = merge(run(s, new ContactDetector(model, { width: s.width, height: s.height, lag: 0, tuneLag: false })).hits.map(h => h.time)), r = score({ reference: s.attacks.map(t => ({ t })), found });
  assert.ok(found.every(Number.isFinite)); assert.ok(r.matched >= 18, `${r.matched} of 20`); assert.ok(r.found - r.matched <= 1, `${r.found - r.matched} false`);
});
test('the size of the audio blocks does not change what is heard', () => {
  const s = session({ seed: 4, seconds: 7, gestures: Array.from({ length: 10 }, (_, i) => ({ kind: 'tap', at: 1 + i * .55, hand: i & 1, finger: 2 })) }), hear = block => run(s, new ContactDetector(model, { width: s.width, height: s.height, lag: 0, tuneLag: false }), { block }).hits.map(h => h.time);
  const a = hear(128); for (const block of [96, 480, 1024]) { const b = hear(block); assert.equal(b.length, a.length); b.forEach((t, i) => assert.ok(Math.abs(t - a[i]) < .003, `${t} and ${a[i]}`)); }
});
