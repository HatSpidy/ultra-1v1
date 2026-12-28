import * as THREE from './three.module.js';
import { limb, ellipsoid, blend, carve, sculpt, rig } from './sculpt.js';

// First-person hands in fingerless gloves, in metres. Everything is written for the right hand: fingers to -z,
// palm to -x, thumb to +y, forearm to +z. The left hand is its mirror image.
// The hand is sculpted half closed: skinned joints keep their volume best when they bend little from the sculpted pose.

const HALF = [0.62, 0.86, 0.5], CLOSED = [1.3, 1.72, 0.95]; // bend of the three joints: sculpted, and at curl 1
// base knuckle, sideways spread, bone lengths, radius at each joint and at the tip
const FINGERS = {
  index: { base: [0.004, 0.0335, -0.034], spread: 0.09, bones: [0.044, 0.026, 0.0165], r: [0.0101, 0.0088, 0.0075, 0.0056] },
  middle: { base: [0.0075, 0.0112, -0.037], spread: 0.02, bones: [0.048, 0.03, 0.0175], r: [0.0104, 0.009, 0.0077, 0.0058] },
  ring: { base: [0.0055, -0.0112, -0.032], spread: -0.06, bones: [0.044, 0.028, 0.0175], r: [0.0098, 0.0084, 0.0072, 0.0055] },
  pinky: { base: [0, -0.0315, -0.023], spread: -0.15, bones: [0.035, 0.0205, 0.0155], r: [0.0088, 0.0073, 0.0063, 0.0048] },
};
const THUMB = {
  base: [-0.008, 0.023, 0.034], bones: [0.045, 0.034, 0.019], r: [0.014, 0.0108, 0.0094, 0.0068],
  open: [[-0.4, 0.55, -0.73], [-0.2, 0.42, -0.88], [-0.12, 0.3, -0.94]],
  half: [[-0.62, 0.42, -0.66], [-0.4, 0.2, -0.89], [-0.12, -0.04, -0.99]],
  closed: [[-0.8, 0.28, -0.52], [-0.6, -0.08, -0.8], [0.02, -0.42, -0.9]],
  across: [[-0.88, 0.12, -0.46], [-0.45, -0.58, -0.68], [0.08, -0.93, -0.36]], // over the fingers of a clenched fist
};

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => a.map((v) => v / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// joint positions, bone directions and the direction the back of each bone faces, as sculpted
const CHAINS = {};
for (const [name, f] of Object.entries({ ...FINGERS, thumb: THUMB })) {
  let bend = 0;
  const dirs = f.half?.map(norm) ?? HALF.map((h) => (bend += h, [-Math.sin(bend), Math.sin(f.spread) * Math.cos(bend), -Math.cos(f.spread) * Math.cos(bend)]));
  const side = f.half ? null : [0, Math.cos(f.spread), Math.sin(f.spread)]; // the axis the finger bends around
  const points = [f.base];
  dirs.forEach((d, i) => points.push(add(points[i], d, f.bones[i])));
  const backs = dirs.map((d) => (side ? norm(cross(side, d)).map((v) => -v) : norm(add([-0.72, 0.68, 0], d, -dot([-0.72, 0.68, 0], d)))));
  const hem = name === 'thumb' ? f.bones[0] + f.bones[1] * 0.62 : f.bones[0] * 0.8; // where the glove ends
  CHAINS[name] = { ...f, dirs, points, backs, side, hem };
}
const chains = Object.values(CHAINS);

// many limbs melted together, in one tight loop because this runs a few million times
function limbs(r, list) {
  const n = list.length, L = new Float64Array(n * 9);
  list.forEach(([a, b, ra, rb = ra], i) => {
    const d = add(b, a, -1);
    L.set([...a, ...d, dot(d, d) || 1, ra, rb - ra], i * 9);
  });
  return (x, y, z) => {
    let out = 1;
    for (let i = 0; i < n * 9; i += 9) {
      const px = x - L[i], py = y - L[i + 1], pz = z - L[i + 2], dx = L[i + 3], dy = L[i + 4], dz = L[i + 5];
      const t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / L[i + 6])), qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t;
      const d = Math.sqrt(qx * qx + qy * qy + qz * qz) - L[i + 7] - L[i + 8] * t, h = Math.max(r - Math.abs(out - d), 0) / r;
      out = Math.min(out, d) - h * h * r * 0.25;
    }
    return out;
  };
}

