/**
 * Scene catalogue for City Simulation.
 *
 * Coordinates are Three.js world units (Y-up). `metersPerUnit` tells the
 * shared pedestrian / vegetation / vehicle systems how large one world unit is,
 * so the same human (1.7 m), car (4.4 m) and tree (metres) assets stay in true
 * scale in every scene — including the 0.06-scaled Shenzhen model.
 */

const lensFov = (lens) => (2 * Math.atan(18 / lens) * 180) / Math.PI;

/** deterministic jittered ring of plant spots */
function ringSpots(cx, cz, radius, count, { start = 0, jitter = 0.12, scale = [0.86, 1.16], seed = 7 } = {}) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const spots = [];
  for (let i = 0; i < count; i++) {
    const a = start + (i / count) * Math.PI * 2 + (rnd() - 0.5) * jitter;
    const r = radius * (0.9 + rnd() * 0.2);
    spots.push({
      x: cx + Math.cos(a) * r,
      z: cz + Math.sin(a) * r,
      s: scale[0] + rnd() * (scale[1] - scale[0]),
      rot: rnd() * Math.PI * 2,
    });
  }
  return spots;
}

function scatterSpots(list, seed = 11) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  return list.map(([x, z, s = 1]) => ({ x, z, s: s * (0.86 + rnd() * 0.3), rot: rnd() * Math.PI * 2 }));
}

/** closed elliptical traffic lane (counter-clockwise) */
function ellipseLoop(cx, cz, rx, rz, n = 84) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
  }
  return pts;
}

/** closed rounded-rectangle traffic lane */
function roundedRectLoop(cx, cz, hw, hd, radius = 16, seg = 6) {
  const rr = Math.min(radius, hw * 0.9, hd * 0.9);
  const corners = [
    [hw - rr, hd - rr, 0],
    [-(hw - rr), hd - rr, Math.PI / 2],
    [-(hw - rr), -(hd - rr), Math.PI],
    [hw - rr, -(hd - rr), Math.PI * 1.5],
  ];
  const pts = [];
  for (const [x, z, a0] of corners) {
    for (let k = 0; k <= seg; k++) {
      const a = a0 + (k / seg) * (Math.PI / 2);
      pts.push([cx + x + Math.cos(a) * rr, cz + z + Math.sin(a) * rr]);
    }
  }
  return pts;
}

/**
 * A closed two-way loop from a single centerline: outbound lane on the left,
 * a semicircular U-turn beyond the far end, return lane on the right and a
 * matching turn at the start. Used for straight avenues and bridges.
 */
function twoWayLoop(centerline, lane = 3.2, arcSeg = 8) {
  const n = centerline.length;
  const normals = [];
  for (let i = 0; i < n; i++) {
    const a = centerline[Math.max(0, i - 1)];
    const b = centerline[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0];
    let dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    dx /= L;
    dz /= L;
    normals.push([-dz, dx]);
  }
  const out = centerline.map((p, i) => [p[0] + normals[i][0] * lane, p[1] + normals[i][1] * lane]);
  const back = centerline.map((p, i) => [p[0] - normals[i][0] * lane, p[1] - normals[i][1] * lane]);
  const pts = [];
  for (const p of out) pts.push(p);
  const pEnd = centerline[n - 1];
  const N = normals[n - 1];
  const T = [N[1], -N[0]];
  for (let k = 1; k < arcSeg; k++) {
    const phi = (k / arcSeg) * Math.PI;
    pts.push([
      pEnd[0] + lane * (Math.cos(phi) * N[0] + Math.sin(phi) * T[0]),
      pEnd[1] + lane * (Math.cos(phi) * N[1] + Math.sin(phi) * T[1]),
    ]);
  }
  for (let i = n - 1; i >= 0; i--) pts.push(back[i]);
  const pStart = centerline[0];
  const N0 = normals[0];
  const T0 = [N0[1], -N0[0]];
  for (let k = 1; k < arcSeg; k++) {
    const phi = (k / arcSeg) * Math.PI;
    pts.push([
      pStart[0] + lane * (-Math.cos(phi) * N0[0] - Math.sin(phi) * T0[0]),
      pStart[1] + lane * (-Math.cos(phi) * N0[1] - Math.sin(phi) * T0[1]),
    ]);
  }
  return pts;
}

