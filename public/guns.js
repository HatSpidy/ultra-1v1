import * as THREE from './three.module.js';

// The assault rifle, the sniper rifle, the hunting rifle, the Desert Eagle and the double barrel, built with the tools of weapons.js.
// Each fills `parts` with what viewmodel.js moves: trigger, bolt, mag, slide, hammer, barrels, lever, shells.
// `support` is where the left hand rests, `reach` the places it goes to for a moment, `on`: the part it holds.

// A trigger that turns about its top end.
function addTrigger(add, parts, geo, M, f, y) {
  const trigger = new THREE.Group();
  add(geo.translate(0, -y, f), M.steel, trigger);
  trigger.position.set(0, y, -f);
  parts.trigger = add(trigger);
}
const BOLT_DOWN = 0.6; // how far the closed bolt handle hangs down
const around = (from, to, n, f) => Array.from({ length: n + 1 }, (_, i) => f(from + (to - from) * i / n));

export function rifle(add, parts, screw, { handle, strap, HANDLES, slab, beam, turned, bar, pin, engraving, M }) {
  const Y = 0.07; // the line through barrel, bolt and stock
  add(slab([[0.135, 0.028], [0.135, 0.1], [0.12, 0.108], [-0.19, 0.108], [-0.205, 0.1], [-0.205, 0.04], [-0.19, 0.028]], 0.05, 0.007), M.park);
  add(slab([[0.118, 0.034], [0.122, -0.052], [0.116, -0.06], [0.02, -0.06], [0.012, -0.045], [-0.105, -0.036], [-0.15, -0.015], [-0.19, 0.012], [-0.212, 0.016], [-0.212, 0.034]], 0.045, 0.006), M.park);
  add(slab([[0.126, -0.046], [0.126, -0.063], [0.014, -0.063], [0.014, -0.046]], 0.05, 0.004), M.park); // flared mouth of the magazine well
  // rail along the whole top
  add(slab([[0.478, 0.107], [0.478, 0.114], [-0.19, 0.114], [-0.19, 0.107]], 0.02, 0.001), M.park);
  for (let f = -0.186; f < 0.47; f += 0.0145) add(beam([[-0.0125, 0], [0.0125, 0], [0.0155, 0.0035], [0.0125, 0.007], [-0.0125, 0.007], [-0.0155, 0.0035]], f, f + 0.0078, 0.0006).translate(0, 0.1125, 0), M.park);
  // eight-sided handguard with cooling slots, a steel collar and the barrel inside
  const eight = (r) => around(0, 2 * Math.PI, 8, (a) => [Math.sin(a + Math.PI / 8) * r, Math.cos(a + Math.PI / 8) * r]).slice(0, 8);
  add(beam(eight(0.041), 0.137, 0.476, 0.003).translate(0, Y, 0), M.polymer);
  add(turned([[0.128, 0], [0.128, 0.036], [0.131, 0.038, 1], [0.139, 0.038], [0.142, 0.036, 1]], Y), M.park);
  for (let f = 0.165; f < 0.44; f += 0.058) for (const a of [-1, 1]) for (const [turn, far] of [[Math.PI / 2, 0.0381], [Math.PI / 4, 0.0381]]) {
    const slot = slab([[f, -0.0055], [f + 0.0035, -0.008], [f + 0.0345, -0.008], [f + 0.038, -0.0055], [f + 0.038, 0.0055], [f + 0.0345, 0.008], [f + 0.0035, 0.008], [f, 0.0055]], 0.0006, 0);
    add(slot.translate(a * far, 0, 0).rotateZ(a * (turn - Math.PI / 2)).translate(0, Y, 0), M.bore);
  }
  add(bar(0.033, 0.47, 0.4775, Y), M.bore);
  add(turned([[0.46, 0], [0.46, 0.0155], [0.555, 0.0135], [0.557, 0.0165, 1], [0.585, 0.0165], [0.587, 0.0135, 1], [0.607, 0.0135]], Y, 0, 24), M.park);
  add(turned([[0.604, 0.0135], [0.606, 0.0205, 1], [0.622, 0.0205], [0.624, 0.019, 1], [0.674, 0.019], [0.678, 0.0165, 1], [0.678, 0.0095], [0.674, 0.0085, 1]], Y, 0, 24), M.blued);
  add(bar(0.0088, 0.66, 0.6765, Y), M.bore);
  for (const f of [0.631, 0.647]) for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.008, 0.0015, 0.011).translate(0, 0.0187, -f - 0.004).rotateZ(i * Math.PI / 3 + 0.5).translate(0, Y, 0), M.bore);
  // iron sights: a post between two ears, a ring at the back
  add(slab([[0.452, 0.118], [0.452, 0.132], [0.43, 0.132], [0.425, 0.118]], 0.03, 0.002), M.park);
  for (const s of [-1, 1]) add(slab([[0.45, 0.13], [0.447, 0.165], [0.437, 0.165], [0.43, 0.13]], 0.004, 0.0008).translate(s * 0.0125, 0, 0), M.park);
  add(slab([[0.443, 0.13], [0.443, 0.157], [0.4395, 0.157], [0.4395, 0.13]], 0.0032, 0), M.blued);
  add(slab([[0.4392, 0.149], [0.4392, 0.157], [0.4385, 0.157], [0.4385, 0.149]], 0.0026, 0), M.sight);
  add(slab([[-0.13, 0.118], [-0.13, 0.13], [-0.165, 0.13], [-0.17, 0.118]], 0.034, 0.002), M.park);
  add(new THREE.TorusGeometry(0.0095, 0.0025, 8, 24).translate(0, 0.147, 0.15), M.park);
  add(slab([[-0.143, 0.128], [-0.143, 0.14], [-0.157, 0.14], [-0.157, 0.128]], 0.012, 0.001), M.park);
  screw(0.005, 0.0165, -0.15, 0.124); screw(0.005, 0.0145, 0.44, 0.125, 1.2);

  // right side: port with its open cover, the bolt behind it, deflector and forward assist
  add(slab([[0.07, 0.056], [0.07, 0.09], [-0.045, 0.09], [-0.045, 0.056]], 0.004, 0).translate(0.0236, 0, 0), M.bore);
  add(slab([[0.069, 0.03], [0.069, 0.051], [-0.044, 0.051], [-0.044, 0.03]], 0.0025, 0.0008).rotateZ(-0.35).translate(0.0145, 0.0095, 0), M.park);
  add(slab([[-0.052, 0.052], [-0.052, 0.098], [-0.078, 0.084], [-0.08, 0.062]], 0.02, 0.004).translate(0.02, 0, 0), M.park);
  add(bar(0.0095, -0.02, 0.014, 0, 0).rotateY(0.5).translate(0.029, 0.066, 0.125), M.park);
  const bolt = new THREE.Group();
  add(slab([[0.067, 0.058], [0.067, 0.088], [-0.043, 0.088], [-0.043, 0.058]], 0.004, 0.0008).translate(0.0242, 0, 0), M.steel, bolt);
  add(slab([[0.04, 0.069], [0.04, 0.077], [0.0, 0.077], [0.0, 0.069]], 0.0015, 0).translate(0.0258, 0, 0), M.bore, bolt);
  add(slab([[0.066, 0.064], [0.066, 0.071], [0.045, 0.071], [0.045, 0.064]], 0.003, 0.0005).translate(0.0258, 0, 0), M.blued, bolt); // extractor
  parts.bolt = add(bolt);
  add(slab([[-0.2, 0.093], [-0.222, 0.093], [-0.222, 0.105], [-0.2, 0.105]], 0.062, 0.003), M.park); // charging handle
  add(slab([[-0.203, 0.091], [-0.219, 0.091], [-0.219, 0.107], [-0.203, 0.107]], 0.012, 0.002).translate(-0.031, 0, 0), M.steel);

  // controls and pins of the lower half
  add(bar(0.0085, -0.003, 0.003, 0).rotateY(Math.PI / 2).translate(-0.0238, -0.006, 0.128), M.steel);
  add(slab([[-0.122, -0.0095], [-0.122, -0.0025], [-0.157, 0.0015], [-0.157, -0.006]], 0.005, 0.001).translate(-0.0262, 0, 0), M.steel);
  add(slab([[0.012, 0.006], [0.012, 0.022], [0.0, 0.03], [-0.008, 0.022], [-0.008, -0.016], [0.004, -0.02]], 0.005, 0.0015).translate(-0.0245, 0, 0), M.steel); // bolt catch
  add(bar(0.0075, -0.003, 0.003, 0).rotateY(Math.PI / 2).translate(0.024, -0.008, -0.004), M.steel); // magazine release
  for (const [f, y] of [[-0.085, -0.008], [-0.115, -0.014], [-0.185, 0.022], [0.108, 0.012]]) add(pin(0.0048, 0.0478, f, y), M.steel);
  add(engraving(['ASHFALL MK IV', 'CAL. 5.56  HELL FOUNDRY ARSENAL'], 0.082, 0.02, -1, 0.0228, 0.068, -0.022));
  add(engraving(['SAFE   SEMI   AUTO'], 0.052, 0.009, -1, 0.0228, -0.128, 0.0165));
  add(engraving(['No. 30771'], 0.05, 0.011, 1, 0.0228, 0.065, -0.03));

  // curved magazine; the top cartridge shows when it is out
  const mag = new THREE.Group();
  add(slab([[0.103, 0.0], [0.103, -0.1], [0.108, -0.18, 0.128, -0.246], [0.06, -0.262], [0.038, -0.18, 0.034, -0.1], [0.034, 0.0]], 0.034, 0.004), M.polymer, mag);
  for (let i = 0; i < 5; i++) { // ribs that follow the curve
    const y = -0.095 - i * 0.03, k = Math.max(0, (-0.1 - y) / 0.146), d = 0.025 * k * k, lean = 0.016 * k;
    add(slab([[0.099 + d, y], [0.099 + d, y - 0.009], [0.042 + d, y - 0.009 - lean], [0.042 + d, y - lean]], 0.0385, 0.0025), M.polymer, mag);
  }
  add(slab([[0.134, -0.242], [0.136, -0.256], [0.054, -0.276], [0.053, -0.261]], 0.04, 0.003), M.polymer, mag);
  add(bar(0.0068, 0.036, 0.083, 0.006), M.brass, mag);
  add(turned([[0.083, 0.0058], [0.09, 0.0036], [0.0985, 0.003], [0.103, 0.0012], [0.1035, 0]], 0.006, 0, 12), M.brass, mag);
  parts.mag = add(mag);

  add(strap([[0.014, -0.05], [0.008, -0.082], [-0.02, -0.093], [-0.07, -0.088], [-0.1, -0.066], [-0.112, -0.036]], 0.016, 0.005), M.park);
  addTrigger(add, parts, slab([[-0.05, -0.03], [-0.034, -0.06, -0.03, -0.084], [-0.039, -0.086], [-0.05, -0.065, -0.064, -0.03]], 0.011, 0.002), M, -0.057, -0.036);

  add(handle(HANDLES.rifle), M.gripBlack);

  // stock on its tube
  add(turned([[-0.44, 0], [-0.44, 0.0195], [-0.232, 0.0195], [-0.231, 0.0245, 1], [-0.214, 0.0245], [-0.212, 0.022, 1], [-0.2, 0.022]], Y, 0, 24), M.park);
  add(slab([[-0.315, 0.1], [-0.52, 0.104], [-0.535, 0.1], [-0.535, -0.075], [-0.505, -0.082], [-0.45, 0.018, -0.33, 0.03], [-0.315, 0.04]], 0.046, 0.01), M.polymer);
  add(slab([[-0.37, 0.046], [-0.5, 0.046], [-0.5, 0.02], [-0.47, 0.022]], 0.0475, 0.002), M.bore);
  add(slab([[-0.532, 0.102], [-0.55, 0.096], [-0.55, -0.07], [-0.532, -0.077]], 0.05, 0.006), M.polymer);

  parts.spent = new THREE.Group().add(new THREE.Mesh(turned([[-0.018, 0], [-0.018, 0.0068], [-0.017, 0.0072, 1], [-0.013, 0.0066], [0.014, 0.0063], [0.020, 0.0045, 1]], 0, 0, 14), M.brass));
  parts.grip = {
    at: [0.041, -0.081, 0.189], turn: [-0.168, -0.17, 0.163], wrist: [0.4, 0.25, -0.05],
    curls: { thumb: [0.861, 1.059, 1.065], index: [0.349, 0.046, 0.048], middle: [0.955, 0.756, 0.637], ring: [0.956, 0.667, 0.605], pinky: [0.865, 0.528, 0.521] },
  };
  parts.support = {
    on: parts.body, at: [-0.014, 0.012, -0.32], turn: [-0.023, -0.664, 1.533], wrist: [-0.125, 0.547, 0.035],
    curls: { thumb: [0.974, -0.104, -0.101], index: [0.11, 0.11, 0.11], middle: [0.31, 0.419, 0.463], ring: [0.579, 0.522, 0.493], pinky: [0.743, 0.479, 0.476] },
  };
  parts.reach = { grab: { // the magazine
    on: mag, at: [-0.045, -0.17, -0.04], turn: [0.446, 0.025, -0.067], wrist: [0, 0, 0],
    curls: { thumb: [0.829, 0.357, 0.726], index: [0.219, 0.603, 0.772], middle: [0.467, 0.724, 0.379], ring: [0.503, 0.657, 0.516], pinky: [0.355, 0.53, 0.856] },
  } };
}

