// Synthetic hands over a synthetic table. No recording of anybody is needed to test.
//
// The motion follows what sixty-hertz film of a pianist shows. A finger rises slowly for
// about a tenth of a second, turns, and falls in some 65 ms while it accelerates; the tip
// travels towards the palm and shrinks, and stops within one frame. A reflex lift comes
// back gently instead. Only a landing makes a sound, and the sound is a few damped modes
// of the table plus a short burst of high-frequency skin noise.

const TAU = Math.PI * 2;
export function random(seed = 1) {
  let a = seed >>> 0;
  const u = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  u.normal = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(TAU * u()); return u;
}
const jerk = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (10 - 15 * x + 6 * x * x);        // minimum-jerk step

// Right hand seen from above, wrist at the origin, in palm widths: [towards thumb, forward].
const POSE = [[0, 0], [.45, .3], [.82, .62], [1.0, .92], [1.1, 1.18],
  [.5, 1.3], [.57, 1.66], [.6, 1.86], [.6, 2.02], [.13, 1.36], [.15, 1.78], [.15, 2.0], [.15, 2.18],
  [-.2, 1.3], [-.25, 1.68], [-.27, 1.88], [-.28, 2.05], [-.5, 1.18], [-.62, 1.46], [-.67, 1.62], [-.7, 1.77]];
// How far the tip moves when the finger is fully raised: [forward, towards thumb, growth].
const RAISE = [[.03, .05, .2], [.17, -.1, .11], [.17, -.1, .15], [.14, -.1, .08], [.12, -.17, .08]];

// gesture: {at, hand, finger, kind, height, fall, stay}
//   tap    rises, falls, lands at `at`, stays down `stay` seconds
//   lift   rises and comes back gently, touching nothing. `at` is the end of the return
//   hover  falls like a tap but stops above the table: no contact, no sound
//   slide  the whole hand moves by `by` palm widths and arrives at `at`
function raise(g, t) {
  const h = g.height ?? 1, fall = g.fall ?? .066, d = t - g.at;
  if (g.kind === 'lift') { const up = .16, down = g.fall ?? .17; return h * .8 * (jerk((d + down + up) / up) - jerk((d + down) / down)); }
  if (g.kind === 'tap' || g.kind === 'hover') {
    const start = -fall - .17, floor = g.kind === 'hover' ? .45 : 0;
    if (d < -fall) return h * jerk((d - start) / .17);
    if (d < 0) return h * (1 - (1 - floor) * ((d + fall) / fall) ** 2.2);
    return h * floor * (1 - jerk((d - .05) / .25));
  }
  return 0;
}

