import test from 'node:test';
import assert from 'node:assert/strict';
import { createRooms, PUBLIC } from '../public/rules.js';
import { HP, WEAPONS, spawnsOf } from '../public/shared.js';

const sit = (rooms, key) => { const got = [], p = rooms.join('r', (m) => got.push(m), key); return { ...p, got, last: (t) => got.findLast((m) => m.t === t) }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const state = { t: 's', s: [0, 0, 0, 0, 0, 1.8, 0, 0, 0], g: [1, 2, 3] };

test('a second line of the same player takes the seat without disturbing the match', () => {
  const rooms = createRooms(), a = sit(rooms, 'a'), b = sit(rooms, 'b');
  b.got.length = 0;
  const a2 = sit(rooms, 'a');
  assert.deepEqual([a2.last('hello').kept, a2.last('hello').id, a2.last('players').n, a2.last('spawn')], [true, 0, 2, undefined]);
  a.leave(false); // the old line closes late
  a.receive(state);
  assert.deepEqual(b.got, []);
  a2.receive(state);
  assert.deepEqual(b.last('s').g, [1, 2, 3]);
  a2.leave(); b.leave();
});
test('cut off: the seat waits and hears what it missed, then is given up', async (t) => {
  const rooms = createRooms(), a = sit(rooms, 'a'), b = sit(rooms, 'b');
  a.receive(state); b.receive(state);
  b.got.length = 0;
  a.leave(true);
  b.receive({ t: 'punch', hit: false });
  await wait(50);
  assert.equal(b.last('players'), undefined);
  const a2 = sit(rooms, 'a');
  assert.ok(a2.last('punch'));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  a2.leave(true);
  t.mock.timers.tick(10100);
  assert.equal(b.last('players').n, 1);
  b.leave();
});
test('a third player with another key finds it full', () => {
  const rooms = createRooms(), a = sit(rooms, 'a'), b = sit(rooms, 'b');
  assert.equal(rooms.join('r', () => {}, 'c'), null);
  a.leave(); b.leave();
});

// strangers in "play with anyone"
const crowd = (rooms, kind = 'any') => (key) => {
  const got = [], p = rooms.join(kind, (m) => got.push(m), key), last = (t) => got.findLast((m) => m.t === t);
  return { ...p, got, last, id: last('hello').id, n: () => last('players').n, at: (x, z = 0, y = 0) => p.receive({ t: 's', s: [x, y, z, 0, 0, 1.8, 0, 0, 0] }) };
};
test('play with anyone: five share a room, a sixth opens another, and comes over when a seat is free', () => {
  const rooms = createRooms(), friends = sit(rooms, 'f'), any = crowd(rooms);
  const five = [...'abcde'].map(any), six = any('x');
  assert.deepEqual(five.map((p) => p.id), [0, 1, 2, 3, 4]);
  assert.deepEqual([five[0].n(), six.n(), six.id], [5, 1, 0]);
  assert.ok(any('x').last('hello').kept, 'alone, with no seat free elsewhere');
  assert.ok(any('c').last('hello').kept);
  five[1].leave();
  assert.deepEqual([five[0].last('gone').id, five[0].n(), five[0].last('score').s], [1, 4, { 0: 0, 2: 0, 3: 0, 4: 0 }]);
  const moved = any('x');
  assert.deepEqual([moved.last('hello').kept, moved.id, moved.n()], [undefined, 1, 5]);
  assert.equal(friends.last('players').n, 1, 'link rooms stay apart');
});
test('joining and leaving do not disturb a running free-for-all', (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const any = crowd(createRooms()), [a, b, c] = ['a', 'b', 'c'].map(any);
  a.at(-20); b.at(20); c.at(0, 20);
  for (let i = 0; i < 2; i++) { now += 500; a.receive({ t: 'shoot', w: 0, hits: 2, ends: [], on: 1 }); }
  assert.deepEqual([c.last('die').id, c.last('die').by], [1, 0]);
  a.got.length = 0;
  const d = any('d');
  assert.deepEqual(d.last('score').s, { 0: 1, 1: 0, 2: 0, 3: 0 });
  assert.deepEqual(a.got.map((m) => m.t), ['players', 'score', 'spawn']);
  assert.equal(a.last('spawn').id, 3);
  c.leave();
  assert.equal(a.last('score').s[0], 1);
  assert.equal(any('e').id, 2, 'the lowest free id');
  a.got.length = 0;
  b.receive({ t: 'map', i: 2 });
  assert.deepEqual(a.got, [], 'nobody changes the map');
});
test('newcomers spawn at the place farthest from the nearest player', () => {
  const any = crowd(createRooms()), a = any('a'), b = any('b');
  const spots = spawnsOf(PUBLIC.map), dist = (i, j) => Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z);
  const taken = [a, b].map((p) => p.got.find((m) => m.t === 'spawn' && m.id === p.id).at), c = any('c').last('spawn').at;
  const room = (i) => Math.min(...taken.map((j) => dist(i, j)));
  assert.equal(room(c), Math.max(...spots.map((_, i) => room(i))));
});
test('a shot, punch or parry is between two, and everybody hears of it', (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const any = crowd(createRooms()), [a, b, c, d] = ['a', 'b', 'c', 'd'].map(any);
  a.at(0); b.at(2); c.at(2, 1); d.at(20);
  a.receive({ t: 'shoot', w: 0, hits: 1, ends: [], on: 2 });
  for (const p of [b, c, d]) assert.deepEqual([p.last('shot').id, p.last('hit').by, p.last('hit').on, p.last('hit').hp], [0, 0, 2, { 0: 100, 2: 70 }]);
  assert.equal(a.last('shot'), undefined);
  a.got.length = 0;
  for (const on of [undefined, 0, 4, 'x', null]) { now += 1000; a.receive({ t: 'shoot', w: 0, hits: 1, ends: [], on }); }
  assert.deepEqual(a.got, [], 'nobody, itself or no player named');
  a.receive({ t: 'punch', hit: true, on: 1 });
  assert.deepEqual([d.last('punch').id, d.last('hit').on, d.last('hit').how], [0, 1, 'punch']);
  now += 1000;
  c.receive({ t: 'punch', hit: false });
  a.receive({ t: 'shoot', w: 0, hits: 1, ends: [], on: 2 });
  assert.deepEqual([d.last('parry').id, d.last('parry').by], [2, 0]);
  a.receive({ t: 'coin', i: 0, p: [0, 1, 0], v: [0, 9, 0] });
  assert.equal(d.last('coin').id, 0);
  a.receive({ ...state, s: [5, 0, 0, 0, 0, 1.8, 0, 0, 0] });
  assert.deepEqual([b.last('s').id, b.last('s').g], [0, undefined], 'no hook here');
});
test('a slam wave reaches everyone in range', () => {
  const rooms = createRooms(), any = crowd(rooms), [a, b, c, d] = ['a', 'b', 'c', 'd'].map(any);
  // a free corner of the map
  a.at(20, 28); b.at(22, 28); c.at(20, 26); d.at(-20, 28);
  a.receive({ t: 'slam', fall: 10 });
  assert.deepEqual([b, c, d].map((p) => !!p.last('push')), [true, true, false]);
  assert.deepEqual(d.got.filter((m) => m.t === 'hit').map((m) => m.on), [1, 2]);
  assert.equal(d.last('wave').id, 0);
});
test('a free-for-all goes to 15, and the next one starts even if somebody left meanwhile', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  const any = crowd(createRooms()), [a, b, c] = ['a', 'b', 'c'].map(any);
  const kill = (on, target) => {
    a.at(-20); target.at(20);
    for (let i = 0; i < 2; i++) { t.mock.timers.tick(500); a.receive({ t: 'shoot', w: 0, hits: 2, ends: [], on }); }
    t.mock.timers.tick(1500);
  };
  for (let i = 0; i < 14; i++) kill(1 + i % 2, i % 2 ? c : b);
  assert.deepEqual([b.last('win'), b.last('score').s], [undefined, { 0: 14, 1: 0, 2: 0 }]);
  a.at(-20); b.at(20);
  for (let i = 0; i < 2; i++) { t.mock.timers.tick(500); a.receive({ t: 'shoot', w: 0, hits: 2, ends: [], on: 1 }); }
  assert.equal(c.last('win').id, 0);
  c.leave();
  t.mock.timers.tick(4000);
  assert.deepEqual([b.last('score').s, b.last('spawn').hp], [{ 0: 0, 1: 0 }, 100]);
});

