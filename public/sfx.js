// Every sound is made here, sample by sample, when the page loads: no audio files.
// A sound is a few layers: a hard transient, a body, moving metal, a tail. The room is a reverb on top.
const RATE = 44100, TAU = Math.PI * 2;
const { exp, sin, cos, tan, tanh, min, max, abs, floor, hypot, random } = Math;
const rnd = (n) => (random() - 0.5) * 2 * n;
const slide = (from, to, k) => from * (to / from) ** min(1, k);

// ---------- layers. b: samples, at: start in seconds, fall: seconds until a layer is 1/e as loud ----------
// filtered noise. lo and hi: [from, to] in Hz over `sweep` seconds; what lies between passes
function hiss(b, { at = 0, gain, rise = 0.0004, fall, lo = [20, 20], hi = [18000, 18000], sweep = fall * 2, hold = 0, q = 0.75 }) {
  let i = floor(at * RATE), h1 = 0, h2 = 0, l1 = 0, l2 = 0, gh = 0, gl = 0;
  const r = 1 / q;
  for (let n = 0; i < b.length; i++, n++) {
    const t = n / RATE, env = t < rise ? t / rise : exp(-max(0, t - rise - hold) / fall);
    if (env < 0.0004 && t > rise) break;
    if (n % 32 === 0) { gh = tan(Math.PI * slide(lo[0], lo[1], t / sweep) / RATE); gl = tan(Math.PI * min(20000, slide(hi[0], hi[1], t / sweep)) / RATE); }
    // two state variable filters: high pass, then low pass
    const x = random() * 2 - 1, hp = (x - (r + gh) * h1 - h2) / (1 + gh * (r + gh)), bp = gh * hp + h1, lp = gh * bp + h2;
    h1 = gh * hp + bp; h2 = gh * bp + lp;
    const hp2 = (hp - (r + gl) * l1 - l2) / (1 + gl * (r + gl)), bp2 = gl * hp2 + l1, lp2 = gl * bp2 + l2;
    l1 = gl * hp2 + bp2; l2 = gl * bp2 + lp2;
    b[i] += lp2 * env * gain;
  }
}
// a falling sine: the punch in the chest
function thump(b, { at = 0, gain, from, to, bend = 0.03, fall, rise = 0.0008, drive = 0 }) {
  let phase = 0;
  for (let i = floor(at * RATE), n = 0; i < b.length; i++, n++) {
    const t = n / RATE, env = min(1, t / rise) * exp(-t / fall);
    if (env < 0.0004 && t > rise) break;
    phase += (to + (from - to) * exp(-t / bend)) / RATE;
    const s = sin(phase * TAU);
    b[i] += (drive ? tanh(s * env * drive) / tanh(drive) : s * env) * gain;
  }
}
// struck metal: partials that are not in tune, the high ones die first
function ring(b, { at = 0, gain, base, parts = [1, 2.76, 5.4, 8.93], fall, rise = 0.0003, bend = 0 }) {
  parts.forEach((p, k) => {
    const f = base * p * (1 + rnd(0.012)), start = random() * TAU, die = fall / (1 + k * 0.7), loud = gain / (1 + k * 0.8);
    if (f > 19000) return;
    for (let i = floor(at * RATE), n = 0; i < b.length; i++, n++) {
      const t = n / RATE, env = min(1, t / rise) * exp(-t / die);
      if (env < 0.0006 && t > rise) break;
      b[i] += sin(start + TAU * f * t * (1 + bend * t)) * env * loud;
    }
  });
}
// two hard parts meeting
function clack(b, at, gain, base, fall = 0.012) {
  hiss(b, { at, gain, fall: 0.0035, lo: [base * 0.8, base * 0.8], hi: [11000, 6000] });
  ring(b, { at, gain: gain * 0.45, base, parts: [1, 1.58, 2.41, 3.9, 5.7], fall });
  thump(b, { at, gain: gain * 0.35, from: base * 0.3, to: base * 0.14, fall: 0.014 });
}
const squash = (b, drive) => { for (let i = 0; i < b.length; i++) b[i] = tanh(b[i] * drive); };
// copies that arrive later and duller, like off a far wall
function echo(b, times) {
  const dry = b.slice();
  for (const [at, gain, soft] of times) {
    let y = 0;
    for (let i = floor(at * RATE), n = 0; i < b.length; i++, n++) { y += (dry[n] - y) * soft; b[i] += y * gain; }
  }
}
// air pushed aside by something thin and fast
function whoosh(b, { at = 0, gain, long, from, peak, q = 1.6 }) {
  const mid = long * 0.42;
  hiss(b, { at, gain, rise: mid, fall: long * 0.16, lo: [from, peak], hi: [from * 2.6, peak * 2.4], sweep: mid, q });
  hiss(b, { at: at + mid * 0.8, gain: gain * 0.35, rise: 0.01, fall: long * 0.2, lo: [peak * 1.5, from], hi: [peak * 3, from * 3], sweep: long * 0.6 });
}

