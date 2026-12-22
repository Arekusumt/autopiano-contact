// How sure are we? Block bootstrap, chance level, quietest notes and single excerpts, from the detections saved by heldout.mjs.
// usage: OUT=found.json node bench/heldout.mjs DIR names; node bench/uncertainty.mjs DIR found.json excerpts.json
import fs from 'node:fs';
import { load } from './files.mjs';
import { merge } from './replay.mjs';
import { pair, quantile } from './metrics.mjs';
import { random } from './synth.mjs';

const [, , dir, file, notes] = process.argv, { names, out } = JSON.parse(fs.readFileSync(file)), sessions = names.map(n => load(dir, n)), { excerpts, onsets } = JSON.parse(fs.readFileSync(notes)), rnd = random(5);
const LABELS = ['current tracker, sensitivity .5', 'current tracker, 30 fps', 'current tracker, tap required', 'ear alone', 'new, recording', 'new, camera 40 ms late'], pct = x => (100 * x).toFixed(1).padStart(5);
// Every reference attack and every detection becomes one row: [session time, is it matched, kind]. Doubtful events excuse a detection.
const rows = (label, shift = 0) => sessions.flatMap((s, i) => {
  const rest = t => s.rest.some(([a, b]) => t >= a && t <= b), ref = merge(s.attacks), span = s.times.at(-1), found = merge(out[label][i]).filter(t => !rest(t)).map(t => shift ? (t + shift) % span : t).sort((a, b) => a - b);
  const first = pair(ref, found, .05), used = new Set(first.map(p => p[1])), spare = found.filter((_, j) => !used.has(j)), excused = new Set(pair(s.doubtful, spare, .05).map(p => spare[p[1]])), kept = found.filter(t => !excused.has(t)), P = pair(ref, kept, .05), a = new Set(P.map(p => p[0])), b = new Set(P.map(p => p[1]));
  return [...ref.map((t, k) => [t + s.start, a.has(k), 'attack']), ...kept.map((t, k) => [t + s.start, b.has(k), 'found'])];
});
const measure = R => { const a = R.filter(r => r[2] === 'attack'), f = R.filter(r => r[2] === 'found'), r = a.filter(x => x[1]).length / a.length, p = f.filter(x => x[1]).length / f.length; return { p, r, f: 2 * p * r / (p + r), n: a.length }; };
const table = Object.fromEntries(LABELS.map(l => [l, rows(l)])), block = 10, blocks = [...new Set(table[LABELS[0]].map(r => Math.floor(r[0] / block)))];
const by = Object.fromEntries(LABELS.map(l => [l, Map.groupBy(table[l], r => Math.floor(r[0] / block))])), draws = Array.from({ length: 1000 }, () => blocks.map(() => blocks[Math.floor(rnd() * blocks.length)]));
const F = Object.fromEntries(LABELS.map(l => [l, draws.map(d => measure(d.flatMap(b => by[l].get(b) ?? [])).f)]));
const level = t => onsets.reduce((q, o) => Math.abs(o[0] - t) < Math.abs(q[0] - t) ? o : q)[1], soft = new Set();
for (const e of excerpts) { const a = table[LABELS[0]].filter(r => r[2] === 'attack' && r[0] >= e.a - .5 && r[0] <= e.b + .5).map(r => [r[0], level(r[0])]).sort((x, y) => x[1] - y[1]); a.slice(0, Math.round(a.length / 3)).forEach(r => soft.add(r[0])); }
for (const l of LABELS) {
  const m = measure(table[l]), chance = quantile([.9, 1.7, 2.3, 3.1, 4.7].map(s => measure(rows(l, s)).f), .5), quiet = table[l].filter(r => r[2] === 'attack' && soft.has(r[0]));
  console.log(l.padEnd(32), `F1${pct(m.f)} [${pct(quantile(F[l], .025))},${pct(quantile(F[l], .975))}] | by chance${pct(chance)} | quietest third found${pct(quiet.filter(r => r[1]).length / quiet.length)} of ${quiet.length}`);
}
for (const [a, b] of [['new, recording', 'current tracker, 30 fps'], ['new, recording', 'current tracker, tap required'], ['new, recording', 'ear alone']]) { const d = F[a].map((x, i) => x - F[b][i]); console.log(`${a} minus ${b}: ${pct(measure(table[a]).f - measure(table[b]).f)} [${pct(quantile(d, .025))},${pct(quantile(d, .975))}]`); }
for (const e of excerpts) { const pick = l => measure(table[l].filter(r => r[0] >= e.a - .5 && r[0] <= e.b + .5)); console.log(e.name.padEnd(26), String(pick(LABELS[0]).n).padStart(4), 'attacks | current 30 fps', pct(pick(LABELS[1]).f), '| tap required', pct(pick(LABELS[2]).f), '| ear', pct(pick(LABELS[3]).f), '| new', pct(pick(LABELS[4]).f), '| new live', pct(pick(LABELS[5]).f)); }
