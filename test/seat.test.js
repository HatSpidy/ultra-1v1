import test from 'node:test';
import assert from 'node:assert/strict';
import { createRooms } from '../public/rules.js';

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
test('cut off: the seat waits and hears what it missed, then is given up', async () => {
  const rooms = createRooms(), a = sit(rooms, 'a'), b = sit(rooms, 'b');
  a.receive(state); b.receive(state);
  b.got.length = 0;
  a.leave(true);
  b.receive({ t: 'punch', hit: false });
  await wait(50);
  assert.equal(b.last('players'), undefined);
  const a2 = sit(rooms, 'a');
  assert.ok(a2.last('punch'));
  a2.leave(true);
  await wait(3100);
  assert.equal(b.last('players').n, 1);
  b.leave();
});
test('a third player with another key finds it full', () => {
  const rooms = createRooms(), a = sit(rooms, 'a'), b = sit(rooms, 'b');
  assert.equal(rooms.join('r', () => {}, 'c'), null);
  a.leave(); b.leave();
});
test('play with anyone: pairs strangers, a third waits for a fourth, link rooms stay apart', () => {
  const rooms = createRooms(), friends = sit(rooms, 'f'), got = [];
  const any = (key) => { const seen = [], p = rooms.join('any', (m) => seen.push(m), key); got.push(p); return { seen, n: () => seen.findLast((m) => m.t === 'players').n }; };
  const a = any('a'), b = any('b'), c = any('c');
  assert.deepEqual([a.n(), b.n(), c.n()], [2, 2, 1]);
  const again = any('a');
  assert.ok(again.seen[0].kept);
  const d = any('d');
  assert.deepEqual([c.n(), d.n()], [2, 2]);
  assert.equal(friends.last('players').n, 1);
  got.forEach((p) => p.leave()); friends.leave();
});
