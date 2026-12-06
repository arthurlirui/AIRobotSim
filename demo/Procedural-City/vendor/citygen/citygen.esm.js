/* citygen v0.1.1 | MIT | https://github.com/hxtnv/citygen | bundled unmodified via esbuild */

// citygen/src/core/data.ts
function flatTerrain(options) {
  const count = options.width * options.depth;
  const splat = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) splat[i * 4] = 255;
  return {
    width: options.width,
    depth: options.depth,
    spacing: options.spacing,
    origin: options.origin ?? [-(options.width - 1) * options.spacing / 2, -(options.depth - 1) * options.spacing / 2],
    heights: new Float32Array(count).fill(options.height ?? 0),
    splat,
    layers: options.layers,
    scatter: []
  };
}
function heightAt(terrain, x, z) {
  const gx = Math.min(Math.max((x - terrain.origin[0]) / terrain.spacing, 0), terrain.width - 1);
  const gz = Math.min(Math.max((z - terrain.origin[1]) / terrain.spacing, 0), terrain.depth - 1);
  const x0 = Math.min(Math.floor(gx), terrain.width - 2);
  const z0 = Math.min(Math.floor(gz), terrain.depth - 2);
  const fx = gx - x0;
  const fz = gz - z0;
  const w = terrain.width;
  const h = terrain.heights;
  const a = h[z0 * w + x0];
  const b = h[z0 * w + x0 + 1];
  const c = h[(z0 + 1) * w + x0];
  const d = h[(z0 + 1) * w + x0 + 1];
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
}
function meshHeightAt(terrain, x, z) {
  const gx = Math.min(Math.max((x - terrain.origin[0]) / terrain.spacing, 0), terrain.width - 1.0001);
  const gz = Math.min(Math.max((z - terrain.origin[1]) / terrain.spacing, 0), terrain.depth - 1.0001);
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const w = terrain.width;
  const h = terrain.heights;
  const a = h[j * w + i];
  const b = h[j * w + i + 1];
  const c = h[(j + 1) * w + i];
  const d = h[(j + 1) * w + i + 1];
  if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

// citygen/src/core/road-sections.data.ts
var ROAD_SECTION_LIST = [
  { "id": "dirt-track", "label": "Dirt track", "use": "track", "kind": "dirt", "lanes": { "count": 1, "width": 2.25, "speed": 12 }, "centre": "none", "centreWidth": 0.11, "passing": "country", "laneLines": "none", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": false, "grade": { "maxGrade": 0.15, "smoothing": 16, "bed": 2 }, "corner": 3, "crossings": false, "lamps": 16, "poles": "auto", "rank": 0, "surface": "dirt" },
  { "id": "country-lane", "label": "Country lane", "use": "country", "kind": "road", "lanes": { "count": 1, "width": 3, "speed": 17 }, "centre": "none", "centreWidth": 0.11, "passing": "country", "laneLines": "dashed", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0.2, "bank": 1, "fringe": 1 }, "turnLanes": false, "grade": { "maxGrade": 0.1, "smoothing": 30, "bed": 3 }, "corner": 6, "crossings": false, "lamps": 16, "poles": "auto", "rank": 2, "surface": "asphalt" },
  { "id": "country-road", "label": "Country road", "use": "country", "kind": "road", "lanes": { "count": 1, "width": 3.75, "speed": 22 }, "centre": "auto", "centreWidth": 0.11, "passing": "country", "laneLines": "dashed", "edgeLine": true, "edgeInset": 0.35, "shoulder": 0.75, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0.35, "bank": 1, "fringe": 1.4 }, "turnLanes": false, "grade": { "maxGrade": 0.09, "smoothing": 36, "bed": 3 }, "corner": 7, "crossings": false, "lamps": 16, "poles": "auto", "rank": 3, "surface": "asphalt" },
  { "id": "country-road-wide", "label": "Wide country road", "use": "country", "kind": "road", "lanes": { "count": 1, "width": 4, "speed": 24 }, "centre": "auto", "centreWidth": 0.11, "passing": "country", "laneLines": "dashed", "edgeLine": true, "edgeInset": 0.35, "shoulder": 2.5, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0.4, "bank": 1, "fringe": 1.4 }, "turnLanes": false, "grade": { "maxGrade": 0.08, "smoothing": 44, "bed": 3.5 }, "corner": 8, "crossings": false, "lamps": 16, "poles": "auto", "rank": 3, "surface": "asphalt" },
  { "id": "highway", "label": "Highway", "use": "country", "kind": "highway", "lanes": { "count": 2, "width": 4, "speed": 27 }, "centre": "double", "centreWidth": 0.11, "passing": "country", "laneLines": "dashed", "edgeLine": true, "edgeInset": 0.35, "shoulder": 3, "walk": 0, "walkKind": "plain", "median": { "kind": "barrier", "width": 2.8 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0.6, "bank": 1.5, "fringe": 1.5 }, "turnLanes": false, "grade": { "maxGrade": 0.06, "smoothing": 60, "bed": 4 }, "corner": 10, "crossings": false, "lamps": 16, "poles": "auto", "rank": 4, "surface": "asphalt" },
  { "id": "dual-carriageway", "label": "Dual carriageway", "use": "country", "kind": "highway", "lanes": { "count": 2, "width": 3.75, "speed": 25 }, "centre": "none", "centreWidth": 0.11, "passing": "country", "laneLines": "dashed", "edgeLine": true, "edgeInset": 0.35, "shoulder": 2, "walk": 0, "walkKind": "plain", "median": { "kind": "grass", "width": 5 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0.45, "bank": 1.2, "fringe": 1.4 }, "turnLanes": true, "grade": { "maxGrade": 0.07, "smoothing": 50, "bed": 3.5 }, "corner": 10, "crossings": false, "lamps": 16, "poles": "auto", "rank": 4, "surface": "asphalt" },
  { "id": "industrial-road", "label": "Industrial road", "use": "industrial", "kind": "road", "lanes": { "count": 1, "width": 5, "speed": 16 }, "centre": "dashed", "centreWidth": 0.11, "passing": "country", "laneLines": "dashed", "edgeLine": true, "edgeInset": 0.35, "shoulder": 1, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0.2, "bank": 1, "fringe": 1.2 }, "turnLanes": false, "grade": { "maxGrade": 0.09, "smoothing": 30, "bed": 3 }, "corner": 9, "crossings": false, "lamps": 16, "poles": "auto", "rank": 2, "surface": "asphalt" },
  { "id": "town-street", "label": "Town street", "use": "city", "kind": "street", "lanes": { "count": 1, "width": 5, "speed": 13 }, "centre": "auto", "centreWidth": 0.11, "passing": "street", "laneLines": "dashed", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 5, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": false, "grade": { "maxGrade": 0.12, "smoothing": 10, "bed": 1 }, "corner": 6, "crossings": true, "lamps": 14, "poles": "auto", "rank": 2, "surface": "asphalt" },
  { "id": "main-street", "label": "Main street", "use": "city", "kind": "street", "class": "main", "lanes": { "count": 1, "width": 5, "speed": 14 }, "centre": "double", "centreWidth": 0.11, "passing": "street", "laneLines": "dashed", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 5, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": true, "grade": { "maxGrade": 0.12, "smoothing": 10, "bed": 1 }, "corner": 6, "crossings": true, "lamps": 10, "poles": "auto", "rank": 3, "surface": "asphalt" },
  { "id": "city-avenue", "label": "City avenue", "use": "city", "kind": "street", "lanes": { "count": 2, "width": 5, "speed": 15 }, "centre": "double", "centreWidth": 0.11, "passing": "street", "laneLines": "dashed", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 5, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": true, "grade": { "maxGrade": 0.12, "smoothing": 10, "bed": 1 }, "corner": 7, "crossings": true, "lamps": 16, "poles": "auto", "rank": 3, "surface": "asphalt" },
  { "id": "boulevard", "label": "Boulevard", "use": "city", "kind": "street", "lanes": { "count": 1, "width": 5, "speed": 14 }, "centre": "none", "centreWidth": 0.11, "passing": "street", "laneLines": "dashed", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 5, "walkKind": "plain", "median": { "kind": "grass", "width": 5 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": true, "grade": { "maxGrade": 0.12, "smoothing": 10, "bed": 1 }, "corner": 6, "crossings": true, "lamps": 0, "poles": "auto", "rank": 3, "surface": "asphalt" },
  { "id": "legacy-dirt", "label": "Dirt (old)", "use": "legacy", "kind": "dirt", "lanes": { "count": 1, "width": 2.5, "speed": 12 }, "centre": "none", "centreWidth": 0.11, "passing": "country", "laneLines": "none", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": false, "grade": { "maxGrade": 0.15, "smoothing": 16, "bed": 2 }, "corner": 3, "crossings": false, "lamps": 16, "poles": "auto", "rank": 0, "surface": "dirt" },
  { "id": "legacy-road", "label": "Road (old)", "use": "legacy", "kind": "road", "lanes": { "count": 1, "width": 5, "speed": 22 }, "centre": "auto", "centreWidth": 0.11, "passing": "country", "laneLines": "dashed", "edgeLine": true, "edgeInset": 0.35, "shoulder": 0, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 1.4 }, "turnLanes": false, "grade": { "maxGrade": 0.09, "smoothing": 36, "bed": 3 }, "corner": 7, "crossings": false, "lamps": 16, "poles": "auto", "rank": 3, "surface": "asphalt" },
  { "id": "legacy-highway", "label": "Highway (old)", "use": "legacy", "kind": "highway", "lanes": { "count": 2, "width": 3, "speed": 25 }, "centre": "double", "centreWidth": 0.11, "passing": "country", "laneLines": "dashed", "edgeLine": true, "edgeInset": 0.35, "shoulder": 0, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 1.4 }, "turnLanes": false, "grade": { "maxGrade": 0.06, "smoothing": 60, "bed": 4 }, "corner": 10, "crossings": false, "lamps": 16, "poles": "auto", "rank": 4, "surface": "asphalt" },
  { "id": "legacy-street", "label": "Street (old)", "use": "legacy", "kind": "street", "lanes": { "count": 1, "width": 5, "speed": 13 }, "centre": "auto", "centreWidth": 0.1, "passing": "street", "laneLines": "dashed", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 3, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": false, "grade": { "maxGrade": 0.12, "smoothing": 10, "bed": 1 }, "corner": 4.5, "crossings": false, "lamps": 16, "poles": "auto", "rank": 2, "surface": "asphalt" },
  { "id": "legacy-main", "label": "Main street (old)", "use": "legacy", "kind": "street", "class": "main", "lanes": { "count": 1, "width": 7, "speed": 14 }, "centre": "double", "centreWidth": 0.11, "passing": "street", "laneLines": "dashed", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 4, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": true, "grade": { "maxGrade": 0.12, "smoothing": 10, "bed": 1 }, "corner": 6, "crossings": false, "lamps": 14, "poles": "auto", "rank": 3, "surface": "asphalt" },
  { "id": "legacy-local", "label": "Local street (old)", "use": "legacy", "kind": "street", "class": "local", "lanes": { "count": 1, "width": 3.75, "speed": 11 }, "centre": "auto", "centreWidth": 0.1, "passing": "street", "laneLines": "dashed", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 2.2, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": false, "grade": { "maxGrade": 0.12, "smoothing": 10, "bed": 1 }, "corner": 4, "crossings": false, "lamps": 22, "poles": "auto", "rank": 1, "surface": "asphalt" },
  { "id": "legacy-lane", "label": "Back lane (old)", "use": "legacy", "kind": "street", "class": "lane", "lanes": { "count": 1, "width": 3, "speed": 7 }, "centre": "none", "centreWidth": 0.11, "passing": "street", "laneLines": "none", "edgeLine": false, "edgeInset": 0.35, "shoulder": 0, "walk": 0, "walkKind": "plain", "median": { "kind": "none", "width": 0 }, "barriers": { "left": "auto", "right": "auto", "kind": "guard-rail" }, "verge": { "lift": 0, "bank": 1, "fringe": 0 }, "turnLanes": false, "grade": { "maxGrade": 0.12, "smoothing": 10, "bed": 1 }, "corner": 3, "crossings": false, "lamps": 0, "poles": "auto", "rank": 0, "surface": "asphalt" }
];
var ROAD_MEDIAN_LIST = [];

// citygen/src/core/road-sections.ts
var BAY_WIDTH = 2.5;
var BAY_RAMP = 2.5;
var BAY_LENGTH = 6;
var BAY_WALK = 1.5;
var SHIPPED_SECTIONS = new Map(ROAD_SECTION_LIST.map((s) => [s.id, s]));
var SHIPPED_MEDIANS = new Map(ROAD_MEDIAN_LIST.map((m) => [m.id, m]));
var ROAD_SECTIONS = new Map(SHIPPED_SECTIONS);
var PLANTED_MEDIANS = new Map(SHIPPED_MEDIANS);
var usedProfiles = void 0;
var usedMedians = void 0;
function useMapSections(terrain) {
  if (terrain.roadProfiles === usedProfiles && terrain.roadMedians === usedMedians) return;
  usedProfiles = terrain.roadProfiles;
  usedMedians = terrain.roadMedians;
  ROAD_SECTIONS.clear();
  for (const [id, s] of SHIPPED_SECTIONS) ROAD_SECTIONS.set(id, s);
  for (const s of terrain.roadProfiles ?? []) ROAD_SECTIONS.set(s.id, s);
  PLANTED_MEDIANS.clear();
  for (const [id, m] of SHIPPED_MEDIANS) PLANTED_MEDIANS.set(id, m);
  for (const m of terrain.roadMedians ?? []) PLANTED_MEDIANS.set(m.id, m);
}
function plantedMedian(id) {
  return (id ? PLANTED_MEDIANS.get(id) : void 0) ?? null;
}
function legacySectionId(road) {
  if (road.kind === "street") return road.class ? `legacy-${road.class}` : "legacy-street";
  return `legacy-${road.kind}`;
}
function sectionById(id, fallback = { kind: "road" }) {
  return (id ? ROAD_SECTIONS.get(id) : void 0) ?? ROAD_SECTIONS.get(legacySectionId(fallback));
}
function applied(base, o) {
  if (!o) return base;
  const out = { ...base, lanes: { ...base.lanes }, verge: { ...base.verge }, median: { ...base.median }, barriers: { ...base.barriers } };
  if (o.medianPlant !== void 0) out.median.plant = o.medianPlant;
  if (o.lanes !== void 0) out.lanes.count = Math.min(3, Math.max(1, Math.round(o.lanes)));
  if (o.laneWidth !== void 0) out.lanes.width = Math.min(8, Math.max(2, o.laneWidth));
  if (o.centre !== void 0) out.centre = o.centre;
  if (o.laneLines !== void 0) out.laneLines = o.laneLines;
  if (o.edgeLine !== void 0) out.edgeLine = o.edgeLine;
  if (o.shoulder !== void 0) out.shoulder = Math.min(5, Math.max(0, o.shoulder));
  if (o.fringe !== void 0) out.verge.fringe = Math.min(4, Math.max(0, o.fringe));
  if (o.lift !== void 0) out.verge.lift = Math.min(1.5, Math.max(0, o.lift));
  if (o.turnLanes !== void 0) out.turnLanes = o.turnLanes;
  if (o.walkKind !== void 0) out.walkKind = o.walkKind;
  if (o.lamps !== void 0) out.lamps = Math.max(0, o.lamps);
  if (o.median !== void 0) {
    if (out.median.kind === "none" || out.median.width <= 0) out.median.width = MEDIAN_WIDTH[o.median];
    out.median.kind = o.median;
  }
  if (o.medianWidth !== void 0) out.median.width = Math.min(MEDIAN_RANGE[1], Math.max(MEDIAN_RANGE[0], o.medianWidth));
  if (out.median.kind === "planted" && !plantedMedian(out.median.plant)) out.median.plant = PLANTED_MEDIANS.keys().next().value;
  if (out.median.kind === "none") out.median.width = 0;
  else out.median.width = Math.max(out.median.width, MEDIAN_LEAST[out.median.kind]);
  return out;
}
function sectionOf(road) {
  const base = road.section ? sectionById(road.section, road) : ROAD_SECTIONS.get(legacySectionId(road));
  const s = applied(applied(base, road.overrides), road.segment);
  const inner = s.median.kind === "none" ? 0 : s.median.width / 2;
  const band = inner + s.lanes.count * s.lanes.width;
  const resolved = { ...s, inner, band, half: band + s.shoulder };
  if (road.town !== void 0 && resolved.verge.fringe > 0) resolved.verge = { ...resolved.verge, fringe: 0 };
  return resolved;
}
var MEDIAN_WIDTH = { none: 0, painted: 2, raised: 3, grass: 5, barrier: 2.8, planted: 5 };
var MEDIAN_LEAST = { none: 0, painted: 0.6, raised: 1.6, grass: 2, barrier: 1.4, planted: 2 };
var MEDIAN_RANGE = [0.6, 20];
function barrierKindOf(road, side, section = sectionOf(road)) {
  const key = side === 1 ? "barrierLeft" : "barrierRight";
  return road.segment?.[key] ?? road.overrides?.[key] ?? section.barriers.kind;
}
function ownOverride(road, key) {
  return road.segment?.[key] !== void 0 ? road.segment[key] : road.overrides?.[key];
}
function walkSides(road, base, section = sectionOf(road)) {
  const side = (left) => {
    const own = ownOverride(road, left ? "walkLeft" : "walkRight");
    let walk = Math.max(0, Math.min(20, own ?? base));
    const kind = ownOverride(road, left ? "walkKindLeft" : "walkKindRight") ?? section.walkKind;
    const parking = walk > 0 && !!ownOverride(road, left ? "parkingLeft" : "parkingRight");
    if (parking) walk = Math.max(walk, BAY_WIDTH + BAY_WALK);
    return { walk, kind, parking };
  };
  const l = side(true);
  const r = side(false);
  return { walk: [l.walk, r.walk], kind: [l.kind, r.kind], parking: [l.parking, r.parking] };
}
function medianBlocks(kind) {
  return kind === "raised" || kind === "grass" || kind === "barrier" || kind === "planted";
}
function turnLanesAt(road, end, section = sectionOf(road)) {
  const own = end === 0 ? road.overrides?.turnStart : road.overrides?.turnEnd;
  return own ?? section.turnLanes;
}
function liftOf(section, walk, fringe) {
  if (walk > 0 || fringe <= 0) return 0;
  return section.verge.lift >= 0.1 ? section.verge.lift : 0;
}

// citygen/src/core/roads.ts
var PAD_KEEP = 6;
function padAt(_terrain, _x, _z, _margin) {
  return void 0;
}
function roadWidth(road) {
  return sectionOf(road).half * 2;
}
function roadStyle(road) {
  const section = sectionOf(road);
  return { width: section.half * 2, shoulder: section.grade.bed, maxGrade: section.grade.maxGrade, smoothing: section.grade.smoothing };
}
var ROAD_STEP = 2;
function markFolds(samples) {
  const n = samples.length;
  if (n < 2) return samples;
  const radius = new Float64Array(n - 1).fill(Infinity);
  const turn = new Int8Array(n - 1);
  for (let i = 0; i + 1 < n; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const cross2 = a.dx * b.dz - a.dz * b.dx;
    const angle = Math.abs(Math.atan2(cross2, a.dx * b.dx + a.dz * b.dz));
    if (angle < 1e-5) continue;
    radius[i] = length / angle;
    turn[i] = cross2 > 0 ? 1 : -1;
  }
  const first = samples[0];
  const end = samples[n - 1];
  const ring = n > 3 && Math.hypot(first.x - end.x, first.z - end.z) < 1e-6;
  for (let i = 0; i < n; i++) {
    let left = Infinity;
    let right = Infinity;
    const legs = [];
    for (let k = Math.max(0, i - 1); k <= Math.min(n - 2, i); k++) legs.push(k);
    if (ring && i === 0) legs.push(n - 2);
    if (ring && i === n - 1) legs.push(0);
    for (const k of legs) {
      if (turn[k] === 1) left = Math.min(left, radius[k]);
      else if (turn[k] === -1) right = Math.min(right, radius[k]);
    }
    const p = samples[i];
    if (Number.isFinite(left)) p.left = left * 0.97;
    else delete p.left;
    if (Number.isFinite(right)) p.right = right * 0.97;
    else delete p.right;
  }
  return samples;
}
function acrossRoad(p, k) {
  const c = k > 0 ? Math.min(k, p.left ?? Infinity) : Math.max(k, -(p.right ?? Infinity));
  return [p.x - p.dz * c, p.z + p.dx * c];
}
var BEND = 0.022;
var SHOULDER_DROP = 0.125;
function shoulderOf(road) {
  if (road.town !== void 0) return 0;
  return road.sidewalk ?? false ? 0 : sectionOf(road).verge.fringe;
}
var BRIDGE_CLEARANCE = 4;
function sampleRoad(terrain, road, hold) {
  const line = roadLine(road);
  if (line.length < 2) return [];
  const from = road.from === void 0 ? void 0 : terrain.nodes?.find((n) => n.id === road.from);
  const to = road.to === void 0 ? void 0 : terrain.nodes?.find((n) => n.id === road.to);
  const pinStart = hold?.pinStart ?? from?.y ?? road.pinStart;
  const pinEnd = hold?.pinEnd ?? to?.y ?? road.pinEnd;
  const kept = road.profile;
  const seam = closedRing(road.points) && pinStart !== void 0 && pinStart === pinEnd ? pinStart : void 0;
  if (kept && kept.y.length === line.length && kept.key === profileKey(road, pinStart, pinEnd)) {
    const out2 = line.map((p, i) => ({ ...p, y: kept.y[i] }));
    for (const [a, b] of kept.bridges ?? []) for (let i = a; i <= b && i < out2.length; i++) out2[i].bridge = true;
    if (hold) levelEnds(out2, pinStart, pinEnd, hold.holdStart ?? 6, hold.holdEnd ?? 6, roadStyle(road).maxGrade);
    if (seam !== void 0) easeSeam(out2, seam);
    return out2;
  }
  const out = profile(terrain, line, roadStyle(road), road.town === void 0, pinStart, pinEnd, hold?.holdStart ?? 6, hold?.holdEnd ?? 6, hold?.trimStart ?? 0, hold?.trimEnd ?? 0);
  if (seam !== void 0) easeSeam(out, seam);
  return out;
}
var SEAM_EASE = 24;
function easeSeam(out, pin) {
  const n = out.length;
  const length = out[n - 1].s;
  if (n < 8 || length < SEAM_EASE * 3) return;
  const ys = out.map((p) => p.y);
  const yAt = (s) => {
    let i = 0;
    while (i < n - 2 && out[i + 1].s < s) i++;
    const t = clamp((s - out[i].s) / Math.max(1e-6, out[i + 1].s - out[i].s), 0, 1);
    return ys[i] + (ys[i + 1] - ys[i]) * t;
  };
  const r = SEAM_EASE;
  const g = (yAt(r) - yAt(length - r)) / (2 * r);
  const hermite = (y0, g0, y1, g1, u) => (2 * u ** 3 - 3 * u ** 2 + 1) * y0 + (u ** 3 - 2 * u ** 2 + u) * r * g0 + (-2 * u ** 3 + 3 * u ** 2) * y1 + (u ** 3 - u ** 2) * r * g1;
  const startY = yAt(r);
  const startG = (yAt(r + 1) - yAt(r - 1)) / 2;
  const endY = yAt(length - r);
  const endG = (yAt(length - r + 1) - yAt(length - r - 1)) / 2;
  for (const p of out) {
    if (p.bridge) continue;
    if (p.s < r) p.y = hermite(pin, g, startY, startG, p.s / r);
    else if (p.s > length - r) p.y = hermite(endY, endG, pin, g, (p.s - (length - r)) / r);
  }
}
function profileKey(road, pinStart, pinEnd) {
  let h = 2166136261;
  const mix = (v) => {
    h = Math.imul(h ^ Math.round(v * 100), 16777619) >>> 0;
  };
  for (const [x, z] of road.points) {
    mix(x);
    mix(z);
  }
  mix(pinStart ?? -99999);
  mix(pinEnd ?? -99999);
  if (road.line === "fillet") mix(filletRadius(road));
  return `${road.kind}:${road.points.length}:${h.toString(36)}`;
}
function levelEnds(out, pinStart, pinEnd, holdStart, holdEnd, maxGrade) {
  const length = out[out.length - 1].s;
  if (pinStart !== void 0 && pinEnd !== void 0 && holdStart + holdEnd >= length) return;
  const ys = out.map((p) => p.y);
  if (pinStart !== void 0) levelEnd(out, ys, pinStart, holdStart, false, maxGrade);
  if (pinEnd !== void 0) levelEnd(out, ys, pinEnd, holdEnd, true, maxGrade);
}
var LEVEL_TOLERANCE = 5e-3;
function levelEnd(out, ys, pin, hold, fromEnd, maxGrade) {
  const length = out[out.length - 1].s;
  const from = (p) => fromEnd ? length - p.s : p.s;
  let off = 0;
  out.forEach((p, i) => {
    if (from(p) <= hold) off = Math.max(off, Math.abs(ys[i] - pin));
  });
  if (off < LEVEL_TOLERANCE) return;
  const keptAt = (x) => {
    const s = clamp(fromEnd ? length - x : x, 0, length);
    let i = 0;
    while (i < out.length - 2 && out[i + 1].s < s) i++;
    const t = clamp((s - out[i].s) / Math.max(1e-6, out[i + 1].s - out[i].s), 0, 1);
    return ys[i] + (ys[i + 1] - ys[i]) * t;
  };
  const eased = (x, ease2) => {
    if (x <= hold) return pin;
    if (x >= hold + ease2) return keptAt(x);
    const y1 = keptAt(hold + ease2);
    const g1 = (keptAt(hold + ease2 + 1) - keptAt(hold + ease2 - 1)) / 2;
    const u = (x - hold) / ease2;
    return (2 * u ** 3 - 3 * u ** 2 + 1) * pin + (-2 * u ** 3 + 3 * u ** 2) * y1 + (u ** 3 - u ** 2) * ease2 * g1;
  };
  const most = Math.max(2, length / 2 - hold);
  let ease = Math.min(14, most);
  for (; ease < Math.min(60, most); ease += 4) {
    let steepest = 0;
    let own = maxGrade;
    for (let x = hold; x < hold + ease; x += ROAD_STEP) {
      steepest = Math.max(steepest, Math.abs(eased(x + ROAD_STEP, ease) - eased(x, ease)) / ROAD_STEP);
      own = Math.max(own, Math.abs(keptAt(x + ROAD_STEP) - keptAt(x)) / ROAD_STEP);
    }
    if (steepest <= own + 2e-3) break;
  }
  for (const p of out) {
    const x = from(p);
    if (x < hold + ease) p.y = eased(x, ease);
  }
}
function closedRing(points) {
  const n = points.length;
  return n >= 4 && points[0][0] === points[n - 1][0] && points[0][1] === points[n - 1][1];
}
function centreLine(points, fillet) {
  if (points.length < 2) return [];
  const closed = closedRing(points);
  const n = points.length;
  const dense2 = fillet !== void 0 ? filletPolyline(points, fillet) : [];
  for (let i = 0; fillet === void 0 && i < points.length - 1; i++) {
    const p0 = points[i > 0 ? i - 1 : closed ? n - 2 : 0];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < n ? i + 2 : closed ? 1 : n - 1];
    const length = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(1, Math.ceil(length / (ROAD_STEP / 2)));
    const span = [];
    for (let k = 0; k <= steps; k++) span.push(catmull(p0, p1, p2, p3, k / steps));
    const use = loops(span) ? Array.from({ length: steps + 1 }, (_, k) => centripetal(p0, p1, p2, p3, k / steps)) : span;
    for (let k = 0; k < steps; k++) dense2.push(use[k]);
  }
  if (fillet === void 0) dense2.push(points[points.length - 1]);
  const out = [];
  let s = 0;
  let next = 0;
  for (let i = 0; i < dense2.length - 1; i++) {
    const a = dense2[i];
    const b = dense2[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len === 0) continue;
    while (next <= s + len) {
      const t = (next - s) / len;
      out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: 0, dz: 0, s: next });
      next += ROAD_STEP;
    }
    s += len;
  }
  const last = dense2[dense2.length - 1];
  if (out.length === 0 || s - out[out.length - 1].s > ROAD_STEP * 0.25) out.push({ x: last[0], z: last[1], dx: 0, dz: 0, s });
  else if (closed && out.length > 2) {
    const end = out[out.length - 1];
    end.x = last[0];
    end.z = last[1];
    end.s = s;
  }
  const m = out.length;
  const ring = closed && m > 3;
  for (let i = 0; i < m; i++) {
    const a = out[i > 0 ? i - 1 : ring ? m - 2 : 0];
    const b = out[i < m - 1 ? i + 1 : ring ? 1 : m - 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out[i].dx = (b.x - a.x) / len;
    out[i].dz = (b.z - a.z) / len;
  }
  return out;
}
function filletRadius(road) {
  const section = sectionOf(road);
  return Math.max(0, road.fillet ?? section.corner) + section.half;
}
function roadLine(road) {
  return centreLine(road.points, road.line === "fillet" ? filletRadius(road) : void 0);
}
var ARC_STEP = 0.5;
function filletPolyline(points, radius) {
  const n = points.length;
  const out = [points[0]];
  for (let i = 1; i < n - 1; i++) {
    const p = points[i];
    const a = points[i - 1];
    const b = points[i + 1];
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]);
    const l2 = Math.hypot(b[0] - p[0], b[1] - p[1]);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    const d1 = [(p[0] - a[0]) / l1, (p[1] - a[1]) / l1];
    const d2 = [(b[0] - p[0]) / l2, (b[1] - p[1]) / l2];
    const cross2 = d1[0] * d2[1] - d1[1] * d2[0];
    const turn = Math.atan2(Math.abs(cross2), d1[0] * d2[0] + d1[1] * d2[1]);
    if (turn < 1e-3 || radius <= 0) {
      out.push(p);
      continue;
    }
    const room = Math.min(i === 1 ? l1 * 0.6 : l1 / 2, i === n - 2 ? l2 * 0.6 : l2 / 2);
    const tangent = Math.min(radius * Math.tan(turn / 2), room * 0.999);
    const r = tangent / Math.tan(turn / 2);
    const side = cross2 > 0 ? 1 : -1;
    const nx = -d1[1] * side;
    const nz = d1[0] * side;
    const sx = p[0] - d1[0] * tangent;
    const sz = p[1] - d1[1] * tangent;
    const cx = sx + nx * r;
    const cz = sz + nz * r;
    const start = Math.atan2(sz - cz, sx - cx);
    const steps = Math.max(2, Math.ceil(r * turn / ARC_STEP));
    for (let k = 0; k <= steps; k++) {
      const angle = start + side * turn * (k / steps);
      out.push([cx + Math.cos(angle) * r, cz + Math.sin(angle) * r]);
    }
  }
  out.push(points[n - 1]);
  return out;
}
function loops(span) {
  for (let k = 1; k + 1 < span.length; k++) {
    const ax = span[k][0] - span[k - 1][0];
    const az = span[k][1] - span[k - 1][1];
    const bx = span[k + 1][0] - span[k][0];
    const bz = span[k + 1][1] - span[k][1];
    const la = Math.hypot(ax, az);
    const lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) continue;
    if ((ax * bx + az * bz) / (la * lb) < 0.5) return true;
  }
  return false;
}
function centripetal(p0, p1, p2, p3, t) {
  const d = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const q0 = d(p0, p1) < 1e-6 ? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]] : p0;
  const q3 = d(p2, p3) < 1e-6 ? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]] : p3;
  const t0 = 0;
  const t1 = t0 + Math.max(1e-6, Math.sqrt(d(q0, p1)));
  const t2 = t1 + Math.max(1e-6, Math.sqrt(d(p1, p2)));
  const t3 = t2 + Math.max(1e-6, Math.sqrt(d(p2, q3)));
  const u = t1 + (t2 - t1) * t;
  const mix = (a, b, ta, tb) => {
    const w = (u - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  };
  const a1 = mix(q0, p1, t0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, q3, t2, t3);
  const b1 = mix(a1, a2, t0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}
function profile(terrain, line, style, pinToTowns = false, pinStart, pinEnd, holdStart = 6, holdEnd = 6, trimStart = 0, trimEnd = 0) {
  const ground = line.map((p) => heightAt(terrain, p.x, p.z));
  const pinned = line.map((p) => pinToTowns ? padAt(terrain, p.x, p.z, PAD_KEEP)?.height : void 0);
  const length = line[line.length - 1].s;
  const overlap = pinStart !== void 0 && pinEnd !== void 0 && holdStart + holdEnd >= length;
  line.forEach((p, i) => {
    if (overlap) {
      const a = Math.min(trimStart, length * 0.45);
      const b = Math.max(a + 1e-3, length - Math.min(trimEnd, length * 0.45));
      pinned[i] = pinStart + (pinEnd - pinStart) * clamp((p.s - a) / (b - a), 0, 1);
    } else if (pinStart !== void 0 && p.s <= holdStart) pinned[i] = pinStart;
    else if (pinEnd !== void 0 && length - p.s <= holdEnd) pinned[i] = pinEnd;
  });
  const sea = terrain.seaLevel;
  const floor = sea === void 0 ? -Infinity : sea + 1.2;
  const smoothed = average(ground, Math.max(1, Math.round(style.smoothing / ROAD_STEP / 2)));
  const water = line.map(() => void 0);
  const under = line.map(() => -Infinity);
  for (let i = 0; i < line.length; ) {
    if (water[i] === void 0) {
      i++;
      continue;
    }
    let j = i;
    let deck = -Infinity;
    while (j < line.length && water[j] !== void 0) deck = Math.max(deck, water[j++] + BRIDGE_CLEARANCE);
    const bank = (k) => k >= 0 && k < line.length ? ground[k] : -Infinity;
    deck = Math.max(deck, Math.min(Math.max(bank(i - 2), bank(i - 1)), Math.max(bank(j), bank(j + 1))));
    for (let k = i; k < j; k++) under[k] = deck;
    i = j;
  }
  let h = smoothed.map((v, i) => pinned[i] ?? Math.max(v, floor, under[i]));
  const rise = style.maxGrade * ROAD_STEP;
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < h.length; i++) if (pinned[i] === void 0) h[i] = Math.max(under[i], clamp(h[i], h[i - 1] - rise, h[i - 1] + rise));
    for (let i = h.length - 2; i >= 0; i--) if (pinned[i] === void 0) h[i] = Math.max(under[i], clamp(h[i], h[i + 1] - rise, h[i + 1] + rise));
  }
  const bend = BEND * ROAD_STEP;
  for (let pass = 0; pass < 40; pass++) {
    let eased = false;
    for (let i = 1; i < h.length - 1; i++) {
      if (pinned[i] !== void 0) continue;
      const kink = h[i - 1] - 2 * h[i] + h[i + 1];
      if (Math.abs(kink) <= bend) continue;
      h[i] = Math.max(under[i], h[i] + kink * 0.25);
      eased = true;
    }
    if (!eased) break;
  }
  h = average(h, 2).map((v, i) => pinned[i] ?? Math.max(v, under[i]));
  return line.map((p, i) => water[i] !== void 0 ? { ...p, y: h[i], bridge: true } : { ...p, y: h[i] });
}
function average(values, half) {
  const out = [];
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(values.length - 1, i + half); k++) {
      sum += values[k];
      n++;
    }
    out.push(sum / n);
  }
  return out;
}
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
var ROAD_SINK = 0.06;
var RAISED_FRINGE_DROP = 0.04;
var RAISE_LOW = 0.08;
var BANK_TOE = 0.5;
var SURFACE = 0.02;
function vergeOf(half, fringe, lift, bank, spacing) {
  const top = half + fringe;
  const drop = lift + SURFACE - RAISED_FRINGE_DROP;
  const foot = top + Math.max(0.05, drop * bank);
  const diag = spacing * Math.SQRT2;
  const inner = Math.min(half - 0.3, foot - diag * (lift - ROAD_SINK) / (lift + RAISE_LOW - ROAD_SINK) - 0.05);
  return { half, top, foot, lift, inner };
}
function vergeSection(v) {
  return [
    [v.half, SURFACE],
    [(v.half + v.top) / 2, SURFACE - RAISED_FRINGE_DROP / 2],
    [v.top, SURFACE - RAISED_FRINGE_DROP],
    [v.foot, -v.lift],
    [v.foot + BANK_TOE, -v.lift - RAISE_LOW - 0.03]
  ];
}
function roadVerge(road, spacing, walk = 0) {
  if (road.town !== void 0) return null;
  const section = sectionOf(road);
  const fringe = walk > 0 ? 0 : shoulderOf(road);
  const lift = liftOf(section, walk, fringe);
  return lift > 0 ? vergeOf(section.half, fringe, lift, section.verge.bank, spacing) : null;
}

