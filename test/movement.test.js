import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOXES, COIN, M, MAPS, PUNCH, SPAWNS, WEAPONS, clear, coinAt, coinLife, newPlayer, onFloor, refill, ricochet, rearm, setMap, shootRay, shove, slash, spawnsOf, step, takeCoin,
  setPace, free,
} from '../public/shared.js';

const DT = 1 / 120;
// on map 0, x = -5 is a clear lane on the floor from z = 31 to z = -31
const LANE = { x: -5, y: 0, z: 29 };
const idle = { f: 0, r: 0, yaw: 0, jump: false, dash: false, slide: false, slideHeld: false };
const speed = (p) => Math.hypot(p.vx, p.vz);
const act = (p, input = {}) => step(p, { ...idle, ...input }, DT);

beforeEach(() => setMap(0));

function run(p, seconds, input) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...act(p, input));
  return events;
}
function standing(at = LANE) {
  const p = newPlayer(at);
  run(p, 0.1);
  assert.ok(p.ground);
  return p;
}
// highest point reached above the take-off height
function jumpHeight(p) {
  const from = p.y;
  assert.ok(act(p, { jump: true }).includes('jump'));
  let top = p.y;
  while (p.vy > 0) { act(p); top = Math.max(top, p.y); }
  return top - from;
}
const boxAt = (p) => {
  const lo = [p.x - M.HALF, p.y, p.z - M.HALF], hi = [p.x + M.HALF, p.y + p.h, p.z + M.HALF];
  return BOXES.find((b) => [0, 1, 2].every((a) => hi[a] > b.min[a] && lo[a] < b.max[a]));
};

test('walking settles at 16 m/s', () => {
  const p = standing();
  run(p, 1, { f: 1 });
  assert.ok(Math.abs(speed(p) - 16) < 0.05, `${speed(p)}`);
  assert.ok(p.z < LANE.z, 'yaw 0 walks towards -z');
  run(p, 0.5, { f: 1, r: 1 });
  assert.ok(speed(p) < 16.05, 'diagonal is not faster');
});

test('a plain jump peaks between 3.2 and 4.2 m', () => {
  const h = jumpHeight(standing());
  assert.ok(h > 3.2 && h < 4.2, `${h}`);
});

test('a dash covers 6.5 to 7 m and costs one stamina', () => {
  const p = standing();
  assert.ok(act(p, { dash: true }).includes('dash'));
  assert.ok(Math.abs(p.stamina - (M.STAMINA - 1)) < 0.01);
  while (p.dash > 0) act(p);
  const d = LANE.z - p.z;
  assert.ok(d > 6.5 && d < 7, `${d}`);
});

test('a dash with no stamina does nothing', () => {
  const p = standing();
  p.stamina = 0;
  assert.deepEqual(act(p, { dash: true }), []);
  run(p, 0.2);
  assert.ok(Math.abs(p.z - LANE.z) < 1e-6);
  assert.ok(p.stamina > 0 && p.stamina < 1);
});

for (const [name, start] of [['dash', { dash: true }], ['slide', { slide: true, slideHeld: true }]]) {
  test(`a ${name}-jump is faster than walking and keeps its speed in the air`, () => {
    const p = standing();
    act(p, start);
    run(p, 0.05, { slideHeld: !!start.slideHeld });
    assert.ok(act(p, { jump: true }).includes('jump'));
    const v = speed(p);
    assert.ok(v > M.WALK * 1.4, `${v}`);
    run(p, 0.5, { f: 1 });
    assert.ok(!p.ground);
    assert.ok(Math.abs(speed(p) - v) < 0.01, `${v} -> ${speed(p)}`);
  });
}

test('slam then an immediate jump goes much higher than a plain jump', () => {
  const plain = jumpHeight(standing());
  const p = newPlayer({ x: -5, y: 10, z: 0 });
  assert.ok(act(p, { slide: true }).includes('slamStart'));
  for (let i = 0; !act(p).includes('slamLand'); i++) assert.ok(i < 120, 'never landed');
  const boosted = jumpHeight(p);
  assert.ok(boosted > plain * 2, `${boosted} vs ${plain}`);
});