/** Burj Al Arab causeway centerline (from the native marine-pier chain) */
const BURJ_CAUSEWAY = [
  [0, 55], [1, 65.5], [3.8, 76.3], [8.5, 87], [15, 98], [23.4, 109.7], [33.7, 121.8],
  [45.9, 134.3], [60, 146.8], [75.9, 161.2], [93.7, 175.5], [113.4, 190.4],
  [135, 205.7], [158.4, 221.4], [183.7, 237.5], [210.9, 253.7], [240, 270],
];

const PALMS_DESERT = ['Date Palm', 'Coconut Palm', 'Bismarck Palm', 'Canary Island Date Palm', 'California Fan Palm'];

/** real OSM boulevard centerlines around Downtown Dubai (from game/dubai-city) */
const DUBAI_BLVD_1 = [[1114.9, -304.2], [1060.2, -268.3], [991.6, -203.1], [915.3, -83.0], [877.2, 54.9], [874.2, 129.6], [884.1, 209.7], [903.0, 279.7], [938.8, 354.7], [1027.3, 467.5], [1152.5, 550.3], [1228.9, 578.6], [1302.0, 592.7]];
const DUBAI_BLVD_2 = [[1925.0, 265.4], [1764.3, 357.1], [1666.9, 453.3], [1596.2, 507.0], [1458.1, 564.3], [1337.9, 574.9], [1235.6, 559.3], [1139.0, 522.5], [1041.9, 455.9]];

const duskSky = () => ({
  night: {
    skyTop: '#081524',
    skyHorizon: '#1a2f4a',
    fogColor: '#13243a',
    sunColor: '#9fbcff',
    sunIntensity: 0.55,
    hemiSky: '#2c4a72',
    hemiGround: '#0d1520',
    hemiIntensity: 0.55,
    exposure: 1.02,
    envIntensity: 0.3,
  },
});