export function session({ gestures, seconds, seed = 1, fps = 60, lag = 0, jitter = 1.3, flow = true, noise = .0006, speaker = 0, bangs = [], width = 1920, height = 1080, span = 150, turned = false }) {
  const rnd = random(seed), rate = 48000, n = Math.round(seconds * fps), times = Array.from({ length: n }, (_, i) => i / fps);
  const home = [[width * .33, height * .24], [width * .67, height * .24]], frames = [], old = [null, null], wobble = [0, 1].map(() => POSE.map(() => [0, 0]));
  const drift = [0, 1].map(() => [rnd() * 9, rnd() * 9]);
  const pose = (hand, t) => {
    let sx = .012 * Math.sin(1.3 * t + drift[hand][0]), sy = .012 * Math.sin(1.7 * t + drift[hand][1]);
    for (const g of gestures) if (g.kind === 'slide' && g.hand === hand) { const k = jerk((t - g.at + (g.fall ?? .28)) / (g.fall ?? .28)); sx += g.by[0] * k; sy += g.by[1] * k; }
    const up = [0, 0, 0, 0, 0]; for (const g of gestures) if (g.hand === hand && g.finger != null) up[g.finger] = Math.max(up[g.finger], raise(g, t));
    // The palm answers a little to every finger, and raising one drags its neighbours.
    const pull = up.map((v, f) => Math.max(v, .16 * (up[f - 1] ?? 0), .16 * (up[f + 1] ?? 0)));
    return POSE.map(([x, y], j) => {
      const f = j ? (j - 1) >> 2 : -1, part = j ? [.05, .3, .62, 1][(j - 1) & 3] : 0; let a = x + sx, b = y + sy;
      if (f >= 0) { a += pull[f] * RAISE[f][1] * part; b += pull[f] * RAISE[f][0] * part; }
      // Slot 0 is the right hand of a player filmed from the front: fingers point down.
      const dir = hand ? 1 : -1; return { x: home[hand][0] + dir * a * span, y: home[hand][1] + b * span * .9, up: f >= 0 ? pull[f] * part : 0 };
    });
  };
  for (const t of times) {
    const hands = [], extra = [];
    for (const h of [0, 1]) {
      const p = pose(h, t), q = old[h]; old[h] = p;
      const seen = p.map((v, j) => {                 // tracker jitter is correlated from frame to frame
        const w = wobble[h][j]; w[0] = .55 * w[0] + jitter * .84 * rnd.normal(); w[1] = .55 * w[1] + jitter * .84 * rnd.normal();
        const x = v.x + w[0], y = v.y + w[1]; return turned ? { x: 1 - x / width, y: 1 - y / height, z: -.04 * v.up } : { x: x / width, y: y / height, z: -.04 * v.up };
      });
      const s = turned ? -1 : 1;
      hands.push(seen); extra.push(flow && q ? {
        flow: p.map((v, j) => ({ dx: s * (v.x - q[j].x) + .1 * rnd.normal(), dy: s * (v.y - q[j].y) + .1 * rnd.normal(), ok: true })),
        grow: [0, 1, 2, 3, 4].map(f => (p[4 + f * 4].up - q[4 + f * 4].up) * RAISE[f][2] + .002 * rnd.normal()),
      } : {});
    }
    frames.push({ time: t, hands, extra, slots: [0, 1] });
  }
  // Sound: background, landings, own piano through the loudspeaker, foreign bangs.
  const sound = new Float32Array(Math.round((seconds + Math.max(0, lag)) * rate)); let b0 = 0;
  for (let i = 0; i < sound.length; i++) { b0 = .985 * b0 + .17 * rnd.normal(); sound[i] = noise * (b0 + .35 * rnd.normal()); }
  const knock = (at, level, modes, hiss) => {
    const from = Math.round((at + lag) * rate), phases = modes.map(() => rnd() * .6);
    for (let i = 0; i < rate * .12 && from + i < sound.length; i++) { if (from + i < 0) continue; const z = i / rate, on = 1 - Math.exp(-z / .0006); let v = 0; modes.forEach(([hz, amp, decay], k) => { v += amp * Math.sin(TAU * hz * z + phases[k]) * Math.exp(-z / decay); }); sound[from + i] += level * on * (v + hiss * rnd.normal() * Math.exp(-z / .003)); }
  };
  const attacks = [];
  for (const g of gestures) if (g.kind === 'tap') {
    const force = (g.height ?? 1) * .066 / (g.fall ?? .066), level = .03 * force ** 1.4 * (g.mute ? 0 : 1); attacks.push(g.at + lag);
    if (level) knock(g.at, level, [[95 + 20 * rnd(), 1, .016], [185 + 40 * rnd(), .8, .012], [340 + 60 * rnd(), .5, .009], [900 + 300 * rnd(), .25, .005]], .35);
    if (speaker) piano(sound, Math.round((g.at + lag + .028) * rate), rate, 130 * 2 ** ((g.finger + 5 * g.hand) / 6), speaker * force);
  }
  for (const b of bangs) knock(b.at, b.level ?? .2, [[70, 1, .03], [140, .9, .025], [260, .6, .02], [1200, .3, .008]], .5);
  attacks.sort((a, b) => a - b);
  return { name: 'synthetic', kind: 'synthetic', width, height, rate, lag, times, frames, sound, attacks, doubtful: [], rest: [], gestures };
}