// Takes the hands of the assault rifle: same grip, same thickness where the left hand holds on.
export const SCOPE = { y: 0.168, eye: -0.19 }; // the line you look along, and how far back it ends
export function sniper(add, parts, screw, { handle, strap, HANDLES, slab, beam, turned, bar, pin, engraving, M }) {
  const Y = 0.072, S = SCOPE.y;
  // chassis: a slim body with a deep magazine well, and the fore-end
  add(slab([[0.15, 0.03], [0.15, 0.068], [-0.2, 0.068], [-0.215, 0.05], [-0.212, 0.016], [-0.19, 0.012], [-0.15, -0.015], [-0.105, -0.036], [0.005, -0.045], [0.012, -0.062], [0.118, -0.062], [0.122, -0.04]], 0.05, 0.008), M.olive);
  const eight = (r) => around(0, 2 * Math.PI, 8, (a) => [Math.sin(a + Math.PI / 8) * r, Math.cos(a + Math.PI / 8) * r]).slice(0, 8);
  add(beam(eight(0.041).map(([x, y]) => [x, Math.min(y, 0.006)]), 0.137, 0.5, 0.003).translate(0, 0.07, 0), M.olive);
  for (let f = 0.17; f < 0.47; f += 0.062) for (const s of [-1, 1]) add(slab([[f, 0.0475], [f + 0.006, 0.0435], [f + 0.036, 0.0435], [f + 0.042, 0.0475], [f + 0.036, 0.0515], [f + 0.006, 0.0515]], 0.0008, 0).translate(s * 0.0381, 0.012, 0), M.bore);
  add(slab([[0.498, 0.035], [0.498, 0.07], [0.506, 0.066], [0.506, 0.04]], 0.05, 0.003), M.park);
  // round action, heavy fluted barrel, muzzle brake with three ports
  add(turned([[-0.15, 0], [-0.15, 0.021], [-0.147, 0.0235, 1], [0.13, 0.0235], [0.133, 0.0245, 1], [0.15, 0.0245], [0.153, 0.021, 1], [0.24, 0.0185], [0.78, 0.0145]], Y), M.park);
  for (let i = 0; i < 6; i++) add(slab([[0.33, 0], [0.34, 0.0016], [0.7, 0.0016], [0.71, 0]], 0.0042, 0).translate(0, 0.0151, 0).rotateZ(i * Math.PI / 3 + 0.5).translate(0, Y, 0), M.bore);
  add(turned([[0.775, 0.0145], [0.777, 0.0205, 1], [0.79, 0.0205], [0.792, 0.019, 1], [0.868, 0.019], [0.871, 0.0165, 1], [0.871, 0.0095], [0.866, 0.0085, 1]], Y, 0, 24), M.blued);
  add(bar(0.0088, 0.85, 0.8695, Y), M.bore);
  for (const f of [0.802, 0.823, 0.844]) add(slab([[f, Y - 0.011], [f + 0.006, Y + 0.011], [f + 0.015, Y + 0.011], [f + 0.009, Y - 0.011]], 0.0388, 0.0005), M.bore);
  // ejection port, and the bolt that runs in it
  add(slab([[0.095, 0.064], [0.095, 0.089], [-0.02, 0.089], [-0.02, 0.064]], 0.004, 0).translate(0.0222, 0, 0), M.bore);
  add(engraving(['REQUIEM .338', 'HELL FOUNDRY ARSENAL'], 0.1, 0.022, -1, 0.0256, 0.06, 0.015));
  add(engraving(['No. 00013'], 0.05, 0.011, 1, 0.0256, 0.07, -0.02));
  add(engraving(['ONE SHOT'], 0.07, 0.014, 1, 0.0256, 0.03, 0.045));
  const bolt = new THREE.Group(); // its origin is the line it slides along and turns about
  add(turned([[-0.235, 0], [-0.235, 0.012], [-0.23, 0.0145, 1], [-0.2, 0.0145], [-0.196, 0.0175, 1], [-0.155, 0.0175], [-0.15, 0.0125, 1], [0.09, 0.0125]]), M.steel, bolt);
  for (let i = 0; i < 5; i++) add(slab([[-0.14, 0], [-0.135, 0.0012], [0.07, 0.0012], [0.075, 0]], 0.003, 0).translate(0, 0.0125, 0).rotateZ(i * 1.257), M.blued, bolt);
  const arm = new THREE.CylinderGeometry(0.0052, 0.0066, 0.05, 14).translate(0, 0.036, 0).rotateZ(-Math.PI / 2);
  add(arm.translate(0, 0, 0.168).rotateZ(-BOLT_DOWN), M.steel, bolt);
  add(new THREE.SphereGeometry(0.0125, 20, 14).scale(1.25, 1, 1).translate(0.07, 0, 0.168).rotateZ(-BOLT_DOWN), M.polymer, bolt);
  bolt.position.y = Y;
  parts.bolt = add(bolt);
  add(slab([[-0.155, 0.05], [-0.155, 0.064], [-0.18, 0.064], [-0.183, 0.054]], 0.056, 0.002), M.steel); // notch the handle locks into

  // magazine, trigger, pins
  add(slab([[0.112, -0.055], [0.108, -0.112], [0.1, -0.118], [0.026, -0.112], [0.02, -0.104], [0.024, -0.055]], 0.036, 0.004), M.polymer);
  for (let i = 0; i < 3; i++) add(slab([[0.1, -0.072 - i * 0.012], [0.1, -0.077 - i * 0.012], [0.035, -0.077 - i * 0.012], [0.035, -0.072 - i * 0.012]], 0.039, 0.0015), M.polymer);
  add(strap([[0.014, -0.05], [0.008, -0.082], [-0.02, -0.093], [-0.07, -0.088], [-0.1, -0.066], [-0.112, -0.036]], 0.016, 0.005), M.park);
  addTrigger(add, parts, slab([[-0.05, -0.03], [-0.034, -0.06, -0.03, -0.084], [-0.039, -0.086], [-0.05, -0.065, -0.064, -0.03]], 0.011, 0.002), M, -0.057, -0.036);
  for (const [f, y] of [[-0.085, -0.008], [0.1, 0.03], [-0.19, 0.035]]) add(pin(0.005, 0.0518, f, y), M.steel);

  // the grip of the assault rifle, and a thumbhole stock with a raised cheek
  add(handle(HANDLES.rifle), M.gripBlack);
  add(slab([[-0.2, 0.066], [-0.3, 0.062], [-0.53, 0.066], [-0.545, 0.06], [-0.545, -0.1], [-0.51, -0.106], [-0.44, -0.04, -0.34, -0.012], [-0.25, 0.012], [-0.205, 0.016]], 0.046, 0.011), M.olive);
  add(slab([[-0.33, 0.06], [-0.35, 0.082], [-0.47, 0.082], [-0.485, 0.06]], 0.04, 0.009), M.polymer);
  add(slab([[-0.542, 0.07], [-0.566, 0.064], [-0.566, -0.098], [-0.542, -0.106]], 0.046, 0.008), M.polymer);
  add(pin(0.008, 0.049, -0.4, 0.035), M.steel);

  // rail, two rings and the scope: open from end to end, so there is a view through it
  add(slab([[0.14, 0.092], [0.14, 0.104], [-0.135, 0.104], [-0.135, 0.092]], 0.021, 0.0015), M.park);
  for (let f = -0.128; f < 0.13; f += 0.0145) add(slab([[f, 0.103], [f + 0.008, 0.103], [f + 0.008, 0.1075], [f, 0.1075]], 0.025, 0.0006), M.park);
  add(turned([
    [-0.19, 0.0205], [-0.19, 0.0235], [-0.187, 0.0255, 1], [-0.165, 0.0255], [-0.163, 0.0242, 1], [-0.128, 0.0242], [-0.126, 0.0262, 1], [-0.11, 0.0262], [-0.108, 0.0235, 1], [-0.085, 0.0165],
    [0.165, 0.0165], [0.215, 0.0305], [0.305, 0.0305], [0.307, 0.032, 1], [0.322, 0.032], [0.324, 0.0305, 1], [0.324, 0.0272],
    [0.215, 0.0272], [0.165, 0.0145], [-0.085, 0.0145], [-0.11, 0.0205], [-0.19, 0.0205]], S, 0, 40), M.polymer);
  for (let i = 0; i < 20; i++) add(new THREE.BoxGeometry(0.0028, 0.0016, 0.013).translate(0, 0.0264, 0.118).rotateZ(i * Math.PI / 10).translate(0, S, 0), M.polymer); // zoom ring
  for (const f of [-0.045, 0.118]) {
    add(turned([[f - 0.011, 0.0165], [f - 0.011, 0.0205], [f - 0.009, 0.0215, 1], [f + 0.009, 0.0215], [f + 0.011, 0.0205, 1], [f + 0.011, 0.0165]], S), M.park);
    add(slab([[f - 0.011, 0.105], [f + 0.011, 0.105], [f + 0.009, S - 0.0155], [f - 0.009, S - 0.0155]], 0.027, 0.002), M.park);
    for (const d of [-0.005, 0.005]) screw(0.0035, 0.0135, f + d, 0.118, f * 20);
  }
  add(turned([[0.012, 0.0165], [0.018, 0.0215, 1], [0.06, 0.0215], [0.066, 0.0165, 1]], S, 0, 8), M.polymer); // the saddle the turrets sit on
  const turret = () => turned([[0, 0.0125], [0.006, 0.0125], [0.007, 0.0142, 1], [0.022, 0.0142], [0.0235, 0.0125, 1], [0.0235, 0]], 0, 0, 24);
  add(turret().rotateX(Math.PI / 2).translate(0, S + 0.016, -0.039), M.park);
  add(turret().rotateY(-Math.PI / 2).translate(0.016, S, -0.039), M.park);
  add(turret().rotateY(Math.PI / 2).translate(-0.016, S, -0.039), M.park);
  add(new THREE.CircleGeometry(0.0272, 32).rotateY(Math.PI).translate(0, S, -0.316), M.lens); // seen from the front only

  parts.knob = [0.07 * Math.cos(BOLT_DOWN), -0.07 * Math.sin(BOLT_DOWN), 0.168]; // on the bolt
  parts.spent = new THREE.Group().add(new THREE.Mesh(turned([[-0.032, 0], [-0.032, 0.0082], [-0.031, 0.0086, 1], [-0.026, 0.0078], [0.02, 0.0074], [0.028, 0.005, 1], [0.036, 0.005]], 0, 0, 14), M.brass));
  parts.grip = {
    at: [0.041, -0.081, 0.189], turn: [-0.168, -0.17, 0.163], wrist: [0.4, 0.25, -0.05],
    curls: { thumb: [0.861, 1.059, 1.065], index: [0.349, 0.046, 0.048], middle: [0.955, 0.756, 0.637], ring: [0.956, 0.667, 0.605], pinky: [0.865, 0.528, 0.521] },
  };
  parts.support = {
    on: parts.body, at: [-0.014, 0.012, -0.32], turn: [-0.023, -0.664, 1.533], wrist: [-0.125, 0.547, 0.035],
    curls: { thumb: [0.974, -0.104, -0.101], index: [0.11, 0.11, 0.11], middle: [0.31, 0.419, 0.463], ring: [0.579, 0.522, 0.493], pinky: [0.743, 0.479, 0.476] },
  };
}

