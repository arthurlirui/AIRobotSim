"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as THREE from "three";

const BG = "#050508";
const CELL = 3.2;
const HALF = 9; // 城市网格半径（格）
const STREET_EVERY = 4; // 每 4 格一条街
const STREET_SPACING = STREET_EVERY * CELL; // 街道间距
const STREET_BOUND = (HALF - 1) * CELL; // 最外圈街道
const CITY_BOUND = HALF * CELL; // 建筑外缘
const ROAD_HALF = 1.15; // 街道半宽
const LAMP_STEP = 4.8; // 路灯间距

/**
 * 深圳地标集群（按真实相对方位粗略布置）：
 * 平安金融中心 / 深交所 / 京基100 / 地王大厦 / 华润“春笋”
 * clear = 周围通用建筑退让半径，保证地标轮廓可读
 */
const LM = {
  pingan: { x: -6.4, z: 3.9, clear: 2.9 },
  szse: { x: 5.0, z: 3.2, clear: 4.2 },
  kk100: { x: 6.4, z: -6.4, clear: 2.5 },
  diwang: { x: 10.2, z: -3.4, clear: 2.0 },
  bamboo: { x: -3.6, z: -6.4, clear: 2.5 },
};
const LM_LIST = Object.values(LM);

/** 确定性随机，保证每次渲染同一座城 */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 一段楼体（裙房 / 主体 / 退台各算一段） */
interface Tier {
  x: number;
  z: number;
  y: number; // 段底高度
  w: number;
  d: number;
  h: number;
}

interface Antenna {
  x: number;
  z: number;
  y: number;
  h: number;
}

function useCity() {
  return useMemo(() => {
    const rand = mulberry32(42);
    const tiers: Tier[] = [];
    const info: number[] = []; // 每段 [type, lit, seed, crown]
    const antennas: Antenna[] = [];
    const beacons: [number, number, number, number][] = []; // x, y, z, phase
    const streets: number[] = [];
    for (let g = -HALF + 1; g <= HALF - 1; g += STREET_EVERY) {
      streets.push(g * CELL);
    }

    const pushTower = (
      x: number,
      z: number,
      w: number,
      d: number,
      hTotal: number,
      type: number,
      lit: number,
      crown: number
    ) => {
      let y = 0;
      const segs: [number, number, number][] = []; // [w, d, h]
      if (type === 0 && hTotal > 5) {
        // 办公楼：裙房 + 主体 + 退台冠部
        const podium = Math.min(2.0, hTotal * 0.22);
        const rest = hTotal - podium;
        const main = rest * (0.62 + rand() * 0.18);
        segs.push([w * 1.16, d * 1.16, podium]);
        segs.push([w, d, main]);
        if (rest - main > 0.9) segs.push([w * 0.72, d * 0.72, rest - main]);
      } else {
        segs.push([w, d, hTotal]);
      }
      segs.forEach((s, i) => {
        tiers.push({ x, z, y, w: s[0], d: s[1], h: s[2] });
        info.push(type, lit, rand(), i === segs.length - 1 ? crown : 0);
        y += s[2];
      });
      // 天线与航空障碍灯
      if (hTotal > 13 && rand() < 0.55) {
        const ah = 1.2 + rand() * 2.4;
        antennas.push({ x, z, y, h: ah });
        beacons.push([x, y + ah, z, rand() * 10]);
      } else if (hTotal > 6 && rand() < 0.4) {
        beacons.push([x, y + 0.2, z, rand() * 10]);
      }
    };

    for (let gx = -HALF; gx <= HALF; gx++) {
      for (let gz = -HALF; gz <= HALF; gz++) {
        const isStreet =
          ((gx % STREET_EVERY) + STREET_EVERY) % STREET_EVERY === 0 ||
          ((gz % STREET_EVERY) + STREET_EVERY) % STREET_EVERY === 0;
        if (isStreet) continue;
        // 地标周围退让
        if (LM_LIST.some((L) => Math.hypot(gx * CELL - L.x, gz * CELL - L.z) < L.clear)) continue;
        const dist = Math.hypot(gx, gz) / HALF; // 中心密高、边缘疏矮
        let h: number;
        let type: number;
        if (dist < 0.38) {
          // 核心商务区：高层办公（高度让位于地标）
          if (rand() < 0.1) continue;
          h = 6 + rand() * rand() * 11;
          type = rand() < 0.78 ? 0 : 1;
        } else if (dist < 0.75) {
          // 中环：中层混合
          if (rand() < 0.2) continue;
          h = 2.6 + rand() * rand() * 7.5;
          type = rand() < 0.45 ? 0 : 1;
        } else {
          // 外围：低层住宅
          if (rand() < 0.3) continue;
          h = 1.3 + rand() * 2.6;
          type = rand() < 0.15 ? 0 : 1;
        }
        pushTower(
          gx * CELL + (rand() - 0.5) * 0.5,
          gz * CELL + (rand() - 0.5) * 0.5,
          CELL * (0.55 + rand() * 0.3),
          CELL * (0.55 + rand() * 0.3),
          h,
          type,
          0.42 + rand() * 0.3,
          h > 9 && rand() < 0.45 ? (rand() < 0.7 ? 1 : 2) : 0
        );
      }
    }

    // 路灯：沿街两侧交错（与地面 shader 的光池位置严格对应）
    const lamps: [number, number, number, number][] = []; // x, y, z, phase
    for (let axis = 0; axis < 2; axis++) {
      for (const s of streets) {
        for (let j = -13; j <= 13; j++) {
          const along = j * (LAMP_STEP / 2);
          if (Math.abs(along) > CITY_BOUND) continue;
          const off = (j % 2 === 0 ? 1 : -1) * (ROAD_HALF + 0.35);
          lamps.push(
            axis === 0
              ? [s + off, 0.55, along, rand() * 10]
              : [along, 0.55, s + off, rand() * 10]
          );
        }
      }
    }

    // 地标航空障碍灯 / 顶部航灯
    beacons.push([LM.pingan.x, 21.3, LM.pingan.z, rand() * 10]);
    beacons.push([LM.diwang.x - 0.5, 20.3, LM.diwang.z, rand() * 10]);
    beacons.push([LM.diwang.x + 0.5, 20.3, LM.diwang.z, rand() * 10]);
    lamps.push([LM.bamboo.x, 17.4, LM.bamboo.z, 0.5]); // 春笋笋尖长明灯

    return {
      tiers,
      info: new Float32Array(info),
      antennas,
      beacons,
      streets,
      lamps,
    };
  }, []);
}

