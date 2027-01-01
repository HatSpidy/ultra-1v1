import * as THREE from './three.module.js';
import { createHand } from './hands.js';
import { strip, pose, animateKnife, SPIN } from './karambit.js';
import { sfx } from './sfx.js';

// ---------- model ----------
// In metres, like the hand. The origin lies between the two pivots: the blade points up y with its edge towards -z,
// the handles hang down -y. The safe handle (+z) stays in the hand, the bite handle (-z) is the one that flies.
const PIVOT = 0.0055, LENGTH = 0.114, TIP = [0.107, 0.0015];
const line = (points) => (t) => { // through [y, forward] points
  const at = t * (points.length - 1), i = Math.min(points.length - 2, Math.floor(at)), [a, b] = [points[i], points[i + 1]], k = at - i;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
};
const along = (n, y, f) => Array.from({ length: n + 1 }, (_, i) => [y(i / n), f(i / n)]);
const rise = (t) => 0.013 + (TIP[0] - 0.013) * t;
// a clip point: the back dips towards the tip, the belly of the edge comes up to meet it
const back = line(along(40, rise, (t) => -0.0096 + Math.max(0, (t - 0.52) / 0.48) ** 1.5 * (0.0096 + TIP[1])));
const edge = line(along(40, rise, (t) => 0.0102 - 0.0006 * Math.sin(t * Math.PI) - Math.max(0, (t - 0.55) / 0.45) ** 2.4 * (0.0102 - TIP[1])));
const between = (k) => (t) => { const s = back(t), e = edge(t); return [s[0] + (e[0] - s[0]) * k, s[1] + (e[1] - s[1]) * k]; };

// tools: the outline helpers and shared materials of weapons.js
export function buildButterfly({ extrude, outline, pin, M }) {
  const knife = new THREE.Group(), blade = new THREE.Group(), safe = new THREE.Group(), bite = new THREE.Group();
  const add = (to, geo, mat) => to.add(new THREE.Mesh(geo, mat));
  const plate = (points, holes, width, bevel) => { // a flat part with holes, standing in the y-z plane
    const shape = outline(points);
    for (const [f, y, r, long = 0] of holes) shape.holes.push(new THREE.Path().absarc(f, y + long, r, 0, Math.PI).absarc(f, y - long, r, Math.PI, Math.PI * 2));
    return extrude(shape, { depth: width - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 5 })
      .translate(0, 0, bevel - width / 2).rotateY(Math.PI / 2);
  };
  const T = 0.0016, grind = between(0.42);
  add(blade, strip(back, grind, T, T), M.steel);
  add(blade, strip(grind, edge, T, 0.0001), M.edge);
  add(blade, strip(back, back, T, -T), M.steel);
  // the tang: two ears around the pivots, and the pin that stops the handles
  add(blade, plate([[-0.0096, 0.0135], [-0.0102, 0.004], [-0.0102, -0.0035, -0.0055, -0.0048], [0.0055, -0.0048], [0.0102, -0.0035, 0.0102, 0.004], [0.0102, 0.0135]], [[0, 0.0065, 0.0016]], 0.0034, 0.0005), M.steel);
  add(blade, pin(0.0014, 0.0078, 0, -0.0035), M.brass);
  // a handle: two skeleton plates with room for the blade, closed along the inner side
  for (const [handle, out] of [[safe, -1], [bite, 1]]) {
    const at = (f) => out * (PIVOT + f);
    const side = [[at(-0.0052), 0.0035], [at(-0.0052), -LENGTH + 0.003], [at(-0.0045), -LENGTH], [at(0.0035), -LENGTH - 0.0005], [at(0.0056), -LENGTH + 0.004], [at(0.0046), -0.08, at(0.0052), -0.055],
      [at(0.0056), -0.03, at(0.005), -0.012], [at(0.0056), 0.002, at(0.0025), 0.0052], [at(-0.002), 0.0062, at(-0.0052), 0.0035]];
    const holes = [-0.0185, -0.0355, -0.0525, -0.0695, -0.0865].map((y) => [at(0), y, 0.0023, 0.0042]).concat([[at(0), -0.1015, 0.0021]]);
    for (const s of [-1, 1]) add(handle, plate(side, holes, 0.0026, 0.0006).translate(s * 0.0035, 0, 0), M.blued);
    add(handle, new THREE.BoxGeometry(0.0045, LENGTH - 0.022, 0.0016).translate(0, -LENGTH / 2 - 0.008, -at(-0.0042)), M.steel);
    add(handle, pin(0.0032, 0.0106, at(0), 0), M.brass);
    add(handle, pin(0.0016, 0.0102, at(0.0012), -0.1095), M.brass);
  }
  // the latch hangs on the end of the bite handle
  add(bite, plate([[PIVOT - 0.0035, -LENGTH + 0.001], [PIVOT - 0.0035, -LENGTH - 0.0045], [PIVOT + 0.0035, -LENGTH - 0.0045], [PIVOT + 0.003, -LENGTH + 0.001]], [], 0.0036, 0.0006), M.steel);
  blade.add(bite);
  knife.add(safe, blade);
  knife.userData = { blade, bite };
  return knife;
}

