import * as THREE from './three.module.js';
import { buildWeapons } from './weapons.js';
import { WEAPONS } from './shared.js';
import { lighter } from './lighter.js';
import { buildSoldier, soldierMaterial, mergeParts, WRIST_IN_FIST, ANKLE, DIR, UPPER, FORE, THIGH, SHIN } from './foeparts.js';
import { createRagdoll, floorUnder, wallNear, HIP, SHOULDER, HEAD, ELBOW, WRIST, KNEE, ANKLE as ANKLES, TOE } from './ragdoll.js';

// Moves the opponent. All it knows is where the player is and looks, and a few flags; the rest is worked out here.
// The body faces -z with its feet at y = 0 of the root, which sits exactly where the player is.

const { clamp, lerp } = THREE.MathUtils;
const { abs, max, min, sin, cos, PI, hypot } = Math;
const rnd = (n) => (Math.random() - 0.5) * 2 * n;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const angle = (a) => Math.atan2(sin(a), cos(a)); // the short way round

// ---------- skeleton maths, all in the space of the opponent's root ----------
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const euler = new THREE.Euler(), inverse = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), basis = new THREE.Matrix4();
const turn = (q, x, y, z) => q.setFromEuler(euler.set(x, y, z, 'YXZ'));
const place = (bone, parentQ, q) => bone.quaternion.copy(inverse.copy(parentQ).invert()).multiply(q);
// Rotation whose y axis is up and whose x axis is as close to right as it can be.
const axes = (q, right, up) => {
  va.copy(up).normalize();
  vb.copy(right).addScaledVector(va, -right.dot(va)).normalize();
  return q.setFromRotationMatrix(basis.makeBasis(vb, va, vc.crossVectors(vb, va)));
};

// Bends a two-bone limb so its end lands on target, with the joint towards pole. Pulls target into reach.
// outQ receives the direction of the lower bone.
function solve(l, start, target, pole, parentQ, outQ) {
  const { a, b } = l, along = va.subVectors(target, start);
  const d = clamp(along.length(), abs(a - b) + 0.05, (a + b) * 0.998);
  along.normalize();
  target.copy(start).addScaledVector(along, d);
  const side = vb.copy(pole).addScaledVector(along, -pole.dot(along)).normalize();
  const atStart = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const bend = PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  const hinge = vc.crossVectors(side, along);
  const upper = along.multiplyScalar(cos(atStart)).addScaledVector(side, sin(atStart));
  outQ.setFromRotationMatrix(basis.makeBasis(upper, hinge, side.crossVectors(upper, hinge))).multiply(l.toRest);
  place(l.upper, parentQ, outQ);
  qa.setFromAxisAngle(l.hinge, bend / 2);
  l.mid.quaternion.copy(qa);
  l.lower.quaternion.copy(qa);
  outQ.multiply(qa).multiply(qa);
}

// Follows a target with weight: it lags, overshoots a little and settles. Kick it by adding to v.
export function spring(stiffness, damping) {
  return {
    x: 0, v: 0,
    to(target, dt) {
      const n = Math.ceil(dt / 0.008) || 1, h = dt / n; // small steps stay stable at any frame rate
      for (let i = 0; i < n; i++) {
        this.v += ((target - this.x) * stiffness - this.v * damping) * h;
        this.x += this.v * h;
      }
      return this.x;
    },
  };
}

// A smooth curve through keys at these moments of a slash: rest, wound up, cutting, followed through, rest.
const CUT_AT = [0, 0.17, 0.38, 0.56, 1], CUT_TIME = 0.52;
function cutCurve(t, keys) {
  if (t >= 1) return 0;
  let i = 0;
  while (i < 3 && t > CUT_AT[i + 1]) i++;
  const slope = (k) => (k === 0 || k === 4 ? 0 : (keys[k + 1] - keys[k - 1]) / (CUT_AT[k + 1] - CUT_AT[k - 1]));
  const w = CUT_AT[i + 1] - CUT_AT[i], u = (t - CUT_AT[i]) / w, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * keys[i] + (u3 - 2 * u2 + u) * w * slope(i) + (3 * u2 - 2 * u3) * keys[i + 1] + (u3 - u2) * w * slope(i + 1);
}
// Two slashes take turns: one out of the right shoulder, one coming back.
const CUTS = [
  {
    chest: [0, -1.0, 0.6, 1.2, 0], hips: [0, -0.5, 0.45, 0.65, 0], lean: [0, 0.12, -0.42, -0.44, 0], lunge: [0, 0.06, -0.2, -0.17, 0],
    x: [0, 0.34, -0.12, -0.6, 0], y: [0, 0.3, 0.06, -0.24, 0], z: [0, 0.32, -0.42, -0.1, 0],
    yaw: [0, -1.0, 0.5, 1.5, 0], roll: [0, -0.2, 0.9, 0.8, 0],
  },
  {
    chest: [0, 0.9, -0.3, -0.95, 0], hips: [0, 0.45, -0.25, -0.5, 0], lean: [0, -0.2, -0.4, -0.2, 0], lunge: [0, 0.02, -0.2, -0.15, 0],
    x: [0, -0.52, 0.0, 0.38, 0], y: [0, -0.26, 0.1, 0.34, 0], z: [0, 0.06, -0.42, -0.02, 0],
    yaw: [0, 1.2, -0.3, -1.1, 0], roll: [0, 1.1, 0.4, -0.5, 0],
  },
];
const JAB = { chest: [0, 0.4, -0.75, -0.6, 0], hips: [0, 0.15, -0.35, -0.3, 0], reach: [0, 0.2, 1, 0.75, 0] };

