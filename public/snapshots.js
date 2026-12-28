import { M, clear } from './shared.js';

// The opponent's movement, rebuilt from states that arrive unevenly. Each state carries the sender's
// clock, so the spacing between states is known exactly however late one is. They are played back just
// far enough in the past to bridge the connection's usual gaps; a longer gap is guessed for a moment.
const WINDOW = 180; // states used to judge the connection: about 3 s
const MIN = 15, MAX = 200; // ms of delay
const RATE = 0.08; // the most that playback speeds up or slows down
const GUESS = 120, FADE = 100; // ms: the longest guess, and how fast it loses speed
const SMOOTH = 60; // ms: how fast a wrong guess is corrected
const LINEAR = ['x', 'y', 'z', 'pitch', 'h'];
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createSnapshots() {
  let snaps, play, last, pose, off; // off: shown minus known position, after a wrong guess
  let trips = [], needs = [], ahead = 0, delay = 50; // ahead: smallest arrival minus sender time seen
  const clearSnaps = () => { snaps = []; play = last = pose = null; off = { x: 0, y: 0, z: 0, yaw: 0 }; };
  clearSnaps();

  // the state at a time on the sender's clock
  function at(t) {
    let i = snaps.length - 1;
    while (i > 0 && snaps[i].sent > t) i--;
    const a = snaps[i], b = snaps[i + 1];
    if (b) {
      const k = Math.max(0, Math.min(1, (t - a.sent) / (b.sent - a.sent)));
      const out = { ...a, yaw: a.yaw + angle(b.yaw - a.yaw) * k };
      for (const key of LINEAR) out[key] = a[key] + (b[key] - a[key]) * k;
      return out;
    }
    let j = i;
    while (j > 0 && a.sent - snaps[j].sent < 25) j--;
    const c = snaps[j], span = a.sent - c.sent, late = Math.min(GUESS, t - a.sent);
    if (!span || late <= 0 || span > 200) return a;
    const k = FADE * (1 - Math.exp(-late / FADE)) / span;
    const out = { ...a, x: a.x + (a.x - c.x) * k, y: a.y + (a.y - c.y) * k, z: a.z + (a.z - c.z) * k, yaw: a.yaw + angle(a.yaw - c.yaw) * k };
    // never guess into a wall or through the floor
    const up = a.h / 2, from = [a.x, a.y + up, a.z];
    if (!clear(from, [a.x, out.y, a.z])) out.y = a.y;
    const dx = out.x - a.x, dz = out.z - a.z, reach = M.HALF / (Math.hypot(dx, dz) || 1); // to the side of the body
    if (!clear(from, [out.x + dx * reach, out.y + up, out.z + dz * reach])) { out.x = a.x; out.z = a.z; }
    return out;
  }

  return {
    clear: clearSnaps,
    // forget the connection too, for a new opponent
    reset() { clearSnaps(); trips = []; needs = []; delay = 50; },
    // sent: the sender's clock in ms, if it gave one
    push(state, sent, arrived) {
      const s = { ...state, sent: sent ?? arrived }, before = snaps.at(-1);
      if (before && (s.sent < before.sent - 1000 || s.sent > before.sent + 1000)) clearSnaps(); // another clock, or a long pause
      else if (before && s.sent < before.sent) return; // too old to matter
      trips.push(arrived - s.sent);
      if (trips.length > WINDOW) trips.shift();
      ahead = Math.min(...trips);
      const prev = snaps.at(-1);
      if (prev?.sent === s.sent) { snaps[snaps.length - 1] = s; return; }
      if (prev) {
        // the delay that would have had this state here before the one before it ran out
        needs.push(arrived - ahead - prev.sent);
        if (needs.length > WINDOW) needs.shift();
        const sorted = [...needs].sort((a, b) => a - b);
        delay = Math.max(MIN, Math.min(MAX, sorted[Math.floor((sorted.length - 1) * 0.97)] + 4));
      }
      const guessed = play !== null && prev && play > prev.sent ? at(play) : null;
      snaps.push(s);
      if (snaps.length > 60) snaps.shift();
      if (guessed) { // keep showing what was guessed and glide to the truth
        const real = at(play);
        for (const key of ['x', 'y', 'z']) off[key] += guessed[key] - real[key];
        off.yaw += angle(guessed.yaw - real.yaw);
        if (Math.hypot(off.x, off.y, off.z) > 4) off = { x: 0, y: 0, z: 0, yaw: 0 };
      }
    },
    // once per drawn frame
    update(now) {
      if (!snaps.length) return pose = null;
      const goal = now - ahead - delay, dt = last === null ? 0 : Math.max(0, now - last);
      last = now;
      if (play === null || Math.abs(goal - play - dt) > 300) play = goal;
      else play += dt * (1 + Math.max(-RATE, Math.min(RATE, (goal - play - dt) / 150)));
      const real = at(play), fade = Math.exp(-dt / SMOOTH);
      for (const key in off) off[key] *= fade;
      return pose = { ...real, x: real.x + off.x, y: real.y + off.y, z: real.z + off.z, yaw: real.yaw + off.yaw };
    },
    get pose() { return pose; },
    get delay() { return delay; },
  };
}
