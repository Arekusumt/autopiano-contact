// Every synthetic gesture through both trackers. usage: node bench/scenes.mjs
import { scenes, session } from './synth.mjs';
import { run, merge } from './replay.mjs';
import { runBaseline, bestShift } from './baseline.mjs';
import { score } from './metrics.mjs';
import { ContactDetector } from '../src/detector.js';
import model from '../src/model.js';

export function play(name, options = {}) {
  const s = session({ seed: 7, ...scenes[name](), ...options }), want = merge(s.attacks).map(t => ({ t }));
  const d = new ContactDetector(model, { width: s.width, height: s.height, lag: s.lag, tuneLag: false }), ours = merge(run(s, d).hits.map(h => h.time));
  // The current tracker was tuned on 20 landmarks per second and suffers at 60. It gets the rate and the constant delay that suit it best.
  const first = [1, 2, 3].map(every => {
    let found = merge(runBaseline(s, { offset: s.lag, every }).hits.map(h => h.time)); if (want.length) { const k = bestShift(want.map(w => w.t), found); found = found.map(t => t + k); }
    return { ...score({ reference: want, found }), fps: 60 / every };
  }).sort((a, b) => (b.matched - (b.found - b.matched)) - (a.matched - (a.found - a.matched)))[0];
  return { want: want.length, ours: score({ reference: want, found: ours }), first };
}
if (globalThis.process?.argv[1]?.endsWith('scenes.mjs')) for (const name of Object.keys(scenes)) {
  const r = play(name), f = s => `${s.matched} found, ${s.found - s.matched} false`; console.log(name.padEnd(36), `attacks ${r.want}`.padEnd(12), 'new:', f(r.ours).padEnd(22), 'current:', f(r.first), `at ${r.first.fps} fps`);
}