/* ================================================================
 * 深圳地标集群：程序化复刻五座标志性塔楼（无外部模型资源）
 * 幕墙坐标用「沿墙弧长」计算，对矩形 / 圆柱 / 曲面冠部同样成立
 * ================================================================ */

function boxGeo(w: number, h: number, d: number, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** y 为底部高度 */
function cylGeo(rTop: number, rBot: number, h: number, seg: number, x: number, y: number, z: number) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

function merge(parts: THREE.BufferGeometry[]) {
  return mergeGeometries(parts, false)!;
}

interface LandmarkMatConfig {
  tint: [number, number, number];
  winA: [number, number, number];
  winB: [number, number, number];
  lit: number;
  pitchU: number;
  pitchF: number;
  seed: number;
  ringH?: number; // 层间环带（竹节等），0 = 关
  ringColor?: [number, number, number];
  glowY?: number; // 发光带中心高度，-1 = 关
  glowW?: number;
  glowColor?: [number, number, number];
}

const LANDMARK_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vN;
  varying float vDist;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 mv = viewMatrix * wp;
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const LANDMARK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec3 uTint;
  uniform vec3 uWinA;
  uniform vec3 uWinB;
  uniform vec3 uRingColor;
  uniform vec3 uGlowColor;
  uniform float uLit;
  uniform float uSeed;
  uniform float uPitchU;
  uniform float uPitchF;
  uniform float uRingH;
  uniform float uGlowY;
  uniform float uGlowW;
  varying vec3 vWorld;
  varying vec3 vN;
  varying float vDist;

  float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    vec3 N = normalize(vN);
    float isSide = 1.0 - step(0.5, abs(N.y));
    vec3 col = uTint;

    if (isSide > 0.5) {
      // 沿墙弧长坐标：对矩形、圆柱、曲面冠部均成立
      vec2 nh = normalize(N.xz + vec2(1e-4));
      float u = dot(vWorld.xz, vec2(-nh.y, nh.x));
      float y = vWorld.y;
      vec2 cell = vec2(u / uPitchU, y / uPitchF);
      vec2 id = floor(cell);
      vec2 f = fract(cell);
      float win = step(0.15, f.x) * step(f.x, 0.85) * step(0.22, f.y) * step(f.y, 0.88);
      float r = hash21(id + uSeed);
      float darkFloor = step(0.88, hash21(vec2(id.y, uSeed)));
      float lit = step(r, clamp(uLit - darkFloor * 0.7, 0.0, 1.0));
      float bright = 0.35 + 0.65 * hash21(id * 3.17 + uSeed);
      vec3 winCol = mix(uWinA, uWinB, hash21(id * 1.7 + uSeed));
      float flick = step(0.95, r) * (0.5 + 0.5 * sin(uTime * (1.5 + r * 5.0) + r * 97.0));
      col += winCol * win * lit * max(bright * 1.3 - flick * 0.9, 0.0);

      // 层间环带（竹节 / 结构层）
      if (uRingH > 0.0) {
        float fy = fract(y / uRingH);
        float ring = step(fy, 0.055) + step(0.945, fy);
        col = mix(col, uTint * 0.35, ring * 0.85);
        col += uRingColor * ring;
      }
      // 发光带（冠部 / 裙楼 LED）
      if (uGlowY >= 0.0) {
        col += uGlowColor * smoothstep(uGlowW, uGlowW * 0.15, abs(y - uGlowY));
      }
      col += vec3(0.012, 0.02, 0.032) * (y / 24.0); // 高处光霭
    } else {
      col += vec3(0.03, 0.035, 0.05);
      if (uGlowY >= 0.0 && N.y > 0.5) col += uGlowColor * 0.3; // 顶面微光
    }

    // 玻璃菲涅尔反光
    vec3 V = normalize(cameraPosition - vWorld);
    float rim = pow(1.0 - abs(dot(N, V)), 4.0);
    col += vec3(0.06, 0.18, 0.24) * rim * isSide * 0.7;

    float fog = smoothstep(uFogNear, uFogFar, vDist);
    col = mix(col, uFogColor, fog);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function landmarkMaterial(p: LandmarkMatConfig) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: new THREE.Color(BG) },
      uFogNear: { value: 26 },
      uFogFar: { value: 105 },
      uTint: { value: new THREE.Vector3(...p.tint) },
      uWinA: { value: new THREE.Vector3(...p.winA) },
      uWinB: { value: new THREE.Vector3(...p.winB) },
      uRingColor: { value: new THREE.Vector3(...(p.ringColor ?? [0, 0, 0])) },
      uGlowColor: { value: new THREE.Vector3(...(p.glowColor ?? [0, 0, 0])) },
      uLit: { value: p.lit },
      uSeed: { value: p.seed },
      uPitchU: { value: p.pitchU },
      uPitchF: { value: p.pitchF },
      uRingH: { value: p.ringH ?? 0 },
      uGlowY: { value: p.glowY ?? -1 },
      uGlowW: { value: p.glowW ?? 0.4 },
    },
    vertexShader: LANDMARK_VERT,
    fragmentShader: LANDMARK_FRAG,
  });
}

