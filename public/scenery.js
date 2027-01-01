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

// sky.lift bends the picture so its low sun and clouds stand higher, sky.from leaves out its bottom part. sun.at points towards the sun.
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
    p.min[f.axis] = Math.min(f.at + f.s * from, f.at + f.s * out); p.max[f.axis] = Math.max(f.at + f.s * from, f.at + f.s * out);
    parts.push(p);
    return p;
  };
  const facesOf = (b) => [0, 2].flatMap((axis) => [-1, 1].map((s) => {
    const side = 2 - axis;
    return { axis, s, at: s > 0 ? b.max[axis] : b.min[axis], mid: (b.min[side] + b.max[side]) / 2, w: b.max[side] - b.min[side], y: b.min[1], h: b.max[1] - b.min[1], front: axis * 2 + (s > 0 ? 1 : 0) };
  }));
  const walls = [0, 2].flatMap((axis) => [-1, 1].map((s) => ({ axis, s: -s, at: s * 32, mid: 0, w: 64, y: 0, h: scene.wall, front: axis * 2 + (s > 0 ? 0 : 1) })));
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
    const p = { m: side, top, min: [...min], max: [...max], res: floor ? 4.5 : wall ? 2 : 4 };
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
