import { MAPS, clear, free as roomAt, rayBox } from './shared.js';
import { MATCH, TEAMS, fly, stats, volley } from './cards.js';
import { createOkui } from './okui.js';
import { createOkfx } from './okfx.js';

// Overkill in the browser: what you press, the bullets in the air, and what the server says about it.
// game: what game.js lends out, see there.
const GUN = 4, STEP = 1 / 120;
const PULSE = 500, HELD = 230; // ms: a stun comes in pulses

export function createOkGame(game) {
  const { view, sfx, hud, send, act, foeOf, foes, playing } = game;
  const ui = createOkui({
    team: (i) => send({ t: 'team', i }), size: (n) => send({ t: 'size', n }), card: (i) => send({ t: 'card', i }),
    leave: () => { send({ t: 'quit' }); hand = []; ui.hand(hand); },
    name: game.name,
  });
  const fx = createOkfx(view.scene, view.fx, sfx);
  const boxes = MAPS[MATCH.map].boxes;

  let room = { phase: 'lobby', players: [] }, hand = [], s = stats(), mag = s.ammo, loadAt = 0, readyAt = 0, shieldAt = 0, shieldUntil = 0, startAt = 0, hp = s.hp, max = s.hp, shots = 0, charged = false, stormAt = Infinity, stormed = false;
  const bullets = [], shown = [], mine = {}, suffering = new Map(); // id -> { kind: until }
  const landed = new Map(); // shot -> ends to report
  const player = (id) => room.players.find((p) => p.id === id);
  const team = (id) => player(id)?.team ?? null;
  const colour = (id) => TEAMS[team(id)]?.colour ?? 0xb8c0c8;
  const who = (id) => ({ name: id === undefined ? 'The storm' : game.name(id), colour: id === undefined ? 0xffa040 : colour(id) });
  const rivals = (id) => game.targets().filter((f) => team(f.id) !== team(id) && team(f.id) !== null);
  const poseOf = (id) => () => (id === game.id() ? (game.dead() ? null : game.me()) : foes.get(id)?.pose ?? null);
  const now = () => performance.now();
  const has = (kind) => (mine[kind]?.until ?? 0) > now();
  const waiting = () => room.phase === 'fight' && now() < startAt;
  const stunned = () => has('stun') && (now() - mine.stun.at) % PULSE < HELD;
  const live = () => playing() && !game.dead() && !waiting() && (room.phase === 'fight' || room.phase === 'lobby');

  function look() { // the direction you look in
    const { yaw, pitch } = game.aim(), c = Math.cos(pitch);
    return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
  }
  function launch(id, o, d, seed, st, n) {
    const from = id === game.id() ? [Math.cos(game.aim().yaw) * 0.16, -0.14, -Math.sin(game.aim().yaw) * 0.16] : [0, -0.25, 0]; // drawn out of the gun, flown from the eye
    for (const b of volley(st, o, d, seed)) {
      if (bullets.length >= 300) bullets.shift();
      bullets.push({ ...b, id, n, from, drawn: { p: [...b.p], v: b.v, t: 0, s: st, colour: colour(id) } });
    }
  }
  function shoot(o, d, free) {
    const r = (v) => +v.toFixed(4), n = shots++, seed = Math.floor(Math.random() * 1e9);
    o = o.map(r);
    const len = Math.hypot(...d);
    d = d.map((v) => r(v / len));
    launch(game.id(), o, d, seed, s, n);
    act({ t: 'fire', n, o, d, seed, ...(free && { free }) });
    if (!free) charged = false;
  }
  function reload() {
    if (loadAt || mag >= s.ammo) return;
    loadAt = now() + s.reload * 1000;
    send({ t: 'reload' });
    sfx.play('slideBack');
  }
  // the trigger. Returns false while the gun is not ready
  function fire(t, eye, frame) {
    if (!live() || has('lock') || stunned()) return false;
    if (loadAt || t < readyAt) return false;
    if (!mag) { reload(); return false; }
    readyAt = Math.max(readyAt, t - frame) + s.cd * 1000;
    mag--;
    shoot(eye, look());
    view.shot(null, [], null, GUN);
    sfx.play('shot4');
    game.shake(0.08 + 0.02 * Math.min(8, s.shots));
    if (!mag) reload();
    return true;
  }
  function shield() {
    if (!live() || has('lock') || stunned() || now() < shieldAt) return;
    shieldAt = now() + s.regen * 1000;
    act({ t: 'shield' });
  }
  function report(b, on, head, at) {
    if (b.id !== game.id()) return;
    if (!landed.has(b.n)) landed.set(b.n, []);
    landed.get(b.n).push([on, head ? 1 : 0, +b.t.toFixed(2), ...at.map((v) => +v.toFixed(2))]);
  }
  function moveBullets(dt) {
    if (!bullets.length) return;
    const targets = new Map(), self = game.dead() ? [] : [{ ...game.me(), id: game.id() }];
    let keep = 0;
    for (const b of bullets) {
      if (!targets.has(b.id)) targets.set(b.id, [...rivals(b.id), ...(b.id !== game.id() && team(b.id) !== team(game.id()) ? self : [])]);
      let end = null;
      const steps = Math.max(1, Math.ceil(dt / (b.s.seek || b.s.glide ? STEP : 1 / 60)));
      for (let i = 0; i < steps && !end; i++) {
        const e = fly(b, dt / steps, boxes, targets.get(b.id));
        if (e?.bounce) fx.bounce(e.bounce, e.n); else end = e;
      }
      if (!end) {
        const k = Math.max(0, 1 - b.t * 9);
        for (let i = 0; i < 3; i++) b.drawn.p[i] = b.p[i] + b.from[i] * k;
        b.drawn.t = b.t;
        bullets[keep++] = b;
        continue;
      }
      if (end.gone) { if (b.id === game.id()) report(b, -1, 0, end.at); continue; }
      fx.impact(end.at, end.n, b.s);
      if (!end.on && b.id === game.id()) sfx.play('impact', { x: end.at[0], y: end.at[1], z: end.at[2] });
      if (b.s.boom && b.id === game.id()) fx.boom(end.at, 3 + 1.2 * (b.s.boom - 1));
      report(b, end.on?.id ?? -1, end.head, end.at);
    }
    bullets.length = keep;
    for (const [n, b] of landed) send({ t: 'land', n, b });
    landed.clear();
  }

  function suffer(id, kind, seconds, k) {
    const until = now() + seconds * 1000;
    if (id === game.id()) mine[kind] = { until, k, at: mine[kind]?.until > now() ? mine[kind].at : now(), s: seconds };
    if (!suffering.has(id)) suffering.set(id, {});
    suffering.get(id)[kind] = until;
  }
  function fresh(id) {
    suffering.delete(id);
    if (id === game.id()) for (const k in mine) delete mine[k];
  }
  // the shield's cards that move you
  function leap() {
    const d = look(), me = game.me();
    if (s.teleport) {
      const from = [me.x, me.y, me.z], most = 9 + 3 * (s.teleport - 1), half = MAPS[MATCH.map].half - 0.6;
      for (let far = most; far > 1; far -= 0.5) { // as far as there is room, walls or not
        const x = me.x + d[0] * far, y = Math.max(0.01, me.y + d[1] * far), z = me.z + d[2] * far;
        if (Math.abs(x) > half || Math.abs(z) > half || !roomAt(x, y, z, me.h)) continue;
        game.place(x, y, z);
        fx.teleport(from, [x, y, z]);
        break;
      }
    }
    if (s.dash) {
      const v = 30 + 9 * (s.dash - 1);
      game.push([d[0] * v, Math.max(6, d[1] * v * 0.7), d[2] * v], true);
      fx.dash([me.x, me.y + 1, me.z], d);
    }
  }
  function aimbot(eye) {
    const near = rivals(game.id()).map((f) => ({ f, at: [f.x, f.y + f.h * 0.6, f.z] })).map((e) => ({ ...e, far: Math.hypot(...e.at.map((v, i) => v - eye[i])) }))
      .filter((e) => e.far < 45 && clear(eye, e.at)).sort((a, b) => a.far - b.far);
    for (let i = 0; i < s.aim && near.length; i++) {
      const { at, far } = near[i % near.length], t = far / s.speed;
      shoot(eye, [at[0] - eye[0], at[1] + 0.5 * (s.glide ? 0 : s.gravity) * t * t - eye[1], at[2] - eye[2]], true);
      sfx.play('shot4');
    }
  }

  // ---------- messages ----------
  const on = {
    room(m) {
      const before = room;
      room = { ...m, me: game.id() };
      for (const f of [...foes.keys()]) game.recolour(f, colour(f));
      const own = player(game.id());
      hand = own?.cards ?? [];
      s = stats(hand);
      ui.room(room);
      ui.hand(hand);
      if (m.phase !== 'pick') ui.offer(null);
      const late = m.players.filter((p) => p.owes && p.team !== null).map((p) => who(p.id).name);
      ui.wait(m.phase === 'pick' && !own?.owes ? `Choosing cards: ${late.join(', ')}` : own?.team === null && m.phase !== 'lobby' ? 'Choose a team in the menu (Esc) to play the next round' : null);
      if (m.phase === 'lobby' && before.phase !== 'lobby') { stormAt = Infinity; bullets.length = 0; fx.clear(); if (playing()) document.exitPointerLock(); }
      game.status();
      if (m.phase !== before.phase && !playing()) hud.menu(true, m.phase === 'lobby' ? 'Play' : 'Resume');
    },
    offer(m) { if (m.left) ui.offer(m.cards, m.left, now() + m.ms, hand); else ui.offer(null); },
    spawn(m) {
      fresh(m.id);
      if (m.at < 0) { foeOf(m.id).dead = false; return; }
      game.spawn(m);
      if (m.id !== game.id()) return;
      hp = m.hp; max = m.max; s = stats(hand);
      mag = s.ammo; loadAt = readyAt = shieldAt = shieldUntil = 0; charged = false;
      ui.hp(hp, max);
    },
    start(m) {
      fx.warm(); // every shader now, during the countdown
      startAt = now() + m.ms; stormAt = startAt + MATCH.storm * 1000; stormed = false;
      bullets.length = 0; fx.clear();
      const t = team(game.id());
      ui.banner(`ROUND ${room.round}`, t === null ? '' : TEAMS[t].name, TEAMS[t]?.colour, m.ms - 300);
      const { round } = room;
      setTimeout(() => { if (room.phase === 'fight' && room.round === round) ui.banner('FIGHT', '', 0xffffff, 700); }, m.ms);
    },
    round(m) {
      const t = team(game.id()), won = m.won !== null && m.won === t;
      stormAt = Infinity;
      ui.banner(m.won === null ? 'NOBODY LEFT' : `${TEAMS[m.won].name} WINS${m.over ? ' THE MATCH' : ''}`, m.over ? 'Back to the menu. All cards are gone' : t === null ? '' : won ? 'The losers get a card' : 'You get another card', TEAMS[m.won]?.colour, m.over ? 6500 : 3000);
      if (won) sfx.play('win');
    },
    fire(m) {
      const p = player(m.id);
      if (!p) return;
      launch(m.id, m.o, m.d, m.seed, stats(p.cards), -1);
      const f = foes.get(m.id);
      if (!f?.pose) return;
      view.shot([f.pose.x, f.pose.y + f.pose.h * 0.75, f.pose.z], [], f.body, GUN);
      sfx.play('shot4', f.pose);
    },
    boom(m) { fx.boom(m.at, m.r); },
    block(m) { fx.block(m.id, m.at); },
    refund() { if (!loadAt) mag = Math.min(s.ammo, mag + 1); },
    shield(m) {
      fx.shield(m.id, poseOf(m.id), m.ms, colour(m.id), m.id === game.id() ? 0.4 : 1); // you look out of your own
      if (m.id !== game.id()) return;
      shieldUntil = now() + m.ms;
      charged = !!s.charge;
      const { x, y, z, h } = game.me();
      leap();
      if (s.aim) aimbot([x, y + h - 0.2, z]);
    },
    power({ id, at, held, kinds: k }) {
      for (const kind of ['blast', 'frost', 'inferno', 'lock']) if (k[kind]) fx[kind](at, k[kind]);
      if (k.zone) fx.zone(at, ...k.zone, colour(id));
      if (k.saw) { const still = { x: at[0], y: at[1], z: at[2], h: 1.8 }; fx.saw(held ? id : `${id} ${shots++}`, held ? poseOf(id) : () => still, k.saw[1], k.saw[0]); }
      if (id !== game.id() && (k.blast || k.frost)) { const me = game.me(); if (Math.hypot(at[0] - me.x, at[2] - me.z) < 10) game.shake(0.3); }
    },
    fx(m) { suffer(m.on, m.kind, m.s, m.k); },
    push(m) { game.push(m.v); game.shake(0.4); },
    heal(m) { if (game.id() in m.hp) { hp = m.hp[game.id()]; ui.hp(hp, max); } },
    hurt(m) {
      const own = game.id(), direct = m.kind === 'shot' || m.kind === 'boom';
      if (own in m.hp) { hp = m.hp[own]; ui.hp(hp, max); }
      if (m.on === own) { game.hurt(direct ? m.by : undefined, direct ? 0.3 : 0.08); return; }
      const f = foes.get(m.on), by = m.by === own ? game.me() : foes.get(m.by)?.pose;
      if (m.by === own) {
        hud.hit(!!m.head);
        hud.flow('hit');
        sfx.play(m.head ? 'head' : 'hit', direct ? undefined : { gain: 0.5 });
      }
      if (!direct || !f?.pose || !by) return;
      const { x, y, z, h } = f.pose, dx = x - by.x, dz = z - by.z, far = Math.hypot(dx, dz) || 1;
      f.body.hit(dx / far, dz / far);
      view.fx.blood(x, y + h * (m.head ? 0.88 : 0.65), z, dx / far, 0, dz / far);
    },
    fallen(m) {
      fresh(m.id);
      const how = { boom: 'explosion', burn: 'fire', poison: 'poison', saw: 'saw', storm: 'storm' }[m.kind] ?? (m.head ? 'headshot' : undefined);
      if (m.kind) hud.feed(who(m.by), who(m.id), how);
      game.fall(m.id, m.by);
      if (m.id === game.id()) ui.banner('YOU DIED', m.by === undefined ? '' : `by ${who(m.by).name}`, 0xff5a45, 1400);
      if (m.by === game.id() && m.id !== m.by) { hud.hit('kill'); hud.flow('kill'); if (m.head) hud.flow('headshot'); sfx.play('kill'); }
    },
  };

  const share = (until, whole) => Math.max(0, Math.min(1, (until - now()) / (whole * 1000)));
  return {
    on, colour, who, ui,
    fire, shield, reload,
    get running() { return room.phase !== 'lobby'; },
    get picking() { return ui.picking; },
    // what moving is like now: pace, and if you can move at all
    moves() { return { pace: (has('slow') ? mine.slow.k ?? 0.6 : 1) * (has('rush') ? mine.rush.k ?? 1.3 : 1), held: waiting() || stunned() || room.phase === 'pick', jumps: s.jumps }; },
    show(shown) { ui.show(shown); if (!shown) { bullets.length = 0; fx.clear(); room = { phase: 'lobby', players: [] }; hand = []; s = stats(); } },
    statusText() {
      const inTeam = room.players.filter((p) => p.team !== null), ready = room.players.filter((p) => p.ready).length, own = player(game.id());
      if (room.phase !== 'lobby') return own?.team === null ? 'A match is running. Choose a team to join the next round.' : `Round ${Math.max(1, room.round)}`;
      if (room.players.length < 2) return 'Only you are in. Send the link to your friends.';
      if (own?.team === null) return `${room.players.length} players are in. Choose your team, then press Play.`;
      if (new Set(inTeam.map((p) => p.team)).size < 2) return 'There must be players in at least two teams.';
      return `${ready} of ${room.players.length} players are ready. It starts when everybody has pressed Play.`;
    },
    // where a dead player watches from: behind somebody of the own team, or behind anybody
    watch() {
      if (!game.dead() || room.phase === 'lobby') return null;
      const all = game.targets(), f = all.find((e) => team(e.id) === team(game.id())) ?? all[0];
      if (!f) return null;
      const d = look(), o = [f.x, f.y + 1.9, f.z], back = d.map((v) => -v);
      const far = Math.min(3.6, ...boxes.map(({ min, max }) => rayBox(o, back, min, max) - 0.3));
      return o.map((v, i) => v + back[i] * Math.max(0.2, far));
    },
    frame(dt) {
      const t = now();
      if (loadAt && t >= loadAt) { mag = s.ammo; loadAt = 0; sfx.play('slideForward'); }
      if (!stormed && t > stormAt) { stormed = true; ui.banner('STORM', 'The air is burning. Finish it', 0xffa040, 2200); }
      moveBullets(dt);
      shown.length = bullets.length;
      for (let i = 0; i < bullets.length; i++) shown[i] = bullets[i].drawn;
      fx.bullets(shown);
      for (const p of room.players) {
        const st = suffering.get(p.id), is = {};
        if (st) for (const k in st) if (st[k] > t) is[k] = true;
        if (p.id === game.id()) fx.setSelf({ ...is, burn: is.burn || t > stormAt });
        else fx.status(p.id, poseOf(p.id), is, dt);
        fx.aura(p.id, poseOf(p.id), 6 + 1.5 * (p.cards.filter((c) => c === 39).length - 1), p.cards.includes(39) && !(p.id === game.id() ? game.dead() : foes.get(p.id)?.dead));
      }
      fx.update(dt);
      ui.ammo(mag, s.ammo, loadAt ? 1 - share(loadAt, s.reload) : null);
      ui.shield(1 - share(shieldAt, s.regen), 1 + s.again, t < shieldUntil);
      ui.status(Object.entries(mine).filter(([, v]) => v.until > t).map(([kind, v]) => ({ kind, share: (v.until - t) / (v.s * 1000) })));
    },
    quality: (low) => fx.quality(low),
  };
}