test('at most 3 wall jumps without landing, and landing gives them back', () => {
  const p = newPlayer({ x: 31.4, y: 20, z: 20 });
  // yaw 0, r = 1 pushes into the +x wall
  const climb = () => {
    let n = 0;
    for (let i = 0; i < 1200; i++) {
      const events = act(p, { r: 1, jump: i % 2 === 0 });
      n += events.filter((e) => e === 'wallJump').length;
      if (events.includes('land')) return n;
    }
    assert.fail('never landed');
  };
  assert.equal(climb(), 3);
  run(p, 0.5);
  assert.equal(climb(), 3);
});

test('holding slide never leaves the player unable to stand', () => {
  const p = standing();
  run(p, 0.5, { slideHeld: true });
  assert.equal(p.h, M.LOW);
  run(p, 3, { slideHeld: true }); // into the far wall
  act(p);
  assert.equal(p.h, M.TALL);
  run(p, 1, { f: -1 });
  assert.ok(Math.abs(speed(p) - 16) < 0.05, 'walks normally afterwards');
});

test('shootRay: open hit, head shot, miss, and cover', () => {
  const target = { x: -5, y: 0, z: 0, h: M.TALL };
  const body = shootRay([-5, 1, 20], [0, 0, -1], target);
  assert.deepEqual([body.hit, body.head], [true, false]);
  assert.ok(Math.abs(body.dist - 20) < 1);
  const head = shootRay([-5, 1.6, 20], [0, 0, -1], target);
  assert.deepEqual([head.hit, head.head], [true, true]);
  assert.equal(shootRay([-5, 1, 20], [0, 0, 1], target).hit, false);
  const cover = shootRay([0, 1, 20], [0, 0, -1], { x: 0, y: 0, z: -20, h: M.TALL });
  assert.deepEqual(cover, { dist: 16, hit: false, head: false });
});

test('setMap switches boxes and gravity', () => {
  const normal = jumpHeight(standing());
  setMap(3);
  assert.equal(BOXES, MAPS[3].boxes);
  assert.ok(jumpHeight(standing({ x: 0, y: 0, z: 29 })) > normal * 2);
  setMap(0);
  assert.equal(BOXES, MAPS[0].boxes);
  assert.equal(M.GRAVITY, 45);
});

for (const [i, map] of MAPS.entries()) {
  test(`${map.name}: boxes have size, spawns are free and have floor`, () => {
    setMap(i);
    for (const b of BOXES) assert.ok([0, 1, 2].every((a) => b.max[a] > b.min[a]), JSON.stringify(b));
    for (const s of spawnsOf(i)) {
      const p = newPlayer(s);
      assert.equal(boxAt(p), undefined, JSON.stringify(s));
      act(p);
      assert.ok(p.ground && Math.abs(p.y - s.y) < 0.01, `no floor at ${JSON.stringify(s)}`);
    }
  });

  test(`${map.name}: random input never breaks out, overlaps a box or goes non-finite`, () => {
    setMap(i);
    let seed = 12345 + i;
    const rnd = () => { // mulberry32
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
    const seen = new Set();
    for (const [s, spawn] of spawnsOf(i).entries()) {
      const p = newPlayer(spawn);
      let held = { f: 0, r: 0, yaw: 0, slideHeld: false };
      for (let n = 0; n < 20000; n++) {
        if (rnd() < 0.03) {
          const slideHeld = rnd() < 0.4;
          held = { f: Math.floor(rnd() * 3) - 1, r: Math.floor(rnd() * 3) - 1, yaw: rnd() * 7, slideHeld, slide: slideHeld && !held.slideHeld };
        } else held = { ...held, slide: false };
        act(p, { ...held, jump: rnd() < 0.05, dash: rnd() < 0.02 }).forEach((e) => seen.add(e));

        const ok = Object.values(p).every((v) => typeof v !== 'number' || Number.isFinite(v)) &&
          Math.abs(p.x) < map.half && Math.abs(p.z) < map.half && p.y >= 0 && p.y < 60 && !boxAt(p);
        if (!ok) assert.fail(`spawn ${s} step ${n}: ${JSON.stringify(p)} in ${JSON.stringify(boxAt(p))}`);
      }
    }
    // proves the run exercised every move
    assert.deepEqual([...seen].sort(), ['dash', 'jump', 'land', 'slamLand', 'slamStart', 'slide', 'step', 'wallJump']);
  });
}

test('the open arena: eight spawns apart, out of sight of each other and facing the middle', () => {
  const spawns = spawnsOf(4), eye = (s) => [s.x, s.y + 1.6, s.z];
  setMap(4);
  assert.equal(spawns.length, 8);
  spawns.forEach((a, i) => {
    assert.ok(-Math.sin(a.yaw) * a.x - Math.cos(a.yaw) * a.z < 0);
    for (const b of spawns.slice(i + 1)) {
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 35);
      assert.ok(!clear(eye(a), eye(b)), `${eye(a)} sees ${eye(b)}`);
    }
  });
});

