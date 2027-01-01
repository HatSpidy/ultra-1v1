import * as THREE from './three.module.js';
import { createHand } from './hands.js';
import { strip, animateKnife, SPIN } from './karambit.js';
import { sfx } from './sfx.js';

// ---------- model ----------
// In metres, like the hands. The right hand holds the shaft at the origin. The shaft runs up y, the blade leaves its top towards -z.
const quad = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * t * (1 - t) * b + t * t * c;
const back = (t) => [quad(0.585, 0.715, 0.43, t), quad(-0.012, 0.3, 0.53, t)];
const edge = (t) => [quad(0.515, 0.6, 0.43, t), quad(0.0, 0.25, 0.53, t)];
const between = (k) => (t) => { const s = back(t), e = edge(t); return [s[0] + (e[0] - s[0]) * k, s[1] + (e[1] - s[1]) * k]; };
const WOOD = 0.0135, LEFT = -0.2; // radius of the shaft, and where the left hand holds it

// tools: the outline helpers and shared materials of weapons.js
export function buildScythe({ slab, turned, pin, weld, M }) {
  const scythe = new THREE.Group(), add = (geo, mat) => scythe.add(new THREE.Mesh(geo, mat)), up = (profile) => turned(profile, 0, 0, 20).rotateX(Math.PI / 2);
  const T = 0.0034, grind = between(0.6);
  add(strip(back, grind, T, T), M.blued);
  add(strip(grind, edge, T, 0.0001), M.edge);
  add(strip(back, back, T, -T), M.steel);
  add(strip(between(0.06), between(0.16), T + 0.0016, T + 0.0016), M.steel); // the rib that stiffens it
  // shaft: dark wood with leather where the hands go, steel at both ends
  add(up([[-0.43, 0.0125], [0.1, WOOD - 0.0006], [0.5, 0.0122]]), M.stockWood);
  for (const [from, to] of [[LEFT - 0.07, LEFT + 0.07], [-0.07, 0.075]]) {
    const wrap = [[from, 0.0125]];
    for (let y = from; y < to - 0.001; y += 0.0095) wrap.push([y + 0.001, WOOD, 0.4], [y + 0.0082, WOOD, 0.4], [y + 0.0095, WOOD - 0.0012]);
    add(up([...wrap, [to, 0.0125]]), M.polymer);
  }
  add(up([[-0.475, 0], [-0.465, 0.006, 1], [-0.44, 0.0145, 1], [-0.432, 0.0158, 1], [-0.41, 0.0158], [-0.408, 0.0135, 1]]), M.steel);
  add(up([[0.43, 0.0125], [0.433, 0.0165, 1], [0.45, 0.0165], [0.453, 0.0148, 1], [0.49, 0.0155], [0.5, 0.019, 1], [0.6, 0.019], [0.608, 0.015, 1], [0.625, 0.0085, 1], [0.64, 0.0]]), M.steel);
  for (const y of [0.25, 0.262, 0.274]) add(up([[y - 0.003, 0.0125], [y - 0.002, 0.0142, 1], [y + 0.002, 0.0142], [y + 0.003, 0.0125, 1]]), M.brass);
  // the tang of the blade, and a spike behind it
  add(slab([[0.05, 0.505], [0.075, 0.535], [0.07, 0.625], [0.02, 0.61], [-0.022, 0.6], [-0.022, 0.51]], 0.016, 0.003), M.blued);
  add(slab([[-0.016, 0.592], [-0.06, 0.585, -0.115, 0.545], [-0.06, 0.55, -0.016, 0.522]], 0.011, 0.0035), M.blued);
  for (const [f, y] of [[0.04, 0.57], [0.0, 0.535], [0.0, 0.58]]) add(pin(0.0052, 0.0405 - f * 0.55, f, y), M.brass);
  weld(scythe);
  return scythe;
}

