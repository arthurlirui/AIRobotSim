import * as THREE from 'three';
import { ThreeJSTreeGen, createMeshLOD } from '../vendor/treegen.bundle.js';

/**
 * Procedural high-quality vegetation generated at runtime with TreeGen
 * (app/_ProcThreeTree, MIT). A small pool of full-detail masters is grown once
 * per scene; every placement is a clone of a reduced mesh LOD so hundreds of
 * leaves stay cheap while the silhouette keeps its authored detail.
 */
const SPECIES_HEIGHT = {
  'Date Palm': 10,
  'Coconut Palm': 9,
  'Bismarck Palm': 8,
  'Canary Island Date Palm': 10.5,
  'California Fan Palm': 9,
  'Windmill Palm': 8,
  'Cuban Royal Palm': 12,
  'Doum Palm': 8.5,
  'Jacaranda': 8,
  'Ginkgo': 8.5,
  'Japanese Maple': 7,
  'Red Maple': 8,
  'Oriental Plane': 9,
  'European Beech': 8.5,
  'Japanese Cherry': 6,
  'Sweetgum': 8,
  'Royal Poinciana': 8,
  'Rainbow Eucalyptus': 10,
  'Illawarra Flame Tree': 7,
  'Banana': 4,
};

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 16));

export class TreeGarden {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'city-vegetation';
    this.scene.add(this.group);
    this.masters = [];
    this.lodGroups = [];
    this.triangles = 0;
    this.count = 0;
    this.cancelled = false;
    this.time = 0;
  }

  async load({ species, variants = 2, lodFactor = 0.3, spots, y = 0, metersPerUnit = 1 }) {
    if (!Array.isArray(species) || !species.length || !Array.isArray(spots) || !spots.length) return;
    const pool = [];
    for (let v = 0; v < variants; v++) {
      for (let si = 0; si < species.length; si++) {
        if (this.cancelled) return;
        const name = species[si];
        const height = SPECIES_HEIGHT[name] || 8;
        const seed = 101 + v * 173 + si * 53;
        let master;
        try {
          master = new ThreeJSTreeGen({ species: name, seed, height });
        } catch (error) {
          console.warn(`[CitySim] tree species unavailable: ${name}`, error);
          continue;
        }
        if (this.cancelled) {
          master.dispose?.();
          return;
        }
        const lod = createMeshLOD(master, lodFactor);
        this.masters.push(master);
        this.lodGroups.push(lod);
        pool.push({ master, lod, species: name });
        // yield so a 2-variant pool never freezes scene switching
        await nextFrame();
        if (this.cancelled) return;
      }
    }
    if (!pool.length) return;

    const unitScale = 1 / metersPerUnit;
    spots.forEach((spot, index) => {
      const item = pool[index % pool.length];
      const clone = item.lod.clone(true);
      clone.position.set(spot.x, spot.y !== undefined ? spot.y : y, spot.z);
      clone.rotation.y = spot.rot || 0;
      clone.scale.setScalar((spot.s || 1) * unitScale);
      clone.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
      });
      this.group.add(clone);
      this.count++;
    });
    this.triangles = Math.round((this.lodGroups[0]?.stats?.triangles || 0) * this.count);
  }

  setVisible(visible) {
    this.group.visible = !!visible;
  }

  update(elapsedSeconds) {
    this.time = elapsedSeconds;
    for (let i = 0; i < this.masters.length; i++) {
      const strength = 0.34 + (i % 3) * 0.07;
      this.masters[i].updateWind(elapsedSeconds, strength, { speed: 0.85 + (i % 2) * 0.2 });
    }
  }

  dispose() {
    this.cancelled = true;
    this.group.removeFromParent();
    for (const lod of this.lodGroups) lod.dispose?.();
    for (const master of this.masters) master.dispose?.();
    this.lodGroups = [];
    this.masters = [];
    this.group.clear();
  }
}
