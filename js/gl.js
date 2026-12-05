import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/*  Shaders                                                            */
/* ------------------------------------------------------------------ */

// shared: object-fit: cover for textures
const coverFn = /* glsl */ `
  vec2 coverUv(vec2 uv, vec2 plane, vec2 image) {
    vec2 r = vec2(
      min((plane.x / plane.y) / (image.x / image.y), 1.0),
      min((plane.y / plane.x) / (image.y / image.x), 1.0)
    );
    return vec2(uv.x * r.x + (1.0 - r.x) * 0.5, uv.y * r.y + (1.0 - r.y) * 0.5);
  }
`;

// Hero ring: curved photo panels on a cylinder
const ringVert = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.y += sin(uv.x * 3.14159 + uTime * 1.2) * 0.06 * (1.0 + uSpeed * 6.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const ringFrag = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec2 uPlane;
  uniform vec2 uImage;
  uniform float uAlpha;
  uniform float uSpeed;
  varying vec2 vUv;
  varying float vDepth;
  ${coverFn}
  void main() {
    vec2 uv = vUv;
    if (!gl_FrontFacing) uv.x = 1.0 - uv.x;           // read correctly from inside the ring
    uv = coverUv(uv, uPlane, uImage);
    float shift = uSpeed * 0.02;
    vec3 col = vec3(
      texture2D(uTex, uv + vec2(shift, 0.0)).r,
      texture2D(uTex, uv).g,
      texture2D(uTex, uv - vec2(shift, 0.0)).b
    );
    float fog = smoothstep(26.0, 9.0, vDepth);           // far panels sink into darkness
    col *= mix(0.3, 1.0, fog);
    gl_FragColor = vec4(col, uAlpha);
  }
`;

// DOM-synced gallery planes
const planeVert = /* glsl */ `
  uniform float uVelocity;
  uniform float uHover;
  uniform vec2 uViewport;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    // bend the whole image with scroll velocity (stronger near screen edges)
    float edge = world.y / (uViewport.y * 0.5);
    world.y -= sin(uv.x * 3.14159) * uVelocity * (1.0 + edge * edge * 0.5);
    // soft bulge towards the viewer on hover
    world.z += sin(uv.x * 3.14159) * sin(uv.y * 3.14159) * uHover * 60.0;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const planeFrag = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec2 uPlane;
  uniform vec2 uImage;
  uniform float uHover;
  uniform float uReveal;
  uniform float uParallax;
  uniform float uVelocity;
  uniform float uTime;
  uniform vec2 uMouse;
  varying vec2 vUv;
  ${coverFn}
  void main() {
    // wavy bottom-up reveal mask
    float wave = sin(vUv.x * 6.0 + uTime * 2.0) * 0.04 * (1.0 - uReveal);
    if (vUv.y > uReveal * 1.12 + wave) discard;

    vec2 uv = coverUv(vUv, uPlane, uImage);
    uv = (uv - 0.5) * 0.86 + 0.5;                                // keep aspect, leave room…
    uv.y += uParallax * 0.065;                                   // …for inner parallax
    float zoom = 1.0 - 0.06 * uHover - 0.12 * (1.0 - uReveal);
    uv = (uv - 0.5) * zoom + 0.5;

    // liquid ripple around the cursor while hovering
    vec2 d = vUv - uMouse;
    float ripple = sin(length(d) * 28.0 - uTime * 5.0) * 0.006 * uHover * smoothstep(0.5, 0.0, length(d));
    uv += normalize(d + 0.0001) * ripple;

    float shift = clamp(abs(uVelocity) * 0.0009, 0.0, 0.025);
    vec3 col = vec3(
      texture2D(uTex, uv + vec2(0.0, shift)).r,
      texture2D(uTex, uv).g,
      texture2D(uTex, uv - vec2(0.0, shift)).b
    );
    col = mix(col * 0.85, col, uHover);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Flowing "golden hour → blue hour" light field (fullscreen quad)
const skyVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const skyFrag = /* glsl */ `
  uniform float uTime;
  uniform vec2 uRes;
  uniform vec2 uMouse;
  uniform float uScroll;      // 0 = top of page, 1 = bottom
  uniform float uIntensity;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 1.6;
    float t = uTime * 0.035;
    p += uMouse * 0.12;
    // domain-warped noise → slow liquid light
    vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t));
    vec2 r = vec2(fbm(p + 3.0 * q + vec2(1.7, 9.2) + t * 1.4), fbm(p + 3.0 * q + vec2(8.3, 2.8) - t));
    float f = fbm(p + 2.6 * r);

    // palette drifts with scroll: amber/rose dusk → indigo blue hour → near-night
    vec3 warm = mix(vec3(0.62, 0.32, 0.12), vec3(0.42, 0.16, 0.20), uScroll);
    vec3 cool = mix(vec3(0.16, 0.34, 0.62), vec3(0.10, 0.12, 0.38), uScroll);
    vec3 deep = vec3(0.025, 0.027, 0.032);
    float side = smoothstep(-0.2, 1.2, uv.x + (r.x - 0.5) * 0.9);
    vec3 col = mix(warm, cool, side);
    col = mix(deep, col, smoothstep(0.25, 0.95, f) * 0.95);
    col += 0.06 * vec3(1.0, 0.85, 0.7) * pow(max(r.y, 0.0), 3.0);

    // fade to deep black towards the bottom & edges so text stays readable
    col *= smoothstep(1.15, 0.25, length((uv - vec2(0.5, 0.55)) * vec2(1.0, 1.25)));
    col = mix(deep, col, uIntensity);
    // fine grain
    col += (hash(uv * uRes + fract(uTime)) - 0.5) * 0.03;
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Floating light dust around the ring
const dustVert = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  attribute float aSeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.y += sin(uTime * 0.3 + aSeed * 6.28) * 0.35;
    p.x += cos(uTime * 0.2 + aSeed * 12.0) * 0.25;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPixel * (1.5 + aSeed * 3.5) * (8.0 / -mv.z);
    vAlpha = (0.35 + 0.65 * abs(sin(uTime * (0.6 + aSeed) + aSeed * 40.0))) * smoothstep(40.0, 4.0, -mv.z);
  }
`;
const dustFrag = /* glsl */ `
  uniform float uAlpha;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vec3(1.0, 0.9, 0.76), a * a * vAlpha * uAlpha);
  }
`;

/* ------------------------------------------------------------------ */

export class GL {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.textures = new Map();
    this.items = [];
    this.mouse = { x: 0, y: 0, sx: 0, sy: 0 };
    this.heroProgress = 0;
    this.heroIntro = 0;          // 0 → 1 animated by the intro timeline
    this.ringSpin = 0;

    // hero scene
    this.heroScene = new THREE.Scene();
    this.heroCam = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.ring = new THREE.Group();
    this.heroScene.add(this.ring);

    // background light field
    this.scroll = 0;
    this.skyScene = new THREE.Scene();
    this.skyCam = new THREE.Camera();
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: skyVert, fragmentShader: skyFrag, depthTest: false, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uMouse: { value: new THREE.Vector2() }, uScroll: { value: 0 }, uIntensity: { value: 0 } },
    });
    this.skyScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.skyMat));

    // light dust in the hero
    const n = 700;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 12;
      pos.set([Math.cos(a) * r, (Math.random() - 0.5) * 10, Math.sin(a) * r], i * 3);
      seed[i] = Math.random();
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.dustMat = new THREE.ShaderMaterial({
      vertexShader: dustVert, fragmentShader: dustFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPixel: { value: 1 }, uAlpha: { value: 0 } },
    });
    this.dust = new THREE.Points(dg, this.dustMat);
    this.heroScene.add(this.dust);

    // DOM scene (1 unit = 1 CSS pixel)
    this.domScene = new THREE.Scene();
    this.domCam = new THREE.PerspectiveCamera(45, 1, 10, 4000);
    this.planeGeo = new THREE.PlaneGeometry(1, 1, 24, 24);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pointermove', (e) => {
      this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    });
  }

  /* Load every image as a texture; onProgress(0..1) */
  load(urls, onProgress) {
    const unique = [...new Set(urls)];
    let done = 0;
    const loader = new THREE.TextureLoader();
    return Promise.all(unique.map((url) => new Promise((resolve) => {
      loader.load(url, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        this.textures.set(url, tex);
        this.renderer.initTexture(tex);
        onProgress(++done / unique.length);
        resolve();
      }, undefined, () => { onProgress(++done / unique.length); resolve(); });
    })));
  }

  imageSize(tex) {
    return tex && tex.image ? new THREE.Vector2(tex.image.width, tex.image.height) : new THREE.Vector2(1, 1);
  }

  /* ---------- 3D ring of photos ---------- */
  buildRing(urls) {
    const n = urls.length;
    const R = 4.2;
    const slice = (Math.PI * 2) / n;
    const arc = slice * 0.86;
    const width = arc * R;
    const height = width * 1.32;
    this.ringMats = [];

    urls.forEach((url, i) => {
      const geo = new THREE.PlaneGeometry(width, height, 32, 8);
      const pos = geo.attributes.position;
      for (let v = 0; v < pos.count; v++) {        // wrap the flat plane onto the cylinder
        const a = pos.getX(v) / R;
        pos.setXYZ(v, Math.sin(a) * R, pos.getY(v), Math.cos(a) * R);
      }
      geo.computeVertexNormals();
      const tex = this.textures.get(url);
      const mat = new THREE.ShaderMaterial({
        vertexShader: ringVert, fragmentShader: ringFrag, transparent: true, side: THREE.DoubleSide,
        uniforms: {
          uTex: { value: tex }, uPlane: { value: new THREE.Vector2(width, height) }, uImage: { value: this.imageSize(tex) },
          uAlpha: { value: 1 }, uTime: { value: 0 }, uSpeed: { value: 0 },
        },
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.y = i * slice;
      mesh.position.y = (i % 2 ? 1 : -1) * 0.35;     // staggered rhythm
      this.ring.add(mesh);
      this.ringMats.push(mat);
    });
    this.ring.rotation.set(0.12, 0, -0.1);
  }

  /* ---------- DOM-synced planes ---------- */
  addDomImage(el, url) {
    const tex = this.textures.get(url);
    if (!tex) return null;
    const mat = new THREE.ShaderMaterial({
      vertexShader: planeVert, fragmentShader: planeFrag, transparent: true,
      uniforms: {
        uTex: { value: tex }, uPlane: { value: new THREE.Vector2(1, 1) }, uImage: { value: this.imageSize(tex) },
        uHover: { value: 0 }, uReveal: { value: 0 }, uParallax: { value: 0 }, uVelocity: { value: 0 }, uTime: { value: 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) }, uViewport: { value: new THREE.Vector2(this.w, this.h) },
      },
    });
    const mesh = new THREE.Mesh(this.planeGeo, mat);
    this.domScene.add(mesh);
    const item = { el, mesh, mat, hover: 0, hoverTarget: 0, rx: 0, ry: 0, rxT: 0, ryT: 0 };
    el.addEventListener('pointerenter', () => { item.hoverTarget = 1; });
    el.addEventListener('pointerleave', () => { item.hoverTarget = 0; item.rxT = 0; item.ryT = 0; });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const mx = (e.clientX - r.left) / r.width, my = (e.clientY - r.top) / r.height;
      mat.uniforms.uMouse.value.set(mx, 1 - my);
      item.ryT = (mx - 0.5) * 0.32;      // 3D tilt towards the cursor
      item.rxT = (my - 0.5) * 0.26;
    });
    this.items.push(item);
    return item;
  }

  resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.w < 800 ? 1.5 : 2));
    this.renderer.setSize(this.w, this.h, false);
    this.heroCam.aspect = this.w / this.h;
    if (this.skyMat) this.skyMat.uniforms.uRes.value.set(this.w, this.h);
    if (this.dustMat) this.dustMat.uniforms.uPixel.value = this.renderer.getPixelRatio();
    this.heroCam.updateProjectionMatrix();
    const dist = 1000;
    this.domCam.position.z = dist;
    this.domCam.fov = 2 * Math.atan(this.h / 2 / dist) * (180 / Math.PI);
    this.domCam.aspect = this.w / this.h;
    this.domCam.updateProjectionMatrix();
    this.items.forEach((it) => it.mat.uniforms.uViewport.value.set(this.w, this.h));
  }

  render(time, velocity) {
    const t = time;
    const m = this.mouse;
    m.sx += (m.x - m.sx) * 0.06;
    m.sy += (m.y - m.sy) * 0.06;
    const speed = Math.min(Math.abs(velocity) / 60, 1);

    this.renderer.clear();

    /* background light field: strong in the hero, a faint glow afterwards */
    const su = this.skyMat.uniforms;
    su.uTime.value = t;
    su.uMouse.value.set(m.sx, m.sy);
    su.uScroll.value += (this.scroll - su.uScroll.value) * 0.05;
    su.uIntensity.value = this.heroIntro * (1 - Math.min(1, this.heroProgress * 1.15) * 0.72);
    this.renderer.render(this.skyScene, this.skyCam);

    /* hero ring */
    const p = this.heroProgress;
    if (p < 0.999 && this.ringMats) {
      const portrait = this.w < this.h;
      const startZ = portrait ? 20 : 14.5;
      const ease = p * p * (3 - 2 * p);
      const intro = this.heroIntro;
      this.ringSpin += 0.0018 + speed * 0.02;
      this.ring.rotation.y = this.ringSpin + ease * Math.PI * 1.4 + (1 - intro) * -1.6;
      this.ring.rotation.x = 0.12 * (1 - ease) + m.sy * 0.05;
      this.ring.rotation.z = -0.1 * (1 - ease);
      const s = 0.4 + intro * 0.6;
      this.ring.scale.setScalar(s);
      this.heroCam.position.set(m.sx * 0.8 * (1 - ease), 0.6 * (1 - ease) + m.sy * 0.4, startZ * (1 - ease) + 0.01);
      this.heroCam.lookAt(0, 0, -6 * ease);
      const alpha = intro * (1 - Math.max(0, (p - 0.72) / 0.28));
      this.ringMats.forEach((mat) => {
        mat.uniforms.uAlpha.value = alpha;
        mat.uniforms.uTime.value = t;
        mat.uniforms.uSpeed.value = speed;
      });
      this.dust.rotation.y = this.ring.rotation.y * 0.35;
      this.dustMat.uniforms.uTime.value = t;
      this.dustMat.uniforms.uAlpha.value = alpha;
      this.renderer.render(this.heroScene, this.heroCam);
    }

    /* DOM planes */
    const vh = this.h;
    for (const it of this.items) {
      const r = it.el.getBoundingClientRect();
      const visible = r.bottom > -100 && r.top < vh + 100 && r.width > 0;
      it.mesh.visible = visible;
      if (!visible) continue;
      it.hover += (it.hoverTarget - it.hover) * 0.08;
      it.rx += (it.rxT - it.rx) * 0.08;
      it.ry += (it.ryT - it.ry) * 0.08;
      it.mesh.rotation.set(it.rx, it.ry, 0);
      it.mesh.scale.set(r.width, r.height, 1);
      it.mesh.position.set(r.left + r.width / 2 - this.w / 2, -(r.top + r.height / 2) + vh / 2, 0);
      const u = it.mat.uniforms;
      u.uPlane.value.set(r.width, r.height);
      u.uHover.value = it.hover;
      u.uTime.value = t;
      u.uVelocity.value += (Math.max(-45, Math.min(45, velocity * 1.4)) - u.uVelocity.value) * 0.12;
      u.uParallax.value = ((r.top + r.height / 2) / vh - 0.5) * 2;     // -1 .. 1
    }
    this.renderer.render(this.domScene, this.domCam);
  }
}
