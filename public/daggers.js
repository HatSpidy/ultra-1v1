import * as THREE from './three.module.js';
import { createHand } from './hands.js';
import { strip, pose, animateKnife, SPIN } from './karambit.js';
import { sfx } from './sfx.js';

// ---------- model ----------
// In metres, like the hands. The hand closes around the origin, the blade points up y with an edge on both sides.
const TIP = 0.268, ROOT = 0.062;
const middle = (t) => [ROOT + (TIP - ROOT) * t, 0];
const side = (s) => (t) => [ROOT + (TIP - ROOT) * t, s * (0.0125 + 0.0035 * Math.sin(Math.min(1, t * 1.5) * Math.PI)) * (1 - Math.max(0, (t - 0.55) / 0.45) ** 1.9)];
const within = (s, k) => (t) => { const [y, f] = side(s)(t); return [y, f * k]; };

function dagger({ slab, turned, pin, weld, M }) {
  const g = new THREE.Group(), add = (geo, mat) => g.add(new THREE.Mesh(geo, mat)), up = (profile) => turned(profile, 0, 0, 20).rotateX(Math.PI / 2);
  const T = 0.0031;
  for (const s of [1, -1]) {
    const faces = [[strip(middle, within(s, 0.14), T * 0.5, T), M.blued], [strip(within(s, 0.14), within(s, 0.58), T, T * 0.72), M.steel], [strip(within(s, 0.58), side(s), T * 0.72, 0.0001), M.edge]];
    for (const [geo, mat] of faces) { if (s < 0) { const { array } = geo.index; for (let i = 0; i < array.length; i += 3) [array[i], array[i + 1]] = [array[i + 1], array[i]]; geo.computeVertexNormals(); } add(geo, mat); }
  }
  // guard with its ends swept towards the blade, wire-wrapped grip, heavy pommel
  add(slab([[-0.046, 0.072], [-0.05, 0.063], [-0.03, 0.05, 0, 0.05], [0.03, 0.05, 0.05, 0.063], [0.046, 0.072], [0.028, 0.062, 0.016, 0.064], [-0.016, 0.064], [-0.028, 0.062, -0.046, 0.072]], 0.017, 0.0035), M.blued);
  add(pin(0.0055, 0.0195, 0, 0.0565), M.brass);
  const wrap = [[-0.05, 0.0095]];
  for (let y = -0.047; y < 0.046; y += 0.0062) wrap.push([y + 0.0012, 0.0114, 0.5], [y + 0.0048, 0.0114, 0.5], [y + 0.0062, 0.0102]);
  add(up([...wrap, [0.05, 0.0095]]), M.polymer);
  for (const y of [-0.0505, 0.048]) add(up([[y - 0.003, 0.009], [y - 0.002, 0.0128, 1], [y + 0.002, 0.0128], [y + 0.003, 0.009, 1]]), M.brass);
  add(up([[-0.078, 0], [-0.0775, 0.006, 1], [-0.07, 0.0135, 1], [-0.062, 0.0145, 1], [-0.054, 0.011], [-0.051, 0.0095]]), M.steel);
  weld(g);
  return g;
}
// tools: the helpers and materials of weapons.js
export function buildDaggers(tools) {
  const pair = new THREE.Group(), [right, left] = [dagger(tools), dagger(tools)];
  pair.add(right, left);
  pair.userData = { right, left };
  return pair;
}

// ---------- grips ----------
// In the space of the hand (fingers to -z, palm to -x, thumb to +y): in the fist, and lying on the open fingers.
const GRIPS = [
  { at: [-0.029, 0, -0.025], up: [0, 1, -0.35], thumb: [0.5, 1.15, 1.15], root: [-0.3, 0, 0], fingers: [[0.45, 0.75, 0.9], [0.84, 0.8, 1.1], [0.88, 0.76, 1.02], [0.79, 0.73, 0.62]] },
  { at: [-0.034, 0.002, -0.05], up: [0, 1, -0.35], thumb: [-0.3, -0.2, -0.2], root: [-0.3, 0, -0.4], fingers: [[0.12, 0.2, 0.25], [0.1, 0.2, 0.25], [0.12, 0.22, 0.28], [0.18, 0.25, 0.3]] },
].map(({ at, up, thumb, root, fingers }) => ({
  at: new THREE.Vector3(...at), turn: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...up).normalize()),
  curls: [thumb, ...fingers], root: new THREE.Quaternion().setFromEuler(new THREE.Euler(...root)),
}));

