import {
  WEAPONS, LOADOUT, OPEN, validLoadout, scatter, PUNCH, WAVE, COIN, SPAWNS, MAPS, spawnsOf, HP, M, setMap, setMoves, setPace, newPlayer, step, shove, shootRay, slash,
  coinAt, coinLife, refill, takeCoin, ricochet, rearm,
} from './shared.js';
import { createCamera } from './camera.js';
import { createSnapshots } from './snapshots.js';
import { createView } from './view.js';
import { hud } from './hud.js';
import { sfx } from './sfx.js';
import { practiceLink } from './bot.js';
import { cleanName } from './rules.js';
import { createOkGame } from './okgame.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
// The flag is only left behind when the computer or the browser went down in the middle of a game.
if (localStorage.getItem('playing')) {
  localStorage.removeItem('playing');
  localStorage.setItem('quality', 'low');
  $('rescued').hidden = false;
}
window.addEventListener('pagehide', () => localStorage.removeItem('playing'));
const view = createView(canvas);
// the graphics driver gave up: say so instead of showing a dead picture
canvas.addEventListener('webglcontextlost', () => {
  localStorage.setItem('quality', 'low');
  document.exitPointerLock();
  hud.status('The graphics card stopped. Reload the page: graphics are now set to Low.');
});
const DT = 1 / 120;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const camera = createCamera(() => calm.matches);
const shake = (amount) => { if (!calm.matches) view.shake(amount); };

// ---------- room ----------
const url = new URL(location.href);
let room = url.searchParams.get('room');
if (!/^[a-z0-9]{1,12}$/.test(room ?? '')) {
  room = Math.random().toString(36).slice(2, 8);
  url.searchParams.set('room', room);
  history.replaceState(null, '', url);
}
// The link opens the mode it was copied in
function linkFor() {
  for (const [key, value] of [['mode', mode === 'practice' || mode === 'room' ? null : mode], ['hits', mode === 'anyone' ? $('hits').value : null]]) {
    if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
  }
  history.replaceState(null, '', url);
  $('link').value = url.href;
}
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(url.href); hud.status('Link copied'); }
  // the clipboard needs https or localhost, so select the text for a manual copy
  catch { $('link').select(); hud.status('Press Ctrl+C to copy'); }
};

// ---------- settings ----------
function setting(id, apply) {
  const el = $(id);
  el.value = localStorage.getItem(id) ?? el.value;
  apply(Number(el.value));
  el.oninput = () => { localStorage.setItem(id, el.value); apply(Number(el.value)); };
}
let sens = 1, scopeSens = 1;
$('level').value = localStorage.getItem('level') ?? 'normal';
$('level').onchange = () => localStorage.setItem('level', $('level').value);
setting('sens', (v) => { sens = v; });
setting('scopesens', (v) => { scopeSens = v; });
let ok = null; // the overkill mode, made further down
setting('fov', (v) => view.setFov(v));
setting('vol', (v) => sfx.volume(v));
hud.quality((q) => { view.setQuality?.(q); view.fx.quality(q === 'low'); ok?.quality(q === 'low'); });
hud.onRank(() => sfx.play('rank'));
const heard = { x: 0, y: 0, z: 0 };
view.fx.onBounce((name, x, y, z) => { heard.x = x; heard.y = y; heard.z = z; sfx.play(name, heard); });

// what the opponent's hands are heard doing after a shot, or after the last one in the gun: [sound, delay in seconds]
const HANDLING = { 1: [['rack', 0.25]], 5: [['breakOpen', 0.3], ['shellsIn', 1.08], ['snapShut', 1.4]], 7: [['boltBack', 0.48], ['boltForward', 0.68]], 10: [['boltBack', 0.32], ['boltForward', 0.45]] };

// ---------- state ----------
let me = newPlayer(SPAWNS[0]);
let prev = { ...me };
let yaw = 0, pitch = 0, loadout = LOADOUT, weapon = 0, lastSlot = 1, fired = 0, dead = false, over = false;
let myId = null, players = 0, mapId = 0;
// The opponents by id: { id, snaps: their recent states, body: their picture, dead, hook: where theirs holds, pose: as drawn now, or null }
const foes = new Map();
let near = null; // the nearest one alive: whose steps are heard and who throws a shadow
const ready = WEAPONS.map(() => 0);
let punchReady = 0, frozen = -1000; // frozen: when a parry stopped the picture
let hooked = null; // the opponent my hook is on
let coinsOn = true, coins = [], purse = { n: COIN.max, at: 0 }, nextCoin = 0; // coins in the air: { id: who threw it, i, born, life, p, v }
const keys = new Set();
let pressed = { jump: false, dash: false, slide: false, hook: false };
let firing = false, tossing = false, aiming = false;
// ads: how far the scope is up, 0 to 1. The bolt is worked at the hip, then the eye goes back by itself
let ads = 0, lens = WEAPONS[7], raisedAt = 0, snipedAt = -9999, trailX = 0, trailY = 0, lookX = 0, lookY = 0;
const LOWER = 0.16, SHARP = 0.85; // seconds, and the share from which the rifle is exact: that is the quickscope
const eased = (k) => k * k * (3 - 2 * k);
const zoomNow = () => lens.zoom ** eased(ads); // grows by the same share every moment, which looks even
// The last press of fire and punch: { at, w, seen }. It is kept for a moment, so one shorter than a frame
// or just before the cooldown ends still counts.
let clicked = null, punching = null;
const PRESS = 150;
const press = () => ({ at: performance.now(), w: weapon, seen: false });
const playing = () => document.pointerLockElement === canvas;

