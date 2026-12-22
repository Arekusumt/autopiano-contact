'use strict';
// Finger motion relative to the hand, in palm widths per second.
//
// Input: one array of 21 {x, y, z} landmarks per hand, normalised to the image, and
// optionally the sub-pixel displacement of every landmark measured by optical flow.
// Output: for every finger, how its tip and joints move once the rigid motion of the
// palm (translation, rotation and scale) has been removed.
//
// The palm model matters. Subtracting a median of the five fingertips, as the first
// tracker does, turns a chord into "common motion" and erases it.

const TIPS = [4, 8, 12, 16, 20];
const PALM = [0, 1, 5, 9, 13, 17];
const CHANNELS = ['along', 'across', 'grow', 'dip', 'pip', 'palmAlong', 'palmAcross', 'palmScale', 'nearAlong', 'nearAcross'];
const C = CHANNELS.length;

// Least-squares similarity (translation v, scale rate s, rotation rate a) with one
// robust reweighting, so that a single mislocated joint cannot tilt the palm.
function similarity(points, moves) {
  const n = points.length, w = new Array(n).fill(1);
  let cx = 0, cy = 0, vx = 0, vy = 0, s = 0, a = 0;
  for (const [x, y] of points) { cx += x / n; cy += y / n; }
  for (let round = 0; round < 2; round++) {
    let sum = 0, den = 0, ss = 0, aa = 0; vx = vy = 0;
    for (let i = 0; i < n; i++) { sum += w[i]; vx += w[i] * moves[i][0]; vy += w[i] * moves[i][1]; }
    vx /= sum; vy /= sum;
    for (let i = 0; i < n; i++) {
      const dx = points[i][0] - cx, dy = points[i][1] - cy, rx = moves[i][0] - vx, ry = moves[i][1] - vy;
      den += w[i] * (dx * dx + dy * dy); ss += w[i] * (dx * rx + dy * ry); aa += w[i] * (dx * ry - dy * rx);
    }
    s = ss / den; a = aa / den;
    for (let i = 0; i < n; i++) {
      const dx = points[i][0] - cx, dy = points[i][1] - cy;
      const ex = moves[i][0] - vx - s * dx + a * dy, ey = moves[i][1] - vy - s * dy - a * dx;
      w[i] = 1 / (1 + (ex * ex + ey * ey) / .16);
    }
  }
  return { cx, cy, vx, vy, s, a };
}

export class HandMotion {
  // width, height: pixels of the image the landmarks came from. Everything else is measured
  // in the axes of the hand: "along" points to the fingertip, "across" to the thumb. Left
  // and right hands, or a camera turned upside down, therefore produce the same numbers.
  constructor(width = 1280, height = 720) { this.width = width; this.height = height; this.reset(); }
  reset() { this.last = null; this.time = NaN; this.span = NaN; this.home = new Float64Array(5).fill(NaN); }

  // flow: optional [{dx, dy, ok}] in pixels, for the 21 landmarks, from the last frame to
  // this one. grow: optional rate at which the patch around each tip expands, per frame.
  // Returns null for the first frame after a gap, otherwise {rows, reach, dt, tips}.
  update(hand, time, flow = null, grow = null) {
    const q = hand.map(p => [p.x * this.width, p.y * this.height]);
    const raw = Math.hypot(q[5][0] - q[17][0], q[5][1] - q[17][1]);
    const dt = time - this.time, before = this.last;
    const fresh = !before || !(dt > .004) || dt > .15;
    this.span = Number.isFinite(this.span) && !fresh ? this.span + Math.min(1, 1.8 * dt) * (raw - this.span) : raw;
    this.last = q; this.time = time;
    const span = Math.max(8, this.span), reach = TIPS.map((t, k) => {
      const r = Math.hypot(q[t][0] - q[9][0], q[t][1] - q[9][1]) / span;
      if (!Number.isFinite(this.home[k])) this.home[k] = r; else this.home[k] += Math.min(1, dt > 0 && dt < 1 ? dt / 4 : 0) * (r - this.home[k]);
      return r - this.home[k];
    });
    if (fresh) return null;
    const move = q.map((p, j) => flow?.[j]?.ok ? [flow[j].dx, flow[j].dy] : [p[0] - before[j][0], p[1] - before[j][1]]);
    const palm = similarity(PALM.map(j => before[j]), PALM.map(j => move[j]));
    let ux = before[9][0] - before[0][0], uy = before[9][1] - before[0][1]; const ul = Math.max(1e-6, Math.hypot(ux, uy)); ux /= ul; uy /= ul;
    const turn = ux * (before[5][1] - before[17][1]) - uy * (before[5][0] - before[17][0]) > 0 ? 1 : -1;
    const rate = 1 / (dt * span), rows = TIPS.map(() => new Float32Array(C));
    TIPS.forEach((t, k) => {
      const root = before[k ? t - 3 : 2], tip = before[t], len = Math.hypot(tip[0] - root[0], tip[1] - root[1]);
      if (len < 5) return;
      const ax = (tip[0] - root[0]) / len, ay = (tip[1] - root[1]) / len;
      const nx = -ay * turn, ny = ax * turn;
      const residual = j => {
        const dx = before[j][0] - palm.cx, dy = before[j][1] - palm.cy;
        return [move[j][0] - palm.vx - palm.s * dx + palm.a * dy, move[j][1] - palm.vy - palm.s * dy - palm.a * dx];
      };
      const [tx, ty] = residual(t), [dx, dy] = residual(t - 1), [px, py] = residual(t - 2), row = rows[k];
      row[0] = (tx * ax + ty * ay) * rate; row[1] = (tx * nx + ty * ny) * rate;
      row[2] = grow?.[k] != null ? (grow[k] - palm.s) / dt : 0;
      row[3] = (dx * ax + dy * ay) * rate; row[4] = (px * ax + py * ay) * rate;
      row[5] = (palm.vx * ux + palm.vy * uy) * rate; row[6] = (palm.vy * ux - palm.vx * uy) * turn * rate; row[7] = palm.s / dt;
    });
    for (let k = 0; k < 5; k++) for (let j = 0; j < 5; j++) if (j !== k) {
      rows[k][8] += rows[j][0] / 4; rows[k][9] += rows[j][1] / 4;
    }
    return { rows, reach, dt, tips: TIPS.map(t => ({ x: hand[t].x, y: hand[t].y })) };
  }
}

export { TIPS, PALM, CHANNELS };
