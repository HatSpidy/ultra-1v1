import * as THREE from './three.module.js';
import { COIN, BOXES } from './shared.js';
import { CELL, createSprites, createDecals } from './particles.js';

// Everything that flashes, flies, bounces or stains.
// All of it is pooled: the oldest one is reused when a pool is full.
const SPRITES = 1600, GUN_SPRITES = 96, DECALS = 110, CASINGS = 16, SHELLS = 12, RUBBLE = 48;
const WAVE_TIME = 0.5, PARRY_TIME = 0.3;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const { random, hypot, min, max, abs, PI } = Math;
const rnd = (n) => (random() - 0.5) * 2 * n;

const BLOOD = 0x9c070c, STAIN = 0x560406, FIRE = 0xff8a30, HOT = 0xffc070, METAL = 0xffb45a, WHITE = 0xffffff;
// What the sprites look like. size: metres at birth and at the end. Every kind needs some drag.
const K = {
  star: { cell: CELL.flash, pair: true, size: [0.6, 1], life: 0.045, add: 0.9, turn: 1, fadeOut: 0.8, hot: 3.2 },
  flame: { cell: CELL.flame, size: [0.7, 0.85], life: 0.05, add: 0.9, stretch: -1, turn: 0, fadeOut: 0.6, hot: 3 },
  halo: { cell: CELL.glow, size: [1, 1.5], life: 0.09, add: 1, turn: 0, alpha: 0.55, fadeOut: 1.5, hot: 1.5 },
  spark: { cell: CELL.streak, size: [0.035, 0.012], life: 0.42, add: 0.85, stretch: 0.022, gravity: 22, drag: 1.2, turn: 0, fadeOut: 0.6, hot: 3 },
  ember: { cell: CELL.glow, size: [0.3, 0.16], life: 1, add: 0.8, gravity: 22, drag: 0.4, turn: 0, hot: 1.4 },
  smoke: { cell: CELL.smoke, pair: true, size: [0.25, 1.1], life: 1.5, alpha: 0.46, gravity: -0.7, drag: 3.2, turn: 0.8, fadeIn: 0.08, fadeOut: 1.4 },
  wisp: { cell: CELL.smoke, pair: true, size: [0.03, 0.16], life: 1, alpha: 0.32, gravity: -0.16, drag: 2, turn: 1.2, fadeIn: 0.2, fadeOut: 1.5 },
  dust: { cell: CELL.smoke, pair: true, size: [0.3, 1.15], life: 0.95, alpha: 0.7, gravity: 0.5, drag: 4.5, turn: 1.3, fadeIn: 0.04, fadeOut: 1.3 },
  chip: { cell: CELL.chip, size: [0.055, 0.045], life: 0.75, gravity: 24, drag: 0.6, turn: 18, fadeOut: 0.3 },
  drop: { cell: CELL.drop, size: [0.12, 0.07], life: 0.7, gravity: 21, drag: 0.7, stretch: 0.02, turn: 0, fadeOut: 0.3, hot: 1.1 },
  mist: { cell: CELL.smoke, pair: true, size: [0.25, 1.05], life: 0.42, alpha: 0.7, gravity: 2, drag: 5, turn: 2, fadeOut: 1.3 },
  wind: { cell: CELL.glow, size: [0.075, 0.03], life: 0.22, alpha: 0.8, add: 0.6, hot: 1.4, stretch: -2.6, turn: 0, even: true, fadeIn: 0.25, fadeOut: 0.8 },
  glint: { cell: CELL.glint, size: [0.75, 0.2], life: 0.1, add: 0.95, turn: 0.5, hot: 2 },
  bang: { cell: CELL.glint, size: [1.1, 3.6], life: 0.22, add: 0.95, turn: 0.7, fadeOut: 1.4, hot: 2.5 },
  ring: { cell: CELL.ring, size: [0.3, 3], life: 0.2, alpha: 0.7, add: 0.9, turn: 0, fadeOut: 1.4, hot: 1.6 },
  tracer: { cell: CELL.glow, size: [0.05, 0.004], life: 0.11, add: 0.75, turn: 0, stretch: -1, even: true, fadeOut: 0.7, hot: 3.2 },
  trail: { cell: CELL.glow, size: [0.03, 0.12], life: 0.45, alpha: 0.12, turn: 0, stretch: -1, even: true, fadeOut: 1.2 },
};

