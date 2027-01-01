import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import WebSocket from 'ws';
import { start } from '../server.js';
import { WEAPONS, validLoadout } from '../public/shared.js';

const TIMEOUT = 4000; // longer than the 1.5 s respawn

async function serve(t) {
  const server = await start(0);
  t.after(() => server.close());
  return server.port;
}

function connect(port, room) {
  const ws = new WebSocket(`ws://localhost:${port}/?room=${room}`);
  const inbox = [];
  let wake = () => {};
  ws.on('error', () => {});
  ws.on('message', (raw) => { inbox.push(JSON.parse(raw)); wake(); });
  return {
    ws,
    send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    state: (s) => ws.send(JSON.stringify({ t: 's', s })),
    shoot: (hits, w = 0) => ws.send(JSON.stringify({ t: 'shoot', w, ends: [[0, 0, 0]], hits })),
    // Next message of this type; `skipped` holds the types that came before it.
    async next(type) {
      const end = performance.now() + TIMEOUT;
      for (;;) {
        const i = inbox.findIndex((m) => m.t === type);
        if (i >= 0) {
          const skipped = inbox.splice(0, i + 1);
          return { ...skipped.pop(), skipped: skipped.map((m) => m.t) };
        }
        const left = end - performance.now();
        assert.ok(left > 0, `no "${type}" message, got ${JSON.stringify(inbox)}`);
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, left);
          wake = () => { clearTimeout(timer); resolve(); };
        });
      }
    },
  };
}

const at = (x, z = 0, dashing = 0) => [x, 0, z, 0, 0, 1.8, dashing, 0, 0];

async function duel(t) {
  const port = await serve(t);
  const a = connect(port, 'x');
  const idA = (await a.next('hello')).id;
  await a.next('spawn');
  const b = connect(port, 'x');
  const idB = (await b.next('hello')).id;
  for (const p of [a, b]) { await p.next('spawn'); await p.next('spawn'); }
  return { port, a, b, idA, idB };
}
// Both states are on the server once each has reached the other player.
async function place(a, b, stateA, stateB) {
  a.state(stateA);
  b.state(stateB);
  await a.next('s');
  await b.next('s');
}
// The server runs in this process, so the tests can move its clock past weapon cooldowns.
function clock(t) {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  return (ms) => { now += ms; };
}

test('two players get ids 0 and 1, a third is refused', async (t) => {
  const { port, idA, idB } = await duel(t);
  assert.deepEqual([idA, idB], [0, 1]);
  const [code] = await once(connect(port, 'x').ws, 'close');
  assert.equal(code, 4001);
  assert.equal((await connect(port, 'other').next('hello')).id, 0);
});

test('a bad room code is refused', async (t) => {
  const port = await serve(t);
  for (const room of ['', 'ABC', 'a-b', 'a'.repeat(13)]) {
    const [code] = await once(connect(port, room).ws, 'close');
    assert.equal(code, 4000, room);
  }
});

test('state goes to the other player only', async (t) => {
  const { a, b } = await duel(t);
  a.state(at(1));
  assert.deepEqual((await b.next('s')).s, at(1));
  b.state(at(2));
  // the first state A ever sees is B's, so its own was not echoed
  assert.deepEqual((await a.next('s')).s, at(2));
});

test('malformed messages are ignored', async (t) => {
  const { a, b } = await duel(t);
  for (const m of ['{', '', 'null', '5', '[]', '{}', '{"t":"s"}', '{"t":"shoot"}', '{"t":"shoot","w":9,"ends":[]}',
    '{"t":"shoot","w":0,"ends":[[1,2]]}', '{"t":"s","s":"123456789"}', '{"t":"s","s":[1e999,0,0,0,0,0,0,0,0]}',
    '{"t":"slam"}', '{"t":"slam","fall":"9"}', '{"t":"slam","fall":9}', '{"t":"coin"}', '{"t":"coin","i":0,"p":[0,0,0],"v":[0,1]}']) a.send(m);
  a.state([1, 2, 3]);
  a.state([...at(1), 0]);
  a.state([null, ...at(1).slice(1)]);
  a.state(['1', ...at(1).slice(1)]);
  a.state(at(7));
  const got = await b.next('s');
  assert.deepEqual(got.s, at(7));
  assert.deepEqual(got.skipped, []);
});

