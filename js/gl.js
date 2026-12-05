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
    const item = { el, mesh, mat, hover: 0, hoverTarget: 0 };
    el.addEventListener('pointerenter', () => { item.hoverTarget = 1; });
    el.addEventListener('pointerleave', () => { item.hoverTarget = 0; });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      mat.uniforms.uMouse.value.set((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height);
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