// How each weapon is held. at: from the top of the chest. grip: where the right hand closes, with its tilt.
// turn: how far the chest turns away from the aim. left: the supporting hand, relative to the weapon.
// pair: one in each hand. carry: where it goes on the run, with its rotation. long: shot from the shoulder with both hands. kick: how hard it recoils into gun, body and shoulder.
const KNIFE = { at: [0.2, 0.03, -0.36], scale: 1.6, grip: [0, -0.08, 0.012], tilt: 0.05, turn: 0.18, carry: [0.21, -0.04, -0.3], carryTurn: [0, 0, 0], kick: [0, 0, 0] };
const HOLDS = [
  { at: [0.05, 0.06, -0.47], scale: 0.88, grip: [0, -0.105, 0.085], tilt: 0.3, turn: -0.12, left: [-0.022, -0.125, 0.052], leftTurn: [0.35, -0.75, 0], carry: [0.2, -0.17, -0.25], carryTurn: [0.18, 0.1, 0], kick: [17, 0.12, 0.1] },
  { long: true, at: [0.12, -0.02, -0.52], scale: 1, grip: [0, -0.062, 0.175], tilt: 0.45, turn: -0.62, left: [-0.004, 0.012, -0.43], leftTurn: [1.15, 0, -0.3], carry: [0.06, -0.1, -0.37], carryTurn: [0.62, 0.85, -0.25], kick: [21, 0.3, 0.45] },
  KNIFE,
  { long: true, at: [0.12, 0, -0.5], scale: 1, grip: [0, -0.107, 0.175], tilt: 0.45, turn: -0.55, left: [-0.004, 0.04, -0.34], leftTurn: [1.15, 0, -0.3], carry: [0.06, -0.06, -0.37], carryTurn: [0.55, 0.8, -0.25], kick: [7, 0.1, 0.14] },
  { at: [0.05, 0.06, -0.47], scale: 0.88, grip: [0, -0.1, 0.085], tilt: 0.3, turn: -0.12, left: [-0.022, -0.12, 0.052], leftTurn: [0.35, -0.75, 0], carry: [0.2, -0.17, -0.25], carryTurn: [0.18, 0.1, 0], kick: [21, 0.17, 0.14] },
  { long: true, at: [0.12, -0.02, -0.5], scale: 1, grip: [0, -0.062, 0.175], tilt: 0.45, turn: -0.6, left: [-0.004, 0.043, -0.3], leftTurn: [1.15, 0, -0.3], carry: [0.06, -0.1, -0.35], carryTurn: [0.62, 0.85, -0.25], kick: [21, 0.3, 0.45] },
  { ...KNIFE, scale: 1.5, grip: [0, -0.055, 0] },
  { long: true, at: [0.12, 0, -0.5], scale: 1, grip: [0, -0.107, 0.175], tilt: 0.45, turn: -0.55, left: [-0.004, 0.04, -0.34], leftTurn: [1.15, 0, -0.3], carry: [0.06, -0.06, -0.37], carryTurn: [0.55, 0.8, -0.25], kick: [24, 0.3, 0.4] },
  { long: true, at: [0.16, -0.12, -0.34], scale: 1.3, grip: [0, 0, -0.008], tilt: 0.05, turn: -0.1, left: [0, -0.2, -0.008], leftTurn: [0.05, 0, 0], carry: [0.16, -0.14, -0.3], carryTurn: [-0.1, 0, -0.5], kick: [0, 0, 0] },
  { ...KNIFE, scale: 1.45, grip: [0, 0, 0.02], pair: true },
  { long: true, at: [0.12, 0, -0.5], scale: 1, grip: [0, -0.107, 0.175], tilt: 0.45, turn: -0.55, left: [-0.004, 0.04, -0.34], leftTurn: [1.15, 0, -0.3], carry: [0.06, -0.06, -0.37], carryTurn: [0.55, 0.8, -0.25], kick: [18, 0.22, 0.3] },
].map((h) => ({ ...h, at: new THREE.Vector3(...h.at), grip: new THREE.Vector3(...h.grip), carry: new THREE.Vector3(...h.carry), left: h.left && new THREE.Vector3(...h.left),
  leftTurn: h.left && new THREE.Quaternion().setFromEuler(new THREE.Euler(...h.leftTurn, 'YXZ')) }));
const JAB_TURN = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.1, -1.2, 'YXZ')), JAB_AT = new THREE.Vector3(-0.1, 0.24, -0.95);
const SWAP_TIME = 0.34, DEAD_TIME = 1.02, FADE_TIME = 0.4; // the server brings a player back after 1.5 s

// A foot on its way somewhere: the ankle's place, how far the heel is up, the bend of the toes and where it points.
const foot = { x: 0, y: 0, z: 0, heel: 0, toe: 0, yaw: 0 };
// Mixes in a pose given from the hip: out to its side, up, and forwards along (fx, fz).
function mixFoot(k, hip, fx, fz, side, out, up, forward, heel) {
  if (k < 0.001) return;
  foot.x = lerp(foot.x, hip.x - side * out * fz + forward * fx, k);
  foot.y = lerp(foot.y, hip.y + up, k);
  foot.z = lerp(foot.z, hip.z + side * out * fx + forward * fz, k);
  foot.heel = lerp(foot.heel, heel, k);
  foot.yaw = foot.yaw + angle(Math.atan2(-fx, -fz) - side * 0.1 - foot.yaw) * k;
  foot.toe *= 1 - k;
}

// Everything a body consists of, standing at rest: { root, mesh, bones, joints, uniforms, hold, guns }
function build(envMap) {
  const root = new THREE.Group(), { mesh, ...rest } = buildSoldier(envMap);
  root.add(mesh);
  const hold = new THREE.Group(), guns = buildWeapons(hold, envMap, false), { pump } = guns[1].userData, { drum } = guns[0].userData, { barrels } = guns[5].userData, { left } = guns[9].userData.knife.userData;
  guns.forEach((g, i) => {
    mergeParts(g, [pump, drum, barrels, left]);
    g.scale.setScalar(HOLDS[i].scale);
    if (WEAPONS[i].range) g.rotation.y = 1.2; // the blade shows its side to whoever the opponent faces
  });
  root.add(hold);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false; // the arena's shadow map is drawn once, without anybody in it
    o.receiveShadow = true;
    if (!o.material.transparent) o.layers.enable(1); // for the shadow in view.js
  });
  root.visible = false;
  return { root, mesh, hold, guns, ...rest };
}
// A second body with its own bones and colours. Geometry, pictures and shaders are shared.
function copy(body) {
  const twin = new Map(), data = new Map();
  body.root.traverse((o) => { data.set(o, o.userData); o.userData = {}; }); // clone() would turn the parts named in there into text
  const root = body.root.clone();
  const pair = (a, b) => { twin.set(a, b); a.children.forEach((c, i) => pair(c, b.children[i])); };
  pair(body.root, root);
  const now = (o) => twin.get(o) ?? o, all = (list) => Object.fromEntries(Object.entries(list).map(([k, v]) => [k, now(v)]));
  for (const [o, was] of data) { o.userData = was; now(o).userData = all(was); }
  const mesh = now(body.mesh), { material, uniforms } = soldierMaterial(body.mesh.material.envMap, body.uniforms.detail.value);
  mesh.material = material;
  mesh.bind(new THREE.Skeleton(body.mesh.skeleton.bones.map(now), body.mesh.skeleton.boneInverses), body.mesh.bindMatrix);
  return { root, mesh, hold: now(body.hold), guns: body.guns.map(now), bones: all(body.bones), joints: body.joints, uniforms };
}
// Every shape in three weights: as built, for a few metres away, and for far away
const levels = new Map(), CELLS = { body: [0.024, 0.05], gun: [0.012, 0.03] };
function weigh(body) {
  body.root.traverse((o) => {
    if (!o.isMesh || levels.has(o.geometry)) return;
    const g = o.geometry, all = [g];
    for (const cell of o === body.mesh ? CELLS.body : CELLS.gun) {
      const last = all.at(-1);
      if (last.index?.count > 900) { const next = lighter(g, cell); all.push(next.index.count < last.index.count * 0.75 ? next : last); } else all.push(last);
    }
    levels.set(g, all);
  });
}
export function createFoes(scene, envMap, count) {
  const first = build(envMap), bodies = [first];
  weigh(first);
  while (bodies.length < count) bodies.push(copy(first));
  return bodies.map((body) => { scene.add(body.root); return animate(body); });
}

