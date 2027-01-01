import * as THREE from './three.module.js';

// The material of everything in the arena: three.js' standard one plus the baked light map, reflections that
// fit the room, soft shadows of the two players, and dirt, puddles, frost or lit rooms where a surface asks for them.

export const shared = {
  eye: { value: new THREE.Vector3() }, // the player's camera
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  walls: { value: 32 }, // from the middle of the room to its walls
  baked: { value: 0 }, // 1 once the light map is there, 0: plain ambient light instead
  middle: { value: 1 }, // average baked brightness
  foeMask: { value: null }, foeMatrix: { value: new THREE.Matrix4() }, foeAt: { value: new THREE.Vector4(0, -99, 0, 0) },
  mine: { value: new THREE.Vector4(0, -99, 0, 1.8) }, // feet and height
};

const HEAD = /* glsl */`
uniform vec3 sunDir; uniform float baked, middle, walls;
uniform sampler2D foeMask; uniform mat4 foeMatrix; uniform vec4 foeAt, mine;
varying vec3 vW, vN;
float puddle = 0.0;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec2 facePoint() { return abs(vN.y) > 0.5 ? vW.xz : abs(vN.x) > 0.5 ? vW.zy : vW.xy; }

// how much sun gets past the players
float actorShadow() {
  float lit = 1.0;
  vec3 away = foeAt.xyz - vW;
  float behind = dot(away, sunDir);
  if (foeAt.w > 0.0 && behind > -0.6) {
    vec2 c = (foeMatrix * vec4(vW, 1.0)).xy;
    vec2 edge = abs(c - 0.5);
    if (max(edge.x, edge.y) < 0.49) {
      float r = 0.004 + 0.0022 * max(behind, 0.0), hidden = 0.0;
      hidden += texture2D(foeMask, c).r * 2.0;
      hidden += texture2D(foeMask, c + vec2(r, r * 0.4)).r + texture2D(foeMask, c + vec2(-r * 0.4, r)).r;
      hidden += texture2D(foeMask, c + vec2(-r, -r * 0.4)).r + texture2D(foeMask, c + vec2(r * 0.4, -r)).r;
      lit -= hidden / 6.0 * smoothstep(-0.6, 0.0, behind);
    }
  }
  // your own: a soft capsule
  vec3 a = mine.xyz + vec3(0, 0.25, 0), ba = vec3(0, mine.w - 0.5, 0), oa = vW - a;
  float oad = dot(oa, sunDir), dba = dot(sunDir, ba), baba = dot(ba, ba), oaba = dot(oa, ba);
  vec2 th = vec2(dba * oaba - oad * baba, oaba - oad * dba) / max(baba - dba * dba, 1e-4);
  th.x = max(th.x, 1e-3); th.y = clamp(th.y, 0.0, 1.0);
  float d = length(a + ba * th.y - vW - sunDir * th.x) - 0.24;
  lit *= smoothstep(-0.08, 0.1 + 0.05 * th.x, d);
  return max(lit, 0.0);
}
// darkening of the ambient light right around their bodies
float actorContact(vec4 at) {
  vec3 to = at.xyz + vec3(0, 0.45, 0) - vW;
  float d2 = dot(to, to);
  return 1.0 - 0.75 * max(0.0, dot(to, vN)) / sqrt(d2) * 0.3 / max(d2, 0.3);
}
`;

