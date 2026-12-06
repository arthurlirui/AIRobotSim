import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  Vector3
} from "three";
import { Body, PlaneCollider } from "@eulerjs/core";
const BLOCK_SIZE = 36;
const STREET_WIDTH = 14;
const BLOCK_PITCH = BLOCK_SIZE + STREET_WIDTH;
const WALKWAY_LANES = [BLOCK_SIZE / 2 - 1.7, BLOCK_SIZE / 2 - 0.9];
const BUILDING_SETBACK = 2.5;
const LAMP_INSET = 0.4;
const BLOCKS_PER_SIDE = 3;
const CITY_EXTENT = BLOCKS_PER_SIDE * BLOCK_PITCH;
const BARREL_GROUPS = 8;
const WALL_COLORS = [12169894, 9411235, 13219740, 8227471, 10787472, 13814720, 7305856];
const asphalt = new MeshStandardMaterial({ color: 3093046, roughness: 0.95 });
const pavement = new MeshStandardMaterial({ color: 9144966, roughness: 0.9 });
const grass = new MeshStandardMaterial({ color: 5208634, roughness: 1 });
const roadPaint = new MeshStandardMaterial({ color: 15262936, roughness: 0.8 });
const coneOrange = new MeshStandardMaterial({ color: 16738835, roughness: 0.6 });
const barrelBlue = new MeshStandardMaterial({ color: 2972830, roughness: 0.5, metalness: 0.2 });
const crateWood = new MeshStandardMaterial({ color: 10779210, roughness: 0.85 });
const lampMetal = new MeshStandardMaterial({ color: 3816768, roughness: 0.5, metalness: 0.6 });
const bark = new MeshStandardMaterial({ color: 5914672, roughness: 1 });
const leaves = new MeshStandardMaterial({ color: 4156207, roughness: 1 });
function createCity(world, scene) {
  const random = seededRandom(11);
  const ground = createGround(world, scene);
  addLaneMarkings(scene);
  const buildings = [];
  const props = [];
  const fixtures = [];
  const blocks = [];
  const windows = windowTexture();
  for (let column = -BLOCKS_PER_SIDE; column < BLOCKS_PER_SIDE; column++) {
    for (let row = -BLOCKS_PER_SIDE; row < BLOCKS_PER_SIDE; row++) {
      const center = new Vector3((column + 0.5) * BLOCK_PITCH, 0, (row + 0.5) * BLOCK_PITCH);
      blocks.push(center);
      addStaticMesh(scene, new BoxGeometry(BLOCK_SIZE, 0.04, BLOCK_SIZE), pavement, center.clone().setY(0.02));
      if (column === 0 && row === 0) {
        props.push(...createPlaza(world, scene, center));
      } else if (column === -1 && row === 1) {
        fixtures.push(...createPark(world, scene, center, random));
      } else {
        buildings.push(...createBuildings(world, scene, center, windows, random));
      }
      fixtures.push(...createLamps(world, scene, center));
    }
  }
  props.push(...createSlalom(world, scene), ...createBarrels(world, scene, random));
  return { blocks, ground, buildings, props, fixtures };
}
function createGround(world, scene) {
  const size = 2 * CITY_EXTENT + 200;
  const road = new Mesh(new PlaneGeometry(size, size).rotateX(-Math.PI / 2), asphalt);
  road.receiveShadow = true;
  scene.add(road);
  return world.addBody(new Body({ type: "static", colliders: [new PlaneCollider({ friction: 0.9 })] }));
}
function addLaneMarkings(scene) {
  const dashLength = 3;
  const spacing = 8;
  const dashes = [];
  for (let line = -BLOCKS_PER_SIDE; line <= BLOCKS_PER_SIDE; line++) {
    for (let along = -CITY_EXTENT; along < CITY_EXTENT; along += spacing) {
      dashes.push(new Matrix4().makeTranslation(line * BLOCK_PITCH, 0.01, along));
      dashes.push(new Matrix4().makeRotationY(Math.PI / 2).setPosition(along, 0.01, line * BLOCK_PITCH));
    }
  }
  const markings = new InstancedMesh(new BoxGeometry(0.15, 0.01, dashLength), roadPaint, dashes.length);
  dashes.forEach((dash, index) => markings.setMatrixAt(index, dash));
  markings.receiveShadow = true;
  scene.add(markings);
}
function createBuildings(world, scene, blockCenter, windows, random) {
  const lotsPerSide = random() < 0.3 ? 1 : 2;
  const lotSize = BLOCK_SIZE / lotsPerSide;
  const buildings = [];
  for (let lotColumn = 0; lotColumn < lotsPerSide; lotColumn++) {
    for (let lotRow = 0; lotRow < lotsPerSide; lotRow++) {
      const width = lotSize - BUILDING_SETBACK * 2 - random() * 4;
      const depth = lotSize - BUILDING_SETBACK * 2 - random() * 4;
      const height = 8 + random() * random() * 60;
      const center = new Vector3(
        blockCenter.x + (lotColumn - (lotsPerSide - 1) / 2) * lotSize,
        height / 2,
        blockCenter.z + (lotRow - (lotsPerSide - 1) / 2) * lotSize
      );
      const facade = windows.clone();
      facade.repeat.set(width / 4, height / 3.5);
      facade.needsUpdate = true;
      const material = new MeshStandardMaterial({ color: WALL_COLORS[Math.floor(random() * WALL_COLORS.length)], map: facade, roughness: 0.8 });
      const mesh = addStaticMesh(scene, new BoxGeometry(width, height, depth), material, center);
      buildings.push(world.addBody(mesh, { type: "static", collider: "box" }));
    }
  }
  return buildings;
}
function createPlaza(world, scene, center) {
  const crates = [];
  const geometry = new BoxGeometry(1, 1, 1);
  for (const side of [-1, 1]) {
    for (let level = 0; level < 4; level++) {
      for (let place = 0; place < 4 - level; place++) {
        const position = new Vector3(center.x + side * 8 + (place - (3 - level) / 2) * 1.02, 0.5 + level * 1.001, center.z);
        crates.push(addLooseProp(world, scene, geometry, crateWood, position, { mass: 40, collider: "box" }));
      }
    }
  }
  return crates;
}
function createPark(world, scene, center, random) {
  addStaticMesh(scene, new BoxGeometry(BLOCK_SIZE - 2, 0.06, BLOCK_SIZE - 2), grass, center.clone().setY(0.04));
  const trunks = [];
  const trunkGeometry = new CylinderGeometry(0.25, 0.3, 4, 8);
  const crownGeometry = new SphereGeometry(2.2, 10, 8);
  for (let tree = 0; tree < 9; tree++) {
    const position = new Vector3(center.x + (random() - 0.5) * 28, 2, center.z + (random() - 0.5) * 28);
    const trunk = addStaticMesh(scene, trunkGeometry, bark, position);
    trunks.push(world.addBody(trunk, { type: "static", collider: "convex" }));
    const crown = new Mesh(crownGeometry, leaves);
    crown.position.set(0, 3.2, 0);
    crown.castShadow = true;
    trunk.add(crown);
  }
  return trunks;
}
function createLamps(world, scene, blockCenter) {
  const posts = [];
  const postGeometry = new BoxGeometry(0.2, 6, 0.2);
  const inset = BLOCK_SIZE / 2 - LAMP_INSET;
  for (const [east, north] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const position = new Vector3(blockCenter.x + east * inset, 3, blockCenter.z + north * inset);
    const post = addStaticMesh(scene, postGeometry, lampMetal, position);
    posts.push(world.addBody(post, { type: "static", collider: "box" }));
  }
  return posts;
}
function createSlalom(world, scene) {
  const geometry = new ConeGeometry(0.25, 0.7, 12).translate(0, 0.35, 0);
  const cones = [];
  for (let index = 0; index < 8; index++) {
    const position = new Vector3(index % 2 === 0 ? -1.5 : 1.5, 0, 15 + index * 8);
    cones.push(addLooseProp(world, scene, geometry, coneOrange, position, { mass: 4, collider: "cone" }));
  }
  return cones;
}
function createBarrels(world, scene, random) {
  const geometry = new CylinderGeometry(0.3, 0.3, 0.9, 14).translate(0, 0.45, 0);
  const crossings = [];
  for (let column = -BLOCKS_PER_SIDE + 1; column < BLOCKS_PER_SIDE; column++) {
    for (let row = -BLOCKS_PER_SIDE + 1; row < BLOCKS_PER_SIDE; row++) {
      if (column !== 0 || row !== 0) crossings.push(new Vector3(column * BLOCK_PITCH, 0, row * BLOCK_PITCH));
    }
  }
  const barrels = [];
  for (let group = 0; group < BARREL_GROUPS; group++) {
    const [crossing] = crossings.splice(Math.floor(random() * crossings.length), 1);
    const corner = crossing.add(new Vector3(3, 0, 3));
    for (const [east, north] of [[0, 0], [0.7, 0], [0.35, 0.6]]) {
      barrels.push(addLooseProp(world, scene, geometry, barrelBlue, corner.clone().add(new Vector3(east, 0, north)), { mass: 30, collider: "cylinder" }));
    }
  }
  return barrels;
}
function addStaticMesh(scene, geometry, material, position) {
  const mesh = new Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
function addLooseProp(world, scene, geometry, material, position, options) {
  return world.addBody(addStaticMesh(scene, geometry, material, position), options);
}
function windowTexture() {
  const width = 8;
  const height = 8;
  const pixels = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const isWindow = column >= 2 && column <= 5 && row >= 2 && row <= 6;
      const shade = isWindow ? new Color(2766144) : new Color(16777215);
      pixels.set([shade.r * 255, shade.g * 255, shade.b * 255, 255], (row * width + column) * 4);
    }
  }
  const texture = new DataTexture(pixels, width, height);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
function seededRandom(seed) {
  let state = seed;
  return () => {
    state = state + 1831565813 | 0;
    let mixed = Math.imul(state ^ state >>> 15, 1 | state);
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
  };
}
export {
  BLOCK_PITCH,
  BLOCK_SIZE,
  STREET_WIDTH,
  WALKWAY_LANES,
  createCity
};
