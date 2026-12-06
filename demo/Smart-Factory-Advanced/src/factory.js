// Static plant geometry — central process tower, tank ring, pipe runs,
// control building and warehouse, extended from the Smart-Factory reference.
import * as THREE from 'three';

const tankGeo = new THREE.CylinderGeometry(0.45, 0.55, 1.8, 16, 1, false);
const tankTopGeo = new THREE.SphereGeometry(0.45, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);

const tankMat = new THREE.MeshStandardMaterial({ color: 0x8fb8d8, metalness: 0.55, roughness: 0.35 });
const tankTopMat = new THREE.MeshStandardMaterial({ color: 0xb7d7f0, metalness: 0.4, roughness: 0.4 });
const pipeMat = new THREE.MeshStandardMaterial({ color: 0x5d7a99, metalness: 0.65, roughness: 0.4 });
const buildingMat = new THREE.MeshStandardMaterial({ color: 0x3d4f6a, metalness: 0.35, roughness: 0.7 });
const accentMat = new THREE.MeshStandardMaterial({
  color: 0x38bdf8, metalness: 0.5, roughness: 0.3, emissive: 0x0ea5e9, emissiveIntensity: 0.35,
});
const glowMat = new THREE.MeshStandardMaterial({
  color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.2, metalness: 0.2, roughness: 0.25,
});

function mesh(geometry, material, position, castShadow = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(...position);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

export function createStaticPlant(scene) {
  const plant = new THREE.Group();
  scene.add(plant);

  // Central process tower
  const tower = mesh(new THREE.CylinderGeometry(1.6, 2.0, 8, 24), buildingMat, [0, 4, 0]);
  plant.add(tower);
  const towerCap = mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.35, 24), accentMat, [0, 8.15, 0]);
  plant.add(towerCap);
  const beacon = mesh(new THREE.SphereGeometry(0.28, 16, 12), glowMat, [0, 8.7, 0], false);
  plant.add(beacon);

  // Main tank ring
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const tank = mesh(tankGeo, tankMat, [Math.cos(a) * 9, 2.15, Math.sin(a) * 9]);
    tank.scale.set(1.4, 2.4, 1.4);
    plant.add(tank);

    const top = mesh(tankTopGeo, tankTopMat, [Math.cos(a) * 9, 4.3, Math.sin(a) * 9], false);
    top.scale.set(1.4, 1.1, 1.4);
    plant.add(top);
  }

  // Pipe ring + feeder pipes running east to the production cells
  const pipeRing = mesh(new THREE.TorusGeometry(9, 0.12, 10, 80), pipeMat, [0, 1.4, 0]);
  pipeRing.rotation.x = Math.PI / 2;
  plant.add(pipeRing);

  for (const x of [12, 19]) {
    const run = mesh(new THREE.CylinderGeometry(0.14, 0.14, x - 8.6, 10), pipeMat, [(x + 8.6) / 2, 1.4, 0.5]);
    run.rotation.z = Math.PI / 2;
    plant.add(run);
  }

  // Control building with glass front and antenna
  const office = mesh(new THREE.BoxGeometry(7, 2.4, 4.5), buildingMat, [-14, 1.2, -12]);
  plant.add(office);

  const officeGlass = mesh(
    new THREE.BoxGeometry(6.4, 1.1, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x7dd3fc, metalness: 0.85, roughness: 0.15, transparent: true, opacity: 0.75 }),
    [-14, 1.5, -9.72],
    false,
  );
  plant.add(officeGlass);

  const antenna = mesh(new THREE.CylinderGeometry(0.04, 0.06, 6, 8), accentMat, [-14, 5.5, -12]);
  plant.add(antenna);
  const tip = mesh(new THREE.SphereGeometry(0.15, 12, 10), glowMat, [-14, 8.6, -12], false);
  plant.add(tip);

  // Warehouse on the west side with two illuminated dock doors
  const warehouse = mesh(new THREE.BoxGeometry(9, 6.5, 16), buildingMat, [-25, 3.25, 0]);
  plant.add(warehouse);

  const roofAccent = mesh(new THREE.BoxGeometry(9.4, 0.3, 16.4), accentMat, [-25, 6.75, 0]);
  plant.add(roofAccent);

  const dockMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9, emissive: 0x0ea5e9, emissiveIntensity: 0.55, metalness: 0.4, roughness: 0.3,
  });
  for (const z of [3, -3]) {
    const door = mesh(new THREE.BoxGeometry(0.15, 3.4, 3.6), dockMat, [-20.45, 1.7, z], false);
    plant.add(door);
  }

  // Sign
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256;
  signCanvas.height = 64;
  const ctx = signCanvas.getContext('2d');
  ctx.fillStyle = '#0d1524';
  ctx.fillRect(0, 0, 256, 64);
  ctx.font = '600 26px monospace';
  ctx.fillStyle = '#43c8d8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SMART FACTORY', 128, 32);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 1.35),
    new THREE.MeshBasicMaterial({ map: signTexture, transparent: true }),
  );
  sign.position.set(-20.3, 5.4, -8.6);
  sign.rotation.y = Math.PI / 2;
  plant.add(sign);

  return { plant, beacon, tip };
}

/**
 * Work-cell furniture shared by both production lines: a raised platform,
 * safety railing posts and the output stand where finished crates wait for AGVs.
 */
export function createCellFurniture(scene, { base, standPos, conveyor, name }) {
  const group = new THREE.Group();
  group.name = name;
  scene.add(group);

  // Yellow/black platform under the arm base
  const platform = mesh(new THREE.CylinderGeometry(1.7, 1.8, 0.16, 40), new THREE.MeshStandardMaterial({
    color: 0x1c2836, metalness: 0.5, roughness: 0.55,
  }), [base.x, 0.08, base.z]);
  group.add(platform);

  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    const stripe = mesh(new THREE.BoxGeometry(0.34, 0.03, 0.14), new THREE.MeshStandardMaterial({
      color: i % 2 ? 0xfbbf24 : 0x111820, roughness: 0.6,
    }), [base.x + Math.cos(a) * 1.62, 0.17, base.z + Math.sin(a) * 1.62], false);
    group.add(stripe);
  }

  // Output stand (crate pickup point for the AGV)
  const stand = mesh(new THREE.BoxGeometry(1.1, 0.55, 1.1), new THREE.MeshStandardMaterial({
    color: 0x24303e, metalness: 0.6, roughness: 0.4,
  }), [standPos.x, 0.28, standPos.z]);
  group.add(stand);

  const standTrim = mesh(new THREE.BoxGeometry(1.16, 0.06, 1.16), accentMat, [standPos.x, 0.58, standPos.z], false);
  group.add(standTrim);

  // Conveyor legs are part of the production module; nothing extra here.
  return { group, stand };
}