// ---------- input ----------
const release = () => { keys.clear(); firing = tossing = aiming = false; clicked = punching = null; pressed = { jump: false, dash: false, slide: false, hook: false }; };
// Browsers refuse for about a second after Esc, so keep asking for a moment.
async function lock() {
  sfx.unlock();
  let raw = true; // raw mouse input is not available everywhere
  for (let i = 0; i < 12 && !playing(); i++) {
    try { await canvas.requestPointerLock(raw ? { unadjustedMovement: true } : undefined); }
    catch (e) {
      if (e.name === 'NotSupportedError') { raw = false; continue; }
      hud.status('Waiting for the mouse...');
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!playing()) hud.status('Your browser did not hand over the mouse. Click Play again.');
  else showStatus();
}
$('play').onclick = lock;
document.addEventListener('pointerlockchange', () => {
  release();
  hud.menu(!playing(), mode === 'overkill' && !ok.running ? 'Play' : 'Resume');
  if (playing()) {
    localStorage.setItem('playing', '1');
    if (!started) carry();
    started = true;
    send({ t: 'ready', on: true });
  } else { localStorage.removeItem('playing'); if (mode === 'overkill') send({ t: 'ready', on: false }); }
});
window.addEventListener('blur', release);

const ACTIONS = { Space: 'jump', ShiftLeft: 'dash', ShiftRight: 'dash', KeyC: 'slide', KeyE: 'hook' };
document.addEventListener('keydown', (e) => {
  if (!playing()) return;
  e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  const digit = /^Digit[123]$/.test(e.code) && e.code[5] - 1;
  if (ACTIONS[e.code]) pressed[ACTIONS[e.code]] = true;
  if (mode === 'overkill') {
    if (e.code === 'KeyF') ok.shield();
    if (e.code === 'KeyR') ok.reload();
    if (digit !== false && ok.picking) ok.ui.key(digit);
    return;
  }
  if (e.code === 'KeyF') punching = press();
  if (digit !== false) pick(digit);
  if (e.code === 'KeyQ') pick(lastSlot);
  if (e.code === 'KeyR') view.inspect();
});
document.addEventListener('keyup', (e) => keys.delete(e.code));
document.addEventListener('mousemove', (e) => {
  if (!playing()) return;
  if (ok.picking) return ok.ui.move(e.movementX, e.movementY);
  const k = eased(ads), turn = 0.002 * sens / zoomNow() * (1 + (scopeSens - 1) * k); // as fast on the screen as without the scope
  yaw -= e.movementX * turn;
  pitch = Math.max(-1.55, Math.min(1.55, pitch - e.movementY * turn));
});
document.addEventListener('mousedown', (e) => {
  if (!playing()) return;
  if (ok.picking) { if (e.button === 0) ok.ui.click(); return; }
  if (mode === 'overkill' && e.button === 2) return ok.shield();
  if (e.button === 0) { firing = true; clicked = press(); }
  if (e.button === 2) tossing = aiming = true;
});
document.addEventListener('contextmenu', (e) => { if (playing()) e.preventDefault(); });
document.addEventListener('mouseup', (e) => { if (e.button === 0) firing = false; if (e.button === 2) aiming = false; });
document.addEventListener('wheel', (e) => { if (playing() && e.deltaY && mode !== 'overkill') pick((loadout.indexOf(weapon) + (e.deltaY > 0 ? 1 : 2)) % 3); }, { passive: true });
function pick(slot) {
  if (loadout[slot] === weapon) return;
  sfx.play('swap');
  lastSlot = loadout.indexOf(weapon);
  weapon = loadout[slot];
  hud.setWeapon(weapon);
}

// ---------- weapons to carry: chosen in the menu, taken along at the next spawn ----------
const slots = [0, 1, 2].map((i) => $(`slot${i}`));
slots.forEach((el, slot) => WEAPONS.forEach((w, i) => { if (!w.scope && !w.range === slot < 2) el.add(new Option(w.name.replace(/\B\w+/g, (s) => s.toLowerCase()), i)); }));
let chosen = LOADOUT;
try { const saved = JSON.parse(localStorage.getItem('loadout')); if (validLoadout(saved)) chosen = saved; } catch { /* keep the default */ }
slots.forEach((el, slot) => {
  el.value = chosen[slot];
  el.onchange = () => {
    const next = slots.map((s) => Number(s.value));
    if (next[0] === next[1]) next[1 - slot] = chosen[slot]; // picked the other slot's gun: they trade places
    chosen = next;
    slots.forEach((s, i) => { s.value = chosen[i]; });
    localStorage.setItem('loadout', JSON.stringify(chosen));
    sendLoadout();
  };
});
// the rifle for the sniping mode
OPEN.snipe.rifles.forEach((i) => $('rifle').add(new Option(WEAPONS[i].name.replace(/\B\w+/g, (s) => s.toLowerCase()), i)));
$('rifle').value = localStorage.getItem('rifle') ?? 7;
if (!$('rifle').value) $('rifle').value = 7;
$('rifle').onchange = () => { localStorage.setItem('rifle', $('rifle').value); slotNote(); sendLoadout(); };
const sendLoadout = () => send({ t: 'loadout', w: chosen, rifle: Number($('rifle').value) });
const openGuns = () => (mode === 'snipe' ? [Number($('rifle').value), OPEN.snipe.guns[1]] : OPEN[code()].guns);
function carry() {
  const slot = loadout.indexOf(weapon);
  loadout = mode === 'overkill' ? [4, 4, 4] : isOpen() ? [...openGuns(), chosen[2]] : chosen;
  if (loadout[slot] === weapon) return;
  weapon = loadout[slot];
  hud.setWeapon(weapon);
}
function slotNote(theirs) {
  $('slotnote').textContent = isOpen() ? `You carry ${openGuns().map((i) => WEAPONS[i].name.toLowerCase()).join(' and ')}. Once you play, a change counts from your next spawn.`
    : theirs ? `Your opponent: ${theirs.map((i) => WEAPONS[i].name.toLowerCase()).join(', ')}.` : 'Once you play, a change counts from your next spawn.';
}

// ---------- network ----------
let myName = '', names = {}, friends = 0, lastScore = null; // names: by id. friends: how many of the others came with the same link
let ws, drawing = false, started = false, // started: pressed Play since joining
   mode = 'room'; // 'room': by link, 'anyone' and 'snipe': a free-for-all with whoever is there, 'practice': the bot, 'overkill': teams and cards, see okgame.js
const isOpen = () => mode === 'anyone' || mode === 'snipe';
const code = () => (mode === 'anyone' ? $('hits').value : mode === 'snipe' ? 'snipe' : room);
$('hits').value = (url.searchParams.get('hits') ?? localStorage.getItem('hits')) === 'one' ? 'one' : 'any';
$('hits').onchange = () => { localStorage.setItem('hits', $('hits').value); setMode(mode); };
const send = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));
MAPS.forEach((m, i) => m.open || $('map').add(new Option(m.name, i)));
$('coin').value = localStorage.getItem('coin') ?? 'on';
$('coin').onchange = () => { localStorage.setItem('coin', $('coin').value); send({ t: 'coins', on: $('coin').value === 'on' }); };
function setLocked(on) {
  $('map').disabled = $('coin').disabled = on;
  $('mapnote').textContent = on ? 'Map and coin are locked until somebody has won this match.' : 'Choose map and coin now: they are locked once you have both pressed Play.';
}
$('map').onchange = () => send({ t: 'map', i: Number($('map').value) });
// c: the moment this state belongs to, so the other side can replay it evenly
function sendState() {
  const n = (v) => +v.toFixed(3);
  send({ t: 's', s: [n(me.x), n(me.y), n(me.z), n(yaw), n(pitch), me.h, me.dash > 0 ? 1 : 0, me.sliding ? 1 : 0, weapon], ...(me.hook && { g: me.hook.map(n) }), c: +(last - acc * 1000).toFixed(1) });
}
// for moves the server checks against where we are right now
const act = (m) => { sendState(); send(m); };
const showStatus = () => hud.status(mode === 'overkill' && myId !== null && !drawing ? ok.statusText() : mode === 'practice' ? 'Practice match against the bot' : myId === null ? 'Connecting...' : drawing ? 'Connected. Loading the map...'
  : isOpen() ? (players > 1 ? `${players} of 5 players are in` : 'Only you are in. Send the link to your friends, or warm up until someone joins.')
    : players > 1 ? `${rival()} is in. Press Play.` : '1 of 2 players is in. Send the link to your opponent.');

