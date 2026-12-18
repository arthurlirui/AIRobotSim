"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * 深圳湾夜景：真实照片的蓝黑色调、冷暖窗格、金色塔楼轮廓与滨水纵深。
 * 全部几何在本地生成，不请求模型、贴图或 HDRI；实例化用于控制绘制开销。
 */
const BG = "#040913";
const ROAD_X = [-32, -18, -4, 12, 28];
const ROAD_Z = [-20, -6, 9, 23];
type V4 = [number, number, number, number];

interface Block {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  lit: number;
  seed: number;
  crown: number;
  kind: number;
}

interface Edge {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

function randomSource(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const silhouette = new THREE.Matrix4();

function buildCity() {
  const rand = randomSource(83);
  const blocks: Block[] = [];
  const edges: Edge[] = [];
  const spires: V4[] = [];
  const beacons: V4[] = [];
  const lampPoints: V4[] = [];

  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    lit = 0.54,
    kind = 0,
    crown = 0
  ) => {
    blocks.push({ x, y, z, w, h, d, lit, kind, crown, seed: rand() * 97 });
  };

  const outline = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const r = 0.085;
    w += 0.045;
    d += 0.045;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        edges.push({ x: x + sx * w / 2, y, z: z + sz * d / 2, w: r, h, d: r });
      }
    }
    for (const sz of [-1, 1]) {
      edges.push({ x, y: y + h, z: z + sz * d / 2, w: w + r, h: r, d: r });
    }
    for (const sx of [-1, 1]) {
      edges.push({ x: x + sx * w / 2, y: y + h, z, w: r, h: r, d: d + r });
    }
  };

  const tower = (
    x: number,
    z: number,
    sections: [w: number, height: number, d: number][],
    gold = true
  ) => {
    let y = 0;
    block(x, 0, z, sections[0][0] + 1.25, 0.7, sections[0][2] + 1.25, 0.92, 1);
    y = 0.7;
    for (const [w, h, d] of sections) {
      block(x, y, z, w, h, d, 0.78, 1, 2);
      if (gold) outline(x, y + 0.025, z, w, h - 0.05, d);
      y += h;
    }
    spires.push([x, y, z, 2.3]);
    beacons.push([x, y + 2.3, z, rand() * 10]);
  };

  // 金色双塔与退台塔楼形成主轮廓，位置对应参考图的远中近三个层次。
  tower(-7.8, -9.5, [[3.6, 14.5, 3.0], [3.2, 5.4, 2.7], [2.8, 3.8, 2.4], [2.2, 3.0, 2.0]]);
  tower(-1.65, -12.0, [[2.75, 27.6, 2.7], [2.5, 2.4, 2.45]]);
  tower(2.8, -13.1, [[2.5, 28.4, 2.6], [2.15, 1.8, 2.2]]);

  const reserved = [
    [-7.8, -9.5, 5.2],
    [-1.65, -12, 4.0],
    [2.8, -13.1, 4.1],
  ];

  for (let gx = -10; gx <= 10; gx++) {
    for (let gz = -8; gz <= 6; gz++) {
      const x = gx * 3.15 + (rand() - 0.5) * 1.0;
      const z = gz * 3.15 + (rand() - 0.5) * 0.9;
      if (reserved.some(([rx, rz, radius]) => Math.hypot(x - rx, z - rz) < radius)) continue;
      if (ROAD_X.some((r) => Math.abs(x - r) < 1.65)) continue;
      if (ROAD_Z.some((r) => Math.abs(z - r) < 1.7)) continue;
      if (rand() < 0.16) continue;

      const core = Math.exp(-(x * x + (z + 7) * (z + 7)) / 430);
      const near = z > 9;
      const h = near
        ? 1.6 + rand() * rand() * 5.8
        : 2.1 + Math.pow(rand(), 0.55) * (4.5 + core * 10.5);
      const w = 1.55 + rand() * 1.3;
      const d = 1.6 + rand() * 1.1;
      const kind = near ? 1 : rand() < 0.18 ? 1 : 0;
      const lit = 0.25 + rand() * (near ? 0.60 : 0.54);

      if (h > 6 && rand() < 0.43) {
        const first = h * (0.56 + rand() * 0.12);
        block(x, 0, z, w, first, d, lit, kind, rand() < 0.4 ? 1 : 0);
        block(x, first, z, w * 0.76, h - first, d * 0.78, lit, kind, 1);
      } else {
        block(x, 0, z, w, h, d, lit, kind, h > 7.5 && rand() < 0.25 ? 1 : 0);
      }

      if (h > 4.7 && rand() < 0.62) {
        block(x, 0, z, w + 0.75, 0.65, d + 0.75, 0.74, 1);
      }
      if (h > 11 && rand() < 0.28) {
        spires.push([x, h, z, 0.65 + rand() * 1.4]);
        beacons.push([x, h + 1.0, z, rand() * 10]);
      }
    }
  }

  // 对岸低矮天际线，靠距离雾化自然消隐，不抢主塔楼的层次。
  for (let x = -58; x < 59; x += 3.7) {
    const z = -43 - rand() * 7;
    const h = 1.5 + rand() * rand() * 8.5;
    block(x, 0, z, 1.5 + rand() * 1.5, h, 2.1, 0.13 + rand() * 0.18);
  }

  for (const road of ROAD_X) {
    for (let z = -29; z < 33; z += 6.3) {
      for (const side of [-1, 1]) {
        lampPoints.push([road + side * 1.08, 0.78, z, rand() * 10]);
      }
    }
  }
  for (const road of ROAD_Z) {
    for (let x = -41; x < 41; x += 6.4) {
      for (const side of [-1, 1]) {
        lampPoints.push([x, 0.78, road + side * 1.08, rand() * 10]);
      }
    }
  }

  const info = new Float32Array(blocks.length * 4);
  blocks.forEach((b, i) => info.set([b.lit, b.seed, b.crown, b.kind], i * 4));
  return { blocks, info, edges, spires, beacons, lampPoints };
}

