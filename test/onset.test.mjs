import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OnsetStatistic, HOP } from '../src/onset.js';
import { random } from '../bench/synth.mjs';

const RATE = 48000;
const background = (seconds, level, seed) => { const r = random(seed), x = new Float32Array(seconds * RATE); let b = 0; for (let i = 0; i < x.length; i++) { b = .97 * b + .2 * r.normal(); x[i] = level * (b + .4 * r.normal()); } return x; };
const strike = (x, at, level) => { const r = random(9); for (let i = 0; i < 2400; i++) { const z = i / RATE; x[Math.round(at * RATE) + i] += level * (Math.sin(700 * z) * Math.exp(-z / .014) + .5 * Math.sin(1900 * z) * Math.exp(-z / .01) + .3 * r.normal() * Math.exp(-z / .003)); } };
const trace = x => { const out = []; new OnsetStatistic(RATE).push(x, (s, at) => out.push([at / RATE, s.value])); return out; };
const loudest = (list, a, b) => Math.max(...list.filter(([t]) => t >= a && t < b).map(v => v[1]));

test('a tap is recognised within ten milliseconds, whatever the gain', () => {
  for (const gain of [.01, 1, 30]) {
    const x = background(3, .0005, 1); strike(x, 2, .01); for (let i = 0; i < x.length; i++) x[i] *= gain;
    const s = trace(x), first = s.find(([t, v]) => t > 1 && v > 100);
    assert.ok(first && first[0] >= 2 && first[0] < 2.010, `gain ${gain}: decided at ${first?.[0]}`);
  }
});
test('a minute of room noise stays far below a tap', () => {
  const s = trace(background(60, .0005, 2)); assert.ok(loudest(s, .5, 60) < 40, `peak ${loudest(s, .5, 60)}`);
});
test('the ring of a loud note cannot fire again, a second tap can', () => {
  const x = background(3, .0003, 3); for (let i = RATE; i < x.length; i++) { const z = (i - RATE) / RATE; x[i] += .2 * Math.sin(1382 * z) * Math.exp(-z * 3); }
  const alone = trace(x); assert.ok(loudest(alone, 1, 1.03) > 200); assert.ok(loudest(alone, 1.06, 2.9) < 14, `ring gives ${loudest(alone, 1.06, 2.9)}`);
  strike(x, 1.5, .08); assert.ok(loudest(trace(x), 1.5, 1.52) > 60);
});
test('two taps forty milliseconds apart are two rises', () => {
  const x = background(3, .0004, 4); strike(x, 2, .02); strike(x, 2.04, .02); const s = trace(x);
  const between = Math.min(...s.filter(([t]) => t > 2.02 && t < 2.04).map(v => v[1])); assert.ok(loudest(s, 2.04, 2.06) > 2.2 * between && loudest(s, 2.04, 2.06) > 14, `${loudest(s, 2.04, 2.06)} after ${between}`);
});
test('the answer does not depend on how the browser slices the sound', () => {
  const x = background(2, .0005, 5); strike(x, 1.3, .02); const whole = trace(x), s = new OnsetStatistic(RATE), parts = []; for (let i = 0; i < x.length; i += 441) s.push(x.subarray(i, i + 441), (q, at) => parts.push([at / RATE, q.value]));
  assert.deepEqual(parts, whole); assert.equal(whole.length, Math.floor(x.length / HOP));
});
