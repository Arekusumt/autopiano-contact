// The current tracker (src/contact.js, copied unchanged from AutoPiano) behind the same bench.
import '../src/contact.js';
import { peaks } from './replay.mjs';
import { pair } from './metrics.mjs';

// offset: seconds added to the sound so that both clocks agree. The tracker was written
// for one clock, so 0 reproduces the application and session.lag gives it a fair start.
// shorten: does nothing until lift-rule.patch has been applied to src/contact.js.
export function runBaseline(session, { every = 1, sensitivity = .5, requireTap = false, offset = 0, hearing = true, shorten = 0 } = {}) {
  const tracker = new globalThis.ContactTracker(), loud = session.loud ??= peaks(session), hits = [], offs = []; let before = null;
  session.frames.forEach((f, i) => {
    if (i % every) return;
    const from = (before ?? f.time - every / 60) + offset, to = f.time + offset; before = f.time;
    const answer = tracker.update(f.hands, f.time, hearing ? loud(from, to) : 0, sensitivity, requireTap, shorten, session.height / session.width);
    for (const h of answer.hits) hits.push({ time: f.time, id: h.id, confirmed: h.confirmed, amp: h.amp });
    for (const id of answer.offs) offs.push({ id, time: f.time });
  });
  return { hits, offs };
}

// A constant delay is not a detection error. Before scoring, each detector may be moved by
// the one constant that suits it best, and the constant is reported.
export function bestShift(reference, times, tolerance = .05, span = .2) {
  let best = [-1, 0, 0];
  for (let d = -span; d <= span + 1e-9; d += .005) {
    const p = pair(reference, times.map(t => t + d), tolerance), cost = p.reduce((s, [i, j]) => s + Math.abs(reference[i] - times[j] - d), 0);
    if (p.length > best[0] || (p.length === best[0] && cost < best[1])) best = [p.length, cost, d];
  }
  return best[2];
}
