import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LagClock } from '../src/clock.js';
import { random } from '../bench/synth.mjs';

function play(lag, { notes = 60, beat = .23, seed = 1, ghosts = .3, guess = 0 } = {}) {
  const r = random(seed), c = new LagClock({ guess, spread: .1 }), events = []; let t = 1;
  for (let i = 0; i < notes; i++) { t += beat * (1 + .08 * r.normal()); if (r() > .1) events.push([t + .006 * r.normal(), 'touch']); if (r() > .1) events.push([t + lag + .002 * r.normal(), 'tap']); if (r() < ghosts) events.push([t + beat * r(), r() < .5 ? 'touch' : 'tap']); }
  events.sort((a, b) => a[0] - b[0]).forEach(([at, kind]) => c[kind](at)); return c.estimate();
}
test('finds how late the sound is, in a phone and in a live browser', () => {
  for (const lag of [.11, .04, -.06]) for (let seed = 1; seed < 6; seed++) { const c = play(lag, { seed }); assert.ok(Math.abs(c.lag - lag) < .006, `true ${lag}, found ${c.lag.toFixed(4)}`); assert.ok(c.trust > 6); }
});
test('twenty notes are enough', () => { for (let seed = 1; seed < 9; seed++) { const c = play(.1, { notes: 20, seed, guess: .05 }); assert.ok(Math.abs(c.lag - .1) < .008, `found ${c.lag}`); } });
test('keeps its first guess when sound and picture have nothing in common', () => {
  const r = random(3), c = new LagClock({ guess: .02 }), e = []; for (let i = 0; i < 50; i++) e.push([r() * 30, r() < .5 ? 'touch' : 'tap']); e.sort((a, b) => a[0] - b[0]).forEach(([t, k]) => c[k](t)); assert.equal(c.estimate().lag, .02);
});
