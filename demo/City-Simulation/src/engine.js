import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildDubaiScene } from './dubai-context.js';

const SHADOW_DEFAULTS = {
  'burj-al-arab': { center: [0, 60, 0], extent: 420, far: 2600 },
  'opus': { center: [0, 20, 0], extent: 180, far: 900 },
  'pingan-financial-center': { center: [0, 120, 0], extent: 290, far: 2400 },
  'dubai-frame': { center: [0, 40, 0], extent: 240, far: 1800 },
  'dubai-city': { center: [1325, 0, -134], extent: 1900, far: 7000 },
  'kaust-campus': { center: [20, 0, 40], extent: 1450, far: 6000 },
  'louvre-gallery': { center: [-40, 0, -40], extent: 640, far: 3200 },
  'shenzhen-futian': { center: [0, 2, 0], extent: 46, far: 420 },
};

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uSunPower;
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 sky = mix(uHorizon, uTop, smoothstep(0.0, 0.62, h));
    vec3 col = h >= 0.0 ? sky : mix(uHorizon, uGround, smoothstep(0.0, -0.28, h));
    float disc = pow(max(dot(d, uSunDir), 0.0), 900.0) * 1.6;
    float glow = pow(max(dot(d, uSunDir), 0.0), 12.0) * 0.32;
    col += uSunColor * (disc + glow) * uSunPower;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class CityEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9fb9c6');
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 30000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.8;
    this.controls.autoRotateSpeed = 0.32;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.addEventListener('start', () => {
      this.transition = null;
    });

    // ---- sky dome ----
    this.skyUniforms = {
      uTop: { value: new THREE.Color('#7fa6c2') },
      uHorizon: { value: new THREE.Color('#dfe9e7') },
      uGround: { value: new THREE.Color('#8b9082') },
      uSunColor: { value: new THREE.Color('#fff0d4') },
      uSunDir: { value: new THREE.Vector3(-0.4, 0.6, 0.5).normalize() },
      uSunPower: { value: 1 },
    };
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    const skyGeometry = new THREE.SphereGeometry(12000, 32, 18);
    this.sky = new THREE.Mesh(skyGeometry, this.skyMaterial);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTarget = this.pmrem.fromScene(room, 0.04);
    room.dispose?.();
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.7;

    // ---- lights ----
    this.hemi = new THREE.HemisphereLight('#e6f2f3', '#9da38d', 1.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff1d7', 3.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.00018;
    this.sun.target = new THREE.Object3D();
    this.scene.add(this.sun, this.sun.target);
    this.fill = new THREE.DirectionalLight('#bfe0ee', 0.6);
    this.scene.add(this.fill);

    // ---- giant ground plane (toggled per scene) ----
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: '#b9b3a6', roughness: 0.94, metalness: 0.02 })
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.ground.visible = false;
    this.scene.add(this.ground);

    // ---- model loading ----
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);

    this.transition = null;
    this.currentEnv = null;
    this.currentNight = false;
    this.nightBoost = [];
    this.elapsed = 0;
    this.onFrame = null;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    if (window.ResizeObserver) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
    }
  }

  resize() {
    const parent = this.canvas.parentElement || document.body;
    const width = Math.max(1, parent.clientWidth || window.innerWidth);
    const height = Math.max(1, parent.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  applyEnvironment(config, night) {
    this.currentEnv = config.env;
    this.currentNight = night;
    const base = config.env;
    const nightEnv = base.night || {};
    const e = night ? { ...base, ...nightEnv } : base;
    const colors = {
      top: new THREE.Color(e.skyTop),
      horizon: new THREE.Color(e.skyHorizon),
      fog: new THREE.Color(e.fogColor || e.skyHorizon),
      sun: new THREE.Color(e.sunColor),
      hemiSky: new THREE.Color(e.hemiSky),
      hemiGround: new THREE.Color(e.hemiGround),
    };
    const sunDir = new THREE.Vector3(...e.sunDir).normalize();
    this.skyUniforms.uTop.value.copy(colors.top);
    this.skyUniforms.uHorizon.value.copy(colors.horizon);
    this.skyUniforms.uGround.value.copy(colors.fog).multiplyScalar(night ? 0.55 : 0.72);
    this.skyUniforms.uSunColor.value.copy(colors.sun);
    this.skyUniforms.uSunDir.value.copy(sunDir);
    this.skyUniforms.uSunPower.value = night ? 0.18 : 1.0;

    this.scene.background.copy(colors.horizon);
    if (e.fogDensity) this.scene.fog = new THREE.FogExp2(colors.fog, e.fogDensity);
    else this.scene.fog = new THREE.Fog(colors.fog, e.fogNear ?? 800, e.fogFar ?? 6000);

    this.hemi.color.copy(colors.hemiSky);
    this.hemi.groundColor.copy(colors.hemiGround);
    this.hemi.intensity = e.hemiIntensity;
    this.sun.color.copy(colors.sun);
    this.sun.intensity = e.sunIntensity;
    this.fill.color.copy(night ? new THREE.Color('#5f7fae') : new THREE.Color('#c3e2f0'));
    this.fill.intensity = night ? 0.18 : 0.62;
    this.renderer.toneMappingExposure = e.exposure;

    // shadow framing
    const shadow = config.shadow || SHADOW_DEFAULTS[config.id] || { center: [0, 0, 0], extent: 300, far: 2000 };
    const center = new THREE.Vector3(...shadow.center);
    this.sun.position.copy(center).addScaledVector(sunDir, shadow.extent * 2.4 + shadow.far * 0.25);
    this.sun.target.position.copy(center);
    this.sun.target.updateMatrixWorld();
    const cam = this.sun.shadow.camera;
    cam.left = -shadow.extent;
    cam.right = shadow.extent;
    cam.top = shadow.extent;
    cam.bottom = -shadow.extent;
    cam.near = 1;
    cam.far = shadow.far;
    cam.updateProjectionMatrix();
    this.sun.shadow.normalBias = Math.max(0.02, shadow.extent * 0.00035);
    this.fill.position.copy(center).add(new THREE.Vector3(1, 0.6, -0.8).multiplyScalar(shadow.extent * 1.6));

    // neutral studio reflections (same authoring environment as the source scenes)
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = e.envIntensity ?? 0.7;

    // emissive boost for night
    for (const entry of this.nightBoost) {
      entry.material.emissiveIntensity = night ? entry.base * 2.2 + 0.25 : entry.base;
    }
    return e;
  }

  applyGround(config) {
    const g = config.ground;
    if (!g) {
      this.ground.visible = false;
      return;
    }
    this.ground.visible = true;
    this.ground.position.set(0, g.y ?? 0, 0);
    this.ground.scale.set(g.size ?? 4000, g.size ?? 4000, 1);
    this.ground.material.color.set(g.color || '#b9b3a6');
    this.ground.material.roughness = g.roughness ?? 0.95;
    this.ground.material.metalness = g.metalness ?? 0.02;
    this.ground.material.needsUpdate = true;
    this.ground.updateMatrix();
  }

  prepareAnimation(config) {
    this.camera.near = config.id === 'shenzhen-futian' ? 0.04 : 0.5;
    this.camera.far = 30000;
    this.camera.updateProjectionMatrix();
  }

  prepareMaterial(material) {
    if (!material || material.userData.__cityPrepared) return material;
    material.userData.__cityPrepared = true;
    const oldTransmission = material.transmission || 0;
    if (oldTransmission > 0.02) {
      // Replace physical transmission (extra full-scene pass per frame) with a
      // lightweight transparent glass while keeping reflections / clearcoat.
      material.transmission = 0;
      material.transparent = true;
      material.opacity = Math.min(0.86, Math.max(0.34, 0.5 + (1 - oldTransmission) * 0.26));
      material.depthWrite = false;
      material.side = THREE.DoubleSide;
    }
    if (material.transparent) material.depthWrite = false;
    // some Blender exports reuse the albedo bitmap in the normal slot (e.g. the
    // Dubai Frame ring-inlay material); drop that bogus normal map so the gold
    // metal keeps coherent reflections.
    if (material.normalMap && material.map &&
        (material.normalMap.source === material.map.source || material.normalMap.image === material.map.image)) {
      material.normalMap = null;
    }
    if (material.map) {
      material.map.anisotropy = Math.min(8, this.maxAnisotropy);
      material.map.needsUpdate = true;
    }
    material.envMapIntensity = 1.0;
    material.needsUpdate = true;
    if (material.emissive && material.emissiveIntensity > 0) {
      const base = material.emissiveIntensity;
      this.nightBoost.push({ material, base });
    }
    return material;
  }

  prepareObject(root, config) {
    const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const hideNames = (config?.hideNames || []).map(normalize);
    root.traverse((obj) => {
      if (hideNames.length && hideNames.some((name) => normalize(obj.name) === name)) {
        obj.visible = false;
        return;
      }
      if (!obj.isMesh && !obj.isInstancedMesh) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      const prepared = materials.map((m) => this.prepareMaterial(m));
      let opaque = true;
      for (const m of prepared) {
        if (!m) continue;
        if (m.transparent || m.opacity < 0.98 || m.alphaTest > 0) opaque = false;
        m.envMapIntensity = 1.0;
      }
      obj.castShadow = opaque;
      obj.receiveShadow = true;
      if (obj.isInstancedMesh) obj.frustumCulled = false;
    });
  }

  setShadowFocusBox(root) {
    // keep default framing; hook for future refinement
  }

  async loadScene(config, onProgress) {
    this.prepareAnimation(config);
    let result;
    if (config.kind === 'dubai') {
      result = await buildDubaiScene(
        this.loader,
        './assets/dubai-city/',
        (f) => onProgress?.(0.15 + f * 0.8)
      );
    } else {
      const gltf = await this.loader.loadAsync(config.model, (event) => {
        if (event.total) onProgress?.(Math.min(0.92, (event.loaded / event.total) * 0.9));
      });
      const wrapper = new THREE.Group();
      const inner = gltf.scene;
      inner.scale.setScalar(config.scale ?? 1);
      inner.position.set(...(config.position || [0, 0, 0]));
      inner.rotation.y = config.rotationY || 0;
      wrapper.add(inner);
      result = {
        group: wrapper,
        animations: gltf.animations || [],
        stats: {},
      };
    }
    this.prepareObject(result.group, config);
    return result;
  }

  setViewLimits(config, maxViewDistance) {
    const maxDist = Math.max(80, maxViewDistance * 2.1);
    this.controls.minDistance = config.id === 'shenzhen-futian' ? 0.12 : Math.max(0.8, maxViewDistance * 0.035);
    this.controls.maxDistance = maxDist;
  }

  applyView(view, immediate = false) {
    const toPos = new THREE.Vector3(...view.pos);
    const toTarget = new THREE.Vector3(...view.target);
    const toFov = view.fov || 45;
    if (immediate) {
      this.camera.position.copy(toPos);
      this.controls.target.copy(toTarget);
      this.camera.fov = toFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.transition = null;
      return;
    }
    this.transition = {
      start: performance.now(),
      duration: 1150,
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      fromFov: this.camera.fov,
      toPos,
      toTarget,
      toFov,
    };
  }

  refreshShadows() {
    this.renderer.shadowMap.needsUpdate = true;
  }

  update(dt) {
    if (this.transition) {
      const t = Math.min(1, (performance.now() - this.transition.start) / this.transition.duration);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const tr = this.transition;
      this.camera.position.lerpVectors(tr.fromPos, tr.toPos, e);
      this.controls.target.lerpVectors(tr.fromTarget, tr.toTarget, e);
      this.camera.fov = THREE.MathUtils.lerp(tr.fromFov, tr.toFov, e);
      this.camera.updateProjectionMatrix();
      if (t >= 1) this.transition = null;
    }
    this.controls.update(dt);
    if (this.onFrame) this.onFrame(this.elapsed, dt);
    this.renderer.render(this.scene, this.camera);
  }

  disposeRoot(root) {
    if (!root) return;
    root.removeFromParent();
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    root.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        if (!m) continue;
        materials.add(m);
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'specularMap', 'transmissionMap', 'thicknessMap']) {
          if (m[key]) textures.add(m[key]);
        }
      }
    });
    for (const t of textures) t.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    this.nightBoost = this.nightBoost.filter((entry) => !materials.has(entry.material));
  }
}
