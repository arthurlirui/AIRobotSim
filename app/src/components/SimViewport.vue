<script setup>
// Three.js viewport: renders the terrain (splats), robots, lidar scans and
// comm links from the live sim store. OrbitControls-like camera implemented
// inline to keep the vendor surface to `three` only.
//
// City mode renders the payload from `server.payloads.city_payload`:
// styled buildings with procedural window textures + rooftop details,
// sidewalks / lane markings, multi-species street trees, street lamps and
// animated pedestrians (deterministic, driven by wall-clock time so they
// keep walking between server frames). Traffic cars arrive per-frame from
// the traffic coupler and are drawn right-lane-offset.
import { onMounted, onBeforeUnmount, watch, ref } from 'vue'
import * as THREE from 'three'
import { useSimStore } from '../stores/sim'

const store = useSimStore()
const el = ref(null)

let renderer, scene, camera, raf
let terrainGroup, robotGroup, lidarGroup, commGroup, cityGroup, trafficGroup
let drag = null

const ROBOT_COLORS = [0x4d9fff, 0xff8a4d, 0x3fd08a, 0xff4d6d, 0xc04dff]

// animated street life (rebuilt whenever store.city changes)
let cityPeds = []            // {group, pts, cum, total, speed, phase, legs}
let animStart = 0            // performance.now() at city build

onMounted(() => {
  scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0b0f16)
  scene.fog = new THREE.Fog(0x0b0f16, 30, 80)

  camera = new THREE.PerspectiveCamera(
    55, el.value.clientWidth / el.value.clientHeight, 0.1, 200)
  camera.position.set(12, 10, 12)
  camera.lookAt(0, 0, 0)

  renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setSize(el.value.clientWidth, el.value.clientHeight)
  renderer.setPixelRatio(devicePixelRatio)
  el.value.appendChild(renderer.domElement)

  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x202833, 1.0))
  const dir = new THREE.DirectionalLight(0xffffff, 0.8)
  dir.position.set(5, 10, 3)
  scene.add(dir)

  // ground grid for spatial reference
  const grid = new THREE.GridHelper(30, 30, 0x2c3a55, 0x1a2130)
  grid.position.y = -0.01
  scene.add(grid)

  terrainGroup = new THREE.Group()
  robotGroup = new THREE.Group()
  lidarGroup = new THREE.Group()
  commGroup = new THREE.Group()
  cityGroup = new THREE.Group()
  trafficGroup = new THREE.Group()
  scene.add(terrainGroup, robotGroup, lidarGroup, commGroup,
            cityGroup, trafficGroup)

  // simple orbit camera
  const dom = renderer.domElement
  dom.addEventListener('mousedown', (e) => {
    drag = { x: e.clientX, y: e.clientY,
             px: camera.position.clone() }
  })
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', () => (drag = null))
  dom.addEventListener('wheel', onWheel)

  window.addEventListener('resize', onResize)
  loop()
})

function onMouseMove(e) {
  if (!drag) return
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y
  const p = drag.px
  const theta = Math.atan2(p.z, p.x) - dx * 0.01
  const r = Math.hypot(p.x, p.z)
  camera.position.x = Math.cos(theta) * r
  camera.position.z = Math.sin(theta) * r
  camera.position.y = Math.max(1, p.y + dy * 0.05)
  camera.lookAt(0, 0, 0)
}

function onWheel(e) {
  e.preventDefault()
  const dirv = camera.position.clone().normalize()
  camera.position.addScaledVector(
    dirv, e.deltaY > 0 ? 1.5 : -1.5)
  if (camera.position.length() < 3)
    camera.position.setLength(3)
  camera.lookAt(0, 0, 0)
}

function onResize() {
  if (!el.value) return
  camera.aspect = el.value.clientWidth / el.value.clientHeight
  camera.updateProjectionMatrix()
  renderer.setSize(el.value.clientWidth, el.value.clientHeight)
}

