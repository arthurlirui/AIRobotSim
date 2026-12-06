// Ambient animation layers — particle flow, floating status markers and
// ground pulse rings, adapted from the Smart-Factory reference. The particle
// field accepts a seeded RNG so capture mode stays deterministic.
import * as THREE from 'three';

export function createSeededRandom(seed = 20260601) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createParticleFlow(scene, count = 900, random = Math.random) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const radii = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const a = random() * Math.PI * 2;
    const r = 6 + random() * 18;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = 0.8 + random() * 8;
    positions[i * 3 + 2] = Math.sin(a) * r;
    phases[i] = random() * Math.PI * 2;
    radii[i] = r;
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: 0x7dd3fc, size: 0.12, transparent: true, opacity: 0.85,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  return {
    points,
    update(time, speedFactor = 1) {
      const pos = geometry.attributes.position.array;
      for (let i = 0; i < count; i += 1) {
        const base = phases[i];
        const r = radii[i];
        const w = 0.25 + (i % 7) * 0.03;
        const t = time * speedFactor + base;
        pos[i * 3] = Math.cos(t * w) * r;
        pos[i * 3 + 1] = 0.8 + ((base + time * speedFactor * 0.4) % 8);
        pos[i * 3 + 2] = Math.sin(t * w) * r;
      }
      geometry.attributes.position.needsUpdate = true;
    },
    setEnabled(enabled) {
      points.visible = enabled;
    },
  };
}

export function createStatusMarkers(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const colors = [0x38bdf8, 0x34d399, 0xfbbf24];
  const markers = [];

  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const r = 17;
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.35, 0),
      new THREE.MeshStandardMaterial({
        color: colors[i], emissive: colors[i], emissiveIntensity: 0.8, metalness: 0.3, roughness: 0.3,
      }),
    );
    m.position.set(Math.cos(a) * r, 3.2 + i * 0.4, Math.sin(a) * r);
    m.userData.baseY = m.position.y;
    m.userData.phase = i * 1.7;
    group.add(m);
    markers.push(m);
  }

  return {
    group,
    markers,
    update(time) {
      markers.forEach((m) => {
        m.position.y = m.userData.baseY + Math.sin(time * 1.4 + m.userData.phase) * 0.25;
        m.rotation.y = time * 0.8 + m.userData.phase;
      });
    },
  };
}

export function createPulseRings(scene) {
  const rings = [];
  const mat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8, transparent: true, opacity: 0.35, side: THREE.DoubleSide,
  });

  for (let i = 0; i < 3; i += 1) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.05, 64), mat.clone());
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    ring.userData.offset = i / 3;
    scene.add(ring);
    rings.push(ring);
  }

  return {
    rings,
    update(time) {
      rings.forEach((ring) => {
        const p = (time * 0.35 + ring.userData.offset) % 1;
        const s = 8 + p * 15;
        ring.scale.set(s, s, 1);
        ring.material.opacity = 0.4 * (1 - p);
      });
    },
  };
}
