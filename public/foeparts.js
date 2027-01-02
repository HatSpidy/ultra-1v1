import { lighter } from './lighter.js';
import * as THREE from './three.module.js';
import { limb, ellipsoid, blend, sculpt, rig } from './sculpt.js';

// What the opponent is made of: a soldier in a fabric suit with load-bearing gear, hard plates and a sealed helmet.
// It faces -z, stands on y = 0 and is 1.8 m tall. Left and right are mirrored, so shapes are written for +x only.
// Everything ends up in one skinned mesh with one material: one draw call.

const { lerp } = THREE.MathUtils;
const { abs, max, min, sin, cos, PI, hypot } = Math;

// ---------- rest pose ----------
const HIP = [0.095, 0.92, 0], KNEE = [0.095, 0.49, 0], BALL = [0.1, 0.03, -0.115];
export const ANKLE = [0.095, 0.08, 0];
export const DIR = [0.5, -Math.sqrt(0.75)]; // the arms hang 30 degrees away from the body
const SHOULDER = [0.192, 1.425, 0.01];
export const UPPER = 0.29, FORE = 0.265, THIGH = HIP[1] - KNEE[1], SHIN = KNEE[1] - ANKLE[1];
const HAND = [0, -1, 0]; // the hands are sculpted out of the way and carried by bones of their own
const onArm = (t, x = 0, z = 0) => [SHOULDER[0] + DIR[0] * t - DIR[1] * x, SHOULDER[1] + DIR[1] * t + DIR[0] * x, SHOULDER[2] + z];
const ELBOW = onArm(UPPER), WRIST = onArm(UPPER + FORE);
const armAt = (x, y) => (x - SHOULDER[0]) * DIR[0] + (y - SHOULDER[1]) * DIR[1];

function skeleton() {
  const joints = {
    hips: { from: [0, 0.95, 0], to: [0, 1, 0] },
    spine: { parent: 'hips', from: [0, 1.07, 0], to: [0, 1.16, 0] },
    chest: { parent: 'spine', from: [0, 1.21, 0], to: [0, 1.4, 0] },
    neck: { parent: 'chest', from: [0, 1.48, 0.015], to: [0, 1.54, 0.005] },
    head: { parent: 'neck', from: [0, 1.58, 0], to: [0, 1.7, 0] },
  };
  for (const [side, s] of [['R', 1], ['L', -1]]) {
    const add = (name, parent, from, to) => {
      joints[name + side] = { parent, from: [from[0] * s, from[1], from[2]], to: [to[0] * s, to[1], to[2]] };
    };
    add('girdle', 'chest', [0.125, 1.41, 0.01], [0.115, 1.25, 0.01]); // keeps the ribs from following the arm
    add('arm', 'girdle' + side, SHOULDER, ELBOW);
    add('elbow', 'arm' + side, ELBOW, ELBOW);
    add('fore', 'elbow' + side, ELBOW, onArm(UPPER + FORE - 0.02));
    add('thigh', 'hips', HIP, KNEE);
    add('knee', 'thigh' + side, KNEE, KNEE);
    add('shin', 'knee' + side, KNEE, [0.095, 0.14, 0]);
    add('foot', 'shin' + side, ANKLE, [0.099, 0.035, -0.095]);
    add('toe', 'foot' + side, BALL, [0.1, 0.03, -0.17]);
    add('hand', undefined, HAND, HAND);
  }
  return joints;
}

// Elbows and knees bend in two halves around the same point, which keeps their volume.
function softenHinges({ geometry, skeleton: { bones } }, byName) {
  const { position: p, skinIndex, skinWeight } = geometry.attributes;
  for (const side of ['R', 'L']) {
    for (const [names, at, width] of [
      [['arm', 'elbow', 'fore'], (x, y) => armAt(abs(x), y) - UPPER, 0.06],
      [['thigh', 'knee', 'shin'], (x, y) => KNEE[1] - y, 0.085],
    ]) {
      const [upper, mid, lower] = names.map((n) => bones.indexOf(byName[n + side]));
      for (let v = 0; v < p.count; v++) {
        if (![upper, mid, lower].includes(skinIndex.getX(v))) continue;
        const t = at(p.getX(v), p.getY(v)) / width / 2 + 0.5;
        if (t > 0 && t < 1) {
          skinIndex.setXYZW(v, upper, mid, lower, 0);
          skinWeight.setXYZW(v, (1 - t) * (1 - t), 2 * t * (1 - t), t * t, 0);
        } else {
          for (let k = 0; k < 4; k++) if (skinIndex.getComponent(v, k) === mid) skinIndex.setComponent(v, k, t < 0.5 ? upper : lower);
        }
      }
    }
  }
}

