import * as THREE from './three.module.js';

// Handles and trigger guards, shaped like the real ones: an oval that is narrower in front, fuller where the palm
// rests, with room for the fingers.

// at: stations from the top down, [up, forward end, back end, half the width]. grooves: [up of the first, distance, how many, depth]
// Returns where the surface is at a height and an angle: 0 is the front, PI / 2 the right side, PI the back.
export function handleShape({ at, grooves }) {
  const mix = (y) => { // a smooth curve through the stations
    let i = 0;
    while (i < at.length - 2 && y < at[i + 1][0]) i++;
    const a = at[Math.max(0, i - 1)], b = at[i], c = at[i + 1], d = at[Math.min(at.length - 1, i + 2)], h = c[0] - b[0], t = Math.max(0, Math.min(1, (y - b[0]) / h));
    return [1, 2, 3].map((k) => {
      const p = i ? (c[k] - a[k]) / (c[0] - a[0]) * h : c[k] - b[k], q = d !== c ? (d[k] - b[k]) / (d[0] - b[0]) * h : c[k] - b[k];
      return (2 * t ** 3 - 3 * t ** 2 + 1) * b[k] + (t ** 3 - 2 * t ** 2 + t) * p + (3 * t ** 2 - 2 * t ** 3) * c[k] + (t ** 3 - t ** 2) * q;
    });
  };
  return (y, angle) => {
    const [front, back, half] = mix(y), c = Math.cos(angle), s = Math.sin(angle), pull = (v) => Math.sign(v) * Math.abs(v) ** 0.86;
    let f = (front + back) / 2 + (front - back) / 2 * pull(c);
    if (grooves && c > 0) {
      const n = (grooves[0] - y) / grooves[1];
      if (n > -0.5 && n < grooves[2] - 0.5) f -= grooves[3] * (0.5 + 0.5 * Math.cos(n * 2 * Math.PI)) * c ** 2;
    }
    return [half * pull(s) * (1 - 0.1 * c), f];
  };
}

