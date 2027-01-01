// Used by the browser, the server and the tests. No DOM, no three.js.

export const HP = 100;
export const WIN_SCORE = 10;
// dmg: per hit. A headshot with a single bullet counts as 2 hits, and so does a knife from behind; a shotgun counts pellets.
// cd: seconds between shots. spread: radius of the cone one metre away. range: only melee weapons have one. coins: can toss them.
// double barrel: after every second shot it takes `reload` instead of cd
// scope: the right mouse button looks through it, and the spread is gone. Only in the sniping mode.
// zoom: how much nearer it looks. raise: seconds until the eye is at it. bolt: [from, to] after a shot, when the rifle is at the hip
export const WEAPONS = [
  { name: 'REVOLVER', dmg: 30, maxHits: 2, cd: 0.4, coins: true },
  { name: 'SHOTGUN', dmg: 7, maxHits: 10, pellets: 10, spread: 0.07, cd: 0.9 },
  { name: 'KARAMBIT', dmg: 55, maxHits: 2, cd: 0.45, range: 3.4 },
  { name: 'ASSAULT RIFLE', dmg: 8, maxHits: 2, spread: 0.014, cd: 0.1 },
  { name: 'DESERT EAGLE', dmg: 45, maxHits: 2, cd: 0.6, coins: true },
  { name: 'DOUBLE BARREL', dmg: 5, maxHits: 9, pellets: 9, spread: 0.1, cd: 0.25, reload: 1.7 },
  { name: 'BUTTERFLY KNIFE', dmg: 55, maxHits: 2, cd: 0.45, range: 3.4 },
  { name: 'SNIPER RIFLE', dmg: 100, maxHits: 2, cd: 1.25, spread: 0.09, scope: true, zoom: 4.5, raise: 0.2, bolt: [0.28, 1] },
  { name: 'SCYTHE', dmg: 75, maxHits: 2, cd: 0.8, range: 4.4 },
  { name: 'TWIN DAGGERS', dmg: 35, maxHits: 2, cd: 0.24, range: 3.1 },
  { name: 'HUNTING RIFLE', dmg: 65, maxHits: 2, cd: 0.8, spread: 0.08, scope: true, zoom: 3.2, raise: 0.15, bolt: [0.18, 0.66] },
];
// what a player carries: two different guns and a knife
export const LOADOUT = [0, 1, 2];
export const validLoadout = (w) => Array.isArray(w) && w.length === 3 && w.every((i) => Number.isInteger(i) && WEAPONS[i])
  && w[0] !== w[1] && !w.some((i) => WEAPONS[i].scope) && !WEAPONS[w[0]].range && !WEAPONS[w[1]].range && !!WEAPONS[w[2]].range;
// the modes strangers meet in, by room code: the guns everybody carries, next to a knife of their choice
export const OPEN = {
  any: { guns: [0, 1] },
  one: { guns: [0, 1], oneShot: true }, // any hit with a weapon kills
  snipe: { guns: [7, 4], rifles: [7, 10].filter((i) => WEAPONS[i]), sniping: true }, // slower movement, and a choice of rifle
};
// the offset of one bullet or pellet from straight ahead: [right, up] one metre away
export function scatter({ spread = 0 }) {
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
  return [Math.cos(a) * r, Math.sin(a) * r];
}
export const PUNCH = { dmg: 25, cd: 0.6, range: 2.8, parry: 0.25 };
// fall: the shortest slam that makes a wave. push and up: speed given to whoever is hit
export const WAVE = { dmg: 15, cd: 0.5, range: 5, fall: 2, push: 14, up: 9 };
// dmg: of a ricochet. arm: too young to be shot, so a toss still needs aim
export const COIN = { max: 1, refill: 2.5, speed: 8, up: 9, gravity: 25, size: 0.4, arm: 0.1, dmg: 50 };

// ---------- arena ----------
// layout rows: x, bottom y, z (centre), full width, height, depth, colour index.
// Each row is also placed at -x/-z, so neither player has the better half.
// half: from the middle to the outer walls. open: for the modes with more than two players, not in the menu.
function arena(name, theme, gravity, colors, layout, { half = 32, ...rest } = {}) {
  const boxes = [];
  const box = (x, y, z, w, h, d, c) =>
    boxes.push({ min: [x - w / 2, y, z - d / 2], max: [x + w / 2, y + h, z + d / 2], color: colors[c] });
  const wide = half * 2, edge = half + 1;
  box(0, -2, 0, wide + 4, 2, wide + 4, 0);
  for (const [x, y, z, ...size] of [[edge, 0, 0, 2, 60, wide + 4, 1], [0, 0, edge, wide, 60, 2, 1], ...layout]) {
    box(x, y, z, ...size);
    if (x || z) box(-x, y, -z, ...size);
  }
  return { name, theme, gravity, half, boxes, ...rest };
}

