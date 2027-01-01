import test from 'node:test';
import assert from 'node:assert/strict';
import { M, MAPS, newPlayer, setMap, shootRay, step } from '../public/shared.js';

const DT = 1 / 120, still = { f: 0, r: 0, yaw: 0 };
function grounded(x = 0, z = 24) {
  const p = newPlayer({ x, y: 0, z, yaw: 0 });
  for (let i = 0; i < 60; i++) step(p, still, DT);
  return p;
}
const run = (p, n, input) => { const all = []; for (let i = 0; i < n; i++) all.push(...step(p, { ...still, ...(typeof input === 'function' ? input(i) : input) }, DT)); return all; };

test('the hook pulls you to its point and lets go there', () => {
  setMap(0);
  const p = grounded(), to = [p.x, 8, p.z - 18];
  const events = run(p, 200, (i) => ({ hook: i ? null : to, hookHeld: true }));
  assert.ok(events.includes('hook') && events.includes('unhook'));
  assert.equal(p.hook, null);
});
test('letting go keeps the speed', () => {
  const p = grounded();
  run(p, 40, (i) => ({ hook: i ? null : [p.x, 10, p.z - 30], hookHeld: true }));
  const fast = Math.hypot(p.vx, p.vz);
  assert.ok(fast > 25, `${fast}`);
  run(p, 10, {});
  assert.ok(Math.hypot(p.vx, p.vz) > fast * 0.95);
});
test('a jump leaps off the hook, and the next throw has to wait', () => {
  const p = grounded();
  run(p, 20, (i) => ({ hook: i ? null : [p.x, 6, p.z - 30], hookHeld: true }));
  const events = run(p, 1, { jump: true, hookHeld: true });
  assert.ok(events.includes('jump') && events.includes('unhook') && p.vy > 10);
  assert.ok(!run(p, 1, { hook: [0, 9, 0], hookHeld: true }).includes('hook'));
  run(p, Math.ceil(M.HOOK_WAIT / DT), {});
  assert.ok(run(p, 1, { hook: [0, 9, 0], hookHeld: true }).includes('hook'));
});
test('wild use of the hook never leaves the arena or breaks the numbers', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  MAPS.forEach(({ half }, map) => {
    setMap(map);
    const p = grounded();
    for (let i = 0; i < 24000; i++) {
      const yaw = rnd() * 7, pitch = rnd() * 2.4 - 1, d = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)], eye = [p.x, p.y + p.h - 0.2, p.z];
      const { dist } = shootRay(eye, d, null), dir = Math.floor(i / 60);
      step(p, { f: dir % 3 - 1, r: dir % 2, yaw: dir, jump: rnd() < 0.01, dash: rnd() < 0.005, slide: rnd() < 0.005, slideHeld: dir % 4 === 0, hook: rnd() < 0.05 && dist < M.HOOK_RANGE ? eye.map((e, k) => e + d[k] * dist) : null, hookHeld: rnd() < 0.995 }, DT);
      assert.ok([p.x, p.y, p.z, p.vx, p.vy, p.vz].every(Number.isFinite) && Math.abs(p.x) < half + 1 && Math.abs(p.z) < half + 1 && p.y > -0.01, `map ${map} step ${i} ${p.x} ${p.y} ${p.z}`);
    }
  });
  setMap(0);
});
