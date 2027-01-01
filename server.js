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
  '/peer.js': ['public/peer.js', 'text/javascript'],
  '/bot.js': ['public/bot.js', 'text/javascript'],
  '/shared.js': ['public/shared.js', 'text/javascript'],
  '/scenery.js': ['public/scenery.js', 'text/javascript'],
  '/surface.js': ['public/surface.js', 'text/javascript'],
  '/post.js': ['public/post.js', 'text/javascript'],
  '/three.module.js': ['node_modules/three/build/three.module.js', 'text/javascript'],
  '/three.core.js': ['node_modules/three/build/three.core.js', 'text/javascript'],
};
// The arena's pictures: colour, surface direction and shine (_d, _n, _a), skies and light maps.
const TEXTURES = ['damaged_concrete_floor', 'worn_corrugated_iron', 'rusty_metal_04', 'concrete_layers_02', 'metal_plate', 'asphalt_04', 'concrete_tile_facade',
  'concrete_wall_004', 'snow_02', 'stone_wall_05', 'marble_rock_02', 'marble_01', 'blue_metal_plate', 'metal_plate_02'].flatMap((t) => [`${t}_d`, `${t}_n`, `${t}_a`]);
for (const t of [...TEXTURES, 'sky_foundry', 'sky_city', 'sky_ice', 'light0', 'light1', 'light2', 'light3']) FILES[`/tex/${t}.webp`] = [`public/tex/${t}.webp`, 'image/webp'];
FILES['/tex/light.json'] = ['public/tex/light.json', 'application/json'];
FILES['/tex/CREDITS.txt'] = ['public/tex/CREDITS.txt', 'text/plain'];

export function start(port) {
  const server = http.createServer(async (req, res) => {
    const file = FILES[req.url.split('?')[0]];
    if (!file) return res.writeHead(404).end();
    try {
      const body = await readFile(new URL(file[0], import.meta.url));
      // pictures never change under the same address, light maps carry their fingerprint in it
      const picture = file[1].startsWith('image/');
      res.writeHead(200, { 'content-type': picture ? file[1] : `${file[1]}; charset=utf-8`, 'cache-control': picture ? 'public, max-age=604800' : 'no-cache' }).end(body);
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
