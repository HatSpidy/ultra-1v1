import * as THREE from './three.module.js';

// What the map theme does not say. The opponent's colour is always the one the arena does not use.
// power: light strength. pale: bright background, so effects must darken it instead of adding light.
export const LOOKS = {
  'HELL FOUNDRY': { draw: drawPanels, power: 1, armour: 0xc4dbe6, foe: 0x5cf4ff, mine: 0xffb050 },
  'NEON CITY': { draw: drawPanels, windows: true, power: 1.1, armour: 0xe8d8c8, foe: 0xff8a1f, mine: 0xfff0a0 },
  'ICE TEMPLE': { draw: drawIce, pale: true, power: 0.62, armour: 0x35182a, foe: 0xff0f4a, mine: 0xd84800 },
  'ORBIT': { draw: drawPanels, stars: true, power: 1.2, armour: 0xe4e0c8, foe: 0xffd21f, mine: 0x9dffb0 },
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

// Wall patterns are 2x2 panels: the image covers 8 m and one panel is 4 m.
function drawPanels(g, size) {
  const p = size / 2;
  ['#e8e8e8', '#cfcfcf', '#d6d6d6', '#f4f4f4'].forEach((shade, i) => {
    const x = (i % 2) * p, y = (i >> 1) * p;
    g.fillStyle = '#4a4a4a'; g.fillRect(x, y, p, p);
    g.fillStyle = shade; g.fillRect(x + 5, y + 5, p - 10, p - 10);
    g.fillStyle = 'rgba(0,0,0,.16)';
    g.fillRect(x + p / 2 - 1, y + 5, 3, p - 10);
    g.fillRect(x + 5, y + p / 2 - 1, p - 10, 3);
    g.fillStyle = 'rgba(0,0,0,.5)';
    for (const a of [20, p - 28]) for (const b of [20, p - 28]) g.fillRect(x + a, y + b, 8, 8);
  });
}
function drawIce(g, size) {
  const p = size / 2;
  for (let i = 0; i < 4; i++) {
    const x = (i % 2) * p, y = (i >> 1) * p;
    const grad = g.createLinearGradient(x, y, x + p, y + p);
    grad.addColorStop(0, '#fff'); grad.addColorStop(1, i % 3 ? '#cfe0ea' : '#dde9f0');
    g.fillStyle = grad; g.fillRect(x, y, p, p);
    g.strokeStyle = '#6f97ad'; g.lineWidth = 6; g.strokeRect(x, y, p, p);
    g.strokeStyle = 'rgba(70,120,150,.35)'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y + p * (0.2 + 0.15 * i));
    g.lineTo(x + p * 0.4, y + p * 0.5); g.lineTo(x + p * 0.55, y + p * 0.35); g.lineTo(x + p, y + p * 0.8);
    g.stroke();
  }
}
function drawWindows(g, size) {
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
  const n = size / 8;
  for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
    if (Math.random() < 0.55) continue;
    g.fillStyle = ['#1a7f96', '#8a2a86', '#7a6a35'][Math.floor(Math.random() * 3)];
    g.fillRect(x * n + n * 0.25, y * n + n * 0.3, n * 0.5, n * 0.4);
  }
}
const unit = new THREE.BoxGeometry(1, 1, 1);
// Returns { group, dispose }.
export function buildArena({ boxes, theme }, look, anisotropy) {
  const group = new THREE.Group(), trash = [];
  const own = (x) => { trash.push(x); return x; };
  const map = own(canvasTexture(512, look.draw));
  map.anisotropy = anisotropy;
  const emissiveMap = look.windows ? own(canvasTexture(256, drawWindows)) : null;
  const materials = new Map();
  const material = (color, extra) => {
    const key = color + Object.keys(extra).join();
    if (!materials.has(key)) materials.set(key, own(new THREE.MeshLambertMaterial({ color, map, ...extra })));
    return materials.get(key);
  };
  const strips = [], wallGlow = new THREE.Color(theme.glow).multiplyScalar(0.5).getHex();
  for (const { min, max, color } of boxes) {
    const size = max.map((v, i) => v - min[i]);
    const mid = max.map((v, i) => (v + min[i]) / 2);
    const floor = min[1] < 0, wall = size[1] > 30;
    const geo = own(new THREE.BoxGeometry(...size).translate(...mid));
    const { position: p, normal: n, uv } = geo.attributes;
    for (let i = 0; i < uv.count; i++) {
      const side = Math.abs(n.getX(i)) > 0.5, flat = Math.abs(n.getY(i)) > 0.5;
      uv.setXY(i, (side ? p.getZ(i) : p.getX(i)) / 8, (flat ? p.getZ(i) : p.getY(i)) / 8);
    }
    const plain = material(color, {});
    let skin = plain;
    if (look.windows && !floor && size[1] > 2) {
      const lit = material(color, { emissiveMap, emissive: 0xffffff });
      skin = [lit, lit, plain, plain, lit, lit]; // no windows on roofs
    }
    // the station's outer walls are glass, with the stars behind them
    if (look.stars && wall) skin = material(color, { transparent: true, opacity: 0.4, depthWrite: false });
    const mesh = new THREE.Mesh(geo, skin);
    if (wall) mesh.renderOrder = -1;
    group.add(mesh);

    if (floor) continue;
    const heights = wall ? [0.1, 14, 30] : min[1] > 0 ? [min[1], max[1]] : [max[1]];
    for (const y of heights) {
      const t = wall ? 0.2 : 0.09, c = wall ? wallGlow : theme.glow;
      for (const x of [min[0], max[0]]) strips.push([x, y, mid[2], t, t, size[2] + t, c]);
      for (const z of [min[2], max[2]]) strips.push([mid[0], y, z, size[0] + t, t, t, c]);
    }
  }
  const edges = own(new THREE.InstancedMesh(unit, own(new THREE.MeshBasicMaterial()), strips.length));
  const o = new THREE.Object3D(), color = new THREE.Color();
  strips.forEach(([x, y, z, w, h, d, c], i) => {
    o.position.set(x, y, z); o.scale.set(w, h, d); o.updateMatrix();
    edges.setMatrixAt(i, o.matrix);
    edges.setColorAt(i, color.set(c));
  });
  group.add(edges);

  if (look.stars) {
    const v = new THREE.Vector3(), points = [];
    for (let i = 0; i < 1800; i++) points.push(...v.randomDirection().multiplyScalar(180).toArray());
    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const stars = new THREE.Points(geo, own(new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, fog: false })));
    group.add(stars);
  }
  return { group, dispose: () => trash.forEach((x) => x.dispose()) };
}