function animate({ root, mesh, bones, joints, uniforms, hold, guns }) {
  const { pump } = guns[1].userData, { drum } = guns[0].userData, { barrels } = guns[5].userData, { left: second } = guns[9].userData.knife.userData;

  const offset = (child, parent) => new THREE.Vector3(...joints[child].from.map((v, i) => v - joints[parent].from[i]));
  const spineOff = offset('spine', 'hips'), chestOff = offset('chest', 'spine');
  // limb: rest direction of the bones, and the axis it bends around
  const chain = (names, side, a, b, dir, hinge) => ({
    upper: bones[names[0] + side], mid: bones[names[1] + side], lower: bones[names[2] + side], a, b, hinge,
    toRest: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, hinge, new THREE.Vector3().crossVectors(dir, hinge))).invert(),
  });
  const sides = [['R', 1], ['L', -1]];
  const arms = sides.map(([k, s]) => ({
    ...chain(['arm', 'elbow', 'fore'], k, UPPER, FORE, new THREE.Vector3(s * DIR[0], DIR[1], 0), new THREE.Vector3(-DIR[1], s * DIR[0], 0)),
    side: s, girdle: bones['girdle' + k], girdleOff: offset('girdle' + k, 'chest'), off: offset('arm' + k, 'chest'), wrist: new THREE.Vector3(), hand: bones['hand' + k],
    wristOff: new THREE.Vector3(s * DIR[0], DIR[1], 0).multiplyScalar(FORE),
  }));
  const legs = sides.map(([k, s]) => ({
    ...chain(['thigh', 'knee', 'shin'], k, THIGH, SHIN, new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0)),
    side: s, off: offset('thigh' + k, 'hips'), foot: bones['foot' + k], toe: bones['toe' + k],
    at: new THREE.Vector3(), pole: new THREE.Vector3(),
    // standing: where the foot is in the world, and the step that takes it somewhere better
    standX: 0, standZ: 0, standYaw: 0, fromX: 0, fromZ: 0, fromYaw: 0, step: 1,
    // running: where it came down in the world, or where it left the floor, seen from the body
    down: false, runX: 0, runZ: 0, runYaw: 0,
  }));

  const hipsQ = new THREE.Quaternion(), spineQ = new THREE.Quaternion(), chestQ = new THREE.Quaternion();
  const neckQ = new THREE.Quaternion(), headQ = new THREE.Quaternion(), limbQ = new THREE.Quaternion(), freeQ = new THREE.Quaternion();
  const chestAt = new THREE.Vector3(), start = new THREE.Vector3(), pole = new THREE.Vector3(), wanted = new THREE.Vector3(), free = new THREE.Vector3();
  const leanF = spring(85, 9), leanS = spring(85, 9), squash = spring(150, 13), recoil = spring(230, 16), lag = spring(110, 10), aimLag = spring(140, 13);
  const hurtF = spring(150, 11), hurtS = spring(150, 11), hurtT = spring(130, 10), headLag = spring(120, 9);
  const past = [], wall = { x: 0, z: 0 }, look = { foe: 0xffffff };
  let clock = 0, vx = 0, vy = 0, vz = 0, slowAhead = 0, slowAside = 0, slowUp = 0, fall = 0, lastYaw = 0, spin = 0;
  let slide = 0, dash = 0, air = 0, slam = 0, ride = 0, kick = 0, thump = 0, sink = 0, flying = false, airTime = 0, wallSeen = 9, wallGap = 1;
  let moving = 0, phase = 0, hipYaw = 0, travel = 0, lead = 0;
  let cut = 1, cutKind = 0, jabbing = false, weapon = 0, held = 0, swap = 1, stance = 0, sinceShot = 9, loading = false, alert = 0, drumTurn = 0, drumGoal = 0;
  let dead = 0, deadFor = 0, sparkFor = 0, late = 0;

  // Standing feet stay where they are in the world. They take a step when the body has turned or moved away.
  function stand(l, i, foe, s, c, dt, jumped) {
    const x = l.side * 0.165, z = i ? -0.13 : 0.15, yaw = foe.yaw + (i ? 0.12 : -0.5);
    const wx = foe.x + x * c + z * s, wz = foe.z - x * s + z * c;
    if (jumped) { l.standX = wx; l.standZ = wz; l.standYaw = yaw; l.step = 1; return; }
    const off = hypot(wx - l.standX, wz - l.standZ), twist = abs(angle(yaw - l.standYaw)), other = legs[1 - i];
    if (l.step >= 1 && other.step >= 1 && (off > 0.13 || twist > 0.55)) {
      // the foot that is worse off goes first
      if (i && hypot(foe.x + -x * c + 0.15 * s - other.standX, foe.z + x * s + 0.15 * c - other.standZ) > off) return;
      l.step = 0;
      l.fromX = l.standX; l.fromZ = l.standZ; l.fromYaw = l.standYaw;
    }
    if (l.step >= 1) return;
    l.step = min(1, l.step + dt / 0.23);
    const t = smooth(0, 1, l.step);
    l.standX = lerp(l.fromX, wx, t);
    l.standZ = lerp(l.fromZ, wz, t);
    l.standYaw = l.fromYaw + angle(yaw - l.fromYaw) * t;
  }

  // seen: false while out of the picture. Then it costs next to nothing, but keeps enough of its motion to come back mid-stride.
  function update(foe, dt, time, spark, seen = true) {
    mesh.visible = hold.visible = seen || !foe;
    late += dt;
    if (foe && !seen && late < 0.1) return;
    dt = late;
    late = 0;
    if (!foe) {
      if (dead && root.visible) corpse(dt, spark);
      else root.visible = false;
      return;
    }
    if (dead) wake();
    clock += dt;
    const dx = foe.x - root.position.x, dy = foe.y - root.position.y, dz = foe.z - root.position.z;
    const moved = hypot(dx, dz);
    const jumped = !root.visible || (moved > 3 && moved > 90 * dt); // a respawn is not running
    root.visible = true;
    root.position.set(foe.x, foe.y, foe.z);
    root.rotation.y = foe.yaw;
    const ease = (rate) => 1 - Math.exp(-rate * dt);

    // ---------- what is the player doing ----------
    // Speed over the last moments, not over one frame: the network does not deliver evenly.
    if (jumped) { past.length = 0; vx = vy = vz = slowAhead = slowAside = slowUp = fall = sink = air = slide = dash = 0; flying = false; lastYaw = foe.yaw; moving = 0; }
    past.push({ t: clock, x: foe.x, y: foe.y, z: foe.z });
    while (past.length > 2 && clock - past[1].t > 0.05) past.shift();
    const near = past.length > 2 ? past[past.length >> 1] : past[0], span = clock - past[0].t, short = clock - near.t;
    if (span > 0.001) {
      vx += ((foe.x - past[0].x) / span - vx) * ease(38);
      vz += ((foe.z - past[0].z) / span - vz) * ease(38);
      if (short > 0.001) vy += ((foe.y - near.y) / short - vy) * ease(45);
    }
    fall = max(-vy, fall * Math.exp(-9 * dt));
    const s = sin(foe.yaw), c = cos(foe.yaw), speed = hypot(vx, vz);
    const ahead = -vx * s - vz * c, aside = vx * c - vz * s;
    const floor = floorUnder(foe.x, foe.y, foe.z, 0.3, 0.5), gap = foe.y - floor;
    const was = flying;
    flying = gap > 0.35 || (gap > 0.07 && (was || vy > 5 || vy < -4));
    airTime = flying ? airTime + dt : 0;
    if (flying && !was) { lead = phase < 0.5 ? 1 : 0; squash.v -= vy > 6 ? 1.1 : 0; } // the push stretches the body
    if (!flying && was) {
      squash.v += clamp(fall * 0.13, 0, 3.6);
      if (fall > 42) thump = 1;
      fall = 0;
    }
    if (!flying && !was && abs(dy) < 0.8) sink = clamp(sink - dy, -0.45, 0.45); // steps lift the feet first, then the body
    sink *= Math.exp(-13 * dt);

    const reachWall = wallNear(foe.x, foe.y, foe.z, wall);
    wallSeen = reachWall < 1 ? 0 : wallSeen + dt;
    if (reachWall < 1) wallGap = reachWall;
    if (flying && airTime > 0.14 && wallSeen < 0.12 && vy - slowUp > 8 && vy > 6 && kick < 0.2) { kick = 1; lead = phase < 0.5 ? 1 : 0; }
    slowUp += (vy - slowUp) * ease(9);
    kick = max(0, kick - dt / 0.36);
    thump = max(0, thump - dt / 0.5);
    const riding = flying && reachWall < 0.75 && airTime > 0.12 && kick < 0.4 && (foe.slide || (abs(vy) < 7.5 && speed > 2));
    ride += ((riding ? 1 : 0) - ride) * ease(13);
    slam += ((flying && vy < -40 ? 1 : 0) - slam) * ease(22);
    slide += (((foe.slide || foe.h < 1.2) && !riding ? 1 : 0) - slide) * ease(13);
    dash += ((foe.dash ? 1 : 0) - dash) * ease(foe.dash ? 24 : 11);
    air += ((flying ? 1 : 0) - air) * ease(flying ? 14 : 20);

    slowAhead += (ahead - slowAhead) * ease(5);
    slowAside += (aside - slowAside) * ease(5);
    moving += (smooth(0.8, 4, speed) - moving) * ease(speed > 2 ? 18 : 12);
    const pace = min(1, speed / 16) * moving, ground = (1 - air) * (1 - slide) * (1 - dash), run = pace * max(ground, ride);
    const turned = jumped || dt < 0.001 ? 0 : clamp(angle(foe.yaw - lastYaw) / dt, -14, 14);
    lastYaw = foe.yaw;
    spin += (turned - spin) * ease(22);
    const behind = aimLag.to(clamp(-spin * 0.045, -0.4, 0.4), dt); // the chest arrives after the eyes

    // The hips turn towards the way it runs, so strafing legs stride instead of shuffling. The chest keeps the aim.
    // Standing they rest between the feet, which wait before they step after a turn.
    if (speed > 1) travel += angle(Math.atan2(-aside, ahead) - travel) * ease(30);
    const back = Math.atan2(aside, -ahead), forwards = smooth(-0.65, -0.15, ahead / max(speed, 0.1));
    const wide = lerp(1, 1.35, max(slide, dash));
    const between = clamp(angle(legs[0].standYaw - foe.yaw + angle(legs[1].standYaw - legs[0].standYaw) / 2 + 0.19), -0.75, 0.75);
    const hipGoal = lerp(between, lerp(clamp(back, -0.6, 0.6), clamp(angle(travel), -0.95 * wide, 0.95 * wide), forwards), moving);
    hipYaw += (hipGoal - hipYaw) * ease(12);
    const tx = -sin(travel), tz = -cos(travel); // the way it moves, seen from the body
    const nx = wall.x * c - wall.z * s, nz = wall.x * s + wall.z * c; // away from the wall

    const cycle = 1.35 + 0.27 * min(speed, 18), duty = clamp(0.84 / cycle, 0.14, 0.6), reach = duty * cycle;
    if (!jumped) phase = (phase + (moved / cycle) * (1 - 0.8 * max(air * (1 - ride), slide))) % 1;
    const swing = cos((phase - 0.06) * PI * 2) * run; // 1: right leg in front
    const bounce = -cos((phase - duty / 2) * PI * 4) * run;
    const breath = sin(time * 1.9), shift = sin(time * 0.55) * (1 - moving) * ground;

    // ---------- hands: what are they busy with ----------
    const recoilNow = recoil.to(0, dt);
    if (cut < 1) cut = min(1, cut + dt / CUT_TIME);
    if (foe.weapon !== weapon) { weapon = foe.weapon; swap = jumped ? 1 : 0; }
    swap = min(1, swap + dt / SWAP_TIME);
    if (swap > 0.42) held = weapon; // the old one goes down before the new one comes up
    const away = swap < 0.42 ? smooth(0, 0.42, swap) : 1 - smooth(0.42, 1, swap);
    const grip = HOLDS[held], CUT = CUTS[cutKind], slashing = jabbing ? 1 : cut, jab = jabbing ? cut : 1;
    stance += (grip.turn - stance) * ease(12);
    sinceShot += dt;
    alert += ((sinceShot < 1.1 || cut < 1 ? 1 : 0) - alert) * ease(sinceShot < 1.1 ? 40 : 6);
    const carry = max(run * smooth(0.35, 0.8, ahead / max(speed, 0.1)), dash * 0.6, slam) * (1 - alert) * (1 - ride * 0.5);
    const racking = held === 1 ? smooth(0.2, 0.32, sinceShot) - smooth(0.36, 0.52, sinceShot) : 0; // the shotgun's pump
    const broken = held === 5 && loading ? smooth(0.22, 0.42, sinceShot) - smooth(1.28, 1.44, sinceShot) : 0, fetching = broken * smooth(0.42, 0.66, sinceShot); // the double barrel
    barrels.rotation.x = -0.58 * broken;
    pump.position.z = 0.095 * racking;
    drumTurn += (drumGoal - drumTurn) * ease(20);
    drum.rotation.z = drumTurn;

    // ---------- in the air: push off, tuck, open up, reach for the floor just before it comes ----------
    const landing = flying && vy < -1 ? smooth(0.26, 0.06, gap / -vy) : 0;
    const rising = smooth(5, 15, vy) * (1 - landing), falling = smooth(4, 16, -vy) * (1 - landing), apex = 1 - rising - falling - landing;
    const loose = air * (1 - slam) * (1 - ride), tuck = apex * loose, paddle = sin(airTime * 7) * 0.08 * smooth(0.3, 0.8, airTime);

    // ---------- trunk ----------
    const twist = hurtT.to(0, dt), hurtA = hurtF.to(0, dt), hurtB = hurtS.to(0, dt), whip = headLag.to(hurtA * 0.8 + behind * 0.1, dt);
    const crouch = clamp(squash.to(0.04 + 0.035 * pace * ground + 0.06 * dash + 0.3 * smooth(0, 0.5, thump), dt), -0.05, 0.5) * (1 - slide);
    const heavy = max(0, crouch - 0.08); // extra bend while a landing is absorbed
    const f = leanF.to(clamp(-0.03 * ahead - 0.024 * (ahead - slowAhead), -0.68, 0.36) * (1 - slide) * (1 - air * 0.55) - 0.42 * dash * -tz
      + (0.12 * clamp(vy / 14, -1, 1) - 0.12) * air * (1 - slam) + slam * 0.16, dt);
    const r = leanS.to(clamp(-0.019 * aside - 0.022 * (aside - slowAside) - 0.016 * spin * pace, -0.42, 0.42) * (1 - slide * 0.6) - 0.4 * dash * tx - nx * (0.32 * ride + 0.35 * kick), dt);
    const lean = f + slide * 0.66 - heavy * 1.55 + cutCurve(slashing, CUT.lean) + recoilNow * grip.kick[1] + hurtA + nz * 0.3 * (ride + kick) - 0.42 * smooth(0, 0.5, thump) - 0.16 * tuck;
    const hips = bones.hips.position.set(
      shift * 0.03 + sin(phase * PI * 2) * 0.016 * run,
      0.95 - crouch + bounce * 0.036 - 0.73 * slide + breath * 0.002 + sink,
      slide * 0.16 + heavy * 0.38 - lean * 0.13 * (1 - slide) + cutCurve(slashing, CUT.lunge));
    turn(hipsQ, lean * 0.4 + slide * 0.12, hipYaw + swing * 0.2 + stance * 0.3 * (1 - moving) + cutCurve(slashing, CUT.hips) + cutCurve(jab, JAB.hips) + twist * 0.3,
      r * 0.6 + shift * 0.055 + sin(phase * PI * 2) * 0.07 * run + slide * 0.1);
    turn(chestQ, lean + breath * 0.012, stance * (1 - 0.6 * carry) + behind + twist - recoilNow * grip.kick[2] - swing * (0.24 + 0.14 * carry) + hipYaw * 0.14 + cutCurve(slashing, CUT.chest) + cutCurve(jab, JAB.chest),
      r + hurtB - shift * 0.035 - sin(phase * PI * 2) * 0.045 * run + slide * 0.16);
    turn(headQ, foe.pitch * 0.75 - heavy * 0.2 + slide * 0.12 + whip * 0.9 - 0.03 * bounce, -0.04 * swing + twist * 0.4, r * 0.25 + hurtB * 0.6);
    spineQ.copy(hipsQ).slerp(chestQ, 0.5);
    neckQ.copy(chestQ).slerp(headQ, 0.45);
    poseTrunk();
    bones.chest.scale.setScalar(1 + breath * 0.006);

    // ---------- legs ----------
    const hx = -sin(hipYaw), hz = -cos(hipYaw);
    for (let i = 0; i < 2; i++) {
      const l = legs[i], first = i === lead;
      start.copy(l.off).applyQuaternion(hipsQ).add(hips);
      stand(l, i, foe, s, c, dt, jumped);
      const p = (phase + i * 0.5) % 1;
      const width = l.side * lerp(0.085, 0.045, pace), sx = -width * hz + hips.x * 0.4, sz = width * hx; // beside the line it runs on
      const goalYaw = hipYaw - l.side * 0.08;
      let gx, gz, lift = 0, heel, toe = 0;
      if (p < duty) { // on the floor: it stays at one place in the world
        const t = p / duty;
        if (!l.down || jumped) {
          const along = reach * (0.5 - t) - 0.05 * pace, x = tx * along + sx, z = tz * along + sz;
          l.down = true;
          l.runX = foe.x + x * c + z * s; l.runZ = foe.z - x * s + z * c; l.runYaw = foe.yaw + goalYaw;
        }
        const wx = l.runX - foe.x, wz = l.runZ - foe.z;
        gx = wx * c - wz * s; gz = wx * s + wz * c;
        foot.yaw = angle(l.runYaw - foe.yaw);
        heel = 0.8 * smooth(0.45, 1, t) - 0.14 * (1 - smooth(0, 0.25, t));
        toe = max(0, heel);
      } else { // heel up behind, knee through, then reach for the floor
        if (l.down) { l.down = false; l.runX -= foe.x; l.runZ -= foe.z; l.runYaw = angle(l.runYaw - foe.yaw); }
        const u = (p - duty) / (1 - duty), u2 = u * u, u3 = u2 * u;
        const h = 3 * u2 - 2 * u3, pull = -0.75 * pace * (u3 - 2 * u2 + u) - 0.7 * pace * (u3 - u2), end = reach * 0.5 - 0.05 * pace;
        gx = lerp(l.runX * c - l.runZ * s, tx * end + sx, h) + tx * pull;
        gz = lerp(l.runX * s + l.runZ * c, tz * end + sz, h) + tz * pull;
        foot.yaw = l.runYaw + angle(goalYaw - l.runYaw) * h;
        lift = (0.1 + 0.36 * pace) * sin(PI * u ** 0.72) ** 1.2 * lerp(0.5, 1, forwards); // running backwards the feet stay low
        heel = (0.8 + 0.6 * pace * sin(PI * min(1, u * 2.2)) - 0.94 * smooth(0.12, 0.8, u)) * lerp(0.6, 1, forwards);
        toe = 0.8 * (1 - smooth(0, 0.2, u));
      }
      // standing: the world position seen from the body
      const wx = l.standX - foe.x, wz = l.standZ - foe.z, step = sin(PI * l.step);
      foot.heel = lerp(step * 0.4, heel, moving);
      foot.toe = toe * moving;
      foot.yaw = lerp(angle(l.standYaw - foe.yaw), foot.yaw, moving);
      // the foot rolls over its ball
      const roll = 0.115 * (1 - cos(foot.heel)) + 0.05 * sin(foot.heel);
      foot.x = lerp(wx * c - wz * s, gx, moving) - sin(foot.yaw) * roll;
      foot.z = lerp(wx * s + wz * c, gz, moving) - cos(foot.yaw) * roll;
      foot.y = ANKLE[1] + lerp(step * 0.085, lift, moving) - 0.05 + 0.05 * cos(foot.heel) + 0.115 * sin(foot.heel);
      if (!flying) { // feet find their own step or kerb
        const f = floorUnder(foe.x + foot.x * c + foot.z * s, foe.y, foe.z - foot.x * s + foot.z * c, 0.5) - foe.y;
        l.kerb = (l.kerb ?? 0) + ((f > -0.5 ? f : 0) - (l.kerb ?? 0)) * ease(24);
      } else l.kerb = 0;
      foot.y += l.kerb * ground;

      const drift = clamp(speed, 0, 30) * 0.007; // legs trail behind a fast jump
      start.x -= tx * drift * loose; start.z -= tz * drift * loose;
      if (first) {
        mixFoot(loose, start, hx, hz, l.side, 0.03 + falling * 0.07, -0.6 * rising - 0.4 * apex - 0.6 * falling - 0.8 * landing, 0.24 * rising + 0.3 * apex + 0.24 * falling + 0.27 * landing + paddle, 0.5 * rising + 0.15 * apex + 0.05 * falling - 0.3 * landing);
        mixFoot(dash, start, tx, tz, l.side, 0.03, -0.5, 0.2, 0.4);
        mixFoot(slam, start, hx, hz, l.side, 0, -0.85, 0.06, 0.35);
        mixFoot(kick > 0.35 ? smooth(0.35, 0.6, kick) : 0, start, -nx, -nz, l.side, 0, -0.4, min(0.72, wallGap * 0.95 + 0.25 * (1 - kick)), -1.15);
      } else {
        mixFoot(loose, start, hx, hz, l.side, 0.04 + falling * 0.07, -0.84 * rising - 0.44 * apex - 0.62 * falling - 0.82 * landing, -0.2 * rising - 0.08 * apex - 0.24 * falling + 0.04 * landing - paddle, 1.0 * rising + 1.15 * apex + 0.95 * falling - 0.05 * landing);
        mixFoot(dash, start, tx, tz, l.side, 0.04, -0.58, -0.6, 1.2);
        mixFoot(slam, start, hx, hz, l.side, 0.05, -0.36, 0.34, 0.45);
        mixFoot(smooth(0, 0.6, kick), start, hx, hz, l.side, 0.04, -0.46, 0.2, 0.5);
      }
      if (ride > 0.01) { // both feet run along the wall
        const along = p < duty ? 0.36 * (1 - 2 * p / duty) : 0.36 * (2 * smooth(duty, 1, p) - 1), off = p < duty ? 0 : 0.2 * sin(PI * (p - duty) / (1 - duty));
        const gapNow = wallGap - 0.09 - off;
        foot.x = lerp(foot.x, tx * along - nx * gapNow, ride); foot.z = lerp(foot.z, tz * along - nz * gapNow, ride);
        foot.y = lerp(foot.y, 0.24 + i * 0.05, ride);
        foot.heel = lerp(foot.heel, p < duty ? 0.35 : 0.8, ride);
      }
      if (i) mixFoot(slide, start, hx, hz, l.side, 0.02, -0.08, 0.8, -0.7);
      else mixFoot(slide, start, hx, hz, l.side, 0.14, -0.1, 0.14, 0.7);

      l.at.set(foot.x, flying ? foot.y : max(foot.y, 0.06), foot.z);
      const knee = hipYaw + angle(foot.yaw - hipYaw) / 2; // knees point between the hips and the toes
      l.pole.set(-sin(knee) - l.side * 0.16 * hz, 0.12, -cos(knee) + l.side * 0.16 * hx);
      if (slide > 0.01) l.pole.lerp(wanted.set(-l.side * (i ? 0.15 : 1) * hz + hx * 0.4, i ? 1 : 0.55, l.side * (i ? 0.15 : 1) * hx + hz * 0.4), slide);
      if (thump > 0) l.pole.addScaledVector(X, l.side * thump * 0.5);
      start.copy(l.off).applyQuaternion(hipsQ).add(hips);
      solve(l, start, l.at, l.pole, hipsQ, limbQ);
      place(l.foot, limbQ, turn(qb, -foot.heel, foot.yaw, 0));
      l.toe.rotation.x = foot.toe;
      if (moving > 0.5 || air > 0.5 || slide > 0.5) { // stopping starts from here
        l.standX = foe.x + foot.x * c + foot.z * s; l.standZ = foe.z - foot.x * s + foot.z * c; l.standYaw = foe.yaw + foot.yaw; l.step = 1;
      }
      if (max(air, slide, dash) > 0.5) { // and so does running on
        l.down = false; l.runX = foot.x * c + foot.z * s; l.runZ = foot.z * c - foot.x * s; l.runYaw = foot.yaw;
      }
    }

    // ---------- weapon ----------
    const drag = lag.to(clamp(-vy * 0.012, -0.17, 0.17), dt), jog = sin(phase * PI * 4) * 0.014 * run;
    const knife = WEAPONS[held].range ? 1 : 0; // its blade points down and out, across the body
    const pumpArm = grip.long ? 0.25 : knife ? 1 : carry; // the right arm swings freely when it does not aim
    turn(hold.quaternion, foe.pitch + recoilNow * 0.55 - away * 1.0 + jog + racking * 0.06 + broken * 0.25, behind * 0.4 + cutCurve(slashing, CUT.yaw), cutCurve(slashing, CUT.roll) + r * 0.5 + 0.55 * knife);
    if (carry > 0.001) {
      turn(qa, grip.carryTurn[0] - swing * 0.22 * pumpArm, grip.carryTurn[1] - swing * 0.12, grip.carryTurn[2]);
      hold.quaternion.slerp(qa, carry);
    }
    turn(qa, foe.pitch, behind * 0.4, 0);
    hold.position.copy(grip.at).applyQuaternion(qa).lerp(wanted.copy(grip.carry), carry).add(chestAt).add(wanted.set(0, 0.2, 0).applyQuaternion(chestQ));
    hold.position.x += cutCurve(slashing, CUT.x) - swing * 0.03;
    hold.position.y += cutCurve(slashing, CUT.y) + drag * 0.75 - bounce * 0.014 - away * 0.34 + breath * 0.004 + heavy * 0.12 - swing * 0.07 * pumpArm + recoilNow * 0.06;
    hold.position.z += cutCurve(slashing, CUT.z) + recoilNow * 0.11 + swing * 0.17 * pumpArm + away * 0.1;
    for (let i = 0; i < guns.length; i++) guns[i].visible = i === held;

    // ---------- arms ----------
    const busy = max(slide, slam, smooth(0, 0.4, thump), away, fetching, !grip.long ? max(carry, air * 0.85, dash) : 0); // the left hand lets go
    for (let i = 0; i < 2; i++) {
      const l = arms[i], hand = l.hand;
      if (!i) { // closed around the grip
        hand.quaternion.copy(hold.quaternion).multiply(turn(qb, grip.tilt, 0, 0));
        hand.position.copy(grip.grip).multiplyScalar(grip.scale).applyQuaternion(hold.quaternion).add(hold.position);
      } else {
        // free: guards, pumps with the stride, balances in the air and swings against a slash
        const against = cutCurve(slashing, CUT.chest), out = air * (0.5 + 0.5 * (falling + landing));
        free.set(-0.22 - 0.05 * run - 0.36 * out - 0.14 * dash - 0.06 * abs(against),
          0.02 - 0.12 * run + 0.13 * swing + 0.3 * out + 0.06 * sin(airTime * 6) * air - 0.1 * dash,
          -0.25 - 0.27 * swing + against * 0.22 + 0.16 * out + 0.42 * dash - 0.08 * (1 - run)).add(chestAt);
        turn(freeQ, 0.75 - 0.5 * out - 0.6 * dash + swing * 0.6, -0.45, -0.35);
        if (slam > 0.01) { free.lerp(wanted.set(-0.3, 0.42, 0.02).add(chestAt), slam); freeQ.slerp(turn(qb, 1.7, 0, 0), slam); }
        if (slide > 0.01) { // trails along the floor
          free.lerp(wanted.set(-0.42 - tx * 0.18, 0.055 + abs(sin(time * 31)) * 0.012, 0.46 - (tz + 1) * 0.1), slide);
          freeQ.slerp(turn(qb, -0.55, -0.5, 0.5), slide);
        }
        if (thump > 0) { free.lerp(wanted.set(-0.25, 0.07, -0.42), smooth(0, 0.35, thump)); freeQ.slerp(turn(qb, -1.0, 0, 0.3), smooth(0, 0.35, thump)); }
        if (ride > 0.01 && nx > 0.4) free.lerp(wanted.set(-nx * (wallGap - 0.06), 1.35, -nz * (wallGap - 0.06) + 0.1), ride); // steadies itself on a wall to its left
        hand.position.copy(free);
        hand.quaternion.copy(freeQ);
        if (grip.left && busy < 0.999) {
          wanted.copy(grip.left);
          wanted.z += 0.095 * racking;
          hand.position.lerp(wanted.multiplyScalar(grip.scale).applyQuaternion(hold.quaternion).add(hold.position), 1 - busy);
          hand.quaternion.slerp(qb.copy(hold.quaternion).multiply(grip.leftTurn), 1 - busy);
        }
        if (jab < 1) {
          const punch = cutCurve(jab, JAB.reach);
          turn(qa, foe.pitch, 0, 0);
          hand.position.lerp(wanted.copy(JAB_AT).applyQuaternion(qa).add(chestAt), punch);
          hand.quaternion.slerp(JAB_TURN, clamp(punch, 0, 1));
        }
      }
      l.wrist.copy(WRIST_IN_FIST);
      if (i) l.wrist.x *= -1;
      l.wrist.applyQuaternion(hand.quaternion).add(hand.position);
      // the shoulder rides forward and up a little with the reach
      start.copy(l.off).applyQuaternion(chestQ).add(chestAt);
      wanted.subVectors(l.wrist, start);
      wanted.setLength(clamp(wanted.length() - 0.38, 0, 0.16) * 0.3);
      start.add(wanted);
      l.girdle.position.copy(l.girdleOff).add(wanted.applyQuaternion(inverse.copy(chestQ).invert()));
      pole.set(l.side * (grip.long && !i ? 1 : 0.6), -1, 0.45 + 0.6 * run);
      wanted.copy(l.wrist);
      solve(l, start, l.wrist, pole, chestQ, limbQ);
      wanted.subVectors(l.wrist, wanted); // out of reach: hand and weapon come closer
      hand.position.add(wanted);
      if (!i) hold.position.add(wanted);
      else if (grip.pair) { // the second weapon sits in the left hand as the first does in the right one
        const { rotation, quaternion } = guns[held];
        second.position.copy(grip.grip).multiplyScalar(-grip.scale).applyQuaternion(hand.quaternion).add(hand.position).sub(hold.position);
        inverse.copy(hold.quaternion).multiply(quaternion).invert();
        second.position.applyQuaternion(inverse).divideScalar(grip.scale);
        second.quaternion.copy(inverse).multiply(hand.quaternion).multiply(turn(qb, -grip.tilt, -rotation.y, 0));
      }
    }

    uniforms.flash.value *= Math.exp(-11 * dt);
    uniforms.rim.value = (look.pale ? 0.5 : 0.75) + 1.6 * dash;
    if (foe.dash) {
      for (let n = dt * 240; n > Math.random(); n--) {
        spark(foe.x + rnd(0.4), foe.y + Math.random() * foe.h, foe.z + rnd(0.4), rnd(1), 3, rnd(1), look.foe, 0.45);
      }
    }
  }

  function poseTrunk() {
    bones.hips.quaternion.copy(hipsQ);
    place(bones.spine, hipsQ, spineQ);
    place(bones.chest, spineQ, chestQ);
    place(bones.neck, chestQ, neckQ);
    place(bones.head, neckQ, headQ);
    chestAt.copy(spineOff).applyQuaternion(hipsQ).add(bones.hips.position).add(wanted.copy(chestOff).applyQuaternion(spineQ));
  }

  // ---------- death ----------
  const doll = createRagdoll(), at = Array.from({ length: 15 }, () => new THREE.Vector3());
  const point = (out, i) => out.fromArray(doll.p, i * 3);
  const right = new THREE.Vector3(), up = new THREE.Vector3(), ahead3 = new THREE.Vector3(), gunV = new THREE.Vector3(), gunSpin = new THREE.Vector3();

  // The points of the ragdoll as the body stands now, in the world.
  function readPose() {
    root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      legs[i].upper.getWorldPosition(at[HIP + i]);
      legs[i].lower.getWorldPosition(at[KNEE + i]);
      legs[i].foot.getWorldPosition(at[ANKLES + i]);
      legs[i].toe.getWorldPosition(at[TOE + i]);
      arms[i].upper.getWorldPosition(at[SHOULDER + i]);
      arms[i].lower.getWorldPosition(at[ELBOW + i]);
      arms[i].lower.localToWorld(at[WRIST + i].copy(arms[i].wristOff));
    }
    bones.head.localToWorld(at[HEAD].set(0, 0.11, 0));
  }

  function die(velocity, hold_ = DEAD_TIME) {
    if (!root.visible || dead) return;
    dead = hold_; deadFor = 0; sparkFor = 0.25;
    readPose();
    const k = Array.isArray(velocity) ? velocity : velocity ? [velocity.x, velocity.y, velocity.z] : [sin(root.rotation.y) * 5, 2.5, cos(root.rotation.y) * 5];
    const share = [0.55, 0.55, 1.05, 1.05, 1.35, 0.9, 0.9, 0.8, 0.8, 0.25, 0.25, 0.05, 0.05, 0, 0], top = 15 / max(15, hypot(vx, vy, vz));
    const swirl = rnd(2.2), mid = at[HIP].clone().lerp(at[HIP + 1], 0.5);
    doll.start(at, (i) => {
      const x = at[i].x - mid.x, z = at[i].z - mid.z;
      const give = i === KNEE || i === KNEE + 1 ? 1.5 + rnd(1) : 0; // the knees buckle
      return [
        vx * top + k[0] * share[i] + z * swirl + rnd(0.5) - sin(lastYaw) * give, vy * top + k[1] * share[i] + rnd(0.4),
        vz * top + k[2] * share[i] - x * swirl + rnd(0.5) - cos(lastYaw) * give];
    });
    // the weapon slips out of the hand
    hold.getWorldPosition(wanted); hold.getWorldQuaternion(qb);
    hold.position.copy(wanted); hold.quaternion.copy(qb);
    gunV.set(vx * top * 0.8 + k[0] * 0.35 + rnd(1.2), vy * top * 0.5 + 2.2, vz * top * 0.8 + k[2] * 0.35 + rnd(1.2));
    gunSpin.set(rnd(9), rnd(7), rnd(9));
    root.position.set(0, 0, 0);
    root.rotation.y = 0;
    bones.chest.scale.setScalar(1);
    uniforms.flash.value = 0.55;
    corpse(0);
  }

  function corpse(dt, spark) {
    deadFor += dt;
    if (dt) doll.step(dt);
    const hR = point(at[0], 0), hL = point(at[1], 1), sR = point(at[2], 2), sL = point(at[3], 3);
    for (let i = 4; i < 15; i++) point(at[i], i);
    up.addVectors(sR, sL).sub(hR).sub(hL);
    axes(hipsQ, right.subVectors(hR, hL), up);
    axes(chestQ, right.subVectors(sR, sL), up);
    spineQ.copy(hipsQ).slerp(chestQ, 0.5);
    bones.hips.position.addVectors(hR, hL).multiplyScalar(0.5).add(wanted.set(0, 0.03, 0).applyQuaternion(hipsQ));
    up.addVectors(sR, sL).multiplyScalar(-0.5).add(at[HEAD]);
    axes(headQ, right, up);
    neckQ.copy(chestQ).slerp(headQ, 0.5);
    poseTrunk();
    ahead3.fromArray(doll.front());
    for (let i = 0; i < 2; i++) {
      const l = legs[i], a = arms[i];
      start.copy(l.off).applyQuaternion(hipsQ).add(bones.hips.position);
      pole.copy(at[KNEE + i]).multiplyScalar(2).sub(start).sub(at[ANKLES + i]).addScaledVector(ahead3, 0.02);
      solve(l, start, l.at.copy(at[ANKLES + i]), pole, hipsQ, limbQ);
      // toes: the foot's own direction, with its top towards the shin
      right.subVectors(at[TOE + i], at[ANKLES + i]).normalize();
      up.subVectors(at[KNEE + i], at[ANKLES + i]).addScaledVector(right, -up.dot(right)).normalize();
      qb.setFromRotationMatrix(basis.makeBasis(va.crossVectors(right, up), up, vb.copy(right).negate())).multiply(qa.setFromAxisAngle(X, 0.41));
      place(l.foot, limbQ, qb);
      l.toe.rotation.x = 0;

      start.copy(a.off).applyQuaternion(chestQ).add(chestAt);
      wanted.subVectors(at[SHOULDER + i], start).clampLength(0, 0.08);
      start.add(wanted);
      a.girdle.position.copy(a.girdleOff).add(wanted.applyQuaternion(inverse.copy(chestQ).invert()));
      pole.copy(at[ELBOW + i]).multiplyScalar(2).sub(start).sub(at[WRIST + i]).addScaledVector(ahead3, -0.02);
      solve(a, start, a.wrist.copy(at[WRIST + i]), pole, chestQ, limbQ);
      wanted.copy(a.wristOff).normalize().applyQuaternion(limbQ).negate(); // back along the forearm
      up.copy(ahead3).addScaledVector(wanted, -ahead3.dot(wanted));
      if (up.lengthSq() < 0.001) up.copy(Y);
      up.normalize();
      a.hand.quaternion.setFromRotationMatrix(basis.makeBasis(va.crossVectors(up, wanted), up, wanted));
      a.hand.position.copy(WRIST_IN_FIST);
      if (i) a.hand.position.x *= -1;
      a.hand.position.applyQuaternion(a.hand.quaternion).negate().add(a.wrist);
    }

    gunV.y -= 24 * dt;
    hold.position.addScaledVector(gunV, dt);
    const spinNow = gunSpin.length();
    if (spinNow > 0.01) hold.quaternion.premultiply(qa.setFromAxisAngle(wanted.copy(gunSpin).divideScalar(spinNow), spinNow * dt));
    const floor = floorUnder(hold.position.x, hold.position.y, hold.position.z, 0.8) + 0.035;
    if (hold.position.y < floor) { // clatters, then comes to lie on its side
      hold.position.y = floor;
      gunV.y = gunV.y < -2 ? gunV.y * -0.3 : 0;
      gunV.x *= Math.exp(-7 * dt); gunV.z *= Math.exp(-7 * dt);
      gunSpin.multiplyScalar(Math.exp(-9 * dt));
      wanted.copy(X).applyQuaternion(hold.quaternion);
      qb.setFromUnitVectors(wanted, up.set(0, wanted.y < 0 ? -1 : 1, 0));
      hold.quaternion.premultiply(qa.identity().slerp(qb, 1 - Math.exp(-14 * dt)));
    }

    if (spark && deadFor < sparkFor) for (let n = dt * 200; n > Math.random(); n--) spark(at[2].x + rnd(0.2), at[2].y - 0.1, at[2].z + rnd(0.2), rnd(3), 2 + rnd(2), rnd(3), look.foe, 0.4);
    uniforms.flash.value *= Math.exp(-9 * dt);
    const gone = (deadFor - dead) / FADE_TIME;
    uniforms.gone.value = max(0, gone);
    if (gone > 0) hold.scale.setScalar(max(0.001, 1 - gone));
    if (gone >= 1) root.visible = false;
  }

  function wake() {
    dead = 0;
    root.visible = false; // the next frame starts from a clean stand
    uniforms.gone.value = uniforms.flash.value = 0;
    hold.scale.setScalar(1);
    for (const p of [leanF, leanS, squash, recoil, lag, aimLag, hurtF, hurtS, hurtT, headLag]) p.x = p.v = 0;
    cut = swap = 1; kick = thump = slam = ride = 0; sinceShot = 9;
  }

  const shapes = [];
  root.traverse((o) => { if (levels.has(o.geometry)) shapes.push([o, levels.get(o.geometry)]); });
  let level = 0;
  return {
    root, look, pose: null, colour: undefined,
    // 0: as built, 1: lighter, 2: for far away
    detail(next) { if (next !== level) { level = next; for (const [o, all] of shapes) o.geometry = all[next]; } },
    get level() { return level; },
    setLook(next) {
      Object.assign(look, next);
      uniforms.paint.value.set(next.armour).multiplyScalar(next.pale ? 0.9 : 0.46);
      uniforms.cloth.value.set(next.armour).lerp(new THREE.Color(next.foe), 0.12).multiplyScalar(next.pale ? 0.3 : 0.07);
      uniforms.glow.value.set(next.foe);
    },
    update,
    slash() { // without a blade out it is a punch, and the second of a pair stabs in turn with the first
      cut = 0;
      cutKind = 1 - cutKind;
      jabbing = !WEAPONS[weapon].range || (HOLDS[weapon].pair && cutKind === 0);
    },
    // empty: the double barrel is loaded again
    recoil(empty) {
      loading = empty;
      recoil.v += HOLDS[held].kick[0];
      sinceShot = 0;
      if (held === 0) drumGoal += PI / 3;
    },
    // The body gives way to a hit that travels along x, z in the world. Without a direction it comes from the front.
    hit(x = sin(lastYaw), z = cos(lastYaw), power = 1) {
      const n = hypot(x, z) || 1, s = sin(lastYaw), c = cos(lastYaw), ahead = (-x * s - z * c) / n, aside = (x * c - z * s) / n;
      hurtF.v -= ahead * 6.5 * power + rnd(0.5); hurtS.v -= aside * 6 * power + rnd(0.7); hurtT.v += (Math.random() < 0.5 ? -1 : 1) * 4.5 * power;
      squash.v += 0.5 * power;
      uniforms.flash.value = 0.35;
    },
    // velocity: the push of the last hit in m/s, as [x, y, z] or { x, y, z }. hold: seconds before the body burns away.
    // Afterwards keep calling update(null, dt, ...): that moves the body, and hides it at the end. The next living state brings it back.
    die,
  };
}
