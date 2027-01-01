// Overkill mode: the cards, what a hand of them adds up to, and how its bullets fly.
// Used by the browser, the server and the tests. No DOM, no three.js.

export const TEAMS = [{ name: 'TEAM A', colour: 0xff4a3d }, { name: 'TEAM B', colour: 0x3da2ff }, { name: 'TEAM C', colour: 0x3fe070 }];
// picks: cards chosen before the first round, and by each winner after a round. choice: cards on offer per pick.
// storm: seconds into a round when the air starts to burn, so that nobody hides for ever
export const MATCH = { wins: 5, start: 1, win: 0, lose: 1, choice: 3, pickTime: 25, countdown: 3, storm: 90, after: 3.5, sizes: [1, 2, 3], map: 5 };
export const BASE = { hp: 100, dmg: 25, head: 1.5, ammo: 6, cd: 0.32, reload: 1.5, shield: 0.6, regen: 4, speed: 130, gravity: 14, size: 0.09 };

// Share of the base: hp, dmg, cd, speed, gravity. Added to it: reload and regen in seconds, ammo, spread in degrees, shots, bounces.
// Everything else counts how often an ability is there. stats() below says what they become.
const card = (name, kind, mods, text = '') => ({ name, kind, text, ...mods });
export const CARDS = [
  card('Burning', 'fire', { burn: 1, reload: 0.25 }, 'Bullets set fire on impact'),
  card('Frozen', 'ice', { slow: 1, reload: 0.25 }, 'Bullets slow players on impact'),
  card('Electric', 'volt', { stun: 1, reload: 0.25 }, 'Bullets repeatedly stun players on impact'),
  card('Poison', 'poison', { poison: 1, dmg: 0.4, ammo: -1 }, 'All of your bullet damage is dealt over time'),
  card('Detonation', 'fire', { boom: 1, reload: 0.25 }, 'Bullets explode on impact'),
  card('Calculated', 'power', { dmg: 0.5, cd: 0.5, reload: 0.5 }),
  card('Rapidfire', 'gun', { dmg: -0.25, ammo: 2, cd: -0.5, reload: 0.25 }),
  card('Twinshot', 'gun', { dmg: -0.15, spread: 5, ammo: 1, shots: 1 }),
  card('Multishot', 'gun', { dmg: -0.35, spread: 5, ammo: 3, shots: 2 }),
  card('Bigshot', 'power', { big: 1, dmg: 0.25, reload: 0.25 }, 'Increased bullet size'),
  card('Quick Reload', 'gun', { dmg: -0.1, reload: -0.75 }),
  card('Dash', 'move', { dash: 1, hp: 0.25, regen: 0.25 }, 'Shielding launches your character forward'),
  card('Aimbot', 'gun', { aim: 1, hp: 0.25, regen: 0.5 }, 'Shielding fires a shot towards nearby players'),
  card('Restoration', 'life', { zone: 1, hp: 0.25, regen: 0.25 }, 'Shielding creates a healing zone'),
  card('Shockwave', 'move', { blast: 1, hp: 0.25, regen: 0.25 }, 'Shielding blasts away nearby players'),
  card('Saw', 'fire', { saw: 1, hp: 0.25, regen: 0.25 }, 'Shielding spawns a saw on your character'),
  card('Defender', 'shield', { hp: 0.25, regen: -1 }),
  card('Lifestealer', 'life', { hp: 0.25, steal: 0.25 }),
  card('Double Jump', 'move', { jumps: 1, hp: 0.5 }, "Jump an extra time while you're in the air"),
  card('Blood Rush', 'move', { rush: 1, hp: 0.1 }, 'Gain speed for 3 seconds after dealing damage'),
  card('Fragile', 'power', { hp: -0.2, dmg: 0.4 }),
  card('Healthy', 'life', { hp: 0.75, dmg: -0.1 }),
  card('Propulsion', 'move', { push: 1, reload: 0.25 }, 'Bullets push players on impact'),
  card('Seeker', 'flight', { seek: 1, dmg: -0.1, reload: 0.25 }, 'Bullets steer more towards players'),
  card('Overflow', 'gun', { dmg: -0.35, spread: 5, ammo: 9, reload: 1 }),
  card('Lockdown', 'shield', { lock: 1, regen: 1 }, "Shielding disables nearby players' guns and shields"),
  card('Duplicator', 'shield', { again: 1, regen: 1 }, 'Shield activates an additional time'),
  card('Inferno', 'fire', { inferno: 1, hp: 0.1 }, 'Shielding sets nearby players on fire'),
  card('Shotgun', 'gun', { dmg: -0.3, spread: 20, ammo: 3, shots: 5 }),
  card('Combine', 'power', { dmg: 0.75, ammo: -2 }),
  card('Resupply', 'gun', { refund: 1, reload: 0.5 }, 'Bullets that hit a player return to your ammo'),
  card('Frostbite', 'ice', { frost: 1, hp: 0.1 }, 'Shielding freezes nearby players'),
  card('Grow', 'power', { grow: 1, reload: 0.25 }, 'Bullets gain damage each second in the air'),
  card('Bouncy', 'flight', { dmg: 0.25, bounces: 2 }),
  card('Quickshot', 'flight', { gravity: -0.25, speed: 0.25 }),
  card('Fortified', 'life', { hp: 1, reload: 0.5 }),
  card('Teleport', 'move', { teleport: 1, hp: 0.25, regen: 0.25 }, 'Shielding teleports you forward through walls'),
  card('Overcharged', 'shield', { charge: 1, reload: 0.25, regen: -0.25 }, 'After shielding, your next bullet triggers shield abilities'),
  card('Glider', 'flight', { glide: 1, dmg: 0.25 }, 'Bullets hover above the ground'),
  card('Chilling Aura', 'ice', { aura: 1, hp: 0.1 }, 'Nearby players get slowed down'),
];