function loop() {
  raf = requestAnimationFrame(loop)
  const t = (performance.now() - animStart) / 1000
  for (const p of cityPeds) animatePed(p, t)
  renderer.render(scene, camera)
}

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  renderer?.dispose()
})

// ---- shared disposals / caches -------------------------------------------

function disposeGroup(g) {
  g.traverse((o) => {
    if (o.geometry) o.geometry.dispose()
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of mats) {
        if (m.map) m.map.dispose()
        m.dispose()
      }
    }
  })
  g.clear()
}

// procedural window facade texture, cached per style; the building material
// tints it, so one texture per style serves the whole skyline
const facadeCache = {}
function facadeTexture(style) {
  if (facadeCache[style]) return facadeCache[style]
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 128, 128)
  const conf = {
    // one texture tile spans TILE metres (see repeat below): windows grid
    office:      { cols: 2, rows: 2, pad: 14, fill: 'rgba(30,48,72,0.85)' },
    residential: { cols: 3, rows: 2, pad: 16, fill: 'rgba(46,42,58,0.75)' },
    commercial:  { cols: 2, rows: 1, pad: 18, fill: 'rgba(38,34,44,0.8)' },
    landmark:    { cols: 3, rows: 3, pad: 12, fill: 'rgba(24,40,66,0.9)' },
  }[style] || { cols: 2, rows: 2, pad: 14, fill: 'rgba(30,48,72,0.85)' }
  const cw = 128 / conf.cols, ch = 128 / conf.rows
  for (let i = 0; i < conf.cols; i++) {
    for (let j = 0; j < conf.rows; j++) {
      const x = i * cw + conf.pad / 2, y = j * ch + conf.pad / 2
      const w = cw - conf.pad, h = ch - conf.pad
      ctx.fillStyle = conf.fill
      ctx.fillRect(x, y, w, h)
      // occasional lit window for variety
      if ((i * 7 + j * 13 + style.length) % 5 === 0) {
        ctx.fillStyle = 'rgba(255,224,150,0.75)'
        ctx.fillRect(x + 2, y + 2, w - 4, h - 4)
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1 / 6.4, 1 / 6.4)   // tile = 6.4 m → 2–3 windows per storey span
  facadeCache[style] = tex
  return tex
}

// ---- city scene construction ----------------------------------------------

watch(() => store.city, (c) => {
  disposeGroup(cityGroup)
  cityPeds = []
  if (!c) return
  animStart = performance.now()
  const detail = c.detail || {}
  const hMax = Math.max(...c.buildings.map((b) => b.height), 1)

  // -- buildings: extruded footprints, styled facades + rooftop dressing --
  for (const b of c.buildings) {
    const shape = new THREE.Shape()
    b.footprint.forEach(([x, y], i) => {
      if (i === 0) shape.moveTo(x, y)
      else shape.lineTo(x, y)
    })
    shape.closePath()
    const geo = new THREE.ExtrudeGeometry(shape,
      { depth: b.height, bevelEnabled: false })
    geo.rotateX(Math.PI / 2)
    const style = b.style || (b.height >= 30 ? 'office' : 'residential')
    const tint = b.color
      ? new THREE.Color(b.color[0], b.color[1], b.color[2])
      : new THREE.Color(0.62, 0.68, 0.78)
    const sideMat = new THREE.MeshLambertMaterial({
      color: tint, map: facadeTexture(style) })
    const roofMat = new THREE.MeshLambertMaterial({
      color: tint.clone().multiplyScalar(0.55) })
    // ExtrudeGeometry groups: 0 = caps (roof/floor), 1 = side walls
    const m = new THREE.Mesh(geo, [roofMat, sideMat])
    m.position.y = b.height
    cityGroup.add(m)
    // roof edge for readability
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0x141a24 }))
    edge.position.copy(m.position)
    cityGroup.add(edge)
    addRooftop(b, style, hMax)
  }

  // -- roads: sidewalk → asphalt → dashed centre line --
  for (const r of c.roads) {
    const [a, b] = r.points
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (len < 1e-3) continue
    const w = r.width || 4
    // ENU y maps to three +z (same convention as robots/lidar)
    const rot = Math.atan2(-dy, dx)
    const mid = new THREE.Vector3((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2)

    const side = new THREE.Mesh(
      new THREE.PlaneGeometry(len, w + 3.6),
      new THREE.MeshLambertMaterial({ color: 0x59616e }))
    side.rotation.set(-Math.PI / 2, 0, rot)
    side.position.copy(mid).setY(0.04)
    cityGroup.add(side)

    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(len, w),
      new THREE.MeshLambertMaterial({ color: 0x2e3238 }))
    asphalt.rotation.set(-Math.PI / 2, 0, rot)
    asphalt.position.copy(mid).setY(0.06)
    cityGroup.add(asphalt)

    if (w >= 8) addCentreLine(a, b, len, rot)
  }

  // -- street trees (three species) --
  const treeGeos = makeTreeGeos()
  for (const t of detail.trees || []) {
    const g = makeTree(t, treeGeos)
    if (g) cityGroup.add(g)
  }

  // -- street lamps --
  const lampMat = new THREE.MeshLambertMaterial({ color: 0x3a4048 })
  const lampHeadMat = new THREE.MeshLambertMaterial({
    color: 0xd8e8ff, emissive: 0x222c3a })
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.2, 6)
  const headGeo = new THREE.BoxGeometry(0.9, 0.18, 0.3)
  for (const l of detail.lamps || []) {
    const g = new THREE.Group()
    const pole = new THREE.Mesh(poleGeo, lampMat)
    pole.position.y = 2.6
    const head = new THREE.Mesh(headGeo, lampHeadMat)
    head.position.set(0.4, 5.2, 0)
    g.add(pole, head)
    g.position.set(l.pos[0], 0, l.pos[1])
    g.rotation.y = -(l.rot || 0)
    cityGroup.add(g)
  }

  // -- pedestrians (animated in loop()) --
  for (const p of detail.peds || []) {
    const ped = makePed(p)
    if (ped) {
      cityPeds.push(ped)
      cityGroup.add(ped.group)
    }
  }
})