// Shares the sniper's scope height, bolt and grip, so the same hands and movements fit it.
export function hunting(add, parts, screw, { slab, beam, turned, bar, pin, engraving, M }) {
  const Y = 0.072, S = SCOPE.y;
  // walnut: a fore-end round underneath that widens out of the body, and the body, grip and stock in one piece
  const foreEnd = turned([[0.04, 0.018], [0.08, 0.0255, 0.5], [0.16, 0.0345], [0.25, 0.0395], [0.31, 0.0405], [0.4, 0.039], [0.43, 0.0375]], 0.07, 0, 36), at = foreEnd.attributes.position;
  for (let i = 0; i < at.count; i++) at.setY(i, Math.min(at.getY(i), 0.074)); // cut flat, the barrel lies in it
  add(foreEnd, M.huntingWood);
  add(turned([[0.424, 0], [0.424, 0.0375], [0.428, 0.0385, 1], [0.45, 0.036], [0.468, 0.028, 0.6], [0.476, 0.016], [0.478, 0]], 0.058, 0, 28).scale(1, 0.72, 1).translate(0, 0.0135, 0), M.gripBlack);
  add(slab([
    [0.24, 0.036], [0.2, 0.07], [-0.2, 0.068], [-0.27, 0.058, -0.32, 0.062], [-0.38, 0.076, -0.45, 0.071], [-0.54, 0.058], [-0.54, -0.1], [-0.5, -0.104], [-0.42, -0.055, -0.34, -0.018], [-0.28, 0.006, -0.246, -0.004],
    [-0.246, -0.04], [-0.254, -0.09, -0.25, -0.172], [-0.215, -0.196, -0.17, -0.182], [-0.15, -0.095, -0.11, -0.036], [-0.02, -0.036], [0.1, -0.034, 0.24, 0.036]], 0.05, 0.015), M.huntingWood);
  add(slab([[-0.168, -0.176], [-0.21, -0.19], [-0.249, -0.17], [-0.251, -0.178], [-0.212, -0.2], [-0.166, -0.185]], 0.04, 0.003), M.gripBlack);
  add(slab([[-0.538, 0.062], [-0.544, 0.062], [-0.544, -0.103], [-0.538, -0.104]], 0.043, 0.002), M.brass);
  add(slab([[-0.542, 0.062], [-0.566, 0.054], [-0.566, -0.094], [-0.542, -0.103]], 0.043, 0.007), M.gripBlack);

  // blued action and a slim tapered barrel with a bead on a ramp
  add(turned([[-0.15, 0], [-0.15, 0.021], [-0.147, 0.0235, 1], [0.13, 0.0235], [0.133, 0.0225, 1], [0.16, 0.0215], [0.24, 0.0158], [0.8, 0.0118], [0.812, 0.0118], [0.816, 0.0102, 1], [0.816, 0.0075]], Y, 0, 32), M.blued);
  add(bar(0.0076, 0.8, 0.8145, Y), M.bore);
  add(slab([[0.7, Y + 0.009], [0.74, Y + 0.0185], [0.786, Y + 0.0185], [0.794, Y + 0.009]], 0.009, 0.0012), M.blued);
  add(slab([[0.772, Y + 0.017], [0.776, Y + 0.032], [0.784, Y + 0.032], [0.785, Y + 0.017]], 0.0035, 0.0006), M.blued);
  add(new THREE.SphereGeometry(0.0032, 14, 10).translate(0, Y + 0.033, -0.779), M.brass);
  add(slab([[0.095, 0.064], [0.095, 0.089], [-0.02, 0.089], [-0.02, 0.064]], 0.004, 0).translate(0.0222, 0, 0), M.bore);
  add(engraving(['WHITETAIL .270', 'HELL FOUNDRY SPORTING ARMS'], 0.1, 0.02, -1, 0.0241, 0.05, 0.072));
  add(engraving(['No. 00270'], 0.045, 0.01, 1, 0.0241, 0.118, 0.06));

  const bolt = new THREE.Group();
  add(turned([[-0.222, 0], [-0.222, 0.011], [-0.217, 0.0145, 1], [-0.196, 0.0165, 1], [-0.155, 0.0165], [-0.15, 0.0125, 1], [0.09, 0.0125]]), M.steel, bolt);
  add(new THREE.CylinderGeometry(0.0046, 0.006, 0.05, 14).translate(0, 0.036, 0).rotateZ(-Math.PI / 2).translate(0, 0, 0.168).rotateZ(-BOLT_DOWN), M.steel, bolt);
  add(new THREE.SphereGeometry(0.0118, 20, 14).translate(0.07, 0, 0.168).rotateZ(-BOLT_DOWN), M.steel, bolt);
  bolt.position.y = Y;
  parts.bolt = add(bolt);
  parts.knob = [0.07 * Math.cos(BOLT_DOWN), -0.07 * Math.sin(BOLT_DOWN), 0.168];

  // steel floorplate, a round guard, the trigger, sling studs
  add(slab([[0.05, -0.02], [0.046, -0.034], [-0.02, -0.0395], [-0.1, -0.0395], [-0.1, -0.03]], 0.024, 0.002), M.blued);
  add(new THREE.TorusGeometry(0.034, 0.0042, 10, 32).scale(0.9, 1.25, 1).rotateY(Math.PI / 2).translate(0, -0.066, 0.048), M.blued);
  addTrigger(add, parts, slab([[-0.05, -0.03], [-0.034, -0.06, -0.03, -0.084], [-0.039, -0.086], [-0.05, -0.065, -0.064, -0.03]], 0.009, 0.002), M, -0.057, -0.036);
  for (const [f, y] of [[0.4, 0.024], [-0.47, -0.086]]) add(new THREE.TorusGeometry(0.0085, 0.0018, 8, 20).rotateY(Math.PI / 2).translate(0, y - 0.006, -f), M.steel);
  screw(0.0042, 0.0236, -0.135, 0.06, 0.7);

  // two slim rings and a slim scope, open from end to end
  add(turned([
    [-0.19, 0.0185], [-0.19, 0.021], [-0.187, 0.0225, 1], [-0.172, 0.0225], [-0.17, 0.0212, 1], [-0.12, 0.0212], [-0.118, 0.0228, 1], [-0.106, 0.0228], [-0.104, 0.0205, 1], [-0.08, 0.0138],
    [0.15, 0.0138], [0.19, 0.0232], [0.262, 0.0232], [0.264, 0.0244, 1], [0.274, 0.0244], [0.276, 0.0232, 1], [0.276, 0.0206],
    [0.19, 0.0206], [0.15, 0.0118], [-0.08, 0.0118], [-0.106, 0.0185], [-0.19, 0.0185]], S, 0, 36), M.blued);
  for (const f of [-0.05, 0.105]) {
    add(turned([[f - 0.008, 0.0138], [f - 0.008, 0.017], [f - 0.006, 0.018, 1], [f + 0.006, 0.018], [f + 0.008, 0.017, 1], [f + 0.008, 0.0138]], S, 0, 28), M.blued);
    add(slab([[f - 0.014, 0.092], [f + 0.014, 0.092], [f + 0.007, S - 0.013], [f - 0.007, S - 0.013]], 0.016, 0.002), M.blued);
    screw(0.0032, 0.008, f, 0.108, f * 20);
  }
  add(turned([[0.014, 0.0138], [0.018, 0.017, 1], [0.05, 0.017], [0.054, 0.0138, 1]], S, 0, 24), M.blued);
  const cap = () => turned([[0, 0.0105], [0.01, 0.0105], [0.0115, 0.009, 1], [0.0115, 0]], 0, 0, 20);
  add(cap().rotateX(Math.PI / 2).translate(0, S + 0.014, -0.034), M.blued);
  add(cap().rotateY(-Math.PI / 2).translate(0.014, S, -0.034), M.blued);
  add(new THREE.CircleGeometry(0.0206, 28).rotateY(Math.PI).translate(0, S, -0.27), M.lens); // seen from the front only

  parts.spent = new THREE.Group().add(new THREE.Mesh(turned([[-0.029, 0], [-0.029, 0.0072], [-0.028, 0.0076, 1], [-0.024, 0.0069], [0.018, 0.0065], [0.025, 0.0044, 1], [0.032, 0.0044]], 0, 0, 14), M.brass));
  parts.grip = {
    at: [0.049, -0.09, 0.233], turn: [-0.141, -0.041, 0.216], wrist: [0.4, 0.25, -0.05],
    curls: { thumb: [1.118, 1.06, 1.066], index: [0.162, 0.033, 0.044], middle: [0.54, 0.724, 0.847], ring: [0.507, 0.607, 0.694], pinky: [0.441, 0.357, 0.378] },
  };
  parts.support = {
    on: parts.body, at: [-0.014, 0.012, -0.32], turn: [-0.023, -0.664, 1.533], wrist: [-0.125, 0.547, 0.035],
    curls: { thumb: [0.974, -0.104, -0.101], index: [0.11, 0.11, 0.11], middle: [0.31, 0.419, 0.463], ring: [0.579, 0.522, 0.493], pinky: [0.743, 0.479, 0.476] },
  };
}