interface LandmarkPart {
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  pos: [number, number];
}

function buildLandmarks(): LandmarkPart[] {
  const parts: LandmarkPart[] = [];

  // 平安金融中心：八角收分塔身 + 斜肩 + 桅杆（599m，全市最高）
  {
    const geo = merge([
      cylGeo(1.5, 2.2, 16, 8, 0, 0, 0),
      cylGeo(1.05, 1.5, 2.5, 8, 0, 16, 0),
      cylGeo(0.045, 0.08, 3, 6, 0, 18.5, 0),
    ]);
    const mat = landmarkMaterial({
      tint: [0.045, 0.055, 0.078],
      winA: [0.75, 0.9, 1.0],
      winB: [0.45, 0.7, 0.95],
      lit: 0.5,
      pitchU: 0.45,
      pitchF: 0.5,
      seed: 3.1,
      glowY: 16, // 斜肩底部泛光（实楼顶部灯带）
      glowW: 0.5,
      glowColor: [0.32, 0.72, 0.9],
    });
    parts.push({ geo, mat, pos: [LM.pingan.x, LM.pingan.z] });
  }

  // 深交所：塔身 + 「漂浮平台」悬挑裙楼（库哈斯）
  {
    const tower = landmarkMaterial({
      tint: [0.045, 0.05, 0.07],
      winA: [0.7, 0.85, 1.0],
      winB: [0.5, 0.75, 0.95],
      lit: 0.5,
      pitchU: 0.5,
      pitchF: 0.55,
      seed: 5.7,
    });
    parts.push({
      geo: boxGeo(2.7, 13, 2.7, 0, 6.5, 0),
      mat: tower,
      pos: [LM.szse.x, LM.szse.z],
    });
    const podium = landmarkMaterial({
      tint: [0.05, 0.055, 0.075],
      winA: [0.7, 0.85, 1.0],
      winB: [0.6, 0.8, 1.0],
      lit: 0.6,
      pitchU: 0.55,
      pitchF: 0.6,
      seed: 5.71,
      glowY: 6.5, // 裙楼底缘青色 LED（实楼标志夜景）
      glowW: 0.3,
      glowColor: [0.22, 0.75, 0.85],
    });
    parts.push({
      geo: boxGeo(6.5, 1.4, 3.3, 0, 7.2, 0),
      mat: podium,
      pos: [LM.szse.x, LM.szse.z],
    });
  }

  // 京基100：塔身 + 瀑布式曲面玻璃冠部（441.8m）
  {
    const shaft = landmarkMaterial({
      tint: [0.04, 0.05, 0.08],
      winA: [0.55, 0.8, 1.0],
      winB: [0.4, 0.65, 0.95],
      lit: 0.5,
      pitchU: 0.5,
      pitchF: 0.55,
      seed: 7.3,
    });
    parts.push({
      geo: boxGeo(3.4, 17.5, 3.2, 0, 8.75, 0),
      mat: shaft,
      pos: [LM.kk100.x, LM.kk100.z],
    });
    // 半圆柱冠部：轴沿 z，鼓面朝上
    const crown = new THREE.CylinderGeometry(1.7, 1.7, 3.2, 24, 1, false, 0, Math.PI);
    crown.rotateX(Math.PI / 2);
    crown.rotateZ(Math.PI / 2);
    crown.translate(0, 17.5, 0);
    const crownMat = landmarkMaterial({
      tint: [0.05, 0.065, 0.1],
      winA: [0.6, 0.85, 1.0],
      winB: [0.5, 0.75, 1.0],
      lit: 0.85,
      pitchU: 0.4,
      pitchF: 0.5,
      seed: 7.31,
      glowY: 18.3, // 整个冠部发光（实楼夜间亮冠）
      glowW: 2.0,
      glowColor: [0.3, 0.55, 0.85],
    });
    parts.push({ geo: crown, mat: crownMat, pos: [LM.kk100.x, LM.kk100.z] });
  }

  // 地王大厦：1:9 瘦高塔身 + 双塔冠 + 双桅杆（384m）
  {
    const geo = merge([
      boxGeo(2.1, 15, 2.7, 0, 7.5, 0),
      boxGeo(0.85, 2.6, 0.85, -0.5, 16.3, 0),
      boxGeo(0.85, 2.6, 0.85, 0.5, 16.3, 0),
      cylGeo(0, 0.42, 0.9, 4, -0.5, 17.6, 0),
      cylGeo(0, 0.42, 0.9, 4, 0.5, 17.6, 0),
      cylGeo(0.03, 0.03, 1.8, 5, -0.5, 18.5, 0),
      cylGeo(0.03, 0.03, 1.8, 5, 0.5, 18.5, 0),
    ]);
    const mat = landmarkMaterial({
      tint: [0.03, 0.06, 0.055], // 标志性青绿玻璃
      winA: [0.5, 0.95, 0.8],
      winB: [1.0, 0.9, 0.6],
      lit: 0.42,
      pitchU: 0.5,
      pitchF: 0.55,
      seed: 9.9,
      glowY: 15, // 双塔冠暖光
      glowW: 0.45,
      glowColor: [0.55, 0.48, 0.3],
    });
    parts.push({ geo, mat, pos: [LM.diwang.x, LM.diwang.z] });
  }

  // 华润“春笋”：圆筒节节收窄 + 笋尖（392.5m）
  {
    const segs: THREE.BufferGeometry[] = [];
    let y = 0;
    let r = 1.85;
    for (let i = 0; i < 6; i++) {
      segs.push(cylGeo(r * 0.9, r, 2.5, 20, 0, y, 0));
      y += 2.5;
      r *= 0.87;
    }
    segs.push(cylGeo(0.02, r, 2.2, 20, 0, y, 0)); // 笋尖
    const mat = landmarkMaterial({
      tint: [0.05, 0.045, 0.06],
      winA: [1.0, 0.85, 0.55],
      winB: [0.6, 0.85, 1.0],
      lit: 0.45,
      pitchU: 0.55,
      pitchF: 0.58,
      seed: 11.4,
      ringH: 2.5, // 竹节
      ringColor: [0.42, 0.34, 0.2],
      glowY: 15, // 笋尖冠部泛光
      glowW: 2.6,
      glowColor: [0.5, 0.42, 0.26],
    });
    parts.push({ geo: merge(segs), mat, pos: [LM.bamboo.x, LM.bamboo.z] });
  }

  return parts;
}

