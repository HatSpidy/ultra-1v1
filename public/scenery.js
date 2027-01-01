// What each map is made of: surfaces, light and decoration. Plain data without DOM or three.js,
// because tools/bake.mjs computes the light map from exactly the same parts.
// Nothing here is solid: collision comes only from the boxes in shared.js.

// tex: files in tex/. size: metres per repeat. tint and albedo are linear colours, albedo is the average.
// rough and metal multiply the texture, or are the value itself when there is no texture.
const S = (tex, size, tint, albedo, extra) => ({ tex, size, tint, albedo: albedo.map((v, i) => v * tint[i]), rough: 1, metal: 1, bump: 1, ...extra });
const plain = (tint, rough, metal, extra) => ({ size: 2, tint, albedo: tint, rough, metal, bump: 1, ...extra });
const steel = S('metal_plate_02', 3, [0.8, 0.8, 0.85], [0.228, 0.195, 0.169]);
const dark = plain([0.035, 0.035, 0.04], 0.55, 0.4);
const LAMP = { emissive: true, albedo: [0, 0, 0], tint: [1, 1, 1], size: 1 };

// sky.lift bends the picture so its low sun and clouds stand higher, sky.from leaves out its bottom part, sky.tint recolours it. sun.at points towards the sun.
// ambient: fallback and opponent light [above, below]. haze: fog colour, start, end.
export const SCENES = {
  'HELL FOUNDRY': {
    wall: 15, accent: [1, 0.42, 0.1],
    sky: { file: 'sky_foundry', turn: -1.889, lift: 1.4, power: 0.27 },
    sun: { at: [-0.62, 0.62, 0.42], color: [1, 0.7, 0.46], power: 6.2 },
    ambient: [[0.78, 0.7, 0.74], [0.46, 0.29, 0.2]], haze: [[0.17, 0.085, 0.055], 30, 320], exposure: 1.1,
    surfaces: {
      floor: S('damaged_concrete_floor', 6, [0.68, 0.78, 0.94], [0.201, 0.153, 0.113], { macro: 0.5, wet: 0.45 }),
      wall: S('worn_corrugated_iron', 4, [0.62, 0.66, 0.62], [0.205, 0.199, 0.192], { grime: 0.6 }),
      plate: S('rusty_metal_04', 4, [1.5, 1.35, 1.3], [0.106, 0.074, 0.056], { grime: 0.4 }),
      concrete: S('concrete_layers_02', 4, [0.78, 0.8, 0.84], [0.268, 0.259, 0.244], { grime: 0.5 }),
      tread: S('metal_plate', 1.4, [0.75, 0.72, 0.85], [0.254, 0.193, 0.109], { macro: 0.5 }),
      steel, dark, lamp: LAMP,
      hazard: plain([0.8, 0.8, 0.8], 0.6, 0, { draw: 'hazard', size: 1.2, albedo: [0.4, 0.28, 0.05] }),
      red: plain([0.32, 0.04, 0.025], 0.5, 0, { grime: 0.5 }),
      pipe: plain([0.3, 0.1, 0.05], 0.55, 0.3, { grime: 0.5 }),
    },
    // colour in shared.js -> [sides, top]
    skin: { 0x3a2226: ['floor', 'floor'], 0x4a1518: ['wall', 'steel'], 0xa8352a: ['plate', 'tread'], 0x6d6a75: ['concrete', 'concrete'], 0x8a4a2f: ['steel', 'tread'], 0xc9892f: ['plate', 'tread'] },
  },
  'NEON CITY': {
    wall: 24, accent: [0.1, 0.8, 1],
    sky: { file: 'sky_city', turn: -0.752, lift: 1, from: 0.17, power: 0.075 },
    sun: { at: [0.5, 0.56, -0.42], color: [0.5, 0.68, 1], power: 1.3 },
    ambient: [[0.6, 0.68, 0.95], [0.42, 0.34, 0.46]], haze: [[0.022, 0.024, 0.055], 30, 260], exposure: 1.6,
    surfaces: {
      floor: S('asphalt_04', 5, [0.75, 0.78, 0.85], [0.102, 0.1, 0.097], { macro: 0.4, wet: 1 }),
      wall: S('concrete_tile_facade', 4, [1, 1, 1.05], [0.137, 0.14, 0.151], { grime: 0.4 }),
      concrete: S('concrete_wall_004', 4, [0.62, 0.62, 0.7], [0.31, 0.301, 0.261], { grime: 0.6 }),
      facade: S('concrete_tile_facade', 3, [0.8, 0.85, 1.1], [0.137, 0.14, 0.151], { grime: 0.4 }),
      roof: S('asphalt_04', 4, [1.3, 1.3, 1.4], [0.102, 0.1, 0.097], { wet: 0.7 }),
      steel, dark, lamp: LAMP,
      shutter: S('worn_corrugated_iron', 3, [0.45, 0.5, 0.6], [0.205, 0.199, 0.192], { grime: 0.5 }),
      trim: plain([0.55, 0.56, 0.6], 0.45, 0, { grime: 0.3 }),
      paint: plain([0.5, 0.5, 0.48], 0.6, 0, { grime: 0.8 }),
      window: { window: true, tint: [1, 1, 1], albedo: [0.02, 0.02, 0.03], size: 1 },
      sign: { sign: true, emissive: true, tint: [1, 1, 1], albedo: [0, 0, 0], size: 1 },
      tower: { tower: true, tint: [0.03, 0.03, 0.045], albedo: [0.03, 0.03, 0.045], size: 24, rough: 0.5, metal: 0, bump: 1 },
    },
    skin: { 0x1c1e38: ['floor', 'floor'], 0x23204d: ['wall', 'dark'], 0x39418a: ['facade', 'roof'], 0x6a2f8f: ['concrete', 'roof'], 0x2b6f9c: ['facade', 'roof'] },
  },
  'ICE TEMPLE': {
    wall: 11, accent: [0.2, 0.7, 1],
    sky: { file: 'sky_ice', turn: 0.094, lift: 1.5, power: 0.42 },
    sun: { at: [0.6, 0.5, 0.58], color: [1, 0.82, 0.6], power: 6 },
    ambient: [[1.3, 1.5, 1.85], [0.75, 0.85, 1]], haze: [[0.36, 0.48, 0.68], 60, 700], exposure: 0.7,
    surfaces: {
      floor: S('snow_02', 7, [0.92, 0.96, 1], [0.78, 0.779, 0.79], { macro: 0.25 }),
      wall: S('stone_wall_05', 5, [0.62, 0.78, 1.02], [0.321, 0.297, 0.268], { frost: 0.8 }),
      ice: S('marble_rock_02', 5, [0.2, 0.42, 0.56], [0.516, 0.498, 0.478], { rough: 0.17, bump: 0.9, ice: 1 }),
      marble: S('marble_01', 4, [0.55, 0.68, 0.86], [0.594, 0.544, 0.477], { frost: 0.45 }),
      snow: S('snow_02', 5, [0.95, 0.98, 1], [0.78, 0.779, 0.79]),
      slab: S('marble_01', 4, [0.34, 0.45, 0.6], [0.594, 0.544, 0.477], { frost: 0.4 }),
      gold: plain([0.75, 0.48, 0.16], 0.33, 1), dark, lamp: LAMP,
      trim: plain([0.05, 0.1, 0.18], 0.5, 0, { frost: 0.3 }),
      icicle: plain([0.5, 0.75, 0.9], 0.1, 0),
    },
    skin: { 0x86aabd: ['floor', 'floor'], 0x6f95ad: ['wall', 'snow'], 0xc4dde8: ['marble', 'slab'], 0x4f7f9e: ['ice', 'snow'], 0x9fb8d8: ['marble', 'slab'] },
  },
  'ORBIT': {
    wall: 2.6, glass: 24, accent: [0.62, 0.3, 1],
    sky: { stars: true, power: 1 },
    sun: { at: [0.55, 0.7, 0.35], color: [1, 0.95, 0.87], power: 4.6 },
    ambient: [[0.95, 1, 1.25], [0.5, 0.52, 0.7]], haze: [[0.02, 0.022, 0.035], 60, 700], exposure: 1,
    surfaces: {
      floor: S('blue_metal_plate', 5, [0.17, 0.215, 0.3], [0.496, 0.496, 0.496], { rough: 1.5, panels: 1 }),
      wall: S('blue_metal_plate', 4, [0.9, 0.92, 0.95], [0.496, 0.496, 0.496], { rough: 1.5 }),
      hull: S('blue_metal_plate', 5, [1.1, 1.13, 1.18], [0.496, 0.496, 0.496], { rough: 1.6, panels: 1 }),
      deck: S('blue_metal_plate', 5, [0.42, 0.46, 0.55], [0.496, 0.496, 0.496], { rough: 1.5, panels: 1 }),
      steel: plain([0.32, 0.33, 0.36], 0.42, 0.7), dark, lamp: LAMP,
      white: plain([0.75, 0.75, 0.73], 0.4, 0), orange: plain([0.75, 0.22, 0.03], 0.45, 0),
      violet: plain([0.2, 0.09, 0.42], 0.4, 0.2), teal: plain([0.05, 0.28, 0.25], 0.4, 0.2),
      solar: plain([0.02, 0.035, 0.12], 0.2, 0.6),
    },
    skin: { 0x22252f: ['floor', 'floor'], 0x161922: ['wall', 'steel'], 0x596074: ['hull', 'deck'], 0x7a4fc0: ['hull', 'deck'], 0x3d8f86: ['hull', 'deck'] },
  },
  'RUST HARBOUR': {
    wall: 9, accent: [1, 0.55, 0.2],
    sky: { file: 'sky_city', turn: -3.15, lift: 1, from: 0.17, power: 0.42, tint: [1.1, 1.05, 0.68] },
    sun: { at: [-0.66, 0.5, 0.5], color: [1, 0.56, 0.36], power: 5 },
    ambient: [[0.85, 0.7, 0.95], [0.5, 0.36, 0.32]], haze: [[0.13, 0.08, 0.13], 40, 420], exposure: 1.15,
    surfaces: {
      floor: S('asphalt_04', 5, [1, 0.96, 0.98], [0.102, 0.1, 0.097], { macro: 0.4, wet: 1 }),
      wall: S('worn_corrugated_iron', 4, [0.55, 0.56, 0.62], [0.205, 0.199, 0.192], { grime: 0.6 }),
      // painted containers
      red: S('worn_corrugated_iron', 4, [1.7, 0.24, 0.13], [0.205, 0.199, 0.192], { grime: 0.5 }),
      blue: S('worn_corrugated_iron', 4, [0.17, 0.5, 1.1], [0.205, 0.199, 0.192], { grime: 0.5 }),
      green: S('worn_corrugated_iron', 4, [0.26, 0.85, 0.66], [0.205, 0.199, 0.192], { grime: 0.5 }),
      sand: S('worn_corrugated_iron', 4, [1.9, 1.05, 0.25], [0.205, 0.199, 0.192], { grime: 0.5 }),
      concrete: S('concrete_layers_02', 4, [0.8, 0.79, 0.8], [0.268, 0.259, 0.244], { grime: 0.6 }),
      crane: S('metal_plate_02', 3, [2.5, 1.05, 0.2], [0.228, 0.195, 0.169], { grime: 0.5 }),
      tread: S('metal_plate', 1.4, [0.75, 0.72, 0.85], [0.254, 0.193, 0.109], { macro: 0.5 }),
      steel: { ...steel, tint: [1.25, 1.3, 1.4], albedo: [0.285, 0.254, 0.237] }, dark, lamp: LAMP,
      hazard: plain([0.8, 0.8, 0.8], 0.6, 0, { draw: 'hazard', size: 1.2, albedo: [0.4, 0.28, 0.05] }),
      paint: plain([0.58, 0.56, 0.48], 0.6, 0, { grime: 0.8 }),
    },
    skin: {
      0x33343a: ['floor', 'floor'], 0x5a5c60: ['wall', 'steel'], 0x8f3022: ['red', 'red'], 0x24517e: ['blue', 'blue'], 0x2a6a5c: ['green', 'green'],
      0xb0822c: ['sand', 'sand'], 0x77736b: ['concrete', 'concrete'], 0xa8641e: ['crane', 'tread'], 0x595d63: ['steel', 'tread'],
    },
  },
  'SUN CITADEL': {
    wall: 11, accent: [0.1, 0.85, 0.75],
    sky: { file: 'sky_ice', turn: 0.094, lift: 1.5, power: 0.4, tint: [1.02, 0.98, 0.9] },
    sun: { at: [0.5, 0.72, 0.42], color: [1, 0.85, 0.62], power: 5.2 },
    ambient: [[1.05, 1.1, 1.25], [0.95, 0.72, 0.48]], haze: [[0.5, 0.44, 0.36], 60, 620], exposure: 0.72,
    surfaces: {
      floor: S('snow_02', 7, [0.6, 0.385, 0.19], [0.78, 0.779, 0.79], { macro: 0.35 }),
      wall: S('stone_wall_05', 5, [1.35, 1, 0.6], [0.321, 0.297, 0.268], { grime: 0.3 }),
      block: S('stone_wall_05', 4, [1.6, 1.12, 0.62], [0.321, 0.297, 0.268], { grime: 0.3 }),
      plaster: S('concrete_wall_004', 4, [1.75, 1.35, 0.92], [0.31, 0.301, 0.261], { grime: 0.5 }),
      carved: S('marble_01', 4, [0.86, 0.64, 0.38], [0.594, 0.544, 0.477]),
      paving: S('marble_01', 4, [0.56, 0.41, 0.25], [0.594, 0.544, 0.477], { macro: 0.4 }),
      wood: plain([0.2, 0.095, 0.04], 0.75, 0, { grime: 0.6 }),
      // the banners of the three bases, in the colours of their teams
      cloth: plain([0.62, 0.06, 0.035], 0.9, 0, { grime: 0.3 }), blue: plain([0.03, 0.2, 0.62], 0.9, 0, { grime: 0.3 }), green: plain([0.04, 0.42, 0.1], 0.9, 0, { grime: 0.3 }),
      tile: plain([0.03, 0.3, 0.3], 0.25, 0, { grime: 0.3 }),
      gold: plain([0.75, 0.48, 0.16], 0.33, 1), dark, lamp: LAMP,
    },
    skin: {
      0xc8a468: ['floor', 'floor'], 0xa88a5c: ['wall', 'carved'], 0xb9935a: ['block', 'paving'], 0xd8c09a: ['plaster', 'paving'],
      0x8a6a42: ['wall', 'carved'], 0x2a8a84: ['block', 'tile'], 0x7a4a2a: ['wood', 'wood'],
    },
  },
};