// ---------- where things land ----------
// Nearest surface along a ray, written into HIT. Same boxes as shared.js, but it makes no garbage.
const HIT = { dist: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, box: null };
function trace(x, y, z, dx, dy, dz, reach) {
  let best = reach, box = null, axis = 0, sign = 0;
  for (let n = 0; n < BOXES.length; n++) {
    const b = BOXES[n];
    let near = -Infinity, far = Infinity, side = 0;
    for (let i = 0; i < 3; i++) {
      const o = i === 0 ? x : i === 1 ? y : z, d = i === 0 ? dx : i === 1 ? dy : dz;
      if (abs(d) < 1e-9) { if (o < b.min[i] || o > b.max[i]) near = Infinity; continue; }
      const p = (b.min[i] - o) / d, q = (b.max[i] - o) / d;
      if (min(p, q) > near) { near = min(p, q); side = i; }
      far = min(far, max(p, q));
    }
    if (near > far || near < 0 || near >= best) continue;
    best = near; box = b; axis = side; sign = (axis === 0 ? dx : axis === 1 ? dy : dz) > 0 ? -1 : 1;
  }
  if (!box) return false;
  HIT.dist = best; HIT.box = box;
  HIT.x = x + dx * best; HIT.y = y + dy * best; HIT.z = z + dz * best;
  HIT.nx = axis === 0 ? sign : 0; HIT.ny = axis === 1 ? sign : 0; HIT.nz = axis === 2 ? sign : 0;
  return true;
}
// The arena is dressed with girders, frames and lamps that stop nothing. detail(HIT, dx, dy, dz) moves a hit on to
// the one in front of the solid wall, so marks are never hidden behind it. False: nothing visible is there.
let detail = null;
const dressed = (dx, dy, dz) => !detail || detail(HIT, dx, dy, dz);
// height of the floor below a point
const floorAt = (x, y, z) => (trace(x, y + 0.1, z, 0, -1, 0, 60) ? HIT.y + 0.02 : -1e4);