test('a weapon that is an array property name does not crash the server', async (t) => {
  const { a, b } = await duel(t);
  a.send({ t: 'shoot', w: 'length', ends: [], hits: 1 });
  a.state(at(7));
  assert.deepEqual((await b.next('s')).s, at(7));
});

test('an unparsable websocket URL does not crash the server', async (t) => {
  const port = await serve(t);
  const ws = new WebSocket(`ws://localhost:${port}//`);
  ws.on('error', () => {});
  t.after(() => ws.terminate());
  await once(ws, 'close', { signal: AbortSignal.timeout(TIMEOUT) });
  assert.equal((await connect(port, 'x').next('hello')).id, 0);
});

test('a new client is told map 0', async (t) => {
  const port = await serve(t);
  assert.equal((await connect(port, 'x').next('map')).i, 0);
});

for (const who of ['a', 'b']) {
  test(`player ${who} can change the map before the match: both are told and respawn`, async (t) => {
    const players = await duel(t);
    const { port, a, b } = players;

    players[who].send({ t: 'map', i: 2 });
    for (const p of [a, b]) {
      assert.equal((await p.next('map')).i, 2);
      assert.deepEqual((await p.next('score')).s, { 0: 0, 1: 0 });
      const spawns = [await p.next('spawn'), await p.next('spawn')];
      assert.deepEqual(spawns.map((s) => [s.id, s.hp]), [[0, 100], [1, 100]]);
    }

    b.ws.close();
    await a.next('players');
    assert.equal((await connect(port, 'x').next('map')).i, 2, 'a later joiner gets the current map');
    assert.equal((await connect(port, 'other').next('map')).i, 0, 'other rooms keep theirs');
  });
}

test('invalid maps and the active map do nothing', async (t) => {
  const { a, b } = await duel(t);
  for (const i of [-1, 99, 1.5, '1', null, 'length', 0]) a.send({ t: 'map', i });
  a.send({ t: 'map' });
  a.state(at(7));
  assert.deepEqual((await b.next('s')).skipped, []);
});

test('damage is 30 per revolver hit and clamped to maxHits', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  a.shoot(1);
  assert.deepEqual((await b.next('hit')).hp, { 0: 100, 1: 70 });
  b.shoot(99);
  assert.deepEqual((await b.next('hit')).hp, { 0: 40, 1: 70 });
  pass(2000);
  a.shoot(-5);
  await b.next('shot');
  a.shoot(99, 1); // shotgun: 10 pellets of 7
  const hit = await b.next('hit');
  assert.deepEqual(hit.hp, { 0: 40, 1: 0 });
  assert.deepEqual(hit.skipped, ['shot'], 'negative hits did nothing');
});

test('rapid fire is refused', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  a.shoot(1);
  a.shoot(1);
  a.shoot(1);
  a.state(at(-20));
  assert.deepEqual((await b.next('s')).skipped, ['shot', 'lock', 'hit']);
  pass(400);
  a.shoot(1);
  assert.equal((await b.next('hit')).hp[1], 40);
});

test('jitter allowance is 100 ms: a 0.4 s weapon cannot fire again after 0.25 s', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  a.shoot(1);
  await b.next('hit');
  pass(250);
  a.shoot(1);
  a.state(at(-20));
  assert.deepEqual((await b.next('s')).skipped, []);
});

test('a dashing target takes nothing', async (t) => {
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20, 0, 1));
  a.shoot(2);
  a.state(at(-20));
  assert.deepEqual((await b.next('s')).skipped, ['shot']);
});