// colours: floor, outer walls, then the pieces. theme: sky/fog, light and glow colours for view.js
export const MAPS = [
  arena('HELL FOUNDRY', { sky: 0x1a0708, light: 0xffb090, glow: 0xff5a1f }, 45,
    [0x3a2226, 0x4a1518, 0xa8352a, 0x6d6a75, 0x8a4a2f, 0xc9892f], [
      [0, 0, 0, 8, 5, 8, 2],
      [16, 0, 10, 3, 12, 3, 3], [-16, 0, 10, 3, 12, 3, 3],
      [24, 5, 0, 10, 1, 20, 4], [0, 8, 24, 18, 1, 8, 4],
      [9, 0, 22, 6, 2.5, 3, 3], [-22, 0, 22, 6, 4, 6, 2],
      [13, 9, -12, 6, 1, 6, 5],
    ]),
  // tall towers close together, for wall jumps
  arena('NEON CITY', { sky: 0x080a20, light: 0xa8b8ff, glow: 0x18e0ff }, 45,
    [0x1c1e38, 0x23204d, 0x39418a, 0x6a2f8f, 0x2b6f9c], [
      [0, 0, 0, 5, 16, 5, 3],
      [11, 0, 11, 6, 12, 6, 2], [-11, 0, 11, 6, 9, 6, 4],
      [22, 0, 6, 5, 7, 8, 3], [-22, 0, 8, 5, 14, 5, 2],
      [0, 9, 14, 16, 1, 3, 4], [15, 6, 21, 3, 1, 14, 4],
    ]),
  // wide steps and open floor, for slides and slams
  arena('ICE TEMPLE', { sky: 0x9cc4dc, light: 0xffffff, glow: 0x3fd0ff }, 45,
    [0x86aabd, 0x6f95ad, 0xc4dde8, 0x4f7f9e, 0x9fb8d8], [
      [0, 0, 0, 20, 1.5, 20, 2], [0, 1.5, 0, 12, 1.5, 12, 4], [0, 3, 0, 3, 9, 3, 3],
      [14, 0, 14, 2, 14, 2, 3], [-14, 0, 14, 2, 14, 2, 3],
      [27, 0, 0, 8, 4, 16, 4], [0, 7, 20, 12, 1, 5, 2],
    ]),
  // floating platforms and half gravity
  arena('ORBIT', { sky: 0x05060c, light: 0xdfe6ff, glow: 0xb06bff }, 20,
    [0x22252f, 0x161922, 0x596074, 0x7a4fc0, 0x3d8f86], [
      [0, 10, 0, 10, 1, 10, 3],
      [18, 5, 12, 9, 1, 9, 2], [-18, 8, 12, 9, 1, 9, 4],
      [0, 16, 20, 10, 1, 6, 2], [24, 14, 0, 6, 1, 10, 4],
      [8, 0, 18, 4, 3, 4, 3],
    ]),
  // container yard for up to 5 players. A container is 3 m high: one jump
  arena('RUST HARBOUR', { sky: 0x2a2038, light: 0xffc9a0, glow: 0xffa040 }, 45,
    [0x33343a, 0x5a5c60, 0x8f3022, 0x24517e, 0x2a6a5c, 0xb0822c, 0x77736b, 0xa8641e, 0x595d63], [
      // the crane in the middle: deck, trolley, legs, and the container it carries
      [0, 8, 0, 30, 1, 4.4, 7], [0, 9, 0, 4, 2.4, 3, 7], [12, 0, 5, 1.6, 8, 1.6, 7], [12, 0, -5, 1.6, 8, 1.6, 7], [12, 7, 0, 1.6, 1, 8.4, 7],
      [0, 3.3, 0, 3.2, 3, 12, 2],
      // around it
      [0, 0, 18, 12, 3, 3.2, 3], [22, 0, 0, 3.2, 3, 12, 5], [22, 3, -3, 3.2, 3, 6, 4],
      [13, 0, 13, 5, 1.2, 1.2, 6], [-13, 0, 13, 1.2, 1.2, 5, 6], [5, 0, 30, 2.4, 2.4, 2.4, 8], [-6, 0, 31, 5, 1.2, 1.2, 6], [33, 0, 4, 2.4, 2.4, 2.4, 8], [33, 0, -7, 1.2, 1.2, 5, 6],
      // a concrete tower with two gangways
      [28, 0, 28, 4.4, 12, 4.4, 6], [20, 5.4, 28, 11.6, 0.8, 4.4, 8], [28, 8.4, 20, 4.4, 0.8, 11.6, 8], [15, 0, 28, 0.8, 5.4, 0.8, 8], [28, 0, 15, 0.8, 8.4, 0.8, 8], [20, 0, 21, 6, 3, 3.2, 4],
      // two stacks with a canyon between them
      [23, 0, -29, 3.2, 3, 12, 4], [23, 3, -29, 3.2, 3, 12, 2], [31, 0, -27, 3.2, 3, 12, 3], [31, 3, -27, 3.2, 3, 12, 5], [31, 6, -30, 3.2, 3, 6, 2], [27, 5.6, -25, 4.8, 0.4, 3, 8], [21, 0, -21.8, 2.4, 2.4, 2.4, 8],
      // stacks between the spawns
      [20, 0, 37, 3.2, 3, 12, 3], [20, 3, 37, 3.2, 3, 12, 4], [-17, 0, 37, 3.2, 3, 12, 5], [-17, 3, 40, 3.2, 3, 6, 2],
      [37, 0, 20, 12, 3, 3.2, 2], [37, 3, 20, 12, 3, 3.2, 5], [37, 0, -17, 12, 3, 3.2, 3], [34, 3, -17, 6, 3, 3.2, 4],
    ], {
      half: 46, open: true,
      spawns: [[0, 42], [0, -42], [42, 0], [-42, 0], [41, 41], [-41, -41], [41, -41], [-41, 41]].map(([x, z]) => ({ x, y: 0, z, yaw: Math.atan2(x, z) })),
    }),
  // desert ruins for up to three teams: a temple in the middle, a walled court for every base
  arena('SUN CITADEL', { sky: 0x8fb6d8, light: 0xfff0d0, glow: 0x20d0c0 }, 45,
    [0xc8a468, 0xa88a5c, 0xb9935a, 0xd8c09a, 0x8a6a42, 0x2a8a84, 0x7a4a2a], [
      // the temple: two steps and a tower, with four obelisks
      [0, 0, 0, 16, 3, 16, 2], [0, 3, 0, 8, 6, 8, 3],
      [15, 0, 13, 2.4, 12, 2.4, 2], [-13, 0, 15, 2.4, 12, 2.4, 2],
      // the courts: a screen in front of the gate, walls at the sides, a step to get on them
      [0, 0, 37, 16, 5, 2, 4], [15, 0, 45, 2, 6, 18, 4], [-15, 0, 45, 2, 6, 18, 4], [12.4, 0, 51, 3.2, 3, 5, 3],
      [37, 0, 0, 2, 5, 16, 4], [45, 0, 15, 18, 6, 2, 4], [45, 0, -15, 18, 6, 2, 4], [51, 0, 12.4, 5, 3, 3.2, 3],
      // low walls around the temple, staggered
      [9, 0, 26, 12, 4, 2, 4], [-11, 0, 22, 10, 3, 2.4, 2], [26, 0, -9, 2, 4, 12, 4], [22, 0, 10, 2.4, 3, 9, 2],
      // a house with a flat roof, a tower behind it and a bridge to the court wall
      [34, 0, 33, 12, 6, 10, 3], [34, 6, 35, 5, 3, 6, 2], [25, 0, 35, 6, 3, 6, 2], [47, 0, 46, 5, 12, 5, 2], [22, 5.2, 45, 12, 0.8, 3, 6], [29, 0, 46, 2, 5.2, 4, 4], [46, 0, 26, 4, 3, 7, 2], [38, 0, 48, 5, 3, 3, 5],
      // a hall of pillars with half a roof
      [-26, 0, 30, 2.2, 8, 2.2, 3], [-36, 0, 30, 2.2, 8, 2.2, 3], [-26, 0, 42, 2.2, 8, 2.2, 3], [-36, 0, 42, 2.2, 8, 2.2, 3], [-31, 8, 36, 14, 1, 15, 2],
      [-31, 0, 36, 5, 3, 5, 5], [-46, 0, 36, 4, 6, 12, 2], [-46, 0, 48, 6, 3, 5, 3], [-22, 0, 50, 8, 3, 3, 2], [-45, 0, 22, 8, 3, 3, 4], [-41, 5.2, 36, 6, 0.8, 3, 6],
      // broken walls between them
      [-20, 0, 34.5, 8, 5, 1.6, 4], [-32, 0, 19, 1.6, 5, 9, 4], [-36, 0, 36, 1.2, 5, 9.8, 4], [20.5, 0, 0, 1.6, 5, 7, 4], [-26.6, 0, 25.4, 1.6, 5, 6, 4], [18, 0, 31, 6, 5, 1.6, 4], [0, 0, 14.5, 9, 5, 1.6, 4], [41, 0, 40.5, 1.6, 5, 5, 4], [-20, 0, 42.5, 1.6, 5, 9, 4],
      // market stalls and blocks for cover
      [23, 0, 23.5, 5, 4, 5, 2], [-20, 0, 29, 3, 1.3, 2, 5], [-21, 0, 13, 3, 1.3, 2, 6], [33, 0, 20, 3, 1.3, 3, 6], [3, 0, 31.5, 2.4, 2.4, 2.4, 6], [31.5, 0, -3, 2.4, 2.4, 2.4, 6],
    ], {
      half: 54, open: true,
      // team by team: south, north, east
      spawns: [[0, 1], [0, -1], [1, 0]].flatMap(([a, b]) => [[0, 48.5], [2.2, 45], [-2.2, 45]].map(([u, v]) => {
        const x = a * v + b * u, z = b * v - a * u;
        return { x, y: 0, z, yaw: Math.atan2(x, z) };
      })),
    }),
];
export let BOXES = MAPS[0].boxes;
// Browser and tests only: the server holds many rooms, each with its own map.
export function setMap(i) {
  BOXES = MAPS[i].boxes;
  M.GRAVITY = MAPS[i].gravity;
}

