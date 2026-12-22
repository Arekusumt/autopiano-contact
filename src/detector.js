'use strict';
// Contact detection as a question of evidence.
//
//   log-odds(attack) = what the eye expected at that moment + what the ear heard then
//
// The eye alone knows who is moving; the ear alone knows exactly when something knocked.
// Neither may play a note by itself: a knock with still hands stays silent, and so does a
// finger that comes back to rest without touching. That needs a picture in time. 40 ms late,
// the eye can only predict, and a third or more of foreign knocks over resting hands play.
// A very sure eye can overrule a quiet ear, which is what a pianissimo needs. There is no
// refractory period shared by both hands. A trill, a rolled chord or a late melody over its
// bass are separate events.
//
// Two clocks. Contacts happen in the camera's clock, knocks in the microphone's. `lag` is
// how late the same event appears in the sound: +0.11 s in our phone recordings, negative
// in a live browser. LagClock measures it from the playing.
//
// Drop-in: update(hands, seconds, peak, sensitivity, requireTap) answers like the first
// tracker, {hits, offs, tips, audio}. Feed raw samples to listen() to use the real ear.

import { OnsetStatistic, HOP } from './onset.js';
import { Network, HandEye, oddsAt, STEP } from './eye.js';
import { LagClock } from './clock.js';
import { TIPS } from './kinematics.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const logit = p => Math.log(p / (1 - p)), sigmoid = z => 1 / (1 + Math.exp(-z));

// What a value of the onset statistic is worth, in nats. Fitted on development takes only:
// ratio of the densities of ln S at real attacks and in windows without one. It saturates
// on purpose. However loud a knock is, it cannot prove by itself that a finger made it.
const WORTH = [[4, -3.8], [8, -2.7], [12, -1.7], [16, -.9], [20, -.3], [25, .35], [40, 1.45], [80, 2.55], [400, 3.1]];
export function worth(s) {
  if (s <= WORTH[0][0]) return WORTH[0][1];
  for (let i = 1; i < WORTH.length; i++) if (s < WORTH[i][0]) {
    const [a, u] = WORTH[i - 1], [b, v] = WORTH[i];
    return u + (v - u) * Math.log(s / a) / Math.log(b / a);
  }
  return WORTH.at(-1)[1];
}

export const DEFAULTS = {
  threshold: 0,                        // nats needed at sensitivity 0.5
  range: 5,                            // nats between sensitivity 0 and 1
  start: 14,                           // onset statistic that opens a transient
  dead: .055,                          // the same finger cannot land twice within this time
  // Fusion weights: logistic regression on candidates of the development takes, each seen
  // through a network that had not been trained on its take. A third of the knocks shown
  // to it were foreign (the soundtrack of another take over these hands). Without them the
  // fit trusts any loud knock, because nobody else ever knocked during a recording.
  base: .17, eye: .79, ear: .72, sure: 1.5, blind: -5,
  echo: 3.7, rattle: .1,               // a knock right after another is often the same finger settling
  extra: 1,                            // nats a second finger must add, because its knock is already explained
  match: .026,                         // a sight and a knock this close are the same contact
  wait: .022,                          // how long after a silent contact the ear may still answer
  lift: .11,                           // travel that ends a held note, in palm widths
};

export class ContactDetector {
  constructor(model, options = {}) {
    const { width = 1280, height = 720, rate = 48000, lag = 0, spread = .08, tuneLag = true, onHit = null, ...rest } = options;
    this.net = model instanceof Network ? model : model ? new Network(model) : null;
    this.eyes = this.net ? [0, 1].map(() => new HandEye(this.net, width, height)) : [];
    this.ear = new OnsetStatistic(rate); this.rate = rate; this.settings = { ...DEFAULTS, ...rest };
    this.clock = new LagClock({ guess: lag, spread }); this.lag = lag; this.tuneLag = tuneLag; this.onHit = onHit;
    this.frames = [[], []]; this.sound = []; this.knock = null; this.pending = []; this.queue = []; this.offs = [];
    this.fingers = [0, 1].map(() => TIPS.map(() => ({ hit: -Infinity, held: false, x: 0, y: 0, path: [0, 0] })));
    this.seen = [-Infinity, -Infinity]; this.centers = [null, null]; this.heard = -Infinity; this.raw = false;
    this.sensitivity = .5; this.requireTap = false; this.quietPeak = .002; this.lastPeak = 0; this.flag = false;
    this.own = []; this.knocks = []; this.probe = null;
  }

