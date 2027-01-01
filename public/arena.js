import * as THREE from './three.module.js';
import { SCENES, ATLAS, buildScenery, layout, fingerprint } from './scenery.js';
import { CAPTURE, shared, surfaceMaterial } from './surface.js';

// What scenery.js does not say. The opponent's colour is always the one the arena does not use.
// power: strength of effects' light. body: ambient light on the opponent. pale: bright background, so effects must darken it instead of adding light.
export const LOOKS = {
  'HELL FOUNDRY': { power: 1, armour: 0xc4dbe6, foe: 0x5cf4ff, mine: 0xffb050, body: 2.8 },
  'NEON CITY': { power: 1.1, armour: 0xe8d8c8, foe: 0xff8a1f, mine: 0xfff0a0, body: 5 },
  'ICE TEMPLE': { pale: true, power: 0.62, armour: 0x35182a, foe: 0xff0f4a, mine: 0xd84800 },
  'ORBIT': { power: 1.2, armour: 0xe4e0c8, foe: 0xffd21f, mine: 0x9dffb0, body: 4 },
  'RUST HARBOUR': { power: 1, armour: 0xd8dde0, foe: 0x5cf4ff, mine: 0xffc060, body: 3 },
  'SUN CITADEL': { pale: true, power: 0.75, armour: 0x3a3f4c, foe: 0x1446ff, mine: 0xd84800 },
};

export function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function drawHazard(g, size) {
  g.fillStyle = '#d99a10'; g.fillRect(0, 0, size, size);
  g.fillStyle = '#1b1917';
  for (let i = -1; i < 3; i++) {
    const x = i * size / 2;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + size / 4, 0); g.lineTo(x + size * 0.75, size); g.lineTo(x + size / 2, size); g.fill();
  }
  for (let i = 0; i < 500; i++) { // scratches down to the metal
    g.fillStyle = `rgba(${i % 2 ? '70,55,45' : '40,35,32'},${Math.random() * 0.5})`;
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 14, 1 + Math.random() * 3);
  }
}
// neon signs: four wide, four tall, four posters
const SIGNS = ['RAMEN BAR', 'ARCADE', 'HOTEL', 'KARAOKE', 'SUSHI', 'NOODLE', 'CLUB', 'CINEMA', 'OPEN', '24 H', 'BEER', 'TAXI'];
const signCell = (i) => (i < 4 ? [(i % 2) * 512, (i >> 1) * 128, 512, 128] : i < 8 ? [(i - 4) * 128, 256, 128, 512] : [512 + ((i - 8) % 2) * 256, 256 + ((i - 8) >> 1) * 358, 256, 358]);
function drawSigns(g) {
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const tube = (draw) => {
    for (const [width, colour] of [[22, 'rgba(255,255,255,.05)'], [14, 'rgba(255,255,255,.1)'], [8, 'rgba(255,255,255,.35)'], [3.5, '#fff']]) { g.lineWidth = width; g.strokeStyle = colour; draw(); }
  };
  SIGNS.forEach((text, i) => {
    const [x, y, w, h] = signCell(i);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = '#1c1c1c'; g.fillRect(x, y, w, h);
    tube(() => g.strokeRect(x + 14, y + 14, w - 28, h - 28));
    if (i < 4) { g.font = '700 74px Arial, sans-serif'; tube(() => g.strokeText(text, x + w / 2, y + h / 2 + 4, w - 70)); }
    else if (i < 8) { const step = (h - 60) / text.length; g.font = `700 ${Math.min(78, step * 0.95)}px Arial, sans-serif`; [...text].forEach((c, k) => tube(() => g.strokeText(c, x + w / 2, y + 30 + step * (k + 0.5) + 3))); }
    else { g.font = '700 80px Arial, sans-serif'; tube(() => g.strokeText(text, x + w / 2, y + h * 0.36, w - 60)); for (let k = 0; k < 3; k++) tube(() => { g.beginPath(); g.moveTo(x + 60, y + h * (0.62 + k * 0.1)); g.lineTo(x + w - 60, y + h * (0.62 + k * 0.1)); g.stroke(); }); }
    g.restore();
  });
}

