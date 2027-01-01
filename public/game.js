import {
  WEAPONS, PUNCH, WAVE, COIN, SPAWNS, MAPS, HP, M, setMap, newPlayer, step, shove, shootRay, slash,
  coinAt, coinLife, refill, takeCoin, ricochet, rearm,
} from './shared.js';
import { createCamera } from './camera.js';
import { createSnapshots } from './snapshots.js';
import { createView } from './view.js';
import { hud } from './hud.js';
import { sfx } from './sfx.js';
import { practiceLink } from './bot.js';
import { peerLink } from './peer.js';
import { store } from './store.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const view = createView(canvas);
const DT = 1 / 120;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const camera = createCamera(() => calm.matches);
const shake = (amount) => { if (!calm.matches) view.shake(amount); };

// ---------- room ----------
const hosted = !!document.querySelector('[data-hosted]'); // a plain web page without our server: practice only
const url = new URL(location.href);
const direct = !!document.querySelector('[data-direct]'); // plain web hosting: the two browsers connect to each other
let room = url.searchParams.get('room');
if (!/^[a-z0-9]{1,12}$/.test(room ?? '')) {
  room = Math.random().toString(36).slice(2, 8);
  url.searchParams.set('room', room);
  if (!hosted) history.replaceState(null, '', url);
}
$('link').value = url.href;
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(url.href); hud.status('Link copied'); }
  // the clipboard needs https or localhost, so select the text for a manual copy
  catch { $('link').select(); hud.status('Press Ctrl+C to copy'); }
};

// ---------- settings ----------
function setting(id, apply) {
  const el = $(id);
  el.value = store.get(id) ?? el.value;
  apply(Number(el.value));
  el.oninput = () => { store.set(id, el.value); apply(Number(el.value)); };
}
let sens = 1;
$('level').value = store.get('level') ?? 'normal';
$('level').onchange = () => store.set('level', $('level').value);
setting('sens', (v) => { sens = v; });
setting('fov', (v) => view.setFov(v));
setting('vol', (v) => sfx.volume(v));
hud.quality((q) => { view.setQuality?.(q); view.fx.quality(q === 'low'); });
hud.onRank(() => sfx.play('rank'));
const heard = { x: 0, y: 0, z: 0 };
view.fx.onBounce((name, x, y, z) => { heard.x = x; heard.y = y; heard.z = z; sfx.play(name, heard); });

// ---------- state ----------
let me = newPlayer(SPAWNS[0]);
let prev = { ...me };
let yaw = 0, pitch = 0, weapon = 0, lastWeapon = 1, dead = false, over = false;
let myId = null, foeHere = false, foeDead = false;
const foe = createSnapshots(); // the opponent's recent states
const ready = WEAPONS.map(() => 0);
let punchReady = 0, frozen = -1000; // frozen: when a parry stopped the picture
let coins = [], purse = { n: COIN.max, at: 0 }, nextCoin = 0; // coins in the air: { i, mine, born, life, p, v }
const keys = new Set();
let pressed = { jump: false, dash: false, slide: false };
let firing = false, tossing = false;
// The last press of fire and punch: { at, w, seen }. It is kept for a moment, so one shorter than a frame
// or just before the cooldown ends still counts.
let clicked = null, punching = null;
const PRESS = 150;
const press = () => ({ at: performance.now(), w: weapon, seen: false });
let loose = false; // playing without a captured mouse, where the browser refuses it
const playing = () => loose || document.pointerLockElement === canvas;

// ---------- input ----------
const release = () => { keys.clear(); firing = tossing = false; clicked = punching = null; pressed = { jump: false, dash: false, slide: false }; };
async function lock() {
  sfx.unlock();
  try { await canvas.requestPointerLock({ unadjustedMovement: true }); }
  catch {
    // raw mouse input is not available everywhere
    try { await canvas.requestPointerLock(); } catch { return setLoose(true); }
  }
  setTimeout(() => { if (!document.pointerLockElement && !$('menu').hidden) setLoose(true); }, 700); // refused without a word
}
function setLoose(on) {
  if (loose === on) return;
  loose = on;
  edge = 0;
  document.body.classList.toggle('loose', on);
  release();
  hud.menu(!on, 'Resume');
}
let edge = 0; // -1 to 1: a free mouse resting at the side of the window keeps turning
$('play').onclick = () => { if (hosted) setPractice(true); lock(); };
$('practice').onclick = () => { setPractice(!practice); if (practice) lock(); };
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) setLoose(false); release(); hud.menu(!playing(), 'Resume'); });
window.addEventListener('blur', release);

