// Computes the light maps in public/tex: sky light, lamps and light bounced off the walls, without direct sun.
// Run it after changing the boxes in shared.js or anything in scenery.js:  node tools/bake.mjs [map number]
// Needs ffmpeg. Takes about a minute per map.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MAPS } from '../public/shared.js';
import { SCENES, ATLAS, buildScenery, layout, fingerprint } from '../public/scenery.js';

const TEX = fileURLToPath(new URL('../public/tex/', import.meta.url));
const RAYS = Number(process.env.RAYS) || 128, BOUNCES = 2;
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function skyLight(scene) {
  const { sky, haze } = scene;
  if (sky.stars) return (d) => { // space, and daylight coming back from the planet
    const k = Math.max(0, d[0] * -0.63 + d[1] * -0.06 + d[2] * -0.77) ** 6;
    return [0.16 + 0.5 * k, 0.18 + 0.8 * k, 0.25 + 1.3 * k];
  };
  const W = 128, H = 32;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', `${TEX}${sky.file}.webp`, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return (d) => { // the same mapping as the sky in arena.js
    if (d[1] <= 0) return haze[0];
    const u = Math.atan2(d[2], d[0]) / (2 * Math.PI) + 0.5 + sky.turn / (2 * Math.PI);
    const from = sky.from ?? 0, e = from + (1 - from) * (Math.asin(Math.min(1, d[1])) / (Math.PI / 2)) ** sky.lift;
    const x = Math.floor((u - Math.floor(u)) * W) % W, y = Math.min(H - 1, Math.floor((1 - e) * H)), i = (y * W + x) * 3;
    return [0, 1, 2].map((k) => linear(raw[i + k] / 255) * 4 * sky.power * (sky.tint?.[k] ?? 1));
  };
}

// Boxes in a tree, so a ray looks at only a few of them.
function tracer(boxes) {
  const n = boxes.length, lo = new Float64Array(n * 3), hi = new Float64Array(n * 3);
  boxes.forEach((b, i) => { for (let k = 0; k < 3; k++) { lo[i * 3 + k] = b.min[k]; hi[i * 3 + k] = b.max[k]; } });
  const nodes = []; // [min, max, left, right] or [min, max, null, items]
  const grow = (items) => {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const i of items) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], lo[i * 3 + k]); max[k] = Math.max(max[k], hi[i * 3 + k]); }
    const id = nodes.push(null) - 1;
    if (items.length <= 3) { nodes[id] = { min, max, items }; return id; }
    const axis = [0, 1, 2].reduce((a, k) => (max[k] - min[k] > max[a] - min[a] ? k : a), 0);
    items.sort((a, b) => lo[a * 3 + axis] + hi[a * 3 + axis] - lo[b * 3 + axis] - hi[b * 3 + axis]);
    const half = items.length >> 1, l = grow(items.slice(0, half)), r = grow(items.slice(half));
    nodes[id] = { min, max, l, r };
    return id;
  };
  grow(boxes.map((_, i) => i));
  const enter = (min, max, at, o, inv, far) => {
    let t0 = 1e-4, t1 = far;
    for (let k = 0; k < 3; k++) {
      const a = (min[at + k] - o[k]) * inv[k], b = (max[at + k] - o[k]) * inv[k];
      const s = a < b ? a : b, e = a < b ? b : a;
      if (s > t0) t0 = s;
      if (e < t1) t1 = e;
      if (t0 > t1) return -1;
    }
    return t0;
  };
  const stack = new Int32Array(64), hit = { i: -1, t: 0 };
  // is this point inside any box?
  const inside = (p, id = 0) => {
    const node = nodes[id], within = (min, max, at, e) => [0, 1, 2].every((k) => p[k] > min[at + k] + e && p[k] < max[at + k] - e);
    if (!within(node.min, node.max, 0, 0)) return false;
    return node.items ? node.items.some((i) => within(lo, hi, i * 3, 2e-3)) : inside(p, node.l) || inside(p, node.r);
  };
  const trace = (o, d, far, any, skip = -1) => {
    const inv = [1 / (d[0] || 1e-12), 1 / (d[1] || 1e-12), 1 / (d[2] || 1e-12)];
    let top = 1, best = far;
    stack[0] = 0; hit.i = -1;
    while (top) {
      const node = nodes[stack[--top]];
      if (enter(node.min, node.max, 0, o, inv, best) < 0) continue;
      if (node.items) {
        for (const i of node.items) {
          if (i === skip) continue;
          const t = enter(lo, hi, i * 3, o, inv, best);
          if (t > 1.1e-4 && t < best) { best = t; hit.i = i; if (any) return hit; }
        }
      } else { stack[top++] = node.l; stack[top++] = node.r; }
    }
    hit.t = best;
    return hit;
  };
  return { trace, inside };
}

