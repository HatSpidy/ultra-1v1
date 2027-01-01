import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createOverkill } from '../public/overkill.js';
import { CARDS, MATCH, stats } from '../public/cards.js';
import { MAPS, clear } from '../public/shared.js';

// an open place on the map, 16 m long: all positions below are counted from it
const { boxes, half } = MAPS[MATCH.map];
let X, Z;
scan: for (X = -half + 3; X < half; X += 2) for (Z = -half + 3; Z < half - 20; Z += 2) {
  if ([-1, 0, 2].every((x) => clear([X + x, 1, Z - 1], [X + x, 1, Z + 16], boxes) && clear([X + x, 1.6, Z + 16], [X + x, 1.6, Z - 1], boxes))) break scan;
}
const id = (name) => CARDS.findIndex((c) => c.name === name);
// n players of one room on a clock that only moves when told to
function table(t, n) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1e6 });
  t.after(() => mock.timers.reset());
  const game = createOverkill();
  const sit = () => {
    const log = [], seat = game.join('x', (m) => log.push(structuredClone(m)), `k${Math.random()}`);
    return { ...seat, log, say: (t, m) => seat.receive({ t, ...m }), last: (t) => log.findLast((m) => m.t === t), all: (t) => log.filter((m) => m.t === t),
      at: (x, z, more = {}) => seat.receive({ t: 's', s: [X + x, 0, Z + z, 0, 0, 1.8, more.dash ?? 0, 0, 4] }) };
  };
  return { players: Array.from({ length: n }, sit), sit, wait: (ms) => { for (let i = 0; i < ms; i += 50) mock.timers.tick(50); } };
}
const room = (p) => p.last('room');
// a started match with the wanted cards in hand. hands: names per player
function match(t, n, hands, teams) {
  const g = table(t, n), { players } = g;
  const want = hands.map((h) => h.map(id));
  players.forEach((p, i) => p.say('team', { i: teams?.[i] ?? i % 2 }));
  // the offers are dealt with Math.random: steer it so the first card on offer is the wanted one
  const real = Math.random;
  const steer = (c) => { let first = true; Math.random = () => { if (first) { first = false; return (c + 0.5) / CARDS.length; } return 0.01; }; };
  const plain = CARDS.findIndex((c) => c.name === 'Quickshot');
  const q = players.map((_, i) => [...want[i], plain, plain, plain].slice(0, MATCH.start));

  Math.random = (() => { let k = 0; const firsts = q.map((h) => h[0]); return () => { const r = k % 3 === 0 ? (firsts[Math.floor(k / 3)] + 0.5) / CARDS.length : 0.01; k++; return r; }; })();
  players.forEach((p) => p.say('ready', { on: true }));
  players.forEach((p, i) => { for (let j = 1; j <= MATCH.start; j++) { if (q[i][j] !== undefined) steer(q[i][j]); p.say('card', { i: 0 }); } });
  Math.random = real;
  players.forEach((p, i) => assert.deepEqual(room(players[0]).players[i].cards, q[i], `hand of ${i}`));
  g.go = () => { players.forEach((p, i) => p.at(0, i * 5)); g.wait(MATCH.countdown * 1000); players.forEach((p, i) => p.at(0, i * 5)); };
  g.n = 0;
  g.hit = (a, b, { head = 0, air = 0, bullets = 1 } = {}) => {
    const n = g.n++, from = players.indexOf(a) * 5, to = players.indexOf(b);
    a.say('fire', { n, o: [X, 1.6, Z + from], d: [0, 0, to * 5 > from ? 1 : -1], seed: n });
    a.say('land', { n, b: Array(bullets).fill([to, head, air, X, 1, Z + to * 5]) });
  };
  return g;
}

