import test from 'node:test';
import assert from 'node:assert/strict';
import { createSnapshots } from '../public/snapshots.js';
import { setMap } from '../public/shared.js';

const V = 0.016; // 16 m/s in metres per ms
const state = (t) => ({ x: -20 + (t * V) % 40, y: 25, z: 0, yaw: 0, pitch: 0, h: 1.8, dash: 0, slide: 0, weapon: 0 });
const random = (seed) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

// An opponent runs along x at 16 m/s, sending 60 states a second. late(): ms on the way, null: lost.
// Returns the speed shown in each frame at 120 fps.
function watch(late, { ms = 2400, skew = 5e6, from = 1200 } = {}) {
  setMap(0);
  const foe = createSnapshots(), mail = [], speeds = [];
  let arrived = 0;
  for (let t = 0; t < ms; t += 1000 / 60) {
    const wait = late(t);
    if (wait === null) continue;
    arrived = Math.max(arrived, t + wait); // the connection keeps the order
    mail.push({ t, arrived });
  }
  let last = null;
  for (let now = 100; now < ms; now += 1000 / 120) {
    while (mail[0]?.arrived <= now) { const m = mail.shift(); foe.push(state(m.t), m.t + skew, m.arrived); }
    const p = foe.update(now);
    if (last !== null && now > from) speeds.push((p.x - last) / (1000 / 120) * 1000);
    last = p?.x ?? null;
  }
  return { speeds, foe };
}
const spread = (speeds) => Math.sqrt(speeds.reduce((s, v) => s + (v - 16) ** 2, 0) / speeds.length);

test('uneven arrival is not visible: jitter of 0 to 40 ms', () => {
  const r = random(7), { speeds } = watch(() => 30 + r() * 40);
  assert.ok(spread(speeds) < 1, `${spread(speeds)} m/s`);
  assert.ok(Math.min(...speeds) > 13 && Math.max(...speeds) < 19);
});

test('lost states and a short stall do not freeze or snap the opponent', () => {
  const r = random(9), { speeds } = watch((t) => (r() < 0.05 ? null : 30 + r() * 10 + (t > 1500 && t < 1510 ? 130 : 0)));
  assert.ok(Math.min(...speeds) > 5 && Math.max(...speeds) < 32, `${Math.min(...speeds)} to ${Math.max(...speeds)}`);
});

test('the delay follows the connection', () => {
  const r = random(3);
  const good = watch(() => 5 + r() * 2).foe.delay, bad = watch(() => 5 + r() * 80).foe.delay;
  assert.ok(good < 35, `${good}`);
  assert.ok(bad > 60 && bad <= 200, `${bad}`);
});

test('when states stop, the opponent runs on briefly and then stands still', () => {
  const foe = createSnapshots();
  for (let t = 0; t <= 300; t += 15) { foe.push(state(t), t, t); foe.update(t); }
  const known = state(300).x;
  for (let t = 310; t < 900; t += 10) foe.update(t);
  assert.ok(foe.pose.x > known + 0.3 && foe.pose.x < known + 2, `${foe.pose.x - known}`);
  const at = foe.pose.x;
  foe.update(950);
  assert.equal(foe.pose.x, at);
});

test('a guess does not go through walls or the floor', () => {
  setMap(0);
  const foe = createSnapshots();
  for (let t = 0; t <= 300; t += 15) foe.push({ ...state(0), x: 31.3 - (300 - t) * 0.03, y: 0.1 + (300 - t) * 0.03 }, t, t);
  for (let t = 300; t < 700; t += 10) { foe.update(t); assert.ok(foe.pose.x < 31.51 && foe.pose.y >= 0, JSON.stringify(foe.pose)); }
});

test('a sender without a clock still works, and a restarted clock starts over', () => {
  const foe = createSnapshots();
  assert.equal(foe.update(0), null);
  for (let t = 0; t <= 300; t += 15) { foe.push(state(t), undefined, t + 5000); foe.update(t + 5000); }
  assert.ok(foe.pose.x > state(200).x);
  foe.push(state(5000), 10, 5315);
  foe.update(5320);
  assert.equal(foe.pose.x, state(5000).x);
  foe.clear();
  assert.equal(foe.pose, null);
});