function fingerShape({ points: [a, b, c, d], dirs, backs, r, bones }, isThumb) {
  const on = (p, dir, along, back, up) => add(add(p, dir, along), back, up);
  const cover = isThumb ? [[a, b, r[0], r[1] + 0.0014], [b, add(b, dirs[1], bones[1] * 0.62 - 0.0055), r[1] + 0.0014, r[1] + 0.0004]]
    : [[a, add(a, dirs[0], bones[0] * 0.8 - 0.0055), r[0] + 0.0012, (r[0] + r[1]) / 2 + 0.0011]];
  const lobes = (i, along, back, apart, size) => [-1, 1].map((s) => { // a joint is wider than it is deep
    const p = add(on([b, c][i], dirs[i + 1], along, backs[i + 1], back), cross(dirs[i + 1], backs[i + 1]), s * apart);
    return [p, p, size];
  });
  // bones are slimmest just past the middle and flare into the next joint; the last one tapers to the tip
  const core = limbs(0.003, [r[1], r[2]].flatMap((to, i) => {
    const p = [a, b][i], q = [b, c][i], waist = add(p, add(q, p, -1), 0.6), slim = (r[i] + to) / 2 * (i ? 1 : 0.99);
    return [[p, waist, r[i] * (i ? 0.93 : 1), slim], [waist, q, slim, to * 0.93]];
  }).concat([[c, on(c, dirs[2], bones[2] * 0.62, backs[2], 0), r[2] * 0.95, r[3] * 1.14], [on(c, dirs[2], bones[2] * 0.62, backs[2], 0), d, r[3] * 1.14, r[3] * 0.94]]));
  const flesh = blend(0.004, core, limbs(0.004, [
    ...lobes(0, -0.0008, 0.0004, 0.0016, r[1] * 0.87), ...lobes(1, -0.0008, 0, 0.0013, r[2] * 0.86),
    [on(a, dirs[0], bones[0] * 0.4, backs[0], -0.0022), on(a, dirs[0], bones[0] * 0.72, backs[0], -0.0018), r[1] * 0.92], // soft pads
    [on(b, dirs[1], bones[1] * 0.36, backs[1], -0.0021), on(b, dirs[1], bones[1] * 0.64, backs[1], -0.0021), r[1] * 0.8],
    [on(c, dirs[2], bones[2] * 0.4, backs[2], -0.0021), on(c, dirs[2], bones[2] * 0.82, backs[2], -0.0013), r[3] * 1.0],
  ]));
  const glove = limbs(0.004, cover);
  const whole = blend(0.0012, flesh, glove);
  const mid = add(a, add(d, a, -1), 0.5), reach = Math.hypot(...add(d, a, -1)) / 2 + 0.03;
  // far away a rough distance will do, and it saves most of the work
  return (x, y, z) => {
    const far = Math.sqrt((x - mid[0]) ** 2 + (y - mid[1]) ** 2 + (z - mid[2]) ** 2) - reach;
    if (far > 0) return far + 0.014;
    const near = core(x, y, z);
    return near > 0.012 ? near - 0.004 : whole(x, y, z);
  };
}
const roundBox = ([cx, cy, cz], [w, h, l], r) => (x, y, z) => {
  const a = Math.abs(x - cx) - w + r, b = Math.abs(y - cy) - h + r, c = Math.abs(z - cz) - l + r;
  return Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2 + Math.max(c, 0) ** 2) + Math.min(Math.max(a, b, c), 0) - r;
};
// an oval band around the wrist
const band = (rx, ry, z0, half, r) => (x, y, z) => {
  const k = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2), a = (k - 1) * rx * 0.95 + r, b = Math.abs(z - z0) - half + r;
  return Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2) + Math.min(Math.max(a, b), 0) - r;
};

// The grid is read row by row, and nothing can be nearer than the last distance minus the way travelled since.
const skipping = (shape) => {
  let fromX, rowY, rowZ, last = 0;
  return (x, y, z) => {
    const left = Math.abs(last) * 0.7 - Math.abs(x - fromX);
    if (y === rowY && z === rowZ && left > 0.003) return last > 0 ? left : -left;
    fromX = x; rowY = y; rowZ = z;
    return (last = shape(x, y, z));
  };
};