// citygen/src/core/network.ts
function jointTaper(node, a, b) {
  return node.taper ?? Math.min(60, Math.max(6, Math.abs(a - b) * 8));
}
var SIDEWALK = 3;
var KERB = 0.14;
var STRAIGHT_ON = 0.35;
function roadWalkSides(road) {
  const section = sectionOf(road);
  const both = road.sidewalk ?? section.walk > 0 ? section.walk > 0 ? section.walk : SIDEWALK : 0;
  const sides = walkSides(road, both, section);
  if (road.segment) {
    const { segment: _own, ...rest } = road;
    const extra = sectionOf(rest).half - section.half;
    if (extra > 0.01) {
      for (const k of [0, 1]) if (sides.walk[k] > 0 && road.segment[k === 0 ? "walkLeft" : "walkRight"] === void 0) sides.walk[k] += extra;
    }
  }
  return sides;
}
function cornerOf(road) {
  return sectionOf(road).corner;
}
function kerbStep(side, s) {
  const b = side.bay;
  if (!b || s < b.lo - 1e-6 || s > b.hi + 1e-6) return 0;
  if (s < b.s0) return BAY_WIDTH * (s - b.lo) / Math.max(1e-6, b.s0 - b.lo);
  if (s > b.s1) return BAY_WIDTH * (b.hi - s) / Math.max(1e-6, b.hi - b.s1);
  return BAY_WIDTH;
}
function bayBreaks(side) {
  const b = side.bay;
  return b ? [b.lo, b.s0, b.s1, b.hi] : [];
}
function nodeById(terrain, id) {
  return id === void 0 ? void 0 : terrain.nodes?.find((n) => n.id === id);
}
function nextNodeId(terrain) {
  return (terrain.nodes ?? []).reduce((m, n) => Math.max(m, n.id), 0) + 1;
}
function groundForNode(terrain, x, z) {
  let sum = 0;
  let n = 0;
  for (const [ox, oz] of [
    [0, 0],
    [6, 0],
    [-6, 0],
    [0, 6],
    [0, -6],
    [4, 4],
    [-4, 4],
    [4, -4],
    [-4, -4]
  ]) {
    sum += heightAt(terrain, x + ox, z + oz);
    n++;
  }
  const floor = terrain.seaLevel === void 0 ? -Infinity : terrain.seaLevel + 1.2;
  return Math.max(floor, sum / n);
}
function nodeAt(terrain, x, z, merge = 1, y) {
  const near = (terrain.nodes ?? []).find((n) => Math.hypot(n.x - x, n.z - z) <= merge);
  if (near) return near;
  const node = { id: nextNodeId(terrain), x, z, y: y ?? groundForNode(terrain, x, z) };
  terrain.nodes = [...terrain.nodes ?? [], node];
  return node;
}
function linkRoads(terrain) {
  for (const road of terrain.roads ?? []) {
    if (road.town !== void 0 || road.points.length < 2) continue;
    if (nodeById(terrain, road.from) === void 0) {
      const [x, z] = road.points[0];
      road.from = nodeAt(terrain, x, z, 1, road.pinStart).id;
    }
    if (nodeById(terrain, road.to) === void 0) {
      const [x, z] = road.points[road.points.length - 1];
      road.to = nodeAt(terrain, x, z, 1, road.pinEnd).id;
    }
    const a = nodeById(terrain, road.from);
    const b = nodeById(terrain, road.to);
    road.points[0] = [a.x, a.z];
    road.points[road.points.length - 1] = [b.x, b.z];
  }
}
function roadsAt(terrain, id) {
  const out = [];
  (terrain.roads ?? []).forEach((road, index) => {
    if (road.from === id) out.push({ index, end: 0 });
    if (road.to === id) out.push({ index, end: 1 });
  });
  return out;
}
function armDirection(line, end) {
  const length = line[line.length - 1].s;
  const reach = Math.min(16, length / 3);
  const at = end === 0 ? reach : length - reach;
  const p = pointAt(line, at);
  const o = end === 0 ? line[0] : line[line.length - 1];
  const dx = p.x - o.x;
  const dz = p.z - o.z;
  const len = Math.hypot(dx, dz) || 1;
  return [dx / len, dz / len];
}
function pointAt(line, s) {
  if (s <= 0) return line[0];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    if (b.s >= s) {
      const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
  }
  return line[line.length - 1];
}
function layoutNetwork(terrain) {
  useMapSections(terrain);
  const roads = terrain.roads ?? [];
  const lines = roads.map((road) => roadLine(road));
  const trims = roads.map(() => [0, 0]);
  const walkOn = roads.map(
    () => [
      [true, true],
      [true, true]
    ]
  );
  const walkSide = (arm, side) => (arm.end === 0 ? side : -side) === 1 ? 0 : 1;
  const junctions = [];
  const corners = /* @__PURE__ */ new Map();
  const seams = /* @__PURE__ */ new Set();
  const runsOn = roads.map(() => [null, null]);
  const walkSidesOf = roads.map((road) => roadWalkSides(road));
  const armWalk = (arm, side) => arm.walks[walkSide(arm, side)];
  const armKind = (arm, side) => arm.kinds[walkSide(arm, side)];
  for (const node of terrain.nodes ?? []) {
    const arms = [];
    for (const { index, end } of roadsAt(terrain, node.id)) {
      const line = lines[index];
      if (line.length < 2) continue;
      const road = roads[index];
      const [dx, dz] = armDirection(line, end);
      const section = sectionOf(road);
      const sides = walkSidesOf[index];
      const walk = Math.max(...sides.walk);
      const fringe = walk > 0 ? 0 : shoulderOf(road);
      arms.push({
        road: index,
        end,
        dx,
        dz,
        half: section.half,
        walk,
        walks: [...sides.walk],
        kinds: [...sides.kind],
        fringe,
        lift: liftOf(section, walk, fringe),
        section,
        kind: road.kind,
        class: road.kind === "street" ? road.class : void 0,
        corner: cornerOf(road),
        angle: Math.atan2(dz, dx),
        trim: 0
      });
    }
    if (arms.length === 0) continue;
    for (const arm of arms) if (arm.walk > 0) walkOn[arm.road][arm.end] = [false, false];
    arms.sort((a, b) => a.angle - b.angle);
    const junction = { node, arms, outline: [], corners: [], dirt: arms.every((a) => a.kind === "dirt") };
    junctions.push(junction);
    if (arms.length === 2 && arms[0].road === arms[1].road && closedRing(roads[arms[0].road].points)) {
      junction.seam = true;
      seams.add(arms[0].road);
      walkOn[arms[0].road] = [
        [true, true],
        [true, true]
      ];
      continue;
    }
    let taper = false;
    if (node.joint && arms.length === 2 && arms[0].road !== arms[1].road && arms[0].dx * arms[1].dx + arms[0].dz * arms[1].dz < -0.9) {
      const [a, b] = arms;
      const alike = Math.abs(a.half - b.half) < 0.01 && Math.abs(a.section.inner - b.section.inner) < 0.01 && a.section.median.kind === b.section.median.kind;
      for (const side of [1, -1]) {
        const on = armWalk(a, side) > 0 && armWalk(b, -side) > 0;
        walkOn[a.road][a.end][walkSide(a, side)] = on && alike;
        walkOn[b.road][b.end][walkSide(b, -side)] = on && alike;
      }
      if (alike) {
        junction.seam = true;
        junction.joint = "seam";
        runsOn[a.road][a.end] = { road: b.road, end: b.end };
        runsOn[b.road][b.end] = { road: a.road, end: a.end };
        continue;
      }
      junction.joint = "taper";
      taper = true;
      const length = jointTaper(node, a.half, b.half);
      for (const arm of [a, b]) arm.trim = Math.min(length / 2, lines[arm.road][lines[arm.road].length - 1].s * 0.45);
    }
    if (arms.length === 1) {
      const arm = arms[0];
      const line = lines[arm.road];
      const length = line[line.length - 1].s;
      const trim = node.bulb ? bulbTrim(node.bulb, arm.half) : Infinity;
      const p = trim <= length * 0.45 ? endOf(line, arm.end === 0 ? trim : length - trim) : null;
      const ox = p ? arm.end === 0 ? p.dx : -p.dx : 0;
      const oz = p ? arm.end === 0 ? p.dz : -p.dz : 0;
      const bulb = p ? bulbCurve(node, { x: p.x, z: p.z, dx: ox, dz: oz }, arm.half, node.bulb) : null;
      if (p && bulb) {
        arm.trim = trim;
        trims[arm.road][arm.end] = trim;
        const left = [p.x - oz * arm.half, p.z + ox * arm.half];
        const right = [p.x + oz * arm.half, p.z - ox * arm.half];
        junction.outline.push(right, left, ...bulb);
        const wl = armWalk(arm, 1);
        const wr = armWalk(arm, -1);
        if (wl > 0 && wr > 0) {
          junction.corners.push({ points: [left, ...bulb, right], walk: wl, walkEnd: wr });
          walkOn[arm.road][arm.end] = [true, true];
        }
      }
      continue;
    }
    const pairs = arms.map((a, i) => {
      const b = arms[(i + 1) % arms.length];
      let gap = b.angle - a.angle;
      if (gap <= 0) gap += Math.PI * 2;
      const hit = gap < Math.PI - 0.02 && !taper ? meet(node, a, b) : null;
      const outer = gap > Math.PI + 0.3 && gap < Math.PI * 2 - 0.3 && !taper ? meet(node, a, b, true) : null;
      return { a, b, gap, hit, outer };
    });
    const radiusOf = (a, b) => node.corner ?? (a.corner + b.corner) / 2;
    for (const { a, b, gap, hit } of pairs) {
      if (!hit || taper) continue;
      const radius = Math.PI - gap < STRAIGHT_ON ? 0.5 : radiusOf(a, b);
      a.trim = Math.max(a.trim, hit.t + radius);
      b.trim = Math.max(b.trim, hit.u + radius);
      if (a.walk > 0 || b.walk > 0) {
        const wide = meet(node, { ...a, half: a.half + a.walk }, { ...b, half: b.half + b.walk });
        if (wide) {
          a.trim = Math.max(a.trim, wide.t + 1);
          b.trim = Math.max(b.trim, wide.u + 1);
        }
      }
    }
    for (const arm of arms) {
      const length = lines[arm.road][lines[arm.road].length - 1].s;
      const widest = Math.max(...arms.filter((o) => o !== arm).map((o) => o.half + o.walk));
      if (!taper) arm.trim = Math.min(Math.max(arm.trim, widest * 0.6), length * 0.45, 22);
      trims[arm.road][arm.end] = arm.trim;
    }
    const cornerOfArm = /* @__PURE__ */ new Map();
    corners.set(junction, cornerOfArm);
    const edge = (arm, side) => {
      const line = lines[arm.road];
      const length = line[line.length - 1].s;
      const p = endOf(line, arm.end === 0 ? arm.trim : length - arm.trim);
      const ox = arm.end === 0 ? p.dx : -p.dx;
      const oz = arm.end === 0 ? p.dz : -p.dz;
      return [p.x - oz * arm.half * side, p.z + ox * arm.half * side];
    };
    for (const pair of pairs) {
      const { a, b, hit } = pair;
      const from = edge(a, 1);
      const to = edge(b, -1);
      if (junction.outline.length === 0) junction.outline.push(edge(a, -1));
      junction.outline.push(from);
      const curve = [from];
      if (pair.outer) curve.push([pair.outer.x, pair.outer.z]);
      else if (hit && Math.hypot(hit.x - from[0], hit.z - from[1]) > 0.05) {
        const steps = 8;
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          const u = 1 - t;
          curve.push([u * u * from[0] + 2 * u * t * hit.x + t * t * to[0], u * u * from[1] + 2 * u * t * hit.z + t * t * to[1]]);
        }
      }
      curve.push(to);
      for (const p of curve.slice(1, -1)) junction.outline.push(p);
      if (b !== arms[0]) junction.outline.push(to);
      const wa = armWalk(a, 1);
      const wb = armWalk(b, -1);
      if (wa > 0 && wb > 0) {
        junction.corners.push({ points: curve, walk: wa, walkEnd: wb });
        cornerOfArm.set(a, junction.corners[junction.corners.length - 1]);
        walkOn[a.road][a.end][walkSide(a, 1)] = true;
        walkOn[b.road][b.end][walkSide(b, -1)] = true;
      }
    }
  }
  for (const junction of junctions) junctionCrossings(junction, roads, corners.get(junction));
  const laid = roads.map((road, index) => {
    const [trimStart, trimEnd] = trims[index];
    const from = nodeById(terrain, road.from);
    const to = nodeById(terrain, road.to);
    const [onStart, onEnd] = runsOn[index];
    const samples = markFolds(
      sampleRoad(terrain, road, {
        pinStart: from?.y ?? road.pinStart,
        pinEnd: to?.y ?? road.pinEnd,
        // Level over the whole junction (its asphalt is flat), and a little past.
        // At least a sample step past the edge: the sample straddling the edge must be level too, or
        // the road meets the flat junction a centimetre or two high (a crack seen side on).
        // A loop's seam is no junction, nor a seamless joint: held only at the point itself.
        holdStart: seams.has(index) || onStart ? 0 : trimStart + ROAD_STEP + 0.5,
        holdEnd: seams.has(index) || onEnd ? 0 : trimEnd + ROAD_STEP + 0.5,
        trimStart,
        trimEnd
      })
    );
    const ws = walkSidesOf[index];
    const walk = Math.max(...ws.walk);
    const section = sectionOf(road);
    const sides = ws.walk.map((w, k) => {
      return { walk: w, top: KERB, bay: null };
    });
    const main = sides[1].walk > sides[0].walk ? sides[1] : sides[0];
    return {
      road,
      index,
      ...seams.has(index) ? { closed: true } : {},
      samples,
      trimStart,
      trimEnd,
      half: roadWidth(road) / 2,
      walk,
      shoulder: walk > 0 ? 0 : shoulderOf(road),
      section,
      walkTop: walk > 0 ? main.top : KERB,
      verge: walk > 0 ? null : roadVerge(road, terrain.spacing, walk),
      walkOn: walkOn[index],
      sides,
      runsOn: [!!onStart, !!onEnd]
    };
  });
  runsOn.forEach(
    (ends, index) => ends.forEach((other, end) => {
      if (!other || other.road < index) return;
      const a = laid[index].samples;
      const b = laid[other.road].samples;
      if (a.length < 2 || b.length < 2) return;
      const pa = end === 0 ? a[0] : a[a.length - 1];
      const pb = other.end === 0 ? b[0] : b[b.length - 1];
      const same = end !== other.end;
      let dx = pa.dx + (same ? pb.dx : -pb.dx);
      let dz = pa.dz + (same ? pb.dz : -pb.dz);
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      pa.dx = dx;
      pa.dz = dz;
      pb.dx = same ? dx : -dx;
      pb.dz = same ? dz : -dz;
    })
  );
  laid.forEach((one, index) => {
    const ws = walkSidesOf[index];
    if (!ws.parking[0] && !ws.parking[1]) return;
    const length = one.samples[one.samples.length - 1]?.s ?? 0;
    for (const k of [0, 1]) {
      if (!ws.parking[k] || one.sides[k].walk <= 0) continue;
      const open = (end) => {
        const other = runsOn[index][end];
        if (!other) return false;
        return walkSidesOf[other.road].parking[end !== other.end ? k : 1 - k];
      };
      const os = open(0);
      const oe = open(1);
      const lo = one.trimStart + (os ? 0 : BAY_CLEAR);
      const hi = length - one.trimEnd - (oe ? 0 : BAY_CLEAR);
      const s0 = lo + (os ? 0 : BAY_RAMP);
      const s1 = hi - (oe ? 0 : BAY_RAMP);
      if (s1 - s0 < (os || oe ? BAY_RAMP : BAY_LENGTH)) continue;
      one.sides[k].bay = { lo, s0, s1, hi };
    }
  });
  for (const block of terrain.blocks ?? []) {
    if (block.ground !== "lot") continue;
    for (const way of [...block.entrance ? [block.entrance] : [], ...block.lot?.ways ?? []]) {
      const mouth = lotMouth(laid, way);
      if (!mouth) continue;
      (mouth.laid.drives ??= []).push({ side: mouth.side, s0: mouth.s - LOT_MOUTH / 2, s1: mouth.s + LOT_MOUTH / 2 });
    }
  }
  return { roads: laid, junctions, terrain };
}
var BAY_CLEAR = 3;
var LOT_MOUTH = 7;
function lotMouth(roads, entrance) {
  let best = null;
  for (const laid of roads) {
    if (laid.walk <= 0 || laid.road.town !== void 0) continue;
    const samples = trimmedSamples(laid);
    if (samples.length < 2) continue;
    const s0 = samples[0].s;
    const s1 = samples[samples.length - 1].s;
    if (s1 - s0 < LOT_MOUTH + 4) continue;
    for (const p of samples) {
      const d = Math.hypot(p.x - entrance[0], p.z - entrance[1]);
      if (d > laid.half + laid.walk + 6 || best && d >= best.d) continue;
      const cross2 = p.dx * (entrance[1] - p.z) - p.dz * (entrance[0] - p.x);
      const side = cross2 > 0 ? 1 : -1;
      if (laid.sides?.[side === 1 ? 0 : 1]?.walk === 0) continue;
      const s = Math.min(s1 - LOT_MOUTH / 2 - 2, Math.max(s0 + LOT_MOUTH / 2 + 2, p.s + (entrance[0] - p.x) * p.dx + (entrance[1] - p.z) * p.dz));
      best = { laid, side, s, d };
    }
  }
  return best ? { laid: best.laid, side: best.side, s: best.s } : null;
}
function crossingBand(walk) {
  const from = Math.min(0.5, walk * 0.2);
  return [from, Math.max(from + 1.5, walk - 0.3)];
}
function junctionCrossings(junction, roads, cornerOfArm) {
  const { node, arms } = junction;
  if (junction.seam || arms.length < 3 || !cornerOfArm) return;
  const n = arms.length;
  const crossings = [];
  arms.forEach((arm, i) => {
    const road = roads[arm.road];
    const left = cornerOfArm.get(arm);
    const right = cornerOfArm.get(arms[(i - 1 + n) % n]);
    const own = arm.end === 0 ? road.crossStart : road.crossEnd;
    const auto = arm.section.crossings && arm.section.use !== "legacy" && (!!left || !!right);
    if (!(own ?? auto) || !left && !right || arm.walk <= 0) return;
    const along2 = (p) => (p[0] - node.x) * arm.dx + (p[1] - node.z) * arm.dz;
    const neighbours = [left ? arms[(i + 1) % n] : null, right ? arms[(i - 1 + n) % n] : null].filter((o) => !!o && Math.abs(o.dx * arm.dx + o.dz * arm.dz) < 0.9);
    if (neighbours.length === 0) return;
    const walk = Math.min(...neighbours.map((o) => o.walk));
    const [p0, p1] = crossingBand(walk);
    const kerb = Math.max(0, ...neighbours.map((o) => cornerKerbLine(arm, o)));
    const c0 = kerb + p0;
    const c1 = Math.min(kerb + p1, Math.max(c0 + 1.5, arm.trim));
    crossings.push({ road: arm.road, end: arm.end, c0, c1 });
    for (const corner of [left, right]) {
      if (!corner) continue;
      const pts = corner.points;
      let s = 0;
      const hits = [];
      for (let j = 0; j + 1 < pts.length; j++) {
        const p = pts[j];
        const q = pts[j + 1];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const ap = along2(p);
        const aq = along2(q);
        for (const c of [c0, c1]) if ((ap - c) * (aq - c) <= 0 && Math.abs(aq - ap) > 1e-9) hits.push(s + len * (c - ap) / (aq - ap));
        s += len;
      }
      if (hits.length === 0) continue;
      const lo = Math.min(...hits);
      const hi = Math.max(...hits);
      const span = hits.length >= 2 ? [lo, hi] : corner === left ? [0, hi] : [lo, s];
      (corner.ramps ??= []).push(span);
    }
  });
  if (crossings.length) junction.crossings = crossings;
}
function cornerKerbLine(arm, other) {
  const cos = Math.abs(arm.dx * other.dx + arm.dz * other.dz);
  const sin = Math.sqrt(Math.max(1e-6, 1 - cos * cos));
  return other.half / sin;
}
var BULB_FILLET = 5;
var MIN_BULB = 8;
function bulbTrim(radius, half) {
  const r = Math.max(radius, half + 2);
  return Math.sqrt((r + BULB_FILLET) ** 2 - half ** 2) + 1;
}
function bulbCurve(node, end, half, radius) {
  if (radius < MIN_BULB) return null;
  const r = Math.max(radius, half + 2);
  const k = BULB_FILLET;
  const lx = -end.dz;
  const lz = end.dx;
  const ea = (end.x - node.x) * end.dx + (end.z - node.z) * end.dz;
  const eb = (end.x - node.x) * lx + (end.z - node.z) * lz;
  if (ea <= r * 0.5) return null;
  const smin = (p, q) => {
    const h = Math.max(k - Math.abs(p - q), 0) / k;
    return Math.min(p, q) - h * h * k / 4;
  };
  const sdf = (a, b) => smin(Math.hypot(a, b) - r, Math.max(Math.abs(b - eb) - half, -a));
  const from = Math.atan2(eb + half, ea);
  const until = Math.atan2(eb - half, ea) + Math.PI * 2;
  const sweep = until - from;
  const steps = Math.max(24, Math.ceil(sweep * r / 1.2));
  const points = [];
  for (let i = 1; i < steps; i++) {
    const th = from + sweep * i / steps;
    const ca = Math.cos(th);
    const sb = Math.sin(th);
    let lo = 0;
    let hi = ea + r + half;
    for (let it = 0; it < 40; it++) {
      const mid = (lo + hi) / 2;
      if (sdf(ca * mid, sb * mid) < 0) lo = mid;
      else hi = mid;
    }
    points.push([node.x + end.dx * ca * lo + lx * sb * lo, node.z + end.dz * ca * lo + lz * sb * lo]);
  }
  return points;
}
function meet(node, a, b, behind = false) {
  const px = node.x - a.dz * a.half;
  const pz = node.z + a.dx * a.half;
  const qx = node.x + b.dz * b.half;
  const qz = node.z - b.dx * b.half;
  const det = a.dx * -b.dz - a.dz * -b.dx;
  if (Math.abs(det) < 1e-6) return null;
  const rx = qx - px;
  const rz = qz - pz;
  const t = (rx * -b.dz - rz * -b.dx) / det;
  const u = (a.dx * rz - a.dz * rx) / det;
  if (behind) {
    if (Math.abs(t) > a.half * 3 || Math.abs(u) > b.half * 3) return null;
    return { x: px + a.dx * t, z: pz + a.dz * t, t, u };
  }
  if (t < -0.01 || u < -0.01) return null;
  return { x: px + a.dx * t, z: pz + a.dz * t, t: Math.max(0, t), u: Math.max(0, u) };
}
function endOf(line, s) {
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    if (b.s >= s) {
      const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: a.dx, dz: a.dz };
    }
  }
  return line[line.length - 1];
}
function trimmedSamples(laid) {
  const { samples, trimStart, trimEnd } = laid;
  if (samples.length < 2) return [];
  const length = samples[samples.length - 1].s;
  const s0 = trimStart;
  const s1 = length - trimEnd;
  if (s1 - s0 < 0.2) return [];
  const at = (s) => {
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      if (b.s >= s) {
        const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: a.dx, dz: a.dz, s, y: a.y + (b.y - a.y) * t, ...foldsBetween(a, b) };
      }
    }
    return samples[samples.length - 1];
  };
  if (laid.closed) return [...samples];
  const open = laid.runsOn ?? [false, false];
  const out = [open[0] && s0 <= 1e-6 ? samples[0] : at(s0)];
  for (const p of samples) if (p.s > s0 + 0.1 && p.s < s1 - 0.1) out.push(p);
  out.push(open[1] && s1 >= length - 1e-6 ? samples[samples.length - 1] : at(s1));
  return out;
}
function nearestOnLine(line, x, z) {
  let best = { s: 0, d: Infinity };
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / len2));
    const d = Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
    if (d < best.d) best = { s: a.s + (b.s - a.s) * t, d };
  }
  return best;
}
function foldsBetween(a, b) {
  const left = Math.min(a.left ?? Infinity, b.left ?? Infinity);
  const right = Math.min(a.right ?? Infinity, b.right ?? Infinity);
  return { ...Number.isFinite(left) ? { left } : {}, ...Number.isFinite(right) ? { right } : {} };
}
function sampleAt(samples, s) {
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (b.s >= s) {
      const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: a.dx, dz: a.dz, s, y: a.y + (b.y - a.y) * t, ...foldsBetween(a, b) };
    }
  }
  return samples[samples.length - 1];
}
function medianCuts(laid, junctionAt) {
  const out = [];
  if (laid.samples.length < 2) return out;
  const length = laid.samples[laid.samples.length - 1].s;
  for (const end of [0, 1]) {
    const id = end === 0 ? laid.road.from : laid.road.to;
    const junction = id === void 0 ? void 0 : junctionAt(id);
    for (const z of junction?.crossings ?? []) if (z.road === laid.index && z.end === end) out.push(end === 0 ? [z.c0, z.c1] : [length - z.c1, length - z.c0]);
  }
  for (const c of laid.road.crossings ?? []) out.push([c - 1.5, c + 1.5]);
  return out;
}
function junctionShoulder(junction) {
  return junction.dirt ? 0 : Math.max(0, ...junction.arms.map((a) => a.walk > 0 ? 0 : a.fringe));
}
function junctionVerge(junction, spacing) {
  const raised = junction.arms.filter((a) => a.lift > 0);
  if (junction.dirt || raised.length === 0 || junction.arms.some((a) => a.walk > 0)) return null;
  const fringe = junctionShoulder(junction);
  if (fringe <= 0) return null;
  const lowest = raised.reduce((a, b) => b.lift < a.lift ? b : a);
  const lift = lowest.lift;
  const bank = lowest.section.verge.bank;
  return vergeOf(0, fringe, lift, bank, spacing);
}
function junctionVerges(junction, spacing) {
  const lowest = junctionVerge(junction, spacing);
  if (!lowest) return null;
  const { node, outline } = junction;
  const n = outline.length;
  const mouth = junctionMouths(junction);
  const fringe = junctionShoulder(junction);
  const armAt = /* @__PURE__ */ new Map();
  for (let i = 0; i < n; i++) {
    if (!mouth[i]) continue;
    const a = outline[i];
    const b = outline[(i + 1) % n];
    const mx = (a[0] + b[0]) / 2 - node.x;
    const mz = (a[1] + b[1]) / 2 - node.z;
    const d = Math.hypot(mx, mz) || 1;
    let best;
    let score = -Infinity;
    for (const arm of junction.arms) {
      const dot = (arm.dx * mx + arm.dz * mz) / d;
      if (dot > score) {
        score = dot;
        best = arm;
      }
    }
    if (best) armAt.set(i, best);
  }
  if (armAt.size === 0) return outline.map(() => lowest);
  const along2 = [0];
  for (let i = 1; i <= n; i++) along2.push(along2[i - 1] + Math.hypot(outline[i % n][0] - outline[i - 1][0], outline[i % n][1] - outline[i - 1][1]));
  const total = along2[n];
  const own = (arm) => ({ lift: Math.max(0, arm.lift), bank: arm.section.verge.bank });
  return outline.map((_, k) => {
    let back = Infinity;
    let before;
    let ahead = Infinity;
    let after;
    for (const [i, arm] of armAt) {
      const end = (i + 1) % n;
      const db = ((along2[k] - along2[end]) % total + total) % total;
      if (db < back) {
        back = db;
        before = arm;
      }
      const da = ((along2[i] - along2[k]) % total + total) % total;
      if (da < ahead) {
        ahead = da;
        after = arm;
      }
    }
    const p = own(before);
    const q = own(after);
    const t = back + ahead > 1e-6 ? back / (back + ahead) : 0;
    const e = t * t * (3 - 2 * t);
    return vergeOf(0, fringe, p.lift + (q.lift - p.lift) * e, p.bank + (q.bank - p.bank) * e, spacing);
  });
}
function bridgeRuns(samples) {
  const runs = [];
  for (let i = 0; i < samples.length; ) {
    if (!samples[i].bridge) {
      i++;
      continue;
    }
    let j = i;
    while (j < samples.length && samples[j].bridge) j++;
    runs.push(samples.slice(Math.max(0, i - 3), Math.min(samples.length, j + 3)));
    i = j;
  }
  return runs;
}
var RAILING = 1.1;
var ROADSIDE = {
  /** A drop this deep (metres) off the edge gets a guard rail. */
  railDrop: 2.2,
  /** Metres past the rail's line the ground is looked at for that drop. */
  railProbe: [3.5, 6, 9],
  /** A bend tighter than this (radius, metres) gets a rail on its outside, and chevrons. */
  railRadius: 55,
  chevronRadius: 75,
  /** Metres between reflector posts, and between chevrons through a bend. */
  postEvery: 50,
  chevronEvery: 14,
  /** Rails run on this far past where they are needed, and past a bridge's ends. */
  railRunOn: 12
};
function quietPoint(road, index) {
  const p = road.points[index];
  return !!p && (road.quiet ?? []).some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.05);
}
function quietStretches(laid) {
  const road = laid.road;
  if (!road.quiet?.length || laid.samples.length < 2) return [];
  const along2 = road.points.map((p) => nearestOnLine(laid.samples, p[0], p[1]).s);
  const out = [];
  for (let i = 1; i < road.points.length - 1; i++) {
    if (!quietPoint(road, i)) continue;
    out.push([(along2[i - 1] + along2[i]) / 2, (along2[i] + along2[i + 1]) / 2]);
  }
  return out;
}
function modeSetting(mode) {
  return mode === "always" ? "on" : mode === "none" ? "off" : void 0;
}
function roadsideSetting(road, what, side) {
  return road[`${what}${side === 1 ? "Left" : "Right"}`];
}
function roadsideOf(terrain, laid) {
  const out = { rails: [], posts: [], chevrons: [] };
  if (laid.shoulder <= 0) return out;
  const samples = trimmedSamples(laid);
  const n = samples.length;
  if (n < 6) return out;
  const edgeOut = laid.half + laid.shoulder * 0.7;
  const bendAt = samples.map((_, i) => {
    const a = samples[Math.max(0, i - 5)];
    const b = samples[Math.min(n - 1, i + 5)];
    const cross2 = a.dx * b.dz - a.dz * b.dx;
    const dot = a.dx * b.dx + a.dz * b.dz;
    const angle = Math.atan2(cross2, dot);
    const run = Math.max(1, b.s - a.s);
    return { radius: Math.abs(angle) > 1e-4 ? run / Math.abs(angle) : Infinity, turn: angle > 0 ? 1 : -1 };
  });
  const nearBridge = (i) => {
    for (let k = Math.max(0, i - 6); k <= Math.min(n - 1, i + 6); k++) if (samples[k].bridge) return true;
    return false;
  };
  const length = samples[n - 1].s - samples[0].s;
  const clear = (p) => p.s - samples[0].s > 6 && samples[n - 1].s - p.s > 6 && length > 20;
  const quiet = quietStretches(laid);
  for (const side of [1, -1]) {
    const driveway = (p) => {
      const x = p.x - p.dz * side * edgeOut;
      const z = p.z + p.dx * side * edgeOut;
      const px = p.x - p.dz * side * (laid.half + laid.shoulder + 0.4);
      const pz = p.z + p.dx * side * (laid.half + laid.shoulder + 0.4);
      return false;
    };
    const setting = roadsideSetting(laid.road, "rails", side) ?? modeSetting(laid.section.barriers[side === 1 ? "left" : "right"]);
    const kind = barrierKindOf(laid.road, side, laid.section);
    const needs = samples.map((p, i) => {
      if (setting === "off" || !clear(p) || p.bridge || driveway(p)) return false;
      if (setting === "on") return true;
      const bend = bendAt[i];
      if (bend.radius < ROADSIDE.railRadius && bend.turn === -side) return true;
      if (nearBridge(i)) return true;
      for (const out2 of ROADSIDE.railProbe) {
        const gx = p.x - p.dz * side * (edgeOut + out2);
        const gz = p.z + p.dx * side * (edgeOut + out2);
        if (p.y - heightAt(terrain, gx, gz) > ROADSIDE.railDrop) return true;
      }
      return false;
    });
    const reach = Math.round(ROADSIDE.railRunOn / 2);
    const want = needs.map((_, i) => {
      const p = samples[i];
      if (!clear(p) || p.bridge || driveway(p) || quiet.some(([a, b]) => p.s >= a && p.s <= b)) return false;
      for (let k = Math.max(0, i - reach); k <= Math.min(n - 1, i + reach); k++) if (needs[k]) return true;
      return false;
    });
    let run = [];
    const flush = () => {
      if (run.length >= 4) {
        const at = run.map((i) => samples[i]);
        out.rails.push({
          side,
          kind,
          points: at.map((p) => {
            const [x, z] = acrossRoad(p, side * edgeOut);
            return [x, p.y, z];
          }),
          dx: at.map((p) => p.dx),
          dz: at.map((p) => p.dz)
        });
      }
      run = [];
    };
    want.forEach((w, i) => {
      if (w) run.push(i);
      else flush();
    });
    flush();
    const offset = side === 1 ? 0 : ROADSIDE.postEvery / 2;
    for (let i = 0; i < n; i++) {
      const p = samples[i];
      if (!clear(p) || p.bridge || want[i] || driveway(p)) continue;
      const along2 = p.s - samples[0].s + offset;
      const prev = i > 0 ? samples[i - 1].s - samples[0].s + offset : -1;
      if (Math.floor(along2 / ROADSIDE.postEvery) === Math.floor(prev / ROADSIDE.postEvery)) continue;
      if (laid.verge) {
        const [x2, z2] = acrossRoad(p, side * (laid.verge.top - 0.3));
        out.posts.push({ at: [x2, p.y - 0.02, z2], dx: p.dx, dz: p.dz });
        continue;
      }
      const [x, z] = acrossRoad(p, side * (laid.half + laid.shoulder + 0.4));
      out.posts.push({ at: [x, heightAt(terrain, x, z), z], dx: p.dx, dz: p.dz });
    }
  }
  let last = -Infinity;
  for (let i = 0; i < n; i++) {
    const p = samples[i];
    const bend = bendAt[i];
    if (!clear(p) || p.bridge || bend.radius >= ROADSIDE.chevronRadius || p.s - last < ROADSIDE.chevronEvery) continue;
    const side = -bend.turn;
    const cx = p.x - p.dz * side * (laid.half + laid.shoulder + 1.2);
    const cz = p.z + p.dx * side * (laid.half + laid.shoulder + 1.2);
    const x = p.x - p.dz * side * (laid.half + laid.shoulder + 1.2);
    const z = p.z + p.dx * side * (laid.half + laid.shoulder + 1.2);
    out.chevrons.push({ at: [x, heightAt(terrain, x, z), z], dx: p.dx, dz: p.dz, turn: bend.turn });
    last = p.s;
  }
  return out;
}
var RAIL_TOP = 0.78;
var RAMP_LENGTH = 3;
var RAMP_FOOT = 0.015;
var DRIVE_TAPER = 1.5;
function driveBreaks(laid, side) {
  return (laid.drives ?? []).filter((d) => d.side === side).flatMap((d) => [d.s0 - DRIVE_TAPER, d.s0, d.s1, d.s1 + DRIVE_TAPER, ...d.core ?? []]);
}
function withDriveBreaks(laid, samples, side) {
  const breaks = [...driveBreaks(laid, side), ...laid.sides ? bayBreaks(laid.sides[side === 1 ? 0 : 1]) : []];
  if (breaks.length === 0 || samples.length < 2) return [...samples];
  const s0 = samples[0].s;
  const s1 = samples[samples.length - 1].s;
  const extra = breaks.filter((b) => b > s0 + 0.05 && b < s1 - 0.05 && !samples.some((p) => Math.abs(p.s - b) < 0.05)).map((b) => sampleAt(samples, b));
  return [...samples, ...extra].sort((a, b) => a.s - b.s);
}
function kerbTops(laid, samples, side, tops) {
  const drives = (laid.drives ?? []).filter((d) => d.side === side);
  if (drives.length === 0) return [...tops];
  return samples.map((p, k) => {
    let t = 1;
    for (const d of drives) {
      const out = Math.max(d.s0 - p.s, p.s - d.s1, 0);
      t = Math.min(t, out / DRIVE_TAPER);
    }
    const top = tops[k];
    return Math.min(top, RAMP_FOOT + (top - RAMP_FOOT) * Math.min(1, Math.max(0, t)));
  });
}
function walkTops(laid, samples, side, first = samples[0]?.s ?? 0, last = samples[samples.length - 1]?.s ?? 0) {
  const k = side === 1 ? 0 : 1;
  return samples.map((p) => {
    let t = 1;
    if (!laid.walkOn[0][k]) t = Math.min(t, (p.s - first) / RAMP_LENGTH);
    if (!laid.walkOn[1][k]) t = Math.min(t, (last - p.s) / RAMP_LENGTH);
    return RAMP_FOOT + (KERB - RAMP_FOOT) * Math.min(1, Math.max(0, t));
  });
}
function junctionMouths(junction) {
  const { node, outline } = junction;
  const n = outline.length;
  return outline.map((a, i) => {
    const b = outline[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const mx = (a[0] + b[0]) / 2 - node.x;
    const mz = (a[1] + b[1]) / 2 - node.z;
    const md = Math.hypot(mx, mz) || 1;
    return junction.arms.some((arm) => Math.abs(len - arm.half * 2) < 0.6 && (mx * arm.dx + mz * arm.dz) / md > 0.9 && Math.abs(((b[0] - a[0]) * arm.dx + (b[1] - a[1]) * arm.dz) / len) < 0.25);
  });
}
function junctionEdges(junction) {
  const { node, outline } = junction;
  const n = outline.length;
  const mouth = junctionMouths(junction);
  const normal = outline.map((a, i) => {
    const b = outline[(i + 1) % n];
    let nx = b[1] - a[1];
    let nz = -(b[0] - a[0]);
    const d = Math.hypot(nx, nz) || 1;
    nx /= d;
    nz /= d;
    if (nx * ((a[0] + b[0]) / 2 - node.x) + nz * ((a[1] + b[1]) / 2 - node.z) < 0) {
      nx = -nx;
      nz = -nz;
    }
    return [nx, nz];
  });
  const corner = outline.map((p, i) => {
    const prev = (i - 1 + n) % n;
    const across = mouth[prev] ? outline[prev] : mouth[i] ? outline[(i + 1) % n] : null;
    if (across) {
      const dx = p[0] - across[0];
      const dz = p[1] - across[1];
      const d2 = Math.hypot(dx, dz) || 1;
      return [dx / d2, dz / d2];
    }
    let x = 0;
    let z = 0;
    if (!mouth[prev]) {
      x += normal[prev][0];
      z += normal[prev][1];
    }
    if (!mouth[i]) {
      x += normal[i][0];
      z += normal[i][1];
    }
    const d = Math.hypot(x, z) || 1;
    return [x / d, z / d];
  });
  const out = [];
  for (let i = 0; i < n; i++) {
    if (mouth[i]) continue;
    const j = (i + 1) % n;
    out.push({ a: outline[i], b: outline[j], ca: corner[i], cb: corner[j], i, j });
  }
  return out;
}

// citygen/src/core/polygon.ts
function signedArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return a / 2;
}
function insidePolygon(poly, x, z) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
function distanceToOutline(poly, x, z) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const [bx, bz] = poly[i];
    const ex = bx - ax;
    const ez = bz - az;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / len2));
    best = Math.min(best, Math.hypot(x - (ax + ex * t), z - (az + ez * t)));
  }
  return best;
}