test('close hits heal the shooter, capped at full health', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  b.shoot(1);
  assert.equal((await a.next('hit')).hp[0], 70);
  await place(a, b, at(0), at(5));
  a.shoot(1);
  assert.deepEqual((await a.next('hit')).hp, { 0: 85, 1: 70 });
  pass(2000);
  a.shoot(2);
  assert.deepEqual((await a.next('hit')).hp, { 0: 100, 1: 10 });
});

test('a kill gives die, score, then a spawn with full health', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  a.shoot(2);
  await a.next('hit');
  pass(2000);
  a.shoot(2);
  assert.deepEqual((await a.next('hit')).hp, { 0: 100, 1: 0 });
  const die = await a.next('die');
  assert.deepEqual([die.id, die.skipped], [1, []]);
  const score = await a.next('score');
  assert.deepEqual([score.s, score.skipped], [{ 0: 1, 1: 0 }, []]);
  const spawn = await a.next('spawn');
  assert.deepEqual([spawn.id, spawn.hp], [1, 100]);
  // the server agrees that health is full again
  await b.next('spawn');
  await place(a, b, at(-20), at(20));
  pass(2000);
  a.shoot(1);
  assert.equal((await a.next('hit')).hp[1], 70);
});

test('when a player leaves, the other gets n=1 and a score reset', async (t) => {
  const pass = clock(t);
  const { port, a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  b.shoot(2);
  await b.next('hit');
  pass(2000);
  b.shoot(2);
  assert.deepEqual((await b.next('score')).s, { 0: 0, 1: 1 });
  a.ws.close();
  assert.equal((await b.next('players')).n, 1);
  assert.deepEqual((await b.next('score')).s, { 1: 0 });
  assert.equal((await connect(port, 'x').next('hello')).id, 0, 'the free id is reused');
});

test('HTTP serves listed files only', async (t) => {
  const port = await serve(t);
  // http.get sends the path as written; fetch would tidy up the "/../"
  const status = async (path) => {
    const [res] = await once(http.get({ port, path, agent: false }), 'response');
    res.resume();
    return res.statusCode;
  };
  assert.equal(await status('/shared.js'), 200);
  for (const path of ['/../package.json', '/..%2fpackage.json', '/package.json', '/server.js', '/public/../server.js', '/__proto__']) {
    assert.equal(await status(path), 404, path);
  }
});

test('a karambit hits up close, kills from behind, and does nothing from across the arena', async (t) => {
  const { a, b } = await duel(t);
  a.state(at(0));
  b.state(at(25));
  await a.next('s');
  await b.next('s');
  a.send({ t: 'shoot', w: 2, ends: [], hits: 2 });
  await b.next('shot');
  b.state(at(2));
  await a.next('s');
  await new Promise((r) => setTimeout(r, 450));
  a.send({ t: 'shoot', w: 2, ends: [], hits: 1 });
  const hit = await b.next('hit');
  assert.equal(hit.hp[1], 45, 'only the close slash counted');
});

const act = (p, t, m) => p.send({ t, ...m });
const coin = (i, x = 0) => ({ i, p: [x, 1.6, 0], v: [0, 9, 0] });
const bank = (p, coins, hits = 1) => p.send({ t: 'shoot', w: 0, hits, ends: [[0, 0, 0]], coins });
// Whatever B was sent before this state arrived.
async function sentTo(b, a, state) {
  a.state(state);
  return (await b.next('s')).skipped;
}

test('a punch deals 25 up close, has a 0.6 s cooldown, and does nothing from far away or without a hit', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(0), at(2));
  act(a, 'punch', { hit: true });
  const hit = await b.next('hit');
  assert.deepEqual([hit.hp[1], hit.how, hit.skipped], [75, 'punch', ['punch', 'lock']]);
  pass(450);
  act(a, 'punch', { hit: true });
  assert.deepEqual(await sentTo(b, a, at(0)), []);
  pass(150);
  for (const bad of [false, 1, 'yes', undefined]) {
    act(a, 'punch', { hit: bad });
    assert.deepEqual(await sentTo(b, a, at(0)), ['punch'], `${bad}`);
    pass(700);
  }
  await place(a, b, at(0), at(12));
  act(a, 'punch', { hit: true });
  assert.deepEqual(await sentTo(b, a, at(0)), ['punch']);
  await place(a, b, at(0), at(2, 0, 1));
  pass(700);
  act(a, 'punch', { hit: true });
  assert.deepEqual(await sentTo(b, a, at(0)), ['punch'], 'a dash cannot be punched');
});