function handShape() {
  const { index, middle, ring, pinky, thumb } = CHAINS, four = [index, middle, ring, pinky];
  const palm = limbs(0.014, [
    ...four.map((f) => [[0.001, f.base[1] * 0.55, 0.04], add(f.base, [-0.0015, 0, 0.002]), 0.0132, f.r[0] + 0.001]),
    [[-0.004, 0.018, 0.036], [-0.002, 0.031, -0.026], 0.012, 0.0105],
    [[-0.007, -0.02, 0.036], [-0.006, -0.03, -0.004], 0.0135, 0.0125], // heel of the hand
    [[-0.006, 0.03, -0.034], [-0.007, -0.025, -0.026], 0.0095], // pads under the fingers
    [[0, 0.012, 0.042], [0, 0.012, 0.13], 0.0185, 0.019], [[0, -0.012, 0.042], [0, -0.012, 0.13], 0.0185, 0.019]]);
  const flesh = blend(0.013, carve(0.012, palm, ellipsoid([-0.031, 0.002, 0.002], [0.0165, 0.02, 0.03])),
    limbs(0.013, [[add(thumb.base, [0.001, -0.002, 0.002]), add(thumb.points[1], [0.002, -0.002, 0.002]), 0.0165, 0.0125],
      [[-0.004, 0.028, 0.012], add(thumb.points[1], [0.008, -0.004, -0.004]), 0.008, 0.005]])); // skin between thumb and index
  const webs = limbs(0.004, [[index, middle], [middle, ring], [ring, pinky]].map(([a, b]) =>
    [add(a.base, a.dirs[0], 0.0155), add(b.base, b.dirs[0], 0.0155), 0.006]));
  const body = blend(0.007, flesh, webs);
  // moulded knuckle guard, wrist strap with its tab
  const guards = four.map((f) => ellipsoid(add(add(f.base, f.dirs[0], 0.001), [0.0092, 0, -0.0005]), [0.006, 0.0098, 0.0125]));
  const tendons = limbs(0.002, four.map((f) => [[0.0135, f.base[1] * 0.6, 0.03], add(f.base, [0.0098, 0, 0.015]), 0.0025, 0.0032]));
  const relief = blend(0.0025, ...guards), strap = blend(0.0015, band(0.0232, 0.0345, 0.071, 0.0115, 0.0022), roundBox([0.0235, -0.004, 0.071], [0.0035, 0.0155, 0.0092], 0.002));
  const cuff = band(0.0225, 0.0335, 0.096, 0.005, 0.002);
  const fingers = [...four.map((f) => fingerShape(f)), fingerShape(thumb, true)];
  return (x, y, z) => {
    let d = z < -0.08 ? 0.02 : body(x, y, z);
    // each finger melts into the hand but not into its neighbour
    const own = d;
    for (const f of fingers) {
      const e = f(x, y, z), h = Math.max(0.006 - Math.abs(own - e), 0) / 0.006;
      d = Math.min(d, Math.min(own, e) - h * h * 0.0015);
    }
    if (d > 0.02) return d;
    if (x > 0) { const e = tendons(x, y, z), h = Math.max(0.006 - Math.abs(d - e), 0) / 0.006; d = Math.min(d, e) - h * h * 0.0015; }
    const e = x > 0 && z < -0.01 ? relief(x, y, z) : z > 0.05 ? strap(x, y, z) : 1, h = Math.max(0.0022 - Math.abs(d - e), 0) / 0.0022;
    return Math.min(d - 0, e, cuff(x, y, z)) - h * h * 0.0005;
  };
}