const FACADE_VERT = /* glsl */ `
  attribute vec4 aInfo;
  varying vec3 vLocal;
  varying vec3 vScale;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vInfo;
  varying float vDepth;
  void main() {
    vInfo = aInfo;
    vLocal = position;
    vec3 transformed = position;
    #ifdef USE_INSTANCING
      vScale = vec3(
        length(instanceMatrix[0].xyz),
        length(instanceMatrix[1].xyz),
        length(instanceMatrix[2].xyz)
      );
      transformed = (instanceMatrix * vec4(transformed, 1.0)).xyz;
      vNormal = normalize(mat3(instanceMatrix) * normal);
    #else
      vScale = vec3(1.0);
      vNormal = normal;
    #endif
    vWorld = transformed;
    vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const FACADE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFogColor;
  varying vec3 vLocal;
  varying vec3 vScale;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vInfo;
  varying float vDepth;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    vec3 N = normalize(vNormal);
    float isWall = 1.0 - step(0.5, abs(N.y));
    float seed = vInfo.y;
    float residential = step(0.5, vInfo.w);
    vec3 base = mix(vec3(0.012, 0.025, 0.049), vec3(0.024, 0.024, 0.031), residential);
    base *= 0.78 + hash21(vec2(seed, 4.2)) * 0.45;
    vec3 col = base;

    if (isWall > 0.5) {
      float sideX = step(0.5, abs(N.x));
      float u = mix(vLocal.z * vScale.z, vLocal.x * vScale.x, sideX);
      float y = vLocal.y * vScale.y;
      float pitch = mix(0.19, 0.25, residential);
      float floorH = mix(0.48, 0.56, residential);
      vec2 cell = vec2(u / pitch, y / floorH);
      vec2 id = floor(cell);
      vec2 f = fract(cell);
      float pane = smoothstep(0.19, 0.25, f.x) * (1.0 - smoothstep(0.59, 0.66, f.x));
      pane *= smoothstep(0.22, 0.28, f.y) * (1.0 - smoothstep(0.59, 0.67, f.y));
      float r = hash21(id + seed);
      float occupied = step(r, vInfo.x);
      float darkFloor = step(0.89, hash21(vec2(id.y, floor(seed))));
      occupied *= 1.0 - darkFloor * 0.88;
      float brightness = 0.25 + hash21(id * 5.1 + seed) * 0.85;
      float warmth = residential * 0.62 + hash21(vec2(id.x, seed)) * 0.23;
      vec3 windowColor = mix(vec3(0.40, 0.65, 0.88), vec3(0.86, 0.63, 0.31), warmth);

      // 玻璃即使不亮也有反射，避免把墙面画成规则黑点。
      col += pane * vec3(0.006, 0.020, 0.039) * (0.6 + 0.4 * sideX);
      col += pane * occupied * windowColor * brightness * (0.55 + vInfo.x * 0.30);

      // 幕墙竖挺始终可见，其次才是亮着的窗格，避免缩略时退化成横条纹。
      float verticalMullion = smoothstep(0.64, 0.76, f.x);
      float horizontalSlab = smoothstep(0.73, 0.89, f.y);
      col *= 1.0 - verticalMullion * 0.62;
      col *= 1.0 - horizontalSlab * 0.48;
      float fin = 1.0 - smoothstep(0.015, 0.08, min(f.x, 1.0 - f.x));
      col += vec3(0.055, 0.11, 0.18) * fin * 0.35;
      float lobby = (1.0 - smoothstep(0.1, 1.7, y)) * step(1.5, vScale.y);
      col += vec3(0.55, 0.34, 0.12) * lobby * 0.22;

      // 少量独立亮窗形成不规则的生活感，不做整面同步闪烁。
      float slowChange = sin(uTime * 0.15 + seed + id.y * 0.6);
      float pulse = step(0.96, r) * (0.85 + slowChange * 0.15);
      col += pane * occupied * windowColor * pulse * 0.16;
    } else if (N.y > 0.5) {
      col += vec3(0.024, 0.035, 0.053);
      col += step(0.5, vInfo.z) * mix(
        vec3(0.08, 0.27, 0.44),
        vec3(0.65, 0.43, 0.17),
        step(1.5, vInfo.z)
      );
    }

    if (isWall > 0.5 && vInfo.z > 0.5) {
      float crownY = vScale.y - vLocal.y * vScale.y;
      float band = 1.0 - smoothstep(0.025, 0.085, crownY);
      col += mix(vec3(0.10, 0.43, 0.62), vec3(0.83, 0.52, 0.19), step(1.5, vInfo.z)) * band * 0.58;
    }

    vec3 V = normalize(cameraPosition - vWorld);
    float rim = pow(1.0 - abs(dot(N, V)), 3.5);
    col += vec3(0.045, 0.11, 0.18) * rim * isWall * 0.42;
    col *= 0.82 + max(dot(N, normalize(vec3(-0.4, 0.8, 0.3))), 0.0) * 0.18;
    float fog = smoothstep(35.0, 130.0, vDepth);
    col = mix(col, uFogColor, fog);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function Buildings({ blocks, info }: { blocks: Block[]; info: Float32Array }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const material = useRef<THREE.ShaderMaterial>(null);
  const geometry = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    g.setAttribute("aInfo", new THREE.InstancedBufferAttribute(info, 4));
    return g;
  }, [info]);
  const shader = useMemo(
    () => new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFogColor: { value: new THREE.Color(BG) } },
      vertexShader: FACADE_VERT,
      fragmentShader: FACADE_FRAG,
    }),
    []
  );

  useLayoutEffect(() => {
    const instance = mesh.current;
    if (!instance) return;
    blocks.forEach((b, i) => {
      silhouette.makeScale(b.w, b.h, b.d);
      silhouette.setPosition(b.x, b.y, b.z);
      instance.setMatrixAt(i, silhouette);
    });
    instance.instanceMatrix.needsUpdate = true;
  }, [blocks]);

  useFrame((state) => {
    if (material.current) material.current.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <instancedMesh ref={mesh} args={[geometry, shader, blocks.length]} frustumCulled={false}>
      <primitive ref={material} object={shader} attach="material" />
    </instancedMesh>
  );
}

function GoldenEdges({ edges }: { edges: Edge[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const instance = ref.current;
    if (!instance) return;
    edges.forEach((e, i) => {
      silhouette.makeScale(e.w, e.h, e.d);
      silhouette.setPosition(e.x, e.y + e.h / 2, e.z);
      instance.setMatrixAt(i, silhouette);
    });
    instance.instanceMatrix.needsUpdate = true;
  }, [edges]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, edges.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#d5aa68" toneMapped={false} />
    </instancedMesh>
  );
}

function Spires({ spires }: { spires: V4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const instance = ref.current;
    if (!instance) return;
    spires.forEach(([x, y, z, h], i) => {
      silhouette.makeScale(1, h, 1);
      silhouette.setPosition(x, y + h / 2, z);
      instance.setMatrixAt(i, silhouette);
    });
    instance.instanceMatrix.needsUpdate = true;
  }, [spires]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, spires.length]} frustumCulled={false}>
      <cylinderGeometry args={[0.014, 0.038, 1, 6]} />
      <meshStandardMaterial color="#607085" metalness={0.85} roughness={0.3} />
    </instancedMesh>
  );
}

function createGlowMaterial(color: string, size: number, blink: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uSize: { value: size },
      uBlink: { value: blink },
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
        gl_PointSize = clamp(uSize * 720.0 / max(-mv.z, 1.0), 1.0, 12.0);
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
        float halo = pow(smoothstep(0.5, 0.0, d), 2.6);
        float core = smoothstep(0.13, 0.0, d);
        float light = uBlink > 0.0
          ? smoothstep(0.68, 0.87, fract(uTime * uBlink + vPhase))
          : 0.88 + 0.12 * sin(vPhase * 17.0);
        gl_FragColor = vec4(uColor, (halo * 0.55 + core) * light);
      }
    `,
  });
}

