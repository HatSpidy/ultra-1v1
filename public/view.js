import * as THREE from './three.module.js';
import { studioReflections } from './weapons.js';
import { createViewModel } from './viewmodel.js';
import { LOOKS, buildArena, canvasTexture } from './arena.js';
import { createEffects } from './effects.js';
import { createFoe } from './body.js';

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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101014);
  scene.fog = new THREE.Fog(0x101014, 35, 170);
  const camera = new THREE.PerspectiveCamera(64, 1, 0.05, 250);
  camera.rotation.order = 'YXZ';

  // The gun has its own scene and camera: it never clips into walls or stretches with the FOV.
  const gunScene = new THREE.Scene();
  const gunCamera = new THREE.PerspectiveCamera(GUN_FOV, 1, 0.01, 10);

  const sun = (target, intensity, x, y, z) => {
    const l = new THREE.DirectionalLight(0xffffff, intensity);
    l.position.set(x, y, z);
    target.add(l);
    return l;
  };
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 4.2);
  scene.add(hemi);
  const key = sun(scene, 3.2, 0.5, 1, 0.3), fill = sun(scene, 1.6, -0.6, 0.3, -0.8);
  gunScene.add(new THREE.HemisphereLight(0xffffff, 0x605058, 3));
  const gunKey = sun(gunScene, 3, -0.4, 1, 0.6);
  // always in the scene: adding or removing a light recompiles every shader
  const flashLight = new THREE.PointLight(0xffa050, 0, 22, 1.5);
  scene.add(flashLight);

  const glowMap = canvasTexture(64, drawGlow);
  const reflections = studioReflections(renderer);
  const foeModel = createFoe(scene, glowMap, reflections);
  const fx = createEffects(scene, gunScene, reflections);
  const arms = createViewModel(gunScene, reflections);
  fx.punch = arms.punch;

  const tint = new THREE.Color();
  const dir = new THREE.Vector3(), muzzle = new THREE.Vector3(), gunAt = new THREE.Vector3(), out = new THREE.Vector3();
  let shellAt = Infinity; // when the spent shell has left the arms' picture and drops into the world

  let time = 0, shakeAmount = 0;
  let baseFov = 105, wide = 105; // horizontal FOV on a 16:9 screen
  let look = LOOKS['HELL FOUNDRY'], shown = null, arena = null;

  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = gunCamera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    gunCamera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    camera, fx,
    setFov(degrees) { baseFov = degrees; },
    setMap(map) {
      if (map === shown) return;
      shown = map;
      look = LOOKS[map.name] ?? LOOKS['HELL FOUNDRY'];
      const { sky, light, glow } = map.theme;
      if (arena) { scene.remove(arena.group); arena.dispose(); }
      arena = buildArena(map, look, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
      scene.add(arena.group);
      scene.background.set(sky);
      scene.fog.color.set(sky);
      hemi.color.set(light);
      hemi.groundColor.set(light).lerp(tint.set(glow), 0.4).multiplyScalar(0.45);
      key.color.set(light);
      gunKey.color.set(light);
      fill.color.set(glow);
      hemi.intensity = 4.2 * look.power;
      key.intensity = 3.2 * look.power;
      fill.intensity = 1.6 * look.power;

      foeModel.setLook(look);
      fx.setLook(look);
    },
    render(cam, foe, dt) {
      time += dt;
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
      renderer.clear();
      renderer.render(scene, camera);
      renderer.clearDepth();
      renderer.render(gunScene, gunCamera);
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