test('the team arena: three walled bases with three free places each', () => {
  const spawns = spawnsOf(5), eye = (s) => [s.x, s.y + 1.6, s.z], team = (i) => Math.floor(i / 3);
  setMap(5);
  assert.equal(spawns.length, 9);
  spawns.forEach((a, i) => {
    assert.ok(-Math.sin(a.yaw) * a.x - Math.cos(a.yaw) * a.z < 0);
    for (const [j, b] of spawns.entries()) {
      if (j <= i) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (team(i) === team(j)) assert.ok(d >= 3 && d <= 5, `${d}`);
      else { assert.ok(d > 45); assert.ok(!clear(eye(a), eye(b)), `${eye(a)} sees ${eye(b)}`); }
    }
  });
});

for (const open of [4, 5]) test(`${MAPS[open].name}: every ledge can be reached from the floor with jumps and wall jumps`, () => {
  setMap(open);
  const near = (b, x, z) => [Math.max(b.min[0] + 0.6, Math.min(b.max[0] - 0.6, x)), Math.max(b.min[2] + 0.6, Math.min(b.max[2] - 0.6, z))];
  // runs at a ledge, jumps, and jumps off every wall on the way
  function climbs(from, to) {
    const p = newPlayer(from), [x, z] = near(to, p.x, p.z);
    for (let i = 0, last = 0; i < 480; i++) {
      const dx = x - p.x, dz = z - p.z, jump = (p.ground && i > 30) || (p.wallT > 0 && p.vy < 3 && p.y < to.max[1] && i - last > 24);
      if (jump) last = i;
      act(p, { f: Math.hypot(dx, dz) > 0.3 ? 1 : 0, yaw: Math.atan2(-dx, -dz), jump });
      if (p.ground && Math.abs(p.y - to.max[1]) < 0.05 && Math.abs(p.x - x) < 1.5 && Math.abs(p.z - z) < 1.5) return true;
    }
    return false;
  }
  // places to start from: the floor, then also every ledge that was reached
  const starts = [];
  const add = (x0, x1, z0, z1, y) => { for (let x = x0 + 1; x < x1; x += 2) for (let z = z0 + 1; z < z1; z += 2) if (!boxAt({ x, y, z, h: 1.8 })) starts.push({ x, y, z }); };
  add(-MAPS[open].half, MAPS[open].half, -MAPS[open].half, MAPS[open].half, 0.01);
  const covered = (b) => BOXES.some((o) => Math.abs(o.min[1] - b.max[1]) < 0.01 && [0, 2].every((k) => o.min[k] <= b.min[k] + 0.01 && o.max[k] >= b.max[k] - 0.01));
  let todo = BOXES.filter((b) => b.min[1] >= 0 && b.max[1] < 50 && !covered(b));
  for (let before = Infinity; todo.length && todo.length < before;) {
    before = todo.length;
    todo = todo.filter((b) => {
      const close = starts.map((s) => { const [x, z] = near(b, s.x, s.z); return [Math.hypot(x - s.x, z - s.z), s]; }).filter(([d]) => d < 12).sort((a, c) => a[0] - c[0]).slice(0, 80);
      if (!close.some(([, s]) => climbs(s, b))) return true;
      add(b.min[0], b.max[0], b.min[2], b.max[2], b.max[1] + 0.01);
      return false;
    });
  }
  assert.deepEqual(todo, []);
});

test('a karambit slash needs reach, aim and a clear line, and counts double from behind', () => {
  setMap(0);
  const eye = [0, 1.6, 29], ahead = [0, 0, -1];
  const foe = (z, yaw) => ({ x: 0, y: 0, z, h: 1.8, yaw });
  assert.equal(slash(eye, ahead, 0, foe(26.5, Math.PI)), 1);
  assert.equal(slash(eye, ahead, 0, foe(26.5, 0)), 2);
  assert.equal(slash(eye, ahead, 0, foe(24, Math.PI)), 0, 'too far');
  assert.equal(slash(eye, [0, 0, 1], Math.PI, foe(26.5, 0)), 0, 'looking away');
  assert.equal(slash([6, 1.6, 24.5], ahead, 0, { x: 9, y: 0, z: 19.9, h: 1.8, yaw: 0 }), 0);
  assert.equal(slash(eye, ahead, 0, null), 0);
});