function GlowPoints({ points, color, size, blink = 0 }: {
  points: V4[];
  color: string;
  size: number;
  blink?: number;
}) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const { geometry, shader } = useMemo(() => {
    const positions = new Float32Array(points.length * 3);
    const phase = new Float32Array(points.length);
    points.forEach(([x, y, z, p], i) => {
      positions.set([x, y, z], i * 3);
      phase[i] = p;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    return { geometry: g, shader: createGlowMaterial(color, size, blink) };
  }, [points, color, size, blink]);
  useFrame((state) => {
    if (material.current) material.current.uniforms.uTime.value = state.clock.elapsedTime;
  });
  return <points args={[geometry, shader]} frustumCulled={false}>
    <primitive ref={material} object={shader} attach="material" />
  </points>;
}

function StreetLights({ lamps }: { lamps: V4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const instance = ref.current;
    if (!instance) return;
    lamps.forEach(([x, , z], i) => {
      silhouette.makeScale(1, 0.73, 1);
      silhouette.setPosition(x, 0.73 / 2, z);
      instance.setMatrixAt(i, silhouette);
    });
    instance.instanceMatrix.needsUpdate = true;
  }, [lamps]);
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, lamps.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.022, 0.028, 1, 5]} />
        <meshStandardMaterial color="#182b3e" metalness={0.7} roughness={0.42} />
      </instancedMesh>
      <GlowPoints points={lamps} color="#ffbc67" size={0.29} />
    </group>
  );
}