const ACTIONS = { Space: 'jump', ShiftLeft: 'dash', ShiftRight: 'dash', KeyC: 'slide' };
document.addEventListener('keydown', (e) => {
  if (!playing()) return;
  e.preventDefault();
  if (loose && e.code === 'Escape') return setLoose(false);
  if (e.repeat) return;
  keys.add(e.code);
  if (ACTIONS[e.code]) pressed[ACTIONS[e.code]] = true;
  if (e.code === 'KeyF') punching = press();
  if (e.code === 'Digit1') pick(0);
  if (e.code === 'Digit2') pick(1);
  if (e.code === 'Digit3') pick(2);
  if (e.code === 'KeyQ') pick(lastWeapon);
  if (e.code === 'KeyR') view.inspect();
});
document.addEventListener('keyup', (e) => keys.delete(e.code));
document.addEventListener('mousemove', (e) => {
  if (!playing()) return;
  if (loose) { const x = e.clientX / innerWidth * 2 - 1; edge = Math.sign(x) * Math.max(0, Math.abs(x) - 0.8) * 5; }
  yaw -= e.movementX * 0.002 * sens;
  pitch = Math.max(-1.55, Math.min(1.55, pitch - e.movementY * 0.002 * sens));
});
document.addEventListener('mousedown', (e) => {
  if (!playing()) return;
  if (e.button === 0) { firing = true; clicked = press(); }
  if (e.button === 2) tossing = true;
});
document.addEventListener('contextmenu', (e) => { if (playing()) e.preventDefault(); });
document.addEventListener('mouseup', (e) => { if (e.button === 0) firing = false; });
document.addEventListener('wheel', (e) => { if (playing() && e.deltaY) pick((weapon + (e.deltaY > 0 ? 1 : 2)) % 3); }, { passive: true });
function pick(i) {
  if (i === weapon) return;
  sfx.play('swap');
  lastWeapon = weapon;
  weapon = i;
  hud.setWeapon(i);
}