const COLOUR = /* glsl */`
vec2 fp = facePoint();
float side = 1.0 - step(0.5, abs(vN.y));
#ifdef USE_MAP
  vec4 texel = texture2D(map, vMapUv);
  #if defined(MACRO) && !defined(LOW)
    // a larger, turned copy blended in by noise hides the repeat
    vec2 big = mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.43 + 0.37;
    texel.rgb = mix(texel.rgb, texture2D(map, big).rgb, smoothstep(0.25, 0.75, noise(fp * 0.3)) * 0.8);
  #endif
  diffuseColor.rgb *= texel.rgb;
#endif
float broad = noise(fp * 0.21 + 7.0) * 0.6 + noise(fp * 0.9) * 0.4;
diffuseColor.rgb *= 1.0 + (broad - 0.5) * VARY;
#ifdef GRIME
  float run = noise(vec2(fp.x * 2.6, fp.y * 0.16)) * 0.7 + noise(vec2(fp.x * 9.0, fp.y * 0.5)) * 0.3;
  float foot = exp(-max(vW.y, 0.0) * 1.1) * (0.4 + noise(fp * 1.7));
  diffuseColor.rgb *= 1.0 - GRIME * side * (0.75 * smoothstep(0.42, 0.8, run) + 0.5 * foot);
#endif
#ifdef FROST
  float rime = noise(fp * 1.3) * 0.4 + noise(fp * 4.0) * 0.25 + noise(fp * 13.0) * 0.2 + noise(fp * 41.0) * 0.15;
  float high = side * (0.5 * exp(-max(vW.y, 0.0) * 0.7)) + (1.0 - side) * 0.14;
  #ifdef USE_MAP
    high += (0.5 - dot(texel.rgb, vec3(0.4))) * 0.25; // it settles in the joints first
  #endif
  float frost = FROST * smoothstep(0.55, 0.95, rime + high);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.8, 0.88), frost);
#endif
#ifdef WET
  if (vN.y > 0.5) puddle = smoothstep(0.6, 0.68, noise(fp * 0.17 + 3.0) * 0.62 + noise(fp * 0.6) * 0.26 + noise(fp * 2.3) * 0.12) * WET;
  diffuseColor.rgb *= 1.0 - 0.5 * puddle;
#endif
#ifdef PANELS
  vec2 cell = fp / vec2(2.5, 1.25); cell.x += 0.5 * mod(floor(cell.y), 2.0);
  vec2 gap = min(fract(cell), 1.0 - fract(cell)) * vec2(2.5, 1.25);
  vec2 blur = fwidth(fp) + 1e-4, lines = (1.0 - smoothstep(vec2(0.006), vec2(0.006) + blur * 1.2, gap)) * min(vec2(1.0), 0.02 / blur);
  float seam = max(lines.x, lines.y);
  float tone = hash(floor(cell) + 3.0);
  diffuseColor.rgb *= (0.86 + 0.24 * tone) * (1.0 - 0.75 * seam);
#endif
#ifdef ICE
  { // clear and dark with white cracks and cloudy patches
    float cloud = smoothstep(0.3, 0.8, noise(fp * 0.7) * 0.5 + noise(fp * 2.9) * 0.3 + noise(fp * 11.0) * 0.2);
    float vein = smoothstep(0.42, 0.2, dot(texel.rgb, vec3(0.333)));
    diffuseColor.rgb = mix(vec3(0.012, 0.07, 0.115), vec3(0.22, 0.42, 0.52), cloud * 0.75) + vec3(0.4, 0.5, 0.55) * vein;
  }
#endif
`;
const ROUGH = /* glsl */`
#ifdef WET
  roughnessFactor = mix(roughnessFactor * (1.0 - 0.4 * WET), 0.03, puddle);
#endif
#ifdef PANELS
  roughnessFactor = clamp(roughnessFactor * (0.8 + 0.5 * tone) + 0.4 * seam, 0.05, 1.0);
#endif
#ifdef FROST
  roughnessFactor = mix(roughnessFactor, 0.8, frost);
#endif
`;
const NORMAL = /* glsl */`
#if defined(WET) && defined(USE_NORMALMAP)
  normal = normalize(mix(normal, nonPerturbedNormal, puddle));
#endif
`;
const GLOW = /* glsl */`
#ifdef ROOM
{ // a room behind the glass: follow the view ray to its walls
  vec3 look = normalize(vW - eye), right = normalize(cross(vec3(0, 1, 0), vN));
  vec3 d = vec3(dot(look, right), look.y, max(1e-3, -dot(look, vN))), p = vec3(vRoom.xy * vSize.xy, 0.0);
  float seed = vSize.z, deep = 2.2 + 2.0 * fract(seed * 7.0);
  vec3 lo = vec3(-0.3 - fract(seed * 13.0), -0.8, 0.0), hi = vec3(vSize.x + 0.3 + fract(seed * 17.0), vSize.y + 0.35, deep);
  vec3 far = (mix(lo, hi, step(0.0, d)) - p) / d;
  float t = min(min(far.x, far.y), far.z);
  vec3 h = p + d * t, bulb = vec3((lo.x + hi.x) * 0.5, hi.y - 0.2, deep * 0.55);
  float shade = 0.75 / (0.7 + dot(h - bulb, h - bulb) * 0.35);
  if (far.y <= t && d.y > 0.0) shade = 0.5 + 2.5 * smoothstep(0.5, 0.35, abs(h.z - deep * 0.55)) * smoothstep(0.9, 0.7, abs(h.x - bulb.x)); // ceiling light
  if (far.y <= t && d.y < 0.0) shade *= 0.45;
  if (far.z <= t) { // shelves and pictures
    vec2 q = floor(h.xy * vec2(1.3, 1.7) + seed * 9.0);
    shade *= 0.45 + 0.75 * hash(q + seed);
  }
  float drop = fract(seed * 23.0) * 0.9 * step(0.45, fract(seed * 31.0)); // a blind, partly down
  if (1.0 - vRoom.y < drop) shade = 0.42 + 0.16 * sin(vRoom.y * vSize.y * 90.0) * smoothstep(0.03, 0.0, fwidth(vRoom.y * vSize.y));
  vec2 rim = min(vRoom, 1.0 - vRoom) * vSize.xy;
  float bar = step(0.07, min(rim.x, rim.y)) * step(0.035, abs(vRoom.x - 0.5) * vSize.x);
  totalEmissiveRadiance += vColor.rgb * shade * bar;
  diffuseColor.rgb = mix(vec3(0.05), vec3(0.01), bar);
  roughnessFactor = mix(0.5, 0.06, bar);
}
#endif
#ifdef TOWER
if (abs(vN.y) < 0.5) {
  vec2 q = fp / vec2(1.7, 3.3), id = floor(q), f = fract(q);
  float fade = clamp(1.0 - max(fwidth(q.x), fwidth(q.y)) * 0.9, 0.0, 1.0);
  float on = step(0.6, hash(id + floor(vN.xz * 9.0))) * (0.35 + 0.65 * step(0.4, hash(vec2(id.y, 4.0)))) ;
  vec3 tint = mix(vec3(1.0, 0.62, 0.3), vec3(0.6, 0.8, 1.0), step(0.62, hash(id * 1.7)));
  float pane = step(0.18, f.x) * step(f.x, 0.84) * step(0.25, f.y) * step(f.y, 0.8);
  totalEmissiveRadiance += tint * mix(0.13, on * pane * (0.35 + 0.9 * hash(id + 5.0)), fade);
}
#endif
`;