// ---------- recipes: [seconds, how many versions, layers] ----------
const RECIPES = {
  shot0: [0.95, 3, (b) => { // a heavy revolver
    hiss(b, { gain: 2.4, fall: 0.0045 });
    hiss(b, { gain: 3, fall: 0.034, hi: [7000, 1100], lo: [220, 150] });
    hiss(b, { gain: 4, fall: 0.05, hi: [900, 420], lo: [160, 110] });
    thump(b, { gain: 0.75, from: 420, to: 98, bend: 0.014, fall: 0.05, drive: 2 });
    squash(b, 1.5);
    hiss(b, { at: 0.004, gain: 0.7, fall: 0.15, hi: [3600, 420], lo: [180, 110], sweep: 0.4 });
    echo(b, [[0.061, 0.16, 0.22], [0.117, 0.11, 0.14], [0.203, 0.07, 0.08]]);
    ring(b, { at: 0.002, gain: 0.05, base: 2150, fall: 0.06 });
    clack(b, 0.135, 0.1, 2500); // the cylinder turns and locks
  }],
  shot1: [1.25, 3, (b) => {
    hiss(b, { gain: 2.4, fall: 0.008 });
    hiss(b, { gain: 3.2, fall: 0.055, hi: [5200, 700], lo: [160, 100] });
    hiss(b, { gain: 5, fall: 0.08, hi: [600, 260], lo: [90, 70] });
    thump(b, { gain: 1.1, from: 260, to: 62, bend: 0.022, fall: 0.09, drive: 2.5 });
    squash(b, 1.5);
    hiss(b, { at: 0.006, gain: 0.9, fall: 0.24, hi: [2400, 260], lo: [110, 80], sweep: 0.6 });
    echo(b, [[0.073, 0.2, 0.16], [0.141, 0.14, 0.1], [0.247, 0.09, 0.06]]);
  }],
  rack: [0.36, 2, (b) => { // the pump: back, then home
    hiss(b, { gain: 0.24, rise: 0.02, fall: 0.03, lo: [1400, 2200], hi: [5200, 7000], sweep: 0.05 });
    clack(b, 0.042, 0.8, 1250, 0.016);
    clack(b, 0.056, 0.35, 2300);
    hiss(b, { at: 0.13, gain: 0.24, rise: 0.025, fall: 0.025, lo: [2000, 1300], hi: [6400, 4600], sweep: 0.05 });
    clack(b, 0.185, 1, 980, 0.02);
    clack(b, 0.197, 0.4, 1900);
  }],
  // the same pump in two parts, timed by the hand that works it
  rackBack: [0.16, 2, (b) => { hiss(b, { gain: 0.24, rise: 0.02, fall: 0.03, lo: [1400, 2200], hi: [5200, 7000], sweep: 0.05 }); clack(b, 0.02, 0.8, 1250, 0.016); clack(b, 0.034, 0.35, 2300); }],
  rackForward: [0.18, 2, (b) => { clack(b, 0.018, 1, 980, 0.02); clack(b, 0.03, 0.4, 1900); }],
  cock: [0.1, 3, (b) => { clack(b, 0, 0.45, 3100, 0.012); clack(b, 0.028, 1, 2100, 0.02); }],
  shot3: [0.6, 4, (b) => { // assault rifle: short and hard, and the bolt runs under it
    hiss(b, { gain: 2.6, fall: 0.0035 });
    hiss(b, { gain: 3, fall: 0.022, hi: [8500, 1700], lo: [300, 220] });
    hiss(b, { gain: 2.6, fall: 0.032, hi: [1200, 520], lo: [180, 130] });
    thump(b, { gain: 0.5, from: 360, to: 118, bend: 0.01, fall: 0.03, drive: 2 });
    squash(b, 1.5);
    hiss(b, { at: 0.004, gain: 0.45, fall: 0.09, hi: [4200, 600], lo: [240, 150], sweep: 0.25 });
    echo(b, [[0.057, 0.13, 0.22], [0.121, 0.08, 0.12]]);
    clack(b, 0.028, 0.09, 2100);
    clack(b, 0.062, 0.12, 1700);
  }],
  shot4: [1.1, 3, (b) => { // Desert Eagle: a sharp crack on top of a cannon, then the slide comes home
    hiss(b, { gain: 2.8, fall: 0.005 });
    hiss(b, { gain: 3.2, fall: 0.042, hi: [7800, 1000], lo: [200, 130] });
    hiss(b, { gain: 4.6, fall: 0.066, hi: [800, 340], lo: [120, 85] });
    thump(b, { gain: 1, from: 380, to: 76, bend: 0.018, fall: 0.07, drive: 2.5 });
    squash(b, 1.6);
    hiss(b, { at: 0.005, gain: 0.8, fall: 0.19, hi: [3200, 360], lo: [150, 95], sweep: 0.5 });
    echo(b, [[0.067, 0.18, 0.2], [0.129, 0.13, 0.12], [0.221, 0.08, 0.07]]);
    clack(b, 0.05, 0.09, 1900);
    clack(b, 0.12, 0.13, 1350, 0.018);
  }],
  shot5: [1.3, 3, (b) => { // double barrel: short barrels, more bark and more bottom
    hiss(b, { gain: 2.8, fall: 0.01 });
    hiss(b, { gain: 3.6, fall: 0.048, hi: [6400, 800], lo: [170, 100] });
    hiss(b, { gain: 5.4, fall: 0.09, hi: [520, 210], lo: [75, 55] });
    thump(b, { gain: 1.3, from: 230, to: 52, bend: 0.026, fall: 0.11, drive: 3 });
    squash(b, 1.7);
    hiss(b, { at: 0.006, gain: 1, fall: 0.26, hi: [2100, 220], lo: [95, 70], sweep: 0.6 });
    echo(b, [[0.079, 0.2, 0.15], [0.153, 0.15, 0.09], [0.263, 0.1, 0.06]]);
  }],
  shot7: [1.9, 3, (b) => { // sniper rifle: a whip crack, a heavy blow, and it rolls away over the walls
    hiss(b, { gain: 3.2, fall: 0.006 });
    hiss(b, { gain: 3.4, fall: 0.05, hi: [9000, 900], lo: [220, 120] });
    hiss(b, { gain: 5, fall: 0.1, hi: [620, 230], lo: [85, 55] });
    thump(b, { gain: 1.3, from: 300, to: 48, bend: 0.024, fall: 0.12, drive: 3 });
    squash(b, 1.7);
    hiss(b, { at: 0.006, gain: 1, fall: 0.42, hi: [2800, 240], lo: [110, 70], sweep: 0.9 });
    echo(b, [[0.093, 0.24, 0.16], [0.187, 0.19, 0.1], [0.334, 0.14, 0.06], [0.52, 0.09, 0.04]]);
  }],
  shot10: [1.5, 3, (b) => { // hunting rifle: a dry crack, lighter below, one clear echo from the hills
    hiss(b, { gain: 3, fall: 0.005 });
    hiss(b, { gain: 3.3, fall: 0.036, hi: [9500, 1300], lo: [300, 170] });
    hiss(b, { gain: 3.8, fall: 0.07, hi: [820, 320], lo: [120, 80] });
    thump(b, { gain: 1, from: 330, to: 66, bend: 0.02, fall: 0.08, drive: 2.5 });
    squash(b, 1.6);
    hiss(b, { at: 0.005, gain: 0.8, fall: 0.28, hi: [3200, 330], lo: [150, 95], sweep: 0.7 });
    echo(b, [[0.11, 0.18, 0.18], [0.29, 0.16, 0.09]]);
  }],
  boltUp: [0.1, 2, (b) => { clack(b, 0, 0.7, 2500, 0.012); clack(b, 0.03, 0.9, 1500, 0.014); }],
  boltBack: [0.2, 2, (b) => { hiss(b, { gain: 0.28, rise: 0.03, fall: 0.035, lo: [1500, 2400], hi: [5600, 7600], sweep: 0.08 }); clack(b, 0.085, 1, 1150, 0.018); }],
  boltForward: [0.2, 2, (b) => { hiss(b, { gain: 0.26, rise: 0.025, fall: 0.035, lo: [2200, 1400], hi: [7000, 5000], sweep: 0.08 }); clack(b, 0.088, 1, 920, 0.02); clack(b, 0.1, 0.4, 2100); }],
  boltDown: [0.12, 2, (b) => { clack(b, 0.02, 1, 1250, 0.02); clack(b, 0.034, 0.5, 2700, 0.012); }],
  scope: [0.16, 2, (b) => { hiss(b, { gain: 0.3, rise: 0.05, fall: 0.035, lo: [350, 700], hi: [1800, 3200], sweep: 0.1 }); clack(b, 0.1, 0.16, 1900, 0.01); }],
  slideBack: [0.14, 2, (b) => { hiss(b, { gain: 0.2, rise: 0.018, fall: 0.022, lo: [1800, 2600], hi: [6000, 8000], sweep: 0.04 }); clack(b, 0.034, 0.8, 1750, 0.014); }],
  slideForward: [0.15, 2, (b) => { clack(b, 0.006, 1, 1300, 0.018); clack(b, 0.018, 0.45, 2500, 0.014); }],
  magOut: [0.2, 2, (b) => { clack(b, 0, 0.5, 2700, 0.01); hiss(b, { at: 0.02, gain: 0.3, rise: 0.03, fall: 0.03, lo: [900, 1500], hi: [3800, 5200], sweep: 0.06 }); }],
  magIn: [0.2, 2, (b) => { hiss(b, { gain: 0.28, rise: 0.03, fall: 0.02, lo: [1300, 900], hi: [5000, 3600], sweep: 0.05 }); clack(b, 0.06, 1, 1050, 0.016); clack(b, 0.074, 0.4, 2400); }],
  breakOpen: [0.34, 2, (b) => { // latch, hinge, and the ejectors kick
    clack(b, 0, 0.55, 2300, 0.014);
    hiss(b, { at: 0.02, gain: 0.2, rise: 0.04, fall: 0.04, lo: [700, 1100], hi: [2600, 3800], sweep: 0.08 });
    clack(b, 0.115, 1, 820, 0.026);
    clack(b, 0.13, 0.4, 2900);
  }],
  shellsIn: [0.3, 3, (b) => { for (const at of [0, 0.05]) { hiss(b, { at, gain: 0.3, rise: 0.012, fall: 0.016, lo: [500, 800], hi: [2600, 3400] }); thump(b, { at: at + 0.03, gain: 0.5, from: 420, to: 260, bend: 0.006, fall: 0.014 }); clack(b, at + 0.034, 0.3, 2100); } }],
  snapShut: [0.26, 2, (b) => { clack(b, 0, 1, 720, 0.028); clack(b, 0.012, 0.6, 1650, 0.02); clack(b, 0.05, 0.3, 2800); }],
  empty: [0.09, 1, (b) => clack(b, 0, 1, 2600)],
  swap: [0.24, 2, (b) => { hiss(b, { gain: 0.3, rise: 0.05, fall: 0.03, lo: [700, 1500], hi: [3000, 5000] }); clack(b, 0.12, 0.7, 1700); }],
  casing: [0.5, 4, (b) => { // brass on stone: three quick hops
    let at = 0;
    for (const g of [1, 0.45, 0.22, 0.1]) { ring(b, { at, gain: g, base: 3900 + rnd(500), parts: [1, 1.47, 2.09, 2.9], fall: 0.05 }); hiss(b, { at, gain: g * 0.4, fall: 0.002, lo: [3000, 3000] }); at += 0.13 * g ** 0.4 * (0.7 + random() * 0.5); }
  }],
  shell: [0.34, 3, (b) => { // a plastic hull with a brass foot
    let at = 0;
    for (const g of [1, 0.4, 0.18]) { thump(b, { at, gain: g * 0.7, from: 950, to: 620, bend: 0.004, fall: 0.011 }); ring(b, { at, gain: g * 0.3, base: 2900, parts: [1, 1.6, 2.3], fall: 0.018 }); hiss(b, { at, gain: g * 0.4, fall: 0.003, lo: [900, 900], hi: [6000, 5000] }); at += 0.12 * g ** 0.4; }
  }],
  impact: [0.4, 3, (b) => { // a bullet in stone, then grit
    hiss(b, { gain: 1.6, fall: 0.009, lo: [700, 500], hi: [12000, 5000] });
    thump(b, { gain: 0.7, from: 420, to: 130, bend: 0.01, fall: 0.03 });
    ring(b, { gain: 0.12, base: 3100, fall: 0.03 });
    for (let i = 0; i < 9; i++) hiss(b, { at: 0.03 + random() * 0.24, gain: 0.2 * random(), fall: 0.004, lo: [2000, 2000], hi: [9000, 7000] });
  }],

  slash: [0.36, 3, (b) => { whoosh(b, { gain: 1, long: 0.24, from: 500, peak: 1900 }); ring(b, { at: 0.07, gain: 0.03, base: 4300, parts: [1, 1.51, 2.2], fall: 0.1, rise: 0.02 }); }],
  spin: [0.17, 3, (b) => { whoosh(b, { gain: 0.55, long: 0.12, from: 1500, peak: 4200 }); clack(b, 0.088, 0.24, 3400, 0.018); }],
  flick: [0.13, 3, (b) => { clack(b, 0, 0.55, 3900, 0.02); clack(b, 0.031, 1, 2700, 0.028); }],
  twirl: [0.3, 3, (b) => { whoosh(b, { gain: 0.9, long: 0.26, from: 260, peak: 1100 }); ring(b, { at: 0.08, gain: 0.02, base: 2100, parts: [1, 1.6], fall: 0.1, rise: 0.03 }); }], // a scythe turns on the hand
  catch: [0.12, 3, (b) => { thump(b, { gain: 0.5, from: 240, to: 120, fall: 0.03 }); clack(b, 0.004, 0.5, 1500, 0.02); }], // a handle lands in the palm
  // a butterfly knife: a handle swings by, and claps against the other one
  whirl: [0.15, 3, (b) => { whoosh(b, { gain: 0.6, long: 0.12, from: 1100, peak: 3300 }); ring(b, { at: 0.03, gain: 0.02, base: 5200, parts: [1, 1.43], fall: 0.05, rise: 0.02 }); }],
  clap: [0.16, 5, (b) => { clack(b, 0, 1, 2500 + rnd(250), 0.022); clack(b, 0.011 + random() * 0.006, 0.4, 3700); ring(b, { gain: 0.14, base: 4700 + rnd(300), parts: [1, 1.37, 1.9], fall: 0.04 }); }],
  hook: [0.4, 3, (b) => { clack(b, 0, 0.7, 2300, 0.02); whoosh(b, { gain: 0.8, long: 0.2, from: 700, peak: 2600 }); clack(b, 0.11, 1, 1500, 0.03); ring(b, { at: 0.11, gain: 0.16, base: 1900, parts: [1, 1.47, 2.3], fall: 0.05 }); }],
  unhook: [0.2, 2, (b) => { whoosh(b, { gain: 0.5, long: 0.12, from: 1800, peak: 700 }); clack(b, 0.05, 0.6, 2600, 0.02); }],
  stab: [0.42, 3, (b) => { // the blade goes in
    hiss(b, { gain: 1.3, fall: 0.012, lo: [500, 500], hi: [8000, 3500] });
    thump(b, { gain: 0.5, from: 230, to: 96, bend: 0.016, fall: 0.035, drive: 2 });
    for (let i = 0; i < 5; i++) hiss(b, { at: 0.012 + i * 0.013 + random() * 0.008, gain: 1.1, fall: 0.013, lo: [380, 240], hi: [2200, 1000], q: 2.2 });
    ring(b, { at: 0.01, gain: 0.07, base: 3700, fall: 0.09 });
  }],
  // a dull slap and something wet, under a short tick that says "hit"
  hit: [0.26, 4, (b) => {
    thump(b, { gain: 0.42, from: 290, to: 125, bend: 0.01, fall: 0.022, drive: 2 });
    hiss(b, { gain: 2, fall: 0.013, lo: [350, 300], hi: [4800, 1700] });
    hiss(b, { at: 0.016, gain: 1.1, fall: 0.026, lo: [320, 220], hi: [1700, 700], q: 2 });
    ring(b, { gain: 0.24, base: 1850, parts: [1, 2.02], fall: 0.022 });
  }],
  head: [0.5, 3, (b) => {
    hiss(b, { gain: 1.5, fall: 0.008, lo: [600, 600], hi: [12000, 5000] });
    thump(b, { gain: 0.55, from: 340, to: 130, bend: 0.012, fall: 0.028, drive: 2 });
    for (let i = 0; i < 4; i++) hiss(b, { at: 0.008 + i * 0.012, gain: 1, fall: 0.01, lo: [900, 500], hi: [3600, 1700], q: 2 });
    ring(b, { at: 0.004, gain: 0.4, base: 1480, parts: [1, 1.5, 2.41, 3.3], fall: 0.12 });
  }],
  hurt: [0.4, 3, (b) => {
    thump(b, { gain: 0.45, from: 210, to: 92, bend: 0.025, fall: 0.055, drive: 2.5 });
    hiss(b, { gain: 2.6, fall: 0.03, lo: [160, 120], hi: [2600, 700] });
    hiss(b, { at: 0.02, gain: 0.9, fall: 0.03, lo: [300, 220], hi: [1500, 600], q: 2 });
  }],
  punch: [0.24, 3, (b) => { whoosh(b, { gain: 1, long: 0.17, from: 240, peak: 900 }); thump(b, { at: 0.04, gain: 0.2, from: 120, to: 60, fall: 0.03 }); }],
  punchHit: [0.42, 3, (b) => {
    hiss(b, { gain: 1.5, fall: 0.011, lo: [200, 200], hi: [6500, 2000] });
    hiss(b, { gain: 3, fall: 0.03, lo: [150, 120], hi: [1500, 500] });
    thump(b, { gain: 0.5, from: 260, to: 88, bend: 0.02, fall: 0.055, drive: 3 });
    clack(b, 0.004, 0.3, 1100, 0.02);
    squash(b, 1.2);
  }],
  parry: [1.5, 2, (b) => { // a bell with a cannon under it
    hiss(b, { gain: 1.6, fall: 0.006, lo: [900, 900] });
    thump(b, { gain: 0.8, from: 200, to: 64, bend: 0.04, fall: 0.1, drive: 2.5 });
    ring(b, { gain: 0.85, base: 1180, parts: [1, 1.005, 2.32, 2.76, 4.12, 5.4], fall: 0.42 });
    hiss(b, { at: 0.01, gain: 0.16, fall: 0.28, lo: [4000, 2500], hi: [13000, 6000] });
  }],
  coin: [0.75, 3, (b) => { // off the thumb nail, then it sings as it turns
    clack(b, 0, 0.3, 3000);
    ring(b, { gain: 0.8, base: 3320, parts: [1, 1.004, 1.71, 2.63], fall: 0.24 });
    for (let i = floor(0.03 * RATE); i < b.length; i++) b[i] *= 0.7 + 0.3 * cos((i / RATE - 0.03) * TAU * 17);
  }],
  ricochet: [0.9, 3, (b) => {
    hiss(b, { gain: 1.2, fall: 0.006, lo: [1500, 1500] });
    ring(b, { gain: 0.75, base: 2500, parts: [1, 1.52, 2.44, 3.1], fall: 0.2 });
    ring(b, { at: 0.02, gain: 0.4, base: 3300, parts: [1, 1.02], fall: 0.22, rise: 0.02, bend: -0.9 }); // whines away
    whoosh(b, { at: 0.01, gain: 0.25, long: 0.3, from: 3600, peak: 1500, q: 3 });
  }],

  dash: [0.42, 3, (b) => { whoosh(b, { gain: 1, long: 0.3, from: 420, peak: 1500, q: 1.1 }); thump(b, { gain: 0.6, from: 130, to: 45, bend: 0.03, fall: 0.06 }); hiss(b, { gain: 0.3, fall: 0.012, lo: [300, 300], hi: [4000, 1500] }); }],
  slide: [0.4, 2, (b) => { thump(b, { gain: 0.6, from: 120, to: 60, fall: 0.04 }); hiss(b, { gain: 0.8, rise: 0.012, fall: 0.09, lo: [420, 700], hi: [3600, 2200] }); }],
  jump: [0.24, 3, (b) => { thump(b, { gain: 0.7, from: 90, to: 150, bend: 0.03, fall: 0.03 }); hiss(b, { gain: 0.6, fall: 0.014, lo: [300, 300], hi: [3200, 1500] }); whoosh(b, { at: 0.01, gain: 0.4, long: 0.17, from: 350, peak: 1000 }); }],
  wallJump: [0.28, 3, (b) => { thump(b, { gain: 1, from: 190, to: 75, fall: 0.035 }); hiss(b, { gain: 0.9, fall: 0.018, lo: [400, 300], hi: [4600, 2000] }); whoosh(b, { at: 0.02, gain: 0.5, long: 0.19, from: 450, peak: 1400 }); }],
  land: [0.3, 3, (b) => { thump(b, { gain: 0.55, from: 170, to: 78, bend: 0.018, fall: 0.034, drive: 1.5 }); hiss(b, { gain: 2, fall: 0.02, lo: [150, 150], hi: [2600, 800] }); hiss(b, { at: 0.02, gain: 0.16, fall: 0.05, lo: [1500, 1500], hi: [7000, 4000] }); }],
  step: [0.17, 5, (b) => { // heel, then sole
    const low = 96 + rnd(12);
    thump(b, { gain: 0.42, from: low * 2, to: low, bend: 0.01, fall: 0.024 });
    hiss(b, { gain: 1.1, fall: 0.008, lo: [260, 260], hi: [3400 + rnd(700), 1600] });
    hiss(b, { at: 0.026 + random() * 0.012, gain: 0.4, rise: 0.004, fall: 0.018, lo: [900, 900], hi: [5600, 3500] });
  }],
  slamStart: [0.4, 2, (b) => { whoosh(b, { gain: 1, long: 0.34, from: 500, peak: 2200 }); thump(b, { gain: 0.3, from: 200, to: 60, bend: 0.1, fall: 0.1 }); }],
  slamLand: [1, 2, (b) => {
    hiss(b, { gain: 1.4, fall: 0.012, hi: [8000, 3000] });
    thump(b, { gain: 1.1, from: 190, to: 52, bend: 0.035, fall: 0.12, drive: 3 });
    hiss(b, { gain: 4, fall: 0.09, hi: [2600, 420], lo: [90, 70] });
    squash(b, 1.4);
    for (let i = 0; i < 16; i++) hiss(b, { at: 0.08 + random() ** 1.5 * 0.6, gain: 0.2 * random(), fall: 0.008, lo: [700, 700], hi: [5000, 2500] }); // rubble
  }],
  wave: [0.9, 2, (b) => { thump(b, { gain: 0.8, from: 120, to: 48, bend: 0.1, fall: 0.15, drive: 2 }); hiss(b, { gain: 3, rise: 0.05, fall: 0.16, lo: [80, 40], hi: [1900, 220], sweep: 0.5 }); }],

  kill: [0.8, 2, (b) => { // a heavy stamp and a blade's ring
    thump(b, { gain: 0.75, from: 210, to: 66, bend: 0.03, fall: 0.085, drive: 2.5 });
    hiss(b, { gain: 1, fall: 0.014, lo: [300, 300], hi: [9000, 3000] });
    for (let i = 0; i < 5; i++) hiss(b, { at: 0.02 + random() * 0.1, gain: 1.2, fall: 0.018, lo: [350, 220], hi: [1900, 800], q: 2 });
    ring(b, { at: 0.03, gain: 0.32, base: 740, parts: [1, 1.5, 2.25, 3.02], fall: 0.22 });
  }],
  die: [1.4, 1, (b) => { thump(b, { gain: 0.9, from: 150, to: 44, bend: 0.2, fall: 0.25, drive: 2 }); hiss(b, { gain: 2.6, fall: 0.25, lo: [50, 30], hi: [1800, 120], sweep: 0.8 }); ring(b, { gain: 0.14, base: 210, parts: [1, 1.06, 2.1], fall: 0.5 }); }],
  win: [2, 1, (b) => { [0, 0.16, 0.32, 0.5].forEach((at, i) => { thump(b, { at, gain: 0.8, from: 150, to: 45, fall: 0.1, drive: 2 }); ring(b, { at, gain: 0.5, base: [294, 440, 587, 880][i], parts: [1, 1.004, 2, 3.01, 4.02], fall: i === 3 ? 0.55 : 0.2 }); }); }],
  // ---------- Overkill ----------
  boom: [1.3, 3, (b) => {
    hiss(b, { gain: 2, fall: 0.008 });
    thump(b, { gain: 1.1, from: 170, to: 46, bend: 0.04, fall: 0.15, drive: 3 });
    hiss(b, { gain: 5, fall: 0.12, hi: [1900, 240], lo: [70, 45], sweep: 0.4 });
    squash(b, 1.6);
    for (let i = 0; i < 9; i++) hiss(b, { at: 0.1 + random() ** 1.4 * 0.7, gain: 0.25 * random(), fall: 0.01, lo: [500, 500], hi: [4200, 2000] });
    echo(b, [[0.09, 0.16, 0.12], [0.19, 0.1, 0.08]]);
  }],
  shieldUp: [0.55, 2, (b) => { thump(b, { gain: 0.5, from: 90, to: 240, bend: 0.06, fall: 0.11 }); ring(b, { gain: 0.35, base: 620, parts: [1, 1.5, 2.01, 3.02], fall: 0.14, rise: 0.02 }); whoosh(b, { gain: 0.6, long: 0.3, from: 500, peak: 2600 }); }],
  shieldHit: [0.6, 3, (b) => { hiss(b, { gain: 1, fall: 0.006, lo: [900, 900] }); thump(b, { gain: 0.7, from: 420, to: 130, bend: 0.02, fall: 0.05, drive: 2 }); ring(b, { gain: 0.6, base: 930, parts: [1, 1.01, 1.98, 3.4], fall: 0.15, bend: -0.25 }); }],
  blast: [0.9, 2, (b) => { thump(b, { gain: 1, from: 240, to: 40, bend: 0.08, fall: 0.16, drive: 2.5 }); hiss(b, { gain: 3, rise: 0.01, fall: 0.13, lo: [90, 50], hi: [3200, 260], sweep: 0.4 }); ring(b, { gain: 0.12, base: 310, parts: [1, 1.5, 2.2], fall: 0.2, bend: -0.5 }); }],
  frost: [0.9, 2, (b) => { // a sheet of ice that cracks as it spreads
    hiss(b, { gain: 0.7, rise: 0.03, fall: 0.2, lo: [2400, 1500], hi: [12000, 5000] });
    thump(b, { gain: 0.5, from: 160, to: 70, fall: 0.07 });
    for (let i = 0; i < 16; i++) { const at = random() ** 1.5 * 0.5; hiss(b, { at, gain: 0.9 * random(), fall: 0.004, lo: [1800, 1800], hi: [9000, 6000] }); ring(b, { at, gain: 0.16 * random(), base: 2400 + random() * 2600, parts: [1, 1.7], fall: 0.05 }); }
  }],
  inferno: [1.1, 2, (b) => { hiss(b, { gain: 3.4, rise: 0.05, fall: 0.24, lo: [110, 80], hi: [900, 3200], sweep: 0.3 }); thump(b, { gain: 0.6, from: 110, to: 50, bend: 0.1, fall: 0.18, drive: 2 }); for (let i = 0; i < 26; i++) hiss(b, { at: 0.05 + random() * 0.8, gain: 0.5 * random(), fall: 0.006, lo: [900, 900], hi: [6000, 3000] }); }],
  lock: [0.7, 2, (b) => { for (let i = 0; i < 6; i++) clack(b, i * 0.032 + random() * 0.01, 0.35, 1500 + random() * 900, 0.02); clack(b, 0.24, 1, 760, 0.05); thump(b, { at: 0.24, gain: 0.7, from: 180, to: 60, fall: 0.07, drive: 2 }); }],
  heal: [1.1, 1, (b) => { [523, 659, 784].forEach((f, i) => ring(b, { at: i * 0.07, gain: 0.35, base: f, parts: [1, 1.003, 2, 3], fall: 0.26, rise: 0.03 })); hiss(b, { gain: 0.14, rise: 0.1, fall: 0.25, lo: [3000, 3000], hi: [9000, 7000] }); }],
  teleport: [0.6, 2, (b) => { whoosh(b, { gain: 0.9, long: 0.3, from: 3400, peak: 600, q: 2.5 }); ring(b, { gain: 0.3, base: 420, parts: [1, 1.49, 2.27], fall: 0.14, bend: 1.6 }); thump(b, { at: 0.16, gain: 0.8, from: 260, to: 55, bend: 0.03, fall: 0.07, drive: 2 }); }],
  saw: [0.8, 3, (b) => { // overlaps itself into one long whirr
    ring(b, { gain: 0.25, base: 690, parts: [1, 1.02, 2.03, 3.05, 4.1], fall: 0.4, rise: 0.12 });
    hiss(b, { gain: 1, rise: 0.14, hold: 0.3, fall: 0.12, lo: [1900, 1900], hi: [6500, 6500], q: 2 });
    for (let i = 0; i < b.length; i++) b[i] *= 0.65 + 0.35 * sin(i / RATE * TAU * 72);
  }],
  bulletBounce: [0.3, 3, (b) => { hiss(b, { gain: 0.8, fall: 0.005, lo: [1200, 1200] }); ring(b, { gain: 0.6, base: 1900, parts: [1, 1.52, 2.4], fall: 0.06, bend: 0.7 }); }],
  rank: [0.4, 1, (b) => { ring(b, { gain: 0.6, base: 880, parts: [1, 1.5, 3], fall: 0.1 }); hiss(b, { gain: 0.4, fall: 0.006, lo: [1500, 1500] }); }],
};
// how loud each one peaks (the rest of the game is mixed against a gunshot at 1), and how much room it gets
const LEVEL = {
  shot0: 0.86, shot1: 1, rack: 0.34, rackBack: 0.3, rackForward: 0.34, cock: 0.18, shot3: 0.62, shot4: 0.95, shot5: 1.05, shot7: 1.15, shot10: 1, boltUp: 0.2, boltBack: 0.3, boltForward: 0.32, boltDown: 0.26, scope: 0.12, slideBack: 0.24, slideForward: 0.28, magOut: 0.2, magIn: 0.3, breakOpen: 0.34, shellsIn: 0.26, snapShut: 0.38, empty: 0.2, swap: 0.2, casing: 0.13, shell: 0.15, impact: 0.5, slash: 0.34, spin: 0.14, flick: 0.17, whirl: 0.1, clap: 0.19, twirl: 0.2, catch: 0.16,
  hook: 0.34, unhook: 0.14, stab: 0.72, hit: 0.62, head: 0.7, hurt: 0.7, punch: 0.4, punchHit: 0.85, parry: 0.9, coin: 0.2, ricochet: 0.36, dash: 0.42, slide: 0.36,
  jump: 0.28, wallJump: 0.36, land: 0.42, step: 0.2, slamStart: 0.36, slamLand: 0.95, wave: 0.7, kill: 0.8, die: 0.8, win: 0.6, rank: 0.2,
  boom: 0.95, shieldUp: 0.4, shieldHit: 0.55, blast: 0.75, frost: 0.5, inferno: 0.65, lock: 0.6, heal: 0.36, teleport: 0.5, saw: 0.3, bulletBounce: 0.26,
};
const ROOM = { shot0: 0.34, shot1: 0.4, shot3: 0.3, shot4: 0.38, shot5: 0.42, shot7: 0.5, shot10: 0.45, slamLand: 0.35, wave: 0.3, parry: 0.4, ricochet: 0.4, kill: 0.3, impact: 0.3, coin: 0.25, win: 0.4, die: 0.4, casing: 0.3, boom: 0.4, blast: 0.3, teleport: 0.3 };
const REACH = { shot0: 16, shot1: 16, shot3: 15, shot4: 17, shot5: 17, shot7: 24, shot10: 21, wave: 12, slamLand: 12, ricochet: 10, boom: 14, blast: 11, inferno: 10 }; // metres that cost half the loudness, 6 for the rest

