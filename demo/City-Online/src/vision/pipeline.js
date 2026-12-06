// Reconstruction pipeline: orthophoto ImageData → city data (meters).
//
//   classify   → per-pixel semantic labels
//   morphology → cleaned building / road / vegetation / shadow / water masks
//   contours   → building footprints + block / water polygons
//   skeleton   → road centerline graph with widths (distance transform)
//   shadows    → per-building height estimation (shadow length × tan(sun))
//
// Everything returns plain serializable data; city/build.js turns it into
// Three.js meshes. Deterministic for a given image + parameters.

import { classify, masksFromClassification, MASK } from './classify.js';
import {
  distanceTransform,
  connectedComponents,
  filterComponents,
  close,
  open,
  dilate,
} from './morphology.js';
import {
  traceContours,
  loopToWorld,
  orthogonalize,
  polygonArea,
  pointInPolygon,
  simplify as simplifyPoly,
} from './contours.js';
import { zhangSuen, traceSkeleton, simplifyGraph } from './skeleton.js';
import { rng, rngRange, seedRandom } from '../random.js';

export function reconstruct(imageData, params, log = () => {}) {
  const t0 = performance.now();
  const { width, height } = imageData;
  const mpp = params.mpp;
  seedRandom(0xa11ce);

  log(`image ${width}×${height} @ ${mpp.toFixed(2)} m/px`);

  // ------------------------------------------------------------ classify
  const cls = classify(imageData, params);
  const masks = masksFromClassification(cls);
  log(
    `classified: veg ${(ratio(masks.vegetation) * 100).toFixed(1)}% · road ${(
      ratio(masks.road) * 100
    ).toFixed(1)}% · shadow ${(ratio(masks.shadow) * 100).toFixed(1)}%`
  );

  // ------------------------------------------------------------ buildings
  let buildingMask = close(masks.building, width, height, 2);
  buildingMask = open(buildingMask, width, height, 1);
  const roadDilate = dilate(masks.road, width, height, 2);

  const bcc = connectedComponents(buildingMask, width, height);
  const keepBuildings = [];
  for (const stat of bcc.stats) {
    if (stat.area < params.minBuildingPx) continue;
    // reject roof/road confusions: mostly-road components
    let roadHits = 0;
    for (let y = stat.minY; y <= stat.maxY; y++) {
      for (let x = stat.minX; x <= stat.maxX; x++) {
        const i = y * width + x;
        if (bcc.labels[i] === stat.id && roadDilate[i]) roadHits++;
      }
    }
    if (roadHits / stat.area > 0.5) continue;
    keepBuildings.push(stat);
  }
  log(`building candidates: ${keepBuildings.length} (of ${bcc.count} components)`);

  const buildings = [];
  for (const stat of keepBuildings) {
    const comp = componentMask(bcc.labels, stat, width);
    const loops = traceContours(comp, width, height);
    if (!loops.length) continue;
    // outer loop = largest |area|
    loops.sort((a, b) => Math.abs(polygonArea(b.points)) - Math.abs(polygonArea(a.points)));
    let world = loopToWorld(loops[0].points, { mpp, width, height, simplifyTol: 1.4 });
    if (!world || world.length < 3) continue;
    world = orthogonalize(world, 22);
    const areaM2 = Math.abs(polygonArea(world)) * 1; // world coords already m
    const heightM = params.dsm
      ? dsmHeight(params.dsm, comp, stat, width, params)
      : estimateHeightFromShadow(comp, masks.shadow, buildingMask, stat, width, params);
    const zone =
      heightM >= 42 ? 'commercial' : heightM >= 12 ? 'residential' : 'house';
    buildings.push({
      id: null, // assigned by model
      footprint: world,
      heightM: Math.round(heightM * 10) / 10,
      zone,
      areaM2: Math.round(areaM2),
      source: 'vision',
    });
  }

  // ------------------------------------------------------------ roads
  let roadMask = close(masks.road, width, height, 2);
  roadMask = open(roadMask, width, height, 1);
  const rcc = connectedComponents(roadMask, width, height);
  const keepRoads = rcc.stats
    .filter((s) => s.area > 30)
    .sort((a, b) => b.area - a.area)
    .slice(0, 40)
    .map((s) => s.id);
  roadMask = filterComponents(rcc.labels, keepRoads);

  const roadDist = distanceTransform(roadMask, width, height);
  const skeleton = Uint8Array.from(roadMask);
  zhangSuen(skeleton, width, height);
  let graph = traceSkeleton(skeleton, roadDist, width, height);
  graph = simplifyGraph(graph, 1.2);

  const roads = [];
  for (const edge of graph.edges) {
    const pts = edge.points;
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(last[0] - first[0], last[1] - first[1]) < 4) continue;
    const polyline = pts.map(([x, y]) => [(x - width / 2) * mpp, (y - height / 2) * mpp]);
    const widthM = Math.min(30, Math.max(4, edge.width * mpp));
    const roadClass = widthM >= 16 ? 'highway' : widthM >= 8.5 ? 'avenue' : 'street';
    roads.push({ id: null, polyline, widthM: Math.round(widthM * 10) / 10, class: roadClass, source: 'vision' });
  }
  log(`road graph: ${graph.nodes.length} nodes → ${roads.length} segments`);

  // ------------------------------------------------------------ vegetation
  // Trees grow on canopy blobs only — vegetation whose ExG is well above the
  // grass floor (dense canopies read as richer green than lawn/field), never
  // on roofs, road corridors or water.
  const treeMask = new Uint8Array(width * height);
  const buildingDilate = dilate(buildingMask, width, height, 1);
  const canopyExg = (params.vegThreshold || 0.24) + 0.18;
  for (let i = 0; i < treeMask.length; i++) {
    treeMask[i] =
      masks.vegetation[i] && cls.exg[i] > canopyExg && !buildingDilate[i] && !roadDilate[i] && !masks.water[i]
        ? 1
        : 0;
  }

  const trees = [];
  const spacingPx = Math.max(2, (params.treeSpacingM || 14) / mpp);
  const maxTrees = 3600;
  for (let gy = 0; gy < height && trees.length < maxTrees; gy += spacingPx) {
    for (let gx = 0; gx < width && trees.length < maxTrees; gx += spacingPx) {
      const x = Math.round(gx + rngRange(-spacingPx * 0.4, spacingPx * 0.4));
      const y = Math.round(gy + rngRange(-spacingPx * 0.4, spacingPx * 0.4));
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      if (!treeMask[y * width + x]) continue;
      // local density gate
      let dens = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(width - 1, Math.max(0, x + dx));
          const yy = Math.min(height - 1, Math.max(0, y + dy));
          dens += treeMask[yy * width + xx];
        }
      }
      if (dens < 4 && rng() < 0.6) continue;
      const crown = rngRange(2.4, 5.2);
      trees.push({
        id: null,
        x: (x - width / 2) * mpp,
        z: (y - height / 2) * mpp,
        crownM: Math.round(crown * 10) / 10,
        heightM: Math.round((crown * 1.5 + rngRange(2, 5)) * 10) / 10,
        type: rng() > 0.35 ? 'broadleaf' : 'conifer',
        source: 'vision',
      });
    }
  }
  log(`trees sampled: ${trees.length}`);

  // ------------------------------------------------------------ blocks
  const barrier = dilate(roadMask, width, height, Math.max(2, Math.round(3 / mpp)));
  const free = new Uint8Array(width * height);
  for (let i = 0; i < free.length; i++) free[i] = barrier[i] || masks.water[i] ? 0 : 1;
  const fcc = connectedComponents(free, width, height);

  const blocks = [];
  for (const stat of fcc.stats) {
    if (stat.area < (params.minBuildingPx || 14) * 6) continue;
    const comp = componentMask(fcc.labels, stat, width);
    const loops = traceContours(comp, width, height);
    if (!loops.length) continue;
    loops.sort((a, b) => Math.abs(polygonArea(b.points)) - Math.abs(polygonArea(a.points)));
    const world = loopToWorld(loops[0].points, { mpp, width, height, simplifyTol: 2.2 });
    if (!world || world.length < 3) continue;

    // classify by content ratios
    let veg = 0;
    let wat = 0;
    let bld = 0;
    let n = 0;
    const step = Math.max(1, Math.floor(Math.sqrt(stat.area / 400)));
    for (let y = stat.minY; y <= stat.maxY; y += step) {
      for (let x = stat.minX; x <= stat.maxX; x += step) {
        const i = y * width + x;
        if (fcc.labels[i] !== stat.id) continue;
        n++;
        if (masks.vegetation[i]) veg++;
        if (masks.water[i]) wat++;
        if (masks.building[i]) bld++;
      }
    }
    // a block with roofs on it is never a park, however grassy its yards are
    const kind =
      n === 0
        ? 'urban'
        : wat / n > 0.5
          ? 'water'
          : veg / n > 0.8 && bld / n < 0.04
            ? 'park'
            : 'urban';
    blocks.push({ id: null, polygon: world, kind, source: 'vision' });
  }

  // ------------------------------------------------------------ water
  const waters = [];
  const wcc = connectedComponents(masks.water, width, height);
  for (const stat of wcc.stats) {
    if (stat.area < 40) continue;
    const comp = componentMask(wcc.labels, stat, width);
    const loops = traceContours(comp, width, height);
    if (!loops.length) continue;
    loops.sort((a, b) => Math.abs(polygonArea(b.points)) - Math.abs(polygonArea(a.points)));
    const world = loopToWorld(loops[0].points, { mpp, width, height, simplifyTol: 2 });
    if (world) waters.push(world);
  }

  // assign buildings to blocks (community grouping)
  for (const b of buildings) {
    const cx = b.footprint.reduce((s, p) => s + p[0], 0) / b.footprint.length;
    const cz = b.footprint.reduce((s, p) => s + p[1], 0) / b.footprint.length;
    b.blockId = null;
    for (const blk of blocks) {
      if (blk.kind === 'water') continue;
      if (pointInPolygon(blk.polygon, cx, cz)) {
        b.blockId = blk.id;
        break;
      }
    }
  }

  const t1 = performance.now();
  log(
    `done in ${((t1 - t0) / 1000).toFixed(2)}s — ${buildings.length} buildings · ${roads.length} roads · ${blocks.length} blocks`
  );

  return {
    extentM: [width * mpp, height * mpp],
    mpp,
    buildings,
    roads,
    trees,
    blocks,
    waters,
    classification: cls,
    masks,
  };
}