// ---------- opponents ----------
const COLOURS = [0xff4a3d, 0x3da2ff, 0xffd02e, 0x3fe070, 0xd66bff]; // by id, in the free-for-all
const colour = (id) => (mode === 'overkill' ? ok.colour(id) : isOpen() ? COLOURS[id] : undefined);
const nameOf = (id) => (id === myId ? 'You' : mode === 'practice' ? 'Bot' : names[id] ?? 'Somebody');
const rival = () => { const id = Object.keys(names).find((i) => Number(i) !== myId); return id === undefined ? 'Foe' : nameOf(Number(id)); };
const who = (id) => ({ name: nameOf(id), colour: colour(id) ?? (id === myId ? 0xff9c38 : 0xff3d2a) });
function foeOf(id) {
  if (!foes.has(id)) foes.set(id, { id, snaps: createSnapshots(), body: view.enter(colour(id)), dead: false, hook: null, pose: null });
  return foes.get(id);
}
function drop(id) {
  const f = foes.get(id);
  if (!f) return;
  view.leave(f.body);
  foes.delete(id);
  coins = coins.filter((c) => c.id !== id);
  if (near === f) near = null;
  if (hooked === f) hooked = null;
}
const dropAll = () => [...foes.keys()].forEach(drop);
const far = (p) => Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z);
// once per frame: where everybody is now. The nearest one only changes when another is clearly nearer
function updateFoes(now) {
  let best = null;
  for (const f of foes.values()) {
    f.snaps.update(now);
    f.pose = f.body.pose = f.dead ? null : f.snaps.pose;
    if (f.pose && (!best || far(f.pose) < far(best.pose))) best = f;
  }
  if (!near?.pose || !best || far(best.pose) < far(near.pose) - 1.5) near = best;
}
const upright = () => [...foes.values()].filter((f) => f.pose);
// from one place to another, flat, with length 1
const flat = (a, b) => { const x = b.x - a.x, z = b.z - a.z, n = Math.hypot(x, z) || 1; return [x / n, 0, z / n]; };

