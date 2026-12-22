// Editor — tool state machine over the 3D viewport.
//
//   select  click to pick buildings / roads / trees / blocks; drag buildings
//           to move them (snap 1 m); inspector edits properties
//   build   click to place a building from the build brush
//   road    click points → double-click / Enter to finish a road
//   tree    hold and paint trees at the brush spacing
//   erase   click to delete buildings / roads / trees
//   zone    click a block to re-zone it (chips set the target zone)
//
// Every mutation goes through the history stack as a command so undo/redo
// covers all tools uniformly.

import * as THREE from 'three';
import { pointInPolygon, polygonArea, simplify as simplifyPolyline } from '../vision/contours.js';
import { rng, rngRange, seedRandom } from '../random.js';

const BRUSH_FOOTPRINTS = {
  house: { w: 9, d: 12, zone: 'house' },
  midrise: { w: 16, d: 22, zone: 'residential' },
  tower: { w: 20, d: 20, zone: 'commercial' },
};

const ROAD_CLASS_WIDTH = { street: 8, avenue: 14, highway: 24 };

const HINTS = {
  select: 'SELECT — click a building to inspect and edit it; drag to move',
  build: 'BUILD — click the ground to place a building (brush on the right)',
  road: 'ROAD — click to add points · double-click or Enter to finish · Esc cancels',
  tree: 'TREE — hold and paint to plant trees at the brush spacing',
  erase: 'ERASE — click a building, road or tree to delete it',
  zone: 'ZONE — click inside a block to apply the selected zone',
};

