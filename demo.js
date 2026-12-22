// Both detectors on synthetic scenes, drawn and played in the browser. No build step, no network.
import { scenes, session } from './bench/synth.mjs';
import { run, merge } from './bench/replay.mjs';
import { runBaseline, bestShift } from './bench/baseline.mjs';
import { score, pair } from './bench/metrics.mjs';
import { ContactDetector } from './src/detector.js';
import model from './src/model.js';

const $ = id => document.getElementById(id), COLOR = { new: '#2fae8f', now: '#cf8431', played: '#f6f1e4', bad: '#ff7d6b', hair: '#30454a', soft: '#b1c7c4' };
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 13, 17, 0], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]], PENTATONIC = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];
let now = null, sound = null, voice = 'new', camera = 'live', started = 0, clock = null, chosen = 'a neighbour rises with every note';

function analyse(name) {
  const s = session({ seed: 7, ...scenes[name]() }), want = merge(s.attacks);
  // Like a live camera: the picture is late and holds joint positions only. Best case: in time, with the motion between frames.
  const late = camera === 'live' ? .04 : 0, seen = late ? { ...s, frames: s.frames.map(f => ({ ...f, extra: undefined })) } : s;
  const fresh = run(seen, new ContactDetector(model, { width: s.width, height: s.height, lag: late ? -late : s.lag, tuneLag: false }), late ? { latency: late } : {}).hits.map(h => ({ time: h.time, id: h.id }));
  const old = [1, 2, 3].map(every => {
    let hits = runBaseline(s, { offset: s.lag, every }).hits; const k = want.length ? bestShift(want, merge(hits.map(h => h.time))) : 0; hits = hits.map(h => ({ time: h.time + k, id: h.id }));
    const r = score({ reference: want.map(t => ({ t })), found: merge(hits.map(h => h.time)) }); return { hits, gain: 2 * r.matched - r.found, fps: 60 / every };
  }).sort((a, b) => b.gain - a.gain)[0];
  const lane = hits => { const t = merge(hits.map(h => h.time)), ok = new Set(pair(want, t, .05).map(p => p[1])), got = new Set(pair(want, t, .05).map(p => p[0])); return { hits, good: t.filter((_, i) => ok.has(i)), extra: t.filter((_, i) => !ok.has(i)), missed: want.filter((_, i) => !got.has(i)) }; };
  return { name, s, want, new: lane(fresh), now: lane(old.hits), fps: old.fps, end: s.times.at(-1) };
}

function fit(canvas) { const r = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); } const g = canvas.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }

function hands(t) {
  const [g, w, h] = fit($('hands')), { s } = now, f = s.frames[Math.min(s.frames.length - 1, Math.max(0, Math.round(t * 60)))], k = w / 1160, at = p => [(p.x * s.width - 380) * k, (p.y * s.height - 190) * k];
  g.lineCap = g.lineJoin = 'round';
  f.hands.forEach((hand, i) => {
    g.strokeStyle = '#41606a'; g.lineWidth = 15 * k; for (const line of BONES) { g.beginPath(); line.forEach((j, n) => g[n ? 'lineTo' : 'moveTo'](...at(hand[j]))); g.stroke(); }
    [4, 8, 12, 16, 20].forEach(j => {
      const [x, y] = at(hand[j]); g.fillStyle = '#d7cfbb'; g.beginPath(); g.arc(x, y, 8.5 * k, 0, 7); g.fill();
      for (const [who, r] of [['now', 27], ['new', 18]]) { const last = now[who].hits.findLast(q => q.time <= t && q.id === `${i}:${j}`); if (!last || t - last.time > .32) continue; g.globalAlpha = 1 - (t - last.time) / .32; g.strokeStyle = COLOR[who]; g.lineWidth = 4.5 * k; g.beginPath(); g.arc(x, y, r * k, 0, 7); g.stroke(); g.globalAlpha = 1; }
    });
  });
  g.font = `${Math.max(12, 15 * k)}px system-ui,sans-serif`; [['new', 'New detector'], ['now', 'Current tracker']].forEach(([who, label], i) => { const y = h - 16 - i * Math.max(18, 24 * k); g.strokeStyle = COLOR[who]; g.lineWidth = 3; g.beginPath(); g.arc(w / 2 - 52, y - 4, 6, 0, 7); g.stroke(); g.fillStyle = COLOR.soft; g.fillText(label, w / 2 - 38, y); });
}

