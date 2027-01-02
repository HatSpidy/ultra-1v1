import * as THREE from './three.module.js';

// Lighter copies of a shape, for far away: points that share a small cube, face the same way and belong to the same
// part become one, and triangles that collapse are left out. cell: the size of the cube. Without one only equal points are joined.
export function lighter(geo, cell) {
  const { position: p, normal: n, kind, skinIndex, skinWeight } = geo.attributes, names = Object.keys(geo.attributes);
  const old = geo.index?.array, ids = new Map(), to = new Uint32Array(p.count), first = [], many = [];
  const main = (v) => { let best = 0; for (let k = 1; k < 4; k++) if (skinWeight.getComponent(v, k) > skinWeight.getComponent(v, best)) best = k; return skinIndex.getComponent(v, best); };
  for (let v = 0; v < p.count; v++) {
    let key;
    if (cell) {
      const x = n.getX(v), y = n.getY(v), z = n.getZ(v), ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
      const side = ax > ay && ax > az ? (x > 0 ? 0 : 1) : ay > az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5;
      key = `${Math.round(p.getX(v) / cell)},${Math.round(p.getY(v) / cell)},${Math.round(p.getZ(v) / cell)},${side},${kind ? kind.getX(v) : 0},${skinIndex ? main(v) : 0}`;
    } else key = names.map((name) => { const a = geo.attributes[name]; let s = ''; for (let k = 0; k < a.itemSize; k++) s += `${Math.round(a.getComponent(v, k) * 1e5)},`; return s; }).join();
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, id = first.length); first.push(v); many.push(0); }
    to[v] = id; many[id]++;
  }
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const a = geo.attributes[name], size = a.itemSize, data = new a.array.constructor(first.length * size);
    const mix = cell && name !== 'kind' && name !== 'skinIndex' && name !== 'skinWeight';
    if (mix) {
      for (let v = 0; v < p.count; v++) for (let k = 0; k < size; k++) data[to[v] * size + k] += a.getComponent(v, k) / many[to[v]];
      if (name === 'normal') for (let i = 0; i < data.length; i += 3) { const l = Math.hypot(data[i], data[i + 1], data[i + 2]) || 1; data[i] /= l; data[i + 1] /= l; data[i + 2] /= l; }
    } else first.forEach((v, id) => { for (let k = 0; k < size; k++) data[id * size + k] = a.getComponent(v, k); });
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  const index = [], seen = new Set(), total = old?.length ?? p.count;
  for (let i = 0; i < total; i += 3) {
    const a = to[old ? old[i] : i], b = to[old ? old[i + 1] : i + 1], c = to[old ? old[i + 2] : i + 2];
    if (a === b || b === c || a === c) continue;
    if (cell) { const key = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`; if (seen.has(key)) continue; seen.add(key); }
    index.push(a, b, c);
  }
  out.setIndex(index);
  return out;
}