  // ---- the ear -----------------------------------------------------------------------
  // samples: mono, consecutive. time: clock of the first one, in seconds.
  listen(samples, time) {
    this.raw = true; const base = time - this.ear.count * HOP / this.rate - this.ear.fill / this.rate;
    this.ear.push(samples, (s, at) => this.hear(base + at / this.rate, s.value, s.rms(3)));
  }
  // The application may warn about its own notes, so that a loudspeaker cannot play itself.
  played(time, seconds = .03) { this.own.push([time - .004, time + seconds]); if (this.own.length > 40) this.own.shift(); }

  hear(time, value, level = 0) {
    this.heard = time;
    if (this.own.some(([a, b]) => time >= a && time <= b)) value *= .15;
    this.sound.push([time, value, level]); while (this.sound[0][0] < time - .6) this.sound.shift();
    const k = this.knock;
    // A knock opens when the statistic rises, and closes when it has fallen well below its
    // peak. A second rise after a dip is a second knock, however close.
    if (!k || k.closed) {
      const dip = k ? k.dip : 0;
      if (value > this.settings.start && value > 2.2 * dip) {
        this.knock = { start: time - HOP / this.rate, peak: value, level, dip: value, used: null, closed: false };
        this.knocks.push(this.knock); while (this.knocks[0].start < time - .6) this.knocks.shift();
      }
      else if (k) k.dip = Math.min(k.dip, value);
    } else {
      k.peak = Math.max(k.peak, value); k.level = Math.max(k.level, level);
      if (value < .35 * k.peak || time - k.start > .04) { k.closed = true; k.dip = value; this.clock.tap(k.start, sigmoid(worth(k.peak))); this.flag = true; }
    }
    if (this.knock && !this.knock.closed && !this.knock.used) this.judge(this.knock.start - this.lag, worth(this.knock.peak), time, this.knock);
    this.settle(time);
  }
  loudest(from, to) { let s = 0; for (const [t, v] of this.sound) if (t >= from && t <= to) s = Math.max(s, v); return s; }

  // ---- the eye -----------------------------------------------------------------------
  // Strike log-odds of every finger for a contact at `time` (camera clock), read from the
  // newest frame that still has something to say about it.
  expect(time) {
    const out = [];
    this.frames.forEach((list, h) => {
      let frame = null; const first = this.net?.leads[0] ?? -3;
      for (let i = list.length - 1; i >= 0; i--) if ((time - list[i].time) / STEP >= first - .5) { frame = list[i]; break; }
      if (!frame || time - frame.time > 13 * STEP) return;
      for (let f = 0; f < 5; f++) {
        let q = -30; for (const d of [-1, 0, 1]) q = Math.max(q, oddsAt(frame.odds[f], this.net.leads, time - frame.time + d * STEP));
        const s = this.fingers[h][f]; if (time - s.hit < this.settings.dead) q = -30;
        out.push({ h, f, q, frame });
      }
    });
    return out;
  }
  weigh(eye, ear) { const o = this.settings; return o.base + o.eye * clamp(eye, o.blind, o.sure) + o.ear * ear; }
  bar() { return this.settings.threshold + this.settings.range * (.5 - this.sensitivity); }

