import * as THREE from './three.module.js';
import { BOXES } from './shared.js';
import { CELL, createSprites, createDecals } from './particles.js';

// What the cards of the Overkill mode look and sound like. Everything is pooled and drawn in a few instanced calls.
// Players are followed through a getter: () => { x, y, z (feet), h } or null, or through a plain [x, y, z, h].
const BULLETS = 300, POINTS = 9, SEGMENTS = BULLETS * (POINTS - 1), SHELLS = 48, DISCS = 40, PLAYERS = 9, SAWS = 9, LINKS = PLAYERS * 30, ICE = PLAYERS * 9;
const TRAIL = 0.13, EVERY = 1 / 75; // seconds a trail stays, and between two of its points
const { random, min, max, hypot, sin, cos, floor, PI, exp } = Math;
const rnd = (n) => (random() - 0.5) * 2 * n;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const FIRE = 0xff7a22, ICY = 0x9fdcff, VOLT = 0xffe14a, GREEN = 0x7dff3c, VIOLET = 0xa884ff, HEAL = 0x45ff9a, STEEL = 0xc7ccd6;
const K = {
  flame: { cell: CELL.flame, size: [0.34, 0.1], life: 0.4, add: 0.8, gravity: -5, drag: 2.5, stretch: 0.03, turn: 0, fadeIn: 0.1, fadeOut: 1.1, hot: 2.4, alpha: 0.6 },
  ember: { cell: CELL.glow, size: [0.06, 0.02], life: 0.7, add: 1, gravity: -2, drag: 1.5, turn: 0, hot: 3 },
  spark: { cell: CELL.streak, size: [0.05, 0.015], life: 0.45, add: 0.9, stretch: 0.024, gravity: 20, drag: 1.4, turn: 0, fadeOut: 0.6, hot: 3 },
  arc: { cell: CELL.streak, size: [0.07, 0.03], life: 0.07, add: 0.8, stretch: -1, even: true, turn: 0, fadeOut: 0.5, hot: 3.4 },
  halo: { cell: CELL.glow, size: [1, 1.4], life: 0.13, add: 1, turn: 0, alpha: 0.42, fadeOut: 1.5, hot: 1.3 },
  smoke: { cell: CELL.smoke, pair: true, size: [0.5, 1.7], life: 1.3, alpha: 0.5, gravity: -1, drag: 3, turn: 0.9, fadeIn: 0.12, fadeOut: 1.5 },
  soot: { cell: CELL.smoke, pair: true, size: [0.7, 1.9], life: 1.5, alpha: 0.85, gravity: -1.2, drag: 3.5, turn: 0.9, fadeIn: 0.08, fadeOut: 1.1 },
  haze: { cell: CELL.smoke, pair: true, size: [0.18, 0.5], life: 0.6, alpha: 0.4, gravity: -0.6, drag: 2.5, turn: 1, fadeIn: 0.15, fadeOut: 1.3, add: 0.35 },
  cold: { cell: CELL.smoke, pair: true, size: [0.3, 1.2], life: 0.9, alpha: 0.36, gravity: 0.9, drag: 3, turn: 0.8, fadeIn: 0.15, fadeOut: 1.4, add: 0.25 },
  shard: { cell: CELL.chip, size: [0.09, 0.05], life: 0.7, gravity: 20, drag: 0.8, turn: 14, fadeOut: 0.3, hot: 1.5, add: 0.3 },
  glint: { cell: CELL.glint, size: [0.34, 0.06], life: 0.28, add: 1, turn: 1, hot: 2 },
  bubble: { cell: CELL.ring, size: [0.05, 0.15], life: 0.75, add: 0.5, gravity: -2.4, drag: 2, turn: 0, fadeIn: 0.1, fadeOut: 0.4, hot: 1.5, alpha: 0.9 },
  drop: { cell: CELL.drop, size: [0.1, 0.05], life: 0.6, gravity: 18, drag: 0.8, stretch: 0.02, turn: 0, fadeOut: 0.3, hot: 1.4, add: 0.3 },
  ring: { cell: CELL.ring, size: [0.2, 1.5], life: 0.2, alpha: 0.6, add: 0.9, turn: 0, fadeOut: 1.4, hot: 1.5 },
  mote: { cell: CELL.glow, size: [0.09, 0.03], life: 1.1, add: 1, gravity: -1.6, drag: 1.6, turn: 0, fadeIn: 0.2, hot: 2 },
  speed: { cell: CELL.glow, size: [0.07, 0.02], life: 0.3, add: 0.9, stretch: -2.4, even: true, turn: 0, fadeIn: 0.1, fadeOut: 0.9, hot: 2 },
};

