// Reads a recorded session from disk. Kept apart so that the rest of the bench also runs in a browser.
import fs from 'node:fs';
import path from 'node:path';

const floats = file => { const b = fs.readFileSync(file); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };

export function load(dir, name) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'));
  const raw = floats(path.join(dir, `${name}.hands.f32`)), W = raw.length / meta.times.length / 2;
  const frames = meta.times.map((time, i) => {
    const hands = [], extra = [], slots = [];
    for (const h of [0, 1]) {
      const at = (i * 2 + h) * W; if (!Number.isFinite(raw[at])) continue;
      hands.push(Array.from({ length: 21 }, (_, j) => ({ x: raw[at + j * 3], y: raw[at + j * 3 + 1], z: raw[at + j * 3 + 2] })));
      const flow = Array.from({ length: 21 }, (_, j) => { const dx = raw[at + 63 + j * 2], dy = raw[at + 64 + j * 2]; return { dx, dy, ok: Number.isFinite(dx) && Number.isFinite(dy) }; });
      extra.push({ flow, grow: Array.from({ length: 5 }, (_, k) => Number.isFinite(raw[at + 105 + k]) ? raw[at + 105 + k] : null) }); slots.push(h);
    }
    return { time, hands, extra, slots };
  });
  return { ...meta, frames, sound: floats(path.join(dir, `${name}.audio.f32`)) };
}
