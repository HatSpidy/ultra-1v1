import { HP, WEAPONS, PUNCH, WAVE, COIN, WIN_SCORE, SPAWNS, MAPS, clear, coinLife, onFloor, takeCoin } from './shared.js';

// The rules of a match: who is hit, who dies, who wins. Runs in the server for online matches
// and in the browser for practice against the bot.
const AWAY_MS = 3000; // how long a seat is kept for someone who was cut off
const RESPAWN_MS = 1500, REMATCH_MS = 4000;
const STATE_LEN = 9; // x, y, z, yaw, pitch, height, dashing, sliding, weapon

export function createRooms() {
  const rooms = new Map(); // code -> [player, player]
  const send = (p, msg) => p.send(msg);
  const all = (room, msg) => room.forEach((p) => send(p, msg));
  const score = (room) => all(room, { t: 'score', s: Object.fromEntries(room.map((p) => [p.id, p.score])) });

  function spawn(room, p, index) {
    const foe = room.find((o) => o !== p);
    if (index === undefined) {
      const away = (s) => (foe?.state ? Math.hypot(s.x - foe.state[0], s.z - foe.state[2]) : 0);
      index = SPAWNS.reduce((best, s, i) => (away(s) > away(SPAWNS[best]) ? i : best), 0);
    }
    p.hp = HP;
    p.dead = false;
    p.state = null;
    p.parryUntil = 0;
    p.coins = { n: COIN.max, at: 0 };
    p.air.clear();
    all(room, { t: 'spawn', id: p.id, at: index, hp: HP });
  }

  function newMatch(room) {
    clearTimeout(room.timer);
    room.over = false;
    room.forEach((p) => { p.score = 0; clearTimeout(p.timer); });
    score(room);
    room.forEach((p) => spawn(room, p, p.id));
  }

  const vec = (e) => Array.isArray(e) && e.length === 3 && e.every(Number.isFinite);
  const distance = (a, b) => Math.hypot(...[0, 1, 2].map((i) => a[i] - b[i]));
  // allow 100 ms of network jitter without allowing a faster average rate
  function ready(p, key, cd) {
    const now = Date.now(), next = p.next[key] ?? 0;
    if (now < next) return false;
    p.next[key] = Math.max(next, now - 100) + cd * 1000;
    return true;
  }

  function shoot(room, p, m) {
    const w = Number.isInteger(m.w) && WEAPONS[m.w];
    if (!w || p.dead || room.over || !Array.isArray(m.ends) || m.ends.length > 10 || !m.ends.every(vec)) return;
    if (!ready(p, m.w, w.cd)) return;

    const foe = room.find((o) => o !== p);
    if (!foe) return;
    // a ricochet: only coins that are really in the air count, each once
    const bounced = m.w === 0 && Array.isArray(m.coins);
    const used = bounced ? m.coins.slice(0, COIN.max).filter((i) => Date.now() < p.air.get(i) && p.air.delete(i)) : [];
    send(foe, { t: 'shot', w: m.w, ends: m.ends, ...(bounced && { coins: used }) });

    // shortcut: the shooter's browser decides what it hit, check rays here before opening this to strangers
    const hits = Number.isInteger(m.hits) ? Math.min(Math.max(m.hits, 0), w.maxHits) : 0;
    if (!hits || (bounced && !used.length) || !canHit(p, foe)) return;
    if (w.range && distance(foe.state, p.state) > w.range + 15) return; // 15 m covers a slam or dash during network delay
    if (Date.now() < foe.parryUntil) {
      foe.parryUntil = 0;
      foe.hp = HP;
      return all(room, { t: 'parry', id: foe.id });
    }
    if (bounced) damage(room, p, foe, COIN.base + COIN.step * used.length, 'coin');
    else damage(room, p, foe, hits * w.dmg);
  }

  const canHit = (p, foe) => foe && !foe.dead && foe.state && p.state && !foe.state[6]; // [6]: a dash cannot be hit

  function punch(room, p, m) {
    if (p.dead || room.over || !ready(p, 'punch', PUNCH.cd)) return;
    p.parryUntil = Date.now() + PUNCH.parry * 1000;
    const foe = room.find((o) => o !== p);
    if (!foe) return;
    send(foe, { t: 'punch' });
    // 6 m covers running during network delay
    if (m.hit === true && canHit(p, foe) && distance(foe.state, p.state) <= PUNCH.range + 6) damage(room, p, foe, PUNCH.dmg, 'punch');
  }

  // fall: how far the slam dropped. A longer one hits harder.
  function wave(room, p, m) {
    const { boxes } = MAPS[room.mapId];
    if (p.dead || room.over || !p.state || !(Number.isFinite(m.fall) && m.fall >= WAVE.fall) || !onFloor(boxes, p.state)) return;
    if (!ready(p, 'wave', WAVE.cd)) return;
    const foe = room.find((o) => o !== p);
    if (!foe) return;
    send(foe, { t: 'wave', at: p.state.slice(0, 3) });
    if (!canHit(p, foe) || !onFloor(boxes, foe.state) || distance(foe.state, p.state) > WAVE.range) return;
    const chest = (s) => [s[0], s[1] + 0.8, s[2]];
    if (!clear(chest(p.state), chest(foe.state), boxes)) return;
    const dx = foe.state[0] - p.state[0], dz = foe.state[2] - p.state[2], k = WAVE.push / (Math.hypot(dx, dz) || 1);
    send(foe, { t: 'push', v: [dx * k, WAVE.up, dz * k] });
    damage(room, p, foe, Math.min(WAVE.dmg, Math.round(5 + m.fall)), 'wave');
  }

  function toss(room, p, m) {
    if (p.dead || room.over || p.state?.[8] !== 0 || !Number.isInteger(m.i) || !vec(m.p) || !vec(m.v)) return;
    if (distance(m.p, p.state) > 5 || Math.hypot(...m.v) > 120) return;
    const now = Date.now();
    if (!takeCoin(p.coins, now, 100)) return send(p, { t: 'nocoin' });
    for (const [i, end] of p.air) if (now >= end) p.air.delete(i);
    p.air.set(m.i, now + coinLife(m, MAPS[room.mapId].boxes) * 1000 + 150); // 150 ms of network jitter
    const foe = room.find((o) => o !== p);
    if (foe) send(foe, { t: 'coin', i: m.i, p: m.p, v: m.v });
  }

  // how: what hit, when it was not a plain shot or slash
  function damage(room, p, foe, dmg, how) {
    const dist = distance(foe.state, p.state);
    foe.hp = Math.max(0, foe.hp - dmg);
    // close-range hits heal, so attacking is the way to survive
    if (dist < 9) p.hp = Math.min(HP, p.hp + Math.round(dmg / 2));
    all(room, { t: 'hit', by: p.id, on: foe.id, how, hp: { [p.id]: p.hp, [foe.id]: foe.hp } });
    if (foe.hp) return;

    foe.dead = true;
    p.score++;
    all(room, { t: 'die', id: foe.id });
    score(room);
    if (p.score >= WIN_SCORE) {
      room.over = true;
      all(room, { t: 'win', id: p.id });
      room.timer = setTimeout(() => newMatch(room), REMATCH_MS);
    } else {
      foe.timer = setTimeout(() => spawn(room, foe), RESPAWN_MS);
    }
  }

  // Puts a player in a room. deliver(msg) takes the messages for them.
  // key: coming back with the same one takes the same seat again, in the middle of the match.
  // Returns { receive(msg), leave(cutOff) }, or null when the room is full.
  // The code 'any' plays with whoever is waiting.
  let lobby = 0;
  function join(code, deliver, key) {
    if (code === 'any') {
      const open = [...rooms].filter(([name]) => name.startsWith('any '));
      code = (open.find(([, room]) => key && room.some((o) => o.key === key)) ?? open.find(([, room]) => room.length === 1) ?? [`any ${++lobby}`])[0];
    }
    const room = rooms.get(code) ?? [];
    const seat = key && room.find((o) => o.key === key);
    if (seat) {
      clearTimeout(seat.away);
      const missed = seat.missed.splice(0);
      seat.send = deliver;
      for (const m of [{ t: 'hello', id: seat.id, kept: true }, { t: 'map', i: room.mapId }, { t: 'players', n: room.length }, ...missed]) send(seat, m);
      return hold(code, room, seat);
    }
    if (room.length >= 2) return null;
    rooms.set(code, room);

    const p = { send: deliver, key, missed: [], id: room[0]?.id === 0 ? 1 : 0, hp: HP, score: 0, dead: false, state: null, next: {}, parryUntil: 0, coins: { n: COIN.max, at: 0 }, air: new Map() };
    room.push(p);
    room.mapId ??= 0;
    send(p, { t: 'hello', id: p.id });
    send(p, { t: 'map', i: room.mapId });
    all(room, { t: 'players', n: room.length });
    newMatch(room);
    return hold(code, room, p);
  }
  function hold(code, room, p) {
    const mine = p.send; // another connection may take this seat over
    return {
      receive(m) {
        if (p.send !== mine) return;
        if (m?.t === 's') {
          if (p.dead || !Array.isArray(m.s) || m.s.length !== STATE_LEN || !m.s.every(Number.isFinite)) return;
          p.state = m.s;
          const foe = room.find((o) => o !== p);
          if (foe) send(foe, { t: 's', s: m.s, ...(Number.isFinite(m.c) && { c: m.c }), ...(Array.isArray(m.g) && m.g.length === 3 && m.g.every(Number.isFinite) && { g: m.g }) }); // c: the sender's clock, g: where their hook holds
        } else if (m?.t === 'shoot') shoot(room, p, m);
        else if (m?.t === 'punch') punch(room, p, m);
        else if (m?.t === 'slam') wave(room, p, m);
        else if (m?.t === 'coin') toss(room, p, m);
        else if (m?.t === 'map' && Number.isInteger(m.i) && MAPS[m.i] && m.i !== room.mapId) {
          room.mapId = m.i;
          all(room, { t: 'map', i: m.i });
          newMatch(room);
        }
      },
      leave(cutOff) {
        if (p.send !== mine) return;
        p.send = (m) => { if (m.t !== 's') p.missed.push(m); };
        if (cutOff && p.key) p.away = setTimeout(empty, AWAY_MS);
        else empty();
      },
    };
    function empty() {
      room.splice(room.indexOf(p), 1);
      clearTimeout(p.timer);
      clearTimeout(room.timer);
      if (!room.length) return rooms.delete(code);
      all(room, { t: 'players', n: 1 });
      newMatch(room);
    }
  }
  return { join };
}