// ---------- shaders ----------
const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float cloud(vec3 p) { return noise(p) * 0.55 + noise(p * 2.1) * 0.29 + noise(p * 4.3) * 0.16; }
  // distance to the nearest edge between random cells: cracks in ice
  float cracks(vec2 p) {
    vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)), o = g + vec2(hash(vec3(i + g, 1.0)), hash(vec3(i + g, 7.0))) - f;
      float d = dot(o, o); if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return sqrt(b) - sqrt(a);
  }`;
// glow: 1 adds light, 0 covers what is behind
const FINISH = `
    a = clamp(a, 0.0, 1.0);
    if (a < 0.004) discard;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow));`;

// rows of floats per instance, sent again every frame, as many as are in use
function instanced(geometry, count, names, vertexShader, fragmentShader, extra) {
  const stride = names.length * 4, data = new Float32Array(count * stride);
  const buffer = new THREE.InstancedInterleavedBuffer(data, stride, 1).setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = geometry.index;
  for (const k in geometry.attributes) geo.setAttribute(k, geometry.attributes[k]);
  names.forEach((name, i) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  geo.instanceCount = 0;
  const material = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader, fragmentShader, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, ...extra });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh, data, stride, n: 0,
    row() { return this.n < count ? this.n++ * stride : -1; },
    flush(time, warm) {
      material.uniforms.uTime.value = time;
      if (warm && !this.n) { data.fill(0, 0, stride); this.n = 1; }
      geo.instanceCount = this.n;
      mesh.visible = this.n > 0;
      if (this.n) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, this.n * stride); buffer.needsUpdate = true; }
      this.n = 0;
    },
  };
}

const quad = () => new THREE.PlaneGeometry(1, 1);
const makeTrails = () => instanced(quad(), SEGMENTS, ['iFrom', 'iTo', 'iCol'], `
  attribute vec4 iFrom; attribute vec4 iTo; attribute vec4 iCol; // ends with half widths, colour with brightness of the tail end
  varying vec2 vUv; varying vec3 vCol; varying float vA;
  void main() {
    float k = position.x + 0.5;
    vec3 a = (viewMatrix * vec4(iFrom.xyz, 1.0)).xyz, b = (viewMatrix * vec4(iTo.xyz, 1.0)).xyz;
    vec3 p = mix(a, b, k), axis = b - a + vec3(0.0, 0.0, 0.0001);
    vec3 side = normalize(cross(axis, p) + vec3(0.0, 0.00001, 0.0));
    float w = mix(iFrom.w, iTo.w, k);
    p += side * position.y * 2.0 * max(w, -p.z * 0.0032 * step(0.0001, w)) + normalize(axis) * (position.x * 2.0) * w * 0.25;
    gl_Position = projectionMatrix * vec4(p, 1.0);
    vUv = vec2(k, position.y * 2.0); vCol = iCol.rgb; vA = mix(iCol.a, min(1.0, iCol.a + ${(EVERY / TRAIL).toFixed(3)}), k) * smoothstep(0.1, 1.2, -p.z);
  }`, `
  varying vec2 vUv; varying vec3 vCol; varying float vA;
  void main() {
    float d = abs(vUv.y), core = smoothstep(0.2, 0.02, d) * vA * vA, soft = (1.0 - d) * (1.0 - d), glow = 0.6;
    vec3 c = vCol * 1.9 + vec3(1.5, 1.4, 1.3) * core;
    float a = (soft * 0.55 + core * 0.55) * vA * vA;
    ${FINISH}
  }`);

// kinds of shells: 0 shield, 1 fireball, 2 blast, 3 frost, 4 inferno, 5 lock
const makeShells = () => instanced(new THREE.IcosahedronGeometry(1, 7), SHELLS, ['iAt', 'iHow', 'iCol', 'iHit'], `
  attribute vec4 iAt; attribute vec4 iHow; attribute vec4 iCol; attribute vec4 iHit; // centre and radius; kind, progress, seed, strength; colour, height; side and age of a hit
  varying vec3 vN, vV; varying vec4 vHow, vHit; varying vec3 vCol;
  void main() {
    vec3 p = position * iAt.w; p.y *= iCol.w;
    vec4 w = vec4(iAt.xyz + p, 1.0);
    vN = position; vV = cameraPosition - w.xyz; vHow = iHow; vHit = iHit; vCol = iCol.rgb;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`, `
  uniform float uTime; varying vec3 vN, vV; varying vec4 vHow, vHit; varying vec3 vCol;
  ${NOISE}
  // how far inside a honeycomb cell, 0 at its edge
  float comb(vec2 p) { vec2 s = vec2(1.0, 1.732), a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5, g = abs(dot(a, a) < dot(b, b) ? a : b); return 0.5 - max(g.x, dot(g, s * 0.5)); }
  void main() {
    vec3 n = normalize(vN); float face = abs(dot(n, normalize(vV))), rim = 1.0 - face, k = vHow.y, a = 0.0, glow = 0.85; vec3 c = vCol;
    float near = smoothstep(0.25, 1.1, length(vV));
    if (vHow.x < 0.5) {
      vec2 q = vec2(atan(n.z, n.x) * 2.865 , asin(clamp(n.y, -1.0, 1.0)) * 3.2);
      float line = smoothstep(0.07, 0.015, comb(q)) * smoothstep(0.96, 0.7, abs(n.y));
      float off = acos(clamp(dot(n, vHit.xyz), -1.0, 1.0)), wave = exp(-pow((off - vHit.w * 6.0) * 5.0, 2.0)) * exp(-vHit.w * 5.0) * 0.7 + exp(-off * 7.0) * exp(-vHit.w * 9.0) * 0.6;
      float band = smoothstep(0.12, 0.0, abs(fract(n.y * 0.5 - uTime * 0.9) - 0.5));
      a = 0.05 + pow(rim, 3.0) * 0.75 + line * (0.1 + 0.4 * rim + wave * 0.7) + band * 0.05 + wave * 0.2;
      c = vCol * (1.0 + 1.2 * rim) + vec3(0.8) * wave + vec3(0.25) * line; glow = 0.7;
    } else if (vHow.x < 1.5) {
      float f = cloud(n * 3.2 + vec3(vHow.z, -uTime * 1.5, 0.0)), heat = clamp((f - 0.3) * 2.3 - k * 1.5 + 0.1, 0.0, 1.0);
      a = smoothstep(k * 0.6 + 0.12, k * 0.6 + 0.4, f) * smoothstep(0.05, 0.75, face) * (1.0 - k * k) * 0.85;
      c = mix(vec3(0.05, 0.035, 0.03), mix(vec3(0.95, 0.13, 0.015), vec3(1.9, 0.85, 0.2), heat * heat), smoothstep(0.0, 0.35, heat)); glow = 0.3 * heat;
    } else if (vHow.x < 2.5) {
      a = (pow(rim, 5.0) * 1.1 + pow(rim, 1.6) * 0.16 * cloud(n * 5.0 + vHow.z)) * pow(1.0 - k, 1.3); c = vCol * 2.0;
    } else if (vHow.x < 3.5) {
      float l = smoothstep(0.09, 0.0, cracks(n.xz * 3.5 + n.y * 2.0 + vHow.z));
      a = (pow(rim, 3.0) * 0.6 + l * 0.35 * rim + 0.05) * pow(1.0 - k, 1.2); c = vCol * 1.3 + vec3(0.7) * l; glow = 0.5;
    } else if (vHow.x < 4.5) {
      float f = cloud(vec3(n.x * 3.0, n.y * 1.6 - uTime * 2.6, n.z * 3.0) + vHow.z), up = 1.0 - clamp(n.y * 1.5, 0.0, 1.0);
      a = smoothstep(0.42, 0.72, f) * up * smoothstep(0.0, 0.14, n.y) * (1.0 - k) * 0.8; c = mix(vec3(1.6, 0.3, 0.05), vec3(3.2, 1.7, 0.5), smoothstep(0.55, 0.85, f));
    } else {
      float bars = smoothstep(0.1, 0.02, abs(fract(atan(n.z, n.x) * 2.865 + n.y * 1.2) - 0.5)) + smoothstep(0.1, 0.02, abs(fract(atan(n.z, n.x) * 2.865 - n.y * 1.2) - 0.5));
      a = (bars * 0.4 * (0.35 + rim) + pow(rim, 3.0) * 0.5) * (1.0 - k); c = vCol * 1.1; glow = 0.4;
    }
    a *= vHow.w * near;
    ${FINISH}
  }`);

// kinds on the floor: 0 blast, 1 frost, 2 inferno, 3 lock, 4 healing zone, 5 cold aura
const makeDiscs = () => instanced(new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2), DISCS, ['iAt', 'iHow', 'iCol'], `
  attribute vec4 iAt; attribute vec4 iHow; attribute vec4 iCol;
  varying vec2 vP; varying vec4 vHow; varying vec3 vCol; varying float vR;
  void main() { vP = position.xz; vHow = iHow; vCol = iCol.rgb; vR = iAt.w; gl_Position = projectionMatrix * viewMatrix * vec4(iAt.xyz + position * iAt.w, 1.0); }`, `
  uniform float uTime; varying vec2 vP; varying vec4 vHow; varying vec3 vCol; varying float vR;
  ${NOISE}
  void main() {
    float r = length(vP), k = vHow.y, a = 0.0, glow = 0.7, turn = atan(vP.y, vP.x); vec2 m = vP * vR; vec3 c = vCol;
    if (r > 1.0) discard;
    float n = cloud(vec3(m * 1.3, uTime * 0.7 + vHow.z));
    if (vHow.x < 0.5) {
      a = (exp(-pow((r - 0.94) / 0.025, 2.0)) * 0.9 + pow(r, 7.0) * 0.5 * n) * pow(1.0 - k, 1.4); c = vCol * 1.8;
    } else if (vHow.x < 1.5) {
      float l = smoothstep(0.07, 0.01, cracks(m * 1.1 + vHow.z)), edge = smoothstep(1.0, 0.72, r + n * 0.25);
      a = edge * (0.34 + l * 0.6) * (1.0 - smoothstep(0.55, 1.0, k)); c = mix(vCol * 0.55, vec3(1.3), l * 0.8); glow = 0.12;
    } else if (vHow.x < 2.5) {
      float f = cloud(vec3(m * 1.9, uTime * 1.6 + vHow.z)), edge = smoothstep(1.0, 0.8, r);
      a = (smoothstep(0.45, 0.78, f) * edge + exp(-pow((r - 0.93) / 0.04, 2.0)) * f) * (1.0 - k); c = mix(vec3(1.4, 0.22, 0.03), vec3(3.0, 1.5, 0.4), smoothstep(0.55, 0.85, f));
    } else if (vHow.x < 3.5) {
      float t = smoothstep(0.16, 0.06, abs(fract(turn * 3.8197 + uTime * 0.35) - 0.5)) * step(0.8, r) * step(r, 0.9);
      a = (exp(-pow((r - 0.96) / 0.018, 2.0)) + exp(-pow((r - 0.76) / 0.01, 2.0)) * 0.7 + t * 0.7 + 0.1) * (1.0 - k); glow = 0.45;
    } else if (vHow.x < 4.5) {
      vec2 g = fract(m * 0.75) - 0.5; vec2 id = floor(m * 0.75);
      float beat = 0.5 + 0.5 * sin(uTime * 3.0 + hash(vec3(id, 3.0)) * 6.28), plus = max(step(abs(g.x), 0.07) * step(abs(g.y), 0.2), step(abs(g.y), 0.07) * step(abs(g.x), 0.2));
      float wave = exp(-pow((r - fract(uTime * 0.55)) / 0.05, 2.0)) * (1.0 - r);
      a = exp(-pow((r - 0.97) / 0.014, 2.0)) * 0.95 + pow(r, 5.0) * 0.28 + plus * beat * 0.5 * smoothstep(0.95, 0.8, r) + wave * 0.35 + 0.09; c = vCol * 1.25; a *= min(1.0, k * 8.0) * smoothstep(1.0, 0.92, k);
    } else {
      float l = smoothstep(0.06, 0.0, cracks(m * 0.8));
      a = exp(-pow((r - 0.975) / 0.012, 2.0)) * 0.4 + smoothstep(0.35, 1.0, r) * (0.08 + n * 0.2 + l * 0.12); glow = 0.3;
    }
    a *= vHow.w;
    ${FINISH}
  }`, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });

// the highest floor under a point, within reach; null when there is none
let under = null;
function floorUnder(x, y, z, reach = 8) {
  let best = -1e4;
  under = null;
  for (let i = 0; i < BOXES.length; i++) {
    const { min: a, max: b } = BOXES[i];
    if (x < a[0] || x > b[0] || z < a[2] || z > b[2] || b[1] > y + 0.35 || b[1] <= best) continue;
    best = b[1]; under = BOXES[i];
  }
  return y - best > reach ? y - 0.05 : best + 0.03;
}
// the box a point lies on
function surfaceOf(x, y, z) {
  const e = 0.12;
  for (let i = 0; i < BOXES.length; i++) {
    const { min: a, max: b } = BOXES[i];
    if (x > a[0] - e && x < b[0] + e && y > a[1] - e && y < b[1] + e && z > a[2] - e && z < b[2] + e) return BOXES[i];
  }
  return null;
}
const posed = { x: 0, y: 0, z: 0, h: 1.8 };
function poseOf(who) {
  if (typeof who === 'function') return who();
  if (!who) return null;
  posed.x = who[0]; posed.y = who[1]; posed.z = who[2]; posed.h = who[3] ?? 1.8;
  return posed;
}

export function createOkfx(scene, fx, sfx) {
  const air = createSprites(1700, 0.12), marks = createDecals(36), trails = makeTrails(), shells = makeShells(), discs = makeDiscs();
  scene.add(air.mesh, marks.mesh, trails.mesh, shells.mesh, discs.mesh);
  discs.mesh.renderOrder = 1;
  let time = 0, many = 1, warming = 0, budget = 60;
  const tint = new THREE.Color(), matrix = new THREE.Matrix4(), pos = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), from = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, -1), Y = new THREE.Vector3(0, 1, 0), lean = new THREE.Quaternion();
  const count = (n) => Math.ceil(n * many);
  const heard = { x: 0, y: 0, z: 0, gain: 1, rate: 1 };
  const sound = (name, x, y, z, gain = 1, rate = 1) => { heard.x = x; heard.y = y; heard.z = z; heard.gain = gain; heard.rate = rate; sfx.play(name, heard); };
  function bodies(geo, material, n) {
    const mesh = new THREE.InstancedMesh(geo, material, n);
    mesh.count = 0; mesh.frustumCulled = false; mesh.visible = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }
  const flush = (mesh, n) => {
    if (warming && !n) { mesh.setMatrixAt(0, matrix.makeScale(0, 0, 0)); n = 1; }
    mesh.count = n; mesh.visible = n > 0;
    if (!n) return;
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
  };

  // ---------- bullets ----------
  const slug = bodies(new THREE.LatheGeometry([[0, -1.9], [0.8, -1.9], [0.86, -1.7], [0.86, 0.2], [0.72, 1], [0.42, 1.7], [0, 2.05]].map(([x, y]) => new THREE.Vector2(x, y)), 12).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({ fog: false }), BULLETS);
  slug.setColorAt(0, tint); // makes the colours, so the shader is built with them
  const TRACE = Symbol('trace');
  // the way a bullet came: a ring of points { x, y, z, t } in one array
  const ways = Array.from({ length: BULLETS }, () => ({ used: false, live: 0, head: 0, n: 0, count: 0, last: 0, dust: 0, width: 0.1, hues: new Float32Array(15), hued: 1, pts: new Float64Array(POINTS * 4) }));
  let frame = 0, nextWay = 0;
  function take(b) {
    for (let i = 0; i < BULLETS; i++) {
      const w = ways[nextWay];
      nextWay = (nextWay + 1) % BULLETS;
      if (w.used) continue;
      w.used = true; w.head = w.n = 0; w.last = -1; w.dust = random(); w.hued = 0;
      const { s } = b, hue = (hex, k = 1) => { tint.set(hex); w.hues[w.hued * 3] = tint.r * k; w.hues[w.hued * 3 + 1] = tint.g * k; w.hues[w.hued++ * 3 + 2] = tint.b * k; };
      if (s.burn || s.boom) hue(FIRE, 1.2);
      if (s.slow) hue(0x58b8ff, 1.2);
      if (s.stun) hue(VOLT);
      if (s.poison) hue(GREEN);
      if (!w.hued) hue(b.colour ?? 0xffc060);
      b[TRACE] = w;
      return w;
    }
    return null;
  }
  const point = (w, p) => {
    const i = w.head * 4;
    w.pts[i] = p[0]; w.pts[i + 1] = p[1]; w.pts[i + 2] = p[2]; w.pts[i + 3] = time;
    w.head = (w.head + 1) % POINTS; w.n = min(POINTS, w.n + 1); w.count++; w.last = time;
  };
  // what comes off a bullet on its way
  function shed(b, x, y, z) {
    const { s, v } = b, k = 0.05;
    if (s.burn) { air.put(K.flame, x, y, z, v[0] * k + rnd(0.7), v[1] * k + rnd(0.7), v[2] * k + rnd(0.7), FIRE, 0.8 + random() * 0.6, 0.8); if (random() < 0.5) air.put(K.ember, x, y, z, rnd(1.5), rnd(1.5), rnd(1.5), FIRE); }
    if (s.slow) { air.put(K.glint, x + rnd(0.12), y + rnd(0.12), z + rnd(0.12), 0, -0.4, 0, ICY, 0.5 + random() * 0.5); if (random() < 0.5) air.put(K.haze, x, y, z, rnd(0.4), rnd(0.4), rnd(0.4), ICY); }
    if (s.poison) air.put(random() < 0.5 ? K.haze : K.drop, x, y, z, rnd(0.6), rnd(0.6), rnd(0.6), GREEN, 0.8);
    if (s.boom) air.put(K.smoke, x, y, z, rnd(0.4), rnd(0.4), rnd(0.4), 0x6d6762, 0.32, 0.45);
    if (s.stun) air.line(K.arc, x, y, z, x + rnd(0.55), y + rnd(0.55), z + rnd(0.55), VOLT, 0.8);
  }
  function bullets(list) {
    frame++;
    const n = min(list.length, BULLETS), chance = n > 60 ? 60 / n : 1;
    for (let i = 0; i < n; i++) {
      const b = list[i], { p, v, s } = b, w = b[TRACE] ?? take(b);
      const grown = s.grow ? min(1.6, 1 + b.t * 0.5 * s.grow) : 1, r = s.size * grown, speed = hypot(v[0], v[1], v[2]) || 1;
      if (w) {
        w.live = frame; w.width = 0.05 + r * 0.55;
        if (s.grow) { const hot = min(1, b.t * 0.9); w.hues[1] *= 1 - hot * 0.06; w.hues[2] *= 1 - hot * 0.06; }
        if (time - w.last >= EVERY || !w.n) point(w, p);
        w.dust += many * chance * 0.55;
        if (w.dust >= 1 && budget > 0) { w.dust %= 1; budget--; const back = random() * 0.014; shed(b, p[0] - v[0] * back, p[1] - v[1] * back, p[2] - v[2] * back); }
      }
      pos.fromArray(p); from.set(v[0] / speed, v[1] / speed, v[2] / speed);
      const fat = max(0.035, r * 0.5);
      slug.setMatrixAt(i, matrix.compose(pos, turn.setFromUnitVectors(Z, from), size.set(fat, fat, fat * 1.25)));
      if (w) tint.setRGB(w.hues[0] * 1.5 + 0.9, w.hues[1] * 1.5 + 0.7, w.hues[2] * 1.5 + 0.55); else tint.setRGB(2, 1.5, 1);
      slug.setColorAt(i, tint);
    }
    flush(slug, n);
    if (n) { slug.instanceColor.clearUpdateRanges(); slug.instanceColor.addUpdateRange(0, n * 3); slug.instanceColor.needsUpdate = true; }
    // the trails, also of bullets that are gone
    for (const w of ways) {
      if (!w.used) continue;
      const live = w.live === frame;
      let newer = (w.head + POINTS - 1) % POINTS;
      if (!live && time - w.pts[newer * 4 + 3] > TRAIL) { w.used = false; continue; }
      for (let j = 1; j < w.n; j++) {
        const older = (newer + POINTS - 1) % POINTS, left = 1 - (time - w.pts[older * 4 + 3]) / TRAIL;
        segment(w, w.pts, older * 4, w.pts, newer * 4, left, j);
        if (left <= 0) break;
        newer = older;
      }
    }
    for (let i = 0; i < n; i++) { const b = list[i], w = b[TRACE]; if (w?.n) segment(w, w.pts, ((w.head + POINTS - 1) % POINTS) * 4, b.p, 0, 1 - (time - w.last) / TRAIL, 0); }
  }
  function segment(w, a, i, b, j, left, step) {
    const at = trails.row(), d = trails.data;
    if (at < 0) return;
    const k = max(0, left), next = min(1, k + EVERY / TRAIL), h = (w.count + POINTS * w.hued - step) % w.hued * 3; // two abilities, two colours in turn
    d[at] = a[i]; d[at + 1] = a[i + 1]; d[at + 2] = a[i + 2]; d[at + 3] = w.width * k;
    d[at + 4] = b[j]; d[at + 5] = b[j + 1]; d[at + 6] = b[j + 2]; d[at + 7] = w.width * next;
    d[at + 8] = w.hues[h]; d[at + 9] = w.hues[h + 1]; d[at + 10] = w.hues[h + 2]; d[at + 11] = k;
  }

  // ---------- shells and discs ----------
  const layer = (n) => ({ next: 0, all: Array.from({ length: n }, () => ({ kind: 0, x: 0, y: 0, z: 0, r: 1, tall: 1, age: 1, span: 0, seed: 0, alpha: 1, c: new THREE.Color(), who: null, id: null, hx: 0, hy: 1, hz: 0, hit: 9 })) });
  const domes = layer(SHELLS), floors = layer(DISCS);
  function show(l, kind, x, y, z, r, span, colour, alpha = 1) {
    // a free one, else whichever comes next
    let e = null;
    for (let i = 0; i < l.all.length && !e; i++) { const o = l.all[(l.next + i) % l.all.length]; if (o.age >= o.span) { e = o; l.next += i; } }
    e ??= l.all[l.next % l.all.length];
    l.next = (l.next + 1) % l.all.length;
    e.kind = kind; e.x = x; e.y = y; e.z = z; e.r = r; e.tall = 1; e.age = 0; e.span = span; e.seed = random() * 20; e.alpha = alpha; e.c.set(colour); e.who = null; e.id = null; e.hit = 9;
    return e;
  }
  const ease = (k) => 1 - (1 - min(1, k)) ** 3;
  function drawDomes(dt) {
    const d = shells.data;
    for (const e of domes.all) {
      if (e.age >= e.span) continue;
      let k = e.age / e.span, r = e.r, a = e.alpha;
      if (e.kind === 0) {
        const p = poseOf(e.who);
        if (!p) { e.age = e.span; continue; }
        e.x = p.x; e.y = p.y + p.h * 0.5; e.z = p.z;
        const open = ease(e.age / 0.09), shut = min(1, (e.span - e.age) / 0.14);
        r *= 0.7 + 0.3 * open + 0.12 * (1 - shut); a *= open * shut;
      } else r *= e.kind === 1 ? 0.35 + 0.65 * ease(k * 1.6) : ease(k * 1.3);
      const i = shells.row();
      if (i < 0) break;
      d[i] = e.x; d[i + 1] = e.y; d[i + 2] = e.z; d[i + 3] = r;
      d[i + 4] = e.kind; d[i + 5] = k; d[i + 6] = e.seed; d[i + 7] = a;
      d[i + 8] = e.c.r; d[i + 9] = e.c.g; d[i + 10] = e.c.b; d[i + 11] = e.tall;
      d[i + 12] = e.hx; d[i + 13] = e.hy; d[i + 14] = e.hz; d[i + 15] = e.hit;
      e.age += dt; e.hit += dt;
    }
  }
  function drawFloors(dt) {
    const d = discs.data;
    for (const e of floors.all) {
      if (e.age >= e.span) continue;
      const k = e.age / e.span, i = discs.row();
      if (i < 0) break;
      const r = e.kind === 4 ? e.r * ease(e.age / 0.25) : e.r * (e.kind === 1 ? ease(k * 5) : ease(k * 1.3));
      d[i] = e.x; d[i + 1] = e.y; d[i + 2] = e.z; d[i + 3] = r;
      d[i + 4] = e.kind; d[i + 5] = k; d[i + 6] = e.seed; d[i + 7] = e.alpha;
      d[i + 8] = e.c.r; d[i + 9] = e.c.g; d[i + 10] = e.c.b; d[i + 11] = 1;
      e.age += dt;
      if (e.kind === 4 && random() < dt * 16 * many && k < 0.9) {
        const t = random() * 2 * PI, s = Math.sqrt(random()) * e.r;
        air.put(K.mote, e.x + cos(t) * s, e.y + 0.1, e.z + sin(t) * s, 0, 0.8 + random(), 0, HEAL, 0.8 + random() * 0.8);
      }
    }
    for (const e of auras.values()) {
      const p = poseOf(e.who);
      if (!p) continue;
      const i = discs.row();
      if (i < 0) break;
      tint.set(ICY);
      d[i] = p.x; d[i + 1] = floorUnder(p.x, p.y, p.z, 3); d[i + 2] = p.z; d[i + 3] = e.r;
      d[i + 4] = 5; d[i + 5] = 0; d[i + 6] = 0; d[i + 7] = 1;
      d[i + 8] = tint.r; d[i + 9] = tint.g; d[i + 10] = tint.b; d[i + 11] = 1;
      if (random() < dt * 9 * many) { const t = random() * 2 * PI, s = (0.5 + random() * 0.5) * e.r; air.put(K.cold, p.x + cos(t) * s, d[i + 1] + 0.3, p.z + sin(t) * s, rnd(0.5), 0.2, rnd(0.5), 0xcfeaff, 0.9, 1.2, d[i + 1]); }
    }
  }
  const auras = new Map(), saws = new Map();
  const around = (kind, n, x, y, z, out, up, colour, big, life, low = -1e4) => {
    for (let i = count(n), all = i; i > 0; i--) { const t = (i + rnd(0.5)) / all * 2 * PI, s = out * (0.6 + random() * 0.6); air.put(kind, x + cos(t) * 0.5, y, z + sin(t) * 0.5, cos(t) * s, up * (0.3 + random()), sin(t) * s, colour, big * (0.6 + random() * 0.7), life * (0.7 + random() * 0.6), low); }
  };
  const ground = (kind, at, r, span, colour, alpha) => { const y = floorUnder(at[0], at[1], at[2], 4); show(floors, kind, at[0], y, at[2], r, span, colour, alpha); return y; };

  // ---------- solid things: saw blades, ice on the legs, chains ----------
  const sawShape = new THREE.Shape(), TEETH = 30;
  for (let i = 0; i < TEETH; i++) { // radius 1 at the tips
    const a = i / TEETH * 2 * PI, b = (i + 0.82) / TEETH * 2 * PI;
    sawShape.lineTo(cos(a) * 0.9, sin(a) * 0.9); sawShape.lineTo(cos(b) * 1, sin(b) * 1);
  }
  sawShape.holes.push(new THREE.Path().absarc(0, 0, 0.76, 0, 2 * PI, true));
  const blade = new THREE.ExtrudeGeometry(sawShape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 40 }).rotateX(PI / 2);
  const sawMesh = bodies(blade, new THREE.MeshStandardMaterial({ color: 0x3a3e45, metalness: 0.35, roughness: 0.5, emissive: 0xff5a14, emissiveIntensity: 0.1 }), SAWS);
  const ice = bodies(new THREE.ConeGeometry(0.1, 1, 5, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x4f9fd0, roughness: 0.2, metalness: 0, emissive: 0x1d6fa8, emissiveIntensity: 0.35, transparent: true, opacity: 0.72, flatShading: true }), ICE);
  const chain = bodies(new THREE.TorusGeometry(0.052, 0.014, 6, 12).scale(1.5, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8d929b, metalness: 0.5, roughness: 0.38, emissive: 0x3a2a66, emissiveIntensity: 0.5 }), LINKS);
  let cold = 0, links = 0;
  function drawSaws(dt) {
    let n = 0;
    for (const [id, e] of saws) {
      e.left -= dt;
      if (e.left <= 0) { saws.delete(id); continue; }
      const p = poseOf(e.who);
      if (!p || n >= SAWS) continue;
      const r = e.r * ease((e.long - e.left) / 0.2) * min(1, e.left / 0.15), y = p.y + p.h * 0.5;
      sawMesh.setMatrixAt(n++, matrix.compose(pos.set(p.x, y, p.z), turn.setFromAxisAngle(Y, -time * 15), size.set(r, 1, r)));
      e.dust += dt * 46 * many;
      for (; e.dust > 1; e.dust--) { const t = random() * 2 * PI, c = cos(t), s = sin(t), k = 7 + random() * 6; air.put(K.spark, p.x + c * r, y, p.z + s * r, c * 2 + s * k, rnd(1.5) + 1, s * 2 - c * k, 0xffa040, 0.8 + random() * 0.6, 0.6); }
      e.next -= dt;
      if (e.next <= 0) { e.next = 0.62; sound('saw', p.x, y, p.z); }
    }
    flush(sawMesh, n);
  }

  // ---------- own view ----------
  const edges = document.createElement('div'), tints = {};
  edges.setAttribute('aria-hidden', 'true');
  edges.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden';
  for (const [name, rgb, grow] of [['burn', '255,96,16', 74], ['slow', '120,205,255', 66], ['stun', '255,232,90', 74], ['poison', '105,220,40', 70], ['lock', '150,120,220', 66]]) {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute;inset:0;opacity:0;transition:opacity .16s;background:radial-gradient(ellipse at center, rgba(${rgb},0) ${grow}%, rgba(${rgb},.5) 130%)`;
    if (name === 'slow') el.style.boxShadow = `inset 0 0 5vh rgba(225,245,255,.45)`;
    edges.append(tints[name] = el);
    el.on = false;
  }
  document.body.insertBefore(edges, document.getElementById('hud'));

  let boomed = -1, piled = 0;
  return {
    // every frame, before update(): all bullets in the air. The same object must stand for the same bullet
    bullets,
    impact(at, n, s) {
      const [x, y, z] = at;
      fx.impact(x, y, z, -n[0], -n[1], -n[2], s.shots > 2 ? 1 : 0);
      if (budget <= 0) return;
      const spray = (kind, c, k, speed, big = 1, life = 1) => { for (let i = count(k); i > 0; i--) { budget--; air.put(kind, x + n[0] * 0.05, y + n[1] * 0.05, z + n[2] * 0.05, n[0] * speed * random() + rnd(speed * 0.6), n[1] * speed * random() + rnd(speed * 0.6) + 0.6, n[2] * speed * random() + rnd(speed * 0.6), c, big * (0.6 + random() * 0.8), life); } };
      if (s.burn) { spray(K.flame, FIRE, 6, 2.5, 1.6, 1.3); spray(K.ember, FIRE, 5, 4); }
      if (s.slow) { spray(K.shard, ICY, 7, 6); spray(K.cold, 0xcfeaff, 3, 2, 0.9); }
      if (s.stun) for (let i = count(4); i > 0; i--) air.line(K.arc, x, y, z, x + n[0] * 0.5 + rnd(0.8), y + n[1] * 0.5 + rnd(0.8), z + n[2] * 0.5 + rnd(0.8), VOLT, 1.1, 1.4);
      if (s.poison) { spray(K.drop, GREEN, 6, 4); spray(K.haze, GREEN, 3, 1, 1.5, 1.5); }
      if (s.big || s.grow) air.put(K.ring, x, y, z, 0, 0, 0, 0xffb070, 0.5 + 0.3 * s.big);
    },
    // an explosion. Many at the same moment share what one of them would throw about
    boom(at, radius) {
      const [x, y, z] = at;
      piled = time - boomed < 0.06 ? piled + 1 : 0; boomed = time;
      const few = 1 / (1 + piled * 0.5), c = (n) => Math.ceil(n * many * few), low = floorUnder(x, y, z, 20), dim = calm.matches ? 0.5 : 1;
      show(domes, 1, x, y, z, radius * 0.62, 0.42, FIRE);
      if (piled < 4) show(domes, 2, x, y, z, radius, 0.24, 0xffb27a, 0.45);
      air.put(K.halo, x, y, z, 0, 0, 0, FIRE, radius * 1.3, 1, -1e4);
      for (let i = c(16); i > 0; i--) { const s = 7 + random() * 13, a = random() * 2 * PI, u = random() * 1.5 - 0.35; air.put(K.spark, x, y, z, cos(a) * s, u * s, sin(a) * s, 0xffb060, (0.8 + random() * 0.8) * dim, 0.6 + random(), low); }
      for (let i = c(11); i > 0; i--) { const s = radius * 1.1; air.put(K.soot, x + rnd(0.3), y + rnd(0.3), z + rnd(0.3), rnd(s), random() * s * 0.8, rnd(s), i % 2 ? 0x3a3532 : 0x6a615a, radius * 0.42 * (0.7 + random() * 0.6), 0.7 + random() * 0.7); }
      for (let i = c(6); i > 0; i--) air.put(K.ember, x, y, z, rnd(6), random() * 6, rnd(6), FIRE, 1.2, 1.3);
      // soot on whatever it touched
      if (!piled) {
        const box = surfaceOf(x, y, z) ?? (y - low < 1.2 ? (floorUnder(x, y, z, 2), under) : null);
        if (box) {
          const p = [x, y, z];
          let side = 1, near = 9, sign = 1;
          for (let i = 0; i < 3; i++) for (const q of [-1, 1]) { const gap = Math.abs((q > 0 ? box.max : box.min)[i] - p[i]); if (gap < near) { near = gap; side = i; sign = q; } }
          p[side] = (sign > 0 ? box.max : box.min)[side];
          marks.put(CELL.crack, { x: p[0], y: p[1], z: p[2], nx: side === 0 ? sign : 0, ny: side === 1 ? sign : 0, nz: side === 2 ? sign : 0, box }, radius * 0.9, 0x6a5f58, 10, 0.85, 0.5);
        }
      }
      sound('boom', x, y, z, max(0.45, few), 1.1 - min(0.3, radius * 0.03));
    },
    bounce(at, n) {
      const [x, y, z] = at;
      for (let i = count(5); i > 0; i--) air.put(K.spark, x, y, z, n[0] * 5 + rnd(5), n[1] * 5 + rnd(5), n[2] * 5 + rnd(5), 0xff9ad8, 0.8, 0.5);
      air.put(K.ring, x + n[0] * 0.03, y + n[1] * 0.03, z + n[2] * 0.03, 0, 0, 0, 0xff8fd0, 0.35);
      sound('bulletBounce', x, y, z);
    },

    // a bubble around a player for ms
    shield(id, who, ms, colour = 0x58d8ff, strength = 1) {
      const p = poseOf(who);
      for (const e of domes.all) if (e.kind === 0 && e.id === id) e.age = e.span;
      const e = show(domes, 0, p?.x ?? 0, p?.y ?? 0, p?.z ?? 0, 1.28, ms / 1000, colour, strength);
      e.who = who; e.id = id; e.tall = 1.02;
      if (p) sound('shieldUp', p.x, p.y + 1, p.z);
    },
    // the bubble stops something that comes from `at`
    block(id, at) {
      for (const e of domes.all) {
        if (e.kind !== 0 || e.id !== id || e.age >= e.span) continue;
        const dx = at[0] - e.x, dy = at[1] - e.y, dz = at[2] - e.z, n = hypot(dx, dy, dz) || 1;
        e.hx = dx / n; e.hy = dy / n; e.hz = dz / n; e.hit = 0;
        const x = e.x + e.hx * 1.25, y = e.y + e.hy * 1.25, z = e.z + e.hz * 1.25;
        for (let i = count(9); i > 0; i--) air.put(K.spark, x, y, z, e.hx * 6 + rnd(6), e.hy * 6 + rnd(6), e.hz * 6 + rnd(6), 0x9fe8ff, 1, 0.6);
        sound('shieldHit', x, y, z);
      }
    },
    blast(at, r) {
      const [x, y, z] = at, low = ground(0, at, r, 0.42, VIOLET);
      show(domes, 2, x, y + 0.9, z, r, 0.36, VIOLET);
      around(K.smoke, 16, x, low + 0.25, z, r * 3, 1, 0x9a90a8, 0.8, 0.6, low);
      around(K.spark, 16, x, y + 0.8, z, r * 3.5, 5, VIOLET, 1.1, 0.8, low);
      sound('blast', x, y, z);
    },
    frost(at, r) {
      const [x, y, z] = at, low = ground(1, at, r, 2, ICY);
      show(domes, 3, x, y + 0.6, z, r, 0.55, ICY);
      around(K.cold, 20, x, low + 0.3, z, r * 2.6, 0.8, 0xd6efff, 1.5, 1, low);
      around(K.shard, 20, x, y + 0.5, z, r * 1.8, 7, ICY, 1.3, 1, low);
      sound('frost', x, y, z);
    },
    inferno(at, r) {
      const [x, y, z] = at, low = ground(2, at, r, 0.9, FIRE);
      show(domes, 4, x, low, z, r, 0.6, FIRE);
      around(K.flame, 34, x, low + 0.15, z, r * 2.6, 3, FIRE, 3.2, 1.5, low);
      around(K.ember, 18, x, low + 0.3, z, r * 1.6, 7, FIRE, 1.3, 1.4);
      sound('inferno', x, y, z);
    },
    lock(at, r) {
      const [x, y, z] = at, low = ground(3, at, r, 0.9, STEEL);
      show(domes, 5, x, y + 0.5, z, r, 0.6, 0xb9a8ff, 0.9);
      around(K.spark, 16, x, low + 0.3, z, r * 3, 4, 0xd8ccff, 1, 0.8, low);
      sound('lock', x, y, z);
    },
    zone(at, r, seconds, colour = HEAL) { ground(4, at, r, seconds, colour); sound('heal', at[0], at[1], at[2]); },
    // from, to: [x, y, z] of the feet
    teleport(a, b) {
      for (const [x, y, z] of [a, b]) {
        for (let i = count(16); i > 0; i--) { const t = random() * 2 * PI, h = random() * 1.8; air.put(K.speed, x + cos(t) * 0.5, y + h, z + sin(t) * 0.5, 0, 3 + random() * 3, 0, VIOLET, 1 + random(), 1 + random()); }
        for (let i = count(8); i > 0; i--) air.put(K.mote, x + rnd(0.5), y + random() * 1.8, z + rnd(0.5), rnd(1.5), rnd(1), rnd(1.5), 0xc9a8ff, 1.2, 0.7);
        air.put(K.ring, x, y + 0.9, z, 0, 0, 0, VIOLET, 1.5, 1.5);
      }
      for (let i = 0; i < 3; i++) { const h = 0.4 + i * 0.5; air.line(K.speed, a[0], a[1] + h, a[2], b[0], b[1] + h, b[2], VIOLET, 1, 0.8); }
      sound('teleport', b[0], b[1] + 1, b[2]);
    },
    // at: the feet, dir: the way, length 1
    dash(at, dir) {
      for (let i = count(20); i > 0; i--) air.put(K.speed, at[0] + rnd(0.7), at[1] + random() * 1.8, at[2] + rnd(0.7), -dir[0] * 4, -dir[1] * 4, -dir[2] * 4, VIOLET, 0.8 + random() * 0.8, 0.8 + random() * 0.5);
      around(K.smoke, 6, at[0], at[1] + 0.2, at[2], 3, 0.5, 0x9a90a8, 0.5, 0.5);
      sound('dash', at[0], at[1] + 1, at[2]);
    },
    saw(id, who, seconds, r) { saws.set(id, { who, r, left: seconds, long: seconds, dust: 0, next: 0 }); },
    aura(id, who, r, on) { if (!on) auras.delete(id); else if (!auras.has(id)) auras.set(id, { who, r }); else { const e = auras.get(id); e.who = who; e.r = r; } },

    // every frame, before update(): what a player suffers from
    status(id, who, { burn, slow, stun, poison, lock }, dt) {
      if (!burn && !slow && !stun && !poison && !lock) return;
      const p = poseOf(who);
      if (!p) return;
      const { x, y, z, h } = p, often = (n) => random() < n * dt * many;
      for (let i = 0; i < 3; i++) { // up to three of a kind in one frame, so a slow picture looks the same
        if (burn && often(26)) { const t = random() * 2 * PI; air.put(K.flame, x + cos(t) * 0.32, y + 0.1 + random() * h * 0.85, z + sin(t) * 0.32, rnd(0.3), 1 + random(), rnd(0.3), FIRE, 1.1 + random() * 1.1, 1.1 + random() * 0.5); }
        if (poison && often(7)) air.put(K.bubble, x + rnd(0.4), y + random() * h, z + rnd(0.4), rnd(0.3), 0.7, rnd(0.3), GREEN, 0.8 + random() * 0.9);
      }
      if (burn && often(7)) air.put(K.ember, x + rnd(0.3), y + random() * h, z + rnd(0.3), rnd(1), 1.5, rnd(1), FIRE, 1, 1.2);
      if (burn && often(5)) air.put(K.smoke, x + rnd(0.2), y + h, z + rnd(0.2), rnd(0.4), 1.2, rnd(0.4), 0x4a4440, 0.45, 0.7);
      if (poison && often(7)) air.put(K.haze, x + rnd(0.3), y + random() * h, z + rnd(0.3), rnd(0.3), 0.3, rnd(0.3), GREEN, 1.5, 1.4);
      if (stun && often(34)) {
        // a crooked line of three over the body
        let a = random() * 2 * PI, px = x + cos(a) * 0.38, py = y + random() * h, pz = z + sin(a) * 0.38;
        for (let i = 0; i < 3; i++) { a += rnd(1.1); const qx = x + cos(a) * 0.4, qy = min(y + h, max(y, py + rnd(0.45))), qz = z + sin(a) * 0.4; air.line(K.arc, px, py, pz, qx, qy, qz, VOLT, 0.9, 1.2); px = qx; py = qy; pz = qz; }
        if (random() < 0.4) air.put(K.spark, px, py, pz, rnd(4), random() * 3, rnd(4), VOLT, 0.8, 0.6);
      }
      if (slow) {
        if (often(8)) air.put(K.cold, x + rnd(0.4), y + random() * h * 0.7, z + rnd(0.4), rnd(0.3), 0, rnd(0.3), 0xd6efff, 0.7);
        if (often(7)) air.put(K.glint, x + rnd(0.4), y + random() * h, z + rnd(0.4), 0, 0, 0, ICY, 0.8);
        for (let i = 0; i < 9 && cold < ICE; i++) { // crystals that grow up the legs
          const t = i * 2.4 + 0.6, r = 0.3 + (i % 3) * 0.05, tall = 0.3 + (i * 37 % 10) * 0.045;
          turn.setFromAxisAngle(pos.set(sin(t), 0, -cos(t)), -0.35 - (i % 3) * 0.12);
          ice.setMatrixAt(cold++, matrix.compose(pos.set(x + cos(t) * r, y - 0.03, z + sin(t) * r), turn, size.set(1, tall, 1)));
        }
      }
      if (lock) for (let ringNo = 0; ringNo < 2; ringNo++) for (let i = 0; i < 15 && links < LINKS; i++) { // two chains, crossed over the chest
        const t = i / 15 * 2 * PI + time * (ringNo ? 0.5 : -0.5), tilt = ringNo ? 0.5 : -0.5, c = cos(t), s = sin(t);
        turn.setFromAxisAngle(Y, -t - PI / 2).multiply(lean.setFromAxisAngle(Z, -tilt * s)); // along the ring
        turn.multiply(lean.setFromAxisAngle(pos.set(1, 0, 0), i % 2 ? PI / 2 : 0));
        chain.setMatrixAt(links++, matrix.compose(pos.set(x + c * 0.43, y + h * 0.62 + c * tilt * 0.45, z + s * 0.43), turn, size.set(1.05, 1.05, 1.05)));
      }
    },
    setSelf(has) {
      for (const k in tints) { const on = !!has?.[k]; if (on !== tints[k].on) { tints[k].on = on; tints[k].style.opacity = on ? (calm.matches ? 0.5 : 1) : 0; } }
    },

    update(dt) {
      time += dt; budget = 70;
      drawDomes(dt); drawFloors(dt); drawSaws(dt);
      flush(ice, cold); flush(chain, links);
      cold = links = 0;
      for (const l of [trails, shells, discs]) l.flush(time, warming);
      air.update(dt); marks.update(dt);
      if (warming) { air.mesh.visible = marks.mesh.visible = true; if (!slug.count) flush(slug, 0); warming--; }
    },
    clear() {
      air.clear(); marks.clear(); saws.clear(); auras.clear();
      for (const w of ways) w.used = false;
      for (const e of domes.all) { e.age = e.span; e.who = null; }
      for (const e of floors.all) e.age = e.span;
      cold = links = 0;
      flush(slug, 0);
      this.setSelf(null);
    },
    // the next two pictures draw one invisible copy of everything, so shaders and shapes are on the graphics card before the fight
    warm() { warming = 2; },
    quality(low) { many = low ? 0.45 : 1; },
    pale(on) { air.shine(on ? 0.35 : 1); }, // maps with a bright sky, where added light cannot be seen
  };
}