// Per-vertex measurements in metres; the shader draws hems, seams and folds from them at full resolution.
// detail: [past the glove's hem, past a seam (on skin: past the last finger joint), past the first joint, 1 on the back .. -1 on the inside]
function measure(geo) {
  const { position: P, normal: N } = geo.attributes, detail = new Float32Array(P.count * 4), color = new Float32Array(P.count * 3);
  const skin = new THREE.Color(0x9b735f), flush = new THREE.Color(0x9c5e4d), fabric = new THREE.Color(0x24261f), leather = new THREE.Color(0x15140f), pad = new THREE.Color(0x0c0c0d), c = new THREE.Color();
  const segments = chains.flatMap((f) => f.dirs.map((d, i) => ({ f, i, d: limb(f.points[i], f.points[i + 1], f.r[i], f.r[i + 1]) })));
  const across = (p, f, i) => dot(add(p, f.points[i], -1), norm(add(f.dirs[i - 1], f.dirs[i]))); // distance past joint i
  for (let v = 0; v < P.count; v++) {
    const p = [P.getX(v), P.getY(v), P.getZ(v)], n = [N.getX(v), N.getY(v), N.getZ(v)];
    let best = null, near = 0.009;
    for (const s of segments) { const d = s.d(...p); if (d < near) { near = d; best = s; } }
    let hem = -0.03, joint = 0.03, back = n[0];
    const py = Math.abs(p[1] - (back > 0 ? 0.001 : -0.0095)) - (back > 0 ? 0.0135 : 0.006), pz = Math.abs(p[2] - 0.012) - 0.021;
    let seam = Math.hypot(Math.max(py, 0), Math.max(pz, 0)) + Math.min(Math.max(py, pz), 0) - 0.01; // panel on the back and on the palm
    if (best) {
      const { f, i } = best, last = across(p, f, 2), first = across(p, f, 1);
      const on = f === CHAINS.thumb ? 1 : 0, room = (on ? f.bones[0] + f.bones[1] : f.bones[0]) - f.hem; // the bone the glove ends on
      hem = i < on ? -0.03 : (on ? last : first) > 0 ? room : dot(add(p, f.points[on], -1), f.dirs[on]) - f.bones[on] + room;
      back = dot(n, f.backs[i]);
      joint = on ? last : first;
      if (hem > 0.003) seam = on ? 0.03 : last; // on skin this measures to the other joint
      const tip = Math.max(0, last / f.bones[2]), fold = Math.min(Math.abs(first), Math.abs(last));
      c.copy(skin).lerp(flush, Math.min(0.8, 0.45 * Math.min(1, tip) + 0.4 * Math.exp(-((fold / 0.0055) ** 2)) * Math.max(0, back) + (back < 0 ? 0.25 : 0)));
    }
    if (hem < -0.004) { // nearer the hem the shader picks the colour, to keep that edge sharp
      c.copy(back < -0.15 ? leather : fabric);
      const knuckle = p[0] > 0.0125 && p[2] < -0.02 && p[2] > -0.052, strap = p[2] > 0.0588 && p[2] < 0.0832;
      if (knuckle || strap) { c.copy(pad); seam = 0.02; }
    }
    c.toArray(color, v * 3);
    detail.set([hem, seam, joint, back], v * 4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.setAttribute('detail', new THREE.BufferAttribute(detail, 4));
}

// a fingernail: a curved plate with rounded corners, facing +x, its free edge towards -z
function nailShape() {
  const g = new THREE.PlaneGeometry(2, 2, 16, 20), { position: p } = g.attributes, tint = new Float32Array(p.count * 3);
  const bed = new THREE.Color(0xb98274), pale = new THREE.Color(0xc9a596), tip = new THREE.Color(0xcfc0ac), rim = new THREE.Color(0x7a4437), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i), y = u * Math.sqrt(1 - v * v * 0.38), z = v * Math.sqrt(1 - u * u * 0.38);
    p.setXYZ(i, 0.1 - 0.42 * y * y - 0.12 * z * z - 0.05 * z, y, -z);
    c.copy(bed).lerp(pale, 1 - smooth(0.42, 0.55, Math.hypot(u * 0.75, v + 1.05))); // the pale half moon at the root
    c.lerp(tip, smooth(0.72, 0.8, v - u * u * 0.12)).lerp(rim, 0.8 * smooth(0.8, 1, Math.max(Math.abs(u), -v)));
    c.toArray(tint, i * 3);
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  if (g.attributes.normal.getX(p.count >> 1) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
  return g;
}

// a sleeve bunched up towards the wrist, starting around the glove's cuff
function sleeveShape() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 56, 150, true), { position: p } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i)), l = t ** 1.7 * 1.0; // denser rings near the wrist
    const bunch = Math.exp(-l * 5) + 0.25;
    const fold = Math.sin(l * 150 + 1.6 * Math.sin(a + 1) + 1.1 * Math.sin(2 * a + l * 22)) * 0.6 + Math.sin(l * 83 - 2.1 * Math.sin(a * 2 + 2) + 1.7 * Math.cos(a)) * 0.7;
    const crest = Math.sign(fold) * Math.abs(fold) ** 0.8;
    const lip = Math.min(1, l / 0.006), r = (0.031 + 0.021 * Math.min(1, l * 4) + 0.02 * l + 0.0021 * crest * bunch * Math.min(1, l / 0.02)) * (0.86 + 0.14 * Math.sqrt(lip));
    p.setXYZ(i, Math.sin(a) * r * (0.86 + 0.14 * Math.min(1, l * 5)), Math.cos(a) * r * 1.13, 0.092 + l);
  }
  g.computeVertexNormals();
  const { normal: n } = g.attributes; // the seam where the cylinder closes
  for (let row = 0; row <= 150; row++) {
    const a = row * 57, b = a + 56, m = norm([n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)]);
    n.setXYZ(a, ...m); n.setXYZ(b, ...m);
  }
  if (n.getY(57 * 20) * p.getY(57 * 20) < 0) { g.index.array.reverse(); for (let i = 0; i < n.array.length; i++) n.array[i] *= -1; }
  return g;
}