  // time: moment of contact in the camera clock. ear: nats. now: when we decide.
  judge(time, ear, now, knock = null) {
    if (this.requireTap && ear <= 0) return false;
    const view = this.expect(time); if (!view.length) return false;
    // Whether somebody landed is one question, who did it is another. The first adds up
    // every finger; the second takes the best one.
    let none = 1; for (const v of view) none *= 1 - sigmoid(v.q);
    const o = this.settings, any = logit(clamp(1 - none, 1e-9, 1 - 1e-9)), bar = this.bar();
    const since = Math.min(...this.fingers.flat().map(f => Math.abs(time - f.hit)));
    const total = this.weigh(any, ear) - o.echo * Math.max(0, 1 - since / o.rattle);
    this.probe?.({ time: time + this.lag, raw: any, ear, since, total, knock: !!knock, now, lead: (time - Math.max(...view.map(v => v.frame.time))) / STEP, each: view.map(v => +v.q.toFixed(2)) });
    if (total < bar) return false;
    view.sort((a, b) => b.q - a.q);
    view.forEach((v, i) => { if (!i || this.weigh(v.q, 0) - o.extra > bar) this.emit(v, time, i ? this.weigh(v.q, 0) : total, ear, now, knock); });
    if (knock) knock.used = view[0];
    return true;
  }
  // Another finger under a knock that already has an owner: the ear has nothing to add.
  join({ h, f, time }, knock, now) {
    const v = this.expect(time).find(x => x.h === h && x.f === f); if (!v || this.requireTap && !knock) return;
    const total = this.weigh(v.q, 0); if (total - this.settings.extra > this.bar()) this.emit(v, knock.start - this.lag, total, 0, now, knock);
  }
  emit({ h, f, frame }, time, total, ear, now, knock) {
    const s = this.fingers[h][f], tip = frame.tips[f]; if (s.held) this.offs.push(`${h}:${TIPS[f]}`);
    Object.assign(s, { hit: time, held: true, x: tip.x, y: tip.y, path: [0, 0] });
    const speed = Math.min(3, frame.speed[f]), level = knock?.level ?? this.levelNear(time + this.lag);
    const hit = {
      id: `${h}:${TIPS[f]}`, hand: h, finger: f, x: tip.x, y: tip.y, time: time + this.lag, decided: now,
      p: sigmoid(total), confirmed: ear > 0, level, speed, score: total, phase: 'hit', state: s,
      amp: clamp(.19 + Math.sqrt(level * 4) * 1.5 + speed * .05, .16, 1),
    };
    this.queue.push(hit); this.onHit?.(hit);
  }
  levelNear(time) { let s = 0; for (const [t, , l] of this.sound) if (Math.abs(t - time) < .02) s = Math.max(s, l); return s; }

  // A contact seen without a knock waits until the ear has had its chance to answer.
  settle(now) {
    if (!this.pending.length) return;
    this.pending = this.pending.filter(p => {
      const deadline = p.time + this.lag + this.settings.wait;
      if (this.raw && now < deadline) return true;
      if (Math.abs(p.time - this.fingers[p.h][p.f].hit) < this.settings.dead) return false;
      if (!this.raw && !this.peaks) { this.judge(p.time, 0, p.time); return false; }
      const at = p.time + this.lag, near = this.knocks.filter(k => Math.abs(k.start - at) < this.settings.match).sort((a, b) => Math.abs(a.start - at) - Math.abs(b.start - at));
      const fresh = near.find(k => !k.used), when = Math.max(now, p.time);
      if (fresh) this.judge(fresh.start - this.lag, worth(fresh.peak), when, fresh);
      else if (near.length) this.join(p, near[0], when);
      else this.judge(p.time, worth(this.loudest(at - .014, deadline)), when);
      return false;
    });
  }