// ---------- grips ----------
// How the knife lies in the hand, in the space of the hand (fingers to -z, palm to -x, thumb to +y).
// at: where the safe handle is held, down: how far below its pivot that is, up: where the blade points, flat: across the blade.
// thumb: its three curls, then a turn of its root. The numbers were fitted so that skin and steel just touch.
const GRIPS = [
  { at: [-0.034, 0.03, -0.051], down: 0.036, up: [-0.017, 1, -0.9], flat: [1, 0, 0.271],
    fingers: [[0.27, 0.27, 0.6], [0.6, 0.6, 1], [0.81, 0.81, 1], [0.81, 0.81, 0.81]], thumb: [0.78, 0.82, 1.04, -0.06, -0.18, -0.26] }, // levelled for a thrust
  { at: [-0.0259, 0.03, -0.037], down: 0.032, up: [-0.02, 1, -0.42], flat: [1, 0.02, -0.023],
    fingers: [[0.42, 0.84, 1.05], [0.69, 1.02, 1.02], [0.75, 0.99, 0.99], [0.66, 0.96, 0.96]], thumb: [0.81, 1.16, 1.16, -0.06, -0.24, -0.02] }, // in the fist
  { at: [-0.036, 0.022, -0.069], down: 0.056, up: [-0.247, 0.343, -0.908], flat: [0.969, 0, -0.247],
    fingers: [[0.22, 0.22, 0.22], [0.22, 0.22, 0.21], [0.06, 0.36, 0.34], [0, 0.4, 0.4]], thumb: [-0.07, 0, 0.78, -0.34, 0.01, 0.46] }, // between thumb and two fingertips
  { at: [-0.0618, 0.008, -0.075], down: 0.012, up: [-0.22, 0.343, -0.908], flat: [0.975, -0.02, -0.221],
    fingers: [[0.34, 0.34, 0.34], [0.32, 0.32, 0.32], [0.34, 0.34, 0.34], [0.38, 0.38, 0.38]], thumb: [-0.3, -0.2, -0.2, -0.3, 0, -0.4] }, // lying on the open fingers
].map(({ at, down, up, flat, fingers, thumb }) => {
  const y = new THREE.Vector3(...up).normalize(), x = new THREE.Vector3(...flat);
  x.addScaledVector(y, -x.dot(y)).normalize();
  return { at: new THREE.Vector3(...at), down, turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y))),
    curls: [thumb.slice(0, 3), ...fingers], root: new THREE.Quaternion().setFromEuler(new THREE.Euler(...thumb.slice(3))) };
});