// ---------- grips ----------
// In the space of the right hand (fingers to -z, palm to -x, thumb to +y): where the shaft passes and which way.
const THROUGH = new THREE.Vector3(-0.031, 0, -0.0235), ALONG = new THREE.Vector3(0, 1, -0.35).normalize();
const FIST = { thumb: [0.5, 0.35, 0.35], index: [0.45, 0.75, 0.9], middle: [0.84, 0.74, 1.05], ring: [0.9, 0.66, 1.1], pinky: [0.82, 0.58, 0.9] };
const FLAT = { thumb: [-0.3, -0.2, -0.2], index: [0.04, 0.05, 0.1], middle: [0.03, 0.06, 0.1], ring: [0.05, 0.08, 0.12], pinky: [0.1, 0.1, 0.14] };
const THUMB_OUT = new THREE.Euler(-0.3, 0, -0.4);
// Elbows, and where the left hand goes when it lets go, seen from the weapon's place in the view.
const ELBOW = [new THREE.Vector3(0.3, -0.75, 0.85), new THREE.Vector3(-0.8, -0.75, 0.75)], ASIDE = new THREE.Vector3(-0.75, -0.75, 0.1);
const LEVEL = new THREE.Vector3(1, -0.4, 0.25); // the right forearm while the scythe turns on the open hand

// ---------- animation ----------
// A pose is the place and rotation of the scythe, then: whole turns on the right hand, how far that hand is open,
// how far the left hand has let go, and how level the right forearm lies.
const OPEN = 8, OFF = 9, FLATTEN = 10;
const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), basis = new THREE.Matrix4(), quat = new THREE.Quaternion();
// shaft: towards the blade's end, blade: where the blade points. x right, y up, -z away
function at(position, shaft, blade, ...rest) {
  vy.set(...shaft).normalize();
  vz.set(...blade).negate();
  vz.addScaledVector(vy, -vz.dot(vy)).normalize();
  quat.setFromRotationMatrix(basis.makeBasis(vx.crossVectors(vy, vz), vy, vz));
  return [...position, ...quat.toArray(), ...(rest.length ? rest : [0, 0, 0, 0])];
}
const REST = at([0, 0, 0], [0.78, 0.42, -0.46], [-0.6, 0.55, -0.5]);
const turning = (x, y, z, lean = 0) => at([x + 0.06, y - 0.08, z + 0.04], [-0.5 + lean, 0.85, -0.1], [-0.85, -0.5 + lean, -0.1]);