// citygen/src/core/parking-lot.ts
var LOT_CAR_BAY = [2.6, 5.2];
var LOT_DEFAULTS = { bay: LOT_CAR_BAY, angle: 90, islands: true, lamps: true };
function lotAisle(settings) {
  if (settings.aisle !== void 0) return settings.aisle;
  return (settings.angle ?? 90) === 90 ? 7 : 4.5;
}
var MARGIN = 0.4;
var ISLAND = 2.2;
var ISLAND_IN = 0.3;
var LOT_GATE = 7;
var GATE_CLEAR = 1.2;
function layoutLot(outline, settings = {}, gates = [], sides = outline) {
  const out = { lines: [], islands: [], lamps: [], bays: [] };
  if (outline.length < 3) return out;
  const [w, d] = settings.bay ?? LOT_DEFAULTS.bay;
  const angle = settings.angle ?? LOT_DEFAULTS.angle;
  const aisle = Math.max(3, lotAisle(settings));
  const islands = settings.islands ?? LOT_DEFAULTS.islands;
  const lamps = settings.lamps ?? LOT_DEFAULTS.lamps;
  if (w < 1 || d < 2) return out;
  const theta = angle * Math.PI / 180;
  const sin = Math.sin(theta);
  const cos = Math.abs(Math.cos(theta)) < 1e-9 ? 0 : Math.cos(theta);
  const depth = d * sin;
  const along2 = w / sin;
  const lean = d * cos;
  const side = longest(sides);
  const [ax, az] = side.a;
  const ux = side.dx;
  const uz = side.dz;
  const vx = -uz;
  const vz = ux;
  const toWorld = (u, v2) => [ax + ux * u + vx * v2, az + uz * u + vz * v2];
  const local = outline.map(([x, z]) => [(x - ax) * ux + (z - az) * uz, (x - ax) * vx + (z - az) * vz]);
  const vMin = Math.min(...local.map((p) => p[1])) + MARGIN;
  const vMax = Math.max(...local.map((p) => p[1])) - MARGIN;
  const room = vMax - vMin;
  if (room < depth + aisle) return out;
  const strips = [];
  let v = vMin;
  strips.push({ v0: v, v1: v + depth, rows: [{ v0: v, v1: v + depth, facing: 1 }] });
  v += depth + aisle;
  while (v + 2 * depth + aisle <= vMax + 1e-6) {
    strips.push({
      v0: v,
      v1: v + 2 * depth,
      rows: [
        { v0: v, v1: v + depth, facing: -1 },
        { v0: v + depth, v1: v + 2 * depth, facing: 1 }
      ]
    });
    v += 2 * depth + aisle;
  }
  if (v + depth <= vMax + 1e-6) {
    strips.push({ v0: v, v1: v + depth, rows: [{ v0: v, v1: v + depth, facing: -1 }] });
    v += depth;
  } else v -= aisle;
  const shift = Math.max(0, vMax - v) / 2;
  for (const s of strips) {
    s.v0 += shift;
    s.v1 += shift;
    for (const r of s.rows) {
      r.v0 += shift;
      r.v1 += shift;
    }
  }
  const ways = gates.map((g) => gateFrame(outline, g));
  const inGate = (x, z, reach) => ways.some((g) => {
    const a = (x - g.at[0]) * g.tx + (z - g.at[1]) * g.tz;
    const n = (x - g.at[0]) * g.nx + (z - g.at[1]) * g.nz;
    return Math.abs(a) < LOT_GATE / 2 + GATE_CLEAR && n > -1 && n < reach;
  });
  const gateReach = depth + MARGIN + shift + 1.5;
  const clear = (x, z) => insidePolygon(outline, x, z) && distanceToOutline(outline, x, z) > MARGIN - 0.15;
  const endAisle = Math.max(aisle, 6);
  const doubles = strips.filter((s) => s.rows.length === 2);
  for (const strip of strips) {
    const span = spanAt(local, strip.v0 + 0.01, strip.v1 - 0.01);
    if (!span) continue;
    const u0 = span[0] + MARGIN + endAisle;
    const u1 = span[1] - MARGIN - endAisle;
    const island = islands ? ISLAND : 0;
    const b0 = u0 + island;
    const b1 = u1 - island - lean;
    const n = Math.floor((b1 - b0) / along2 + 1e-6);
    if (n < 2) continue;
    const start = b0 + (b1 - b0 - n * along2) / 2;
    const ends = islands ? [
      { u0: start - island, u1: start },
      { u0: start + n * along2 + lean, u1: start + n * along2 + lean + island }
    ] : [];
    const lit = lamps && (doubles.length === 0 || doubles.indexOf(strip) % 2 === 0);
    for (const e of ends) {
      const ring = [toWorld(e.u0, strip.v0 + ISLAND_IN), toWorld(e.u1, strip.v0 + ISLAND_IN), toWorld(e.u1, strip.v1 - ISLAND_IN), toWorld(e.u0, strip.v1 - ISLAND_IN)];
      if (ring.some(([x, z]) => !clear(x, z) || inGate(x, z, gateReach))) continue;
      out.islands.push(ring);
      if (lit) {
        const mid = toWorld((e.u0 + e.u1) / 2, (strip.v0 + strip.v1) / 2);
        const sign = e.u0 < start ? 1 : -1;
        out.lamps.push({ at: mid, yaw: Math.atan2(ux * sign, uz * sign) });
      }
    }
    if (!islands && lit)
      for (const [u, sign] of [
        [start - 0.6, 1],
        [start + n * along2 + lean + 0.6, -1]
      ]) {
        const back = strip.rows.length === 2 ? strip.rows[0].v1 : strip.rows[0].facing === 1 ? strip.v0 + 0.3 : strip.v1 - 0.3;
        const at = toWorld(u, back);
        if (clear(at[0], at[1]) && !inGate(at[0], at[1], gateReach)) out.lamps.push({ at, yaw: Math.atan2(ux * sign, uz * sign) });
      }
    const kept = strip.rows.map((row) => {
      const vb = row.facing === 1 ? row.v0 : row.v1;
      const vf = row.facing === 1 ? row.v1 : row.v0;
      const keep = [];
      for (let k = 0; k < n; k++) {
        const ub = start + k * along2;
        const corners = [toWorld(ub, vb), toWorld(ub + along2, vb), toWorld(ub + along2 + lean, vf), toWorld(ub + lean, vf)];
        const ok = corners.every(([x, z]) => clear(x, z)) && !corners.some(([x, z]) => inGate(x, z, gateReach));
        keep.push(ok);
        if (!ok) continue;
        const mid = toWorld(ub + along2 / 2 + lean / 2, (vb + vf) / 2);
        const fx = -(ux * lean + vx * (vf - vb));
        const fz = -(uz * lean + vz * (vf - vb));
        out.bays.push({ at: mid, yaw: Math.atan2(fx, fz) });
      }
      for (let k = 0; k <= n; k++) {
        if (!keep[k - 1] && !keep[k]) continue;
        const ub = start + k * along2;
        out.lines.push([toWorld(ub, vb), toWorld(ub + lean, vf)]);
      }
      return { keep, vb };
    });
    const vline = kept[0].vb;
    let from = -1;
    for (let k = 0; k <= n; k++) {
      const on = k < n && kept.some((r) => r.keep[k]);
      if (on && from < 0) from = k;
      if (!on && from >= 0) {
        out.lines.push([toWorld(start + from * along2, vline), toWorld(start + k * along2, vline)]);
        from = -1;
      }
    }
  }
  return out;
}
function longest(outline) {
  let best = 0;
  let most = -1;
  for (let i = 0; i < outline.length; i++) {
    const a2 = outline[i];
    const b2 = outline[(i + 1) % outline.length];
    const len = Math.hypot(b2[0] - a2[0], b2[1] - a2[1]);
    if (len > most) {
      most = len;
      best = i;
    }
  }
  const a = outline[best];
  const b = outline[(best + 1) % outline.length];
  return { a, dx: (b[0] - a[0]) / most, dz: (b[1] - a[1]) / most };
}
function intervalAt(local, v) {
  const xs = [];
  for (let i = 0; i < local.length; i++) {
    const a = local[i];
    const b = local[(i + 1) % local.length];
    if (a[1] <= v && b[1] > v || b[1] <= v && a[1] > v) xs.push(a[0] + (v - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
  }
  xs.sort((p, q) => p - q);
  let best = null;
  for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
  return best;
}
function spanAt(local, v0, v1) {
  let lo = -Infinity;
  let hi = Infinity;
  const vs = [v0, v1, (v0 + v1) / 2, ...local.map((p) => p[1]).filter((v) => v > v0 && v < v1)];
  for (const v of vs) {
    const span = intervalAt(local, v);
    if (!span) return null;
    lo = Math.max(lo, span[0]);
    hi = Math.min(hi, span[1]);
  }
  return hi > lo ? [lo, hi] : null;
}
function gateFrame(outline, at) {
  let best = 0;
  let near = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a2 = outline[i];
    const b2 = outline[(i + 1) % outline.length];
    const dx = b2[0] - a2[0];
    const dz = b2[1] - a2[1];
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((at[0] - a2[0]) * dx + (at[1] - a2[1]) * dz) / l2));
    const d = Math.hypot(a2[0] + dx * t - at[0], a2[1] + dz * t - at[1]);
    if (d < near) {
      near = d;
      best = i;
    }
  }
  const a = outline[best];
  const b = outline[(best + 1) % outline.length];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const tx = (b[0] - a[0]) / l;
  const tz = (b[1] - a[1]) / l;
  return { at: [at[0], at[1]], tx, tz, nx: -tz, nz: tx };
}
function insetRing(ring, by) {
  const n = ring.length;
  const lines = ring.map((a, i) => {
    const b = ring[(i + 1) % n];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dx = (b[0] - a[0]) / l;
    const dz = (b[1] - a[1]) / l;
    return { x: a[0] - dz * by, z: a[1] + dx * by, dx, dz };
  });
  return ring.map((p, i) => {
    const a = lines[(i - 1 + n) % n];
    const b = lines[i];
    const den = a.dx * b.dz - a.dz * b.dx;
    if (Math.abs(den) < 1e-9) return [b.x, b.z];
    const t = ((b.x - a.x) * b.dz - (b.z - a.z) * b.dx) / den;
    return [a.x + a.dx * t, a.z + a.dz * t];
  });
}

// citygen/src/core/noise.ts
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// citygen/src/core/blocks.ts
var DISTRICTS = ["downtown", "shops", "suburb", "industrial", "park", "empty"];
function blockGround(record) {
  if (!record) return "none";
  if (record.ground) return record.ground;
  return pavedDistrict(record.district) ? "paving" : "none";
}
function drawnBlock(record) {
  return blockGround(record) !== "none";
}
var LOT_ENTRANCE = 7;
var LOT_ISLAND_TOP = 0.2;
function simplifyOutline(outline, tolerance = 0.25) {
  const n = outline.length;
  if (n <= 3) return outline.map((p) => [p[0], p[1]]);
  const keep = outline.map(() => true);
  let kept = n;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < n && kept > 3; i++) {
      if (!keep[i]) continue;
      let p = (i - 1 + n) % n;
      while (!keep[p]) p = (p - 1 + n) % n;
      let q = (i + 1) % n;
      while (!keep[q]) q = (q + 1) % n;
      if (p === q) continue;
      const a = outline[p];
      const b = outline[q];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6) continue;
      let ok = true;
      for (let k = (p + 1) % n; ok && k !== q; k = (k + 1) % n) {
        const c = outline[k];
        const along2 = ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[1]) * (b[1] - a[1])) / (len * len);
        const d = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / len;
        if (d > tolerance || along2 < -0.01 || along2 > 1.01) ok = false;
      }
      if (ok) {
        keep[i] = false;
        kept--;
        changed = true;
      }
    }
  }
  return outline.filter((_, i) => keep[i]).map((p) => [p[0], p[1]]);
}
function lotWays(record) {
  return [...record.entrance ? [record.entrance] : [], ...record.lot?.ways ?? []];
}
function lotGates(layout, record) {
  const out = [];
  for (const way of lotWays(record)) {
    const mouth = lotMouth(layout.roads, way);
    if (!mouth) continue;
    const { laid, side, s } = mouth;
    const walk = laid.sides?.[side === 1 ? 0 : 1]?.walk ?? laid.walk;
    out.push(acrossRoad(sampleAt(trimmedSamples(laid), s), side * (laid.half + walk)));
  }
  return out;
}
function blockLotLayout(block, record, layout) {
  return layoutLot(block.outline, record.lot ?? {}, lotGates(layout, record), simplifyOutline(block.outline));
}
var MAX_AREA = 9e4;
var MIN_AREA = 120;
function findBlocks(terrain, layout = layoutNetwork(terrain)) {
  const roads = terrain.roads ?? [];
  const lines = roads.map((road) => roadLine(road));
  const halfOf = (r, back) => r * 2 + (back ? 1 : 0);
  const origin = (h) => h % 2 === 0 ? roads[h >> 1].from : roads[h >> 1].to;
  const dest = (h) => h % 2 === 0 ? roads[h >> 1].to : roads[h >> 1].from;
  const out = /* @__PURE__ */ new Map();
  for (const junction of layout.junctions) {
    out.set(
      junction.node.id,
      junction.arms.map((arm) => ({ h: halfOf(arm.road, arm.end === 1), angle: arm.angle }))
    );
  }
  const next = (h) => {
    const v = dest(h);
    if (v === void 0) return null;
    const list = out.get(v);
    if (!list || list.length === 0) return null;
    const twin = h ^ 1;
    const i = list.findIndex((o) => o.h === twin);
    if (i < 0) return null;
    return list[(i - 1 + list.length) % list.length].h;
  };
  const usable = (r) => roads[r] !== void 0 && roads[r].town === void 0 && roads[r].from !== void 0 && roads[r].to !== void 0 && lines[r].length >= 2;
  const seen = /* @__PURE__ */ new Set();
  const blocks = [];
  for (let r = 0; r < roads.length; r++) {
    if (!usable(r)) continue;
    for (const back of [false, true]) {
      const start = halfOf(r, back);
      if (seen.has(start)) continue;
      const cycle = [];
      let h = start;
      let ok = true;
      for (let guard = 0; h !== null && guard < 400; guard++) {
        if (seen.has(h)) {
          ok = h === start;
          break;
        }
        seen.add(h);
        cycle.push(h);
        h = next(h);
        if (h !== null && !usable(h >> 1)) {
          ok = false;
          break;
        }
      }
      if (!ok || h === null || cycle.length < 2) continue;
      const set = new Set(cycle);
      const sides = cycle.filter((e) => !set.has(e ^ 1));
      if (sides.length < 3) continue;
      const outline = insetFace(terrain, sides, lines, origin);
      if (outline.length < 3) continue;
      const area2 = signedArea(outline);
      if (area2 < MIN_AREA || area2 > MAX_AREA) continue;
      const nodes = [...new Set(sides.map((e) => origin(e)))];
      const key = nodes.filter((id) => !nodeById(terrain, id)?.joint).sort((a, b) => a - b).join("-");
      const heights = nodes.map((id) => nodeById(terrain, id)?.y ?? 0);
      const centre = centroid(outline);
      blocks.push({ key, nodes, sides: sides.map((h2) => ({ road: h2 >> 1, side: h2 % 2 })), outline, area: area2, centre, height: heights.reduce((a, b) => a + b, 0) / heights.length });
    }
  }
  return blocks;
}
function insetFace(terrain, sides, lines, origin) {
  void origin;
  const roads = terrain.roads;
  const runs = sides.map((h) => {
    const road = roads[h >> 1];
    const line = h % 2 === 0 ? lines[h >> 1] : [...lines[h >> 1]].reverse();
    const d = roadWidth(road) / 2 + roadWalkSides(road).walk[h % 2 === 0 ? 0 : 1] - 0.05;
    const pts = [];
    for (let i = 0; i < line.length; i++) {
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(line.length - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len;
      const nz = (b.x - a.x) / len;
      pts.push([line[i].x + nx * d, line[i].z + nz * d]);
    }
    return pts;
  });
  for (let k = 0; k < runs.length; k++) {
    const a = runs[k];
    const b = runs[(k + 1) % runs.length];
    let cut = null;
    for (let i = a.length - 2; i >= Math.max(0, a.length - 40) && !cut; i--)
      for (let j = 0; j < Math.min(b.length - 1, 40); j++) {
        const p = cross(a[i], a[i + 1], b[j], b[j + 1]);
        if (p) {
          cut = { i, j, p };
          break;
        }
      }
    if (cut) {
      a.splice(cut.i + 1, a.length, cut.p);
      b.splice(0, cut.j + 1, cut.p);
    }
  }
  const outline = [];
  for (const run of runs)
    for (const p of run) {
      const last = outline[outline.length - 1];
      if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 0.5) outline.push(p);
    }
  return outline;
}
function cross(a, b, c, d) {
  const rx = b[0] - a[0];
  const rz = b[1] - a[1];
  const sx = d[0] - c[0];
  const sz = d[1] - c[1];
  const det = rx * sz - rz * sx;
  if (Math.abs(det) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / det;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + rx * t, a[1] + rz * t] : null;
}
function centroid(poly) {
  let x = 0;
  let z = 0;
  for (const p of poly) {
    x += p[0];
    z += p[1];
  }
  return [x / poly.length, z / poly.length];
}
function districtsOf(building, tags) {
  const own = tags?.[building.id] ?? building.districts;
  if (own) return own;
  const [w, d] = building.size;
  const footprint2 = w * d;
  if (building.kind === "house") return ["suburb"];
  if (building.kind === "tower" && building.height >= 15) return ["downtown"];
  if (building.height <= 10 && footprint2 >= 250) return ["industrial", "shops"];
  return ["shops", "downtown"];
}
var LAYOUT = {
  downtown: { setback: [0.2, 0.6], gap: [0, 0.6], interior: true, paved: true, trees: 0 },
  shops: { setback: [0.3, 1.5], gap: [0.3, 2], interior: false, paved: true, trees: 2e-3 },
  suburb: { setback: [4, 7], gap: [3, 6], interior: false, paved: false, trees: 6e-3 },
  industrial: { setback: [3, 6], gap: [4, 8], interior: true, paved: true, trees: 0 },
  park: { setback: [0, 0], gap: [0, 0], interior: false, paved: false, trees: 0.012 },
  empty: { setback: [0, 0], gap: [0, 0], interior: false, paved: false, trees: 0 }
};
function pavedDistrict(district) {
  return LAYOUT[district].paved;
}
function footprint(x, z, fx, fz, w, d) {
  const rx = fz;
  const rz = -fx;
  const hw = w / 2;
  const hd = d / 2;
  return [
    [x + fx * hd + rx * hw, z + fz * hd + rz * hw],
    [x + fx * hd - rx * hw, z + fz * hd - rz * hw],
    [x - fx * hd - rx * hw, z - fz * hd - rz * hw],
    [x - fx * hd + rx * hw, z - fz * hd + rz * hw]
  ];
}
function overlaps(a, b) {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const ax = -(q[1] - p[1]);
      const az = q[0] - p[0];
      let minA = Infinity;
      let maxA = -Infinity;
      let minB = Infinity;
      let maxB = -Infinity;
      for (const v of a) {
        const t = v[0] * ax + v[1] * az;
        minA = Math.min(minA, t);
        maxA = Math.max(maxA, t);
      }
      for (const v of b) {
        const t = v[0] * ax + v[1] * az;
        minB = Math.min(minB, t);
        maxB = Math.max(maxB, t);
      }
      if (maxA <= minB || maxB <= minA) return false;
    }
  return true;
}
function grow(quad, by) {
  const cx = (quad[0][0] + quad[2][0]) / 2;
  const cz = (quad[0][1] + quad[2][1]) / 2;
  return quad.map(([x, z]) => {
    const dx = x - cx;
    const dz = z - cz;
    const len = Math.hypot(dx, dz) || 1;
    return [x + dx / len * by * 1.414, z + dz / len * by * 1.414];
  });
}
function fillBlock(terrain, kit, block, district, seed, options = {}) {
  const rng = mulberry32(seed * 7919 + block.key.length * 31 + Math.round(block.centre[0] * 13 + block.centre[1] * 7));
  const layout = LAYOUT[district];
  const pool = kit.buildings.filter((b) => districtsOf(b, options.tags).includes(district));
  const placed = (options.reserved ?? []).map((quad) => ({ quad: [...quad], gapped: grow([...quad], 1.5) }));
  const stamps = [];
  const outline = block.outline;
  const range = ([a, b]) => a + (b - a) * rng();
  const roads = new RoadClearance(options.layout ?? layoutNetwork(terrain));
  const fits = (quad, gap) => {
    for (const [x, z] of quad) if (!insidePolygon(outline, x, z)) return false;
    if (!roads.clearOfRoads(quad, 0.4)) return false;
    for (const [x, z] of outline) if (insidePolygon(quad, x, z)) return false;
    const gapped = grow(quad, gap);
    return !placed.some((p) => overlaps(p.gapped, quad) || overlaps(gapped, p.quad));
  };
  const put = (building, x, z, fx, fz, gap) => {
    const quad = footprint(x, z, fx, fz, building.size[0], building.size[1]);
    placed.push({ quad, gapped: grow(quad, gap) });
    const yaw = Math.atan2(fx, fz);
    const ground = Math.min(...quad.map(([qx, qz]) => heightAt(terrain, qx, qz)), heightAt(terrain, x, z));
    stamps.push({
      block: building.id,
      lot: block.key,
      at: [x, ground, z],
      turn: 0,
      yaw,
      district
    });
  };
  const pick = (maxWidth) => {
    const fitting = pool.filter((b) => b.size[0] <= maxWidth);
    if (fitting.length === 0) return null;
    return fitting[Math.floor(rng() * fitting.length)];
  };
  if (pool.length > 0 && district !== "park" && district !== "empty") {
    const sides = simplify(outline, 0.6);
    for (let i = 0; i < sides.length; i++) {
      const a = sides[i];
      const b = sides[(i + 1) % sides.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 5) continue;
      const tx = (b[0] - a[0]) / length;
      const tz = (b[1] - a[1]) / length;
      const fx = tz;
      const fz = -tx;
      let s = range(layout.gap) * 0.5;
      for (let tries = 0; s < length - 4 && tries < 60; tries++) {
        const building = pick(length - s);
        if (!building) break;
        const [w, d] = building.size;
        const setback = range(layout.setback);
        const along2 = s + w / 2;
        const x = a[0] + tx * along2 - fx * (setback + d / 2);
        const z = a[1] + tz * along2 - fz * (setback + d / 2);
        const gap = range(layout.gap);
        const quad = footprint(x, z, fx, fz, w, d);
        if (fits(quad, gap)) {
          put(building, x, z, fx, fz, gap);
          s += w + gap;
        } else s += 2;
      }
    }
    if (layout.interior) {
      const xs = outline.map((p) => p[0]);
      const zs = outline.map((p) => p[1]);
      for (let x = Math.min(...xs) + 6; x < Math.max(...xs) - 6; x += 9)
        for (let z = Math.min(...zs) + 6; z < Math.max(...zs) - 6; z += 9) {
          if (!insidePolygon(outline, x, z)) continue;
          const building = pick(40);
          if (!building) continue;
          const [fx, fz] = facingNearest(outline, x, z);
          const gap = range(layout.gap);
          const quad = footprint(x, z, fx, fz, building.size[0], building.size[1]);
          if (fits(quad, gap)) put(building, x, z, fx, fz, gap);
        }
    }
  }
  const trees = [];
  const kinds = options.trees ?? [];
  if (kinds.length > 0 && layout.trees > 0) {
    const count = Math.round(block.area * layout.trees);
    const xs = outline.map((p) => p[0]);
    const zs = outline.map((p) => p[1]);
    for (let n = 0; n < count * 4 && trees.length < count; n++) {
      const x = Math.min(...xs) + rng() * (Math.max(...xs) - Math.min(...xs));
      const z = Math.min(...zs) + rng() * (Math.max(...zs) - Math.min(...zs));
      if (!insidePolygon(outline, x, z)) continue;
      if (distanceToOutline(outline, x, z) < 3) continue;
      const spot = footprint(x, z, 0, 1, 3, 3);
      if (placed.some((p) => overlaps(p.gapped, spot))) continue;
      const yaw = rng() * Math.PI * 2;
      trees.push({
        model: kinds[Math.floor(rng() * kinds.length)],
        at: [x, heightAt(terrain, x, z) - 0.1, z],
        rotation: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
        scale: 0.8 + rng() * 0.5
      });
    }
  }
  return { stamps, trees };
}
function simplify(poly, tolerance) {
  if (poly.length < 4) return [...poly];
  let far = 0;
  let best = -1;
  for (let i = 1; i < poly.length; i++) {
    const d = Math.hypot(poly[i][0] - poly[0][0], poly[i][1] - poly[0][1]);
    if (d > best) {
      best = d;
      far = i;
    }
  }
  const run = (pts) => {
    if (pts.length < 3) return pts;
    const a = pts[0];
    const b = pts[pts.length - 1];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len = Math.hypot(ex, ez) || 1;
    let worst = 0;
    let at = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((pts[i][0] - a[0]) * ez - (pts[i][1] - a[1]) * ex) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst <= tolerance) return [a, b];
    return [...run(pts.slice(0, at + 1)).slice(0, -1), ...run(pts.slice(at))];
  };
  const first = run([...poly.slice(0, far + 1)]);
  const second = run([...poly.slice(far), poly[0]]);
  return [...first.slice(0, -1), ...second.slice(0, -1)];
}
function facingNearest(outline, x, z) {
  let best = Infinity;
  let face = [0, 1];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / len2));
    const d = Math.hypot(x - (a[0] + ex * t), z - (a[1] + ez * t));
    if (d < best) {
      best = d;
      const len = Math.sqrt(len2);
      face = [ez / len, -ex / len];
    }
  }
  return face;
}
var RoadClearance = class {
  cell = 12;
  discs = /* @__PURE__ */ new Map();
  polys = /* @__PURE__ */ new Map();
  constructor(layout) {
    for (const laid of layout.roads) {
      const r = laid.half + (laid.walk > 0 ? laid.walk : Math.max(1, laid.shoulder * 0.5));
      for (const p of laid.samples) this.put(this.discs, p.x, p.z, r, { x: p.x, z: p.z, r });
    }
    for (const j of layout.junctions) {
      if (j.outline.length < 3) continue;
      const pad = Math.max(0, ...j.arms.map((a) => a.walk));
      let r = 0;
      for (const [x, z] of j.outline) r = Math.max(r, Math.hypot(x - j.node.x, z - j.node.z));
      this.put(this.polys, j.node.x, j.node.z, r + pad, { poly: j.outline, pad });
    }
  }
  put(map, x, z, r, item) {
    for (let gx = Math.floor((x - r) / this.cell); gx <= Math.floor((x + r) / this.cell); gx++)
      for (let gz = Math.floor((z - r) / this.cell); gz <= Math.floor((z + r) / this.cell); gz++) {
        const k = `${gx},${gz}`;
        const list = map.get(k);
        if (list) list.push(item);
        else map.set(k, [item]);
      }
  }
  /** Whether a point is within `margin` of a road, its sidewalk or a junction. */
  onRoad(x, z, margin) {
    const k = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
    for (const p of this.discs.get(k) ?? []) if (Math.hypot(p.x - x, p.z - z) < p.r + margin) return true;
    for (const { poly, pad } of this.polys.get(k) ?? []) if (insidePolygon(poly, x, z) || distanceToOutline(poly, x, z) < pad + margin) return true;
    return false;
  }
  /** Whether an outline (its edges sampled, and its middle) is clear of roads by `margin`. */
  clearOfRoads(quad, margin) {
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < quad.length; i++) {
      const a = quad[i];
      const b = quad[(i + 1) % quad.length];
      cx += a[0] / quad.length;
      cz += a[1] / quad.length;
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.5));
      for (let k = 0; k < n; k++) if (this.onRoad(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, margin)) return false;
    }
    return !this.onRoad(cx, cz, margin);
  }
};
function lotEntranceFor(block) {
  const o = simplifyOutline(block.outline);
  let best = 0;
  let at = o[0] ?? [0, 0];
  for (let i = 0; i < o.length; i++) {
    const a = o[i];
    const b = o[(i + 1) % o.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length > best) {
      best = length;
      at = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    }
  }
  return at;
}