test('a dash slows down evenly instead of stopping dead', () => {
  setMap(0);
  const p = newPlayer(SPAWNS[0]);
  const input = { f: 0, r: 1, yaw: 0, jump: false, dash: true, slide: false, slideHeld: false };
  let last = 0, drop = 0;
  for (let i = 0; i < 60; i++) {
    step(p, input, 1 / 120);
    input.dash = false;
    const v = Math.hypot(p.vx, p.vz);
    drop = Math.max(drop, last - v);
    last = v;
  }
  assert.ok(drop < 4, `largest drop in one step was ${drop}`);
});

test('a dash ends at walking speed, on the ground and in the air, however fast it began', () => {
  for (const [y, vz] of [[0, 0], [0, -30], [30, 0], [30, -30]]) {
    const p = newPlayer({ x: -5, y, z: 25 });
    if (!y) run(p, 0.1);
    p.vz = vz;
    act(p, { f: 1, dash: true });
    run(p, 0.3, { f: 1 });
    assert.equal(p.ground, !y);
    assert.ok(Math.abs(speed(p) - M.WALK) < 0.1, `${y} ${vz}: ${speed(p)}`);
  }
});

test('dashing until the stamina is gone is slower than sliding', () => {
  const cover = (input) => {
    const p = standing();
    for (let i = 0; i < 120; i++) act(p, input(i, p));
    return LANE.z - p.z;
  };
  const dashing = cover((i, p) => ({ f: 1, dash: p.dash <= 0 }));
  const walking = cover(() => ({ f: 1 }));
  assert.ok(dashing > walking && dashing < walking + 3 * 5.5, `${dashing} vs ${walking}`);
});

test('stamina: a bar takes about 2.2 s, a dash jump costs two, and with one bar it carries no speed', () => {
  const p = standing();
  p.stamina = 0;
  run(p, 2);
  assert.ok(p.stamina > 0.85 && p.stamina < 0.95, `${p.stamina}`);
  for (const [bars, v, left] of [[2, M.DASH_JUMP_SPEED, 0], [1, M.WALK, 0]]) {
    const q = standing();
    q.stamina = bars;
    act(q, { dash: true });
    act(q, { jump: true });
    assert.ok(!q.ground && q.dash === 0);
    assert.ok(Math.abs(speed(q) - v) < 0.01, `${speed(q)}`);
    assert.ok(Math.abs(q.stamina - left) < 0.02, `${q.stamina}`);
  }
});

test('a slide or a wall jump out of a dash does not carry the dash speed', () => {
  const p = standing();
  act(p, { f: 1, dash: true });
  act(p, { f: 1, slide: true, slideHeld: true });
  assert.equal(p.slideSpeed, M.SLIDE_SPEED);
  const q = newPlayer({ x: 31.4, y: 20, z: 20 });
  act(q, { f: 1, dash: true });
  assert.ok(act(q, { f: 1, jump: true }).includes('wallJump'));
  assert.ok(speed(q) < Math.hypot(M.WALK, M.WALL_PUSH) + 0.1, `${speed(q)}`);
});

test('a longer slam gives a higher jump, up to a limit', () => {
  const after = (drop) => {
    const p = newPlayer({ x: -5, y: drop, z: 0 });
    act(p, { slide: true });
    while (!act(p).includes('slamLand'));
    return jumpHeight(p);
  };
  const [low, mid, high, max] = [3, 8, 17, 30].map(after);
  assert.ok(low < mid && mid < high, `${low} ${mid} ${high}`);
  assert.ok(Math.abs(max - high) < 0.01, `${high} ${max}`);
});

