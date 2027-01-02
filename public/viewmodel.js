import * as THREE from './three.module.js';
import { buildWeapons, hold } from './weapons.js';
import { SCOPE } from './guns.js';
import { WEAPONS } from './shared.js';
import { createHand } from './hands.js';
import { pose, sample, prepare } from './karambit.js';
import { sfx } from './sfx.js';
import { lighter } from './lighter.js';

// The arms and weapon you see in first person. Everything is in the gun camera's space: x right, y up, -z away.
// Motion is a sum of layers, each a list [x, y, z, pitch, yaw, roll]. Position and rotation run on springs of their own,
// so the rotation trails the position and both swing past their goal before they settle.
const { clamp, smoothstep, lerp } = THREE.MathUtils;
const rnd = (n) => (Math.random() - 0.5) * 2 * n;
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
const SCALE = 0.72;

// hz: swings per second. ratio: under 1 overshoots. Both for position, then rotation.
function springs(hz, ratio) {
  const x = new Array(6).fill(0), v = new Array(6).fill(0);
  return {
    x, v,
    to(target, dt) {
      const n = Math.ceil(dt / 0.004) || 1, h = dt / n;
      for (let i = 0; i < 6; i++) {
        const w = hz[i < 3 ? 0 : 1] * Math.PI * 2, damp = 2 * ratio[i < 3 ? 0 : 1] * w, goal = target?.[i] ?? 0;
        for (let k = 0; k < n; k++) { v[i] += ((goal - x[i]) * w * w - v[i] * damp) * h; x[i] += v[i] * h; }
      }
      return x;
    },
    push(kick) { kick.forEach((k, i) => { v[i] += k; }); },
  };
}

// A smooth curve through [time, value] keys that never passes a key's value.
function curve(keys, t) {
  if (!keys) return 0;
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[i + 1], h = t1 - t0, s = clamp((t - t0) / h, 0, 1);
  const slope = (k) => {
    if (k <= 0 || k >= keys.length - 1) return 0;
    const l = (keys[k][1] - keys[k - 1][1]) / (keys[k][0] - keys[k - 1][0]), r = (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]);
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
  };
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * h * slope(i) + (3 * s2 - 2 * s3) * b + (s3 - s2) * h * slope(i + 1);
}

// ---------- weapons ----------
// In the order of WEAPONS. at: where it is held. weight: how much it drags behind the view. elbow: where the right forearm comes from.
// kick: what a shot pushes into the recoil spring, and how much of it is random. climb: how far a burst lifts the muzzle
const FEEL = [
  { at: [0.245, -0.172, -0.68, 0, 0.1, 0], weight: 0.85, sway: [[3.6, 2.7], [0.55, 0.4]], body: [[2.9, 2.5], [0.5, 0.42]], recoil: [[4.4, 3.3], [0.42, 0.36]], elbow: [0.38, -0.56, -0.24],
    kick: [0, 0.9, 3.4, 11.5, 1, -2.8], stray: [0.3, 0, 0, 0, 1.2, 1.6] },
  { at: [0.17, -0.23, -0.69, 0.02, 0.09, 0], weight: 1.25, sway: [[2.8, 2], [0.55, 0.42]], body: [[2.3, 1.9], [0.5, 0.42]], recoil: [[4.2, 3.2], [0.48, 0.44]], elbow: [0.4, -0.52, -0.2],
    kick: [0, 0.55, 4.6, 6.4, 0, 2.4], stray: [0.2, 0, 0, 0, 0.9, 1.6] },
  { at: [0.27, -0.16, -0.6, 0, 0, 0], weight: 0.7, sway: [[4, 3.2], [0.55, 0.45]], body: [[3.1, 2.8], [0.5, 0.45]], recoil: [[5, 5], [0.5, 0.5]] },
  { at: [0.17, -0.2, -0.66, 0.02, 0.08, 0], weight: 1.1, sway: [[3, 2.2], [0.55, 0.42]], body: [[2.5, 2.1], [0.5, 0.42]], recoil: [[7, 6], [0.5, 0.5]], elbow: [0.4, -0.52, -0.2],
    kick: [0, 0.25, 2.7, 2.6, 0, 0.5], stray: [0.25, 0.1, 0.3, 0.8, 1.3, 1.5], climb: 0.016 },
  { at: [0.245, -0.19, -0.66, 0, 0.1, 0], weight: 1, sway: [[3.3, 2.4], [0.55, 0.4]], body: [[2.7, 2.3], [0.5, 0.42]], recoil: [[3.9, 2.8], [0.45, 0.4]], elbow: [0.38, -0.56, -0.24],
    kick: [0, 1.3, 4.4, 13.5, 1.2, -3.4], stray: [0.4, 0, 0, 1, 1.4, 1.8] },
  { at: [0.17, -0.225, -0.69, 0.02, 0.09, 0], weight: 1.15, sway: [[2.9, 2.1], [0.55, 0.42]], body: [[2.4, 2], [0.5, 0.42]], recoil: [[4.3, 3.3], [0.48, 0.44]], elbow: [0.4, -0.52, -0.2],
    kick: [0, 0.7, 5, 8.5, 0, 2], stray: [0.3, 0, 0, 0, 1.4, 2] },
];
FEEL[6] = FEEL[2];
FEEL[7] = { at: [0.17, -0.235, -0.64, 0.02, 0.08, 0], weight: 1.35, sway: [[2.6, 1.9], [0.58, 0.45]], body: [[2.2, 1.8], [0.52, 0.45]], recoil: [[3.6, 2.8], [0.5, 0.46]], elbow: [0.4, -0.52, -0.2],
  kick: [0, 0.8, 6.2, 8.5, 0.3, 1.8], stray: [0.25, 0, 0, 0, 0.9, 1.4] };
// What sits under all of that and is slower: the weight that hangs in the arms. loose: its swings, give: how much of a kick ends up there and is
// worked off slowly, and how far the gun turns in the hand before the wrist follows. run: how it is carried at full speed.
const LOOSE = [[1.9, 1.5], [0.5, 0.46]], LOOSE_LONG = [[1.5, 1.25], [0.52, 0.5]];
const RUN = [-0.012, -0.02, 0.035, 0.13, 0.05, -0.1], RUN_LONG = [-0.018, -0.03, 0.03, -0.05, 0.17, 0.13];
const GIVE = [[0.22, 0.34], [0.2, 0.2], 0, [0.07, 0.3], [0.24, 0.38], [0.22, 0.2], 0, [0.24, 0.16], 0, 0, [0.24, 0.18]];
FEEL[8] = { ...FEEL[2], at: [0.14, -0.14, -0.72, 0, 0, 0], weight: 1.3, sway: [[2.7, 2], [0.55, 0.42]], body: [[2.3, 1.9], [0.5, 0.42]] };
FEEL[9] = { ...FEEL[2], at: [0.26, -0.2, -0.6, 0, 0, 0] };
FEEL[10] = { ...FEEL[7], at: [0.17, -0.228, -0.64, 0.02, 0.085, 0], weight: 1, sway: [[3.1, 2.3], [0.56, 0.42]], recoil: [[4.3, 3.3], [0.48, 0.42]], kick: [0, 0.85, 4.6, 9.5, 0.4, 2.2] };
// where a rifle with a scope is held so that you look straight through it, and the eye stays this far behind it
const AIM = [0, -SCOPE.y * SCALE, SCOPE.eye * SCALE - 0.16, 0, 0, 0];
// What flies out of the gun into the picture: from where, how fast, and how many can be in the air.
const SPENT = {
  1: { from: [0.05, 0.08, -0.05], speed: [0.75, 1.15, 0.1], stray: 0.15, most: 1 },
  3: { from: [0.035, 0.075, -0.01], speed: [1.5, 0.75, 0.25], stray: 0.3, most: 4 },
  4: { from: [0.02, 0.115, -0.05], speed: [0.95, 1.5, 0.35], stray: 0.2, most: 2 },
  5: { from: [0, 0.16, 0.03], speed: [0.15, 1.25, 0.45], stray: 0.12, most: 2 },
  7: { from: [0.04, 0.08, -0.03], speed: [1.2, 0.95, 0.3], stray: 0.15, most: 1 },
  10: { from: [0.04, 0.08, -0.03], speed: [1.35, 1.1, 0.3], stray: 0.15, most: 2 },
};