export const SPAWNS = [
  { x: 0, y: 0, z: 29, yaw: 0 },
  { x: 0, y: 0, z: -29, yaw: Math.PI },
  { x: 28, y: 0, z: 28, yaw: Math.PI / 4 },
  { x: -28, y: 0, z: -28, yaw: Math.PI * 1.25 },
];

export const spawnsOf = (map) => MAPS[map].spawns ?? SPAWNS;

// ---------- movement ----------
export const M = {
  HALF: 0.5, TALL: 1.8, LOW: 0.9,
  GRAVITY: 45, WALK: 16, JUMP: 17, HANG: 0.5, HANG_FALL: 0.75, GROUND_ACCEL: 26, GROUND_STOP: 16, CARRY: 2.5, AIR_ACCEL: 150,
  DASH_SPEED: 50, DASH_TIME: 0.17, DASH_EASE: 0.1, DASH_JUMP_SPEED: 36,
  STAMINA: 3, STAMINA_REGEN: 0.45,
  SLIDE_SPEED: 25, SLIDE_ACCEL: 32, SLIDE_TURN: 2.6, SLAM_SPEED: 70, SLAM_WINDOW: 0.25,
  WALL_JUMPS: 3, WALL_PUSH: 17, WALL_SLIDE: 6, WALL_RIDE: 10, WALL_REACH: 0.4, WALL_COYOTE: 0.1, WALL_LOCK: 0.15,
  STEP: 0.5, CORNER: 0.25,
  COYOTE: 0.1, BUFFER: 0.12,
  HOOK_RANGE: 42, HOOK_SPEED: 40, HOOK_PULL: 130, HOOK_TIME: 1.8, HOOK_WAIT: 1.2, HOOK_JUMP: 13, HOOK_NEAR: 2.2,
};