// ---------- overkill: what that mode may use from here ----------
ok = createOkGame({
  view, sfx, hud, send, name: (id) => nameOf(id), act: (m) => act(m), foes, foeOf, playing, shake,
  id: () => myId, me: () => me, dead: () => dead, aim: () => ({ yaw, pitch }), status: () => showStatus(),
  // who can be hit, by id, where they are drawn
  targets: () => upright().map((f) => ({ id: f.id, x: f.pose.x, y: f.pose.y, z: f.pose.z, h: f.pose.h })),
  recolour(id, c) { const f = foes.get(id); if (f.body.colour === c) return; view.leave(f.body); f.body = view.enter(c); },
  spawn: (m) => on.spawn(m),
  push(v, still) { shove(me, v); if (!still) shake(0.3); },
  place(x, y, z) { Object.assign(me, { x, y, z, vy: Math.max(0, me.vy) }); prev = { ...me }; },
  hurt(by, amount) {
    const at = foes.get(by)?.pose, c = Math.cos(yaw), s = Math.sin(yaw), dx = at ? at.x - me.x : 0, dz = at ? at.z - me.z : 0;
    hud.hurt(at ? Math.atan2(dx * c - dz * s, -dx * s - dz * c) : undefined);
    shake(amount);
    if (amount > 0.1) sfx.play('hurt');
  },
  fall(id, by) {
    if (id === myId) { dead = true; sfx.play('die'); hud.flowLost(); return; }
    const f = foes.get(id), from = by === myId ? me : foes.get(by)?.pose;
    if (!f || f.dead) return;
    if (f.pose) {
      const { x, y, z } = f.pose, [dx, , dz] = from ? flat(from, f.pose) : [0, 0, 0];
      view.fx.death(x, y + 1, z);
      f.body.die([dx * 7, 2.5, dz * 7]);
      if (by !== myId) sfx.play('die', { x, y, z });
    }
    f.dead = true; f.pose = null;
  },
});
ok.quality($('quality').value === 'low');

