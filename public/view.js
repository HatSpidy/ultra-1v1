import * as THREE from './three.module.js';
import { studioReflections } from './weapons.js';
import { createViewModel } from './viewmodel.js';
import { LOOKS, buildArena } from './arena.js';
import { createEffects } from './effects.js';
import { createFoes } from './body.js';
import { createPost } from './post.js';
import { shared } from './surface.js';
import { MAPS, WEAPONS } from './shared.js';

const { clamp } = THREE.MathUtils;
const GUN_FOV = 55;

export function createView(canvas) {
  // post.js smooths edges, so the canvas itself does not need to
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const saved = localStorage.getItem('quality');
  let auto = saved !== 'low' && saved !== 'high';
  const card = renderer.getContext().getParameter(renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? 7937);
  const weak = /intel(?!.*arc)|radeon\(tm\)( vega \d+)? graphics|swiftshader|basic render|mali|adreno|gt ?[67]\d\d|mx\d/i.test(card); // graphics built into the processor, or old
  let low = auto ? weak : saved === 'low';
  let scale = 1, slow = 0, frames = 0, spent = 0; // auto: share of the full resolution, and how the last second went
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // the arena never moves: one shadow map per match is enough
  const post = createPost(renderer);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x101014, 35, 170);
  const camera = new THREE.PerspectiveCamera(64, 1, 0.05, 600);
  camera.rotation.order = 'YXZ';

  // The gun has its own scene and camera: it never clips into walls or stretches with the FOV.
  const gunScene = new THREE.Scene();
  const gunCamera = new THREE.PerspectiveCamera(GUN_FOV, 1, 0.01, 10);

  // hemi lights the opponents only, the arena has its baked light
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1), sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.03; sun.shadow.radius = 1;
  scene.add(hemi, sun, sun.target);
  const gunHemi = new THREE.HemisphereLight(0xffffff, 0x605058, 1), gunSun = new THREE.DirectionalLight(0xffffff, 1);
  const gunFill = new THREE.DirectionalLight(0xffffff, 1); // from the front left, so the hands keep their shape in the shade
  gunFill.position.set(-0.6, 0.7, 0.8);
  gunScene.add(gunHemi, gunSun, gunSun.target, gunFill);
  // always in the scene: adding or removing a light recompiles every shader
  const flashLight = new THREE.PointLight(0xffa050, 0, 22, 1.5);
  scene.add(flashLight);

  const studio = studioReflections(renderer);
  let reflections = studio, loading = 0; // loading: counts the maps being prepared, 0 when the picture is ready
  // one body per opponent, all made now: nobody who joins causes a stutter
  const bodies = createFoes(scene, reflections, 8), free = [...bodies];
  const inPicture = new THREE.Frustum(), seenFrom = new THREE.Matrix4(), around = new THREE.Sphere(new THREE.Vector3(), 2);
  const fx = createEffects(scene, gunScene, reflections);
  const arms = createViewModel(gunScene, reflections);
  fx.punch = arms.punch;
  fx.setDetail((hit, dx, dy, dz) => arena.touch(hit, dx, dy, dz));

  const a = new THREE.Vector3(), turned = new THREE.Quaternion(), dir = new THREE.Vector3(), muzzle = new THREE.Vector3(), gunAt = new THREE.Vector3(), out = new THREE.Vector3();
  const falling = []; // spent cases that have left the arms' picture: [when they drop into the world, 0 brass or 1 shell]
  const SPENT = { 1: [0.6, 1], 3: [0.3, 0], 4: [0.35, 0], 5: [0.95, 1], 7: [0.9, 0], 10: [0.7, 0] };

  // ---------- the nearest opponent's shadow: their outline seen from the sun ----------
  const MASK = 3.4; // metres covered
  const mask = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false }), maskCamera = new THREE.OrthographicCamera(-MASK / 2, MASK / 2, MASK / 2, -MASK / 2, 0.1, 20);
  const white = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide });
  maskCamera.layers.set(1);
  shared.foeMask.value = mask.texture;
  const toMask = new THREE.Matrix4().makeTranslation(0.5, 0.5, 0.5).scale(new THREE.Vector3(0.5, 0.5, 0.5));
  let maskTurn = 0;
  function drawMask(body) {
    const foe = body?.pose, on = !!foe && body.root.visible;
    shared.foeAt.value.w = on ? 1 : 0;
    if (!on) { shared.foeAt.value.y = -99; return; }
    shared.foeAt.value.set(foe.x, foe.y, foe.z, 1);
    maskCamera.position.set(foe.x, foe.y + 0.9, foe.z);
    a.copy(maskCamera.position).sub(shared.sunDir.value);
    maskCamera.position.addScaledVector(shared.sunDir.value, 8);
    maskCamera.lookAt(a);
    maskCamera.updateMatrixWorld();
    shared.foeMatrix.value.multiplyMatrices(toMask, maskCamera.projectionMatrix).multiply(maskCamera.matrixWorldInverse);
    const others = bodies.filter((b) => b !== body && b.root.visible);
    others.forEach((b) => { b.root.visible = false; });
    const { level } = body;
    body.detail(2); // only an outline
    scene.overrideMaterial = white;
    renderer.setRenderTarget(mask);
    renderer.clear();
    renderer.render(scene, maskCamera);
    scene.overrideMaterial = null;
    body.detail(level);
    others.forEach((b) => { b.root.visible = true; });
  }
  // is the way from here to the sun clear? The visible walls are lower than the solid ones.
  function inSun(x, y, z) {
    const d = shared.sunDir.value, at = [x, y, z], dir = [d.x, d.y, d.z], wall = arena.scene.wall;
    return !shown.boxes.some(({ min, max }) => {
      let near = 0, far = 200;
      const top = max[1] > 50 ? wall : max[1];
      for (let i = 0; i < 3; i++) {
        const p = (min[i] - at[i]) / dir[i], q = ((i === 1 ? top : max[i]) - at[i]) / dir[i];
        near = Math.max(near, Math.min(p, q)); far = Math.min(far, Math.max(p, q));
      }
      return near < far;
    });
  }

  let time = 0, shakeAmount = 0, sinceKick = 9, ads = 0;
  let baseFov = 105, wide = 105; // horizontal FOV on a 16:9 screen
  let look = LOOKS['HELL FOUNDRY'], shown = null, arena = null, lit = 1, stale = false;

  // new surroundings: other shadows, and other reflections on everything that shines
  function refresh() {
    stale = false;
    const next = arena.capture(scene);
    for (const s of [scene, gunScene]) s.traverse((o) => { if (o.material?.envMap === reflections) o.material.envMap = next; });
    reflections = next;
  }
  let maps = 0;
  async function enter(map) {
    if (arena) { scene.remove(arena.group); arena.dispose(); }
    arms.light(low);
    arena = buildArena(map, MAPS.indexOf(map), renderer, low, studio, () => { stale = true; });
    scene.add(arena.group);
    // the shadow map covers the walls and nothing more
    const size = low ? 1024 : auto ? 2048 : 4096, d = shared.sunDir.value, view = sun.shadow.camera;
    sun.shadow.map?.dispose(); sun.shadow.map = null;
    sun.shadow.mapSize.set(size, size);
    sun.position.copy(d).multiplyScalar(120);
    view.position.copy(sun.position); view.lookAt(0, 0, 0); view.updateMatrixWorld();
    const box = new THREE.Box3(), edge = map.half + 1;
    for (const x of [-edge, edge]) for (const z of [-edge, edge]) for (const y of [0, arena.scene.glass ?? arena.scene.wall + 2]) box.expandByPoint(a.set(x, y, z).applyMatrix4(view.matrixWorldInverse));
    Object.assign(view, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: 1, far: 5 - box.min.z });
    view.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    // Build every shader now, not in the middle of a fight. The driver builds them side by side,
    // as long as nobody asks for a result before all are done.
    const mine = loading = ++maps;
    post.begin();
    await Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(gunScene, gunCamera)]);
    if (mine !== loading) return; // another map came in between
    refresh();
    warmUp();
    frames = spent = slow = loading = 0;
  }

  // draws every body once, so its shapes are on the graphics card before it is needed
  function warmUp() {
    for (const body of bodies) {
      if (body.pose || body.root.visible) continue;
      body.root.visible = true;
      body.pose = { x: 0, y: 0, z: 0 };
      drawMask(body);
      body.pose = null;
      body.root.visible = false;
    }
  }
  // in the free-for-all everybody has a colour, else the map decides
  const dress = (body) => body.setLook(body.colour === undefined ? look : { ...look, foe: body.colour, armour: body.colour });

  // Auto: while the picture cannot keep up, draw fewer pixels, then simpler ones. Low may still draw fewer.
  function adapt(ms) {
    if (!(auto || low) || ms > 100) return;
    frames++; spent += ms;
    if (spent < 1000) return;
    const typical = spent / frames;
    frames = spent = 0;
    slow = typical > 1000 / 56 ? slow + 1 : 0;
    if (slow < 2) return;
    slow = 0;
    if (!auto) { if (scale > 0.6) { scale = Math.max(0.6, scale * 0.85); resize(); } return; }
    if (scale > 0.6) { scale = Math.max(0.6, scale * (typical > 30 ? 0.65 : 0.85)); resize(); }
    else if (!low) { low = true; scale = 1; resize(); enter(shown); }
    else if (scale > 0.5) { scale = 0.5; resize(); }
  }
  function resize() {
    renderer.setPixelRatio((low ? 0.75 : Math.min(window.devicePixelRatio, auto ? 1.25 : 1.5)) * scale);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = gunCamera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    gunCamera.updateProjectionMatrix();
    post.setQuality(!low, !auto ? (low ? 0 : 4) : scale > 0.5 ? 2 : 0);
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    camera, scene, fx, renderer,
    get low() { return low; },
    setFov(degrees) { baseFov = degrees; },
    // settles when it can be seen
    async setMap(map) {
      if (map === shown) return;
      shown = map;
      look = LOOKS[map.name] ?? LOOKS['HELL FOUNDRY'];
      await new Promise((r) => setTimeout(r, 30)); // lets the menu say what is going on
      if (map !== shown) return;
      const visible = enter(map);
      const { ambient: [above, below], haze, sun: light } = arena.scene;
      scene.fog.color.setRGB(...haze[0]); scene.fog.near = haze[1]; scene.fog.far = haze[2];
      hemi.color.setRGB(...above); hemi.groundColor.setRGB(...below);
      hemi.intensity = look.body ?? 1.7;
      sun.color.setRGB(...light.color); sun.intensity = light.power;
      gunHemi.color.copy(hemi.color); gunHemi.groundColor.copy(hemi.groundColor);
      gunSun.color.copy(sun.color);
      gunFill.color.copy(hemi.color);

      bodies.forEach(dress);
      fx.setLook(look);
      await visible;
    },
    setQuality(name) { // 'auto', 'low' or 'high'
      if (name === (auto ? 'auto' : low ? 'low' : 'high')) return;
      auto = name === 'auto'; low = auto ? weak : name === 'low'; scale = 1;
      resize();
      if (shown) enter(shown);
    },
    // a body for a new opponent. Set its pose before every frame, null while dead
    enter(colour) {
      const body = free.pop();
      body.colour = colour;
      dress(body);
      return body;
    },
    leave(body) { body.pose = null; free.unshift(body); },
    // near: the body of the nearest opponent
    render(cam, near, dt) {
      if (!arena || loading) return;
      time += dt;
      if (cam.active) adapt(dt * 1000);
      ads = cam.ads;
      const zoom = cam.zoom;
      wide += (baseFov + (1 - ads) * 14 * Math.sqrt(clamp((cam.speed - 16) / 34, 0, 1)) - wide) * (1 - Math.exp(-9 * dt));
      // three.js wants the vertical angle
      camera.fov = Math.atan(Math.tan(wide * Math.PI / 360) * 9 / 16 / zoom) * 360 / Math.PI;
      camera.updateProjectionMatrix();
      shakeAmount *= Math.exp(-8 * dt);
      const s = shakeAmount * 0.05 / zoom;
      sinceKick += dt;
      const kick = 0.13 * (Math.exp(-sinceKick / 0.16) - Math.exp(-sinceKick / 0.03)) / Math.sqrt(zoom);
      camera.position.set(cam.x, cam.y, cam.z);
      camera.rotation.set(
        cam.pitch + kick + Math.sin(time * 71) * s, cam.yaw + Math.sin(time * 83 + 1) * s, cam.roll + Math.sin(time * 59 + 2) * s);
      camera.updateMatrixWorld();
      inPicture.setFromProjectionMatrix(seenFrom.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const body of bodies) {
        const { pose } = body;
        if (pose) around.center.set(pose.x, pose.y + 0.9, pose.z);
        if (pose) {
          const d = Math.hypot(pose.x - cam.x, pose.y - cam.y, pose.z - cam.z) / zoom, edge = low ? [0, 9] : [auto ? 4 : 7, auto ? 14 : 22], was = body.level; // a little late on the way back, so it does not flicker
          body.detail(d < edge[0] - (was > 0 ? 0.6 : 0) ? 0 : d < edge[1] - (was > 1 ? 1 : 0) ? 1 : 2);
        }
        body.update(pose, dt, time, fx.spark, body === near || inPicture.intersectsSphere(around));
      }
      arms.update(cam, dt);
      arms.muzzle(gunAt);
      fx.follow(gunAt);
      flashLight.intensity *= Math.exp(-22 * dt);
      while (falling.length && time >= falling[0][0]) {
        const [, kind] = falling.shift();
        muzzle.set(0.75, -0.6, -0.6).applyMatrix4(camera.matrixWorld);
        out.set(2.6, -0.4, 0.3).transformDirection(camera.matrixWorld).multiplyScalar(3.4);
        fx.casing(muzzle.x, muzzle.y, muzzle.z, out.x + (cam.vx ?? 0), out.y, out.z + (cam.vz ?? 0), kind);
      }
      fx.update(dt);

      if (stale) refresh();
      shared.eye.value.copy(camera.position);
      const tall = cam.slide ? 0.9 : 1.8, eyes = cam.slide ? 0.75 : 1.6;
      shared.mine.value.set(cam.x, cam.y - eyes, cam.z, tall);
      if (!low || ++maskTurn % 2 || !near?.pose) drawMask(near);
      // the weapon stands in the same light as you do
      lit += ((inSun(cam.x, cam.y, cam.z) ? 1 : 0) - lit) * (1 - Math.exp(-9 * dt));
      gunSun.position.copy(shared.sunDir.value).applyQuaternion(turned.copy(camera.quaternion).invert());
      gunSun.intensity = sun.intensity * lit;
      gunHemi.intensity = 1.5; gunFill.intensity = 0.9;

      post.begin();
      renderer.render(scene, camera);
      if (ads < 0.93) { renderer.clearDepth(); renderer.render(gunScene, gunCamera); }
      post.end({ exposure: arena.scene.exposure, glow: look.pale ? 0.3 : 0.5, time });
    },
    // body: the opponent who shoots, out of `from`. Without one it is you. empty: that was the last shot in the double barrel
    shot(from, ends, body, gun, empty) {
      const mine = !body, { pellets, cd } = WEAPONS[gun], auto = cd < 0.2;
      if (mine) {
        arms.muzzle(gunAt);
        // same screen position, seen through the world camera's FOV
        const k = Math.tan(camera.fov * Math.PI / 360) / Math.tan(GUN_FOV * Math.PI / 360);
        if (ads > 0.5) muzzle.set(0.04, -0.14, -1); // under the scope, so the trail does not cover the target
        else muzzle.set(gunAt.x * k, gunAt.y * k, gunAt.z);
        muzzle.applyMatrix4(camera.matrixWorld);
        arms.fired(empty);
        const spent = SPENT[gun];
        if (spent && (gun !== 5 || empty)) for (let i = gun === 5 ? 2 : 1; i > 0; i--) falling.push([time + spent[0], spent[1]]);
      } else {
        muzzle.fromArray(from);
        body.recoil(empty);
        // out of the shooter's chest, to about the end of the gun
        if (ends.length) muzzle.add(dir.fromArray(ends[0]).sub(muzzle).setLength(0.9));
      }
      flashLight.position.copy(muzzle);
      flashLight.intensity = (auto ? 30 : 60) * look.power;
      if (!ends.length) return;
      dir.fromArray(ends[0]).sub(muzzle).normalize();
      if (!mine || ads < 0.5) fx.muzzle(mine ? gunAt : null, muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, pellets);
      for (const [x, y, z] of ends) {
        dir.set(x, y, z).sub(muzzle);
        const far = dir.length();
        dir.normalize();
        fx.tracer(muzzle.x, muzzle.y, muzzle.z, x, y, z, mine ? look.mine : body.look.foe, pellets ? 0.025 : auto ? 0.035 : 0.05);
        if (far < 150) fx.impact(x, y, z, dir.x, dir.y, dir.z, pellets); // does nothing where there is no wall
      }
    },
    slash(heavy) { arms.slash(heavy); }, // heavy: from behind
    inspect() { arms.inspect(); },
    toss() { arms.toss(); }, // the left hand flicks a coin
    kick() { sinceKick = 0; }, // the view jumps up and comes back: only the picture, not the aim
    shake(amount) { shakeAmount = Math.min(1, shakeAmount + amount); },
  };
}