// The handle as a mesh. side: only a panel on both sides, lying on the handle: [half its angle, top, bottom, thickness]
export function handle(shape, side) {
  const { at } = shape, where = handleShape(shape), pos = [], wear = [], index = [], rings = 44, round = side ? 18 : 36;
  const top = side ? side[1] : at[0][0], bottom = side ? side[2] : at.at(-1)[0];
  for (const s of side ? [1, -1] : [1]) {
    const first = pos.length / 3, rows = side ? rings : rings + 6;
    for (let i = 0; i <= rows; i++) {
      // the last rows, and the first, close the ends with a rounded edge
      const row = side ? i : i - 3, k = Math.max(0, Math.min(1, row / rings)), end = Math.max(-row, row - rings, 0), shrink = [1, 0.95, 0.8, 0][end], y = top + (bottom - top) * k - Math.sign(row) * [0, 0.0035, 0.005, 0.005][end];
      const mid = (where(y, 0)[1] + where(y, Math.PI)[1]) / 2;
      for (let j = 0; j <= round; j++) {
        const a = side ? s * (Math.PI / 2 + (j / round * 2 - 1) * side[0] * (1 - 0.35 * Math.abs(k * 2 - 1) ** 6)) : j / round * 2 * Math.PI;
        let [x, f] = where(Math.max(bottom, Math.min(top, y)), a);
        x *= shrink; f = mid + (f - mid) * shrink;
        if (side) { // thick in the middle, and its edge goes under the surface
          const edge = Math.min(1, 7 * Math.min(k, 1 - k, 0.6 * j / round, 0.6 * (1 - j / round))), lift = side[3] * (Math.sqrt(1 - (1 - edge) ** 2) * 1.6 - 0.6);
          x += Math.sin(a) * lift; f += Math.cos(a) * lift;
          wear.push(edge < 0.6 ? 0.8 : 0);
        } else wear.push(end === 1 ? 0.9 : 0.12);
        pos.push(x, y, -f);
      }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < round; j++) {
      const o = first + i * (round + 1) + j, n = o + round + 1;
      if (s < 0) index.push(o, n, o + 1, o + 1, n, n + 1); else index.push(o, o + 1, n, o + 1, n + 1, n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('wear', new THREE.Float32BufferAttribute(wear, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  if (!side) { // the seam at the front: both ends of a ring share their normal
    const { normal: n } = g.attributes, a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < n.count; i += round + 1) { a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, i + round)).normalize(); n.setXYZ(i, ...a); n.setXYZ(i + round, ...a); }
  }
  return g;
}

// A flat steel strap bent along a smooth line of [forward, up] points: the trigger guard.
export function strap(points, width = 0.015, thick = 0.0055) {
  const line = new THREE.CatmullRomCurve3(points.map(([f, y]) => new THREE.Vector3(0, y, -f)), false, 'centripetal').getSpacedPoints(44);
  const w = width / 2, t = thick / 2, c = thick * 0.28, section = [[w - c, t, 1], [w, t - c, 1], [w, c - t, 1], [w - c, -t, 1], [c - w, -t, 0], [-w, c - t, 1], [-w, t - c, 1], [c - w, t, 1]];
  const pos = [], nor = [], wear = [], ahead = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const frame = line.map((p, i) => { ahead.subVectors(line[Math.min(44, i + 1)], line[Math.max(0, i - 1)]).normalize(); return [p, new THREE.Vector3(0, ahead.z, -ahead.y)]; });
  for (let i = 0; i < 44; i++) for (let k = 0; k < 8; k++) {
    const [ax, ay] = section[k], [bx, by] = section[(k + 1) % 8], l = Math.hypot(bx - ax, by - ay), nx = (ay - by) / l, ny = (bx - ax) / l, rub = k % 2 ? 0 : 0.8;
    const at = (n, x, y) => { const [p, up] = frame[n]; pos.push(x, p.y + up.y * y, p.z + up.z * y); e1.set(-nx, -up.y * ny, -up.z * ny); nor.push(e1.x, e1.y, e1.z); wear.push(rub); };
    at(i, ax, ay); at(i, bx, by); at(i + 1, ax, ay); at(i, bx, by); at(i + 1, bx, by); at(i + 1, ax, ay);
  }
  // wind every triangle the way its normal points
  const a = e1, b = e2, n = new THREE.Vector3();
  for (let v = 0; v < pos.length; v += 9) {
    a.set(pos[v + 3] - pos[v], pos[v + 4] - pos[v + 1], pos[v + 5] - pos[v + 2]); b.set(pos[v + 6] - pos[v], pos[v + 7] - pos[v + 1], pos[v + 8] - pos[v + 2]);
    if (n.crossVectors(a, b).dot(a.set(nor[v], nor[v + 1], nor[v + 2])) < 0) for (let i = 0; i < 3; i++) [pos[v + 3 + i], pos[v + 6 + i]] = [pos[v + 6 + i], pos[v + 3 + i]];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('wear', new THREE.Float32BufferAttribute(wear, 1));
  return g;
}

// The handles themselves, so the hands can be fitted to them.
export const HANDLES = {
  revolver: { at: [[0.02, -0.018, -0.088, 0.0205], [-0.03, -0.022, -0.094, 0.021], [-0.07, -0.036, -0.104, 0.0225], [-0.11, -0.052, -0.12, 0.024], [-0.15, -0.068, -0.138, 0.024], [-0.185, -0.078, -0.155, 0.026], [-0.212, -0.083, -0.168, 0.0275]] },
  eagle: { at: [[0.02, -0.022, -0.1, 0.0225], [-0.03, -0.028, -0.1, 0.0225], [-0.07, -0.038, -0.106, 0.024], [-0.11, -0.049, -0.119, 0.0255], [-0.15, -0.06, -0.131, 0.0245], [-0.2, -0.072, -0.145, 0.0245]], grooves: [-0.083, 0.03, 3, 0.0035] },
  rifle: { at: [[0, -0.108, -0.19, 0.0215], [-0.05, -0.117, -0.186, 0.0215], [-0.09, -0.132, -0.2, 0.0235], [-0.13, -0.149, -0.219, 0.0245], [-0.17, -0.165, -0.237, 0.0235], [-0.2, -0.175, -0.249, 0.0235]], grooves: [-0.083, 0.03, 3, 0.003] },
  shotgun: { at: [[0.095, -0.1, -0.2, 0.0235], [0.05, -0.108, -0.212, 0.0255], [0.01, -0.118, -0.198, 0.0235], [-0.03, -0.134, -0.203, 0.023], [-0.07, -0.151, -0.22, 0.0245], [-0.11, -0.168, -0.24, 0.025], [-0.135, -0.176, -0.25, 0.0265]] },
};