export const NOISE = /* glsl */`
  float hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // tiny patterns fade out before they get smaller than a pixel
  float fine(float size) { vec3 w = fwidth(vRest); return 1. - smoothstep(.25, .6, max(w.x, max(w.y, w.z)) / size); }`;
export const BUMP = /* glsl */`
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection, hx = height(vRest + dFdx(vRest), DX), hy = height(vRest + dFdy(vRest), DY), h0 = height(vRest, D0);
  normal = normalize(abs(det) * normal - sign(det) * ((hx - h0) * r1 + (hy - h0) * r2));`;

// Light bleeds through skin: the edge of the shadow turns soft and red instead of black.
const SCATTER = /* glsl */`#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  if (vDetail.x > 0.) for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
    float nl = dot(normal, directionalLights[i].direction);
    vec3 soft = smoothstep(vec3(-.45, -.18, -.12), vec3(1.), vec3(nl)) - max(nl, 0.);
    reflectedLight.directDiffuse += max(soft, 0.) * directionalLights[i].color * diffuseColor.rgb * RECIPROCAL_PI;
  }
  #endif
  if (vDetail.x > 0.) reflectedLight.indirectDiffuse *= mix(vec3(1.), vec3(1.16, .97, .9), pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.));`;

function detailed(material, attribute, head, colour, args) {
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;${attribute ? 'attribute vec4 detail; varying vec4 vDetail;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position;${attribute ? 'vDetail = detail;' : ''}`);
    let bump = BUMP;
    for (const [k, v] of Object.entries(args)) bump = bump.replace(k, v);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;${attribute ? 'varying vec4 vDetail;' : ''}${NOISE}${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${colour}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = rough;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${bump}`);
    if (attribute) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', SCATTER);
  };
  material.customProgramCacheKey = () => `hand${attribute}`;
  return material;
}

function makeMaterials(envMap) {
  const hand = detailed(new THREE.MeshStandardMaterial({ vertexColors: true, envMap, envMapIntensity: 0.55 }), true, /* glsl */`
    float line(float d, float w) { return exp(-d * d / (w * w)); }
    // thin grooves at uneven spacing
    float wrinkle(float d) { float u = d * 900., i = floor(u + .5), at = i + (hash3(vec3(i, 3., 7.)) - .5) * .55; return line(u - at, .2) * (.45 + .55 * hash3(vec3(i, 1., 5.))); }
    float height(vec3 p, vec4 d) {
      if (d.x > 0.) { // skin: broken wrinkles over the joints, deep creases inside, pores
        float over = smoothstep(.25, .8, d.w), under = smoothstep(.1, .6, -d.w), last = d.x > .006 ? d.y : 1.;
        float warp = noise3(p * 330.) * .0016 + noise3(p * 900.) * .0004, patchy = .35 + .9 * noise3(p * 260. + 7.);
        float folds = over * patchy * (line(d.z + .0004, .0034) * wrinkle(d.z + warp) + .6 * line(last, .0022) * wrinkle(last + warp + .01)) * .00042;
        float crease = under * (line(d.z - .0008, .0006) + .6 * line(d.z + .0016, .0005) + line(last, .0006)) * -.0005;
        float net = abs(noise3(p * vec3(1500., 1300., 700.)) - .5) + abs(noise3(p * vec3(700., 1500., 1500.) + 3.) - .5); // crossing fine lines
        return crease - folds + (net * .00011 + noise3(p * 300.) * .00016) * fine(.0009);
      }
      float weave = d.w < -.15 ? noise3(p * 1100.) * .00022 : (sin(p.y * 3700. + p.x * 2600.) * sin(p.z * 3700. - p.x * 2600.)) * .00006;
      float hem = -.0006 * line(d.x + .0032, .0006);
      float seam = -.0009 * line(d.y, .0008);
      return weave * fine(.0022) + hem + seam + noise3(p * 160.) * .0007;
    }`, /* glsl */`
    float rough;
    if (vDetail.x > 0.) {
      float last = vDetail.x > .006 ? vDetail.y : 1., over = smoothstep(.25, .8, vDetail.w), under = smoothstep(.1, .6, -vDetail.w);
      float blotch = noise3(vRest * 170.), speck = noise3(vRest * 620.), warp = noise3(vRest * 330.) * .0016 + noise3(vRest * 900.) * .0004;
      float crease = under * (line(vDetail.z, .001) + line(last, .0009)) + over * .75 * (line(vDetail.z + .0004, .0036) * wrinkle(vDetail.z + warp) + .6 * line(last, .0024) * wrinkle(last + warp + .01));
      diffuseColor.rgb *= mix(vec3(1.), vec3(.6, .4, .34), min(crease, 1.) * .75);
      diffuseColor.rgb *= mix(vec3(1.06, .97, .93), vec3(.95, 1.03, 1.05), blotch) * (.93 + .14 * speck); // blood and fat show through unevenly
      float vein = (1. - smoothstep(0., .045, abs(noise3(vRest * vec3(120., 120., 55.) + 11.) - .5))) * smoothstep(.75, .1, abs(vDetail.w)) * (1. - line(vDetail.z, .006));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.74, .9, .98), vein * .45);
      diffuseColor.rgb *= .4 + .6 * smoothstep(0., .0026, vDetail.x); // shade under the hem
      rough = .47 + .16 * speck - .05 * line(last - .012, .006) + .1 * crease;
    } else {
      if (vDetail.x > -.0085) diffuseColor.rgb = mix(vec3(.0075, .007, .0052), vec3(.0176, .0194, .0137), smoothstep(-.2, -.1, vDetail.w));
      float dash = step(.4, fract((vRest.z + vRest.y * .8 + vRest.x * .6) * 300.));
      float thread = dash * (line(abs(vDetail.y) - .0022, .00042) * step(vDetail.y, .01) + line(vDetail.x + .0046, .0004)) * fine(.003);
      diffuseColor.rgb = mix(diffuseColor.rgb * (.75 + .5 * noise3(vRest * 240.)) * (1. - .6 * line(vDetail.y, .0009)), vec3(.13, .125, .1), clamp(thread, 0., 1.) * .8);
      rough = .82;
    }`, { DX: 'vDetail + dFdx(vDetail)', DY: 'vDetail + dFdy(vDetail)', D0: 'vDetail' });
  const sleeve = detailed(new THREE.MeshStandardMaterial({ color: 0x23251e, envMap, envMapIntensity: 0.4, side: THREE.DoubleSide }), false, /* glsl */`
    float height(vec3 p) {
      float a = atan(p.x, p.y) * .05;
      float twill = sin((a + p.z) * 3600.) * .00014 * fine(.0024);
      return twill + noise3(p * vec3(110., 110., 60.)) * .0016 - .0009 * exp(-pow((p.z - .112) / .0008, 2.));
    }`, /* glsl */`
    float rough = .93;
    diffuseColor.rgb *= .72 + .5 * noise3(vRest * 70.) * noise3(vRest * 260.) + .15 * noise3(vRest * 500.);`, { ', DX': '', ', DY': '', ', D0': '' });
  const nail = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, envMap, envMapIntensity: 0.4 });
  return { hand, sleeve, nail };
}

let shapes = null;
const materials = new Map();
const quat = (from, to) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...from), new THREE.Vector3(...to).normalize());

// A curl may also be a list with one value per joint. clench: how far the thumb has closed over a fist.
export function createHand(side, envMap) {
  if (!shapes) {
    const geo = sculpt(skipping(handShape()), [-0.076, -0.053, -0.092], [0.03, 0.078, 0.106], 0.0017);
    measure(geo);
    const hand = handShape();
    for (const f of chains) { // the nail sits on the finger's real surface
      const root = add(f.points[2], f.dirs[2], f.bones[2] * (f === CHAINS.thumb ? 0.6 : 0.7));
      for (f.nail = 0.003; hand(...add(root, f.backs[2], f.nail)) < 0;) f.nail += 0.0001;
    }
    shapes = { hand: geo, nail: nailShape(), sleeve: sleeveShape() };
  }
  if (!materials.has(envMap)) materials.set(envMap, makeMaterials(envMap));
  const M = materials.get(envMap);

  const joints = { palm: { from: [0, 0, 0.04], to: [0.004, 0, -0.03] }, wrist: { parent: 'palm', from: [0, 0, 0.05], to: [0, 0, 0.12] } };
  for (const [name, { points }] of Object.entries(CHAINS)) {
    if (name !== 'thumb') joints[`${name}0`] = { parent: 'palm', from: [0.001, points[0][1] * 0.6, 0.035], to: points[0] };
    for (let i = 0; i < 3; i++) joints[`${name}${i + 1}`] = { parent: i ? `${name}${i}` : name === 'thumb' ? 'palm' : `${name}0`, from: points[i], to: points[i + 1] };
  }
  const { mesh, bones } = rig(shapes.hand, M.hand, joints);

  for (const [name, { dirs, backs, bones: length, r, nail: height }] of Object.entries(CHAINS)) {
    const nail = new THREE.Mesh(shapes.nail, M.nail), z = dirs[2].map((v) => -v), x = backs[2];
    nail.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...cross(z, x)), new THREE.Vector3(...z)));
    nail.position.set(...add(add([0, 0, 0], dirs[2], length[2] * (name === 'thumb' ? 0.6 : 0.7)), x, height));
    nail.scale.set(r[3] * 1.15, r[3] * 0.8, r[3] * 0.98);
    bones[`${name}3`].add(nail);
  }
  const sleeve = new THREE.Mesh(shapes.sleeve, M.sleeve);
  sleeve.position.set(0, 0, -0.05);
  bones.wrist.add(sleeve);

  // thumb: the turns that point its bones along the open and the closed directions
  const thumb = ['open', 'closed', 'across'].map((k) => {
    let parent = new THREE.Quaternion();
    return CHAINS.thumb.dirs.map((d, i) => {
      const turned = new THREE.Vector3(...d).applyQuaternion(parent).toArray();
      const world = quat(turned, CHAINS.thumb[k][i]).multiply(parent), local = parent.clone().invert().multiply(world);
      parent = world;
      return local;
    });
  });
  const axes = Object.keys(FINGERS).map((name, n) => {
    const axis = new THREE.Vector3(...CHAINS[name].side), gather = axis.clone().setX([-0.09, -0.03, 0.04, 0.13][n]).normalize(); // closing brings the fingers together
    return [name, axis, gather, new THREE.Quaternion().setFromAxisAngle(axis, -HALF[0])];
  });
  const pose = (curls) => {
    for (const [name, axis, gather, unbend] of axes) {
      const c = curls[name];
      if (c === undefined) continue;
      bones[`${name}1`].quaternion.setFromAxisAngle(gather, (c[0] ?? c) * CLOSED[0]).multiply(unbend);
      for (let i = 1; i < 3; i++) bones[`${name}${i + 1}`].quaternion.setFromAxisAngle(axis, (c[i] ?? c) * CLOSED[i] - HALF[i]);
    }
    if (curls.thumb !== undefined) for (let i = 0; i < 3; i++) bones[`thumb${i + 1}`].quaternion.slerpQuaternions(thumb[0][i], thumb[1][i], curls.thumb[i] ?? curls.thumb);
    if (curls.clench > 0) for (let i = 0; i < 3; i++) bones[`thumb${i + 1}`].quaternion.slerp(thumb[2][i], curls.clench);
  };
  pose({ thumb: 0.3, index: 0.25, middle: 0.3, ring: 0.35, pinky: 0.4 });

  const group = new THREE.Group(), mirror = new THREE.Group();
  mirror.scale.x = side;
  mirror.add(mesh);
  group.add(mirror);
  group.userData.grip = new THREE.Vector3(-0.027 * side, 0, -0.024);
  return { group, bones, pose };
}
