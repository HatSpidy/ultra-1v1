import { WebSocketServer } from 'ws';
import { createRooms } from './public/rules.js';

// Lets players join rooms through this HTTP server: ?room=code&key=secret of this browser
export function attach(server) {
  const rooms = createRooms();
  const wss = new WebSocketServer({ server, maxPayload: 1024 });
  wss.on('connection', (ws, req) => {
    ws.on('error', () => ws.terminate());
    const query = new URLSearchParams(req.url.split('?')[1]), code = query.get('room') ?? '';
    if (!/^[a-z0-9]{1,12}$/.test(code)) return ws.close(4000, 'bad room');
    const player = rooms.join(code, (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }, query.get('key'));
    if (!player) return ws.close(4001, 'full');
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      player.receive(m);
    });
    ws.on('close', (why) => player.leave(why === 1006)); // 1006: cut off, so they may be back in a moment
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