// ---------- shapes ----------
// Sculpts from a coarse look first, so only blocks close to the surface are worked out in detail.
function carveOut(shape, from, to, cell) {
  const size = cell * 2.2, nx = Math.ceil((to[0] - from[0]) / size) + 2, ny = Math.ceil((to[1] - from[1]) / size) + 2;
  const blocks = new Float32Array(nx * ny * (Math.ceil((to[2] - from[2]) / size) + 2)).fill(NaN);
  return sculpt((x, y, z) => {
    const i = max(0, Math.floor((x - from[0]) / size)), j = max(0, Math.floor((y - from[1]) / size)), k = max(0, Math.floor((z - from[2]) / size));
    const n = i + nx * (j + ny * k);
    let d = blocks[n];
    if (d !== d) d = blocks[n] = shape(from[0] + (i + 0.5) * size, from[1] + (j + 0.5) * size, from[2] + (k + 0.5) * size);
    return abs(d) > size * 1.6 ? d : shape(x, y, z);
  }, from, to, cell);
}
// Skips the work far away from a shape.
const near = (c, r, shape) => (x, y, z) => {
  const dx = x - c[0], dy = y - c[1], dz = z - c[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  return d > 0.1 ? d : shape(x, y, z);
};
const mirrored = (shape) => (x, y, z) => shape(abs(x), y, z);
const line = (d, w) => max(0, 1 - abs(d) / w); // 1 on the line, 0 beside it
const box = ([cx, cy, cz], [w, h, d], r) => (x, y, z) => { // rounded box, w h d are half sizes
  const a = abs(x - cx) - w + r, b = abs(y - cy) - h + r, c = abs(z - cz) - d + r;
  const p = max(a, 0), q = max(b, 0), s = max(c, 0);
  return Math.sqrt(p * p + q * q + s * s) + min(max(a, b, c), 0) - r;
};
const either = (...shapes) => (x, y, z) => { let d = Infinity; for (const s of shapes) d = min(d, s(x, y, z)); return d; };

const torso = near([0, 1.22, 0], 0.42, mirrored(blend(0.045,
  ellipsoid([0, 1.29, 0.01], [0.152, 0.19, 0.108]),
  limb([0, 1.42, 0.02], [0.145, 1.425, 0.012], 0.068, 0.058),
  ellipsoid([0.066, 1.35, -0.05], [0.085, 0.075, 0.046]),
  ellipsoid([0.105, 1.29, 0.045], [0.062, 0.13, 0.058]),
  ellipsoid([0, 1.1, 0], [0.144, 0.18, 0.1]),
  ellipsoid([0, 0.965, 0.008], [0.15, 0.1, 0.104]),
  ellipsoid([0.075, 0.915, 0.055], [0.084, 0.09, 0.075]),
  limb([0, 1.44, 0.022], [0, 1.62, 0], 0.06, 0.056),
  limb([0, 1.53, 0.03], [0.13, 1.45, 0.018], 0.036, 0.042))));
const arm = near(onArm(0.28), 0.36, blend(0.025,
  limb(onArm(0), onArm(0.1, 0.006), 0.062, 0.054),
  limb(onArm(0.1, 0, -0.012), onArm(0.21, 0, -0.012), 0.047, 0.045),
  limb(onArm(0.08, 0, 0.018), onArm(0.22, 0, 0.012), 0.047, 0.041),
  limb(ELBOW, onArm(UPPER + 0.09, 0.004), 0.041, 0.047),
  limb(onArm(UPPER + 0.09, 0.004), WRIST, 0.047, 0.028)));
const leg = near([0.1, 0.46, 0], 0.54, blend(0.03,
  limb([0.103, 0.87, 0.005], [0.097, 0.55, 0], 0.088, 0.06),
  ellipsoid([0.108, 0.73, -0.034], [0.07, 0.16, 0.056]),
  ellipsoid([0.096, 0.71, 0.04], [0.058, 0.15, 0.048]),
  limb([0.095, 0.5, -0.008], [0.095, 0.14, 0], 0.056, 0.038),
  ellipsoid([0.1, 0.355, 0.032], [0.05, 0.115, 0.044])));
const bootShape = blend(0.03,
  limb([0.095, 0.24, 0.004], [0.095, 0.08, 0.006], 0.053, 0.05),
  ellipsoid([0.095, 0.04, 0.03], [0.043, 0.05, 0.054]),
  limb([0.096, 0.07, -0.02], [0.1, 0.038, -0.12], 0.044, 0.041),
  ellipsoid([0.1, 0.034, -0.14], [0.047, 0.038, 0.062]));
const boot = near([0.1, 0.12, -0.05], 0.24, (x, y, z) => max(-y, bootShape(x, y, z)));
// loose cloth gathers where the joints bend
const folds = (t, angle, at, w) => line(t - at, w) * sin(t * 125 + 1.6 * sin(angle * 2 + t * 20) + sin(angle * 3));
const sleeve = (x, y, z) => {
  const t = armAt(x, y), d = arm(x, y, z);
  if (abs(d) > 0.03 || t < 0.08) return d;
  const angle = Math.atan2(z - 0.01, x * -DIR[1] + y * DIR[0]);
  return d - 0.004 * (folds(t, angle, UPPER, 0.09) + 0.8 * folds(t, angle, 0.13, 0.06));
};
const trouser = (x, y, z) => {
  const d = leg(x, y, z);
  if (abs(d) > 0.03) return d;
  const angle = Math.atan2(z, x - 0.095);
  return d - 0.0045 * (folds(y, angle, KNEE[1], 0.13) + folds(y, angle, 0.83, 0.1) + 1.2 * folds(y, angle, 0.27, 0.07));
};
const limbs = blend(0.02, sleeve, trouser, boot);
const body = blend(0.045, torso, mirrored(limbs));

// A plate is a thickened part of the body, cut to a region. The region also tells how far the rim is.
const bevel = (a, b) => { const h = max(0.012 - abs(a - b), 0) / 0.012; return max(a, b) + h * h * 0.003; };
const plate = (base, thick, region) => Object.assign((x, y, z) => bevel(base(x, y, z) - thick, region(x, y, z)), { region });
const cutTo = (shape, region) => Object.assign((x, y, z) => bevel(shape(x, y, z), region(x, y, z)), { region });

// the chest: a soft carrier with a hard plate in front, one behind and ribs of webbing in between
const carrier = blend(0.05, torso, mirrored(box([0, 1.32, 0.004], [0.142, 0.135, 0.122], 0.07)));
const vest = plate(carrier, 0.006, (x, y, z) => {
  const s = abs(x);
  return max(1.055 - y, y - 1.49 + s * 0.12, 0.088 - hypot(s - 0.215, y - 1.405), 0.074 - hypot(s, z - 0.012) - max(0, 1.45 - y) * 2);
});
const breast = plate(carrier, 0.022, (x, y, z) => {
  const s = abs(x);
  return max(1.205 + s * 0.42 - y, y - 1.428 + max(0, s - 0.07) * 0.55, s - 0.146, (s + y - 1.5) * 0.7, z + 0.035);
});
const breastSeam = (x, y) => min(abs(y - 1.292 - abs(x) * 0.32), y > 1.29 ? abs(abs(x) - 0.05 - (y - 1.3) * 0.35) : 1);
const back = plate(carrier, 0.018, (x, y, z) => max(1.17 + abs(x) * 0.35 - y, y - 1.44, abs(x) - 0.135, 0.04 - z));
const shoulderStraps = plate(carrier, 0.014, (x, y, z) => max(abs(abs(x) - 0.093) - 0.021, 1.39 - y));
const collar = plate(torso, 0.018, (x, y, z) => max(1.45 - y, y - 1.525 - z * 0.25, hypot(x, z - 0.012) - 0.1));
const pack = either(box([0, 1.315, 0.166], [0.088, 0.105, 0.032], 0.016), box([0, 1.4, 0.158], [0.07, 0.04, 0.03], 0.014));
const magPouch = either(...[-1, 0, 1].map((i) => box([i * 0.074, 1.112, -0.128 + abs(i) * 0.012], [0.032, 0.055, 0.02], 0.009)));
const magFlap = either(...[-1, 0, 1].map((i) => box([i * 0.074, 1.147, -0.13 + abs(i) * 0.012], [0.034, 0.02, 0.0225], 0.008)));
const belt = plate(torso, 0.017, (x, y) => abs(y - 1.012) - 0.023);
const beltPouches = mirrored(either(
  box([0.158, 0.975, 0.03], [0.026, 0.05, 0.042], 0.012),
  box([0.07, 0.985, 0.125], [0.04, 0.04, 0.022], 0.012),
  box([0.105, 0.985, -0.1], [0.022, 0.034, 0.02], 0.01)));
const groin = plate(torso, 0.017, (x, y, z) => max(0.86 + abs(x) * 1.1 - y, y - 0.992, z + 0.03));

const dome = ellipsoid(onArm(0.014, 0.004), [0.08, 0.084, 0.086]);
const pauldron = cutTo(dome, (x, y) => max(armAt(x, y) - 0.05, 0.145 - x + max(0, 1.42 - y) * 0.5));
const pauldronLow = plate(arm, 0.017, (x, y, z) => max(abs(armAt(x, y) - 0.08) - 0.036, 0.19 - x, z - 0.05));
const armBand = plate(arm, 0.011, (x, y) => abs(armAt(x, y) - 0.158) - 0.013);
const elbowCap = cutTo(ellipsoid(onArm(UPPER, 0, 0.024), [0.04, 0.05, 0.034]), (x, y, z) => 0.012 - z);
const elbowStrap = plate(arm, 0.006, (x, y) => abs(armAt(x, y) - UPPER - 0.004) - 0.012);
const gauntlet = plate(arm, 0.014, (x, y, z) => { const t = armAt(x, y) - UPPER; return max(0.065 + max(0, -z) * 0.5 - t, t - FORE + 0.012, 0.32 - x + (1.42 - y) * 0.4 - 0.12); });
const cuff = plate(arm, 0.009, (x, y) => abs(armAt(x, y) - UPPER - FORE + 0.004) - 0.016);
const cuisse = plate(leg, 0.018, (x, y, z) => max(0.585 + max(0, z + 0.04) * 0.6 - y, y - 0.815 - (x - 0.1) * 0.35, z - 0.012 - (x - 0.1) * 0.6, 0.055 - x));
const thighStraps = plate(leg, 0.008, (x, y) => min(abs(y - 0.655), abs(y - 0.76)) - 0.013);
const holster = either(box([0.197, 0.735, 0.012], [0.017, 0.085, 0.036], 0.012), box([0.2, 0.82, 0.03], [0.012, 0.035, 0.018], 0.008));
const kneeGuard = cutTo(blend(0.02, ellipsoid([0.095, 0.5, -0.03], [0.054, 0.072, 0.048]), ellipsoid([0.095, 0.455, -0.03], [0.044, 0.05, 0.04])), (x, y, z) => z + 0.018);
const kneeStrap = plate(leg, 0.007, (x, y) => min(abs(y - 0.53), abs(y - 0.455)) - 0.01);
const greave = plate(leg, 0.018, (x, y, z) => max(0.175 + max(0, z) * 0.5 - y, y - 0.43 + max(0, z) * 0.7, z - 0.03));
const toeCap = plate(boot, 0.007, (x, y, z) => max(0.03 - y, y - 0.115, z + 0.062));
const sole = plate(boot, 0.007, (x, y) => y - 0.026);
const ankleStrap = plate(boot, 0.006, (x, y) => abs(y - 0.135) - 0.012);
const bootTop = plate(boot, 0.007, (x, y) => abs(y - 0.222) - 0.012);

const skull = near([0, 1.67, 0], 0.17, mirrored(blend(0.03,
  ellipsoid([0, 1.69, 0.01], [0.103, 0.112, 0.127]),
  ellipsoid([0, 1.632, -0.025], [0.08, 0.08, 0.09]),
  limb([0, 1.596, -0.082], [0.02, 1.59, -0.066], 0.024, 0.028),
  limb([0, 1.62, 0.03], [0, 1.575, 0.015], 0.076, 0.07))));
const visorBand = (x, y, z) => { const s = abs(x); return max(abs(y - 1.678 - s * 0.16) - 0.036 + s * 0.12, z + 0.015); };
const maskArea = (x, y, z) => max(y - 1.642 - abs(x) * 0.1, abs(x) - 0.062 - (1.64 - y) * 0.1, z + 0.03);
const shell = Object.assign((x, y, z) => { const d = skull(x, y, z); return bevel(d, -max(min(visorBand(x, y, z), maskArea(x, y, z)), -d - 0.018)); },
  { region: (x, y, z) => -min(visorBand(x, y, z), maskArea(x, y, z)) });
const shellSeam = (x, y, z) => z < 0 ? (y > 1.725 ? abs(abs(x) - 0.03) : 1) : min(abs(y - 1.64 - z * 0.2), y > 1.7 ? abs(abs(x) - 0.03) : 1);
const helmetCap = plate(skull, 0.006, (x, y, z) => max(1.742 + max(0, z) * 0.15 - y, abs(x) - 0.074, z - 0.1)); // a second layer on top
const mask = plate(skull, 0.007, (x, y, z) => max(maskArea(x, y, z) + 0.004, 1.545 - y));
const visor = (x, y, z) => max(skull(x, y, z) + 0.006, visorBand(x, y, z) - 0.006);
const earCup = mirrored(blend(0.01, ellipsoid([0.1, 1.655, 0.022], [0.02, 0.036, 0.034]), ellipsoid([0.108, 1.66, 0.02], [0.018, 0.02, 0.02])));

// lights that show through the plates
const inlay = (base, region) => (x, y, z) => max(base(x, y, z) - 0.0035, region(x, y, z));
const chestLight = inlay(breast, (x, y, z) => max(abs(y - 1.375 - abs(x) * 0.1) - 0.0045, abs(abs(x) - 0.085) - 0.024, z));
const packLight = inlay(pack, (x, y, z) => max(abs(x) - 0.007, abs(y - 1.315) - 0.06, -z));
const shoulderLight = inlay(pauldron, (x, y, z) => max(abs(armAt(x, y) - 0.035) - 0.0045, abs(z) - 0.05));
const greaveLight = inlay(greave, (x, y, z) => max(abs(x - 0.095) - 0.004, abs(y - 0.33) - 0.045, z));

// A closed right hand around a grip that runs along y through the origin. The wrist is behind it.
export const WRIST_IN_FIST = new THREE.Vector3(0.012, -0.012, 0.088);
const fist = blend(0.01,
  ellipsoid([0.02, 0, 0.034], [0.034, 0.05, 0.03]),
  limb([0.014, -0.006, 0.05], WRIST_IN_FIST.toArray(), 0.029, 0.028),
  limb([-0.004, 0.03, 0.045], [-0.028, 0.046, 0.012], 0.016, 0.013), limb([-0.028, 0.046, 0.012], [-0.03, 0.044, -0.018], 0.013, 0.0115),
  ...[0, 1, 2, 3].flatMap((i) => {
    const y = 0.034 - i * 0.0235, r = 0.0128 - abs(i - 1) * 0.0007;
    return [limb([0.04, y, 0.018], [0.037, y, -0.022], r), limb([0.037, y, -0.022], [-0.004, y, -0.041], r), limb([-0.004, y, -0.041], [-0.031, y, -0.018], r * 0.93)];
  }));
const knuckles = box([0.05, 0, 0.026], [0.011, 0.044, 0.02], 0.008);

// ---------- surface ----------
const PAINT = 0, POLYMER = 1, CLOTH = 2, WEBBING = 3, LIGHT = 4, GLASS = 5, RUBBER = 6, METAL = 7;

// One tileable image, four patterns: grime clouds, scratches, speckle, woven threads.
function detailTexture(size = 512) {
  const data = new Uint8Array(size * size * 4), n2 = size - 1;
  const lattice = Float32Array.from({ length: 65536 }, () => Math.random());
  const noise = (x, y, cells) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const at = (p, q) => lattice[((p % cells) + (q % cells) * 256 + cells * 77) & 65535];
    return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let f = 0;
    for (let cells = 4, w = 0.5; cells <= 128; cells *= 2, w *= 0.56) f += w * noise(x / size * cells, y / size * cells, cells);
    const k = (y * size + x) * 4, tx = x / 8, ty = y / 8, over = (Math.floor(tx) + Math.floor(ty)) & 1;
    data[k] = min(255, max(0, (f * 0.95 - 0.5) * 420 + 128));
    data[k + 2] = Math.random() * 90 + noise(x / size * 128, y / size * 128, 128) * 165;
    data[k + 3] = 255 * (over ? sin((tx % 1) * PI) * (0.6 + 0.4 * sin((ty % 1) * PI)) : 0.8 * sin((ty % 1) * PI) * (0.6 + 0.4 * sin((tx % 1) * PI)));
  }
  for (let i = 0; i < 260; i++) { // mostly along one direction, as things get dragged past walls
    const a = Math.random() < 0.7 ? 0.4 + (Math.random() - 0.5) * 0.7 : Math.random() * PI, len = 12 + Math.random() ** 3 * 200, v = 90 + Math.random() * 165;
    let x = Math.random() * size, y = Math.random() * size;
    for (let t = 0; t < len; t++, x += cos(a), y += sin(a)) {
      const k = (((y | 0) & n2) * size + ((x | 0) & n2)) * 4 + 1;
      data[k] = max(data[k], v * sin((t / len) * PI));
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// The whole soldier in one material. info: distance to the rim of a plate, to its nearest panel line (both in metres),
// how dark the paint is (above 0 dark) and how open the place is to light.
export function soldierMaterial(envMap, picture = detailTexture()) {
  const uniforms = {
    detail: { value: picture }, paint: { value: new THREE.Color() }, cloth: { value: new THREE.Color() }, glow: { value: new THREE.Color() },
    rim: { value: 1 }, flash: { value: 0 }, gone: { value: 0 },
  };
  const material = new THREE.MeshStandardMaterial({ envMap, envMapIntensity: 0.7 });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 info; attribute float kind;
        varying vec4 vInfo; flat varying float vKind; varying vec3 vRest, vRestN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vInfo = info; vKind = kind; vRest = position; vRestN = normal;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D detail; uniform vec3 paint, cloth, glow; uniform float rim, flash, gone;
        varying vec4 vInfo; flat varying float vKind; varying vec3 vRest, vRestN;
        float bump, rough, metal; vec3 shine;
        vec4 wrap(vec3 p, vec3 w) { return texture2D(detail, p.zy) * w.x + texture2D(detail, p.xz) * w.y + texture2D(detail, p.xy) * w.z; }
        vec3 bumped(vec3 p, vec3 n, float h) {
          vec3 dx = dFdx(p), dy = dFdy(p), a = cross(dy, n), b = cross(n, dx);
          float d = dot(dx, a);
          return normalize(abs(d) * n - sign(d) * (dFdx(h) * a + dFdy(h) * b));
        }`)
      .replace('#include <color_fragment>', `
        vec3 w = pow(abs(normalize(vRestN)), vec3(4.0)); w /= w.x + w.y + w.z;
        vec4 big = wrap(vRest * 2.3, w), small = wrap(vRest * 9.0, w);
        int kind = int(vKind + 0.5);
        float px = length(fwidth(vRest)); // metres per pixel: details thinner than that must fade out
        float open = vInfo.w, grime = smoothstep(0.35, 0.8, big.r), low = (1.0 - smoothstep(0.0, 0.55, vRest.y)) * step(-0.5, vRest.y);
        vec3 c = vec3(0.03); bump = 0.0; rough = 0.6; metal = 0.0; shine = vec3(0.0);
        vec3 dirt = vec3(0.05, 0.038, 0.028);
        if (gone > 0.0) {
          float left = small.r * 0.6 + big.r * 0.4 - gone * 1.1 + 0.05;
          if (left < 0.0) discard;
          shine += glow * 2.5 * (1.0 - smoothstep(0.0, 0.07, left)) * step(0.02, gone);
        }
        if (kind == 0 || kind == 7) {
          float edge = vInfo.x, dark = smoothstep(-0.0006, 0.0006, vInfo.z), seam = abs(vInfo.y);
          c = mix(paint, paint * 0.2 + 0.006, dark) * (0.78 + 0.3 * big.r) * (0.93 + 0.14 * small.b);
          float groove = (1.0 - smoothstep(0.0009, 0.0022 + px * 0.5, seam)) * min(1.0, 0.003 / max(px, 0.0001));
          // paint rubs off along rims and in chips, first down to primer, then to metal
          float worn = big.r * 0.55 + small.r * 0.45;
          float rub = worn * 0.9 + 0.46 * (1.0 - smoothstep(0.0, 0.009, edge)) + 0.16 * (1.0 - smoothstep(0.0, 0.03, edge)) + (kind == 7 ? 1.0 : 0.0);
          float primer = smoothstep(0.76, 0.785, rub), bare = smoothstep(0.82, 0.86, rub);
          float scratch = min(1.0, smoothstep(0.25, 0.7, small.g) * smoothstep(0.4, 0.6, big.r) + 0.9 * smoothstep(0.25, 0.7, big.g));
          c = mix(c, vec3(0.055, 0.05, 0.047), primer);
          c = mix(c, vec3(0.42, 0.42, 0.44), max(bare, scratch * 0.6 * (1.0 - primer)));
          metal = max(bare * 0.9, scratch * 0.25);
          rough = mix(0.5 + 0.22 * big.r, 0.36, bare);
          float filth = grime * 0.45 + 0.75 * (1.0 - smoothstep(0.0, 0.016, seam)) * (0.35 + 0.65 * big.r) + 0.9 * (1.0 - open) + 0.55 * low * big.r;
          filth += 0.6 * smoothstep(0.5, 0.72, texture2D(detail, vec2((vRest.x + vRest.z) * 5.0, vRest.y * 0.8)).r); // runs down in streaks
          filth = clamp(filth, 0.0, 1.0) * (1.0 - bare * 0.7);
          c = mix(c, dirt, filth * 0.7); rough = mix(rough, 0.88, filth * 0.8); metal *= 1.0 - filth * 0.6;
          c *= 1.0 - 0.85 * groove;
          bump = -0.0016 * groove - 0.0005 * primer - 0.0004 * scratch + 0.0007 * big.r + 0.00012 * small.b;
        } else if (kind == 2 || kind == 3) {
          vec4 weave = wrap(vRest * (kind == 2 ? 16.0 : 9.0), w);
          float blotch = smoothstep(0.5, 0.56, wrap(vRest.zxy * 1.1 + 0.37, w.zxy).r); // two shades of camouflage
          c = cloth * (kind == 2 ? mix(1.25, 0.55, blotch) : 0.8) * (0.45 + 0.95 * weave.a) * (0.6 + 0.8 * big.r);
          bump = 0.0005 * weave.a + 0.005 * big.r * (kind == 2 ? 1.0 : 0.25);
          rough = 0.93;
          float stitch = 1.0 - smoothstep(0.0008, 0.0025 + px, abs(vInfo.y));
          bump -= 0.0012 * stitch; c *= 1.0 - 0.5 * stitch;
          if (kind == 3 && vInfo.z > 0.0) { // rows of webbing, sewn down every few centimetres
            float show = 1.0 - smoothstep(0.004, 0.014, px), row = abs(fract(vRest.y / 0.036) - 0.5), sewn = abs(fract(vRest.x / 0.04) - 0.5);
            float band = smoothstep(0.2, 0.24, row);
            bump += show * 0.0022 * band * smoothstep(0.02, 0.08, sewn);
            c *= 1.0 + show * (0.5 * band - 0.25 - 0.4 * (1.0 - smoothstep(0.01, 0.03, sewn)) * band);
          }
          float dust = clamp(grime * 0.2 + low * big.r * 1.1, 0.0, 1.0);
          c = mix(c, dirt, dust * 0.55);
        } else if (kind == 4) {
          c = vec3(0.0); shine = glow * 1.7;
        } else if (kind == 5) { // tinted glass: a bright line behind it, and a clear coat on top
          vec3 eye = normalize(vViewPosition);
          float line = vRest.y - 1.683 - abs(vRest.x) * 0.16 + eye.y * 0.004, s = abs(vRest.x);
          float core = 1.0 - smoothstep(0.0035, 0.0065 + px, abs(line));
          float halo = exp(-abs(line) * 75.0);
          c = glow * 0.03; rough = 0.06; metal = 0.0;
          shine = glow * (core * 1.8 + halo * 0.35 + 0.05) * (1.0 - 0.6 * smoothstep(0.05, 0.1, s));
        } else { // rubber and polymer
          c = vec3(kind == 1 ? 0.022 : 0.015) * (0.7 + 0.6 * big.r);
          float scuff = smoothstep(0.4, 0.8, small.g) * 0.5 + 0.5 * (1.0 - smoothstep(0.0, 0.006, vInfo.x)) * small.r;
          c = mix(c, vec3(0.1), scuff * 0.45);
          c = mix(c, dirt, clamp(grime * 0.25 + low * smoothstep(0.45, 0.75, big.r), 0.0, 1.0) * 0.6);
          rough = 0.55 + 0.25 * big.r + (kind == 6 ? 0.12 : 0.0);
          bump = 0.0002 * small.b + 0.0004 * big.r;
          if (kind == 6) { // boots: laces up the front, a welt around the sole
            float side = abs(abs(vRest.x) - 0.097), front = step(vRest.z, -0.02) * step(0.09, vRest.y) * (1.0 - smoothstep(0.016, 0.019, side));
            float lace = front * smoothstep(0.25, 0.32, abs(fract(vRest.y / 0.02 + side * 9.0) - 0.5));
            float welt = 1.0 - smoothstep(0.002, 0.004 + px, abs(vRest.y - 0.052));
            bump += 0.0014 * lace - 0.001 * welt;
            c *= 1.0 + 1.6 * lace - 0.6 * welt;
          }
        }
        diffuseColor.rgb = c * mix(0.45, 1.0, open);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', 'normal = bumped(-vViewPosition, normal, bump);')
      .replace('#include <emissivemap_fragment>', `
        // Far away the details are lost in the arena, so the outline and the lights take over.
        float far = smoothstep(3.0, 22.0, length(vViewPosition));
        float graze = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        totalEmissiveRadiance = shine * (1.0 + 0.8 * far) + glow * (pow(graze, 3.0 - 1.3 * far) * rim * (0.3 + 1.5 * far) * mix(0.35 + 0.65 * open, 1.0, far) + flash * (0.05 + 0.8 * graze))
          + (kind == 0 ? paint * 0.45 * far : kind == 5 ? glow * 0.6 * far : vec3(0.0));`)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= open;
        reflectedLight.indirectSpecular *= open * open;`);
  };
  return { material, uniforms };
}

// ---------- assembly ----------
const mirrorGeometry = (geo) => {
  const g = geo.clone().scale(-1, 1, 1), index = g.index.array;
  for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  return g;
};
const NONE = () => 1;

// Returns { mesh, bones, joints, uniforms }. The mesh is posed by its bones.
export function buildSoldier(envMap) {
  const { material, uniforms } = soldierMaterial(envMap);
  const joints = skeleton();
  const { mesh, bones } = rig(carveOut(body, [-0.55, -0.02, -0.24], [0.55, 1.62, 0.18], 0.0168), material, joints);
  softenHinges(mesh, bones);
  const boneIndex = Object.fromEntries(Object.entries(bones).map(([name, bone]) => [name, mesh.skeleton.bones.indexOf(bone)]));
  const parts = [], solids = [];

  const add = (geo, bone, kind, seam = NONE, tone = NONE, region) => parts.push({ geo, bone: boneIndex[bone], kind, seam, tone, region });
  // Plates never bend: each one follows a single bone. Names without a side go on both, unless only says which.
  const attach = (name, shape, kind, from, to, cell, { seam = NONE, tone = () => -1, only } = {}) => {
    const geo = carveOut(shape, from, to, cell), region = shape.region && ((x, y, z) => -shape.region(x, y, z));
    const reach = (f) => (x, y, z) => x < from[0] - 0.1 || y < from[1] - 0.1 || z < from[2] - 0.1 || x > to[0] + 0.1 || y > to[1] + 0.1 || z > to[2] + 0.1 ? 1 : f(x, y, z);
    if (kind !== LIGHT) solids.push(joints[name] || name === 'fist' ? reach(shape) : mirrored(reach(shape)));
    if (joints[name]) return add(geo, name, kind, seam, tone, region);
    if (only !== 'L') add(geo, name + 'R', kind, seam, tone, region);
    if (only !== 'R') add(mirrorGeometry(geo), name + 'L', kind, mirrored(seam), mirrored(tone), region && mirrored(region));
  };
  const prim = (geo, bone, kind, both) => {
    if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    if (!both) return add(geo, bone, kind);
    add(geo, bone + (joints[bone] ? '' : 'R'), kind);
    add(mirrorGeometry(geo), bone + (joints[bone] ? '' : 'L'), kind);
  };
  const brick = (w, h, d, x, y, z, turn = 0) => new THREE.BoxGeometry(w, h, d).rotateX(turn).translate(x, y, z);
  const rod = (r, h, x, y, z, tilt = 0, sides = 12) => new THREE.CylinderGeometry(r, r, h, sides).rotateX(tilt).translate(x, y, z);

  attach('chest', vest, WEBBING, [-0.24, 1.04, -0.17], [0.24, 1.52, 0.17], 0.0165, { tone: (x, y) => 1.3 - y });
  attach('chest', breast, PAINT, [-0.19, 1.16, -0.19], [0.19, 1.47, 0], 0.0116, { seam: breastSeam, tone: (x, y) => 1.292 + abs(x) * 0.32 - y });
  attach('chest', back, PAINT, [-0.18, 1.13, 0.01], [0.18, 1.47, 0.19], 0.0146, { seam: (x, y) => abs(y - 1.24) });
  attach('chest', shoulderStraps, WEBBING, [-0.14, 1.36, -0.15], [0.14, 1.54, 0.16], 0.0134, { seam: (x) => abs(abs(abs(x) - 0.093) - 0.015) });
  attach('chest', collar, CLOTH, [-0.13, 1.42, -0.12], [0.13, 1.57, 0.14], 0.0146);
  attach('chest', pack, POLYMER, [-0.11, 1.18, 0.1], [0.11, 1.47, 0.22], 0.0134, { seam: (x, y) => abs(y - 1.36) });
  attach('spine', magPouch, WEBBING, [-0.13, 1.03, -0.17], [0.13, 1.19, -0.08], 0.0104, { seam: (x, y) => abs(y - 1.075) });
  attach('spine', magFlap, WEBBING, [-0.13, 1.11, -0.17], [0.13, 1.19, -0.08], 0.0104, { seam: (x, y) => abs(y - 1.132) });
  attach('hips', belt, WEBBING, [-0.2, 0.97, -0.16], [0.2, 1.055, 0.18], 0.014, { seam: (x, y) => abs(abs(y - 1.012) - 0.017) });
  attach('hips', beltPouches, WEBBING, [-0.21, 0.9, -0.15], [0.21, 1.05, 0.17], 0.0122, { seam: (x, y) => abs(y - 0.995) });
  attach('hips', groin, CLOTH, [-0.16, 0.84, -0.16], [0.16, 1.01, 0.01], 0.0146);
  attach('arm', pauldron, PAINT, [0.1, 1.28, -0.12], [0.34, 1.55, 0.13], 0.0122, { seam: (x, y) => abs(armAt(x, y) - 0.012), tone: (x, y) => armAt(x, y) - 0.026 });
  attach('arm', pauldronLow, PAINT, [0.17, 1.27, -0.1], [0.34, 1.45, 0.09], 0.0122, { tone: () => 1 });
  attach('arm', armBand, WEBBING, [0.18, 1.2, -0.09], [0.36, 1.37, 0.1], 0.0128);
  attach('elbow', elbowCap, POLYMER, [0.26, 1.1, 0], [0.42, 1.25, 0.09], 0.0122);
  attach('elbow', elbowStrap, WEBBING, [0.26, 1.09, -0.07], [0.42, 1.25, 0.09], 0.0134);
  attach('fore', gauntlet, PAINT, [0.3, 0.92, -0.08], [0.52, 1.17, 0.09], 0.0116, { seam: (x, y) => abs(armAt(x, y) - UPPER - 0.185), tone: (x, y) => armAt(x, y) - UPPER - 0.185 });
  attach('fore', cuff, POLYMER, [0.4, 0.88, -0.06], [0.54, 1.01, 0.07], 0.0122);
  attach('thigh', cuisse, PAINT, [0.02, 0.56, -0.13], [0.22, 0.92, 0.12], 0.0128, { seam: (x, y) => abs(y - 0.655 - x * 0.3), tone: (x, y) => 0.655 + x * 0.3 - y });
  attach('thigh', thighStraps, WEBBING, [-0.01, 0.63, -0.12], [0.21, 0.79, 0.12], 0.014);
  attach('thigh', holster, POLYMER, [0.17, 0.63, -0.04], [0.23, 0.87, 0.07], 0.0116, { only: 'R' });
  attach('knee', kneeGuard, PAINT, [0.02, 0.39, -0.1], [0.17, 0.59, 0], 0.0116, { seam: (x, y) => abs(y - 0.463), tone: (x, y) => y - 0.463 });
  attach('knee', kneeStrap, WEBBING, [0.01, 0.43, -0.09], [0.18, 0.56, 0.08], 0.0134);
  attach('shin', greave, PAINT, [0.01, 0.15, -0.09], [0.18, 0.45, 0.07], 0.0116, { seam: (x, y, z) => min(abs(y - 0.222), abs(z + 0.005)), tone: (x, y, z) => max(0.222 - y, z + 0.005) });
  attach('foot', toeCap, POLYMER, [0.03, 0.01, -0.22], [0.17, 0.14, -0.04], 0.0128);
  attach('foot', sole, RUBBER, [0.03, -0.02, -0.23], [0.17, 0.05, 0.11], 0.0146);
  attach('foot', ankleStrap, WEBBING, [0.02, 0.1, -0.1], [0.17, 0.17, 0.08], 0.0125);
  attach('shin', bootTop, WEBBING, [0.02, 0.19, -0.08], [0.17, 0.255, 0.08], 0.0125);
  attach('head', shell, PAINT, [-0.14, 1.48, -0.16], [0.14, 1.83, 0.17], 0.0116, { seam: shellSeam, tone: (x, y, z) => (z > 0 ? 1.64 + z * 0.2 - y : -1) });
  attach('head', helmetCap, PAINT, [-0.1, 1.72, -0.15], [0.1, 1.84, 0.13], 0.0116, { seam: (x) => abs(abs(x) - 0.024), tone: (x) => 0.024 - abs(x) });
  attach('head', mask, POLYMER, [-0.1, 1.52, -0.17], [0.1, 1.67, 0], 0.0104);
  attach('head', earCup, POLYMER, [-0.14, 1.59, -0.03], [0.14, 1.72, 0.08], 0.011);
  attach('head', visor, GLASS, [-0.13, 1.6, -0.16], [0.13, 1.76, 0.01], 0.0104);
  attach('chest', chestLight, LIGHT, [-0.13, 1.35, -0.19], [0.13, 1.41, -0.05], 0.0042);
  attach('chest', packLight, LIGHT, [-0.02, 1.24, 0.15], [0.02, 1.39, 0.22], 0.0055);
  attach('arm', shoulderLight, LIGHT, [0.12, 1.32, -0.08], [0.33, 1.5, 0.08], 0.0048);
  attach('shin', greaveLight, LIGHT, [0.07, 0.27, -0.1], [0.12, 0.39, -0.02], 0.0055);
  // small hard things: buckles, bolts, filters, a radio
  prim(rod(0.0045, 0.3, -0.068, 1.56, 0.165, 0.08, 6), 'chest', POLYMER);
  prim(rod(0.009, 0.05, -0.068, 1.435, 0.158, 0.08), 'chest', METAL);
  prim(brick(0.05, 0.034, 0.012, 0, 1.012, -0.129), 'hips', METAL);
  prim(brick(0.05, 0.02, 0.01, 0.093, 1.452, -0.078, -0.7), 'chest', POLYMER, true);
  prim(brick(0.026, 0.03, 0.008, 0.13, 0.76, -0.092), 'thigh', POLYMER, true);
  prim(rod(0.024, 0.032, 0.05, 1.594, -0.092, PI / 2 - 0.35, 16).rotateY(-0.35), 'head', POLYMER, true);
  prim(rod(0.019, 0.036, 0.05, 1.594, -0.092, PI / 2 - 0.35, 16).rotateY(-0.35), 'head', METAL, true);
  prim(brick(0.03, 0.034, 0.018, 0, 1.768, -0.103, -0.55), 'head', METAL);
  for (const [x, y, z] of [[0.118, 1.392, -0.118], [0.03, 1.232, -0.143]]) prim(rod(0.006, 0.008, x, y, z, PI / 2, 8), 'chest', METAL, true);

  const lift = (f) => (x, y, z) => f(x - HAND[0], y - HAND[1], z - HAND[2]);
  for (const [shape, kind, cell] of [[fist, CLOTH, 0.0078], [knuckles, POLYMER, 0.009]]) {
    const geo = carveOut(lift(shape), [-0.06, -1.08, -0.07], [0.075, -0.92, 0.125], cell);
    add(geo, 'handR', kind);
    add(mirrorGeometry(geo), 'handL', kind);
  }

  // Merge: drop what is buried inside, and note how much light reaches every point.
  const solid = either(body, ...solids);
  const out = { position: [], normal: [], info: [], kind: [], skinIndex: [], skinWeight: [] }, index = [];
  const take = (geo, kind, { seam = NONE, tone = NONE, region, bone }, buried) => {
    const p = geo.attributes.position, n = geo.attributes.normal, { skinIndex, skinWeight } = geo.attributes, ids = new Int32Array(p.count).fill(-1);
    const hidden = Uint8Array.from({ length: p.count }, (_, v) => buried(p.getX(v), p.getY(v), p.getZ(v)));
    const use = (v) => {
      if (ids[v] >= 0) return ids[v];
      const x = p.getX(v), y = p.getY(v), z = p.getZ(v), nx = n.getX(v), ny = n.getY(v), nz = n.getZ(v);
      let shut = 0;
      if (y > -0.5) for (const [h, w] of [[0.012, 0.4], [0.03, 0.35], [0.065, 0.3]]) shut += w * max(0, min(1, 1 - solid(x + nx * h, y + ny * h, z + nz * h) / h));
      out.position.push(x, y, z);
      out.normal.push(nx, ny, nz);
      out.info.push(region ? region(x, y, z) : 1, seam(x, y, z), tone(x, y, z), 1 - min(0.9, shut));
      out.kind.push(typeof kind === 'function' ? kind(x, y, z) : kind);
      for (let k = 0; k < 4; k++) {
        out.skinIndex.push(bone === undefined ? skinIndex.getComponent(v, k) : k ? 0 : bone);
        out.skinWeight.push(bone === undefined ? skinWeight.getComponent(v, k) : k ? 0 : 1);
      }
      return (ids[v] = out.kind.length - 1);
    };
    const tri = geo.index.array;
    for (let i = 0; i < tri.length; i += 3) {
      if (hidden[tri[i]] && hidden[tri[i + 1]] && hidden[tri[i + 2]]) continue;
      index.push(use(tri[i]), use(tri[i + 1]), use(tri[i + 2]));
    }
  };
  const plates = either(...solids);
  take(mesh.geometry, (x, y) => (y < 0.24 ? RUBBER : CLOTH), { seam: (x, y, z) => (y < 0.9 ? abs(z - 0.012) : 1) }, (x, y, z) => (y < 0.8 || y > 1.02) && plates(x, y, z) < -0.012);
  for (const part of parts) take(part.geo, part.kind, part, (x, y, z) => y > -0.5 && body(x, y, z) < -0.007);

  const merged = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['info', 4], ['kind', 1], ['skinWeight', 4]]) merged.setAttribute(name, new THREE.Float32BufferAttribute(out[name], size));
  merged.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.skinIndex, 4));
  merged.setIndex(index);
  mesh.geometry.dispose();
  mesh.geometry = merged;
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, bones, joints, uniforms };
}

// Draws all still parts of a weapon that share a material at once. Moving parts (groups named in userData) stay loose.
export function mergeParts(group, moving = []) {
  group.updateWorldMatrix(true, true);
  const byMaterial = new Map(), inverse = group.matrixWorld.clone().invert(), old = [];
  const visit = (o) => {
    if (moving.includes(o)) return mergeParts(o);
    if (o.isMesh) {
      if (!byMaterial.has(o.material)) byMaterial.set(o.material, []);
      byMaterial.get(o.material).push(o);
      old.push(o);
    }
    for (const c of [...o.children]) visit(c);
  };
  for (const c of [...group.children]) visit(c);
  const v = new THREE.Vector3(), m = new THREE.Matrix4(), normal = new THREE.Matrix3();
  for (const [material, meshes] of byMaterial) {
    const pos = [], nor = [], uv = [];
    for (const o of meshes) {
      const { position: p, normal: n, uv: t } = o.geometry.attributes, tri = o.geometry.index?.array ?? [...Array(p.count).keys()];
      normal.getNormalMatrix(m.multiplyMatrices(inverse, o.matrixWorld));
      for (const i of tri) {
        pos.push(...v.fromBufferAttribute(p, i).applyMatrix4(m));
        nor.push(...v.fromBufferAttribute(n, i).applyMatrix3(normal).normalize());
        uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const one = new THREE.Mesh(lighter(geo), material);
    one.castShadow = one.receiveShadow = true;
    group.add(one);
  }
  for (const o of old) { o.removeFromParent(); o.geometry.dispose(); }
}