export function eagle(add, parts, screw, { handle, strap, HANDLES, slab, beam, turned, bar, pin, engraving, M }) {
  const Y = 0.088;
  // barrel: flat flanks, a narrow rail on top, heavy at the muzzle
  const flanks = [[-0.0245, 0.056], [0.0245, 0.056], [0.0255, 0.062], [0.0255, 0.092], [0.0135, 0.1165], [-0.0135, 0.1165], [-0.0255, 0.092], [-0.0255, 0.062]];
  add(beam(flanks, 0.13, 0.474, 0.0025), M.steel);
  add(turned([[0.47, 0.0215], [0.477, 0.0205, 1], [0.477, 0.0145], [0.471, 0.0135, 1]], Y), M.steel);
  add(bar(0.0138, 0.46, 0.4745, Y), M.bore);
  for (let f = 0.185; f < 0.405; f += 0.0225) add(beam([[-0.0115, 0.1155], [0.0115, 0.1155], [0.0135, 0.1185], [0.0115, 0.1225], [-0.0115, 0.1225], [-0.0135, 0.1185]], f, f + 0.0135, 0.0007), M.steel);
  add(slab([[0.462, 0.115], [0.462, 0.14], [0.45, 0.14], [0.424, 0.115]], 0.0085, 0.001), M.blued);
  add(slab([[0.4535, 0.13], [0.4515, 0.1395], [0.4475, 0.1395], [0.4395, 0.13]], 0.0087, 0), M.sight);

  // the slide: a block behind the barrel and two arms beneath it
  const slide = new THREE.Group(), block = [[-0.0285, 0.046], [0.0285, 0.046], [0.0285, 0.093], [0.0165, 0.1195], [-0.0165, 0.1195], [-0.0285, 0.093]];
  add(beam(block, -0.136, 0.046, 0.003), M.steel, slide);
  add(beam([[-0.0285, 0.046], [0.0285, 0.046], [0.0285, 0.074], [0.0262, 0.074], [0.0262, 0.0545], [-0.0262, 0.0545], [-0.0262, 0.074], [-0.0285, 0.074]], 0.044, 0.15, 0.0008), M.steel, slide);
  add(beam([[-0.0285, 0.046], [0.0285, 0.046], [0.0285, 0.0545], [-0.0285, 0.0545]], 0.148, 0.462, 0.0015), M.steel, slide);
  for (let f = -0.122; f < -0.062; f += 0.0075) for (const s of [-1, 1]) add(slab([[f, 0.056], [f + 0.0035, 0.056], [f + 0.0135, 0.09], [f + 0.01, 0.09]], 0.0012, 0).translate(s * 0.0283, 0, 0), M.bore, slide); // grip grooves
  for (const s of [-1, 1]) { // safety levers
    add(bar(0.0095, -0.0028, 0.0028, 0).rotateY(Math.PI / 2).translate(s * 0.0298, 0.0785, 0.046), M.blued, slide);
    add(slab([[-0.046, 0.0735], [-0.046, 0.0835], [-0.018, 0.0775], [-0.018, 0.071]], 0.0045, 0.001).translate(s * 0.0308, 0, 0), M.blued, slide);
  }
  add(slab([[-0.128, 0.118], [-0.098, 0.118], [-0.1, 0.134], [-0.122, 0.134]], 0.034, 0.002), M.blued, slide);
  add(slab([[-0.1235, 0.124], [-0.1215, 0.124], [-0.1215, 0.1345], [-0.1235, 0.1345]], 0.0055, 0), M.bore, slide);
  for (const s of [-1, 1]) add(new THREE.CircleGeometry(0.0022, 12).translate(s * 0.0095, 0.1275, 0.1232), M.sight, slide);
  parts.slide = add(slide);
  // open top in front of the block: the chamber, and the bolt head that locks into it
  add(beam([[-0.0225, 0.056], [0.0225, 0.056], [0.0225, 0.09], [0.0125, 0.11], [-0.0125, 0.11], [-0.0225, 0.09]], -0.03, 0.132, 0.002), M.blued);
  add(beam([[-0.024, 0.06], [0.024, 0.06], [0.0245, 0.09], [0.0135, 0.1135], [-0.0135, 0.1135], [-0.0245, 0.09]], 0.078, 0.134, 0.002), M.steel);
  add(slab([[0.05, 0.09], [0.076, 0.09], [0.076, 0.1105], [0.05, 0.1105]], 0.016, 0).translate(0.008, 0, 0), M.bore);

  // frame
  add(slab([[0.44, 0.046], [0.44, 0.022], [0.425, 0.012], [0.16, 0.004], [0.105, -0.006], [0.02, -0.018], [-0.03, -0.04], [-0.09, -0.02], [-0.112, 0.012], [-0.15, 0.026], [-0.153, 0.034], [-0.135, 0.046]], 0.05, 0.005), M.steel);
  add(strap([[0.106, -0.006], [0.103, -0.04], [0.098, -0.073], [0.078, -0.088], [0.03, -0.085], [-0.008, -0.07], [-0.03, -0.04]], 0.015, 0.006), M.steel);
  add(slab([[0.105, 0.018], [0.105, 0.033], [0.03, 0.03], [0.02, 0.018], [0.03, 0.012]], 0.0545, 0.0015), M.blued); // slide release
  add(slab([[0.145, 0.012], [0.145, 0.03], [0.128, 0.034], [0.122, 0.02], [0.128, 0.01]], 0.055, 0.0015), M.blued); // barrel latch
  add(bar(0.0075, -0.003, 0.003, 0).rotateY(Math.PI / 2).translate(-0.0245, -0.032, 0.022), M.blued); // magazine button
  for (const [f, y] of [[0.045, 0.002], [-0.055, 0.012]]) add(pin(0.0045, 0.0525, f, y), M.blued);
  const hammer = new THREE.Group();
  add(slab([[-0.01, -0.022], [0.012, -0.022], [0.012, 0.024], [0.002, 0.046], [-0.016, 0.05], [-0.022, 0.04], [-0.008, 0.026]], 0.014, 0.002), M.blued, hammer);
  for (let i = 0; i < 4; i++) add(slab([[-0.0185 - i * 0.0012, 0.0485 - i * 0.0033], [-0.0165 - i * 0.0012, 0.0492 - i * 0.0033], [-0.0165 - i * 0.0012, 0.0478 - i * 0.0033], [-0.0185 - i * 0.0012, 0.0471 - i * 0.0033]], 0.0146, 0), M.bore, hammer);
  hammer.position.set(0, 0.046, 0.143);
  parts.hammer = add(hammer);
  addTrigger(add, parts, slab([[0.052, -0.005], [0.058, -0.05, 0.066, -0.082], [0.056, -0.083], [0.046, -0.055, 0.034, -0.005]], 0.012, 0.002), M, 0.043, -0.012);

  add(slab([[-0.09, 0.03], [-0.118, 0.016], [-0.131, 0.001], [-0.127, -0.006], [-0.107, -0.007], [-0.092, -0.014]], 0.03, 0.004), M.steel); // beavertail over the web of the hand
  // one piece of rubber around the steel, grooved for the fingers, and the foot of the magazine under it
  add(handle(HANDLES.eagle), M.gripBlack);
  add(slab([[-0.066, -0.199], [-0.07, -0.214], [-0.148, -0.216], [-0.152, -0.199]], 0.04, 0.004), M.blued);
  screw(0.0045, 0.0235, -0.1, -0.168, 0.9);
  add(engraving(['LEVIATHAN .50', 'HELL FOUNDRY ARSENAL'], 0.125, 0.026, -1, 0.0257, 0.31, 0.0765));
  add(engraving(['NO MERCY'], 0.1, 0.018, 1, 0.0257, 0.31, 0.0765));
  add(engraving(['No. 00666'], 0.05, 0.011, -1, 0.0252, 0.23, 0.026));

  parts.spent = new THREE.Group().add(new THREE.Mesh(turned([[-0.018, 0], [-0.018, 0.0095], [-0.017, 0.0099, 1], [-0.013, 0.0092], [0.017, 0.0092], [0.018, 0.0085, 1]], 0, 0, 14), M.brass));
  parts.grip = {
    at: [0.048, -0.066, 0.102], turn: [-0.236, -0.119, 0.288], wrist: [0.3, 0.2, -0.05],
    curls: { thumb: [0.945, 1.054, 1.063], index: [0.278, 0.048, 0.048], middle: [0.893, 0.646, 0.775], ring: [0.851, 0.532, 0.62], pinky: [0.719, 0.374, 0.378] },
  };
  parts.support = { // the left hand closes over the right one
    cup: true, elbow: [-0.06, -0.56, -0.36], at: [-0.057, -0.095, 0.055], turn: [-0.546, -0.263, 0.305], wrist: [0, 0, 0],
    curls: { thumb: [0.09, 0.983, 0.656], index: [0.459, 0.386, 0.047], middle: [0.961, 0.48, 0.134], ring: [0.88, 0.491, 0.244], pinky: [0.624, 0.605, 0.188] },
  };
  parts.pull = add(new THREE.Group()); // the left hand on the slide, which snaps home without it
  parts.reach = { rack: { // over the top of the slide
    on: parts.pull, elbow: [-0.75, -0.02, -0.3], at: [-0.056, 0.158, 0.078], turn: [1.62, -1.583, 0.045], wrist: [0, 0, 0],
    curls: { thumb: [0.421, 0.181, 0.379], index: [0.399, 0.558, 0.433], middle: [0.492, 0.493, 0.642], ring: [0.469, 0.435, 0.508], pinky: [0.334, 0.323, 0.408] },
  } };
}