test('a slide that meets a wall at an angle follows it, head on it stops', () => {
  const p = standing({ x: 28, y: 0, z: 25 });
  const yaw = -0.6; // mostly -z, partly into the +x wall
  act(p, { yaw, slide: true, slideHeld: true });
  run(p, 0.6, { yaw, slideHeld: true });
  assert.ok(p.sliding && p.x > 31.3);
  assert.ok(-p.vz > M.SLIDE_SPEED - 0.5, `${p.vz}`);
  const q = standing({ x: 28, y: 0, z: 25 });
  run(q, 0.6, { yaw: -Math.PI / 2, slideHeld: true });
  assert.ok(speed(q) < 1, `${speed(q)}`);
});

test('holding slide in the air rides a wall, and a jump from there keeps the speed', () => {
  const p = newPlayer({ x: 31.4, y: 20, z: 28 });
  p.vz = -30;
  assert.ok(act(p, { slideHeld: true }).includes('slide'));
  run(p, 0.8, { slideHeld: true });
  assert.ok(p.sliding && p.vy > -10, `${p.vy}, free fall would be about -30`);
  assert.ok(-p.vz >= M.SLIDE_SPEED - 0.1, `${p.vz}`);
  const before = -p.vz;
  assert.ok(act(p, { slideHeld: true, jump: true }).includes('wallJump'));
  assert.ok(-p.vz >= before - 0.5 && p.vx < -5, `${p.vx} ${p.vz}`);
  assert.ok(p.vy > 10 && p.vy < M.JUMP);
  assert.ok(!run(p, 0.1, { slideHeld: true }).includes('slide'), 'moving away from the wall');
  const slow = newPlayer({ x: 31.4, y: 20, z: 28 });
  assert.ok(!run(slow, 0.2, { slideHeld: true }).includes('slide'), 'needs speed along the wall');
});

test('a wall jump goes straight away from the wall, and diagonally out of a corner', () => {
  const p = newPlayer({ x: 31.4, y: 20, z: 20 });
  act(p, { jump: true });
  assert.ok(Math.abs(p.vx + M.WALL_PUSH) < 0.1 && Math.abs(p.vz) < 0.1, `${p.vx} ${p.vz}`);
  const q = newPlayer({ x: 31.4, y: 20, z: 31.4 });
  act(q, { jump: true });
  assert.ok(q.vx < -10 && Math.abs(q.vx - q.vz) < 0.01, `${q.vx} ${q.vz}`);
});

test('a shove lifts a player off the ground and ends a slide', () => {
  const p = standing();
  run(p, 0.1, { slideHeld: true });
  shove(p, [14, 9, 0]);
  act(p);
  assert.ok(!p.ground && !p.sliding && p.vy > 8 && p.vx > 13);
});

test('onFloor: standing and just above count, jumping, beside and under do not', () => {
  const { boxes } = MAPS[0];
  for (const [at, floor] of [[[-5, 0, 29], true], [[-5, 0.5, 29], true], [[-5, 1.5, 29], false], [[0, 5, 0], true], [[4.5, 3, 0], false], [[24, 3, 0], false]]) {
    assert.equal(onFloor(boxes, at), floor, `${at}`);
  }
});

test('a punch reaches 2.8 m', () => {
  const foe = (z) => ({ x: 0, y: 0, z, h: 1.8, yaw: Math.PI });
  assert.equal(slash([0, 1.6, 29], [0, 0, -1], 0, foe(26.3), PUNCH.range), 1);
  assert.equal(slash([0, 1.6, 29], [0, 0, -1], 0, foe(26.1), PUNCH.range), 0);
});

test('a scythe reaches further than daggers', () => {
  const [scythe, daggers] = [8, 9].map((w) => WEAPONS[w].range), foe = (d) => ({ x: 0, y: 0, z: 29 - d, h: 1.8, yaw: Math.PI });
  const hits = (d, range) => slash([0, 1.6, 29], [0, 0, -1], 0, foe(d), range);
  assert.deepEqual([hits(3, daggers), hits(3.3, daggers), hits(3.3, scythe), hits(4.3, scythe), hits(4.6, scythe)], [1, 0, 1, 1, 0]);
});

test('a coin flies in an arc, carries the thrower\'s movement, and dies on the first box', () => {
  const c = { p: [-5, 1.6, 20], v: [3, COIN.up, -COIN.speed] };
  const life = coinLife(c);
  assert.ok(coinAt(c, 0.3)[1] > 2.5);
  assert.ok(Math.abs(coinAt(c, 0.5)[0] - -3.5) < 1e-9);
  assert.ok(Math.abs(coinAt(c, life)[1]) < 0.3, `${coinAt(c, life)}`);
  assert.ok(coinLife({ p: [-5, 1.6, 0], v: [40, 0, 0] }) < 0.05, 'the centre box is in the way');
  assert.equal(coinLife({ p: [0, 1, 0], v: [0, 0, 0] }), 0, 'thrown inside a box');
});