// ---------- messages ----------
const on = {
  hello(m) {
    myId = m.id;
    setLocked(false);
    if (playing()) send({ t: 'ready', on: true });
    if (m.kept) foes.forEach((f) => f.snaps.reset()); // another line has another delay
    else { dropAll(); lastScore = null; started = playing(); }
    sendLoadout();
  },
  loadout(m) { if (!isOpen()) slotNote(m.w); },
  map(m) {
    mapId = m.i;
    setMap(m.i);
    drawing = true;
    view.setMap(MAPS[m.i]).then(() => { if (mapId === m.i) { drawing = false; showStatus(); } });
    if (!isOpen()) $('map').value = m.i;
  },
  lock(m) { setLocked(m.on); },
  coins(m) {
    coinsOn = m.on;
    hud.coins(m.on);
    if (!isOpen()) $('coin').value = m.on ? 'on' : 'off';
  },
  players(m) {
    players = m.n;
    friends = m.friends ?? 0;
    names = m.names ?? {};
    hud.setFoe(rival());
    if (lastScore) on.score(lastScore);
    if (players < 2) { slotNote(); if (!isOpen()) send({ t: 'coins', on: $('coin').value === 'on' }); } // the first one in decides
    showStatus();
  },
  gone(m) { drop(m.id); if (lastScore) delete lastScore.s[m.id]; },
  score(m) {
    lastScore = m;
    const ids = Object.keys(m.s).map(Number);
    ids.forEach((id) => id !== myId && foeOf(id));
    hud.setScore(m.s[myId] ?? 0, m.s[ids.find((id) => id !== myId)] ?? 0);
    hud.setBoard(isOpen() && ids.map((id) => ({ ...who(id), score: m.s[id], mine: id === myId })).sort((a, b) => b.score - a.score));
  },
  spawn(m) {
    if (m.id !== myId) { const f = foeOf(m.id); f.dead = false; f.hook = null; f.snaps.clear(); return; }
    purse = { n: COIN.max, at: 0 };
    coins = coins.filter((c) => c.id !== myId);
    const s = spawnsOf(mapId)[m.at];
    me = newPlayer(s);
    prev = { ...me };
    carry();
    yaw = s.yaw; pitch = 0; dead = false; over = false;
    pressed = { jump: false, dash: false, slide: false, hook: false }; // drop taps made while dead
    sendState(); // a hidden tab draws no frames, but must still appear in the arena
    hud.setHp(HP);
    if (mode !== 'overkill') hud.message(players > 1 ? 'FIGHT' : 'WARM UP', 900);
  },
  s(m) {
    const [x, y, z, sy, sp, h, dash, slide, w] = m.s;
    const f = foeOf(m.id);
    f.snaps.push({ x, y, z, yaw: sy, pitch: sp, h, dash, slide, weapon: w }, m.c, performance.now());
    f.hook = m.g ?? null;
  },
  shot(m) {
    const { body, pose: f } = foeOf(m.id);
    if (WEAPONS[m.w].range) { body.slash(); if (f) sfx.play('slash', f); return; }
    if (m.coins) {
      const [x, y, z] = m.ends[0] ?? [];
      coins = coins.filter((c) => c.id !== m.id || !m.coins.includes(c.i));
      view.fx.beams(m.ends);
      m.ends.length = Math.min(1, m.ends.length);
      sfx.play('ricochet', { x, y, z });
    }
    if (!f) return;
    view.shot([f.x, f.y + f.h * 0.75, f.z], m.ends, body, m.w, m.empty);
    sfx.play('shot' + m.w, f);
    if (m.empty || !WEAPONS[m.w].reload) for (const [name, delay] of HANDLING[m.w] ?? []) sfx.play(name, { x: f.x, y: f.y, z: f.z, delay });
  },
  hit(m) {
    if (myId in m.hp) hud.setHp(m.hp[myId]);
    const by = foes.get(m.by)?.pose;
    if (m.on === myId) {
      // clockwise from straight ahead to the opponent
      const c = Math.cos(yaw), s = Math.sin(yaw), dx = by ? by.x - me.x : 0, dz = by ? by.z - me.z : 0;
      hud.hurt(by ? Math.atan2(dx * c - dz * s, -dx * s - dz * c) : undefined);
      shake(0.3);
      sfx.play('hurt');
      return;
    }
    const { body, pose: f } = foeOf(m.on);
    if (m.by !== myId) { // between two others
      if (!f || !by) return;
      const [dx, , dz] = flat(by, f);
      body.hit(dx, dz);
      view.fx.blood(f.x, f.y + f.h * 0.65, f.z, dx, 0, dz);
      sfx.play('hit', { x: f.x, y: f.y + 1, z: f.z, gain: 0.7 });
      return;
    }
    // only the server knows if a hit counted, so the marker waits for it
    const { double, knife, w, trick } = m.how ? { double: m.how === 'coin' } : aimed, heavy = double || knife;
    lastHit = { double, knife, w, trick, how: m.how };
    hud.hit(double);
    hud.flow({ coin: 'ricochet', punch: 'punch', wave: 'slam' }[m.how] ?? 'hit');
    body.hit(ahead()[0], ahead()[2], heavy || m.how === 'wave' ? 1.6 : 1);
    sfx.play(double ? 'head' : knife ? 'stab' : m.how === 'punch' ? 'punchHit' : 'hit');
    if (!f) return;
    const y = f.y + f.h * (double && !knife ? 0.88 : 0.65), dx = f.x - me.x, dy = y - me.y - 1.6, dz = f.z - me.z, far = Math.hypot(dx, dy, dz) || 1;
    view.fx.blood(f.x, y, f.z, dx / far, dy / far, dz / far, heavy ? 2 : 1);
    if (knife || m.how === 'punch') shake(0.2);
  },
  punch(m) { const f = foeOf(m.id); f.body.slash(); if (f.pose) sfx.play('punch', f.pose); },
  parry(m) {
    const mine = m.id === myId, f = foes.get(m.id)?.pose, ours = mine || m.by === myId;
    if (mine) { me.stamina = M.STAMINA; hud.setHp(HP); hud.hit('parry'); hud.flow('parry'); }
    view.fx.parry(f && [f.x, f.y + f.h * 0.7, f.z], ours);
    if (!ours) { if (f) sfx.play('parry', f); return; }
    hud.message(mine ? 'PARRY' : 'PARRIED', 700);
    shake(0.5);
    sfx.play('parry');
    frozen = performance.now();
  },
  wave(m) { view.fx.wave(m.at, WAVE.range); const [x, y, z] = m.at; sfx.play('wave', { x, y, z }); },
  push(m) { shove(me, m.v); shake(0.5); },
  coin(m) { coins.push({ ...m, born: performance.now(), life: coinLife(m) }); const [x, y, z] = m.p; sfx.play('coin', { x, y, z }); },
  nocoin() { // our count ran ahead of the server's
    purse = { n: 0, at: performance.now() };
    coins = coins.filter((c) => c.i !== nextCoin - 1 || c.id !== myId);
  },
  die(m) {
    const f = foes.get(m.id), by = foes.get(m.by), { double, knife, w = weapon, trick, how } = m.by === myId ? lastHit : {};
    const gun = { coin: 'ricochet', punch: 'fist', wave: 'slam' }[how] ?? ({ quickscope: 'quickscope', noscope: 'no scope' }[trick] ?? (double && !knife ? 'headshot' : WEAPONS[w].name.toLowerCase()));
    hud.feed(who(m.by), who(m.id), m.by === myId && gun);
    if (!f) {
      dead = true;
      hud.message('YOU DIED', 1400);
      sfx.play('die');
      hud.flowLost();
      return;
    }
    if (f.pose) {
      const { x, y, z } = f.pose, [dx, , dz] = by?.pose ? flat(by.pose, f.pose) : ahead();
      view.fx.death(x, y + 1, z);
      f.body.die([dx * 7, 2.5, dz * 7]);
      if (m.by !== myId) sfx.play('die', { x, y, z });
    }
    f.dead = true;
    f.pose = null;
    if (m.by !== myId) return;
    hud.hit('kill');
    hud.flow('kill');
    if (!me.ground) hud.flow('airborne');
    if (double && how !== 'coin') hud.flow(knife ? 'backstab' : 'headshot');
    if (trick) hud.flow(trick);
    hud.message('KILL', 800);
    sfx.play('kill');
  },
  win(m) {
    const mine = m.id === myId;
    over = true;
    hud.message(mine ? 'YOU WIN' : isOpen() ? `${who(m.id).name} WINS`.toUpperCase() : 'YOU LOSE', 3800);
    if (mine) sfx.play('win');
  },
};
function setMode(next) {
  mode = next;
  setMoves(mode === 'snipe');
  linkFor();
  ok.show(mode === 'overkill');
  for (const el of document.querySelectorAll('[data-for]')) el.hidden = !el.dataset.for.split(' ').includes(mode);
  leave();
  slotNote();
  if (myName) changing = setTimeout(connect, 250); // the arrow keys may pass over a mode
}
document.querySelectorAll('[name=mode]').forEach((el) => { el.onchange = () => setMode(el.value); });
const key = Math.random().toString(36).slice(2); // takes our seat back after a cut in the line
let changing = 0;
function leave() {
  clearTimeout(changing);
  const old = ws;
  ws = null;
  old?.close();
  myId = null;
  players = friends = lost = 0;
  names = {};
  lastScore = null;
  dropAll();
  showStatus();
}
// On Vercel several copies of the server may run, and a new line can reach any of them. So each line first hears who is there
// ("peek") and takes a seat only where it should. spare: a second line beside the one in use.
let home = null, // the copy of the server our seat is on
  since = 0, // when this line began
  lost = 0; // when a line with others on it was cut, to find back to them