const bank = {};
function bake(name) {
  const [seconds, versions, layers] = RECIPES[name];
  return bank[name] = Array.from({ length: versions }, () => {
    const b = new Float32Array(floor(seconds * RATE));
    layers(b);
    // even loudness: the loudest 30 ms set the level, and spikes above it are rounded off like on tape
    let top = 0, power = 0, most = 0;
    const span = floor(0.03 * RATE);
    for (let i = 0; i < b.length; i++) { top = max(top, abs(b[i])); power += b[i] ** 2 - (i >= span ? b[i - span] ** 2 : 0); most = max(most, power); }
    const k = min(0.62 / Math.sqrt(most / span), 2.4 / top);
    squash(b, k);
    const end = 0.02 * RATE, buffer = new AudioBuffer({ length: b.length, sampleRate: RATE, numberOfChannels: 1 });
    for (let i = 0; i < b.length; i++) b[i] *= min(1, (b.length - i) / end); // no click at the end
    buffer.copyToChannel(b, 0);
    return buffer;
  });
}
// noise that repeats without a seam
function loop(seconds, layers) {
  const n = floor(seconds * RATE), over = floor(0.25 * RATE), b = new Float32Array(n + over);
  layers(b);
  let top = 0;
  for (let i = 0; i < over; i++) { const k = i / over; b[i] = b[i] * Math.sqrt(k) + b[n + i] * Math.sqrt(1 - k); }
  for (let i = 0; i < n; i++) top = max(top, abs(b[i]));
  const buffer = new AudioBuffer({ length: n, sampleRate: RATE, numberOfChannels: 1 });
  buffer.copyToChannel(b.subarray(0, n).map((v) => v * 0.98 / top), 0);
  return buffer;
}
const LOOPS = {
  slide: () => loop(1.6, (b) => {
    hiss(b, { gain: 1, fall: 9, hold: 9, lo: [320, 320], hi: [2400, 2400] });
    hiss(b, { gain: 0.05, fall: 9, hold: 9, lo: [2600, 2600], hi: [3500, 3500], q: 5 }); // metal on stone
    let grit = 0;
    for (let i = 0; i < b.length; i++) { if (random() < 0.004) grit = 1; grit *= 0.996; b[i] *= 0.55 + grit; }
  }),
  wind: () => loop(3, (b) => {
    hiss(b, { gain: 1, fall: 9, hold: 9, lo: [140, 140], hi: [900, 900] });
    hiss(b, { gain: 0.35, fall: 9, hold: 9, lo: [900, 900], hi: [2600, 2600] });
    for (let i = 0; i < b.length; i++) b[i] *= 0.8 + 0.2 * sin(i / RATE * TAU * 2 / 3) * cos(i / RATE * TAU * 5 / 3);
  }),
};
// what a hall of stone and steel answers to a click
// rate: the convolver only takes a response at the rate of its context
function hall(rate) {
  const seconds = 1.7, buffer = new AudioBuffer({ length: floor(seconds * rate), sampleRate: rate, numberOfChannels: 2 });
  for (let side = 0; side < 2; side++) {
    const b = new Float32Array(buffer.length);
    let y = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / rate;
      y += ((random() * 2 - 1) - y) * (0.09 + 0.6 * exp(-t * 5)); // the highs go first
      b[i] = y * exp(-t * 4.2) * min(1, t / 0.03);
    }
    for (let i = 0; i < 10; i++) b[floor((0.009 + random() ** 1.4 * 0.09) * rate)] += (random() < 0.5 ? -1 : 1) * 2.4 * (1 - i / 14);
    let power = 0;
    for (const v of b) power += v * v;
    const k = 1 / Math.sqrt(power);
    for (let i = 0; i < b.length; i++) b[i] *= k * min(1, (b.length - i) / 2000);
    buffer.copyToChannel(b, side);
  }
  return buffer;
}

