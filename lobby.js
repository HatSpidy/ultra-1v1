import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { createRooms } from './public/rules.js';
import { createOverkill } from './public/overkill.js';

// Lets players join rooms through this HTTP server: ?room=code&key=secret of this browser, and &mode=overkill for that kind.
// with: the code in their link, so that friends meet in a free-for-all too. name: what the others call them.
// On Vercel several copies of this server may run, which do not know of each other. So with &peek=1 a line first hears which copy
// it has reached and who is there, and only takes a seat when it says "sit": the client looks until it has found its friends.
export function attach(server) {
  const srv = randomUUID();
  const rooms = createRooms(), overkill = createOverkill();
  const wss = new WebSocketServer({ server, maxPayload: 2048 });
  wss.on('connection', (ws, req) => {
    ws.on('error', () => ws.terminate());
    const query = new URLSearchParams(req.url.split('?')[1]), code = query.get('room') ?? '';
    if (!/^[a-z0-9]{1,12}$/.test(code)) return ws.close(4000, 'bad room');
    const where = query.get('mode') === 'overkill' ? overkill : rooms, key = query.get('key'), tag = query.get('with');
    const say = (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
    let player = null;
    const sit = () => {
      player = where.join(code, say, key, { tag, name: query.get('name') });
      if (!player) ws.close(4001, 'full');
    };
    if (query.get('peek')) say({ t: 'peek', srv, ...where.peek(code, key, tag) }); else sit();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (player) player.receive(m); else if (m?.t === 'sit') sit();
    });
    ws.on('close', (why) => player?.leave(why === 1006)); // 1006: cut off, so they may be back in a moment
  });

  // A lost connection would otherwise hold its place in the room.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.alive === undefined) continue;
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 5000);
  server.on('close', () => clearInterval(beat));
  return wss;
}