const MINUTE = 60000;
function better(m) {
  if (m.kept) return performance.now() - since > 2 * MINUTE; // our own seat, with a fresh line: Vercel ends each after 5 minutes
  if (m.full) return false;
  // The smaller group goes to the bigger one. Of two alike those in the menu go to those who play, or else one fixed side moves, so that they never swap places
  const go = (theirs, mine) => theirs > mine || (theirs === mine && (m.on === playing() ? m.srv < home || ((m.srv === home || looks > 8) && Math.random() < 0.3) : m.on));
  if (players < 2) return m.others > 0 && go(m.others, 1);
  if (mode === 'room' || (mode === 'overkill' && ok.running)) return false;
  if (m.friends || friends) return m.friends > 0 && go(m.friends, friends + 1);
  return !playing() && go(m.others, players); // two groups become one
}
function connect(spare = false) {
  const q = new URLSearchParams({ room: code(), key, with: room, name: myName, peek: 1, ...(mode === 'overkill' && { mode }) });
  const spot = () => `${mode} ${code()}`, asked = spot();
  const mine = mode === 'practice' ? practiceLink({ level: () => $('level').value, active: playing, map: Number($('map').value) })
    : new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws?${q}`);
  if (!spare) ws = mine;
  let early = [], srv = null;
  const patience = setTimeout(() => { if (early) mine.close(); }, 7000); // a line that stays silent: try another
  const hear = (m) => ((mode === 'overkill' && ok.on[m.t]) || on[m.t])?.(m);
  mine.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (early && asked !== spot()) { mine.close(); return; } // the mode was changed meanwhile
    if (!early) { if (mine === ws) hear(m); return; }
    if (m.t === 'peek') {
      srv = m.srv;
      const away = !spare && lost && !m.kept && srv !== home && performance.now() - lost < 8000; // our seat waits elsewhere
      if (away || (spare && !(ws && better(m)))) mine.close(); else mine.send('{"t":"sit"}');
      return;
    }
    early.push(m);
    if (m.t !== 'players') return;
    if (mine !== ws) {
      const old = ws;
      ws = mine;
      old?.close();
    }
    home = srv;
    lost = 0;
    early.forEach(hear);
    early = null;
    plan();
  };
  mine.onclose = (e) => {
    clearTimeout(patience);
    if (mine !== ws) return;
    ws = null;
    clearTimeout(changing);
    if (e.code === 4001) {
      hud.status('This room is full. Trying again...');
      changing = setTimeout(connect, 2500);
      return;
    }
    if (!lost && players > 1) { lost = performance.now(); hud.message('RECONNECTING', 1500); }
    hud.status('Connection lost. Reconnecting...');
    changing = setTimeout(connect, 200 + Math.random() * 300);
  };
}
// Look around now and then: for the friends while nobody is here, for a bigger group in the menu, and for a fresh line in time.
function plan() {
  clearTimeout(changing);
  if (mode === 'practice') return;
  since = performance.now();
  looks = 0;
  look(1500);
}
let looks = 0;
function look(wait) {
  clearTimeout(changing);
  changing = setTimeout(() => {
    if (ws && (players < 2 || performance.now() - since > 2 * MINUTE || (mode !== 'room' && !playing()))) connect(true);
    look(looks++ < 10 ? 1500 + Math.random() * 1000 : 5000 + Math.random() * 2000);
  }, wait);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ws && home && mode !== 'practice') look(0); }); // back from sending the link

// ---------- your name: asked before anything else, and kept ----------
function setName(v) {
  const name = cleanName(v);
  if (!name) return false;
  myName = name;
  localStorage.setItem('name', name);
  $('name').value = name;
  return true;
}
$('name').onchange = () => { if (setName($('name').value)) send({ t: 'name', v: myName }); else $('name').value = myName; };
$('welcome').onsubmit = (e) => {
  e.preventDefault();
  if (!setName($('first').value)) { $('first').value = ''; return $('first').focus(); }
  $('welcome').hidden = true;
  $('menu').inert = false;
  $('play').focus();
  connect();
};
if (!setName(localStorage.getItem('name'))) {
  $('welcome').hidden = false;
  $('menu').inert = true;
  $('first').focus();
}
// some browsers remember the choice when the page is loaded again
const first = ['anyone', 'snipe', 'overkill'].find((m) => m === url.searchParams.get('mode')) ?? 'room';
document.querySelector(`[name=mode][value=${first}]`).checked = true;
setMode(first);

const ahead = () => [-Math.sin(yaw), 0, -Math.cos(yaw)]; // where we look, flat

// ---------- shooting ----------
let lastHit = {}; // how I last hurt somebody, for the flow meter
let aimed = { double: false, knife: false }; // the last shot that was on target
// like shootRay, at whoever stands first in the way
function aimRay(o, d) {
  let best = shootRay(o, d, null), on = null;
  for (const f of upright()) {
    const res = shootRay(o, d, f.pose);
    if (res.hit && res.dist < best.dist) { best = res; on = f; }
  }
  return { ...best, on };
}
// like slash, at the nearest one it reaches
function swing(eye, d, range) {
  return upright().map((on) => ({ on, hits: slash(eye, d, yaw, on.pose, range) })).filter((s) => s.hits)
    .sort((a, b) => far(a.on.pose) - far(b.on.pose))[0] ?? { on: null, hits: 0 };
}
// Returns false while the weapon is not ready. frame: ms since the last one
function fire(now, eye, frame, weapon) {
  if (mode === 'overkill') return ok.fire(now, eye, frame);
  if (now < ready[weapon]) return false;
  const w = WEAPONS[weapon], loose = w.scope ? Math.max(0, 1 - ads / SHARP) : 1, empty = !!w.reload && ++fired % 2 === 0;
  ready[weapon] = rearm(ready[weapon], now, empty ? w.reload : w.cd, frame);
  const cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
  if (w.range) {
    const { on, hits } = swing(eye, [-sy * cp, sp, -cy * cp], w.range);
    view.slash(hits === 2);
    sfx.play('slash');
    if (hits) aimed = { double: hits === 2, knife: true, w: weapon };
    send({ t: 'shoot', w: weapon, hits, ends: [], on: on?.id });
    return true;
  }
  const bounce = w.coins && ricochet(eye, [-sy * cp, sp, -cy * cp],
    coins.filter((c) => c.id === myId && now - c.born > COIN.arm * 1000).map((c) => ({ i: c.i, at: coinNow(c, now) })), upright().map((f) => f.pose));
  if (bounce) {
    const { used, path, hit } = bounce, ends = path.map((v) => v.map((n) => +n.toFixed(2)));
    coins = coins.filter((c) => c.id !== myId || !used.includes(c.i));
    view.shot(null, [ends[0]], null, weapon);
    view.fx.beams(ends);
    shake(0.2);
    sfx.play('shot' + weapon);
    sfx.play('ricochet');
    send({ t: 'shoot', w: weapon, hits: hit ? 1 : 0, ends, coins: used, on: upright().find((f) => f.pose === hit)?.id });
    return true;
  }
  const ends = [];
  const struck = new Map(); // opponent -> hits
  let head = false;
  for (let i = 0; i < (w.pellets ?? 1); i++) {
    const [u, v] = scatter(w).map((s) => s * loose);
    let d = [-sy * cp + cy * u + sy * sp * v, sp + cp * v, -cy * cp - sy * u + cy * sp * v];
    const n = Math.hypot(...d);
    d = d.map((c) => c / n);
    const res = aimRay(eye, d);
    ends.push(eye.map((c, j) => +(c + d[j] * res.dist).toFixed(2)));
    if (res.on) struck.set(res.on, (struck.get(res.on) ?? 0) + (!w.pellets && res.head ? 2 : 1));
    if (!w.pellets && res.head) head = true;
  }
  // pellets may hit several: it counts for whoever took the most
  const [on, hits] = [...struck].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  view.shot(null, ends, null, weapon, empty);
  const [x, y, z] = ends[0];
  sfx.play('impact', { x, y, z, delay: 0.02 });
  shake(w.pellets || w.scope ? 0.25 : w.cd < 0.2 ? 0.05 : 0.1);
  if (w.scope) { if (!calm.matches) view.kick(); snipedAt = now; }
  sfx.play('shot' + weapon);
  if (hits) aimed = { double: head, knife: false, w: weapon, trick: w.scope && (ads < 0.3 ? 'noscope' : now - raisedAt < 450 ? 'quickscope' : undefined) };
  send({ t: 'shoot', w: weapon, hits, ends, on: on?.id, ...(empty && { empty }) });
  return true;
}

const coinNow = (c, now) => coinAt(c, Math.max(0, now - c.born) / 1000);
function toss(now, eye) {
  if (!coinsOn || !WEAPONS[weapon].coins || !takeCoin(purse, now)) return;
  const n = (v) => +v.toFixed(3), cp = Math.cos(pitch);
  const d = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
  const c = {
    i: nextCoin++,
    p: eye.map((e, j) => n(e + d[j] * 0.4)),
    v: [me.vx, me.vy + COIN.up, me.vz].map((e, j) => n(e + d[j] * COIN.speed)),
  };
  coins.push({ ...c, id: myId, born: now, life: coinLife(c) });
  view.toss();
  sfx.play('coin');
  act({ t: 'coin', ...c });
}
function punch(now, eye, frame) {
  if (now < punchReady) return false;
  punchReady = rearm(punchReady, now, PUNCH.cd, frame);
  const cp = Math.cos(pitch);
  const { on } = swing(eye, [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp], PUNCH.range);
  view.fx.punch();
  shake(0.1);
  sfx.play('punch');
  act({ t: 'punch', hit: !!on, on: on?.id });
  return true;
}

// ---------- hook ----------
const chest = (f) => f && [f.x, f.y + f.h * 0.6, f.z];
// what the hook would catch, straight ahead: { at, on: an opponent } or nothing in reach
function aimHook() {
  const cp = Math.cos(pitch), eye = [me.x, me.y + me.h - 0.2, me.z], d = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
  const { dist, on } = aimRay(eye, d);
  if (dist > M.HOOK_RANGE || dist < M.HOOK_NEAR) return {};
  return on ? { at: chest(on.pose), on } : { at: eye.map((e, i) => e + d[i] * dist) };
}
const canHook = () => !isOpen() && mode !== 'overkill'; // the free-for-all is played without it
const hookPoint = () => aimHook().at;

// ---------- loop ----------
let last = performance.now(), acc = 0, sentAt = 0, drawn = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  acc += dt;
  updateFoes(now);
  const held = [...keys]; // in press order: of two opposite keys the newest wins
  const axis = (a, b) => Math.sign(held.indexOf(a) - held.indexOf(b));
  const f = axis('KeyW', 'KeyS'), r = axis('KeyD', 'KeyA');
  while (acc >= DT) {
    acc -= DT;
    prev = { ...me };
    const moves = mode === 'overkill' ? ok.moves() : null, still = moves?.held;
    if (moves) setPace(moves.pace);
    if (dead) { camera.step(me, [], { strafe: 0, yaw, fall: 0, climbed: 0 }, DT); continue; }
    const fall = -me.vy;
    const events = step(me, { f: still ? 0 : f, r: still ? 0 : r, yaw, ...(!still && pressed), jump: !still && (pressed.jump || (keys.has('Space') && me.ground)), jumps: moves?.jumps, slideHeld: !still && keys.has('KeyC'), hook: pressed.hook && canHook() && hookPoint(), hookHeld: keys.has('KeyE'), slow: 1 - 0.45 * ads }, DT);
    if (hooked && me.hook) me.hook = chest(hooked.pose) ?? me.hook;
    pressed = { jump: false, dash: false, slide: false, hook: false };
    camera.step(me, events, { strafe: r, yaw, fall, climbed: me.y - prev.y }, DT);
    for (const e of events) {
      sfx.play(e, e === 'land' ? { gain: Math.min(1.6, 0.4 + fall / 30) } : undefined);
      if (e === 'dash') view.fx.dash(me.x, me.y + me.h - 0.2, me.z, me.dirX, 0, me.dirZ);
      if (e === 'land') view.fx.land(me.x, me.y, me.z, fall);
      if (e === 'jump' || e === 'wallJump') view.fx.land(me.x, prev.y, me.z, 9);
      if (e === 'step') prev.y = me.y; // the camera glides up the ledge
      if (e === 'hook') { hooked = aimHook().on; view.toss(); shake(0.08); }
      if (e === 'slamLand') {
        shake(0.6);
        const drop = me.slamFrom - me.y;
        if (drop >= WAVE.fall && mode !== 'overkill') { view.fx.wave([me.x, me.y, me.z], WAVE.range); act({ t: 'slam', fall: +drop.toFixed(2) }); }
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
    if (tossing && mode !== 'overkill') toss(now, eye);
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

  if (WEAPONS[weapon].scope) lens = WEAPONS[weapon];
  const since = (now - snipedAt) / 1000;
  const raise = aiming && WEAPONS[weapon].scope && playing() && !dead && !over && me.dash <= 0 && (since < lens.bolt[0] || since > lens.bolt[1]);
  if (raise && !ads) { raisedAt = now; sfx.play('scope'); }
  ads = Math.min(1, Math.max(0, ads + (raise ? dt / lens.raise : -dt / LOWER)));
  const scoped = eased(ads);
  { // the dark edge of the scope trails behind the view
    const trail = (v) => Math.max(-4, Math.min(4, v / Math.max(dt, 0.002) * 2.2)), soft = 1 - Math.exp(-12 * dt);
    trailX += (trail(yaw - lookX) - trailX) * soft; trailY += (trail(pitch - lookY) - trailY) * soft;
    lookX = yaw; lookY = pitch;
    hud.scope(scoped, trailX, trailY);
  }

  const watching = mode === 'overkill' && ok.watch();
  if (watching) eye.splice(0, 3, ...watching);
  const speed = Math.hypot(me.vx, me.vz);
  hud.setStamina(me.stamina);
  hud.setSpeed(speed);
  hud.setCoins(refill(purse, now));
  hud.hook(playing() && canHook() && !me.hook && me.hookWait <= 0 && !!hookPoint());
  {
    const sy = Math.sin(yaw), cy = Math.cos(yaw), f = near?.pose;
    view.fx.rope(0, [eye[0] - cy * 0.3 - sy * 0.5, eye[1] - 0.3, eye[2] + sy * 0.3 - cy * 0.5], dead ? null : me.hook, dt);
    view.fx.rope(1, f ? [f.x, f.y + f.h * 0.7, f.z] : [0, 0, 0], f && near.hook, dt);
  }
  view.fx.wind(eye[0], eye[1], eye[2], me.vx, me.vy, me.vz, dt);
  if (me.sliding) view.fx.slide(mix('x'), mix('y'), mix('z'), me.vx, me.vz, dt, !me.ground);
  const cam = { active: playing(), x: eye[0], y: eye[1], z: eye[2], yaw, pitch, roll: roll * (1 - 0.85 * scoped), ads: scoped, zoom: zoomNow(), speed, weapon, ground: me.ground, slide: me.sliding, dash: me.dash > 0, vx: me.vx, vy: me.vy, vz: me.vz };
  if (watching) cam.ads = 1; // without the gun
  if (mode === 'overkill') ok.frame(dt);
  sfx.update(cam, dt);
  sfx.foe(near?.pose, dt, near);
  // Nobody sees more than about 150 frames a second, and the menu needs only a few: the graphics card may rest.
  // Weak ones also rest in the game: at most 75, a whole share of what the screen can show.
  drawn += dt;
  // a parry shows one bright frame, then holds it for a moment. Only the picture stops: the game runs on
  if (drawn > (!playing() ? 1 / 20 : view.low ? 1 / 75 : 1 / 150) && (now - frozen < 17 || now - frozen > 97)) { view.render(cam, near?.body, drawn); drawn = 0; }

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