// citygen/src/core/frontage.ts
var SPACING = {
  suburb: { setback: [3.5, 6.5], gap: [3, 7] },
  shops: { setback: [0.4, 1.5], gap: [0.5, 2.5] },
  downtown: { setback: [0.2, 0.8], gap: [0, 1] },
  industrial: { setback: [4, 8], gap: [5, 10] }
};
function layFrontage(terrain, layout, pools, options) {
  const rng = mulberry32(options.seed);
  const range = ([a, b]) => a + (b - a) * rng();
  const roads = new RoadClearance(layout);
  const placed = (options.taken ?? []).map((q) => ({ quad: q, gapped: q }));
  const stamps = [];
  const trees = [];
  const free = (quad, gap) => {
    const gapped = grow(quad, gap);
    return !placed.some((p) => overlaps(p.gapped, quad) || overlaps(gapped, p.quad));
  };
  for (const laid of layout.roads) {
    if (laid.road.kind !== "street" || laid.road.class === "lane") continue;
    const samples = trimmedSamples(laid);
    if (samples.length < 2) continue;
    const s0 = samples[0].s;
    const s1 = samples[samples.length - 1].s;
    const main = laid.road.class === "main";
    for (const side of [1, -1]) {
      const edge = laid.half + Math.max(laid.walk, 1);
      let s = s0 + 4 + rng() * 6;
      for (let tries = 0; s < s1 - 4 && tries < 400; tries++) {
        const p = sampleAt(samples, s);
        const [ex, ez] = acrossRoad(p, side * (edge + 4));
        if (!options.accept(ex, ez) || rng() > options.fill) {
          s += 8;
          continue;
        }
        const district = options.district(ex, ez, main);
        const pool = pools(district);
        const spacing = SPACING[district] ?? SPACING.suburb;
        if (pool.length === 0) {
          s += 8;
          continue;
        }
        const b = pool[Math.floor(rng() * pool.length)];
        const [w, d] = b.size;
        const setback = range(spacing.setback);
        const mid = sampleAt(samples, Math.min(s1, s + w / 2));
        const [cx, cz] = acrossRoad(mid, side * (edge + setback + d / 2));
        const fx = mid.dz * side;
        const fz = -mid.dx * side;
        const quad = footprint(cx, cz, fx, fz, w, d);
        const gap = range(spacing.gap);
        if (quad.every(([x, z]) => options.accept(x, z)) && roads.clearOfRoads(quad, 0.5) && free(quad, gap)) {
          placed.push({ quad, gapped: grow(quad, gap) });
          stamps.push({ block: b.id, at: [cx, heightAt(terrain, cx, cz), cz], turn: 0, yaw: Math.atan2(fx, fz), district });
          if (options.trees && district === "suburb")
            for (let k = 0; k < 2; k++) {
              if (rng() < 0.35) continue;
              const back = d / 2 + 2.5 + rng() * 5;
              const across = (rng() - 0.5) * w;
              const tx = cx - fx * back + fz * across;
              const tz = cz - fz * back - fx * across;
              const spot = footprint(tx, tz, 0, 1, 2.5, 2.5);
              if (!options.accept(tx, tz) || !roads.clearOfRoads(spot, 0.5) || !free(spot, 0.5)) continue;
              placed.push({ quad: spot, gapped: spot });
              trees.push({ model: "tree", at: [tx, heightAt(terrain, tx, tz), tz], scale: 0.8 + rng() * 0.5 });
            }
          s += w + gap;
        } else s += 2.5;
      }
    }
  }
  return { stamps, trees };
}

// citygen/src/core/kit.ts
function boxKit(options = {}) {
  const lo = options.minHeight ?? 6;
  const hi = Math.max(lo, options.maxHeight ?? 60);
  const buildings = [];
  const add = (kind, sizes, h0, h1) => sizes.forEach(([w, d], i) => {
    const t = sizes.length > 1 ? i / (sizes.length - 1) : 0;
    buildings.push({ id: `${kind}-${i}`, kind, size: [w, d], height: h0 + (h1 - h0) * (t * 7 % 1) });
  });
  add(
    "house",
    [
      [8, 9],
      [9, 8],
      [10, 10],
      [11, 9],
      [12, 10],
      [9, 11],
      [13, 11]
    ],
    Math.min(lo, 3.5),
    Math.min(Math.max(lo, 6.5), hi)
  );
  add(
    "shop",
    [
      [10, 12],
      [12, 14],
      [14, 12],
      [16, 16],
      [18, 14],
      [20, 18],
      [24, 16],
      [12, 18]
    ],
    Math.min(lo + 2, hi),
    Math.min(lo + 16, hi)
  );
  add(
    "tower",
    [
      [16, 16],
      [18, 20],
      [20, 20],
      [22, 18],
      [24, 24],
      [26, 22]
    ],
    Math.min(lo + 14, hi),
    hi
  );
  return { buildings };
}

// citygen/src/core/town-plan.ts
var TOWN_CHARACTERS = ["city", "crossroads", "hill", "river", "village"];
var TOWN_CHARACTER_KNOBS = {
  city: { curvy: 0.5, culdesacs: 0.45, density: 0.85, core: 0.55 },
  crossroads: { curvy: 0.55, culdesacs: 0.55, density: 0.7, core: 0.32 },
  hill: { curvy: 0.85, culdesacs: 0.6, density: 0.65, core: 0.24 },
  river: { curvy: 0.6, culdesacs: 0.5, density: 0.65, core: 0.34 },
  village: { curvy: 0.65, culdesacs: 0.6, density: 0.65, core: 0.3 }
};
var MARGIN2 = 10;
var MERGE = 14;
var MAIN_MERGE = 20;
var MAIN_GAP = 46;
var BULB_RADIUS = 12;
var SUBURB_CLEAR = 46;
var BULB_CLEAR = 40;
function planTownStreets(centre, settings) {
  const character = settings.character ?? (settings.crossStreet ? "city" : "village");
  const knobs = TOWN_CHARACTER_KNOBS[character];
  const clamp2 = (v, d) => Math.min(1, Math.max(0, v ?? d));
  const curvy = clamp2(settings.curvy, knobs.curvy);
  const culdesacs = clamp2(settings.culdesacs, knobs.culdesacs);
  const density = clamp2(settings.density, knobs.density);
  const coreShare = clamp2(settings.core, knobs.core);
  const frameRng = mulberry32((settings.frameSeed ?? settings.seed) * 7919 + 101);
  const rng = mulberry32(settings.seed * 6271 + 37);
  const irr = Math.min(1, Math.max(0, settings.irregular));
  const hw = settings.width / 2 - MARGIN2;
  const hd = settings.depth / 2 - MARGIN2;
  const exits = settings.exits ?? [];
  const along2 = settings.angle ?? (exits.length ? exits[0] : frameRng() * Math.PI);
  const ax = settings.angle !== void 0 ? Math.cos(along2) : 1;
  const az = settings.angle !== void 0 ? Math.sin(along2) : 0;
  const inside = (x, z, grow2 = 0) => {
    const dx = x - centre.x;
    const dz = z - centre.z;
    const lx = Math.abs(dx * ax + dz * az) / (hw + grow2);
    const lz = Math.abs(-dx * az + dz * ax) / (hd + grow2);
    return lx <= 1 && lz <= 1 && lx ** 6 + lz ** 6 <= 1;
  };
  const reach = (x, z, dx, dz, grow2 = 0) => {
    let lo = 0;
    let hi = Math.hypot(settings.width, settings.depth);
    if (!inside(x, z, grow2)) return 0;
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      if (inside(x + dx * mid, z + dz * mid, grow2)) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const nodes = [];
  const add = (x, z) => {
    nodes.push([x, z]);
    return nodes.length - 1;
  };
  const candidates = [];
  const street = (a, b, cls, rank, via) => {
    if (a === b) return;
    candidates.push({ a, b, class: cls, rank, ...via?.length ? { via } : {} });
  };
  const opposite = exits.slice(1).find((a) => Math.abs(Math.atan2(Math.sin(a - along2 - Math.PI), Math.cos(a - along2 - Math.PI))) < 0.8);
  const ux = Math.cos(along2);
  const uz = Math.sin(along2);
  const vx = -uz;
  const vz = ux;
  const mx = centre.x + (frameRng() - 0.5) * settings.width * 0.06 * irr;
  const mz = centre.z + (frameRng() - 0.5) * settings.depth * 0.06 * irr;
  const world = (u, v) => [mx + ux * u + vx * v, mz + uz * u + vz * v];
  const frame = (p) => [(p[0] - mx) * ux + (p[1] - mz) * uz, (p[0] - mx) * vx + (p[1] - mz) * vz];
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const [lx, lz] of [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd]
  ]) {
    const cx = lx * ax - lz * az;
    const cz = lx * az + lz * ax;
    const u = (centre.x + cx - mx) * ux + (centre.z + cz - mz) * uz;
    const v = (centre.x + cx - mx) * vx + (centre.z + cz - mz) * vz;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const mainEnd = [reach(mx, mz, -ux, -uz), reach(mx, mz, ux, uz)];
  const tier = settings.block * 0.85;
  const cu = Math.max(settings.block * 0.5, MAIN_GAP * 0.6, Math.min(mainEnd[0], mainEnd[1]) * Math.min(0.9, 0.12 + coreShare * 0.62));
  const extra = exits.slice(1).filter((a) => a !== opposite);
  const crossing = extra.find((a) => Math.abs(Math.cos(a - along2)) < 0.6);
  const crossSide = crossing === void 0 ? 0 : Math.sin(crossing - along2) > 0 ? 1 : -1;
  const crossStreet = settings.crossStreet ?? character === "city";
  const oneSide = character === "hill" || character === "river" || character === "village" && rng() < 0.6;
  const quietSide = settings.openSide ?? (rng() < 0.5 ? 1 : -1);
  const tiersOn = (side) => {
    if (settings.openSide === side) return 0;
    if (oneSide && side === quietSide) return 0;
    return coreShare >= 0.5 ? 2 : 1;
  };
  const rows = [0];
  for (let v = 0, n = tiersOn(1); n > 0; n--) {
    v += tier * (0.88 + rng() * 0.26);
    if (v > v1 - tier * 0.3) break;
    rows.push(v);
  }
  for (let v = 0, n = tiersOn(-1); n > 0; n--) {
    v -= tier * (0.88 + rng() * 0.26);
    if (v < v0 + tier * 0.3) break;
    rows.unshift(v);
  }
  const mainRow = rows.indexOf(0);
  const waves = rows.map(
    (_, k) => k === mainRow ? (
      // The main street's own gentle bend is the frame's: its ends stay put when the town is re-rolled.
      { a: character === "city" ? 0 : (frameRng() - 0.5) * 6 * curvy, f: 4e-3 + frameRng() * 4e-3, p: frameRng() * 6 }
    ) : { a: (rng() - 0.3) * (6 + 10 * curvy) * irr, f: 6e-3 + rng() * 0.01, p: rng() * 6 }
  );
  const rowV = (k, u) => rows[k] + waves[k].a * Math.sin(u * waves[k].f + waves[k].p);
  const onRow = rows.map(() => []);
  const nearHalf = cu * (0.92 + rng() * 0.16);
  const rowHalf = rows.map((_, k) => k === mainRow ? Infinity : Math.abs(k - mainRow) === 1 ? nearHalf : cu * (1 - 0.3 * (Math.abs(k - mainRow) - 1)) * (0.92 + rng() * 0.16));
  const mainCount = Math.max(1, Math.min(Math.round(nearHalf * 2 / (settings.block * 0.95)), Math.floor(nearHalf * 2 / (MAIN_GAP + 4))));
  const mainSpacing = nearHalf * 2 / mainCount;
  const mainJitter = Math.min(mainSpacing * 0.35 * (0.4 + irr), Math.max(0, mainSpacing - MAIN_GAP - 1));
  const mainSpots = [];
  for (let i = 0; i <= mainCount; i++) mainSpots.push(-nearHalf + mainSpacing * i + (i === 0 || i === mainCount ? 0 : (rng() - 0.5) * mainJitter));
  if (crossStreet || crossSide !== 0) {
    const nearest = mainSpots.reduce((best, x, i) => Math.abs(x) < Math.abs(mainSpots[best] ?? Infinity) ? i : best, 0);
    if (nearest > 0 && nearest < mainSpots.length - 1) mainSpots[nearest] = 0;
  }
  const exitNodes = [];
  const onto = (row, u, at) => {
    const [merge, gap] = row === mainRow ? [MAIN_MERGE, MAIN_GAP] : [12, 24];
    const near = onRow[row].filter((one) => Math.abs(one.u - u) < gap).sort((p, q) => Math.abs(p.u - u) - Math.abs(q.u - u))[0];
    if (near) return Math.abs(near.u - u) < merge ? near.node : null;
    const node = add(at[0], at[1]);
    onRow[row].push({ u, node });
    return node;
  };
  const alleyChance = character === "city" ? 0.75 : character === "crossroads" ? 0.5 : 0.35;
  const alleyV = Math.min(33, tier * 0.55);
  for (let k = 0; k + 1 < rows.length; k++) {
    const nextToMain = k === mainRow || k + 1 === mainRow;
    const half = Math.min(rowHalf[k], rowHalf[k + 1]);
    const count = Math.max(1, Math.round(half * 2 / (settings.block * 1.1)));
    const spacing = half * 2 / count;
    const spots = [];
    if (nextToMain) spots.push(...mainSpots);
    else for (let i = 0; i <= count; i++) spots.push(-half + spacing * i + (i === 0 || i === count ? 0 : (rng() - 0.5) * spacing * 0.35 * (0.4 + irr)));
    const crossHere = crossStreet || crossSide > 0 && k >= mainRow || crossSide < 0 && k + 1 <= mainRow;
    if (crossHere && spots.length > 2 && !nextToMain) {
      const nearest = spots.reduce((best, s, i) => Math.abs(s) < Math.abs(spots[best] ?? Infinity) ? i : best, 0);
      if (nearest > 0 && nearest < spots.length - 1) spots[nearest] = 0;
    }
    const sides = [];
    for (const su of spots) {
      const cross2 = crossHere && su === 0;
      const end = Math.abs(Math.abs(su) - half) < 1;
      const slant = cross2 ? 0 : (rng() - 0.5) * (end ? 8 : 20) * irr;
      const wob = (rng() - 0.5) * 3 * irr;
      const ua = nextToMain ? k === mainRow ? su : su - slant + wob : su - slant / 2 + wob;
      const ub = nextToMain ? k === mainRow ? su + slant + wob : su : su + slant / 2 + (rng() - 0.5) * 3 * irr;
      const a = world(ua, rowV(k, ua));
      const b = world(ub, rowV(k + 1, ub));
      if (!inside(a[0], a[1]) || !inside(b[0], b[1])) continue;
      if (!cross2 && !end && rng() < 0.08 * irr && !nextToMain) continue;
      sides.push({ ua, ub, a, b, cross: cross2 });
    }
    const alleyAt = /* @__PURE__ */ new Set();
    const alleyRow = k === mainRow ? k + 1 : k;
    const mainSide = k === mainRow ? 1 : -1;
    if (nextToMain && Math.abs(rows[alleyRow]) - alleyV > 22 && character !== "hill") {
      for (let i = 0; i + 1 < sides.length; i++) if (rng() < alleyChance) alleyAt.add(i);
    }
    const mids = /* @__PURE__ */ new Map();
    sides.forEach((one, i) => {
      const na = onto(k, one.ua, one.a);
      const nb = na === null ? null : onto(k + 1, one.ub, one.b);
      if (na === null || nb === null) return;
      const cls = one.cross ? "main" : "local";
      const rank = nextToMain ? 1 : 2;
      if (!one.cross && (alleyAt.has(i) || alleyAt.has(i - 1))) {
        const fa = frame(nodes[na]);
        const fb = frame(nodes[nb]);
        const t = (mainSide * alleyV - fa[1]) / (fb[1] - fa[1]);
        if (t > 0.25 && t < 0.75) {
          const mid = add(nodes[na][0] + (nodes[nb][0] - nodes[na][0]) * t, nodes[na][1] + (nodes[nb][1] - nodes[na][1]) * t);
          mids.set(i, mid);
          street(na, mid, cls, rank);
          street(mid, nb, cls, rank);
          return;
        }
      }
      street(na, nb, cls, rank);
    });
    for (const i of alleyAt) {
      const p = mids.get(i);
      const q = mids.get(i + 1);
      if (p !== void 0 && q !== void 0) street(p, q, "lane", 2.5);
    }
  }
  for (const [dir, angle] of [
    [1, along2],
    [-1, opposite ?? along2 + Math.PI]
  ]) {
    const length = mainEnd[dir > 0 ? 1 : 0];
    const near = onRow[mainRow].find((one) => Math.abs(one.u - dir * length) < 24);
    const end = world(dir * length, rowV(mainRow, dir * length));
    const node = near ? near.node : add(end[0], end[1]);
    if (near) nodes[node] = end;
    else onRow[mainRow].push({ u: dir * length, node });
    if (exits.length && (dir === 1 || opposite !== void 0)) exitNodes.push({ node, angle });
  }
  let crossSpine = null;
  if (crossing !== void 0 && !crossStreet) {
    let outer = mainRow;
    for (let k = 0; k < rows.length; k++) if (Math.sign(rows[k]) === crossSide && Math.abs(rows[k]) > Math.abs(rows[outer])) outer = k;
    const near = onRow[outer].filter((one) => Math.abs(one.u) < 30).sort((p, q) => Math.abs(p.u) - Math.abs(q.u))[0];
    const base = near ?? (() => {
      const at = world(0, rowV(outer, 0));
      const node = onto(outer, 0, at);
      return node === null ? void 0 : { u: 0, node };
    })();
    if (base) crossSpine = { node: base.node, side: crossSide };
  }
  rows.forEach((_, k) => {
    const list = onRow[k].sort((p, q) => p.u - q.u);
    for (let i = 0; i + 1 < list.length; i++) {
      const p = list[i];
      const q = list[i + 1];
      if (q.u - p.u < 14) continue;
      const via = [];
      const pieces = Math.floor((q.u - p.u) / 30);
      for (let j = 1; j <= pieces; j++) {
        const u = p.u + (q.u - p.u) * j / (pieces + 1);
        if (waves[k].a !== 0) via.push(world(u, rowV(k, u)));
      }
      street(p.node, q.node, k === mainRow ? "main" : "local", k === mainRow ? 0 : 3, via);
    }
  });
  candidates.sort((p, q) => p.rank - q.rank);
  const accepted = [];
  const bulbs = /* @__PURE__ */ new Map();
  const polyline = (st) => [nodes[st.a], ...st.via ?? [], nodes[st.b]];
  const used = (n) => accepted.some((o) => o.a === n || o.b === n);
  const no = (why) => {
    settings.debug?.(why);
    return false;
  };
  const fits = (chain, clear, bulb) => {
    const own = new Set(chain.flatMap((st) => [st.a, st.b]));
    for (const cand of chain) {
      const line = polyline(cand);
      const length = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);
      if (length < 18) return no("short");
      if (accepted.some((o) => o.a === cand.a && o.b === cand.b || o.a === cand.b && o.b === cand.a)) return no("dup");
      for (const other of accepted) {
        const shared = [other.a, other.b].filter((n) => own.has(n));
        const near = shared.length ? 18 : clear;
        if (crosses(
          line,
          polyline(other),
          shared.map((n) => nodes[n]),
          near
        ))
          return no("crosses");
      }
      for (let n = 0; n < nodes.length; n++) {
        if (own.has(n) || !used(n)) continue;
        if (distanceToLine(nodes[n], line) < MERGE + 4) return no("node near");
      }
      for (const end of [cand.a, cand.b]) {
        const dir = direction(line, end === cand.a);
        for (const other of [...accepted, ...chain]) {
          if (other === cand || other.a !== end && other.b !== end) continue;
          const od = direction(polyline(other), other.a === end);
          if (dir[0] * od[0] + dir[1] * od[1] > Math.cos(0.75)) return no("angle");
        }
      }
    }
    if (bulb !== void 0) {
      const p = nodes[bulb];
      if (!inside(p[0], p[1], -(BULB_RADIUS + 6))) return no("bulb out");
      for (const other of accepted) if (distanceToLine(p, polyline(other)) < BULB_CLEAR) return no("bulb near street");
      for (const [n] of bulbs) if (Math.hypot(nodes[n][0] - p[0], nodes[n][1] - p[1]) < BULB_CLEAR * 1.6) return no("bulb near bulb");
    }
    return true;
  };
  for (const cand of candidates) if (fits([cand], 18)) accepted.push({ a: cand.a, b: cand.b, class: cand.class, ...cand.via ? { via: cand.via } : {} });
  const lay = (chain, clear = SUBURB_CLEAR, bulb) => {
    if (!fits(chain, clear, bulb)) return false;
    accepted.push(...chain);
    if (bulb !== void 0) bulbs.set(bulb, BULB_RADIUS);
    return true;
  };
  const contour = (x, z) => {
    if (!settings.ground) return null;
    const e = 12;
    const gx = (settings.ground(x + e, z) - settings.ground(x - e, z)) / (2 * e);
    const gz = (settings.ground(x, z + e) - settings.ground(x, z - e)) / (2 * e);
    const g = Math.hypot(gx, gz);
    return g < 0.015 ? null : [-gz / g, gx / g];
  };
  const hill = character === "hill";
  const toWorld = (du, dv) => [ux * du + vx * dv, uz * du + vz * dv];
  const turned = ([x, z], a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
  const trace = (from, heading, maxLength) => {
    const pts = [nodes[from]];
    let [hx, hz] = heading;
    const curve = (rng() - 0.5) * 2 * curvy * 0.012;
    const step = 6;
    let length = 0;
    while (length < maxLength) {
      const [px, pz] = pts[pts.length - 1];
      let turn = curve * step;
      const c = hill && length > 12 ? contour(px, pz) : null;
      if (c) {
        const sign = c[0] * hx + c[1] * hz >= 0 ? 1 : -1;
        const cross2 = hx * c[1] * sign - hz * c[0] * sign;
        turn += Math.max(-1, Math.min(1, cross2 * 3)) * 0.05;
      }
      turn = Math.max(-0.09, Math.min(0.09, turn));
      [hx, hz] = turned([hx, hz], turn);
      const nx = px + hx * step;
      const nz = pz + hz * step;
      if (!inside(nx, nz, -(BULB_RADIUS + 8))) {
        settings.debug?.("trace: edge");
        break;
      }
      const block = length > 6 ? accepted.find((o) => o.a !== from && o.b !== from && closeTo(nx, nz, hx, hz, polyline(o), SUBURB_CLEAR - 2)) : void 0;
      if (block) {
        settings.debug?.(`trace: near ${block.class}`);
        break;
      }
      pts.push([nx, nz]);
      length += step;
    }
    return { pts, length };
  };
  const straightEnd = (pts) => {
    const back = Math.min(pts.length - 2, 4);
    const cut = pts[pts.length - 1 - back];
    const before = pts[pts.length - 2 - back];
    const hl = Math.hypot(cut[0] - before[0], cut[1] - before[1]) || 1;
    const hx = (cut[0] - before[0]) / hl;
    const hz = (cut[1] - before[1]) / hl;
    const on = back * 6;
    const via = [...thin(pts.slice(1, pts.length - 1 - back), 12).filter((q) => Math.hypot(q[0] - cut[0], q[1] - cut[1]) > 8), cut, [cut[0] + hx * on * 0.5, cut[1] + hz * on * 0.5]];
    return { via, tip: [cut[0] + hx * on, cut[1] + hz * on] };
  };
  const culdesac = (from, heading, maxLength, least = 46) => {
    const { pts, length } = trace(from, heading, maxLength);
    if (length < least) {
      settings.debug?.(`cul-de-sac too short (${length.toFixed(0)} m)`);
      return null;
    }
    const { via, tip: at } = straightEnd(pts);
    const tip = add(at[0], at[1]);
    if (!lay([{ a: from, b: tip, class: "local", via }], SUBURB_CLEAR, tip)) {
      nodes.pop();
      return null;
    }
    return tip;
  };
  const court = (from, heading, maxLength) => {
    const { pts, length } = trace(from, heading, maxLength);
    if (length < 90) return culdesac(from, heading, maxLength) !== null;
    const { via, tip: at } = straightEnd(pts);
    const half = Math.floor(pts.length / 2);
    const mid = add(pts[half][0], pts[half][1]);
    const tip = add(at[0], at[1]);
    const first = thin(pts.slice(1, half), 12).filter((q2) => Math.hypot(q2[0] - pts[half][0], q2[1] - pts[half][1]) > 8);
    const second = via.filter((q2) => pointIndex(pts, q2) > half + 1 || !pts.includes(q2));
    if (!lay(
      [
        { a: from, b: mid, class: "local", ...first.length ? { via: first } : {} },
        { a: mid, b: tip, class: "local", ...second.length ? { via: second } : {} }
      ],
      SUBURB_CLEAR,
      tip
    )) {
      nodes.length -= 2;
      return false;
    }
    const p = pts[half];
    const q = pts[Math.min(pts.length - 1, half + 1)];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const tx = (q[0] - p[0]) / d;
    const tz = (q[1] - p[1]) / d;
    const sides = [
      [-tz, tx],
      [tz, -tx]
    ];
    sides.sort((a, b) => reach(p[0], p[1], b[0], b[1]) - reach(p[0], p[1], a[0], a[1]));
    for (const side of sides) {
      const room = reach(p[0], p[1], side[0], side[1]);
      if (room < 70) continue;
      if (culdesac(mid, turned(side, (rng() - 0.5) * 0.4), Math.min(80, room - 22)) !== null) break;
    }
    return true;
  };
  const loop = (a, b, out, depth) => {
    const A = nodes[a];
    const B = nodes[b];
    const span = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const ax2 = (B[0] - A[0]) / span;
    const az2 = (B[1] - A[1]) / span;
    const wob = (rng() - 0.5) * span * 0.3 * curvy;
    const skew = (rng() - 0.5) * depth * 0.45 * curvy;
    const c1 = [A[0] + out[0] * (depth * 1.33 + skew) + ax2 * (wob - span * 0.08), A[1] + out[1] * (depth * 1.33 + skew) + az2 * (wob - span * 0.08)];
    const c2 = [B[0] + out[0] * (depth * 1.33 - skew) + ax2 * (wob + span * 0.08), B[1] + out[1] * (depth * 1.33 - skew) + az2 * (wob + span * 0.08)];
    const steps = 48;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const s = 1 - t;
      const k0 = s * s * s;
      const k1 = 3 * s * s * t;
      const k2 = 3 * s * t * t;
      const k3 = t * t * t;
      pts.push([k0 * A[0] + k1 * c1[0] + k2 * c2[0] + k3 * B[0], k0 * A[1] + k1 * c1[1] + k2 * c2[1] + k3 * B[1]]);
    }
    if (pts.some((p) => !inside(p[0], p[1], -12))) {
      settings.debug?.("loop: out of area");
      return null;
    }
    const lengthAt = [0];
    for (let i = 1; i <= steps; i++) lengthAt.push(lengthAt[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = lengthAt[steps];
    const splits = total > 270 ? [0.36, 0.64] : total > 170 ? [0.5] : [];
    const cut = splits.map((f) => lengthAt.findIndex((l) => l >= total * f));
    const ids = [a];
    const made = [];
    for (const i of cut) {
      const id = add(pts[i][0], pts[i][1]);
      ids.push(id);
      made.push(id);
    }
    ids.push(b);
    const bounds = [0, ...cut, steps];
    const chain = [];
    for (let k = 0; k + 1 < ids.length; k++) {
      const via = thin(pts.slice(bounds[k] + 1, bounds[k + 1]), 12);
      chain.push({ a: ids[k], b: ids[k + 1], class: "local", ...via.length ? { via } : {} });
    }
    if (!lay(chain)) {
      nodes.length -= made.length;
      return null;
    }
    return cut.map((i, k) => {
      const p = pts[i];
      const q = pts[Math.min(steps, i + 1)];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      let o = [(q[1] - p[1]) / d, -(q[0] - p[0]) / d];
      if (o[0] * out[0] + o[1] * out[1] < 0) o = [-o[0], -o[1]];
      return { node: made[k], out: o };
    });
  };
  const degree = (n) => accepted.reduce((c, st) => c + (st.a === n ? 1 : 0) + (st.b === n ? 1 : 0), 0);
  const splitAt = (a, b, at) => {
    const i = accepted.findIndex((st2) => st2.a === a && st2.b === b || st2.a === b && st2.b === a);
    if (i < 0) return null;
    const st = accepted[i];
    const line = polyline(st);
    let best = { k: 0, d: Infinity };
    for (let k = 0; k + 1 < line.length; k++) {
      const d = distanceToLine(at, [line[k], line[k + 1]]);
      if (d < best.d) best = { k, d };
    }
    const node = add(at[0], at[1]);
    const via1 = line.slice(1, best.k + 1).filter((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) > 6);
    const via2 = line.slice(best.k + 1, -1).filter((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) > 6);
    const one = { a: st.a, b: node, class: st.class, ...via1.length ? { via: via1 } : {} };
    const two = { a: node, b: st.b, class: st.class, ...via2.length ? { via: via2 } : {} };
    accepted.splice(i, 1, one, two);
    return {
      node,
      undo: () => {
        const j = accepted.indexOf(one);
        accepted.splice(j, 2, st);
        if (nodes.length - 1 === node) nodes.pop();
      }
    };
  };
  const pathThrough = (seq) => {
    const pts = [];
    const at = [];
    let s = 0;
    const pieces = [];
    for (let k = 0; k + 1 < seq.length; k++) {
      const st = accepted.find((o) => o.a === seq[k] && o.b === seq[k + 1] || o.b === seq[k] && o.a === seq[k + 1]);
      if (!st) return null;
      const line = st.a === seq[k] ? polyline(st) : [...polyline(st)].reverse();
      const s0 = s;
      if (k === 0) {
        pts.push(line[0]);
        at.push(0);
      }
      for (let i = 1; i < line.length; i++) {
        s += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        pts.push(line[i]);
      }
      at.push(s);
      pieces.push({ a: seq[k], b: seq[k + 1], s0, s1: s });
    }
    if (pieces.length === 0) return null;
    const point = (d) => {
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (acc + len >= d || i === pts.length - 1) {
          const f = len > 0 ? Math.max(0, Math.min(1, (d - acc) / len)) : 0;
          const p = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
          const t = [(pts[i][0] - pts[i - 1][0]) / (len || 1), (pts[i][1] - pts[i - 1][1]) / (len || 1)];
          return { p, t, piece: pieces.find((one) => d >= one.s0 - 1e-6 && d <= one.s1 + 1e-6) ?? pieces[pieces.length - 1] };
        }
        acc += len;
      }
      return { p: pts[0], t: [1, 0], piece: pieces[0] };
    };
    return { length: s, at, point };
  };
  const frontier = (seq, side, gap) => {
    let path = pathThrough(seq);
    const endGap = Math.min(gap, 30);
    if (!path || path.length < endGap * 2 + 10) return;
    const along3 = (n) => path.at[seq.indexOf(n)];
    const junction = (n, k) => k === 0 || k === seq.length - 1 || degree(n) > 2;
    const clearAt = (d2) => seq.every((n, k) => !junction(n, k) || Math.abs(path.at[k] - d2) >= ((k === 0 || k === seq.length - 1) && degree(n) <= 1 ? endGap : gap));
    const crossable = (n) => {
      const k = seq.indexOf(n);
      if (k <= 0 || k >= seq.length - 1 || degree(n) !== 3) return null;
      const off = accepted.find((st) => (st.a === n || st.b === n) && st.a !== seq[k - 1] && st.b !== seq[k - 1] && st.a !== seq[k + 1] && st.b !== seq[k + 1]);
      if (!off) return null;
      const dir = direction(polyline(off), off.a === n);
      return dir[0] * side[0] + dir[1] * side[1] < -0.5 ? [-dir[0], -dir[1]] : null;
    };
    const entrance = (d2, reuse) => {
      if (reuse !== void 0) {
        const out2 = crossable(reuse);
        return out2 ? { node: reuse, out: out2, undo: () => {
        } } : null;
      }
      if (!clearAt(d2)) return null;
      const { p, t, piece } = path.point(d2);
      let out = [-t[1], t[0]];
      if (out[0] * side[0] + out[1] * side[1] < 0) out = [-out[0], -out[1]];
      const made = splitAt(piece.a, piece.b, p);
      if (!made) return null;
      seq.splice(seq.indexOf(piece.b), 0, made.node);
      return {
        node: made.node,
        out,
        undo: () => {
          made.undo();
          seq.splice(seq.indexOf(made.node), 1);
        }
      };
    };
    const crossableNear = (d2, within) => seq.find((n) => crossable(n) !== null && Math.abs(along3(n) - d2) < within);
    const chance = 0.35 + 0.65 * density;
    let d = endGap;
    while (path && d < path.length - endGap) {
      const reuse = crossableNear(d + 6, 6);
      const at = reuse !== void 0 ? along3(reuse) : d;
      if (reuse === void 0 && !clearAt(at) || rng() > chance) {
        d += reuse !== void 0 ? 14 : 6;
        continue;
      }
      const roll = rng();
      let done = 0;
      if (!hill && roll < (1 - culdesacs) * 0.75) {
        const span = 62 + rng() * 80;
        const reuse2 = crossableNear(at + span, 20);
        const at2 = reuse2 !== void 0 ? along3(reuse2) : at + span;
        settings.debug?.(at2 >= path.length - endGap ? "crescent: past end" : reuse2 === void 0 && !clearAt(at2) ? "crescent: far end at a junction" : "crescent: try");
        if (at2 < path.length - endGap && (reuse2 !== void 0 || clearAt(at2))) {
          const p0 = path.point(at);
          const p1 = path.point(at2);
          const room = Math.min(reach(p0.p[0], p0.p[1], side[0], side[1]), reach(p1.p[0], p1.p[1], side[0], side[1]));
          const depth = Math.min(105, room - 30) * (0.72 + rng() * 0.28);
          if (depth < 40) settings.debug?.("crescent: no room");
          if (depth >= 40) {
            const b = entrance(at2, reuse2);
            path = pathThrough(seq);
            const a = b && path ? entrance(at, reuse) : null;
            const far = a && b ? loop(a.node, b.node, side, depth) : null;
            if (far) {
              for (const one of far) {
                const room2 = reach(nodes[one.node][0], nodes[one.node][1], one.out[0], one.out[1]);
                if (room2 > 70 && rng() < 0.4 + culdesacs * 0.5) culdesac(one.node, turned(one.out, (rng() - 0.5) * 0.4 * curvy), Math.min(90, room2 - 22));
              }
              done = at2 - d + 30;
            } else {
              a?.undo();
              b?.undo();
            }
            path = pathThrough(seq);
          }
        }
      }
      if (!done && path) {
        const p0 = path.point(at);
        const room = reach(p0.p[0], p0.p[1], side[0], side[1]);
        if (room > 62) {
          const a = entrance(at, reuse);
          if (a) {
            const heading = turned(a.out, (rng() - 0.5) * 0.5 * curvy);
            const long = hill ? 100 + rng() * 110 : roll > 0.45 + culdesacs * 0.2 ? 105 + rng() * 60 : 50 + rng() * 50;
            const ok = long > 100 ? court(a.node, heading, Math.min(long, room - 18)) : culdesac(a.node, heading, Math.min(long, room - 18)) !== null;
            if (ok) done = at - d + 50 + rng() * 25;
            else a.undo();
          }
          path = pathThrough(seq);
        }
      }
      d += done || 8;
    }
  };
  for (const angle of extra) {
    if (crossSpine && angle === crossing) continue;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const choices = [];
    for (let n = 0; n < nodes.length; n++) {
      if (!used(n)) continue;
      const [x, z] = nodes[n];
      const out = (x - centre.x) * dx + (z - centre.z) * dz;
      const side = Math.abs(-(x - centre.x) * dz + (z - centre.z) * dx);
      choices.push({ node: n, score: -out + side * 0.6 });
    }
    choices.sort((p, q) => p.score - q.score);
    let done = false;
    for (const { node } of choices.slice(0, 6)) {
      const [x, z] = nodes[node];
      const length = reach(x, z, dx, dz);
      if (length < 15) {
        exitNodes.push({ node, angle });
        done = true;
        break;
      }
      const end = add(x + dx * length, z + dz * length);
      if (lay([{ a: node, b: end, class: "main" }], 18)) {
        exitNodes.push({ node: end, angle });
        done = true;
        break;
      }
      nodes.pop();
    }
    if (!done && choices.length) exitNodes.push({ node: choices[0].node, angle });
  }
  if (crossSpine) {
    const [sx, sz] = nodes[crossSpine.node];
    const dir = toWorld(0, crossSpine.side);
    const length = reach(sx, sz, dir[0], dir[1]);
    let laidOut = false;
    if (length > 18) {
      const pts = [];
      for (let s = 12; s < length; s += 12) pts.push([sx + dir[0] * s, sz + dir[1] * s]);
      const end = add(sx + dir[0] * length, sz + dir[1] * length);
      if (lay([{ a: crossSpine.node, b: end, class: "main", ...pts.length ? { via: thin(pts, 24) } : {} }], 18)) {
        exitNodes.push({ node: end, angle: crossing });
        laidOut = true;
      } else nodes.pop();
    }
    if (!laidOut) exitNodes.push({ node: crossSpine.node, angle: crossing });
  }
  const mainSeq = () => {
    const set = /* @__PURE__ */ new Set();
    for (const st of accepted) {
      if (st.class !== "main") continue;
      for (const n of [st.a, st.b]) {
        const f = frame(nodes[n]);
        if (Math.abs(f[1] - rowV(mainRow, f[0])) < 3) set.add(n);
      }
    }
    return [...set].sort((p, q) => frame(nodes[p])[0] - frame(nodes[q])[0]);
  };
  for (let k = 0; k < rows.length; k++) {
    if (k === mainRow) continue;
    const side = Math.sign(rows[k]);
    const list = onRow[k].filter((one) => used(one.node));
    if (list.length === 0) continue;
    for (const end of [list[0], list[list.length - 1]]) {
      const e = Math.sign(end.u) || 1;
      if (rng() > density) continue;
      const [x, z] = nodes[end.node];
      const dir = toWorld(e, 0);
      const room = reach(x, z, dir[0], dir[1]);
      if (room < 55) continue;
      if (rng() < 0.6 * (1 - culdesacs * 0.5)) {
        const seq = mainSeq();
        const path = pathThrough(seq);
        const fa = frame(nodes[end.node]);
        const target = e * (Math.abs(fa[0]) + 45 + rng() * 60);
        const us = seq.map((n) => frame(nodes[n])[0]);
        const clear = us.every((u, i) => Math.abs(u - target) >= MAIN_GAP || degree(seq[i]) <= 2 && i > 0 && i < seq.length - 1);
        if (path && clear && Math.abs(target) < mainEnd[e > 0 ? 1 : 0] - 40) {
          const pt = path.point(target - us[0]);
          const made = splitAt(pt.piece.a, pt.piece.b, pt.p);
          if (made) {
            const fm = frame(nodes[made.node]);
            const du = Math.abs(fm[0] - fa[0]);
            const c1 = [fa[0] + e * du * 0.62, fa[1]];
            const c2 = [fm[0], fm[1] + (fa[1] - fm[1]) * 0.62];
            const pts = [];
            for (let i = 1; i < 24; i++) {
              const t = i / 24;
              const s = 1 - t;
              const fu = s * s * s * fa[0] + 3 * s * s * t * c1[0] + 3 * s * t * t * c2[0] + t * t * t * fm[0];
              const fv = s * s * s * fa[1] + 3 * s * s * t * c1[1] + 3 * s * t * t * c2[1] + t * t * t * fm[1];
              pts.push(world(fu, fv));
            }
            const via = thin(pts, 12);
            if (lay([{ a: end.node, b: made.node, class: "local", ...via.length ? { via } : {} }])) continue;
            made.undo();
          }
        }
      }
      const t0 = side * e * (0.2 + rng() * 0.3) * curvy;
      if (hill) court(end.node, turned(dir, t0), Math.min(170, room - 20));
      else culdesac(end.node, turned(dir, t0), Math.min(120, room - 20));
    }
  }
  for (const side of [1, -1]) {
    if (settings.openSide === side) continue;
    let outer = mainRow;
    for (let k = 0; k < rows.length; k++) if (Math.sign(rows[k]) === side && Math.abs(rows[k]) > Math.abs(rows[outer])) outer = k;
    const out = toWorld(0, side);
    if (outer !== mainRow) {
      const seq2 = onRow[outer].filter((one) => used(one.node)).sort((p, q) => p.u - q.u).map((one) => one.node);
      frontier(seq2, out, 28);
    }
    const seq = mainSeq();
    const us = seq.map((n) => frame(nodes[n])[0]);
    if (outer === mainRow) frontier(seq, out, MAIN_GAP);
    else {
      const right = seq.filter((_, i) => us[i] >= cu - 5);
      const left = seq.filter((_, i) => us[i] <= -cu + 5);
      if (right.length >= 2) frontier(right, out, MAIN_GAP);
      if (left.length >= 2) frontier(left, out, MAIN_GAP);
    }
  }
  const keep = /* @__PURE__ */ new Set([...exitNodes.map((e) => e.node), ...bulbs.keys()]);
  for (let pass = 0; pass < 6; pass++) {
    const degree2 = /* @__PURE__ */ new Map();
    for (const st of accepted) for (const n of [st.a, st.b]) degree2.set(n, (degree2.get(n) ?? 0) + 1);
    const before = accepted.length;
    for (let i = accepted.length - 1; i >= 0; i--) {
      const st = accepted[i];
      if (st.class === "main") continue;
      const lone = [st.a, st.b].find((n) => degree2.get(n) === 1 && !keep.has(n));
      if (lone !== void 0) accepted.splice(i, 1);
    }
    if (accepted.length === before) break;
  }
  for (let pass = 0; pass < 200; pass++) {
    const at = /* @__PURE__ */ new Map();
    accepted.forEach((st, i) => {
      for (const n of [st.a, st.b]) at.set(n, [...at.get(n) ?? [], i]);
    });
    let merged = false;
    for (const [n, list] of at) {
      if (list.length !== 2 || keep.has(n)) continue;
      const [i, j] = list;
      const p = accepted[i];
      const q = accepted[j];
      if (i === j || p.class !== q.class) continue;
      const lp = polyline(p);
      const lq = polyline(q);
      const into = p.b === n ? lp : [...lp].reverse();
      const outOf = q.a === n ? lq : [...lq].reverse();
      const din = direction(into, false);
      const dout = direction(outOf, true);
      if (-(din[0] * dout[0] + din[1] * dout[1]) < Math.cos(0.6)) continue;
      const a = p.b === n ? p.a : p.b;
      const b = q.a === n ? q.b : q.a;
      if (a === b) continue;
      const via = [...into.slice(1, -1), nodes[n], ...outOf.slice(1, -1)];
      accepted.splice(Math.max(i, j), 1);
      accepted.splice(Math.min(i, j), 1);
      accepted.push({ a, b, class: p.class, via });
      merged = true;
      break;
    }
    if (!merged) break;
  }
  const usedNodes = [...new Set(accepted.flatMap((st) => [st.a, st.b]))].sort((a, b) => a - b);
  const index = new Map(usedNodes.map((n, i) => [n, i]));
  return {
    nodes: usedNodes.map((n) => nodes[n]),
    streets: accepted.map((st) => ({ ...st, a: index.get(st.a), b: index.get(st.b) })),
    exits: exitNodes.filter((e) => index.has(e.node)).map((e) => ({ node: index.get(e.node), angle: e.angle })),
    bulbs: [...bulbs].filter(([n]) => index.has(n)).map(([n, radius]) => ({ node: index.get(n), radius }))
  };
}
function thin(points, step) {
  const out = [];
  let last = null;
  for (const p of points) {
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < step) continue;
    out.push(p);
    last = p;
  }
  return out;
}
function pointIndex(pts, q) {
  let best = 0;
  let bd = Infinity;
  pts.forEach((p, i) => {
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}
function direction(line, fromStart) {
  const a = fromStart ? line[0] : line[line.length - 1];
  const b = fromStart ? line[1] : line[line.length - 2];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
}
function distanceToLine(p, line) {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / len2));
    best = Math.min(best, Math.hypot(p[0] - (a[0] + ex * t), p[1] - (a[1] + ez * t)));
  }
  return best;
}
function dense(line) {
  const out = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n = Math.max(1, Math.ceil(len / 4));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, (b[0] - a[0]) / len, (b[1] - a[1]) / len]);
  }
  const l = out[out.length - 1];
  out.push([line[line.length - 1][0], line[line.length - 1][1], l?.[2] ?? 1, l?.[3] ?? 0]);
  return out;
}
function clearance(near, ax, az, bx, bz) {
  return near <= 18 ? near : 18 + (near - 18) * Math.abs(ax * bx + az * bz);
}
function crosses(p, q, shared, near = 18) {
  const atShared = (x, z) => shared.some((s) => Math.hypot(s[0] - x, s[1] - z) < 16);
  const dp = dense(p);
  const dq = dense(q);
  for (const [x, z, tx, tz] of dp) {
    if (atShared(x, z)) continue;
    for (const [u, v, sx, sz] of dq) {
      if (Math.abs(x - u) >= near || Math.abs(z - v) >= near) continue;
      if (atShared(u, v)) continue;
      if (Math.hypot(x - u, z - v) < clearance(near, tx, tz, sx, sz)) return true;
    }
  }
  return false;
}
function closeTo(x, z, hx, hz, line, near) {
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / len2));
    const d = Math.hypot(x - (a[0] + ex * t), z - (a[1] + ez * t));
    if (d >= near) continue;
    const len = Math.sqrt(len2);
    if (d < clearance(near, hx, hz, ex / len, ez / len)) return true;
  }
  return false;
}
function layTownStreets(terrain, plan) {
  const ids = plan.nodes.map(([x, z]) => nodeAt(terrain, x, z, 1).id);
  for (const { node, radius } of plan.bulbs ?? []) {
    const one = terrain.nodes.find((n) => n.id === ids[node]);
    if (one) one.bulb = radius;
  }
  const made = [];
  for (const st of plan.streets) {
    const a = terrain.nodes.find((n) => n.id === ids[st.a]);
    const b = terrain.nodes.find((n) => n.id === ids[st.b]);
    const road = { kind: "street", class: st.class, points: [[a.x, a.z], ...st.via ?? [], [b.x, b.z]], from: a.id, to: b.id };
    made.push(road);
  }
  terrain.roads = [...terrain.roads ?? [], ...made];
  return { roads: made, nodes: new Set(ids), ids };
}

