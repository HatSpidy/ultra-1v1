import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createRooms } from './public/rules.js';

// Only these files are ever served.
const FILES = {
  '/': ['public/index.html', 'text/html'],
  '/game.js': ['public/game.js', 'text/javascript'],
  '/view.js': ['public/view.js', 'text/javascript'],
  '/camera.js': ['public/camera.js', 'text/javascript'],
  '/snapshots.js': ['public/snapshots.js', 'text/javascript'],
  '/hud.js': ['public/hud.js', 'text/javascript'],
  '/arena.js': ['public/arena.js', 'text/javascript'],
  '/viewmodel.js': ['public/viewmodel.js', 'text/javascript'],
  '/weapons.js': ['public/weapons.js', 'text/javascript'],
  '/sculpt.js': ['public/sculpt.js', 'text/javascript'],
  '/hands.js': ['public/hands.js', 'text/javascript'],
  '/body.js': ['public/body.js', 'text/javascript'],
  '/foeparts.js': ['public/foeparts.js', 'text/javascript'],
  '/ragdoll.js': ['public/ragdoll.js', 'text/javascript'],
  '/effects.js': ['public/effects.js', 'text/javascript'],
  '/particles.js': ['public/particles.js', 'text/javascript'],
  '/karambit.js': ['public/karambit.js', 'text/javascript'],
  '/sfx.js': ['public/sfx.js', 'text/javascript'],
  '/rules.js': ['public/rules.js', 'text/javascript'],
  '/store.js': ['public/store.js', 'text/javascript'],
  '/bot.js': ['public/bot.js', 'text/javascript'],
  '/shared.js': ['public/shared.js', 'text/javascript'],
  '/three.module.js': ['node_modules/three/build/three.module.js', 'text/javascript'],
  '/three.core.js': ['node_modules/three/build/three.core.js', 'text/javascript'],
};

export function start(port) {
  const server = http.createServer(async (req, res) => {
    const file = FILES[req.url.split('?')[0]];
    if (!file) return res.writeHead(404).end();
    try {
      const body = await readFile(new URL(file[0], import.meta.url));
      res.writeHead(200, { 'content-type': `${file[1]}; charset=utf-8`, 'cache-control': 'no-cache' }).end(body);
    } catch (e) {
      console.error(e);
      res.writeHead(500).end();
    }
  });

  const rooms = createRooms();
  const wss = new WebSocketServer({ server, maxPayload: 1024 });
  wss.on('connection', (ws, req) => {
    ws.on('error', () => ws.terminate());
    const code = new URLSearchParams(req.url.split('?')[1]).get('room') ?? '';
    if (!/^[a-z0-9]{1,12}$/.test(code)) return ws.close(4000, 'bad room');
    const player = rooms.join(code, (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); });
    if (!player) return ws.close(4001, 'full');
    ws.alive = ws.joined = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      player.receive(m);
    });
    ws.on('close', player.leave);
  });

  // A lost connection would otherwise hold its place in the room.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.joined) continue;
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 5000);
  server.on('close', () => clearInterval(beat));

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => resolve({ port: server.address().port, close: () => { wss.clients.forEach((c) => c.terminate()); server.close(); } }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port } = await start(Number(process.env.PORT) || 3000);
  console.log(`This computer:  http://localhost:${port}`);
  for (const a of Object.values(os.networkInterfaces()).flat()) {
    if (a.family === 'IPv4' && !a.internal) console.log(`Same network:   http://${a.address}:${port}`);
  }
}
