// Three.js presentation of the push-alphabet table: dark lab table, blue-grid foam
// mat, extruded 3D-printed letter blocks, green goal silhouettes and the two
// procedural UR-style arms whose closed grippers follow the planner's pushers.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LAYOUT } from '../data/letters.js';
import { ArmRig } from './arms.js';

const INK = {
  navy: 0x2a3bb0,
  gold: 0xf4c94a,
};

// Matches the upstream side camera's vantage (far side of the table, behind the row,
// arms beyond it) so the word reads left to right.
const CAMERA_PRESETS = {
  side: { pos: [0.44, 0.62, 0.02], target: [-0.16, 0.02, 0.0], fov: 41, up: [0, 1, 0] },
  // straight down, screen up = -x (arms at the top), row horizontal with A on the left
  top: { pos: [-0.14, 1.55, 0.0], target: [-0.14, 0.0, 0.0], fov: 30, up: [-1, 0, 0] },
  corner: { pos: [0.30, 0.38, 0.54], target: [-0.14, 0.02, 0.0], fov: 44, up: [0, 1, 0] },
};

function shapeFromRings(letter) {
  const rings = letter.rings;
  const toVec = (ring) => ring.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(toVec(rings[0]));
  for (let i = 1; i < rings.length; i++) {
    shape.holes.push(new THREE.Path(toVec(rings[i])));
  }
  return shape;
}

function makeMatTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  // The lab's foam mat is white with a blue 25 mm grid; rendered as a dark
  // slate mat here so the blocks, goal silhouettes and HUD stay readable.
  ctx.fillStyle = '#121924';
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 5;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  // 12 x 12 cells per 300 mm tile = 25 mm squares, blue 1.6 mm lines
  const cells = 12;
  const pitch = size / cells;
  const lw = Math.max(1.5, (1.6 / 300) * size);
  ctx.strokeStyle = '#214e8f';
  ctx.lineWidth = lw;
  for (let i = 0; i <= cells; i++) {
    const p = Math.min(size - lw / 2, Math.max(lw / 2, i * pitch));
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
  }
  // tile seam
  ctx.strokeStyle = 'rgba(80, 96, 118, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class PushScene {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070d);
    this.camera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.02, 20);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.28;
    this.controls.maxDistance = 2.0;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(-0.15, 0.025, 0.0);
    this.controls.enablePan = true;

    this.camTween = null;
    this.setCamera('side', false);

    this._buildLights();
    this._buildSet();

    this.arms = {
      left: new ArmRig(this.scene, 'left', 0x3d8fe0),
      right: new ArmRig(this.scene, 'right', 0x3d8fe0),
    };

    this.lettersGroup = new THREE.Group();
    this.scene.add(this.lettersGroup);
    this.goalsGroup = new THREE.Group();
    this.scene.add(this.goalsGroup);
    this.letterMeshes = [];
    this.goalMeshes = [];
    this.wordInfo = null;

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xbfd0ea, 0x0a0c12, 0.85);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff2df, 2.3);
    key.position.set(0.55, 1.25, 0.55);
    key.target.position.set(-0.15, 0, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -0.85;
    key.shadow.camera.right = 0.85;
    key.shadow.camera.top = 0.85;
    key.shadow.camera.bottom = -0.85;
    key.shadow.camera.near = 0.2;
    key.shadow.camera.far = 3.2;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.004;
    this.scene.add(key);
    this.scene.add(key.target);
    const rim = new THREE.DirectionalLight(0x7ea8ff, 1.1);
    rim.position.set(-0.7, 0.6, -0.55);
    rim.target.position.set(-0.15, 0.05, 0);
    this.scene.add(rim);
    this.scene.add(rim.target);
    const fill = new THREE.PointLight(0x66a8ff, 0.55, 2.2, 2);
    fill.position.set(0.32, 0.38, 0.25);
    this.scene.add(fill);
    const warm = new THREE.PointLight(0xffcf8a, 0.45, 2.2, 2);
    warm.position.set(-0.34, 0.42, -0.3);
    this.scene.add(warm);
  }

  _buildSet() {
    const t = LAYOUT.table;
    const widthX = t.x[1] - t.x[0];
    const depthZ = t.y[1] - t.y[0];
    const cx = (t.x[0] + t.x[1]) / 2;
    // dark lab table (top exactly at y = 0)
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x0d0f13, roughness: 0.58, metalness: 0.18 });
    const table = new THREE.Mesh(new THREE.BoxGeometry(widthX, 0.05, depthZ), tableMat);
    table.position.set(cx, -0.025, 0);
    table.receiveShadow = true;
    this.scene.add(table);
    // bevel-like raised rim on the table edge
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x1b1f27, roughness: 0.45, metalness: 0.45 });
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, depthZ + 0.012), rimMat);
      rim.position.set(cx + s * (widthX / 2), 0.001, 0);
      this.scene.add(rim);
      const rimZ = new THREE.Mesh(new THREE.BoxGeometry(widthX + 0.012, 0.006, 0.012), rimMat);
      rimZ.position.set(cx, 0.001, s * depthZ / 2);
      this.scene.add(rimZ);
    }
    // soft shadow catcher / floor below
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.MeshStandardMaterial({ color: 0x04060a, roughness: 0.95, metalness: 0.0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.15;
    this.scene.add(floor);

    // foam mat with blue 25 mm grid: 0.60 m deep (x) x 1.20 m across (y), as the lab mat
    const matW = 0.60, matD = 1.20;
    const matCx = 0.36 - (matW / 2 + 0.005 + 0.20);
    const tex = makeMatTexture();
    tex.repeat.set(matW / 0.30, matD / 0.30);
    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(matW, matD),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.0 })
    );
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(matCx, 0.0009, 0);
    mat.receiveShadow = true;
    this.scene.add(mat);

    // hint of the lab wall behind the far side (slat wall, warm oak) for depth
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.9 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.1, 2.8), wallMat);
    back.position.set(0.75, 0.5, 0);
    this.scene.add(back);
  }

  setWord(wordInfo) {
    this.wordInfo = wordInfo;
    // dispose old meshes
    for (const g of [this.lettersGroup, this.goalsGroup]) {
      while (g.children.length) {
        const m = g.children.pop();
        m.geometry?.dispose?.();
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material?.dispose?.();
      }
    }
    this.letterMeshes = [];
    this.goalMeshes = [];
    const thickness = LAYOUT.thickness;
    for (const l of wordInfo.letters) {
      const shape = shapeFromRings(l.data);
      // extruded 3D-printed block
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelEnabled: true,
        bevelThickness: 0.0012,
        bevelSize: 0.0012,
        bevelSegments: 1,
        curveSegments: 4,
      });
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({
        color: INK[l.ink], roughness: 0.44, metalness: 0.12,
        emissive: INK[l.ink], emissiveIntensity: 0.04,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.lettersGroup.add(mesh);
      this.letterMeshes.push(mesh);

      // green goal silhouette flat on the mat
      const gGeo = new THREE.ShapeGeometry(shape, 4);
      gGeo.rotateX(-Math.PI / 2);
      const gMat = new THREE.MeshBasicMaterial({
        color: 0x35cf74, transparent: true, opacity: 0.9,
        depthWrite: false, side: THREE.DoubleSide,
      });
      const gMesh = new THREE.Mesh(gGeo, gMat);
      gMesh.position.set(l.goal.x, 0.0016, -l.goal.y);
      gMesh.rotation.y = l.goal.yaw;
      gMesh.renderOrder = 1;
      this.goalsGroup.add(gMesh);
      this.goalMeshes.push(gMesh);
    }
  }

  setCamera(name, animate = true) {
    const p = CAMERA_PRESETS[name] || CAMERA_PRESETS.side;
    const pos = new THREE.Vector3(...p.pos);
    const target = new THREE.Vector3(...p.target);
    this.camera.up.set(...p.up);
    if (!animate) {
      this.camera.position.copy(pos);
      this.camera.fov = p.fov;
      this.camera.updateProjectionMatrix();
      this.controls.target.copy(target);
      this.controls.update();
      this.camTween = null;
      return;
    }
    this.camTween = { pos, target, fov: p.fov, t: 0 };
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(view, dt, time) {
    // camera tween
    if (this.camTween) {
      const tw = this.camTween;
      tw.t = Math.min(1, tw.t + dt * 2.4);
      const k = 1 - Math.pow(1 - tw.t, 3);
      this.camera.position.lerp(tw.pos, k * 0.35 + 0.05);
      this.controls.target.lerp(tw.target, k * 0.35 + 0.05);
      this.camera.fov += (tw.fov - this.camera.fov) * 0.25;
      this.camera.updateProjectionMatrix();
      if (tw.t >= 1) this.camTween = null;
    }
    this.controls.update();

    if (!this.wordInfo) return;
    const poses = view.poses;
    for (let i = 0; i < this.letterMeshes.length; i++) {
      const m = this.letterMeshes[i];
      const p = poses[i];
      if (p) {
        m.position.set(p.x, 0, -p.y);
        m.rotation.y = p.yaw;
      }
      const st = view.letterState?.[i]; // 'placed' | 'failed' | 'active' | 'idle'
      const gm = this.goalMeshes[i];
      if (st === 'placed') {
        gm.material.color.setHex(0x6dffa8);
        gm.material.opacity = 0.95;
      } else if (st === 'failed') {
        gm.material.color.setHex(0xff6458);
        gm.material.opacity = 0.95;
      } else if (st === 'active') {
        gm.material.color.setHex(0x35cf74);
        gm.material.opacity = 0.75 + 0.2 * Math.sin(time * 6);
      } else {
        gm.material.color.setHex(0x35cf74);
        gm.material.opacity = 0.9;
      }
      // aim for a lively but not garish block highlight on the active letter
      if (st === 'active') m.material.emissiveIntensity = 0.22;
      else m.material.emissiveIntensity = 0.04;
    }

    for (const arm of ['left', 'right']) {
      const p = view.pushers[arm];
      if (!p) continue;
      const tipH = p.down ? 0.024 : 0.115;
      const rig = this.arms[arm];
      if (view.instant) rig.tip.set(p.x, tipH, -p.y);
      rig.update(p.x, p.y, tipH, dt);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