const mul = (c, k) => c.map((v) => v * k);
// Same numbers in every browser and in the bake.
function dice(seed) {
  return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
}

// Returns the parts of a map. A part is a box { m, min, max } or a round bar { m, axis, at, r, r2, len }.
// emit: brightness on screen, power: how much more of it the bake uses, res: light map texels per metre.
export function buildScenery(map) {
  const scene = SCENES[map.name], parts = [], rnd = dice(7);
  const put = (m, x, y, z, w, h, d, extra) => { const p = { m, min: [x - w / 2, y, z - d / 2], max: [x + w / 2, y + h, z + d / 2], ...extra }; parts.push(p); return p; };
  // the same thing on both players' sides
  const pair = (m, x, y, z, ...rest) => { put(m, x, y, z, ...rest); put(m, -x, y, -z, ...rest); };
  const bar = (m, axis, x, y, z, r, len, extra) => parts.push({ m, axis, at: [x, y, z], r, r2: r, len, ...extra });
  const glow = scene.accent;

  // A face is a wall to hang things on. a runs along it, y is up, and out points into the room.
  const hang = (f, m, a, y, w, h, out, extra = {}) => {
    const { from = 0, ...rest } = extra, side = f.axis ? 0 : 2, p = { m, min: [0, y, 0], max: [0, y + h, 0], ...rest };
    p.min[side] = f.mid + a - w / 2; p.max[side] = f.mid + a + w / 2;
    if (map.open) p.only ??= [0, 1, 2, 3, 4, 5].filter((i) => i !== (f.front ^ 1)); // nobody sees the back
    p.min[f.axis] = Math.min(f.at + f.s * from, f.at + f.s * out); p.max[f.axis] = Math.max(f.at + f.s * from, f.at + f.s * out);
    parts.push(p);
    return p;
  };
  const facesOf = (b) => [0, 2].flatMap((axis) => [-1, 1].map((s) => {
    const side = 2 - axis;
    return { axis, s, at: s > 0 ? b.max[axis] : b.min[axis], mid: (b.min[side] + b.max[side]) / 2, w: b.max[side] - b.min[side], y: b.min[1], h: b.max[1] - b.min[1], front: axis * 2 + (s > 0 ? 1 : 0) };
  }));
  const walls = [0, 2].flatMap((axis) => [-1, 1].map((s) => ({ axis, s: -s, at: s * map.half, mid: 0, w: map.half * 2, y: 0, h: scene.wall, front: axis * 2 + (s > 0 ? 0 : 1) })));
  // a frame around a box: inn and out are measured from its sides
  const ring = (b, m, y, h, out, inn, extra) => {
    const [x0, , z0] = b.min, [x1, , z1] = b.max, box = (ax, az, bx, bz) => parts.push({ m, min: [ax, y, az], max: [bx, y + h, bz], ...extra });
    box(x0 - out, z0 - out, x1 + out, z0 + inn); box(x0 - out, z1 - inn, x1 + out, z1 + out);
    box(x0 - out, z0 + inn, x0 + inn, z1 - inn); box(x1 - inn, z0 + inn, x1 + out, z1 - inn);
  };
  const corners = (b, m, t, out, y0 = b.min[1], y1 = b.max[1]) => {
    for (const x of [b.min[0], b.max[0]]) for (const z of [b.min[2], b.max[2]]) {
      const sx = x === b.min[0] ? 1 : -1, sz = z === b.min[2] ? 1 : -1, cx = x + sx * (t / 2 - out), cz = z + sz * (t / 2 - out);
      put(m, cx, y0, cz, t, y1 - y0, t);
    }
  };
  const lamp = (f, a, y, w, h, color, power, { frame = 0.08, out = 0.16, house = 'dark' } = {}) => {
    hang(f, house, a, y - frame, w + frame * 2, h + frame * 2, out);
    hang(f, 'lamp', a, y, w, h, out + 0.02, { from: out, emit: color, power });
  };

  // ---------- the solid boxes ----------
  const solids = [], low = scene.wall;
  for (const { min, max, color } of map.boxes) {
    const [side, top] = scene.skin[color], floor = min[1] < 0, wall = max[1] - min[1] > 30;
    const p = { m: side, top, min: [...min], max: [...max], res: floor ? (map.open ? 3.5 : 4.5) : wall ? 2 : map.open ? 3 : 4 };
    if (floor) p.only = [3];
    if (wall) {
      p.max[1] = low;
      p.only = [min[0] > 30 ? 0 : max[0] < -30 ? 1 : min[2] > 30 ? 4 : 5, 3];
    }
    p.world = true;
    parts.push(p);
    if (!floor && !wall) solids.push({ min, max, color, high: min[1] > 0, w: max[0] - min[0], h: max[1] - min[1], d: max[2] - min[2], x: (min[0] + max[0]) / 2, z: (min[2] + max[2]) / 2 });
  }

  if (map.name === 'HELL FOUNDRY') {
    const warm = [9, 4.6, 1.9], hot = [5, 0.72, 0.05];
    for (const f of walls) {
      hang(f, 'concrete', 0, 0, 64, 1.1, 0.14, { res: 2 });
      hang(f, 'steel', 0, 5.2, 64, 0.35, 0.2);
      hang(f, 'steel', 0, 10.4, 64, 0.35, 0.2);
      hang(f, 'hazard', 0, 1.1, 64, 0.22, 0.16);
      for (let a = -28; a <= 28; a += 8) { // I-beams
        hang(f, 'steel', a, 1.1, 0.5, low - 1.1, 0.08);
        hang(f, 'steel', a, 1.1, 0.12, low - 1.1, 0.26, { from: 0.08 });
        hang(f, 'steel', a, 1.1, 0.5, low - 1.1, 0.32, { from: 0.26 });
      }
      for (let a = -24; a <= 24; a += 16) lamp(f, a, 7.6, 2.2, 0.5, warm, 7, { out: 0.35 });
      for (const a of [-16, 16]) { // vents with fire behind them
        hang(f, 'dark', a, 1.7, 4.2, 2.6, 0.12);
        hang(f, 'lamp', a, 1.95, 3.7, 2.1, 0.13, { from: 0.12, emit: [3, 0.42, 0.03], power: 3 });
        for (let y = 1.95; y < 4.1; y += 0.3) hang(f, 'steel', a, y, 3.8, 0.14, 0.2, { from: 0.12 });
        for (const e of [-1.9, 0, 1.9]) hang(f, 'steel', a + e, 1.85, 0.16, 2.3, 0.24, { from: 0.12 });
      }
      const along = f.axis ? 0 : 2, c = (a, y, out) => { const v = [0, y, 0]; v[along] = a; v[f.axis] = f.at + f.s * out; return v; };
      bar('pipe', along, ...c(0, 12.1, 0.5), 0.22, 64); bar('steel', along, ...c(0, 12.8, 0.42), 0.13, 64);
    }
    for (const b of solids) {
      const faces = facesOf(b);
      if (b.high) {
        ring(b, 'hazard', b.max[1] - 0.14, 0.155, 0.04, 0.32);
        ring(b, 'steel', b.min[1] - 0.06, 0.2, 0.05, 0.3);
        // girders and lamps on the underside
        for (let i = 1; i * 3 < b.w; i++) put('steel', b.min[0] + i * 3, b.min[1] - 0.3, b.z, 0.22, 0.3, b.d - 0.4);
        put('steel', b.x, b.min[1] - 0.42, b.z, b.w - 0.4, 0.16, 0.3);
        for (const s of [-1, 1]) {
          const long = b.d > b.w, x = b.x + (long ? 0 : s * b.w * 0.27), z = b.z + (long ? s * b.d * 0.27 : 0);
          put('dark', x, b.min[1] - 0.5, z, 1.5, 0.12, 0.6); put('lamp', x, b.min[1] - 0.52, z, 1.3, 0.02, 0.42, { emit: warm, power: 6 });
        }
      } else if (b.h > 10) { // chimneys
        for (const y of [0, 5.8, 11.5]) ring(b, 'steel', y, y ? 0.4 : 0.6, 0.06, 0.1);
        ring(b, 'hazard', 0.6, 0.5, 0.03, 0.1);
        ring(b, 'hazard', b.max[1] - 0.1, 0.115, 0.05, 0.3);
        for (const f of faces) { lamp(f, 0, 8.3, 0.9, 0.35, warm, 7); for (const a of [-1.1, 1.1]) hang(f, 'steel', a, 0, 0.12, 12, 0.05); }
      } else {
        corners(b, 'steel', 0.22, 0.04);
        ring(b, 'steel', 0, 0.3, 0.05, 0.1);
        ring(b, 'hazard', b.max[1] - 0.2, 0.215, 0.05, 0.3);
        for (const f of faces) {
          if (b.w === 8 && b.d === 8) { // the furnace
            hang(f, 'dark', 0, 0.9, 4.6, 2.4, 0.06);
            hang(f, 'lamp', 0, 1.1, 4.2, 2, 0.07, { from: 0.06, emit: hot, power: 5 });
            for (let a = -2.1; a <= 2.11; a += 0.42) hang(f, 'steel', a, 1, 0.17, 2.2, 0.15, { from: 0.05 });
            hang(f, 'steel', 0, 0.85, 5, 0.2, 0.18); hang(f, 'steel', 0, 3.2, 5, 0.24, 0.18);
            for (const a of [-3.2, 3.2]) hang(f, 'steel', a, 0.3, 0.3, 4.3, 0.1);
          } else for (let a = -f.w / 2 + 1; a < f.w / 2; a += 1) hang(f, 'plate', a, 0.3, 0.12, f.h - 0.5, 0.07);
        }
      }
    }
    // drains and painted lines
    for (const x of [-12, 12]) { put('dark', x, 0, 0, 0.5, 0.012, 62); for (let z = -30; z <= 30; z += 0.5) put('steel', x, 0, z, 0.5, 0.02, 0.12); }
    // behind the walls
    const far = { res: 0.15 };
    for (const [x, z, r, h] of [[-52, -30, 3.2, 58], [-46, 48, 2.4, 44], [58, 24, 3.6, 64], [50, -44, 2.4, 40], [8, -62, 2.8, 52], [-20, 64, 3, 48]]) {
      bar('concrete', 1, x, h / 2, z, r, h, { ...far, r2: r * 0.68 });
      for (const y of [h * 0.72, h * 0.9]) bar('red', 1, x, y, z, r * 0.82, 3, far);
      put('lamp', x, h, z, 0.9, 0.9, 0.9, { emit: [9, 0.6, 0.2], power: 0 });
    }
    for (const [x, z, r, h] of [[44, 8, 7, 20], [-46, 10, 8, 22], [20, 48, 8, 19], [-10, -48, 9, 21]]) { bar('pipe', 1, x, h / 2, z, r, h, far); bar('steel', 1, x, h, z, r * 1.02, 0.6, far); }
    for (const [x, z, w, h, d] of [[42, -24, 14, 24, 18], [-44, -8, 12, 18, 14], [-34, 46, 16, 22, 10], [34, 44, 12, 26, 12], [30, -46, 22, 20, 10], [-32, -44, 14, 27, 12]]) {
      put('wall', x, 0, z, w, h, d, far); put('steel', x, h, z, w + 0.6, 0.5, d + 0.6, far);
      put('lamp', x, h * 0.86, z, w + 0.1, 0.8, d * 0.7, { emit: [2.6, 1.1, 0.3], power: 0 });
    }
  }

  if (map.name === 'NEON CITY') {
    const NEON = [[0.25, 2.6, 3.4], [3.6, 0.35, 1.6], [3.8, 1.9, 0.5], [1.5, 0.6, 3.8]];
    // color, lit and seed drive the fake room behind the glass
    const window = (f, a, y, w, h) => {
      const on = rnd() < 0.42, tone = rnd(), k = 0.5 + rnd() * 1.1, seed = rnd();
      const c = mul(tone < 0.55 ? [1, 0.68, 0.36] : tone < 0.85 ? [0.75, 0.88, 1] : [1, 0.35, 0.75], on ? k : 0.03);
      hang(f, 'window', a, y, w, h, 0.03, { emit: c, power: on ? 0.8 : 0, only: [f.front], room: [w, h, seed] });
      hang(f, 'trim', a, y - 0.12, w + 0.3, 0.12, 0.16);
    };
    const sign = (f, a, y, w, h, cell, color, power = 2.6) => {
      hang(f, 'dark', a, y - 0.1, w + 0.2, h + 0.2, 0.2);
      hang(f, 'sign', a, y, w, h, 0.22, { from: 0.2, emit: color, power, cell, only: [f.front] });
    };
    walls.forEach((f, n) => {
      for (let y = 6; y < 23; y += 3.4) for (let a = -30; a <= 30; a += 4) window(f, a, y, 2.3, 1.9);
      for (let a = -32; a <= 32; a += 8) hang(f, 'concrete', a, 0, 0.7, low, 0.22);
      hang(f, 'concrete', 0, 4.3, 64, 0.5, 0.3); hang(f, 'trim', 0, low - 0.4, 64, 0.5, 0.35);
      hang(f, 'concrete', 0, 0, 64, 0.35, 0.12);
      for (let a = -28, i = 0; a <= 28; a += 8, i++) { // shops: shutters and bright windows
        if ((i + n) % 3) {
          hang(f, 'shutter', a, 0.35, 5.6, 3.1, 0.05); hang(f, 'dark', a, 3.4, 6, 0.4, 0.2);
          hang(f, 'lamp', a, 3.28, 4.6, 0.1, 0.17, { from: 0.06, emit: [5, 3.7, 2.4], power: 8 });
        } else {
          hang(f, 'window', a, 0.6, 6, 2.9, 0.03, { emit: [2.2, 1.55, 0.95], power: 2.5, room: [6, 2.9, 0.31 + 0.1 * i], only: [f.front] });
          hang(f, 'trim', a, 0.35, 6.3, 0.25, 0.2); hang(f, 'dark', a, 3.5, 6.3, 0.3, 0.2);
          for (const e of [-3.05, -1, 1, 3.05]) hang(f, 'dark', a + e, 0.6, 0.12, 2.9, 0.1);
        }
      }
      sign(f, -12 + n * 2, 5.1, 7, 1.75, n, NEON[n]);
      sign(f, 18 - n * 3, 8, 1.75, 7, 4 + n, NEON[(n + 1) % 4]);
      sign(f, -26, 12, 1.75, 7, 4 + ((n + 2) % 4), NEON[(n + 3) % 4]);
      for (let i = 0; i < 9; i++) { // air conditioners
        const a = -30 + 4 * Math.floor(rnd() * 15) + 2, y = 6.2 + 3.4 * Math.floor(rnd() * 5);
        if (Math.abs(a + 12 - n * 2) > 5) { hang(f, 'trim', a, y, 1, 0.8, 0.4); hang(f, 'dark', a, y + 0.1, 0.8, 0.6, 0.42); }
      }
    });
    solids.forEach((b, n) => {
      const c = NEON[n % 4];
      if (b.high) {
        ring(b, 'trim', b.max[1] - 0.22, 0.235, 0.05, 0.2);
        ring(b, 'lamp', b.max[1] - 0.32, 0.07, 0.03, 0, { emit: mul(NEON[0], 1.1), power: 2 });
        ring(b, 'dark', b.min[1] - 0.05, 0.25, 0.04, 0.2);
        for (const s of [-1, 1]) {
          const long = b.d > b.w, x = b.x + (long ? 0 : s * b.w * 0.27), z = b.z + (long ? s * b.d * 0.27 : 0);
          put('dark', x, b.min[1] - 0.12, z, 1.6, 0.12, 0.6); put('lamp', x, b.min[1] - 0.14, z, 1.4, 0.02, 0.4, { emit: [5, 4.6, 4.2], power: 11 });
        }
        return;
      }
      ring(b, 'concrete', 0, 0.5, 0.08, 0.1);
      ring(b, 'trim', b.max[1] - 0.35, 0.365, 0.08, 0.3);
      ring(b, 'lamp', b.max[1] - 0.45, 0.06, 0.05, 0, { emit: mul(c, 0.9), power: 1.8 });
      facesOf(b).forEach((f, i) => {
        for (let y = 4.2; y < b.h - 2.6; y += 3.4) for (let a = -(f.w > 6 ? 3 : 1.4); a <= 3; a += f.w > 6 ? 3 : 2.8) window(f, a, y, 1.7, 1.8);
        hang(f, 'concrete', 0, 3.3, f.w, 0.35, 0.14);
        if (i % 2 === n % 2) {
          hang(f, 'shutter', 0, 0.5, 3, 2.5, 0.05); hang(f, 'dark', 0, 3, 3.4, 0.25, 0.2);
          hang(f, 'lamp', 0, 2.92, 2.6, 0.08, 0.17, { from: 0.06, emit: [5, 3.7, 2.4], power: 8 });
        } else sign(f, 0, 0.9, 1.5, 2.1, 8 + ((n + i) % 4), NEON[(n + i) % 4], 2.2);
      });
      if (b.h > 12) for (const f of facesOf(b)) if (f.axis === 0) sign(f, 1.6, 6, 1.4, 5.6, 4 + ((n + (f.s > 0 ? 1 : 2)) % 4), NEON[(n + (f.s > 0 ? 1 : 2)) % 4]);
    });
    // road markings
    for (const x of [-6.5, 6.5]) for (let z = -30; z <= 30; z += 4) put('paint', x, 0, z, 0.16, 0.008, 2);
    for (const z of [-24.5, 24.5]) for (let x = -5; x <= 5; x += 1.25) put('paint', x, 0, z, 0.6, 0.008, 3);
    for (const [x, z] of [[-9, 3], [9, -3], [3, 19], [-3, -19]]) bar('steel', 1, x, 0.004, z, 0.45, 0.012);
    // skyline
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + rnd() * 0.1, r = 52 + rnd() * 75, w = 11 + rnd() * 10, h = 22 + r * 0.3 + rnd() * 38;
      const x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * 1.1;
      if (Math.max(Math.abs(x), Math.abs(z)) < 36 + w) continue;
      put('tower', x, 0, z, w, h, 11 + rnd() * 10, { res: 0.1 });
      if (rnd() < 0.5) put('lamp', x, h, z, 0.7, 0.7 + rnd() * 6, 0.7, { emit: mul([1, 0.1, 0.08], 5), power: 0, res: 0.1 });
      if (rnd() < 0.35) put('lamp', x, h - 1.4, z, w + 0.2, 0.4, w * 0.5, { emit: mul(NEON[i % 4], 0.8), power: 0, res: 0.1 });
    }
  }

  if (map.name === 'ICE TEMPLE') {
    const fire = [9, 4.2, 1.2];
    for (const f of walls) {
      hang(f, 'slab', 0, 0, 64, 0.8, 0.25, { res: 2 }); hang(f, 'slab', 0, low - 1.3, 64, 0.5, 0.3);
      hang(f, 'trim', 0, low - 1.55, 64, 0.18, 0.2);
      hang(f, 'snow', 0, low, 64, 0.35, 0.3, { from: -2 });
      for (let a = -28; a <= 28; a += 8) {
        hang(f, 'marble', a, 0.8, 1.3, low - 2.1, 0.22, { res: 2 }); hang(f, 'slab', a, 0.8, 1.7, 0.5, 0.3); hang(f, 'slab', a, low - 2, 1.7, 0.5, 0.32);
        hang(f, 'gold', a, low - 2.2, 1.4, 0.14, 0.28); hang(f, 'gold', a, 1.35, 1.4, 0.1, 0.26);
        hang(f, 'wall', a, low, 1.8, 1.1, 0.2, { from: -1.2 }); hang(f, 'snow', a, low + 1.1, 1.95, 0.22, 0.27, { from: -1.27 });
      }
      for (let a = -24; a <= 24; a += 16) { // braziers
        hang(f, 'gold', a, 3, 0.5, 0.2, 0.42); hang(f, 'dark', a, 2.5, 0.16, 0.6, 0.2);
        hang(f, 'lamp', a, 3.2, 0.34, 0.45, 0.36, { from: 0.06, emit: fire, power: 14 });
      }
      for (const a of [-16, 0, 16]) { // recesses of clear ice, lit from inside
        hang(f, 'slab', a, 1.8, 4, 5.4, 0.12); hang(f, 'trim', a, 2.1, 3.4, 4.8, 0.14);
        hang(f, 'ice', a, 2.2, 3.2, 4.6, 0.16, { res: 2 });
        for (const e of [-1.7, 1.7]) hang(f, 'lamp', a + e, 2.2, 0.07, 4.6, 0.17, { from: 0.12, emit: [0.7, 2.6, 4.2], power: 1.5 });
      }
    }
    for (const b of solids) {
      const pillar = b.h > 8;
      if (pillar) {
        ring(b, 'slab', b.min[1], 0.9, 0.14, 0.1); ring(b, 'gold', b.min[1] + 0.9, 0.12, 0.09, 0.1);
        ring(b, 'slab', b.max[1] - 0.7, 0.55, 0.12, 0.1); ring(b, 'gold', b.max[1] - 0.86, 0.12, 0.08, 0.1);
        put('snow', b.x, b.max[1] - 0.15, b.z, b.w + 0.3, 0.17, b.d + 0.3);
        for (const f of facesOf(b)) hang(f, 'lamp', 0, b.min[1] + 1.6, 0.08, b.h - 3.2, 0.03, { emit: [0.7, 2.6, 4.2], power: 1.4 });
        continue;
      }
      // a dark lip against the snow shows where a step or platform ends
      ring(b, 'trim', b.max[1] - 0.3, 0.315, 0.06, 0.34);
      ring(b, 'gold', b.max[1] - 0.38, 0.07, 0.04, 0.1);
      if (!b.high || b.min[1] < 2) ring(b, 'slab', b.min[1], 0.3, 0.06, 0.1);
      else {
        ring(b, 'slab', b.min[1] - 0.1, 0.3, 0.05, 0.4);
        for (let i = 0; i < 46; i++) {
          const e = Math.floor(rnd() * 4), t = rnd() - 0.5, x = e < 2 ? b.x + t * b.w : b.x + (e - 2.5) * (b.w - 0.1), z = e < 2 ? b.z + (e - 0.5) * (b.d - 0.1) : b.z + t * b.d, l = 0.3 + rnd() ** 2 * 1.3;
          bar('icicle', 1, x, b.min[1] - 0.1 - l / 2, z, 0.012, l, { r2: 0.04 + l * 0.06, res: 1 });
        }
        for (const s of [-1, 1]) put('lamp', b.x + s * b.w * 0.25, b.min[1] - 0.04, b.z, 1.6, 0.04, 0.3, { emit: [1.4, 3.2, 4.6], power: 7 });
      }
      if (b.h >= 4) for (const f of facesOf(b)) for (let a = -f.w / 2 + 2; a < f.w / 2; a += 4) hang(f, 'slab', a, 0.3, 0.8, b.h - 0.65, 0.05);
    }
    // the floor pattern around the steps
    ring({ min: [-13.5, 0, -13.5], max: [13.5, 0, 13.5] }, 'slab', 0, 0.02, 0.35, 0.35, { res: 1 });
    for (const [x, z] of [[-13.5, -13.5], [13.5, 13.5], [-13.5, 13.5], [13.5, -13.5]]) put('slab', x, 0, z, 2.6, 0.03, 2.6);
  }

  if (map.name === 'ORBIT') {
    const cold = [6, 7, 9], line = mul(glow, 3.4);
    for (const f of walls) {
      hang(f, 'white', 0, low - 0.35, 64, 0.35, 0.16); hang(f, 'steel', 0, 0, 64, 0.3, 0.14);
      hang(f, 'lamp', 0, low - 0.5, 64, 0.07, 0.06, { emit: line, power: 1 });
      for (let a = -32; a <= 32; a += 8) {
        hang(f, 'white', a, 0.3, 0.8, low - 0.65, 0.12);
        hang(f, 'white', a, low, 0.34, scene.glass - low, 0.1, { from: -0.45 });
        if (a < 32) {
          hang(f, 'dark', a + 4, 0.7, 5.4, 1.1, 0.04); hang(f, 'steel', a + 2.4, 0.9, 1.4, 0.7, 0.08);
          lamp(f, a + 5.2, 1.05, 2, 0.32, cold, 5, { out: 0.08 });
        }
      }
      for (const y of [12, scene.glass]) hang(f, 'white', 0, y, 64, 0.3, 0.06, { from: -0.4 });
    }
    for (const x of [-32, 32]) for (const z of [-32, 32]) put('white', x, 0, z, 0.9, scene.glass + 0.3, 0.9);
    // roof frame
    for (const v of [-32, 0, 32]) { put('white', v, scene.glass, 0, 0.35, 0.4, 64.4); put('white', 0, scene.glass, v, 64.4, 0.4, 0.35); }
    for (const b of solids) {
      const tone = b.color === 0x7a4fc0 ? 'violet' : b.color === 0x3d8f86 ? 'teal' : 'orange';
      ring(b, 'white', b.max[1] - 0.24, 0.255, 0.05, 0.16);
      ring(b, tone, b.max[1] - 0.02, 0.03, 0, 0.55);
      ring(b, 'lamp', b.max[1] - 0.36, 0.08, 0.02, 0, { emit: line, power: 1.3 });
      if (!b.high) {
        corners(b, 'white', 0.3, 0.06); ring(b, 'steel', 0, 0.3, 0.06, 0.1);
        for (const f of facesOf(b)) { hang(f, tone, 0, 0.7, 2, 1.4, 0.05); hang(f, 'dark', 0, 0.9, 1.6, 1, 0.07); }
        continue;
      }
      ring(b, 'steel', b.min[1] - 0.03, 0.2, 0.04, 0.4);
      put('steel', b.x, b.min[1] - 0.25, b.z, b.w * 0.6, 0.25, b.d * 0.6);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { // lifters
        const x = b.x + sx * (b.w / 2 - 1.3), z = b.z + sz * (b.d / 2 - 1.3);
        bar('dark', 1, x, b.min[1] - 0.2, z, 0.62, 0.45, { r2: 0.75 }); bar('lamp', 1, x, b.min[1] - 0.43, z, 0.45, 0.03, { emit: line, power: 3 });
      }
      put('lamp', b.x, b.min[1] - 0.27, b.z, 2.4, 0.02, 0.5, { emit: cold, power: 6 });
    }
    // light lines and markings in the floor
    for (const v of [-13, 13]) { put('lamp', v, 0, 0, 0.09, 0.012, 63, { emit: mul(glow, 2.2), power: 0.8 }); put('steel', v, 0, 0, 0.34, 0.008, 63.4); }
    for (const v of [-27, 27]) put('white', 0, 0, v, 18, 0.01, 0.12);
    ring({ min: [-5, 0, -5], max: [5, 0, 5] }, 'orange', 0, 0.01, 0.1, 0.1);
    // outside: trusses, solar wings, modules
    const far = { res: 0.15 };
    pair('white', 48, 6, 0, 32, 2.2, 2.2, far);
    for (const z of [-15, 15]) { pair('solar', 58, 6.8, z, 9, 0.2, 24, far); pair('white', 58, 6.7, z, 0.5, 0.5, 26, far); }
    for (const x of [38, 44, 50, 56]) pair('steel', x, 5.6, 0, 0.8, 3, 3, far);
    for (const s of [-1, 1]) {
      bar('white', 2, s * 14, -4, s * 52, 5, 30, far); bar('steel', 2, s * 14, -4, s * 42, 5.2, 1.2, far); bar('orange', 2, s * 14, -4, s * 60, 5.05, 0.8, far);
      put('lamp', s * 14, 1.2, s * 48, 0.5, 0.5, 0.5, { emit: [9, 1, 0.6], power: 0 });
    }
  }

  if (map.name === 'RUST HARBOUR') {
    const sodium = [9, 4.6, 1.9], flood = [7, 6.4, 5.4], BRAND = { red: 'HELIO', blue: 'PILOT', green: 'FLEET', sand: 'COTTO' }, paints = Object.keys(BRAND);
    // letters out of straight strokes: x, y, width, height in a field of 3 by 5
    const LETTERS = {
      C: [[0, 0, 1, 5], [1, 0, 2, 1], [1, 4, 2, 1]], E: [[0, 0, 1, 5], [1, 0, 2, 1], [1, 2, 1.5, 1], [1, 4, 2, 1]], F: [[0, 0, 1, 5], [1, 2, 1.5, 1], [1, 4, 2, 1]],
      H: [[0, 0, 1, 5], [2, 0, 1, 5], [1, 2, 1, 1]], I: [[1, 0, 1, 5]], L: [[0, 0, 1, 5], [1, 0, 2, 1]], O: [[0, 0, 1, 5], [2, 0, 1, 5], [1, 0, 1, 1], [1, 4, 1, 1]],
      P: [[0, 0, 1, 5], [1, 4, 2, 1], [2, 3, 1, 1], [1, 2, 2, 1]], R: [[0, 0, 1, 5], [1, 4, 2, 1], [2, 3, 1, 1], [1, 2, 1.4, 1], [2, 0, 1, 2]], T: [[1, 0, 1, 4], [0, 4, 3, 1]], 4: [[2, 0, 1, 5], [0, 2, 1, 3], [1, 2, 1, 1]], ' ': [],
    };
    const decal = (f, m, a, y, w, h) => hang(f, m, a, y, w, h, 0.012, { only: [f.front], flat: true });
    const write = (f, text, a, y, high) => {
      const k = high / 5, left = f.front === 0 || f.front === 5 ? 1 : -1; // the way the text runs, seen from the front
      [...text].forEach((c, i) => { for (const [x, v, w, h] of LETTERS[c]) decal(f, 'paint', a + left * ((i - text.length / 2) * 4 + 0.5 + x + w / 2) * k, y + v * k, w * k, h * k); });
    };
    for (const f of walls) {
      hang(f, 'concrete', 0, 0, 92, 3, 0.16, { res: 2 }); hang(f, 'steel', 0, 3, 92, 0.16, 0.22);
      hang(f, 'hazard', 0, 2.5, 92, 0.25, 0.18);
      hang(f, 'steel', 0, low - 0.35, 92, 0.4, 0.24);
      for (let a = -44; a <= 44; a += 8) {
        hang(f, 'steel', a, 3.1, 0.45, low - 3.2, 0.08); hang(f, 'steel', a, 3.1, 0.12, low - 3.2, 0.26, { from: 0.08 }); hang(f, 'steel', a, 3.1, 0.45, low - 3.2, 0.32, { from: 0.26 });
      }
      for (let a = -40; a <= 40; a += 16) lamp(f, a, 6.9, 1.8, 0.45, sodium, 14, { out: 0.4 });
      for (const [a, m] of [[-24, 'blue'], [0, 'red'], [24, 'green']]) { // roller gates
        hang(f, 'dark', a, 0, 8.6, 5.6, 0.2); hang(f, m, a, 0, 7.6, 5.1, 0.24);
        for (const e of [-4, 4]) hang(f, 'hazard', a + e, 0, 0.5, 5.6, 0.3);
        hang(f, 'crane', a, 5.5, 8.6, 0.7, 0.42); hang(f, 'steel', a, 0, 7.6, 0.25, 0.3); hang(f, 'paint', a, 2.2, 7.6, 0.5, 0.25);
      }
      for (const a of [-36, -32, -16, -12, -8, 8, 12, 16, 32, 36]) bar('dark', f.axis, ...(f.axis ? [a, 1.3, f.at + f.s * 0.28] : [f.at + f.s * 0.28, 1.3, a]), 0.62, 0.26); // tyres
      const along = f.axis ? 0 : 2, c = (y, out) => { const v = [0, y, 0]; v[f.axis] = f.at + f.s * out; return v; };
      bar('steel', along, ...c(3.5, 0.36), 0.11, 92); bar('crane', along, ...c(3.85, 0.33), 0.08, 92);
    }
    for (const b of solids) {
      const faces = facesOf(b), skin = scene.skin[b.color][0], y = b.min[1], top = b.max[1];
      if (paints.includes(skin)) {
        ring(b, skin, top - 0.2, 0.215, 0.05, 0.14); ring(b, skin, y, 0.22, 0.05, 0.1);
        corners(b, skin, 0.24, 0.045); corners(b, 'steel', 0.3, 0.065, y, y + 0.2); corners(b, 'steel', 0.3, 0.065, top - 0.2, top + 0.02);
        const long = Math.max(b.w, b.d);
        for (const f of faces) {
          if (f.w < long) { // the doors
            hang(f, 'dark', 0, y + 0.24, 0.05, 2.5, 0.02);
            for (const a of [-1.05, -0.4, 0.4, 1.05]) { hang(f, 'steel', a, y + 0.12, 0.07, 2.7, 0.1); hang(f, 'steel', a + 0.14, y + 1.15, 0.34, 0.08, 0.12); }
            decal(f, 'paint', 0.72, y + 2.05, 0.5, 0.34); decal(f, 'paint', 0.72, y + 1.85, 0.5, 0.06);
          } else {
            write(f, BRAND[skin], 0, y + 1.05, long > 8 ? 1.15 : 0.8);
            for (const [w, v] of [[0.9, 2.5], [0.6, 2.3]]) decal(f, 'paint', (rnd() < 0.5 ? -1 : 1) * (long / 2 - 0.9), y + v, w, 0.1);
          }
        }
      } else if (b.h > 10) { // the tower: a harbour control room on top
        for (const k of [0, 4, 8]) ring(b, 'concrete', k, 0.35, 0.08, 0.1);
        ring(b, 'hazard', 0.6, 0.6, 0.03, 0.1); ring(b, 'hazard', top - 0.14, 0.155, 0.06, 0.3); ring(b, 'steel', top - 0.5, 0.36, 0.1, 0.1);
        for (const f of faces) {
          hang(f, 'dark', 0, 9.7, 3.9, 1.5, 0.05); hang(f, 'lamp', 0, 9.8, 3.7, 1.3, 0.06, { from: 0.05, emit: [1.5, 1, 0.55], power: 2 });
          for (const a of [-1.85, -0.93, 0, 0.93, 1.85]) hang(f, 'dark', a, 9.7, 0.1, 1.5, 0.12);
          hang(f, 'steel', 0, 9.55, 4.1, 0.14, 0.2);
          write(f, 'PIER 4', 0, 6.5, 0.8);
          lamp(f, 0, 3.1, 1.2, 0.35, sodium, 12);
        }
      } else if (b.color === 0x77736b) { // concrete barriers
        for (const f of faces) if (f.w > 2) for (let a = -f.w / 2 + 0.7; a < f.w / 2; a += 1.2) decal(f, 'paint', a, 0.55, 0.6, 0.3);
        ring(b, 'concrete', 0, 0.28, 0.1, 0.1); ring(b, 'hazard', top - 0.1, 0.11, 0.02, 0.16);
      } else if (b.h < 2.5 && !b.high) { // steel crates
        ring(b, 'crane', y, 0.24, 0.05, 0.1); ring(b, 'crane', top - 0.22, 0.235, 0.05, 0.2); corners(b, 'crane', 0.26, 0.05);
        for (const f of faces) { hang(f, 'dark', 0, 0.5, 1.5, 1.4, 0.03); hang(f, 'steel', 0, 0.6, 1.3, 1.2, 0.06); }
      } else if (b.w < 1) { // posts of the gangways
        ring(b, 'hazard', 0.3, 1.4, 0.03, 0.05); ring(b, 'steel', 0, 0.3, 0.1, 0.1);
      } else if (b.w < 2) { // legs of the crane
        if (!b.high) {
          ring(b, 'hazard', 0.5, 1.5, 0.03, 0.1); ring(b, 'dark', 0, 0.5, 0.12, 0.1); ring(b, 'steel', 4, 0.3, 0.06, 0.1);
          for (const f of faces) { hang(f, 'dark', 0, 2.5, 0.9, 1.1, 0.02); hang(f, 'dark', 0, 4.9, 0.9, 1.6, 0.02); lamp(f, 0, 6.7, 0.8, 0.3, sodium, 12); }
        } else ring(b, 'steel', y, 0.16, 0.05, 0.1);
      } else if (b.color === 0xa8641e && y === 9) { // its trolley
        ring(b, 'hazard', top - 0.14, 0.155, 0.04, 0.3); ring(b, 'dark', y, 0.2, 0.06, 0.1);
        for (const f of faces) { hang(f, 'dark', 0, y + 1, f.w - 0.7, 0.9, 0.03); hang(f, 'lamp', 0, y + 1.1, f.w - 0.9, 0.7, 0.04, { from: 0.03, emit: [1.5, 1, 0.55], power: 2 }); hang(f, 'dark', 0, y + 1, 0.12, 0.9, 0.08); }
      } else { // decks
        const long = Math.max(b.w, b.d), across = b.d > b.w;
        ring(b, 'hazard', top - 0.14, 0.155, 0.04, 0.32); ring(b, 'steel', y - 0.05, 0.18, 0.06, 0.3);
        for (const f of faces) for (let a = -f.w / 2 + 1; a < f.w / 2; a += 1.5) hang(f, skin, a, y + 0.1, 0.1, b.h - 0.25, 0.06);
        for (let t = -long / 2 + 1.5; t < long / 2; t += 3) put('steel', b.x + (across ? 0 : t), y - 0.25, b.z + (across ? t : 0), across ? b.w - 0.4 : 0.2, 0.25, across ? 0.2 : b.d - 0.4);
        for (let n = long > 20 ? 4 : long > 8 ? 2 : 0, i = 0; i < n; i++) {
          const t = ((i + 0.5) / n - 0.5) * long, x = b.x + (across ? 0 : t), z = b.z + (across ? t : 0);
          put('dark', x, y - 0.42, z, 1.5, 0.12, 0.6); put('lamp', x, y - 0.44, z, 1.3, 0.02, 0.42, { emit: sodium, power: 11 });
        }
      }
    }
    // ropes and the frame that holds the container
    for (const x of [-1.3, 1.3]) for (const z of [-1.9, 1.9]) bar('dark', 1, x, 7.2, z, 0.04, 1.7);
    put('crane', 0, 6.3, 0, 2.6, 0.06, 4.2);
    // rails, drains and painted bays
    for (const x of [-12, 12]) { put('dark', x, 0, 0, 0.5, 0.01, 91); put('steel', x, 0, 0, 0.14, 0.03, 91); }
    for (const x of [-9, 9]) put('hazard', x, 0, 0, 0.35, 0.012, 20);
    for (const z of [-9, 9]) put('hazard', 0, 0, z, 18.35, 0.012, 0.35);
    for (const s of [-1, 1]) {
      for (let i = -5; i <= 5; i++) put('paint', i * 8, 0, s * 44.6, 0.15, 0.008, 2.6);
      for (const [x, z, w, d] of [[22, 0, 4.4, 13.4], [0, 18, 13.4, 4.6], [20, 37, 4.4, 13.4], [-17, 37, 4.4, 13.4], [37, 20, 13.4, 4.4], [37, -17, 13.4, 4.4], [23, -29, 4.4, 13.4], [31, -27, 4.4, 13.4]]) {
        ring({ min: [s * x - w / 2, 0, s * z - d / 2], max: [s * x + w / 2, 0, s * z + d / 2] }, 'paint', 0, 0.008, 0.07, 0.07, { res: 1 });
      }
      for (let t = -4; t <= 4; t++) { put('paint', s * 26.5, 0, t * 2.4, 0.16, 0.008, 1.3); put('paint', t * 2.4, 0, s * 25, 1.3, 0.008, 0.16); }
      for (let t = 0; t < 7; t++) put('paint', s * (4.2 - t * 1.4), 0, s * 39, 0.6, 0.008, 3); // crossing
    }

    // behind the walls
    const far = { res: 0.15 }, pile = (x, z, w, d, n) => { for (let i = 0; i < n; i++) put(paints[Math.floor(rnd() * 4)], x, i * 3, z, w, 2.96, d, far); };
    put('dark', 0, -2.5, 0, 700, 0.1, 700, { res: 0.01, only: [3] }); // the sea
    put('concrete', -4, -2.4, 0, 116, 1, 124, { res: 0.05 });
    for (const s of [-1, 1]) for (let i = -4; i <= 4; i++) pile(i * 9.4 - 4, s * 55, 8.6, 3, 3 + Math.floor(rnd() * 3));
    // a freighter
    put('dark', 74, -2, -6, 22, 14, 120, far); put('red', 74, -2.2, -6, 22.3, 3, 120.3, far); put('paint', 74, 11.6, -6, 22.2, 0.5, 120.2, far);
    for (let i = -4; i <= 3; i++) for (const x of [67.5, 74, 80.5]) { const n = 2 + Math.floor(rnd() * 3); for (let k = 0; k < n; k++) put(paints[Math.floor(rnd() * 4)], x, 12 + k * 3, i * 11, 6, 2.96, 10, far); }
    put('paint', 74, 12, -56, 20, 19, 10, far); put('paint', 74, 31, -56, 25, 3, 7, far); put('crane', 74, 34, -58, 5, 9, 5, far);
    for (let y = 14; y < 31; y += 3.2) put('lamp', 74, y, -56, 17, 0.9, 10.1, { emit: [1.9, 1.2, 0.6], power: 0 });
    put('lamp', 74, 32, -56, 24, 1, 7.1, { emit: [1.2, 1.3, 1.1], power: 0 });
    // ship-to-shore cranes
    for (const z of [-30, 26]) {
      for (const x of [51, 60]) for (const e of [-7, 7]) put('crane', x, 0, z + e, 1.5, 34, 1.5, far);
      for (const y of [11, 26]) { for (const x of [51, 60]) put('crane', x, y, z, 1.3, 1.5, 14, far); for (const e of [-7, 7]) put('crane', 55.5, y, z + e, 9, 1.3, 1.3, far); }
      for (const e of [-2, 2]) put('crane', 70, 33, z + e, 52, 1.8, 1.1, far);
      put('crane', 53, 34, z, 9, 4, 7, far); put('crane', 56, 34, z, 1.4, 14, 1.4, far); put('dark', 72, 30.5, z, 4, 2.4, 3, far);
      put('lamp', 56, 48, z, 0.8, 0.8, 0.8, { emit: [9, 0.6, 0.2], power: 0 }); put('lamp', 95.6, 33.5, z, 0.7, 0.7, 0.7, { emit: [9, 0.6, 0.2], power: 0 });
      for (const x of [62, 82]) put('lamp', x, 32.8, z + 2, 1.6, 0.15, 0.8, { emit: flood, power: 0 });
    }
    // floodlights over the yard
    for (const [x, z] of [[-52, 50], [52, 50], [-52, -50], [52, -50], [-54, 0]]) {
      bar('steel', 1, x, 12, z, 0.32, 24, { ...far, r2: 0.5 });
      put('dark', x, 23.4, z, 3.6, 1.8, 3.6, far);
      for (const y of [23.6, 24.4]) put('lamp', x, y, z, 3.8, 0.55, 3.8, { emit: flood, power: 70 });
    }
    // warehouses, and a town across the water
    for (const [z, d, h] of [[-32, 26, 14], [-2, 24, 11], [30, 30, 16]]) {
      put('wall', -66, 0, z, 18, h, d, far); put('steel', -66, h, z, 19, 0.5, d + 1, far);
      for (let e = -d / 2 + 3; e < d / 2; e += 4) put('lamp', -56.95, h - 2.6, z + e, 0.1, 1.1, 2.4, { emit: mul([1.7, 1.05, 0.5], 0.4 + rnd()), power: 0 });
    }
    for (let i = 0; i < 60; i++) {
      const a = Math.PI * (0.55 + 0.9 * rnd()), d = 200 + rnd() * 60, size = 0.7 + rnd() * 0.7;
      put('lamp', Math.cos(a) * d, 1 + rnd() ** 3 * 14, Math.sin(a) * d, size, size, size, { emit: mul(rnd() < 0.7 ? [1, 0.55, 0.22] : [0.8, 0.9, 1], 3), power: 0 });
    }
  }

  if (map.name === 'SUN CITADEL') {
    const fire = [9, 4.2, 1.3], line = mul(glow, 2.2), W = map.half * 2;
    // a pointed recess, and a banner
    const niche = (f, a, y, w, h) => { hang(f, 'carved', a, y, w + 0.5, h + 0.3, 0.07); hang(f, y < 2 ? 'wood' : 'dark', a, y, w, h, 0.08); };
    const banner = (f, a, y, h, m = 'tile') => { hang(f, 'wood', a, y + h, 1.5, 0.1, 0.14); hang(f, m, a, y, 1.2, h, 0.06); hang(f, 'gold', a, y + 0.25, 1.2, 0.09, 0.075); hang(f, 'gold', a, y + h * 0.55, 0.4, 0.4, 0.075); };
    for (const f of walls) {
      hang(f, 'carved', 0, 0, W, 0.9, 0.16, { res: 2 }); hang(f, 'carved', 0, 7.6, W, 0.4, 0.2); hang(f, 'tile', 0, 7.1, W, 0.45, 0.08); hang(f, 'carved', 0, low - 0.3, W, 0.35, 0.22);
      for (let a = -49.5; a <= 49.5; a += 9) {
        hang(f, 'block', a, 0.9, 1.3, low - 1.2, 0.26);
        if (a < 49) { niche(f, a + 4.5, 2.2, 2.2, 3.4); if (Math.round(a / 9 + 6) % 2) lamp(f, a + 4.5, 6.1, 0.5, 0.5, fire, 12, { house: 'wood', out: 0.3 }); }
      }
      for (let a = -52.5; a <= 52.5; a += 3) hang(f, 'wall', a, low + 0.05, 1.7, 1.1, 0.1, { from: -0.9 }); // battlements
    }
    for (const b of solids) {
      const faces = facesOf(b), y = b.min[1], top = b.max[1], long = Math.max(b.w, b.d), slim = Math.min(b.w, b.d);
      if (b.color === 0x7a4a2a) { // wood: crates, and the planks of the bridges
        if (b.high) {
          ring(b, 'wood', y - 0.12, 0.12, 0, 0.35);
          for (let t = -b.w / 2 + 0.5; t < b.w / 2; t += 0.75) put('wood', b.x + t, top, b.z, 0.62, 0.02, b.d + 0.16);
          for (const f of faces) if (f.w > 4) { hang(f, 'gold', 0, y + 0.3, f.w, 0.08, 0.03); for (let a = -f.w / 2 + 1.5; a < f.w / 2; a += 3) hang(f, 'tile', a, y - 0.5, 0.8, 0.9, 0.05); }
        } else {
          ring(b, 'wood', y, 0.16, 0.05, 0.1); ring(b, 'wood', top - 0.16, 0.175, 0.05, 0.16); corners(b, 'wood', 0.2, 0.05);
          for (const f of faces) { hang(f, 'dark', 0, y + 0.3, f.w - 0.6, b.h - 0.6, 0.015); for (let a = -f.w / 2 + 0.6; a < f.w / 2 - 0.3; a += 0.5) hang(f, 'wood', a, y + 0.25, 0.4, b.h - 0.5, 0.035); }
        }
      } else if (b.color === 0x2a8a84) { // blocks with glazed tiles
        ring(b, 'carved', y, 0.25, 0.08, 0.1); ring(b, 'carved', top - 0.18, 0.2, 0.07, 0.3);
        for (const f of faces) { hang(f, 'tile', 0, y + 0.5, f.w - 0.8, b.h - 1, 0.03); hang(f, 'gold', 0, y + b.h / 2 - 0.25, 0.5, 0.5, 0.05); }
      } else if (b.h === 12 && b.w < 3) { // obelisks
        ring(b, 'carved', 0, 0.7, 0.3, 0.1); ring(b, 'gold', top - 1.2, 1.22, 0.04, 0.2); ring(b, 'tile', 8, 0.3, 0.04, 0.1);
        for (const f of faces) { hang(f, 'lamp', 0, 1.4, 0.14, 6, 0.03, { emit: line, power: 1.5 }); for (const v of [2, 3.6, 5.2]) hang(f, 'gold', 0, v, 0.7, 0.14, 0.05); }
      } else if (b.w === 2.2) { // pillars
        ring(b, 'carved', 0, 0.6, 0.18, 0.1); ring(b, 'carved', 0.6, 0.25, 0.08, 0.1); ring(b, 'tile', 6.7, 0.35, 0.05, 0.1); ring(b, 'carved', 7.3, 0.7, 0.22, 0.1);
      } else if (b.high && b.h === 1) { // the roof of the hall
        ring(b, 'carved', y - 0.05, 1.07, 0.1, 0.4); ring(b, 'gold', y + 0.45, 0.12, 0.13, 0);
        for (let t = -b.w / 2 + 1; t < b.w / 2; t += 2) put('wood', b.x + t, y - 0.25, b.z, 0.3, 0.25, b.d - 1);
        for (const e of [-3.5, 3.5]) { bar('dark', 1, b.x + e, y - 1, b.z + 4.5, 0.03, 1.6); put('wood', b.x + e, y - 2.1, b.z + 4.5, 0.6, 0.12, 0.6); put('lamp', b.x + e, y - 2.05, b.z + 4.5, 0.4, 0.4, 0.4, { emit: fire, power: 12 }); }
      } else if (slim < 2.1) { // walls
        ring(b, 'carved', 0, 0.5, 0.12, 0.1); ring(b, 'carved', top - 0.28, 0.3, 0.1, 0.3);
        const team = Math.abs(b.x) < 16 && Math.abs(b.z) > 36 ? (b.z > 0 ? 'cloth' : 'blue') : b.x > 36 && Math.abs(b.z) < 16 ? 'green' : 'tile';
        for (const f of faces) {
          if (f.w < 3) continue;
          if (b.h > 4.5) { hang(f, 'tile', 0, b.h - 0.85, f.w, 0.3, 0.03); }
          for (let n = Math.max(1, Math.floor(f.w / 4.5)), i = 0; i < n; i++) {
            const a = ((i + 0.5) / n - 0.5) * f.w;
            if (b.h > 4.5 && i % 2 === 0 && f.w > 8) banner(f, a, 1.5, 2.6, team); else niche(f, a, 1.1, 1.3, b.h - 2.6);
          }
          if (f.w > 12) for (const a of [-0.17, 0.17]) lamp(f, a * f.w, 3.1, 0.45, 0.45, fire, 11, { house: 'wood', out: 0.28 });
        }
      } else { // houses, the temple, steps
        ring(b, 'carved', y, y ? 0.2 : 0.4, 0.1, 0.1); ring(b, 'carved', top - 0.28, 0.3, 0.08, 0.45);
        if (b.h >= 5) ring(b, 'tile', top - 0.8, 0.35, 0.04, 0.1);
        if (b.h >= 5) corners(b, 'block', 0.9, 0.06, y, top - 0.3);
        for (const f of faces) {
          const n = Math.max(1, Math.floor(f.w / 3.4)), gate = b.h === 6 && b.w === 8;
          for (let i = 0; i < n; i++) {
            const a = ((i + 0.5) / n - 0.5) * f.w;
            if (b.h >= 5) { niche(f, a, y + b.h * 0.48, 0.9, 1.5); if (b.h > 10) { niche(f, a, 9, 0.9, 1.4); banner(f, a, 2, 3.2, 'tile'); } }
            else if (b.h > 2) hang(f, 'carved', a, y + 0.7, f.w / n - 0.7, b.h - 1.3, 0.04);
          }
          if (gate) for (const a of [-2.6, 2.6]) { hang(f, 'carved', a, y, 0.9, b.h - 0.3, 0.16); hang(f, 'lamp', a, y + 0.6, 0.12, 4.2, 0.18, { from: 0.16, emit: line, power: 2 }); }
          else if (b.h === 6 && long > 9) { lamp(f, 0, 2.3, 0.45, 0.45, fire, 11, { house: 'wood', out: 0.28 }); for (const a of [-3, 3]) { hang(f, 'wood', a, 0, 1.5, 2.3, 0.06); hang(f, 'tile', a, 2.35, 2.2, 0.12, 0.9); } }
        }
      }
    }
    put('gold', 0, 9, 0, 2.4, 0.4, 2.4); put('lamp', 0, 9.4, 0, 1, 0.5, 1, { emit: line, power: 20 });
    // the paved ways, and the colour at every base's gate
    ring({ min: [-9.6, 0, -9.6], max: [9.6, 0, 9.6] }, 'paving', 0, 0.02, 0, 1.4, { res: 1 }); ring({ min: [-9.7, 0, -9.7], max: [9.7, 0, 9.7] }, 'tile', 0, 0.025, 0, 0.2, { res: 1 });
    for (const s of [-1, 1]) {
      for (const e of [-11, 11]) { put('paving', e, 0, s * 37.5, 5.2, 0.015, 5, { res: 1 }); put('paving', s * 37.5, 0, e, 5, 0.015, 5.2, { res: 1 }); put('tile', e, 0, s * 35, 5.2, 0.02, 0.25); put('tile', s * 35, 0, e, 0.25, 0.02, 5.2); }
      put('paving', 0, 0, s * 47, 9, 0.015, 7, { res: 1 }); put('paving', s * 47, 0, 0, 7, 0.015, 9, { res: 1 });
    }
    // drifts of sand in front of the outer walls: low steps, nothing to walk into
    for (let i = 0; i < 44; i++) {
      const e = Math.floor(rnd() * 4), t = (rnd() - 0.5) * 100, off = 52.9 + rnd() * 0.5, l = 2 + rnd() * 5;
      put('floor', e < 2 ? t : (e - 2.5) * 2 * off, 0, e < 2 ? (e - 0.5) * 2 * off : t, e < 2 ? l : 1.6, 0.05 + rnd() * 0.1, e < 2 ? 1.6 : l, { res: 1 });
    }
    // behind the walls: dunes, a town, towers and two pyramids
    const far = { res: 0.15 };
    put('floor', 0, -2.5, 0, 800, 0.1, 800, { res: 0.01, only: [3] });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * 2 * Math.PI, d = 74 + rnd() * 34, h = 8 + rnd() * 11, x = Math.cos(a) * d, z = Math.sin(a) * d, w = 8 + rnd() * 8, e = 8 + rnd() * 8;
      put(rnd() < 0.5 ? 'plaster' : 'block', x, -2, z, w, h + 2, e, far); put('carved', x, h, z, w + 0.6, 0.5, e + 0.6, far);
      if (rnd() < 0.5) put('plaster', x + w * 0.15, h, z, w * 0.5, 3 + rnd() * 3, e * 0.5, far);
    }
    for (const [x, z, h] of [[-66, 62, 34], [66, -60, 34], [70, 58, 28], [-70, -56, 28]]) {
      put('block', x, 0, z, 6, h, 6, far); put('carved', x, h, z, 7.4, 0.8, 7.4, far); put('plaster', x, h + 0.8, z, 4, 4, 4, far); put('tile', x, h + 4.8, z, 4.6, 0.7, 4.6, far); put('gold', x, h + 5.5, z, 1.4, 1.6, 1.4, far);
      for (const k of [0.35, 0.7]) put('tile', x, h * k, z, 6.3, 0.7, 6.3, far);
    }
    for (const [x, z, n] of [[-175, -120, 16], [165, 150, 12]]) for (let i = 0; i < n; i++) put('block', x, -2 + i * 5, z, (n - i) * 7, 5, (n - i) * 7, { res: 0.05 });
  }
  return parts;
}

