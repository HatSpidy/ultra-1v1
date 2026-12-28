import * as THREE from './three.module.js';
import { buildWeapons, hold } from './weapons.js';
import { createHand } from './hands.js';
import { pose, sample, prepare } from './karambit.js';
import { sfx } from './sfx.js';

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
// at: where it is held. weight: how much it drags behind the view. elbow: where the right forearm comes from.
const FEEL = [
  { at: [0.245, -0.172, -0.68, 0, 0.1, 0], weight: 0.85, sway: [[3.6, 2.7], [0.55, 0.4]], body: [[2.9, 2.5], [0.5, 0.42]], recoil: [[4.4, 3.3], [0.42, 0.36]] },
  { at: [0.17, -0.23, -0.69, 0.02, 0.09, 0], weight: 1.25, sway: [[2.8, 2], [0.55, 0.42]], body: [[2.3, 1.9], [0.5, 0.42]], recoil: [[4.2, 3.2], [0.48, 0.44]], elbow: [0.4, -0.52, -0.2] },
  { at: [0.27, -0.16, -0.6, 0, 0, 0], weight: 0.7, sway: [[4, 3.2], [0.55, 0.45]], body: [[3.1, 2.8], [0.5, 0.45]], recoil: [[5, 5], [0.5, 0.5]] },
];