function addRooftop(b, style, hMax) {
  if (b.height < 9) return
  const grey = new THREE.MeshLambertMaterial({ color: 0x494f58 })
  // elevator / stair machine room
  const fp = b.footprint
  let cx = 0, cy = 0
  for (const p of fp) { cx += p[0]; cy += p[1] }
  cx /= fp.length; cy /= fp.length
  let rx = 1.6, ry = 1.4
  if (fp.length >= 2) {
    rx = Math.max(1.2, Math.min(3.0, Math.hypot(
      fp[0][0] - fp[1][0], fp[0][1] - fp[1][1]) * 0.25))
  }
  const box = new THREE.Mesh(new THREE.BoxGeometry(rx * 2, 1.6, ry * 2), grey)
  box.position.set(cx, b.height + 0.8, cy)
  cityGroup.add(box)
  // antenna / spire on tall buildings
  if (b.height >= 30) {
    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.1, Math.min(8, b.height * 0.18), 6),
      new THREE.MeshLambertMaterial({ color: 0x8a929e }))
    ant.position.set(cx, b.height + 1.6 + Math.min(8, b.height * 0.18) / 2, cy)
    cityGroup.add(ant)
  }
  if (style === 'landmark') {
    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(0.9, 6.0, 8),
      new THREE.MeshLambertMaterial({ color: 0x7d8aa0 }))
    spire.position.set(cx, b.height + 3.0, cy)
    cityGroup.add(spire)
  }
}

function addCentreLine(a, b, len, rot) {
  // dashed white centre line: one dash every 8 m
  const dashGeo = new THREE.PlaneGeometry(3.2, 0.4)
  const dashMat = new THREE.MeshLambertMaterial({ color: 0xd8dde4 })
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len
  for (let s = 4; s < len - 2; s += 8) {
    const dash = new THREE.Mesh(dashGeo, dashMat)
    dash.rotation.set(-Math.PI / 2, 0, rot)
    dash.position.set(a[0] + ux * s, 0.07, a[1] + uy * s)
    cityGroup.add(dash)
  }
}