// Clips add to the held pose. x y z rx ry rz: offsets. spin: turns around the trigger finger, open: how far the hand has let go for it.
// pump, slide, bolt: 1 is fully back. work: the right hand has gone to the bolt, lift: the bolt is turned up. barrels: 1 is broken open. push: the shells, 1 is out of their chambers. mag: pulled down, magOut: held up to look at.
// down, grab, rack, load: how far the left hand has gone there: out of the picture, to the magazine, the slide, the chambers. pull: how far it drags the slide.
// at: [time, sound or function name] events.
const CLIPS = {
  draw: [
    { length: 0.62, down: [[0, 1], [0.34, 1], [0.6, 0]], spin: [[0, -1.3], [0.38, -0.02], [0.43, 0]], open: [[0, 1], [0.32, 1], [0.45, 0]],
      x: [[0, 0.06], [0.2, -0.03], [0.62, 0]], y: [[0, -0.36], [0.14, 0.05], [0.36, 0.045], [0.46, -0.024], [0.62, 0]], z: [[0, -0.12], [0.3, -0.12], [0.46, 0.02], [0.62, 0]],
      rx: [[0, -0.2], [0.3, 0.12], [0.46, -0.1], [0.62, 0]], ry: [[0, 1], [0.28, 0.85], [0.47, 0.04], [0.62, 0]], rz: [[0, 0.3], [0.3, -0.1], [0.47, 0.07], [0.62, 0]], at: [[0.02, 'spin'], [0.43, 'cock']] },
    { length: 0.75, pump: [[0, 0], [0.28, 0], [0.4, 1], [0.45, 1], [0.55, 0]],
      x: [[0, 0.06], [0.28, 0], [0.75, 0]], y: [[0, -0.5], [0.24, 0.035], [0.4, 0.01], [0.55, -0.015], [0.75, 0]], z: [[0, 0.1], [0.26, -0.02], [0.4, 0.035], [0.55, -0.03], [0.75, 0]],
      rx: [[0, -0.55], [0.26, 0.2], [0.42, 0.14], [0.56, -0.04], [0.75, 0]], ry: [[0, 0.35], [0.3, 0.06], [0.75, 0]], rz: [[0, 0.7], [0.3, -0.22], [0.45, -0.16], [0.6, 0.04], [0.75, 0]], at: [[0.38, 'rackBack'], [0.53, 'rackForward']] },
    null,
    { length: 0.8, grab: [[0, 1], [0.3, 1], [0.58, 0]], mag: [[0, 0.5], [0.16, 0.45], [0.28, 0]], bolt: [[0, 1], [0.46, 1], [0.51, 0]],
      x: [[0, 0.06], [0.28, 0], [0.8, 0]], y: [[0, -0.5], [0.22, 0.03], [0.32, 0.045], [0.56, -0.012], [0.8, 0]], z: [[0, 0.1], [0.26, 0], [0.5, 0.02], [0.8, 0]],
      rx: [[0, -0.5], [0.24, 0.2], [0.34, 0.24], [0.56, -0.03], [0.8, 0]], ry: [[0, 0.4], [0.3, 0.2], [0.8, 0]], rz: [[0, 0.5], [0.24, -0.3], [0.4, -0.24], [0.62, 0.04], [0.8, 0]], at: [[0.22, 'magIn'], [0.46, 'slideForward']] },
    { length: 0.62, down: [[0, 1], [0.16, 0.9], [0.5, 0]], slide: [[0, 1], [0.32, 1], [0.37, 0]],
      x: [[0, 0.06], [0.2, -0.01], [0.62, 0]], y: [[0, -0.42], [0.2, 0.04], [0.34, 0.03], [0.46, -0.018], [0.62, 0]], z: [[0, 0.04], [0.2, 0.02], [0.34, 0.02], [0.42, -0.02], [0.62, 0]],
      rx: [[0, -0.7], [0.22, 0.26], [0.34, 0.2], [0.46, -0.06], [0.62, 0]], ry: [[0, 0.4], [0.24, 0.12], [0.62, 0]], rz: [[0, 0.5], [0.24, -0.2], [0.36, -0.14], [0.48, 0.05], [0.62, 0]], at: [[0.32, 'slideForward']] },
    { length: 0.72, barrels: [[0, 0.75], [0.25, 0.7], [0.38, 0]],
      x: [[0, 0.06], [0.28, 0], [0.72, 0]], y: [[0, -0.5], [0.22, 0.03], [0.38, 0.035], [0.5, -0.02], [0.72, 0]], z: [[0, 0.1], [0.24, 0.02], [0.42, -0.02], [0.72, 0]],
      rx: [[0, -0.3], [0.22, 0.06], [0.38, 0.22], [0.5, -0.05], [0.72, 0]], ry: [[0, 0.35], [0.3, 0.08], [0.72, 0]], rz: [[0, 0.7], [0.26, -0.24], [0.4, -0.16], [0.54, 0.05], [0.72, 0]], at: [[0.35, 'snapShut']] },
    null,
    { length: 0.95,
      x: [[0, 0.06], [0.32, 0], [0.95, 0]], y: [[0, -0.52], [0.3, 0.03], [0.5, 0.02], [0.68, -0.015], [0.95, 0]], z: [[0, 0.12], [0.32, -0.01], [0.6, 0.015], [0.95, 0]],
      rx: [[0, -0.5], [0.3, 0.17], [0.5, 0.1], [0.7, -0.035], [0.95, 0]], ry: [[0, 0.4], [0.35, 0.1], [0.95, 0]], rz: [[0, 0.65], [0.32, -0.2], [0.52, -0.12], [0.74, 0.04], [0.95, 0]], at: [[0.3, 'cock']] },
  ],
  cycle: { length: 1.16, // the sniper's bolt: up, back, forward, down
    work: [[0, 0], [0.24, 0], [0.42, 1], [0.86, 1], [1.05, 0]], lift: [[0, 0], [0.42, 0], [0.51, 1], [0.76, 1], [0.86, 0]], bolt: [[0, 0], [0.5, 0], [0.6, 1], [0.66, 1], [0.77, 0]],
    x: [[0, 0], [0.28, 0], [0.5, -0.03], [0.75, -0.03], [1.16, 0]], y: [[0, 0], [0.28, 0], [0.44, 0.03], [0.6, 0.045], [0.78, 0.03], [0.95, -0.008], [1.16, 0]], z: [[0, 0], [0.48, 0.005], [0.62, 0.035], [0.77, -0.015], [0.92, 0.004], [1.16, 0]],
    rx: [[0, 0], [0.28, 0], [0.48, 0.07], [0.62, 0.12], [0.78, 0.04], [0.95, -0.02], [1.16, 0]], ry: [[0, 0], [0.28, 0], [0.5, 0.12], [0.75, 0.1], [1.16, 0]], rz: [[0, 0], [0.28, 0], [0.5, -0.16], [0.62, -0.19], [0.84, -0.05], [0.97, 0.025], [1.16, 0]],
    at: [[0.42, 'boltUp'], [0.5, 'boltBack'], [0.59, 'case'], [0.67, 'boltForward'], [0.78, 'boltDown']] },
  reload: { length: 1.78, // the double barrel: break open, shells out, two new ones in, shut
    barrels: [[0, 0], [0.22, 0], [0.4, 1], [1.28, 1], [1.44, 0]], lever: [[0, 0], [0.14, 0], [0.22, 1], [1.38, 1], [1.46, 0]],
    down: [[0, 0], [0.42, 0], [0.66, 1], [0.97, 1], [1.05, 0]], load: [[0, 0], [0.68, 0], [0.95, 1], [1.07, 1], [1.3, 0]], push: [[0, 1], [0.94, 1], [1.08, 0]],
    x: [[0, 0], [0.4, -0.05], [0.9, -0.09], [1.15, -0.08], [1.46, -0.01], [1.78, 0]], y: [[0, 0], [0.24, 0.02], [0.4, 0.035], [0.9, 0.05], [1.07, 0.035], [1.28, 0.04], [1.42, 0.065], [1.54, -0.018], [1.78, 0]],
    z: [[0, 0], [0.4, 0.03], [0.9, 0.05], [1.06, 0.03], [1.42, 0.04], [1.54, -0.02], [1.78, 0]],
    rx: [[0, 0], [0.22, 0.1], [0.4, 0.3], [0.9, 0.38], [1.07, 0.34], [1.28, 0.32], [1.42, 0.3], [1.55, -0.05], [1.78, 0]],
    ry: [[0, 0], [0.4, 0.14], [0.9, 0.24], [1.2, 0.22], [1.46, 0.05], [1.78, 0]], rz: [[0, 0], [0.24, -0.08], [0.4, -0.26], [0.9, -0.34], [1.2, -0.3], [1.44, -0.14], [1.56, 0.05], [1.78, 0]],
    at: [[0.18, 'breakOpen'], [0.38, 'eject'], [0.7, 'fresh'], [0.98, 'shellsIn'], [1.08, 'letGo'], [1.41, 'snapShut']] },
  inspect: [
    { length: 3.5, // a look at the left side, two turns on the finger, one back, then the cylinder is thumbed round
      down: [[0, 0], [0.38, 1], [3.02, 1], [3.45, 0]], spin: [[0, 0], [0.75, 0], [0.86, 0.06], [1.5, -2], [1.62, -2.06], [2.05, -1], [2.12, -1]], open: [[0, 0], [0.62, 0], [0.78, 1], [2.02, 1], [2.16, 0]],
      x: [[0, 0], [0.4, -0.1], [0.75, -0.07], [2.1, -0.07], [2.7, -0.1], [3.05, -0.08], [3.5, 0]],
      y: [[0, 0], [0.4, 0.09], [0.62, 0.08], [0.85, 0.12], [1.5, 0.1], [1.62, 0.13], [2.05, 0.11], [2.18, 0.05], [2.4, 0.075], [3.0, 0.06], [3.25, -0.015], [3.5, 0]],
      z: [[0, 0], [0.4, 0.08], [0.85, -0.08], [2.05, -0.08], [2.55, 0.16], [3.0, 0.13], [3.5, 0]],
      rx: [[0, 0], [0.4, 0.3], [0.7, 0.22], [0.9, 0.06], [2.05, 0.06], [2.18, -0.08], [2.5, 0.4], [2.95, 0.36], [3.25, -0.05], [3.5, 0]],
      ry: [[0, 0], [0.4, 0.85], [0.8, 1.2], [1.4, 1.12], [2.1, 1.05], [2.5, -0.7], [2.95, -0.8], [3.3, 0.02], [3.5, 0]],
      rz: [[0, 0], [0.4, -0.25], [0.7, -0.12], [1.4, 0.05], [2.1, 0], [2.5, 0.25], [2.95, 0.32], [3.3, -0.03], [3.5, 0]],
      at: [[0.86, 'spin'], [1.2, 'spin'], [1.68, 'spin'], [2.12, 'cock'], [2.62, 'turnDrum'], [2.8, 'turnDrum']] },
    { length: 3.6, // left side, then rolled over to check the chamber
      pump: [[0, 0], [1.75, 0], [1.98, 0.55], [2.5, 0.6], [2.64, 0]],
      x: [[0, 0], [0.45, -0.02], [1.1, 0], [1.65, -0.19], [2.5, -0.21], [3.1, 0.01], [3.6, 0]],
      y: [[0, 0], [0.45, 0.07], [1.1, 0.085], [1.35, 0.05], [1.65, 0.075], [2.5, 0.085], [2.68, 0.06], [3.1, -0.02], [3.6, 0]],
      z: [[0, 0], [0.45, -0.03], [1.1, -0.04], [1.65, 0.02], [2.5, 0.04], [2.64, 0.01], [3.6, 0]],
      rx: [[0, 0], [0.45, 0.24], [1.1, 0.3], [1.65, 0.26], [2.5, 0.32], [2.66, 0.22], [3.15, -0.05], [3.6, 0]],
      ry: [[0, 0], [0.45, 0.62], [1.1, 0.72], [1.65, -0.85], [2.5, -0.95], [3.1, 0.03], [3.6, 0]],
      rz: [[0, 0], [0.45, -0.45], [1.1, -0.55], [1.65, 0.3], [2.5, 0.38], [2.66, 0.28], [3.15, -0.05], [3.6, 0]],
      at: [[1.86, 'rackBack'], [2.6, 'rackForward']] },
    null,
    { length: 4.3, // left side, the magazine comes out for a look, then the right side
      grab: [[0, 0], [0.75, 0], [1.1, 1], [2.72, 1], [3.1, 0]], mag: [[0, 0], [1.22, 0], [1.5, 1], [2.2, 1], [2.62, 0]], magOut: [[0, 0], [1.36, 0], [1.75, 1], [2.05, 1], [2.42, 0]],
      x: [[0, 0], [0.45, -0.02], [1.1, 0], [1.8, 0.05], [2.1, 0.05], [2.7, 0], [3.3, -0.16], [3.7, -0.16], [4.3, 0]],
      y: [[0, 0], [0.45, 0.07], [1.1, 0.09], [1.8, 0.075], [2.5, 0.08], [2.62, 0.1], [2.8, 0.07], [3.3, 0.08], [3.7, 0.08], [4.05, -0.015], [4.3, 0]],
      z: [[0, 0], [0.45, -0.03], [1.1, -0.02], [1.8, -0.04], [2.7, -0.02], [3.3, 0.03], [3.7, 0.03], [4.3, 0]],
      rx: [[0, 0], [0.45, 0.24], [1.1, 0.34], [1.8, 0.28], [2.5, 0.32], [2.64, 0.37], [3.3, 0.24], [3.7, 0.26], [4.05, -0.04], [4.3, 0]],
      ry: [[0, 0], [0.45, 0.62], [1.1, 0.5], [1.8, 0.42], [2.7, 0.45], [3.3, -0.75], [3.7, -0.82], [4.1, 0.03], [4.3, 0]],
      rz: [[0, 0], [0.45, -0.45], [1.1, -0.4], [1.8, -0.24], [2.7, -0.3], [3.3, 0.26], [3.7, 0.3], [4.1, -0.03], [4.3, 0]],
      at: [[1.22, 'magOut'], [2.54, 'magIn']] },
    { length: 3.7, // both sides, then the left hand draws the slide back to show the cartridge
      down: [[0, 0], [0.38, 1], [1.5, 1], [2.0, 0]], rack: [[0, 0], [1.5, 0], [2.0, 1], [2.58, 1], [3.0, 0]], pull: [[0, 0], [2.06, 0], [2.24, 0.85], [2.52, 0.85], [2.6, 1], [3.1, 1]], slide: [[0, 0], [2.06, 0], [2.24, 0.85], [2.52, 0.85], [2.57, 0]],
      x: [[0, 0], [0.4, -0.1], [0.85, -0.09], [1.3, -0.11], [1.6, -0.1], [2.1, -0.12], [2.5, -0.12], [3.2, -0.01], [3.7, 0]],
      y: [[0, 0], [0.4, 0.09], [0.85, 0.1], [1.3, 0.09], [1.6, 0.085], [2.1, 0.06], [2.5, 0.06], [2.64, 0.045], [3.3, -0.012], [3.7, 0]],
      z: [[0, 0], [0.4, 0.06], [0.85, 0.07], [1.3, 0.13], [1.6, 0.12], [2.1, 0.0], [2.24, 0.02], [2.5, 0.02], [2.62, -0.02], [3.7, 0]],
      rx: [[0, 0], [0.4, 0.28], [0.85, 0.32], [1.3, 0.38], [1.6, 0.36], [2.1, 0.16], [2.5, 0.18], [2.64, 0.08], [3.3, -0.03], [3.7, 0]],
      ry: [[0, 0], [0.4, 0.85], [0.85, 0.95], [1.3, -0.68], [1.6, -0.74], [2.1, 0.32], [2.5, 0.36], [3.3, 0.02], [3.7, 0]],
      rz: [[0, 0], [0.4, -0.25], [0.85, -0.3], [1.3, 0.25], [1.6, 0.3], [2.1, -0.3], [2.5, -0.34], [3.3, 0.03], [3.7, 0]],
      at: [[2.1, 'slideBack'], [2.53, 'slideForward']] },
    { length: 3.4, // left side, then broken open to see both shells, and flicked shut
      barrels: [[0, 0], [1.32, 0], [1.55, 1], [2.3, 1], [2.47, 0]], lever: [[0, 0], [1.2, 0], [1.3, 1], [2.4, 1], [2.48, 0]],
      x: [[0, 0], [0.45, -0.02], [1.05, 0], [1.6, -0.08], [2.3, -0.09], [2.9, 0], [3.4, 0]],
      y: [[0, 0], [0.45, 0.07], [1.05, 0.085], [1.35, 0.05], [1.6, 0.05], [2.3, 0.06], [2.46, 0.085], [2.62, 0.01], [3, -0.01], [3.4, 0]],
      z: [[0, 0], [0.45, -0.03], [1.05, -0.04], [1.6, 0.04], [2.3, 0.06], [2.5, 0], [3.4, 0]],
      rx: [[0, 0], [0.45, 0.24], [1.05, 0.3], [1.35, 0.24], [1.6, 0.34], [2.3, 0.4], [2.46, 0.34], [2.7, -0.03], [3.4, 0]],
      ry: [[0, 0], [0.45, 0.62], [1.05, 0.72], [1.6, 0.16], [2.3, 0.2], [2.9, 0.02], [3.4, 0]],
      rz: [[0, 0], [0.45, -0.45], [1.05, -0.55], [1.6, -0.24], [2.3, -0.3], [2.5, -0.14], [2.8, 0.05], [3.4, 0]],
      at: [[1.24, 'breakOpen'], [2.43, 'snapShut']] },
    null,
    { length: 4.4, // left side, then rolled over, the bolt half open to check the chamber
      work: [[0, 0], [1.55, 0], [1.9, 1], [3.1, 1], [3.45, 0]], lift: [[0, 0], [1.92, 0], [2.1, 1], [2.86, 1], [3.02, 0]], bolt: [[0, 0], [2.1, 0], [2.32, 0.75], [2.62, 0.75], [2.8, 0]],
      x: [[0, 0], [0.5, -0.02], [1.15, 0], [1.85, -0.13], [2.9, -0.14], [3.7, 0], [4.4, 0]],
      y: [[0, 0], [0.5, 0.07], [1.15, 0.085], [1.5, 0.06], [1.85, 0.075], [2.35, 0.085], [2.85, 0.07], [3.7, -0.012], [4.4, 0]],
      z: [[0, 0], [0.5, -0.02], [1.15, -0.03], [1.85, 0.0], [2.32, 0.02], [2.62, 0.02], [2.82, -0.01], [4.4, 0]],
      rx: [[0, 0], [0.5, 0.22], [1.15, 0.28], [1.85, 0.2], [2.35, 0.26], [2.85, 0.2], [3.7, -0.03], [4.4, 0]],
      ry: [[0, 0], [0.5, 0.58], [1.15, 0.68], [1.85, -0.5], [2.9, -0.6], [3.7, 0.02], [4.4, 0]],
      rz: [[0, 0], [0.5, -0.4], [1.15, -0.5], [1.85, 0.2], [2.9, 0.28], [3.7, -0.03], [4.4, 0]],
      at: [[1.93, 'boltUp'], [2.11, 'boltBack'], [2.67, 'boltForward'], [2.9, 'boltDown']] },
  ],
};
const faster = (c, by) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, k === 'length' ? v * by : v.map(([t, ...rest]) => [t * by, ...rest])]));
CLIPS.cycles = { 7: CLIPS.cycle, 10: faster(CLIPS.cycle, 0.66) };
CLIPS.draw[10] = faster(CLIPS.draw[7], 0.82);
CLIPS.inspect[10] = { length: 4, // tipped up to show the wood, turned over, then the bolt is drawn all the way for a look at the cartridge
  work: [[0, 0], [1.75, 0], [2.08, 1], [3.05, 1], [3.36, 0]], lift: [[0, 0], [2.1, 0], [2.24, 1], [2.84, 1], [2.98, 0]], bolt: [[0, 0], [2.24, 0], [2.42, 1], [2.62, 1], [2.78, 0]],
  x: [[0, 0], [0.5, -0.05], [1.2, -0.03], [1.95, -0.1], [2.85, -0.11], [3.5, 0], [4, 0]],
  y: [[0, 0], [0.5, 0.08], [1.2, 0.1], [1.6, 0.06], [2, 0.07], [2.45, 0.085], [2.85, 0.06], [3.5, -0.012], [4, 0]],
  z: [[0, 0], [0.5, 0.0], [1.2, -0.03], [2, 0], [2.42, 0.025], [2.62, 0.025], [2.8, -0.015], [4, 0]],
  rx: [[0, 0], [0.5, 0.34], [1.2, 0.42], [2, 0.16], [2.45, 0.22], [2.85, 0.12], [3.5, -0.03], [4, 0]],
  ry: [[0, 0], [0.5, 0.7], [1.2, 0.8], [2, -0.2], [2.85, -0.28], [3.5, 0.02], [4, 0]],
  rz: [[0, 0], [0.5, -0.3], [1.2, -0.42], [2, -0.3], [2.85, -0.34], [3.5, 0.03], [4, 0]],
  at: [[2.1, 'boltUp'], [2.25, 'boltBack'], [2.66, 'boltForward'], [2.86, 'boltDown']] };