// ---------- pictures ----------
const loaded = new Map(); // file -> promise, for the arena in use
const bitmaps = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
function picture(file, color, version = 1) {
  if (!loaded.has(file)) {
    loaded.set(file, bitmaps.loadAsync(`/tex/${file}.webp?${version}`).then((image) => {
      const t = new THREE.Texture(image);
      t.flipY = false;
      if (color) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }).catch((e) => { loaded.delete(file); throw e; }));
  }
  return loaded.get(file);
}
// An arena's pictures take tens of megabytes on the graphics card, so they go when it goes.
function dropPictures() {
  for (const p of loaded.values()) p.then((t) => { t.dispose(); t.image.close(); }, () => {}); // closing twice does no harm
  loaded.clear();
}
const dot = (r, g, b) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
};

// ---------- geometry: all parts with the same surface become one mesh ----------
function buildMeshes(parts, scene, materials) {
  const { faces, height } = layout(parts), byName = new Map();
  for (const f of faces) {
    if (!byName.has(f.m)) byName.set(f.m, { position: [], normal: [], uv: [], uv1: [], color: [], local: [], room: [], index: [] });
    const g = byName.get(f.m), def = scene.surfaces[f.m], { part } = f, first = g.position.length / 3;
    const texel = (s, t) => (f.x === undefined ? [0, 0] : [(f.x + 0.5 + s * (f.w - 1)) / ATLAS, (f.y + 0.5 + t * (f.h - 1)) / height]);
    const add = (s, t, u, v) => {
      g.position.push(...f.at(s, t)); g.normal.push(...f.normal(s, t)); g.uv.push(u, v); g.uv1.push(...texel(s, t));
      if (def.emissive || def.window) g.color.push(...(part.emit ?? [0, 0, 0]));
    };
    if (f.spin) {
      for (let i = 0; i <= f.spin; i++) for (const t of [0, 1]) add(i / f.spin, t, (i / f.spin) * 2 * Math.PI * part.r / def.size, t * part.len / def.size);
      for (let i = 0; i < f.spin; i++) { const a = first + i * 2; g.index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    } else if (f.disc) {
      for (let i = 0; i < f.disc; i++) { const a = (i / f.disc) * 2 * Math.PI, s = 0.5 + Math.cos(a) / 2, t = 0.5 + Math.sin(a) / 2; add(s, t, s * part.r * 2 / def.size, t * part.r * 2 / def.size); }
      for (let i = 1; i < f.disc - 1; i++) f.flip ? g.index.push(first, first + i + 1, first + i) : g.index.push(first, first + i, first + i + 1);
    } else {
      const axis = f.face >> 1, plus = f.face % 2;
      // seen from outside, does s run to the left?
      const mirrored = axis === 0 ? plus : axis === 2 && !plus;
      for (const [s, t] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const at = f.at(s, t), across = mirrored ? 1 - s : s;
        if (def.sign) { const [x, y, w, h] = signCell(part.cell); add(s, t, (x + across * w) / 1024, (y + (1 - t) * h) / 1024); }
        else add(s, t, at[f.u] / def.size, at[f.v] / def.size);
        if (def.window) { g.local.push(across, t); g.room.push(...part.room); }
      }
      const flip = axis === 1 ? plus : axis === 0 ? plus : !plus;
      g.index.push(...(flip ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]).map((i) => first + i));
    }
  }
  return [...byName].map(([name, g]) => {
    const geo = new THREE.BufferGeometry();
    for (const [key, n] of [['position', 3], ['normal', 3], ['uv', 2], ['uv1', 2], ['color', 3], ['local', 2], ['room', 3]]) {
      if (g[key].length) geo.setAttribute(key, new THREE.Float32BufferAttribute(g[key], n));
    }
    geo.setIndex(g.index);
    const mesh = new THREE.Mesh(geo, materials[name]), def = scene.surfaces[name];
    mesh.castShadow = !def.emissive && !def.window;
    mesh.receiveShadow = !def.emissive;
    return mesh;
  });
}