// ---------- network ----------
let ws;
const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
MAPS.forEach((m, i) => $('map').add(new Option(m.name, i)));
$('map').onchange = () => send({ t: 'map', i: Number($('map').value) });
// c: the moment this state belongs to, so the other side can replay it evenly
function sendState() {
  const n = (v) => +v.toFixed(3);
  send({ t: 's', s: [n(me.x), n(me.y), n(me.z), n(yaw), n(pitch), me.h, me.dash > 0 ? 1 : 0, me.sliding ? 1 : 0, weapon], c: +(last - acc * 1000).toFixed(1) });
}
// for moves the server checks against where we are right now
const act = (m) => { sendState(); send(m); };
const on = {
  hello(m) { myId = m.id; },
  map(m) {
    setMap(m.i);
    view.setMap(MAPS[m.i]);
    $('map').value = m.i;
  },
  players(m) {
    foeHere = m.n === 2;
    foe.reset();
    hud.status(practice ? 'Practice match against the bot' : foeHere ? 'Opponent connected' : 'Waiting for an opponent. Send them the link.');
  },
  score(m) { hud.setScore(m.s[myId] ?? 0, m.s[1 - myId] ?? 0); },
  spawn(m) {
    if (m.id !== myId) { foeDead = false; foe.clear(); return; }
    purse = { n: COIN.max, at: 0 };
    coins = coins.filter((c) => !c.mine);
    const s = SPAWNS[m.at];
    me = newPlayer(s);
    prev = { ...me };
    yaw = s.yaw; pitch = 0; dead = false; over = false;
    pressed = { jump: false, dash: false, slide: false }; // drop taps made while dead
    sendState(); // a hidden tab draws no frames, but must still appear in the arena
    hud.setHp(HP);
    hud.message(foeHere ? 'FIGHT' : 'WARM UP', 900);
  },
  s(m) {
    const [x, y, z, sy, sp, h, dash, slide, w] = m.s;
    foe.push({ x, y, z, yaw: sy, pitch: sp, h, dash, slide, weapon: w }, m.c, performance.now());
  },
  shot(m) {
    if (WEAPONS[m.w].range) { view.slash(false); sfx.play('slash', foeNow()); return; }
    if (m.coins) {
      coins = coins.filter((c) => c.mine || !m.coins.includes(c.i));
      view.fx.beams(m.ends);
      m.ends.length = 1;
      sfx.play('ricochet');
    }
    const f = foeNow();
    if (f) view.shot([f.x, f.y + f.h * 0.75, f.z], m.ends, false);
    sfx.play('foeShot', f);
    if (m.w && f) sfx.play('rack', { x: f.x, y: f.y, z: f.z, delay: 0.25 });
  },
  hit(m) {
    hud.setHp(m.hp[myId]);
    const f = foeNow();
    if (m.on === myId) {
      // clockwise from straight ahead to the opponent
      const c = Math.cos(yaw), s = Math.sin(yaw), dx = f ? f.x - me.x : 0, dz = f ? f.z - me.z : 0;
      hud.hurt(f ? Math.atan2(dx * c - dz * s, -dx * s - dz * c) : undefined);
      shake(0.3);
      sfx.play('hurt');
      return;
    }
    // only the server knows if a hit counted, so the marker waits for it
    const { double, knife } = m.how ? { double: m.how === 'coin' } : aimed, heavy = double || knife;
    lastHit = { double, knife, how: m.how };
    hud.hit(double);
    hud.flow({ coin: 'ricochet', punch: 'punch', wave: 'slam' }[m.how] ?? 'hit');
    view.foeHit(ahead(), heavy || m.how === 'wave' ? 1.6 : 1);
    sfx.play(double ? 'head' : knife ? 'stab' : m.how === 'punch' ? 'punchHit' : 'hit');
    if (!f) return;
    const y = f.y + f.h * (double && !knife ? 0.88 : 0.65), dx = f.x - me.x, dy = y - me.y - 1.6, dz = f.z - me.z, far = Math.hypot(dx, dy, dz) || 1;
    view.fx.blood(f.x, y, f.z, dx / far, dy / far, dz / far, heavy ? 2 : 1);
    if (knife || m.how === 'punch') shake(0.2);
  },
  punch() { view.slash(false); sfx.play('punch', foeNow()); },
  parry(m) {
    const mine = m.id === myId, f = foeNow();
    if (mine) { me.stamina = M.STAMINA; hud.setHp(HP); hud.hit('parry'); hud.flow('parry'); }
    hud.message(mine ? 'PARRY' : 'PARRIED', 700);
    view.fx.parry(!mine && f ? [f.x, f.y + f.h * 0.7, f.z] : null);
    shake(0.5);
    sfx.play('parry');
    frozen = performance.now();
  },
  wave(m) { view.fx.wave(m.at, WAVE.range); sfx.play('wave'); },
  push(m) { shove(me, m.v); shake(0.5); },
  coin(m) { coins.push({ ...m, mine: false, born: performance.now(), life: coinLife(m) }); sfx.play('coin'); },
  nocoin() { // our count ran ahead of the server's
    purse = { n: 0, at: performance.now() };
    coins = coins.filter((c) => c.i !== nextCoin - 1 || !c.mine);
  },
  die(m) {
    if (m.id === myId) {
      dead = true;
      hud.message('YOU DIED', 1400);
      sfx.play('die');
      hud.flowLost();
      hud.feed(false);
    } else {
      const f = foeNow();
      if (f) view.fx.death(f.x, f.y + 1, f.z);
      const [dx, , dz] = ahead();
      view.foeDie([dx * 7, 2.5, dz * 7]);
      const { double, knife, how } = lastHit;
      hud.hit('kill');
      hud.flow('kill');
      if (!me.ground) hud.flow('airborne');
      if (double && how !== 'coin') hud.flow(knife ? 'backstab' : 'headshot');
      hud.feed(true, { coin: 'ricochet', punch: 'fist', wave: 'slam' }[how] ?? (knife ? 'karambit' : double ? 'headshot' : WEAPONS[weapon].name.toLowerCase()));
      foeDead = true;
      hud.message('KILL', 800);
      sfx.play('kill');
    }
  },
  win(m) {
    over = true;
    hud.message(m.id === myId ? 'YOU WIN' : 'YOU LOSE', 3800);
    if (m.id === myId) sfx.play('win');
  },
};
let practice = hosted;
function setPractice(on) {
  if (practice === on) return;
  practice = on;
  $('practice').textContent = on ? 'Back to online' : 'Practice against a bot';
  const old = ws;
  myId = null;
  foe.reset();
  connect();
  old.close();
}
function connect() {
  const mine = ws = practice ? practiceLink({ level: () => $('level').value, active: playing, map: Number($('map').value) }) : direct ? peerLink({ room }) : new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/?room=${room}`);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); on[m.t]?.(m); };
  ws.onclose = (e) => {
    if (mine !== ws) return; // we moved on to another one
    foeHere = false;
    foe.reset();
    // full right after a drop means our own old connection is still being cleared: keep trying
    if (e.code === 4001 && myId === null) return hud.status('This room is full. Remove ?room=... from the address for a new one.');
    if (myId === null) hud.status(e.code === 4002 ? 'Found the room, but your networks will not connect directly. Trying again...' : 'Connecting...');
    else { hud.status('Connection lost. Reconnecting...'); hud.message('CONNECTION LOST', 0); }
    setTimeout(connect, 1500);
  };
}
connect();

// the opponent as drawn in this frame
const ahead = () => [-Math.sin(yaw), 0, -Math.cos(yaw)]; // where we look, flat
const foeNow = () => (foeHere && !foeDead ? foe.pose : null);

// ---------- shooting ----------
let lastHit = {}; // how the opponent was last hurt, for the flow meter
let aimed = { double: false, knife: false }; // the last shot that was on target
// Returns false while the weapon is not ready. frame: ms since the last one
function fire(now, eye, frame, weapon) {
  if (now < ready[weapon]) return false;
  ready[weapon] = rearm(ready[weapon], now, WEAPONS[weapon].cd, frame);
  const foe = foeNow();
  const cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
  if (WEAPONS[weapon].range) {
    const hits = slash(eye, [-sy * cp, sp, -cy * cp], yaw, foe);
    view.slash(true, hits === 2);
    sfx.play('slash');
    if (hits) aimed = { double: hits === 2, knife: true };
    send({ t: 'shoot', w: weapon, hits, ends: [] });
    return true;
  }
  const bounce = !weapon && ricochet(eye, [-sy * cp, sp, -cy * cp],
    coins.filter((c) => c.mine && now - c.born > COIN.arm * 1000).map((c) => ({ i: c.i, at: coinNow(c, now) })), foe);
  if (bounce) {
    const { used, path, hit } = bounce, ends = path.map((v) => v.map((n) => +n.toFixed(2)));
    coins = coins.filter((c) => !c.mine || !used.includes(c.i));
    view.shot(null, [ends[0]], true);
    view.fx.beams(ends);
    shake(0.2);
    sfx.play('shot0');
    sfx.play('ricochet');
    send({ t: 'shoot', w: 0, hits: hit ? 1 : 0, ends, coins: used });
    return true;
  }
  const ends = [];
  let hits = 0, head = false;
  for (let i = 0; i < (weapon ? WEAPONS[1].maxHits : 1); i++) {
    const a = Math.random() * Math.PI * 2;
    const r = weapon ? Math.sqrt(Math.random()) * 0.07 : 0;
    const u = Math.cos(a) * r, v = Math.sin(a) * r; // right and up offsets
    let d = [-sy * cp + cy * u + sy * sp * v, sp + cp * v, -cy * cp - sy * u + cy * sp * v];
    const n = Math.hypot(...d);
    d = d.map((c) => c / n);
    const res = shootRay(eye, d, foe);
    ends.push(eye.map((c, j) => +(c + d[j] * res.dist).toFixed(2)));
    if (res.hit) hits += !weapon && res.head ? 2 : 1;
    if (!weapon && res.head) head = true;
  }
  view.shot(null, ends, true);
  const [x, y, z] = ends[0];
  sfx.play('impact', { x, y, z, delay: 0.02 });
  shake(weapon ? 0.25 : 0.1);
  sfx.play('shot' + weapon);
  if (hits) aimed = { double: head, knife: false };
  send({ t: 'shoot', w: weapon, hits, ends });
  return true;
}

const coinNow = (c, now) => coinAt(c, Math.max(0, now - c.born) / 1000);
function toss(now, eye) {
  if (weapon || !takeCoin(purse, now)) return;
  const n = (v) => +v.toFixed(3), cp = Math.cos(pitch);
  const d = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
  const c = {
    i: nextCoin++,
    p: eye.map((e, j) => n(e + d[j] * 0.4)),
    v: [me.vx, me.vy + COIN.up, me.vz].map((e, j) => n(e + d[j] * COIN.speed)),
  };
  coins.push({ ...c, mine: true, born: now, life: coinLife(c) });
  view.toss();
  sfx.play('coin');
  act({ t: 'coin', ...c });
}
function punch(now, eye, frame) {
  if (now < punchReady) return false;
  punchReady = rearm(punchReady, now, PUNCH.cd, frame);
  const cp = Math.cos(pitch);
  const hit = slash(eye, [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp], yaw, foeNow(), PUNCH.range) > 0;
  view.fx.punch();
  shake(0.1);
  sfx.play('punch');
  act({ t: 'punch', hit });
  return true;
}

// ---------- loop ----------
let last = performance.now(), acc = 0, sentAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  acc += dt;
  if (loose) yaw -= edge * 3 * dt;
  foe.update(now);
  const held = [...keys]; // in press order: of two opposite keys the newest wins
  const axis = (a, b) => Math.sign(held.indexOf(a) - held.indexOf(b));
  const f = axis('KeyW', 'KeyS'), r = axis('KeyD', 'KeyA');
  while (acc >= DT) {
    acc -= DT;
    prev = { ...me };
    if (dead) { camera.step(me, [], { strafe: 0, yaw, fall: 0, climbed: 0 }, DT); continue; }
    const fall = -me.vy;
    const events = step(me, { f, r, yaw, ...pressed, jump: pressed.jump || (keys.has('Space') && me.ground), slideHeld: keys.has('KeyC') }, DT);
    pressed = { jump: false, dash: false, slide: false };
    camera.step(me, events, { strafe: r, yaw, fall, climbed: me.y - prev.y }, DT);
    for (const e of events) {
      sfx.play(e, e === 'land' ? { gain: Math.min(1.6, 0.4 + fall / 30) } : undefined);
      if (e === 'dash') view.fx.dash(me.x, me.y + me.h - 0.2, me.z, me.dirX, 0, me.dirZ);
      if (e === 'land') view.fx.land(me.x, me.y, me.z, fall);
      if (e === 'jump' || e === 'wallJump') view.fx.land(me.x, prev.y, me.z, 9);
      if (e === 'step') prev.y = me.y; // the camera glides up the ledge
      if (e === 'slamLand') {
        shake(0.6);
        const drop = me.slamFrom - me.y;
        if (drop >= WAVE.fall) { view.fx.wave([me.x, me.y, me.z], WAVE.range); act({ t: 'slam', fall: +drop.toFixed(2) }); }
      }
    }
  }

  // draw between the last two steps, so motion is even at any refresh rate
  const k = acc / DT;
  const mix = (key) => prev[key] + (me[key] - prev[key]) * k;
  const head = camera.view(k), { roll } = head;
  const eye = [mix('x') + head.x, mix('y') + head.y, mix('z') + head.z];
  if (playing() && !dead && !over) {
    const frame = dt * 1000, fresh = (p) => p && now - p.at < PRESS;
    if (punching && (!punching.seen || fresh(punching)) && !punch(now, eye, frame)) punching.seen = true;
    else punching = null;
    if (tossing) toss(now, eye);
    // a click belongs to the weapon it was made with: after a switch it only counts if it could fire at once
    if (clicked && (!clicked.seen || (fresh(clicked) && clicked.w === weapon)) && !fire(now, eye, frame, clicked.w)) clicked.seen = true;
    else {
      const done = clicked;
      clicked = null;
      if (firing && !done) fire(now, eye, frame, weapon);
    }
  } else clicked = punching = null;
  tossing = false;
  coins = coins.filter((c) => now - c.born < c.life * 1000);
  view.fx.coins(coins.map((c) => coinNow(c, now)));

  const speed = Math.hypot(me.vx, me.vz);
  hud.setStamina(me.stamina);
  hud.setSpeed(speed);
  hud.setCoins(refill(purse, now));
  view.fx.wind(eye[0], eye[1], eye[2], me.vx, me.vy, me.vz, dt);
  if (me.sliding) view.fx.slide(mix('x'), mix('y'), mix('z'), me.vx, me.vz, dt, !me.ground);
  const cam = { x: eye[0], y: eye[1], z: eye[2], yaw, pitch, roll, speed, weapon, ground: me.ground, slide: me.sliding, dash: me.dash > 0, vx: me.vx, vy: me.vy, vz: me.vz }, them = foeNow();
  sfx.update(cam, dt);
  sfx.foe(them, dt);
  // a parry shows one bright frame, then holds it for a moment. Only the picture stops: the game runs on
  if (now - frozen < 17 || now - frozen > 97) view.render(cam, them, dt);

  if (now - sentAt > 1000 / 60 - 2 && !dead) {
    sentAt = Math.max(sentAt + 1000 / 60, now - 1000 / 60); // 60 a second on average at any refresh rate
    sendState();
  }
}
hud.setHp(HP);
hud.setWeapon(0);
hud.setScore(0, 0);
hud.menu(true, 'Play');
requestAnimationFrame(frame);