test('one coin is carried and comes back after 2.5 s', () => {
  const purse = { n: COIN.max, at: 0 };
  assert.ok(takeCoin(purse, 100000));
  assert.ok(!takeCoin(purse, 102400));
  assert.ok(takeCoin(purse, 102400, 100), 'jitter');
  assert.ok(!takeCoin(purse, 104800));
  assert.equal(refill(purse, 105000), 1);
  assert.equal(refill(purse, 200000), 1);
});

test('a ricochet needs a hit coin, chains nearest first, and needs a clear line to the target', () => {
  const foe = { x: -5, y: 0, z: -20, h: M.TALL }, eye = [-5, 1.6, 29], ahead = [0, 0, -1];
  const coin = (i, ...at) => ({ i, at });
  assert.equal(ricochet(eye, ahead, [coin(1, -5, 4, 20)], [foe]), null, 'missed the coin');
  const one = ricochet(eye, ahead, [coin(1, -5, 1.6, 20)], [foe]);
  assert.deepEqual([one.used, one.hit, one.path.length], [[1], foe, 2]);
  const three = ricochet(eye, ahead, [coin(3, -5, 9, 10), coin(1, -5, 1.6, 20), coin(2, -5, 5, 18)], [foe]);
  assert.deepEqual([three.used, three.hit, three.path.length], [[1, 2, 3], foe, 4]);
  // behind the 5 m high centre box, seen only from a coin above it
  const hidden = { x: 0, y: 0, z: -12, h: M.TALL }, from = [0, 1.6, 20];
  const low = ricochet(from, ahead, [coin(1, 0, 1.6, 15)], [hidden]);
  assert.deepEqual([low.used, low.hit, low.path.length], [[1], null, 1]);
  assert.ok(ricochet(from, ahead, [coin(1, 0, 1.6, 15), coin(2, 0, 14, 10)], [hidden]).hit);
  // a coin behind a wall is not reached, and one behind the target does not steal the shot
  assert.deepEqual(ricochet(from, ahead, [coin(1, 0, 1.6, 15), coin(2, 0, 1.6, -10)], []).used, [1]);
  assert.equal(ricochet(eye, ahead, [coin(1, -5, 1.6, -25)], [foe]), null);
  assert.ok(!clear([0, 1, 20], [0, 1, -20]) && clear([-5, 1, 20], [-5, 1, -20]));
});

test('fast ground movement turns at once without dropping to walking pace', () => {
  const p = standing();
  p.vz = -25;
  run(p, 0.25, { r: 1 });
  assert.ok(p.vx > 0.95 * speed(p), 'turned');
  assert.ok(speed(p) > 20, `${speed(p)}`);
});

test('a slide press works during a dash and just after a ledge', () => {
  const p = standing();
  act(p, { f: 1, dash: true });
  act(p, { f: 1, slide: true, slideHeld: true });
  assert.ok(p.sliding && p.dash === 0);
  assert.ok(p.slideSpeed <= M.DASH_JUMP_SPEED);
  const q = standing({ x: -3.5, y: 5, z: 0 });
  while (q.ground) act(q, { r: -1 });
  act(q, { r: -1, slide: true, slideHeld: true });
  assert.ok(q.sliding);
});

test('holding slide against a wall does not flicker', () => {
  const p = standing();
  run(p, 3, { slideHeld: true });
  assert.deepEqual(run(p, 0.5, { slideHeld: true }), []);
  assert.equal(p.h, M.LOW);
});

test('a second slide press does not weaken a slam', () => {
  const p = newPlayer({ x: -5, y: 10, z: 0 });
  act(p, { slide: true });
  run(p, 0.05);
  assert.deepEqual(act(p, { slide: true }), []);
  assert.equal(p.slamFrom, 10);
});

test('a wall jump still works 75 ms after steering away', () => {
  const p = newPlayer({ x: 31.4, y: 20, z: 20 });
  run(p, 0.1, { r: 1 });
  run(p, 0.075, { r: -1 });
  assert.ok(act(p, { r: -1, jump: true }).includes('wallJump'));
});