const SHARES = ['hp', 'dmg', 'cd', 'speed', 'gravity'];
const COUNTS = ['burn', 'slow', 'stun', 'poison', 'boom', 'big', 'push', 'seek', 'refund', 'grow', 'glide', 'dash', 'aim', 'zone', 'blast', 'saw', 'lock', 'inferno', 'frost',
  'teleport', 'again', 'charge', 'aura', 'jumps', 'rush', 'steal', 'bounces', 'ammo', 'reload', 'regen', 'spread', 'shots'];
export const HEAVY = 20; // bullets in one shot, at most
// What a hand of cards (indices into CARDS) makes of the pistol and of its owner.
export function stats(hand = []) {
  const s = Object.fromEntries([...SHARES.map((k) => [k, 1]), ...COUNTS.map((k) => [k, 0])]);
  for (const i of hand) {
    for (const k of SHARES) s[k] *= 1 + (CARDS[i][k] ?? 0); // shares multiply, so any number of them stays above 0
    for (const k of COUNTS) s[k] += CARDS[i][k] ?? 0;
  }
  return {
    ...s,
    hp: Math.max(20, Math.round(BASE.hp * s.hp)),
    dmg: Math.max(1, BASE.dmg * s.dmg),
    cd: Math.max(0.05, BASE.cd * s.cd),
    speed: BASE.speed * s.speed,
    gravity: BASE.gravity * s.gravity,
    ammo: Math.max(1, BASE.ammo + s.ammo),
    reload: Math.max(0.3, BASE.reload + s.reload),
    regen: Math.max(1, BASE.regen + s.regen),
    spread: Math.min(40, s.spread) * Math.PI / 180,
    shots: Math.min(HEAVY, 1 + s.shots),
    steal: Math.min(1, s.steal),
    size: BASE.size + 0.16 * s.big,
  };
}
// the cards one pick is made from, all different
export function offer(random = Math.random) {
  const left = CARDS.map((_, i) => i);
  return Array.from({ length: MATCH.choice }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
}

// ---------- bullets ----------
const LIFE = 3.5; // seconds
// the same numbers from the same seed, in every browser
function dice(seed) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// The bullets of one shot from o along d. A bullet: { p, v, t: seconds in the air, left: bounces left, s }
export function volley(s, o, d, seed) {
  const roll = dice(seed), flat = Math.hypot(d[0], d[2]) || 1e-6;
  const right = [-d[2] / flat, 0, d[0] / flat], up = [right[1] * d[2] - right[2] * d[1], right[2] * d[0] - right[0] * d[2], right[0] * d[1] - right[1] * d[0]];
  return Array.from({ length: s.shots }, (_, i) => {
    // the first one goes where you aim, unless the gun is only spread and no extra bullets
    const r = i || s.shots === 1 ? Math.tan(s.spread / 2) * Math.sqrt(roll()) : 0, a = roll() * Math.PI * 2, u = Math.cos(a) * r, w = Math.sin(a) * r;
    const v = d.map((e, k) => e + right[k] * u + up[k] * w), n = Math.hypot(...v);
    return { p: [...o], v: v.map((e) => e / n * s.speed), t: 0, left: s.bounces, s };
  });
}
// Where a ball of radius r moving by m from o first meets the box: { k: share of m, side: axis, sign } or null
function meet(o, m, min, max, r) {
  let near = -1e9, far = 1, side = 0;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(m[i]) < 1e-9) { if (o[i] < min[i] - r || o[i] > max[i] + r) return null; continue; }
    const a = (min[i] - r - o[i]) / m[i], b = (max[i] + r - o[i]) / m[i];
    if (Math.min(a, b) > near) { near = Math.min(a, b); side = i; }
    far = Math.min(far, Math.max(a, b));
  }
  return near > far || near > 1 || near < 0 ? null : { k: near, side, sign: -Math.sign(m[side]) };
}
// Moves a bullet on by dt. boxes: of the map. targets: players who can be hit, { x, y, z, h }.
// Returns null while it flies, { at, n: wall direction, on: target, head } when it ends, and { bounce: at, n } when it goes on off a wall.
export function fly(b, dt, boxes, targets = []) {
  const { s, p, v } = b;
  b.t += dt;
  if (b.t > LIFE) return { at: [...p], gone: true };
  if (s.seek) {
    // towards the one it is most nearly pointed at
    const speed = Math.hypot(...v);
    let best = null, most = 0.5;
    for (const f of targets) {
      const to = [f.x - p[0], f.y + f.h * 0.6 - p[1], f.z - p[2]], far = Math.hypot(...to) || 1, c = (to[0] * v[0] + to[1] * v[1] + to[2] * v[2]) / far / speed;
      if (far < 45 && c > most) { most = c; best = to.map((e) => e / far); }
    }
    if (best) {
      const k = 1 - Math.exp(-(4 + 4 * s.seek) * dt);
      for (let i = 0; i < 3; i++) v[i] += (best[i] * speed - v[i]) * k;
      const n = Math.hypot(...v) / speed;
      for (let i = 0; i < 3; i++) v[i] /= n;
    }
  }
  if (!s.glide) v[1] -= s.gravity * dt;
  else { // as high above whatever is below it
    let floor = -1e3;
    for (const { min, max } of boxes) if (p[0] > min[0] && p[0] < max[0] && p[2] > min[2] && p[2] < max[2] && max[1] <= p[1] + 0.05) floor = Math.max(floor, max[1]);
    v[1] += (Math.max(-30, Math.min(30, (floor + 1.1 - p[1]) * 8)) - v[1]) * (1 - Math.exp(-7 * dt));
  }
  const m = v.map((e) => e * dt);
  let first = null;
  for (const { min, max } of boxes) { const c = meet(p, m, min, max, Math.min(0.1, s.size)); if (c && (!first || c.k < first.k)) first = c; }
  for (const f of targets) {
    const c = meet(p, m, [f.x - 0.5, f.y, f.z - 0.5], [f.x + 0.5, f.y + f.h, f.z + 0.5], s.size);
    if (c && (!first || c.k < first.k)) first = { ...c, on: f };
  }
  if (!first) { for (let i = 0; i < 3; i++) p[i] += m[i]; return null; }
  for (let i = 0; i < 3; i++) p[i] += m[i] * first.k;
  const n = [0, 0, 0];
  n[first.side] = first.sign;
  if (first.on) return { at: [...p], n, on: first.on, head: p[1] > first.on.y + first.on.h - 0.42 };
  if (!b.left) return { at: [...p], n };
  b.left--;
  v[first.side] *= -1;
  p[first.side] += first.sign * 0.01;
  return { bounce: [...p], n };
}
// damage of one bullet after t seconds in the air
export const bite = (s, t, head) => s.dmg * (1 + s.grow * 1.2 * Math.min(t, LIFE)) * (head ? BASE.head : 1);
