// Surrounding storage tank field — the InstancedMesh vs individual-mesh
// rendering comparison carried over from the Smart-Factory reference, so the
// FPS / draw-call / triangle counters have something meaningful to compare.
import * as THREE from 'three';

const tankGeo = new THREE.CylinderGeometry(0.45, 0.55, 1.8, 16, 1, false);
const tankTopGeo = new THREE.SphereGeometry(0.45, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const tankMat = new THREE.MeshStandardMaterial({ color: 0x8fb8d8, metalness: 0.55, roughness: 0.35 });
const tankTopMat = new THREE.MeshStandardMaterial({ color: 0xb7d7f0, metalness: 0.4, roughness: 0.4 });

export function createTankField(count, mode = 'instanced') {
  const group = new THREE.Group();
  group.name = mode === 'instanced' ? 'tank-field-instanced' : 'tank-field-meshes';

  const positions = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / Math.max(count - 1, 1)) * 2;
    const radiusAtY = Math.sqrt(1 - y * y);
    const theta = golden * i;
    const r = 38 + radiusAtY * 16 + (i % 5) * 0.35;
    const s = 0.55 + ((i * 37) % 100) / 220;
    positions.push({ x: Math.cos(theta) * r, y: s * 0.9, z: Math.sin(theta) * r, s, phase: i * 0.17 });
  }

  if (mode === 'instanced') {
    const body = new THREE.InstancedMesh(tankGeo, tankMat, count);
    const tops = new THREE.InstancedMesh(tankTopGeo, tankTopMat, count);
    body.castShadow = true;
    body.receiveShadow = true;
    tops.castShadow = true;

    const dummy = new THREE.Object3D();
    positions.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(p.s, p.s * 1.35, p.s);
      dummy.rotation.y = p.phase;
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, p.y + p.s * 1.2, p.z);
      dummy.scale.set(p.s, p.s * 0.85, p.s);
      dummy.updateMatrix();
      tops.setMatrixAt(i, dummy.matrix);
    });
    body.instanceMatrix.needsUpdate = true;
    tops.instanceMatrix.needsUpdate = true;
    group.add(body, tops);
    return { group, positions };
  }

  positions.forEach((p) => {
    const tank = new THREE.Mesh(tankGeo, tankMat);
    tank.scale.set(p.s, p.s * 1.35, p.s);
    tank.position.set(p.x, p.y, p.z);
    tank.rotation.y = p.phase;
    tank.castShadow = true;
    tank.receiveShadow = true;
    group.add(tank);

    const top = new THREE.Mesh(tankTopGeo, tankTopMat);
    top.scale.set(p.s, p.s * 0.85, p.s);
    top.position.set(p.x, p.y + p.s * 1.2, p.z);
    group.add(top);
  });

  return { group, positions };
}
