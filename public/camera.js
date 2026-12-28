import { M } from './shared.js';

// How the view reacts to movement. Runs in the fixed game step and is drawn between two steps, so it
// is the same at any frame rate. It only shifts and rolls the view, never turns it: the crosshair
// always stays on what a shot will hit.
const LIMIT = 0.16; // metres the view may leave the head
const clamp = (v, n) => Math.max(-n, Math.min(n, v));
const KEYS = ['height', 'dip', 'x', 'z', 'roll'];

// calm(): true when the player asked for reduced motion
export function createCamera(calm = () => false) {
  const now = { height: M.TALL - 0.2, dip: 0, x: 0, z: 0, tilt: 0, kick: 0, roll: 0 };
  let was = { ...now };
  const v = { dip: 0, x: 0, z: 0, kick: 0 };
  const spring = (key, stiff, damp, dt) => {
    v[key] += (-stiff * now[key] - damp * v[key]) * dt;
    now[key] += v[key] * dt;
  };

  return {
    // after each step(): its events, the strafe key (-1 to 1), the view direction, the speed of falling
    // before it, and how far it climbed a ledge
    step(p, events, { strafe, yaw, fall, climbed }, dt) {
      was = { ...now };
      const cos = Math.cos(yaw), sin = Math.sin(yaw), side = (x, z) => x * cos - z * sin; // > 0: to the right
      if (events.includes('step')) { now.height -= climbed; was.height -= climbed; } // glide up the ledge
      for (const e of events) {
        if (e === 'land') v.dip -= Math.min(4.5, fall * 0.12);
        if (e === 'slamLand') v.dip -= 5.5;
        if (e === 'slamStart') v.dip += 1.2;
        if (e === 'jump') v.dip -= 0.9;
        if (e === 'dash') { v.x -= p.dirX * 2; v.z -= p.dirZ * 2; v.kick -= side(p.dirX, p.dirZ) * 0.7; }
        if (e === 'wallJump') {
          const n = Math.hypot(p.wallX, p.wallZ), x = p.wallX / n, z = p.wallZ / n;
          v.dip -= 0.9; v.x -= x * 1.6; v.z -= z * 1.6; v.kick -= side(x, z) * 0.9;
        }
      }
      now.height += (p.h - 0.2 - now.height) * (1 - Math.exp(-14 * dt));
      // lean into a strafe and a slide, and away from a wall that is being ridden
      const lean = !p.sliding ? -strafe * 0.022
        : !p.ground && p.wallT > 0 ? -side(p.wallX, p.wallZ) * 0.055
          : 0.015 - side(p.dirX, p.dirZ) * 0.03;
      now.tilt += (lean - now.tilt) * (1 - Math.exp(-9 * dt));
      spring('dip', 190, 15, dt);
      spring('x', 200, 22, dt);
      spring('z', 200, 22, dt);
      spring('kick', 170, 20, dt);
      now.roll = now.tilt + now.kick;
    },
    // k: how far between the last two steps. x, y and z are added to the feet
    view(k) {
      const at = Object.fromEntries(KEYS.map((key) => [key, was[key] + (now[key] - was[key]) * k]));
      const move = calm() ? 0 : 1;
      return { x: clamp(at.x, LIMIT) * move, y: at.height + Math.max(-0.35, at.dip) * move, z: clamp(at.z, LIMIT) * move, roll: at.roll * move };
    },
  };
}