export function createEditor(ctx) {
  // `model` / `ops` / `city` are rebound whenever a new city is reconstructed
  // or imported — see replaceModel() below.
  let { model, ops, city } = ctx;
  const { runtime, history, ui } = ctx;
  const { renderer, scene, camera } = runtime;

  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pointer = new THREE.Vector2();
  const dom = renderer.domElement;

  let tool = 'select';
  let selection = null; // { type: 'building'|'road'|'tree'|'block', id }
  let selectionHelper = null;

  // brush state (kept in sync by main.js)
  const brush = {
    type: 'midrise',
    height: 24,
    roadClass: 'avenue',
    treeSpacing: 12,
    zone: 'residential',
  };

  // ------------------------------------------------------------ helpers
  function setPointer(event) {
    const rect = dom.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
  }

  function groundPoint(event) {
    setPointer(event);
    const target = new THREE.Vector3();
    return raycaster.ray.intersectPlane(groundPlane, target) ? target : null;
  }

  function pickObject(event) {
    setPointer(event);
    const targets = [];
    const buildings = scene.getObjectByName('buildings');
    const roads = scene.getObjectByName('roads');
    const trees = scene.getObjectByName('trees');
    if (buildings) targets.push(buildings);
    if (roads) targets.push(roads);
    if (trees) targets.push(trees);
    const hits = raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      let obj = hit.object;
      while (obj && !obj.userData.kind) obj = obj.parent;
      if (obj?.userData.kind === 'building') return { type: 'building', id: obj.userData.id, point: hit.point };
      if (obj?.userData.kind === 'road') return { type: 'road', id: obj.userData.id, point: hit.point };
      // instanced tree
      if (hit.object.isInstancedMesh && hit.instanceId !== undefined) {
        const ids = treeIdsForInstancedMesh(hit.object);
        const id = ids[hit.instanceId];
        if (id) return { type: 'tree', id, point: hit.point };
      }
    }
    return null;
  }

  function treeIdsForInstancedMesh(mesh) {
    // trees group layout: [trunks(all), broadleaf mesh, conifer mesh]
    const key = '_treeIds';
    if (!mesh.userData[key]) {
      const all = model.trees;
      const broad = all.filter((t) => t.type !== 'conifer');
      const conif = all.filter((t) => t.type === 'conifer');
      mesh.userData[key] =
        mesh.geometry.type === 'CylinderGeometry'
          ? all.map((t) => t.id)
          : mesh.geometry.type === 'ConeGeometry'
            ? conif.map((t) => t.id)
            : broad.map((t) => t.id);
    }
    return mesh.userData[key];
  }

  function blockAt(x, z) {
    for (const blk of model.blocks) {
      if (blk.kind === 'water') continue;
      if (pointInPolygon(blk.polygon, x, z)) return blk;
    }
    return null;
  }

  function setStatus(msg) {
    ui.setStatus(msg);
  }

  // ------------------------------------------------------------ selection
  function clearSelection({ keepTool = false } = {}) {
    selection = null;
    if (selectionHelper) {
      scene.remove(selectionHelper);
      selectionHelper = null;
    }
    ui.showInspector(null);
    if (!keepTool) ui.setHint(HINTS[tool]);
  }

  function select(type, id) {
    clearSelection({ keepTool: true });
    selection = { type, id };
    const mesh = meshFor(type, id);
    if (mesh) {
      selectionHelper = new THREE.BoxHelper(mesh, new THREE.Color('#ffd257'));
      (selectionHelper.material).transparent = true;
      (selectionHelper.material).opacity = 0.9;
      scene.add(selectionHelper);
    }
    ui.showInspector({ type, id });
  }

  function meshFor(type, id) {
    if (type === 'building') return city.handles.buildingMeshes.get(id);
    if (type === 'road') {
      const roads = scene.getObjectByName('roads');
      return roads ? roads.children.find((m) => m.userData.id === id) : null;
    }
    return null;
  }

  // ------------------------------------------------------------ commands
  function cmdRemoveBuilding(id) {
    const before = model.buildings.find((b) => b.id === id);
    if (!before) return;
    history.push({
      label: 'delete building',
      undo() {
        ops.addBuilding({ ...before, footprint: before.footprint.map((p) => p.slice()) });
        city.handles.rebuildBuilding(id);
      },
      redo() {
        ops.removeBuilding(id);
        city.handles.rebuildBuilding(id);
        if (selection?.id === id) clearSelection();
      },
    });
    ops.removeBuilding(id);
    city.handles.rebuildBuilding(id);
  }

  function cmdRemoveRoad(id) {
    const before = model.roads.find((r) => r.id === id);
    if (!before) return;
    history.push({
      label: 'delete road',
      undo() {
        ops.addRoad({ ...before, polyline: before.polyline.map((p) => p.slice()) });
        city.handles.rebuildRoads();
        ctx.rebuildCars();
      },
      redo() {
        ops.removeRoad(id);
        city.handles.rebuildRoads();
        ctx.rebuildCars();
        if (selection?.id === id) clearSelection();
      },
    });
    ops.removeRoad(id);
    city.handles.rebuildRoads();
    ctx.rebuildCars();
  }

  function cmdRemoveTrees(ids) {
    const before = model.trees.filter((t) => ids.includes(t.id));
    if (!before.length) return;
    history.push({
      label: `delete ${before.length} trees`,
      undo() {
        ops.addTrees(before.map((t) => ({ ...t })));
        city.handles.rebuildTrees();
      },
      redo() {
        ops.removeTrees(ids);
        city.handles.rebuildTrees();
      },
    });
    ops.removeTrees(ids);
    city.handles.rebuildTrees();
  }

  function cmdAddBuilding(b) {
    history.push({
      label: 'place building',
      undo() {
        ops.removeBuilding(b.id);
        city.handles.rebuildBuilding(b.id);
      },
      redo() {
        ops.addBuilding({ ...b, footprint: b.footprint.map((p) => p.slice()) });
        city.handles.rebuildBuilding(b.id);
      },
    });
    ops.addBuilding(b);
    city.handles.rebuildBuilding(b.id);
  }

  function cmdAddRoad(r) {
    history.push({
      label: 'draw road',
      undo() {
        ops.removeRoad(r.id);
        city.handles.rebuildRoads();
        ctx.rebuildCars();
      },
      redo() {
        ops.addRoad({ ...r, polyline: r.polyline.map((p) => p.slice()) });
        city.handles.rebuildRoads();
        ctx.rebuildCars();
      },
    });
    ops.addRoad(r);
    city.handles.rebuildRoads();
    ctx.rebuildCars();
  }

  function cmdAddTrees(list) {
    if (!list.length) return;
    ops.addTrees(list); // assigns ids — capture them AFTER this line
    const ids = list.map((t) => t.id);
    history.push({
      label: `plant ${list.length} trees`,
      undo() {
        ops.removeTrees(ids);
        city.handles.rebuildTrees();
      },
      redo() {
        ops.addTrees(list.map((t) => ({ ...t })));
        city.handles.rebuildTrees();
      },
    });
    city.handles.rebuildTrees();
  }

  function cmdUpdateBuilding(id, patch, label = 'edit building', beforeOverride = null) {
    const before = beforeOverride || {};
    if (!beforeOverride) {
      for (const k of Object.keys(patch)) before[k] = model.buildings.find((b) => b.id === id)?.[k];
    }
    const apply = (p) => {
      ops.updateBuilding(id, p);
      city.handles.rebuildBuilding(id);
      ui.showInspector({ type: 'building', id });
    };
    apply(patch);
    history.push({
      label,
      undo: () => apply(before),
      redo: () => apply(patch),
    });
  }

  function cmdUpdateRoad(id, patch, label = 'edit road', beforeOverride = null) {
    const before = beforeOverride || {};
    if (!beforeOverride) {
      for (const k of Object.keys(patch)) before[k] = model.roads.find((r) => r.id === id)?.[k];
    }
    const apply = (p) => {
      ops.updateRoad(id, p);
      city.handles.rebuildRoads();
      ctx.rebuildCars();
      ui.showInspector({ type: 'road', id });
    };
    apply(patch);
    history.push({
      label,
      undo: () => apply(before),
      redo: () => apply(patch),
    });
  }

  function cmdMoveBuilding(id, dx, dz) {
    const before = model.buildings.find((b) => b.id === id);
    if (!before) return;
    const apply = (ox, oz) => {
      ops.updateBuilding(id, {
        footprint: before.footprint.map(([x, z]) => [x + ox, z + oz]),
      });
      city.handles.rebuildBuilding(id);
    };
    apply(dx, dz);
    history.push({
      label: 'move building',
      undo: () => apply(-dx, -dz),
      redo: () => apply(dx, dz),
    });
  }

  function cmdSetBlockKind(id, kind) {
    const block = model.blocks.find((b) => b.id === id);
    if (!block) return;
    const beforeKind = block.kind;

    // park conversion removes buildings and plants trees; other zones relabel
    // the block and restyle contained buildings
    const removedBuildings = kind === 'park' ? model.buildings.filter((b) => b.blockId === id) : [];
    const zoneMap = {
      residential: 'residential',
      commercial: 'commercial',
      industrial: 'residential', // industrial keeps residential shells (v1)
      park: null,
    };
    const restyled = [];
    if (zoneMap[kind] && beforeKind !== kind) {
      for (const b of model.buildings) {
        if (b.blockId === id) {
          restyled.push({ id: b.id, before: b.zone, after: zoneMap[kind] });
        }
      }
    }

    const apply = (targetKind) => {
      ops.batch(() => {
        ops.setBlockKind(id, targetKind);
        if (targetKind === 'park') {
          for (const b of removedBuildings) {
            ops.removeBuilding(b.id);
            city.handles.rebuildBuilding(b.id);
          }
          const trees = [];
          seedRandom(hashStr(id + targetKind));
          for (let i = 0; i < 26; i++) {
            const pt = randomPointInPolygon(block.polygon);
            if (pt) {
              trees.push({ x: pt[0], z: pt[1], crownM: rngRange(2.5, 5), heightM: rngRange(6, 12), type: rng() > 0.4 ? 'broadleaf' : 'conifer', source: 'user' });
            }
          }
          ops.addTrees(trees);
          city.handles.rebuildTrees();
        } else {
          for (const r of restyled) {
            ops.updateBuilding(r.id, { zone: targetKind === 'industrial' ? 'residential' : targetKind === 'commercial' ? 'commercial' : 'residential' });
            city.handles.rebuildBuilding(r.id);
          }
          if (beforeKind === 'park') {
            // leaving park: drop the planted trees for a clean slate
            const planted = model.trees.filter((t) => t.source === 'user');
            ops.removeTrees(planted.map((t) => t.id));
            city.handles.rebuildTrees();
          }
        }
      });
      city.handles.rebuildBlocks();
      ui.showInspector({ type: 'block', id });
    };

    apply(kind);
    history.push({
      label: `re-zone block → ${kind}`,
      undo: () => {
        apply(beforeKind);
        // restore removed buildings
        for (const b of removedBuildings) {
          ops.addBuilding({ ...b, footprint: b.footprint.map((p) => p.slice()) });
          city.handles.rebuildBuilding(b.id);
        }
      },
      redo: () => apply(kind),
    });
  }

  // ------------------------------------------------------------ tools
  const roadPreview = {
    points: [],
    line: null,
    markers: [],
    active: false,
  };

  function roadPreviewReset() {
    roadPreview.points = [];
    if (roadPreview.line) {
      scene.remove(roadPreview.line);
      roadPreview.line.geometry.dispose();
      roadPreview.line = null;
    }
    for (const m of roadPreview.markers) scene.remove(m);
    roadPreview.markers = [];
    ui.setRoadPreview(null);
  }

  function roadPreviewUpdate(cursor) {
    const pts = cursor ? [...roadPreview.points, [cursor.x, cursor.z]] : roadPreview.points;
    if (roadPreview.line) {
      scene.remove(roadPreview.line);
      roadPreview.line.geometry.dispose();
      roadPreview.line = null;
    }
    if (pts.length >= 2) {
      const geo = new THREE.BufferGeometry().setFromPoints(
        pts.map(([x, z]) => new THREE.Vector3(x, 0.5, z))
      );
      roadPreview.line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: '#7dd3fc', dashSize: 3, gapSize: 2 }));
      roadPreview.line.computeLineDistances();
      scene.add(roadPreview.line);
    }
    let length = 0;
    for (let i = 1; i < pts.length; i++) {
      length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    ui.setRoadPreview({ points: pts.length, length });
  }

  function roadPreviewFinish() {
    if (roadPreview.points.length < 2) {
      roadPreviewReset();
      return;
    }
    const cls = brush.roadClass;
    const simplified = simplifyRoadPoints(roadPreview.points);
    cmdAddRoad({
      polyline: simplified,
      widthM: ROAD_CLASS_WIDTH[cls],
      class: cls,
      source: 'user',
    });
    setStatus(`Road added (${simplified.length} points, ${cls}).`);
    roadPreviewReset();
  }

  // ------------------------------------------------------------ pointer
  let dragState = null; // { mode: 'move-building', id, grabDX, grabDZ, moved }

  dom.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const pt = groundPoint(event);

    if (tool === 'select') {
      const hit = pickObject(event);
      if (hit?.type === 'building') {
        select('building', hit.id);
        const mesh = city.handles.buildingMeshes.get(hit.id);
        dragState = {
          mode: 'move-building',
          id: hit.id,
          grabDX: mesh.position.x + hit.point.x * 0, // offsets applied below
          start: pt,
          moved: false,
        };
      } else if (hit?.type === 'road') {
        select('road', hit.id);
      } else if (hit?.type === 'tree') {
        select('tree', hit.id);
      } else if (pt) {
        const blk = blockAt(pt.x, pt.z);
        if (blk) select('block', blk.id);
        else clearSelection();
      }
    } else if (tool === 'build' && pt) {
      placeBuildingAt(pt);
    } else if (tool === 'road' && pt) {
      roadPreview.points.push([round1(pt.x), round1(pt.z)]);
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(1.2, 10, 10),
        new THREE.MeshBasicMaterial({ color: '#7dd3fc' })
      );
      marker.position.set(pt.x, 0.6, pt.z);
      scene.add(marker);
      roadPreview.markers.push(marker);
      roadPreviewUpdate(null);
    } else if (tool === 'tree' && pt) {
      dragState = { mode: 'paint-trees', last: pt, added: [] };
      plantTreesAt(pt, dragState.added);
    } else if (tool === 'erase') {
      const hit = pickObject(event);
      if (hit?.type === 'building') cmdRemoveBuilding(hit.id);
      else if (hit?.type === 'road') cmdRemoveRoad(hit.id);
      else if (hit?.type === 'tree') cmdRemoveTrees([hit.id]);
    } else if (tool === 'zone' && pt) {
      const blk = blockAt(pt.x, pt.z);
      if (blk) {
        cmdSetBlockKind(blk.id, brush.zone);
        setStatus(`Block re-zoned to ${brush.zone}.`);
      } else {
        setStatus('No block under the cursor — click inside a built-up area.');
      }
    }
  });

  dom.addEventListener('pointermove', (event) => {
    const pt = groundPoint(event);
    if (pt) ui.setCoords(pt.x, pt.z);

    if (tool === 'road' && roadPreview.points.length && pt) {
      roadPreviewUpdate(pt);
    }

    if (!dragState || !pt) return;

    if (dragState.mode === 'move-building') {
      const mesh = city.handles.buildingMeshes.get(dragState.id);
      if (!mesh) return;
      const nx = Math.round(pt.x);
      const nz = Math.round(pt.z);
      const sx = Math.round(dragState.start.x);
      const sz = Math.round(dragState.start.z);
      mesh.position.x = nx - sx;
      mesh.position.z = nz - sz;
      dragState.moved = true;
      if (selectionHelper) selectionHelper.update();
    } else if (dragState.mode === 'paint-trees') {
      const d = Math.hypot(pt.x - dragState.last.x, pt.z - dragState.last.z);
      if (d >= brush.treeSpacing) {
        plantTreesAt(pt, dragState.added);
        dragState.last = pt;
      }
    }
  });

  window.addEventListener('pointerup', () => {
    if (!dragState) return;
    if (dragState.mode === 'move-building') {
      const mesh = city.handles.buildingMeshes.get(dragState.id);
      if (mesh && dragState.moved) {
        const dx = mesh.position.x;
        const dz = mesh.position.z;
        mesh.position.set(0, 0, 0);
        cmdMoveBuilding(dragState.id, dx, dz);
        select('building', dragState.id);
        setStatus(`Building moved (${Math.round(dx)} m, ${Math.round(dz)} m).`);
      }
    } else if (dragState.mode === 'paint-trees' && dragState.added.length) {
      cmdAddTrees(dragState.added);
      setStatus(`Planted ${dragState.added.length} trees.`);
    }
    dragState = null;
  });

  dom.addEventListener('dblclick', () => {
    if (tool === 'road') roadPreviewFinish();
  });

  // ------------------------------------------------------------ actions
  function placeBuildingAt(pt) {
    const spec = BRUSH_FOOTPRINTS[brush.type] || BRUSH_FOOTPRINTS.midrise;
    seedRandom(Math.floor(pt.x * 31 + pt.z * 17));
    const rot = Math.round(rngRange(-1, 1)) * (Math.PI / 12); // ±15°
    const w = spec.w * rngRange(0.9, 1.1);
    const d = spec.d * rngRange(0.9, 1.1);
    const footprint = rectFootprint(pt.x, pt.z, w, d, rot);
    const b = {
      footprint,
      heightM: brush.height,
      zone: spec.zone,
      blockId: null,
      source: 'user',
    };
    const blk = blockAt(pt.x, pt.z);
    if (blk) b.blockId = blk.id;
    cmdAddBuilding(b);
    setStatus(`${brush.type} placed (${brush.height} m).`);
  }

  function plantTreesAt(pt, bucket) {
    seedRandom(Math.floor(pt.x * 13 + pt.z * 7));
    const n = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      const x = pt.x + rngRange(-brush.treeSpacing * 0.45, brush.treeSpacing * 0.45);
      const z = pt.z + rngRange(-brush.treeSpacing * 0.45, brush.treeSpacing * 0.45);
      bucket.push({
        x: round1(x),
        z: round1(z),
        crownM: round1(rngRange(2.4, 5)),
        heightM: round1(rngRange(6, 13)),
        type: rng() > 0.4 ? 'broadleaf' : 'conifer',
        source: 'user',
      });
    }
    // live update so painting feels responsive
    city.handles.rebuildTrees();
  }

  function deleteSelection() {
    if (!selection) return;
    if (selection.type === 'building') cmdRemoveBuilding(selection.id);
    else if (selection.type === 'road') cmdRemoveRoad(selection.id);
    else if (selection.type === 'tree') cmdRemoveTrees([selection.id]);
  }

  function cancel() {
    if (tool === 'road') roadPreviewReset();
    else clearSelection();
  }

  function setTool(next) {
    if (!HINTS[next]) return;
    if (tool === 'road' && next !== 'road') roadPreviewReset();
    tool = next;
    clearSelection({ keepTool: true });
    ui.setToolActive(next);
    ui.setHint(HINTS[next]);
  }

  // ------------------------------------------------------------ inspector
  // Rendered by ui.panel (main.js) via editor.describeSelection().
  function describeSelection() {
    if (!selection) return null;
    if (selection.type === 'building') {
      const b = model.buildings.find((x) => x.id === selection.id);
      if (!b) return null;
      let heightBefore = null; // captured on first preview drag of this session
      return {
        type: 'building',
        title: `${b.zone} building`,
        id: b.id,
        heightM: b.heightM,
        zone: b.zone,
        areaM2: Math.round(Math.abs(polygonArea(b.footprint))),
        source: b.source,
        levels: Math.max(1, Math.round(b.heightM / 3.2)),
        onHeight: (h, commit) => {
          if (commit) {
            cmdUpdateBuilding(selection.id, { heightM: h }, 'set height', heightBefore && { heightM: heightBefore });
            heightBefore = null;
          } else {
            if (heightBefore === null) heightBefore = b.heightM;
            ops.updateBuilding(selection.id, { heightM: h });
            city.handles.rebuildBuilding(selection.id);
          }
        },
        onZone: (z) => cmdUpdateBuilding(selection.id, { zone: z }, 'set zone'),
        onDelete: () => cmdRemoveBuilding(selection.id),
      };
    }
    if (selection.type === 'road') {
      const r = model.roads.find((x) => x.id === selection.id);
      if (!r) return null;
      let widthBefore = null; // captured on first preview drag of this session
      let len = 0;
      for (let i = 1; i < r.polyline.length; i++) {
        len += Math.hypot(r.polyline[i][0] - r.polyline[i - 1][0], r.polyline[i][1] - r.polyline[i - 1][1]);
      }
      return {
        type: 'road',
        title: `${r.class} road`,
        id: r.id,
        widthM: r.widthM,
        class: r.class,
        lengthM: Math.round(len),
        onWidth: (w, commit) => {
          if (commit) {
            cmdUpdateRoad(selection.id, { widthM: w }, 'set road width', widthBefore && { widthM: widthBefore });
            widthBefore = null;
          } else {
            if (widthBefore === null) widthBefore = r.widthM;
            ops.updateRoad(selection.id, { widthM: w });
            city.handles.rebuildRoads();
          }
        },
        onClass: (c) =>
          cmdUpdateRoad(selection.id, { class: c, widthM: ROAD_CLASS_WIDTH[c] }, 'set road class'),
        onDelete: () => cmdRemoveRoad(selection.id),
      };
    }
    if (selection.type === 'tree') {
      const t = model.trees.find((x) => x.id === selection.id);
      if (!t) return null;
      // 与 building/road 相同的模式：before 必须在第一次预览拖动时
      // 捕获 —— commit 时 t.heightM 已被预览 input 改成 h，此时再取
      // "before" 等于没有，undo 变成空操作
      let treeHeightBefore = null;
      return {
        type: 'tree',
        title: `${t.type} tree`,
        id: t.id,
        heightM: t.heightM,
        crownM: t.crownM,
        onHeight: (h, commit) => {
          if (commit) {
            history.push({
              label: 'set tree height',
              undo: () => {
                t.heightM = treeHeightBefore;
                city.handles.rebuildTrees();
              },
              redo: () => {
                t.heightM = h;
                city.handles.rebuildTrees();
              },
            });
            treeHeightBefore = null;
          } else {
            if (treeHeightBefore === null) treeHeightBefore = t.heightM;
          }
          t.heightM = h;
          city.handles.rebuildTrees();
        },
        onDelete: () => cmdRemoveTrees([t.id]),
      };
    }
    if (selection.type === 'block') {
      const blk = model.blocks.find((b) => b.id === selection.id);
      if (!blk) return null;
      const inside = model.buildings.filter((b) => b.blockId === blk.id);
      return {
        type: 'block',
        title: blk.label ? `Block “${blk.label}”` : 'City block',
        id: blk.id,
        kind: blk.kind,
        labelInput: blk.label || '',
        buildingCount: inside.length,
        areaM2: Math.round(Math.abs(polygonArea(blk.polygon))),
        onKind: (k) => cmdSetBlockKind(blk.id, k),
        onLabel: (label) => {
          const before = blk.label || '';
          ops.setBlockLabel(blk.id, label);
          history.push({
            label: 'rename block',
            undo: () => ops.setBlockLabel(blk.id, before),
            redo: () => ops.setBlockLabel(blk.id, label),
          });
        },
        onDelete: null,
      };
    }
    return null;
  }

  return {
    setTool,
    getTool: () => tool,
    brush,
    cancel,
    deleteSelection,
    finishRoad: roadPreviewFinish,
    describeSelection,
    refreshSelection() {
      if (selection) select(selection.type, selection.id);
    },
    clearSelection,
    // programmatic selection (used by the e2e smoke to exercise the full
    // inspector → command → history path without synthesized mouse events)
    selectEntity(type, id) {
      select(type, id);
    },
    replaceModel(nextModel, nextOps, nextCity) {
      model = nextModel;
      ops = nextOps;
      city = nextCity;
      roadPreviewReset();
      clearSelection();
    },
  };
}

// ---------------------------------------------------------------- helpers

function rectFootprint(cx, cz, w, d, rot) {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const hw = w / 2;
  const hd = d / 2;
  const pts = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  return pts.map(([x, z]) => [round1(cx + x * cos - z * sin), round1(cz + x * sin + z * cos)]);
}

function simplifyRoadPoints(pts, tol = 1.5) {
  return simplifyPolyline(pts, tol);
}

function randomPointInPolygon(poly) {
  for (let i = 0; i < 12; i++) {
    const x = rngRange(
      Math.min(...poly.map((p) => p[0])),
      Math.max(...poly.map((p) => p[0]))
    );
    const z = rngRange(
      Math.min(...poly.map((p) => p[1])),
      Math.max(...poly.map((p) => p[1]))
    );
    if (pointInPolygon(poly, x, z)) return [x, z];
  }
  return null;
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < String(s).length; i++) {
    h ^= String(s).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