const CLIPS = {
  rest: REST, edge,
  drawFrom: Object.assign(turning(0.25, -0.75, -0.1), { [SPIN]: -1.25, [OPEN]: 1, [OFF]: 1, [FLATTEN]: 1 }),
  draw: {
    keys: [[0.26, turning(0.06, 0.0, -0.3)], [0.46, turning(0.02, 0.06, -0.32, 0.2)], [0.64, at([0.0, 0.0, -0.06], [0.3, 0.85, -0.4], [-0.95, 0.1, -0.35])], [0.78, at([0.01, -0.02, 0.01], [0.55, 0.6, -0.55], [-0.85, 0.25, -0.45])], [0.95, REST]],
    spin: [[0.46, 0]], open: [[0.38, 1], [0.5, 0]], off: [[0.48, 1], [0.72, 0]], flatten: [[0.4, 1], [0.7, 0]],
  },
  fidget: {
    keys: [[0.35, at([-0.04, 0.05, 0], [0.35, 0.8, -0.45], [-0.85, 0.1, -0.5])], [0.75, at([0.02, 0.03, 0.02], [0.72, 0.5, -0.45], [-0.7, 0.6, -0.4])], [1.2, REST]],
    spin: [], open: [], off: [], flatten: [],
  },
  inspect: {
    keys: [
      [0.4, turning(-0.02, 0.06, -0.28)],
      [0.9, turning(-0.06, 0.1, -0.36, 0.15)],
      [1.4, turning(-0.02, 0.08, -0.34, -0.1)],
      [1.72, turning(0, 0.05, -0.25)],
      [2.05, at([0.02, -0.02, -0.06], [-0.3, 0.9, -0.3], [-0.9, -0.35, -0.3])],
      [2.5, at([-0.02, -0.06, 0.02], [-0.5, 0.82, -0.25], [-0.75, -0.55, 0.15])], // the flat of the blade
      [2.9, at([0.0, -0.05, 0.02], [-0.35, 0.88, -0.35], [-0.9, -0.3, -0.4])],
      [3.2, turning(0, 0.05, -0.24)],
      [3.6, turning(-0.05, 0.1, -0.34, 0.1)],
      [3.95, turning(-0.01, 0.06, -0.24, 0.15)],
      [4.25, at([0.01, -0.025, 0.01], [0.52, 0.66, -0.52], [-0.88, 0.22, -0.45])],
      [4.5, REST],
    ],
    spin: [[0.42, 0], [0.56, 0.12], [1.46, 1.88], [1.6, 2], [3.2, 2], [3.34, 1.9], [3.8, 1.1], [3.92, 1]],
    open: [[0.28, 0], [0.46, 1], [1.54, 1], [1.68, 0], [3.04, 0], [3.22, 1], [3.86, 1], [4, 0]],
    off: [[0.08, 0], [0.36, 1], [1.66, 1], [1.98, 0], [2.82, 0], [3.08, 1], [3.94, 1], [4.24, 0]],
    flatten: [[0.05, 0], [0.4, 1], [1.66, 1], [2, 0], [2.85, 0], [3.16, 1], [3.9, 1], [4.24, 0]],
  },
  // wide falling sweeps around the body, the edge leading: in from the right, and back from the left
  chain: [
    { cut: [0.14, 0.37], keys: [
      [0.13, at([0.16, 0.14, 0.06], [0.84, 0.52, -0.1], [-0.15, 0.1, -1])],
      [0.2, at([0.1, 0.1, -0.06], [0.66, 0.5, -0.56], [-0.66, -0.15, -0.74])],
      [0.27, at([-0.06, 0.03, -0.12], [0.02, 0.24, -0.97], [-0.9, -0.5, -0.1])],
      [0.34, at([-0.2, -0.02, -0.06], [-0.74, 0.02, -0.66], [-0.55, -0.55, 0.6])],
      [0.45, at([-0.25, -0.03, 0.03], [-0.92, 0.14, -0.36], [-0.25, -0.5, 0.8])],
      [0.64, at([-0.12, 0.03, 0.03], [-0.25, 0.8, -0.55], [-0.95, -0.2, 0.1])],
      [0.8, at([-0.02, 0.01, 0.01], [0.5, 0.66, -0.55], [-0.85, 0.35, -0.4])],
      [1.0, REST],
    ] },
    { cut: [0.14, 0.37], keys: [
      [0.13, at([-0.18, 0.1, 0.05], [-0.74, 0.62, -0.25], [0.2, 0.15, -0.95])],
      [0.2, at([-0.12, 0.08, -0.06], [-0.55, 0.52, -0.65], [0.75, -0.1, -0.65])],
      [0.27, at([0.02, 0.04, -0.11], [0.08, 0.26, -0.96], [0.9, -0.5, -0.05])],
      [0.34, at([0.14, 0.0, -0.05], [0.72, 0.08, -0.69], [0.6, -0.55, 0.55])],
      [0.45, at([0.18, -0.01, 0.03], [0.9, 0.12, -0.4], [0.3, -0.45, 0.8])],
      [0.6, at([0.1, 0.02, 0.03], [0.88, 0.34, -0.32], [-0.05, 0.6, 0.8])],
      [0.76, at([0.03, 0.01, 0.01], [0.82, 0.4, -0.42], [-0.5, 0.75, -0.1])],
      [1.0, REST],
    ] },
  ],
  stab: { cut: [0.15, 0.33], keys: [ // over the head and down, then the blade is dragged home
    [0.14, at([0.02, 0.16, 0.1], [0.42, 0.9, 0.05], [-0.45, 0.2, -0.87])],
    [0.21, at([-0.03, 0.15, -0.05], [0.24, 0.84, -0.48], [-0.55, -0.35, -0.75])],
    [0.28, at([-0.07, 0.06, -0.13], [0.1, 0.34, -0.93], [-0.5, -0.82, -0.25])],
    [0.34, at([-0.09, -0.01, -0.08], [0.12, 0.05, -0.99], [-0.5, -0.86, 0.05])],
    [0.5, at([-0.05, 0.0, 0.06], [0.34, 0.16, -0.92], [-0.62, -0.75, -0.1])],
    [0.74, at([0.01, 0.01, 0.02], [0.64, 0.36, -0.66], [-0.8, 0.05, -0.55])],
    [1.0, REST],
  ] },
};