export function createEffects(scene, gunScene, envMap) {
  const glow = (color, extra) => new THREE.MeshBasicMaterial({ color, fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...extra });
  // meshes that show for `span` seconds after start(); draw(mesh, k) runs with k going 0 to 1
  const active = [];
  function pool(size, parent, span, make, draw) {
    const all = Array.from({ length: size }, () => {
      const mesh = make();
      mesh.visible = false;
      parent.add(mesh);
      const e = { mesh, draw, span, age: span };
      active.push(e);
      return e;
    });
    let next = 0;
    return () => {
      const e = all[next];
      next = (next + 1) % size;
      e.age = 0;
      return e.mesh;
    };
  }


  const air = createSprites(SPRITES, 0.12), near = createSprites(GUN_SPRITES, 0.01), marks = createDecals(DECALS);
  scene.add(air.mesh, marks.mesh);
  gunScene.add(near.mesh);
  near.mesh.renderOrder = 5;
  let pale = false, many = 1; // many: 0.5 on low quality
  const count = (n) => Math.ceil(n * many);
  const tint = new THREE.Color(), grey = new THREE.Color();
  // stone dust in the colour of what was hit
  const dustOf = (box) => tint.set(box.color).lerp(grey.setHex(pale ? 0x8ba6b6 : 0xb8aea4), 0.65).getHex();

  // ---------- coins: gold with a raised rim, a milled edge and a star on each face ----------
  const coinGeo = new THREE.LatheGeometry([
    [0, 0.0085], [0.128, 0.0085], [0.133, 0.015], [0.152, 0.015], [0.158, 0.011], [0.158, -0.011], [0.152, -0.015], [0.133, -0.015], [0.128, -0.0085], [0, -0.0085],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 40);
  {
    // flat pictures on the faces instead of the wrapped ones of a lathe
    const { position: p, uv } = coinGeo.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.316 + 0.5, p.getZ(i) / 0.316 + 0.5);
  }
  const reliefCanvas = document.createElement('canvas');
  reliefCanvas.width = reliefCanvas.height = 256;
  {
    const g = reliefCanvas.getContext('2d');
    g.fillStyle = '#666'; g.fillRect(0, 0, 256, 256);
    g.translate(128, 128);
    g.fillStyle = '#fff'; g.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 27 : 64, t = i * PI / 5; g.lineTo(Math.sin(t) * r, -Math.cos(t) * r); }
    g.fill();
    for (let i = 0; i < 40; i++) { g.rotate(PI / 20); g.fillRect(-2, -100, 4, 10); }
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 80, 0, 7); g.stroke();
    // the milled edge shares this picture: only its outermost ring is stretched over it
    g.fillStyle = '#222'; for (let i = 0; i < 90; i++) { g.rotate(PI / 45); g.fillRect(-2.4, -128, 4.8, 7); }
  }
  // glows a little by itself: it has to be found and shot in the air
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffc23a, metalness: 1, roughness: 0.24, envMap, envMapIntensity: 1.5, emissive: 0xb06a00, emissiveIntensity: 0.55,
    bumpMap: new THREE.CanvasTexture(reliefCanvas), bumpScale: 3, fog: false, side: THREE.DoubleSide,
  });
  const coins = new THREE.InstancedMesh(coinGeo, gold, COIN.max * 5);
  coins.count = 0;
  coins.frustumCulled = false;
  scene.add(coins);
  const shine = new Float32Array(COIN.max * 5); // when each coin catches the light next

  // ---------- solid bits that bounce: casings, shotgun shells, rubble ----------
  const paint = (geo, color) => {
    const c = new THREE.Color(color), n = geo.attributes.position.count, out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(out, i * 3);
    return geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  };
  const lathe = (points, color, sides = 10) => paint(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), sides), color);
  const join = (list) => {
    const geo = new THREE.BufferGeometry(), index = [];
    let base = 0;
    for (const g of list) { index.push(...[...g.index.array].map((i) => i + base)); base += g.attributes.position.count; }
    for (const name of ['position', 'normal', 'color']) geo.setAttribute(name, new THREE.Float32BufferAttribute(list.flatMap((g) => [...g.attributes[name].array]), 3));
    return geo.setIndex(index);
  };
  const brass = [[0, -0.034], [0.0125, -0.034], [0.0125, -0.031], [0.0105, -0.03], [0.0105, -0.028], [0.0118, -0.026]];
  const casingGeo = join([lathe([...brass, [0.0112, 0.03], [0.009, 0.03], [0.009, -0.02], [0, -0.02]], 0x9c6a1c)]);
  const shellGeo = join([
    lathe([[0, -0.045], [0.0185, -0.045], [0.0185, -0.041], [0.0165, -0.04], [0.0168, -0.018]], 0x9c6a1c, 12),
    lathe([[0.0162, -0.018], [0.0162, 0.045], [0.0135, 0.047], [0.0125, 0.03], [0, 0.028]], 0x780b08, 12),
  ]);
  const rockGeo = new THREE.IcosahedronGeometry(0.5, 0);
  {
    const p = rockGeo.attributes.position; // the same shift for corners that touch
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 0.72 + 0.5 * abs(Math.sin(x * 9.1 + y * 5.3 + z * 7.7));
      p.setXYZ(i, x * n * 1.25, y * n * 0.75, z * n);
    }
    rockGeo.computeVertexNormals();
  }
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.34, envMap, side: THREE.DoubleSide });
  const UP = new THREE.Vector3(0, 1, 0), step = new THREE.Quaternion(), grow = new THREE.Vector3(), matrix = new THREE.Matrix4(), axis = new THREE.Vector3();
  const groups = [];
  // long: a cylinder, which comes to rest on its side
  function solids(size, geo, material, long) {
    const mesh = new THREE.InstancedMesh(geo, material, size);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.castShadow = false;
    const all = Array.from({ length: size }, (_, i) => {
      mesh.setMatrixAt(i, matrix.makeScale(0, 0, 0));
      return { p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), flat: new THREE.Quaternion(), spin: new THREE.Vector3(), turn: 0, life: 0, still: false, bounced: false, size: 1, half: 0 };
    });
    const g = { mesh, all, long, next: 0, live: 0, sound: '' };
    groups.push(g);
    scene.add(mesh);
    return g;
  }
  function throwSolid(g, x, y, z, vx, vy, vz, size, half, life, turn) {
    const o = g.all[g.next];
    g.next = (g.next + 1) % g.all.length;
    o.p.set(x, y, z); o.v.set(vx, vy, vz);
    o.q.set(rnd(1), rnd(1), rnd(1), rnd(1) + 0.01).normalize();
    o.spin.set(rnd(1), rnd(1), rnd(1)).normalize();
    o.turn = turn; o.life = life; o.size = size; o.half = half; o.still = o.bounced = false;
    return o;
  }
  const casings = solids(CASINGS, casingGeo, metal, true), shells = solids(SHELLS, shellGeo, metal, true);
  const rubble = solids(RUBBLE, rockGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), false);
  casings.sound = 'casing'; shells.sound = 'shell';
  for (let i = 0; i < RUBBLE; i++) rubble.mesh.setColorAt(i, tint.set(0x888888));
  let onBounce = null;

  function moveSolids(g, dt) {
    let live = 0;
    for (let i = 0; i < g.all.length; i++) {
      const o = g.all[i];
      if (o.life <= 0) continue;
      live++;
      o.life -= dt;
      if (!o.still) {
        o.v.y -= 22 * dt;
        const speed = o.v.length(), way = speed * dt;
        if (way > 1e-5 && trace(o.p.x, o.p.y, o.p.z, o.v.x / speed, o.v.y / speed, o.v.z / speed, way + o.half)) {
          const hard = -(o.v.x * HIT.nx + o.v.y * HIT.ny + o.v.z * HIT.nz), k = hard * 1.36;
          o.v.x = (o.v.x + HIT.nx * k) * 0.62; o.v.y = (o.v.y + HIT.ny * k) * (HIT.ny ? 1 : 0.62); o.v.z = (o.v.z + HIT.nz * k) * 0.62;
          o.p.set(HIT.x + HIT.nx * o.half, HIT.y + HIT.ny * o.half, HIT.z + HIT.nz * o.half);
          o.turn *= -0.6;
          if (!o.bounced && hard > 1.5) { o.bounced = true; if (onBounce && g.sound) onBounce(g.sound, o.p.x, o.p.y, o.p.z); }
          if (HIT.ny > 0 && hard < 1.1) {
            o.still = true;
            axis.copy(UP).applyQuaternion(o.q);
            if (g.long) { axis.y = 0; if (axis.lengthSq() < 0.01) axis.set(1, 0, 0); axis.normalize(); }
            o.flat.setFromUnitVectors(UP, axis);
          }
        } else o.p.addScaledVector(o.v, dt);
        o.q.premultiply(step.setFromAxisAngle(o.spin, o.turn * dt));
      } else o.q.slerp(o.flat, 1 - Math.exp(-20 * dt));
      grow.setScalar(o.life <= 0 ? 0 : o.size * min(1, o.life / 0.4));
      g.mesh.setMatrixAt(i, matrix.compose(o.p, o.q, grow));
    }
    if (live || g.live) g.mesh.instanceMatrix.needsUpdate = true;
    g.live = live;
    g.mesh.visible = live > 0;
  }

  // ---------- slam wave: a front of heat racing over the floor, with a low wall of glow ----------
  const plane = new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2), wallGeo = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true).translate(0, 0.5, 0);
  const wave = pool(3, scene, WAVE_TIME, () => {
    const uniforms = { uK: { value: 0 }, uSeed: { value: 0 }, uAdd: { value: 1 } };
    const material = (body) => new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float uK, uSeed, uAdd; varying vec2 vUv;
        float hash(float n) { return fract(sin(n * 91.7 + uSeed) * 4375.5); }
        // brightness that changes with the angle; it joins up after a full turn
        float rays(float turn, float n) { float x = turn * n, i = floor(x), f = fract(x); return mix(hash(i), hash(mod(i + 1.0, n)), f * f * (3.0 - 2.0 * f)); }
        void main() {
          ${body}
          gl_FragColor = vec4(mix(vec3(1.6, 0.32, 0.06), vec3(4.0, 2.6, 1.3), clamp(a * a, 0.0, 1.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          a = clamp(a, 0.0, 1.0);
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * uAdd);
        }`,
    });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(plane, material(`
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p), turn = atan(p.y, p.x) / 6.28318 + 0.5, n = rays(turn, 48.0) * 0.6 + rays(turn, 17.0) * 0.4;
      float edge = 0.985 - 0.05 * rays(turn, 29.0) * uK, back = (edge - r) / (0.06 + 0.42 * n * (1.0 - uK * 0.5));
      float a = r > edge ? 0.0 : (pow(max(0.0, 1.0 - back), 2.0) * (0.35 + 0.65 * n) + 0.8 * exp(-pow((edge - 0.02 - r) / 0.012, 2.0)) * (0.3 + 0.7 * n)) * pow(1.0 - uK, 1.3);`)));
    g.add(new THREE.Mesh(wallGeo, material(`
      float n = rays(vUv.x, 64.0) * 0.6 + rays(vUv.x, 23.0) * 0.4;
      float a = pow(max(0.0, 1.0 - vUv.y / (0.25 + 0.75 * n)), 2.0) * 0.6 * pow(1.0 - uK, 1.5);`)));
    g.userData.uniforms = uniforms;
    return g;
  }, (g, k) => {
    const r = g.userData.size * (1 - (1 - k) ** 3);
    g.scale.set(r, 1, r);
    g.children[1].scale.set(0.98, 1.1 * (1 - k) + 0.01, 0.98);
    g.userData.uniforms.uK.value = k;
  });

  const screen = pool(1, gunScene, PARRY_TIME, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glow(0xffffff, { depthTest: false }));
    m.position.z = -0.05;
    m.renderOrder = 10;
    return m;
  }, (m, k) => { m.material.opacity = (calm.matches ? 0.15 : 0.7) * (1 - k) ** 2; });

  const spin = new THREE.Quaternion(), tip = new THREE.Quaternion(), at = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), shotAt = new THREE.Vector3();
  let time = 0, sliding = 0, windy = 0;
  // random directions around d: loose 0 is straight, 1 is a wide cone. Result in `side`
  const spread = (dx, dy, dz, loose) => side.set(dx + rnd(loose), dy + rnd(loose), dz + rnd(loose)).normalize();
  const splash = (x, y, z, dx, dy, dz, reach, size) => {
    if (!trace(x, y, z, dx, dy, dz, reach) || !dressed(dx, dy, dz)) return;
    const far = HIT.dist / reach;
    marks.put(random() < 0.5 ? CELL.splat : CELL.splat2, HIT, size * (0.6 + random() * 0.6) * (1 - far * 0.4), STAIN, 11, 0.95, 0, HIT.dist / 16);
  };
  function drops(n, x, y, z, dx, dy, dz, loose, speed, floor) {
    for (let i = count(n); i > 0; i--) {
      const s = speed * (0.25 + random());
      spread(dx, dy, dz, loose);
      air.put(K.drop, x + rnd(0.08), y + rnd(0.08), z + rnd(0.08), side.x * s, side.y * s + 1.5, side.z * s, BLOOD, 0.4 + random() ** 2 * 1.3, 0.6 + random() * 0.6, floor);
    }
  }
  function sparks(n, x, y, z, nx, ny, nz, speed, color, floor = -1e4) {
    for (let i = count(n); i > 0; i--) {
      const s = speed * (0.2 + random() ** 2);
      spread(nx, ny, nz, 0.9);
      air.put(K.spark, x, y, z, side.x * s, side.y * s, side.z * s, color, 0.6 + random() * 0.8, 0.35 + random(), floor);
    }
  }
  function dustRing(n, x, y, z, speed, size, color) {
    for (let i = count(n), all = i; i > 0; i--) {
      const t = (i + rnd(0.4)) / all * PI * 2, s = speed * (0.6 + random() * 0.6);
      air.put(K.dust, x + Math.sin(t) * 0.35, y + 0.12, z + Math.cos(t) * 0.35, Math.sin(t) * s, 0.3 + random() * 0.8, Math.cos(t) * s, color, size * (0.7 + random() * 0.6), 0.8 + random() * 0.5, y + 0.05);
    }
  }

  // the two ropes of the hooks: mine, and the opponent's
  const ropes = [0, 1].map(() => {
    const o = new THREE.Group(), metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 1, roughness: 0.35, envMap });
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshStandardMaterial({ color: 0x35373b, roughness: 0.6 }));
    const tip3 = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 6).rotateX(Math.PI / 2), metal);
    o.add(line, tip3);
    o.visible = false;
    o.reach = 0;
    scene.add(o);
    return o;
  });
  const fx = {
    // from the hand to where the hook holds; nothing without a point
    rope(i, from, to, dt) {
      const o = ropes[i], [line, end] = o.children;
      o.visible = !!to;
      if (!to) { o.reach = 0; return; }
      o.position.set(...from);
      o.lookAt(...to);
      const far = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
      o.reach = Math.min(far, o.reach + 420 * dt); // flies out, then holds
      line.scale.z = o.reach;
      end.position.z = o.reach;
    },
    // look: from LOOKS in arena.js
    setLook(look) {
      pale = !!look.pale;
      air.shine(pale ? 0.25 : 1);
      near.shine(pale ? 0.45 : 1);
      fx.clear();
    },
    setDetail(find) { detail = find; },
    quality(low) { many = low ? 0.45 : 1; },
    // heard(name, x, y, z): a casing or shell touches the ground
    onBounce(heard) { onBounce = heard; },
    clear() {
      air.clear(); marks.clear();
      for (const g of groups) for (const o of g.all) if (o.life > 0) o.life = 1e-6;
    },
    coins(points) {
      coins.count = points.length;
      coins.visible = points.length > 0;
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        // flips end over end, and slowly turns
        spin.setFromAxisAngle(axis.set(1, 0, 0), time * 15 + i * 1.7);
        tip.setFromAxisAngle(UP, i * 1.1 + time * 1.3);
        coins.setMatrixAt(i, matrix.compose(at.set(p[0], p[1], p[2]), tip.multiply(spin), grow.setScalar(1)));
        if (time < shine[i]) continue;
        shine[i] = time + 0.13 + random() * 0.08;
        air.put(K.glint, p[0], p[1], p[2], 0, 0, 0, 0xffdf8a, 0.7 + random() * 0.5);
      }
      coins.instanceMatrix.needsUpdate = true;
    },
    wave(p, size) {
      const g = wave(), [x, y, z] = p;
      g.position.set(x, y + 0.04, z);
      g.userData.size = size;
      g.userData.uniforms.uSeed.value = random() * 9;
      g.userData.uniforms.uAdd.value = pale ? 0.85 : 0.12;
      const found = trace(x, y + 0.3, z, 0, -1, 0, 1.5), color = found ? dustOf(HIT.box) : 0x888888;
      if (found) marks.put(CELL.crack, HIT, 3.4, 0xb8b0a8, 9, 0.9);
      dustRing(30, x, y, z, size * 3.6, 2.1, color);
      dustRing(10, x, y, z, size * 1.2, 1.5, color);
      sparks(26, x, y + 0.1, z, 0, 0.5, 0, 14, FIRE, y + 0.03);
      air.put(K.halo, x, y + 0.4, z, 0, 0, 0, FIRE, 5, 1.6);
      for (let i = count(16); i > 0; i--) {
        const t = random() * PI * 2, s = 2 + random() * 6, big = 0.07 + random() ** 2 * 0.2, n = rubble.next;
        throwSolid(rubble, x + Math.sin(t) * 0.5, y + 0.2, z + Math.cos(t) * 0.5, Math.sin(t) * s, 4 + random() * 7, Math.cos(t) * s, big, big * 0.35, 1.6 + random() * 1.4, 6 + random() * 14);
        rubble.mesh.setColorAt(n, tint.set(color).multiplyScalar(0.7 + random() * 0.5));
      }
      rubble.mesh.instanceColor.needsUpdate = true;
    },
    // p: where an opponent parried, or nothing when it was you. flash: you were part of it
    parry(p, flash) {
      if (flash) screen();
      if (!p) return;
      const [x, y, z] = p;
      air.put(K.bang, x, y, z, 0, 0, 0, 0xfff0d0, 1);
      air.put(K.ring, x, y, z, 0, 0, 0, HOT, 1);
      air.put(K.halo, x, y, z, 0, 0, 0, HOT, 3, 2);
      sparks(34, x, y, z, 0, 0.2, 0, 17, METAL, floorAt(x, y, z));
    },
    // the legs of a ricochet after the first coin; every coin on the way bursts into sparks
    beams(path) {
      for (let i = 0; i < path.length; i++) {
        const [x, y, z] = path[i];
        if (i) {
          const [px, py, pz] = path[i - 1];
          air.line(K.tracer, px, py, pz, x, y, z, 0xffc93c, 3.4, 2);
          air.line(K.tracer, px, py, pz, x, y, z, 0xfff6d8, 1.2, 1.7);
          if (i === path.length - 1) break;
        }
        air.put(K.bang, x, y, z, 0, 0, 0, 0xffd870, 0.6);
        air.put(K.ring, x, y, z, 0, 0, 0, 0xffb52e, 0.5);
        sparks(16, x, y, z, 0, 0.1, 0, 14, 0xffc850);
      }
    },

    // A shot leaves the barrel. x, y, z in the world and dx, dy, dz the way it goes (length 1).
    // gun: the muzzle in the gun scene for your own shots, null for the opponent's
    muzzle(gun, x, y, z, dx, dy, dz, weapon) {
      const big = weapon ? 1.5 : 1, dim = calm.matches ? 0.5 : 1;
      if (gun) {
        shotAt.copy(gun);
        near.put(K.star, gun.x, gun.y, gun.z, 0, 0, 0, HOT, 0.3 * big * dim);
        near.put(K.star, gun.x, gun.y, gun.z - 0.05, 0, 0, 0, FIRE, 0.42 * big * dim, 1.3);
        near.put(K.halo, gun.x, gun.y, gun.z, 0, 0, 0, FIRE, 0.5 * big * dim);
        for (let i = count(weapon ? 12 : 7); i > 0; i--) {
          near.put(K.spark, gun.x, gun.y, gun.z, rnd(1.1), rnd(1.1) + 0.2, -1 - random() * 3, HOT, 0.22, 0.35);
        }
        // the barrel keeps smoking
        for (let i = count(weapon ? 9 : 6); i > 0; i--) {
          near.put(K.wisp, gun.x + rnd(0.008), gun.y + 0.005, gun.z + 0.01, rnd(0.03), 0.07 + random() * 0.08, rnd(0.04), 0xb9b4ae, big * (0.7 + random() * 0.6), 0.7 + random() * 0.8, -1e4, 0.05 + i * 0.055);
        }
      } else {
        air.put(K.star, x, y, z, 0, 0, 0, HOT, 0.9 * big * dim);
        air.put(K.star, x + dx * 0.2, y + dy * 0.2, z + dz * 0.2, 0, 0, 0, FIRE, 1.2 * big * dim, 1.4);
        air.put(K.halo, x, y, z, 0, 0, 0, FIRE, 2.2 * big * dim);
        air.line(K.flame, x, y, z, x + dx * 0.9 * big, y + dy * 0.9 * big, z + dz * 0.9 * big, HOT, 0.42 * big, 1.3);
      }
      for (let i = count(weapon ? 7 : 4); i > 0; i--) {
        const s = (weapon ? 9 : 6) * random();
        air.put(K.smoke, x + dx * 0.3, y + dy * 0.3, z + dz * 0.3, dx * s + rnd(0.5), dy * s + rnd(0.4), dz * s + rnd(0.5), 0x9a948e, 0.5 * big * (0.6 + random() * 0.7), 0.6 + random() * 0.7);
      }
    },
    // every frame, where the muzzle is now in the gun scene: the flash stays on a gun that kicks
    follow(gun) { near.uniforms.uShift.value.subVectors(gun, shotAt); },
    // a bullet's path. width in metres
    tracer(x, y, z, tx, ty, tz, color, width = 0.05) {
      air.line(K.tracer, x, y, z, tx, ty, tz, color, width / 0.05);
      if (width > 0.04) air.line(K.trail, x, y, z, tx, ty, tz, 0xbdb6b0, width / 0.05);
    },
    // Out of the gun at x, y, z with speed vx, vy, vz. kind 0: brass casing, 1: shotgun shell
    casing(x, y, z, vx, vy, vz, kind) {
      throwSolid(kind ? shells : casings, x, y, z, vx, vy, vz, 0.9, kind ? 0.017 : 0.012, 7, 14 + random() * 14);
    },
    // A bullet lands at x, y, z after flying along dx, dy, dz. Returns false when no wall or floor is there.
    impact(x, y, z, dx, dy, dz, weapon) {
      if (!trace(x - dx * 0.25, y - dy * 0.25, z - dz * 0.25, dx, dy, dz, 0.5) || !dressed(dx, dy, dz)) return false;
      const { nx, ny, nz, box } = HIT, color = dustOf(box), few = weapon ? 0.45 : 1;
      x = HIT.x; y = HIT.y; z = HIT.z;
      marks.put(random() < 0.5 ? CELL.hole : CELL.hole2, HIT, (weapon ? 0.2 : 0.3) * (0.85 + random() * 0.3), pale ? 0xc4d4dc : 0xb9b0a8, 14, 1, 1);
      const floor = ny > 0 ? y + 0.02 : floorAt(x + nx * 0.1, y, z + nz * 0.1);
      // sparks bounce off, closer to the wall the flatter the shot
      const d = 2 * (dx * nx + dy * ny + dz * nz), k = 0.55;
      sparks(16 * few, x, y, z, (dx - d * nx) * k + nx * 0.6, (dy - d * ny) * k + ny * 0.6, (dz - d * nz) * k + nz * 0.6, 15, METAL, floor);
      air.put(K.halo, x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, 0, 0, 0, FIRE, weapon ? 0.5 : 0.9);
      for (let i = count(7 * few); i > 0; i--) { // a jet of dust, then a cloud that hangs
        const s = i % 2 ? 1 + random() * 1.5 : 4 + random() * 5;
        spread(nx, ny, nz, 0.35);
        air.put(K.dust, x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, side.x * s, side.y * s, side.z * s, color, (weapon ? 0.65 : 1.15) * (0.5 + random() * 0.7), 0.7 + random() * 0.9);
      }
      for (let i = count(9 * few); i > 0; i--) {
        const s = 2 + random() * 6;
        spread(nx, ny, nz, 0.7);
        air.put(K.chip, x, y, z, side.x * s, side.y * s + 1, side.z * s, color, 0.5 + random() * 1.1, 0.7 + random() * 0.6, floor);
      }
      return true;
    },
    // Somebody is hit at x, y, z by something moving along dx, dy, dz. power 1: a normal hit, 2: head, knife, coin
    blood(x, y, z, dx, dy, dz, power = 1) {
      const floor = floorAt(x, y, z);
      drops(20 * power, x, y, z, dx, dy + 0.15, dz, 0.75, 9, floor);
      drops(9 * power, x, y, z, -dx, -dy + 0.3, -dz, 0.9, 5, floor); // some comes back towards the shooter
      for (let i = count(3 * power); i > 0; i--) {
        const s = 1 + random() * 5;
        air.put(K.mist, x, y, z, dx * s + rnd(1), dy * s + rnd(1), dz * s + rnd(1), BLOOD, 0.55 + random() * 0.5, 0.7 + random() * 0.7);
      }
      for (let i = 0; i < 2 * power; i++) { spread(dx, dy - 0.1, dz, 0.4); splash(x, y, z, side.x, side.y, side.z, 7, 1.1); }
      splash(x + rnd(0.5), y, z + rnd(0.5), 0, -1, 0, 6, 0.9);
    },
    death(x, y, z) {
      const floor = floorAt(x, y, z);
      drops(100, x, y, z, 0, 0.45, 0, 1, 13, floor);
      for (let i = count(9); i > 0; i--) air.put(K.mist, x + rnd(0.3), y + rnd(0.5), z + rnd(0.3), rnd(5), rnd(4) + 1, rnd(5), BLOOD, 1.2 + random(), 1.2 + random());
            air.put(K.halo, x, y, z, 0, 0, 0, FIRE, 4, 2);
      sparks(30, x, y, z, 0, 0.3, 0, 18, METAL, floor);
      for (let i = 0; i < 9; i++) { spread(0, -0.1, 0, 1); splash(x, y, z, side.x, side.y, side.z, 9, 1.7); }
      splash(x, y, z, 0, -1, 0, 8, 3);
      for (let i = 0; i < 4; i++) splash(x + rnd(1.8), y, z + rnd(1.8), 0, -1, 0, 8, 1.4);
    },
    // Metal on metal: a blocked blade, a punch
    clash(x, y, z, color = METAL) { sparks(22, x, y, z, 0, 0.2, 0, 11, color, floorAt(x, y, z)); },

    // ---------- movement. x, y, z: the feet unless it says otherwise ----------
    // once per dash. x, y, z: the eye, dx, dy, dz: the way
    dash(x, y, z, dx, dy, dz) { streaks(calm.matches ? 6 : count(26), x, y, z, dx, dy, dz, 11, 1); },
    // every frame, from the eye with the velocity: air rushing by above a run
    wind(x, y, z, vx, vy, vz, dt) {
      const v = hypot(vx, vy, vz);
      if (v < 24 || calm.matches) { windy = 0; return; }
      windy += dt * min(70, (v - 20) * 2.2) * many;
      const n = Math.floor(windy);
      windy -= n;
      if (n) streaks(min(n, 6), x, y, z, vx / v, vy / v, vz / v, 9, 0.7);
    },
    // every frame of a slide. wall: true when it runs along a wall
    slide(x, y, z, vx, vz, dt, wall = false) {
      const v = hypot(vx, vz) || 1, ux = vx / v, uz = vz / v;
      sliding += dt * 110 * many;
      const n = min(6, Math.floor(sliding));
      sliding -= Math.floor(sliding);
      if (!n) return;
      const color = trace(x, y + 0.3, z, 0, -1, 0, 1) ? dustOf(HIT.box) : 0x8a8480;
      for (let i = 0; i < n; i++) {
        const s = v * (0.35 + random() * 0.5), o = rnd(0.28);
        air.put(K.spark, x - uz * o + ux * 0.3, y + 0.05, z + ux * o + uz * 0.3, ux * s + rnd(2.5), 0.6 + random() * 3.4, uz * s + rnd(2.5), METAL, 0.8 + random() * 0.6, 0.3 + random() * 0.8, wall ? -1e4 : y + 0.02);
      }
      if (random() < 0.5) air.put(K.dust, x + rnd(0.25), y + 0.12, z + rnd(0.25), vx * 0.25 + rnd(0.8), 0.7 + random(), vz * 0.25 + rnd(0.8), color, 0.6 + random() * 0.5, 0.8 + random() * 0.5, y + 0.04);
    },
    // fall: speed downwards at the moment of landing. Also good for a jump, with fall about 8
    land(x, y, z, fall) {
      if (fall < 6) return;
      const k = min(1, fall / 40);
      dustRing(7 + 15 * k, x, y, z, 1.6 + 4.5 * k, 0.6 + 0.8 * k, trace(x, y + 0.3, z, 0, -1, 0, 1.5) ? dustOf(HIT.box) : 0x8a8480);
    },
    // a round spark, as view.js always had
    spark(x, y, z, vx, vy, vz, color, seconds) { air.put(K.ember, x, y, z, vx, vy, vz, color, 1, seconds * (0.5 + random() * 0.5), 0.05); },

    update(dt) {
      time += dt;
      for (const g of groups) moveSolids(g, min(dt, 0.05));
      for (const e of active) {
        e.mesh.visible = e.age < e.span;
        if (!e.mesh.visible) continue;
        e.draw(e.mesh, e.age / e.span);
        e.age += dt;
      }
      air.update(dt); near.update(dt); marks.update(dt);
    },
  };
  // lines of air beside the way ahead, never right in front of the eye
  function streaks(n, x, y, z, dx, dy, dz, ahead, alpha) {
    side.set(-dz, 0, dx);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize();
    up.set(dx, dy, dz).cross(side);
    for (; n > 0; n--) {
      const t = random() * PI * 2, r = 0.9 + random() * 1.9, c = Math.cos(t) * r, s = Math.sin(t) * r, far = 2 + random() * ahead;
      const i = air.put(K.wind, x + dx * far + side.x * c + up.x * s, y + dy * far + side.y * c + up.y * s, z + dz * far + side.z * c + up.z * s,
        -dx * 3, -dy * 3, -dz * 3, pale ? 0x5f7f92 : 0xdfe8f2, 0.7 + random() * 0.9, 0.7 + random() * 0.7);
      air.data[i + 11] *= alpha;
    }
  }
  return fx;
}