// ---------- mixing. ctx may also be an OfflineAudioContext, which is how the levels are tested ----------
export function createMixer(ctx) {
  const out = ctx.createGain(), limit = ctx.createDynamicsCompressor(), clip = ctx.createWaveShaper();
  const room = ctx.createConvolver(), wet = ctx.createGain();
  // several loud sounds overlap all the time: press the sum down, and round off whatever is left
  limit.threshold.value = -11; limit.knee.value = 8; limit.ratio.value = 10; limit.attack.value = 0.002; limit.release.value = 0.14;
  clip.curve = Float32Array.from({ length: 1025 }, (_, i) => {
    const x = i / 512 - 1, a = abs(x);
    return Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.36 * tanh((a - 0.6) / 0.36));
  });
  room.normalize = false;
  room.buffer = hall(ctx.sampleRate);
  wet.gain.value = 0.55;
  out.connect(limit).connect(clip).connect(ctx.destination);
  room.connect(wet).connect(out);

  const ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0, fx: 0, fz: -1 }, last = {};
  const place = { gain: 1, pan: 0, dull: 20000, wet: 1 };
  function locate(x, y, z, reach = 6) {
    const dx = x - ear.x, dy = y - ear.y, dz = z - ear.z, d = hypot(dx, dy, dz) || 0.001, near = min(1, d / 1.5);
    place.gain = reach / (reach + max(0, d - 2));
    place.pan = (dx * ear.rx + dz * ear.rz) / d * 0.72 * near;
    const behind = max(0, -(dx * ear.fx + dz * ear.fz) / d);
    place.dull = max(1500, 19000 * exp(-d / 32) * (1 - 0.45 * behind * near)); // air and your own head take the highs
    place.wet = min(2.2, 1 + d / 25); // far away, the room is louder than the source
    return place;
  }
  // at: { x, y, z } in the world, and any of gain, rate, delay (seconds). Without x it is played in your head
  function play(name, at) {
    if (!RECIPES[name]) return;
    const now = ctx.currentTime, wait = at?.delay ?? 0;
    if (!wait && now - (last[name] ?? -1) < 0.018) return; // two at once only get louder, not better
    last[name] = now;
    const versions = bank[name] ?? bake(name), src = ctx.createBufferSource(), amp = ctx.createGain();
    src.buffer = versions[floor(random() * versions.length)];
    src.playbackRate.value = (at?.rate ?? 1) * (1 + rnd(0.045));
    let gain = LEVEL[name] * (at?.gain ?? 1) * (1 - random() * 0.1), echoes = ROOM[name] ?? 0.12, tail = src.connect(amp);
    if (at?.x !== undefined) {
      const p = locate(at.x, at.y, at.z, REACH[name]), dull = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
      dull.type = 'lowpass'; dull.frequency.value = p.dull; dull.Q.value = 0.4;
      pan.pan.value = p.pan;
      gain *= p.gain; echoes *= p.wet;
      tail = tail.connect(dull).connect(pan);
    }
    amp.gain.value = gain;
    tail.connect(out);
    const send = ctx.createGain();
    send.gain.value = echoes;
    tail.connect(send).connect(room);
    src.start(now + wait);
  }
  // a sound that is always running and only gets louder and softer
  function hum(name) {
    const src = ctx.createBufferSource(), amp = ctx.createGain(), dull = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    src.buffer = LOOPS[name](); src.loop = true;
    dull.type = 'lowpass'; dull.frequency.value = 20000;
    amp.gain.value = 0;
    src.connect(dull).connect(amp).connect(pan).connect(out);
    src.start();
    let shown = 0, next = 0;
    return (gain, rate, p, soft = 0.05) => {
      const now = ctx.currentTime;
      // a handful of changes a second is plenty
      if (now < next || (!gain && !shown)) return;
      next = now + 0.035; shown = gain < 0.001 ? 0 : gain;
      amp.gain.setTargetAtTime(gain, now, soft);
      src.playbackRate.setTargetAtTime(rate, now, 0.08);
      if (p) { pan.pan.setTargetAtTime(p.pan, now, 0.05); dull.frequency.setTargetAtTime(p.dull, now, 0.05); }
    };
  }
  return { ctx, play, hum, locate, ear, volume(v) { out.gain.value = v; } };
}