// ---------- animation ----------
// A pose is the hand's place and rotation, then four numbers: whole turns of the knife around where it is held,
// the grip (-1 to 2, in the order above, 0 is the fist), and how far the blade and the bite handle have swung shut (1 is half a turn).
const GRIP = 8, BLADE = 9, BITE = 10;
const SHUT = 0.87; // the bite handle stops against the thumb
const at = (position, thumb, knuckles) => pose(position, thumb.map((v) => -v), knuckles, [0, 0, 0]);
// The hand while the knife flips: seen from the palm, the blade pointing left. tilt: how far up it points, roll: how far the palm turns up.
const flip = (position, tilt, roll = 0) => at(position, [Math.sin(tilt) + roll, Math.cos(tilt) - roll * 0.5, 0.1 + roll * 0.4], [-Math.cos(tilt), Math.sin(tilt), -0.4 - roll * 0.3]);
const REST = at([0, 0, 0], [-0.6, 0.76, -0.2], [-0.62, 0.24, -0.74]);

const CLIPS = {
  rest: REST, edge,
  drawFrom: Object.assign(at([0.06, -0.42, 0.1], [0.5, 0.6, -0.5], [-0.5, 0.5, -0.6]), { [GRIP]: 1, [BLADE]: 1, [BITE]: SHUT }),
  draw: {
    keys: [[0.2, at([-0.03, 0.02, 0], [0.35, 0.85, 0.1], [-0.8, 0.35, -0.5])], [0.36, at([-0.04, 0.05, 0], [0.1, 0.95, 0], [-0.85, 0.2, -0.5])],
      [0.5, at([0.005, -0.02, 0], [-0.5, 0.8, -0.2], [-0.65, 0, -0.75])], [0.64, at([-0.003, 0.006, 0], [-0.5, 0.82, -0.25], [-0.62, 0.06, -0.77])], [0.8, REST]],
    roll: [[0.1, 0]], grip: [[0.34, 1], [0.5, 0]], blade: [[0.18, 1], [0.34, 0]], bite: [[0.1, SHUT], [0.24, 0]],
  },
  fidget: {
    keys: [[0.25, at([-0.03, 0.03, 0], [0, 0.95, 0], [-0.85, 0.25, -0.5])], [0.5, at([-0.035, 0.035, 0], [0.1, 0.95, 0], [-0.88, 0.2, -0.5])], [0.72, at([0.005, -0.01, 0], [-0.5, 0.82, -0.25], [-0.62, 0.02, -0.78])], [0.95, REST]],
    grip: [[0.22, 1], [0.52, 1], [0.7, 0]], blade: [[0.2, 0], [0.34, 1], [0.38, 1], [0.52, 0]],
  },
  inspect: {
    keys: [
      [0.42, at([-0.08, 0.07, 0.08], [-0.25, 0.95, 0.15], [-0.95, -0.1, -0.35])],
      [0.78, at([-0.08, 0.085, 0.08], [0.05, 0.98, 0.15], [-0.9, 0.05, 0.25])],
      [0.97, flip([-0.06, 0.07, 0.03], 0.12)],
      [1.07, flip([-0.055, 0.075, 0.03], 0.6)],
      [1.24, flip([-0.06, 0.055, 0.035], 0.42)],
      [1.34, flip([-0.065, 0.06, 0.03], 0.62)],
      [1.44, flip([-0.07, 0.065, 0.03], 0.2)],
      [1.58, flip([-0.07, 0.07, 0.03], 0.25, 0.1)],
      [1.68, flip([-0.06, 0.075, 0.035], 0.62, 0.2)],
      [1.8, flip([-0.065, 0.06, 0.035], 0.35, 0.1)],
      [1.9, flip([-0.07, 0.065, 0.03], 0.15)],
      [2, flip([-0.06, 0.075, 0.03], 0.6)],
      [2.13, flip([-0.06, 0.06, 0.03], 0.45)],
      [2.25, flip([-0.07, 0.065, 0.03], 0.4, 0.15)],
      [2.48, flip([-0.1, 0.03, 0.05], 0.4, 0.8)],
      [2.85, flip([-0.105, 0.045, 0.05], 0.5, 0.9)],
      [3.25, flip([-0.1, 0.04, 0.05], 0.35, 0.8)],
      [3.46, flip([-0.07, 0.065, 0.03], 0.15, 0.1)],
      [3.57, flip([-0.055, 0.075, 0.03], 0.65)],
      [3.7, flip([-0.045, 0.06, 0.02], 0.5)],
      [3.86, at([0.008, -0.018, 0], [-0.62, 0.75, -0.2], [-0.52, 0.24, -0.82])],
      [4, at([-0.004, 0.006, 0], [-0.66, 0.72, -0.2], [-0.5, 0.33, -0.8])],
      [4.2, REST],
    ],
    roll: [[2.4, 0], [2.5, 0.06], [3.2, 1.96], [3.32, 2]],
    grip: [[0.78, 0], [0.98, 1], [2.28, 1], [2.48, 2], [3.24, 2], [3.44, 1], [3.68, 1], [3.86, 0]],
    blade: [[0.98, 0], [1.11, 1], [1.39, 1], [1.53, 0], [1.57, 0], [1.7, 1], [1.72, 1], [1.85, 0], [1.88, 0], [2.02, 1], [2.2, 1], [2.34, 0], [3.45, 0], [3.58, 1], [3.6, 1], [3.72, 0]],
    bite: [[1.06, 0], [1.22, SHUT], [1.28, SHUT], [1.43, 0], [1.97, 0], [2.11, SHUT], [2.13, SHUT], [2.27, 0]],
  },
  // the edge leads: in from the right, back again with the knuckles up, then a chop that ends in a flip if it is left alone
  chain: [
    { cut: [0.055, 0.2], keys: [
      [0.06, at([0.1, 0.12, 0.05], [0.5, 0.75, -0.3], [-0.35, 0.3, -0.9])],
      [0.12, at([-0.18, 0.09, -0.07], [-0.1, 0.6, -0.7], [-0.72, 0.35, -0.5])],
      [0.17, at([-0.42, 0, -0.03], [-0.75, 0.25, -0.5], [-0.75, 0.45, -0.4])],
      [0.28, at([-0.48, -0.04, 0.04], [-0.9, 0, -0.2], [-0.7, 0.5, -0.3])],
      [0.62, REST],
    ] },
    { cut: [0.06, 0.21], keys: [
      [0.065, at([-0.42, -0.08, 0.02], [-0.9, 0.2, -0.3], [-0.35, 0.65, -0.65])],
      [0.125, at([-0.18, 0.05, -0.07], [-0.6, 0.35, -0.7], [-0.08, 0.8, -0.6])],
      [0.18, at([0.02, 0.13, -0.02], [0.05, 0.3, -0.95], [0.05, 0.78, -0.6])],
      [0.29, at([0.07, 0.13, 0.04], [0.15, 0.35, -0.9], [0, 0.72, -0.68])],
      [0.62, REST],
    ] },
    { cut: [0.065, 0.22], keys: [
      [0.07, at([0.04, 0.2, 0.09], [0.1, 0.95, 0.25], [-0.3, 0.4, -0.85])],
      [0.13, at([-0.13, 0.08, -0.08], [-0.25, 0.75, -0.6], [-0.45, 0.05, -0.9])],
      [0.185, at([-0.27, -0.07, -0.05], [-0.45, 0.3, -0.8], [-0.6, -0.05, -0.75])],
      [0.3, at([-0.3, -0.1, 0.02], [-0.5, 0.3, -0.7], [-0.65, 0.05, -0.7])],
      [0.52, flip([-0.12, 0.04, 0.02], 0.2)],
      [0.62, flip([-0.06, 0.065, 0.02], 0.6)],
      [0.76, flip([-0.05, 0.05, 0.02], 0.45)],
      [0.92, at([0.006, -0.015, 0], [-0.58, 0.78, -0.2], [-0.62, 0.16, -0.76])],
      [1.1, REST],
    ], grip: [[0.34, 0], [0.52, 1], [0.74, 1], [0.92, 0]], blade: [[0.52, 0], [0.64, 1], [0.66, 1], [0.78, 0]] },
  ],
  stab: { cut: [0.13, 0.21], keys: [
    [0.1, at([0.03, 0.03, 0.17], [-0.1, 0.95, -0.1], [-0.3, 0.05, -0.95])],
    [0.16, at([-0.15, 0.1, -0.16], [-0.15, 0.9, -0.3], [-0.3, -0.3, -0.9])],
    [0.2, at([-0.19, 0.12, -0.28], [-0.2, 0.9, -0.3], [-0.3, -0.3, -0.9])],
    [0.34, at([-0.17, 0.09, -0.22], [-0.25, 0.9, -0.25], [-0.33, -0.22, -0.9])],
    [0.75, REST],
  ], grip: [[0.11, -1], [0.36, -1], [0.65, 0]] },
};