// the centre box spans x and z from -4 to 4 and is 5 m high
test('feet just short of a ledge step onto it at full speed, but not from further below', () => {
  for (const [y, up] of [[4.6, true], [4.3, false]]) {
    const p = newPlayer({ x: -4.8, y, z: 0 });
    p.vx = 25;
    const events = run(p, 0.05, { r: 1 });
    assert.equal(events.includes('step'), up);
    assert.equal(speed(p) > 24, up);
  }
});

test('clipping a box corner slides past it, a fuller hit stops', () => {
  for (const [x, past] of [[-4.3, true], [-4, false]]) {
    const p = standing({ x, y: 0, z: 8 });
    p.vz = -16;
    run(p, 0.4, { f: 1 });
    assert.equal(speed(p) > 15.9, past);
    assert.equal(p.z < 4, past);
  }
});

// ---------- response ----------
const untilStep = (p, input, done, max = 240) => {
  for (let i = 1; i <= max; i++) { act(p, input); if (done()) return i * DT; }
  assert.fail('never happened');
};

test('running starts, turns round and stops quickly', () => {
  const p = standing();
  assert.ok(untilStep(p, { f: 1 }, () => speed(p) > 14.4) < 0.1, 'start');
  run(p, 0.3, { f: 1 });
  assert.ok(untilStep(p, { f: -1 }, () => p.vz > 14.4) < 0.13, 'reversal');
  run(p, 0.3, { f: -1 });
  assert.ok(untilStep(p, {}, () => speed(p) < 1) < 0.2, 'stop');
});

test('letting go of the keys stops you from any speed, holding them keeps the speed', () => {
  const p = standing(), q = standing();
  p.vz = q.vz = -30;
  run(p, 0.3);
  assert.ok(speed(p) < 1, `${speed(p)}`);
  run(q, 0.3, { f: 1 });
  assert.ok(speed(q) > 20, `${speed(q)}`);
});

test('air control turns round in a fifth of a second and never adds speed', () => {
  const p = newPlayer({ x: -5, y: 30, z: 0 });
  p.vz = -16;
  assert.ok(untilStep(p, { f: -1 }, () => p.vz > 14.4) < 0.22);
  const q = newPlayer({ x: -5, y: 30, z: 20 });
  q.vz = -30;
  for (let i = 0; i < 60; i++) { act(q, { r: 1 }); assert.ok(speed(q) < 30.01); }
});

test('the way down from a jump is quicker than the way up', () => {
  const p = standing();
  act(p, { jump: true });
  const up = untilStep(p, {}, () => p.vy <= 0), down = untilStep(p, {}, () => p.ground);
  assert.ok(down < up && down > up * 0.8, `${up} ${down}`);
});

test('a slide pressed just before landing keeps the speed instead of slamming', () => {
  const p = newPlayer({ x: -5, y: 1, z: 25 });
  p.vz = -30; p.vy = -15;
  assert.ok(!act(p, { f: 1, slide: true, slideHeld: true }).includes('slamStart'));
  const events = run(p, 0.15, { f: 1, slideHeld: true });
  assert.ok(events.includes('slide') && speed(p) > 27, `${events} ${speed(p)}`);
  const high = newPlayer({ x: -5, y: 6, z: 25 });
  high.vz = -30; high.vy = -15;
  assert.ok(act(high, { slide: true }).includes('slamStart'), 'higher up it is a slam');
  const still = newPlayer({ x: -5, y: 1, z: 25 });
  still.vy = -15;
  assert.ok(act(still, { slide: true }).includes('slamStart'), 'and with no speed to lose too');
});

test('landing in a held slide with no key keeps the direction of travel, wherever you look', () => {
  const p = newPlayer({ x: -5, y: 0.5, z: 25 });
  p.vz = -30;
  run(p, 0.3, { yaw: -Math.PI / 2, slideHeld: true });
  assert.ok(p.sliding && p.vz < -24 && Math.abs(p.vx) < 1, `${p.vx} ${p.vz}`);
});

