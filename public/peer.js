import { createRooms } from './rules.js';

// A match between two browsers without a game server of our own, for plain web hosting such as Vercel.
// The first one into a room runs its rules, the other connects straight to them. Looks like a WebSocket to the game.
// PeerJS's public server only introduces the two to each other.
const SILENT = 15; // seconds without a word before the other is taken for gone

// Counts seconds of silence in ticks, so a page that froze while loading does not blame the other side for it.
function watch(gone) {
  let n = 0;
  const timer = setInterval(() => { if (++n > SILENT) { clearInterval(timer); gone(); } }, 1000);
  return { heard() { n = 0; }, stop() { clearInterval(timer); } };
}

export function peerLink({ room, Peer = globalThis.Peer }) {
  const link = { readyState: 0, send() {} };
  const address = `ultra-1v1-${room}`;
  let peer, leaveAll = () => {};
  const close = (code) => {
    if (link.readyState === 3) return;
    link.readyState = 3;
    leaveAll();
    peer?.destroy();
    link.onclose?.({ code });
  };
  link.close = () => close(1000);
  const open = () => { link.readyState = 1; };
  const show = (data) => { if (link.readyState === 1) link.onmessage?.({ data }); };

  function host() {
    const rooms = createRooms();
    open();
    // handed over later, as a network would
    const me = rooms.join(room, (m) => { const data = JSON.stringify(m); setTimeout(show, 0, data); });
    link.send = (text) => { if (link.readyState === 1) me.receive(JSON.parse(text)); };
    const guests = new Set();
    leaveAll = () => { guests.forEach((end) => end()); me.leave(); };
    peer.on('connection', (c) => {
      let player, quiet, beat;
      const end = () => { quiet?.stop(); clearInterval(beat); guests.delete(end); player?.leave(); player = null; c.close(); };
      c.on('open', () => {
        player = rooms.join(room, (m) => { if (c.open) c.send(JSON.stringify(m)); });
        if (!player) { c.send('full'); setTimeout(() => c.close(), 1000); return; }
        guests.add(end);
        beat = setInterval(() => { if (c.open) c.send('0'); }, 2000);
        quiet = watch(end);
      });
      c.on('data', (text) => {
        if (!player || typeof text !== 'string' || text.length > 1024) return;
        quiet.heard();
        let m;
        try { m = JSON.parse(text); } catch { return; }
        if (m) player.receive(m);
      });
      c.on('close', end);
      c.on('error', end);
    });
    // losing the introducer does not end a match, but nobody new could find the room
    peer.on('disconnected', () => { if (link.readyState === 1) setTimeout(() => { if (link.readyState === 1 && !peer.destroyed) peer.reconnect(); }, 2000); });
  }

  function guest() {
    peer = new Peer(`${address}-${Math.random().toString(36).slice(2, 12)}`);
    const wait = setTimeout(close, 15000, 4002); // found, but no way through
    let quiet, beat;
    leaveAll = () => { clearTimeout(wait); quiet?.stop(); clearInterval(beat); };
    peer.on('error', (e) => { if (link.readyState === 0) close(e.type === 'peer-unavailable' ? 1006 : e.type === 'network' ? 4003 : 4002); });
    peer.on('open', () => {
      const c = peer.connect(address, { reliable: true, serialization: 'raw' });
      c.on('open', () => {
        clearTimeout(wait);
        open();
        quiet = watch(() => close(1006));
        link.send = (text) => { if (c.open) c.send(text); };
        beat = setInterval(() => link.send('0'), 2000); // still here, even while dead or in the menu
      });
      c.on('data', (text) => { quiet?.heard(); if (text === 'full') close(4001); else if (text !== '0') show(text); });
      c.on('close', () => close(1006));
      c.on('error', () => close(1006));
    });
  }

  setTimeout(() => {
    if (link.readyState) return;
    peer = new Peer(address);
    const first = peer;
    peer.on('open', () => { if (link.readyState === 0) host(); });
    peer.on('error', (e) => {
      if (peer !== first) return;
      if (e.type === 'unavailable-id' && link.readyState === 0) { first.destroy(); guest(); } // somebody is here already
      else if (link.readyState === 0) close(4003);
    });
  });
  return link;
}
