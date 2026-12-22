// The ear alone: every knock is an attack if it is strong enough and not the rattle of the
// one before. Same statistic, same calibration, no picture. The control every fusion needs.
import { ContactDetector, DEFAULTS } from '../src/detector.js';

export function runEar(session, { bar = 0, block = 128 } = {}) {
  const d = new ContactDetector(null, { rate: session.rate, tuneLag: false }), hits = []; let last = -Infinity;
  d.judge = (time, ear, now, knock) => {
    const total = ear - DEFAULTS.echo * Math.max(0, 1 - Math.abs(time - last) / DEFAULTS.rattle);
    if (total <= bar) return false; last = time; knock.used = true; hits.push({ time, decided: now }); return true;
  };
  for (let at = 0; at < session.sound.length; at += block) d.listen(session.sound.subarray(at, at + block), at / session.rate);
  return { hits, offs: [] };
}