// Puts both hands on the scythe and animates all three. group: the weapon's own group, holding the scythe.
export function animateScythe(group, scythe, envMap) {
  const right = createHand(1, envMap), left = createHand(-1, envMap);
  group.scale.setScalar(1.45);
  group.add(right.group, left.group);
  const back = new THREE.Vector3(), elbow = new THREE.Vector3(), point = new THREE.Vector3(), turn = new THREE.Quaternion(), out = new THREE.Quaternion(), shaft = new THREE.Vector3(0, 1, 0);
  const wide = new THREE.Quaternion().setFromEuler(THUMB_OUT), still = new THREE.Quaternion(), curls = { thumb: [0, 0, 0], index: [0, 0, 0], middle: [0, 0, 0], ring: [0, 0, 0], pinky: [0, 0, 0] };
  // a hand's own axes: along the shaft, and as far as possible towards the forearm
  const inHand = new THREE.Matrix4(), world = new THREE.Matrix4();
  const frame = (m, y, z) => { vz.copy(z).addScaledVector(y, -z.dot(y)).normalize(); return m.makeBasis(vx.crossVectors(y, vz), y, vz); };
  frame(inHand, ALONG, new THREE.Vector3(0, 0, 1)).transpose();
  return Object.assign(animateKnife(group, scythe, right, CLIPS, { place, sound, ready }), { left, leftCurls: Object.values(FIST) });

  // Whatever it was doing when a clip cuts in: the turn is completed first, then both hands close.
  function ready(source, live) {
    const { spin = [], open = [], off = [], flatten = [] } = source;
    if (source === CLIPS.draw) return { ...source, tracks: [spin, open, off, flatten] };
    const home = 0.07 + 0.2 * Math.abs(live[SPIN]), from = (keys, by) => [[by, 0], ...keys.filter(([t]) => t > by)];
    return { ...source, tracks: [from(spin, home), from(open, home + 0.06), from(off, home + 0.08), from(flatten, home + 0.08)] };
  }
  function sound(before, live, speed) {
    if (Math.floor(before[SPIN] * 2) !== Math.floor(live[SPIN] * 2) && Math.abs(speed[SPIN]) > 0.8) sfx.play('twirl');
  }
  function bend(hand, open) {
    for (const f in curls) for (let i = 0; i < 3; i++) curls[f][i] = THREE.MathUtils.lerp(FIST[f][i], FLAT[f][i], open);
    hand.pose(curls);
    hand.bones.thumb1.quaternion.premultiply(turn.slerpQuaternions(still, wide, open));
  }
  // Closes a hand around the shaft at a height, turned so that the wrist stays straight.
  function grasp(hand, side, height) {
    hand.group.quaternion.setFromRotationMatrix(frame(world, shaft, back).multiply(inHand));
    point.copy(THROUGH);
    point.x *= side;
    hand.group.position.set(0, height, 0).sub(point.applyQuaternion(hand.group.quaternion));
  }
  function place(live) {
    group.position.fromArray(live);
    group.quaternion.fromArray(live, 3);
    out.copy(group.quaternion).invert();
    back.copy(ELBOW[0]).sub(group.position).normalize().lerp(elbow.copy(LEVEL).normalize(), live[FLATTEN]).applyQuaternion(out);
    grasp(right, 1, 0);
    bend(right, live[OPEN]);
    scythe.quaternion.setFromAxisAngle(vx.set(1, 0, 0).applyQuaternion(right.group.quaternion), live[SPIN] * Math.PI * 2);

    const off = THREE.MathUtils.smoothstep(live[OFF], 0, 1);
    point.set(0, LEFT * 1.45, 0).applyQuaternion(group.quaternion).add(group.position);
    back.copy(ELBOW[1]).sub(point).normalize().applyQuaternion(out);
    grasp(left, -1, LEFT);
    bend(left, Math.min(1, live[OFF] * 2.5) * 0.7);
    left.group.position.lerp(elbow.copy(ASIDE).sub(group.position).applyQuaternion(out).divideScalar(1.45), off);
  }
}