// Clips add to the held pose. x y z rx ry rz: offsets. spin: turns around the trigger finger, open: how far the hand has let go for it.
// pump: 1 is fully back. at: [time, sound or function name] events.
const CLIPS = {
  draw: [
    { length: 0.62, spin: [[0, -1.3], [0.38, -0.02], [0.43, 0]], open: [[0, 1], [0.32, 1], [0.45, 0]],
      x: [[0, 0.06], [0.2, -0.03], [0.62, 0]], y: [[0, -0.36], [0.14, 0.05], [0.36, 0.045], [0.46, -0.024], [0.62, 0]], z: [[0, -0.12], [0.3, -0.12], [0.46, 0.02], [0.62, 0]],
      rx: [[0, -0.2], [0.3, 0.12], [0.46, -0.1], [0.62, 0]], ry: [[0, 1], [0.28, 0.85], [0.47, 0.04], [0.62, 0]], rz: [[0, 0.3], [0.3, -0.1], [0.47, 0.07], [0.62, 0]], at: [[0.02, 'spin'], [0.43, 'cock']] },
    { length: 0.75, pump: [[0, 0], [0.28, 0], [0.4, 1], [0.45, 1], [0.55, 0]],
      x: [[0, 0.06], [0.28, 0], [0.75, 0]], y: [[0, -0.5], [0.24, 0.035], [0.4, 0.01], [0.55, -0.015], [0.75, 0]], z: [[0, 0.1], [0.26, -0.02], [0.4, 0.035], [0.55, -0.03], [0.75, 0]],
      rx: [[0, -0.55], [0.26, 0.2], [0.42, 0.14], [0.56, -0.04], [0.75, 0]], ry: [[0, 0.35], [0.3, 0.06], [0.75, 0]], rz: [[0, 0.7], [0.3, -0.22], [0.45, -0.16], [0.6, 0.04], [0.75, 0]], at: [[0.38, 'rackBack'], [0.53, 'rackForward']] },
  ],
  inspect: [
    { length: 3.5, // a look at the left side, two turns on the finger, one back, then the cylinder is thumbed round
      spin: [[0, 0], [0.75, 0], [0.86, 0.06], [1.5, -2], [1.62, -2.06], [2.05, -1], [2.12, -1]], open: [[0, 0], [0.62, 0], [0.78, 1], [2.02, 1], [2.16, 0]],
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
  ],
};
// The rack after a shotgun blast has to end before the 0.9 s cooldown does.
const RACK = { back: 0.2, open: 0.32, close: 0.39, shut: 0.5 };
const PUMP_WAY = 0.135, COCKED = 0.5;

// ---------- left hand ----------
// Keys are [seconds, pose]: position, then where the thumb and the knuckles point, then curls thumb to little finger.
const left = (position, thumb, knuckles, curls) => pose(position, thumb.map((v) => -v), knuckles, curls);
const FIST = [1.3, 1, 1, 1, 1] /* a thumb past 1 closes over the fingers */, AWAY = left([-0.46, -0.62, -0.2], [-0.2, 0.9, 0.3], [0.2, 0.5, -0.85], [0.6, 0.75, 0.8, 0.85, 0.9]);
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
  const guns = buildWeapons(mount, reflections, true), [revolver, shotgun, knife] = guns.map((g) => g.userData), blade = knife.anim;
  const support = hold(createHand(-1, reflections), shotgun.support), supportGrip = asJoints(shotgun.support.curls);
  support.group.updateMatrix();
  const onPump = support.group.matrix.clone();
  support.group.scale.setScalar(1.35 * SCALE);
  gunScene.add(support.group, shotgun.spent);
  shotgun.spent.scale.setScalar(SCALE);
  shotgun.spent.visible = false;

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const layers = FEEL.map((f) => ({ sway: springs(...f.sway), body: springs(...f.body), recoil: springs(...f.recoil) }));
  const drum = springs([7, 7], [0.36, 0.36]), elbowLag = springs([2.4, 2.4], [0.5, 0.5]);
  let time = 0, weapon = -1, stride = 0, pace = 0, clicks = 0, sinceShot = 9, cocked = true, racked = true, thrown = true;
  let clip = null, clipAt = 0, clipOn = 0, clipCut = false;
  let grounded = true, fallSpeed = 0, last = null;
  const smoothed = [0, 0, 0];
  let leftClip = null, leftAt = 0, leftLive = [...AWAY], leftSpeed = new Array(13).fill(0), reach = 0;
  const spent = { v: new THREE.Vector3(), life: 0 };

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
  revolver.right.side = shotgun.right.side = blade.hand.side = 1;
  support.side = -1;
  const place = ([x, y, z, rx, ry, rz]) => { mount.position.set(x, y, z); mount.rotation.set(rx, ry, rz); };
  const elbows = guns.map((g, i) => {
    place(FEEL[i].at);
    if (i === 2) { blade.update(0, false, false); blade.update(2, false, false); blade.stow(); }
    return FEEL[i].elbow ? new THREE.Vector3(...FEEL[i].elbow) : restElbow([revolver.right, shotgun.right, blade.hand][i]);
  });
  const LEFT_ELBOW = new THREE.Vector3(-0.32, -0.4, -0.1), SUPPORT_ELBOW = new THREE.Vector3(-0.3, -0.58, -0.42);

  // ---------- revolver on the finger ----------
  const GUARD = new THREE.Vector3(0, -0.064, -0.045), grips = [asJoints(revolver.grip.curls), asJoints(shotgun.grip.curls)];
  const POINTING = [[0.95, 0.75, 0.6], [0.2, 0.26, 0.16], [0.86, 0.8, 0.8], [0.9, 0.85, 0.85], [0.92, 0.9, 0.9]];
  const held = { p: revolver.right.group.position.clone(), q: revolver.right.group.quaternion.clone() }, hung = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  { // fingers to the left through the guard, thumb up
    const { group, bones, pose: curl } = revolver.right;
    const z = new THREE.Vector3(1, -0.1, 0.22).normalize(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
    hung.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
    curl(asCurls(POINTING));
    const p = bones.index3.position.clone().multiplyScalar(0.45);
    for (let o = bones.index2; o !== group; o = o.parent) { o.updateMatrix(); p.applyMatrix4(o.matrix); }
    hung.p.copy(GUARD).sub(p.multiplyScalar(1.35).applyQuaternion(hung.q));
  }
  function spinGun(spin, open) {
    const { body, right } = revolver;
    right.group.position.lerpVectors(held.p, hung.p, open);
    right.group.quaternion.slerpQuaternions(held.q, hung.q, open);
    const a = spin * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    body.rotation.x = a;
    body.position.set(0, GUARD.y - (GUARD.y * c - GUARD.z * s), GUARD.z - (GUARD.y * s + GUARD.z * c));
  }

  function play(next) { clip = next; clipAt = 0; clipOn = 1; clipCut = false; }
  const events = { turnDrum() { clicks++; sfx.play('cock'); } };

  function eject() {
    const p = shotgun.spent;
    guns[1].updateWorldMatrix(true, false);
    p.position.set(0.05, 0.08, -0.05).applyMatrix4(guns[1].matrixWorld);
    p.quaternion.copy(mount.quaternion);
    p.rotateX(Math.PI / 2);
    spent.v.set(0.75 + rnd(0.15), 1.15 + rnd(0.15), 0.1 + rnd(0.1));
    spent.life = 0.7;
  }

  function update(cam, dt) {
    time += dt;
    sinceShot += dt;
    if (cam.weapon !== weapon) {
      weapon = cam.weapon;
      sinceShot = 9;
      cocked = racked = thrown = true;
      clip = null;
      if (weapon < 2) play(CLIPS.draw[weapon]);
      for (const l of Object.values(layers[weapon])) { l.x.fill(0); l.v.fill(0); }
    }
    const feel = FEEL[weapon], { sway, body, recoil } = layers[weapon], gentle = calm.matches ? 0.35 : 1, ease = (rate) => 1 - Math.exp(-rate * dt);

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
      body.push([0, -1.9 * hit, 0.4 * hit, -3.4 * hit * w, rnd(0.6) * hit, (weapon === 1 ? 1.5 : 2.2) * hit]);
    }
    if (!cam.ground && grounded && cam.vy > 5) body.push([0, -0.5, 0.15, 1.1, 0, -0.7].map((v) => v * gentle));
    grounded = cam.ground;
    fallSpeed = Math.max(0, -cam.vy);
    const lift = air ? clamp(-cam.vy * 0.0022, -0.035, 0.05) * gentle : 0; // weightless in the air
    const goal = [
      -drag[0] * 0.0042 - (sliding ? 0.035 : 0) - (riding ? 0.05 : 0) + punching * 0.045,
      -drag[1] * 0.0022 + lift - (sliding ? 0.022 : 0) + (riding ? 0.03 : 0) - punching * 0.02,
      -drag[2] * 0.004 + fast * 0.035 + (sliding ? 0.03 : 0) + punching * 0.05,
      -drag[2] * 0.008 - lift * 1.5 + (air ? 0.05 : 0) + (sliding ? 0.07 : 0) + (riding ? 0.13 : 0) + drag[1] * 0.0035 - (weapon === 1 ? punching * 0.1 : 0),
      drag[0] * 0.01 + (sliding ? 0.06 : 0) - punching * 0.16,
      -drag[0] * 0.014 - strafe * 0.075 + (sliding ? 0.34 : 0) + (riding ? 0.46 : 0) + (air ? 0.03 : 0) - punching * 0.12,
    ];
    body.to(goal, dt);
    recoil.to(null, dt);

    // ---------- walking and breathing ----------
    pace += ((cam.ground && !cam.slide ? Math.min(1, cam.speed / 15) : 0) - pace) * ease(cam.ground ? 9 : 6);
    stride += dt * lerp(7.5, 10.8, pace) * (pace > 0.02 ? 1 : 0);
    const p = pace * gentle, heavy = weapon === 1 ? 1.15 : 1;
    // a figure of eight; the wrist follows a little later, and each foot lands with a small jolt
    const jolt = Math.max(0, Math.sin(stride * 2 + 0.5)) ** 6;
    const bob = [
      Math.sin(stride) * 0.019 * p, (Math.sin(stride * 2) * 0.0095 - jolt * 0.005) * p * heavy, Math.cos(stride * 2 - 0.4) * 0.006 * p,
      (Math.sin(stride * 2 - 0.9) * 0.021 - jolt * 0.012) * p, Math.sin(stride - 0.7) * 0.03 * p, Math.cos(stride - 0.5) * 0.034 * p * heavy,
    ];
    const s = (f, o = 0) => Math.sin(time * f + o) * (1 - 0.6 * p) * gentle, breath = s(1.55) + 0.25 * s(3.1, 0.8);
    const idle = [s(0.61, 1) * 0.0022, breath * 0.0032, s(0.83) * 0.0018, breath * 0.0045 + s(2.3, 2) * 0.0016, s(0.73, 4) * 0.006, s(0.49, 2) * 0.008];

    // ---------- clip ----------
    if (clip) {
      if ((cam.dash || cam.slide) && clip.length > 2) clipCut = true;
      const before = clipAt;
      if (!clipCut) clipAt += dt;
      else clipOn *= Math.exp(-26 * dt);
      for (const [t, name] of clip.at) if (!clipCut && before < t && clipAt >= t) (events[name] ?? (() => sfx.play(name)))();
      if (clipAt >= clip.length || clipOn < 0.004) clip = null;
    }
    const track = (name) => (clip ? curve(clip[name], clipAt) * clipOn : 0);
    const offset = ['x', 'y', 'z', 'rx', 'ry', 'rz'].map(track);

    // ---------- after a shot ----------
    let pumped = track('pump'), thumbing = 0;
    if (weapon === 0) {
      if (!cocked && sinceShot > 0.13) { cocked = true; clicks++; }
      // the hammer falls at once, then the thumb drags it back while the cylinder turns
      thumbing = smoothstep(sinceShot, 0.07, 0.13) * (1 - smoothstep(sinceShot, 0.24, 0.36));
      const back = smoothstep(sinceShot, 0.12, 0.22);
      revolver.hammer.rotation.x = sinceShot < 0.12 ? 0 : COCKED * back + 0.16 * Math.sin(back * Math.PI);
      const squeeze = 1 - smoothstep(sinceShot, 0.03, 0.16);
      revolver.trigger.rotation.x = squeeze * 0.35;
      revolver.drum.rotation.z = drum.to([clicks * Math.PI / 3], dt)[0];
      const open = smoothstep(track('open'), 0, 1), turns = clip ? curve(clip.spin, clipAt) : 0;
      spinGun((turns - Math.round(turns)) * (clip ? clipOn : 0), open);
      const curls = grips[0].map((c, i) => mix(c, POINTING[i], open));
      curls[0] = mix(curls[0], [0.35, 0.25, 0.15], thumbing);
      curls[1] = mix(curls[1], [0.3, 0.24, 0.12], squeeze * (1 - open));
      revolver.right.pose(asCurls(curls));
    } else if (weapon === 1) {
      const { back, open, close, shut } = RACK;
      if (sinceShot < 1) pumped = Math.max(pumped, sinceShot < close ? smoothstep(sinceShot, back, open) : 1 - smoothstep(sinceShot, close, shut));
      if (!thrown && sinceShot > open - 0.02) { thrown = true; eject(); sfx.play('rackBack'); body.push([0, -0.12, 0.75, 0.9, 0.2, -1.2]); }
      if (!racked && sinceShot > shut - 0.02) { racked = true; sfx.play('rackForward'); body.push([0, 0.1, -0.85, -1.3, -0.1, 1.3]); }
      shotgun.pump.position.z = pumped * PUMP_WAY;
      shotgun.bolt.position.z = pumped * 0.085;
      const squeeze = 1 - smoothstep(sinceShot, 0.05, 0.2);
      shotgun.trigger.rotation.x = squeeze * -0.2;
      const curls = grips[1].slice();
      curls[1] = mix(curls[1], [0.45, 0.35, 0.2], squeeze);
      shotgun.right.pose(asCurls(curls));
      const arc = smoothstep(sinceShot, 0.12, open) * (1 - smoothstep(sinceShot, close, 0.68)); // the gun tips up into the rack
      offset[0] += arc * 0.02; offset[1] += arc * 0.025; offset[3] += arc * 0.17; offset[4] += arc * 0.2; offset[5] -= arc * 0.24;
    }

    place(feel.at.map((v, i) => v + sway.x[i] + body.x[i] + recoil.x[i] + bob[i] + idle[i] + offset[i]));
    elbowLag.to([0, 1, 2].map((i) => sway.x[i] * 0.5 + body.x[i] * 0.6 + recoil.x[i] * 0.45 + bob[i] * 0.4 + offset[i] * 0.45), dt);
    shoulderSide.copy(elbows[weapon]).add(scratch.fromArray(elbowLag.x));

    if (weapon === 2) blade.update(dt, cam.ground && cam.speed < 1, cam.dash);
    else blade.stow();
    guns.forEach((g, i) => { g.visible = i === weapon; });
    if (weapon === 2) aimForearm(blade.hand, shoulderSide, 0.55, 0.6);
    else aimForearm(weapon ? shotgun.right : revolver.right, shoulderSide, 1.05);
    moveLeft(dt);

    shotgun.spent.visible = spent.life > 0;
    if (spent.life > 0) {
      spent.life -= dt;
      spent.v.y -= 6.5 * dt;
      shotgun.spent.position.addScaledVector(spent.v, dt);
      shotgun.spent.rotateX(dt * 17);
      shotgun.spent.rotateZ(dt * 6);
    }
  }

  // ---------- left hand: on the pump, or away to punch and toss ----------
  const grip = new THREE.Matrix4(), gp = new THREE.Vector3(), gq = new THREE.Quaternion(), gs = new THREE.Vector3(), elbow = new THREE.Vector3();
  function moveLeft(dt) {
    const { group } = support, onGun = weapon === 1;
    if (onGun) {
      shotgun.pump.updateWorldMatrix(true, false);
      grip.multiplyMatrices(shotgun.pump.matrixWorld, onPump).decompose(gp, gq, gs);
    }
    if (leftClip) {
      const before = leftLive;
      leftAt += dt;
      leftLive = sample(leftClip, leftAt, new Array(13));
      if (dt > 0) leftSpeed = leftLive.map((v, c) => (v - before[c]) / dt);
      const end = leftClip.times.at(-1);
      reach = onGun ? 1 - smoothstep(leftAt, end * 0.42, end * 0.9) : 1; // back to the pump rather than out of sight
      if (leftAt >= end) { leftClip = null; reach = 0; }
    } else reach = 0;
    group.visible = onGun || !!leftClip;
    if (!group.visible) return;
    const tight = smoothstep(leftLive[8], 0.95, 1.25);
    const curls = supportGrip.map((c, i) => (reach ? mix(c, [0, 1, 2].map((j) => Math.min(1.1, leftLive[8 + i]) * (i && !j ? 1 + 0.22 * tight : 1)), reach) : c));
    support.pose({ ...asCurls(curls), clench: tight * reach });
    group.position.fromArray(leftLive);
    group.quaternion.fromArray(leftLive, 3);
    if (onGun) { group.position.lerp(gp, 1 - reach); group.quaternion.slerp(gq, 1 - reach); }
    elbow.copy(LEFT_ELBOW).lerp(SUPPORT_ELBOW, onGun ? 1 - reach : 0).addScaledVector(scratch.fromArray(elbowLag.x), 1);
    aimForearm(support, elbow, 0.95);
  }
  function playLeft(next) {
    const onGun = weapon === 1;
    if (leftClip) { /* carries on from where it is */ } else if (onGun) {
      leftLive = [...support.group.position, ...support.group.quaternion.toArray(), 0, ...supportGrip.map((c) => c[0])];
      leftSpeed.fill(0);
    } else { leftLive = [...next.from]; leftSpeed.fill(0); }
    leftClip = prepare(next, leftLive, leftSpeed);
    leftAt = 0;
  }

  return {
    update,
    get weapon() { return weapon; },
    muzzle: (to) => guns[weapon].userData.muzzle.getWorldPosition(to),
    fired() {
      if (clip) clipCut = true;
      sinceShot = 0;
      const { recoil } = layers[weapon], side = rnd(1);
      if (weapon === 0) {
        cocked = false;
        recoil.push([0.3 * side, 0.9, 3.4, 11.5, 1 + side * 1.2, -2.8 + side * 1.6]);
      } else {
        racked = thrown = false;
        recoil.push([0.2 * side, 0.55, 4.6, 6.4, side * 0.9, 2.4 + side * 1.6]);
      }
    },
    slash(heavy) { blade.slash(heavy); },
    inspect() {
      if (weapon === 2) blade.inspect();
      else if (!clip && sinceShot > 0.6) play(CLIPS.inspect[weapon]);
    },
    punch() { playLeft(PUNCH); },
    toss() { playLeft(TOSS); },
  };
}
