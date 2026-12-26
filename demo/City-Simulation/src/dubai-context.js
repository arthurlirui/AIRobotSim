import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Dubai Downtown city-scale scene builder.
 *
 * Landmarks are the 12 native GLBs placed on their OSM anchors. The surrounding
 * city is rebuilt at runtime from a compact pre-processed context:
 *   context.json  — water polygons, park polygons, tree sampling spots
 *   buildings.bin — oriented building masses (cx,cz,hw,hd,height,rot,kind,seed)
 *   roads.bin     — arterial road ribbons (positions + indices)
 */

const BOX_STRIDE = 8;

function colorFor(kind, seed) {
  const c = new THREE.Color();
  if (kind === 0) c.setHSL(0.57 + seed * 0.05, 0.26 + seed * 0.14, 0.34 + seed * 0.15);
  else if (kind === 2) c.setHSL(0.09 + seed * 0.03, 0.36 + seed * 0.12, 0.42 + seed * 0.13);
  else c.setHSL(0.1 + seed * 0.02, 0.18 + seed * 0.1, 0.38 + seed * 0.16);
  return c;
}

function buildAreaMesh(polygons, y, material, name) {
  const geometries = [];
  for (const poly of polygons) {
    const rings = poly.rings || [poly];
    if (!rings.length || rings[0].length < 3) continue;
    const toV = (p) => new THREE.Vector2(p[0], -p[1]);
    const outer = rings[0].map(toV);
    const holes = rings.slice(1).filter((r) => r.length >= 3).map((r) => r.map(toV));
    const shape = new THREE.Shape(outer);
    shape.holes = holes.map((h) => new THREE.Path(h));
    let geometry;
    try {
      geometry = new THREE.ShapeGeometry(shape, 1);
    } catch {
      continue;
    }
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, y, 0);
    geometries.push(geometry);
  }
  if (!geometries.length) return null;
  const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
  if (merged !== geometries[0]) geometries.forEach((g) => g.dispose());
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  mesh.receiveShadow = true;
  return mesh;
}

export async function buildDubaiScene(loader, base, onProgress) {
  const group = new THREE.Group();
  group.name = 'dubai-city';

  const [context, buildingsBuf, roadsBuf] = await Promise.all([
    fetch(`${base}context.json`).then((r) => {
      if (!r.ok) throw new Error(`context.json: HTTP ${r.status}`);
      return r.json();
    }),
    fetch(`${base}buildings.bin`).then((r) => {
      if (!r.ok) throw new Error(`buildings.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    fetch(`${base}roads.bin`).then((r) => {
      if (!r.ok) throw new Error(`roads.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);

  // ---------- building masses (instanced boxes grouped by style) ----------
  const bView = new DataView(buildingsBuf);
  const count = bView.getUint32(0, true);
  const floats = new Float32Array(buildingsBuf, 4, count * BOX_STRIDE);
  const byKind = [[], [], []];
  for (let i = 0; i < count; i++) {
    const o = i * BOX_STRIDE;
    const kind = Math.max(0, Math.min(2, Math.round(floats[o + 6])));
    byKind[kind].push(o);
  }
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const styles = [
    { roughness: 0.26, metalness: 0.58, envMapIntensity: 0.9 },
    { roughness: 0.82, metalness: 0.06, envMapIntensity: 0.45 },
    { roughness: 0.9, metalness: 0.02, envMapIntensity: 0.35 },
  ];
  const dummy = new THREE.Object3D();
  let totalBoxes = 0;
  for (let kind = 0; kind < 3; kind++) {
    const list = byKind[kind];
    if (!list.length) continue;
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, ...styles[kind] });
    const mesh = new THREE.InstancedMesh(boxGeometry, material, list.length);
    mesh.name = `dubai-buildings-${kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    for (let j = 0; j < list.length; j++) {
      const o = list[j];
      dummy.position.set(floats[o], 0, floats[o + 1]);
      dummy.rotation.set(0, floats[o + 5], 0);
      dummy.scale.set(floats[o + 2] * 2, floats[o + 4], floats[o + 3] * 2);
      dummy.updateMatrix();
      mesh.setMatrixAt(j, dummy.matrix);
      mesh.setColorAt(j, colorFor(kind, floats[o + 7]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    totalBoxes += list.length;
  }

  // ---------- roads ----------
  const rView = new DataView(roadsBuf);
  const vCount = rView.getUint32(0, true);
  const iCount = rView.getUint32(4, true);
  const verts = new Float32Array(roadsBuf, 8, vCount * 3);
  const indexOffset = 8 + vCount * 3 * 4;
  const indices = new Uint32Array(roadsBuf.slice(indexOffset, indexOffset + iCount * 4));
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  roadGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
  roadGeometry.computeVertexNormals();
  const roadMesh = new THREE.Mesh(
    roadGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x30373d, roughness: 0.94, metalness: 0.05,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    })
  );
  roadMesh.name = 'dubai-roads';
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // ---------- water ----------
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x286a7d, roughness: 0.12, metalness: 0.34,
    transparent: true, opacity: 0.8, envMapIntensity: 1.05, side: THREE.DoubleSide,
    clearcoat: 0.6, clearcoatRoughness: 0.18, depthWrite: false,
  });
  const waterMesh = buildAreaMesh(context.water || [], 0.07, waterMat, 'dubai-water');
  if (waterMesh) {
    waterMesh.renderOrder = 2;
    waterMesh.castShadow = false;
    group.add(waterMesh);
  }

  // ---------- parks ----------
  const parkMat = new THREE.MeshStandardMaterial({ color: 0x5d7447, roughness: 0.98, metalness: 0 });
  const parkMesh = buildAreaMesh(context.parks || [], 0.04, parkMat, 'dubai-parks');
  if (parkMesh) group.add(parkMesh);

  // ---------- native landmark GLBs ----------
  const landmarks = (context.landmarks || []).filter((l) => l.model);
  let done = 0;
  const loaded = await Promise.all(
    landmarks.map(async (record) => {
      const url = `${base}${record.model.replace(/^models\//, '')}`;
      try {
        const gltf = await loader.loadAsync(url);
        const root = gltf.scene;
        root.position.set(...record.position);
        root.rotation.y = record.rotationY || 0;
        root.scale.multiplyScalar(record.scale || 1);
        root.name = `landmark-${record.id}`;
        root.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
        });
        return root;
      } catch (error) {
        console.warn(`[CitySim] Dubai landmark failed: ${record.id}`, error);
        return null;
      } finally {
        done++;
        onProgress?.(done / landmarks.length);
      }
    })
  );
  let landmarkCount = 0;
  for (const root of loaded) {
    if (!root) continue;
    group.add(root);
    landmarkCount++;
  }

  return {
    group,
    context,
    stats: { buildings: totalBoxes, roads: Math.round(iCount / 3), landmarks: landmarkCount },
  };
}
