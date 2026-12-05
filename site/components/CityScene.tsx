"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Grid } from "@react-three/drei";
import * as THREE from "three";

const BG = "#050508";
const CELL = 3.2;
const HALF = 9; // 城市网格半径（格）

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

interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

function useCity() {
  return useMemo(() => {
    const rand = mulberry32(42);
    const buildings: Building[] = [];
    const streets = new Set<number>();
    for (let gx = -HALF; gx <= HALF; gx++) {
      for (let gz = -HALF; gz <= HALF; gz++) {
        const isStreet = ((gx % 4) + 4) % 4 === 0 || ((gz % 4) + 4) % 4 === 0;
        if (isStreet) {
          streets.add(gx * CELL);
          streets.add(gz * CELL);
          continue;
        }
        if (rand() < 0.22) continue; // 留空地块
        const dist = Math.hypot(gx, gz) / HALF; // 中心高、边缘矮
        const h = Math.max(1.4, (2.2 + rand() * rand() * 16) * (1.55 - dist));
        buildings.push({
          x: gx * CELL + (rand() - 0.5) * 0.5,
          z: gz * CELL + (rand() - 0.5) * 0.5,
          w: CELL * (0.55 + rand() * 0.3),
          d: CELL * (0.55 + rand() * 0.3),
          h,
        });
      }
    }
    return { buildings, streets: [...streets] };
  }, []);
}

const BUILDING_VERT = /* glsl */ `
  varying vec3 vLocal;
  varying float vH;
  varying float vSeed;
  varying float vDist;
  void main() {
    vLocal = position;
    vec4 wp = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      vH = length(instanceMatrix[1].xyz);
      vSeed = fract(instanceMatrix[3].x * 0.131 + instanceMatrix[3].z * 0.271) * 811.0;
      wp = instanceMatrix * wp;
    #else
      vH = 1.0;
      vSeed = 0.0;
    #endif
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
  varying vec3 vLocal;
  varying float vH;
  varying float vSeed;
  varying float vDist;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    vec3 col = vec3(0.020, 0.026, 0.055);
    float isTop = step(0.499, abs(vLocal.y));
    if (isTop < 0.5) {
      // 侧立面坐标：取与面平行的水平轴
      float u = mix(vLocal.x, vLocal.z, step(0.49, abs(vLocal.x)));
      vec2 cell = vec2(u * 2.4, vLocal.y * vH * 2.2);
      vec2 id = floor(cell);
      vec2 f = fract(cell);
      float win = step(0.22, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.82);
      float r = hash(id + vSeed);
      float lit = step(0.60, r);
      float flicker = step(0.93, r) * step(0.5, sin(uTime * (1.5 + r * 4.0) + r * 97.0));
      vec3 cool = vec3(0.16, 0.85, 0.95);
      vec3 warm = vec3(1.0, 0.72, 0.32);
      vec3 winColor = mix(cool, warm, step(0.82, hash(id * 1.7 + vSeed)));
      col += win * lit * winColor * (0.85 - flicker * 0.75);
    }
    // 高楼顶部霓虹描边
    col += vec3(0.10, 0.72, 0.85) * step(7.0, vH) * smoothstep(0.92, 1.0, vLocal.y) * 0.7;
    float fog = smoothstep(uFogNear, uFogFar, vDist);
    col = mix(col, uFogColor, fog);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function Buildings({ buildings }: { buildings: Building[] }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const geom = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0); // 底部对齐地面
    return g;
  }, []);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uFogColor: { value: new THREE.Color(BG) },
          uFogNear: { value: 22 },
          uFogFar: { value: 85 },
        },
        vertexShader: BUILDING_VERT,
        fragmentShader: BUILDING_FRAG,
      }),
    []
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current!;
    const m = new THREE.Matrix4();
    buildings.forEach((b, i) => {
      m.makeScale(b.w, b.h, b.d);
      m.setPosition(b.x, 0, b.z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [buildings]);

  useFrame((state) => {
    // 走 ref 更新 uniform（帧级变更，不经过 React 渲染）
    const material = meshRef.current!.material as THREE.ShaderMaterial;
    material.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geom, mat, buildings.length]}
      frustumCulled={false}
    />
  );
}

const CAR_COLORS = ["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24"];

function Traffic({ streets }: { streets: number[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const COUNT = 64;

  const cars = useMemo(() => {
    const rand = mulberry32(7);
    return Array.from({ length: COUNT }, () => ({
      alongX: rand() > 0.5,
      lane: streets[Math.floor(rand() * streets.length)] + (rand() > 0.5 ? 0.35 : -0.35),
      pos: (rand() * 2 - 1) * HALF * CELL,
      speed: (2.5 + rand() * 3) * (rand() > 0.5 ? 1 : -1),
    }));
  }, [streets]);

  useLayoutEffect(() => {
    const mesh = ref.current!;
    const color = new THREE.Color();
    cars.forEach((_, i) => {
      color.set(CAR_COLORS[i % CAR_COLORS.length]);
      mesh.setColorAt(i, color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [cars]);

  const tmp = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, dt) => {
    const mesh = ref.current!;
    const bound = HALF * CELL + 2;
    cars.forEach((c, i) => {
      c.pos += c.speed * dt;
      if (c.pos > bound) c.pos = -bound;
      if (c.pos < -bound) c.pos = bound;
      if (c.alongX) {
        tmp.makeScale(0.55, 0.13, 0.22);
        tmp.setPosition(c.pos, 0.065, c.lane);
      } else {
        tmp.makeScale(0.22, 0.13, 0.55);
        tmp.setPosition(c.lane, 0.065, c.pos);
      }
      mesh.setMatrixAt(i, tmp);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, COUNT]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function Motes() {
  const ref = useRef<THREE.Points>(null);
  const COUNT = 320;

  const positions = useMemo(() => {
    const rand = mulberry32(13);
    const a = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      a[i * 3] = (rand() * 2 - 1) * HALF * CELL;
      a[i * 3 + 1] = rand() * 18;
      a[i * 3 + 2] = (rand() * 2 - 1) * HALF * CELL;
    }
    return a;
  }, []);

  useFrame((_, dt) => {
    const attr = ref.current!.geometry.attributes
      .position as THREE.BufferAttribute;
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
    const r = 25 + Math.sin(t * 0.11) * 3;
    target.set(
      Math.cos(a) * r + state.pointer.x * 3.5,
      10.5 + Math.sin(t * 0.09) * 2.5 + state.pointer.y * 2,
      Math.sin(a) * r
    );
    state.camera.position.lerp(target, 1 - Math.pow(0.001, dt));
    state.camera.lookAt(0, 3, 0);
  });
  return null;
}

export default function CityScene() {
  const { buildings, streets } = useCity();
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ fov: 48, position: [25, 12, 25], near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      <color attach="background" args={[BG]} />
      <fog attach="fog" args={[BG, 22, 85]} />
      <Buildings buildings={buildings} />
      <Traffic streets={streets} />
      <Motes />
      <Grid
        args={[300, 300]}
        cellSize={CELL}
        cellThickness={0.6}
        cellColor="#0e7490"
        sectionSize={CELL * 4}
        sectionThickness={1}
        sectionColor="#155e75"
        fadeDistance={110}
        fadeStrength={2.5}
        infiniteGrid
        position={[0, 0.02, 0]}
      />
      <CameraRig />
    </Canvas>
  );
}