for (const [name, w, x] of [['shot', 0, 20], ['shotgun blast', 1, 4], ['slash', 2, 2]]) {
  test(`punching up to 0.25 s before a ${name} lands parries it: no damage and full health, once`, async (t) => {
    const pass = clock(t);
    const { a, b, idB } = await duel(t);
    await place(a, b, at(0), at(x));
    a.shoot(1, w);
    assert.ok((await b.next('hit')).hp[idB] < 100);
    pass(2000);
    act(b, 'punch', { hit: false });
    await a.next('punch');
    pass(240);
    a.shoot(2, w);
    for (const p of [a, b]) {
      const parry = await p.next('parry');
      assert.equal(parry.id, idB);
      assert.ok(!parry.skipped.includes('hit'));
    }
    pass(2000);
    a.shoot(1, 0);
    assert.equal((await b.next('hit')).hp[idB], 70, 'was healed to 100, and the window is used up');
  });
}

test('a punch 0.26 s before the shot, or after it, does not parry', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  act(b, 'punch', { hit: false });
  await a.next('punch');
  pass(260);
  a.shoot(1);
  assert.equal((await b.next('hit')).hp[1], 70);
  act(b, 'punch', { hit: false });
  a.state(at(-20));
  assert.deepEqual((await b.next('s')).skipped, []);
});

test('a parry window does not protect from a miss, a punch or a shockwave', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(8), at(10));
  act(b, 'punch', { hit: false });
  await a.next('punch');
  a.shoot(0);
  assert.deepEqual(await sentTo(b, a, at(8)), ['shot']);
  act(a, 'punch', { hit: true });
  assert.equal((await b.next('hit')).hp[1], 75);
  act(a, 'slam', { fall: 20 });
  assert.equal((await b.next('hit')).hp[1], 60);
  pass(1);
});

test('a shockwave pushes and hurts a grounded opponent within 5 m, at most 15', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  // x = 8 is clear of the centre box
  const spot = (x, y = 0, dash = 0) => [x, y, 0, 0, 0, 1.8, dash, 0, 0];
  await place(a, b, spot(8), spot(12));
  act(a, 'slam', { fall: 1e9 });
  const push = await b.next('push');
  assert.deepEqual(push.skipped, ['wave']);
  assert.ok(push.v[0] > 10 && push.v[1] > 5 && push.v[2] === 0, `${push.v}`);
  const hit = await b.next('hit');
  assert.deepEqual([hit.hp[1], hit.how], [85, 'wave']);
  act(a, 'slam', { fall: 10 });
  assert.deepEqual(await sentTo(b, a, spot(8)), [], 'cooldown');
  pass(600);
  act(a, 'slam', { fall: 3 });
  assert.equal((await b.next('hit')).hp[1], 77, 'a short slam hits softer');
  // out of range, in the air, dashing, on a platform above
  for (const s of [spot(13.5), spot(11, 1.5), spot(11, 0, 1), spot(24, 6)]) {
    await place(a, b, spot(8), s);
    pass(600);
    act(a, 'slam', { fall: 10 });
    assert.deepEqual(await sentTo(b, a, spot(8)), ['wave'], `${s}`);
  }
  // too short, or the slammer is not on a floor
  await place(a, b, spot(8), spot(11));
  pass(600);
  act(a, 'slam', { fall: 1 });
  await place(a, b, spot(8, 3), spot(11));
  act(a, 'slam', { fall: 10 });
  assert.deepEqual(await sentTo(b, a, spot(8)), []);
});

