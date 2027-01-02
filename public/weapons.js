import * as THREE from './three.module.js';
import { NOISE, BUMP } from './hands.js';
import { buildKnife, animateKarambit } from './karambit.js';
import { buildButterfly, animateButterfly } from './butterfly.js';
import { buildScythe, animateScythe } from './scythe.js';
import { buildDaggers, animateDaggers } from './daggers.js';
import { handle, strap, HANDLES } from './grips.js';
import { rifle, sniper, hunting, eagle, doubleBarrel } from './guns.js';

// Weapon models. They point to -z with the grip near the origin.
// Every part carries `wear` per vertex: 1 where an edge rubs against hands and holsters. The shaders do the rest.
// Side outlines are drawn as [forward, up] points; [cx, cy, x, y] is a curve through a control point.
function outline(points) {
  const s = new THREE.Shape();
  s.moveTo(...points[0]);
  for (const p of points.slice(1)) p.length === 4 ? s.quadraticCurveTo(...p) : s.lineTo(...p);
  return s;
}
function extrude(shape, options) {
  const g = new THREE.ExtrudeGeometry(shape, options), { normal: n } = g.attributes;
  // the slanted faces are the bevels
  g.setAttribute('wear', new THREE.Float32BufferAttribute(Array.from({ length: n.count }, (_, i) => (Math.abs(n.getZ(i)) > 0.1 && Math.abs(n.getZ(i)) < 0.96 ? 1 : 0)), 1));
  return g;
}
function slab(points, width, bevel = 0.004) {
  const g = extrude(outline(points), {
    depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 14,
  });
  return g.translate(0, 0, bevel - width / 2).rotateY(Math.PI / 2);
}
// a bar with any cross-section [right, up], from one forward distance to another
function beam(section, from, to, bevel) {
  return extrude(outline(section), { depth: to - from - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, bevel - to);
}
// Lathe work along the barrel direction: [forward, radius, wear of the band that ends here], smooth around, crisp along.
function turned(profile, y = 0, x = 0, segments = 32) {
  const pos = [], nor = [], wear = [];
  for (let i = 1; i < profile.length; i++) {
    const [f0, r0] = profile[i - 1], [f1, r1, w = 0] = profile[i], l = Math.hypot(f1 - f0, r1 - r0) || 1, nr = (f1 - f0) / l, nf = -(r1 - r0) / l;
    for (let k = 0; k < segments; k++) {
      const [a, b] = [k, k + 1].map((v) => [Math.cos(v / segments * Math.PI * 2), Math.sin(v / segments * Math.PI * 2)]);
      for (const [q, f, r] of [[a, f0, r0], [b, f1, r1], [b, f0, r0], [a, f0, r0], [a, f1, r1], [b, f1, r1]]) {
        pos.push(x + q[0] * r, y + q[1] * r, -f); nor.push(q[0] * nr, q[1] * nr, -nf); wear.push(w);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('wear', new THREE.Float32BufferAttribute(wear, 1));
  return g;
}
// a round bar along the barrel direction, from one forward distance to another, with broken edges
const bar = (r, from, to, y, x = 0, c = Math.min(0.0016, r * 0.2)) =>
  turned([[from, 0], [from, r - c], [from + c, r, 1], [to - c, r], [to, r - c, 1], [to, 0]], y, x);
const pin = (r, width, f, y) => bar(r, -width / 2, width / 2, 0, 0, r * 0.15).rotateY(-Math.PI / 2).translate(0, y, -f);
const ring = (r, tube, f, y) => new THREE.TorusGeometry(r, tube, 12, 36).rotateY(Math.PI / 2).translate(0, y, -f);

// Joins a group's own meshes into one mesh per material: far fewer draw calls.
function weld(group) {
  const sets = new Map();
  for (const o of [...group.children]) {
    if (!o.isMesh || o.material.map) continue;
    sets.set(o.material, [...(sets.get(o.material) ?? []), o]);
  }
  for (const [material, meshes] of sets) {
    const parts = meshes.map((o) => (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry)), count = parts.reduce((n, g) => n + g.attributes.position.count, 0), geo = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['wear', 1]]) {
      const all = new Float32Array(count * size);
      let at = 0;
      for (const g of parts) { if (g.attributes[name]) all.set(g.attributes[name].array, at); at += g.attributes.position.count * size; }
      geo.setAttribute(name, new THREE.BufferAttribute(all, size));
    }
    for (const o of meshes) { group.remove(o); o.geometry.dispose(); }
    group.add(new THREE.Mesh(geo, material));
  }
}

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return new THREE.CanvasTexture(c);
}
// red: fine brushing along the barrel. green: patches of grime. blue: scratches
function drawSurface(g, S) {
  const rnd = Math.random, wrap = (x, y, r, f) => { for (const i of [-S, 0, S]) for (const j of [-S, 0, S]) if (x + i > -r && x + i < S + r && y + j > -r && y + j < S + r) f(x + i, y + j); };
  g.fillStyle = '#800000'; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${rnd() * 90 | 0},0,0,.6)`; g.fillRect(rnd() * S - 60, rnd() * S, 30 + rnd() * 200, 1); }
  for (let i = 0; i < 260; i++) {
    const r = 6 + rnd() ** 2 * 70, power = rnd() * 0.22;
    wrap(rnd() * S, rnd() * S, r, (x, y) => {
      const d = g.createRadialGradient(x, y, 0, x, y, r);
      d.addColorStop(0, `rgba(0,255,0,${power})`); d.addColorStop(1, 'rgba(0,255,0,0)');
      g.fillStyle = d; g.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
  g.lineCap = 'round';
  for (let i = 0; i < 120; i++) {
    const a = (rnd() - 0.5) * (i % 5 ? 0.7 : 3), l = 8 + rnd() ** 3 * 130, x = rnd() * S, y = rnd() * S;
    g.strokeStyle = `rgba(0,0,${80 + rnd() * 175 | 0},${0.35 + rnd() * 0.6})`; g.lineWidth = 0.5 + rnd() ** 5 * 1;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l / 2, y + Math.sin(a) * l / 2 + rnd() * 4, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
}

// Something for the metal to reflect: a dark room with a few bright panels.
export function studioReflections(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x15151a);
  for (const [x, y, z, w, h, d, power, tint] of [
    [0, 6, 0, 6, 0.1, 3, 14, 0xffffff], [-6, 2, 2, 0.1, 3, 5, 7, 0xffc49a], [6, 1, -2, 0.1, 5, 1, 9, 0xbcd4ff], [0, 1, 7, 5, 1, 0.1, 5, 0xffffff], [-5, 3, -5, 4, 0.5, 4, 14, 0xffffff],
  ]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power) }));
    m.position.set(x, y, z);
    room.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  return texture;
}

// chunks: [name of a three.js shader chunk, code that goes after it]
function patched(material, key, uniforms, head, chunks) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const vary = 'varying vec3 vRest, vAxis; varying float vWear;';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float wear; ${vary}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vAxis = normal; vWear = wear;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${vary}${head}`);
    for (const [name, code] of chunks) s.fragmentShader = s.fragmentShader.replace(`#include <${name}>`, `#include <${name}>\n${code}`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

function makeMaterials(envMap) {
  const surface = { value: canvas(512, 512, drawSurface) };
  surface.value.wrapS = surface.value.wrapT = THREE.RepeatWrapping;
  surface.value.anisotropy = 4;
  const m = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, envMap, ...extra });
  // finish worn through to `bare` on the edges and in scratches, dirt in patches
  const used = (color, metalness, roughness, bare, worn, dirt, brushed = 0.16) => patched(m(color, metalness, roughness, { envMapIntensity: metalness ? 1.35 : 1 }), 'used',
    { surface, bare: { value: new THREE.Color(bare) }, use: { value: new THREE.Vector4(worn, dirt, brushed, metalness ? 1 : 0) } },
    'uniform sampler2D surface; uniform vec3 bare; uniform vec4 use;', [
      ['color_fragment', /* glsl */`
        vec3 ax = abs(vAxis), px = dFdx(vRest) * 4.5, py = dFdy(vRest) * 4.5, at = vRest * 4.5;
        vec4 mark = ax.x > max(ax.y, ax.z) ? textureGrad(surface, at.zy, px.zy, py.zy) : ax.y > ax.z ? textureGrad(surface, at.zx + .37, px.zx, py.zx) : textureGrad(surface, at.xy + .71, px.xy, py.xy);
        float rub = clamp(smoothstep(.3, .95, vWear * (.45 + mark.g * .8) + mark.b * .25) + mark.b * .55, 0., 1.) * use.x;
        float dirty = smoothstep(.25, .85, mark.g) * use.y * (1. - rub);
        diffuseColor.rgb = mix(diffuseColor.rgb, bare, rub) * mix(vec3(1.), vec3(.42, .36, .3), dirty);`],
      ['roughnessmap_fragment', 'roughnessFactor = clamp(roughnessFactor + (mark.r - .62) * use.z + dirty * .3 - rub * .08, .08, 1.);'],
      ['metalnessmap_fragment', 'metalnessFactor = mix(metalnessFactor * (1. - dirty * .45), use.w, rub);'],
    ]);
  // Oiled walnut, or black rubber with the same grain and checkering. grip: [forward, up, half length, half height] of the checkered panel
  const walnut = (grip, color = 0x634128) => patched(m(color, 0, 0.45), 'walnut', { grip: { value: new THREE.Vector4(...grip) } }, NOISE + /* glsl */`
    uniform vec4 grip;
    float panel(vec3 p) { vec2 q = abs(vec2(-p.z - grip.x, p.y - grip.y)) / grip.zw; return (1. - smoothstep(.93, 1., pow(q.x, 3.) + pow(q.y, 3.))) * smoothstep(.45, .75, abs(vAxis.x)); }
    float height(vec3 p) {
      vec2 q = vec2(p.z + p.y * .55, p.z - p.y * .55) * 1150.;
      float check = (1. - pow(abs(sin(q.x)), 8.)) * (1. - pow(abs(sin(q.y)), 8.));
      return check * panel(p) * .00055 * fine(.004) - smoothstep(.66, .8, noise3(p * vec3(1500., 1500., 70.))) * .00012 * fine(.0014);
    }`, [
    ['color_fragment', /* glsl */`
      vec3 p = vRest + vec3(noise3(vRest * vec3(14., 14., 5.)), noise3(vRest * vec3(14., 14., 5.) + 9.), 0.) * .05;
      float rings = noise3(vec3(p.x * 130., p.y * 210., p.z * 5.)), fibre = noise3(vRest * vec3(1100., 1100., 26.)), pore = smoothstep(.66, .8, noise3(vRest * vec3(1500., 1500., 70.)));
      diffuseColor.rgb *= mix(vec3(.34, .27, .22), vec3(1.05, .98, .9), smoothstep(.15, .8, rings)) * (.72 + .5 * fibre) * (1. - .45 * pore);
      float inside = panel(vRest), hand = noise3(vRest * 45.);
      diffuseColor.rgb *= mix(1., .62, inside) * (.82 + .3 * hand);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + .008, smoothstep(.75, 1.05, vWear * (.5 + noise3(vRest * 110.))) * .4);`],
    ['roughnessmap_fragment', 'roughnessFactor = .36 + .3 * pore + .22 * inside + .14 * hand;'],
    ['normal_fragment_maps', BUMP.replace(', DX', '').replace(', DY', '').replace(', D0', '')],
  ]);
  return {
    steel: used(0x909299, 1, 0.3, 0xc9cbd0, 0.8, 0.55),
    blued: used(0x3f424b, 1, 0.3, 0x9a9da3, 0.9, 0.5),
    park: used(0x34373a, 0.85, 0.56, 0x8f9296, 0.95, 0.7), // phosphate finish: matt, and it wears through
    edge: used(0xc4c8ce, 1, 0.24, 0xe0e3e8, 0.22, 0.12, 0.2),
    brass: used(0xc79a4a, 1, 0.32, 0xe0bd78, 0.6, 0.6),
    polymer: used(0x1a1b1d, 0, 0.62, 0x37383a, 0.7, 0.35),
    shell: used(0x6d1512, 0, 0.42, 0x9a4a44, 0.35, 0.4),
    pistolWood: walnut([-0.128, -0.12, 0.052, 0.07]),
    stockWood: walnut([-0.202, -0.055, 0.052, 0.055]),
    huntingWood: walnut([-0.19, -0.1, 0.05, 0.07], 0x6e4526),
    gripBlack: walnut([-0.16, -0.1, 0.085, 0.095], 0x1f232a),
    olive: used(0x3b4130, 0, 0.6, 0x6b6f58, 0.6, 0.4),
    lens: new THREE.MeshStandardMaterial({ color: 0x1a1030, metalness: 1, roughness: 0.08, envMap, envMapIntensity: 1.6 }),
    chamber: new THREE.MeshBasicMaterial({ color: 0x08080a, side: THREE.DoubleSide }),
    bore: new THREE.MeshBasicMaterial({ color: 0x020202 }),
    sight: new THREE.MeshBasicMaterial({ color: 0xff7a22 }),
  };
}