let mix, level = 0.5, hums;
const stepAt = { x: 0, y: 0, z: 0, gain: 1, rate: 1 };
const mine = { walked: 0 }, foe = { walked: 0, seen: false, who: null, x: 0, y: 0, z: 0, speed: 0, vy: 0, dash: 0, up: false };
// steps per second grow with speed: the same rhythm as the hands in viewmodel.js
const pace = (speed) => (7.5 + 3.3 * min(1, speed / 15)) / Math.PI;
const foePace = (speed) => 2 * speed / (1.35 + 0.27 * min(speed, 18)); // the legs in body.js: two steps per cycle

export const sfx = {
  unlock() {
    if (!mix) {
      mix = createMixer(new AudioContext({ latencyHint: 'interactive' }));
      mix.volume(level);
      hums = { slide: mix.hum('slide'), wind: mix.hum('wind'), foe: mix.hum('slide') };
    }
    mix.ctx.resume();
  },
  volume(v) {
    level = v;
    mix?.volume(v);
  },
  // at: optional { x, y, z, gain, rate, delay }
  play(name, at) { mix?.play(name, at); },
  // where you are and which way you look
  listener(x, y, z, yaw) {
    if (!mix) return;
    const { ear } = mix;
    ear.x = x; ear.y = y; ear.z = z;
    ear.rx = cos(yaw); ear.rz = -sin(yaw); ear.fx = -sin(yaw); ear.fz = -cos(yaw);
  },
  // one footfall. Only needed when something else keeps the rhythm; update() does it by itself
  step(speed) {
    stepAt.x = undefined; stepAt.gain = 0.55 + 0.45 * min(1, speed / 16); stepAt.rate = 0.94 + 0.12 * min(1, speed / 24);
    mix?.play('step', stepAt);
  },
  // Every frame: listener, footsteps, slide and wind for you. cam is what view.render() gets
  update(cam, dt) {
    if (!mix) return;
    sfx.listener(cam.x, cam.y, cam.z, cam.yaw);
    if (cam.ground && !cam.slide && !cam.dash && cam.speed > 2) {
      mine.walked += pace(cam.speed) * dt;
      if (mine.walked >= 1) { mine.walked %= 1; sfx.step(cam.speed); }
    } else mine.walked = 0.6; // the first step comes soon
    hums.slide(cam.slide ? 0.2 + 0.1 * min(1, cam.speed / 36) : 0, 0.75 + cam.speed / 70, null, cam.slide ? 0.03 : 0.09);
    const rush = min(1, max(0, hypot(cam.speed, cam.vy) - 17) / 45);
    hums.wind(0.5 * rush * rush + 0.12 * rush, 0.8 + rush * 0.8, null, 0.12);
  },
  // Every frame: the nearest opponent's feet, slide, dash and landing. f: { x, y, z, h, dash, slide } or null. who: anything that tells them apart
  foe(f, dt, who) {
    if (who !== foe.who) Object.assign(foe, { who, walked: 0, seen: false, speed: 0, vy: 0, up: false }); // a new one has not just moved here
    if (!mix || !f || dt <= 0) { foe.seen = false; hums?.foe(0, 1, null); return; }
    const vx = (f.x - foe.x) / dt, vy = (f.y - foe.y) / dt, vz = (f.z - foe.z) / dt, speed = hypot(vx, vz);
    if (foe.seen && speed < 90) {
      foe.speed += (speed - foe.speed) * min(1, dt * 14);
      const was = foe.vy;
      foe.vy += (vy - foe.vy) * min(1, dt * 30);
      const at = (gain) => { stepAt.x = f.x; stepAt.y = f.y; stepAt.z = f.z; stepAt.gain = gain; stepAt.rate = 0.92; return stepAt; };
      if (foe.up && abs(foe.vy) < 1.5) { mix.play('land', at(was < -30 ? 1.8 : 1.2)); foe.up = false; }
      if (abs(foe.vy) > 7) foe.up = true;
      if (f.dash && !foe.dash) mix.play('dash', at(1));
      if (abs(foe.vy) < 3 && !f.slide && !f.dash && foe.speed > 2) {
        foe.walked += foePace(foe.speed) * dt;
        if (foe.walked >= 1) { foe.walked %= 1; mix.play('step', at(2.2)); } // louder than your own: you need to hear them come
      }
    }
    const p = mix.locate(f.x, f.y, f.z);
    hums.foe(f.slide ? 0.45 * p.gain : 0, 0.75 + min(foe.speed, 36) / 70, p, f.slide ? 0.03 : 0.09);
    foe.seen = true; foe.dash = f.dash; foe.x = f.x; foe.y = f.y; foe.z = f.z;
  },
};

// Prepare the sounds while the menu is open, a little at a time.
if (typeof AudioBuffer !== 'undefined') {
  const todo = Object.keys(RECIPES), later = globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 30));
  const next = () => { const name = todo.shift(); if (!name) return; if (!bank[name]) bake(name); later(next); };
  later(next);
}