function piano(sound, from, rate, hz, level) {       // hammer noise and decaying partials
  for (let i = 0; i < rate * .9 && from + i < sound.length; i++) {
    const z = i / rate; let v = 0; for (let k = 1; k <= 7; k++) v += Math.sin(TAU * hz * k * z * (1 + 4e-4 * k * k)) * Math.exp(-z * (1.6 + k)) / k;
    sound[from + i] += .02 * level * (1 - Math.exp(-z / .002)) * v;
  }
}

const tap = (at, hand, finger, more = {}) => ({ kind: 'tap', at, hand, finger, ...more });
// Every gesture the instrument must tell apart, with what should be heard.
export const scenes = {
  'hands resting': () => ({ seconds: 20, gestures: [] }),
  'reflex lifts': () => ({ seconds: 14, gestures: Array.from({ length: 16 }, (_, i) => ({ kind: 'lift', at: 1.2 + i * .75, hand: i & 1, finger: 1 + i % 4, height: .5 + .1 * (i % 5) })) }),
  'falls that stop above the table': () => ({ seconds: 12, gestures: Array.from({ length: 12 }, (_, i) => ({ kind: 'hover', at: 1.2 + i * .85, hand: i & 1, finger: 1 + i % 4 })) }),
  'wrist shifts': () => ({ seconds: 12, gestures: Array.from({ length: 12 }, (_, i) => ({ kind: 'slide', at: 1.2 + i * .85, hand: i & 1, by: [(i % 4 < 2 ? 1 : -1) * .9, .1] })) }),
  'somebody knocks on the table': () => ({ seconds: 12, gestures: [], bangs: Array.from({ length: 12 }, (_, i) => ({ at: 1 + i * .87, level: .05 + .04 * (i % 5) })) }),
  'single notes': () => ({ seconds: 14, gestures: Array.from({ length: 20 }, (_, i) => tap(1 + i * .6, i & 1, [1, 2, 3, 4, 0][i % 5])) }),
  'held notes': () => ({ seconds: 14, gestures: Array.from({ length: 6 }, (_, i) => tap(1 + i * 2, i & 1, 1 + i % 4, { stay: 1.6 })) }),
  'one finger repeats': () => ({ seconds: 7, gestures: Array.from({ length: 20 }, (_, i) => tap(1 + i * .25, 0, 1, { height: .8 })) }),
  'trill': () => ({ seconds: 5, gestures: Array.from({ length: 30 }, (_, i) => tap(1 + i * .095, 0, 1 + i % 2, { height: .6, fall: .055 })) }),
  'semiquavers, ten per second': () => ({ seconds: 6, gestures: Array.from({ length: 40 }, (_, i) => tap(1 + i * .1, 0, [1, 2, 3, 4, 3, 2][i % 6], { height: .7, fall: .055 })) }),
  'chords': () => ({ seconds: 11, gestures: Array.from({ length: 12 }, (_, i) => [1, 2, 4].map((f, k) => tap(1 + i * .75 + .004 * k, i & 1, f))).flat() }),
  'bass before melody': () => ({ seconds: 13, gestures: Array.from({ length: 12 }, (_, i) => [tap(1 + i, 1, 4), tap(1.05 + i + .02 * i, 0, 4)]).flat() }),
  'scale from loud to soft': () => ({ seconds: 11, gestures: Array.from({ length: 24 }, (_, i) => tap(1 + i * .38, i < 12 ? 0 : 1, 1 + i % 4, { height: 1.1 - .035 * i, fall: .062 + .0012 * i })) }),
  'through a loudspeaker': () => ({ seconds: 13, speaker: 1, gestures: Array.from({ length: 24 }, (_, i) => tap(1 + i * .45, i & 1, 1 + i % 4)) }),
  'a neighbour rises with every note': () => ({ seconds: 13, gestures: Array.from({ length: 20 }, (_, i) => [tap(1 + i * .55, i & 1, 2), { kind: 'lift', at: 1.16 + i * .55, hand: i & 1, finger: 3, height: .7 }]).flat() }),
};
