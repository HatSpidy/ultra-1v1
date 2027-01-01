import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE, CARDS, HEAVY, bite, fly, offer, stats, volley } from '../public/cards.js';

const id = (name) => CARDS.findIndex((c) => c.name === name);
const run = (b, boxes, targets) => { for (let i = 0; i < 1000; i++) { const e = fly(b, 1 / 120, boxes, targets); if (e && !e.bounce) return e; } };
const floor = { min: [-999, -2, -999], max: [999, 0, 999] };

test('40 different cards, each with a name and an effect', () => {
  assert.equal(CARDS.length, 40);
  assert.equal(new Set(CARDS.map((c) => c.name)).size, 40);
  for (const c of CARDS) assert.ok(Object.keys(c).length > 3, c.name);
});
test('cards stack, and no pile of them breaks the gun', () => {
  assert.equal(stats([]).hp, BASE.hp);
  assert.equal(stats([id('Fortified')]).hp, 200);
  assert.equal(stats([id('Multishot'), id('Twinshot')]).shots, 4);
  assert.equal(stats([id('Bouncy'), id('Bouncy')]).bounces, 4);
  for (let i = 0; i < CARDS.length; i++) {
    const s = stats(Array(40).fill(i));
    assert.ok(s.hp > 0 && s.dmg > 0 && s.cd >= 0.05 && s.reload >= 0.3 && s.regen >= 1 && s.ammo >= 1 && s.shots <= HEAVY, CARDS[i].name);
    assert.ok(Object.values(s).every(Number.isFinite), CARDS[i].name);
  }
});
test('an offer holds three different cards', () => {
  for (let i = 0; i < 200; i++) { const o = offer(); assert.equal(new Set(o).size, 3); assert.ok(o.every((c) => CARDS[c])); }
});
test('the same seed gives the same volley, the first bullet straight', () => {
  const s = stats([id('Shotgun')]), a = volley(s, [0, 1, 0], [0, 0, -1], 7), b = volley(s, [0, 1, 0], [0, 0, -1], 7);
  assert.deepEqual(a, b);
  assert.equal(a.length, 6);
  assert.ok(Math.abs(a[0].v[2] + s.speed) < 1e-9);
  for (const k of a) assert.ok(Math.acos(-k.v[2] / s.speed) <= s.spread / 2 + 1e-9);
});
test('bullets hit players, know heads, drop and bounce', () => {
  const foe = { x: 0, y: 0, z: -30, h: 1.8 };
  const shot = (cards, y, targets, dir = [0, 0, -1]) => run(volley(stats(cards), [0, y, 0], dir, 1)[0], [floor], targets);
  assert.equal(shot([], 1.2, [foe]).on, foe);
  assert.equal(shot([], 1.2, [foe]).head, false);
  assert.equal(shot([], 2.1, [foe]).head, true, 'it falls a little on the way');
  const down = volley(stats([id('Bouncy')]), [0, 1, 0], [0, -0.05, -0.9987], 1)[0];
  let bounces = 0, end;
  for (let i = 0; i < 1000 && !end; i++) { const e = fly(down, 1 / 120, [floor], []); if (e?.bounce) bounces++; else end = e; }
  assert.equal(bounces, 2);
});
test('seeking bullets turn, gliding ones stay above the floor', () => {
  const foe = { x: 6, y: 0, z: -40, h: 1.8 };
  assert.equal(run(volley(stats([]), [0, 1.5, 0], [0, 0, -1], 1)[0], [floor], [foe]).on, undefined);
  assert.equal(run(volley(stats([id('Seeker')]), [0, 1.5, 0], [0, 0, -1], 1)[0], [floor], [foe]).on, foe);
  const g = volley(stats([id('Glider')]), [0, 3, 0], [0, 0, -1], 1)[0];
  for (let i = 0; i < 80; i++) assert.equal(fly(g, 1 / 120, [floor], []), null);
  assert.ok(Math.abs(g.p[1] - 1.1) < 0.3, `${g.p[1]}`);
});
test('growing bullets hit harder after a long flight', () => {
  const s = stats([id('Grow')]);
  assert.ok(bite(s, 1) > bite(s, 0) * 2);
  assert.equal(bite(stats([]), 0, true), BASE.dmg * BASE.head);
});
