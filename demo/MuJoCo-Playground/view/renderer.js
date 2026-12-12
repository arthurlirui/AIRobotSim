// MuJoCo → Three.js scene synchroniser.
//
// Builds one Three.js mesh per MJCF geom (primitives only — the bundled
// scenes use plane / sphere / capsule / cylinder / box, no external meshes)
// and pushes the world-space transforms from mjData into the meshes every
// frame. All geoms live inside a root group rotated -90° about X so the
// MuJoCo Z-up world renders in Three.js' Y-up convention.

import * as THREE from "three";

// mjtGeom values (subset used by the bundled scenes)
const GEOM_PLANE = 0;
const GEOM_SPHERE = 2;
const GEOM_CAPSULE = 3;
const GEOM_ELLIPSOID = 4;
const GEOM_CYLINDER = 5;
const GEOM_BOX = 6;

const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

function geomColor(model, i) {
  const r = model.geom_rgba[i * 4];
  const g = model.geom_rgba[i * 4 + 1];
  const b = model.geom_rgba[i * 4 + 2];
  const a = model.geom_rgba[i * 4 + 3];
  return { color: new THREE.Color(r, g, b), alpha: a };
}

function buildGeometry(model, i) {
  const type = model.geom_type[i];
  const sx = model.geom_size[i * 3];
  const sy = model.geom_size[i * 3 + 1];
  const sz = model.geom_size[i * 3 + 2];
  switch (type) {
    case GEOM_PLANE:
      return new THREE.BoxGeometry(2 * sx, 2 * sy, 0.04);
    case GEOM_SPHERE:
      return new THREE.SphereGeometry(sx, 24, 16);
    case GEOM_CAPSULE: {
      // Three.js capsules are Y-aligned, MuJoCo's are Z-aligned
      const g = new THREE.CapsuleGeometry(sx, 2 * sy, 6, 14);
      g.rotateX(Math.PI / 2);
      return g;
    }
    case GEOM_ELLIPSOID: {
      const g = new THREE.SphereGeometry(1, 24, 16);
      g.scale(sx, sy, sz);
      return g;
    }
    case GEOM_CYLINDER: {
      const g = new THREE.CylinderGeometry(sx, sx, 2 * sy, 24);
      g.rotateX(Math.PI / 2);
      return g;
    }
    case GEOM_BOX:
      return new THREE.BoxGeometry(2 * sx, 2 * sy, 2 * sz);
    default:
      return null; // unsupported type: skip rendering
  }
}

export class MujocoView {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    // MuJoCo world is Z-up; Three.js is Y-up.
    this.root.rotation.x = -Math.PI / 2;
    scene.add(this.root);
    this.meshes = [];
    this.model = null;
  }

  // Build meshes for a freshly compiled model; disposes the previous set.
  setModel(model) {
    this.dispose();
    this.model = model;
    for (let i = 0; i < model.ngeom; i++) {
      const geometry = buildGeometry(model, i);
      if (!geometry) continue;
      const { color, alpha } = geomColor(model, i);
      if (alpha <= 0) {
        geometry.dispose();
        continue;
      }
      const isFloor = model.geom_type[i] === GEOM_PLANE;
      const material = new THREE.MeshStandardMaterial({
        color,
        roughness: isFloor ? 0.95 : 0.55,
        metalness: 0.05,
        transparent: alpha < 1,
        opacity: alpha,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = !isFloor;
      mesh.receiveShadow = true;
      mesh.userData.geomId = i;
      mesh.userData.bodyId = model.geom_bodyid[i];
      this.root.add(mesh);
      this.meshes.push(mesh);
    }
  }

  // Push world transforms from mjData into the meshes.
  sync(data) {
    for (const mesh of this.meshes) {
      const i = mesh.userData.geomId;
      _pos.set(
        data.geom_xpos[i * 3],
        data.geom_xpos[i * 3 + 1],
        data.geom_xpos[i * 3 + 2]
      );
      // geom_xmat is row-major; its columns are the local axes in world
      const m = data.geom_xmat;
      _mat.set(
        m[i * 9 + 0], m[i * 9 + 3], m[i * 9 + 6], 0,
        m[i * 9 + 1], m[i * 9 + 4], m[i * 9 + 7], 0,
        m[i * 9 + 2], m[i * 9 + 5], m[i * 9 + 8], 0,
        0, 0, 0, 1
      );
      _quat.setFromRotationMatrix(_mat);
      _scale.set(1, 1, 1);
      mesh.position.copy(_pos);
      mesh.quaternion.copy(_quat);
      mesh.scale.copy(_scale);
    }
  }

  dispose() {
    for (const mesh of this.meshes) {
      this.root.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes.length = 0;
    this.model = null;
  }
}

// Convenience: convert a MuJoCo-world point to Three.js camera-space coords.
export function mujocoToThree(v) {
  return new THREE.Vector3(v[0], v[2], -v[1]);
}

export function threeToMujoco(v) {
  return new THREE.Vector3(v.x, -v.z, v.y);
}