// The rack after a shotgun blast has to end before the 0.9 s cooldown does.
const RACK = { back: 0.2, open: 0.32, close: 0.39, shut: 0.5 };
const PUMP_WAY = 0.135, COCKED = 0.5, SLIDE_WAY = 0.085, BREAK = -0.58;
const SQUEEZE = [0.12, 0.24, 0.14];
const MOVES = ['x', 'y', 'z', 'rx', 'ry', 'rz'], PARTS = ['spin', 'open', 'pump', 'slide', 'bolt', 'barrels', 'lever', 'push', 'mag', 'magOut', 'pull', 'down', 'grab', 'rack', 'load', 'work', 'lift'], TRACKS = [...MOVES, ...PARTS];

// ---------- left hand ----------
// Keys are [seconds, pose]: position, then where the thumb and the knuckles point, then curls thumb to little finger.
const left = (position, thumb, knuckles, curls) => pose(position, thumb.map((v) => -v), knuckles, curls);
const FIST = [1.3, 1, 1, 1, 1] /* a thumb past 1 closes over the fingers */, AWAY = left([-0.46, -0.62, -0.2], [-0.2, 0.9, 0.3], [0.2, 0.5, -0.85], [0.6, 0.75, 0.8, 0.85, 0.9]);
const DOWN = left([-0.1, -0.6, -0.42], [-0.3, 0.7, 0.3], [0.45, 0.7, -0.5], [0.7, 0.45, 0.45, 0.6, 0.65]);
const PUNCH = { from: left([-0.36, -0.33, -0.16], [-0.5, 0.85, 0], [0.25, 0.25, -0.95], FIST), keys: [
  [0.045, left([-0.2, -0.2, -0.36], [-0.1, 0.99, 0], [0.32, 0.24, -0.92], FIST)],
  [0.08, left([-0.07, -0.1, -0.5], [0.62, 0.77, 0.1], [0.3, 0.26, -0.92], FIST)],
  [0.125, left([-0.05, -0.09, -0.525], [0.72, 0.68, 0.1], [0.27, 0.22, -0.94], FIST)],
  [0.2, left([-0.13, -0.14, -0.45], [0.3, 0.94, 0.1], [0.3, 0.25, -0.92], [1.2, 0.95, 0.95, 0.97, 0.97])],
  [0.32, left([-0.3, -0.28, -0.36], [0, 0.99, 0.1], [0.3, 0.3, -0.9], [0.7, 0.75, 0.8, 0.85, 0.9])],
  [0.48, AWAY],
] };
const TOSS = { from: left([-0.3, -0.34, -0.42], [0.2, 0.9, 0.4], [0.5, 0.1, -0.86], [0.9, 0.75, 0.85, 0.9, 0.95]), keys: [
  [0.05, left([-0.2, -0.2, -0.53], [0.12, 0.98, 0.1], [0.55, -0.14, -0.82], [1.05, 0.72, 0.85, 0.9, 0.95])], // the thumb is loaded under the index finger
  [0.09, left([-0.185, -0.135, -0.54], [0.05, 0.9, 0.42], [0.5, 0.2, -0.84], [-0.1, 0.62, 0.8, 0.88, 0.92])], // and snaps up
  [0.16, left([-0.18, -0.1, -0.535], [0, 0.82, 0.57], [0.46, 0.42, -0.78], [-0.5, 0.45, 0.68, 0.78, 0.85])],
  [0.31, left([-0.19, -0.12, -0.52], [0, 0.88, 0.47], [0.46, 0.34, -0.82], [-0.2, 0.42, 0.6, 0.7, 0.78])],
  [0.6, AWAY],
] };

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
const asJoints = (curls) => FINGERS.map((f) => [0, 1, 2].map((i) => curls[f][i] ?? curls[f]));
const asCurls = (list) => Object.fromEntries(FINGERS.map((f, i) => [f, list[i]]));

