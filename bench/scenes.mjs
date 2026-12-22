// Every synthetic gesture through both trackers. usage: node bench/scenes.mjs
import { pathToFileURL } from 'node:url';
import { scenes, session } from './synth.mjs';
import { run, merge } from './replay.mjs';
import { runBaseline, bestShift } from './baseline.mjs';
import { score } from './metrics.mjs';
import { ContactDetector } from '../src/detector.js';
import model from '../src/model.js';

export function play(name, options = {}) {
  const s = session({ seed: 7, ...scenes[name](), ...options }), want = merge(s.attacks).map(t => ({ t }));
  const d = new ContactDetector(model, { width: s.width, height: s.height, lag: s.lag, tuneLag: false }), ours = merge(run(s, d).hits.map(h => h.time));
  let first = merge(runBaseline(s, { offset: s.lag }).hits.map(h => h.time)); if (want.length) { const k = bestShift(want.map(w => w.t), first); first = first.map(t => t + k); }
  return { want: want.length, ours: score({ reference: want, found: ours }), first: score({ reference: want, found: first }) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const name of Object.keys(scenes)) {
  const r = play(name), f = s => `${s.matched} found, ${s.found - s.matched} false`; console.log(name.padEnd(36), `attacks ${r.want}`.padEnd(12), 'new:', f(r.ours).padEnd(22), 'current:', f(r.first));
}