// ---------- light map layout ----------
const UNLIT = new Set(['lamp', 'sign']); // glowing parts need no light
// Every visible face gets a rectangle of texels. at(s, t) gives the point, 0 to 1 along both sides;
// the first and last texel lie exactly on the edges, so nothing bleeds between neighbours.
export const ATLAS = 768;
const SPIN = 12; // sides of a round bar
export function layout(parts) {
  const faces = [];
  const texels = (length, res) => Math.max(2, Math.ceil(length * res - 1e-6) + 1);
  for (const p of parts) {
    const res = p.res ?? 1.5;
    if (p.axis === undefined) {
      const size = p.max.map((v, i) => v - p.min[i]);
      for (const i of p.only ?? [0, 1, 2, 3, 4, 5]) { // -x +x -y +y -z +z
        if (i === 2 && p.min[1] < 0.02) continue; // stands on the floor
        const axis = i >> 1, plus = i % 2, u = axis === 0 ? 2 : 0, v = axis === 1 ? 2 : 1;
        const n = [0, 0, 0]; n[axis] = plus ? 1 : -1;
        const at = (s, t) => { const o = [0, 0, 0]; o[axis] = plus ? p.max[axis] : p.min[axis]; o[u] = p.min[u] + size[u] * s; o[v] = p.min[v] + size[v] * t; return o; };
        faces.push({ part: p, m: i === 3 && p.top ? p.top : p.m, at, normal: () => n, u, v, size, face: i, w: texels(size[u], res), h: texels(size[v], res) });
      }
    } else {
      const b = (p.axis + 1) % 3, c = (p.axis + 2) % 3;
      const spot = (a, r, along) => { const o = [...p.at]; o[p.axis] += along; o[b] += Math.cos(a) * r; o[c] += Math.sin(a) * r; return o; };
      const side = (a) => { const o = [0, 0, 0]; o[b] = Math.cos(a); o[c] = Math.sin(a); return o; };
      faces.push({ part: p, m: p.m, spin: SPIN, at: (s, t) => spot(s * 2 * Math.PI, p.r + (p.r2 - p.r) * (1 - t), (t - 0.5) * p.len), normal: (s) => side(s * 2 * Math.PI), w: SPIN + 1, h: texels(p.len, res) });
      for (const e of [-1, 1]) {
        const n = [0, 0, 0], r = e > 0 ? p.r : p.r2; n[p.axis] = e;
        faces.push({ part: p, m: p.m, disc: SPIN, flip: e < 0, at: (s, t) => { const o = [...p.at]; o[p.axis] += e * p.len / 2; o[b] += (s * 2 - 1) * r; o[c] += (t * 2 - 1) * r; return o; }, normal: () => n, w: 2, h: 2 });
      }
    }
  }
  // shelves, tallest first
  const order = faces.filter((f) => !UNLIT.has(f.m)).sort((a, b) => b.h - a.h || b.w - a.w);
  let x = 0, y = 0, row = 0;
  for (const f of order) {
    if (x + f.w > ATLAS) { x = 0; y += row; row = 0; }
    f.x = x; f.y = y;
    x += f.w; row = Math.max(row, f.h);
  }
  return { faces, height: y + row };
}


// Changes whenever the light map no longer fits the map.
export function fingerprint(name, parts) {
  const { sky, sun, surfaces } = SCENES[name];
  // rounded: sines differ in the last digits between browsers
  const text = JSON.stringify([parts, sky, sun, Object.entries(surfaces).map(([k, v]) => [k, v.albedo])], (_, v) => (typeof v === 'number' ? Math.round(v * 500) / 500 : v));
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