test('teams: choosing, full ones, sizes, and nobody starts alone', (t) => {
  const { players: [a, b, c], wait } = table(t, 3);
  a.say('team', { i: 0 }); b.say('team', { i: 0 });
  a.say('size', { n: 1 });
  assert.deepEqual(room(a).players.map((p) => p.team), [0, null, null], 'the second one has no place any more');
  b.say('team', { i: 0 });
  assert.equal(room(a).players[1].team, null, 'full');
  b.say('team', { i: 2 });
  a.say('ready', { on: true }); b.say('ready', { on: true });
  assert.equal(room(a).phase, 'lobby', 'the third one is still choosing');
  c.say('ready', { on: true });
  assert.equal(room(a).players[2].team, 1, 'put where there is space');
  assert.equal(room(a).phase, 'pick');
  wait(100);
});
test('one team alone cannot start', (t) => {
  const { players: [a, b] } = table(t, 2);
  a.say('team', { i: 1 }); b.say('team', { i: 1 });
  a.say('ready', { on: true }); b.say('ready', { on: true });
  assert.equal(room(a).phase, 'lobby');
});
test('three cards each, one at a time, then the round begins', (t) => {
  const { players: [a, b] } = table(t, 2);
  for (const p of [a, b]) p.say('ready', { on: true });
  assert.equal(a.last('offer').left, 3);
  assert.equal(new Set(a.last('offer').cards).size, 3);
  const taken = [];
  for (let i = 0; i < 5; i++) { if (a.last('offer').left) taken.push(a.last('offer').cards[1]); a.say('card', { i: 1 }); }
  assert.deepEqual(room(a).players[0].cards, taken);
  assert.equal(taken.length, 3, 'not more');
  assert.equal(room(a).phase, 'pick', 'the other one is still choosing');
  for (let i = 0; i < 3; i++) b.say('card', { i: 0 });
  assert.equal(room(a).phase, 'fight');
  assert.equal(a.last('spawn').max !== undefined, true);
});
test('whoever does not choose in time gets cards by chance', (t) => {
  const { players: [a, b], wait } = table(t, 2);
  for (const p of [a, b]) p.say('ready', { on: true });
  wait(MATCH.pickTime * 1000 + 100);
  assert.equal(room(a).phase, 'fight');
  assert.ok(room(a).players.every((p) => p.cards.length === 3));
});
test('the winners get three more cards on top, and the match ends after 5 rounds with the cards gone', (t) => {
  const g = match(t, 2, [['Combine', 'Combine', 'Combine'], ['Quickshot']]), { players: [a, b], wait } = g;
  let k = 0;
  t.mock.method(Math, 'random', () => (k++ % 3 ? 0.01 : (id('Quickshot') + 0.5) / CARDS.length)); // always the same card, which leaves the damage alone
  for (let r = 1; r <= MATCH.wins; r++) {
    g.go();
    g.hit(a, b);
    assert.equal(a.last('fallen').id, 1);
    assert.deepEqual(room(a).wins, [r, 0, 0]);
    if (r === MATCH.wins) break;
    wait(MATCH.after * 1000);
    assert.equal(room(a).phase, 'pick');
    assert.equal(b.last('offer').left, 0, 'nothing for the losers');
    for (let i = 0; i < 3; i++) a.say('card', { i: 0 });
    assert.equal(room(a).players[0].cards.length, 3 + 3 * r);
    assert.equal(room(a).players[1].cards.length, 3);
  }
  assert.equal(room(a).phase, 'end');
  wait(7100);
  assert.equal(room(a).phase, 'lobby');
  assert.deepEqual(room(a).players.map((p) => p.cards), [[], []]);
});
test('a cold aura slows whoever stands in it, without a flood of messages', (t) => {
  const g = match(t, 2, [['Chilling Aura'], ['Quickshot']]), { players: [a, b], wait } = g, slow = () => b.all('fx').filter((m) => m.kind === 'slow' && m.on === 1).length;
  g.go();
  wait(3000);
  assert.ok(slow() >= 3 && slow() <= 7, `${slow()} messages`);
  const then = slow();
  b.at(0, 14);
  wait(2000);
  assert.ok(slow() <= then + 1, 'out of it');
});
test('no friendly fire, and the round goes on while one of a team lives', (t) => {
  const g = match(t, 4, [['Combine', 'Combine', 'Combine'], ['Quickshot'], ['Quickshot'], ['Quickshot']]), { players: [a, b, c, d] } = g;
  g.go();
  g.hit(a, c);
  assert.equal(a.last('hurt'), undefined);
  a.say('reload'); g.wait(1600);
  g.hit(a, b);
  assert.equal(room(a).phase, 'fight');
  a.say('reload'); g.wait(1600);
  g.hit(a, d);
  assert.equal(room(a).phase, 'after');
  assert.equal(c.last('round').won, 0);
});
test('nobody is hurt before the countdown is over, and the magazine is counted', (t) => {
  const g = match(t, 2, [['Healthy'], ['Fortified', 'Fortified', 'Fortified']]), { players: [a, b] } = g;
  a.at(0, 0); b.at(0, 5);
  g.hit(a, b);
  assert.equal(b.last('fire'), undefined);
  g.go();
  for (let i = 0; i < 9; i++) { g.hit(a, b); g.wait(400); }
  assert.equal(b.all('fire').length, 6);
  a.say('reload'); g.hit(a, b);
  assert.equal(b.all('fire').length, 6, 'not while loading');
  g.wait(1500); g.hit(a, b);
  assert.equal(b.all('fire').length, 7);
});
test('a shield stops bullets and sets off the cards', (t) => {
  const g = match(t, 2, [['Combine', 'Combine', 'Combine'], ['Shockwave', 'Lockdown', 'Duplicator']]), { players: [a, b] } = g;
  g.go();
  b.say('shield');
  assert.ok(a.last('push'), 'blown away');
  assert.equal(a.last('fx').kind, 'lock');
  assert.equal(a.last('power').kinds.blast, 7);
  g.hit(a, b);
  assert.equal(b.last('fire'), undefined, 'the gun is locked');
  g.wait(750);
  assert.equal(a.all('shield').length, 2, 'a second time');
  b.say('shield');
  assert.equal(a.all('shield').length, 2, 'not again before it has recovered');
});
test('a bullet into a shield does nothing', (t) => {
  const g = match(t, 2, [['Burning', 'Combine', 'Combine'], ['Quickshot']]), { players: [a, b] } = g;
  g.go(); b.say('shield'); g.hit(a, b);
  assert.ok(a.last('block')); assert.equal(a.last('hurt'), undefined); assert.equal(a.last('fx'), undefined);
});
test('fire and poison go on by themselves', (t) => {
  for (const [name, kind] of [['Burning', 'burn'], ['Poison', 'poison']]) {
    const g = match(t, 2, [[name], ['Fortified', 'Fortified', 'Fortified']]), { players: [a, b] } = g;
    g.go(); g.hit(a, b);
    const first = a.all('hurt').length;
    assert.equal(first, kind === 'poison' ? 0 : 1);
    g.wait(4000);
    const ticks = a.all('hurt').filter((h) => h.kind === kind);
    assert.ok(ticks.length > 5, `${name} ${ticks.length}`);
    if (kind === 'poison') assert.ok(Math.abs(b.last('spawn').max - a.last('hurt').hp[1] - stats(room(a).players[0].cards).dmg) <= 1, 'as much in total as the bullet');
    const n = a.all('hurt').length; g.wait(2000);
    assert.equal(a.all('hurt').length, n, 'and it ends');
    mock.timers.reset();
  }
});
test('lifesteal heals, explosions reach the one next to it, slow, stun and push are told', (t) => {
  const g = match(t, 4, [['Lifestealer', 'Detonation', 'Frozen'], ['Electric', 'Propulsion'], ['Quickshot'], ['Fortified', 'Fortified', 'Fortified']]), { players: [a, b, , d] } = g;
  g.go(); b.at(0, 3); d.at(1.5, 3); a.at(0, 0);
  a.say('fire', { n: 900, o: [X, 1.6, Z + 0], d: [0, 0, 1], seed: 1 });
  a.say('land', { n: 900, b: [[1, 0, 0.1, X, 1, Z + 3]] });
  assert.ok(a.all('hurt').some((h) => h.on === 1 && h.kind === 'shot'));
  assert.ok(a.all('hurt').some((h) => h.on === 3 && h.kind === 'boom'));
  assert.ok(a.all('fx').some((f) => f.kind === 'slow'));
  b.say('fire', { n: 1, o: [X, 1.6, Z + 3], d: [0, 0, -1], seed: 1 });
  b.say('land', { n: 1, b: [[0, 0, 0.1, X, 1, Z]] });
  assert.ok(a.last('push'));
  assert.ok(a.all('fx').some((f) => f.kind === 'stun' && f.on === 0));
  const hurt = a.last('hurt').hp[0];
  g.wait(1000);
  a.say('fire', { n: 901, o: [X, 1.6, Z + 0], d: [0, 0, 1], seed: 1 });
  a.say('land', { n: 901, b: [[1, 0, 0.1, X, 1, Z + 3]] });
  assert.ok(a.last('hurt').hp[0] > hurt, 'healed');
});
test('saw, healing zone and charged bullet', (t) => {
  const g = match(t, 2, [['Saw', 'Restoration', 'Overcharged'], ['Fortified', 'Fortified', 'Fortified']]), { players: [a, b] } = g;
  g.go(); b.at(0, 2); a.say('shield'); g.wait(1000);
  assert.ok(a.all('hurt').some((h) => h.kind === 'saw'));
  b.say('fire', { n: 1, o: [X, 1.6, Z + 2], d: [0, 0, -1], seed: 1 });
  b.say('land', { n: 1, b: [[0, 0, 0.1, X, 1, Z]] });
  g.wait(700);
  assert.ok(a.last('heal'));
  const powers = a.all('power').length;
  g.hit(a, b);
  assert.equal(a.all('power').length, powers + 1);
  assert.equal(a.last('power').held, false);
});
test('a free shot of Aimbot needs no ammunition and is not for ever', (t) => {
  const g = match(t, 2, [['Aimbot'], ['Quickshot']]), { players: [a, b] } = g;
  g.go(); a.say('shield');
  for (let i = 0; i < 3; i++) a.say('fire', { n: 50 + i, o: [X, 1.6, Z + 0], d: [0, 0, 1], seed: 1, free: true });
  assert.equal(b.all('fire').length, 2, 'one free, one from the gun');
});
test('storm: no round lasts for ever', (t) => {
  const g = match(t, 2, [['Fortified', 'Fortified', 'Fortified'], ['Quickshot']]), { players: [a] } = g;
  g.go(); g.wait((MATCH.storm + 60) * 1000);
  assert.ok(room(a).round > 1 || room(a).phase !== 'fight');
});
test('going back to the menu takes the cards, and a team alone ends the match', (t) => {
  const g = match(t, 4, [['Saw'], ['Saw'], ['Saw'], ['Saw']]), { players: [a, b, c] } = g;
  g.go(); c.say('quit');
  assert.deepEqual([room(a).players[2].team, room(a).players[2].cards, room(a).phase], [null, [], 'fight']);
  c.say('team', { i: 0 });
  assert.equal(room(a).players[2].alive, false, 'waits for the next round');
  b.say('quit'); g.players[3].say('quit');
  assert.equal(room(a).phase, 'lobby');
  assert.deepEqual(room(a).players.map((p) => p.cards.length), [0, 0, 0, 0]);
});
test('a cut line keeps the seat and the cards', (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1e6 });
  t.after(() => mock.timers.reset());
  const game = createOverkill(), log = [], other = [];
  const a = game.join('x', (m) => log.push(m), 'me'), b = game.join('x', (m) => other.push(m), 'you');
  a.receive({ t: 'ready', on: true }); b.receive({ t: 'ready', on: true });
  a.receive({ t: 'card', i: 0 });
  a.leave(true);
  const again = [];
  const back = game.join('x', (m) => again.push(m), 'me');
  assert.ok(again[0].kept);
  assert.equal(again.findLast((m) => m.t === 'offer').left, 2);
  back.receive({ t: 'card', i: 0 });
  back.leave(true); mock.timers.tick(3100);
  assert.equal(other.findLast((m) => m.t === 'room').phase, 'lobby');
});
test('nine players fit, the tenth does not, and nonsense is ignored', (t) => {
  const { players, sit } = table(t, 9);
  assert.equal(players.length, 9);
  assert.equal(sit().receive, undefined);
  const [a] = players;
  for (const m of [null, {}, { t: 'fire' }, { t: 'land', n: 1, b: 'x' }, { t: 'team', i: 9 }, { t: 'size', n: 50 }, { t: 'card', i: -1 }, { t: 's', s: [1] }, { t: 'fire', n: 1, o: [0, 0, 0], d: [0, 0, 9], seed: 1 }]) a.receive(m);
});
