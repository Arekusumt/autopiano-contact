import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pair, score, rateInterval } from '../bench/metrics.mjs';

test('matching is one to one and as large as possible', () => {
  // A greedy scan gives 0.05 to the first note and leaves the second without a partner.
  assert.deepEqual(pair([0, .08], [.05, .12], .06), [[0, 0], [1, 1]]); assert.deepEqual(pair([0, .04], [.03], .05), [[1, 0]]);
});
test('one attack cannot pay for two detections', () => {
  const s = score({ reference: [{ t: 1 }, { t: 2 }], found: [1.01, 1.04, 2.02], tolerance: .05 }); assert.equal(s.matched, 2); assert.equal(s.duplicates, 1); assert.ok(Math.abs(s.precision - 2 / 3) < 1e-9); assert.ok(s.bias > 0);
});
test('doubtful events neither reward nor punish', () => {
  const base = { reference: [{ t: 1 }], tolerance: .05 }; assert.equal(score({ ...base, found: [1, 3], optional: [3] }).precision, 1); assert.equal(score({ ...base, found: [1], optional: [3] }).recall, 1); assert.equal(score({ ...base, found: [1, 4], optional: [3] }).precision, .5);
});
test('silence is measured on its own', () => { const s = score({ reference: [{ t: 1 }], found: [1, 10.5], rest: [[10, 40]] }); assert.equal(s.precision, 1); assert.equal(s.restFalse, 1); assert.equal(s.falsePerMinute, 2); });
test('no false attack in one minute still allows three per minute', () => { const [lo, hi] = rateInterval(0, 1); assert.equal(lo, 0); assert.ok(Math.abs(hi - 3.689) < .01); });