function Landmarks() {
  const parts = useMemo(buildLandmarks, []);
  useFrame((state) => {
    parts.forEach((p) => {
      p.mat.uniforms.uTime.value = state.clock.elapsedTime;
    });
  });
  return (
    <group>
      {parts.map((p, i) => (
        <mesh
          key={i}
          geometry={p.geo}
          material={p.mat}
          position={[p.pos[0], 0, p.pos[1]]}
        />
      ))}
    </group>
  );
}

const BUILDING_VERT = /* glsl */ `
  attribute vec4 aInfo; // type, lit, seed, crown
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vScale;
  varying vec4 vInfo;
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    vInfo = aInfo;
    vec4 wp = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      wp = instanceMatrix * wp;
      vScale = vec3(
        length(instanceMatrix[0].xyz),
        length(instanceMatrix[1].xyz),
        length(instanceMatrix[2].xyz)
      );
      vPos = wp.xyz - instanceMatrix[3].xyz;
      vN = normalize(mat3(instanceMatrix) * normal);
    #else
      vScale = vec3(1.0);
      vPos = position;
      vN = normal;
    #endif
    vWorld = wp.xyz;
    vec4 mv = modelViewMatrix * wp;
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const BUILDING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vScale;
  varying vec4 vInfo;
  varying vec3 vWorld;
  varying float vDist;

  float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    float h = vScale.y;
    vec3 N = normalize(vN);
    float sideX = step(0.5, abs(N.x)); // ±x 朝向的面
    float isSide = 1.0 - step(0.5, abs(N.y));
    // 体色：办公冷蓝，住宅微暖
    vec3 col = mix(vec3(0.014, 0.020, 0.042), vec3(0.026, 0.021, 0.026), vInfo.x * 0.8);

    if (isSide > 0.5) {
      float u = mix(vPos.x, vPos.z, sideX); // 立面水平坐标（世界单位）
      float y = vPos.y;
      float pitchU = mix(0.60, 0.52, vInfo.x);
      float floorH = mix(0.56, 0.64, vInfo.x);
      vec2 cell = vec2(u / pitchU, y / floorH);
      vec2 id = floor(cell);
      vec2 f = fract(cell);
      float win = step(0.16, f.x) * step(f.x, 0.84) * step(0.24, f.y) * step(f.y, 0.86);
      float seed = vInfo.z * 91.7;
      float r = hash21(id + seed);
      float darkFloor = step(0.87, hash21(vec2(id.y, seed))); // 设备层暗带
      float litRatio = clamp(vInfo.y - darkFloor * 0.75, 0.0, 1.0);
      float lit = step(r, litRatio);
      float bright = 0.35 + 0.65 * hash21(id * 3.17 + seed);
      float hero = step(0.986, r) * 1.6; // 偶发高亮窗
      float warmBias = mix(0.22, 0.72, vInfo.x) + step(0.82, hash21(id * 1.71 + seed)) * 0.2;
      vec3 winCol = mix(
        vec3(0.62, 0.86, 1.0),
        vec3(1.0, 0.78, 0.45),
        clamp(warmBias, 0.0, 1.0)
      );
      float flick = step(0.95, r) * (0.5 + 0.5 * sin(uTime * (1.5 + r * 5.0) + r * 97.0));
      col += winCol * win * lit * max(bright * (1.0 + hero) - flick * 0.9, 0.0);
      // 底层商铺灯带
      float lobby = smoothstep(0.6, 0.1, y) * step(4.5, h);
      col += vec3(1.0, 0.8, 0.5) * lobby * 0.22;
      // 立面高处微亮（城市光霭）
      col += vec3(0.012, 0.02, 0.032) * (y / max(h, 0.001));
    } else {
      col += vec3(0.03, 0.035, 0.05); // 屋顶 / 底面
    }

    // 冠部霓虹描边（只在最高一段）
    vec3 crownCol = vInfo.w < 1.5 ? vec3(0.10, 0.72, 0.85) : vec3(0.62, 0.36, 0.95);
    float crownOn = step(0.5, vInfo.w);
    float topBand = smoothstep(h - 0.22, h - 0.04, vPos.y) * isSide;
    col += crownCol * crownOn * (topBand * 0.85 + step(0.5, N.y) * 0.35);

    // 幕墙菲涅尔反光（高楼侧面）
    vec3 V = normalize(cameraPosition - vWorld);
    float rim = pow(1.0 - abs(dot(N, V)), 4.0);
    col += vec3(0.05, 0.16, 0.22) * rim * isSide * step(7.0, h) * 0.6;

    float fog = smoothstep(uFogNear, uFogFar, vDist);
    col = mix(col, uFogColor, fog);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function Buildings({ tiers, info }: { tiers: Tier[]; info: Float32Array }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const geom = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0); // 底部对齐地面
    g.setAttribute("aInfo", new THREE.InstancedBufferAttribute(info, 4));
    return g;
  }, [info]);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uFogColor: { value: new THREE.Color(BG) },
          uFogNear: { value: 26 },
          uFogFar: { value: 105 },
        },
        vertexShader: BUILDING_VERT,
        fragmentShader: BUILDING_FRAG,
      }),
    []
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current!;
    const m = new THREE.Matrix4();
    tiers.forEach((b, i) => {
      m.makeScale(b.w, b.h, b.d);
      m.setPosition(b.x, b.y, b.z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [tiers]);

  useFrame((state) => {
    // 走 ref 更新 uniform（帧级变更，不经过 React 渲染）
    const material = meshRef.current!.material as THREE.ShaderMaterial;
    material.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geom, mat, tiers.length]}
      frustumCulled={false}
    />
  );
}

/** 天线桅杆（深色剪影） */
function Antennas({ antennas }: { antennas: Antenna[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);

  const geom = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.03, 0.07, 1, 6);
    g.translate(0, 0.5, 0);
    return g;
  }, []);

  useLayoutEffect(() => {
    if (antennas.length === 0) return;
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    antennas.forEach((a, i) => {
      m.makeScale(1, a.h, 1);
      m.setPosition(a.x, a.y, a.z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [antennas]);

  if (antennas.length === 0) return null;
  return (
    <instancedMesh ref={ref} args={[geom, undefined, antennas.length]}>
      <meshBasicMaterial color="#0b1220" />
    </instancedMesh>
  );
}

/** 点光源精灵（航空障碍灯 / 路灯共用 shader 逻辑） */
function makeGlowPoints(
  positions: Float32Array,
  phases: Float32Array,
  color: THREE.ColorRepresentation,
  worldSize: number,
  blinkSpeed: number
) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uSize: { value: worldSize },
      uBlink: { value: blinkSpeed },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying float vPhase;
      uniform float uSize;
      void main() {
        vPhase = aPhase;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        // 世界尺寸 -> 像素（≈ viewportH / 2 / tan(fov/2) / dist，按 720p+dpr 补偿）
        gl_PointSize = 900.0 / max(-mv.z, 1.0) * uSize;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uBlink;
      varying float vPhase;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float blink = uBlink > 0.0
          ? smoothstep(0.62, 0.85, fract(uTime * uBlink + vPhase))
          : 0.92 + 0.08 * sin(uTime * 2.7 + vPhase * 13.0);
        float a = pow(smoothstep(0.5, 0.0, d), 2.2) * 0.85 + smoothstep(0.1, 0.0, d);
        gl_FragColor = vec4(uColor * (0.7 + blink), a * blink);
      }
    `,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  return { geo, mat };
}

