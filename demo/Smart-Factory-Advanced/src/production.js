// Production line furniture: the upstream machine station and the conveyor
// that feeds crates down to the robot cell pick point.
import * as THREE from 'three';

const BELT_MAT = new THREE.MeshStandardMaterial({ color: 0x2a3648, metalness: 0.55, roughness: 0.45 });
const FRAME_MAT = new THREE.MeshStandardMaterial({ color: 0x5d7a99, metalness: 0.65, roughness: 0.4 });
const MACHINE_MAT = new THREE.MeshStandardMaterial({ color: 0x32435c, metalness: 0.45, roughness: 0.55 });
const WINDOW_MAT = new THREE.MeshStandardMaterial({
  color: 0x7dd3fc, emissive: 0x0ea5e9, emissiveIntensity: 0.5, metalness: 0.6, roughness: 0.2,
});

const STATUS_COLORS = { running: 0x34d399, idle: 0xfbbf24, fault: 0xf87171 };

function mesh(geometry, material, position, castShadow = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(...position);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

export function createConveyor(scene, { x, zStart, zEnd, name }) {
  const group = new THREE.Group();
  group.name = name;
  scene.add(group);

  const length = Math.abs(zEnd - zStart);
  const centerY = (zStart + zEnd) / 2;
  const height = 0.82;

  const belt = mesh(new THREE.BoxGeometry(1.15, 0.14, length), BELT_MAT, [x, height, centerY]);
  group.add(belt);

  // Side rails
  for (const dx of [-0.62, 0.62]) {
    group.add(mesh(new THREE.BoxGeometry(0.1, 0.22, length), FRAME_MAT, [x + dx, height + 0.04, centerY]));
  }

  // Legs
  const legCount = Math.max(2, Math.round(length / 3));
  for (let i = 0; i <= legCount; i += 1) {
    const z = zStart + ((zEnd - zStart) * i) / legCount;
    for (const dx of [-0.5, 0.5]) {
      group.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, height - 0.07, 8), FRAME_MAT, [x + dx, (height - 0.07) / 2, z]));
    }
  }

  // Moving belt stripes — their z offset cycles to imply belt motion.
  const stripes = [];
  const stripeCount = Math.floor(length / 1.1);
  for (let i = 0; i < stripeCount; i += 1) {
    const stripe = mesh(
      new THREE.BoxGeometry(1.0, 0.02, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x43c8d8, emissive: 0x43c8d8, emissiveIntensity: 0.4 }),
      [x, height + 0.08, zStart],
      false,
    );
    stripe.userData.offset = (i / stripeCount) * length;
    group.add(stripe);
    stripes.push(stripe);
  }

  // End stop at the pick point
  group.add(mesh(new THREE.BoxGeometry(1.1, 0.3, 0.08), FRAME_MAT, [x, height + 0.15, zEnd + (zStart < zEnd ? 0.55 : -0.55)]));

  return {
    group,
    stripes,
    length,
    update(dt, running) {
      if (!running) return;
      for (const stripe of stripes) {
        stripe.userData.offset = (stripe.userData.offset + dt * 1.4) % length;
        stripe.position.z = zStart + stripe.userData.offset;
      }
    },
  };
}

/**
 * Upstream machine station that "manufactures" the crates. Carries a
 * three-lamp status tower (running / idle / fault) driven by the owning cell.
 */
export function createMachine(scene, { x, z, name, rotationY = 0 }) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, 0, z);
  group.rotation.y = rotationY;
  scene.add(group);

  group.add(mesh(new THREE.BoxGeometry(2.6, 2.1, 2.0), MACHINE_MAT, [0, 1.05, 0]));
  group.add(mesh(new THREE.BoxGeometry(2.7, 0.18, 2.1), FRAME_MAT, [0, 2.2, 0]));
  group.add(mesh(new THREE.BoxGeometry(1.5, 0.7, 0.06), WINDOW_MAT, [0, 1.25, 1.02], false));

  // Status tower
  const tower = new THREE.Group();
  tower.position.set(1.05, 2.6, 0.55);
  group.add(tower);
  tower.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8), FRAME_MAT, [0, -0.35, 0]));

  const lamps = {};
  const lampDefs = [['fault', 0.34], ['idle', 0.16], ['running', -0.02]];
  for (const [state, y] of lampDefs) {
    const lamp = mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.16, 14),
      new THREE.MeshStandardMaterial({
        color: STATUS_COLORS[state], emissive: STATUS_COLORS[state], emissiveIntensity: 0.15, roughness: 0.35,
      }),
      [0, y, 0],
      false,
    );
    tower.add(lamp);
    lamps[state] = lamp;
  }

  function setStatus(state) {
    for (const [key, lamp] of Object.entries(lamps)) {
      const on = key === state;
      lamp.material.emissiveIntensity = on ? 1.4 : 0.12;
    }
  }

  setStatus('running');
  return { group, setStatus, lamps };
}