function lanes(t) {
  const [g, w, h] = fit($('lanes')), narrow = w < 560, left = narrow ? 14 : Math.min(150, w * .26), x = v => left + (w - left - 16) * v / now.end, rows = [['What was played', 'played'], ['Current tracker', 'now'], ['New detector', 'new']], size = Math.max(12, Math.min(15, w / 60)); g.font = `${size}px system-ui,sans-serif`; g.textBaseline = 'middle';
  rows.forEach(([label, who], i) => {
    const y = h * (.2 + .28 * i); g.fillStyle = COLOR.soft; g.fillText(label, 14, narrow ? y - 23 : y); g.strokeStyle = COLOR.hair; g.lineWidth = 1; g.beginPath(); g.moveTo(left, y); g.lineTo(w - 16, y); g.stroke();
    const dot = (v, fill) => { g.beginPath(); g.arc(x(v), y, 4.5, 0, 7); if (fill) { g.fillStyle = COLOR[who]; g.fill(); } else { g.fillStyle = '#0a161a'; g.fill(); g.strokeStyle = COLOR.soft; g.lineWidth = 1.5; g.stroke(); } };
    if (who === 'played') return now.want.forEach(v => dot(v, true)); const q = now[who]; q.missed.forEach(v => dot(v, false)); q.good.forEach(v => dot(v, true));
    g.strokeStyle = COLOR.bad; g.lineWidth = 2; for (const v of q.extra) { g.beginPath(); g.moveTo(x(v) - 5, y - 13); g.lineTo(x(v) + 5, y - 3); g.moveTo(x(v) + 5, y - 13); g.lineTo(x(v) - 5, y - 3); g.stroke(); }
  });
  g.fillStyle = COLOR.soft; g.fillText('●  attack      ○  missed      ×  false', left, h - 12); if (started && t >= 0 && t <= now.end) { g.strokeStyle = COLOR.played; g.globalAlpha = .55; g.beginPath(); g.moveTo(x(t), 8); g.lineTo(x(t), h - 28); g.stroke(); g.globalAlpha = 1; }
}

function tell() {
  const n = now.want.length, line = (label, q) => `<tr><td>${label}</td><td>${n ? `${q.good.length} of ${n}` : 'none played'}</td><td>${q.extra.length}</td></tr>`;
  $('score').innerHTML = `<table><tr><th>Detector</th><th>Attacks found</th><th>False attacks</th></tr>${line(`Current tracker, ${now.fps} fps`, now.now)}${line('New detector', now.new)}</table>`;
}

function play() {
  clock ??= new AudioContext(); clock.resume(); sound?.forEach(n => { try { n.stop(); } catch { /* already over */ } }); const from = clock.currentTime + .08, { s } = now; started = from; sound = [];
  const table = clock.createBuffer(1, s.sound.length, s.rate); table.copyToChannel(s.sound, 0); const src = clock.createBufferSource(), loud = clock.createGain(); src.buffer = table; loud.gain.value = voice === 'table' ? 6 : 2.5; src.connect(loud).connect(clock.destination); src.start(from); sound.push(src);
  if (voice !== 'table') for (const { time, id } of now[voice].hits) {
    const [i, j] = id.split(':').map(Number), o = clock.createOscillator(), a = clock.createGain(), at = from + time; o.type = 'triangle'; o.frequency.value = 220 * 2 ** (PENTATONIC[(i ? 0 : 5) + j / 4 - 1] / 12);
    a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(.16, at + .004); a.gain.exponentialRampToValueAtTime(.0008, at + .7); o.connect(a).connect(clock.destination); o.start(at); o.stop(at + .75); sound.push(o);
  }
}
function frame() { if (now) { const t = clock && started ? clock.currentTime - started : 0; hands(Math.min(now.end, Math.max(0, t))); lanes(t); } requestAnimationFrame(frame); }
function choose(name, listen) { chosen = name; [...$('chips').children].forEach(b => b.setAttribute('aria-pressed', b.textContent.toLowerCase() === name)); $('score').textContent = 'Listening to the table…'; setTimeout(() => { now = analyse(name); tell(); started = 0; if (listen) play(); }, 30); }

for (const name of Object.keys(scenes)) { const b = document.createElement('button'); b.textContent = name[0].toUpperCase() + name.slice(1); b.onclick = () => choose(name, true); $('chips').append(b); }
const group = (box, options, first, pick) => { for (const [id, label] of options) { const b = document.createElement('button'); b.textContent = label; b.setAttribute('aria-pressed', id === first); b.onclick = () => { [...$(box).children].forEach(q => q.setAttribute('aria-pressed', q === b)); pick(id); }; $(box).append(b, ' '); } };
group('ears', [['new', 'New detector'], ['now', 'Current tracker'], ['table', 'Table only']], voice, id => { voice = id; play(); });
group('cameras', [['live', 'Like a live camera'], ['best', 'Best case']], camera, id => { camera = id; choose(chosen, true); });
$('play').onclick = play; choose(chosen, false); frame();