test('a slam bounce gives back the speed the slam took, never more than a slide', () => {
  const bounce = (v, input) => {
    const p = newPlayer({ x: -5, y: 8, z: 25 });
    p.vz = -v;
    act(p, { f: 1, slide: true });
    while (!act(p, { f: 1 }).includes('slamLand'));
    act(p, { ...input, jump: true });
    return p;
  };
  assert.ok(Math.abs(speed(bounce(22, { f: 1 })) - 22) < 0.1);
  assert.ok(Math.abs(speed(bounce(36, { r: 1 })) - M.SLIDE_SPEED) < 0.1);
  assert.ok(bounce(36, { r: 1 }).vx > 20, 'in the direction held');
  assert.ok(speed(bounce(36, {})) < 1, 'straight up with no key');
});

test('a wall jump out of a slam stores it: the next landing still bounces', () => {
  const p = newPlayer({ x: 31.4, y: 20, z: 28 });
  act(p, { slide: true });
  run(p, 0.1);
  assert.ok(act(p, { jump: true }).includes('wallJump'));
  assert.ok(!p.slam && p.vy > 0);
  while (!act(p).includes('land'));
  assert.ok(jumpHeight(p) > 5);
  while (!p.ground) act(p);
  assert.ok(jumpHeight(p) < 4.2, 'once');
  const low = newPlayer({ x: 31.4, y: 3, z: 28 });
  act(low, { slide: true });
  const events = [...act(low, { jump: true }), ...run(low, 0.08)];
  assert.ok(events.includes('slamLand') && events.includes('jump') && !events.includes('wallJump'), `${events}`);
});

// the pillar spans z from 8.5 to 11.5, its side is at x = 17.5
test('a wall jump still works just after running past the end of the wall', () => {
  for (const [late, works] of [[0.07, true], [0.15, false]]) {
    const p = newPlayer({ x: 18.05, y: 8, z: 9 });
    p.vz = -16;
    while (p.z > 7.9) act(p);
    run(p, late);
    assert.equal(act(p, { jump: true }).includes('wallJump'), works, `${late}`);
  }
});

test('holding towards the wall does not swallow the push of a wall jump', () => {
  const p = newPlayer({ x: 31.4, y: 20, z: 20 });
  act(p, { r: 1, jump: true });
  let far = 0;
  run(p, 0);
  for (let i = 0; i < 60; i++) { act(p, { r: 1 }); far = Math.max(far, 31.4 - p.x); }
  assert.ok(far > 1.4, `${far}`);
});

test('a dash pressed just before the bar is full happens when it is, once', () => {
  const p = standing();
  p.stamina = 0.97;
  const events = [...act(p, { dash: true }), ...run(p, 0.4)];
  assert.deepEqual(events, ['dash']);
  p.stamina = 0.9;
  assert.deepEqual([...act(p, { dash: true }), ...run(p, 0.4)], [], 'too early is forgotten');
});

test('holding fire is equally fast at any frame rate', () => {
  for (const fps of [30, 48, 60, 75, 144, 240]) {
    const frame = 1000 / fps, cd = 0.4;
    let ready = 0, shots = 0, last = -1e9;
    for (let now = 0; now < 40000; now += frame) {
      if (now < ready) continue;
      ready = rearm(ready, now, cd, frame);
      assert.ok(now - last > cd * 1000 - frame - 1);
      last = now;
      shots++;
    }
    assert.ok(shots >= 99 && shots <= 101, `${fps} fps: ${shots}`);
  }
});

test('cards: more jumps in the air, another pace, and room to stand', () => {
  const p = standing(), jump = (jumps) => act(p, { jump: true, jumps });
  act(p, { jump: true }); run(p, 0.3);
  assert.deepEqual(jump(0).filter((e) => e === 'jump'), [], 'none without the card');
  run(p, 0.01);
  Object.assign(p, standing());
  act(p, { jump: true }); run(p, 0.3);
  const vy = p.vy;
  assert.ok(jump(1).includes('jump') && p.vy > vy, 'one with it');
  run(p, 0.2);
  assert.ok(!jump(1).includes('jump'), 'and no second');

  const walk = M.WALK;
  setPace(0.5); assert.equal(M.WALK, walk / 2);
  setPace(1); assert.equal(M.WALK, walk);

  const { min, max } = MAPS[0].boxes.find((b) => b.max[1] - b.min[1] > 1.5);
  assert.equal(free((min[0] + max[0]) / 2, min[1] + 0.1, (min[2] + max[2]) / 2, 1.8), false, 'inside a wall');
  assert.equal(free(p.x, 50, p.z, 1.8), true);
});
