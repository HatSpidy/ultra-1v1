import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attach } from './lobby.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.txt': 'text/plain' };
const THREE = ['/three.module.js', '/three.core.js'];

export function start(port) {
  const server = http.createServer(async (req, res) => {
    let path = req.url.split('?')[0];
    if (path === '/') path = '/index.html';
    // plain names in public/ and public/tex/, nothing else
    if (!/^(\/tex)?\/[\w-]+(\.[\w-]+)+$/.test(path) || !TYPES[extname(path)]) return res.writeHead(404).end();
    try {
      const body = await readFile(new URL((THREE.includes(path) ? 'node_modules/three/build' : 'public') + path, import.meta.url));
      res.writeHead(200, { 'content-type': TYPES[extname(path)], 'cache-control': path.endsWith('.webp') ? 'public, max-age=604800' : 'no-cache' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  const wss = attach(server);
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