// -- tree species ------------------------------------------------------------
// Shared geometries: every tree of a species reuses them (built once per
// city payload), so 300+ trees stay cheap.
function makeTreeGeos() {
  return {
    trunk: new THREE.CylinderGeometry(0.14, 0.22, 2.2, 6),
    crown: new THREE.IcosahedronGeometry(1.5, 1),
    crown2: new THREE.IcosahedronGeometry(1.0, 1),
    cone: new THREE.ConeGeometry(1.3, 2.4, 8),
    palmTrunk: new THREE.CylinderGeometry(0.12, 0.2, 4.4, 6),
    frond: new THREE.ConeGeometry(0.16, 2.2, 4),
  }
}

const TREE_MATS = {}
function treeMat(color) {
  if (!TREE_MATS[color]) {
    TREE_MATS[color] = new THREE.MeshLambertMaterial({ color })
  }
  return TREE_MATS[color]
}

function makeTree(t, geos) {
  const g = new THREE.Group()
  const s = t.scale || 1
  if (t.species === 'conifer') {
    const trunk = new THREE.Mesh(geos.trunk, treeMat(0x5b4632))
    trunk.position.y = 1.1 * s
    trunk.scale.setScalar(s)
    g.add(trunk)
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(
        geos.cone, treeMat([0x2e6b3a, 0x2a5f38, 0x356f3c][i % 3]))
      cone.scale.setScalar(s * (1 - i * 0.18))
      cone.position.y = (2.4 + i * 1.5) * s
      g.add(cone)
    }
  } else if (t.species === 'palm') {
    const trunk = new THREE.Mesh(geos.palmTrunk, treeMat(0x8a7350))
    trunk.position.y = 2.2 * s
    trunk.scale.setScalar(s)
    trunk.rotation.z = 0.08
    g.add(trunk)
    for (let i = 0; i < 6; i++) {
      const frond = new THREE.Mesh(geos.frond, treeMat(0x3f9b4f))
      const ang = (i / 6) * Math.PI * 2
      frond.scale.setScalar(s)
      frond.position.set(Math.cos(ang) * 0.9 * s, 4.4 * s,
                         Math.sin(ang) * 0.9 * s)
      frond.rotation.set(Math.PI / 2.6, 0, -ang)
      g.add(frond)
    }
  } else {                      // deciduous
    const trunk = new THREE.Mesh(geos.trunk, treeMat(0x6b5138))
    trunk.position.y = 1.1 * s
    trunk.scale.setScalar(s)
    g.add(trunk)
    const green = [0x4f8f3e, 0x5da24a, 0x467f38][(t.rot * 10 | 0) % 3]
    const crown = new THREE.Mesh(geos.crown, treeMat(green))
    crown.position.y = 3.0 * s
    crown.scale.set(s, s * 0.85, s)
    g.add(crown)
    const crown2 = new THREE.Mesh(geos.crown2, treeMat(green))
    crown2.position.set(0.7 * s, 2.4 * s, 0.4 * s)
    crown2.scale.setScalar(s)
    g.add(crown2)
  }
  g.position.set(t.pos[0], 0, t.pos[1])
  g.rotation.y = t.rot || 0
  return g
}

// -- pedestrians ---------------------------------------------------------------

const PED_COLORS = [0xd94f4f, 0x4f7dd9, 0xd9a44f, 0x8f4fd9, 0x4fd9a8,
                    0xd94f9e, 0x9ebf3f, 0xe0e0e0]

function pathMetrics(pts) {
  // pts: [[x,y],...] in ENU → three (x, 0, y); cumulative arc lengths
  const cum = [0]
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0],
                                     pts[i][1] - pts[i - 1][1]))
  }
  return { cum, total: cum[cum.length - 1] }
}

