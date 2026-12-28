import test from 'node:test';
import assert from 'node:assert/strict';
import { createCamera } from '../public/camera.js';
import { newPlayer, setMap, step } from '../public/shared.js';

const DT = 1 / 120;
const idle = { f: 0, r: 0, yaw: 0, jump: false, dash: false, slide: false, slideHeld: false };

// A run with every kind of move. Returns what the view shows after each step.
function play(camera) {
  setMap(0);
  const p = newPlayer({ x: 31, y: 0, z: 29 }), shown = [], seen = new Set();
  for (let i = 0; i < 1200; i++) {
    const t = i % 240, yaw = i * 0.003, y = p.y, fall = -p.vy;
    const input = { ...idle, yaw, f: 1, r: t < 60 ? 1 : t < 140 ? -1 : 0, jump: t === 20 || t === 60, dash: t === 5, slide: t === 90 || t === 200, slideHeld: t > 200 };
    const events = step(p, input, DT);
    events.forEach((e) => seen.add(e));
    camera.step(p, events, { strafe: input.r, yaw, fall, climbed: p.y - y }, DT);
    shown.push(camera.view(1));
  }
  return { shown, seen };
}

test('the view stays close to the head, tilts little and moves without jumps', () => {
  const { shown, seen } = play(createCamera());
  for (const e of ['dash', 'jump', 'wallJump', 'slamStart', 'slamLand', 'slide', 'land']) assert.ok(seen.has(e), e);
  let moved = 0;
  shown.forEach((v, i) => {
    assert.ok(Math.abs(v.x) <= 0.16 && Math.abs(v.z) <= 0.16 && v.y > 0.3 && v.y < 1.85, JSON.stringify(v));
    assert.ok(Math.abs(v.roll) < 0.08, `${v.roll} is more than 4.5 degrees`);
    if (!i) return;
    const last = shown[i - 1];
    assert.ok(Math.abs(v.roll - last.roll) < 0.012 && Math.abs(v.y - last.y) < 0.12 && Math.hypot(v.x - last.x, v.z - last.z) < 0.04, `${i}`);
    moved = Math.max(moved, Math.abs(v.x), Math.abs(v.z));
  });
  assert.ok(moved > 0.03, 'kicks are visible');
});

test('reduced motion keeps the view upright and on the head', () => {
  for (const v of play(createCamera(() => true)).shown) assert.ok(!v.x && !v.z && !v.roll);
});

test('it settles, and draws evenly between two steps', () => {
  const camera = createCamera(), p = { ...newPlayer({ x: 0, y: 0, z: 0 }), ground: true };
  const calm = { strafe: 0, yaw: 0, fall: 0, climbed: 0 };
  camera.step(p, ['land'], { ...calm, fall: 20 }, DT);
  camera.step(p, [], calm, DT);
  const [a, b, c] = [0, 0.5, 1].map((k) => camera.view(k).y);
  assert.ok(a > c && Math.abs(b - (a + c) / 2) < 1e-9);
  for (let i = 0; i < 120; i++) camera.step(p, [], calm, DT);
  const v = camera.view(1);
  assert.ok(Math.abs(v.y - 1.6) < 0.002 && Math.abs(v.roll) < 1e-3);
});

test('kicks go the right way: a wall on the right pushes the head tilt left', () => {
  const camera = createCamera(), p = { ...newPlayer({ x: 0, y: 5, z: 0 }), wallX: -1, wallZ: 0 };
  camera.step(p, ['wallJump'], { strafe: 0, yaw: 0, fall: 0, climbed: 0 }, DT);
  const v = camera.view(1);
  assert.ok(v.roll > 0 && v.x > 0, JSON.stringify(v)); // three.js: positive roll leans left, like strafing left
});
