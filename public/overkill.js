import { MAPS, clear, spawnsOf } from './shared.js';
import { MATCH, TEAMS, bite, offer, stats } from './cards.js';
import { cleanName, roster } from './rules.js';

// The rules of Overkill: teams, rounds, cards and what they do. Runs in the server.
// A room goes lobby -> (pick -> fight) for every round -> end -> lobby. Cards last until the match is over or you leave it.
const AWAY_MS = 10000, TICK = 100, END_MS = 7000;
const SHIELD_MS = 600, AGAIN_MS = 700;
const FLIGHT_MS = 5000; // how long a shot may still land
const REACH = 7; // metres, of what a shield sets off around you
const SEATS = TEAMS.length * Math.max(...MATCH.sizes);

const num = (v) => Number.isFinite(v);
const vec = (e) => Array.isArray(e) && e.length === 3 && e.every((v) => num(v) && Math.abs(v) < 1000);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const chest = (p) => [p.state[0], p.state[1] + p.state[5] * 0.6, p.state[2]];

export function createOverkill() {
  const rooms = new Map();
  const send = (p, m) => p.send(m);
  const all = (room, m) => room.forEach((p) => send(p, m));
  const others = (room, p, m) => room.forEach((o) => { if (o !== p) send(o, m); });
  const teamsIn = (room, test = () => true) => new Set(room.filter((p) => p.team !== null && test(p)).map((p) => p.team));
  const hot = (room) => room.phase === 'fight' && Date.now() >= room.from;
  const enemies = (room, p) => room.filter((o) => o !== p && o.team !== p.team && o.team !== null && !o.dead && o.state);

  function tell(room) {
    const m = { t: 'room', phase: room.phase, size: room.size, wins: room.wins, round: room.round,
      players: room.map((p) => ({ id: p.id, team: p.team, ready: p.ready, alive: !p.dead, owes: p.owed, cards: p.hand })) };
    all(room, m);
  }

  // ---------- phases ----------
  function lobby(room) {
    clearTimeout(room.timer); clearInterval(room.tick);
    Object.assign(room, { phase: 'lobby', wins: TEAMS.map(() => 0), round: 0, zones: [] });
    for (const p of room) { p.ready = false; reset(p); }
    for (const p of room) spawn(room, p);
    tell(room);
  }
  function reset(p) { Object.assign(p, { hand: [], owed: 0, offer: null, stats: stats() }); }

  function begin(room) { // everybody is in a team and ready
    for (const p of room) { reset(p); p.owed = MATCH.start; }
    pick(room);
  }
  function pick(room) {
    clearInterval(room.tick); clearTimeout(room.timer);
    room.phase = 'pick';
    room.zones = [];
    for (const p of room) if (p.team !== null && !p.hand.length) p.owed = Math.max(p.owed, MATCH.start); // came in during the match
    room.until = Date.now() + MATCH.pickTime * 1000;
    room.timer = setTimeout(() => { // whoever has not chosen gets what chance brings
      for (const p of room) while (p.owed) take(p, Math.floor(Math.random() * MATCH.choice));
      fight(room);
    }, MATCH.pickTime * 1000);
    if (!room.some((p) => p.owed)) return fight(room);
    room.forEach((p) => { if (p.owed) deal(room, p); });
    tell(room);
  }
  function deal(room, p) {
    p.offer = offer();
    send(p, { t: 'offer', left: p.owed, cards: p.offer, ms: Math.max(0, room.until - Date.now()) });
  }
  function take(p, i) {
    p.offer ??= offer();
    p.hand = [...p.hand, p.offer[i]];
    p.offer = null;
    p.owed--;
  }
  function fight(room) {
    clearTimeout(room.timer); clearInterval(room.tick);
    room.phase = 'fight';
    room.round++;
    room.zones = [];
    room.from = Date.now() + MATCH.countdown * 1000;
    for (const p of room) { p.offer = null; p.owed = 0; p.stats = stats(p.hand); if (p.team !== null) spawn(room, p); else p.dead = true; }
    tell(room);
    all(room, { t: 'start', ms: MATCH.countdown * 1000 });
    room.tick = setInterval(() => tick(room), TICK);
  }
  function check(room) { // has somebody won the round?
    if (room.phase !== 'fight') return;
    const alive = teamsIn(room, (p) => !p.dead);
    if (alive.size > 1) return;
    clearInterval(room.tick);
    const [won = null] = alive;
    if (won !== null) { room.wins[won]++; for (const p of room) if (p.team === won) p.owed += MATCH.win; else p.owed += MATCH.lose; }
    const over = won !== null && room.wins[won] >= MATCH.wins;
    room.phase = over ? 'end' : 'after';
    tell(room);
    all(room, { t: 'round', won, over });
    room.timer = setTimeout(() => (over ? lobby(room) : pick(room)), over ? END_MS : MATCH.after * 1000);
  }

  function spawn(room, p) {
    const spots = spawnsOf(MATCH.map), size = spots.length, mates = room.filter((o) => o.team === p.team);
    const at = (p.team === null ? p.id : p.team * 3 + mates.indexOf(p)) % size;
    Object.assign(p, { hp: p.stats.hp, dead: false, state: null, mag: p.stats.ammo, loadAt: 0, next: 0, shieldAt: 0, shieldUntil: 0, lockUntil: 0, over: false, free: 0,
      burn: null, venom: [], saw: null, coldUntil: 0, cold: 1, life: (p.life ?? 0) + 1 });
    p.shots.clear();
    all(room, { t: 'spawn', id: p.id, at, hp: p.hp, max: p.stats.hp });
  }

  // ---------- harm ----------
  const fx = (room, on, kind, s, k) => all(room, { t: 'fx', on: on.id, kind, s: +s.toFixed(2), ...(k !== undefined && { k: +k.toFixed(2) }) });
  // kind: shot, boom, burn, poison, saw or storm. by: null for the storm
  function harm(room, by, on, dmg, kind, head) {
    if (on.dead || !hot(room) || !(dmg > 0)) return;
    on.hp = Math.max(0, on.hp - dmg);
    if (by && by !== on && !by.dead) {
      if (by.stats.steal) by.hp = Math.min(by.stats.hp, by.hp + dmg * by.stats.steal);
      if (by.stats.rush && Date.now() > (by.rushAt ?? 0)) { by.rushAt = Date.now() + 300; fx(room, by, 'rush', 3, 1 + 0.3 * by.stats.rush); }
    }
    all(room, { t: 'hurt', by: by?.id, on: on.id, kind, ...(head && { head }), hp: { ...(by && { [by.id]: Math.ceil(by.hp) }), [on.id]: Math.ceil(on.hp) } });
    if (on.hp > 0) return;
    on.dead = true;
    all(room, { t: 'fallen', id: on.id, by: by?.id, kind, ...(head && { head }) });
    tell(room);
    check(room);
  }
  const ignite = (room, by, on, n) => { on.burn = { by, until: Date.now() + 2500, dps: Math.max(on.burn?.dps ?? 0, 7 * n) }; fx(room, on, 'burn', 2.5); };
  const chill = (room, on, k, s) => fx(room, on, 'slow', s, k);
  function cold(room, on, k) { // standing in an aura: told again only when it is about to end, or gets worse
    const now = Date.now();
    if (now < on.coldUntil - 350 && k >= on.cold) return;
    on.cold = k; on.coldUntil = now + 1000;
    chill(room, on, k, 1);
  }
  const safe = (p) => Date.now() < p.shieldUntil || p.state[6]; // [6]: a dash cannot be hit

  // everything a bullet does to somebody besides its damage
  function effects(room, p, on, s, v) {
    if (s.burn) ignite(room, p, on, s.burn);
    if (s.slow) chill(room, on, Math.max(0.3, 0.6 ** s.slow), 1.6);
    if (s.stun) fx(room, on, 'stun', 1 + 0.5 * s.stun);
    if (s.push) send(on, { t: 'push', v: [v[0] * 14 * s.push, 5 + 2 * s.push, v[2] * 14 * s.push] });
  }
  function wound(room, p, on, s, dmg, kind, head) {
    if (!s.poison) return harm(room, p, on, dmg, kind, head);
    on.venom.push({ by: p, left: dmg, dps: dmg / 3 });
    fx(room, on, 'poison', 3);
  }

  function shoot(room, p, m) {
    if (p.dead || !p.state || !Number.isInteger(m.n) || !vec(m.o) || !vec(m.d) || !num(m.seed) || Math.abs(Math.hypot(...m.d) - 1) > 0.02) return;
    if (room.phase !== 'lobby' && !hot(room)) return;
    const now = Date.now(), s = p.stats;
    if (now < p.lockUntil || p.shots.has(m.n) || distance(m.o, p.state) > 9) return;
    const free = m.free === true && p.free > 0;
    if (free) p.free--;
    else {
      if (p.loadAt && now >= p.loadAt - 150) { p.mag = s.ammo; p.loadAt = 0; }
      if (p.mag < 1 || p.loadAt || now < p.next - 100) return;
      p.next = Math.max(p.next, now - 100) + s.cd * 1000;
      p.mag--;
    }
    const charged = !free && p.over;
    if (charged) p.over = false;
    for (const [n, shot] of p.shots) if (now - shot.at > FLIGHT_MS) p.shots.delete(n);
    p.shots.set(m.n, { at: now, left: s.shots, s, charged, refund: !free && s.refund, team: p.team });
    others(room, p, { t: 'fire', id: p.id, o: m.o, d: m.d, seed: m.seed });
  }
  // where bullets of a shot ended: [id of whoever was hit or -1, head, seconds in the air, x, y, z]
  // shortcut: as in the other modes the shooter's browser decides what it hit
  function land(room, p, m) {
    const shot = p.shots.get(m.n);
    if (!shot || !Array.isArray(m.b) || m.b.length > shot.left) return;
    const { s } = shot, real = hot(room) && shot.team === p.team;
    for (const b of m.b) {
      if (!Array.isArray(b) || b.length !== 6 || !b.every((v) => num(v) && Math.abs(v) < 1000)) return;
      if (!shot.left--) return;
      const [id, head, air, ...at] = b, t = Math.max(0, Math.min(air, (Date.now() - shot.at) / 1000 + 0.3));
      const on = enemies(room, p).find((o) => o.id === id);
      const near = on && distance(chest(on), at) < 9 ? on : null; // 9 m covers a dash during network delay
      if (near && safe(near)) all(room, { t: 'block', id, at });
      else if (near && real) {
        const way = [at[0] - p.state[0], 0, at[2] - p.state[2]], far = Math.hypot(...way) || 1;
        if (shot.refund) { shot.refund = 0; p.mag = Math.min(s.ammo, p.mag + 1); send(p, { t: 'refund' }); }
        effects(room, p, near, s, way.map((v) => v / far));
        wound(room, p, near, s, bite(s, t, head), 'shot', !!head);
      }
      if (s.boom) {
        const r = 3 + 1.2 * (s.boom - 1);
        others(room, p, { t: 'boom', at, r });
        if (real) for (const o of enemies(room, p)) {
          const d = distance(chest(o), at);
          if (o === near || d > r + 0.6 || safe(o)) continue;
          effects(room, p, o, s, [0, 0, 0]);
          wound(room, p, o, s, bite(s, t) * 0.6 * (1 - 0.5 * d / (r + 0.6)), 'boom');
        }
      }
      if (shot.charged) { shot.charged = false; powers(room, p, at, false); }
      if (room.phase !== 'fight' && room.phase !== 'lobby') break;
    }
    if (shot.left <= 0) p.shots.delete(m.n);
  }

  // ---------- shield ----------
  function shield(room, p) {
    const now = Date.now(), s = p.stats;
    if (p.dead || !p.state || (room.phase !== 'lobby' && !hot(room)) || now < p.lockUntil || now < p.shieldAt - 100) return;
    p.shieldAt = now + s.regen * 1000;
    const { life } = p;
    const go = (left) => {
      if (p.life !== life || p.dead || !p.state || !room.includes(p) || Date.now() < p.lockUntil) return;
      p.shieldUntil = Date.now() + SHIELD_MS;
      if (s.charge) p.over = true;
      p.free += s.aim;
      all(room, { t: 'shield', id: p.id, ms: SHIELD_MS });
      powers(room, p, p.state.slice(0, 3), true);
      if (left) setTimeout(go, AGAIN_MS, left - 1);
    };
    go(Math.min(5, s.again));
  }
  // What the cards do around a shield, or where a charged bullet landed
  function powers(room, p, at, held) {
    const s = p.stats, now = Date.now(), kinds = {}, r = (n) => REACH + 1.2 * (n - 1), from = [at[0], at[1] + 1, at[2]];
    const around = (range) => (hot(room) ? enemies(room, p) : []).filter((o) => distance(chest(o), from) < range && !safe(o) && clear(from, chest(o), MAPS[MATCH.map].boxes));
    if (s.blast) {
      kinds.blast = r(s.blast);
      for (const o of around(kinds.blast)) {
        const x = o.state[0] - at[0], z = o.state[2] - at[2], k = (20 + 5 * s.blast) / (Math.hypot(x, z) || 1);
        send(o, { t: 'push', v: [x * k, 9, z * k] });
      }
    }
    if (s.frost) { kinds.frost = r(s.frost); for (const o of around(kinds.frost)) chill(room, o, 0.2, 1.2 + 0.6 * s.frost); }
    if (s.inferno) { kinds.inferno = r(s.inferno); for (const o of around(kinds.inferno)) ignite(room, p, o, 1.5 * s.inferno); }
    if (s.lock) {
      kinds.lock = r(s.lock);
      for (const o of around(kinds.lock)) { const t = 1.5 + 0.5 * s.lock; o.lockUntil = now + t * 1000; fx(room, o, 'lock', t); }
    }
    if (s.zone) { kinds.zone = [4.5, 5]; room.zones.push({ at, r: 4.5, until: now + 5000, team: p.team, heal: 14 * s.zone }); }
    if (s.saw) {
      const saw = { r: 3, until: now + 4000, dps: 35 * s.saw, by: p };
      kinds.saw = [3, 4];
      if (held) p.saw = saw; else room.zones.push({ ...saw, at });
    }
    if (Object.keys(kinds).length) all(room, { t: 'power', id: p.id, at, held, kinds });
  }

  // ten times a second while a round runs: everything that goes on by itself
  function tick(room) {
    if (!hot(room)) return;
    const now = Date.now(), dt = TICK / 1000;
    room.beat = (room.beat ?? 0) + 1;
    const slowly = room.beat % 3 === 0; // what makes a message comes in lumps
    const saw = ({ by, r, dps }, at) => { for (const o of enemies(room, by)) if (distance(chest(o), [at[0], at[1] + 1, at[2]]) < r + 0.5 && !safe(o)) harm(room, by, o, dps * dt * 3, 'saw'); };
    room.zones = room.zones.filter((z) => now < z.until);
    for (const z of room.zones) {
      if (!slowly) break;
      if (z.dps) { saw(z, z.at); continue; }
      for (const o of room) if (o.team === z.team && !o.dead && o.state && o.hp < o.stats.hp && distance(o.state, z.at) < z.r + 0.5) {
        o.hp = Math.min(o.stats.hp, o.hp + z.heal * dt * 3);
        all(room, { t: 'heal', hp: { [o.id]: Math.ceil(o.hp) } });
      }
    }
    for (const p of [...room]) {
      if (p.dead || !p.state || room.phase !== 'fight') continue;
      if (slowly) {
        if (p.saw && now < p.saw.until) saw(p.saw, p.state);
        if (p.stats.aura) for (const o of enemies(room, p)) if (distance(o.state, p.state) < 6 + 1.5 * (p.stats.aura - 1)) cold(room, o, Math.max(0.4, 0.75 ** p.stats.aura));
        if (p.burn && now < p.burn.until) harm(room, p.burn.by, p, p.burn.dps * dt * 3, 'burn');
        const old = (now - room.from) / 1000 - MATCH.storm;
        if (old > 0) harm(room, null, p, (4 + old * 0.5) * dt * 3, 'storm');
        for (const v of p.venom) { const d = Math.min(v.left, v.dps * dt * 3); v.left -= d; harm(room, v.by, p, d, 'poison'); }
        p.venom = p.venom.filter((v) => v.left > 0.01);
      }
    }
  }

  // ---------- coming and going ----------
  // What join() would lead to, without going in
  function peek(code, key) {
    const room = rooms.get(code) ?? [], kept = !!key && room.some((o) => o.key === key), others = room.length - kept;
    return { kept, others, friends: others, on: !!others && room.phase !== 'lobby', full: !kept && room.length >= SEATS };
  }
  function join(code, deliver, key, { name } = {}) {
    const room = rooms.get(code) ?? Object.assign([], { phase: 'lobby', size: 2, wins: TEAMS.map(() => 0), round: 0, zones: [], from: 0, until: 0 });
    const seat = key && room.find((o) => o.key === key);
    if (seat) {
      clearTimeout(seat.away);
      const missed = seat.missed.splice(0);
      seat.send = deliver;
      for (const m of [{ t: 'hello', id: seat.id, kept: true }, { t: 'map', i: MATCH.map }]) send(seat, m);
      roster(room, seat); missed.forEach((m) => send(seat, m));
      tell(room);
      if (seat.offer) send(seat, { t: 'offer', left: seat.owed, cards: seat.offer, ms: Math.max(0, room.until - Date.now()) });
      return hold(code, room, seat);
    }
    if (room.length >= SEATS) return null;
    rooms.set(code, room);
    const p = { send: deliver, key, name: cleanName(name), missed: [], id: Array.from({ length: SEATS }, (_, i) => i).find((i) => !room.some((o) => o.id === i)), team: null, ready: false, shots: new Map(), dead: true };
    reset(p);
    room.push(p);
    send(p, { t: 'hello', id: p.id });
    send(p, { t: 'map', i: MATCH.map });
    roster(room);
    for (const o of room) if (o !== p && !o.dead) send(p, { t: 'spawn', id: o.id, at: -1, hp: o.hp, max: o.stats.hp });
    if (room.phase === 'lobby') spawn(room, p);
    tell(room);
    return hold(code, room, p);
  }
  function leaveTeam(room, p) { // out of the match, still in the room
    p.team = null; p.ready = false; reset(p);
    if (!p.dead && room.phase !== 'lobby') { p.dead = true; all(room, { t: 'fallen', id: p.id }); }
  }
  // after somebody has gone: is there still a match?
  function still(room) {
    if (room.phase === 'lobby') return tell(room);
    if (teamsIn(room).size < 2) return lobby(room);
    check(room);
    if (room.phase === 'pick' && !room.some((p) => p.owed)) return fight(room);
    tell(room);
  }
  const space = (room, t) => room.filter((o) => o.team === t).length < room.size;
  function hold(code, room, p) {
    const mine = p.send;
    return {
      receive(m) {
        if (p.send !== mine || !m) return;
        const inLobby = room.phase === 'lobby';
        switch (m.t) {
          case 's':
            if (p.dead || !Array.isArray(m.s) || m.s.length !== 9 || !m.s.every(num)) return;
            p.state = m.s;
            return others(room, p, { t: 's', id: p.id, s: m.s, ...(num(m.c) && { c: m.c }) });
          case 'name': if (cleanName(m.v)) { p.name = cleanName(m.v); roster(room); tell(room); } return;
          case 'fire': return shoot(room, p, m);
          case 'land': return land(room, p, m);
          case 'reload': if (!p.loadAt && p.mag < p.stats.ammo) p.loadAt = Date.now() + p.stats.reload * 1000; return;
          case 'shield': return shield(room, p);
          case 'team':
            if (!TEAMS[m.i] || p.team === m.i || (!inLobby && p.team !== null) || !space(room, m.i)) return;
            p.team = m.i; p.ready = false;
            if (inLobby) spawn(room, p);
            return tell(room);
          case 'size':
            if (!inLobby || !MATCH.sizes.includes(m.n) || m.n === room.size) return;
            room.size = m.n;
            for (const o of room) o.ready = false;
            TEAMS.forEach((_, t) => room.filter((o) => o.team === t).slice(m.n).forEach((o) => { o.team = null; }));
            return tell(room);
          case 'ready':
            if (!inLobby || typeof m.on !== 'boolean') return;
            if (m.on && p.team === null) { // no team chosen: the smallest one
              const [t] = TEAMS.map((_, i) => i).filter((i) => space(room, i)).sort((a, b) => room.filter((o) => o.team === a).length - room.filter((o) => o.team === b).length || a - b);
              if (t === undefined) return;
              p.team = t;
              spawn(room, p);
            }
            p.ready = m.on;
            if (room.every((o) => o.ready) && teamsIn(room).size > 1) return begin(room);
            return tell(room);
          case 'card':
            if (room.phase !== 'pick' || !p.owed || !p.offer || ![0, 1, 2].includes(m.i)) return;
            take(p, m.i);
            if (p.owed) deal(room, p); else send(p, { t: 'offer', left: 0 });
            if (room.some((o) => o.owed && o.team !== null)) return tell(room);
            return fight(room);
          case 'quit': // back to the menu: the cards are gone
            if (inLobby || p.team === null) return;
            leaveTeam(room, p);
            return still(room);
        }
      },
      leave(cutOff) {
        if (p.send !== mine) return;
        p.send = (m) => { if (m.t !== 's' && m.t !== 'fire') p.missed.push(m); };
        if (cutOff && p.key) p.away = setTimeout(empty, AWAY_MS); else empty();
      },
    };
    function empty() {
      room.splice(room.indexOf(p), 1);
      p.dead = true;
      if (!room.length) { clearTimeout(room.timer); clearInterval(room.tick); return rooms.delete(code); }
      all(room, { t: 'gone', id: p.id });
      roster(room);
      still(room);
    }
  }
  return { join, peek };
}
