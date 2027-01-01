import http from 'node:http';
import { attach } from '../lobby.js';

// The game's server as a Vercel Function. server.js runs the same thing on your own computer.
const server = http.createServer((req, res) => res.writeHead(426).end('The game connects here.'));
attach(server);
export default server;