// ---------------------------------------------------------------- helpers

function ratio(mask) {
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i];
  return n / mask.length;
}

function componentMask(labels, stat, width) {
  const m = new Uint8Array(labels.length);
  for (let y = stat.minY; y <= stat.maxY; y++) {
    for (let x = stat.minX; x <= stat.maxX; x++) {
      const i = y * width + x;
      if (labels[i] === stat.id) m[i] = 1;
    }
  }
  return m;
}

// Height from a normalized DSM (white = tall). The DSM is expected as a
// grayscale heightmap whose range maps to [0, dsmRangeM]; we take the P90 of
// the pixels under the footprint.
function dsmHeight(dsm, comp, stat, width, params) {
  const values = [];
  const rangeM = params.dsmRangeM || 80;
  for (let y = stat.minY; y <= stat.maxY; y += 2) {
    for (let x = stat.minX; x <= stat.maxX; x += 2) {
      const i = y * width + x;
      if (comp[i]) values.push((dsm.data[i * 4] / 255) * rangeM);
    }
  }
  if (!values.length) return 6;
  values.sort((a, b) => a - b);
  return Math.min(160, Math.max(3, values[Math.floor(values.length * 0.9)]));
}

// Height from cast-shadow length: march from the building edge along the
// shadow direction and measure how far the dark shadow band extends.
// h = shadowLength × tan(sunElevation).
function estimateHeightFromShadow(comp, shadow, buildingFull, stat, width, params) {
  const elev = (params.sunElevation * Math.PI) / 180;
  const azim = ((params.sunAzimuth + 180) * Math.PI) / 180;
  const dx = Math.sin(azim);
  const dy = -Math.cos(azim);
  const perp = [-dy, dx];

  const cx = stat.cx;
  const cy = stat.cy;
  const rad = Math.max(stat.maxX - stat.minX, stat.maxY - stat.minY) / 2;
  const estimates = [];

  for (let k = -2; k <= 2; k++) {
    const ox = cx + perp[0] * rad * 0.35 * k;
    const oy = cy + perp[1] * rad * 0.35 * k;

    // 1. walk to the component edge along the shadow direction
    let ex = ox;
    let ey = oy;
    let inside = false;
    const maxSteps = rad * 2 + 6;
    let steps = 0;
    while (steps++ < maxSteps) {
      const xi = Math.round(ex);
      const yi = Math.round(ey);
      if (xi < 0 || yi < 0 || xi >= width || yi >= comp.length / width) break;
      if (comp[yi * width + xi]) {
        inside = true;
      } else if (inside) {
        break; // just exited the component
      }
      ex += dx;
      ey += dy;
    }
    if (!inside) continue;

    // 2. march through the shadow, tolerating small gaps (roof edges, cars)
    let len = 0;
    let gap = 0;
    let px = ex;
    let py = ey;
    let seen = 0;
    const shadowSteps = Math.round(260 / Math.max(0.2, params.mpp));
    for (let s = 0; s < shadowSteps; s++) {
      px += dx;
      py += dy;
      const xi = Math.round(px);
      const yi = Math.round(py);
      if (xi < 0 || yi < 0 || xi >= width || yi >= shadow.length / width) break;
      const i = yi * width + xi;
      if (shadow[i]) {
        len++;
        seen++;
        gap = 0;
      } else if (buildingFull[i]) {
        break; // ran into a neighbouring building
      } else {
        gap++;
        if (seen > 0 && gap > 3) break;
        if (gap > 12) break;
      }
    }
    if (len > 0) estimates.push(len);
  }

  if (estimates.length >= 2) {
    estimates.sort((a, b) => a - b);
    const med = estimates[Math.floor(estimates.length / 2)];
    const h = med * params.mpp * Math.tan(elev);
    return Math.min(160, Math.max(4, h));
  }

  // fallback: area-based prior (small sheds → towers)
  const areaPx = stat.area;
  const areaM2 = areaPx * params.mpp * params.mpp;
  if (areaM2 < 180) return 6 + rng() * 4;
  if (areaM2 < 700) return 12 + rng() * 12;
  return 22 + rng() * 20;
}