const GROUND_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

const GROUND_FRAG = /* glsl */ `
  uniform vec3 uFogColor;
  varying vec3 vWorld;
  float mod1(float x, float m) { return x - floor(x / m) * m; }
  float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float nearestRoad(float p, float r0, float r1, float r2, float r3, float r4) {
    return min(min(abs(p-r0), abs(p-r1)), min(min(abs(p-r2), abs(p-r3)), abs(p-r4)));
  }
  void main() {
    float x = vWorld.x;
    float z = vWorld.z;
    float dx = nearestRoad(x, -32.0, -18.0, -4.0, 12.0, 28.0);
    float dz = nearestRoad(z, -20.0, -6.0, 9.0, 23.0, 1000.0);
    float roadX = 1.0 - smoothstep(1.15, 1.35, dx);
    float roadZ = 1.0 - smoothstep(1.15, 1.35, dz);
    float road = max(roadX, roadZ);
    float block = hash21(floor((vWorld.xz + 40.0) / 6.3));
    vec3 col = mix(vec3(0.015, 0.022, 0.030), vec3(0.018, 0.028, 0.025), step(0.70, block) * 0.6);
    col += (hash21(vWorld.xz) - 0.5) * 0.002;
    col = mix(col, vec3(0.025, 0.032, 0.043), road);
    float walkX = (1.0 - smoothstep(1.7, 1.9, dx)) * (1.0 - roadX);
    float walkZ = (1.0 - smoothstep(1.7, 1.9, dz)) * (1.0 - roadZ);
    col = mix(col, vec3(0.035, 0.046, 0.058), max(walkX, walkZ) * 0.8);
    float laneX = (1.0 - smoothstep(0.016, 0.033, dx)) * step(mod1(z, 2.7), 1.25);
    float laneZ = (1.0 - smoothstep(0.016, 0.033, dz)) * step(mod1(x, 2.7), 1.25);
    col += vec3(0.28, 0.22, 0.12) * max(laneX * roadX, laneZ * roadZ);
    float curb = (1.0 - smoothstep(0.025, 0.065, abs(dx - 1.20))) * roadX;
    curb += (1.0 - smoothstep(0.025, 0.065, abs(dz - 1.20))) * roadZ;
    col += vec3(0.08, 0.10, 0.12) * curb;
    float lamps = exp(-abs(dx - 1.12) * 5.0) * roadX + exp(-abs(dz - 1.12) * 5.0) * roadZ;
    col += vec3(0.17, 0.08, 0.025) * lamps;
    col = mix(col, uFogColor, smoothstep(52.0, 102.0, length(vWorld.xz)));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function Ground() {
  const { shader } = useMemo(() => ({
    shader: new THREE.ShaderMaterial({
      uniforms: { uFogColor: { value: new THREE.Color(BG) } },
      vertexShader: GROUND_VERT,
      fragmentShader: GROUND_FRAG,
    }),
  }), []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.035, 0]}>
      <planeGeometry args={[190, 160]} />
      <primitive object={shader} attach="material" />
    </mesh>
  );
}

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFogColor;
  varying vec3 vWorld;
  void main() {
    float x = vWorld.x;
    float z = vWorld.z;
    float wave = sin(x * 1.8 + z * 0.8 + uTime * 0.35);
    wave += sin(x * 3.6 - z * 2.0 - uTime * 0.24) * 0.35;
    vec3 col = vec3(0.006, 0.023, 0.045) + wave * vec3(0.003, 0.007, 0.010);
    float cityReflection = pow(0.5 + 0.5 * sin(x * 1.9 + sin(z * 0.2)), 12.0);
    float streak = (1.0 - smoothstep(1.0, 13.0, abs(z + 48.0))) * cityReflection;
    col += vec3(0.21, 0.12, 0.045) * streak * (0.45 + 0.55 * wave);
    float blueReflection = pow(0.5 + 0.5 * sin(x * 0.42), 18.0);
    col += vec3(0.018, 0.065, 0.10) * blueReflection * (0.6 + wave * 0.2);
    col = mix(col, uFogColor, smoothstep(65.0, 145.0, -z));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function Waterfront() {
  const water = useRef<THREE.ShaderMaterial>(null);
  const shader = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFogColor: { value: new THREE.Color(BG) } },
    vertexShader: GROUND_VERT,
    fragmentShader: WATER_FRAG,
  }), []);
  const bridge = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(26, 0.45, -39),
      new THREE.Vector3(38, 1.8, -42),
      new THREE.Vector3(53, 1.5, -45),
      new THREE.Vector3(71, 0.45, -49),
    ]);
    return new THREE.TubeGeometry(curve, 48, 0.036, 5, false);
  }, []);
  const lights = useMemo(() => Array.from({ length: 30 }, (_, i): V4 => {
    const t = i / 29;
    return [26 + t * 45, 0.5 + Math.sin(t * Math.PI) * 1.5, -39 - t * 10, i * 0.37];
  }), []);
  const shoreline = useMemo(() => Array.from({ length: 80 }, (_, i): V4 => {
    const rand = randomSource(3100 + i);
    return [-72 + i * 1.8, 0.65 + rand() * 0.8, -38 - rand() * 2, rand() * 5];
  }), []);
  useFrame((state) => {
    if (water.current) water.current.uniforms.uTime.value = state.clock.elapsedTime;
  });
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, -66]}>
        <planeGeometry args={[180, 66]} />
        <primitive ref={water} object={shader} attach="material" />
      </mesh>
      <mesh geometry={bridge}>
        <meshBasicMaterial color="#b59052" toneMapped={false} />
      </mesh>
      <GlowPoints points={lights} color="#ffc26c" size={0.24} />
      <GlowPoints points={shoreline} color="#b2c6d7" size={0.18} />
    </group>
  );
}

function Traffic() {
  const cars = useRef(Array.from({ length: 58 }, (_, i) => {
    const rand = randomSource(401 + i);
    const alongX = rand() > 0.5;
    const routes = alongX ? ROAD_Z : ROAD_X;
    const dir = rand() > 0.5 ? 1 : -1;
    return {
      alongX,
      dir,
      lane: routes[Math.floor(rand() * routes.length)] + dir * 0.34,
      pos: (rand() * 2 - 1) * 37,
      speed: (0.8 + rand() * 1.15) * dir,
    };
  }));
  const body = useRef<THREE.InstancedMesh>(null);
  const lights = useRef<THREE.Points>(null);
  const matrix = useRef(new THREE.Matrix4());
  const lightGeometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(58 * 2 * 3), 3));
    const colors = new Float32Array(58 * 2 * 3);
    for (let i = 0; i < 58; i++) {
      colors.set([0.92, 0.93, 0.82], i * 6);
      colors.set([0.9, 0.075, 0.025], i * 6 + 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  }, []);

  useLayoutEffect(() => {
    const instance = body.current;
    if (!instance) return;
    const color = new THREE.Color();
    cars.current.forEach((_, i) => {
      color.set(["#324754", "#697a87", "#172735", "#57788a"][i % 4]);
      instance.setColorAt(i, color);
    });
    if (instance.instanceColor) instance.instanceColor.needsUpdate = true;
  }, []);

  useFrame((_, delta) => {
    const instance = body.current;
    const pointCloud = lights.current;
    if (!instance || !pointCloud) return;
    const positions = pointCloud.geometry.attributes.position as THREE.BufferAttribute;
    const values = positions.array as Float32Array;
    cars.current.forEach((car, i) => {
      car.pos += car.speed * Math.min(delta, 0.08);
      if (car.pos > 40) car.pos = -40;
      if (car.pos < -40) car.pos = 40;
      const x = car.alongX ? car.pos : car.lane;
      const z = car.alongX ? car.lane : car.pos;
      matrix.current.makeScale(car.alongX ? 0.36 : 0.16, 0.10, car.alongX ? 0.16 : 0.36);
      matrix.current.setPosition(x, 0.045, z);
      instance.setMatrixAt(i, matrix.current);
      for (let end = 0; end < 2; end++) {
        const offset = (end === 0 ? 1 : -1) * car.dir * 0.22;
        values.set([
          car.alongX ? x + offset : x,
          0.08,
          car.alongX ? z : z + offset,
        ], i * 6 + end * 3);
      }
    });
    instance.instanceMatrix.needsUpdate = true;
    positions.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={body} args={[undefined, undefined, 58]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <points ref={lights} args={[lightGeometry, undefined]} frustumCulled={false}>
        <pointsMaterial size={0.075} vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>
    </group>
  );
}

function Skyline() {
  const stars = useMemo(() => {
    const rand = randomSource(917);
    return Array.from({ length: 240 }, (): V4 => {
      const a = rand() * Math.PI * 2;
      const y = 18 + rand() * 72;
      const r = 118 + rand() * 10;
      return [Math.cos(a) * r, y, Math.sin(a) * r, rand() * 8];
    });
  }, []);
  const dome = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDirection;
      float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float h = clamp(normalize(vDirection).y, 0.0, 1.0);
        vec3 horizon = vec3(0.024, 0.072, 0.130);
        vec3 zenith = vec3(0.002, 0.005, 0.016);
        vec3 col = mix(horizon, zenith, smoothstep(0.02, 0.55, h));
        col += vec3(0.024, 0.016, 0.008) * (1.0 - smoothstep(0.0, 0.15, h));
        col += (hash21(gl_FragCoord.xy) - 0.5) * 0.003;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  }), []);
  return (
    <group>
      <mesh>
        <sphereGeometry args={[145, 40, 20]} />
        <primitive object={dome} attach="material" />
      </mesh>
      <GlowPoints points={stars} color="#b5cee9" size={0.20} />
    </group>
  );
}

function CinemaCamera() {
  const desired = useRef(new THREE.Vector3());
  const focus = useRef(new THREE.Vector3(-1.1, 9.0, -6));
  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    desired.current.set(
      44.5 + Math.sin(t * 0.033) * 2.5 + state.pointer.x * 1.4,
      21.5 + Math.sin(t * 0.047) * 0.7 + state.pointer.y * 0.55,
      54.0 + Math.cos(t * 0.033) * 2.0
    );
    state.camera.position.lerp(desired.current, 1 - Math.pow(0.003, Math.min(delta, 0.06)));
    state.camera.lookAt(focus.current);
  });
  return null;
}

export default function CityScene() {
  const city = useMemo(() => buildCity(), []);
  return (
    <Canvas
      dpr={[1, 1.65]}
      camera={{ fov: 45, position: [44.9, 21.5, 56], near: 0.1, far: 220 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      <color attach="background" args={[BG]} />
      <ambientLight intensity={0.65} />
      <directionalLight position={[-12, 25, 16]} intensity={0.8} color="#99bddd" />
      <Skyline />
      <Ground />
      <Waterfront />
      <Buildings blocks={city.blocks} info={city.info} />
      <GoldenEdges edges={city.edges} />
      <Spires spires={city.spires} />
      <StreetLights lamps={city.lampPoints} />
      <Traffic />
      <GlowPoints points={city.beacons} color="#ff4538" size={0.32} blink={0.26} />
      <CinemaCamera />
    </Canvas>
  );
}