// citygen/src/core/city.ts
var DEFAULT_CITY = {
  seed: 1,
  character: "city",
  width: 520,
  depth: 420,
  block: 62,
  irregular: 0.5,
  angle: 0,
  lots: 0.9,
  parks: 0.1,
  parking: 0.15,
  downtown: 0.42,
  minHeight: 6,
  maxHeight: 70,
  crossings: true,
  trees: true
};
function generateCity(options = {}) {
  const settings = { ...DEFAULT_CITY, ...options };
  const { width, depth, angle } = settings;
  const reach = Math.hypot(width, depth) / 2 + 60;
  const spacing = 4;
  const cells = Math.ceil(reach * 2 / spacing) + 1;
  const terrain = flatTerrain({
    width: cells,
    depth: cells,
    spacing,
    layers: [
      { name: "grass", color: [0.36, 0.46, 0.25] },
      { name: "paving", color: [0.55, 0.55, 0.53] }
    ]
  });
  const knobs = TOWN_CHARACTER_KNOBS[settings.character];
  const plan = planTownStreets(
    { x: 0, z: 0 },
    {
      width,
      depth,
      angle,
      block: settings.block,
      irregular: settings.irregular,
      seed: settings.seed,
      character: settings.character,
      crossStreet: settings.crossStreet ?? settings.character === "city",
      curvy: settings.curvy ?? knobs.curvy,
      culdesacs: settings.culdesacs ?? knobs.culdesacs,
      density: settings.density ?? knobs.density,
      core: settings.core ?? knobs.core,
      ...settings.exits ? { exits: settings.exits } : {}
    }
  );
  const laid = layTownStreets(terrain, plan);
  if (settings.crossings) {
    for (const road of laid.roads) if (road.class !== "lane") road.crossStart = road.crossEnd = true;
  }
  linkRoads(terrain);
  const layout = layoutNetwork(terrain);
  const kit = settings.kit ?? boxKit({ minHeight: settings.minHeight, maxHeight: settings.maxHeight });
  const byId = new Map(kit.buildings.map((b) => [b.id, b]));
  const rng = mulberry32(settings.seed * 101 + 7);
  const blocks = [];
  const buildings = [];
  const trees = [];
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const radius = (x, z) => Math.hypot((x * ca + z * sa) / (width / 2), (-x * sa + z * ca) / (depth / 2));
  const add = (stamps, district, block) => {
    for (const stamp of stamps) {
      const b = byId.get(stamp.block);
      if (!b) continue;
      const d = district(stamp);
      buildings.push({
        id: b.id,
        kind: b.kind,
        district: d,
        block,
        x: stamp.at[0],
        y: stamp.at[1],
        z: stamp.at[2],
        yaw: stamp.yaw ?? stamp.turn * Math.PI / 2,
        width: b.size[0],
        depth: b.size[1],
        height: buildingHeight(settings, b, d, radius(stamp.at[0], stamp.at[2]), rng())
      });
    }
  };
  const plant = (scatter) => {
    for (const tree of scatter) {
      const s = tree.scale;
      trees.push({ x: tree.at[0], y: tree.at[1], z: tree.at[2], scale: typeof s === "number" ? s : 1 });
    }
  };
  let seed = settings.seed * 101;
  terrain.blocks = [];
  for (const shape of findBlocks(terrain, layout)) {
    let district = blockDistrict(settings, shape, onMainStreet(shape, layout), radius(shape.centre[0], shape.centre[1]), rng());
    const parking = (district === "shops" || district === "industrial") && shape.area < 6e3 && rng() < settings.parking;
    if (parking) district = "empty";
    blocks.push({ shape, district, ...parking ? { parking: true } : {} });
    terrain.blocks.push({
      key: shape.key,
      district,
      seed,
      ...district === "park" ? { ground: "park" } : {},
      ...parking ? { ground: "lot", entrance: lotEntranceFor(shape) } : {}
    });
    const fill = fillBlock(terrain, kit, shape, district, seed++, { trees: settings.trees ? ["tree"] : [], layout });
    add(fill.stamps, () => district, shape.key);
    plant(fill.trees);
  }
  const pools = /* @__PURE__ */ new Map();
  const pool = (district) => {
    let list = pools.get(district);
    if (!list) pools.set(district, list = kit.buildings.filter((b) => districtsOf(b).includes(district)));
    return list;
  };
  const frontage = layFrontage(terrain, layout, pool, {
    seed: settings.seed * 17 + 3,
    accept: (x, z) => radius(x, z) < 1.02 && !blocks.some((b) => insidePolygon(b.shape.outline, x, z)),
    district: (x, z, main) => {
      const r = radius(x, z);
      if (main && r < Math.max(0.35, settings.downtown * 1.3)) return "shops";
      if (r > 0.85 && hash(x, z) > 0.9) return "industrial";
      return "suburb";
    },
    fill: settings.lots,
    trees: settings.trees
  });
  add(frontage.stamps, (stamp) => stamp.district ?? "suburb", "");
  plant(frontage.trees);
  return { settings, terrain, plan, layout, blocks, buildings, trees, bounds: { minX: -reach, maxX: reach, minZ: -reach, maxZ: reach } };
}
function blockDistrict(settings, block, onMain, r, roll) {
  const city = settings.character === "city";
  const core = settings.downtown;
  let district;
  if (onMain) district = city && r < core ? "downtown" : r < 0.8 && block.area < 4800 ? "shops" : "suburb";
  else district = city && r < core * 0.7 ? "downtown" : city && r < core * 1.1 ? "shops" : "suburb";
  if (district === "suburb" && roll < settings.parks) district = "park";
  else if (district === "suburb" && r > 0.8 && roll > 0.88) district = "industrial";
  return district;
}
function onMainStreet(block, layout) {
  for (const laid of layout.roads) {
    if (laid.road.kind !== "street" || laid.road.class !== "main") continue;
    const reach = laid.half + laid.walk + 3;
    for (const p of laid.samples) for (const [x, z] of block.outline) if (Math.abs(p.x - x) < reach && Math.abs(p.z - z) < reach && Math.hypot(p.x - x, p.z - z) < reach) return true;
  }
  return false;
}
function buildingHeight(settings, b, district, r, roll) {
  const lo = settings.minHeight;
  const hi = Math.max(lo, settings.maxHeight);
  if (district === "downtown") {
    const near = Math.max(0, 1 - r / Math.max(0.05, settings.downtown));
    return Math.max(lo, lo + (hi - lo) * (0.25 + 0.75 * near ** 1.3) * (0.55 + 0.45 * roll));
  }
  if (b.kind === "house") return Math.min(b.height, hi) * (0.85 + 0.3 * roll);
  return Math.min(hi, b.height * (0.8 + 0.4 * roll));
}
function hash(a, b) {
  const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

// citygen/src/mesh/city-meshes.ts
import {
  BoxGeometry,
  BufferAttribute as BufferAttribute2,
  BufferGeometry as BufferGeometry2,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3
} from "three";

// citygen/src/mesh/roads-geometry.ts
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from "three";

// citygen/src/core/road-medians.ts
var MEDIAN_OPEN = 1.5;
var MEDIAN_INSET = 0.45;
var ISLAND_HEIGHT = 0.15;
var MEDIAN_LINE_IN = 0.15;
var NOSE_BACK = 0.6;
function medianRun(section, samples, closed = false, open) {
  const { kind } = section.median;
  if (kind === "none" || section.inner <= 0 || samples.length < 2) return null;
  const a = samples[0].s;
  const b = samples[samples.length - 1].s;
  const half = kind === "raised" || kind === "grass" ? Math.max(0.3, section.inner - MEDIAN_INSET) : section.inner;
  const plant = kind === "planted" && section.median.plant ? { plant: section.median.plant } : {};
  if (closed) return { kind, s0: a, s1: b, closed: true, half, ...plant };
  const ends = open && (open[0] || open[1]) ? { open: [open[0], open[1]] } : {};
  const s0 = open?.[0] ? a : a + MEDIAN_OPEN;
  const s1 = open?.[1] ? b : b - MEDIAN_OPEN;
  if (s1 - s0 < Math.max(open?.[0] && open?.[1] ? 0.5 : 4, half * (2 - (open?.[0] ? 1 : 0) - (open?.[1] ? 1 : 0)) + 1)) return null;
  return { kind, s0, s1, closed: false, half, ...plant, ...ends };
}
function hasNose(run, end) {
  return !run.closed && !run.open?.[end];
}
function medianRuns(section, samples, closed = false, cuts = [], open) {
  const run = medianRun(section, samples, closed, open);
  if (!run) return [];
  if (run.closed || cuts.length === 0) return [run];
  let spans = [[run.s0, run.s1, !!run.open?.[0], !!run.open?.[1]]];
  for (const [c0, c1] of cuts) {
    const a = c0 - NOSE_BACK;
    const b = c1 + NOSE_BACK;
    spans = spans.flatMap(
      ([x, y, ox, oy]) => b <= x || a >= y ? [[x, y, ox, oy]] : [
        [x, a, ox, false],
        [b, y, false, oy]
      ].filter(([p, q]) => q > p)
    );
  }
  return spans.filter(([x, y, ox, oy]) => y - x >= Math.max(ox && oy ? 0.5 : 4, run.half * (2 - (ox ? 1 : 0) - (oy ? 1 : 0)) + 1)).map(([s0, s1, ox, oy]) => {
    const { open: _open, ...rest } = run;
    return { ...rest, s0, s1, ...ox || oy ? { open: [ox, oy] } : {} };
  });
}
function medianBody(run) {
  return [hasNose(run, 0) ? run.s0 + run.half : run.s0, hasNose(run, 1) ? run.s1 - run.half : run.s1];
}
function islandStations(run, samples) {
  const h = run.half;
  const out = [];
  const NOSE = 8;
  if (hasNose(run, 0))
    for (let k = 0; k < NOSE; k++) {
      const a = k / NOSE * (Math.PI / 2);
      out.push({ s: run.s0 + h - h * Math.cos(a), w: h * Math.sin(a) });
    }
  const [lo, hi] = medianBody(run);
  out.push({ s: lo, w: h });
  for (const p of samples) if (p.s > lo + 0.05 && p.s < hi - 0.05) out.push({ s: p.s, w: h });
  out.push({ s: hi, w: h });
  if (hasNose(run, 1))
    for (let k = NOSE - 1; k >= 0; k--) {
      const a = k / NOSE * (Math.PI / 2);
      out.push({ s: run.s1 - h + h * Math.cos(a), w: h * Math.sin(a) });
    }
  return out;
}
function pointAlong(samples, s) {
  if (s <= samples[0].s) return samples[0];
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (b.s >= s) {
      const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
      const left = Math.min(a.left ?? Infinity, b.left ?? Infinity);
      const right = Math.min(a.right ?? Infinity, b.right ?? Infinity);
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        dx: a.dx,
        dz: a.dz,
        s,
        y: a.y + (b.y - a.y) * t,
        ...Number.isFinite(left) ? { left } : {},
        ...Number.isFinite(right) ? { right } : {}
      };
    }
  }
  return samples[samples.length - 1];
}

// citygen/src/core/lanes.ts
var TURN_LANE = 30;
var TURN_LANE_MIN = 14;
var STOP_DEPTH = 0.5;
var STOP_BACK = 1;
var ZEBRA_HALF = 1.5;
var ZEBRA_CLEAR = 1;
var FAR_CLEAR = 10;
var STRAIGHT_CONE = 0.7;
var PATH_STEP = 4;
function rankOf(road) {
  if (road.section) return road.section.rank;
  if (road.kind === "highway") return 4;
  if (road.kind === "road") return 3;
  if (road.kind === "dirt") return 0;
  return road.class === "main" ? 3 : road.class === "local" ? 1 : road.class === "lane" ? 0 : 2;
}
function turnLaneMode(laid, end) {
  if (!turnLanesAt(laid.road, end, laid.section)) return null;
  return laid.section.lanes.count === 1 && laid.section.lanes.width >= 6 ? "split" : "arrows";
}
var ORDER = ["left", "straight", "right"];
function angleTo(arm, other) {
  const tx = -arm.dx;
  const tz = -arm.dz;
  return Math.atan2(other.dx * -tz + other.dz * tx, other.dx * tx + other.dz * tz);
}
function armTurns(junction, arm) {
  const others = junction.arms.filter((o) => o !== arm);
  const angles = others.map((o) => angleTo(arm, o));
  let ahead = -1;
  angles.forEach((a, i) => {
    if (Math.abs(a) < STRAIGHT_CONE && (ahead < 0 || Math.abs(a) < Math.abs(angles[ahead]))) ahead = i;
  });
  return new Map(others.map((o, i) => [o, i === ahead ? "straight" : angles[i] > 0 ? "right" : "left"]));
}
function turnsAt(junction, arm) {
  const found = new Set(armTurns(junction, arm).values());
  return ORDER.filter((t) => found.has(t));
}
function laneTurns(turns) {
  if (turns.length < 2) return null;
  const inner = turns.includes("left") ? ["left"] : ["straight"];
  return { inner, outer: turns.filter((t) => !inner.includes(t)) };
}
function sharedTurns(turns, n) {
  if (n === 1 || turns.length <= 1) return Array.from({ length: n }, () => [...turns]);
  return Array.from({ length: n }, (_, i) => {
    const mine = turns.filter((t) => t === "straight" || t === "left" && i === 0 || t === "right" && i === n - 1);
    return mine.length > 0 ? mine : [...turns];
  });
}
function armOf(junction, laid, end) {
  const { samples } = laid;
  if (samples.length < 2) return void 0;
  const length = samples[samples.length - 1].s;
  const reach = Math.min(16, length / 3);
  const o = end === 0 ? samples[0] : samples[samples.length - 1];
  const p = along(samples, end === 0 ? reach : length - reach);
  const d = Math.hypot(p.x - o.x, p.z - o.z) || 1;
  const dx = (p.x - o.x) / d;
  const dz = (p.z - o.z) / d;
  let best;
  let score = 0.95;
  for (const arm of junction.arms) {
    if (arm.end !== end || Math.abs(arm.half - laid.half) > 1e-6) continue;
    const dot = arm.dx * dx + arm.dz * dz;
    if (dot > score) {
      score = dot;
      best = arm;
    }
  }
  return best;
}
function controlAt(junction, arm) {
  if (junction.arms.length < 3) return "none";
  const own = junction.node.control;
  if (own === "stop") return "stop";
  if (own === "none" || own === "signals") return own === "none" ? "none" : rankedControl(junction, arm);
  if (own === "yield") return rankedControl(junction, arm) === "stop" ? "yield" : "none";
  return rankedControl(junction, arm);
}
function rankedControl(junction, arm) {
  const ranks = junction.arms.map((a) => rankOf(a));
  const top = Math.max(...ranks);
  const mine = rankOf(arm);
  if (mine < top) return "stop";
  if (ranks.filter((r) => r === top).length < 3) return "none";
  if (junction.arms.length === 3) {
    const through = [...armTurns(junction, arm)].some(([other, turn]) => turn === "straight" && rankOf(other) === top);
    return through ? "none" : "stop";
  }
  return "stop";
}
function roadLanes(laid, junctionAt) {
  const out = { lanes: [], approaches: [] };
  const { road, samples, section } = laid;
  const inner = section.inner;
  const half = section.band - inner;
  if (samples.length < 2) return out;
  const length = samples[samples.length - 1].s;
  const s0 = laid.trimStart;
  const s1 = length - laid.trimEnd;
  const driven = s1 - s0;
  if (driven < 0.5) return out;
  const crossings = road.crossings ?? [];
  const n = section.lanes.count;
  const speed = section.lanes.speed;
  const crossable = !medianBlocks(section.median.kind);
  const ends = [0, 1].map((end) => {
    const id = end === 0 ? road.from : road.to;
    const junction = id === void 0 ? void 0 : junctionAt(id);
    const arm = junction ? armOf(junction, laid, end) : void 0;
    const turns = junction && arm ? turnsAt(junction, arm) : [];
    return { end, junction, arm, turns, real: turns.length >= 2, control: junction && arm ? controlAt(junction, arm) : "none" };
  });
  for (const sign of [1, -1]) {
    const end = sign === 1 ? 1 : 0;
    const e = ends[end];
    const other = ends[1 - end];
    const mouth = end === 1 ? s1 : s0;
    const start = end === 1 ? s0 : s1;
    const back = (b) => mouth - sign * b;
    const make = (kind, from, until, offset, width, turns) => {
      const lane = {
        id: out.lanes.length,
        road: laid.index,
        sign,
        kind,
        s0: Math.min(from, until),
        s1: Math.max(from, until),
        offset: sign * (inner + offset),
        width,
        speed: kind === "turn" ? Math.min(speed, 9) : speed,
        turns,
        path: [],
        next: [],
        crossable
      };
      lane.path = lanePath(samples, lane);
      out.lanes.push(lane);
      return lane;
    };
    const room = other.real ? driven / 2 : driven - FAR_CLEAR;
    const zebras = crossings.map((c) => sign * (mouth - c)).filter((b) => b > -ZEBRA_HALF && b < room + ZEBRA_HALF);
    let far = STOP_BACK;
    for (const b of zebras) if (b < 12) far = Math.max(far, b + ZEBRA_HALF + ZEBRA_CLEAR);
    const trimHere = end === 1 ? laid.trimEnd : laid.trimStart;
    for (const z of e.junction?.crossings ?? []) if (z.road === laid.index && z.end === end) far = Math.max(far, z.c1 - trimHere + ZEBRA_CLEAR);
    const near = far + STOP_DEPTH;
    const mode = turnLaneMode(laid, end);
    const wantsStop = e.junction !== void 0 && e.arm !== void 0 && (e.control !== "none" || mode !== null && e.real);
    const stop = wantsStop && near + 0.5 < Math.max(room, driven * 0.45) ? { s0: Math.min(back(far), back(near)), s1: Math.max(back(far), back(near)) } : null;
    const turnLane = Math.min(TURN_LANE, room);
    const split = mode === "split" && e.real && stop !== null && turnLane >= TURN_LANE_MIN && zebras.every((b) => b < far || b - ZEBRA_HALF - ZEBRA_CLEAR > turnLane);
    const lanes = [];
    if (split) {
      const at = back(turnLane);
      const mid = make("travel", start, at, half / 2, half, []);
      const ways = laneTurns(e.turns);
      const kindOf = (turns) => turns.length === 1 && turns[0] !== "straight" ? "turn" : "travel";
      const inner2 = make(kindOf(ways.inner), at, mouth, half / 4, half / 2, ways.inner);
      const outer = make(kindOf(ways.outer), at, mouth, half * 3 / 4, half / 2, ways.outer);
      mid.next = [inner2.id, outer.id];
      lanes.push(inner2, outer);
    } else {
      const ways = sharedTurns(e.turns, n);
      for (let i = 0; i < n; i++) lanes.push(make("travel", start, mouth, (i + 0.5) * half / n, half / n, e.junction ? ways[i] : []));
    }
    if (e.junction && e.arm && e.turns.length > 0)
      out.approaches.push({
        id: out.approaches.length,
        junction: e.junction.node.id,
        road: laid.index,
        end,
        sign,
        turns: e.turns,
        lanes: lanes.map((l) => l.id),
        split: split ? back(turnLane) : null,
        arrows: !split && mode === "arrows" && e.real && stop !== null ? back(Math.min(TURN_LANE, room)) : null,
        stop,
        control: e.control
      });
  }
  return out;
}
function lanePath(samples, lane) {
  const steps = Math.max(1, Math.ceil((lane.s1 - lane.s0) / PATH_STEP));
  const out = [];
  for (let k = 0; k <= steps; k++) {
    const p = sampleOn(samples, lane.s0 + (lane.s1 - lane.s0) * k / steps);
    out.push([p.x - p.dz * lane.offset, p.y, p.z + p.dx * lane.offset]);
  }
  return lane.sign === 1 ? out : out.reverse();
}
function sampleOn(samples, s) {
  if (s <= samples[0].s) return samples[0];
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (b.s >= s) {
      const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: a.dx, dz: a.dz, s, y: a.y + (b.y - a.y) * t };
    }
  }
  return samples[samples.length - 1];
}
function along(line, s) {
  return sampleOn(line, s);
}