export const SCENES = [
  /* ------------------------------------------------------------------ */
  /* Architectural Design                                                */
  /* ------------------------------------------------------------------ */
  {
    id: 'burj-al-arab',
    group: 'architecture',
    name: 'Burj Al Arab',
    nameZh: '迪拜帆船酒店',
    place: 'Dubai, UAE',
    placeZh: '阿联酋 · 迪拜',
    description:
      'A sail-shaped coastal landmark built from 22 modelled parts: curved blue curtain wall, welded membrane sail, twin wing tips, cantilevered helipad and a private island causeway.',
    descriptionZh:
      '由 22 组构件组成的帆形海岸地标：55 层蓝色曲面幕墙、连续焊接帆膜、独立双翼、悬挑停机坪与人工岛连桥。',
    model: './assets/burj-al-arab.glb',
    scale: 1,
    rotationY: 0,
    metersPerUnit: 1,
    ground: { color: '#2a657c', size: 5200, y: -2.4, roughness: 0.32, metalness: 0.42 },
    env: {
      skyTop: '#5f97c4', skyHorizon: '#d6e5ea', fogColor: '#bad2d4', fogDensity: 0.00049,
      sunDir: [-235, 375, 275], sunColor: '#fff1d7', sunIntensity: 3.4,
      hemiSky: '#e6f8fa', hemiGround: '#9aa88a', hemiIntensity: 1.55,
      exposure: 1.08, envIntensity: 0.68,
      ...duskSky(),
    },
    views: [
      { id: 'overview', label: 'The Sail', labelZh: '帆形全景', pos: [174, 198, 620], target: [0, 143, 4], fov: 38 },
      { id: 'facade', label: 'Facade', labelZh: '幕墙与结构', pos: [113, 141, 234], target: [17, 144, 30], fov: 38 },
      { id: 'helipad', label: 'Helipad', labelZh: '空中停机坪', pos: [-97, 250, 183], target: [-42, 213, 70], fov: 38 },
      { id: 'island', label: 'Island', labelZh: '海岛与连桥', pos: [278, 182, 362], target: [70, 11, 0], fov: 38 },
    ],
    trees: {
      species: ['Date Palm', 'Coconut Palm', 'Bismarck Palm', 'Windmill Palm', 'Cuban Royal Palm'],
      variants: 1,
      lodFactor: 0.28,
      y: 1.85,
      spots: scatterSpots([
        [-79, -30], [-81, 0], [-79, 30], [-72, 39], [72, 39], [79, 30],
        [81, 0], [79, -30], [-26, 50], [26, 50], [-56, 46], [56, 46], [-52, -43], [52, -43],
      ], 31),
    },
    pedestrians: {
      groundY: 1.85,
      paths: [
        { kind: 'ellipse', cx: 0, cz: 0, rx: 80, rz: 49, count: 12, speed: [0.8, 1.35] },
        { kind: 'polyline', points: twoWayLoop(BURJ_CAUSEWAY, 1.7, 6), closed: true, groundY: 2.78, count: 8, speed: [0.95, 1.4] },
      ],
      standing: [
        { x: 4.6, z: 72, yaw: -1.6, groundY: 2.78 }, { x: 5.4, z: 73.2, yaw: -1.2, groundY: 2.78 },
        { x: -74, z: 8, yaw: 1.58, groundY: 1.85 }, { x: -76, z: 12, yaw: 1.75, groundY: 1.85 },
      ],
    },
    vehicles: {
      groundY: 2.64,
      paths: [
        { points: twoWayLoop(BURJ_CAUSEWAY, 3.1, 8), count: 6, speed: [6, 10] },
      ],
    },
  },
  {
    id: 'opus',
    group: 'architecture',
    name: 'The Opus',
    nameZh: '迪拜 Opus 大厦',
    place: 'Dubai, UAE',
    placeZh: '阿联酋 · 迪拜',
    description:
      'A sculpted glass cube hollowed by a fluid void: a 92 m free-form atrium, three-storey sky bridge and a curved curtain wall wrapping an illuminated central cavity.',
    descriptionZh:
      '被流体空腔贯穿的雕琢玻璃立方体：92 米高的自由曲面中庭、三层空中天桥，以及包裹发光空腔的连续曲面幕墙。',
    model: './assets/opus.glb',
    scale: 1,
    rotationY: 0,
    metersPerUnit: 1,
    ground: { color: '#aaa395', size: 9000, y: -0.18, roughness: 0.94 },
    env: {
      skyTop: '#93aebe', skyHorizon: '#e2e9e6', fogColor: '#d5e0d9', fogDensity: 0.00092,
      sunDir: [-90, 160, 105], sunColor: '#fff0d6', sunIntensity: 2.75,
      hemiSky: '#e6f2f3', hemiGround: '#b5b8a1', hemiIntensity: 1.5,
      exposure: 1.05, envIntensity: 0.78,
      ...duskSky(),
    },
    views: [
      { id: 'overview', label: 'Sculpted Cube', labelZh: '立方体全景', pos: [102, 72, 165], target: [0, 44, 0], fov: 36 },
      { id: 'void', label: 'Fluid Void', labelZh: '流体空腔', pos: [4, 50, 102], target: [0.6, 46, -5.5], fov: 38 },
      { id: 'bridge', label: 'Sky Bridge', labelZh: '空中天桥', pos: [77, 105, 137], target: [0, 74, 0], fov: 41 },
      { id: 'atrium', label: 'Atrium', labelZh: '入口中庭', pos: [35, 19, 99], target: [0, 11, 14], fov: 45 },
    ],
    trees: {
      species: ['Jacaranda', 'Ginkgo', 'Red Maple', 'Japanese Cherry'],
      variants: 1,
      lodFactor: 0.3,
      spots: scatterSpots([
        [-72, -52], [-74, 4], [-70, 62], [72, -52], [74, 4], [70, 66],
        [-36, 104], [0, 110], [38, 104], [88, 96], [-88, 94], [104, 34],
      ], 43),
    },
    pedestrians: {
      groundY: 0.1,
      paths: [
        { kind: 'rect', cx: 0, cz: 6, hw: 76, hd: 102, count: 12, speed: [0.9, 1.4] },
        { kind: 'polyline', points: [[-104, 124], [-50, 128], [0, 132], [52, 128], [104, 124]], closed: true, count: 6, speed: [0.8, 1.3] },
      ],
      standing: [
        { x: 28, z: 118, yaw: 3.0 }, { x: 32, z: 119.4, yaw: 2.72 },
        { x: -22, z: 120, yaw: 0.25 }, { x: -26, z: 119, yaw: 0.52 },
      ],
    },
    vehicles: {
      groundY: 0.04,
      paths: [
        { points: roundedRectLoop(0, 6, 100, 132, 28), count: 6, speed: [6.5, 10.5] },
        { points: roundedRectLoop(0, 6, 91, 123, 24), count: 5, speed: [5.5, 9] },
      ],
    },
  },
  {
    id: 'pingan-financial-center',
    group: 'architecture',
    name: 'Ping An Finance Centre',
    nameZh: '深圳平安金融中心',
    place: 'Shenzhen, China',
    placeZh: '中国 · 深圳',
    description:
      'A 599 m supertall with four-fold V-shaped stone-and-metal columns, a stepped crown and an observation ring 562 m above the lobby plaza.',
    descriptionZh:
      '599 米超高层：四向 V 形石材与金属竖向构件、逐级收分的开放式塔冠，以及 562 米高的观景环廊与大堂。',
    model: './assets/pingan-financial-center.glb',
    scale: 1,
    rotationY: 0,
    metersPerUnit: 1,
    ground: { color: '#938a7a', size: 15000, y: -0.25, roughness: 0.93 },
    env: {
      skyTop: '#7695b0', skyHorizon: '#dde7ec', fogColor: '#c4d7e2', fogNear: 1400, fogFar: 6200,
      sunDir: [-220, 820, 460], sunColor: '#fff3da', sunIntensity: 3.0,
      hemiSky: '#dfeefb', hemiGround: '#7f8d8a', hemiIntensity: 1.45,
      exposure: 1.02, envIntensity: 0.55,
      ...duskSky(),
    },
    views: [
      { id: 'overview', label: 'Overview', labelZh: '塔楼全景', pos: [395, 372, 1120], target: [0, 282, 0], fov: 41 },
      { id: 'facade', label: 'Facade', labelZh: '立面细部', pos: [25, 326, 150], target: [0, 312, 0], fov: 38 },
      { id: 'street', label: 'Street', labelZh: '街道入口', pos: [46, 17, 108], target: [0, 10.5, 1], fov: 40 },
      { id: 'podium', label: 'Podium', labelZh: '退台裙房', pos: [110, 128, -220], target: [0, 10, -38], fov: 38 },
    ],
    trees: {
      species: ['Ginkgo', 'Oriental Plane', 'Japanese Cherry', 'Sweetgum'],
      variants: 1,
      lodFactor: 0.3,
      spots: scatterSpots([
        ...ringSpots(0, 0, 132, 8, { seed: 17 }).map((p) => [p.x, p.z, 1.0]),
        ...ringSpots(0, 0, 198, 6, { start: 0.4, seed: 23 }).map((p) => [p.x, p.z, 1.12]),
        [-60, 74], [62, 72], [86, 52], [-86, 56],
        [-34, 88, 1.05], [36, 88, 1.05], [-54, 99, 1.0], [56, 99, 1.0],
      ], 53),
    },
    pedestrians: {
      groundY: 0.15,
      paths: [
        { kind: 'ellipse', cx: 0, cz: 0, rx: 108, rz: 108, count: 12, speed: [0.95, 1.45] },
        { kind: 'ellipse', cx: 0, cz: 0, rx: 145, rz: 145, count: 8, speed: [0.8, 1.25] },
        { kind: 'polyline', points: [[-72, 122], [-30, 132], [22, 134], [70, 126]], closed: true, count: 5, speed: [0.9, 1.3] },
      ],
      standing: [
        { x: 42, z: 92, yaw: 2.65 }, { x: 46, z: 93.5, yaw: 2.9 },
        { x: -32, z: 98, yaw: 0.3 }, { x: -36, z: 97, yaw: 0.55 },
      ],
    },
    vehicles: {
      groundY: 0.08,
      paths: [
        { points: ellipseLoop(0, 0, 166, 166), count: 6, speed: [7, 11] },
        { points: ellipseLoop(0, 0, 181, 181), count: 6, speed: [6, 10] },
      ],
    },
  },
  {
    id: 'dubai-frame',
    group: 'architecture',
    name: 'Dubai Frame',
    nameZh: '迪拜相框',
    place: 'Dubai, UAE',
    placeZh: '阿联酋 · 迪拜',
    description:
      'A 150 m gilded picture frame: tapered legs, a ring-pattern golden skin, a glass-floored sky deck and a crescent water garden lined with palms.',
    descriptionZh:
      '150 米金色相框：内倾塔腿、密铺圆环金箔表皮、透明玻璃观景步道，以及沿新月叠水铺展的棕榈园林。',
    model: './assets/dubai-frame.glb',
    scale: 10,
    rotationY: 0,
    metersPerUnit: 1,
    ground: { color: '#b1a996', size: 9000, y: -0.15, roughness: 0.95 },
    hideNames: ['Presentation stone ground'],
    env: {
      skyTop: '#7ba7c2', skyHorizon: '#dfe9e7', fogColor: '#cbd9dd', fogNear: 560, fogFar: 1750,
      sunDir: [-140, 260, 200], sunColor: '#ffe2ac', sunIntensity: 3.3,
      hemiSky: '#f6f2e2', hemiGround: '#8f9179', hemiIntensity: 1.65,
      exposure: 1.08, envIntensity: 0.95,
      ...duskSky(),
    },
    views: [
      { id: 'overview', label: 'The Frame', labelZh: '金色相框', pos: [160, 128, 292], target: [0, 71, 0], fov: 39 },
      { id: 'facade', label: 'Golden Skin', labelZh: '环纹立面', pos: [124, 88, 98], target: [41.7, 90, 0], fov: 39 },
      { id: 'skydeck', label: 'Sky Deck', labelZh: '空中步道', pos: [36, 100, 40], target: [0, 140, 0], fov: 39 },
      { id: 'park', label: 'Water Garden', labelZh: '入口叠水', pos: [112, 68, 168], target: [0, 16, 12], fov: 39 },
    ],
    trees: {
      species: ['Date Palm', 'Bismarck Palm', 'California Fan Palm', 'Canary Island Date Palm', 'Doum Palm'],
      variants: 1,
      lodFactor: 0.3,
      y: 0.04,
      spots: scatterSpots([
        ...ringSpots(0, 0, 118, 8, { start: 0.35, seed: 61 }).map((p) => [p.x, p.z, 0.9]),
        [-104, 86], [104, 86], [-64, 122], [64, 122], [-22, 134], [24, 134], [-132, 36], [132, 36],
      ], 67),
    },
    pedestrians: {
      groundY: 0.14,
      paths: [
        { kind: 'ellipse', cx: 0, cz: 8, rx: 104, rz: 98, count: 12, speed: [0.9, 1.4] },
        { kind: 'polyline', points: [[-140, 132], [-70, 146], [0, 152], [72, 146], [142, 132]], closed: true, count: 6, speed: [0.8, 1.25] },
      ],
      standing: [
        { x: -22, z: 112, yaw: 0.35 }, { x: -18, z: 113.2, yaw: 0.62 },
        { x: 28, z: 114, yaw: 2.8 }, { x: 32, z: 115, yaw: 2.55 },
      ],
    },
    vehicles: {
      groundY: 0.03,
      paths: [
        { points: twoWayLoop([[-260, 194], [-120, 192], [0, 192], [120, 192], [260, 194]], 3.4, 8), count: 8, speed: [7, 12] },
      ],
    },
  },

  /* ------------------------------------------------------------------ */
  /* City 3D Modeling                                                    */
  /* ------------------------------------------------------------------ */
  {
    id: 'dubai-city',
    group: 'city',
    name: 'Dubai Downtown',
    nameZh: '迪拜市中心',
    place: 'Downtown Dubai · DIFC · Business Bay',
    placeZh: '迪拜市中心 · DIFC · 商业湾',
    description:
      'A city-scale digital model: 12 native landmark GLBs placed on OSM anchors, 17,000+ extruded building masses, canal water, arterial roads and a green park network.',
    descriptionZh:
      '城市级三维模型：12 座原生地标 GLB 按 OSM 锚点落位，叠加 17,000+ 建筑体量、运河水面、主干路网与公园绿地。',
    kind: 'dubai',
    scale: 1,
    rotationY: 0,
    metersPerUnit: 1,
    ground: { color: '#8f8677', size: 16000, y: -0.08, roughness: 0.96 },
    env: {
      skyTop: '#7599b6', skyHorizon: '#e4d9c6', fogColor: '#cdc3b1', fogNear: 2800, fogFar: 11500,
      sunDir: [1200, 2600, 1800], sunColor: '#ffe4b8', sunIntensity: 2.7,
      hemiSky: '#dfeaf2', hemiGround: '#7c7464', hemiIntensity: 1.25,
      exposure: 0.9, envIntensity: 0.5,
      ...duskSky(),
    },
    views: [
      { id: 'downtown', label: 'Downtown', labelZh: '市中心全景', pos: [2645, 990, 1816], target: [1325, 0, -134], fov: 46 },
      { id: 'fountain', label: 'Fountain', labelZh: '喷泉与湖面', pos: [1910, 520, 905], target: [1430, 10, 149], fov: 47 },
      { id: 'difc', label: 'DIFC', labelZh: 'DIFC 金融区', pos: [3106, 610, -620], target: [2176, 0, -1940], fov: 45 },
      { id: 'opus', label: 'Opus & O-14', labelZh: 'Opus 与 O-14', pos: [1360, 420, 1520], target: [760, 20, 1180], fov: 45 },
    ],
    trees: {
      species: ['Date Palm', 'Coconut Palm', 'Bismarck Palm', 'Cuban Royal Palm', 'California Fan Palm'],
      variants: 1,
      lodFactor: 0.28,
      useContextSpots: true,
      count: 30,
    },
    pedestrians: {
      groundY: 0.22,
      paths: [
        { kind: 'ellipse', cx: 1434, cz: 149, rx: 188, rz: 136, count: 12, speed: [0.9, 1.4] },
        { kind: 'ellipse', cx: 1250, cz: 181, rx: 74, rz: 56, count: 6, speed: [0.8, 1.25] },
        { kind: 'ellipse', cx: 1100, cz: 40, rx: 48, rz: 38, count: 4, speed: [0.9, 1.3] },
        { kind: 'ellipse', cx: 1794, cz: -135, rx: 132, rz: 68, count: 6, speed: [0.85, 1.3] },
      ],
      standing: [
        { x: 1308, z: 330, yaw: 0.5 }, { x: 1313, z: 332, yaw: 0.78 },
        { x: 1600, z: 300, yaw: 2.35 }, { x: 1595, z: 303, yaw: 2.6 },
      ],
    },
    vehicles: {
      groundY: 0.18,
      paths: [
        { points: twoWayLoop(DUBAI_BLVD_1, 4.6, 8), count: 8, speed: [10, 15] },
        { points: twoWayLoop(DUBAI_BLVD_2, 4.6, 8), count: 8, speed: [9, 14] },
      ],
    },
  },
  {
    id: 'kaust-campus',
    group: 'city',
    name: 'KAUST Campus',
    nameZh: '阿卜杜拉国王科技大学',
    place: 'Thuwal, Saudi Arabia',
    placeZh: '沙特 · 图瓦勒',
    description:
      'A coastal research campus: connected laboratory halls under shade roofs, a stone-and-glass library, a courtyard mosque, innovation workshops and a harbour neighbourhood.',
    descriptionZh:
      '海岸研究型校园：遮阳屋盖下串联的实验楼群、石材与玻璃图书馆、庭院清真寺、创新工作坊与滨海社区。',
    model: './assets/kaust-campus.glb',
    scale: 1,
    rotationY: 0,
    metersPerUnit: 1,
    ground: null,
    env: {
      skyTop: '#7b99ae', skyHorizon: '#dce4e4', fogColor: '#c4d2d9', fogNear: 1700, fogFar: 7800,
      sunDir: [-580, 900, 420], sunColor: '#ffe8be', sunIntensity: 3.0,
      hemiSky: '#e6f1ee', hemiGround: '#757c63', hemiIntensity: 1.8,
      exposure: 1.08, envIntensity: 0.75,
      ...duskSky(),
    },
    views: [
      { id: 'overview', label: 'Campus', labelZh: '校园全景', pos: [-950, 900, 1000], target: [-150, 0, -80], fov: lensFov(48) },
      { id: 'academic', label: 'Academic Spine', labelZh: '教学主脊', pos: [-300, 340, 640], target: [100, 12, 20], fov: lensFov(42) },
      { id: 'library', label: 'Library & Sea Court', labelZh: '图书馆与海滨庭院', pos: [-115, 38, 140], target: [-4, 11, 2], fov: lensFov(43) },
      { id: 'harbor', label: 'Harbor', labelZh: '滨水社区与码头', pos: [-1000, 500, 790], target: [-475, 2, 20], fov: lensFov(48) },
    ],
    trees: {
      species: ['Date Palm', 'Bismarck Palm', 'Canary Island Date Palm', 'California Fan Palm', 'Doum Palm'],
      variants: 1,
      lodFactor: 0.3,
      spots: scatterSpots([
        [-46, 36, 1.15], [-18, 24, 1.2], [18, 30, 1.15], [46, 20, 1.15], [-34, 62, 1.2], [8, 54, 1.1], [44, 56, 1.2],
        [86, 40, 1.25], [118, 22, 1.2], [-78, 18, 1.2], [-100, 54, 1.25], [140, 62, 1.2], [196, 44, 1.2], [-156, 70, 1.25],
      ], 71),
    },
    pedestrians: {
      groundY: 0.4,
      paths: [
        { kind: 'ellipse', cx: 0, cz: 6, rx: 54, rz: 40, count: 10, speed: [0.9, 1.4] },
        { kind: 'polyline', points: [[-70, 46], [10, 36], [90, 28], [170, 22], [230, 38], [238, 66], [130, 78], [-36, 82]], closed: true, count: 10, speed: [0.85, 1.3] },
        { kind: 'ellipse', cx: -470, cz: -6, rx: 128, rz: 62, count: 5, speed: [0.8, 1.2] },
      ],
      standing: [
        { x: -12, z: 44, yaw: 2.4 }, { x: -8, z: 45.5, yaw: 2.65 },
        { x: 22, z: 48, yaw: 0.2 }, { x: 26, z: 47, yaw: 0.48 },
      ],
    },
    vehicles: {
      groundY: 0.14,
      paths: [
        { points: twoWayLoop([[-120, 114], [40, 110], [180, 110], [284, 114]], 3.2, 8), count: 6, speed: [5.5, 9.5] },
      ],
    },
  },
  {
    id: 'louvre-gallery',
    group: 'city',
    name: 'Louvre Gallery',
    nameZh: '卢浮宫画廊',
    place: 'Paris, France',
    placeZh: '法国 · 巴黎',
    description:
      'A proportioned full-palace study around Cour Napoléon: the glass pyramid, nine vaulted gallery bays, gilded frames and the surrounding palace wings.',
    descriptionZh:
      '环绕拿破仑庭院的全身比例建筑群：玻璃金字塔、九跨拱顶画廊、鎏金画框与连贯的宫殿翼楼。',
    model: './assets/louvre-gallery.glb',
    scale: 1,
    rotationY: 0,
    metersPerUnit: 1,
    ground: { color: '#ada697', size: 12000, y: -0.4, roughness: 0.95 },
    env: {
      skyTop: '#789fbd', skyHorizon: '#dbe7ee', fogColor: '#cfe0e8', fogNear: 950, fogFar: 3900,
      sunDir: [-240, 460, 190], sunColor: '#fff2dc', sunIntensity: 2.75,
      hemiSky: '#e4f0f7', hemiGround: '#a79d86', hemiIntensity: 1.45,
      exposure: 1.05, envIntensity: 0.88,
      ...duskSky(),
    },
    views: [
      { id: 'overview', label: 'Palace Overview', labelZh: '宫殿全景', pos: [-410, 360, 390], target: [10, 5, 25], fov: 45 },
      { id: 'pyramid', label: 'Glass Pyramid', labelZh: '玻璃金字塔', pos: [41, 48, 75], target: [0, 5, 0], fov: 45 },
      { id: 'courtyard', label: 'Cour Napoléon', labelZh: '拿破仑庭院', pos: [36, 13, 52], target: [0, 8, 0], fov: 50 },
      { id: 'wing', label: 'Richelieu Wing', labelZh: '黎塞留翼楼', pos: [-220, 42, -80], target: [-115, 14, 30], fov: 46 },
    ],
    trees: {
      species: ['Oriental Plane', 'European Beech', 'Japanese Cherry', 'Ginkgo', 'Sweetgum'],
      variants: 1,
      lodFactor: 0.3,
      y: 0.02,
      spots: scatterSpots([
        [-168, 196], [-136, 192], [-104, 194], [-72, 190], [-40, 192], [-8, 190],
        [24, 192], [56, 190], [88, 194], [120, 192], [152, 196], [180, 194],
      ], 83),
    },
    pedestrians: {
      groundY: 0.2,
      paths: [
        { kind: 'rect', cx: 8, cz: 180, hw: 142, hd: 13, count: 9, speed: [0.85, 1.35] },
        { kind: 'ellipse', cx: 8, cz: 180, rx: 74, rz: 8, count: 5, speed: [0.8, 1.25] },
      ],
      standing: [
        { x: -12, z: 170, yaw: 0.3 }, { x: -8, z: 171.2, yaw: 0.62 },
        { x: 44, z: 172, yaw: 2.95 }, { x: 48, z: 173, yaw: 2.7 },
      ],
    },
    vehicles: {
      groundY: 0.04,
      paths: [
        { points: twoWayLoop([[-230, 224], [-80, 220], [0, 220], [90, 220], [230, 224]], 3.3, 8), count: 8, speed: [6.5, 11] },
      ],
    },
  },
  {
    id: 'shenzhen-futian',
    group: 'city',
    name: 'Shenzhen Futian',
    nameZh: '深圳福田中轴',
    place: 'Shenzhen, China',
    placeZh: '中国 · 深圳',
    description:
      'A civic axis study: the blue wave roof of Futian Civic Center, concert hall and library, the Ping An tower and surrounding urban blocks with moving traffic.',
    descriptionZh:
      '城市中轴展示模型：福田市民中心蓝色波浪大屋顶、音乐厅与图书馆、平安金融中心及周边街区，带行驶车流。',
    model: './assets/shenzhen-futian.glb',
    scale: 0.06,
    rotationY: 0,
    metersPerUnit: 1 / 0.06,
    builtInVehicles: 24,
    ground: { color: '#8e9c8a', size: 900, y: -0.05, roughness: 0.96 },
    env: {
      skyTop: '#93b9cb', skyHorizon: '#dcebf0', fogColor: '#cae3ea', fogDensity: 0.0058,
      sunDir: [-55, 90, 55], sunColor: '#fff5db', sunIntensity: 3.2,
      hemiSky: '#e0f3f4', hemiGround: '#647369', hemiIntensity: 1.0,
      exposure: 1.16, envIntensity: 0.35,
      ...duskSky(),
    },
    views: [
      { id: 'aerial', label: 'Aerial', labelZh: '城市全景', pos: [67.08, 57.06, 78], target: [0, 11.4, 2.4], fov: 44 },
      { id: 'civic', label: 'Civic Roof', labelZh: '蓝色屋顶', pos: [1.2, 9.9, -25.2], target: [0, 1.68, -1.2], fov: 55 },
      { id: 'street', label: 'Street Life', labelZh: '街道生活', pos: [2.4, 0.27, 13.92], target: [4.92, 0.216, 10.2], fov: 44 },
      { id: 'tower', label: 'Landmark', labelZh: '平安塔楼', pos: [33.3, 43.2, 87], target: [14.1, 17.22, 18.18], fov: 44 },
      { id: 'garden', label: 'Garden', labelZh: '花园细节', pos: [-3.6, 1.8, 10.88], target: [-5.7, 0.42, 8.58], fov: 46 },
    ],
    trees: {
      species: ['Jacaranda', 'Royal Poinciana', 'Rainbow Eucalyptus', 'Illawarra Flame Tree', 'Banana'],
      variants: 1,
      lodFactor: 0.3,
      spots: scatterSpots([
        [-7.1, 7.2, 0.92], [-6.3, 9.9, 0.85], [-4.4, 10.1, 0.9], [-3.9, 7.7, 0.86], [-5.5, 6.4, 0.9], [-8.2, 9.0, 0.95],
        [-3.1, 3.2, 0.8], [1.8, -2.6, 0.85], [3.6, 1.4, 0.9], [15.0, 12.0, 0.92], [18.5, 9.5, 0.88], [-1.8, 9.4, 0.85],
      ], 97),
    },
    pedestrians: {
      groundY: 0.012,
      paths: [
        { kind: 'ellipse', cx: 0.2, cz: -1.4, rx: 2.1, rz: 1.5, count: 10, speed: [0.85, 1.3] },
        { kind: 'polyline', points: [[1.4, 12.3], [3.0, 11.6], [4.8, 11.2], [6.5, 11.5]], closed: true, count: 7, speed: [0.8, 1.2] },
        { kind: 'ellipse', cx: -5.7, cz: 8.6, rx: 1.9, rz: 1.5, count: 5, speed: [0.7, 1.1] },
      ],
      standing: [
        { x: 0.6, z: -0.2, yaw: 0.4 }, { x: 1.0, z: 0.1, yaw: 0.7 },
        { x: 2.6, z: 11.0, yaw: 2.6 }, { x: 3.0, z: 10.8, yaw: 2.35 },
      ],
    },
  },
];

export const SCENE_GROUPS = {
  architecture: {
    en: 'Architectural Design',
    zh: '建筑设计方案',
  },
  city: {
    en: 'City 3D Modeling',
    zh: '城市三维建模',
  },
};

export function findScene(id) {
  return SCENES.find((s) => s.id === id) || SCENES[0];
}