test('each kind of free-for-all is a pool of its own, also for a key that comes back', () => {
  const rooms = createRooms(), kinds = ['any', 'one', 'snipe'];
  for (const kind of kinds) { const join = crowd(rooms, kind), a = join('a'); join('b'); assert.deepEqual([a.n(), a.last('map').i], [2, PUBLIC.map]); }
  for (const kind of kinds) { const back = crowd(rooms, kind)('a'); assert.ok(back.last('hello').kept); assert.equal(back.n(), 2); }
  const link = []; // not a kind, although every object has one
  rooms.join('constructor', (m) => link.push(m), 'a');
  assert.equal(link.find((m) => m.t === 'map').i, 0);
});
// two players a few metres apart in a free-for-all
function pair(kind) {
  const join = crowd(createRooms(), kind), a = join('a'), b = join('b');
  const shoot = (w, more) => a.receive({ t: 'shoot', w, hits: 1, ends: [], on: 1, ...more });
  const stand = () => { a.at(0); b.at(2); };
  return { a, b, stand, shoot, hp: () => b.last('hit')?.hp[1] };
}
test('strangers choose their knife, and only that', () => {
  for (const [kind, guns] of [['any', [0, 1]], ['one', [0, 1]], ['snipe', [7, 4]]]) {
    const { a, b, stand, shoot } = pair(kind);
    a.receive({ t: 'loadout', w: [3, 5, 6] });
    assert.deepEqual(b.last('loadout'), { t: 'loadout', id: 0, w: [...guns, 6] });
    stand();
    for (let w = 0; w < WEAPONS.length; w++) shoot(w, { hits: 0 });
    assert.deepEqual(b.got.filter((m) => m.t === 'shot').map((m) => m.w).sort(), [...guns, 6].sort());
    a.receive({ t: 'loadout', w: [3, 5, 8] });
    assert.equal(b.last('loadout').w[2], 8, 'still in the menu, although already standing in the arena');
    a.receive({ t: 'loadout', w: [3, 5, 6] });
    a.receive({ t: 'ready' });
    a.receive({ t: 'loadout', w: [3, 5, 2] });
    assert.equal(b.last('loadout').w[2], 6, 'not in the middle of a life');
  }
});
test('one shot: guns, knives and ricochets kill at once, a fist does not', () => {
  for (const [w, more] of [[0], [1], [2], [0, { coins: [1] }]]) {
    const { a, b, stand, shoot, hp } = pair('one');
    stand();
    if (more) { a.receive({ t: 'coin', i: 1, p: [0, 1.5, 0], v: [0, 5, 0] }); }
    shoot(w, more);
    assert.equal(hp(), 0);
    assert.equal(b.last('die').id, 1);
  }
  const { a, b, stand, shoot, hp } = pair('one');
  stand();
  a.receive({ t: 'punch', hit: true, on: 1 });
  assert.ok(hp() > 0 && hp() < HP);
  b.receive({ t: 'punch', hit: false });
  shoot(0);
  assert.ok(a.last('parry'));
  assert.equal(b.last('die'), undefined);
});
test('normal damage elsewhere, and a sniper rifle kills with one hit', () => {
  const any = pair('any'), snipe = pair('snipe');
  any.stand(); any.shoot(0);
  assert.equal(any.hp(), HP - WEAPONS[0].dmg);
  snipe.stand(); snipe.shoot(4);
  assert.equal(snipe.hp(), HP - WEAPONS[4].dmg);
  snipe.shoot(7);
  assert.equal(snipe.hp(), 0);
});
test('a link brings friends into the same free-for-all, whatever else is open', () => {
  const rooms = createRooms(), come = (key, tag, name) => { const got = []; const p = rooms.join('snipe', (m) => got.push(m), key, { tag, name }); return { ...p, last: (t) => got.findLast((m) => m.t === t) }; };
  const crowd = ['a', 'b', 'c', 'd', 'e'].map((k) => come(k, k)), host = come('h', 'link', 'Ann');
  crowd[0].leave(); // now the other one is the fullest with a seat left
  assert.deepEqual(rooms.peek('snipe', 'f', 'link'), { kept: false, others: 1, friends: 1, on: false, full: false });
  const friend = come('f', 'link', ' <b>Ann</b>\n');
  assert.deepEqual([host.last('players').n, host.last('players').friends], [2, 1]);
  assert.deepEqual(Object.values(friend.last('players').names), ['Ann', 'bAnn/b']);
  const twin = come('g', 'link', 'ann');
  assert.deepEqual(twin.last('players').names, { 0: 'Ann', 1: 'bAnn/b', 2: 'ann 2' });
  friend.receive({ t: 'name', v: 'Ben' });
  assert.equal(host.last('players').names[1], 'Ben');
  assert.equal(come('z', 'other').last('players').friends, 0);
});