const swap = (text, from, to) => {
  if (!text.includes(from)) console.warn('surface.js: three.js changed, missing', from.slice(0, 60));
  return text.replace(from, () => to);
};
const { ShaderChunk } = THREE;
let begin = swap(ShaderChunk.lights_fragment_begin, 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap', 'directLight.color *= actorShadow();\n\t\tdirectLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap');
begin = swap(begin, 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );', 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * ( 1.0 - baked );');
// the same for its shine: the reflections below know better
begin = swap(begin, 'vec3 radiance = getIndirectLightRadiance( reflect( - geometryViewDir, radianceNormal ), radianceNormal, material.roughness );', 'vec3 radiance = vec3(0.0);');
let maps = swap(ShaderChunk.lights_fragment_maps, 'irradiance += lightMapIrradiance;', 'irradiance += lightMapIrradiance * baked;');
maps = swap(maps, 'irradiance += getIBLIrradiance( geometryNormal );', '');
// corners the light map shows as dark do not reflect the open sky either
maps = swap(maps, 'radiance += iblRadiance;', `
  float open = 0.5;
  #ifdef USE_LIGHTMAP
    open = mix(0.5, clamp(dot(lightMapIrradiance, vec3(0.3, 0.5, 0.2)) / middle * 0.9 + 0.08, 0.0, 1.0), baked);
  #endif
  float contact = actorContact(foeAt) * actorContact(mine);
  irradiance *= contact;
  radiance += iblRadiance * mix(open, min(1.0, 0.3 + open), puddle);`);
// the reflections were captured in the middle of the room: aim them at what is really there
const reflections = swap(ShaderChunk.envmap_physical_pars_fragment, 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );', `
  reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
  vec3 wall = (mix(vec3(-walls, -0.1, -walls), vec3(walls, 60.0, walls), step(0.0, reflectVec)) - vW) / (reflectVec + step(abs(reflectVec), vec3(1e-4)) * 1e-4);
  reflectVec = normalize(vW + reflectVec * min(min(wall.x, wall.y), wall.z) - vec3(0.0, CAPTURE, 0.0));`);

export const CAPTURE = 5; // height the reflections are captured from

export function surfaceMaterial(def, low) {
  const flat = !def.tex && !def.draw;
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(...def.tint), roughness: def.rough ?? 1, metalness: def.metal ?? 0, vertexColors: !!def.window,
  });
  m.defines = { ...m.defines, VARY: (def.macro ?? 0.35).toFixed(2), CAPTURE: CAPTURE.toFixed(1) };
  const f = (v) => Number(v).toFixed(2);
  if (def.macro) m.defines.MACRO = '';
  if (def.grime) m.defines.GRIME = f(def.grime);
  if (def.frost) m.defines.FROST = f(def.frost);
  if (def.wet) m.defines.WET = f(def.wet);
  if (def.panels) m.defines.PANELS = '';
  if (def.window) m.defines.ROOM = '';
  if (def.ice) m.defines.ICE = '';
  if (def.tower) m.defines.TOWER = '';
  if (low) m.defines.LOW = '';
  if (!flat) m.normalScale.setScalar(def.bump ?? 1);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = swap(s.vertexShader, '#include <common>', `#include <common>
      varying vec3 vW, vN;
      #ifdef ROOM
        attribute vec2 local; attribute vec3 room; varying vec2 vRoom; varying vec3 vSize;
      #endif`);
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
      vW = position; vN = normal;
      #ifdef ROOM
        vRoom = local; vSize = room;
      #endif`);
    let t = s.fragmentShader;
    t = swap(t, '#include <common>', `#include <common>
      uniform vec3 eye;
      #ifdef ROOM
        varying vec2 vRoom; varying vec3 vSize;
      #endif`);
    t = swap(t, '#include <envmap_physical_pars_fragment>', HEAD + reflections);
    t = swap(t, '#include <map_fragment>', COLOUR);
    t = swap(t, '#include <color_fragment>', '');
    t = swap(t, '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + ROUGH);
    t = swap(t, '#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + NORMAL);
    t = swap(t, '#include <emissivemap_fragment>', GLOW);
    t = swap(t, '#include <lights_fragment_begin>', begin);
    t = swap(t, '#include <lights_fragment_maps>', maps);
    s.fragmentShader = t;
  };
  m.customProgramCacheKey = () => JSON.stringify(m.defines);
  return m;
}
