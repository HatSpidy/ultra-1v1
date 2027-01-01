import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { MAPS } from '../public/shared.js';
import { SCENES, buildScenery, fingerprint, layout } from '../public/scenery.js';

const tex = new URL('../public/tex/', import.meta.url);
test('every map has a light map that fits it (else: node tools/bake.mjs)', () => {
  const baked = JSON.parse(readFileSync(new URL('light.json', tex), 'utf8'));
  MAPS.forEach((map, i) => assert.equal(baked[i]?.print, fingerprint(map.name, buildScenery(map)), map.name));
});
test('every surface of a map exists, and so do its pictures', () => {
  for (const map of MAPS) {
    const { surfaces, skin } = SCENES[map.name];
    for (const { color } of map.boxes) assert.ok(skin[color], `${map.name} ${color.toString(16)}`);
    for (const f of layout(buildScenery(map)).faces) assert.ok(surfaces[f.m], `${map.name} ${f.m}`);
    for (const { tex: name } of Object.values(surfaces)) if (name) for (const k of 'dna') assert.ok(existsSync(new URL(`${name}_${k}.webp`, tex)), name);
  }
});
