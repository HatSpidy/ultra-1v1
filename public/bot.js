import { WEAPONS, scatter, PUNCH, WAVE, M, SPAWNS, setMap, newPlayer, step, shove, shootRay, slash, clear } from './shared.js';
import { createRooms } from './rules.js';

// Practice: a match that runs inside the page, against a bot that plays by the same rules and moves
// with the same step() as a person.
// react: ms before it notices a change. turn: how fast it aims. miss: aim error in radians.
const LEVELS = {
  easy: { react: 420, turn: 4, miss: 0.1, pause: 0.75, brave: 0.4 },
  normal: { react: 260, turn: 7, miss: 0.06, pause: 0.3, brave: 0.7 },
  hard: { react: 150, turn: 12, miss: 0.035, pause: 0.08, brave: 1 },
};
const LIKE = [15, 6, 1.5, 12, 15, 4, 1.5, 30, 2.5, 1.5, 25]; // the distance each weapon is best at
const DT = 1 / 120;
const rnd = (n) => (Math.random() - 0.5) * 2 * n;
const randomLoadout = () => {
  const pick = (list) => list.splice(Math.floor(Math.random() * list.length), 1)[0];
  const guns = [...WEAPONS.keys()].filter((i) => !WEAPONS[i].range && !WEAPONS[i].scope), knives = [...WEAPONS.keys()].filter((i) => WEAPONS[i].range);
  return [pick(guns), pick(guns), pick(knives)];
};
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Looks like a WebSocket to the game. level(): easy, normal or hard. active(): false while the player is in the menu.
export function practiceLink({ level, active, map }) {
  const rooms = createRooms({ free: true });
  const link = { readyState: 0 };
  let me, bot, timer;
  link.send = (text) => { const m = JSON.parse(text); if (link.readyState === 1) me.receive(m); };
  link.close = () => {
    if (link.readyState === 3) return;
    link.readyState = 3;
    clearInterval(timer);
    bot?.leave();
    me?.leave();
    link.onclose?.({ code: 1000 });
  };
  setTimeout(() => {
    if (link.readyState) return;
    link.readyState = 1;
    // messages are handed over later, as a network would
    me = rooms.join('practice', (m) => { const data = JSON.stringify(m); setTimeout(() => { if (link.readyState === 1) link.onmessage?.({ data }); }); });
    if (map) me.receive({ t: 'map', i: map });
    const brain = createBot(level, (m) => bot.receive(m));
    const early = [];
    bot = rooms.join('practice', (m) => (bot ? brain.hear(m) : early.push(m)));
    early.forEach(brain.hear);
    let last = performance.now();
    timer = setInterval(() => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      brain.think(now, dt, active());
    }, 1000 / 60);
  });
  return link;
}