function makePed(p) {
  if (!p.path || p.path.length < 2) return null
  const { cum, total } = pathMetrics(p.path)
  if (total < 2) return null
  const color = PED_COLORS[p.color_idx % PED_COLORS.length]
  const g = new THREE.Group()
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.2, 0.62, 8),
    new THREE.MeshLambertMaterial({ color }))
  body.position.y = 0.95
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshLambertMaterial({ color: 0xe8c8a8 }))
  head.position.y = 1.38
  const legMat = new THREE.MeshLambertMaterial({ color: 0x2c3644 })
  const legGeo = new THREE.BoxGeometry(0.11, 0.62, 0.14)
  const legL = new THREE.Mesh(legGeo, legMat)
  const legR = new THREE.Mesh(legGeo, legMat)
  legL.position.set(-0.09, 0.33, 0)
  legR.position.set(0.09, 0.33, 0)
  g.add(body, head, legL, legR)
  return { group: g, pts: p.path, cum, total,
           speed: p.speed || 1.2, phase: p.phase || 0, legL, legR }
}

function animatePed(p, t) {
  const s = ((t * p.speed + p.phase * p.total) % p.total + p.total) % p.total
  // locate the segment holding arc length s
  let i = 1
  while (i < p.cum.length - 1 && p.cum[i] < s) i++
  const segLen = p.cum[i] - p.cum[i - 1] || 1e-9
  const u = (s - p.cum[i - 1]) / segLen
  const a = p.pts[i - 1], b = p.pts[i]
  const x = a[0] + (b[0] - a[0]) * u
  const y = a[1] + (b[1] - a[1]) * u
  p.group.position.set(x, Math.abs(Math.sin(t * p.speed * 6)) * 0.03, y)
  p.group.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0])
  const swing = Math.sin(t * p.speed * 6) * 0.45
  p.legL.rotation.x = swing
  p.legR.rotation.x = -swing
}

// ---- reactive scene updates -------------------------------------------

watch(() => store.world, (w) => {
  disposeGroup(terrainGroup)
  if (!w) return
  if (store.city) {
    // city scale: pull the camera up and push the fog horizon out
    scene.fog = new THREE.Fog(0x0b0f16, 250, 1400)
    camera.far = 3000
    camera.updateProjectionMatrix()
    camera.position.set(150, 120, 150)
    camera.lookAt(0, 0, 0)
  } else {
    scene.fog = new THREE.Fog(0x0b0f16, 30, 80)
    camera.far = 200
    camera.updateProjectionMatrix()
    camera.position.set(12, 10, 12)
    camera.lookAt(0, 0, 0)
  }
  for (const s of w.terrain.splats) {
    const geo = new THREE.BoxGeometry(
      Math.max(0.1, s.scale[0] * 2), Math.max(0.05, s.scale[2] * 2),
      Math.max(0.1, s.scale[1] * 2))
    const mat = new THREE.MeshLambertMaterial({
      color: s.position[2] > 0.2 ? 0x5c6b85 : 0x2c3a55,
      transparent: true, opacity: 0.35 + 0.5 * s.opacity,
    })
    const m = new THREE.Mesh(geo, mat)
    m.position.set(s.position[0], s.position[2] + w.terrain.ground_level,
                   s.position[1])
    terrainGroup.add(m)
  }
})