// Engraved lines of text on the left (side -1) or right of a gun. Every word is made up.
function engraving(lines, width, height, side, x, f, y) {
  const map = canvas(512, Math.round(512 * height / width), (g, w, h) => {
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((t, i) => { g.font = `${i ? 500 : 700} ${h / lines.length * (i ? 0.52 : 0.74)}px Georgia, serif`; g.fillText(t, w / 2, (i + 0.5) * h / lines.length, w * 0.96); });
  });
  map.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height).rotateY(side * Math.PI / 2).translate(side * x, y, -f),
    new THREE.MeshBasicMaterial({ map, color: 0x050505, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
}

// Hands are a little larger than life because the guns are. The numbers of every grip were fitted so skin and gun just touch.
export function hold(hand, { at, turn, wrist, curls }) {
  hand.pose(curls);
  hand.bones.wrist.rotation.set(...wrist);
  hand.group.position.set(...at);
  hand.group.rotation.set(...turn);
  hand.group.scale.setScalar(1.35);
  return hand;
}

// Returns the models in the order of WEAPONS. withHands is for the first-person view.
// userData holds what moves, and `grip`: how the right hand holds it.
export function buildWeapons(parent, envMap, withHands) {
  const M = makeMaterials(envMap);
  const build = (muzzle, make) => {
    const g = new THREE.Group(), body = new THREE.Group();
    const add = (geo, mat, to = body) => {
      const o = mat ? new THREE.Mesh(geo, mat) : geo;
      to.add(o);
      return o;
    };
    // a slotted screw head on both sides of the gun
    const screw = (r, x, f, y, turn = 0.6, mat = M.steel) => {
      for (const s of [-1, 1]) {
        add(turned([[0, 0], [0, r], [0.0012, r], [0.002, r * 0.8, 1], [0.002, 0]], 0, 0, 20).rotateY(-s * Math.PI / 2).translate(s * x, y, -f), mat);
        add(new THREE.BoxGeometry(0.0008, r * 0.28, r * 1.7).rotateX(turn * s).translate(s * (x + 0.002), y, -f), M.bore);
      }
    };
    g.userData.body = body;
    g.userData.muzzle = new THREE.Object3D();
    g.userData.muzzle.position.set(...muzzle);
    body.add(g.userData.muzzle);
    g.add(body);
    make(add, g.userData, screw);
    const groups = [];
    body.traverse((o) => o.isGroup && groups.push(o));
    groups.forEach(weld);
    parent.add(g);
    return g;
  };

  const revolver = build([0, 0.085, -0.57], (add, parts, screw) => {
    add(turned([[0.14, 0], [0.14, 0.026], [0.53, 0.0255], [0.534, 0.0285, 0.6], [0.556, 0.0285], [0.561, 0.0255, 1], [0.561, 0.0175], [0.557, 0.0155, 1]], 0.085), M.blued);
    add(bar(0.0155, 0.55, 0.5572, 0.085), M.bore);
    add(slab([[0.14, 0.03], [0.47, 0.03], [0.53, 0.032, 0.535, 0.07], [0.14, 0.07]], 0.034), M.blued);
    add(turned([[0.17, 0], [0.17, 0.0085], [0.4, 0.0085], [0.402, 0.0105], [0.43, 0.0105, 0.7], [0.434, 0.008, 1], [0.434, 0]], 0.03, 0, 20), M.steel); // ejector rod
    add(slab([[0.1, 0.105], [0.55, 0.105], [0.55, 0.121], [0.1, 0.121]], 0.02, 0.002), M.blued);
    for (let f = 0.2; f < 0.46; f += 0.07) add(slab([[f, 0.106], [f + 0.04, 0.106], [f + 0.04, 0.117], [f, 0.117]], 0.0215, 0), M.bore);
    for (let f = 0.11; f < 0.44; f += 0.008) add(slab([[f, 0.12], [f + 0.004, 0.12], [f + 0.004, 0.1222], [f, 0.1222]], 0.013, 0), M.blued); // the rib is serrated against glare
    add(slab([[0.45, 0.12], [0.54, 0.12], [0.54, 0.15], [0.525, 0.15]], 0.009, 0.001), M.blued);
    add(slab([[0.505, 0.138], [0.523, 0.148], [0.519, 0.151], [0.5, 0.14]], 0.01, 0), M.sight);
    add(slab([[0.165, 0.121], [0.165, -0.005], [0.12, -0.03], [-0.03, -0.04], [-0.085, -0.03], [-0.105, 0.03], [-0.1, 0.075], [-0.085, 0.115, -0.05, 0.121]], 0.052, 0.007), M.blued);
    add(slab([[-0.075, 0.12], [-0.045, 0.12], [-0.045, 0.137], [-0.066, 0.137], [-0.075, 0.13]], 0.03, 0.002), M.blued);
    add(slab([[-0.076, 0.128], [-0.0745, 0.128], [-0.0745, 0.138], [-0.076, 0.138]], 0.005, 0), M.bore); // rear notch
    // side plate, its screws, and the cylinder latch where the thumb reaches it
    add(slab([[0.02, -0.022], [-0.07, -0.022], [-0.086, 0.03], [-0.07, 0.07], [-0.012, 0.07], [0.0, 0.02]], 0.0545, 0.0015), M.blued);
    screw(0.0052, 0.0268, -0.01, -0.012); screw(0.0052, 0.0268, -0.066, 0.056, 1.9); screw(0.0058, 0.0262, 0.143, 0.008, -0.4);
    add(slab([[-0.03, 0.035], [-0.052, 0.035], [-0.058, 0.05], [-0.03, 0.052]], 0.062, 0.003), M.steel);
    add(engraving(['CERBERUS .44', 'HELL FOUNDRY ARSENAL'], 0.105, 0.022, -1, 0.0173, 0.33, 0.05));
    add(engraving(['No. 00417'], 0.05, 0.012, -1, 0.0274, -0.035, 0.0));
    add(engraving(['JUDGE NOT'], 0.09, 0.016, 1, 0.0173, 0.33, 0.05));

    add(bar(0.055, -0.03, -0.004, 0.055), M.blued); // shield behind the cartridges
    const drum = new THREE.Group();
    const fluted = new THREE.Shape(Array.from({ length: 96 }, (_, i) => {
      const a = (i / 96) * Math.PI * 2, r = 0.059 - 0.013 * Math.max(0, Math.cos(a * 6)) ** 1.5;
      return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
    }));
    add(extrude(fluted, { depth: 0.075, bevelSize: 0.003, bevelThickness: 0.003, bevelOffset: -0.003, bevelSegments: 2 }).translate(0, 0, -0.127), M.steel, drum);
    add(turned([[0.005, 0], [0.005, 0.0575], [0.0065, 0.059, 1], [0.018, 0.059], [0.0195, 0.0578, 1], [0.021, 0.0578], [0.0225, 0.059, 1], [0.054, 0.059], [0.054, 0]], 0, 0, 48), M.steel, drum);
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2, n = a + 0.42;
      add(bar(0.0125, 0.12, 0.1315, Math.sin(a) * 0.037, Math.cos(a) * 0.037), M.bore, drum);
      add(turned([[0.119, 0], [0.128, 0.004, 1], [0.1312, 0.0085, 0.5], [0.1317, 0.0085], [0.1317, 0]], Math.sin(a) * 0.037, Math.cos(a) * 0.037, 14), M.brass, drum); // bullet noses
      add(turned([[-0.0025, 0], [-0.0025, 0.0045], [-0.0018, 0.005], [-0.0025, 0.006], [-0.0025, 0.0125], [-0.001, 0.0138, 1], [0.006, 0.0138]], Math.sin(a) * 0.037, Math.cos(a) * 0.037, 18), M.brass, drum);
      add(new THREE.BoxGeometry(0.006, 0.0015, 0.011).translate(0, 0.0588, -0.036).rotateZ(n), M.bore, drum); // locking notches
    }
    drum.position.y = 0.055;
    parts.drum = add(drum);

    const hammer = new THREE.Group();
    add(slab([[-0.012, -0.03], [0.012, -0.03], [0.012, 0.035], [-0.012, 0.055], [-0.045, 0.06], [-0.045, 0.048], [-0.018, 0.04]], 0.016, 0.002), M.steel, hammer);
    for (let i = 0; i < 5; i++) add(slab([[-0.02 - i * 0.005, 0.054 + i * 0.0011], [-0.0225 - i * 0.005, 0.0545 + i * 0.0011], [-0.0225 - i * 0.005, 0.0595 + i * 0.0006], [-0.02 - i * 0.005, 0.0588 + i * 0.0006]], 0.0165, 0), M.steel, hammer); // spur grooves
    hammer.position.set(0, 0.08, 0.095);
    parts.hammer = add(hammer);

    add(strap([[0.1, -0.034], [0.09, -0.066], [0.062, -0.089], [0.022, -0.087], [-0.012, -0.07], [-0.03, -0.04]], 0.013), M.blued);
    const trigger = new THREE.Group();
    add(slab([[0.05, -0.03], [0.06, -0.06, 0.066, -0.08], [0.056, -0.08], [0.045, -0.06, 0.036, -0.03]], 0.012, 0.002).translate(0, 0.03, 0.043), M.steel, trigger);
    trigger.position.set(0, -0.03, -0.043);
    parts.trigger = add(trigger);
    // steel frame with walnut panels let into both sides
    add(handle(HANDLES.revolver), M.blued);
    add(handle(HANDLES.revolver, [1.12, -0.012, -0.204, 0.0032]), M.pistolWood);
    add(slab([[-0.066, 0.05], [-0.088, 0.03], [-0.097, -0.004], [-0.108, 0.002], [-0.104, 0.03], [-0.09, 0.075]], 0.022, 0.005), M.blued); // the hump the web of the hand sits under
    screw(0.0045, 0.0265, -0.108, -0.135, 0.2, M.brass);
    if (withHands) {
      parts.grip = {
        at: [0.044, -0.066, 0.1], turn: [-0.284, -0.141, 0.255], wrist: [0.3, 0.2, -0.05],
        curls: { thumb: [0.823, 1.054, 1.063], index: [0.306, 0.049, 0.05], middle: [0.867, 0.711, 0.778], ring: [0.846, 0.601, 0.689], pinky: [0.774, 0.351, 0.63] },
      };
      parts.support = { // the left hand closes over the right one
        cup: true, elbow: [-0.06, -0.56, -0.36], at: [-0.046, -0.085, 0.049], turn: [-0.699, -0.141, 0.155], wrist: [0, 0, 0],
        curls: { thumb: [-0.106, 0.611, 1.047], index: [0.426, 0.784, 0.053], middle: [0.973, 0.617, 0.05], ring: [0.944, 0.545, 0.261], pinky: [0.756, 0.595, 0.301] },
      };
    }
  });

  const shell = (y) => { // a standing shell: ribbed hull, brass head with a rim
    const up = (g) => g.rotateX(Math.PI / 2).translate(0, y, 0);
    const hull = [[0.015, 0.0134]];
    for (let f = 0.02; f < 0.07; f += 0.0065) hull.push([f, 0.0134], [f + 0.001, 0.0128], [f + 0.0022, 0.0128], [f + 0.0032, 0.0134]);
    return [[up(turned([...hull, [0.079, 0.0134], [0.081, 0.011, 1], [0.078, 0.004], [0.0785, 0]], 0, 0, 20)), M.shell],
      [up(turned([[0, 0], [0, 0.004], [0.0008, 0.0045], [0, 0.005], [0, 0.0145], [0.001, 0.0152, 1], [0.0025, 0.0152], [0.0035, 0.014, 1], [0.018, 0.014], [0.019, 0.0134, 1]], 0, 0, 20)), M.brass]];
  };
  const shotgun = build([0, 0.095, -0.82], (add, parts, screw) => {
    add(turned([[0.1, 0], [0.1, 0.029], [0.16, 0.029], [0.166, 0.0255, 0.8], [0.79, 0.0245], [0.8, 0.0245], [0.8025, 0.023, 1], [0.8025, 0.0195], [0.8, 0.0185, 1]], 0.095), M.park);
    add(bar(0.0186, 0.78, 0.8005, 0.095), M.bore);
    add(bar(0.022, 0.1, 0.7, 0.04), M.park);
    const cap = [[0.685, 0], [0.685, 0.0235]];
    for (let f = 0.69; f < 0.71; f += 0.004) cap.push([f, 0.0252, 0.8], [f + 0.0015, 0.0252, 0.8], [f + 0.003, 0.0236]);
    add(turned([...cap, [0.716, 0.02, 1], [0.716, 0]], 0.04), M.park);
    add(slab([[0.62, 0.022], [0.632, 0.016], [0.645, 0.022], [0.645, 0.116], [0.632, 0.122], [0.62, 0.116]], 0.018, 0.004), M.park);
    add(slab([[0.622, 0.055], [0.643, 0.055], [0.643, 0.08], [0.622, 0.08]], 0.048, 0.005), M.park);
    screw(0.005, 0.0236, 0.632, 0.0675, 1.1);
    add(slab([[0.765, 0.117], [0.795, 0.117], [0.79, 0.123], [0.77, 0.123]], 0.012, 0.0015), M.park);
    add(turned([[0, 0], [0, 0.0035], [0.003, 0.0035], [0.0035, 0.006], [0.008, 0.0072], [0.012, 0.005], [0.0135, 0]], 0, 0, 16).rotateX(Math.PI / 2).translate(0, 0.121, -0.78), M.brass);
    // receiver, with the ejection port and its bolt on the right
    add(slab([[0.14, 0.12], [0.14, 0.012], [-0.09, 0.0], [-0.17, 0.02], [-0.17, 0.1], [-0.12, 0.128], [0.1, 0.128]], 0.062, 0.008), M.park);
    for (let f = -0.1; f < 0.1; f += 0.01) add(slab([[f, 0.127], [f + 0.005, 0.127], [f + 0.005, 0.1295], [f, 0.1295]], 0.02, 0), M.park);
    add(slab([[-0.02, 0.06], [0.1, 0.06], [0.1, 0.098], [-0.02, 0.098]], 0.006, 0).translate(0.0286, 0, 0), M.bore);
    const bolt = new THREE.Group();
    add(slab([[-0.018, 0.063], [0.098, 0.063], [0.098, 0.095], [-0.018, 0.095]], 0.006, 0.001).translate(0.0291, 0, 0), M.steel, bolt);
    add(slab([[0.08, 0.075], [0.096, 0.075], [0.096, 0.083], [0.08, 0.083]], 0.0075, 0.001).translate(0.0291, 0, 0), M.blued, bolt); // extractor
    parts.bolt = add(bolt);
    add(slab([[0.11, 0.004], [0.11, 0.016], [-0.02, 0.012], [-0.02, -0.002]], 0.036, 0.003), M.steel); // loading gate
    for (const f of [-0.12, 0.118]) screw(0.0058, 0.0305, f, 0.028, f * 9);
    screw(0.0045, 0.0305, -0.045, 0.02, 0.9);
    add(engraving(['PALE RIDER 12', '12 GA  2\u00be IN.  SMOOTHBORE'], 0.13, 0.027, -1, 0.0314, -0.03, 0.095));
    add(engraving(['No. 00086'], 0.05, 0.011, 1, 0.0314, -0.09, 0.045));

    // walnut pump with turned grooves on twin steel bars
    const pump = new THREE.Group(), grooves = [[0.318, 0], [0.318, 0.034], [0.325, 0.039, 0.6]];
    for (let f = 0.342; f < 0.515; f += 0.0155) grooves.push([f, 0.0402], [f + 0.0025, 0.0368, 0.4], [f + 0.0055, 0.0368], [f + 0.008, 0.0402, 0.4]);
    grooves.push([0.533, 0.039], [0.541, 0.033, 0.6], [0.541, 0]);
    add(turned(grooves, 0.042, 0, 40), M.stockWood, pump);
    add(bar(0.031, 0.31, 0.319, 0.042), M.park, pump);
    add(slab([[0.14, 0.036], [0.33, 0.036], [0.33, 0.046], [0.14, 0.046]], 0.052, 0.001), M.steel, pump);
    parts.pump = add(pump);

    // spare shells on the left, where the player can see them
    add(slab([[-0.066, 0.016], [0.076, 0.016], [0.076, 0.056], [-0.066, 0.056]], 0.007, 0.002).translate(-0.0335, 0, 0), M.park);
    for (let i = 0; i < 4; i++) {
      const z = 0.046 - i * 0.0345;
      add(ring(0.0146, 0.0022, 0, 0).rotateZ(Math.PI / 2).translate(-0.0505, 0.036, z), M.polymer);
      for (const [geo, mat] of shell(0.002)) add(geo.translate(-0.0505, 0, z), mat);
    }
    if (withHands) { // the spent shell that flies out
      parts.spent = new THREE.Group();
      for (const [geo, mat] of shell(-0.04)) parts.spent.add(new THREE.Mesh(geo, mat));
    }
    add(strap([[0.004, 0.006], [-0.004, -0.03], [-0.03, -0.055], [-0.07, -0.055], [-0.1, -0.035], [-0.115, 0.004]], 0.014), M.park);
    const trigger = new THREE.Group();
    add(slab([[-0.05, 0.005], [-0.035, -0.025, -0.03, -0.045], [-0.04, -0.045], [-0.055, -0.02, -0.065, 0.005]], 0.012, 0.002).translate(0, 0, -0.057), M.steel, trigger);
    trigger.position.z = 0.057;
    parts.trigger = add(trigger);
    add(pin(0.0055, 0.034, -0.1, -0.006), M.steel); // safety button
    // cut down to a bare pistol grip
    add(handle(HANDLES.shotgun), M.stockWood);
    add(slab([[-0.17, -0.133], [-0.212, -0.142], [-0.253, -0.13], [-0.255, -0.137], [-0.212, -0.151], [-0.167, -0.141]], 0.036, 0.003), M.park); // grip cap
    add(slab([[-0.14, 0.104], [-0.196, 0.106, -0.219, 0.062], [-0.212, 0.052], [-0.19, 0.092, -0.14, 0.094]], 0.016, 0.002), M.park); // tang over the wrist
    if (withHands) {
      parts.grip = {
        at: [0.046, -0.044, 0.196], turn: [-0.189, -0.099, 0.212], wrist: [0.4, 0.25, -0.05],
        curls: { thumb: [0.994, 1.062, 1.071], index: [0.27, 0.043, 0.048], middle: [0.954, 0.713, 0.625], ring: [0.935, 0.647, 0.475], pinky: [0.873, 0.477, 0.455] },
      };
      parts.support = { // the left hand under the pump, elbow out to the left. Relative to the pump
        on: pump, at: [-0.014, -0.014, -0.388], turn: [-0.023, -0.664, 1.533], wrist: [-0.125, 0.547, 0.035],
        curls: { thumb: [0.974, -0.104, -0.101], index: [0.11, 0.11, 0.11], middle: [0.31, 0.419, 0.463], ring: [0.579, 0.522, 0.493], pinky: [0.743, 0.479, 0.476] },
      };
    }
  });

  const knife = (make, animate, y) => {
    const g = build([0, 0, -0.2], (add, parts) => { parts.knife = add(make({ slab, extrude, outline, turned, pin, weld, M })); });
    g.userData.knife.position.y = y; // the grip where the opponent's fist is
    if (withHands) g.userData.anim = animate(g, g.userData.knife, envMap);
    return g;
  };
  const tools = { handle, strap, HANDLES, slab, beam, turned, bar, pin, engraving, shell, M };
  return [
    revolver, shotgun, knife(buildKnife, animateKarambit, -0.015),
    build([0, 0.07, -0.69], (...a) => rifle(...a, tools)),
    build([0, 0.088, -0.49], (...a) => eagle(...a, tools)),
    build([0, 0.084, -0.68], (...a) => doubleBarrel(...a, tools, withHands)),
    knife(buildButterfly, animateButterfly, 0),
    build([0, 0.072, -0.88], (...a) => sniper(...a, tools)),
    knife(buildScythe, animateScythe, 0),
    knife(buildDaggers, animateDaggers, 0),
    build([0, 0.072, -0.82], (...a) => hunting(...a, tools)),
  ];
}
