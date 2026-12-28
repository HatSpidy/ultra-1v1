import { BOXES } from './shared.js';

// A body as points held together by distances (Verlet). It takes over the pose and the momentum of a player who died.
// Order of the points: hips, shoulders, head, elbows, wrists, knees, ankles, toes; right before left.
export const [HIP, SHOULDER, HEAD, ELBOW, WRIST, KNEE, ANKLE, TOE] = [0, 2, 4, 5, 7, 9, 11, 13];
const COUNT = 15, STEP = 1 / 120, GRAVITY = 30;
const WEIGHT = [0.35, 0.35, 0.45, 0.45, 0.9, 1, 1, 1.3, 1.3, 0.8, 0.8, 1, 1, 1.4, 1.4]; // how easily each point is pushed
const RADIUS = [0.12, 0.12, 0.1, 0.1, 0.12, 0.06, 0.06, 0.05, 0.05, 0.075, 0.075, 0.08, 0.08, 0.04, 0.04];
// pairs that keep their distance, and pairs that only stay between two distances (joint limits)
const STICKS = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [2, 4], [3, 4], [2, 5], [3, 6], [5, 7], [6, 8], [0, 9], [1, 10], [9, 11], [10, 12], [11, 13], [12, 14]];
const LIMITS = [
  [0, 4, 0.58, 0.82], [1, 4, 0.58, 0.82], [2, 7, 0.2, 9], [3, 8, 0.2, 9], [0, 11, 0.34, 9], [1, 12, 0.34, 9], [9, 13, 0.36, 0.52], [10, 14, 0.36, 0.52],
  [9, 10, 0.13, 0.62], [11, 12, 0.13, 9], [2, 9, 0.34, 9], [3, 10, 0.34, 9], [5, 6, 0.3, 9], [0, 7, 0.16, 9], [1, 8, 0.16, 9], [0, 8, 0.2, 9], [1, 7, 0.2, 9],
];

export function createRagdoll() {
  const p = new Float32Array(COUNT * 3), old = new Float32Array(COUNT * 3), length = new Float32Array(STICKS.length);
  let left = 0, boxes = [];

  // Pushes point i out of the walls and lets it scrape along them.
  function collide(i) {
    const k = i * 3, r = RADIUS[i];
    for (const { min, max } of boxes) {
      let axis = -1, push = 0, least = Infinity;
      for (let a = 0; a < 3; a++) {
        const low = p[k + a] - min[a] + r, high = max[a] + r - p[k + a];
        if (low <= 0 || high <= 0) { axis = -1; break; }
        if (low < least) { least = low; axis = a; push = -low; }
        if (high < least) { least = high; axis = a; push = high; }
      }
      if (axis < 0) continue;
      p[k + axis] += push;
      const drag = i === 4 || i < 4 ? 0.12 : 0.2;
      for (let a = 0; a < 3; a++) {
        if (a === axis) old[k + a] = p[k + a] + (p[k + a] - push - old[k + a]) * 0.12; // a dull bounce
        else old[k + a] += (p[k + a] - old[k + a]) * drag;
      }
    }
  }
  function pull(i, j, low, high, strength) {
    const a = i * 3, b = j * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    if (d >= low && d <= high) return;
    const k = strength * (d - (d < low ? low : high)) / d / (WEIGHT[i] + WEIGHT[j]), u = k * WEIGHT[i], v = k * WEIGHT[j];
    p[a] += dx * u; p[a + 1] += dy * u; p[a + 2] += dz * u;
    p[b] -= dx * v; p[b + 1] -= dy * v; p[b + 2] -= dz * v;
  }
  // Knees bend forwards and elbows backwards: front is where the hips face.
  function hinge(top, mid, end, fx, fy, fz, sign) {
    const a = top * 3, b = mid * 3, c = end * 3;
    const out = ((p[b] - (p[a] + p[c]) / 2) * fx + (p[b + 1] - (p[a + 1] + p[c + 1]) / 2) * fy + (p[b + 2] - (p[a + 2] + p[c + 2]) / 2) * fz) * sign;
    if (out > 0.015) return;
    const k = (0.015 - out) * 0.3 * sign;
    p[b] += fx * k; p[b + 1] += fy * k; p[b + 2] += fz * k;
    p[c] -= fx * k * 0.5; p[c + 1] -= fy * k * 0.5; p[c + 2] -= fz * k * 0.5;
  }
  function front() {
    const rx = p[0] - p[3], ry = p[1] - p[4], rz = p[2] - p[5];
    const ux = p[6] + p[9] - p[0] - p[3], uy = p[7] + p[10] - p[1] - p[4], uz = p[8] + p[11] - p[2] - p[5];
    const x = uy * rz - uz * ry, y = uz * rx - ux * rz, z = ux * ry - uy * rx, n = Math.hypot(x, y, z) || 1;
    return [x / n, y / n, z / n];
  }

  return {
    p, front,
    // at: 15 world positions, speed(i): the velocity of each point, in m/s
    start(at, speed) {
      at.forEach((v, i) => v.toArray(p, i * 3));
      STICKS.forEach(([a, b], i) => { length[i] = Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]); });
      for (let i = 0; i < COUNT; i++) {
        const v = speed(i);
        for (let a = 0; a < 3; a++) old[i * 3 + a] = p[i * 3 + a] - v[a] * STEP;
      }
      left = 0;
    },
    step(dt) {
      boxes = BOXES.filter(({ min, max }) => [0, 1, 2].every((a) => p[a] > min[a] - 4 && p[a] < max[a] + 4));
      for (left = Math.min(left + dt, 0.1); left >= STEP; left -= STEP) {
        for (let i = 0; i < COUNT * 3; i++) {
          const v = (p[i] - old[i]) * 0.997;
          old[i] = p[i];
          p[i] += v - (i % 3 === 1 ? GRAVITY * STEP * STEP : 0);
        }
        for (let n = 0; n < 5; n++) {
          STICKS.forEach(([a, b], i) => pull(a, b, length[i], length[i], i > 1 && i < 6 ? 0.7 : 1));
          for (const [a, b, low, high] of LIMITS) pull(a, b, low, high, 0.5);
          const [x, y, z] = front();
          for (let s = 0; s < 2; s++) {
            hinge(HIP + s, KNEE + s, ANKLE + s, x, y, z, 1);
            hinge(SHOULDER + s, ELBOW + s, WRIST + s, x, y, z, -1);
          }
        }
        for (let i = 0; i < COUNT; i++) collide(i);
      }
    },
  };
}

// The highest floor under a point, or -Infinity. reach: how far above the point it may still be.
export function floorUnder(x, y, z, reach = 0.55, wide = 0.05) {
  let top = -Infinity;
  for (const { min, max } of BOXES) {
    if (max[1] > top && max[1] <= y + reach && x > min[0] - wide && x < max[0] + wide && z > min[2] - wide && z < max[2] + wide) top = max[1];
  }
  return top;
}
// Writes the direction away from a wall within reach of a standing player into out. Returns its distance, or Infinity.
export function wallNear(x, y, z, out) {
  let best = 0.95; // half a player and an arm's length less
  for (const { min, max } of BOXES) {
    if (y + 1.2 < min[1] || y + 0.4 > max[1]) continue;
    const nx = Math.max(min[0], Math.min(max[0], x)) - x, nz = Math.max(min[2], Math.min(max[2], z)) - z, d = Math.hypot(nx, nz);
    if (d >= best || d < 1e-4) continue;
    best = d;
    out.x = -nx / d; out.z = -nz / d;
  }
  return best < 0.95 ? best : Infinity;
}