// citygen/src/core/lane-marks.ts
var ARROW_GAP = 2;
var ARROW_DRAWN = 3;
var ARROW_STRETCH = 1.4;
var ARROW_LENGTH = ARROW_DRAWN * ARROW_STRETCH;
var SOLID = 12;
var SOLID_SHARE = 0.5;
var SECOND_ARROWS = 14;
function marksLanes(road) {
  return road.kind !== "dirt" && !(road.kind === "street" && road.class === "lane");
}
function roadMarks(laid, junctionAt) {
  const out = { approaches: [], lines: [] };
  if (!marksLanes(laid.road)) return out;
  const { lanes, approaches } = roadLanes(laid, junctionAt);
  const inner = laid.section.inner;
  const half = laid.section.band - inner;
  for (const a of approaches) {
    if (!a.stop) continue;
    const { sign } = a;
    const marks = {
      end: a.end,
      sign,
      turns: a.turns,
      stop: { ...a.stop, o0: sign * (inner + 0.3), o1: sign * (inner + half - 0.3), ...a.control === "yield" ? { dashed: true } : {} },
      arrows: []
    };
    out.approaches.push(marks);
    if (a.split === null && a.arrows !== null) {
      const bar2 = sign === 1 ? a.stop.s0 : a.stop.s1;
      const length2 = Math.abs(bar2 - a.arrows);
      if (length2 < ARROW_GAP + ARROW_LENGTH + 1) continue;
      const tail2 = bar2 - sign * (ARROW_GAP + ARROW_LENGTH);
      const pairs2 = length2 >= ARROW_GAP + SECOND_ARROWS + ARROW_LENGTH + 3 ? [tail2, tail2 - sign * SECOND_ARROWS] : [tail2];
      for (const s of pairs2)
        for (const id of a.lanes) {
          const lane = lanes[id];
          if (lane.turns.length) marks.arrows.push({ s, offset: lane.offset, sign, turns: lane.turns });
        }
      const width = a.lanes.length ? half / a.lanes.length : half;
      for (let i = 1; i < a.lanes.length; i++) out.lines.push({ s0: Math.min(a.arrows, bar2), s1: Math.max(a.arrows, bar2), offset: sign * (inner + i * width), dashed: false });
      continue;
    }
    if (a.split === null) continue;
    const bar = sign === 1 ? a.stop.s0 : a.stop.s1;
    const length = Math.abs(bar - a.split);
    const tail = bar - sign * (ARROW_GAP + ARROW_LENGTH);
    const pairs = length >= ARROW_GAP + SECOND_ARROWS + ARROW_LENGTH + 3 ? [tail, tail - sign * SECOND_ARROWS] : [tail];
    for (const s of pairs)
      for (const id of a.lanes) {
        const lane = lanes[id];
        marks.arrows.push({ s, offset: lane.offset, sign, turns: lane.turns });
      }
    const solid = Math.min(SOLID, length * SOLID_SHARE);
    const mid = bar - sign * solid;
    const offset = sign * (inner + half / 2);
    out.lines.push({ s0: Math.min(a.split, mid), s1: Math.max(a.split, mid), offset, dashed: true });
    out.lines.push({ s0: Math.min(mid, bar), s1: Math.max(mid, bar), offset, dashed: false });
  }
  return out;
}
var STEM = 0.13;
var HEAD = 1;
var HEAD_HALF = 0.45;
var BEND2 = 0.55;
var TURN_HEAD = 0.85;
var TURN_HEAD_HALF = 0.42;
var BRANCH_WITH_STRAIGHT = 0.75;
var BRANCH_ALONE = 1.55;
function arrowShape(turns) {
  const pieces = [];
  const straight = turns.includes("straight");
  const sides = turns.filter((t) => t !== "straight").map((t) => t === "right" ? 1 : -1);
  const branch = straight ? BRANCH_WITH_STRAIGHT : BRANCH_ALONE;
  const stem = straight ? ARROW_DRAWN - HEAD : branch;
  pieces.push([
    [0, -STEM],
    [stem, -STEM],
    [stem, STEM],
    [0, STEM]
  ]);
  if (straight)
    pieces.push([
      [stem, -HEAD_HALF],
      [ARROW_DRAWN, 0],
      [stem, HEAD_HALF]
    ]);
  for (const d of sides) {
    const steps = 6;
    const at = (k, w) => {
      const a = k / steps * (Math.PI / 2);
      const r = BEND2 + w;
      return [branch + r * Math.sin(a), d * (BEND2 - r * Math.cos(a))];
    };
    for (let k = 0; k < steps; k++) pieces.push([at(k, -STEM), at(k + 1, -STEM), at(k + 1, STEM), at(k, STEM)]);
    const f = branch + BEND2;
    pieces.push([
      [f - TURN_HEAD_HALF, d * BEND2],
      [f, d * (BEND2 + TURN_HEAD)],
      [f + TURN_HEAD_HALF, d * BEND2]
    ]);
  }
  const across = pieces.flat().map((p) => p[1]);
  const shift = -(Math.min(...across) + Math.max(...across)) / 2;
  return pieces.map((piece) => piece.map(([f, r]) => [f * ARROW_STRETCH, r + shift]));
}

// citygen/src/mesh/clip.ts
function clipHalf(poly, keep) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = keep(a);
    const sb = keep(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const u = sa / (sa - sb);
      out.push(a.map((v, k) => v + (b[k] - v) * u));
    }
  }
  return out;
}
function outsideConvex(poly, cuts) {
  let pieces = [poly];
  for (const corners of cuts) {
    const next = [];
    for (const piece of pieces) {
      const fragments = [];
      let rest = piece;
      for (let k = 0; k < corners.length && rest.length >= 3; k++) {
        const p = corners[k];
        const q = corners[(k + 1) % corners.length];
        const side = (v) => (q[0] - p[0]) * (v[2] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]);
        const outside = clipHalf(rest, (v) => -side(v));
        if (outside.length >= 3 && area(outside) > 1e-8) fragments.push(outside);
        rest = clipHalf(rest, side);
      }
      if (rest.length < 3 || area(rest) <= 1e-8) next.push(piece);
      else next.push(...fragments);
    }
    pieces = next;
  }
  return pieces;
}
function area(poly) {
  let a = 0;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k];
    const q = poly[(k + 1) % poly.length];
    a += p[0] * q[2] - q[0] * p[2];
  }
  return Math.abs(a) / 2;
}