export function createBot(level, send) {
  let id = null, me = newPlayer(SPAWNS[1]), yaw = 0, pitch = 0, loadout = randomLoadout(), weapon = loadout[0], left = 0, dead = true, over = false, acc = 0, hp = 100;
  let seen = []; // the player's states, newest last
  let side = 1, sideUntil = 0, heading = 0, headingUntil = 0, stuck = 0, jumpAt = 0, slideUntil = 0, dashAt = 0, wander = 0;
  let missX = 0, missY = 0, missUntil = 0, sightSince = 0, fall = 0, lastYaw = null;
  const ready = WEAPONS.map(() => 0);
  let punchReady = 0, pickAt = 0;

  const hear = (m) => {
    if (m.t === 'hello') { id = m.id; send({ t: 'loadout', w: loadout }); }
    else if (m.t === 'map') setMap(m.i);
    else if (m.t === 's') { seen.push({ at: performance.now(), s: m.s }); if (seen.length > 60) seen.shift(); }
    else if (m.t === 'push') shove(me, m.v);
    else if (m.t === 'hit') { if (m.on === id && Math.random() < 0.35 * LEVELS[level()].brave) dashAt = 0, side = -side; hp = m.hp[id]; }
    else if (m.t === 'die') { if (m.id === id) { dead = true; loadout = randomLoadout(); send({ t: 'loadout', w: loadout }); } else seen = []; }
    else if (m.t === 'win') over = true;
    else if (m.t === 'spawn') {
      if (m.id !== id) { seen = []; return; }
      const s = SPAWNS[m.at];
      me = newPlayer(s); yaw = s.yaw; pitch = 0; dead = over = false; hp = m.hp;
      sightSince = 0;
      weapon = loadout[0]; left = 0;
    }
  };

  // the nearest free direction to the wanted one
  function free(want) {
    const from = [me.x, me.y + 0.9, me.z];
    const open = (a) => clear(from, [me.x - Math.sin(a) * 3.2, me.y + 0.9, me.z - Math.cos(a) * 3.2]);
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) if (open(want + turn * side)) return want + turn * side;
    return want;
  }

  function think(now, dt, active) {
    if (dead) return;
    const L = LEVELS[level()] ?? LEVELS.normal;
    const old = seen.findLast((k) => now - k.at >= L.react) ?? seen[0], fresh = seen.at(-1);
    const eye = [me.x, me.y + me.h - 0.2, me.z];
    const input = { f: 0, r: 0, jump: false, dash: false, slide: false };
    let held = now < slideUntil;
    if (active && !over && old && fresh) {
      // it knows where you were a moment ago, and leads with the speed you had then
      const [ox, oy, oz, , , oh] = old.s, before = seen[Math.max(0, seen.indexOf(old) - 6)], span = (old.at - before.at) / 1000 || 1, lead = (now - old.at) / 1000 * 0.85;
      const tx = ox + (ox - before.s[0]) / span * lead, ty = oy + (oy - before.s[1]) / span * lead * 0.5, tz = oz + (oz - before.s[2]) / span * lead;
      const dx = tx - me.x, dz = tz - me.z, dy = ty + oh * 0.6 - eye[1], flat = Math.hypot(dx, dz), far = Math.hypot(flat, dy);
      const sight = clear(eye, [tx, ty + oh * 0.6, tz]);
      if (!sight) sightSince = 0; else if (!sightSince) sightSince = now;

      if (now > pickAt) {
        pickAt = now + 900 + Math.random() * 900;
        const [a, b, blade] = loadout, misfit = (i) => Math.abs(Math.log(far / LIKE[i]));
        const next = far < 4.5 && Math.random() < 0.5 * L.brave ? blade : misfit(a) < misfit(b) ? a : b;
        if (next !== weapon) { weapon = next; left = 0; }
      }
      // aim: turn towards the target, never perfectly
      if (now > missUntil) { missUntil = now + 250 + Math.random() * 350; missX = rnd(L.miss); missY = rnd(L.miss * 0.7); }
      const toYaw = Math.atan2(-dx, -dz), wantYaw = sight ? toYaw : heading, k = 1 - Math.exp(-L.turn * dt);
      if (sight && lastYaw !== null) yaw += Math.max(-4 * dt, Math.min(4 * dt, angle(toYaw - lastYaw))); // follow while circling
      lastYaw = sight ? toYaw : null;
      yaw += angle(wantYaw + missX - yaw) * k;
      pitch += ((sight ? Math.atan2(dy, flat) + missY : 0) - pitch) * k;

      // feet: keep the range the weapon likes and circle, or go and look for you
      if (now > sideUntil) { sideUntil = now + 500 + Math.random() * 1100; if (Math.random() < 0.6) side = -side; }
      if (now > headingUntil) {
        headingUntil = now + 120;
        const like = LIKE[weapon] * (hp < 35 ? 1.5 : 1), away = flat - like;
        let want = toYaw - side * (sight ? 1.35 - Math.max(-1.2, Math.min(1.3, away / 8)) : 0);
        if (now < wander) want = toYaw + side * 2;
        heading = free(want);
      }
      const rel = heading - yaw;
      input.f = Math.cos(rel); input.r = -Math.sin(rel);
      const speed = Math.hypot(me.vx, me.vz);
      stuck = speed < 4 ? stuck + dt : 0;
      if (stuck > 0.35) { input.jump = me.ground; if (stuck > 0.9) { side = -side; wander = now + 900; stuck = 0; } }
      if (now > jumpAt) { input.jump = me.ground || Math.random() < 0.3; jumpAt = now + 700 + Math.random() * 2400 / L.brave; if (ty > me.y + 2) jumpAt = now + 500; }
      if (me.ground && far > 12 && speed > 10 && now > slideUntil + 1800 && Math.random() < 0.6 * dt * L.brave * 2) { slideUntil = now + 500; input.slide = held = true; }
      if (!me.ground && flat < 4 && me.y > ty + 4 && Math.random() < L.brave * dt * 4) input.slide = true; // slam
      if (now > dashAt && far < 25) { dashAt = now + 2600 + Math.random() * 4000 / L.brave; input.dash = Math.random() < L.brave; }

      // hands: real rays against where you really are
      const [x, y, z, ty2, , h, dashing] = fresh.s, foe = { x, y, z, h, yaw: ty2 };
      const off = Math.abs(angle(toYaw - yaw));
      if (sight && !dashing && now - sightSince > L.react && off < 0.2 && now > ready[weapon]) attack(now, eye, foe, far, L);
      if (far < PUNCH.range && now > punchReady && Math.random() < dt * 2 * L.brave) {
        punchReady = now + PUNCH.cd * 1000 + 400;
        send(state());
        send({ t: 'punch', hit: slash(eye, look(), yaw, foe, PUNCH.range) > 0 });
      }
    }

    for (acc += dt; acc >= DT; acc -= DT) {
      fall = me.slamFrom;
      const events = step(me, { ...input, yaw, slideHeld: held }, DT);
      input.jump = input.dash = input.slide = false;
      if (events.includes('slamLand') && fall - me.y >= WAVE.fall) { send(state()); send({ t: 'slam', fall: fall - me.y }); }
    }
    send(state());
  }

  const look = (a = 0, b = 0) => {
    const y = yaw + a, p = pitch + b;
    return [-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
  };
  const state = () => ({ t: 's', s: [me.x, me.y, me.z, yaw, pitch, me.h, me.dash > 0 ? 1 : 0, me.sliding ? 1 : 0, weapon], c: performance.now() });
  function attack(now, eye, foe, far, L) {
    const w = WEAPONS[weapon];
    if (w.range && far > w.range) return;
    // the rifle fires in bursts, the double barrel both barrels before it loads
    if (!left) left = w.cd < 0.2 ? 4 + Math.floor(Math.random() * 6) : w.reload ? 2 : 1;
    const last = !--left;
    ready[weapon] = now + ((last && w.reload || w.cd) + (last ? L.pause * (0.5 + Math.random()) : 0.02)) * 1000;
    if (w.range) return send({ t: 'shoot', w: weapon, hits: slash(eye, look(), yaw, foe), ends: [] });
    const ends = [];
    let hits = 0;
    for (let i = 0; i < (w.pellets ?? 1); i++) {
      const d = look(...scatter(w)), res = shootRay(eye, d, foe);
      ends.push(eye.map((c, j) => +(c + d[j] * res.dist).toFixed(2)));
      if (res.hit) hits += !w.pellets && res.head ? 2 : 1;
    }
    send({ t: 'shoot', w: weapon, hits, ends, empty: last && !!w.reload });
  }
  return { hear, think };
}