function Beacons({ beacons }: { beacons: [number, number, number, number][] }) {
  const { geo, mat } = useMemo(() => {
    const pos = new Float32Array(beacons.length * 3);
    const phase = new Float32Array(beacons.length);
    beacons.forEach((b, i) => {
      pos.set([b[0], b[1], b[2]], i * 3);
      phase[i] = b[3];
    });
    return makeGlowPoints(pos, phase, "#ff2a22", 0.3, 0.5);
  }, [beacons]);

  useFrame((state) => {
    mat.uniforms.uTime.value = state.clock.elapsedTime;
  });

  if (beacons.length === 0) return null;
  return <points args={[geo, mat]} frustumCulled={false} />;
}

function StreetLamps({ lamps }: { lamps: [number, number, number, number][] }) {
  const { geo, mat } = useMemo(() => {
    const pos = new Float32Array(lamps.length * 3);
    const phase = new Float32Array(lamps.length);
    lamps.forEach((l, i) => {
      pos.set([l[0], l[1], l[2]], i * 3);
      phase[i] = l[3];
    });
    return makeGlowPoints(pos, phase, "#ffb35c", 1.1, 0.0);
  }, [lamps]);

  useFrame((state) => {
    mat.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return <points args={[geo, mat]} frustumCulled={false} />;
}

const GROUND_VERT = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GROUND_FRAG = /* glsl */ `
  uniform vec3 uBG;
  uniform float uSpacing;
  uniform float uStreetBound;
  uniform float uCityBound;
  uniform float uRoadHalf;
  uniform float uLampStep;
  varying vec2 vXZ;

  float pmod(float a, float m) { return a - m * floor(a / m); }
  float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // 沿街两侧交错的暖色光池（与 3D 路灯位置对应）
  float lampPools(float perp, float along) {
    float pool = 0.0;
    for (int s = 0; s < 2; s++) {
      float side = s == 0 ? 1.0 : -1.0;
      float lampAlong = (floor(along / uLampStep) + (s == 0 ? 0.0 : 0.5)) * uLampStep;
      if (abs(lampAlong) > uCityBound) continue;
      float lx = side * (uRoadHalf + 0.35);
      float r2 = (perp - lx) * (perp - lx) + (along - lampAlong) * (along - lampAlong);
      pool += exp(-r2 / 1.9);
    }
    return pool;
  }

  void main() {
    float x = vXZ.x;
    float z = vXZ.y;
    // 地块基底 + 少量“公园”街区
    float blockH = hash21(floor(vXZ / uSpacing));
    vec3 col = vec3(0.012, 0.016, 0.030);
    col = mix(col, vec3(0.010, 0.028, 0.018), step(0.78, blockH) * 0.7);

    // 科技网格微光（数字孪生底座感）
    vec2 g = abs(fract(vXZ / 3.2) - 0.5);
    float gridLine = smoothstep(0.465, 0.497, max(g.x, g.y));
    col += vec3(0.016, 0.085, 0.11) * gridLine * 0.30;

    // 街道轴向（x=线的街沿 z 走向，z=线的街沿 x 走向）
    float kx = floor(x / uSpacing + 0.5);
    float lx = kx * uSpacing;
    float hasX = step(abs(lx), uStreetBound + 0.01);
    float dx = abs(x - lx);
    float kz = floor(z / uSpacing + 0.5);
    float lz = kz * uSpacing;
    float hasZ = step(abs(lz), uStreetBound + 0.01);
    float dz = abs(z - lz);

    float onRoadX = hasX * step(dx, uRoadHalf);
    float onRoadZ = hasZ * step(dz, uRoadHalf);
    float onRoad = max(onRoadX, onRoadZ);
    vec3 asphalt = vec3(0.024, 0.030, 0.050);
    asphalt += vec3(0.006, 0.010, 0.016) * (1.0 - onRoadX * onRoadZ); // 交叉口稍暗
    col = mix(col, asphalt, onRoad);

    // 车道中心虚线（路口附近断开）
    float dashX = step(pmod(z, 2.4), 1.1) * step(abs(x - lx), 0.07);
    col += vec3(0.10, 0.55, 0.65) * dashX * onRoadX * step(uRoadHalf + 0.3, dz) * 0.5;
    float dashZ = step(pmod(x, 2.4), 1.1) * step(abs(z - lz), 0.07);
    col += vec3(0.10, 0.55, 0.65) * dashZ * onRoadZ * step(uRoadHalf + 0.3, dx) * 0.5;

    // 路缘线
    float edgeX = smoothstep(0.12, 0.07, abs(dx - (uRoadHalf - 0.10)));
    col += vec3(0.05, 0.10, 0.12) * edgeX * onRoadX * 0.5;
    float edgeZ = smoothstep(0.12, 0.07, abs(dz - (uRoadHalf - 0.10)));
    col += vec3(0.05, 0.10, 0.12) * edgeZ * onRoadZ * 0.5;

    // 人行道
    float walkX = hasX * step(dx, uRoadHalf + 0.55) * step(uRoadHalf, dx);
    col = mix(col, vec3(0.020, 0.026, 0.044), walkX * 0.85);
    float walkZ = hasZ * step(dz, uRoadHalf + 0.55) * step(uRoadHalf, dz);
    col = mix(col, vec3(0.020, 0.026, 0.044), walkZ * 0.85);

    // 路灯暖光池
    float pools = 0.0;
    if (hasX > 0.5 && abs(z) < uCityBound) pools += lampPools(dx, z);
    if (hasZ > 0.5 && abs(x) < uCityBound) pools += lampPools(dz, x);
    col += vec3(1.0, 0.62, 0.28) * pools * 0.10;

    // 远处淡出至背景
    float fade = 1.0 - smoothstep(uCityBound * 0.9, uCityBound + 46.0, length(vXZ));
    col = mix(uBG, col, clamp(fade, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function Ground() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uBG: { value: new THREE.Color(BG) },
          uSpacing: { value: STREET_SPACING },
          uStreetBound: { value: STREET_BOUND },
          uCityBound: { value: CITY_BOUND },
          uRoadHalf: { value: ROAD_HALF },
          uLampStep: { value: LAMP_STEP },
        },
        vertexShader: GROUND_VERT,
        fragmentShader: GROUND_FRAG,
      }),
    []
  );
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[180, 180]} />
      <primitive object={mat} attach="material" />
    </mesh>
  );
}

const CAR_COLORS = ["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24"];

function Traffic({ streets }: { streets: number[] }) {
  const carRef = useRef<THREE.InstancedMesh>(null);
  const lightRef = useRef<THREE.Points>(null);
  const COUNT = 88;

  const cars = useMemo(() => {
    const rand = mulberry32(7);
    return Array.from({ length: COUNT }, () => {
      const alongX = rand() > 0.5;
      const dir = rand() > 0.5 ? 1 : -1;
      const line = streets[Math.floor(rand() * streets.length)];
      return {
        alongX,
        dir,
        lane: line + dir * 0.42, // 靠右行驶：按方向分侧
        pos: (rand() * 2 - 1) * CITY_BOUND,
        speed: (2.2 + rand() * 3.4) * dir,
      };
    });
  }, [streets]);

  const lightGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(COUNT * 2 * 3);
    const col = new Float32Array(COUNT * 2 * 3);
    for (let i = 0; i < COUNT; i++) {
      col.set([1.3, 1.27, 1.18], i * 6); // 车头白光
      col.set([1.2, 0.16, 0.12], i * 6 + 3); // 车尾红光
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);

  useLayoutEffect(() => {
    const mesh = carRef.current!;
    const color = new THREE.Color();
    cars.forEach((_, i) => {
      color.set(CAR_COLORS[i % CAR_COLORS.length]);
      mesh.setColorAt(i, color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [cars]);

  const tmp = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, dt) => {
    const mesh = carRef.current!;
    const lpos = lightRef.current!.geometry.attributes
      .position as THREE.BufferAttribute;
    const la = lpos.array as Float32Array;
    const bound = CITY_BOUND + 2;
    cars.forEach((c, i) => {
      c.pos += c.speed * dt;
      if (c.pos > bound) c.pos = -bound;
      if (c.pos < -bound) c.pos = bound;
      const o = i * 6;
      if (c.alongX) {
        tmp.makeScale(0.55, 0.12, 0.24);
        tmp.setPosition(c.pos, 0.06, c.lane);
        la[o] = c.pos + c.dir * 0.34;
        la[o + 1] = 0.1;
        la[o + 2] = c.lane;
        la[o + 3] = c.pos - c.dir * 0.34;
        la[o + 4] = 0.1;
        la[o + 5] = c.lane;
      } else {
        tmp.makeScale(0.24, 0.12, 0.55);
        tmp.setPosition(c.lane, 0.06, c.pos);
        la[o] = c.lane;
        la[o + 1] = 0.1;
        la[o + 2] = c.pos + c.dir * 0.34;
        la[o + 3] = c.lane;
        la[o + 4] = 0.1;
        la[o + 5] = c.pos - c.dir * 0.34;
      }
      mesh.setMatrixAt(i, tmp);
    });
    mesh.instanceMatrix.needsUpdate = true;
    lpos.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={carRef} args={[undefined, undefined, COUNT]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <points ref={lightRef} args={[lightGeo, undefined]} frustumCulled={false}>
        <pointsMaterial
          size={0.4}
          vertexColors
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          sizeAttenuation
        />
      </points>
    </group>
  );
}

/** 缓慢巡航的无人机航灯 */
function Drones() {
  const ref = useRef<THREE.Points>(null);
  const N = 6;

  const drones = useMemo(() => {
    const rand = mulberry32(21);
    return Array.from({ length: N }, () => ({
      x: (rand() * 2 - 1) * 40,
      y: 15 + rand() * 9,
      z: (rand() * 2 - 1) * 40,
      vx: (rand() * 2 - 1) * 2.2,
      vz: (rand() * 2 - 1) * 2.2,
    }));
  }, []);

  const positions = useMemo(() => new Float32Array(N * 3), []);

  useFrame((_, dt) => {
    const attr = ref.current!.geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    drones.forEach((d, i) => {
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      if (d.x > 45) d.x = -45;
      if (d.x < -45) d.x = 45;
      if (d.z > 45) d.z = -45;
      if (d.z < -45) d.z = 45;
      arr[i * 3] = d.x;
      arr[i * 3 + 1] = d.y;
      arr[i * 3 + 2] = d.z;
    });
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.35}
        color="#7dd3fc"
        transparent
        opacity={0.85}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        sizeAttenuation
        fog={false}
      />
    </points>
  );
}

/** 渐变夜空穹顶：地平线光霭 + 抖动去色带 */
function SkyDome() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          void main() {
            float h = clamp(vDir.y, -0.2, 1.0);
            vec3 zenith = vec3(0.004, 0.005, 0.014);
            vec3 horizon = vec3(0.020, 0.075, 0.105);
            vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.42, h));
            col += vec3(0.030, 0.020, 0.012) * smoothstep(0.18, 0.0, h); // 城市光霭
            col += (hash21(gl_FragCoord.xy) - 0.5) * 0.004; // 去色带抖动
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }
        `,
      }),
    []
  );
  return (
    <mesh>
      <sphereGeometry args={[150, 32, 16]} />
      <primitive object={mat} attach="material" />
    </mesh>
  );
}

