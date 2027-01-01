import * as THREE from './three.module.js';
import { createHand } from './hands.js';
import { sfx } from './sfx.js';

// ---------- model ----------
// The finger ring is at the origin and turns around x. Held in reverse: the handle and blade go
// down -y, with the cutting edge and the tip towards -z.
const HANDLE = 0.128, TIP = [-0.3, 0.1]; // [y, forward]
const quad = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * t * (1 - t) * b + t * t * c;
const spine = (t) => [quad(-HANDLE, -0.255, TIP[0], t), quad(-0.039, -0.05, TIP[1], t)];
const edge = (t) => [quad(-HANDLE, -0.215, TIP[0], t), quad(0.007, 0.004, TIP[1], t)];

// One strip along the blade between two lines, on both sides.
export function strip(lineA, lineB, a, b) { // a, b: half thickness at each line
  const N = 40, pos = [], uv = [], index = [];
  for (const side of [1, -1]) for (let i = 0; i <= N; i++) {
    const t = i / N, thin = 1 - 0.75 * t ** 3, [ay, af] = lineA(t), [by, bf] = lineB(t);
    pos.push(side * a * thin, ay, -af, side * b * thin, by, -bf);
    uv.push(ay, af, by, bf);
    if (i === N) continue;
    const k = (side > 0 ? 0 : (N + 1) * 2) + i * 2;
    index.push(...(side > 0 ? [k, k + 1, k + 2, k + 1, k + 3, k + 2] : [k, k + 2, k + 1, k + 1, k + 2, k + 3]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const between = (k) => (t) => { const s = spine(t), e = edge(t); return [s[0] + (e[0] - s[0]) * k, s[1] + (e[1] - s[1]) * k]; };

// tools: the outline helpers and shared materials of weapons.js
export function buildKnife({ slab, pin, M }) {
  const knife = new THREE.Group();
  const add = (geo, mat) => knife.add(new THREE.Mesh(geo, mat));
  const grind = between(0.5), T = 0.0042;
  add(strip(spine, grind, T, T), M.blued);
  add(strip(grind, edge, T, 0.0002), M.edge);
  add(strip(spine, spine, T, -T), M.steel); // the back of the blade
  const ring = new THREE.Shape().absarc(0, 0, 0.0305, 0, Math.PI * 2);
  ring.holes.push(new THREE.Path().absarc(0, 0, 0.0205, 0, Math.PI * 2, true));
  add(new THREE.ExtrudeGeometry(ring, { depth: 0.006, bevelThickness: 0.003, bevelSize: 0.003, bevelOffset: -0.003, bevelSegments: 4, curveSegments: 40 })
    .translate(0, 0, -0.003).rotateY(Math.PI / 2), M.steel);
  // steel tang, dark scales with finger grooves, and a bolster before the blade
  add(slab([[-0.028, -0.008], [0.016, -0.024], [0.006, -HANDLE], [-0.038, -HANDLE], [-0.041, -0.05, -0.028, -0.008]], 0.0085, 0.001), M.steel);
  add(slab([[-0.032, -0.03], [-0.002, -0.034], [0.003, -0.046, -0.004, -0.058], [0.002, -0.071, -0.004, -0.085], [0.003, -0.1, 0.002, -0.115],
    [-0.037, -0.115], [-0.045, -0.07, -0.032, -0.03]], 0.021, 0.006), M.polymer);
  add(slab([[-0.04, -0.115], [0.006, -0.115], [0.01, -HANDLE - 0.003], [-0.0405, -HANDLE - 0.003]], 0.0175, 0.003), M.steel);
  for (const y of [-0.046, -0.073, -0.1]) add(pin(0.0042, 0.0222, -0.021, y), M.brass);
  return knife;
}

// ---------- animation ----------
// A pose is a list of numbers, so every part of it blends the same way:
// 0-2 hand position, 3-6 hand rotation, 7 knife turns around the finger, 8-12 finger curls.
export const SPIN = 7;
const CURL = 8;
const FIST = [0.45, 0.72, 0.95, 0.95, 0.95], OPEN = [0, 0.42, -0.05, -0.05, -0.03], LOOSE = [0.35, 0.66, 0.78, 0.74, 0.7];
const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), basis = new THREE.Matrix4(), quat = new THREE.Quaternion();
// blade and knuckles: the directions they point in, as seen on screen (x right, y up, -z away)
export function pose(position, blade, knuckles, fingers = FIST, spin = 0) {
  vz.set(...knuckles).normalize().negate();
  vy.set(...blade).negate();
  vy.addScaledVector(vz, -vy.dot(vz)).normalize();
  quat.setFromRotationMatrix(basis.makeBasis(vx.crossVectors(vy, vz), vy, vz));
  return [...position, ...quat.toArray(), spin, ...fingers];
}

const REST = pose([0, 0, 0], [-0.86, -0.42, -0.2], [-0.42, 0.62, -0.66]);
// Clips are [seconds, pose] keys. They start from wherever the hand is, and end at rest.
// cut: when the blade leaves a trail.
const DRAW_FROM = pose([0.1, -0.5, 0.12], [-0.2, -0.8, 0.3], [-0.2, 0.1, -1], OPEN, -1.75);
const DRAW = { keys: [
  [0.24, pose([-0.03, 0.05, 0], [-0.7, -0.5, -0.4], [-0.4, 0.65, -0.65], OPEN, -1.1)],
  [0.5, pose([-0.03, 0.07, -0.01], [-0.8, -0.45, -0.35], [-0.42, 0.7, -0.6], OPEN, -0.12)],
  [0.6, pose([0.015, -0.025, 0.01], [-0.88, -0.45, 0], [-0.45, 0.5, -0.75], FIST, 0.03)],
  [0.72, pose([-0.005, 0.01, 0], [-0.85, -0.4, -0.25], [-0.42, 0.66, -0.63])],
  [0.9, REST],
] };
const FIDGET = { keys: [
  [0.2, pose([-0.02, 0.045, 0], [-0.8, -0.45, -0.35], [-0.42, 0.7, -0.6], OPEN, -0.06)],
  [0.55, pose([-0.02, 0.05, 0], [-0.84, -0.4, -0.35], [-0.4, 0.7, -0.6], OPEN, 0.88)],
  [0.66, pose([0.01, -0.015, 0.005], [-0.88, -0.45, -0.05], [-0.45, 0.52, -0.73], FIST, 1.02)],
  [0.9, { ...REST, [SPIN]: 1 }],
] };
const INSPECT = { keys: [
  [0.4, pose([-0.05, 0.1, 0.1], [-0.95, 0.05, -0.2], [-0.1, 0.95, -0.3], LOOSE)],
  [0.85, pose([-0.03, 0.12, 0.12], [-0.92, 0.35, 0], [0.12, 0.95, -0.1])],
  [1.25, pose([-0.16, 0.1, 0.1], [0.75, 0.5, -0.3], [-0.5, 0.8, -0.25])],
  [1.6, pose([-0.18, 0.12, 0.12], [0.85, 0.35, -0.1], [-0.38, 0.9, -0.1])],
  [1.85, pose([-0.06, 0.1, 0.03], [-0.55, -0.6, -0.4], [-0.6, 0.6, -0.5], OPEN, -0.1)],
  [2.5, pose([-0.06, 0.12, 0.03], [-0.6, -0.55, -0.35], [-0.62, 0.6, -0.48], OPEN, 3.1)],
  [2.66, pose([-0.05, 0.085, 0.03], [-0.7, -0.6, -0.25], [-0.6, 0.55, -0.55], OPEN, 3.1)],
  [2.96, pose([-0.05, 0.14, 0.02], [-0.6, -0.6, -0.4], [-0.6, 0.65, -0.4], OPEN, 2.05)],
  [3.06, pose([-0.02, 0.03, 0.02], [-0.85, -0.5, -0.1], [-0.5, 0.46, -0.72], FIST, 1.98)],
  [3.2, pose([-0.01, 0.02, 0], [-0.85, -0.42, -0.24], [-0.42, 0.65, -0.63], FIST, 2)],
  [3.5, { ...REST, [SPIN]: 2 }],
] };
// The edge leads in every cut: a hook to the left, the way back with the edge up, then a fan from low right to high left.
const RIGHT_TO_LEFT = { cut: [0.055, 0.21], keys: [
  [0.06, pose([0.1, 0.24, 0.06], [0.45, -0.75, -0.3], [-0.15, 0.2, -0.95])],
  [0.12, pose([-0.24, 0.16, -0.06], [0.1, -0.85, -0.5], [-0.75, 0.2, -0.6])],
  [0.17, pose([-0.52, 0.07, -0.02], [-0.1, -0.95, -0.1], [-0.95, 0.05, -0.2])],
  [0.28, pose([-0.6, 0.01, 0.05], [-0.15, -0.95, 0.15], [-0.97, 0.05, -0.05], LOOSE)],
  [0.62, REST],
] };
const LEFT_TO_RIGHT = { cut: [0.06, 0.22], keys: [
  [0.065, pose([-0.62, 0.0, 0.03], [-0.25, -0.95, 0.1], [-0.95, 0.2, -0.2])],
  [0.125, pose([-0.3, 0.1, -0.05], [-0.85, -0.45, -0.3], [-0.45, 0.85, -0.25])],
  [0.18, pose([0.02, 0.2, 0], [-0.9, 0.4, -0.2], [0.3, 0.9, -0.2])],
  [0.29, pose([0.12, 0.22, 0.06], [-0.75, 0.65, -0.05], [0.5, 0.85, -0.05], LOOSE)],
  [0.62, REST],
] };
const RISING = { cut: [0.07, 0.23], keys: [
  [0.075, pose([0.06, -0.12, 0.05], [0.95, -0.2, -0.2], [0, 0.85, -0.5])],
  [0.135, pose([-0.18, -0.01, -0.04], [0.8, 0.5, -0.3], [-0.55, 0.75, -0.35])],
  [0.19, pose([-0.42, 0.07, 0], [0.25, 0.92, -0.3], [-0.93, 0.25, -0.2])],
  [0.3, pose([-0.5, 0.05, 0.05], [-0.05, 0.98, -0.15], [-0.97, 0, -0.15], LOOSE)],
  [0.5, pose([-0.14, 0.09, 0.02], [-0.7, 0.1, -0.5], [-0.5, 0.78, -0.4], [0.1, 0.5, 0.15, 0.15, 0.15], -0.04)], // left alone, the knife twirls once on its way home
  [0.8, pose([-0.03, 0.06, 0], [-0.82, -0.45, -0.35], [-0.42, 0.7, -0.6], OPEN, 0.86)],
  [0.9, pose([0.012, -0.018, 0.005], [-0.88, -0.45, -0.05], [-0.45, 0.52, -0.73], FIST, 1.02)],
  [1.12, { ...REST, [SPIN]: 1 }],
] };
const STAB = { cut: [0.09, 0.2], keys: [
  [0.095, pose([0.02, 0.34, 0.14], [-0.75, 0.2, -0.6], [0.05, 0.95, 0.1])],
  [0.16, pose([-0.22, 0.16, -0.1], [-0.6, -0.6, -0.5], [-0.3, 0.75, -0.55])],
  [0.205, pose([-0.26, 0.05, -0.12], [-0.45, -0.85, -0.3], [-0.45, 0.45, -0.75])],
  [0.32, pose([-0.22, 0.075, -0.07], [-0.5, -0.8, -0.3], [-0.45, 0.5, -0.7])],
  [0.7, REST],
] };
const CHAIN = [RIGHT_TO_LEFT, LEFT_TO_RIGHT, RISING, STAB];

// A smooth curve through [time, value] keys that never passes a key's value.
export function curve(keys, t, start = 0) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[i + 1], h = t1 - t0, s = THREE.MathUtils.clamp((t - t0) / h, 0, 1), s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * h * steady(keys, i, start) + (3 * s2 - 2 * s3) * b + (s3 - s2) * h * steady(keys, i + 1, start);
}
function steady(keys, k, start) {
  if (k === 0) return start;
  if (k === keys.length - 1) return 0;
  const l = (keys[k][1] - keys[k - 1][1]) / (keys[k][0] - keys[k - 1][0]), r = (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]);
  return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
}

// The pose of a prepared clip at a time: a smooth curve through its keys, with no stop at each one.
export function sample(clip, time, to) {
  const { times: T, values: V, start, tracks } = clip, whole = tracks ? SPIN : to.length;
  let i = 0;
  while (i < T.length - 2 && time > T[i + 1]) i++;
  const h = T[i + 1] - T[i], s = THREE.MathUtils.clamp((time - T[i]) / h, 0, 1), s2 = s * s, s3 = s2 * s;
  const slope = (k, c) => {
    if (k === 0) return start[c];
    if (k === T.length - 1) return 0;
    const l = (V[k][c] - V[k - 1][c]) / (T[k] - T[k - 1]), r = (V[k + 1][c] - V[k][c]) / (T[k + 1] - T[k]);
    // turns and curls never pass their keys; the hand may, which rounds its path
    if (c >= SPIN) return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
    return (V[k + 1][c] - V[k - 1][c]) / (T[k + 1] - T[k - 1]);
  };
  for (let c = 0; c < whole; c++) {
    to[c] = (2 * s3 - 3 * s2 + 1) * V[i][c] + (s3 - 2 * s2 + s) * h * slope(i, c) + (3 * s2 - 2 * s3) * V[i + 1][c] + (s3 - s2) * h * slope(i + 1, c);
  }
  for (let c = whole; c < to.length; c++) to[c] = curve(tracks[c - SPIN], time, start[c]);
  const n = Math.hypot(to[3], to[4], to[5], to[6]);
  for (let c = 3; c < 7; c++) to[c] /= n;
  return to;
}

// Readies a clip to run from a live pose that already moves at some speed.
// A clip may bring tracks: [time, value] keys of its own for each number from the spin on.
export function prepare(next, live, speed) {
  const values = [[...live]];
  for (const [, p] of next.keys) {
    const v = Array.from({ length: live.length }, (_, c) => p[c]), last = values.at(-1);
    if (v[3] * last[3] + v[4] * last[4] + v[5] * last[5] + v[6] * last[6] < 0) for (let c = 3; c < 7; c++) v[c] = -v[c];
    values.push(v);
  }
  const tracks = next.tracks?.map((keys, i) => [[0, live[SPIN + i]], ...keys]);
  return { ...next, times: [0, ...next.keys.map(([t]) => t)], values, start: [...speed], tracks, source: next };
}

const TRAIL = 18, TRAIL_TIME = 0.075;

// Runs the clips of a knife in a hand, for any kind of knife.
// moves: the clips, and edge(k): a point [y, forward] along the blade. place(live) puts hand and knife where the pose says,
// sound(before, live, speed) hears the knife turn, ready(clip, live, speed) may finish a clip before it starts.
export function animateKnife(group, knife, hand, { rest, drawFrom, draw, fidget, inspect, chain, stab, edge }, { place, sound, ready = (next) => next }) {
  const SIZE = rest.length;
  let live = [...rest], next = [...rest], clip = null, at = 0, out = false;
  let combo = 0, sinceCut = 9, still = 0, nextFidget = 7;
  const speed = new Array(SIZE).fill(0);

  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(TRAIL * 6), trailCol = new Float32Array(TRAIL * 8).fill(1);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 4));
  trailGeo.setIndex(Array.from({ length: TRAIL - 1 }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => k + i * 2)).flat());
  const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  trail.frustumCulled = false;
  trail.visible = false;

  function play(source) {
    // whole turns look the same, so drop them; a half-finished turn is still completed
    if (source !== draw) live[SPIN] -= Math.round(live[SPIN]);
    clip = prepare(ready(source, live, speed), live, speed);
    clip.source = source;
    at = 0;
    still = 0;
    nextFidget = 6 + Math.random() * 4;
  }

  const past = new Array(SIZE), p = new THREE.Vector3(), q = new THREE.Quaternion();
  function drawTrail() {
    const [from, to] = clip?.cut ?? [1, 0];
    trail.visible = at > from && at < to + TRAIL_TIME;
    if (!trail.visible) return;
    if (!trail.parent) group.parent.add(trail);
    knife.updateMatrix();
    for (let i = 0; i < TRAIL; i++) {
      const age = i / (TRAIL - 1), t = THREE.MathUtils.clamp(at - age * TRAIL_TIME, from, to);
      sample(clip, t, past);
      q.fromArray(past, 3);
      for (const [j, k] of [[0, 1], [1, 0.3]]) {
        const [y, f] = edge(k);
        p.set(0, y, -f).applyMatrix4(knife.matrix).multiplyScalar(group.scale.x).applyQuaternion(q);
        p.x += past[0]; p.y += past[1]; p.z += past[2];
        p.toArray(trailPos, (i * 2 + j) * 3);
        trailCol[(i * 2 + j) * 4 + 3] = (1 - age) ** 1.5 * (j ? 0 : 0.42);
      }
    }
    trailGeo.attributes.position.needsUpdate = trailGeo.attributes.color.needsUpdate = true;
  }

  return {
    hand, play,
    slash(heavy) {
      if (sinceCut > 1.1) combo = 0;
      play(heavy ? stab : chain[combo]);
      combo = (combo + 1) % chain.length;
      sinceCut = 0;
    },
    inspect() {
      if (out && !clip?.cut && clip?.source !== inspect) play(inspect);
    },
    stow() { out = trail.visible = false; clip = null; },
    // resting: standing still. dashing cancels an inspection.
    update(dt, resting, dashing) {
      if (!out) {
        out = true;
        live = [...drawFrom];
        speed.fill(0);
        play(draw);
      }
      if (dashing && clip?.source === inspect) play({ keys: [[0.32, rest]] });
      sinceCut += dt;
      still = resting && !clip ? still + dt : 0;
      if (still > nextFidget) play(fidget);
      if (clip) {
        at += dt;
        sample(clip, at, next);
        if (dt > 0) for (let c = 0; c < SIZE; c++) speed[c] = (next[c] - live[c]) / dt;
        sound(live, next, speed);
        [live, next] = [next, live];
        if (at >= clip.times.at(-1)) { clip = null; speed.fill(0); live = [...rest]; }
      }
      place(live);
      drawTrail();
    },
  };
}

