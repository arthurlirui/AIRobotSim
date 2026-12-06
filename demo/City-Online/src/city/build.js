// City mesh assembly — CityModel → THREE.Group.
//
//   ground    grass plane sized to the model extent
//   waters    flat translucent polygons
//   roads     mitered ribbons with lane textures (+ sidewalks on wide roads)
//   buildings ExtrudeGeometry footprints, facade textures per zone,
//             gable roofs for houses, emissive windows at night
//   trees     two InstancedMeshes (broadleaf / conifer canopies) + trunks
//   blocks    subtle outline lines for the zone tool
//
// buildCity returns handles to rebuild individual pieces after edits.

import * as THREE from 'three';
import { FACADES, ROAD_TEXTURES, grassTexture, sidewalkTexture, waterTexture } from '../textures.js';
import { rng, rngRange, seedRandom } from '../random.js';

const ROOF_COLORS = {
  house: ['#8f6f55', '#9a7a5c', '#7d6a58'],
  residential: ['#7e848c', '#8d939b', '#6f757d'],
  commercial: ['#5f6a78', '#6d7887', '#525d6b'],
};

export function buildCity(model, { themeGround = '#8ba86b' } = {}) {
  const group = new THREE.Group();
  group.name = 'city';

  const city = { group, model, handles: {} };

  // ------------------------------------------------------------ materials
  const grass = grassTexture({ base: themeGround });
  const groundMat = new THREE.MeshLambertMaterial({ map: grass, color: '#ffffff' });
  const waterMat = new THREE.MeshLambertMaterial({
    map: waterTexture(),
    transparent: true,
    opacity: 0.9,
  });
  const sidewalkMat = new THREE.MeshLambertMaterial({ map: sidewalkTexture() });

  const roadMats = {
    street: new THREE.MeshLambertMaterial({ map: ROAD_TEXTURES.street }),
    avenue: new THREE.MeshLambertMaterial({ map: ROAD_TEXTURES.avenue }),
    highway: new THREE.MeshLambertMaterial({ map: ROAD_TEXTURES.highway }),
  };

  const wallMats = {};
  for (const [zone, tex] of Object.entries(FACADES)) {
    tex.map.repeat.set(1 / 3, 1 / 3); // 3 m ≈ one floor per tile
    tex.emissiveMap.repeat.set(1 / 3, 1 / 3);
    wallMats[zone] = new THREE.MeshLambertMaterial({
      map: tex.map,
      emissiveMap: tex.emissiveMap,
      emissive: new THREE.Color('#ffdf9e'),
      emissiveIntensity: 0,
    });
  }

  city.setNight = (on) => {
    for (const mat of Object.values(wallMats)) mat.emissiveIntensity = on ? 1.15 : 0;
  };

  // ------------------------------------------------------------ ground
  function rebuildGround() {
    const old = group.getObjectByName('ground');
    if (old) {
      group.remove(old);
      old.geometry.dispose();
    }
    const [w, d] = model.extentM;
    const geo = new THREE.PlaneGeometry(w * 1.6, d * 1.6, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, groundMat);
    mesh.name = 'ground';
    mesh.receiveShadow = true;
    mesh.userData.kind = 'ground';
    group.add(mesh);
  }
  rebuildGround();

  // ------------------------------------------------------------ waters
  function rebuildWaters() {
    const old = group.getObjectByName('waters');
    if (old) {
      group.remove(old);
      old.traverse((o) => o.geometry && o.geometry.dispose());
    }
    const waters = new THREE.Group();
    waters.name = 'waters';
    for (const poly of model.waters) {
      let pts = poly.map(([x, z]) => [x, -z]);
      if (signedArea2D(pts) < 0) pts = pts.slice().reverse();
      const shape = new THREE.Shape(pts.map(([x, s]) => new THREE.Vector2(x, s)));
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, waterMat);
      mesh.position.y = 0.06;
      waters.add(mesh);
    }
    group.add(waters);
  }
  rebuildWaters();

  // ------------------------------------------------------------ roads
  function rebuildRoads() {
    const old = group.getObjectByName('roads');
    if (old) {
      group.remove(old);
      old.traverse((o) => o.geometry && o.geometry.dispose());
    }
    const roads = new THREE.Group();
    roads.name = 'roads';

    for (const road of model.roads) {
      const ribbon = roadRibbon(road.polyline, road.widthM, { uvScale: 1 / 12 });
      const mesh = new THREE.Mesh(ribbon, roadMats[road.class] || roadMats.street);
      mesh.position.y = 0.09;
      mesh.receiveShadow = true;
      mesh.userData = { kind: 'road', id: road.id };
      roads.add(mesh);

      if (road.class !== 'street') {
        const walkL = roadRibbon(road.polyline, road.widthM + 5, {
          inner: road.widthM,
          side: 'both',
        });
        const walk = new THREE.Mesh(walkL, sidewalkMat);
        walk.position.y = 0.05;
        walk.receiveShadow = true;
        roads.add(walk);
      }
    }
    group.add(roads);
  }
  rebuildRoads();

  // ------------------------------------------------------------ buildings
  const buildingsGroup = new THREE.Group();
  buildingsGroup.name = 'buildings';
  group.add(buildingsGroup);
  const buildingMeshes = new Map();

  function buildingMesh(b) {
    seedRandom(hashId(b.id));
    const shape = new THREE.Shape();
    let pts = b.footprint;
    // shape space is (x, -z) — a reflection flips winding, so normalize to
    // CCW for correct outward-facing side normals after the extrude
    if (signedArea2D(pts.map(([x, z]) => [x, -z])) < 0) pts = [...pts].reverse();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();

    const depth = Math.max(2, b.heightM);
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);

    const zone = b.zone || 'residential';
    const palette = ROOF_COLORS[zone] || ROOF_COLORS.residential;
    const roofMat = new THREE.MeshLambertMaterial({
      color: palette[Math.floor(rng() * palette.length)],
    });
    const mesh = new THREE.Mesh(geo, [roofMat, wallMats[zone] || wallMats.residential]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { kind: 'building', id: b.id };

    // gable roof for houses
    if (zone === 'house') {
      const roof = gableRoof(pts, depth);
      if (roof) {
        roof.castShadow = true;
        mesh.add(roof);
      }
    }
    return mesh;
  }

  function rebuildAllBuildings() {
    for (const child of buildingsGroup.children) child.geometry?.dispose();
    buildingsGroup.clear();
    buildingMeshes.clear();
    for (const b of model.buildings) {
      const mesh = buildingMesh(b);
      buildingMeshes.set(b.id, mesh);
      buildingsGroup.add(mesh);
    }
  }
  rebuildAllBuildings();

  function rebuildBuilding(id) {
    const b = model.buildings.find((x) => x.id === id);
    const old = buildingMeshes.get(id);
    if (old) {
      buildingsGroup.remove(old);
      old.geometry.dispose();
      buildingMeshes.delete(id);
    }
    if (b) {
      const mesh = buildingMesh(b);
      buildingMeshes.set(id, mesh);
      buildingsGroup.add(mesh);
    }
  }

  // ------------------------------------------------------------ trees
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const broadGeo = new THREE.IcosahedronGeometry(1, 1);
  const conifGeo = new THREE.ConeGeometry(0.9, 2.2, 7);
  const trunkMat = new THREE.MeshLambertMaterial({ color: '#6b4f36' });
  const leafMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });

  function rebuildTrees() {
    const old = group.getObjectByName('trees');
    if (old) {
      group.remove(old);
      old.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
      });
    }
    const trees = new THREE.Group();
    trees.name = 'trees';

    const broad = model.trees.filter((t) => t.type !== 'conifer');
    const conif = model.trees.filter((t) => t.type === 'conifer');

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, model.trees.length);
    trunks.castShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();

    let ti = 0;
    for (const t of model.trees) {
      pos.set(t.x, 0, t.z);
      scl.set(1, Math.max(1.5, t.heightM - t.crownM), 1);
      m.compose(pos, q, scl);
      trunks.setMatrixAt(ti++, m);
    }
    trees.add(trunks);

    const mkCanopy = (list, geo) => {
      if (!list.length) return null;
      const mesh = new THREE.InstancedMesh(geo, leafMat, list.length);
      mesh.castShadow = true;
      const color = new THREE.Color();
      list.forEach((t, i) => {
        pos.set(t.x, Math.max(1.5, t.heightM - t.crownM), t.z);
        scl.set(t.crownM, t.crownM * (t.type === 'conifer' ? 1 : 0.9), t.crownM);
        m.compose(pos, q, scl);
        mesh.setMatrixAt(i, m);
        color.setHSL(0.29 + rngRange(-0.04, 0.05), rngRange(0.42, 0.6), rngRange(0.28, 0.42));
        mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      return mesh;
    };

    const bMesh = mkCanopy(broad, broadGeo);
    const cMesh = mkCanopy(conif, conifGeo);
    if (bMesh) trees.add(bMesh);
    if (cMesh) trees.add(cMesh);
    group.add(trees);
  }
  rebuildTrees();

  // ------------------------------------------------------------ blocks
  function rebuildBlocks() {
    const old = group.getObjectByName('blocks');
    if (old) {
      group.remove(old);
      old.geometry.dispose();
    }
    const pts = [];
    const colors = { urban: '#7dd3fc', park: '#4ade80', water: '#60a5fa', residential: '#fbbf24', commercial: '#f472b6', industrial: '#a78bfa' };
    for (const blk of model.blocks) {
      const c = new THREE.Color(colors[blk.kind] || colors.urban);
      const poly = blk.polygon;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        pts.push(a[0], 0.12, a[1], b[0], 0.12, b[1]);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({ color: '#9fd8ff', transparent: true, opacity: 0.35 });
    const lines = new THREE.LineSegments(geo, mat);
    lines.name = 'blocks';
    group.add(lines);
  }
  rebuildBlocks();

  city.handles = {
    rebuildGround,
    rebuildWaters,
    rebuildRoads,
    rebuildAllBuildings,
    rebuildBuilding,
    rebuildTrees,
    rebuildBlocks,
    buildingMeshes,
    wallMats,
  };
  return city;
}

// ---------------------------------------------------------------- geometry

function signedArea2D(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  }
  return a / 2;
}