// ---------------------------------------------------------------- preview

// Draw the vector trace over the orthophoto extent for the preview panel.
export function drawTrace(canvas, result, imageData) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.fillStyle = '#10141b';
  ctx.fillRect(0, 0, W, H);

  const iw = imageData.width;
  const ih = imageData.height;
  const s = Math.min(W / iw, H / ih);
  const toX = (x) => W / 2 + x * s;
  const toY = (y) => H / 2 + y * s;

  const { extentM } = result;
  const mx = (px) => px * (iw / extentM[0]) - iw / 2; // world→image px
  const my = (pz) => pz * (ih / extentM[1]) - ih / 2;

  ctx.lineWidth = 1;
  for (const w of result.waters) {
    ctx.fillStyle = 'rgba(64,108,176,0.8)';
    ctx.beginPath();
    ctx.moveTo(toX(mx(w[0][0])), toY(my(w[0][1])));
    for (const p of w.slice(1)) ctx.lineTo(toX(mx(p[0])), toY(my(p[1])));
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(90,200,255,0.9)';
  for (const r of result.roads) {
    ctx.lineWidth = Math.max(1, r.widthM / result.mpp * s * 0.5);
    ctx.beginPath();
    ctx.moveTo(toX(mx(r.polyline[0][0])), toY(my(r.polyline[0][1])));
    for (const p of r.polyline.slice(1)) ctx.lineTo(toX(mx(p[0])), toY(my(p[1])));
    ctx.stroke();
  }

  for (const b of result.buildings) {
    ctx.fillStyle = 'rgba(230,150,70,0.85)';
    ctx.strokeStyle = 'rgba(255,220,160,0.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(toX(mx(b.footprint[0][0])), toY(my(b.footprint[0][1])));
    for (const p of b.footprint.slice(1)) ctx.lineTo(toX(mx(p[0])), toY(my(p[1])));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(110,220,120,0.9)';
  for (const t of result.trees) {
    ctx.fillRect(toX(mx(t.x)) - 1, toY(my(t.z)) - 1, 2, 2);
  }
}
