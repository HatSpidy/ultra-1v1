import * as THREE from './three.module.js';

// Sculpts smooth organic shapes. A shape is a function (x, y, z) -> distance to its surface, negative inside.

// A limb from a to b whose radius goes from ra to rb.
export const limb = ([ax, ay, az], [bx, by, bz], ra, rb = ra) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = dx * dx + dy * dy + dz * dz || 1;
  return (x, y, z) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / len));
    const px = x - ax - dx * t, py = y - ay - dy * t, pz = z - az - dz * t;
    return Math.sqrt(px * px + py * py + pz * pz) - ra - (rb - ra) * t; // hypot is ten times slower
  };
};
export const ellipsoid = ([cx, cy, cz], [rx, ry, rz]) => (x, y, z) => {
  const px = x - cx, py = y - cy, pz = z - cz;
  const qx = px / rx, qy = py / ry, qz = pz / rz, k = Math.sqrt(qx * qx + qy * qy + qz * qz);
  const sx = qx / rx, sy = qy / ry, sz = qz / rz;
  return k < 1e-6 ? -Math.min(rx, ry, rz) : (k * (k - 1)) / Math.sqrt(sx * sx + sy * sy + sz * sz);
};
// Joins shapes; r is how far the seams melt into each other.
export const blend = (r, ...shapes) => (x, y, z) => {
  let d = shapes[0](x, y, z);
  for (let i = 1; i < shapes.length; i++) {
    const e = shapes[i](x, y, z), h = Math.max(r - Math.abs(d - e), 0) / r;
    d = Math.min(d, e) - h * h * r * 0.25;
  }
  return d;
};
// Cuts the second shape out of the first, with a rounded edge.
export const carve = (r, shape, cut) => {
  const both = blend(r, (x, y, z) => -shape(x, y, z), cut);
  return (x, y, z) => -both(x, y, z);
};

// Turns a shape into a mesh geometry (surface nets). min and max must enclose it; cell is the grid size.
// color(x, y, z) -> [r, g, b] is optional and becomes vertex colours.
export function sculpt(shape, min, max, cell, color) {
  const [nx, ny, nz] = max.map((v, i) => Math.ceil((v - min[i]) / cell) + 1);
  const at = (i, j, k) => i + nx * (j + ny * k);
  const field = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    field[at(i, j, k)] = shape(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  }

  const ids = new Int32Array(field.length).fill(-1), positions = [], normals = [], colors = [], index = [];
  const e = cell * 0.5;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = at(i, j, k), sign = field[o] < 0;
    if (sign === field[o + 1] < 0 && sign === field[o + nx] < 0 && sign === field[o + nx + 1] < 0 && sign === field[o + nx * ny] < 0
      && sign === field[o + nx * ny + 1] < 0 && sign === field[o + nx * ny + nx] < 0 && sign === field[o + nx * ny + nx + 1] < 0) continue;
    let n = 0, x = 0, y = 0, z = 0;
    // average the crossing points on the 12 edges of this cell
    for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) {
      if (c & bit) continue;
      const d = c | bit;
      const a = field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))], b = field[at(i + (d & 1), j + ((d >> 1) & 1), k + (d >> 2))];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      x += (c & 1) + (bit === 1 ? t : 0); y += ((c >> 1) & 1) + (bit === 2 ? t : 0); z += (c >> 2) + (bit === 4 ? t : 0);
      n++;
    }
    if (!n) continue;
    ids[at(i, j, k)] = positions.length / 3;
    const px = min[0] + (i + x / n) * cell, py = min[1] + (j + y / n) * cell, pz = min[2] + (k + z / n) * cell;
    positions.push(px, py, pz);
    const gx = shape(px + e, py, pz) - shape(px - e, py, pz), gy = shape(px, py + e, pz) - shape(px, py - e, pz), gz = shape(px, py, pz + e) - shape(px, py, pz - e);
    const g = Math.hypot(gx, gy, gz) || 1;
    normals.push(gx / g, gy / g, gz / g);
    if (color) colors.push(...color(px, py, pz));
  }
  // one quad around every grid edge that crosses the surface
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    if (ids[at(i, j, k)] < 0) continue;
    const inside = field[at(i, j, k)] < 0;
    for (const [next, u, v] of [[at(i + 1, j, k), nx, nx * ny], [at(i, j + 1, k), nx * ny, 1], [at(i, j, k + 1), 1, nx]]) {
      if (inside === field[next] < 0) continue;
      const o = at(i, j, k), a = ids[o], b = ids[o - u], c = ids[o - u - v], d = ids[o - v];
      if (inside) index.push(a, b, c, a, c, d); else index.push(a, c, b, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (color) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  return geo;
}

// Makes a geometry bendable. joints: { name: { parent, from: [x, y, z], to: [x, y, z] } }, parents first,
// in the same space as the geometry. Every vertex follows its nearest joint, softened towards that
// joint's parent and children only, so neighbouring fingers or legs never pull on each other.
// Returns { mesh, bones }; rotate bones[name] to pose it.
export function rig(geometry, material, joints) {
  const names = Object.keys(joints), bones = {};
  const distance = names.map((n) => limb(joints[n].from, joints[n].to, 0));
  for (const n of names) {
    const { parent, from } = joints[n], bone = (bones[n] = new THREE.Bone()), origin = parent ? joints[parent].from : [0, 0, 0];
    bone.position.set(...from.map((v, i) => v - origin[i]));
    if (parent) bones[parent].add(bone);
  }
  const related = names.map((n) => names.flatMap((m, i) => (joints[n].parent === m || joints[m].parent === n ? [i] : [])));
  const { position } = geometry.attributes, skinIndex = [], skinWeight = [];
  for (let v = 0; v < position.count; v++) {
    const d = distance.map((f) => Math.max(1e-5, f(position.getX(v), position.getY(v), position.getZ(v))));
    const near = d.indexOf(Math.min(...d));
    const picks = [near, ...[...related[near]].sort((a, b) => d[a] - d[b]).slice(0, 3)];
    const w = picks.map((i) => (d[near] / d[i]) ** 5), sum = w.reduce((a, b) => a + b);
    for (let i = 0; i < 4; i++) { skinIndex.push(picks[i] ?? 0); skinWeight.push((w[i] ?? 0) / sum); }
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  const mesh = new THREE.SkinnedMesh(geometry, material);
  for (const n of names) if (!joints[n].parent) mesh.add(bones[n]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(names.map((n) => bones[n])));
  mesh.frustumCulled = false; // its bounds are those of the unposed shape
  return { mesh, bones };
}