export function doubleBarrel(add, parts, screw, { handle, strap, HANDLES, slab, beam, turned, bar, pin, engraving, shell, M }, withHands) {
  const X = 0.0205, Y = 0.084, HINGE = [0.15, 0.012]; // [forward, up] the barrels turn about
  // action: a standing breech, a flat table under the barrels, rounded shoulders
  add(slab([[0.05, 0.112], [0.05, 0.034], [0.164, 0.03], [0.168, 0.006], [0.15, -0.004], [-0.06, -0.008], [-0.15, 0.008], [-0.172, 0.03], [-0.172, 0.088], [-0.11, 0.112], [-0.02, 0.1, 0.02, 0.114]], 0.062, 0.01), M.steel);
  for (const s of [-1, 1]) {
    add(slab([[0.05, 0.103], [0.05, 0.04], [-0.02, 0.022], [-0.1, 0.03], [-0.118, 0.058], [-0.07, 0.085], [0.0, 0.103]], 0.018, 0.006).translate(s * 0.0325, 0, 0), M.steel); // side locks
    add(turned([[0, 0], [0, 0.0165], [0.0015, 0.0155, 1], [0.0015, 0]], Y, s * X, 28).translate(0, 0, -0.0502), M.blued);
    add(turned([[0, 0], [0, 0.0032], [0.0022, 0.002, 1], [0.0022, 0]], Y, s * X, 12).translate(0, 0, -0.0515), M.steel); // firing pin
    // the hammers, cocked
    const hammer = slab([[-0.012, 0.0], [0.012, 0.0], [0.014, 0.03], [0.004, 0.052], [-0.018, 0.062], [-0.03, 0.061], [-0.028, 0.053], [-0.012, 0.042], [-0.01, 0.028]], 0.013, 0.003);
    add(hammer.translate(s * 0.034, 0.068, 0.05), M.blued);
    add(pin(0.0078, 0.006, -0.05, 0.074).translate(s * 0.043, 0, 0), M.steel);
  }
  screw(0.0052, 0.0412, 0.012, 0.055, 0.9); screw(0.0052, 0.0412, -0.085, 0.05, 2.1);
  add(pin(0.009, 0.065, ...HINGE), M.blued);
  add(engraving(['LAST RITES', 'HELL FOUNDRY  12 GA'], 0.07, 0.022, -1, 0.0418, -0.03, 0.057));
  add(engraving(['AMEN'], 0.05, 0.016, 1, 0.0418, -0.03, 0.057));

  const barrels = new THREE.Group(), to = (geo, mat) => add(geo.translate(0, -HINGE[1], HINGE[0]), mat, barrels);
  for (const s of [-1, 1]) {
    to(turned([[0.052, 0.0165], [0.052, 0.0215], [0.054, 0.0225, 1], [0.15, 0.0222], [0.4, 0.0208], [0.66, 0.0203], [0.664, 0.0193, 1], [0.664, 0.0172], [0.658, 0.0165, 1]], Y, s * X, 28), M.blued);
    to(bar(0.0166, 0.6, 0.659, Y, s * X), M.bore);
    to(turned([[0.13, 0], [0.13, 0.0166], [0.0525, 0.0166]], Y, s * X, 28), M.chamber); // the empty chamber, seen from behind
  }
  to(slab([[0.056, 0.097], [0.056, 0.1075], [0.655, 0.1045], [0.655, 0.096]], 0.013, 0.0015), M.blued); // rib
  for (let f = 0.07; f < 0.62; f += 0.009) to(slab([[f, 0.1065 - f * 0.005], [f + 0.0035, 0.1065 - f * 0.005], [f + 0.0035, 0.1084 - f * 0.005], [f, 0.1084 - f * 0.005]], 0.0095, 0), M.blued);
  to(turned([[0, 0], [0, 0.0034], [0.003, 0.0034], [0.0055, 0.0045], [0.0085, 0.003], [0.0095, 0]], 0, 0, 14).rotateX(Math.PI / 2).translate(0, 0.104, -0.645), M.brass);
  to(slab([[0.056, 0.064], [0.16, 0.064], [0.16, 0.04], [0.118, 0.037], [0.11, 0.05], [0.1, 0.037], [0.064, 0.037], [0.056, 0.05]], 0.02, 0.002), M.steel); // lumps that lock into the action
  // walnut fore-end, round underneath like the pump of the other shotgun
  const under = (r) => [...around(Math.PI, 2 * Math.PI, 18, (a) => [Math.cos(a) * r, Math.sin(a) * r]), [r, 0.016], [-r, 0.016]];
  to(beam(under(0.0405), 0.186, 0.43, 0.005).translate(0, 0.073, 0), M.stockWood);
  to(beam(under(0.0415), 0.17, 0.19, 0.002).translate(0, 0.073, 0), M.steel);
  to(turned([[0.425, 0], [0.425, 0.0335], [0.437, 0.03, 0.6], [0.444, 0.018], [0.446, 0]], 0.066, 0, 28), M.steel);
  add(engraving(['DAMASCUS STEEL'], 0.11, 0.012, -1, 0.0419, 0.53 - HINGE[0], Y - HINGE[1]), null, barrels);
  barrels.position.set(0, HINGE[1], -HINGE[0]);
  parts.barrels = add(barrels);

  const lever = new THREE.Group();
  add(slab([[0.012, 0], [0.012, 0.007], [-0.045, 0.012], [-0.058, 0.01], [-0.058, 0.003], [-0.03, 0]], 0.016, 0.0025), M.blued, lever);
  lever.position.set(0, 0.109, 0.06);
  parts.lever = add(lever);

  if (withHands) { // two shells that lie in the chambers, and go in and out
    parts.shells = new THREE.Group();
    for (const s of [-1, 1]) for (const [geo, mat] of shell(0)) add(geo.rotateX(-Math.PI / 2).translate(s * X, Y - HINGE[1], HINGE[0] - 0.0528), mat, parts.shells);
    parts.slot = add(new THREE.Group(), null, barrels);
    parts.slot.add(parts.shells);
    parts.spent = new THREE.Group();
    for (const [geo, mat] of shell(-0.04)) parts.spent.add(new THREE.Mesh(geo, mat));
  }

  add(strap([[0.004, 0.002], [-0.004, -0.034], [-0.03, -0.061], [-0.07, -0.061], [-0.1, -0.038], [-0.115, 0]], 0.014), M.blued);
  addTrigger(add, parts, slab([[-0.046, 0.005], [-0.031, -0.025, -0.027, -0.047], [-0.036, -0.047], [-0.05, -0.02, -0.06, 0.005]], 0.011, 0.002), M, -0.054, 0);
  add(slab([[-0.066, 0.005], [-0.054, -0.022, -0.05, -0.041], [-0.058, -0.042], [-0.072, -0.018, -0.08, 0.005]], 0.011, 0.002), M.steel);
  // the sawn stock: the pistol grip of the other shotgun
  add(handle(HANDLES.shotgun), M.stockWood);
  add(slab([[-0.17, -0.133], [-0.212, -0.142], [-0.253, -0.13], [-0.255, -0.137], [-0.212, -0.151], [-0.167, -0.141]], 0.036, 0.003), M.brass);
  add(slab([[-0.13, 0.106], [-0.196, 0.108, -0.22, 0.06], [-0.212, 0.05], [-0.19, 0.092, -0.13, 0.094]], 0.018, 0.002), M.steel);
  add(slab([[-0.16, 0.1], [-0.16, 0.105], [-0.178, 0.1015], [-0.178, 0.0965]], 0.011, 0.001), M.blued); // safety

  parts.grip = {
    at: [0.046, -0.044, 0.196], turn: [-0.189, -0.099, 0.212], wrist: [0.4, 0.25, -0.05],
    curls: { thumb: [0.994, 1.062, 1.071], index: [0.27, 0.043, 0.048], middle: [0.954, 0.713, 0.625], ring: [0.935, 0.647, 0.475], pinky: [0.873, 0.477, 0.455] },
  };
  parts.support = {
    on: barrels, at: [-0.014, 0.007, -0.128], turn: [-0.023, -0.664, 1.533], wrist: [-0.125, 0.547, 0.035],
    curls: { thumb: [0.974, -0.104, -0.101], index: [0.11, 0.11, 0.11], middle: [0.31, 0.419, 0.463], ring: [0.579, 0.522, 0.493], pinky: [0.743, 0.479, 0.476] },
  };
  if (withHands) parts.reach = { load: { // both shells between the thumb and two fingers
    on: parts.slot, at: [-0.109, 0.039 - HINGE[1], 0.011 + HINGE[0]], turn: [0.96, 0.126, -0.666], wrist: [0, 0, 0],
    curls: { thumb: [1.004, 0.938, 0.748], index: [0.525, 0.503, 0.621], middle: [0.398, 0.42, 0.543], ring: 0.609, pinky: 0.658 },
  } };
}