  // hands: up to two arrays of 21 landmarks. time: camera clock. peak: loudest high-passed
  // sample since the last frame, only used when nobody calls listen().
  // extra: optional [{flow, grow}] per hand, in the same order as hands.
  update(hands, time, peak = 0, sensitivity = this.sensitivity, requireTap = this.requireTap, extra = []) {
    this.sensitivity = sensitivity; this.requireTap = requireTap;
    if (!this.raw && peak > 0) this.hearPeak(peak, time);
    const tips = [], order = this.identify(hands, time);
    hands.forEach((hand, i) => {
      const h = order[i], eye = this.eyes[h]; if (!eye) return;
      if (time - this.seen[h] > .15) { eye.reset(); this.frames[h] = []; }
      this.seen[h] = time;
      this.perceive(h, time, eye.update(hand, time, extra[i]?.flow, extra[i]?.grow), tips);
    });
    for (const h of [0, 1]) if (time - this.seen[h] > .15) this.release(h);
    if (this.tuneLag && this.net) { const c = this.clock.estimate(); if (c.trust > 6 && c.pairs > 12) this.lag += .1 * (c.lag - this.lag); }
    this.settle(this.raw ? this.heard : time);
    const answer = { hits: this.queue, offs: this.offs, tips, audio: this.flag };
    this.queue = []; this.offs = []; this.flag = false; return answer;
  }
  // One frame of one hand, after the network. Separate, so that a bench can inject
  // cross-validated predictions.
  perceive(h, time, seen, tips = []) {
    if (!seen) return;
    const { odds, rows, dt } = seen, list = this.frames[h];
    const speed = rows.map(r => Math.hypot(r[0], r[1])), before = list.at(-1);
    list.push({ time, odds, tips: seen.tips, speed: speed.map((v, f) => Math.max(v, ...(list.slice(-4).map(p => p.speed[f])))) }); if (list.length > 40) list.shift();
    const back = this.net.leads.indexOf(-2);
    for (let f = 0; f < 5; f++) {
      const s = this.fingers[h][f], id = `${h}:${TIPS[f]}`, now = odds[f][back], last = before ? before.odds[f][back] : -30;
      // The eye's own candidate: the strike odds have just peaked, two frames after contact.
      if (before && last > now && last >= (list.at(-3)?.odds[f][back] ?? -30) && last > this.bar() - WORTH.at(-1)[1] - 1) {
        const t = before.time - 2.5 * STEP; this.clock.touch(t, sigmoid(last)); this.pending.push({ h, f, time: t });
      }
      if (s.held && time - s.hit > .05) {
        const fade = Math.exp(-dt / 1.2); s.path = [s.path[0] * fade + rows[f][0] * dt, s.path[1] * fade + rows[f][1] * dt];
        if (Math.hypot(...s.path) > this.settings.lift) { s.held = false; this.offs.push(id); }
      }
      const soon = Math.max(...odds[f].slice(this.net.leads.indexOf(1), this.net.leads.indexOf(3) + 1));
      tips.push({ id, x: seen.tips[f].x, y: seen.tips[f].y, state: s, speed: speed[f], odds: now, phase: s.held ? 'held' : soon > -1.5 ? 'down' : rows[f][0] > .6 ? 'lift' : 'rest' });
    }
  }
  release(h) { this.fingers[h].forEach((s, f) => { if (s.held) { s.held = false; this.offs.push(`${h}:${TIPS[f]}`); } }); }

  // Which hand is which: nearest previous centre, or left and right of the image at first.
  identify(hands, time) {
    const x = hands.map(p => p[9].x), y = hands.map(p => p[9].y), c = this.centers, far = (i, h) => c[h] ? Math.hypot(x[i] - c[h].x, y[i] - c[h].y) : null;
    let order;
    if (hands.length === 2) {
      const known = c[0] && c[1];
      order = (known ? far(0, 0) + far(1, 1) <= far(0, 1) + far(1, 0) : x[0] <= x[1]) ? [0, 1] : [1, 0];
    } else order = hands.map((_, i) => { const a = far(i, 0) ?? (x[i] > .5 ? .45 : .3), b = far(i, 1) ?? (x[i] > .5 ? .3 : .45); return a <= b ? 0 : 1; });
    hands.forEach((_, i) => { c[order[i]] = { x: x[i], y: y[i], time }; });
    return order;
  }
  // Coarse ear for callers that only have one peak per frame: same statistic, one band.
  hearPeak(peak, time) {
    this.peaks = true; const r = (peak / Math.max(this.quietPeak, .7 * this.lastPeak, 1e-5)) ** 2;
    this.hear(time - STEP / 2, r > 1 ? 6 * (r - 1 - Math.log(r)) : 0, peak / 4); if (this.knock && !this.knock.closed) { this.knock.closed = true; this.knock.dip = 0; this.flag = true; }
    this.quietPeak = Math.max(1e-4, .94 * this.quietPeak + .06 * Math.min(this.quietPeak * 1.32, peak)); this.lastPeak = peak;
  }
}