// Sniping is slower and stays closer to the ground. The jump is the same, so every ledge can still be reached.
const CALM = { WALK: 11, DASH_SPEED: 30, DASH_JUMP_SPEED: 20, SLIDE_SPEED: 17, WALL_JUMPS: 1 };
const FULL = Object.fromEntries(Object.keys(CALM).map((key) => [key, M[key]]));
export const setMoves = (sniping) => Object.assign(M, sniping ? CALM : FULL);
// every speed times k, for cards that slow or hurry you
const SPEEDS = ['WALK', 'DASH_SPEED', 'DASH_JUMP_SPEED', 'SLIDE_SPEED'];
export const setPace = (k) => SPEEDS.forEach((key) => { M[key] = FULL[key] * k; });

export const newPlayer = (s) => ({
  x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, h: M.TALL,
  ground: false, coyote: 0, buffer: 0, wallJumps: 0, airJumps: 0, stamina: M.STAMINA,
  dash: 0, dirX: 0, dirZ: 0, sliding: false, slideSpeed: 0,
  slam: false, slamFrom: 0, slamT: 0, slamBoost: 0, slamKeep: 0, slamStore: 0,
  dashBuffer: 0, wallT: 0, wallX: 0, wallZ: 0, wallLock: 0, // the last wall touched, and time since
  hook: null, hookT: 0, hookWait: 0, // where the hook holds, for how long already, time until the next throw
});

const overlaps = (x, y, z, h, b) =>
  x + M.HALF > b.min[0] && x - M.HALF < b.max[0] &&
  y + h > b.min[1] && y < b.max[1] &&
  z + M.HALF > b.min[2] && z - M.HALF < b.max[2];
export const free = (x, y, z, h) => !blocked(x, y, z, h); // is there room to stand?
const blocked = (x, y, z, h) => BOXES.some((b) => overlaps(x, y, z, h, b));

const EPS = 1e-4;
// Moves along one axis and stops at the first surface. Returns true on contact.
function moveAxis(p, axis, d) {
  const key = 'xyz'[axis];
  p[key] += d;
  let hit = false;
  for (const b of BOXES) {
    if (!overlaps(p.x, p.y, p.z, p.h, b)) continue;
    const top = axis === 1 ? p.h : M.HALF;
    const bottom = axis === 1 ? 0 : M.HALF;
    p[key] = d > 0 ? b.min[axis] - top - EPS : b.max[axis] + bottom + EPS;
    hit = true;
  }
  return hit;
}

// Sideways move that keeps its speed when a ledge or box corner is only just clipped.
function moveSide(p, axis, d, events) {
  const key = 'xyz'[axis], side = axis ? 'x' : 'z';
  const at = { ...p, [key]: p[key] + d };
  if (!moveAxis(p, axis, d)) return false;
  const top = Math.max(...BOXES.filter((b) => overlaps(at.x, at.y, at.z, p.h, b)).map((b) => b.max[1])) + EPS;
  if (top - p.y < M.STEP && !blocked(p.x, top, p.z, p.h) && !blocked(at.x, top, at.z, p.h)) {
    p[key] = at[key];
    p.y = top;
    p.vy = Math.max(0, p.vy);
    events.push('step');
    return false;
  }
  for (const s of [1, -1]) {
    const past = { ...at, [side]: at[side] + s * M.CORNER };
    const next = { ...p, [side]: p[side] + s * 0.05 };
    if (blocked(past.x, past.y, past.z, p.h) || blocked(next.x, next.y, next.z, p.h)) continue;
    p[side] = next[side];
    return false;
  }
  return true;
}

