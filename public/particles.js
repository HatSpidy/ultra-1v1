import * as THREE from './three.module.js';

// Two pooled systems, one draw call each: sprites (camera-facing, moved by the GPU) and decals (flat on
// a wall or floor). Both read their pictures from one texture that is painted here at start-up.
// Nothing is worked out per frame on the CPU: a particle is written once, when it is born.
export const CELL = {
  smoke: 0, smoke2: 1, glow: 2, streak: 3, flash: 4, flash2: 5, flame: 6, drop: 7,
  chip: 8, hole: 9, splat: 10, splat2: 11, crack: 12, glint: 13, ring: 14, hole2: 15,
};
const GRID = 4, PX = 256;

// ---------- the pictures ----------
function paintAtlas() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const c = document.createElement('canvas');
  c.width = c.height = GRID * PX;
  const g = c.getContext('2d');
  const table = Float32Array.from({ length: 4096 }, rnd);
  const at = (x, y) => table[((x & 63) + (y & 63) * 64)];
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
    return (at(xi, yi) * (1 - s) + at(xi + 1, yi) * s) * (1 - t) + (at(xi, yi + 1) * (1 - s) + at(xi + 1, yi + 1) * s) * t;
  };
  const cloud = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3) * 0.15 + noise(x * 9, y * 9) * 0.08;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  // each pixel from a function: (x, y from -1 to 1) => [brightness, alpha]
  const pixels = (cell, f) => {
    const img = g.createImageData(PX, PX);
    for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
      const [l, a] = f((x + 0.5) / PX * 2 - 1, (y + 0.5) / PX * 2 - 1), i = (y * PX + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = clamp01(l) * 255;
      img.data[i + 3] = clamp01(a) * 255;
    }
    g.putImageData(img, (cell % GRID) * PX, Math.floor(cell / GRID) * PX);
  };
  // each picture from canvas drawing, with 0,0 in the middle and a radius of 1
  const draw = (cell, f) => {
    g.save();
    g.beginPath();
    g.rect((cell % GRID) * PX, Math.floor(cell / GRID) * PX, PX, PX);
    g.clip();
    g.translate((cell % GRID + 0.5) * PX, (Math.floor(cell / GRID) + 0.5) * PX);
    g.scale(PX / 2, PX / 2);
    f();
    g.restore();
  };
  const disc = (x, y, r, stops) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(([k, l, a]) => grad.addColorStop(k, `rgba(${l},${l},${l},${a})`));
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  };

  for (const cell of [CELL.smoke, CELL.smoke2]) {
    const o = cell * 17.3;
    pixels(cell, (x, y) => {
      const n = cloud(x * 2.4 + o + 9, y * 2.4 + o + 9), lit = cloud(x * 2.4 + o + 9.2, y * 2.4 + o + 9.3);
      const edge = clamp01((0.98 - Math.hypot(x, y) - (n - 0.5) * 0.9) * 1.7) * clamp01((0.97 - Math.hypot(x, y)) * 6);
      return [0.68 + (n - lit) * 1.8 - y * 0.16, edge * edge * (0.25 + n * 1.1)];
    });
  }
  pixels(CELL.glow, (x, y) => {
    const r = clamp01(1 - Math.hypot(x, y));
    return [1, r * r * r];
  });
  // a spark: bright head to the right, thin tail
  pixels(CELL.streak, (x, y) => {
    const w = 0.16 + 0.5 * clamp01(x * 0.5 + 0.5), ends = clamp01((1 - Math.abs(x)) * 5);
    return [1, clamp01(1 - Math.abs(y) / w) ** 2 * ends * clamp01(x * 0.5 + 0.55)];
  });
  // burning gas seen from behind the gun: ragged spikes around a hot middle
  [[CELL.flash, 6, 0.3], [CELL.flash2, 5, 1.7]].forEach(([cell, spikes, turn]) => pixels(cell, (x, y) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x) + turn, n = cloud(x * 3 + turn * 9 + 20, y * 3 + 20);
    const spike = Math.abs(Math.cos(a * spikes / 2 + Math.sin(a * 2 + turn) * 0.7)) ** 5 * (0.55 + 0.45 * Math.sin(a * 3 + turn * 5));
    const reach = 0.2 + 0.72 * spike * (0.6 + 0.6 * n) + (n - 0.5) * 0.3;
    const v = clamp01((reach - r) / Math.max(0.12, reach) * 1.5);
    return [0.55 + v * 0.7, v * v * (3 - 2 * v) * clamp01((0.97 - r) * 8) + clamp01(1 - r / 0.4) ** 2];
  }));
  // a tongue of flame pointing right
  pixels(CELL.flame, (x, y) => {
    const k = x * 0.5 + 0.5, n = cloud(x * 2.5 + 40, y * 4 + 40), w = 0.62 * Math.sqrt(clamp01(k * 1.6)) * (1 - k ** 3) * (0.55 + n);
    const v = clamp01((1 - Math.abs(y) / Math.max(0.01, w)) * 1.4) * clamp01((0.98 - Math.abs(x)) * 6);
    return [0.5 + v * 0.7, v * v];
  });
  // a wet drop with a small highlight
  pixels(CELL.drop, (x, y) => {
    const r = Math.hypot(x, y) / 0.86, high = clamp01(1 - Math.hypot(x + 0.28, y + 0.34) / 0.26);
    return [0.5 + 0.3 * (1 - r) + high, clamp01((1 - r) * 8)];
  });
  draw(CELL.chip, () => {
    [[1, '#777'], [0.72, '#c8c8c8']].forEach(([s, color]) => {
      g.fillStyle = color;
      g.beginPath();
      [[-0.75, -0.2], [-0.2, -0.75], [0.6, -0.5], [0.8, 0.25], [0.1, 0.7], [-0.55, 0.45]].forEach(([x, y]) => g.lineTo(x * s, y * s));
      g.fill();
    });
  });
  for (const cell of [CELL.hole, CELL.hole2]) draw(cell, () => {
    disc(0, 0, 0.95, [[0, 0, 0.75], [0.35, 0, 0.45], [1, 0, 0]]); // soot
    // knocked-off surface: pale, with a broken outline
    for (const [size, light, alpha] of [[0.56, 60, 0.9], [0.49, 165, 0.75], [0.36, 80, 0.9]]) {
      g.fillStyle = `rgba(${light},${light},${light},${alpha})`;
      g.beginPath();
      for (let i = 0; i < 17; i++) {
        const a = i / 17 * Math.PI * 2, r = size * (0.68 + rnd() * 0.42);
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.fill();
    }
    g.strokeStyle = 'rgba(8,8,8,.85)';
    for (let i = 0; i < 7; i++) {
      let a = (i + rnd()) / 7 * Math.PI * 2, r = 0.2;
      g.lineWidth = 0.035;
      g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      for (const end = 0.5 + rnd() * 0.42; r < end;) { r += 0.13; a += (rnd() - 0.5) * 0.4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.stroke();
    }
    disc(0, 0, 0.27, [[0, 0, 1], [0.7, 4, 1], [1, 20, 0]]);
  });
  for (const cell of [CELL.splat, CELL.splat2]) draw(cell, () => {
    const blob = (x, y, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); };
    const paint = () => {
      seed = 100 + cell * 31;
      g.beginPath();
      for (let i = 0; i < 13; i++) { const a = rnd() * 6.3, r = rnd() * 0.24; blob(Math.cos(a) * r, Math.sin(a) * r, 0.1 + rnd() * 0.13); }
      g.fill();
      for (let i = 0; i < 24; i++) { // rays that end in a drop, and loose drops further out
        const a = rnd() * 6.3, far = 0.38 + rnd() * 0.5, r = 0.012 + rnd() * 0.045, cx = Math.cos(a), cy = Math.sin(a);
        g.beginPath(); blob(cx * far, cy * far, r);
        if (i % 2) { g.moveTo(cx * 0.2 - cy * r * 1.6, cy * 0.2 + cx * r * 1.6); g.lineTo(cx * far, cy * far); g.lineTo(cx * 0.2 + cy * r * 1.6, cy * 0.2 - cx * r * 1.6); }
        g.fill();
      }
    };
    g.fillStyle = '#6a6a6a'; paint();
    g.save(); g.scale(0.93, 0.93); g.fillStyle = '#b4b4b4'; paint(); g.restore();
    g.globalAlpha = 0.5; g.strokeStyle = '#fff'; g.lineWidth = 0.03;
    g.beginPath(); g.arc(-0.03, -0.03, 0.19, 3.5, 4.6); g.stroke();
    g.globalAlpha = 1;
  });
  draw(CELL.crack, () => {
    disc(0, 0, 0.9, [[0, 0, 0.8], [0.3, 0, 0.42], [1, 0, 0]]);
    const branch = (a, r, w) => {
      let x = Math.cos(a) * r, y = Math.sin(a) * r;
      while (r < 0.93 && w > 0.006) {
        r += 0.07 + rnd() * 0.07; a += (rnd() - 0.5) * 0.34;
        const nx = Math.cos(a) * r, ny = Math.sin(a) * r;
        g.lineWidth = w; g.strokeStyle = 'rgba(150,150,150,.4)';
        g.beginPath(); g.moveTo(x + 0.012, y + 0.012); g.lineTo(nx + 0.012, ny + 0.012); g.stroke();
        g.strokeStyle = 'rgba(5,5,5,.95)';
        g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        if (rnd() < 0.3) branch(a + (rnd() < 0.5 ? 0.5 : -0.5), r, w * 0.6);
        x = nx; y = ny; w *= 0.84;
      }
    };
    g.lineCap = 'round';
    for (let i = 0; i < 11; i++) branch((i + rnd() * 0.8) / 11 * Math.PI * 2, 0.06, 0.045);
  });
  pixels(CELL.glint, (x, y) => {
    const ray = (u, v) => clamp01(1 - Math.abs(u)) ** 3 * clamp01(1 - Math.abs(v) / (0.05 * (1.05 - Math.abs(u))));
    return [1, ray(x, y) + ray(y, x) + clamp01(1 - Math.hypot(x, y) / 0.35) ** 2];
  });
  pixels(CELL.ring, (x, y) => {
    const r = Math.hypot(x, y);
    return [1, Math.exp(-(((r - 0.82) / 0.07) ** 2)) + (r < 0.82 ? r ** 6 * 0.5 : 0)];
  });

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; // only brightness and alpha are used
  t.premultiplyAlpha = true; // no dark fringe where the picture ends
  t.anisotropy = 4;
  return t;
}
let atlas;
const picture = () => (atlas ??= paintAtlas());

