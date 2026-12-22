// Scoring of attack detectors. Every number in the report comes from this file.

// Maximum one-to-one matching of two sorted time lists within a tolerance, and among
// maximum matchings the one with the least total error. A greedy scan, as used in the
// first comparison, can steal a neighbour's partner in fast passages.
export function pair(reference, found, tolerance) {
  const n = reference.length, m = found.length, w = m + 1;
  const count = new Int32Array((n + 1) * w), cost = new Float64Array((n + 1) * w);
  const step = new Uint8Array((n + 1) * w);
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const at = i * w + j;
    let c = count[at - w], d = cost[at - w], s = 1;
    if (count[at - 1] > c || (count[at - 1] === c && cost[at - 1] < d)) { c = count[at - 1]; d = cost[at - 1]; s = 2; }
    const e = Math.abs(reference[i - 1] - found[j - 1]);
    if (e <= tolerance) {
      const cc = count[at - w - 1] + 1, dd = cost[at - w - 1] + e;
      if (cc > c || (cc === c && dd < d)) { c = cc; d = dd; s = 3; }
    }
    count[at] = c; cost[at] = d; step[at] = s;
  }
  const pairs = [];
  for (let i = n, j = m; i > 0 && j > 0;) {
    const s = step[i * w + j];
    if (s === 3) { pairs.push([i - 1, j - 1]); i--; j--; } else if (s === 1) i--; else j--;
  }
  return pairs.reverse();
}

export const quantile = (list, q) => {
  if (!list.length) return NaN;
  const a = list.slice().sort((x, y) => x - y), p = (a.length - 1) * q, i = Math.floor(p);
  return a[i] + (a[Math.min(a.length - 1, i + 1)] - a[i]) * (p - i);
};

// reference: [{t, soft?}] true attacks, chords already merged into one entry.
// found: [t] detected attacks. rest: [[start, end]] intervals where silence is required.
// ignore: [[start, end]] intervals with no trustworthy reference, excluded from both sides.
// optional: [t] events that may or may not be attacks. Finding one is neither good nor bad.
export function score({ reference, found, rest = [], ignore = [], optional = [], tolerance = .05, rearm = .12 }) {
  const inside = (t, spans) => spans.some(([a, b]) => t >= a && t < b);
  const ref = reference.filter(r => !inside(r.t, ignore)).sort((a, b) => a.t - b.t);
  const all = found.filter(t => !inside(t, ignore)).sort((a, b) => a - b);
  const false_ = all.filter(t => inside(t, rest));
  let hits = all.filter(t => !inside(t, rest));
  const times = ref.map(r => r.t);
  let pairs = pair(times, hits, tolerance);
  if (optional.length) {
    const spare = hits.filter((_, j) => !pairs.some(p => p[1] === j)), excused = new Set(pair(optional, spare, tolerance).map(p => spare[p[1]]));
    hits = hits.filter(t => !excused.has(t)); pairs = pair(times, hits, tolerance);
  }
  const used = new Set(pairs.map(p => p[1])), got = new Set(pairs.map(p => p[0]));
  const errors = pairs.map(([i, j]) => hits[j] - times[i]);
  // A duplicate is an unmatched detection shortly after a reference that already has one.
  const duplicates = hits.filter((t, j) => !used.has(j) && pairs.some(([i, k]) => k !== j && Math.abs(t - times[i]) < rearm)).length;
  const minutes = rest.reduce((s, [a, b]) => s + b - a, 0) / 60;
  const soft = ref.map((r, i) => [r, i]).filter(([r]) => r.soft);
  const precision = hits.length ? pairs.length / hits.length : NaN, recall = ref.length ? pairs.length / ref.length : NaN;
  return {
    reference: ref.length, found: hits.length, matched: pairs.length, precision, recall,
    f1: 2 * precision * recall / (precision + recall),
    restMinutes: minutes, restFalse: false_.length, falsePerMinute: minutes ? false_.length / minutes : NaN,
    soft: soft.length, softMissed: soft.filter(([, i]) => !got.has(i)).length,
    duplicates,
    bias: quantile(errors, .5), mae: quantile(errors.map(Math.abs), .5), p95: quantile(errors.map(Math.abs), .95),
    errors, got: ref.map((_, i) => got.has(i)),
  };
}

// Exact Poisson interval for a rate. Zero false attacks in a short rest is weak evidence.
export function rateInterval(events, minutes, level = .95) {
  const tail = (1 - level) / 2;
  const cdf = (k, mu) => { let term = Math.exp(-mu), s = term; for (let i = 1; i <= k; i++) s += term *= mu / i; return s; };
  const solve = (f, lo, hi) => { for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m)) lo = m; else hi = m; } return (lo + hi) / 2; };
  const top = 10 * (events + 5);
  const low = events ? solve(mu => 1 - cdf(events - 1, mu) < tail, 0, top) : 0;
  const high = solve(mu => cdf(events, mu) > tail, 0, top);
  return [low / minutes, high / minutes];
}

export function sum(scores) {
  const add = k => scores.reduce((s, x) => s + x[k], 0), errors = scores.flatMap(s => s.errors);
  const matched = add('matched'), found = add('found'), reference = add('reference');
  const precision = matched / found, recall = matched / reference, minutes = add('restMinutes'), restFalse = add('restFalse');
  return {
    reference, found, matched, precision, recall, f1: 2 * precision * recall / (precision + recall),
    restMinutes: minutes, restFalse, falsePerMinute: restFalse / minutes, falseInterval: minutes ? rateInterval(restFalse, minutes) : [NaN, NaN],
    soft: add('soft'), softMissed: add('softMissed'), duplicates: add('duplicates'),
    bias: quantile(errors, .5), mae: quantile(errors.map(Math.abs), .5), p95: quantile(errors.map(Math.abs), .95), errors,
  };
}
