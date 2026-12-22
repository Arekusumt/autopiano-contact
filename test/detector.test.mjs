import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../../src/contact.js';
import { play } from '../bench/scenes.mjs';
import { session } from '../bench/synth.mjs';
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
