import test from 'node:test';
import assert from 'node:assert/strict';
import { peerLink } from '../public/peer.js';

// PeerJS as far as we use it, inside one process
function network() {
  const ids = new Map();
  class Events {
    on(n, f) { ((this.f ??= {})[n] ??= []).push(f); }
    emit(n, v) { setTimeout(() => this.f?.[n]?.forEach((f) => f(v))); }
  }
  class Pipe extends Events {
    open = false;
    send(text) { assert.equal(typeof text, 'string'); this.other.emit('data', text); }
    close() { if (this.closed) return; this.closed = true; this.open = false; this.emit('close'); this.other.close(); }
  }
  return class Peer extends Events {
    pipes = [];
    constructor(id) {
      super();
      this.id = id;
      if (ids.has(id)) return void this.emit('error', { type: 'unavailable-id' });
      ids.set(id, this);
      this.emit('open', id);
    }
    connect(to) {
      const a = new Pipe(), b = new Pipe(), host = ids.get(to);
      if (!host) { this.emit('error', { type: 'peer-unavailable' }); return a; }
      a.other = b; b.other = a; a.open = b.open = true;
      this.pipes.push(a); host.pipes.push(b);
      host.emit('connection', b);
      setTimeout(() => { a.emit('open'); b.emit('open'); }, 5);
      return a;
    }
    destroy() { if (ids.get(this.id) === this) ids.delete(this.id); this.pipes.forEach((p) => p.close()); this.destroyed = true; }
  };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function join(Peer, room = 'abc') {
  const link = peerLink({ room, Peer }), got = [];
  const p = { link, got, send: (m) => link.send(JSON.stringify(m)), last: (t) => got.findLast((m) => m.t === t), code: null };
  link.onmessage = (e) => got.push(JSON.parse(e.data));
  link.onclose = (e) => { p.code = e.code; };
  await wait(60);
  return p;
}
const state = (z) => ({ t: 's', s: [0, 0, z, 0, 0, 1.8, 0, 0, 0] });

test('two browsers play a match without a server, and a third finds it full', async () => {
  const Peer = network(), a = await join(Peer), b = await join(Peer);
  assert.deepEqual([a.last('hello').id, b.last('hello').id], [0, 1]);
  assert.equal(a.last('players').n, 2);
  a.send(state(0)); b.send(state(5));
  await wait(20);
  assert.equal(a.last('s').s[2], 5);
  for (let i = 0; i < 2; i++) { a.send({ t: 'shoot', w: 0, ends: [[0, 0, 0]], hits: 2 }); await wait(600); }
  assert.equal(b.last('die').id, 1);
  assert.deepEqual(b.last('score').s, { 0: 1, 1: 0 });
  const c = await join(Peer);
  assert.equal(c.code, 4001);
  b.link.close();
  await wait(30);
  assert.equal(a.last('players').n, 1);
  a.link.close();
});

test('when the one running the room leaves, the other can take it over', async () => {
  const Peer = network(), a = await join(Peer), b = await join(Peer);
  a.link.close();
  await wait(30);
  assert.equal(b.code, 1006);
  const again = await join(Peer), friend = await join(Peer);
  assert.deepEqual([again.last('hello').id, friend.last('hello').id], [0, 1]);
  again.link.close(); friend.link.close();
});