// Ribbon along a polyline. With { inner, side } it becomes a flat ring band
// (sidewalk) around a road of width `inner`.
function roadRibbon(polyline, widthM, { uvScale = 1 / 12, inner = null } = {}) {
  const half = widthM / 2;
  // With `inner` the ribbon becomes a road + sidewalk ring; without it the
  // inner ring collapses to the centre line (plain asphalt ribbon).
  const innerHalf = inner ? inner / 2 : 0;
  const n = polyline.length;
  const positions = [];
  const uvs = [];
  const indices = [];
  let arc = 0;

  for (let i = 0; i < n; i++) {
    const p = polyline[i];
    const prev = polyline[Math.max(0, i - 1)];
    const next = polyline[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;
    if (i > 0) arc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);

    // four vertices per ring: outer ±n (asphalt edge), inner ±n (asphalt
    // centre / sidewalk inner edge)
    positions.push(
      p[0] + nx * half, 0, p[1] + nz * half,
      p[0] - nx * half, 0, p[1] - nz * half,
      p[0] + nx * innerHalf, 0, p[1] + nz * innerHalf,
      p[0] - nx * innerHalf, 0, p[1] - nz * innerHalf
    );
    const v = arc * uvScale;
    uvs.push(0, v, 1, v, 0, v, 1, v);

    if (i > 0) {
      const base = (i - 1) * 4;
      if (inner !== null && innerHalf < half) {
        // sidewalk mode: only the two side bands (outer edge ↔ road edge) —
        // a full-width strip here would coplanar z-fight with them
        indices.push(base + 2, base, base + 6, base + 2, base + 4, base + 6);
        indices.push(base + 1, base + 3, base + 5, base + 3, base + 7, base + 5);
      } else {
        // plain asphalt strip between outer edges
        indices.push(base, base + 4, base + 1, base + 1, base + 4, base + 5);
        indices.push(base + 2, base + 6, base + 3, base + 3, base + 6, base + 7);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Gable roof over a (roughly rectangular) footprint. Ridge along the longest
// axis of the oriented bounding box.
function gableRoof(pts, wallHeight) {
  if (pts.length < 4) return null;
  // longest edge direction = ridge axis
  let best = 0;
  let bi = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d > best) {
      best = d;
      bi = i;
    }
  }
  const a = pts[bi];
  const b = pts[(bi + 1) % pts.length];
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;

  const ux = (b[0] - a[0]) / best;
  const uz = (b[1] - a[1]) / best;
  const vx = -uz;
  const vz = ux;

  let vmin = Infinity;
  let vmax = -Infinity;
  for (const p of pts) {
    const v = (p[0] - cx) * vx + (p[1] - cz) * vz;
    vmin = Math.min(vmin, v);
    vmax = Math.max(vmax, v);
  }
  const span = Math.max(vmax - vmin, 0.1);
  const ridgeH = Math.min(3.2, span * 0.28);

  const y = wallHeight;
  const vMid = (vmin + vmax) / 2;
  const over = 0.35;

  // gable ends at both ridge extremes
  const uMin = (a[0] - cx) * ux + (a[1] - cz) * uz;
  const uMax = (b[0] - cx) * ux + (b[1] - cz) * uz;

  const p = (u, v, h) => new THREE.Vector3(cx + ux * u + vx * v, y + h, cz + uz * u + vz * v);

  const verts = [
    p(uMin, vmin, 0), p(uMax, vmin, 0),
    p(uMax, vMid, ridgeH),
    p(uMin, vMid, ridgeH),
    p(uMin, vmax, 0), p(uMax, vmax, 0),
  ];

  const indicesArr = [
    0, 1, 2, 0, 2, 3, // slope A
    5, 4, 3, 5, 3, 2, // slope B
    0, 3, 4, // gable end 1
    1, 5, 2, // gable end 2
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts.flatMap((v) => [v.x, v.y, v.z]), 3));
  geo.setIndex(indicesArr);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color: '#7a4f3a', side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
}

function hashId(id) {
  let h = 2166136261;
  const s = String(id);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