const AXIS = new THREE.Vector3(1, 0, 0);
// Puts a hand on the knife and animates both. group: the weapon's own group, holding the knife.
export function animateButterfly(group, knife, envMap) {
  const hand = createHand(1, envMap), { blade, bite } = knife.userData, curls = { thumb: [0, 0, 0], index: [0, 0, 0], middle: [0, 0, 0], ring: [0, 0, 0], pinky: [0, 0, 0] };
  const fingers = Object.values(curls), root = new THREE.Quaternion(), turn = new THREE.Quaternion(), arm = new THREE.Vector3(), flying = [];
  group.scale.setScalar(1.45);
  group.add(hand.group);
  return animateKnife(group, knife, hand, CLIPS, { place, sound, ready });

  // Whatever the knife was doing when a clip cuts in, it is caught first: the handles fly home, then the fingers close.
  function ready(source, live) {
    const { roll = [], grip = [[0.1, 0]], blade = [], bite = [] } = source;
    if (source === CLIPS.draw) return { ...source, tracks: [roll, grip, blade, bite] };
    const loose = live[BLADE] + live[BITE] + 1.5 * Math.abs(live[SPIN]) + Math.max(0, live[GRIP] - 1), home = 0.1 + 0.07 * loose;
    const caught = live[GRIP] > 0.01 ? [[home * 0.4, live[GRIP]], [home + 0.07, 0], ...(source === CLIPS.stab ? [] : grip.filter(([t]) => t > home + 0.07))] : grip;
    return { ...source, tracks: [[[home, 0], ...roll], caught, [[home, 0], ...blade], [[home, 0], ...bite]] };
  }
  function sound(before, live, speed) {
    for (const c of [BLADE, BITE]) {
      const fast = Math.abs(speed[c]);
      if (before[c] < 0.4 !== live[c] < 0.4 && fast > 3) sfx.play('whirl');
      if (fast > 4) flying[c] = true;
      else if (flying[c] && fast < 2.5) { flying[c] = false; sfx.play('clap'); } // it hit the other handle
    }
  }
  function place(live) {
    group.position.fromArray(live);
    group.quaternion.fromArray(live, 3);
    const i = live[GRIP] < 0 ? 0 : live[GRIP] < 1 ? 1 : 2, k = live[GRIP] + 1 - i, a = GRIPS[i], b = GRIPS[i + 1];
    const open = i === 1 ? 1 - (1 - k) ** 2 : k, loose = i === 1 ? Math.sin(k * Math.PI) : 0; // the fingers open first and close last
    fingers.forEach((f, n) => { for (let j = 0; j < 3; j++) f[j] = a.curls[n][j] + (b.curls[n][j] - a.curls[n][j]) * open - loose * (n ? 0.1 : 0.9); });
    hand.pose(curls);
    hand.bones.thumb1.quaternion.premultiply(root.slerpQuaternions(a.root, b.root, k));
    knife.quaternion.slerpQuaternions(a.turn, b.turn, k).multiply(turn.setFromAxisAngle(AXIS, live[SPIN] * Math.PI * 2));
    arm.set(0, a.down + (b.down - a.down) * k, -PIVOT).applyQuaternion(knife.quaternion);
    knife.position.lerpVectors(a.at, b.at, k).add(arm);
    knife.position.x -= loose * 0.008;
    swing(blade, live[BLADE], PIVOT);
    swing(bite, live[BITE], -PIVOT);
  }
  // around a pivot at z
  function swing(part, k, z) {
    const a = k * Math.PI;
    part.rotation.x = a;
    part.position.set(0, z * Math.sin(a), z * (1 - Math.cos(a)));
  }
}