// citygen/src/mesh/roads-geometry.ts
var ROAD_LIFT = 0.02;
var VERGE_OUT = 0.35;
var VERGE_DROP = 0.4;
var RAIL_GREY = [0.46, 0.48, 0.49];
var RAIL_SHADE = [0.27, 0.28, 0.29];
var WOOD = [0.16, 0.11, 0.07];
var WOOD_DARK = [0.11, 0.075, 0.05];
var POST_GREY = [0.36, 0.37, 0.38];
var POST_WHITE = [0.78, 0.78, 0.76];
var POST_BAND = [0.05, 0.05, 0.05];
var REFLECTOR = [1, 0.98, 0.92];
var SIGN_YELLOW = [0.88, 0.6, 0.02];
var SIGN_BLACK = [0.015, 0.015, 0.015];
var SHOULDER_INTO_JUNCTION = 0;
var SOFT_LIP_OUT = 1.6;
var FRINGE_OVER_GROUND = ROAD_LIFT + ROAD_SINK;
var FRINGE_ACROSS = [0, 0.5, 1];
var RAISED_FRINGE_UV = 0.12;
var BANK_UV = 2;
function vergeUv(k, from = k) {
  if (from >= 2) return BANK_UV + (k - 2) * 0.5;
  return k / 2 * RAISED_FRINGE_UV;
}
var PAINT_LIFT = 8e-3;
var ACROSS = [-1, -0.5, 0, 0.5, 1];
var TILE_LENGTH = 5;
var PAVING_UV = [0.1, 0.67];
var KERB_UV = [0.1, 0.7];
function edgeOffset(section) {
  return section.shoulder > 0 ? section.band + 0.1 : section.half - section.edgeInset;
}
function linesOf(section) {
  const out = [];
  const width = section.centreWidth;
  const yellow = (across, dashed, centre = false) => ({ across, width, dashed, yellow: true, ...centre ? { centre } : {} });
  if (section.median.kind === "planted") {
  } else if (section.inner > 0) {
    const at = Math.max(0.1, section.inner - MEDIAN_LINE_IN);
    out.push(yellow(-at, false), yellow(at, false));
  } else
    switch (section.centre) {
      case "auto":
        out.push(yellow(0, true, true));
        break;
      case "double":
        out.push(yellow(0, false, true));
        break;
      case "dashed":
        out.push(yellow(0, true));
        break;
      case "solid":
        out.push(yellow(0, false));
        break;
      case "solid-dashed":
        out.push(yellow(-DOUBLE_GAP, false), yellow(DOUBLE_GAP, true));
        break;
      case "dashed-solid":
        out.push(yellow(-DOUBLE_GAP, true), yellow(DOUBLE_GAP, false));
        break;
      case "none":
        break;
    }
  if (section.laneLines !== "none")
    for (let i = 1; i < section.lanes.count; i++)
      for (const side of [-1, 1]) out.push({ across: side * (section.inner + i * section.lanes.width), width: 0.12, dashed: section.laneLines === "dashed" });
  if (section.edgeLine) {
    const edge = edgeOffset(section);
    out.push({ across: -edge, width: 0.12, dashed: false }, { across: edge, width: 0.12, dashed: false });
  }
  return out;
}
var PAINT_WHITE = [0.62, 0.62, 0.6];
var PAINT_YELLOW = [0.72, 0.42, 0.04];
var LANE_DASH = 2;
var LANE_GAP = 3;
var DOUBLE_GAP = 0.1;
var NO_PASSING_RADIUS = 220;
var NO_PASSING_NEAR_END = 45;
var MIN_PASSING = 70;
var STREET_NO_PASSING_NEAR_END = 12;
var STREET_MIN_PASSING = 16;
var DRIVE_FOOT = 0.015;
var DRIVE_TAPER2 = 1.5;
var Builder = class _Builder {
  /**
   * `level`: every face lit as level ground (its normals straight up) rather than as it leans, so a
   * surface of gently sloping pieces shows no facets where they meet.
   */
  constructor(coloured = false, level = false) {
    this.coloured = coloured;
    this.level = level;
  }
  position = [];
  uv = [];
  color = [];
  /** A triangle, turned to face `facing` (a direction it should face, roughly). */
  tri(a, b, c, uvs, facing = [0, 1, 0], shade = 1) {
    this.put(a, b, c, uvs, facing, shade);
  }
  /** A triangle as it is, turned to face `facing`. */
  put(a, b, c, uvs, facing, shade) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const flip = nx * facing[0] + ny * facing[1] + nz * facing[2] < 0;
    const second = flip ? c : b;
    const third = flip ? b : c;
    const uv0 = uvs[0];
    const uv1 = uvs[flip ? 2 : 1];
    const uv2 = uvs[flip ? 1 : 2];
    this.position.push(a[0], a[1], a[2], second[0], second[1], second[2], third[0], third[1], third[2]);
    this.uv.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
    if (this.coloured) {
      if (typeof shade === "number") this.color.push(shade, shade, shade, shade, shade, shade, shade, shade, shade);
      else this.color.push(shade[0], shade[1], shade[2], shade[0], shade[1], shade[2], shade[0], shade[1], shade[2]);
    }
  }
  quad(a, b, c, d, uvs, facing, shade = 1) {
    this.tri(a, b, c, [uvs[0], uvs[1], uvs[2]], facing, shade);
    this.tri(a, c, d, [uvs[0], uvs[2], uvs[3]], facing, shade);
  }
  /**
   * Takes out of what is drawn here every part that the paving lying in `covers` is over or under,
   * exactly (as {@link cuts} are taken out): a road's gravel fringe where a lot, a driveway's apron,
   * a junction or another road lies across it. Paving more than `above` metres over a triangle (an
   * overpass) or `below` under it is not counted. Each triangle keeps its winding and its values.
   */
  uncover(covers, above = 4, below = 1) {
    const count = this.position.length / 9;
    if (count === 0) return;
    const out = new _Builder(this.coloured, this.level);
    this.uncoverInto(out, new PavingCovers(covers, PavingCovers.reached(this.position)), 0, count, above, below);
    this.position = out.position;
    this.uv = out.uv;
    this.color = out.color;
  }
  /**
   * Its triangles `from` up to `to` (not including) added to `out`, every part the paving in
   * `index` is over or under taken out (see {@link uncover}). The editor's live view does a piece
   * at a time this way (`road-edit-view.ts`), with the same result as the whole at once.
   */
  uncoverInto(out, index, from, to, above = 4, below = 1) {
    const own = this.position;
    const ownUv = this.uv;
    const ownColor = this.color;
    const stride = this.coloured ? 8 : 5;
    const keep = (v) => {
      out.position.push(v[0], v[1], v[2]);
      out.uv.push(v[3], v[4]);
      if (stride === 8) out.color.push(v[5], v[6], v[7]);
    };
    const vertex = (i) => {
      const v = [own[i * 3], own[i * 3 + 1], own[i * 3 + 2], ownUv[i * 2], ownUv[i * 2 + 1]];
      if (stride === 8) v.push(ownColor[i * 3], ownColor[i * 3 + 1], ownColor[i * 3 + 2]);
      return v;
    };
    for (let t = from; t < to; t++) {
      const o = t * 9;
      const near = index.over(own, o, above, below);
      if (near.length === 0) {
        for (let k = 0; k < 9; k++) out.position.push(own[o + k]);
        for (let k = 0; k < 6; k++) out.uv.push(ownUv[t * 6 + k]);
        if (stride === 8) for (let k = 0; k < 9; k++) out.color.push(ownColor[o + k]);
        continue;
      }
      for (const piece of outsideConvex([vertex(t * 3), vertex(t * 3 + 1), vertex(t * 3 + 2)], near))
        for (let k = 1; k + 1 < piece.length; k++) {
          keep(piece[0]);
          keep(piece[k]);
          keep(piece[k + 1]);
        }
    }
  }
  /** Its vertex arrays, normals worked out as {@link build} does; null when nothing was drawn. */
  arrays() {
    const geometry = this.build();
    if (!geometry) return null;
    const array = (name) => geometry.getAttribute(name).array;
    return {
      position: array("position"),
      uv: array("uv"),
      normal: array("normal"),
      ...this.coloured ? { color: array("color") } : {}
    };
  }
  build() {
    if (this.position.length === 0) return null;
    const geometry = new BufferGeometry();
    const position = new Float32Array(this.position);
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(this.uv), 2));
    if (this.coloured) geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.color), 3));
    const normals = new Float32Array(position.length);
    if (this.level) for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    else {
      const n = new Float32Array(3);
      for (let o = 0; o + 8 < position.length; o += 9) {
        const bx = position[o + 3], by = position[o + 4], bz = position[o + 5];
        const cbx = position[o + 6] - bx, cby = position[o + 7] - by, cbz = position[o + 8] - bz;
        const abx = position[o] - bx, aby = position[o + 1] - by, abz = position[o + 2] - bz;
        n[0] = cby * abz - cbz * aby;
        n[1] = cbz * abx - cbx * abz;
        n[2] = cbx * aby - cby * abx;
        const inv = 1 / (Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1);
        const x = n[0] * inv, y = n[1] * inv, z = n[2] * inv;
        for (let k = 0; k < 9; k += 3) {
          normals[o + k] = x;
          normals[o + k + 1] = y;
          normals[o + k + 2] = z;
        }
      }
    }
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
};
var COVER_CELL = 4;
var coverKey = (i, j) => i * 100003 + j;
function eachCell(position, o, visit) {
  const minX = Math.min(position[o], position[o + 3], position[o + 6]);
  const maxX = Math.max(position[o], position[o + 3], position[o + 6]);
  const minZ = Math.min(position[o + 2], position[o + 5], position[o + 8]);
  const maxZ = Math.max(position[o + 2], position[o + 5], position[o + 8]);
  for (let i = Math.floor(minX / COVER_CELL); i <= Math.floor(maxX / COVER_CELL); i++) for (let j = Math.floor(minZ / COVER_CELL); j <= Math.floor(maxZ / COVER_CELL); j++) visit(coverKey(i, j));
}
var PavingCovers = class {
  constructor(covers, reached) {
    this.reached = reached;
    for (const source of covers) this.add(source);
  }
  cells = /* @__PURE__ */ new Map();
  stamp = 0;
  near = [];
  mine = new Float64Array(6);
  /** More paving: its triangles `from` up to `to` (all by default), so a big set can be added a slice at a time. */
  add(source, from = 0, to = Math.floor(source.position.length / 9)) {
    const reached = this.reached;
    const p = source.position;
    for (let o = from * 9; o < to * 9; o += 9) {
      const ax = p[o], ay = p[o + 1], az = p[o + 2];
      const bx = p[o + 3], by = p[o + 4], bz = p[o + 5];
      const cx = p[o + 6], cy = p[o + 7], cz = p[o + 8];
      const minX = Math.min(ax, bx, cx);
      const maxX = Math.max(ax, bx, cx);
      const minZ = Math.min(az, bz, cz);
      const maxZ = Math.max(az, bz, cz);
      let any = false;
      for (let i = Math.floor(minX / COVER_CELL); i <= Math.floor(maxX / COVER_CELL) && !any; i++)
        for (let j = Math.floor(minZ / COVER_CELL); j <= Math.floor(maxZ / COVER_CELL) && !any; j++) any = reached.has(coverKey(i, j));
      if (!any) continue;
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const ny = uz * vx - ux * vz;
      const len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
      if (Math.abs(ny) < 1e-9 || !source.level && Math.abs(ny) / len < 0.7) continue;
      let cover = null;
      for (let i = Math.floor(minX / COVER_CELL); i <= Math.floor(maxX / COVER_CELL); i++)
        for (let j = Math.floor(minZ / COVER_CELL); j <= Math.floor(maxZ / COVER_CELL); j++) {
          const key = coverKey(i, j);
          if (!reached.has(key)) continue;
          cover ??= {
            corners: ny < 0 ? [
              [ax, az],
              [bx, bz],
              [cx, cz]
            ] : [
              [ax, az],
              [cx, cz],
              [bx, bz]
            ],
            box: [minX, minZ, maxX, maxZ, Math.min(ay, by, cy), Math.max(ay, by, cy)],
            seen: -1
          };
          let list = this.cells.get(key);
          if (!list) this.cells.set(key, list = []);
          list.push(cover);
        }
    }
  }
  /** The cells some triangles (nine numbers each, `from` up to `to`) reach: what to index paving in. */
  static reached(position, from = 0, to = Math.floor(position.length / 9), into = /* @__PURE__ */ new Set()) {
    for (let t = from; t < to; t++) eachCell(position, t * 9, (key) => into.add(key));
    return into;
  }
  /**
   * The outlines of the paving over or under the triangle at `o` in `own` (within `above` metres
   * over it, `below` under), not any that only touches it or lies apart: most paving near a fringe
   * is the road it runs beside, sharing its inner edge. The list is reused by the next call.
   */
  over(own, o, above, below) {
    const near = this.near;
    near.length = 0;
    if (this.cells.size === 0) return near;
    const t = ++this.stamp;
    const minX = Math.min(own[o], own[o + 3], own[o + 6]);
    const maxX = Math.max(own[o], own[o + 3], own[o + 6]);
    const minZ = Math.min(own[o + 2], own[o + 5], own[o + 8]);
    const maxZ = Math.max(own[o + 2], own[o + 5], own[o + 8]);
    const minY = Math.min(own[o + 1], own[o + 4], own[o + 7]);
    const maxY = Math.max(own[o + 1], own[o + 4], own[o + 7]);
    const mine = this.mine;
    for (let k = 0; k < 3; k++) {
      mine[k * 2] = own[o + k * 3];
      mine[k * 2 + 1] = own[o + k * 3 + 2];
    }
    for (let i = Math.floor(minX / COVER_CELL); i <= Math.floor(maxX / COVER_CELL); i++)
      for (let j = Math.floor(minZ / COVER_CELL); j <= Math.floor(maxZ / COVER_CELL); j++)
        for (const cover of this.cells.get(coverKey(i, j)) ?? []) {
          if (cover.seen === t) continue;
          cover.seen = t;
          const [x0, z0, x1, z1, y0, y1] = cover.box;
          if (x1 > minX && x0 < maxX && z1 > minZ && z0 < maxZ && y0 < maxY + above && y1 > minY - below && !apart(mine, cover.corners)) near.push(cover.corners);
        }
    return near;
  }
};
function apart(a, b) {
  for (let side = 0; side < 6; side++) {
    let px, pz, qx, qz;
    if (side < 3) {
      px = a[side * 2];
      pz = a[side * 2 + 1];
      qx = a[(side + 1) % 3 * 2];
      qz = a[(side + 1) % 3 * 2 + 1];
    } else {
      const p = b[side - 3];
      const q = b[(side - 2) % 3];
      [px, pz, qx, qz] = [p[0], p[1], q[0], q[1]];
    }
    const len = Math.hypot(qx - px, qz - pz);
    if (len < 1e-12) continue;
    const nx = (qz - pz) / len;
    const nz = (px - qx) / len;
    let aLo = Infinity, aHi = -Infinity, bLo = Infinity, bHi = -Infinity;
    for (let k = 0; k < 3; k++) {
      const d = a[k * 2] * nx + a[k * 2 + 1] * nz;
      if (d < aLo) aLo = d;
      if (d > aHi) aHi = d;
      const e = b[k][0] * nx + b[k][1] * nz;
      if (e < bLo) bLo = e;
      if (e > bHi) bHi = e;
    }
    if (bLo >= aHi - 1e-5 || aLo >= bHi - 1e-5) return true;
  }
  return false;
}
function roadBuilders() {
  const builders = {
    asphalt: new Builder(),
    dirt: new Builder(),
    paint: new Builder(true),
    walk: new Builder(),
    concrete: new Builder(),
    shoulder: new Builder(),
    roadside: new Builder(true),
    lots: new Builder(false, true),
    median: new Builder()
  };
  return builders;
}
var LAWN_LIFT = 0.06;
var LOT_LIFT = ROAD_SINK + ROAD_LIFT;
var LOT_LINE = 0.12;
function clipConvex(poly, clip) {
  let area2 = 0;
  for (let i = 0; i < clip.length; i++) {
    const p = clip[i];
    const q = clip[(i + 1) % clip.length];
    area2 += p[0] * q[1] - q[0] * p[1];
  }
  const ring = area2 >= 0 ? clip : [...clip].reverse();
  let out = poly;
  for (let i = 0; i < ring.length && out.length >= 3; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    const side = (v) => (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]);
    const next = [];
    for (let k = 0; k < out.length; k++) {
      const a = out[k];
      const b = out[(k + 1) % out.length];
      const da = side(a);
      const db = side(b);
      if (da >= 0) next.push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        next.push(a.map((v, n) => v + (b[n] - v) * t));
      }
    }
    out = next;
  }
  return out;
}
var FRINGE_COVERS = ["asphalt", "lots", "dirt", "walk"];
function fringeCovers(builders) {
  return FRINGE_COVERS.map((slot) => builders[slot]).filter((one) => !!one);
}
var RoadGeometry = class {
  constructor(terrain) {
    this.terrain = terrain;
  }
  layout = null;
  byNode = null;
  /** The network as last laid out: for the editor's previews and the street furniture. */
  network() {
    return this.layout ??= layoutNetwork(this.terrain);
  }
  /** Every mesh's arrays from `terrain.roads` and `terrain.nodes`, laid out afresh. */
  buildArrays() {
    linkRoads(this.terrain);
    const layout = this.layout = layoutNetwork(this.terrain);
    const builders = roadBuilders();
    const byNode = new Map(layout.junctions.map((j) => [j.node.id, j]));
    for (const laid of layout.roads) this.drawRoad(builders, laid, (id) => byNode.get(id));
    for (const junction of layout.junctions) this.drawJunction(builders, junction);
    const records = new Map((this.terrain.blocks ?? []).map((b) => [b.key, b]));
    if ([...records.values()].some((r) => drawnBlock(r))) {
      for (const block of findBlocks(this.terrain, layout)) if (drawnBlock(records.get(block.key))) this.drawBlock(builders, block, layout);
    }
    builders.shoulder.uncover(fringeCovers(builders));
    const out = {};
    for (const [slot, builder] of Object.entries(builders)) {
      const arrays = builder.arrays();
      if (arrays) out[slot] = arrays;
    }
    return out;
  }
  /**
   * A block's ground (`TerrainBlock.ground`, see `blocks.ts`), from its sidewalks' back edge in,
   * round any site's lot on it: a paved district's procedural paving, a walk kind's paving tiles, a
   * park's lawn (its trees are street furniture), or a lot's asphalt with its bays and its way in.
   * `layout`: the network it is drawn with (a lot's way in is found on it).
   */
  drawBlock(builders, block, layout) {
    const holes = [];
    const record = (this.terrain.blocks ?? []).find((b) => b.key === block.key);
    const ground = blockGround(record);
    if (ground === "park") this.groundSurface(builders.median ?? builders.shoulder, block.outline, LAWN_LIFT, holes, () => [BANK_UV + 0.5, 0.5]);
    else if (ground === "lot" && record) this.blockLot(builders, block, record, holes, layout ?? this.network());
    else this.paving(builders.walk, block.outline, KERB, holes);
  }
  /**
   * The ground inside an outline as the terrain's mesh draws it (each grid cell's two triangles,
   * cut to the outline where it crosses them), `lift` over it: a lot's asphalt, a park's lawn. Laid
   * on the ground's own triangles, it never has the ground through it, however the ground bends.
   * Not over `holes` (a site's lot).
   */
  groundSurface(to, outline, lift, holes, uv) {
    if (outline.length < 3) return;
    const t = this.terrain;
    const s = t.spacing;
    const tris = ShapeUtils.triangulateShape(
      outline.map(([x, z]) => new Vector2(x, z)),
      []
    ).map((k) => [outline[k[0]], outline[k[1]], outline[k[2]]]);
    const xs = outline.map((p) => p[0]);
    const zs = outline.map((p) => p[1]);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - t.origin[0]) / s));
    const i1 = Math.min(t.width - 2, Math.ceil((Math.max(...xs) - t.origin[0]) / s));
    const j0 = Math.max(0, Math.floor((Math.min(...zs) - t.origin[1]) / s));
    const j1 = Math.min(t.depth - 2, Math.ceil((Math.max(...zs) - t.origin[1]) / s));
    const at = (i, j) => [t.origin[0] + i * s, t.origin[1] + j * s];
    const emit = (poly) => {
      const pts = poly.map((v) => [v[0], meshHeightAt(t, v[0], v[1]) + lift, v[1]]);
      for (let n = 1; n + 1 < pts.length; n++) to.tri(pts[0], pts[n], pts[n + 1], [uv(pts[0][0], pts[0][2]), uv(pts[n][0], pts[n][2]), uv(pts[n + 1][0], pts[n + 1][2])]);
    };
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        for (const corners of [
          [at(i, j), at(i + 1, j), at(i, j + 1)],
          [at(i + 1, j + 1), at(i, j + 1), at(i + 1, j)]
        ]) {
          const mx = (corners[0][0] + corners[1][0] + corners[2][0]) / 3;
          const mz = (corners[0][1] + corners[1][1] + corners[2][1]) / 3;
          if (holes.some((h) => insidePolygon(h, mx, mz))) continue;
          const tri = corners.map(([x, z]) => [x, z, 0, 0, 0]);
          if (corners.every(([x, z]) => insidePolygon(outline, x, z)) && !outline.some(([x, z]) => insidePolygon(corners, x, z))) {
            emit(tri);
            continue;
          }
          for (const piece of tris) {
            const cut = clipConvex(tri, piece);
            if (cut.length >= 3) emit(cut);
          }
        }
      }
  }
  /**
   * A block filled as a parking lot: asphalt from its sidewalks' back edge in, a way in from the
   * street nearest each of its ways (`lotWays`: the kerb dropped there and the sidewalk's paving
   * left out, see `siteDrives`, asphalt laid across), and its layout (`parking-lot.ts`): the bays'
   * lines painted, its islands planted (their curbs are `curbs.ts`'s).
   */
  blockLot(builders, block, record, holes, layout) {
    const lots = builders.lots ?? builders.asphalt;
    this.groundSurface(lots, block.outline, LOT_LIFT, holes, (x, z) => [x / TILE_LENGTH, z / TILE_LENGTH]);
    for (const way of lotWays(record)) {
      const mouth = lotMouth(layout.roads, way);
      if (!mouth) continue;
      const { laid, side, s } = mouth;
      const one = this.side(laid, side);
      const samples = trimmedSamples(laid);
      const lo = s - LOT_ENTRANCE / 2;
      const hi = s + LOT_ENTRANCE / 2;
      const at = [lo, ...samples.filter((p) => p.s > lo + 0.05 && p.s < hi - 0.05).map((p) => p.s), hi];
      const uv = (p) => [p[0] / TILE_LENGTH, p[2] / TILE_LENGTH];
      for (let k = 0; k + 1 < at.length; k++) {
        const pa = sampleAt(samples, at[k]);
        const pb = sampleAt(samples, at[k + 1]);
        const pt = (p, o2, up) => {
          const [x, z] = acrossRoad(p, side * o2);
          return [x, this.surfaceY(x, z, p.y) + up, z];
        };
        const q = [
          pt(pa, laid.half, 4e-3),
          pt(pb, laid.half, 4e-3),
          pt(pb, laid.half + one.walk + 0.3, Math.max(4e-3, one.top - 0.01)),
          pt(pa, laid.half + one.walk + 0.3, Math.max(4e-3, one.top - 0.01))
        ];
        if (side > 0) lots.quad(q[0], q[1], q[2], q[3], q.map(uv));
        else lots.quad(q[3], q[2], q[1], q[0], [q[3], q[2], q[1], q[0]].map(uv));
      }
    }
    this.lotPlan(builders, blockLotLayout(block, record, layout));
  }
  /** A lot's layout (`parking-lot.ts`) on its asphalt: its lines painted, its islands' lawn at their curbs' top (tucked under their inner edge). */
  lotPlan(builders, plan) {
    for (const [a, b] of plan.lines) this.lotLine(builders.paint, a, b);
    for (const ring of plan.islands) this.groundSurface(builders.median ?? builders.shoulder, insetRing(ring, 0.05), LOT_ISLAND_TOP, [], () => [BANK_UV + 0.5, 0.5]);
  }
  /**
   * A painted line on a lot, `LOT_LINE` wide, from `a` to `b`: on its asphalt, cut where it crosses
   * the ground's triangles' edges (grid lines and cells' diagonals) so it follows them as the
   * asphalt under it does, and every half metre or so besides.
   */
  lotLine(paint, a, b) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) return;
    const dx = (b[0] - a[0]) / len;
    const dz = (b[1] - a[1]) / len;
    const w = LOT_LINE / 2;
    const wx = -dz * w;
    const wz = dx * w;
    const lift = LOT_LIFT + 0.02;
    const shade = [PAINT_WHITE[0] * 0.9, PAINT_WHITE[1] * 0.9, PAINT_WHITE[2] * 0.9];
    const p = (x, z) => [x, Math.max(meshHeightAt(this.terrain, x, z) + lift, heightAt(this.terrain, x, z) + 0.016), z];
    const sp = this.terrain.spacing;
    const gx = (x) => (x - this.terrain.origin[0]) / sp;
    const gz = (z) => (z - this.terrain.origin[1]) / sp;
    const cuts = /* @__PURE__ */ new Set([0, 1]);
    const n = Math.max(1, Math.ceil(len / 0.5));
    for (let k = 1; k < n; k++) cuts.add(k / n);
    const cross2 = (v0, v1) => {
      if (Math.abs(v1 - v0) < 1e-9) return;
      for (let g = Math.ceil(Math.min(v0, v1)); g <= Math.floor(Math.max(v0, v1)); g++) {
        const f = (g - v0) / (v1 - v0);
        if (f > 1e-4 && f < 1 - 1e-4) cuts.add(f);
      }
    };
    cross2(gx(a[0]), gx(b[0]));
    cross2(gz(a[1]), gz(b[1]));
    cross2(gx(a[0]) + gz(a[1]), gx(b[0]) + gz(b[1]));
    const at = [...cuts].sort((x, y) => x - y);
    for (let k = 0; k + 1 < at.length; k++) {
      const x0 = a[0] + (b[0] - a[0]) * at[k];
      const z0 = a[1] + (b[1] - a[1]) * at[k];
      const x1 = a[0] + (b[0] - a[0]) * at[k + 1];
      const z1 = a[1] + (b[1] - a[1]) * at[k + 1];
      paint.quad(
        p(x0 - wx, z0 - wz),
        p(x0 + wx, z0 + wz),
        p(x1 + wx, z1 + wz),
        p(x1 - wx, z1 - wz),
        [
          [0, 0],
          [0, 0],
          [0, 0],
          [0, 0]
        ],
        [0, 1, 0],
        shade
      );
    }
  }
  /**
   * One road's every piece: asphalt or dirt, verges, paint, sidewalks, bridges. Its lane marks
   * come from the junctions at its ends (`junctionAt`, by node id; by default the view's own
   * layout's).
   */
  drawRoad(to, laid, junctionAt) {
    const samples = trimmedSamples(laid);
    if (samples.length < 2) return;
    const isDirt = laid.road.kind === "dirt";
    this.ribbon(isDirt ? to.dirt : to.asphalt, samples, laid.half, isDirt);
    const medians = isDirt ? [] : medianRuns(laid.section, samples, !!laid.closed, medianCuts(laid, junctionAt ?? this.junctionLookup()), laid.runsOn);
    for (const median of medians) this.median(to, samples, median, laid.index);
    if (laid.shoulder > 0) {
      if (laid.verge) this.raisedVerge(to.shoulder, samples, laid.verge);
      else this.shoulderStrip(to.shoulder, samples, laid.half, laid.shoulder, laid.index, !!laid.closed);
      this.roadside(to.roadside, roadsideOf(this.terrain, laid));
    } else if (laid.walk === 0) this.verge(isDirt ? to.dirt : to.asphalt, samples, laid.half);
    else for (const side of [1, -1]) if (this.side(laid, side).walk <= 0) this.verge(isDirt ? to.dirt : to.asphalt, samples, laid.half, 0, false, [side]);
    if (!isDirt) {
      this.lines(to.paint, laid, samples);
      this.zebras(to.paint, laid, samples);
      this.junctionZebras(to.paint, laid, junctionAt ?? this.junctionLookup());
      this.laneMarks(to.paint, laid, samples, roadMarks(laid, junctionAt ?? this.junctionLookup()));
    }
    for (const side of [1, -1]) {
      const one = this.side(laid, side);
      if (one.walk <= 0) continue;
      if (one.bay) this.bays(to, laid, samples, side, one);
      this.sidewalks(to.walk, laid, samples, side);
    }
    for (const run of bridgeRuns(samples)) this.bridge(to.concrete, run, laid.half, laid.half + (laid.walk > 0 ? laid.walk : 0.6));
  }
  /** One side of a road's sidewalks (1 the left of travel); a road laid out before sides had them reads its one walk. */
  side(laid, side) {
    return laid.sides?.[side === 1 ? 0 : 1] ?? { walk: laid.walk, top: laid.walkTop, bay: null };
  }
  /**
   * A side's parking bays: the asphalt out to where the kerb has stepped back to (stepping out and
   * in again at their ends), a white line along the lane's edge and one across between each two
   * bays ({@link BAY_LENGTH} long).
   */
  bays(to, laid, all, side, one) {
    const bay = one.bay;
    if (!bay) return;
    const samples = withDriveBreaks(laid, all, side).filter((p) => p.s >= bay.lo - 0.06 && p.s <= bay.hi + 0.06);
    for (let i = 0; i + 1 < samples.length; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const ka = kerbStep(one, a.s);
      const kb = kerbStep(one, b.s);
      if (ka < 1e-3 && kb < 1e-3) continue;
      const pt = (p, o) => {
        const [x, z] = acrossRoad(p, side * o);
        return [x, this.surfaceY(x, z, p.y), z];
      };
      const q = [pt(a, laid.half), pt(b, laid.half), pt(b, laid.half + kb), pt(a, laid.half + ka)];
      const uvs = q.map((v) => [v[0] / TILE_LENGTH, v[2] / TILE_LENGTH]);
      if (side > 0) to.asphalt.quad(q[0], q[1], q[2], q[3], uvs);
      else to.asphalt.quad(q[3], q[2], q[1], q[0], [uvs[3], uvs[2], uvs[1], uvs[0]]);
    }
    const seed = laid.index * 5.1 + side;
    const shade = (k) => {
      const wear = 0.84 + hash2(seed, k) * 0.12;
      return [PAINT_WHITE[0] * wear, PAINT_WHITE[1] * wear, PAINT_WHITE[2] * wear];
    };
    this.strip(
      to.paint,
      all,
      bay.s0,
      bay.s1,
      () => side * (laid.half + 0.08),
      () => 0.1,
      shade(0)
    );
    const count = Math.max(1, Math.round((bay.s1 - bay.s0) / BAY_LENGTH));
    const step = (bay.s1 - bay.s0) / count;
    for (let k = 0; k <= count; k++) {
      const s = bay.s0 + k * step;
      const across = (o) => side * o;
      this.patch(
        to.paint,
        all,
        [
          [s - 0.06, across(laid.half)],
          [s + 0.06, across(laid.half)],
          [s + 0.06, across(laid.half + BAY_WIDTH - 0.2)],
          [s - 0.06, across(laid.half + BAY_WIDTH - 0.2)]
        ],
        shade(k + 1)
      );
    }
  }
  /**
   * A road's median between its two directions (its yellow lines are `lines`'): a painted one's
   * hatching; a raised or grass one's island - a kerb all round, a nose at each end, paved on top or
   * turfed inside a kerb's width. A concrete barrier's pieces are street furniture (`network.ts`).
   */
  median(to, samples, run, seed) {
    if (run.kind === "painted") {
      const w = run.half - MEDIAN_LINE_IN - 0.25;
      if (w < 0.25) return;
      const lean = w * 1.4;
      for (let s = run.s0 + 0.5, k = 0; s + lean + 0.45 < run.s1 - 0.5; s += 4, k++) {
        const wear = 0.82 + hash2(seed * 1.7, k) * 0.15;
        const shade = [PAINT_YELLOW[0] * wear, PAINT_YELLOW[1] * wear, PAINT_YELLOW[2] * wear];
        this.patch(
          to.paint,
          samples,
          [
            [s, -w],
            [s + 0.45, -w],
            [s + 0.45 + lean, w],
            [s + lean, w]
          ],
          shade
        );
      }
      return;
    }
    if (run.kind === "planted" && this.plantedMedian(to, samples, run)) return;
    if (run.kind !== "raised" && run.kind !== "grass" && run.kind !== "planted") return;
    const grass = run.kind === "grass";
    const band = 0.2;
    const rows = islandStations(run, samples).map((st) => {
      const p = pointAlong(samples, st.s);
      const y = this.surfaceY(p.x, p.z, p.y) - ROAD_LIFT;
      const pt = (o, up) => {
        const [x, z] = acrossRoad(p, o);
        return [x, y + ROAD_LIFT + up, z];
      };
      const inner = Math.max(0, st.w - band);
      return { s: st.s, c: pt(0, 0), l: pt(st.w, 0), r: pt(-st.w, 0), lt: pt(st.w, ISLAND_HEIGHT), rt: pt(-st.w, ISLAND_HEIGHT), li: pt(inner, ISLAND_HEIGHT), ri: pt(-inner, ISLAND_HEIGHT) };
    });
    const paving = [PAVING_UV, PAVING_UV, PAVING_UV, PAVING_UV];
    const kerb = [KERB_UV, KERB_UV, KERB_UV, KERB_UV];
    const turf = to.median ?? to.shoulder;
    for (let k = 0; k + 1 < rows.length; k++) {
      const a = rows[k];
      const b = rows[k + 1];
      if (b.s - a.s < 1e-4 && Math.hypot(b.l[0] - a.l[0], b.l[2] - a.l[2]) < 1e-4) continue;
      if (grass) {
        to.walk.quad(a.li, b.li, b.lt, a.lt, paving);
        to.walk.quad(a.rt, b.rt, b.ri, a.ri, paving);
        const u = BANK_UV + 0.5;
        turf.quad(a.ri, b.ri, b.li, a.li, [
          [u, a.s],
          [u, b.s],
          [u, b.s],
          [u, a.s]
        ]);
      } else to.walk.quad(a.rt, b.rt, b.lt, a.lt, paving);
      for (const [p, q, pt, qt] of [
        [a.l, b.l, a.lt, b.lt],
        [a.r, b.r, a.rt, b.rt]
      ]) {
        const mx = (p[0] + q[0]) / 2 - (a.c[0] + b.c[0]) / 2;
        const mz = (p[2] + q[2]) / 2 - (a.c[2] + b.c[2]) / 2;
        to.walk.quad(p, q, qt, pt, kerb, [mx, 0, mz]);
      }
    }
  }
  /**
   * A planted median's paving: its edge walk kind's pieces along each side, back to back, facing
   * out to the lanes (bent along the road as a sidewalk's are, the walk kind's fill between where
   * it is wider than two of them), and round each nose the walk's section swept round a half
   * circle in to the median's middle. What stands on it is street furniture (`network.ts`).
   * False (drawn as a raised island instead) when its planting or edge is not known.
   */
  plantedMedian(to, samples, run) {
    return false;
  }
  /** One junction: its asphalt, the sidewalks round its corners, its verge. */
  drawJunction(builders, junction) {
    if (junction.outline.length < 3) return;
    const { node } = junction;
    const to = junction.dirt ? builders.dirt : builders.asphalt;
    const y = (x, z) => this.surfaceY(x, z, node.y);
    const centre = [node.x, y(node.x, node.z), node.z];
    const mouth = mouths(junction);
    const outline = [];
    junction.outline.forEach((a, i) => {
      outline.push(a);
      if (!mouth[i]) return;
      const b = junction.outline[(i + 1) % junction.outline.length];
      for (let k = 1; k < ACROSS.length - 1; k++) {
        const t = (ACROSS[k] - ACROSS[0]) / (ACROSS[ACROSS.length - 1] - ACROSS[0]);
        outline.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    });
    for (let i = 0; i < outline.length; i++) {
      const [ax, az] = outline[i];
      const [bx, bz] = outline[(i + 1) % outline.length];
      to.tri(
        centre,
        [ax, y(ax, az), az],
        [bx, y(bx, bz), bz],
        [
          [node.x / TILE_LENGTH, node.z / TILE_LENGTH],
          [ax / TILE_LENGTH, az / TILE_LENGTH],
          [bx / TILE_LENGTH, bz / TILE_LENGTH]
        ]
      );
    }
    if (!junction.dirt) this.throughLines(builders.paint, junction);
    const drops = node.bulb && junction.arms.length === 1 ? this.bulbDrops(junction) : [];
    for (const corner of junction.corners) {
      const own = [...corner === junction.corners[0] ? drops : [], ...(corner.ramps ?? []).map(([a, b]) => [a, b, a, a])];
      this.cornerWalk(builders.walk, corner.points, corner.walk, corner.walkEnd, node.y, own);
    }
    const shoulder = junctionShoulder(junction);
    const raised = junctionVerge(junction, this.terrain.spacing);
    if (raised) this.raisedJunction(builders.shoulder, junction, raised);
    else if (shoulder > 0) this.junctionShoulder(builders.shoulder, junction, y(node.x, node.z), shoulder);
    else this.junctionVerge(to, junction.outline, node.x, node.z, y(node.x, node.z));
  }
  /**
   * A raised road's verge either side (`vergeSection`): its gravel fringe from the asphalt's edge,
   * level but for a few centimetres' fall, then the bank down to the grass and a toe on under it.
   * The fringe's across runs 0 to {@link RAISED_FRINGE_UV} (gravel all the way: the shoulder
   * material's fade starts further across); the bank's is {@link BANK_UV} on (the material draws
   * it as the ground, lit as it leans).
   */
  raisedVerge(to, samples, verge) {
    const section = vergeSection(verge);
    for (const side of [1, -1]) {
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i];
        const b = samples[i + 1];
        if (a.bridge || b.bridge) continue;
        const at = (p, k) => {
          const [o, h] = section[k];
          const [x, z] = acrossRoad(p, side * o);
          return [x, p.y + h, z];
        };
        const facing = [-a.dz * side, 1, a.dx * side];
        for (let k = 0; k + 1 < section.length; k++) {
          const u0 = vergeUv(k);
          const u1 = vergeUv(k + 1, k);
          to.quad(
            at(a, k),
            at(b, k),
            at(b, k + 1),
            at(a, k + 1),
            [
              [u0, a.s],
              [u0, b.s],
              [u1, b.s],
              [u1, a.s]
            ],
            facing
          );
        }
      }
    }
  }
  /**
   * A raised junction's fringe and bank round the edges of its outline that are not its roads'
   * mouths (`junctionEdges`), the same section as its raised roads' at their ends.
   */
  raisedJunction(to, junction, verge) {
    const sections = (junctionVerges(junction, this.terrain.spacing) ?? junction.outline.map(() => verge)).map((v) => vergeSection(v));
    const y = junction.node.y;
    for (const edge of junctionEdges(junction)) {
      const at = (o, c, section, k) => {
        const [out, h] = section[k];
        return [o[0] + c[0] * out, y + h, o[1] + c[1] * out];
      };
      const sa = sections[edge.i];
      const sb = sections[edge.j];
      const facing = [(edge.ca[0] + edge.cb[0]) / 2, 1, (edge.ca[1] + edge.cb[1]) / 2];
      for (let k = 0; k + 1 < sa.length; k++) {
        const u0 = vergeUv(k);
        const u1 = vergeUv(k + 1, k);
        to.quad(
          at(edge.a, edge.ca, sa, k),
          at(edge.b, edge.cb, sb, k),
          at(edge.b, edge.cb, sb, k + 1),
          at(edge.a, edge.ca, sa, k + 1),
          [
            [u0, 0],
            [u0, 1],
            [u1, 1],
            [u1, 0]
          ],
          facing
        );
      }
    }
  }
  /**
   * A road's lines carried on through a junction where it meets just one other road, more or less
   * straight on (a country road widening into a main street, a bend): the centre line and the
   * outermost white line each side, curving from the one road's to the other's over the
   * junction's flat asphalt, so a road that widens or narrows there is marked all the way.
   */
  throughLines(to, junction) {
    if (junction.arms.length !== 2) return;
    const [a, b] = junction.arms;
    if (a.dx * b.dx + a.dz * b.dz > -0.5) return;
    const ma = mouthOf(junction, a);
    const mb = mouthOf(junction, b);
    if (!ma || !mb) return;
    const la = edgeLines(a);
    const lb = edgeLines(b);
    const { node } = junction;
    const from = (rho) => [ma.x + ma.ox * 0.5 + ma.oz * rho, ma.z + ma.oz * 0.5 - ma.ox * rho];
    const until = (rho) => [mb.x + mb.ox * 0.5 - mb.oz * rho, mb.z + mb.oz * 0.5 + mb.ox * rho];
    const pairs = [];
    if (la.centre && lb.centre) for (const side of [-1, 1]) pairs.push([side * DOUBLE_GAP, side * DOUBLE_GAP, 0.11, PAINT_YELLOW]);
    if (la.white > 0 && lb.white > 0) for (const side of [-1, 1]) pairs.push([side * la.white, side * lb.white, 0.12, PAINT_WHITE]);
    for (const [ra, rb, width, colour] of pairs) {
      const p = from(ra);
      const q = until(rb);
      const m = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const at = (t) => {
        const h0 = 2 * t ** 3 - 3 * t ** 2 + 1;
        const h1 = t ** 3 - 2 * t ** 2 + t;
        const h2 = -2 * t ** 3 + 3 * t ** 2;
        const h3 = t ** 3 - t ** 2;
        return [h0 * p[0] - h1 * m * ma.ox + h2 * q[0] + h3 * m * mb.ox, h0 * p[1] - h1 * m * ma.oz + h2 * q[1] + h3 * m * mb.oz];
      };
      const steps = Math.max(6, Math.ceil(m));
      const line = Array.from({ length: steps + 1 }, (_, k) => at(k / steps));
      const shade = [colour[0] * 0.9, colour[1] * 0.9, colour[2] * 0.9];
      let prev = null;
      line.forEach((pt, k) => {
        const ahead = line[Math.min(k + 1, steps)];
        const behind = line[Math.max(k - 1, 0)];
        const dx = ahead[0] - behind[0];
        const dz = ahead[1] - behind[1];
        const d = Math.hypot(dx, dz) || 1;
        const nx = -dz / d * (width / 2);
        const nz = dx / d * (width / 2);
        const edge = [
          [pt[0] - nx, 0, pt[1] - nz],
          [pt[0] + nx, 0, pt[1] + nz]
        ];
        for (const e of edge) e[1] = this.surfaceY(e[0], e[2], node.y) + PAINT_LIFT;
        if (prev)
          to.quad(
            prev[0],
            prev[1],
            edge[1],
            edge[0],
            [
              [0, 0],
              [0, 0],
              [0, 0],
              [0, 0]
            ],
            [0, 1, 0],
            shade
          );
        prev = edge;
      });
    }
  }
  /**
   * The asphalt's height at a point of a road whose surface is `roadY` there: the road's own
   * height, never the ground's. Every piece that meets another - a ribbon's end and a junction's
   * edge, a kerb and the asphalt - is then at exactly one height, with no crack between.
   */
  surfaceY(x, z, roadY) {
    return roadY + ROAD_LIFT;
  }
  /**
   * A gravel fringe's height (a road's shoulder, a lot's) `k` of the way across it - 0 its inner
   * edge, on the paving's edge, where it is `y` as the paving is; 1 its outer edge - where its own
   * section puts it at `y`: never over the same section laid on the ground under it (as a road's
   * shoulder is over the ground graded under the road, `ROAD_SINK`). On ground graded as usual
   * the two are the same; where the ground is lower (dug out, or falling away down a bank) the
   * fringe follows it down instead of standing over it on its own flat plane.
   */
  fringeY(x, z, y, k) {
    if (k <= 0) return y;
    return Math.min(y, meshHeightAt(this.terrain, x, z) + FRINGE_OVER_GROUND - SHOULDER_DROP * k);
  }
  ribbon(to, samples, half, isDirt) {
    const cols = ACROSS.length;
    const row = samples.map(
      (p) => ACROSS.map((a) => {
        const [x, z] = acrossRoad(p, a * half);
        return { at: [x, this.surfaceY(x, z, p.y), z], a, s: p.s };
      })
    );
    for (let i = 0; i < samples.length - 1; i++)
      for (let j = 0; j < cols - 1; j++) {
        const q = [row[i][j], row[i][j + 1], row[i + 1][j + 1], row[i + 1][j]];
        const uvs = q.map((v) => isDirt ? [(v.a + 1) / 2, v.s / (half * 2)] : [v.at[0] / TILE_LENGTH, v.at[2] / TILE_LENGTH]);
        to.quad(q[0].at, q[1].at, q[2].at, q[3].at, uvs);
      }
  }
  /**
   * A ribbon's shoulders: gravel either side, about `width` wide. Not a strip with an edge: it starts
   * a little over the asphalt's edge (raggedly, the way gravel spills onto a road) and slopes down
   * through the ground beside it, so the field closes over its outer part wherever the ground
   * happens to be and there is no line where it ends; never over the ground under it by more than
   * its section is on graded ground (`fringeY`), across it in {@link FRINGE_ACROSS} steps. Its
   * width wanders along the road, and it runs a little way into each junction so it meets the
   * junction's own shoulder with no gap.
   */
  shoulderStrip(to, samples, half, width, seed, closed = false) {
    if (samples.length < 2) return;
    const first = samples[0];
    const last = samples[samples.length - 1];
    const back = (p, k) => ({ ...p, x: p.x - p.dx * k, z: p.z - p.dz * k, s: p.s - k });
    const run = closed ? samples : [back(first, SHOULDER_INTO_JUNCTION), ...samples, back(last, -SHOULDER_INTO_JUNCTION)];
    const ends = (p) => !closed && (p === run[0] || p === run[run.length - 1] || p === first || p === last);
    const loop = last.s - first.s;
    for (const side of [1, -1]) {
      const salt = seed * 13.7 + side * 5.3;
      for (let i = 0; i < run.length - 1; i++) {
        const a = run[i];
        const b = run[i + 1];
        if (a.bridge || b.bridge) continue;
        const at = (p, k) => {
          const wobble = (s) => width * (1 + 0.28 * Math.sin(s * 0.09 + salt) + 0.14 * Math.sin(s * 0.31 + salt * 1.7));
          const k6 = closed ? (p.s - first.s) / 6 : 1;
          const wide = ends(p) ? width : k6 < 1 ? wobble(p.s + loop) * (1 - k6) + wobble(p.s) * k6 : wobble(p.s);
          const out = half + wide * k;
          const [x, z] = acrossRoad(p, side * out);
          return [x, this.fringeY(x, z, this.surfaceY(p.x, p.z, p.y) - SHOULDER_DROP * k, k), z];
        };
        for (let r = 0; r + 1 < FRINGE_ACROSS.length; r++) {
          const k0 = FRINGE_ACROSS[r];
          const k1 = FRINGE_ACROSS[r + 1];
          to.quad(at(a, k0), at(b, k0), at(b, k1), at(a, k1), [
            [k0, a.s],
            [k0, b.s],
            [k1, b.s],
            [k1, a.s]
          ]);
        }
      }
    }
  }
  /** A junction's shoulder: outward from each edge of its outline that is not a road's mouth. */
  junctionShoulder(to, junction, y, width) {
    const { node, outline } = junction;
    const n = outline.length;
    const mouth = mouths(junction);
    const normal = outline.map((a, i) => {
      const b = outline[(i + 1) % n];
      let nx = b[1] - a[1];
      let nz = -(b[0] - a[0]);
      const d = Math.hypot(nx, nz) || 1;
      nx /= d;
      nz /= d;
      if (nx * ((a[0] + b[0]) / 2 - node.x) + nz * ((a[1] + b[1]) / 2 - node.z) < 0) {
        nx = -nx;
        nz = -nz;
      }
      return [nx, nz];
    });
    const corner = outline.map((p, i) => {
      const prev = (i - 1 + n) % n;
      const across = mouth[prev] ? outline[prev] : mouth[i] ? outline[(i + 1) % n] : null;
      if (across) {
        const dx = p[0] - across[0];
        const dz = p[1] - across[1];
        const d2 = Math.hypot(dx, dz) || 1;
        return [dx / d2, dz / d2];
      }
      let x = 0;
      let z = 0;
      if (!mouth[prev]) {
        x += normal[prev][0];
        z += normal[prev][1];
      }
      if (!mouth[i]) {
        x += normal[i][0];
        z += normal[i][1];
      }
      const d = Math.hypot(x, z) || 1;
      return [x / d, z / d];
    });
    const point = (k, c, o) => {
      const out = width * k;
      const x = o[0] + c[0] * out;
      const z = o[1] + c[1] * out;
      return [x, this.fringeY(x, z, y - SHOULDER_DROP * k, k), z];
    };
    for (let i = 0; i < n; i++) {
      if (mouth[i]) continue;
      const j = (i + 1) % n;
      const a = outline[i];
      const b = outline[j];
      for (let r = 0; r + 1 < FRINGE_ACROSS.length; r++) {
        const k0 = FRINGE_ACROSS[r];
        const k1 = FRINGE_ACROSS[r + 1];
        to.quad(
          point(k0, corner[i], a),
          point(k0, corner[j], b),
          point(k1, corner[j], b),
          point(k1, corner[i], a),
          [
            [k0, 0],
            [k0, 1],
            [k1, 1],
            [k1, 0]
          ],
          [0, 1, 0]
        );
      }
    }
  }
  /**
   * A lip down and out from each edge of a ribbon (`half` out, starting `drop0` under the road),
   * skipping bridge spans (they have parapets). `faded`: drawn in the shoulder's material at the
   * ground's colour.
   */
  verge(to, samples, half, drop0 = 0, faded = false, sides = [1, -1]) {
    for (const side of sides) {
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i];
        const b = samples[i + 1];
        if (a.bridge || b.bridge) continue;
        const top = (p, out2, drop) => {
          const [x, z] = acrossRoad(p, side * (half + out2));
          return [x, this.surfaceY(p.x, p.z, p.y) - drop, z];
        };
        const n = [-a.dz * side, 0.6, a.dx * side];
        const out = faded ? SOFT_LIP_OUT : VERGE_OUT;
        const q = [top(a, 0, drop0), top(b, 0, drop0), top(b, out, drop0 + VERGE_DROP), top(a, out, drop0 + VERGE_DROP)];
        const uvs = faded ? q.map(() => [1, 0]) : q.map((v) => [v[0] / TILE_LENGTH, v[2] / TILE_LENGTH]);
        to.quad(q[0], q[1], q[2], q[3], uvs, n);
      }
    }
  }
  /** The verge lip round a junction's outline, outward from its centre. */
  junctionVerge(to, outline, cx, cz, y) {
    for (let i = 0; i < outline.length; i++) {
      const [ax, az] = outline[i];
      const [bx, bz] = outline[(i + 1) % outline.length];
      const out = (x, z) => {
        const d = Math.hypot(x - cx, z - cz) || 1;
        return [x + (x - cx) / d * VERGE_OUT, z + (z - cz) / d * VERGE_OUT];
      };
      const [aox, aoz] = out(ax, az);
      const [box, boz] = out(bx, bz);
      const uv = (x, z) => [x / TILE_LENGTH, z / TILE_LENGTH];
      to.quad([ax, y, az], [bx, y, bz], [box, y - VERGE_DROP, boz], [aox, y - VERGE_DROP, aoz], [uv(ax, az), uv(bx, bz), uv(box, boz), uv(aox, aoz)], [(ax + bx) / 2 - cx, 1, (az + bz) / 2 - cz]);
    }
  }
  /**
   * Painted lines: thin strips a few millimetres over the asphalt. Not ruler-straight: each wanders
   * a centimetre or two and varies a little in width, dashes are not all one length, and some are
   * more worn than others - the way a road painted by a machine on a lorry looks.
   */
  lines(to, laid, samples) {
    const set = linesOf(laid.section);
    if (!set.length) return;
    const s0 = samples[0].s;
    const s1 = samples[samples.length - 1].s;
    const crossings = laid.road.crossings ?? [];
    const seed = laid.index * 7.31;
    const street = laid.section.passing === "street";
    const nearEnd = street ? STREET_NO_PASSING_NEAR_END : NO_PASSING_NEAR_END;
    const closed = !!laid.closed && s1 - s0 > 30;
    const openStart = closed || !!laid.runsOn?.[0];
    const openEnd = closed || !!laid.runsOn?.[1];
    const endStart = openStart ? 0 : 0.5;
    const endEnd = openEnd ? 0 : 0.5;
    const wrap = (s) => closed ? s0 + ((s - s0) % (s1 - s0) + (s1 - s0)) % (s1 - s0) : s;
    const noPassing = (s) => {
      if (!openStart && s - s0 < nearEnd || !openEnd && s1 - s < nearEnd) return true;
      const a = sampleAt(samples, closed ? wrap(s - 12) : Math.max(s0, s - 12));
      const b = sampleAt(samples, closed ? wrap(s + 12) : Math.min(s1, s + 12));
      const angle = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
      return angle > 1e-4 && (closed ? 24 : b.s - a.s) / angle < NO_PASSING_RADIUS;
    };
    const steady = (s) => closed ? 1 : Math.min(1, Math.max(0, (Math.min(openStart ? Infinity : s - s0, openEnd ? Infinity : s1 - s) - 0.5) / 3));
    const onward = (f) => (s) => {
      if (!closed || s - s0 >= 6) return f(s);
      const t = (s - s0) / 6;
      return f(s + (s1 - s0)) * (1 - t) + f(s) * t;
    };
    set.forEach((line, l) => {
      const across = line.across;
      const colour = line.yellow ? PAINT_YELLOW : PAINT_WHITE;
      const pieces = [];
      const dashes = (from, until, at) => {
        for (let k = 0, s = from + 1.5; s < until - 1; k++) {
          const on = 3 + (hash2(seed + l, k) - 0.5) * 0.5;
          const off = 9 + (hash2(seed + l + 50, k) - 0.5) * 0.8;
          pieces.push([s, Math.min(until - 1, s + on), 0.82 + hash2(seed + l + 9, k) * 0.18, at]);
          s += on + off;
        }
      };
      if (line.centre) {
        const runs = [];
        for (let s = s0 + endStart; s < s1 - endEnd; s += 1) {
          const blocked = !line.dashed || noPassing(s);
          const last = runs[runs.length - 1];
          if (last && last.blocked === blocked) last.until = Math.min(s1 - endEnd, s + 1);
          else runs.push({ from: s, until: Math.min(s1 - endEnd, s + 1), blocked });
        }
        for (const run of runs) if (!run.blocked && run.until - run.from < (street ? STREET_MIN_PASSING : MIN_PASSING)) run.blocked = true;
        const merged = [];
        for (const run of runs) {
          const last = merged[merged.length - 1];
          if (last && last.blocked === run.blocked) last.until = run.until;
          else merged.push({ ...run });
        }
        for (const run of merged)
          if (run.blocked) for (const side of [-1, 1]) pieces.push([run.from, run.until, 0.9, across + side * DOUBLE_GAP]);
          else dashes(run.from, run.until, across);
      } else if (line.dashed) dashes(s0, s1, across);
      else pieces.push([s0 + endStart, s1 - endEnd, 0.9, across]);
      for (const [a, b, wear, at] of pieces) {
        const shade = [colour[0] * wear, colour[1] * wear, colour[2] * wear];
        const cuts = [a];
        for (const c of crossings)
          if (c + 2.5 > a && c - 2.5 < b) {
            cuts.push(c - 2.5, c + 2.5);
          }
        cuts.push(b);
        for (let k = 0; k + 1 < cuts.length; k += 2) {
          const from = Math.max(a, cuts[k]);
          const until = Math.min(b, cuts[k + 1]);
          if (until - from < 0.3) continue;
          this.strip(
            to,
            samples,
            from,
            until,
            onward((s) => at + wander(s, seed + l) * steady(s)),
            onward((s) => line.width * (1 + 0.08 * Math.sin(s * 0.53 + seed) * steady(s))),
            shade
          );
        }
      }
    });
  }
  /** One strip of paint along a road between two distances, at an offset and width that may vary. */
  strip(to, samples, from, until, offset, width, shade) {
    const steps = Math.max(1, Math.ceil((until - from) / 1.5));
    const at = /* @__PURE__ */ new Set();
    for (let k = 0; k <= steps; k++) at.add(from + (until - from) * k / steps);
    for (const p of samples) if (p.s > from && p.s < until) at.add(p.s);
    let prev = null;
    let i = 0;
    for (const s of [...at].sort((x, y) => x - y)) {
      const o = offset(s);
      const w = width(s) / 2;
      while (i < samples.length - 2 && samples[i + 1].s < s) i++;
      const a = samples[i];
      const b = samples[Math.min(i + 1, samples.length - 1)];
      const f = b.s > a.s ? Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s))) : 0;
      const edge = [this.paintPoint(a, b, f, o - w), this.paintPoint(a, b, f, o + w)];
      if (prev)
        to.quad(
          prev[0],
          prev[1],
          edge[1],
          edge[0],
          [
            [0, 0],
            [0, 0],
            [0, 0],
            [0, 0]
          ],
          [0, 1, 0],
          shade
        );
      prev = edge;
    }
  }
  /**
   * A point of paint on the asphalt's mesh between two of a road's samples (`f` of the way from
   * `a` to `b`), `d` across: blended between the two rows' points at that offset, as the asphalt's
   * quads are, and lifted to paint height.
   */
  paintPoint(a, b, f, d) {
    const [ax, az] = acrossRoad(a, d);
    const [bx, bz] = acrossRoad(b, d);
    const ya = this.surfaceY(ax, az, a.y);
    const yb = this.surfaceY(bx, bz, b.y);
    return [ax + (bx - ax) * f, ya + (yb - ya) * f + PAINT_LIFT, az + (bz - az) * f];
  }
  /**
   * A convex patch of paint on a road, its points [along, across]: cut at each of the road's
   * sample rows, so every piece lies on one row of the asphalt's quads and bends with the road
   * over a crest or a dip, and each piece's points put on the mesh as `strip`'s are.
   */
  patch(to, samples, poly, shade) {
    const along2 = poly.map((p) => p[0]);
    const lo = Math.max(Math.min(...along2), samples[0].s);
    const hi = Math.min(Math.max(...along2), samples[samples.length - 1].s);
    if (hi - lo < 1e-3) return;
    const cuts = [lo, ...samples.filter((p) => p.s > lo + 1e-4 && p.s < hi - 1e-4).map((p) => p.s), hi];
    let i = 0;
    for (let k = 0; k + 1 < cuts.length; k++) {
      const s0 = cuts[k];
      const s1 = cuts[k + 1];
      const piece = clipHalf2(
        clipHalf2(poly, (v) => v[0] - s0),
        (v) => s1 - v[0]
      );
      if (piece.length < 3) continue;
      const mid = (s0 + s1) / 2;
      while (i < samples.length - 2 && samples[i + 1].s < mid) i++;
      const a = samples[i];
      const b = samples[i + 1];
      const pts = piece.map(([s, o]) => this.paintPoint(a, b, b.s > a.s ? Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s))) : 0, o));
      for (let j = 1; j + 1 < pts.length; j++)
        to.tri(
          pts[0],
          pts[j],
          pts[j + 1],
          [
            [0, 0],
            [0, 0],
            [0, 0]
          ],
          [0, 1, 0],
          shade
        );
    }
  }
  /**
   * A road's lane marks (`lane-marks.ts`): a stop bar on each approach that has one, and where a
   * main street splits for turns, the white line between its lanes and an arrow in each.
   */
  laneMarks(to, laid, samples, marks) {
    if (samples.length < 2) return;
    const seed = laid.index * 3.7;
    const worn = (k, base = 0.84) => {
      const wear = base + hash2(seed, k) * (0.96 - base);
      return [PAINT_WHITE[0] * wear, PAINT_WHITE[1] * wear, PAINT_WHITE[2] * wear];
    };
    const lo = samples[0].s;
    const hi = samples[samples.length - 1].s;
    marks.lines.forEach((line, k) => {
      const from = Math.max(lo, line.s0);
      const until = Math.min(hi, line.s1);
      if (until - from < 0.3) return;
      const shade = worn(300 + k, 0.86);
      if (!line.dashed) {
        this.strip(
          to,
          samples,
          from,
          until,
          () => line.offset,
          () => 0.12,
          shade
        );
        return;
      }
      const forward = line.offset > 0;
      for (let s = forward ? until - LANE_GAP : from + LANE_GAP; forward ? s - LANE_DASH > from : s + LANE_DASH < until; s += forward ? -(LANE_DASH + LANE_GAP) : LANE_DASH + LANE_GAP) {
        const a = forward ? s - LANE_DASH : s;
        this.strip(
          to,
          samples,
          a,
          a + LANE_DASH,
          () => line.offset,
          () => 0.12,
          shade
        );
      }
    });
    marks.approaches.forEach((approach, k) => {
      const { stop } = approach;
      if (stop?.dashed) {
        const lo2 = Math.min(stop.o0, stop.o1);
        const hi2 = Math.max(stop.o0, stop.o1);
        const n = Math.max(1, Math.round((hi2 - lo2) / 1.2));
        const w = (hi2 - lo2) / n;
        for (let d = 0; d < n; d++)
          this.strip(
            to,
            samples,
            stop.s0 - 0.1,
            stop.s1 + 0.1,
            () => lo2 + (d + 0.5) * w,
            () => w * 0.55,
            worn(100 + k * 9 + d, 0.88)
          );
      } else if (stop)
        this.strip(
          to,
          samples,
          stop.s0,
          stop.s1,
          () => (stop.o0 + stop.o1) / 2,
          () => Math.abs(stop.o1 - stop.o0),
          worn(100 + k, 0.88)
        );
      approach.arrows.forEach((arrow, n) => {
        const shade = worn(200 + k * 7 + n, 0.86);
        for (const piece of arrowShape(arrow.turns)) {
          const poly = piece.map(([f, r]) => [arrow.s + arrow.sign * f, arrow.offset + arrow.sign * r]);
          this.patch(to, samples, poly, shade);
        }
      });
    });
  }
  /** The view's own layout's junctions, by node id. */
  junctionLookup() {
    const layout = this.network();
    if (this.byNode?.layout !== layout) this.byNode = { layout, junctions: new Map(layout.junctions.map((j) => [j.node.id, j])) };
    const junctions = this.byNode.junctions;
    return (id) => junctions.get(id);
  }
  /** A zebra at each of a road's crossings: bars along the road, a metre apart, across its width. */
  zebras(to, laid, samples) {
    const s0 = samples[0].s;
    const s1 = samples[samples.length - 1].s;
    for (const c of laid.road.crossings ?? []) {
      if (c - 1.5 < s0 || c + 1.5 > s1) continue;
      const seed = c * 3.1 + laid.index;
      for (let across = -laid.half + 0.8; across <= laid.half - 0.7; across += 1) {
        const wear = 0.85 + hash2(seed, across) * 0.15;
        const shade = [PAINT_WHITE[0] * wear, PAINT_WHITE[1] * wear, PAINT_WHITE[2] * wear];
        this.strip(
          to,
          samples,
          c - 1.5,
          c + 1.5,
          (s) => across + wander(s, seed) * 0.5,
          () => 0.5,
          shade
        );
      }
    }
  }
  /**
   * The zebras across a road's ends at its junctions (`JunctionCrossing`): bars along the road a
   * metre apart across its lanes, from `c0` to `c1` out from the node, on the junction's flat
   * asphalt (the road's own centre line, held level there).
   */
  junctionZebras(to, laid, junctionAt) {
    const samples = laid.samples;
    if (samples.length < 2) return;
    const length = samples[samples.length - 1].s;
    for (const end of [0, 1]) {
      const id = end === 0 ? laid.road.from : laid.road.to;
      const junction = id === void 0 ? void 0 : junctionAt(id);
      for (const z of junction?.crossings ?? []) {
        if (z.road !== laid.index || z.end !== end) continue;
        const s0 = end === 0 ? z.c0 : length - z.c1;
        const s1 = end === 0 ? z.c1 : length - z.c0;
        if (s0 < 0 || s1 > length || s1 - s0 < 0.5) continue;
        const seed = s0 * 3.1 + laid.index;
        const band = laid.section.band;
        for (let across = -band + 0.8; across <= band - 0.7; across += 1) {
          const wear = 0.85 + hash2(seed, across) * 0.15;
          const shade = [PAINT_WHITE[0] * wear, PAINT_WHITE[1] * wear, PAINT_WHITE[2] * wear];
          this.strip(
            to,
            samples,
            s0,
            s1,
            (s) => across + wander(s, seed) * 0.5,
            () => 0.5,
            shade
          );
        }
      }
    }
  }
  /** A road's sidewalk on one side: a kerb face, the paving on top, and a skirt down to the ground outside. */
  sidewalks(to, laid, all, side) {
    const one = this.side(laid, side);
    {
      const samples = withDriveBreaks(laid, all, side);
      const top = walkTops(laid, samples, side, all[0].s, all[all.length - 1].s);
      const inner = kerbTops(laid, samples, side, top);
      const edge = samples.map((p, k) => {
        const nx = -p.dz * side;
        const nz = p.dx * side;
        const [ix, iz] = acrossRoad(p, side * (laid.half + kerbStep(one, p.s)));
        const [ox, oz] = acrossRoad(p, side * (laid.half + one.walk));
        const y = this.surfaceY(ix, iz, p.y);
        return { ix, iz, ox, oz, y, nx, nz, top: top[k], inner: inner[k], s: p.s };
      });
      const drives = (laid.drives ?? []).filter((d) => d.side === side);
      this.walkStrip(to, edge, (a, b) => drives.some((d) => a.s >= (d.core?.[0] ?? d.s0) - 1e-3 && b.s <= (d.core?.[1] ?? d.s1) + 1e-3));
    }
  }
  /** Where round a cul-de-sac's kerb (its first corner's curve, by distance along it) houses' driveways cross its sidewalk. */
  bulbDrops(junction) {
    return [];
  }
  /**
   * A sidewalk round a junction's corner curve: outward from the curve by `width`. Across `drops`
   * (stretches by distance along the curve) its kerb is dropped and its paving left out, sloping
   * down to it either side, as along a road (`kerbTops`).
   */
  cornerWalk(to, given, from, until, y0, drops = []) {
    const curve = [given[0]];
    const along2 = [0];
    const breaks = drops.flatMap(([c0, c1, k0, k1]) => [c0 - DRIVE_TAPER2, c0, c1, c1 + DRIVE_TAPER2, ...k0 !== void 0 && k1 !== void 0 ? [k0, k1] : []]).sort((a, b) => a - b);
    let run = 0;
    for (let k = 0; k + 1 < given.length; k++) {
      const [ax, az] = given[k];
      const [bx, bz] = given[k + 1];
      const len = Math.hypot(bx - ax, bz - az);
      for (const c of breaks)
        if (c > run + 0.05 && c < run + len - 0.05) {
          const t = (c - run) / len;
          curve.push([ax + (bx - ax) * t, az + (bz - az) * t]);
          along2.push(c);
        }
      run += len;
      curve.push(given[k + 1]);
      along2.push(run);
    }
    const n = curve.length;
    const normal = (k) => {
      const [px, pz] = curve[k];
      const [qx, qz] = curve[k + 1];
      const len = Math.hypot(qx - px, qz - pz) || 1;
      return [(qz - pz) / len, -(qx - px) / len];
    };
    const edge = curve.map(([x, z], k) => {
      const n1 = normal(Math.max(0, k - 1));
      const n2 = normal(Math.min(n - 2, k));
      let nx = n1[0] + n2[0];
      let nz = n1[1] + n2[1];
      const len = Math.hypot(nx, nz) || 1;
      nx /= len;
      nz /= len;
      const stretch = 1 / Math.max(0.5, nx * n1[0] + nz * n1[1]);
      const f = n > 1 ? k / (n - 1) : 0;
      const width = from + (until - from) * f * f * (3 - 2 * f);
      let t = 1;
      for (const [c0, c1] of drops) t = Math.min(t, Math.max(c0 - along2[k], along2[k] - c1, 0) / DRIVE_TAPER2);
      return {
        ix: x,
        iz: z,
        ox: x + nx * width * stretch,
        oz: z + nz * width * stretch,
        y: this.surfaceY(x, z, y0),
        nx,
        nz,
        top: KERB,
        inner: Math.min(KERB, DRIVE_FOOT + (KERB - DRIVE_FOOT) * Math.min(1, Math.max(0, t))),
        s: along2[k]
      };
    });
    this.walkStrip(to, edge, (a, b) => drops.some(([c0, c1, k0, k1]) => a.s >= (k0 ?? c0) - 1e-3 && b.s <= (k1 ?? c1) + 1e-3));
  }
  walkStrip(to, edge, bare = () => false) {
    for (let k = 0; k + 1 < edge.length; k++) {
      const a = edge[k];
      const b = edge[k + 1];
      const ta = a.top ?? KERB;
      const tb = b.top ?? KERB;
      const ia = a.inner ?? ta;
      const ib = b.inner ?? tb;
      const out = [a.nx, 0, a.nz];
      const inward = [-a.nx, 0, -a.nz];
      const kerb = [KERB_UV, KERB_UV, KERB_UV, KERB_UV];
      to.quad([a.ix, a.y, a.iz], [b.ix, b.y, b.iz], [b.ix, b.y + ib, b.iz], [a.ix, a.y + ia, a.iz], kerb, inward);
      if (!bare(a, b)) to.quad([a.ix, a.y + ia, a.iz], [b.ix, b.y + ib, b.iz], [b.ox, b.y + tb, b.oz], [a.ox, a.y + ta, a.oz], [PAVING_UV, PAVING_UV, PAVING_UV, PAVING_UV]);
      to.quad([a.ox, a.y + ta, a.oz], [b.ox, b.y + tb, b.oz], [b.ox, b.y - 0.6, b.oz], [a.ox, a.y - 0.6, a.oz], kerb, out);
    }
  }
  /**
   * A block's paving: its outline filled, cut small enough to follow the ground, at kerb height. Not
   * over `cuts` (convex outlines: a site's lot), which are cut out of each triangle exactly - a hole
   * handed to the triangulator next to the outline's own edge came out wrong.
   */
  paving(to, outline, lift = KERB, cuts = [], uv = PAVING_UV, world = false, fine = 6) {
    const tris = ShapeUtils.triangulateShape(
      outline.map(([x, z]) => new Vector2(x, z)),
      []
    );
    const y = (x, z) => (fine < 6 ? Math.max(heightAt(this.terrain, x, z), meshHeightAt(this.terrain, x, z)) : heightAt(this.terrain, x, z)) + lift;
    const emit = (a, b, c) => {
      let pieces = [[a, b, c]];
      for (const cut of cuts) {
        const next = [];
        for (const piece of pieces) {
          let rest = piece;
          for (let k = 0; k < cut.length && rest.length >= 3; k++) {
            const p = cut[k];
            const q = cut[(k + 1) % cut.length];
            const side = (v) => (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]);
            const outside = clipHalf2(rest, (v) => -side(v));
            if (outside.length >= 3) next.push(outside);
            rest = clipHalf2(rest, side);
          }
        }
        pieces = next;
      }
      for (const piece of pieces) for (let k = 1; k + 1 < piece.length; k++) split(piece[0], piece[k], piece[k + 1], 0);
    };
    const uvs = [uv, uv, uv];
    const uvOf = (p) => world ? [p[0] / TILE_LENGTH, p[1] / TILE_LENGTH] : uv;
    const split = (a, b, c, depth) => {
      const ab = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const bc = Math.hypot(b[0] - c[0], b[1] - c[1]);
      const ca = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const longest2 = Math.max(ab, bc, ca);
      if (longest2 < fine || depth > 14) {
        to.tri([a[0], y(...a), a[1]], [b[0], y(...b), b[1]], [c[0], y(...c), c[1]], world ? [uvOf(a), uvOf(b), uvOf(c)] : uvs);
        return;
      }
      if (longest2 === ab) {
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        split(a, m, c, depth + 1);
        split(m, b, c, depth + 1);
      } else if (longest2 === bc) {
        const m = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
        split(a, b, m, depth + 1);
        split(a, m, c, depth + 1);
      } else {
        const m = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
        split(a, b, m, depth + 1);
        split(m, b, c, depth + 1);
      }
    };
    for (const t of tris) {
      const a = outline[t[0]];
      const b = outline[t[1]];
      const c = outline[t[2]];
      if (cuts.length) emit(a, b, c);
      else split(a, b, c, 0);
    }
  }
  /**
   * A bridge under a run of a road: a deck slab under the asphalt, a parapet either side, and a
   * pier down to the ground every 16 m.
   */
  bridge(to, run, road, half) {
    const uv = [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0]
    ];
    const DECK = 1.1;
    const WALL = 0.35;
    const at = (p, k, up) => {
      const [x, z] = acrossRoad(p, k);
      return [x, p.y + up, z];
    };
    for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i];
      const b = run[i + 1];
      for (const side of [-1, 1]) {
        const o = side * (half + WALL);
        const n = [-a.dz * side, 0, a.dx * side];
        const inward = [a.dz * side, 0, -a.dx * side];
        to.quad(at(a, o, -DECK), at(b, o, -DECK), at(b, o, RAILING), at(a, o, RAILING), uv, n);
        to.quad(at(a, side * half, 0), at(b, side * half, 0), at(b, side * half, RAILING), at(a, side * half, RAILING), uv, inward);
        to.quad(at(a, side * half, RAILING), at(b, side * half, RAILING), at(b, o, RAILING), at(a, o, RAILING), uv);
      }
      to.quad(at(a, -half - WALL, -DECK), at(b, -half - WALL, -DECK), at(b, half + WALL, -DECK), at(a, half + WALL, -DECK), uv, [0, -1, 0]);
      for (const side of [-1, 1]) to.quad(at(a, side * road, ROAD_LIFT), at(b, side * road, ROAD_LIFT), at(b, side * half, ROAD_LIFT), at(a, side * half, ROAD_LIFT), uv);
    }
    for (const [p, out] of [
      [run[0], -1],
      [run[run.length - 1], 1]
    ]) {
      const n = [p.dx * out, 0, p.dz * out];
      to.quad(at(p, -half - WALL, -DECK), at(p, half + WALL, -DECK), at(p, half + WALL, 0), at(p, -half - WALL, 0), uv, n);
      for (const side of [-1, 1]) to.quad(at(p, side * half, 0), at(p, side * (half + WALL), 0), at(p, side * (half + WALL), RAILING), at(p, side * half, RAILING), uv, n);
    }
    const s0 = run[0].s;
    const s1 = run[run.length - 1].s;
    for (let s = s0 + 8; s < s1 - 6; s += 16) {
      const p = sampleAt(run, s);
      const ground = heightAt(this.terrain, p.x, p.z) - 1;
      const top = p.y - 1.1;
      if (top - ground < 1) continue;
      const w = half * 0.7;
      const d = 0.8;
      const corner = (k, j, y) => [p.x - p.dz * k * w + p.dx * j * d, y, p.z + p.dx * k * w + p.dz * j * d];
      const faces = [
        [-1, -1, 1, -1],
        [1, -1, 1, 1],
        [1, 1, -1, 1],
        [-1, 1, -1, -1]
      ];
      for (const [k0, j0, k1, j1] of faces) {
        const out = [(-p.dz * (k0 + k1) + p.dx * (j0 + j1)) / 2, 0, (p.dx * (k0 + k1) + p.dz * (j0 + j1)) / 2];
        to.quad(corner(k0, j0, ground), corner(k1, j1, ground), corner(k1, j1, top), corner(k0, j0, top), uv, out);
      }
    }
  }
  /**
   * A road's guard rails (posts every two metres and a beam along them, ends turned down into the
   * ground), its reflector posts (white, a black band and an amber reflector) and its curve
   * chevrons (a yellow board with black arrows on a post, both faces pointing into the bend).
   */
  roadside(to, side) {
    const box = (cx, y0, cz, hx, hy, hz, dx, dz, colour) => {
      const ax = dx * hx;
      const az = dz * hx;
      const bx = -dz * hz;
      const bz = dx * hz;
      const c = (sx, sy, sz) => [cx + ax * sx + bx * sz, y0 + hy * (sy + 1), cz + az * sx + bz * sz];
      const uv2 = [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ];
      const faces = [
        [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)],
        [c(1, -1, -1), c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1)],
        [c(1, -1, 1), c(1, -1, -1), c(1, 1, -1), c(1, 1, 1)],
        [c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)],
        [c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1), c(-1, 1, -1)]
      ];
      const centre = [cx, y0 + hy, cz];
      for (const f of faces) {
        const mx = (f[0][0] + f[2][0]) / 2 - centre[0];
        const my = (f[0][1] + f[2][1]) / 2 - centre[1];
        const mz = (f[0][2] + f[2][2]) / 2 - centre[2];
        to.quad(f[0], f[1], f[2], f[3], uv2, [mx, my, mz], colour);
      }
    };
    const uv = [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0]
    ];
    for (const rail of side.rails) {
      if (rail.kind !== "guard-rail") continue;
      const pts = rail.points;
      const last = pts.length - 1;
      const nx = (k) => rail.dz[k] * rail.side;
      const nz = (k) => -rail.dx[k] * rail.side;
      const lift = (k) => Math.min(1, k / 2.5, (last - k) / 2.5);
      for (let k = 0; k <= last; k++) {
        const p = pts[k];
        if (lift(k) > 0.5) {
          box(p[0] - nx(k) * 0.06, p[1] - 0.35, p[2] - nz(k) * 0.06, 0.08, (0.35 + RAIL_TOP * 0.95) / 2, 0.1, rail.dx[k], rail.dz[k], WOOD);
          box(p[0] + nx(k) * 0.1, p[1] + RAIL_TOP - 0.36, p[2] + nz(k) * 0.1, 0.075, 0.17, 0.08, rail.dx[k], rail.dz[k], WOOD_DARK);
        }
        if (k === last) break;
        const q = pts[k + 1];
        const bands = [
          [0, 0.1, 0.2, RAIL_GREY],
          [0.1, 0.21, 0.13, RAIL_SHADE],
          [0.21, 0.31, 0.2, RAIL_GREY]
        ];
        const at = (i, pt, down, out) => {
          const t = lift(i);
          const y = pt[1] + (RAIL_TOP - down) * t + (t - 1) * 0.35;
          return [pt[0] + nx(i) * out, y, pt[2] + nz(i) * out];
        };
        for (const [top, bottom, out, colour] of bands) {
          const a0 = at(k, p, bottom, out);
          const a1 = at(k, p, top, out);
          const b0 = at(k + 1, q, bottom, out);
          const b1 = at(k + 1, q, top, out);
          to.quad(a0, b0, b1, a1, uv, [nx(k), 0, nz(k)], colour);
        }
        const c0 = at(k, p, 0.31, 0.12);
        const c1 = at(k, p, 0, 0.12);
        const d0 = at(k + 1, q, 0.31, 0.12);
        const d1 = at(k + 1, q, 0, 0.12);
        to.quad(c1, d1, d0, c0, uv, [-nx(k), 0, -nz(k)], RAIL_SHADE);
        to.quad(at(k, p, 0, 0.2), at(k + 1, q, 0, 0.2), d1, c1, uv, [0, 1, 0], RAIL_GREY);
      }
    }
    for (const post of side.posts) {
      const [x, y, z] = post.at;
      box(x, y - 0.15, z, 0.014, 0.72, 0.06, post.dx, post.dz, POST_WHITE);
      box(x, y + 0.9, z, 0.017, 0.2, 0.063, post.dx, post.dz, POST_BAND);
      box(x, y + 0.98, z, 0.02, 0.11, 0.045, post.dx, post.dz, REFLECTOR);
    }
    for (const sign of side.chevrons) {
      const [x, y, z] = sign.at;
      box(x, y - 0.4, z, 0.025, 1.2, 0.025, sign.dx, sign.dz, POST_GREY);
      const bx = -sign.dz;
      const bz = sign.dx;
      const bottom = y + 1.55;
      const w = 0.23;
      const h = 0.3;
      const cy = bottom + h;
      for (const face of [1, -1]) {
        const p = (u, v, lift) => [x + bx * u + sign.dx * face * lift, cy + v, z + bz * u + sign.dz * face * lift];
        const facing = [sign.dx * face, 0, sign.dz * face];
        to.quad(p(-w, -h, 0.03), p(w, -h, 0.03), p(w, h, 0.03), p(-w, h, 0.03), uv, facing, SIGN_BLACK);
        to.quad(p(-w + 0.02, -h + 0.02, 0.035), p(w - 0.02, -h + 0.02, 0.035), p(w - 0.02, h - 0.02, 0.035), p(-w + 0.02, h - 0.02, 0.035), uv, facing, SIGN_YELLOW);
        const d = sign.turn;
        const c = (u, v) => p(d * u, v, 0.04);
        to.quad(c(-0.11, 0.2), c(-0.01, 0.2), c(0.12, 0), c(0.02, 0), uv, facing, SIGN_BLACK);
        to.quad(c(0.02, 0), c(0.12, 0), c(-0.01, -0.2), c(-0.11, -0.2), uv, facing, SIGN_BLACK);
      }
    }
  }
};
var mouths = junctionMouths;
function mouthOf(junction, arm) {
  const { node, outline } = junction;
  const mouth = mouths(junction);
  for (let i = 0; i < outline.length; i++) {
    if (!mouth[i]) continue;
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const x = (a[0] + b[0]) / 2;
    const z = (a[1] + b[1]) / 2;
    const md = Math.hypot(x - node.x, z - node.z) || 1;
    if (Math.abs(len - arm.half * 2) > 0.6 || ((x - node.x) * arm.dx + (z - node.z) * arm.dz) / md < 0.9) continue;
    let ox = (b[1] - a[1]) / len;
    let oz = -(b[0] - a[0]) / len;
    if (ox * arm.dx + oz * arm.dz < 0) {
      ox = -ox;
      oz = -oz;
    }
    return { x, z, ox, oz };
  }
  return null;
}
function edgeLines(arm) {
  const set = linesOf(arm.section);
  let white = 0;
  for (const line of set) if (!line.yellow && !line.dashed) white = Math.max(white, Math.abs(line.across));
  return { centre: arm.section.centre !== "none", white };
}
function clipHalf2(poly, side) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}
function wander(s, seed) {
  return 0.022 * Math.sin(s * 0.19 + seed) + 0.012 * Math.sin(s * 0.71 + seed * 2.3);
}
function hash2(a, b) {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// citygen/src/mesh/city-meshes.ts
var DEFAULT_PALETTE = {
  ground: "#93a873",
  asphalt: "#3d3f44",
  dirt: "#7a6247",
  sidewalk: "#b9b5ac",
  concrete: "#9d9a93",
  shoulder: "#8a8676",
  median: "#6f9150",
  districts: {
    downtown: ["#c9d3dc", "#a9b8c6", "#d8d2c4", "#8e9fb1", "#e3e0d8", "#b7c4cf"],
    shops: ["#e0b48a", "#d99a7a", "#efd9a8", "#c9a27e", "#e6c9b5", "#b88b6a"],
    suburb: ["#f2ede4", "#e8d9c0", "#d6e0e6", "#f0e0d0", "#e3d3c3", "#cfd8c8"],
    industrial: ["#9aa0a6", "#b3a58f", "#8f9a8c", "#a7a39b"],
    park: ["#e8e0d0"],
    empty: ["#cccccc"]
  },
  roof: "#5a5d63",
  treeLeaves: "#6f9a4c",
  treeTrunk: "#6b4f35"
};
function buildCityMeshes(city, options = {}) {
  const palette = { ...DEFAULT_PALETTE, ...options.palette, districts: { ...DEFAULT_PALETTE.districts, ...options.palette?.districts } };
  const shadows = options.shadows ?? true;
  const group = new Group();
  group.name = "city";
  if (options.ground ?? true) group.add(buildGround(city, palette, shadows));
  group.add(buildRoadMeshes(city, palette, shadows));
  group.add(buildBuildingMeshes(city.buildings, palette, shadows));
  if (city.trees.length) group.add(buildTreeMeshes(city.trees, palette, shadows));
  return group;
}
function buildGround(city, palette = DEFAULT_PALETTE, shadows = true) {
  const { minX, maxX, minZ, maxZ } = city.bounds;
  const size = Math.max(maxX - minX, maxZ - minZ) * 4;
  const geometry = new PlaneGeometry(size, size);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: palette.ground, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
  mesh.name = "ground";
  mesh.position.set((minX + maxX) / 2, -0.05, (minZ + maxZ) / 2);
  mesh.receiveShadow = shadows;
  return mesh;
}
function buildRoadMeshes(city, palette = DEFAULT_PALETTE, shadows = true) {
  const arrays = new RoadGeometry(city.terrain).buildArrays();
  const group = new Group();
  group.name = "roads";
  const flat = (color, layer, extra = {}) => new MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer * 2, ...extra });
  const materials = {
    roadside: flat("#ffffff", 0, { vertexColors: true }),
    shoulder: flat(palette.shoulder, 0),
    dirt: flat(palette.dirt, 0),
    median: flat(palette.median, 1),
    lots: flat(palette.asphalt, 1, { roughness: 0.9 }),
    asphalt: flat(palette.asphalt, 2, { roughness: 0.9 }),
    walk: flat(palette.sidewalk, 3),
    concrete: flat(palette.concrete, 3),
    paint: flat("#ffffff", 5, { vertexColors: true, roughness: 0.7 })
  };
  for (const [slot, made] of Object.entries(arrays)) {
    const geometry = new BufferGeometry2();
    geometry.setAttribute("position", new BufferAttribute2(made.position, 3));
    geometry.setAttribute("normal", new BufferAttribute2(made.normal, 3));
    geometry.setAttribute("uv", new BufferAttribute2(made.uv, 2));
    if (made.color) geometry.setAttribute("color", new BufferAttribute2(made.color, 3));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, materials[slot]);
    mesh.name = slot;
    mesh.receiveShadow = shadows;
    mesh.castShadow = shadows && (slot === "walk" || slot === "concrete");
    group.add(mesh);
  }
  return group;
}
function buildBuildingMeshes(buildings, palette = DEFAULT_PALETTE, shadows = true) {
  const group = new Group();
  group.name = "buildings";
  if (buildings.length === 0) return group;
  const box = new BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const walls = new InstancedMesh(box, facadeMaterial(), buildings.length);
  const roofs = new InstancedMesh(box, new MeshStandardMaterial({ color: palette.roof, roughness: 0.9 }), buildings.length);
  const houses = buildings.filter((b) => b.kind === "house").length;
  const capGeometry = new ConeGeometry(Math.SQRT1_2, 1, 4, 1);
  capGeometry.rotateY(Math.PI / 4);
  capGeometry.translate(0, 0.5, 0);
  const caps = new InstancedMesh(capGeometry, new MeshStandardMaterial({ color: palette.roof, roughness: 0.9, flatShading: true }), Math.max(1, houses));
  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const color = new Color();
  let n = 0;
  let c = 0;
  buildings.forEach((b, i) => {
    const roll = mulberry32(Math.round(b.x * 131 + b.z * 71) ^ i)();
    const colours = palette.districts[b.district] ?? ["#cccccc"];
    color.set(colours[Math.floor(roll * colours.length) % colours.length]);
    q.setFromAxisAngle(up, b.yaw);
    m.compose(new Vector3(b.x, b.y, b.z), q, new Vector3(b.width, b.height, b.depth));
    walls.setMatrixAt(i, m);
    walls.setColorAt(i, color);
    if (b.kind === "house") {
      m.compose(new Vector3(b.x, b.y + b.height, b.z), q, new Vector3(b.width * 1.08, Math.min(b.width, b.depth) * 0.4, b.depth * 1.08));
      caps.setMatrixAt(c++, m);
    } else {
      m.compose(new Vector3(b.x, b.y + b.height, b.z), q, new Vector3(b.width * 0.96, 0.6, b.depth * 0.96));
      roofs.setMatrixAt(n++, m);
    }
  });
  roofs.count = n;
  caps.count = c;
  for (const mesh of [walls, roofs, caps]) {
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  walls.name = "walls";
  roofs.name = "roofs";
  caps.name = "house-roofs";
  return group;
}
function buildTreeMeshes(trees, palette = DEFAULT_PALETTE, shadows = true) {
  const group = new Group();
  group.name = "trees";
  const trunkGeometry = new CylinderGeometry(0.18, 0.25, 2, 6);
  trunkGeometry.translate(0, 1, 0);
  const crownGeometry = new ConeGeometry(1.8, 4.5, 7);
  crownGeometry.translate(0, 3.8, 0);
  const trunks = new InstancedMesh(trunkGeometry, new MeshStandardMaterial({ color: palette.treeTrunk, roughness: 1 }), trees.length);
  const crowns = new InstancedMesh(crownGeometry, new MeshStandardMaterial({ color: palette.treeLeaves, roughness: 0.9, flatShading: true }), trees.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const color = new Color();
  const base = new Color(palette.treeLeaves);
  trees.forEach((t, i) => {
    const s = t.scale;
    q.setFromAxisAngle(new Vector3(0, 1, 0), (t.x * 7.1 + t.z * 3.3) % (Math.PI * 2));
    m.compose(new Vector3(t.x, t.y, t.z), q, new Vector3(s, s, s));
    trunks.setMatrixAt(i, m);
    crowns.setMatrixAt(i, m);
    const shade = 0.85 + ((t.x * 12.9898 + t.z * 78.233) % 1 + 1) % 1 * 0.3;
    crowns.setColorAt(i, color.copy(base).multiplyScalar(shade));
  });
  for (const mesh of [trunks, crowns]) {
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
var FACADE_VARYINGS = ["#include <common>", "varying vec3 vFacade;", "varying vec3 vFacadeNormal;", "varying float vFacadeTop;"].join(String.fromCharCode(10));
function facadeMaterial() {
  const material = new MeshStandardMaterial({ roughness: 0.85, metalness: 0.02 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", FACADE_VARYINGS).replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 facadeScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #else
          vec3 facadeScale = vec3(1.0);
        #endif
        vFacade = position * facadeScale;
        vFacadeNormal = normal;
        vFacadeTop = facadeScale.y;`
    );
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", FACADE_VARYINGS).replace(
      "#include <color_fragment>",
      `#include <color_fragment>
        if (abs(vFacadeNormal.y) < 0.5) {
          float along = abs(vFacadeNormal.x) > 0.5 ? vFacade.z : vFacade.x;
          float fu = fract(along / 3.2 + 0.5);
          float fv = fract(vFacade.y / 3.4);
          bool glass = vFacade.y > 1.0 && vFacade.y < vFacadeTop - 0.7 && fu > 0.22 && fu < 0.78 && fv > 0.32 && fv < 0.8;
          if (glass) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.17, 0.22), 0.82);
          // A darker band at the foot.
          if (vFacade.y < 0.5) diffuseColor.rgb *= 0.7;
        }`
    );
  };
  return material;
}
export {
  DEFAULT_CITY,
  DEFAULT_PALETTE,
  DISTRICTS,
  RoadGeometry,
  TOWN_CHARACTERS,
  TOWN_CHARACTER_KNOBS,
  boxKit,
  buildBuildingMeshes,
  buildCityMeshes,
  buildGround,
  buildRoadMeshes,
  buildTreeMeshes,
  generateCity
};