test('a shockwave does not go through a wall', async (t) => {
  const { a, b } = await duel(t);
  // a 3 m wide pillar stands at x 16, z 10
  await place(a, b, at(14, 10), at(18, 10));
  act(a, 'slam', { fall: 10 });
  assert.deepEqual(await sentTo(b, a, at(14, 10)), ['wave']);
});

test('a ricochet deals 50', async (t) => {
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  act(a, 'coin', coin(0, -20));
  assert.deepEqual(await b.next('coin'), { t: 'coin', id: 0, ...coin(0, -20), skipped: [] });
  bank(a, [0]);
  assert.deepEqual((await b.next('shot')).coins, [0]);
  const hit = await b.next('hit');
  assert.deepEqual([hit.hp[1], hit.how], [50, 'coin']);
});

test('coins can be switched off in a 1v1 room, which starts the match again', async (t) => {
  const { port, a, b } = await duel(t);
  act(b, 'coins', { on: false });
  assert.equal((await a.next('coins')).on, false);
  await a.next('spawn');
  await place(a, b, at(-20), at(20));
  act(a, 'coin', coin(0, -20));
  await a.next('nocoin');
  assert.deepEqual(await sentTo(b, a, at(-20)), []);
  const one = connect(port, 'any'), two = connect(port, 'any');
  await one.next('hello');
  await two.next('hello');
  act(one, 'coins', { on: false });
  one.state(at(0));
  assert.ok(!(await two.next('s')).skipped.includes('hit'));
  const three = connect(port, 'any');
  assert.equal((await three.next('coins')).on, true, 'strangers cannot switch them off');
});

test('map and coins are locked while a 1v1 runs, and free again after it', async (t) => {
  const { a, b } = await duel(t);
  act(a, 'map', { i: 1 });
  assert.equal((await b.next('map')).i, 1, 'before both pressed Play');
  act(a, 'ready');
  act(b, 'ready');
  assert.equal((await b.next('lock')).on, true);
  await a.next('lock');
  await place(a, b, at(-20), at(20));
  for (const m of [['map', { i: 2 }], ['coins', { on: false }]]) act(a, ...m);
  assert.deepEqual(await sentTo(b, a, at(-20)), [], 'locked');
  b.ws.close();
  assert.equal((await a.next('lock')).on, false, 'the opponent left');
  act(a, 'map', { i: 2 });
  assert.equal((await a.next('map')).i, 2);
});

test('coins that were never thrown, already shot, repeated or landed add nothing', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  const miss = async (coins, why) => {
    pass(500);
    bank(a, coins);
    assert.deepEqual(await sentTo(b, a, at(-20)), ['shot'], why);
  };
  await miss([0], 'never thrown');
  await miss([], 'empty');
  await miss(['length', null, {}, 1.5], 'junk');
  act(a, 'coin', coin(1, -20));
  await b.next('coin');
  bank(b, [1]);
  assert.deepEqual((await a.next('shot')).coins, [], 'not yours');
  pass(450);
  bank(a, [1, 1, 1, 1]);
  assert.equal((await b.next('hit')).hp[1], 50, 'counts once');
  await miss([1], 'already shot');
  pass(2500);
  act(a, 'coin', coin(2, -20));
  await b.next('coin');
  pass(3000);
  await miss([2], 'landed');
  act(a, 'coin', coin(3, -20));
  await b.next('coin');
  pass(500);
  bank(a, [3], 0);
  assert.deepEqual(await sentTo(b, a, at(-20)), ['shot'], 'no line to the opponent');
});