function wallNormal(p) {
  const at = (nx, nz) => blocked(p.x - nx * M.WALL_REACH, p.y + 0.1, p.z - nz * M.WALL_REACH, p.h - 0.2);
  const nx = at(1, 0) ? 1 : at(-1, 0) ? -1 : 0, nz = at(0, 1) ? 1 : at(0, -1) ? -1 : 0;
  return nx || nz ? [nx, nz] : null; // both in a corner
}

// extra jump speed for the drop of a slam so far
const slamBoost = (p) => Math.min(20, (p.slamFrom - p.y) * 1.2);
const floorWithin = (p, d) => blocked(p.x, p.y - d, p.z, d);

// Lets go of the hook. The speed stays.
function unhook(p, events) {
  p.hook = null;
  p.hookWait = M.HOOK_WAIT;
  events.push('unhook');
}

// input: { f, r, yaw, jump, dash, slide, slideHeld, slow, hook, hookHeld }. slow: share of the walking speed, while aiming. jumps: extra ones in the air. hook: the point a thrown hook lands on, only on the press. jump/dash/slide are true only on the press.
// Returns the names of things that happened, for sound and camera effects.
export function step(p, input, dt) {
  const events = [];
  const sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
  let wx = -sin * input.f + cos * input.r;
  let wz = -cos * input.f - sin * input.r;
  const len = Math.hypot(wx, wz);
  if (len) { wx /= len; wz /= len; }
  const aim = () => { p.dirX = len ? wx : -sin; p.dirZ = len ? wz : -cos; };
  const pace = Math.hypot(p.vx, p.vz);

  p.hookWait -= dt;
  if (input.hook && !p.hook && p.hookWait <= 0) {
    p.hook = input.hook;
    p.hookT = 0;
    p.dash = 0;
    p.vy = Math.max(p.vy, p.ground ? 7 : 0); // off the floor, or out of the fall
    events.push('hook');
  }
  if (p.hook) {
    p.ground = p.sliding = p.slam = false;
    p.coyote = 0;
    if (input.jump && p.wallT <= 0) { // a jump lets go upwards
      p.vy = Math.max(p.vy, 0) * 0.6 + M.HOOK_JUMP;
      input = { ...input, jump: false };
      events.push('jump');
      unhook(p, events);
    } else if (!input.hookHeld) unhook(p, events);
  }

  if (!p.sliding) p.stamina = Math.min(M.STAMINA, p.stamina + M.STAMINA_REGEN * dt);
  p.coyote = p.ground ? M.COYOTE : p.coyote - dt;
  p.buffer = input.jump ? M.BUFFER : p.buffer - dt;
  p.dashBuffer = input.dash ? M.BUFFER : p.dashBuffer - dt; // a press just before the bar is full waits for it
  p.slamT -= dt;
  p.wallT -= dt;
  p.wallLock -= dt;
  if (p.ground) p.wallJumps = p.airJumps = 0;

  if (p.dashBuffer > 0 && p.stamina >= 1) {
    p.stamina -= 1;
    p.dashBuffer = 0;
    p.dash = M.DASH_TIME;
    p.sliding = p.slam = false;
    aim();
    events.push('dash');
  }

  // a press while running or flying just above the floor is an early slide: a slam would stop you dead for nothing
  const early = p.dash <= 0 && p.vy < 0 && pace > M.WALK / 2 && floorWithin(p, Math.min(2, -p.vy * M.BUFFER));
  if (input.slide && !p.ground && p.coyote <= 0 && !p.slam && !early) {
    p.slam = true;
    p.slamFrom = p.y;
    p.slamKeep = p.dash > 0 ? M.WALK : Math.min(M.SLIDE_SPEED, pace); // given back by the bounce
    p.sliding = false;
    p.dash = 0;
    events.push('slamStart');
  }
  // a fresh press also works during a dash and just after leaving a ledge
  if (input.slideHeld && !p.sliding && !p.hook && (input.slide ? p.coyote > 0 : p.ground && p.dash <= 0)) {
    p.sliding = true;
    // only a dash jump may carry the speed of a dash
    p.slideSpeed = p.dash > 0 ? M.SLIDE_SPEED : Math.max(M.SLIDE_SPEED, Math.min(M.DASH_JUMP_SPEED, pace));
    // with no key held, keep going the way you were going, wherever you look
    if (len || p.dash > 0 || pace < M.WALK * 0.75) aim();
    else { p.dirX = p.vx / pace; p.dirZ = p.vz / pace; }
    p.dash = 0;
    events.push('slide');
  }
  const wall = p.ground ? null : wallNormal(p);
  if (p.ground) p.wallT = 0;
  if (wall) { p.wallT = M.WALL_COYOTE; [p.wallX, p.wallZ] = wall; }
  // holding slide while moving along a wall rides it
  if (wall && !(wall[0] && wall[1]) && input.slideHeld && !p.sliding && !p.slam && !p.hook && p.dash <= 0) {
    const along = p.vz * wall[0] - p.vx * wall[1];
    if (Math.abs(along) > M.WALL_RIDE && p.vx * wall[0] + p.vz * wall[1] < 0.1) {
      p.sliding = true;
      p.slideSpeed = Math.max(M.SLIDE_SPEED, Math.min(M.DASH_JUMP_SPEED, Math.abs(along)));
      p.dirX = -wall[1] * Math.sign(along); p.dirZ = wall[0] * Math.sign(along);
      events.push('slide');
    }
  }
  const slid = p.sliding; // letting go of slide on the jump itself still counts
  if (!input.slideHeld) p.sliding = false;

  // out of a slam only a fresh press wall jumps, and not close to the floor, where it means a bounce
  if (p.buffer > 0 && (!p.slam || (input.jump && p.wallT > 0 && !floorWithin(p, M.SLAM_SPEED * 0.05)))) {
    if (p.coyote > 0) {
      p.vy = M.JUMP;
      if (p.dash > 0) {
        // dash jump: a second bar of stamina buys the speed
        const paid = p.stamina >= 1;
        if (paid) p.stamina -= 1;
        const s = paid ? M.DASH_JUMP_SPEED : M.WALK;
        p.vx = p.dirX * s; p.vz = p.dirZ * s;
        p.dash = 0;
      } else if (p.slamT > 0) {
        p.vy += p.slamBoost;
        // the speed the slam took comes back, in the direction held
        const s = Math.max(pace, p.slamKeep, M.WALK);
        if (len) { p.vx = wx * s; p.vz = wz * s; }
        p.slamT = 0;
      } else if (slid) {
        // full slide speed, even when the slide has only just begun
        p.vx = p.dirX * p.slideSpeed; p.vz = p.dirZ * p.slideSpeed;
      }
      p.sliding = false;
      p.ground = false;
      p.buffer = p.coyote = 0;
      events.push('jump');
    } else if (p.wallT > 0 && p.wallJumps < M.WALL_JUMPS) { // also just after the wall ended
      p.wallJumps++;
      if (p.slam) { // the slam is stored: the next landing still bounces
        p.slam = false;
        p.slamStore = Math.max(p.slamStore, slamBoost(p));
      }
      p.vy = slid ? M.JUMP * 0.75 : M.JUMP; // out of a slide: lower, but it keeps the slide's speed
      const along = slid ? p.slideSpeed : M.WALK;
      if (slid || p.dash > 0) { p.vx = p.dirX * along; p.vz = p.dirZ * along; }
      const push = M.WALL_PUSH * (slid ? 0.5 : 1) / Math.hypot(p.wallX, p.wallZ);
      if (p.wallX) p.vx = p.wallX * push;
      if (p.wallZ) p.vz = p.wallZ * push;
      p.wallT = 0;
      p.wallLock = M.WALL_LOCK;
      p.dash = 0;
      p.sliding = false;
      p.buffer = 0;
      events.push('wallJump');
    } else if (input.jump && p.airJumps < (input.jumps ?? 0)) { // jumps: how many more a card gives in the air
      p.airJumps++;
      p.vy = M.JUMP;
      p.dash = p.buffer = 0;
      events.push('jump');
    }
  }

  if (p.hook && (p.dash > 0 || p.slam || events.includes('wallJump'))) unhook(p, events);

  if (p.dash > 0) {
    p.dash -= dt;
    // full speed first, then an even slowdown
    const s = M.WALK + (M.DASH_SPEED - M.WALK) * Math.max(0, Math.min(1, p.dash / M.DASH_EASE));
    p.vx = p.dirX * s; p.vz = p.dirZ * s; p.vy = 0;
  } else if (p.hook) {
    const d = [p.hook[0] - p.x, p.hook[1] - p.y - p.h / 2, p.hook[2] - p.z], far = Math.hypot(...d);
    p.hookT += dt;
    if (far < M.HOOK_NEAR || p.hookT > M.HOOK_TIME) {
      if (p.hook[1] > p.y) p.vy = Math.max(p.vy, 9); // carries you over the edge you aimed at
      unhook(p, events);
    } else {
      // pulled along the rope; what is left of sideways speed swings out, and the keys bend the path
      const k = 1 - Math.exp(-5 * dt), at = (p.vx * d[0] + p.vy * d[1] + p.vz * d[2]) / far;
      const pull = Math.min(M.HOOK_PULL * dt, Math.max(0, M.HOOK_SPEED - at));
      for (const [i, v] of ['vx', 'vy', 'vz'].entries()) {
        const n = d[i] / far;
        p[v] += n * pull - (p[v] - n * at) * k;
      }
      p.vx += wx * 30 * dt; p.vz += wz * 30 * dt;
    }
  } else if (p.slam) {
    p.vx = p.vz = 0;
    p.vy = -M.SLAM_SPEED;
  } else {
    // lighter gravity around the top of a jump gives it hang time without a slow start or landing,
    // less of it on the way down, so the fall follows through
    const hang = p.vy > 0 ? M.HANG : M.HANG_FALL;
    p.vy -= M.GRAVITY * dt * (p.ground ? 1 : hang + (1 - hang) * Math.min(1, Math.abs(p.vy) / 10));
    if (p.sliding) {
      p.slideSpeed = Math.max(M.SLIDE_SPEED, p.slideSpeed - 8 * dt);
      if (len) { // steer the slide towards the held direction
        const turn = Math.atan2(p.dirX * wz - p.dirZ * wx, p.dirX * wx + p.dirZ * wz);
        const a = Math.max(-M.SLIDE_TURN * dt, Math.min(M.SLIDE_TURN * dt, turn));
        const c = Math.cos(a), s = Math.sin(a);
        [p.dirX, p.dirZ] = [p.dirX * c - p.dirZ * s, p.dirX * s + p.dirZ * c];
      }
      const k = 1 - Math.exp(-M.SLIDE_ACCEL * dt);
      p.vx += (p.dirX * p.slideSpeed - p.vx) * k;
      p.vz += (p.dirZ * p.slideSpeed - p.vz) * k;
    } else if (p.ground) {
      // speed from a slide, dash or fall fades slowly while you keep moving with it, but turns at once
      const from = Math.hypot(p.vx, p.vz);
      const carried = len && from > M.WALK + 0.5 && p.vx * wx + p.vz * wz > -1; // -1: a plain sidestep counts
      const k = 1 - Math.exp(-(len ? M.GROUND_ACCEL : M.GROUND_STOP) * dt);
      const walk = M.WALK * (input.slow ?? 1);
      p.vx += (wx * walk - p.vx) * k;
      p.vz += (wz * walk - p.vz) * k;
      if (carried) {
        const s = (M.WALK + (from - M.WALK) * Math.exp(-M.CARRY * dt)) / Math.hypot(p.vx, p.vz);
        p.vx *= s; p.vz *= s;
      }
    } else {
      // steering in the air never costs speed, and never adds any above walking pace
      const cap = Math.max(M.WALK, Math.hypot(p.vx, p.vz));
      // for a moment after a wall jump, steering back into the wall is weak, so the push is felt
      const back = p.wallLock > 0 ? Math.min(0, (wx * p.wallX + wz * p.wallZ) / (p.wallX ** 2 + p.wallZ ** 2)) * p.wallLock / M.WALL_LOCK : 0;
      p.vx += (wx - p.wallX * back) * M.AIR_ACCEL * dt;
      p.vz += (wz - p.wallZ * back) * M.AIR_ACCEL * dt;
      const s = Math.hypot(p.vx, p.vz);
      if (s > cap) { p.vx *= cap / s; p.vz *= cap / s; }
    }
    if (wall && p.vy < -M.WALL_SLIDE && (p.sliding || wx * wall[0] + wz * wall[1] < 0)) {
      p.vy += (-M.WALL_SLIDE - p.vy) * (1 - Math.exp(-14 * dt));
    }
  }

  const hitX = moveSide(p, 0, p.vx * dt, events);
  const hitZ = moveSide(p, 2, p.vz * dt, events);
  if (hitX) p.vx = 0;
  if (hitZ) p.vz = 0;
  if (p.sliding && hitX !== hitZ) {
    // a glancing wall turns the slide along itself; the flatter the angle, the more speed stays
    const along = hitX ? p.dirZ : p.dirX;
    if (Math.abs(along) > 0.5) {
      p.slideSpeed *= Math.abs(along);
      p.dirX = hitX ? 0 : Math.sign(along); p.dirZ = hitX ? Math.sign(along) : 0;
    }
  }
  // on the floor a held slide would only start again on the next step
  if (!p.ground && (hitX || hitZ) && Math.hypot(p.vx, p.vz) < 5) p.sliding = false;

  const falling = p.vy <= 0;
  const wasGround = p.ground;
  p.ground = false;
  // a dash has no vertical speed, so look slightly down to know if it is on the floor
  if (moveAxis(p, 1, p.vy ? p.vy * dt : -0.01)) {
    p.ground = falling;
    p.vy = 0;
    if (p.ground && !wasGround) {
      if (p.slam) {
        p.slam = false;
        p.slamT = M.SLAM_WINDOW;
        p.slamBoost = Math.max(p.slamStore, slamBoost(p));
        events.push('slamLand');
      } else {
        if (p.slamStore) { p.slamT = M.SLAM_WINDOW; p.slamBoost = p.slamStore; p.slamKeep = 0; }
        events.push('land');
      }
      p.slamStore = 0;
    }
  }

  if (p.sliding) p.h = M.LOW;
  else if (p.h < M.TALL && !blocked(p.x, p.y, p.z, M.TALL)) p.h = M.TALL;
  return events;
}