// ---------- animation ----------
// A pose is the hand's place and rotation, then: whole turns of the dagger in it (a half is the reverse grip), how far the hand
// is open, and throws: between two whole numbers the dagger is in the air.
const OPEN = 8, THROWN = 9, HEIGHT = 0.27;
const at = (position, thumb, knuckles) => pose(position, thumb.map((v) => -v), knuckles, [0, 0]);
const REST = at([0, 0, 0], [-0.3, 0.9, -0.15], [-0.42, 0.12, -0.9]);
const UP = at([-0.04, 0.05, 0.02], [-0.1, 0.98, 0.1], [-0.6, 0.25, -0.75]), DIP = at([-0.035, 0.005, 0.02], [-0.15, 0.98, 0], [-0.58, 0.12, -0.8]);
const REVERSE = at([-0.08, 0.2, -0.04], [0.5, 0.85, 0.1], [-0.85, 0.15, -0.45]);
const flight = (n, from, to) => [[from, n], [from + 0.05, n + 0.07], [to - 0.05, n + 0.93], [to, n + 1]];

const BRACE = { cut: [9, 0], keys: [[0.07, at([0.09, -0.05, 0.1], [-0.2, 0.95, -0.1], [-0.35, 0.1, -0.93])], [0.34, REST]] }; // the other hand swings back
const ACROSS = { cut: [0.035, 0.135], keys: [
  [0.04, at([0.1, 0.13, 0.04], [0.5, 0.75, -0.2], [-0.35, 0.25, -0.9])],
  [0.08, at([-0.14, 0.1, -0.12], [-0.1, 0.65, -0.65], [-0.72, 0.3, -0.55])],
  [0.12, at([-0.3, 0.02, -0.1], [-0.75, 0.3, -0.45], [-0.75, 0.4, -0.45])],
  [0.2, at([-0.34, -0.01, -0.08], [-0.8, 0.25, -0.5], [-0.7, 0.45, -0.35])],
  [0.5, REST],
] };
const BACK = { cut: [0.04, 0.145], keys: [
  [0.045, at([-0.22, 0.02, -0.06], [-0.8, 0.35, -0.5], [-0.35, 0.6, -0.7])],
  [0.085, at([-0.1, 0.08, -0.12], [-0.6, 0.4, -0.65], [-0.1, 0.72, -0.65])],
  [0.13, at([0.05, 0.14, -0.05], [0.05, 0.4, -0.9], [0.05, 0.7, -0.68])],
  [0.21, at([0.09, 0.13, 0.03], [0.15, 0.5, -0.8], [-0.05, 0.6, -0.78])],
  [0.5, REST],
] };
// Both stab at once and cross in the middle, one wrist above the other.
const CROSS = (up, out) => ({ cut: [0.1, 0.19], keys: [
  [0.1, at([0.06, 0.07, 0.1], [-0.2, 0.95, -0.05], [-0.45, 0.15, -0.9])],
  [0.15, at([-0.2, 0.08 + up, -0.16 - out], [-0.5, 0.65, -0.5], [-0.35, 0.3, -0.88])],
  [0.19, at([-0.34, 0.08 + up, -0.26 - out], [-0.66, 0.5, -0.5], [-0.3, 0.35, -0.88])],
  [0.3, at([-0.36, 0.07 + up, -0.22 - out], [-0.72, 0.5, -0.42], [-0.32, 0.35, -0.88])],
  [0.44, at([-0.1, 0.03 + up * 0.4, -0.05], [-0.4, 0.85, -0.3], [-0.42, 0.18, -0.88])],
  [0.64, REST],
] });
const SHARED = {
  rest: REST, edge: (k) => [ROOT + (TIP - ROOT) * k, 0],
  drawFrom: Object.assign(at([0.05, -0.5, 0.1], [0.3, 0.8, 0.2], [-0.6, 0.4, -0.6]), { [SPIN]: -1.5, [OPEN]: 1 }),
  draw: {
    keys: [[0.2, at([-0.03, 0.05, 0], [0, 0.98, 0.1], [-0.65, 0.25, -0.7])], [0.38, at([-0.02, 0.04, 0], [-0.1, 0.98, 0], [-0.55, 0.2, -0.8])], [0.48, at([0.008, -0.022, 0], [-0.3, 0.92, -0.15], [-0.42, 0.06, -0.9])], [0.66, REST]],
    spin: [[0.4, 0]], open: [[0.32, 1], [0.44, 0]],
  },
  fidget: { keys: [[0.16, DIP], [0.34, UP], [0.56, UP], [0.68, DIP], [0.92, REST]], spin: [[0.28, 0], [0.62, 1]], open: [[0.18, 0], [0.3, 1], [0.58, 1], [0.68, 0]], thrown: flight(0, 0.26, 0.64) },
};
// Juggling: a throw from each hand in turn, both daggers rolled into the reverse grip and shown crossed, then a double throw together.
const INSPECT = {
  right: {
    keys: [[0.3, UP], [0.42, DIP], [0.56, UP], [0.86, UP], [0.98, DIP], [1.3, UP], [1.9, at([-0.05, 0.06, 0], [-0.1, 0.97, 0.1], [-0.7, 0.2, -0.65])], [2.25, REVERSE], [2.75, at([-0.1, 0.22, -0.04], [0.75, 0.62, 0.15], [-0.6, 0.5, -0.5])],
      [3.05, DIP], [3.18, UP], [3.66, UP], [3.8, DIP], [3.96, at([-0.005, 0.01, 0], [-0.28, 0.92, -0.12], [-0.45, 0.14, -0.88])], [4.15, REST]],
    spin: [[0.5, 0], [0.92, 1], [1.62, 1], [1.95, 1.5], [3.1, 1.5], [3.72, 3]],
    open: [[0.42, 0], [0.52, 1], [0.88, 1], [0.98, 0], [1.5, 0], [1.66, 0.9], [1.9, 0.9], [2.06, 0], [3, 0], [3.12, 1], [3.68, 1], [3.8, 0]],
    thrown: [...flight(0, 0.48, 0.94), ...flight(1, 3.08, 3.74)],
  },
  left: {
    keys: [[0.35, at([-0.02, 0.03, 0.01], [-0.15, 0.97, 0], [-0.5, 0.2, -0.84])], [0.86, UP], [0.98, DIP], [1.12, UP], [1.42, UP], [1.54, DIP], [1.95, at([-0.05, 0.06, 0], [-0.1, 0.97, 0.1], [-0.7, 0.2, -0.65])], [2.3, REVERSE], [2.75, at([-0.1, 0.16, -0.14], [0.75, 0.62, 0.15], [-0.6, 0.5, -0.5])],
      [3.05, DIP], [3.18, UP], [3.66, UP], [3.8, DIP], [3.96, at([-0.005, 0.01, 0], [-0.28, 0.92, -0.12], [-0.45, 0.14, -0.88])], [4.15, REST]],
    spin: [[1.06, 0], [1.48, 1], [1.72, 1], [2.05, 1.5], [3.1, 1.5], [3.72, 3]],
    open: [[0.98, 0], [1.08, 1], [1.44, 1], [1.54, 0], [1.62, 0], [1.76, 0.9], [2, 0.9], [2.16, 0], [3, 0], [3.12, 1], [3.68, 1], [3.8, 0]],
    thrown: [...flight(0, 1.04, 1.5), ...flight(1, 3.08, 3.74)],
  },
};
// The left hand is the right one in a mirror that stands in the middle of the view.
const APART = -0.72;
const mirrored = (clip) => Object.fromEntries(Object.entries(clip).map(([k, v]) => [k, k === 'keys' ? v.map(([t, p]) => [t, flipped(p)]) : v]));
const flipped = ([x, y, z, qx, qy, qz, qw, ...rest]) => [APART - x, y, z, qx, -qy, -qz, qw, ...rest];
const RIGHT = { ...SHARED, inspect: INSPECT.right, stab: CROSS(0.09, 0), chain: [ACROSS, BRACE, BACK, BRACE] };
const LEFT = { edge: SHARED.edge, rest: flipped(REST), drawFrom: flipped(SHARED.drawFrom), draw: mirrored(SHARED.draw), fidget: mirrored(SHARED.fidget), stab: mirrored(CROSS(-0.06, 0.06)), inspect: mirrored(INSPECT.left), chain: [BRACE, ACROSS, BRACE, BACK].map(mirrored) };