// ---------- the sky and what stands on the horizon ----------
const SKY_VERTEX = 'varying vec3 dir; void main() { dir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }';
const NOISE = /* glsl */`
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0, 1);
  return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y), mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + e.yyy), f.x), f.y), f.z);
}
float layers(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.07 + 3.1; a *= 0.5; } return v; }
`;
function buildSky(scene, own) {
  const { sky, haze, sun } = scene, group = new THREE.Group();
  const sunDir = new THREE.Vector3(...sun.at).normalize();
  const uniforms = { map: { value: null }, turn: { value: (sky.turn ?? 0) / (2 * Math.PI) }, lift: { value: sky.lift ?? 1 }, from: { value: sky.from ?? 0 }, power: { value: 0 }, tint: { value: new THREE.Vector3(...(sky.tint ?? [1, 1, 1])) }, haze: { value: new THREE.Vector3(...haze[0]) }, sunDir: { value: sunDir } };
  const dome = new THREE.Mesh(own(new THREE.SphereGeometry(10, 32, 16)), own(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms, vertexShader: SKY_VERTEX,
    fragmentShader: sky.stars ? NOISE + /* glsl */`
      varying vec3 dir; uniform vec3 sunDir;
      void main() {
        vec3 d = normalize(dir);
        float band = exp(-pow(dot(d, normalize(vec3(0.5, 0.65, -0.55))) * 3.2, 2.0)), dust = layers(d * 4.0), fine = layers(d * 9.0 + 4.0);
        vec3 c = vec3(0.004, 0.005, 0.011);
        c += band * dust * dust * mix(vec3(0.16, 0.10, 0.26), vec3(0.10, 0.17, 0.30), fine) * 0.9;
        c *= 1.0 - 0.75 * band * smoothstep(0.45, 0.7, fine);
        float s = max(0.0, dot(d, sunDir));
        c += vec3(1.0, 0.95, 0.86) * (smoothstep(0.99955, 0.9998, s) * 60.0 + pow(s, 900.0) * 2.0 + pow(s, 60.0) * 0.12);
        gl_FragColor = vec4(c, 1.0);
      }` : /* glsl */`
      varying vec3 dir; uniform sampler2D map; uniform float turn, lift, from, power; uniform vec3 haze, sunDir, tint;
      void main() { // the same mapping as in tools/bake.mjs
        vec3 d = normalize(dir);
        float u = atan(d.z, d.x) / 6.2831853 + 0.5 + turn, e = from + (1.0 - from) * pow(asin(clamp(d.y, 0.0, 1.0)) / 1.5707963, lift);
        // the picture's seam: plain derivatives would pick the smallest mipmap there
        vec3 c = textureGrad(map, vec2(u, 1.0 - max(e, 0.0005)), vec2(0.0), vec2(0.0)).rgb * 4.0 * power * tint;
        c = mix(haze, c, smoothstep(-0.02, 0.16, d.y) * step(1e-4, power));
        gl_FragColor = vec4(c, 1.0);
      }`,
  })));
  dome.frustumCulled = false; dome.renderOrder = -10;
  group.add(dome);
  if (sky.stars) {
    const v = new THREE.Vector3(), points = [], colors = [];
    for (let i = 0; i < 2600; i++) {
      points.push(...v.randomDirection().multiplyScalar(440).toArray());
      const b = 0.12 + Math.random() ** 6 * 5, w = Math.random();
      colors.push(b * (0.75 + 0.25 * w), b * 0.85, b * (1.1 - 0.35 * w));
    }
    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    group.add(new THREE.Points(geo, own(new THREE.PointsMaterial({ size: 1.8, sizeAttenuation: false, fog: false, vertexColors: true, transparent: true, depthWrite: false }))));
    const planet = new THREE.Mesh(own(new THREE.SphereGeometry(150, 96, 64)), own(new THREE.ShaderMaterial({
      fog: false, uniforms: { sunDir: { value: sunDir } },
      vertexShader: 'varying vec3 n, w; void main() { n = normal; w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
      fragmentShader: NOISE + /* glsl */`
        varying vec3 n, w; uniform vec3 sunDir;
        void main() {
          vec3 N = normalize(n), V = normalize(cameraPosition - w);
          float land = layers(N * 5.1 + 1.7), swirl = layers(N * 9.0 + vec3(0.0, 2.0, 0.0)), cloud = smoothstep(0.42, 0.8, layers(N * vec3(9.0, 20.0, 9.0) + swirl * 2.6)) * smoothstep(0.3, 0.6, layers(N * 4.0 + 8.0));
          vec3 c = mix(vec3(0.006, 0.02, 0.055), mix(vec3(0.03, 0.05, 0.025), vec3(0.13, 0.1, 0.06), swirl), smoothstep(0.5, 0.56, land));
          c = mix(c, vec3(0.5, 0.53, 0.58), cloud * 0.9);
          float day = dot(N, sunDir), edge = 1.0 - max(0.0, dot(N, V));
          c *= smoothstep(-0.12, 0.35, day) * 1.5;
          c += vec3(0.18, 0.45, 1.0) * pow(edge, 3.5) * smoothstep(-0.25, 0.4, day) * 1.1 + vec3(0.02, 0.045, 0.1) * day;
          gl_FragColor = vec4(c, 1.0);
        }`,
    })));
    planet.position.set(-215, -20, -260);
    group.add(planet);
  }
  return { group, uniforms };
}
function buildMountains(own, scene) {
  const across = 420, deep = 44, position = [], index = [];
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  // sharp crests: each finer layer only shows where the coarser one is high
  const crest = (x, z) => { let sum = 0, size = 0.5, k = 0.0085, weight = 1; for (let i = 0; i < 6; i++) { const n = (1 - Math.abs(noise(x * k + 31.7 * i, z * k + 9.2 * i) * 2 - 1)) ** 2 * weight; sum += n * size; weight = Math.min(1, n * 1.8); size *= 0.5; k *= 2.1; } return sum; };
  for (let j = 0; j <= deep; j++) for (let i = 0; i <= across; i++) {
    const t = j / deep, r = 80 + t * t * 260 + t * 40, angle = ((i % across) / across) * Math.PI * 2, x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    position.push(x, -8 + 150 * crest(x, z) * Math.min(1, t * 1.4) ** 1.5 + t * 34, z);
  }
  for (let j = 0; j < deep; j++) for (let i = 0; i < across; i++) { const a = j * (across + 1) + i, b = a + across + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = own(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geo.setIndex(index); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, own(new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { sunDir: { value: new THREE.Vector3(...scene.sun.at).normalize() }, sun: { value: new THREE.Vector3(...scene.sun.color).multiplyScalar(scene.sun.power / Math.PI) }, haze: { value: new THREE.Vector3(...scene.haze[0]) } },
    vertexShader: 'varying vec3 n, w; void main() { n = normal; w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: NOISE + /* glsl */`
      varying vec3 n, w; uniform vec3 sunDir, sun, haze;
      void main() {
        vec3 N = normalize(n); if (N.y < 0.0) N = -N;
        float steep = N.y, rough = layers(w * vec3(0.05, 0.016, 0.05)), fine = layers(w * vec3(0.5, 0.12, 0.5) + 5.0);
        N = normalize(N + (vec3(noise(w * 0.35), noise(w * 0.35 + 9.0), noise(w * 0.35 + 17.0)) - 0.5) * 0.5);
        float snow = smoothstep(0.47, 0.6, steep + (rough - 0.5) * 0.4 + (fine - 0.5) * 0.55);
        vec3 c = mix(vec3(0.075, 0.08, 0.1) * (0.35 + 1.3 * fine), vec3(0.78, 0.82, 0.88), snow);
        c *= sun * max(0.0, dot(N, sunDir)) * smoothstep(0.05, 0.3, dot(normalize(n) * sign(n.y), sunDir) + 0.15) + vec3(0.2, 0.27, 0.42);
        c = mix(c, haze, 1.0 - exp(-length(w.xz) * 0.0017 - max(0.0, 22.0 - w.y) * 0.015));
        gl_FragColor = vec4(c, 1.0);
      }`,
  })));
  return mesh;
}
// Above the visible walls an invisible one goes on. Close to it a faint grid shows up; in orbit it is glass.
function buildBarrier(scene, half, own) {
  const g = new THREE.Group(), h = 60 - scene.wall, top = scene.glass ?? 60;
  const material = own(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { eye: shared.eye, tint: { value: new THREE.Vector3(...scene.accent) }, glass: { value: scene.glass ? 1 : 0 }, top: { value: top } },
    vertexShader: 'varying vec3 w, n; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; n = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec3 w, n; uniform vec3 eye, tint; uniform float glass, top;
      void main() {
        vec2 p = vec2(abs(n.x) > 0.5 ? w.z : w.x, w.y);
        vec2 q = abs(fract(p) - 0.5), line = smoothstep(0.46, 0.5, q);
        float near = smoothstep(5.0, 1.0, distance(w, eye)), a = near * (0.04 + 0.4 * max(line.x, line.y));
        vec3 c = tint;
        if (glass > 0.5 && w.y < top) { // slanted streaks and a brighter look at flat angles
          float flat_ = pow(1.0 - abs(dot(normalize(eye - w), n)), 4.0), streak = smoothstep(0.6, 0.0, abs(fract((p.x + p.y * 0.6) / 16.0) - 0.4) * 6.0);
          float s = 0.012 + 0.022 * streak + 0.16 * flat_;
          c = mix(vec3(0.5, 0.65, 1.0), c, a / (a + s)); a += s;
        }
        gl_FragColor = vec4(c, a);
      }`,
  }));
  const geo = own(new THREE.PlaneGeometry(half * 2, h));
  for (const [x, z, r] of [[-half, 0, Math.PI / 2], [half, 0, -Math.PI / 2], [0, -half, 0], [0, half, Math.PI]]) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, scene.wall + h / 2, z); m.rotation.y = r; m.renderOrder = 2;
    g.add(m);
  }
  return g;
}