// Knocked by the opponent: v is added sideways and replaces the vertical speed.
export function shove(p, v) {
  p.vx += v[0]; p.vy = v[1]; p.vz += v[2];
  p.dash = p.coyote = p.buffer = p.dashBuffer = p.wallT = p.wallLock = p.slamStore = 0;
  p.ground = p.sliding = p.slam = false;
  if (p.hook) { p.hook = null; p.hookWait = M.HOOK_WAIT; }
}

// Are these feet on or just above a floor?
export const onFloor = (boxes, [x, y, z]) => boxes.some(({ min, max }) =>
  y > max[1] - 0.1 && y < max[1] + 0.6 && x > min[0] - 0.45 && x < max[0] + 0.45 && z > min[2] - 0.45 && z < max[2] + 0.45);

// ---------- shooting ----------
// Distance along the ray to a box, or Infinity.
export function rayBox(o, d, min, max) {
  let near = 0, far = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < min[i] || o[i] > max[i]) return Infinity;
      continue;
    }
    const a = (min[i] - o[i]) / d[i], b = (max[i] - o[i]) / d[i];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

// Is the straight line between two points free of boxes?
export const clear = (a, b, boxes = BOXES) => {
  const d = b.map((v, i) => v - a[i]);
  return !boxes.some(({ min, max }) => rayBox(a, d, min, max) < 1);
};