function bake(map, index) {
  const scene = SCENES[map.name], parts = buildScenery(map), { faces, height } = layout(parts), S = scene.surfaces;
  const sky = skyLight(scene), start = Date.now();
  const sunLen = Math.hypot(...scene.sun.at), sun = scene.sun.at.map((v) => v / sunLen), sunE = scene.sun.color.map((c) => c * scene.sun.power);
  // round bars count as slightly smaller boxes
  const solid = parts.map((p) => {
    if (p.axis === undefined) return p;
    const half = [0, 0, 0].map((_, k) => (k === p.axis ? p.len / 2 : (p.r + p.r2) / 2 * 0.88));
    return { min: p.at.map((v, k) => v - half[k]), max: p.at.map((v, k) => v + half[k]) };
  });
  const { trace, inside } = tracer(solid);
  const find = parts.map(() => []);
  for (const f of faces) find[parts.indexOf(f.part)].push(f);

  const lamps = [];
  parts.forEach((p, i) => {
    if (!p.power || p.m === 'window') return; // windows are found by the bounced rays
    const b = solid[i], size = b.max.map((v, k) => v - b.min[k]);
    // long tubes are cut up, so their light spreads evenly
    const long = size.indexOf(Math.max(...size)), cuts = Math.max(1, Math.min(40, Math.round(size[long] / 1.6)));
    for (let c = 0; c < cuts; c++) {
      const min = [...b.min], max = [...b.max];
      min[long] = b.min[long] + (size[long] * c) / cuts; max[long] = b.min[long] + (size[long] * (c + 1)) / cuts;
      const s = max.map((v, k) => v - min[k]);
      lamps.push({ i, min, s, mid: min.map((v, k) => v + s[k] / 2), area: [s[1] * s[2], s[0] * s[2], s[0] * s[1]], color: p.emit.map((v) => v * p.power), only: p.only });
    }
  });

  const N = ATLAS * height, light = new Float32Array(N * 3), direct = new Float32Array(N * 3), sunny = new Float32Array(N * 3), next = new Float32Array(N * 3);
  const state = new Uint8Array(N); // 1: visible, 2: covered by another part
  const each = (fn) => {
    for (const f of faces) {
      if (f.x === undefined) continue;
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
        const s = x / (f.w - 1), t = y / (f.h - 1), n = f.normal(s, t);
        // slightly inside the edge, slightly above the surface
        const p = f.at(0.001 + s * 0.998, 0.001 + t * 0.998);
        for (let k = 0; k < 3; k++) p[k] += n[k] * 0.006;
        fn((f.y + y) * ATLAS + f.x + x, p, n, f);
      }
    }
  };
  let seed = 1;
  const random = () => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((seed ^ (seed >>> 13)) >>> 0) / 4294967296; };

  each((i, p, n) => {
    if (inside(p)) { state[i] = 2; return; }
    state[i] = 1;
    const c = dot(n, sun);
    if (c > 0 && trace(p, sun, 1e3, true).i < 0) for (let k = 0; k < 3; k++) sunny[i * 3 + k] = sunE[k] * c;
    for (const l of lamps) {
      const d = [l.mid[0] - p[0], l.mid[1] - p[1], l.mid[2] - p[2]], r2 = dot(d, d) + 0.02, r = Math.sqrt(r2);
      const size = Math.max(...l.s);
      const bright = Math.max(...l.color) * (l.area[0] + l.area[1] + l.area[2]) / r2;
      if (bright < 0.004) continue;
      const samples = r < size * 3 ? 8 : bright > 0.1 ? 4 : 2;
      for (let q = 0; q < samples; q++) {
        const to = [0, 1, 2].map((k) => l.min[k] + l.s[k] * (l.s[k] > 0.3 ? (q + random()) / samples : 0.5) - p[k]);
        if (samples > 1) for (let k = 0; k < 3; k++) if (l.s[k] > 0.3 && k !== 2) to[k] = l.min[k] + l.s[k] * random() - p[k];
        const len2 = dot(to, to) + 0.004, len = Math.sqrt(len2), dir = to.map((v) => v / len), facing = dot(dir, n);
        if (facing <= 0) continue;
        // the lamp's surface as seen from here
        const seen = l.only ? l.area[l.only[0] >> 1] * Math.max(0, dir[l.only[0] >> 1] * (l.only[0] % 2 ? -1 : 1)) : Math.abs(dir[0]) * l.area[0] + Math.abs(dir[1]) * l.area[1] + Math.abs(dir[2]) * l.area[2];
        const e = Math.min(3, facing * seen / Math.max(len2, 0.03)) / samples;
        if (e < 1e-6 || trace(p, dir, len - 0.02, true, l.i).i >= 0) continue;
        for (let k = 0; k < 3; k++) direct[i * 3 + k] += l.color[k] * e;
      }
    }
  });
  console.log(map.name, 'lamps', lamps.length, 'direct', ((Date.now() - start) / 1000).toFixed(0) + ' s');
  light.set(direct);

  const texelAt = (part, p) => { // the light map cell under a hit point
    for (const f of find[part]) {
      if (f.x === undefined || f.spin || f.disc) continue;
      const axis = f.face >> 1, b = parts[part];
      if (Math.abs(p[axis] - (f.face % 2 ? b.max[axis] : b.min[axis])) > 1e-3) continue;
      const s = (p[f.u] - b.min[f.u]) / f.size[f.u], t = (p[f.v] - b.min[f.v]) / f.size[f.v];
      return (f.y + Math.round(Math.max(0, Math.min(1, t)) * (f.h - 1))) * ATLAS + f.x + Math.round(Math.max(0, Math.min(1, s)) * (f.w - 1));
    }
    const round = find[part].find((f) => f.spin && f.x !== undefined);
    return round ? (round.y + (round.h >> 1)) * ATLAS + round.x + 3 : -1;
  };
  for (let pass = 0; pass < BOUNCES; pass++) {
    each((i, p, n) => {
      if (state[i] !== 1) return;
      const a = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const u = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]], ul = Math.hypot(...u);
      for (let k = 0; k < 3; k++) u[k] /= ul;
      const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const sum = [0, 0, 0], shift = random(), spin = random();
      const count = pass ? RAYS : RAYS / 2;
      for (let q = 0; q < count; q++) {
        const r2 = (q + shift) / count, r = Math.sqrt(r2), phi = 2 * Math.PI * ((q * 0.61803398875 + spin) % 1), z = Math.sqrt(1 - r2);
        const x = Math.cos(phi) * r, y = Math.sin(phi) * r;
        const d = [0, 1, 2].map((k) => u[k] * x + v[k] * y + n[k] * z);
        const h = trace(p, d, 1e3, false);
        if (h.i < 0) { const s = sky(d); for (let k = 0; k < 3; k++) sum[k] += s[k] * Math.PI; continue; }
        const cell = texelAt(h.i, [p[0] + d[0] * h.t, p[1] + d[1] * h.t, p[2] + d[2] * h.t]);
        if (cell < 0) continue;
        const { m, emit, power } = parts[h.i], { albedo } = S[m];
        if (m === 'window') for (let k = 0; k < 3; k++) sum[k] += emit[k] * power * Math.PI * 0.6;
        for (let k = 0; k < 3; k++) sum[k] += albedo[k] * (light[cell * 3 + k] + sunny[cell * 3 + k]);
      }
      for (let k = 0; k < 3; k++) next[i * 3 + k] = direct[i * 3 + k] + sum[k] / count;
    });
    light.set(next);
    console.log(' bounce', pass + 1, ((Date.now() - start) / 1000).toFixed(0) + ' s');
  }

  // soften the noise a little, then fill cells hidden under other parts from their neighbours
  for (const f of faces) {
    if (f.x === undefined) continue;
    const at = (x, y) => (f.y + y) * ATLAS + f.x + x;
    const smooth = (need, keep) => {
      const out = [];
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
        const i = at(x, y);
        if (state[i] !== need) continue;
        const sum = [0, 0, 0]; let w = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || y + dy < 0 || x + dx >= f.w || y + dy >= f.h) continue;
          const j = at(x + dx, y + dy);
          if (state[j] !== 1) continue;
          const k = dx || dy ? keep : 1; w += k;
          for (let c = 0; c < 3; c++) sum[c] += light[j * 3 + c] * k;
        }
        if (w) out.push([i, sum.map((v) => v / w)]);
      }
      for (const [i, c] of out) { light.set(c, i * 3); state[i] = 1; }
      return out.length;
    };
    if (f.w > 3 && f.h > 3) smooth(1, 0.35);
    for (let i = 0; i < 6 && smooth(2, 1); i++);
  }
  // 8 bits per colour: the few brightest cells next to a lamp are cut off
  const values = [...light].filter((v) => v > 0).sort((a, b) => a - b), scale = values[Math.floor(values.length * 0.997)];
  const bytes = Buffer.alloc(N * 3);
  for (let i = 0; i < N * 3; i++) bytes[i] = Math.round(srgb(Math.min(1, light[i] / scale)) * 255);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${ATLAS}x${height}`, '-i', '-', '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', `${TEX}light${index}.webp`], { input: bytes });
  console.log(' scale', scale.toFixed(2), 'done', ((Date.now() - start) / 1000).toFixed(0) + ' s');
  const lum = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 1;
  return { print: fingerprint(map.name, parts), scale: +scale.toFixed(4), middle: +lum.toFixed(4) }; // middle: average brightness
}

const only = process.argv[2] === undefined ? null : Number(process.argv[2]), file = `${TEX}light.json`;
MAPS.forEach((map, i) => {
  if (only !== null && only !== i) return;
  const info = bake(map, i), all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []; // read late: another bake may have finished meanwhile
  all[i] = info;
  writeFileSync(file, JSON.stringify(all) + '\n');
});
