import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceLink } from '../public/bot.js';
import { setMap } from '../public/shared.js';

// Plays a practice match for a while. The player stands still in the open and never shoots back.
async function watch(level, map, ms, active = true) {
  const link = practiceLink({ level: () => level, active: () => active, map });
  const got = { hits: 0, deaths: 0, spots: [], bad: 0, shots: 0 };
  let id, spawned = null;
  link.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.t === 'hello') id = m.id;
    if (m.t === 'spawn' && m.id === id) spawned = [0, 0, 24, 0, 0, 1.8, 0, 0, 0];
    if (m.t === 'die' && m.id === id) { got.deaths++; spawned = null; }
    if (m.t === 'hit' && m.on === id) got.hits++;
    if (m.t === 'shot') got.shots++;
    if (m.t === 's') { if (!m.s.every(Number.isFinite) || m.s[1] < -0.1) got.bad++; got.spots.push(m.s); }
  };
  const timer = setInterval(() => spawned && link.send(JSON.stringify({ t: 's', s: spawned })), 16);
  await new Promise((r) => setTimeout(r, ms));
  clearInterval(timer);
  link.close();
  setMap(0);
  const xs = got.spots.map((s) => s[0]), zs = got.spots.map((s) => s[2]);
  got.range = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  return got;
}

test('the bot moves, finds the player and hits them', async () => {
  const got = await watch('hard', 0, 9000);
  assert.equal(got.bad, 0);
  assert.ok(got.range > 15, `moved ${got.range} m`);
  assert.ok(got.shots > 3 && got.hits > 1, `shots ${got.shots}, hits ${got.hits}`);
});

test('the bot waits while the player is in the menu', async () => {
  const got = await watch('hard', 0, 1500, false);
  assert.equal(got.shots, 0);
  assert.ok(got.range < 0.5);
});