test('the server gives one coin, back after 2.5 s, and refuses bad throws', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  const karambit = [...at(-20).slice(0, 8), 2];
  a.state(karambit);
  await b.next('s');
  act(a, 'coin', coin(0, -20));
  assert.deepEqual(await sentTo(b, a, at(-20)), [], 'only with the revolver');
  for (const bad of [{ p: [15, 1, 0] }, { v: [500, 0, 0] }, { v: [null, 0, 0] }, { i: 'x' }, { p: 'abc' }]) act(a, 'coin', { ...coin(0, -20), ...bad });
  assert.deepEqual(await sentTo(b, a, at(-20)), [], 'malformed or out of reach');
  for (let i = 0; i < 2; i++) act(a, 'coin', coin(i, -20));
  await a.next('nocoin');
  assert.deepEqual(await sentTo(b, a, at(-20)), ['coin']);
  pass(2300);
  act(a, 'coin', coin(6, -20));
  await a.next('nocoin');
  pass(200);
  act(a, 'coin', coin(7, -20));
  act(a, 'coin', coin(8, -20));
  await a.next('nocoin');
  assert.deepEqual(await sentTo(b, a, at(-20)), ['coin']);
});

test('a parry also stops a ricochet', async (t) => {
  const { a, b } = await duel(t);
  await place(a, b, at(-20), at(20));
  act(a, 'coin', coin(0, -20));
  await b.next('coin');
  act(b, 'punch', { hit: false });
  await a.next('punch');
  bank(a, [0]);
  assert.ok(!(await b.next('parry')).skipped.includes('hit'));
});

test('the dead cannot punch, slam or throw', async (t) => {
  const pass = clock(t);
  const { a, b } = await duel(t);
  await place(a, b, at(8), at(10));
  b.shoot(2);
  await a.next('hit');
  pass(500);
  b.shoot(2);
  await a.next('die');
  act(a, 'punch', { hit: true });
  act(a, 'slam', { fall: 10 });
  act(a, 'coin', coin(0, 8));
  const spawn = await b.next('spawn');
  assert.ok(!['punch', 'wave', 'coin', 'push'].some((m) => spawn.skipped.includes(m)), `${spawn.skipped}`);
});

test("the sender's clock is passed on with a state, anything else in its place is not", async (t) => {
  const { a, b } = await duel(t);
  a.send({ t: 's', s: at(1), c: 1234.5 });
  assert.equal((await b.next('s')).c, 1234.5);
  for (const c of ['x', null, [1]]) {
    a.send({ t: 's', s: at(1), c });
    assert.ok(!('c' in await b.next('s')));
  }
});

test('over the network: three strangers see each other, and who was hit', async (t) => {
  const port = await serve(t), p = [];
  for (let i = 0; i < 3; i++) { p.push(connect(port, 'any')); assert.equal((await p[i].next('hello')).id, i); }
  for (const q of p) while ((await q.next('players')).n < 3);
  p[0].state(at(-20)); p[1].state(at(20));
  const seen = [await p[2].next('s'), await p[2].next('s')];
  assert.deepEqual(seen.map((m) => m.id).sort(), [0, 1]);
  p[2].state(at(0, 20));
  await p[1].next('s');
  p[1].send({ t: 'shoot', w: 0, ends: [[0, 0, 0]], hits: 1, on: 0 });
  for (const q of p) { const hit = await q.next('hit'); assert.deepEqual([hit.by, hit.on], [1, 0]); }
  p[1].ws.close();
  for (const q of [p[0], p[2]]) assert.equal((await q.next('gone')).id, 1);
});

const MINE = [3, 5, 6];
async function armed(t) { // a has chosen other weapons and carries them
  const { port, a, b, idA, idB } = await duel(t);
  a.send({ t: 'loadout', w: MINE });
  assert.deepEqual((({ id, w }) => ({ id, w }))(await b.next('loadout')), { id: idA, w: MINE });
  await place(a, b, at(0, 0), at(0, 2));
  return { port, a, b, idA, idB };
}

// How many shots of a got through to b since the last time. Everything a sent before has arrived then.
async function shots(a, b) {
  a.state(at(0, 0));
  return (await b.next('s')).skipped.filter((type) => type === 'shot').length;
}