// ---------- karambit in the hand ----------
const IN_FIST = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0, 0.2)); // how the handle lies across the palm

// Puts a hand on the knife and animates both. group: the weapon's own group, holding the knife.
export function animateKarambit(group, knife, envMap) {
  const hand = createHand(1, envMap), { bones } = hand;
  group.scale.setScalar(1.45); // the hand comes in real metres
  knife.scale.setScalar(0.82);
  group.add(hand.group);
  const p = new THREE.Vector3(), turn = new THREE.Quaternion();
  return animateKnife(group, knife, hand, { rest: REST, drawFrom: DRAW_FROM, draw: DRAW, fidget: FIDGET, inspect: INSPECT, chain: CHAIN, stab: STAB, edge }, { place, sound });

  function sound(before, live, speed) {
    if (Math.round(before[SPIN]) !== Math.round(live[SPIN]) && Math.abs(speed[SPIN]) > 1) sfx.play('spin');
  }
  function place(live) {
    group.position.fromArray(live);
    group.quaternion.fromArray(live, 3);
    const [thumb, index, middle, ring, pinky] = live.slice(CURL);
    hand.pose({ thumb, index, middle, ring, pinky });
    const closed = THREE.MathUtils.clamp(middle / FIST[2], 0, 1);
    bones.thumb1.quaternion.premultiply(turn.setFromAxisAngle(vz.set(0, 0, 1), (closed - 1) * 0.9)); // out of the way of a spin
    // the ring sits on the middle bone of the index finger, and spins around it
    onFinger(p, 0.6);
    onFinger(vy, 0);
    vx.subVectors(vy, p).normalize().lerp(vz.set(1, 0, 0), closed).normalize();
    knife.position.copy(p);
    knife.quaternion.setFromUnitVectors(vz, vx).multiply(turn.setFromAxisAngle(vz, live[SPIN] * Math.PI * 2)).multiply(turn.identity().slerp(IN_FIST, closed));
  }
  function onFinger(v, along) {
    v.copy(bones.index3.position).multiplyScalar(along);
    for (let o = bones.index2; o !== hand.group; o = o.parent) { o.updateMatrix(); v.applyMatrix4(o.matrix); }
  }
}
