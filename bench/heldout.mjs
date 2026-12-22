// The one run that counts. Both trackers on sessions neither was tuned on. usage: node bench/heldout.mjs DIR name,name[,...] [model.json]
import fs from 'node:fs';
import { load } from './files.mjs';
import { run, merge } from './replay.mjs';
import { runBaseline, bestShift } from './baseline.mjs';
import { runEar } from './ear.mjs';
import { score, sum, rateInterval, pair } from './metrics.mjs';
import { ContactDetector } from '../src/detector.js';
import shipped from '../src/model.js';

const [, , dir, names, file] = process.argv, model = file ? JSON.parse(fs.readFileSync(file)) : shipped, PRESET = .1147;   // delay of this phone's sound in the development takes
const sessions = names.split(',').map(n => load(dir, n)), pct = x => (100 * x).toFixed(1).padStart(5), ms = x => (1e3 * x).toFixed(1).padStart(6);
// A detection is an error only where nothing doubtful happened. Rest is judged on its own: every detection there counts.
const judge = (s, times, truth, tolerance, spans) => {
  const on = t => !spans || spans.some(([a, b]) => t >= a && t <= b), rest = t => s.rest.some(([a, b]) => t >= a && t <= b), found = merge(times), playing = found.filter(t => !rest(t) && on(t));
  const r = score({ reference: merge(truth.filter(on)).map(t => ({ t })), found: playing, optional: s.doubtful, tolerance }); return { ...r, inRest: found.filter(rest).length, restTime: s.rest.reduce((q, [a, b]) => q + b - a, 0) };
};
const live = { latency: .04 }, thirty = { latency: .05, every: 2 }, trackers = {
  'current tracker, sensitivity .5': s => runBaseline(s, { offset: s.lag }).hits.map(h => h.time),
  'current tracker, 30 fps': s => runBaseline(s, { offset: s.lag, every: 2 }).hits.map(h => h.time),
  'current tracker, 20 fps': s => runBaseline(s, { offset: s.lag, every: 3 }).hits.map(h => h.time),
  'current tracker, tap required': s => runBaseline(s, { offset: s.lag, requireTap: true }).hits.map(h => h.time),
  'ear alone': s => runEar(s, { bar: .5 }).hits.map(h => h.time),
  'new, recording': s => run(s, make(s, PRESET)).hits.map(h => h.time),
  'new, camera 40 ms late': s => run(s, make(s, -.04, false), live).hits.map(h => h.time),
  'new, 30 fps, camera 50 ms late': s => run(s, make(s, -.05, false), thirty).hits.map(h => h.time),
  'new, tap required': s => run(s, make(s, PRESET), { requireTap: true }).hits.map(h => h.time),
};
const make = (s, lag, tuneLag = true) => new ContactDetector(model, { width: s.width, height: s.height, lag, tuneLag }), out = {};
for (const [label, f] of Object.entries(trackers)) {
  let all = sessions.map(f);
  if (label.startsWith('current')) { const k = bestShift(sessions.flatMap((s, i) => merge(s.attacks).map(t => t + 1e4 * i)), all.flatMap((x, i) => merge(x).map(t => t + 1e4 * i))); all = all.map(x => x.map(t => t + k)); }   // its best constant delay, a gift
  out[label] = all; const row = (truth, tol, spans) => sum(sessions.map((s, i) => judge(s, all[i], s[truth], tol, spans && s[spans])));
  const a = row('attacks', .05), b = row('attacks', .09), v = sessions.some(s => s.sight?.length) ? row('sight', .05, 'sightSpans') : null, n = sessions.reduce((q, s, i) => q + judge(s, all[i], s.attacks, .05).inRest, 0), T = sessions.reduce((q, s) => q + s.rest.reduce((z, [x, y]) => z + y - x, 0), 0) / 60, [lo, hi] = rateInterval(n, T);
  console.log(label.padEnd(32), `50 ms P${pct(a.precision)} R${pct(a.recall)} F1${pct(a.f1)} | 90 ms F1${pct(b.f1)} |`, v ? `brakes only R${pct(v.recall)} F1${pct(v.f1)} |` : '', `dup ${a.duplicates} | bias${ms(a.bias)} mae${ms(a.mae)} p95${ms(a.p95)} | rest ${n} in ${T.toFixed(2)} min = ${(n / T).toFixed(1)}/min [${lo.toFixed(1)}, ${hi.toFixed(1)}]`);
}
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ names: names.split(','), out }));