// Knife swing or punch at a target { x, y, z, h, yaw }. Returns 0 for a miss, 1 for a hit, 2 from behind.
export function slash(o, d, yaw, target, range = WEAPONS[2].range) {
  if (!target) return 0;
  const v = [target.x - o[0], Math.max(target.y, Math.min(target.y + target.h, o[1])) - o[1], target.z - o[2]];
  const dist = Math.hypot(...v);
  if (dist > range) return 0;
  if (dist > 0.01) {
    const to = v.map((c) => c / dist);
    if (to[0] * d[0] + to[1] * d[1] + to[2] * d[2] < 0.6) return 0;
    if (shootRay(o, to, null).dist < dist) return 0; // a wall is in between
  }
  return Math.cos(yaw - target.yaw) > 0.5 ? 2 : 1;
}

// target: { x, y, z, h } or null. Returns { dist, hit, head }.
export function shootRay(o, d, target) {
  let dist = 200;
  for (const b of BOXES) dist = Math.min(dist, rayBox(o, d, b.min, b.max));
  if (!target) return { dist, hit: false, head: false };
  const w = M.HALF + 0.1;
  const t = rayBox(o, d, [target.x - w, target.y, target.z - w], [target.x + w, target.y + target.h, target.z + w]);
  if (t >= dist) return { dist, hit: false, head: false };
  return { dist: t, hit: true, head: o[1] + d[1] * t > target.y + target.h - 0.45 };
}