function Stars() {
  const [positions, colors] = useMemo(() => {
    const rand = mulberry32(99);
    const n = 500;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const theta = rand() * Math.PI * 2;
      const y = 0.15 + rand() * 0.8;
      const rXZ = Math.sqrt(Math.max(0, 1 - y * y));
      const R = 128 + rand() * 12;
      pos[i * 3] = Math.cos(theta) * rXZ * R;
      pos[i * 3 + 1] = y * R;
      pos[i * 3 + 2] = Math.sin(theta) * rXZ * R;
      const b = 0.25 + rand() * 0.75;
      const warm = rand() < 0.18;
      col[i * 3] = b * (warm ? 1.0 : 0.85);
      col[i * 3 + 1] = b * (warm ? 0.85 : 0.92);
      col[i * 3 + 2] = b * (warm ? 0.7 : 1.0);
    }
    return [pos, col] as const;
  }, []);

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.5}
        vertexColors
        transparent
        opacity={0.85}
        sizeAttenuation
        depthWrite={false}
        fog={false}
      />
    </points>
  );
}

function Motes() {
  const ref = useRef<THREE.Points>(null);
  const COUNT = 320;

  const positions = useMemo(() => {
    const rand = mulberry32(13);
    const a = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      a[i * 3] = (rand() * 2 - 1) * CITY_BOUND;
      a[i * 3 + 1] = rand() * 18;
      a[i * 3 + 2] = (rand() * 2 - 1) * CITY_BOUND;
    }
    return a;
  }, []);

  useFrame((_, dt) => {
    const attr = ref.current!.geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 1; i < arr.length; i += 3) {
      arr[i] += dt * 0.5;
      if (arr[i] > 18) arr[i] = 0;
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.09}
        color="#67e8f9"
        transparent
        opacity={0.5}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

/** 缓慢环绕 + 鼠标视差的镜头 */
function CameraRig() {
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const a = t * 0.055;
    const r = 27 + Math.sin(t * 0.11) * 3;
    target.set(
      Math.cos(a) * r + state.pointer.x * 3.5,
      15.5 + Math.sin(t * 0.09) * 2.5 + state.pointer.y * 2,
      Math.sin(a) * r
    );
    state.camera.position.lerp(target, 1 - Math.pow(0.001, dt));
    state.camera.lookAt(0, 9, 0);
  });
  return null;
}

export default function CityScene() {
  const { tiers, info, antennas, beacons, streets, lamps } = useCity();
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ fov: 48, position: [27, 16, 27], near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      <color attach="background" args={[BG]} />
      <fog attach="fog" args={[BG, 26, 105]} />
      <SkyDome />
      <Stars />
      <Ground />
      <Buildings tiers={tiers} info={info} />
      <Landmarks />
      <Antennas antennas={antennas} />
      <Beacons beacons={beacons} />
      <StreetLamps lamps={lamps} />
      <Traffic streets={streets} />
      <Drones />
      <Motes />
      <CameraRig />
    </Canvas>
  );
}
