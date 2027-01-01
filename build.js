import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

// Makes dist/: the game for plain web hosting (Vercel), where the two browsers connect to each other.
const root = new URL('.', import.meta.url);
const at = (path) => new URL(path, root);
rmSync(at('dist'), { recursive: true, force: true });
mkdirSync(at('dist'));
cpSync(at('public'), at('dist'), { recursive: true });
for (const f of ['three.module.js', 'three.core.js']) cpSync(at(`node_modules/three/build/${f}`), at(`dist/${f}`));
cpSync(at('node_modules/peerjs/dist/peerjs.min.js'), at('dist/peerjs.js'));
const page = readFileSync(at('dist/index.html'), 'utf8');
const made = page.replace('<body>', '<body data-direct>').replace('<script type="module"', '<script src="/peerjs.js"></script>\n<script type="module"');
if (!made.includes('data-direct') || !made.includes('/peerjs.js')) throw new Error('index.html changed: update build.js');
writeFileSync(at('dist/index.html'), made);
