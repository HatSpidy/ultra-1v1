import * as THREE from './three.module.js';

// The picture is drawn with open-ended brightness, then gets a glow around bright things and film-like colours.
const VERTEX = 'varying vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;

export function createPost(renderer) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene();
  const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(triangle);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const shader = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial({
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
  });
  const down = shader({ map: null, texel: new THREE.Vector2(), first: 0 }, /* glsl */`
    varying vec2 at; uniform sampler2D map; uniform vec2 texel; uniform float first;
    vec3 tap(vec2 o) {
      vec3 c = min(texture2D(map, at + o * texel).rgb, vec3(24.0));
      float l = max(c.r, max(c.g, c.b));
      // only what is brighter than white glows; the weight stops single pixels from flickering
      return first > 0.5 ? c * max(0.0, l - 1.1) / max(l, 1e-3) / (1.0 + 0.12 * l) : c;
    }
    void main() {
      vec3 c = tap(vec2(0)) * 4.0 + tap(vec2(-1.5, -1.5)) * 2.0 + tap(vec2(1.5, -1.5)) * 2.0 + tap(vec2(-1.5, 1.5)) * 2.0 + tap(vec2(1.5, 1.5)) * 2.0;
      gl_FragColor = vec4(c / 12.0, 1.0);
    }`);
  const up = shader({ map: null, texel: new THREE.Vector2() }, /* glsl */`
    varying vec2 at; uniform sampler2D map; uniform vec2 texel;
    void main() {
      vec3 c = vec3(0);
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(map, at + vec2(x, y) * texel).rgb * float((2 - abs(x)) * (2 - abs(y)));
      gl_FragColor = vec4(c / 16.0, 1.0);
    }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const final = shader({ map: null, glow: null, exposure: 1, power: 0.5, time: 0, tint: new THREE.Color(1, 1, 1) }, /* glsl */`
    varying vec2 at; uniform sampler2D map, glow; uniform float exposure, power, time; uniform vec3 tint;
    // ACES film curve, fitted by Stephen Hill
    vec3 film(vec3 c) {
      c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
      c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
    }
    void main() {
      vec3 c = texture2D(map, at).rgb + texture2D(glow, at).rgb * power;
      vec2 e = at - 0.5;
      c *= tint * exposure * (1.0 - 0.45 * dot(e, e));
      c = film(c * 1.55);
      c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      // a trace of noise: no visible steps in the sky
      c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy + time * 7.0, vec2(0.06711056, 0.00583715)))) - 0.5) / 140.0;
      gl_FragColor = vec4(c, 1.0);
    }`);
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const size = new THREE.Vector2();
  let picture = null, blurs = [], high = true, smooth = 4;

  function pass(material, target) {
    mesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
  }
  function resize() {
    renderer.getDrawingBufferSize(size);
    picture?.dispose(); blurs.forEach((b) => b.dispose());
    picture = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: smooth, depthBuffer: true });
    blurs = [];
    for (let i = 0, w = size.x, h = size.y; high && i < LEVELS; i++) {
      w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
      blurs.push(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }));
    }
  }
  return {
    resize,
    // glow: with the light around bright things. samples: for smooth edges
    setQuality(glow, samples) { high = glow; smooth = samples; resize(); },
    begin() { renderer.setRenderTarget(picture); renderer.clear(); },
    // draws the finished picture on the canvas
    end({ exposure = 1, glow = 0.5, tint, time = 0 }) {
      blurs.forEach((b, i) => {
        const from = i ? blurs[i - 1] : picture;
        down.uniforms.map.value = from.texture;
        down.uniforms.texel.value.set(1 / from.width, 1 / from.height);
        down.uniforms.first.value = i ? 0 : 1;
        pass(down, b);
      });
      for (let i = blurs.length - 1; i > 0; i--) {
        up.uniforms.map.value = blurs[i].texture;
        up.uniforms.texel.value.set(1 / blurs[i].width, 1 / blurs[i].height);
        pass(up, blurs[i - 1]);
      }
      const u = final.uniforms;
      u.map.value = picture.texture;
      u.glow.value = blurs[0]?.texture ?? black;
      u.power.value = glow / LEVELS * 2;
      u.exposure.value = exposure;
      u.time.value = time % 1;
      if (tint) u.tint.value.setRGB(...tint);
      pass(final, null);
    },
  };
}