watch(() => store.frame, (f) => {
  if (!f) return
  // robots
  const ids = Object.keys(f.robots)
  disposeGroup(robotGroup)
  for (let i = 0; i < ids.length; i++) {
    const r = f.robots[ids[i]]
    const isVehicle = r.kind === 'BicycleVehicle'
    const color = isVehicle ? 0x36d1dc
      : ROBOT_COLORS[i % ROBOT_COLORS.length]
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(...(isVehicle ? [4.6, 1.3, 2.2] : [0.5, 0.3, 0.5])),
      new THREE.MeshLambertMaterial({ color }))
    const head = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.3, 8),
      new THREE.MeshLambertMaterial({ color: 0xffffff }))
    head.position.set(isVehicle ? 2.3 : 0.25, 0.02, 0)
    head.rotation.z = -Math.PI / 2
    const g = new THREE.Group()
    g.add(body, head)
    g.position.set(r.position[0], r.position[2] + 0.25, r.position[1])
    g.rotation.y = -r.yaw
    // id label
    const sprite = makeLabel(ids[i], color)
    sprite.position.set(0, 0.6, 0)
    g.add(sprite)
    robotGroup.add(g)
  }
  // lidar rays
  disposeGroup(lidarGroup)
  for (const rid of ids) {
    const scan = f.lidar[rid]
    if (!scan) continue
    const r = f.robots[rid]
    const ox = r.position[0], oy = r.position[2] + 0.2, oz = r.position[1]
    // lidar bearings are body-frame (World._lidar contract) — add the
    // robot yaw or the scan fan points the wrong way once it turns
    const yaw = r.yaw || 0
    const pts = []
    for (const [ang, d] of scan.rays) {
      pts.push(new THREE.Vector3(ox, oy, oz))
      pts.push(new THREE.Vector3(
        ox + Math.cos(ang + yaw) * d, oy, oz + Math.sin(ang + yaw) * d))
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    lidarGroup.add(new THREE.LineSegments(
      geo, new THREE.LineBasicMaterial({
        color: 0x3fd08a, transparent: true, opacity: 0.25 })))
  }
  // traffic agents (cars with body + cabin, offset to the right lane)
  disposeGroup(trafficGroup)
  if (f.traffic && f.traffic.length) {
    const bodyGeo = new THREE.BoxGeometry(4.4, 1.1, 1.9)
    const cabinGeo = new THREE.BoxGeometry(2.2, 0.7, 1.7)
    const glassMat = new THREE.MeshLambertMaterial({ color: 0x9fb8cc })
    const palette = [0xc74440, 0x3a6ea8, 0xd8b13c, 0x4f9e6a, 0xb8b8bc,
                     0x8a5fb8]
    for (const car of f.traffic) {
      const h = car.heading
      // right-hand lane: offset 1.8 m to the travel direction's right
      const ox = Math.sin(h) * 1.8, oz = -Math.cos(h) * 1.8
      const g = new THREE.Group()
      const color = palette[(car.id.length + car.id.charCodeAt(0)) %
        palette.length] || 0xc74440
      const body = new THREE.Mesh(bodyGeo,
        new THREE.MeshLambertMaterial({ color }))
      body.position.y = 0.62
      const cabin = new THREE.Mesh(cabinGeo, glassMat)
      cabin.position.set(-0.3, 1.45, 0)
      g.add(body, cabin)
      g.position.set(car.pos[0] + ox, 0, car.pos[1] + oz)
      g.rotation.y = -h
      trafficGroup.add(g)
    }
  }
  // comm links
  disposeGroup(commGroup)
  if (f.comm_links && f.comm_links.length) {
    for (const l of f.comm_links) {
      if (!l.up) continue
      const a = f.robots[l.tx], b = f.robots[l.rx]
      if (!a || !b) continue
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(a.position[0], a.position[2] + 0.4, a.position[1]),
        new THREE.Vector3(b.position[0], b.position[2] + 0.4, b.position[1]),
      ])
      commGroup.add(new THREE.Line(
        geo, new THREE.LineBasicMaterial({ color: 0xffb84d })))
    }
  }
})

function makeLabel(text, color) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`
  ctx.font = 'bold 48px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(text, 64, 78)
  const tex = new THREE.CanvasTexture(c)
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }))
  sp.scale.set(0.8, 0.8, 1)
  return sp
}
</script>

<template>
  <div ref="el" class="viewport" />
</template>

<style scoped>
.viewport {
  width: 100%; height: 100%;
  border-radius: 8px;
  overflow: hidden;
}
.viewport :deep(canvas) { display: block; }
</style>