test('a loadout has two different guns and a melee weapon', () => {
  for (const w of [[0, 1, 2], [3, 4, 6], [5, 0, 8], [0, 1, 9]]) assert.ok(validLoadout(w), `${w}`);
  for (const w of [null, [0, 1], [0, 0, 2], [0, 1, 3], [2, 0, 1], [0, 7, 2], [0, 1.5, 2], [0, '1', 2], [0, 1, 2, 3]]) assert.ok(!validLoadout(w), `${w}`);
});

for (const [w, early, later] of [[8, 500, 300], [9, 100, 140]]) test(`${WEAPONS[w].name} hits at its own rate`, async (t) => {
  const pass = clock(t), { a, b, idB } = await duel(t);
  a.send({ t: 'loadout', w: [0, 1, w] });
  await b.next('loadout');
  await place(a, b, at(0, 0), at(0, 2));
  a.shoot(1, w);
  assert.equal((await b.next('hit')).hp[idB], 100 - WEAPONS[w].dmg);
  const counts = [];
  for (const wait of [early, later]) { pass(wait); a.shoot(0, w); counts.push(await shots(a, b)); }
  assert.deepEqual(counts, [0, 1]);
});

test('only the weapons of the own loadout can hit, and a bad loadout is ignored', async (t) => {
  const { a, b, idB } = await armed(t);
  a.send({ t: 'loadout', w: [0, 0, 2] });
  a.shoot(1, 0); // the revolver stayed at home
  a.shoot(1, 3);
  const hit = await b.next('hit');
  assert.equal(hit.hp[idB], 100 - WEAPONS[3].dmg);
});

test('a loadout changed in a fight counts from the next spawn', async (t) => {
  const pass = clock(t);
  const { a, b, idA, idB } = await armed(t);
  a.send({ t: 'ready' });
  a.send({ t: 'loadout', w: [4, 1, 2] });
  a.shoot(1, 4);
  a.shoot(1, 3);
  const hit = await b.next('hit');
  assert.equal(hit.hp[idB], 100 - WEAPONS[3].dmg);
  assert.ok(!hit.skipped.includes('loadout'));
  await a.next('hit');
  for (let i = 0; i < 2; i++) { b.shoot(2); await a.next('hit'); pass(1000); }
  await a.next('die');
  assert.deepEqual((await b.next('loadout')).w, [4, 1, 2]);
  assert.equal((await b.next('spawn')).id, idA);
});

test('an automatic rifle keeps its rate and no more', async (t) => {
  const pass = clock(t);
  const { a, b } = await armed(t);
  let through = 0;
  for (let i = 0; i < 20; i++) { a.shoot(0, 3); a.shoot(0, 3); through += await shots(a, b); pass(100); }
  assert.ok(through >= 20 && through <= 23, `${through} of 40 shots in 2 s`); // 250 ms may come early
});

test('the double barrel fires twice, then has to load', async (t) => {
  const pass = clock(t);
  const { a, b } = await armed(t);
  const fire = async (wait) => { a.shoot(0, 5); const n = await shots(a, b); pass(wait); return n; };
  assert.deepEqual([await fire(250), await fire(250), await fire(1000), await fire(450)], [1, 1, 0, 0]);
  assert.deepEqual([await fire(250), await fire(250), await fire(0)], [1, 1, 0]);
});

test('strangers carry the same guns and choose their knife', async (t) => {
  const port = await serve(t), a = connect(port, 'any'), b = connect(port, 'any');
  await a.next('spawn'); await b.next('spawn');
  a.send({ t: 'loadout', w: MINE });
  await place(a, b, at(0, 0), at(0, 2));
  a.shoot(0, 3);
  a.shoot(0, 0);
  const shot = await b.next('shot');
  assert.equal(shot.w, 0);
});

test('coins need a gun that shoots them', async (t) => {
  const { a, b } = await armed(t);
  const coin = { t: 'coin', i: 1, p: [0, 1.5, 0], v: [0, 5, 0] };
  const holding = (w) => a.state([...at(0, 0).slice(0, 8), w]);
  holding(3); a.send(coin);
  holding(4); a.send({ ...coin, i: 2 });
  assert.equal((await b.next('coin')).i, 2);
});