// When a weapon may fire again, in ms. A frame rarely falls exactly on the moment it was ready, so that
// moment counts, not the frame: holding fire is equally fast at any frame rate. frame: ms since the last one.
export const rearm = (ready, now, cd, frame) => Math.max(ready, now - Math.min(50, frame)) + cd * 1000;

// ---------- coins ----------
// Both browsers and the server work out a coin's flight from its throw: position p, velocity v.
export const coinAt = ({ p, v }, t) => [p[0] + v[0] * t, p[1] + v[1] * t - COIN.gravity * t * t / 2, p[2] + v[2] * t];
// Seconds until it touches a box.
export function coinLife(c, boxes = BOXES) {
  let t = 0;
  for (let at = c.p; t < 5; t += 1 / 60) {
    const next = coinAt(c, t + 1 / 60);
    if (!clear(at, next, boxes)) break;
    at = next;
  }
  return t;
}
// store: { n, at }, at = when the running refill began. early: ms of network jitter to forgive.
export function refill(store, now, early = 0) {
  while (store.n < COIN.max && now + early - store.at >= COIN.refill * 1000) { store.n++; store.at += COIN.refill * 1000; }
  return store.n;
}
export function takeCoin(store, now, early) {
  if (!refill(store, now, early)) return false;
  if (store.n === COIN.max) store.at = now;
  store.n--;
  return true;
}
// A shot along o, d into coins [{ i, at }]: it jumps to the nearest coin in sight, then to the nearest target
// it sees from the last coin. Returns null when no coin is hit, else { used: ids, path: points, hit: the target or null }.
export function ricochet(o, d, coins, targets) {
  let dist = Math.min(...[null, ...targets].map((t) => shootRay(o, d, t).dist)), c = null;
  for (const k of coins) {
    const t = rayBox(o, d, k.at.map((v) => v - COIN.size), k.at.map((v) => v + COIN.size));
    if (t < dist) { dist = t; c = k; }
  }
  if (!c) return null;
  const used = [], path = [], left = new Set(coins);
  while (c) {
    used.push(c.i); path.push(c.at); left.delete(c);
    const { at } = c, far = (k) => Math.hypot(...k.at.map((v, i) => v - at[i]));
    c = [...left].filter((k) => clear(at, k.at)).sort((a, b) => far(a) - far(b))[0];
  }
  const end = path.at(-1), far = (t) => Math.hypot(t.x - end[0], t.y - end[1], t.z - end[2]);
  for (const t of [...targets].sort((a, b) => far(a) - far(b))) {
    const aim = [0.85, 0.5, 0.1].map((k) => [t.x, t.y + t.h * k, t.z]).find((v) => clear(end, v));
    if (aim) return { used, path: [...path, aim], hit: t };
  }
  return { used, path, hit: null };
}
