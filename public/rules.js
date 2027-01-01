import { HP, WEAPONS, LOADOUT, validLoadout, PUNCH, WAVE, COIN, WIN_SCORE, MAPS, spawnsOf, clear, coinLife, onFloor, takeCoin } from './shared.js';

// The rules of a match: who is hit, who dies, who wins. Runs in the server for online matches
// and in the browser for practice against the bot.
// "play with anyone" puts everybody in a free-for-all on the big map, which people enter and leave while it runs
export const PUBLIC = { seats: 5, win: 15, map: MAPS[4] ? 4 : 0 };
const SEATS = 2;
const AWAY_MS = 3000; // how long a seat is kept for someone who was cut off
const RESPAWN_MS = 1500, REMATCH_MS = 4000;
const STATE_LEN = 9; // x, y, z, yaw, pitch, height, dashing, sliding, weapon

export function createRooms() {
  const rooms = new Map(); // code -> players, with the state of the match on the array
  const send = (p, msg) => p.send(msg);
  const all = (room, msg) => room.forEach((p) => send(p, msg));
  const others = (room, p, msg) => room.forEach((o) => { if (o !== p) send(o, msg); });
  const score = (room) => all(room, { t: 'score', s: Object.fromEntries(room.map((p) => [p.id, p.score])) });

  function spawn(room, p, index) {
    const spots = spawnsOf(room.mapId);
    if (!spots[index]) { // the place farthest from whoever is nearest to it
      const foes = room.filter((o) => o !== p && !o.dead).map((o) => o.state ?? o.home);
      const away = (s) => Math.min(...foes.map((f) => Math.hypot(s.x - f[0], s.z - f[2])));
      index = spots.reduce((best, s, i) => (away(s) > away(spots[best]) ? i : best), 0);
    }
    p.home = [spots[index].x, spots[index].y, spots[index].z];
    p.hp = HP;
    p.dead = false;
    p.state = null;
    arm(room, p);
    p.parryUntil = 0;
    p.coins = { n: COIN.max, at: 0 };
    p.air.clear();
    all(room, { t: 'spawn', id: p.id, at: index, hp: HP });
  }

  // Weapons change at a spawn, and right after one until the first state arrives.
  function arm(room, p) {
    if (p.loadout === p.wants) return;
    p.loadout = p.wants;
    for (const o of room) if (o !== p) send(o, { t: 'loadout', id: p.id, w: p.loadout });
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
  function ready(p, key, cd, jitter = 100) {
    const now = Date.now(), next = p.next[key] ?? 0;
    if (now < next) return false;
    p.next[key] = Math.max(next, now - jitter) + cd * 1000;
    return true;
  }
  // Double barrel: each barrel is ready again one shot and one reload after it was fired.
  const loaded = (p, i, { cd, reload }) => !reload || ready(p, `${i} left`, cd + reload) || ready(p, `${i} right`, cd + reload);

  // who a shot or punch is meant for; between two players it need not say
  const target = (room, p, on) => room.find((o) => o !== p && (o.id === on || (on === undefined && room.length === 2)));

  function shoot(room, p, m) {
    const w = p.loadout.includes(m.w) && WEAPONS[m.w];
    if (!w || p.dead || room.over || !Array.isArray(m.ends) || m.ends.length > 10 || !m.ends.every(vec)) return;
    // several shots of an automatic weapon can arrive together after a hiccup
    if (!ready(p, m.w, w.cd, w.cd < 0.2 ? 250 : 100) || !loaded(p, m.w, w)) return;

    // a ricochet: only coins that are really in the air count, each once
    const bounced = w.coins && Array.isArray(m.coins);
    const used = bounced ? m.coins.slice(0, COIN.max).filter((i) => Date.now() < p.air.get(i) && p.air.delete(i)) : [];
    others(room, p, { t: 'shot', id: p.id, w: m.w, ends: m.ends, ...(bounced && { coins: used }), ...(w.reload && m.empty === true && { empty: true }) });

    const foe = target(room, p, m.on);
    // shortcut: the shooter's browser decides what it hit, check rays here before opening this to strangers
    const hits = Number.isInteger(m.hits) ? Math.min(Math.max(m.hits, 0), w.maxHits) : 0;
    if (!hits || (bounced && !used.length) || !canHit(p, foe)) return;
    if (w.range && distance(foe.state, p.state) > w.range + 15) return; // 15 m covers a slam or dash during network delay
    if (Date.now() < foe.parryUntil) {
      foe.parryUntil = 0;
      foe.hp = HP;
      return all(room, { t: 'parry', id: foe.id, by: p.id });
    }
    if (bounced) damage(room, p, foe, COIN.base + COIN.step * used.length, 'coin');
    else damage(room, p, foe, hits * w.dmg);
  }

  const canHit = (p, foe) => foe && !foe.dead && foe.state && p.state && !foe.state[6]; // [6]: a dash cannot be hit

  function punch(room, p, m) {
    if (p.dead || room.over || !ready(p, 'punch', PUNCH.cd)) return;
    p.parryUntil = Date.now() + PUNCH.parry * 1000;
    others(room, p, { t: 'punch', id: p.id });
    const foe = target(room, p, m.on);
    // 6 m covers running during network delay
    if (m.hit === true && canHit(p, foe) && distance(foe.state, p.state) <= PUNCH.range + 6) damage(room, p, foe, PUNCH.dmg, 'punch');
  }

  // fall: how far the slam dropped. A longer one hits harder.
  function wave(room, p, m) {
    const { boxes } = MAPS[room.mapId];
    if (p.dead || room.over || !p.state || !(Number.isFinite(m.fall) && m.fall >= WAVE.fall) || !onFloor(boxes, p.state)) return;
    if (!ready(p, 'wave', WAVE.cd)) return;
    others(room, p, { t: 'wave', id: p.id, at: p.state.slice(0, 3) });
    const chest = (s) => [s[0], s[1] + 0.8, s[2]];
    for (const foe of room) {
      if (foe === p || room.over || !canHit(p, foe) || !onFloor(boxes, foe.state) || distance(foe.state, p.state) > WAVE.range) continue;
      if (!clear(chest(p.state), chest(foe.state), boxes)) continue;
      const dx = foe.state[0] - p.state[0], dz = foe.state[2] - p.state[2], k = WAVE.push / (Math.hypot(dx, dz) || 1);
      send(foe, { t: 'push', v: [dx * k, WAVE.up, dz * k] });
      damage(room, p, foe, Math.min(WAVE.dmg, Math.round(5 + m.fall)), 'wave');
    }
  }

  function toss(room, p, m) {
    if (p.dead || room.over || !WEAPONS[p.state?.[8]]?.coins || !Number.isInteger(m.i) || !vec(m.p) || !vec(m.v)) return;
    if (distance(m.p, p.state) > 5 || Math.hypot(...m.v) > 120) return;
    const now = Date.now();
    if (!takeCoin(p.coins, now, 100)) return send(p, { t: 'nocoin' });
    for (const [i, end] of p.air) if (now >= end) p.air.delete(i);
    p.air.set(m.i, now + coinLife(m, MAPS[room.mapId].boxes) * 1000 + 150); // 150 ms of network jitter
    others(room, p, { t: 'coin', id: p.id, i: m.i, p: m.p, v: m.v });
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
    all(room, { t: 'die', id: foe.id, by: p.id });
    score(room);
    if (p.score >= (room.public ? PUBLIC.win : WIN_SCORE)) {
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
  // The code 'any' is the fullest free-for-all with a seat left.
  let lobby = 0;
  function join(code, deliver, key) {
    const open = code === 'any';
    if (open) {
      const all = [...rooms].filter(([, room]) => room.public).sort(([, a], [, b]) => b.length - a.length);
      const own = all.find(([, room]) => key && room.some((o) => o.key === key)), free = all.find((r) => r !== own && r[1].length < PUBLIC.seats);
      // nobody stays alone while there is company elsewhere
      code = (own && (own[1].length > 1 || !(free?.[1].length > 1)) ? own : free)?.[0] ?? `any ${++lobby}`;
    }
    const room = rooms.get(code) ?? Object.assign([], { public: open, mapId: open ? PUBLIC.map : 0 });
    const seat = key && room.find((o) => o.key === key);
    if (seat) {
      clearTimeout(seat.away);
      const missed = seat.missed.splice(0);
      seat.send = deliver;
      for (const m of [{ t: 'hello', id: seat.id, kept: true }, { t: 'map', i: room.mapId }, { t: 'players', n: room.length }, ...missed]) send(seat, m);
      return hold(code, room, seat);
    }
    if (room.length >= (open ? PUBLIC.seats : SEATS)) return null;
    rooms.set(code, room);

    const p = { send: deliver, key, missed: [], loadout: LOADOUT, wants: LOADOUT, id: [0, 1, 2, 3, 4].find((i) => !room.some((o) => o.id === i)), hp: HP, score: 0, dead: false, state: null, next: {}, parryUntil: 0, coins: { n: COIN.max, at: 0 }, air: new Map() };
    room.push(p);
    send(p, { t: 'hello', id: p.id });
    send(p, { t: 'map', i: room.mapId });
    all(room, { t: 'players', n: room.length });
    for (const o of room) if (o !== p) send(p, { t: 'loadout', id: o.id, w: o.loadout });
    if (open) { score(room); spawn(room, p); } else newMatch(room);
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
          others(room, p, { t: 's', id: p.id, s: m.s, ...(Number.isFinite(m.c) && { c: m.c }), ...(!room.public && Array.isArray(m.g) && m.g.length === 3 && m.g.every(Number.isFinite) && { g: m.g }) }); // c: the sender's clock, g: where their hook holds
        } else if (m?.t === 'shoot') shoot(room, p, m);
        else if (m?.t === 'punch') punch(room, p, m);
        else if (m?.t === 'slam') wave(room, p, m);
        else if (m?.t === 'coin') toss(room, p, m);
        else if (m?.t === 'loadout' && !room.public && validLoadout(m.w)) { // strangers all carry the same
          p.wants = m.w;
          if (!p.state) arm(room, p);
        } else if (m?.t === 'map' && !room.public && Number.isInteger(m.i) && m.i < 4 && MAPS[m.i] && m.i !== room.mapId) {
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
      if (!room.length) { clearTimeout(room.timer); return rooms.delete(code); }
      all(room, { t: 'gone', id: p.id });
      all(room, { t: 'players', n: room.length });
      if (room.public) score(room); else newMatch(room);
    }
  }
  return { join };
}
