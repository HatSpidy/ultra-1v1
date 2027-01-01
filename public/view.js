import * as THREE from './three.module.js';
import { studioReflections } from './weapons.js';
import { createViewModel } from './viewmodel.js';
import { LOOKS, buildArena, canvasTexture } from './arena.js';
import { createEffects } from './effects.js';
import { createFoe } from './body.js';
import { createPost } from './post.js';
import { shared } from './surface.js';
import { MAPS } from './shared.js';

const { clamp } = THREE.MathUtils;
const GUN_FOV = 55;

function drawGlow(g, size) {
  const r = size / 2, grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.25, 'rgba(255,255,255,.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
}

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

  // hemi lights the opponent only, the arena has its baked light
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

  const glowMap = canvasTexture(64, drawGlow);
  let reflections = studioReflections(renderer);
  const before = scene.children.length;
  const foeModel = createFoe(scene, glowMap, reflections);
  const foeParts = scene.children.slice(before);
  const fx = createEffects(scene, gunScene, reflections);
  const arms = createViewModel(gunScene, reflections);
  fx.punch = arms.punch;
  fx.setDetail((hit, dx, dy, dz) => arena.touch(hit, dx, dy, dz));

  const a = new THREE.Vector3(), turned = new THREE.Quaternion(), dir = new THREE.Vector3(), muzzle = new THREE.Vector3(), gunAt = new THREE.Vector3(), out = new THREE.Vector3();
  let shellAt = Infinity; // when the spent shell has left the arms' picture and drops into the world

  // ---------- the opponent's shadow: their outline seen from the sun ----------
  const MASK = 3.4; // metres covered
  const mask = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false }), maskCamera = new THREE.OrthographicCamera(-MASK / 2, MASK / 2, MASK / 2, -MASK / 2, 0.1, 20);
  const white = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide });
  maskCamera.layers.set(1);
  shared.foeMask.value = mask.texture;
  const toMask = new THREE.Matrix4().makeTranslation(0.5, 0.5, 0.5).scale(new THREE.Vector3(0.5, 0.5, 0.5));
  function drawMask(foe) {
    const on = !!foe && foeParts.some((o) => o.visible);
    shared.foeAt.value.w = on ? 1 : 0;
    if (!on) { shared.foeAt.value.y = -99; return; }
    shared.foeAt.value.set(foe.x, foe.y, foe.z, 1);
    maskCamera.position.set(foe.x, foe.y + 0.9, foe.z);
    a.copy(maskCamera.position).sub(shared.sunDir.value);
    maskCamera.position.addScaledVector(shared.sunDir.value, 8);
    maskCamera.lookAt(a);
    maskCamera.updateMatrixWorld();
    shared.foeMatrix.value.multiplyMatrices(toMask, maskCamera.projectionMatrix).multiply(maskCamera.matrixWorldInverse);
    scene.overrideMaterial = white;
    renderer.setRenderTarget(mask);
    renderer.clear();
    renderer.render(scene, maskCamera);
    scene.overrideMaterial = null;
  }
  // is the way from here to the sun clear? The visible walls are lower than the solid ones.
  function inSun(x, y, z) {
    const d = shared.sunDir.value, wall = arena.scene.wall;
    return !shown.boxes.some(({ min, max }) => {
      let near = 0, far = 200;
      const at = [x, y, z], dir = [d.x, d.y, d.z], top = max[1] > 50 ? wall : max[1];
      for (let i = 0; i < 3; i++) {
        const p = (min[i] - at[i]) / dir[i], q = ((i === 1 ? top : max[i]) - at[i]) / dir[i];
        near = Math.max(near, Math.min(p, q)); far = Math.min(far, Math.max(p, q));
      }
      return near < far;
    });
  }

  let time = 0, shakeAmount = 0;
  let baseFov = 105, wide = 105; // horizontal FOV on a 16:9 screen
  let look = LOOKS['HELL FOUNDRY'], shown = null, arena = null, lit = 1, stale = false;

  // new surroundings: other shadows, and other reflections on everything that shines
  function refresh() {
    stale = false;
    const next = arena.capture(scene);
    for (const s of [scene, gunScene]) s.traverse((o) => { if (o.material?.envMap === reflections) o.material.envMap = next; });
    reflections = next;
  }
  function enter(map) {
    if (arena) { scene.remove(arena.group); arena.dispose(); }
    arena = buildArena(map, MAPS.indexOf(map), renderer, low, () => { stale = true; });
    scene.add(arena.group);
    // the shadow map covers the walls and nothing more
    const size = low ? 1536 : 4096, d = shared.sunDir.value, view = sun.shadow.camera;
    sun.shadow.map?.dispose(); sun.shadow.map = null;
    sun.shadow.mapSize.set(size, size);
    sun.position.copy(d).multiplyScalar(120);
    view.position.copy(sun.position); view.lookAt(0, 0, 0); view.updateMatrixWorld();
    const box = new THREE.Box3();
    for (const x of [-33, 33]) for (const z of [-33, 33]) for (const y of [0, arena.scene.glass ?? arena.scene.wall + 2]) box.expandByPoint(a.set(x, y, z).applyMatrix4(view.matrixWorldInverse));
    Object.assign(view, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: 1, far: 5 - box.min.z });
    view.updateProjectionMatrix();
    for (const o of foeParts) o.traverse((m) => {
      if (!m.isMesh) return;
      m.castShadow = false; m.receiveShadow = true;
      if (!m.material.transparent) m.layers.enable(1);
    });
    renderer.shadowMap.needsUpdate = true;
    refresh();
    // build every shader now, not in the middle of a fight
    post.begin();
    renderer.compile(scene, camera);
    renderer.compile(gunScene, gunCamera);
    frames = spent = slow = 0;
  }

  // Auto: while the picture cannot keep up, draw fewer pixels, then simpler ones.
  function adapt(ms) {
    if (!auto || ms > 100) return;
    frames++; spent += ms;
    if (spent < 1000) return;
    const typical = spent / frames;
    frames = spent = 0;
    slow = typical > 1000 / 56 ? slow + 1 : 0;
    if (slow < 2) return;
    slow = 0;
    if (scale > 0.6) { scale = Math.max(0.6, scale * (typical > 30 ? 0.65 : 0.85)); resize(); }
    else if (!low) { low = true; scale = 1; resize(); enter(shown); }
    else if (scale > 0.5) { scale = 0.5; resize(); }
  }
  function resize() {
    renderer.setPixelRatio((low ? 0.75 : Math.min(window.devicePixelRatio, auto ? 1.25 : 2)) * scale);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = gunCamera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    gunCamera.updateProjectionMatrix();
    post.setQuality(!low, !auto ? (low ? 0 : 4) : scale > 0.5 ? 2 : 0);
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    camera, fx, renderer,
    setFov(degrees) { baseFov = degrees; },
    setMap(map) {
      if (map === shown) return;
      shown = map;
      look = LOOKS[map.name] ?? LOOKS['HELL FOUNDRY'];
      enter(map);
      const { ambient: [above, below], haze, sun: light } = arena.scene;
      scene.fog.color.setRGB(...haze[0]); scene.fog.near = haze[1]; scene.fog.far = haze[2];
      hemi.color.setRGB(...above); hemi.groundColor.setRGB(...below);
      hemi.intensity = look.body ?? 1.7;
      sun.color.setRGB(...light.color); sun.intensity = light.power;
      gunHemi.color.copy(hemi.color); gunHemi.groundColor.copy(hemi.groundColor);
      gunSun.color.copy(sun.color);
      gunFill.color.copy(hemi.color);

      foeModel.setLook(look);
      fx.setLook(look);
    },
    setQuality(name) { // 'auto', 'low' or 'high'
      if (name === (auto ? 'auto' : low ? 'low' : 'high')) return;
      auto = name === 'auto'; low = auto ? weak : name === 'low'; scale = 1;
      resize();
      if (shown) enter(shown);
    },
    render(cam, foe, dt) {
      if (!arena) return;
      time += dt;
      if (cam.active) adapt(dt * 1000);
      wide += (baseFov + 14 * Math.sqrt(clamp((cam.speed - 16) / 34, 0, 1)) - wide) * (1 - Math.exp(-9 * dt));
      // three.js wants the vertical angle
      camera.fov = Math.atan(Math.tan(wide * Math.PI / 360) * 9 / 16) * 360 / Math.PI;
      camera.updateProjectionMatrix();
      shakeAmount *= Math.exp(-8 * dt);
      const s = shakeAmount * 0.05;
      camera.position.set(cam.x, cam.y, cam.z);
      camera.rotation.set(
        cam.pitch + Math.sin(time * 71) * s, cam.yaw + Math.sin(time * 83 + 1) * s, cam.roll + Math.sin(time * 59 + 2) * s);
      foeModel.update(foe, dt, time, fx.spark);
      arms.update(cam, dt);
      arms.muzzle(gunAt);
      fx.follow(gunAt);
      flashLight.intensity *= Math.exp(-22 * dt);
      if (time >= shellAt) {
        shellAt = Infinity;
        camera.updateMatrixWorld();
        muzzle.set(0.75, -0.6, -0.6).applyMatrix4(camera.matrixWorld);
        out.set(2.6, -0.4, 0.3).transformDirection(camera.matrixWorld).multiplyScalar(3.4);
        fx.casing(muzzle.x, muzzle.y, muzzle.z, out.x + (cam.vx ?? 0), out.y, out.z + (cam.vz ?? 0), 1);
      }
      fx.update(dt);

      if (stale) refresh();
      shared.eye.value.copy(camera.position);
      const tall = cam.slide ? 0.9 : 1.8, eyes = cam.slide ? 0.75 : 1.6;
      shared.mine.value.set(cam.x, cam.y - eyes, cam.z, tall);
      drawMask(foe);
      // the weapon stands in the same light as you do
      lit += ((inSun(cam.x, cam.y, cam.z) ? 1 : 0) - lit) * (1 - Math.exp(-9 * dt));
      gunSun.position.copy(shared.sunDir.value).applyQuaternion(turned.copy(camera.quaternion).invert());
      gunSun.intensity = sun.intensity * lit;
      gunHemi.intensity = 1.5; gunFill.intensity = 0.9;

      post.begin();
      renderer.render(scene, camera);
      renderer.clearDepth();
      renderer.render(gunScene, gunCamera);
      post.end({ exposure: arena.scene.exposure, glow: look.pale ? 0.3 : 0.5, time });
    },
    shot(from, ends, mine) {
      const weapon = mine ? arms.weapon : ends.length > 1 ? 1 : 0;
      if (mine) {
        arms.muzzle(gunAt);
        // same screen position, seen through the world camera's FOV
        const k = Math.tan(camera.fov * Math.PI / 360) / Math.tan(GUN_FOV * Math.PI / 360);
        muzzle.set(gunAt.x * k, gunAt.y * k, gunAt.z).applyMatrix4(camera.matrixWorld);
        arms.fired();
        if (weapon) shellAt = time + 0.6;
      } else {
        muzzle.fromArray(from);
        foeModel.recoil();
        // out of the shooter's chest, to about the end of the gun
        if (ends.length) muzzle.add(dir.fromArray(ends[0]).sub(muzzle).setLength(0.9));
      }
      flashLight.position.copy(muzzle);
      flashLight.intensity = 60 * look.power;
      if (!ends.length) return;
      dir.fromArray(ends[0]).sub(muzzle).normalize();
      fx.muzzle(mine ? gunAt : null, muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, weapon);
      for (const [x, y, z] of ends) {
        dir.set(x, y, z).sub(muzzle);
        const far = dir.length();
        dir.normalize();
        fx.tracer(muzzle.x, muzzle.y, muzzle.z, x, y, z, mine ? look.mine : look.foe, weapon ? 0.025 : 0.05);
        if (far < 150) fx.impact(x, y, z, dir.x, dir.y, dir.z, weapon); // does nothing where there is no wall
      }
    },
    // dir: the way the blow travels
    foeHit(dir, power) { foeModel.hit(dir[0], dir[2], power); },
    foeDie(velocity, seconds) { foeModel.die(velocity, seconds); },
    // heavy: from behind
    slash(mine, heavy) {
      if (!mine) { foeModel.slash(); return; }
      arms.slash(heavy);
    },
    inspect() { arms.inspect(); },
    toss() { arms.toss(); }, // the left hand flicks a coin
    shake(amount) { shakeAmount = Math.min(1, shakeAmount + amount); },
  };
}