// The left hand keeps its dagger when it punches or tosses a coin.
const PUNCH = mirrored({ cut: [9, 0], keys: [
  [0.05, at([-0.06, 0.0, 0.06], [-0.45, 0.88, 0], [-0.4, 0.2, -0.95])],
  [0.12, at([-0.27, 0.1, -0.36], [-0.75, 0.62, 0.1], [-0.3, 0.1, -0.95])],
  [0.2, at([-0.26, 0.09, -0.3], [-0.75, 0.62, 0.1], [-0.32, 0.1, -0.95])],
  [0.5, REST],
] });
const TOSS = mirrored({ keys: [[0.06, at([-0.05, -0.05, 0.02], [-0.4, 0.9, 0], [-0.5, 0.1, -0.85])], [0.15, at([-0.1, 0.14, -0.05], [-0.1, 0.95, 0.2], [-0.5, 0.5, -0.7])], [0.5, REST]] });

const AXIS = new THREE.Vector3(1, 0, 0);
// Puts a dagger in each hand. group: the weapon's own group, which stays where it is.
export function animateDaggers(group, pair, envMap) {
  const turn = new THREE.Quaternion(), root = new THREE.Quaternion(), rise = new THREE.Vector3();
  const [right, left] = [[pair.userData.right, 1, RIGHT], [pair.userData.left, -1, LEFT]].map(([knife, side, clips]) => {
    const arm = new THREE.Group(), hand = createHand(side, envMap);
    arm.scale.setScalar(1.45);
    arm.add(knife, hand.group);
    group.add(arm);
    return animateKnife(arm, knife, hand, clips, hold(arm, knife, hand, side, clips));
  });
  const both = [right, left];
  return {
    hand: right.hand, left: left.hand,
    punch() { left.play(PUNCH); },
    toss() { left.play(TOSS); },
    slash(heavy) { for (const h of both) h.slash(heavy); },
    inspect() { for (const h of both) h.inspect(); },
    stow() { for (const h of both) h.stow(); },
    update(...now) { for (const h of both) h.update(...now); },
  };

  function hold(arm, knife, hand, side, clips) {
    const curls = { thumb: [0, 0, 0], index: [0, 0, 0], middle: [0, 0, 0], ring: [0, 0, 0], pinky: [0, 0, 0] }, fingers = Object.values(curls);
    return {
      // Cut short, a dagger drops into the hand at once, and its turn is completed.
      ready(source, live) {
        const { spin = [], open = [], thrown = [[0.01, 0]] } = source;
        live[THROWN] -= Math.floor(live[THROWN] + 1e-6);
        if (source === clips.draw) return { ...source, tracks: [spin, open, thrown] };
        const air = live[THROWN] > 0.01 ? 1 : 0, home = 0.06 + 0.16 * Math.abs(live[SPIN]) + 0.06 * air, from = (keys, by, n = 0) => [[by, n], ...keys.filter(([t]) => t > by).map(([t, v]) => [t, v + n])];
        return { ...source, tracks: [from(spin, home), live[OPEN] > 0.01 ? [[home * 0.6, Math.max(live[OPEN], air)], ...from(open, home + 0.05)] : from(open, 0.01), from(thrown, home, air)] };
      },
      sound(before, live, speed) {
        if (Math.floor(before[SPIN] * 2) !== Math.floor(live[SPIN] * 2) && Math.abs(speed[SPIN]) > 1.2) sfx.play('whirl');
        if (before[OPEN] > 0.35 && live[OPEN] <= 0.35) sfx.play('catch');
      },
      place(live) {
        arm.position.fromArray(live);
        arm.quaternion.fromArray(live, 3);
        const k = live[OPEN], [a, b] = GRIPS, u = live[THROWN] - Math.floor(live[THROWN]);
        fingers.forEach((f, n) => { for (let j = 0; j < 3; j++) f[j] = a.curls[n][j] + (b.curls[n][j] - a.curls[n][j]) * k; });
        hand.pose(curls);
        hand.bones.thumb1.quaternion.premultiply(root.slerpQuaternions(a.root, b.root, k));
        knife.quaternion.slerpQuaternions(a.turn, b.turn, k).multiply(turn.setFromAxisAngle(AXIS, live[SPIN] * Math.PI * 2));
        knife.position.lerpVectors(a.at, b.at, k);
        knife.position.x *= side;
        knife.position.add(rise.set(0, HEIGHT * 4 * u * (1 - u), 0).applyQuaternion(turn.copy(arm.quaternion).invert()));
      },
    };
  }
}
