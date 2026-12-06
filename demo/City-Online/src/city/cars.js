// Ambient traffic — cars that follow the reconstructed road network. Cars
// keep the city alive ("close to real") and double as a visual sanity check
// that the traced road graph is connected and drivable.

import * as THREE from 'three';
import { rng, rngRange, seedRandom } from '../random.js';

export function buildRoadGraph(roads) {
  // snap endpoints within tolerance to shared nodes
  const nodes = [];
  const snapTol2 = 6 * 6; // m²

  function nodeIndex(x, z) {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const dx = n.x - x;
      const dz = n.z - z;
      if (dx * dx + dz * dz < snapTol2) return i;
    }
    nodes.push({ x, z, edges: [] });
    return nodes.length - 1;
  }

  const edges = [];
  for (const road of roads) {
    const a = nodeIndex(road.polyline[0][0], road.polyline[0][1]);
    const b = nodeIndex(
      road.polyline[road.polyline.length - 1][0],
      road.polyline[road.polyline.length - 1][1]
    );
    const cum = [0];
    let len = 0;
    for (let i = 1; i < road.polyline.length; i++) {
      len += Math.hypot(
        road.polyline[i][0] - road.polyline[i - 1][0],
        road.polyline[i][1] - road.polyline[i - 1][1]
      );
      cum.push(len);
    }
    const edge = { a, b, polyline: road.polyline, cum, len, speedFactor: road.class === 'highway' ? 2 : 1 };
    nodes[a].edges.push(edges.length);
    nodes[b].edges.push(edges.length);
    edges.push(edge);
  }

  return { nodes, edges };
}

export function createCars(scene, roadGraph, { maxCars = 70 } = {}) {
  seedRandom(0xca2f);

  const old = scene.getObjectByName('cars');
  if (old) {
    scene.remove(old);
    old.traverse((o) => o.isInstancedMesh && o.dispose());
  }
  const group = new THREE.Group();
  group.name = 'cars';
  scene.add(group);

  const usable = roadGraph.edges.filter((e) => e.len > 8);
  const count = Math.min(maxCars, Math.max(0, Math.floor(usable.length * 0.9)));
  if (!count) return { update: () => {}, count: 0 };

  const geo = new THREE.BoxGeometry(1.9, 1.3, 4.4);
  geo.translate(0, 0.75, 0);
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.castShadow = true;
  group.add(mesh);

  const cars = [];
  const color = new THREE.Color();
  const palette = ['#c8c9cc', '#2b2f36', '#a33b3b', '#3b5aa3', '#d6d2c4', '#5a6b4f', '#b8862f'];
  for (let i = 0; i < count; i++) {
    const edge = usable[Math.floor(rng() * usable.length)];
    cars.push({
      edge,
      t: rng() * edge.len,
      dir: rng() > 0.5 ? 1 : -1,
      speed: rngRange(7, 13) * edge.speedFactor,
    });
    color.set(palette[Math.floor(rng() * palette.length)]);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  function edgePointAt(edge, t, dir) {
    const cum = edge.cum;
    let target = dir === 1 ? t : edge.len - t;
    target = Math.max(0, Math.min(edge.len, target));
    let i = 1;
    while (i < cum.length - 1 && cum[i] < target) i++;
    const f = cum[i] - cum[i - 1] > 0 ? (target - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0;
    const a = edge.polyline[i - 1];
    const b = edge.polyline[i];
    const x = a[0] + (b[0] - a[0]) * f;
    const z = a[1] + (b[1] - a[1]) * f;
    const angle = Math.atan2(b[0] - a[0], b[1] - a[1]);
    return { x, z, angle };
  }

  function pickNext(car, nodeIndex) {
    const node = roadGraph.nodes[nodeIndex];
    if (!node || !node.edges.length) return;
    const candidates = node.edges.filter((e) => e !== car.edge);
    const edgeIdx = candidates.length
      ? candidates[Math.floor(rng() * candidates.length)]
      : node.edges[0];
    car.edge = roadGraph.edges[edgeIdx];
    car.t = 0;
    // direction: leaving this node?
    car.dir = car.edge.a === nodeIndex ? 1 : -1;
  }

  function update(dt) {
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      car.t += car.speed * dt;
      if (car.t >= car.edge.len) {
        const nodeIdx = car.dir === 1 ? car.edge.b : car.edge.a;
        pickNext(car, nodeIdx);
      }
      const { x, z, angle } = edgePointAt(car.edge, car.t, car.dir);
      q.setFromAxisAngle(up, angle);
      m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1, 1, 1));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  return { update, count: cars.length, group };
}