// Returns { group, scene, dispose, ready, capture }. It can be played on at once; `ready` settles when all pictures are in.
export function buildArena(map, index, renderer, low, studio, changed) {
  const scene = SCENES[map.name], parts = buildScenery(map), group = new THREE.Group(), trash = [], { half } = map;
  const own = (x) => { trash.push(x); return x; };
  let gone = false;
  const materials = {}, { surfaces } = scene, sun = [...scene.sun.at];
  const flat = own(dot(128, 128, 255)), noLight = own(dot(0, 0, 0));
  noLight.channel = 1;
  const anisotropy = low ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const [name, def] of Object.entries(surfaces)) {
    if (def.emissive) {
      const m = materials[name] = own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: !def.sign }));
      if (def.sign) {
        m.map = own(canvasTexture(1024, drawSigns));
        m.map.flipY = false; m.map.anisotropy = anisotropy;
      }
      continue;
    }
    const m = materials[name] = own(surfaceMaterial(def, low));
    m.lightMap = noLight;
    m.envMap = studio; // until the first capture, so the shader never has to change
    if (def.draw) { m.map = own(canvasTexture(256, drawHazard)); m.map.anisotropy = anisotropy; }
    if (def.tex) { // the average colour until the picture arrives
      const c = new THREE.Color().setRGB(...def.albedo.map((v, i) => v / def.tint[i])).convertLinearToSRGB();
      m.map = own(dot(...c.toArray().map((v) => Math.round(v * 255)))); m.map.colorSpace = THREE.SRGBColorSpace;
      m.normalMap = flat;
      m.roughnessMap = m.metalnessMap = own(dot(255, 200, def.tex === 'metal_plate_02' ? 230 : 0));
    }
  }
  const meshes = buildMeshes(parts, scene, materials);
  meshes.forEach((m) => { own(m.geometry); group.add(m); });
  const sky = buildSky(scene, own);
  group.add(sky.group);
  if (map.name === 'ICE TEMPLE') group.add(buildMountains(own, scene));
  const barrier = buildBarrier(scene, half, own);
  group.add(barrier);

  shared.sunDir.value.set(...sun).normalize();
  shared.walls.value = half;
  shared.baked.value = 0;

  // pictures arrive one after another, so no single frame has to swallow all of them
  const frame = () => new Promise(requestAnimationFrame);
  async function load() {
    const report = await fetch('/tex/light.json').then((r) => r.json()).catch(() => null), info = report?.[index];
    if (info?.print === fingerprint(map.name, parts)) {
      const t = await picture(`light${index}`, true, info.print);
      if (gone) return;
      t.channel = 1; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
      upload(t);
      for (const m of Object.values(materials)) if (m.lightMap) { m.lightMap = t; m.lightMapIntensity = info.scale; }
      shared.middle.value = info.middle;
      shared.baked.value = 1;
      changed();
    } else console.warn('The light map does not fit this map: run node tools/bake.mjs', index);
    if (sky.uniforms.map && scene.sky.file) {
      const t = await picture(scene.sky.file, true);
      if (gone) return;
      t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
      upload(t);
      sky.uniforms.map.value = t; sky.uniforms.power.value = scene.sky.power;
      changed();
    }
    const jobs = [];
    for (const [name, def] of Object.entries(surfaces)) if (def.tex) for (const kind of low ? ['d'] : ['d', 'n', 'a']) jobs.push([materials[name], def, kind]);
    jobs.sort((a, b) => 'dna'.indexOf(a[2]) - 'dna'.indexOf(b[2]));
    const files = jobs.map(([, def, kind]) => picture(`${def.tex}_${kind}`, kind === 'd'));
    files.forEach((f) => f.catch(() => {}));
    for (let i = 0; i < jobs.length; i++) {
      const [m, , kind] = jobs[i], t = await files[i];
      if (gone) return;
      if (!t.anisotropyDone) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; t.anisotropyDone = true; upload(t); await frame(); if (gone) return; }
      if (kind === 'd') m.map = t; else if (kind === 'n') m.normalMap = t; else m.roughnessMap = m.metalnessMap = t;
    }
    changed();
  }
  // The graphics card has its own copy now: the one in normal memory can go.
  function upload(t) { renderer.initTexture(t); t.image.close(); }
  const ready = load().catch((e) => console.warn('Some pictures of the arena are missing:', e.message));

  // What the surfaces reflect: walls, lamps and sky, seen from the middle.
  let env = null, metal = null;
  // the triangles along the walls come first in every mesh, so the middle can be left out
  const rims = meshes.map(({ geometry: { index, attributes: { position: p } } }) => {
    const edge = [], inner = [];
    for (let i = 0; i < index.count; i += 3) {
      const v = index.getX(i);
      (Math.max(Math.abs(p.getX(v)), Math.abs(p.getZ(v))) > half - 1.1 ? edge : inner).push(v, index.getX(i + 1), index.getX(i + 2));
    }
    index.array.set(edge.concat(inner));
    return edge.length;
  });
  const panels = new THREE.Group(), box = own(new THREE.BoxGeometry(1, 1, 1));
  for (const [x, y, z, w, h, d, power, from] of [[0, 6, 0, 6, 0.1, 3, 2.6, 0], [-6, 2, 2, 0.1, 3, 5, 1.6, 2], [6, 1, -2, 0.1, 5, 1, 2, 1], [0, 1, 7, 5, 1, 0.1, 1.2, 1], [-5, 3, -5, 4, 0.5, 4, 2.6, 0]]) {
    const light = [scene.ambient[0], [1, 1, 1.15], scene.sun.color][from];
    const m = new THREE.Mesh(box, own(new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color().setRGB(...light.map((v) => v * power)) })));
    m.position.set(x, y + CAPTURE, z); m.scale.set(w, h, d);
    panels.add(m);
  }
  function capture(world) {
    const pmrem = new THREE.PMREMGenerator(renderer), hidden = [];
    // everything else in the world stays out of the picture
    for (const o of world.children) if (o !== group && o.visible && !o.isLight) { hidden.push(o); o.visible = false; }
    barrier.visible = false;
    meshes.forEach((m, i) => m.geometry.setDrawRange(0, rims[i])); // the pieces in the middle would block the view
    const view = { size: 256, position: new THREE.Vector3(0, CAPTURE, 0) }, next = pmrem.fromScene(world, 0, 0.5, 500, view);
    // weapons and armour also get a few bright panels, which show the shape of polished metal
    world.add(panels);
    const shiny = pmrem.fromScene(world, 0.02, 0.5, 500, view);
    world.remove(panels);
    for (const m of meshes) m.geometry.setDrawRange(0, Infinity);
    hidden.forEach((o) => { o.visible = true; });
    barrier.visible = true;
    pmrem.dispose();
    for (const m of Object.values(materials)) if (m.isMeshStandardMaterial) m.envMap = next.texture;
    env?.dispose(); metal?.dispose();
    env = next; metal = shiny;
    return shiny.texture;
  }
  // Moves a hit on a solid box to the decoration in front of it, see effects.js.
  const trims = parts.filter((p) => p.min && !p.world && !p.flat && p.min.every((v, i) => v < half + 1 && p.max[i] > (i === 1 ? -1 : -half - 1)));
  function touch(hit, dx, dy, dz) {
    const { box } = hit, high = scene.glass ?? scene.wall, d = [dx, dy, dz];
    if (box.max[1] > 50 && hit.y > high) return false; // the invisible part of the outer walls
    const from = [hit.x - dx * 0.7, hit.y - dy * 0.7, hit.z - dz * 0.7]; // a little back along the shot
    let best = 0.7;
    for (const p of trims) {
      let near = -Infinity, far = Infinity, side = 0;
      for (let i = 0; i < 3; i++) {
        const v = d[i] || 1e-9, a = (p.min[i] - from[i]) / v, b = (p.max[i] - from[i]) / v;
        if (Math.min(a, b) > near) { near = Math.min(a, b); side = i; }
        far = Math.min(far, Math.max(a, b));
      }
      if (near > far || near < 0 || near >= best) continue;
      best = near;
      hit.x = from[0] + dx * near; hit.y = from[1] + dy * near; hit.z = from[2] + dz * near;
      hit.nx = hit.ny = hit.nz = 0; hit['n' + 'xyz'[side]] = d[side] > 0 ? -1 : 1;
      hit.box = { min: p.min, max: p.max, color: box.color };
    }
    return true;
  }
  return { group, scene, ready, capture, touch, dispose() { gone = true; env?.dispose(); metal?.dispose(); trash.forEach((x) => x.dispose()); dropPictures(); } };
}