const FRAGMENT = `
  uniform sampler2D uMap;
  varying vec2 vUv; varying vec4 vCol; varying vec2 vMix;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    float a = t.a * vCol.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(t.rgb / t.a * vCol.rgb + vec3(5.0, 1.3, 0.2) * vMix.y * t.a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // premultiplied: vMix.x fades between covering what is behind and adding light to it
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vMix.x));
  }`;
const CELL_UV = `vec2 cellUv(float cell, vec2 p) {
    return (vec2(mod(cell, ${GRID}.0), ${GRID - 1}.0 - floor(cell / ${GRID}.0)) + 0.5 + clamp(p, -0.5, 0.5) * 0.985) / ${GRID}.0;
  }`;

// size rows of floats per instance; put() returns where the next row starts
function system(count, parts, vertexShader, uniforms, extra) {
  const stride = parts.length * 4, data = new Float32Array(count * stride);
  const buffer = new THREE.InstancedInterleavedBuffer(data, stride, 1).setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  parts.forEach((name, i) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  geo.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
    uniforms: { uMap: { value: picture() }, uTime: { value: 0 }, ...uniforms }, ...extra,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  let next = 0, first = -1, wrote = 0, until = 0, time = 0;
  return {
    mesh, data, uniforms: material.uniforms,
    get time() { return time; },
    // ends: when the new particle is gone
    slot(ends) {
      const at = next * stride;
      if (first < 0) first = next;
      wrote++;
      next = (next + 1) % count;
      if (ends > until) until = ends;
      return at;
    },
    update(dt) {
      time += dt;
      material.uniforms.uTime.value = time;
      mesh.visible = until > time;
      if (first < 0) return;
      // send only the new rows
      if (wrote >= count) buffer.addUpdateRange(0, data.length);
      else {
        const tail = Math.min(wrote, count - first);
        buffer.addUpdateRange(first * stride, tail * stride);
        if (wrote > tail) buffer.addUpdateRange(0, (wrote - tail) * stride);
      }
      buffer.needsUpdate = true;
      first = -1; wrote = 0;
    },
    clear() {
      data.fill(0);
      first = 0; wrote = count; until = 0;
    },
  };
}

// near: how close to the camera a sprite fades out, so smoke never fills the screen
export function createSprites(count, near) {
  const s = system(count, ['iPos', 'iVel', 'iCol', 'iSize', 'iMove', 'iSpin'], `
    attribute vec4 iPos;  // position, time of birth
    attribute vec4 iVel;  // velocity, seconds to live
    attribute vec4 iCol;  // colour, alpha
    attribute vec4 iSize; // size at birth, at the end, stretch along the motion (seconds of travel; below 0: metres), added light
    attribute vec4 iMove; // picture, gravity, drag, height of the floor
    attribute vec4 iSpin; // angle (lines: above 0 for even brightness), turns, fade-in share, fade-out power
    uniform float uTime, uNear; uniform vec3 uShift;
    varying vec2 vUv; varying vec4 vCol; varying vec2 vMix;
    ${CELL_UV}
    void main() {
      float age = uTime - iPos.w, k = age / max(iVel.w, 0.0001);
      if (age < 0.0 || k >= 1.0) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
      float drag = max(iMove.z, 0.2), slow = exp(-drag * age);
      vec3 pull = vec3(0.0, -iMove.y / drag, 0.0);
      vec3 p = iPos.xyz + pull * age + (iVel.xyz - pull) * (1.0 - slow) / drag + uShift * exp(-6.0 * age);
      vec3 v = pull + (iVel.xyz - pull) * slow;
      float size = mix(iSize.x, iSize.y, 1.0 - (1.0 - k) * (1.0 - k));
      if (p.y < iMove.w) { p.y = iMove.w; v.y = 0.0; }
      vec3 at = (viewMatrix * vec4(p, 1.0)).xyz;
      if (iSize.z != 0.0) {
        float speed = max(length(v), 0.0001), len = iSize.z < 0.0 ? -iSize.z : max(size, iSize.z * speed);
        vec3 axis = mat3(viewMatrix) * (v / speed);
        at += axis * position.x * len;
        at += normalize(cross(axis, at) + vec3(0.0, 0.00001, 0.0)) * position.y * max(size, -at.z * 0.0042); // never thinner than a pixel or two
      } else {
        float a = iSpin.x + iSpin.y * age, c = cos(a), q = sin(a);
        at.xy += mat2(c, q, -q, c) * position.xy * size;
      }
      gl_Position = projectionMatrix * vec4(at, 1.0);
      vUv = cellUv(iMove.x, vec2(position.x * (iSize.z < 0.0 && iSpin.x > 0.0 ? 0.2 : 1.0), position.y));
      float fade = pow(1.0 - k, iSpin.w) * (iSpin.z > 0.0 ? min(1.0, k / iSpin.z) : 1.0) * smoothstep(uNear, uNear * 5.0, -at.z);
      vCol = vec4(iCol.rgb, iCol.a * fade);
      vMix = vec2(iSize.w, 0.0);
    }`, { uNear: { value: near }, uShift: { value: new THREE.Vector3() } }, {});
  const tint = new THREE.Color();
  let shine = 1; // below 1 on pale maps: added light cannot be seen there
  return Object.assign(s, {
    shine(v) { shine = v; },
    // kind: { cell, size: [birth, end], life, alpha, stretch, add, gravity, drag, turn, even, fadeIn, fadeOut, hot }
    put(kind, x, y, z, vx, vy, vz, color, scale = 1, life = 1, floor = -1e4, delay = 0) {
      const span = kind.life * life, d = s.data, born = s.time + delay, i = s.slot(born + span);
      tint.set(color);
      const hot = 1 + ((kind.hot ?? 1) - 1) * shine; // keeps its colour where it cannot glow
      d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = born;
      d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = span;
      d[i + 8] = tint.r * hot; d[i + 9] = tint.g * hot; d[i + 10] = tint.b * hot; d[i + 11] = kind.alpha ?? 1;
      d[i + 12] = kind.size[0] * scale; d[i + 13] = kind.size[1] * scale; d[i + 14] = kind.stretch ?? 0; d[i + 15] = (kind.add ?? 0) * shine;
      d[i + 16] = kind.pair ? kind.cell + (Math.random() < 0.5 ? 1 : 0) : kind.cell;
      d[i + 17] = kind.gravity ?? 0; d[i + 18] = kind.drag ?? 0.2; d[i + 19] = floor;
      d[i + 20] = kind.turn === 0 ? (kind.even ? 1 : 0) : Math.random() * 6.283; d[i + 21] = (Math.random() - 0.5) * 2 * (kind.turn ?? 0);
      d[i + 22] = kind.fadeIn ?? 0; d[i + 23] = kind.fadeOut ?? 1;
      return i;
    },
    // a straight line between two points
    line(kind, x, y, z, tx, ty, tz, color, scale = 1, life = 1) {
      const len = Math.hypot(tx - x, ty - y, tz - z) || 0.001, k = 0.001 / len;
      const i = s.put(kind, (x + tx) / 2, (y + ty) / 2, (z + tz) / 2, (tx - x) * k, (ty - y) * k, (tz - z) * k, color, scale, life);
      s.data[i + 14] = -len;
    },
  });
}

export function createDecals(count) {
  const s = system(count, ['iPos', 'iNorm', 'iSize', 'iCol', 'iClip'], `
    attribute vec4 iPos;  // position, time of birth
    attribute vec4 iNorm; // which way the surface faces, angle
    attribute vec4 iSize; // size, picture, seconds to live, alpha
    attribute vec4 iCol;  // colour, heat of a fresh bullet hole
    attribute vec4 iClip; // how far the surface goes on: left, right, down, up
    uniform float uTime;
    varying vec2 vUv; varying vec4 vCol; varying vec2 vMix;
    ${CELL_UV}
    void main() {
      float age = uTime - iPos.w;
      if (age < 0.0 || age >= iSize.z) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
      vec3 side = abs(iNorm.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
      vec3 up = abs(iNorm.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
      float size = iSize.x * (1.0 - 0.6 * exp(-30.0 * age));
      // 1.42: room for the picture to turn. Cut off where the surface ends
      vec2 p = clamp(position.xy * size * 1.42, iClip.xz, iClip.yw);
      gl_Position = projectionMatrix * viewMatrix * vec4(iPos.xyz + side * p.x + up * p.y + iNorm.xyz * 0.012, 1.0);
      float c = cos(iNorm.w), q = sin(iNorm.w);
      vec2 uv = mat2(c, q, -q, c) * p / size;
      vUv = uv;
      vCol = vec4(iCol.rgb, iSize.w * min(1.0, (iSize.z - age) / 1.5));
      vMix = vec2(iSize.y, iCol.a * exp(-7.0 * age));
    }`, {}, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // the turned picture is cut to its cell per pixel, so neighbours in the texture never show
  s.mesh.material.fragmentShader = `
    uniform sampler2D uMap;
    varying vec2 vUv; varying vec4 vCol; varying vec2 vMix;
    ${CELL_UV}
    void main() {
      if (abs(vUv.x) > 0.5 || abs(vUv.y) > 0.5) discard;
      vec4 t = texture2D(uMap, cellUv(floor(vMix.x + 0.5), vUv));
      float a = t.a * vCol.a;
      if (a < 0.004) discard;
      gl_FragColor = vec4(t.rgb / t.a * vCol.rgb + vec3(6.0, 1.5, 0.2) * vMix.y * smoothstep(0.24, 0.04, length(vUv)), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a);
    }`;
  s.mesh.renderOrder = 1; // under the sprites
  const tint = new THREE.Color();
  return Object.assign(s, {
    // on: a surface from trace() or surfaceAt(), see effects.js
    put(cell, on, size, color, life, alpha = 1, heat = 0, delay = 0) {
      const { x, y, z, nx, ny, nz, box } = on, d = s.data, born = s.time + delay, i = s.slot(born + life);
      tint.set(color);
      const u = Math.abs(nx) > 0.5 ? 2 : 0, v = Math.abs(ny) > 0.5 ? 2 : 1, pu = u ? z : x, pv = v === 2 ? z : y;
      d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = born;
      d[i + 4] = nx; d[i + 5] = ny; d[i + 6] = nz; d[i + 7] = Math.random() * 6.283;
      d[i + 8] = size; d[i + 9] = cell; d[i + 10] = life; d[i + 11] = alpha;
      d[i + 12] = tint.r; d[i + 13] = tint.g; d[i + 14] = tint.b; d[i + 15] = heat;
      d[i + 16] = box.min[u] - pu; d[i + 17] = box.max[u] - pu; d[i + 18] = box.min[v] - pv; d[i + 19] = box.max[v] - pv;
    },
  });
}