export function createViewModel(gunScene, reflections) {
  const mount = new THREE.Group(); // carries the weapon through all layers of motion
  mount.scale.setScalar(SCALE);
  mount.rotation.order = 'YXZ';
  gunScene.add(mount);
  const guns = buildWeapons(mount, reflections, true), parts = guns.map((g) => g.userData), [revolver, shotgun, , rifle, eagle, double, , sniper] = parts;
  const right = createHand(1, reflections), support = createHand(-1, reflections); // the same two hands hold every gun
  right.side = 1; support.side = -1;
  for (const { grip } of parts) if (grip) { grip.joints = asJoints(grip.curls); hold(right, grip); grip.p = right.group.position.clone(); grip.q = right.group.quaternion.clone(); }
  // where the left hand holds on, relative to the part it holds
  const holding = (grip) => { hold(support, grip).group.updateMatrix(); return Object.assign(grip, { matrix: support.group.matrix.clone(), joints: asJoints(grip.curls) }); };
  for (const [i, g] of parts.entries()) { if (g.support) { g.support.on ??= guns[i]; holding(g.support); } if (g.reach) Object.values(g.reach).forEach(holding); }
  support.group.scale.setScalar(1.35 * SCALE);
  gunScene.add(support.group);
  const thrown = guns.map((_, i) => Array.from({ length: SPENT[i]?.most ?? 0 }, () => {
    const o = parts[i].spent.clone();
    o.scale.setScalar(SCALE);
    o.visible = false;
    gunScene.add(o);
    return { o, v: new THREE.Vector3(), life: 0 };
  }));

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const layers = FEEL.map((f) => ({ sway: springs(...f.sway), body: springs(...f.body), recoil: springs(...f.recoil), loose: springs(...(f.at[0] < 0.2 ? LOOSE_LONG : LOOSE)) }));
  const drum = springs([7, 7], [0.36, 0.36]), elbowLag = springs([2.4, 2.4], [0.5, 0.5]);
  let time = 0, weapon = -1, stride = 0, pace = 0, clicks = 0, sinceShot = 9, cocked = true, racked = true, emptied = true, climb = 0, run = 0, fidget = 3;
  const fingers = Array.from({ length: 5 }, () => [0, 0, 0]), slow = new Array(6).fill(0);
  let clip = null, clipAt = 0, loading = false; // loading: the left hand carries two shells
  const track = {}, remains = {}; // where every track is now, and what is left of a clip that was cut short
  for (const name of TRACKS) track[name] = remains[name] = 0;
  let grounded = true, fallSpeed = 0, last = null;
  const smoothed = [0, 0, 0];
  let leftClip = null, leftAt = 0, leftLive = [...AWAY], leftSpeed = new Array(13).fill(0), reach = 0;

  // ---------- forearms ----------
  // The hand goes where the gun goes, but the forearm keeps pointing back at an elbow that moves later and less.
  const wrist = new THREE.Vector3(), dir = new THREE.Vector3(), ahead = new THREE.Vector3(0, 0, 1), turn = new THREE.Quaternion(), aim = new THREE.Quaternion();
  const shoulderSide = new THREE.Vector3(), scratch = new THREE.Vector3();
  function wristAt(hand) {
    hand.group.updateWorldMatrix(true, false);
    return wrist.set(0, 0, 0.05).applyMatrix4(hand.group.matrixWorld);
  }
  function restElbow(hand) {
    wristAt(hand);
    dir.set(0, 0, 1).applyQuaternion(hand.bones.wrist.quaternion).multiply(new THREE.Vector3(hand.side, 1, 1)).transformDirection(hand.group.matrixWorld);
    return wrist.clone().addScaledVector(dir, 0.36);
  }
  function aimForearm(hand, elbow, limit, strength = 1) {
    dir.subVectors(elbow, wristAt(hand)).normalize().applyQuaternion(hand.group.getWorldQuaternion(turn).invert());
    dir.x *= hand.side;
    const angle = Math.acos(clamp(dir.z, -1, 1)) * strength, k = Math.min(angle, limit);
    hand.bones.wrist.quaternion.setFromAxisAngle(scratch.crossVectors(ahead, dir).normalize(), k);
  }
  for (const { anim } of parts) if (anim) { anim.hand.side = 1; if (anim.left) anim.left.side = -1; }
  const blade = () => parts[weapon]?.anim; // the knife in hand
  const place = ([x, y, z, rx, ry, rz]) => { mount.position.set(x, y, z); mount.rotation.set(rx, ry, rz); };
  const elbows = guns.map((g, i) => {
    place(FEEL[i].at);
    const { anim, grip } = parts[i];
    if (anim) { anim.update(0, false, false); anim.update(2, false, false); anim.stow(); } else g.add(hold(right, grip).group);
    return FEEL[i].elbow ? new THREE.Vector3(...FEEL[i].elbow) : restElbow(anim?.hand ?? right);
  });
  for (const { anim } of parts) if (anim?.left) anim.leftElbow = restElbow(anim.left);
  const LEFT_ELBOW = new THREE.Vector3(-0.32, -0.4, -0.1), SUPPORT_ELBOW = new THREE.Vector3(-0.3, -0.58, -0.42);

  // ---------- revolver on the finger ----------
  const GUARD = new THREE.Vector3(0, -0.064, -0.045);
  const POINTING = [[0.95, 0.75, 0.6], [0.2, 0.26, 0.16], [0.86, 0.8, 0.8], [0.9, 0.85, 0.85], [0.92, 0.9, 0.9]];
  hold(right, revolver.grip);
  const held = { p: right.group.position.clone(), q: right.group.quaternion.clone() }, hung = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  { // fingers to the left through the guard, thumb up
    const { group, bones, pose: curl } = right;
    const z = new THREE.Vector3(1, -0.1, 0.22).normalize(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
    hung.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
    curl(asCurls(POINTING));
    const p = bones.index3.position.clone().multiplyScalar(0.45);
    for (let o = bones.index2; o !== group; o = o.parent) { o.updateMatrix(); p.applyMatrix4(o.matrix); }
    hung.p.copy(GUARD).sub(p.multiplyScalar(1.35).applyQuaternion(hung.q));
  }
  // ---------- the bolt of both rifles with a scope ----------
  hold(right, sniper.grip);
  const gripped = { p: right.group.position.clone(), q: right.group.quaternion.clone() }, onKnob = new THREE.Vector3(), knobTurn = new THREE.Quaternion(), BOLT_UP = 1.15, BOLT_WAY = 0.1;
  const KNOB = { off: new THREE.Vector3(0.028, -0.02, 0.083), turn: [new THREE.Euler(0.1, 0.2, -0.75), new THREE.Euler(0.1, 0.25, -0.25)].map((e) => new THREE.Quaternion().setFromEuler(e)) };
  const KNOB_CURLS = [[0.75, 0.5, 0.5], [0.85, 0.95, 0.6], [0.9, 0.95, 0.65], [0.95, 0.95, 0.7], [1, 0.95, 0.7]];
  function workBolt(work, lift, pull) {
    const { bolt, knob } = parts[weapon];
    bolt.rotation.z = lift * BOLT_UP;
    bolt.position.z = pull * BOLT_WAY;
    knobTurn.slerpQuaternions(...KNOB.turn, lift);
    onKnob.fromArray(knob).applyAxisAngle(ahead, bolt.rotation.z).add(bolt.position).add(scratch.copy(KNOB.off).applyQuaternion(knobTurn));
    right.group.position.lerpVectors(gripped.p, onKnob, work);
    right.group.position.x += work * (1 - work) * 0.14; // around the stock, not through it
    right.group.quaternion.slerpQuaternions(gripped.q, knobTurn, work);
  }
  function spinGun(spin, open) {
    const { body } = revolver;
    right.group.position.lerpVectors(held.p, hung.p, open);
    right.group.quaternion.slerpQuaternions(held.q, hung.q, open);
    const a = spin * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    body.rotation.x = a;
    body.position.set(0, GUARD.y - (GUARD.y * c - GUARD.z * s), GUARD.z - (GUARD.y * s + GUARD.z * c));
  }

  // A new clip starts from wherever the old one was, and the difference fades out.
  function play(next) {
    track.spin -= Math.round(track.spin);
    clip = next;
    clipAt = 0;
    for (const name of TRACKS) remains[name] = track[name] - curve(next?.[name], 0);
  }
  const events = {
    turnDrum() { clicks++; sfx.play('cock'); },
    eject() { double.shells.visible = false; throwOut(-1); throwOut(1); },
    fresh() { loading = true; },
    letGo() { loading = false; },
    case() { throwOut(); },
  };

  function throwOut(side = 0) {
    const { from, speed, stray } = SPENT[weapon], t = thrown[weapon].reduce((a, b) => (b.life < a.life ? b : a));
    guns[weapon].updateWorldMatrix(true, false);
    t.o.position.set(from[0] + side * 0.02, from[1], from[2]).applyMatrix4(guns[weapon].matrixWorld);
    t.o.quaternion.copy(mount.quaternion);
    if (weapon === 1 || weapon === 5) t.o.rotateX(Math.PI / 2); // shells are modelled standing up
    t.v.set(speed[0] + rnd(stray) + side * 0.15, speed[1] + rnd(stray), speed[2] + rnd(stray));
    t.life = 0.7;
  }

  function update(cam, dt) {
    time += dt;
    sinceShot += dt;
    if (cam.weapon !== weapon) {
      weapon = cam.weapon;
      sinceShot = 9;
      cocked = racked = emptied = true;
      loading = false;
      climb = 0;
      play(CLIPS.draw[weapon]);
      if (blade()?.punch) leftClip = null;
      for (const name of TRACKS) remains[name] = 0;
      if (!blade()) { guns[weapon].add(hold(right, parts[weapon].grip).group); if (double.shells) double.shells.visible = true; }
      for (const l of Object.values(layers[weapon])) { l.x.fill(0); l.v.fill(0); }
      if (!blade()) layers[weapon].loose.push([-0.12, 0.3, -0.1, 0.9, -0.5, 0.8]); // it swings up into the hands
      run = 0;
    }
    const feel = FEEL[weapon], gun = parts[weapon], long = !!gun.support && !gun.support.cup, { sway, body, recoil, loose } = layers[weapon], gentle = calm.matches ? 0.35 : 1, ease = (rate) => 1 - Math.exp(-rate * dt);

    // ---------- what the player's body does ----------
    const now = [cam.x, cam.y, cam.z, cam.yaw, cam.pitch];
    last ??= now;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), over = 1 / Math.max(dt, 0.002);
    const yawRate = clamp(wrap(cam.yaw - last[3]) * over, -9, 9), pitchRate = clamp((cam.pitch - last[4]) * over, -7, 7);
    let mx = now[0] - last[0], mz = now[2] - last[2];
    if (Math.hypot(mx, mz) > 4) mx = mz = 0; // respawned
    last = now;
    const sin = Math.sin(cam.yaw), cos = Math.cos(cam.yaw);
    const velocity = [clamp((mx * cos - mz * sin) * over, -50, 50), clamp(cam.vy, -40, 40), clamp((mx * sin + mz * cos) * over, -50, 50)]; // right, up, back
    // the part of the speed the arms have not caught up with yet
    const drag = velocity.map((v, i) => { smoothed[i] += (v - smoothed[i]) * ease(i === 1 ? 3.5 : 6); return clamp(v - smoothed[i], -26, 26) * feel.weight * gentle; });

    // looking around: the gun is dragged along, muzzle last
    const w = feel.weight * gentle;
    sway.to([yawRate * 0.0085 * w, -pitchRate * 0.007 * w, 0, -pitchRate * 0.021 * w, -yawRate * 0.026 * w, -yawRate * 0.022 * w], dt);

    const riding = cam.slide && !cam.ground, sliding = cam.slide && cam.ground, air = !cam.ground && !cam.slide;
    const fast = Math.min(1, Math.max(0, cam.speed - 16) / 24), strafe = clamp(smoothed[0] / 14, -1, 1), punching = leftClip?.source === PUNCH && leftAt < 0.26 ? 1 : 0;
    if (cam.ground && !grounded) { // the arms sink on landing and the muzzle nods
      const hit = Math.min(1, fallSpeed / 34) * gentle;
      loose.push([0, -0.5 * hit, 0.12 * hit, -1.1 * hit, 0.3 * hit, (long ? 0.9 : -0.9) * hit]);
      body.push([0, -1.9 * hit, 0.4 * hit, -3.4 * hit * w, rnd(0.6) * hit, (long ? 1.5 : 2.2) * hit]);
    }
    if (!cam.ground && grounded && cam.vy > 5) body.push([0, -0.5, 0.15, 1.1, 0, -0.7].map((v) => v * gentle));
    grounded = cam.ground;
    fallSpeed = Math.max(0, -cam.vy);
    const lift = air ? clamp(-cam.vy * 0.0022, -0.035, 0.05) * gentle : 0; // weightless in the air
    const goal = [
      -drag[0] * 0.0042 - (sliding ? 0.035 : 0) - (riding ? 0.05 : 0) + punching * 0.045,
      -drag[1] * 0.0022 + lift - (sliding ? 0.022 : 0) + (riding ? 0.03 : 0) - punching * 0.02,
      -drag[2] * 0.004 + fast * 0.035 + (sliding ? 0.03 : 0) + punching * 0.05,
      -drag[2] * 0.008 - lift * 1.5 + (air ? 0.05 : 0) + (sliding ? 0.07 : 0) + (riding ? 0.13 : 0) + drag[1] * 0.0035 - (long ? punching * 0.1 : 0),
      drag[0] * 0.01 + (sliding ? 0.06 : 0) - punching * 0.16,
      -drag[0] * 0.014 - strafe * 0.075 + (sliding ? 0.34 : 0) + (riding ? 0.46 : 0) + (air ? 0.03 : 0) - punching * 0.12,
    ];
    body.to(goal, dt);
    recoil.to(null, dt);
    // the weight of the gun comes after the arms: it swings out of a turn, hangs into a strafe and goes on a little after you stop
    slow[0] = (yawRate * 0.0042 - strafe * 0.011 - drag[0] * 0.0012) * w;
    slow[1] = (-pitchRate * 0.003 - Math.abs(strafe) * 0.006) * w - cam.pitch * 0.012 * gentle;
    slow[2] = Math.abs(yawRate) * 0.0022 * w - drag[2] * 0.0014 * w;
    slow[3] = (-pitchRate * 0.009 + drag[2] * 0.003) * w + cam.pitch * 0.03 * gentle;
    slow[4] = (-yawRate * 0.011 + strafe * 0.022) * w;
    slow[5] = (-yawRate * 0.014 - strafe * 0.045) * w;
    loose.to(slow, dt);

    // ---------- walking and breathing ----------
    pace += ((cam.ground && !cam.slide ? Math.min(1, cam.speed / 15) : 0) - pace) * ease(cam.ground ? 9 : 6);
    stride += dt * lerp(7.5, 10.8, pace) * (pace > 0.02 ? 1 : 0);
    const p = pace * gentle, heavy = long ? 1.15 : 1;
    // a figure of eight; the wrist follows a little later, and each foot lands with a small jolt
    const jolt = Math.max(0, Math.sin(stride * 2 + 0.5)) ** 6;
    const bob = [
      Math.sin(stride) * 0.019 * p, (Math.sin(stride * 2) * 0.0095 - jolt * 0.005) * p * heavy, Math.cos(stride * 2 - 0.4) * 0.006 * p,
      (Math.sin(stride * 2 - 0.9) * 0.021 - jolt * 0.012) * p, Math.sin(stride - 0.7) * 0.03 * p, Math.cos(stride - 0.5) * 0.034 * p * heavy,
    ];
    // carried at full speed, and back up at once to shoot
    const running = pace > 0.5 && sinceShot > 0.7 && !clip ? (pace - 0.5) * 2 * gentle : 0, carry = long ? RUN_LONG : RUN;
    run += (running - run) * ease(running > run ? 3.5 : sinceShot < 0.7 ? 20 : 8);
    const s = (f, o = 0) => Math.sin(time * f + o) * (1 - 0.6 * p) * gentle, breath = s(1.55) + 0.25 * s(3.1, 0.8);
    const idle = [s(0.61, 1) * 0.0022, breath * 0.0032, s(0.83) * 0.0018, breath * 0.0045 + s(2.3, 2) * 0.0016, s(0.73, 4) * 0.006, s(0.49, 2) * 0.008];

    // ---------- clip ----------
    if (clip) {
      if ((cam.dash || cam.slide) && CLIPS.inspect.includes(clip)) play(null);
      const before = clipAt;
      clipAt += dt;
      for (const [t, name] of clip?.at ?? []) if (before < t && clipAt >= t) (events[name] ?? (() => sfx.play(name)))();
      if (clipAt >= clip?.length) clip = null;
    }
    const fade = Math.exp(-26 * dt);
    for (const name of TRACKS) track[name] = (clip ? curve(clip[name], clipAt) : 0) + (remains[name] *= fade);
    const offset = MOVES.map((name) => track[name]);

    // ---------- after a shot ----------
    const squeeze = 1 - smoothstep(sinceShot, 0.03, 0.17);
    let curls = gun.grip ? fingers : null;
    if (curls) {
      gun.trigger.rotation.x = squeeze * -0.24;
      // now and then the fingers let go a little, one after the other, and close again. They clamp down for a shot
      fidget += dt;
      if (sinceShot < 0.3) fidget = -2.5;
      if (fidget > 1.1) fidget = -3.2 - Math.random() * 4;
      const clamped = sinceShot < 0.3 ? Math.sin(Math.min(1, sinceShot / 0.3) * Math.PI) * 0.035 : 0;
      for (let f = 0; f < 5; f++) {
        const t = clamp((fidget - (4 - f) * 0.1) / 0.6, 0, 1), open = f === 1 ? 0 : Math.sin(t * Math.PI) ** 2 * (f ? 0.13 : 0.07) * gentle;
        for (let i = 0; i < 3; i++) curls[f][i] = gun.grip.joints[f][i] - open * (i ? 0.7 : 1) + (f === 1 ? SQUEEZE[i] * squeeze : f ? clamped : 0);
      }
      right.group.position.copy(gun.grip.p);
      right.group.quaternion.copy(gun.grip.q);
    }
    if (weapon === 0) {
      if (!cocked && sinceShot > 0.13) { cocked = true; clicks++; }
      // the hammer falls at once, then the thumb drags it back while the cylinder turns
      const thumbing = smoothstep(sinceShot, 0.07, 0.13) * (1 - smoothstep(sinceShot, 0.24, 0.36)), back = smoothstep(sinceShot, 0.12, 0.22);
      revolver.hammer.rotation.x = sinceShot < 0.12 ? 0 : COCKED * back + 0.16 * Math.sin(back * Math.PI);
      revolver.drum.rotation.z = drum.to([clicks * Math.PI / 3], dt)[0];
      const open = smoothstep(track.open, 0, 1);
      spinGun(track.spin, open);
      curls = curls.map((c, i) => mix(c, POINTING[i], open));
      curls[0] = mix(curls[0], [0.35, 0.25, 0.15], thumbing);
    } else if (weapon === 1) {
      const { back, open, close, shut } = RACK;
      const pumped = Math.max(track.pump, sinceShot < close ? smoothstep(sinceShot, back, open) : 1 - smoothstep(sinceShot, close, shut));
      if (!emptied && sinceShot > open - 0.02) { emptied = true; throwOut(); sfx.play('rackBack'); body.push([0, -0.12, 0.75, 0.9, 0.2, -1.2]); }
      if (!racked && sinceShot > shut - 0.02) { racked = true; sfx.play('rackForward'); body.push([0, 0.1, -0.85, -1.3, -0.1, 1.3]); }
      shotgun.pump.position.z = pumped * PUMP_WAY;
      shotgun.bolt.position.z = pumped * 0.085;
      const arc = smoothstep(sinceShot, 0.12, open) * (1 - smoothstep(sinceShot, close, 0.68)); // the gun tips up into the rack
      offset[0] += arc * 0.02; offset[1] += arc * 0.025; offset[3] += arc * 0.17; offset[4] += arc * 0.2; offset[5] -= arc * 0.24;
    } else if (weapon === 3) {
      if (!emptied && sinceShot > 0.02) { emptied = true; throwOut(); }
      rifle.bolt.position.z = 0.09 * Math.max(track.bolt, smoothstep(sinceShot, 0, 0.03) * (1 - smoothstep(sinceShot, 0.035, 0.075)));
      rifle.mag.position.set(-0.13 * track.magOut, 0.17 * track.magOut - 0.2 * track.mag, 0.02 * track.magOut);
      rifle.mag.rotation.set(0.2 * track.magOut, 0.5 * track.magOut, -0.35 * track.magOut);
    } else if (weapon === 4) {
      if (!emptied && sinceShot > 0.03) { emptied = true; throwOut(); }
      const back = Math.max(track.slide, smoothstep(sinceShot, 0, 0.045) * (1 - smoothstep(sinceShot, 0.07, 0.15)));
      eagle.slide.position.z = back * SLIDE_WAY;
      eagle.pull.position.z = track.pull * SLIDE_WAY;
      eagle.hammer.rotation.x = 0.75 * smoothstep(back, 0, 0.35); // the slide rides over it
    } else if (weapon === 5) {
      double.barrels.rotation.x = BREAK * track.barrels;
      double.lever.rotation.y = -0.55 * track.lever;
      double.slot.position.z = clip === CLIPS.reload ? 0.085 * track.push : 0;
    }
    else if (WEAPONS[weapon].scope) {
      const work = smoothstep(track.work, 0, 1);
      workBolt(work, track.lift, track.bolt);
      curls = curls.map((c, i) => mix(c, KNOB_CURLS[i], work).map((v) => v * (1 - 0.9 * work * (1 - work)))); // open on the way
    }
    if (curls) {
      right.pose(asCurls(curls));
      // the gun turns in the hand first, then the wrist breaks
      const held = 1 - Math.max(track.open, track.work), give = clamp(recoil.x[3] * GIVE[weapon][1], -0.03, 0.085);
      right.group.rotateX(-give * held);
      right.group.rotateY(clamp(sway.x[4] * 0.12, -0.03, 0.03) * held);
    }
    climb *= Math.exp(-(sinceShot > 0.14 ? 9 : 2.5) * dt);
    offset[3] += climb; offset[1] += climb * 0.12; offset[2] += climb * 0.25;

    const ads = WEAPONS[weapon].scope ? cam.ads ?? 0 : 0, tilt = ads * (1 - ads); // on the way up the gun leans in a little
    const up = Math.min(1, ads / 0.7), eye = up * (2 - up); // in front of the eye before the scope's picture appears
    place(feel.at.map((v, i) => lerp(v, AIM[i], eye) + (1 - eye) * (sway.x[i] + body.x[i] + recoil.x[i] + loose.x[i] + carry[i] * run + bob[i] + idle[i] + offset[i]) - (i === 5 ? tilt * 0.35 : i === 1 ? tilt * 0.06 : 0)));
    elbowLag.to([0, 1, 2].map((i) => sway.x[i] * 0.5 + body.x[i] * 0.6 + recoil.x[i] * 0.45 + loose.x[i] * 0.5 + carry[i] * run * 0.5 + bob[i] * 0.4 + offset[i] * 0.45), dt);
    shoulderSide.copy(elbows[weapon]).add(scratch.fromArray(elbowLag.x));

    const knife = gun.anim;
    for (const { anim } of parts) if (anim && anim !== knife) anim.stow();
    knife?.update(dt, cam.ground && cam.speed < 1, cam.dash);
    guns.forEach((g, i) => { g.visible = i === weapon && ads <= 0.93; });
    if (knife) aimForearm(knife.hand, shoulderSide, 0.55, 0.6);
    if (knife?.left) aimForearm(knife.left, elbow.copy(knife.leftElbow).add(scratch.fromArray(elbowLag.x)), 0.55, 0.6);
    else aimForearm(right, shoulderSide, 1.05);
    moveLeft(dt);
    if (ads > 0.93) support.group.visible = false;

    for (const list of thrown) for (const t of list) {
      t.o.visible = t.life > 0;
      if (!t.o.visible) continue;
      t.life -= dt;
      t.v.y -= 6.5 * dt;
      t.o.position.addScaledVector(t.v, dt);
      t.o.rotateX(dt * 17);
      t.o.rotateZ(dt * 6);
    }
  }

  // ---------- left hand: on the gun, or away to punch and toss ----------
  const grip = new THREE.Matrix4(), gp = new THREE.Vector3(), gq = new THREE.Quaternion(), gs = new THREE.Vector3(), elbow = new THREE.Vector3(), gripElbow = new THREE.Vector3();
  const to = new THREE.Vector3(), toQ = new THREE.Quaternion();
  let gripCurls = null;
  const awayJoints = asJoints(asCurls(DOWN.slice(8)));
  // The hand on its way from place to place: gp, gq, gripElbow and gripCurls. False when it has nothing to do here.
  function findGrip({ support: home, reach: places, anim }) {
    if (anim?.left) { // a melee weapon that brings its own left hand
      anim.left.group.matrixWorld.decompose(gp, gq, gs);
      gripCurls = anim.leftCurls;
      gripElbow.copy(anim.leftElbow);
      return true;
    }
    const visit = (k, place) => {
      if (place) { place.on.updateWorldMatrix(true, false); grip.multiplyMatrices(place.on.matrixWorld, place.matrix).decompose(to, toQ, gs); } else { to.fromArray(DOWN); toQ.fromArray(DOWN, 3); }
      const joints = place?.joints ?? awayJoints;
      gripElbow.lerp(place?.elbow ? scratch.fromArray(place.elbow) : SUPPORT_ELBOW, k);
      if (k >= 1) { gp.copy(to); gq.copy(toQ); gripCurls = joints; return; }
      const bow = k * (1 - k); // around the gun, not through it
      gp.lerp(to, k); gp.x -= bow * 0.2; gp.y -= bow * 0.12;
      gq.slerp(toQ, k);
      const open = bow * 1.2;
      gripCurls = gripCurls.map((c, i) => c.map((v, j) => lerp(v, joints[i][j], k) * (1 - open))); // the fingers open on the way
    };
    gripElbow.copy(SUPPORT_ELBOW);
    visit(1, home);
    let here = !!home;
    if (track.down > 0.001) { visit(Math.min(1, track.down), null); here = true; }
    for (const name in places) if (track[name] > 0.001) { visit(Math.min(1, track[name]), places[name]); here = true; }
    return here;
  }
  function moveLeft(dt) {
    const { group } = support, onGun = findGrip(parts[weapon]);
    if (leftClip) {
      const before = leftLive;
      leftAt += dt;
      leftLive = sample(leftClip, leftAt, new Array(13));
      if (dt > 0) leftSpeed = leftLive.map((v, c) => (v - before[c]) / dt);
      const end = leftClip.times.at(-1);
      reach = onGun ? 1 - smoothstep(leftAt, end * 0.42, end * 0.9) : 1; // back to the gun rather than out of sight
      if (leftAt >= end) { leftClip = null; reach = 0; }
    } else reach = 0;
    const { left: own } = blade() ?? {};
    if (own) own.group.visible = !leftClip;
    group.visible = !!leftClip || (onGun && !own);
    if (double.shells && weapon === 5) carryShells();
    if (!group.visible) return;
    const tight = smoothstep(leftLive[8], 0.95, 1.25);
    const curls = reach ? gripCurls.map((c, i) => mix(c, [0, 1, 2].map((j) => Math.min(1.1, leftLive[8 + i]) * (i && !j ? 1 + 0.22 * tight : 1)), reach)) : gripCurls;
    support.pose({ ...asCurls(curls), clench: tight * reach });
    group.position.fromArray(leftLive);
    group.quaternion.fromArray(leftLive, 3);
    if (onGun) { group.position.lerp(gp, 1 - reach); group.quaternion.slerp(gq, 1 - reach); }
    elbow.copy(LEFT_ELBOW).lerp(gripElbow, onGun ? 1 - reach : 0).add(scratch.fromArray(elbowLag.x));
    aimForearm(support, elbow, 0.95);
  }
  // New shells stay between the fingers until they are in the chambers.
  const inHand = new THREE.Matrix4(), size = new THREE.Vector3(1.35 * SCALE, 1.35 * SCALE, 1.35 * SCALE);
  function carryShells() {
    const { shells, slot, reach: { load } } = double;
    if (!loading) { shells.position.set(0, 0, 0); shells.quaternion.identity(); } else {
      inHand.compose(gp, gq, size).multiply(grip.copy(load.matrix).invert()).premultiply(grip.copy(slot.matrixWorld).invert()).decompose(shells.position, shells.quaternion, gs);
    }
    if (clip === CLIPS.reload && clipAt > 0.7) shells.visible = !(loading && leftClip);
  }
  function playLeft(next) {
    if (leftClip) { /* carries on from where it is */ } else if (support.group.visible || blade()?.left) {
      leftLive = [...gp, ...gq.toArray(), 0, ...gripCurls.map((c) => c[0])];
      leftSpeed.fill(0);
    } else { leftLive = [...next.from]; leftSpeed.fill(0); }
    leftClip = prepare(next, leftLive, leftSpeed);
    leftAt = 0;
  }

  // for slow computers: hands and guns with a fraction of their triangles
  const heavy = [];
  let isLight = false;
  function light(on) {
    if (on === isLight) return;
    isLight = on;
    if (on && !heavy.length) gunScene.traverse((o) => {
      const g = o.geometry, count = g?.index?.count ?? g?.attributes.position?.count ?? 0;
      if (!o.isMesh || o.isInstancedMesh || count < 6000) return;
      const known = heavy.find(([, full]) => full === g);
      heavy.push([o, g, known ? known[2] : lighter(g, o.isSkinnedMesh ? 0.0034 : 0.0045)]);
    });
    for (const [o, full, less] of heavy) o.geometry = on ? less : full;
  }

  return {
    update, light,
    get weapon() { return weapon; },
    muzzle: (to) => guns[weapon].userData.muzzle.getWorldPosition(to),
    // empty: the double barrel has to be loaded again
    fired(empty) {
      const { kick, stray, climb: rise } = FEEL[weapon], side = rnd(1);
      play(empty ? CLIPS.reload : CLIPS.cycles[weapon] ?? null);
      sinceShot = 0;
      cocked = racked = emptied = false;
      if (rise) climb = Math.min(0.1, climb + rise);
      layers[weapon].recoil.push(kick.map((k, i) => k + stray[i] * side));
      const slowly = GIVE[weapon][0], drift = rnd(1);
      layers[weapon].loose.push([0.25 * drift * slowly, -0.25 * slowly, kick[2] * 0.4 * slowly, kick[3] * 0.5 * slowly, 2.2 * drift * slowly, (kick[5] * 0.5 - 2.5 * drift) * slowly]);
      if (weapon === 5) { const { position } = double.muzzle; position.x = position.x > 0 ? -0.0205 : 0.0205; }
    },
    slash(heavy) { blade()?.slash(heavy); },
    inspect() {
      if (blade()) blade().inspect();
      else if (!clip && sinceShot > 0.6) play(CLIPS.inspect[weapon]);
    },
    punch() { blade()?.punch ? blade().punch() : playLeft(PUNCH); },
    toss() { blade()?.punch ? blade().toss() : playLeft(TOSS); },
  };
}
