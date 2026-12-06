/* @eulerjs/core 0.3.0 | MIT | https://github.com/QusaiAlbonni/eulerjs | npm dist bundled unmodified via esbuild */

// pkg-core/package/dist/World.js
import { Quaternion as Quaternion16, Vector3 as Vector338 } from "three";

// pkg-core/package/dist/Body.js
import { DynamicDrawUsage, Matrix4 as Matrix47, Quaternion as Quaternion4, Vector3 as Vector311 } from "three";

// pkg-core/package/dist/errors.js
var EulerError = class extends Error {
  constructor(message) {
    super(message);
    this.name = new.target.name;
  }
};
var InvalidMeshError = class extends EulerError {
};
var InvalidMassError = class extends EulerError {
};

// pkg-core/package/dist/geometry.js
import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Quaternion, Vector3 } from "three";
var firstCorner = new Vector3();
var secondCorner = new Vector3();
var thirdCorner = new Vector3();
function forEachTriangle(geometry, visit) {
  const positions = geometry.getAttribute("position");
  if (positions === void 0) {
    throw new InvalidMeshError("Geometry has no position attribute");
  }
  const index = geometry.getIndex();
  const cornerCount = index === null ? positions.count : index.count;
  if (cornerCount % 3 !== 0) {
    throw new InvalidMeshError(`Geometry has ${cornerCount} corners, which is not a whole number of triangles`);
  }
  const vertexAt = (corner2) => index === null ? corner2 : index.getX(corner2);
  for (let corner2 = 0; corner2 < cornerCount; corner2 += 3) {
    firstCorner.fromBufferAttribute(positions, vertexAt(corner2));
    secondCorner.fromBufferAttribute(positions, vertexAt(corner2 + 1));
    thirdCorner.fromBufferAttribute(positions, vertexAt(corner2 + 2));
    visit(firstCorner, secondCorner, thirdCorner);
  }
}
function analyzeTopology(geometry, weldTolerance = 1e-5) {
  const vertexIds = /* @__PURE__ */ new Map();
  const weldedId = (point2) => {
    const key = `${Math.round(point2.x / weldTolerance)},${Math.round(point2.y / weldTolerance)},${Math.round(point2.z / weldTolerance)}`;
    let id = vertexIds.get(key);
    if (id === void 0) {
      id = vertexIds.size;
      vertexIds.set(key, id);
    }
    return id;
  };
  const edgeUseCounts = /* @__PURE__ */ new Map();
  const countEdge = (start2, end2) => {
    const key = start2 < end2 ? `${start2}:${end2}` : `${end2}:${start2}`;
    edgeUseCounts.set(key, (edgeUseCounts.get(key) ?? 0) + 1);
  };
  let triangleCount = 0;
  forEachTriangle(geometry, (first, second, third) => {
    const firstId = weldedId(first);
    const secondId = weldedId(second);
    const thirdId = weldedId(third);
    if (firstId === secondId || secondId === thirdId || thirdId === firstId)
      return;
    countEdge(firstId, secondId);
    countEdge(secondId, thirdId);
    countEdge(thirdId, firstId);
    triangleCount++;
  });
  let boundaryEdgeCount = 0;
  let nonManifoldEdgeCount = 0;
  for (const useCount of edgeUseCounts.values()) {
    if (useCount === 1)
      boundaryEdgeCount++;
    else if (useCount > 2)
      nonManifoldEdgeCount++;
  }
  return {
    triangleCount,
    boundaryEdgeCount,
    nonManifoldEdgeCount,
    isClosed: triangleCount > 0 && boundaryEdgeCount === 0 && nonManifoldEdgeCount === 0
  };
}
function geometryOfObject(object) {
  object.updateWorldMatrix(true, true);
  const position = new Vector3();
  const orientation = new Quaternion();
  object.matrixWorld.decompose(position, orientation, new Vector3());
  const toObjectFrame = new Matrix4().compose(position, orientation, new Vector3(1, 1, 1)).invert();
  const relativeMatrix = new Matrix4();
  const corners = [];
  object.traverse((descendant) => {
    if (!(descendant instanceof Mesh) || !(descendant.geometry instanceof BufferGeometry))
      return;
    relativeMatrix.multiplyMatrices(toObjectFrame, descendant.matrixWorld);
    forEachTriangle(descendant.geometry, (first, second, third) => {
      for (const corner2 of [first, second, third]) {
        corner2.applyMatrix4(relativeMatrix);
        corners.push(corner2.x, corner2.y, corner2.z);
      }
    });
  });
  if (corners.length === 0)
    return void 0;
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(corners, 3));
}

// pkg-core/package/dist/MassProperties.js
import { Matrix3, Matrix4 as Matrix42, Vector3 as Vector32 } from "three";
var MassProperties = class _MassProperties {
  mass;
  centerOfMass;
  inertia;
  constructor(mass, centerOfMass, inertia) {
    if (!Number.isFinite(mass) || mass <= 0) {
      throw new InvalidMassError(`Mass must be a positive finite number, got ${mass}`);
    }
    if (!centerOfMass.toArray().every(Number.isFinite)) {
      throw new InvalidMassError("Centre of mass is not finite");
    }
    assertValidInertia(inertia);
    this.mass = mass;
    this.centerOfMass = centerOfMass.clone();
    this.inertia = inertia.clone();
  }
  /** A solid box with the given edge lengths. */
  static box(size, mass, center2 = new Vector32()) {
    const factor = mass / 12;
    const inertia = diagonalMatrix(factor * (size.y ** 2 + size.z ** 2), factor * (size.x ** 2 + size.z ** 2), factor * (size.x ** 2 + size.y ** 2));
    return new _MassProperties(mass, center2, inertia);
  }
  /** A solid sphere. */
  static sphere(radius, mass, center2 = new Vector32()) {
    const moment = 0.4 * mass * radius ** 2;
    return new _MassProperties(mass, center2, diagonalMatrix(moment, moment, moment));
  }
  /**
   * A solid capsule along the y axis: a cylinder `length` long between the centres of the two
   * hemispheres that cap it, both of `radius`.
   */
  static capsule(radius, length, mass, center2 = new Vector32()) {
    const cylinderVolume = Math.PI * radius ** 2 * length;
    const capsVolume = 4 / 3 * Math.PI * radius ** 3;
    const cylinderMass = mass * cylinderVolume / (cylinderVolume + capsVolume);
    const capMass = (mass - cylinderMass) / 2;
    const alongAxis = 0.5 * cylinderMass * radius ** 2 + 2 * 0.4 * capMass * radius ** 2;
    const capCenterDistance = length / 2 + 3 * radius / 8;
    const capAcross = 83 / 320 * capMass * radius ** 2 + capMass * capCenterDistance ** 2;
    const across3 = cylinderMass * (3 * radius ** 2 + length ** 2) / 12 + 2 * capAcross;
    return new _MassProperties(mass, center2, diagonalMatrix(across3, alongAxis, across3));
  }
  /** A solid cylinder along the y axis, `height` long, centred on `center`. */
  static cylinder(radius, height, mass, center2 = new Vector32()) {
    const alongAxis = 0.5 * mass * radius ** 2;
    const across3 = mass * (3 * radius ** 2 + height ** 2) / 12;
    return new _MassProperties(mass, center2, diagonalMatrix(across3, alongAxis, across3));
  }
  /**
   * A solid cone along the y axis, `height` tall with its tip up, placed as three.js's
   * ConeGeometry is: centred halfway up, so its centre of mass is a quarter of the height below
   * `center`.
   */
  static cone(radius, height, mass, center2 = new Vector32()) {
    const alongAxis = 0.3 * mass * radius ** 2;
    const across3 = 3 / 20 * mass * radius ** 2 + 3 / 80 * mass * height ** 2;
    return new _MassProperties(mass, center2.clone().add(new Vector32(0, -height / 4, 0)), diagonalMatrix(across3, alongAxis, across3));
  }
  /** These mass properties turned by `rotation` and moved by `offset`, as for a collider placed in its body. */
  placed(offset5, rotation2) {
    const turn2 = new Matrix3().setFromMatrix4(new Matrix42().makeRotationFromQuaternion(rotation2));
    const inertia = turn2.clone().multiply(this.inertia).multiply(turn2.clone().transpose());
    return new _MassProperties(this.mass, this.centerOfMass.clone().applyQuaternion(rotation2).add(offset5), inertia);
  }
  /** A point mass. On its own it can't rotate a body, so combine it with something that has extent. */
  static point(mass, position) {
    return new _MassProperties(mass, position, new Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0));
  }
  /**
   * Exact mass properties of the solid enclosed by a closed triangle mesh, with uniform density.
   * The mesh must be closed and its faces must wind counter-clockwise when seen from outside, as
   * three.js geometry does; otherwise an InvalidMeshError explains what is wrong.
   */
  static fromMesh(geometry, specification, options = {}) {
    if (!options.allowOpenMesh) {
      const topology = analyzeTopology(geometry, options.weldTolerance);
      if (!topology.isClosed) {
        throw new InvalidMeshError(`Mesh is not closed (${topology.boundaryEdgeCount} boundary edges, ${topology.nonManifoldEdgeCount} non-manifold edges), so its volume and inertia are undefined. Close the holes, or fill it with voxels instead (shape: 'voxels' in world.addBody, or Voxels.fromGeometry).`);
      }
    }
    const integrals = integrateVolume(geometry);
    if (integrals.volume <= 0) {
      throw new InvalidMeshError(integrals.volume < 0 ? `Mesh encloses a negative volume (${integrals.volume}): its faces point inward. Reverse the triangle winding.` : "Mesh encloses no volume");
    }
    const density = massFrom(specification, integrals.volume) / integrals.volume;
    return integrals.toMassProperties(density);
  }
  /**
   * Mass properties of a set of equal cubes (e.g. the voxels of a hull), each with edge `cellSize`
   * centred on one of `cellCenters`, from a total mass or a density. Works for meshes that aren't closed.
   */
  static fromCells(cellCenters, cellSize, specification) {
    if (cellCenters.length === 0) {
      throw new InvalidMassError("Cannot compute mass properties of zero cells");
    }
    const mass = massFrom(specification, cellCenters.length * cellSize ** 3);
    const cellMass = mass / cellCenters.length;
    const centerOfMass = new Vector32();
    for (const center2 of cellCenters)
      centerOfMass.add(center2);
    centerOfMass.divideScalar(cellCenters.length);
    const ownMomentOfEachCell = cellMass * cellSize ** 2 / 6;
    const inertia = diagonalMatrix(0, 0, 0);
    const offset5 = new Vector32();
    for (const center2 of cellCenters) {
      offset5.subVectors(center2, centerOfMass);
      addPointMassInertia(inertia, cellMass, offset5);
    }
    addToDiagonal(inertia, ownMomentOfEachCell * cellCenters.length);
    return new _MassProperties(mass, centerOfMass, inertia);
  }
  /** The same shape with a different total mass; inertia scales in proportion. */
  withMass(mass) {
    const scaledInertia = this.inertia.clone().multiplyScalar(mass / this.mass);
    return new _MassProperties(mass, this.centerOfMass, scaledInertia);
  }
  /** Two rigidly joined parts as one body, e.g. a hull plus its ballast. */
  combine(other) {
    const totalMass = this.mass + other.mass;
    const centerOfMass = new Vector32().addScaledVector(this.centerOfMass, this.mass).addScaledVector(other.centerOfMass, other.mass).divideScalar(totalMass);
    const inertia = this.inertia.clone();
    addMatrix(inertia, other.inertia);
    const offset5 = new Vector32();
    addPointMassInertia(inertia, this.mass, offset5.subVectors(this.centerOfMass, centerOfMass));
    addPointMassInertia(inertia, other.mass, offset5.subVectors(other.centerOfMass, centerOfMass));
    return new _MassProperties(totalMass, centerOfMass, inertia);
  }
};
function massFrom(specification, volume) {
  if (typeof specification === "number")
    return specification;
  return "mass" in specification ? specification.mass : specification.density * volume;
}
var VolumeIntegrals = class {
  volume = 0;
  /** Integral of the position over the volume. */
  firstMoment = new Vector32();
  /** Integrals of x², y², z² over the volume. */
  squares = new Vector32();
  /** Integrals of xy, yz, zx over the volume. */
  productXY = 0;
  productYZ = 0;
  productZX = 0;
  toMassProperties(density) {
    const mass = density * this.volume;
    const centerOfMass = this.firstMoment.clone().divideScalar(this.volume);
    const { squares } = this;
    const inertia = new Matrix3().set(density * (squares.y + squares.z), -density * this.productXY, -density * this.productZX, -density * this.productXY, density * (squares.x + squares.z), -density * this.productYZ, -density * this.productZX, -density * this.productYZ, density * (squares.x + squares.y));
    addPointMassInertia(inertia, -mass, centerOfMass);
    return new MassProperties(mass, centerOfMass, inertia);
  }
};
function integrateVolume(geometry) {
  const integrals = new VolumeIntegrals();
  const crossProduct = new Vector32();
  forEachTriangle(geometry, (first, second, third) => {
    const tripleProduct = first.dot(crossProduct.crossVectors(second, third));
    integrals.volume += tripleProduct / 6;
    integrals.firstMoment.x += tripleProduct / 24 * (first.x + second.x + third.x);
    integrals.firstMoment.y += tripleProduct / 24 * (first.y + second.y + third.y);
    integrals.firstMoment.z += tripleProduct / 24 * (first.z + second.z + third.z);
    integrals.squares.x += tripleProduct / 60 * squareSum(first.x, second.x, third.x);
    integrals.squares.y += tripleProduct / 60 * squareSum(first.y, second.y, third.y);
    integrals.squares.z += tripleProduct / 60 * squareSum(first.z, second.z, third.z);
    integrals.productXY += tripleProduct / 120 * productSum(first.x, second.x, third.x, first.y, second.y, third.y);
    integrals.productYZ += tripleProduct / 120 * productSum(first.y, second.y, third.y, first.z, second.z, third.z);
    integrals.productZX += tripleProduct / 120 * productSum(first.z, second.z, third.z, first.x, second.x, third.x);
  });
  return integrals;
}
function squareSum(first, second, third) {
  return first * first + second * second + third * third + first * second + second * third + third * first;
}
function productSum(firstU, secondU, thirdU, firstV, secondV, thirdV) {
  return 2 * (firstU * firstV + secondU * secondV + thirdU * thirdV) + firstU * secondV + secondU * firstV + firstU * thirdV + thirdU * firstV + secondU * thirdV + thirdU * secondV;
}
function addPointMassInertia(inertia, mass, offset5) {
  const lengthSquared = offset5.lengthSq();
  const elements = inertia.elements;
  elements[0] += mass * (lengthSquared - offset5.x * offset5.x);
  elements[4] += mass * (lengthSquared - offset5.y * offset5.y);
  elements[8] += mass * (lengthSquared - offset5.z * offset5.z);
  const productXY = -mass * offset5.x * offset5.y;
  const productYZ = -mass * offset5.y * offset5.z;
  const productZX = -mass * offset5.z * offset5.x;
  elements[1] += productXY;
  elements[3] += productXY;
  elements[5] += productYZ;
  elements[7] += productYZ;
  elements[2] += productZX;
  elements[6] += productZX;
}
function diagonalMatrix(xx, yy, zz) {
  return new Matrix3().set(xx, 0, 0, 0, yy, 0, 0, 0, zz);
}
function addToDiagonal(matrix, amount) {
  matrix.elements[0] += amount;
  matrix.elements[4] += amount;
  matrix.elements[8] += amount;
}
function addMatrix(target, addend) {
  for (let element = 0; element < 9; element++) {
    target.elements[element] += addend.elements[element];
  }
}
function assertValidInertia(inertia) {
  const elements = inertia.elements;
  if (!elements.every(Number.isFinite)) {
    throw new InvalidMassError("Inertia tensor is not finite");
  }
  const scale = Math.max(...elements.map(Math.abs), Number.MIN_VALUE);
  const asymmetry = Math.max(Math.abs(elements[1] - elements[3]), Math.abs(elements[2] - elements[6]), Math.abs(elements[5] - elements[7]));
  if (asymmetry > 1e-9 * scale) {
    throw new InvalidMassError("Inertia tensor must be symmetric");
  }
  if (elements[0] < 0 || elements[4] < 0 || elements[8] < 0) {
    throw new InvalidMassError("Inertia tensor has a negative moment of inertia");
  }
}

// pkg-core/package/dist/Voxels.js
import { Box3, Vector3 as Vector33 } from "three";
var DEFAULT_CELLS_ALONG_LONGEST_SIDE = 16;
var LINE_OFFSET_FRACTION = 1234567e-12;
var PERPENDICULAR_AXES = [
  [1, 2],
  [2, 0],
  [0, 1]
];
var Voxels = class _Voxels {
  cellSize;
  /** Centres of the cells inside the solid. */
  cells;
  constructor(cellSize, cells) {
    this.cellSize = cellSize;
    this.cells = cells;
  }
  get cellVolume() {
    return this.cellSize ** 3;
  }
  get volume() {
    return this.cells.length * this.cellVolume;
  }
  /** Mass properties of the voxelized solid with uniform density, from its total mass or its density. */
  massProperties(specification) {
    return MassProperties.fromCells(this.cells, this.cellSize, specification);
  }
  /**
   * Fills a grid of cells over the geometry's bounding box and keeps those inside the surface.
   *
   * A cell is inside when lines through it along at least two of the three axes cross the
   * surface an odd number of times before reaching it. Voting across axes makes the result
   * robust to holes: an open deck fools the vertical lines but not the horizontal ones. Faces
   * count from both sides, so winding and material settings don't matter.
   */
  static fromGeometry(geometry, options = {}) {
    const triangles = collectTriangles(geometry);
    const bounds = boundsOfTriangles(triangles);
    const size = bounds.getSize(new Vector33());
    const cellSize = options.cellSize ?? Math.max(size.x, size.y, size.z) / DEFAULT_CELLS_ALONG_LONGEST_SIDE;
    if (!(cellSize > 0))
      throw new RangeError(`cellSize must be positive, got ${cellSize}`);
    const grid = new CellGrid(bounds, cellSize);
    const insideVotes = new Uint8Array(grid.cellCount);
    for (const axis4 of [0, 1, 2]) {
      castLinesAlongAxis(axis4, triangles, grid, insideVotes);
    }
    const cells = [];
    for (let cellIndex = 0; cellIndex < grid.cellCount; cellIndex++) {
      if (insideVotes[cellIndex] >= 2)
        cells.push(grid.cellCenter(cellIndex));
    }
    return new _Voxels(cellSize, cells);
  }
};
var CellGrid = class {
  cellSize;
  /** Number of cells along x, y and z. */
  counts;
  /** Corner of the grid with the smallest coordinates. */
  origin;
  cellCount;
  constructor(bounds, cellSize) {
    const size = bounds.getSize(new Vector33());
    const center2 = bounds.getCenter(new Vector33());
    this.cellSize = cellSize;
    this.counts = [size.x, size.y, size.z].map((extent) => Math.max(1, Math.ceil(extent / cellSize)));
    this.origin = [center2.x, center2.y, center2.z].map((middle2, axis4) => middle2 - this.counts[axis4] * cellSize / 2);
    this.cellCount = this.counts[0] * this.counts[1] * this.counts[2];
  }
  /** Coordinate along `axis` of the centre of cell number `step` on that axis. */
  coordinate(axis4, step) {
    return this.origin[axis4] + (step + 0.5) * this.cellSize;
  }
  index(steps) {
    return (steps[0] * this.counts[1] + steps[1]) * this.counts[2] + steps[2];
  }
  cellCenter(cellIndex) {
    const stepZ = cellIndex % this.counts[2];
    const stepY = Math.floor(cellIndex / this.counts[2]) % this.counts[1];
    const stepX = Math.floor(cellIndex / (this.counts[1] * this.counts[2]));
    return new Vector33(this.coordinate(0, stepX), this.coordinate(1, stepY), this.coordinate(2, stepZ));
  }
};
function collectTriangles(geometry) {
  const corners = [];
  forEachTriangle(geometry, (first, second, third) => {
    corners.push(first.x, first.y, first.z, second.x, second.y, second.z, third.x, third.y, third.z);
  });
  return Float64Array.from(corners);
}
function boundsOfTriangles(triangles) {
  const bounds = new Box3();
  const corner2 = new Vector33();
  for (let offset5 = 0; offset5 < triangles.length; offset5 += 3) {
    bounds.expandByPoint(corner2.set(triangles[offset5], triangles[offset5 + 1], triangles[offset5 + 2]));
  }
  return bounds;
}
function castLinesAlongAxis(axis4, triangles, grid, insideVotes) {
  const [firstAxis, secondAxis] = PERPENDICULAR_AXES[axis4];
  const firstCount = grid.counts[firstAxis];
  const secondCount = grid.counts[secondAxis];
  const lineOffset = LINE_OFFSET_FRACTION * grid.cellSize;
  const lineFirst = (step) => grid.coordinate(firstAxis, step) + lineOffset;
  const lineSecond = (step) => grid.coordinate(secondAxis, step) + lineOffset * 1.618;
  const trianglesByLine = binTrianglesByLine(triangles, grid, firstAxis, secondAxis, lineFirst, lineSecond);
  const crossings = [];
  const steps = [0, 0, 0];
  for (let firstStep = 0; firstStep < firstCount; firstStep++) {
    for (let secondStep = 0; secondStep < secondCount; secondStep++) {
      const candidates = trianglesByLine[firstStep * secondCount + secondStep];
      if (!candidates)
        continue;
      crossings.length = 0;
      for (const triangle of candidates) {
        const crossing = lineCrossing(triangles, triangle * 9, axis4, firstAxis, secondAxis, lineFirst(firstStep), lineSecond(secondStep));
        if (crossing !== null)
          crossings.push(crossing);
      }
      if (crossings.length === 0)
        continue;
      crossings.sort((first, second) => first - second);
      steps[firstAxis] = firstStep;
      steps[secondAxis] = secondStep;
      let crossingsBefore = 0;
      for (let step = 0; step < grid.counts[axis4]; step++) {
        const center2 = grid.coordinate(axis4, step);
        while (crossingsBefore < crossings.length && crossings[crossingsBefore] < center2)
          crossingsBefore++;
        if (crossingsBefore % 2 === 1) {
          steps[axis4] = step;
          insideVotes[grid.index(steps)]++;
        }
      }
    }
  }
}
function binTrianglesByLine(triangles, grid, firstAxis, secondAxis, lineFirst, lineSecond) {
  const firstCount = grid.counts[firstAxis];
  const secondCount = grid.counts[secondAxis];
  const bins = new Array(firstCount * secondCount);
  const stepRange = (minimum, maximum, axis4, count, line) => {
    let first = Math.max(0, Math.floor((minimum - grid.origin[axis4]) / grid.cellSize - 0.5));
    let last = Math.min(count - 1, Math.ceil((maximum - grid.origin[axis4]) / grid.cellSize - 0.5));
    while (first <= last && line(first) < minimum)
      first++;
    while (last >= first && line(last) > maximum)
      last--;
    return [first, last];
  };
  const triangleCount = triangles.length / 9;
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const base = triangle * 9;
    const firstValues = [triangles[base + firstAxis], triangles[base + 3 + firstAxis], triangles[base + 6 + firstAxis]];
    const secondValues = [triangles[base + secondAxis], triangles[base + 3 + secondAxis], triangles[base + 6 + secondAxis]];
    const [firstStart, firstEnd] = stepRange(Math.min(...firstValues), Math.max(...firstValues), firstAxis, firstCount, lineFirst);
    const [secondStart, secondEnd] = stepRange(Math.min(...secondValues), Math.max(...secondValues), secondAxis, secondCount, lineSecond);
    for (let firstStep = firstStart; firstStep <= firstEnd; firstStep++) {
      for (let secondStep = secondStart; secondStep <= secondEnd; secondStep++) {
        const binIndex = firstStep * secondCount + secondStep;
        (bins[binIndex] ??= []).push(triangle);
      }
    }
  }
  return bins;
}
function lineCrossing(triangles, base, axis4, firstAxis, secondAxis, lineFirst, lineSecond) {
  const cornerFirst = (corner2) => triangles[base + corner2 * 3 + firstAxis] - lineFirst;
  const cornerSecond = (corner2) => triangles[base + corner2 * 3 + secondAxis] - lineSecond;
  const weightOfCorner0 = cornerFirst(1) * cornerSecond(2) - cornerSecond(1) * cornerFirst(2);
  const weightOfCorner1 = cornerFirst(2) * cornerSecond(0) - cornerSecond(2) * cornerFirst(0);
  const weightOfCorner2 = cornerFirst(0) * cornerSecond(1) - cornerSecond(0) * cornerFirst(1);
  const allPositive = weightOfCorner0 > 0 && weightOfCorner1 > 0 && weightOfCorner2 > 0;
  const allNegative = weightOfCorner0 < 0 && weightOfCorner1 < 0 && weightOfCorner2 < 0;
  if (!allPositive && !allNegative)
    return null;
  const totalWeight = weightOfCorner0 + weightOfCorner1 + weightOfCorner2;
  return (weightOfCorner0 * triangles[base + axis4] + weightOfCorner1 * triangles[base + 3 + axis4] + weightOfCorner2 * triangles[base + 6 + axis4]) / totalWeight;
}

// pkg-core/package/dist/colliders/fitCollider.js
import { Vector3 as Vector39 } from "three";

// pkg-core/package/dist/colliders/BoxCollider.js
import { Matrix3 as Matrix32, Matrix4 as Matrix44 } from "three";

// pkg-core/package/dist/colliders/Collider.js
import { Matrix4 as Matrix43, Quaternion as Quaternion2, Vector3 as Vector34 } from "three";
var rotationMatrixScratch = new Matrix43();
var ROUND_ROLLING_RESISTANCE = 0.02;
var Collider = class {
  offset;
  rotation;
  friction;
  restitution;
  rollingResistance;
  collisionGroups;
  collidesWith;
  sensor;
  /** @param defaultRollingResistance What `rollingResistance` is when the options leave it out: `ROUND_ROLLING_RESISTANCE` for the shapes that roll. */
  constructor(options = {}, defaultRollingResistance = 0) {
    this.offset = (options.offset ?? new Vector34()).clone();
    this.rotation = (options.rotation ?? new Quaternion2()).clone().normalize();
    this.friction = options.friction ?? 0.5;
    this.restitution = options.restitution ?? 0;
    this.rollingResistance = options.rollingResistance ?? defaultRollingResistance;
    this.collisionGroups = options.collisionGroups ?? 1;
    this.collidesWith = options.collidesWith ?? 4294967295;
    this.sensor = options.sensor ?? false;
  }
  /** @internal Writes where this collider is in the world, given its body's pose. */
  poseIn(body, target) {
    target.owner = body;
    body.pointToWorld(this.offset, target.position);
    target.quaternion.multiplyQuaternions(body.quaternion, this.rotation);
    target.rotation.setFromMatrix4(rotationMatrixScratch.makeRotationFromQuaternion(target.quaternion));
  }
  canCollideWith(other) {
    return (this.collisionGroups & other.collidesWith) !== 0 && (other.collisionGroups & this.collidesWith) !== 0;
  }
};

// pkg-core/package/dist/colliders/BoxCollider.js
var rotationScratch = new Matrix32();
var transposeScratch = new Matrix32();
var BoxCollider = class extends Collider {
  shape = "box";
  /** Half the edge lengths. */
  halfExtents;
  constructor(options) {
    super(options);
    if (!(options.size.x > 0 && options.size.y > 0 && options.size.z > 0)) {
      throw new RangeError(`every edge of a box must be positive, got ${options.size.toArray()}`);
    }
    this.halfExtents = options.size.clone().multiplyScalar(0.5);
  }
  get boundingRadius() {
    return this.halfExtents.length();
  }
  bounds(pose, target) {
    const elements = pose.rotation.elements;
    const { x: halfX, y: halfY, z: halfZ } = this.halfExtents;
    const reachX = Math.abs(elements[0]) * halfX + Math.abs(elements[3]) * halfY + Math.abs(elements[6]) * halfZ;
    const reachY = Math.abs(elements[1]) * halfX + Math.abs(elements[4]) * halfY + Math.abs(elements[7]) * halfZ;
    const reachZ = Math.abs(elements[2]) * halfX + Math.abs(elements[5]) * halfY + Math.abs(elements[8]) * halfZ;
    target.min.set(pose.position.x - reachX, pose.position.y - reachY, pose.position.z - reachZ);
    target.max.set(pose.position.x + reachX, pose.position.y + reachY, pose.position.z + reachZ);
    return target;
  }
  massProperties(specification) {
    const size = this.halfExtents.clone().multiplyScalar(2);
    const volume = size.x * size.y * size.z;
    const mass = "mass" in specification ? specification.mass : specification.density * volume;
    const unturned2 = MassProperties.box(size, mass, this.offset);
    rotationScratch.setFromMatrix4(new Matrix44().makeRotationFromQuaternion(this.rotation));
    transposeScratch.copy(rotationScratch).transpose();
    const inertia = rotationScratch.clone().multiply(unturned2.inertia).multiply(transposeScratch);
    return new MassProperties(mass, this.offset, inertia);
  }
};

// pkg-core/package/dist/colliders/CapsuleCollider.js
import { Matrix3 as Matrix33, Matrix4 as Matrix45, Vector3 as Vector35 } from "three";
var rotationScratch2 = new Matrix33();
var transposeScratch2 = new Matrix33();
var axisScratch = new Vector35();
var startScratch = new Vector35();
var endScratch = new Vector35();
var CapsuleCollider = class extends Collider {
  shape = "capsule";
  radius;
  length;
  constructor(options) {
    super(options, ROUND_ROLLING_RESISTANCE);
    if (!(options.radius > 0))
      throw new RangeError(`radius must be positive, got ${options.radius}`);
    if (!(options.length >= 0))
      throw new RangeError(`length must not be negative, got ${options.length}`);
    this.radius = options.radius;
    this.length = options.length;
  }
  get boundingRadius() {
    return this.length / 2 + this.radius;
  }
  /** Writes the centres of the two rounded ends in world space, for the collider at `pose`. */
  endsAt(pose, start2, end2) {
    const elements = pose.rotation.elements;
    const halfLength = this.length / 2;
    axisScratch.set(elements[3] * halfLength, elements[4] * halfLength, elements[5] * halfLength);
    start2.copy(pose.position).sub(axisScratch);
    end2.copy(pose.position).add(axisScratch);
  }
  bounds(pose, target) {
    this.endsAt(pose, startScratch, endScratch);
    target.min.copy(startScratch).min(endScratch).subScalar(this.radius);
    target.max.copy(startScratch).max(endScratch).addScalar(this.radius);
    return target;
  }
  massProperties(specification) {
    const volume = Math.PI * this.radius ** 2 * this.length + 4 / 3 * Math.PI * this.radius ** 3;
    const mass = "mass" in specification ? specification.mass : specification.density * volume;
    const unturned2 = MassProperties.capsule(this.radius, this.length, mass, this.offset);
    rotationScratch2.setFromMatrix4(new Matrix45().makeRotationFromQuaternion(this.rotation));
    transposeScratch2.copy(rotationScratch2).transpose();
    const inertia = rotationScratch2.clone().multiply(unturned2.inertia).multiply(transposeScratch2);
    return new MassProperties(mass, this.offset, inertia);
  }
};

// pkg-core/package/dist/colliders/ConeCollider.js
import { Vector3 as Vector38 } from "three";

// pkg-core/package/dist/colliders/ConvexCollider.js
import { BufferGeometry as BufferGeometry2, Float32BufferAttribute as Float32BufferAttribute2, Matrix4 as Matrix46, Vector3 as Vector36 } from "three";
import { ConvexHull } from "three/addons/math/ConvexHull.js";
var COPLANAR_TOLERANCE = 1e-6;
var ConvexCollider = class _ConvexCollider extends Collider {
  shape = "convex";
  vertices;
  faces;
  /** Each edge once, as a pair of vertex indices. */
  edges;
  /** The two faces either side of each edge, by index into `faces`. */
  edgeFaces;
  /** The edges' directions with parallel ones counted once: the edge axes collision tests need. */
  edgeDirections;
  radius;
  constructor(options) {
    super(options);
    const hull = buildHull(options.points);
    this.vertices = hull.vertices;
    this.faces = hull.faces;
    this.edges = hull.edges;
    this.edgeFaces = hull.edgeFaces;
    this.edgeDirections = hull.edgeDirections;
    this.radius = Math.max(...this.vertices.map((vertex) => vertex.length()));
  }
  /** The hull of a geometry's vertices, in the geometry's frame. */
  static fromGeometry(geometry, options = {}) {
    const points = [];
    forEachTriangle(geometry, (first, second, third) => points.push(first.clone(), second.clone(), third.clone()));
    return new _ConvexCollider({ ...options, points });
  }
  get boundingRadius() {
    return this.radius;
  }
  bounds(pose, target) {
    target.makeEmpty();
    for (const vertex of this.vertices)
      target.expandByPoint(cornerScratch.copy(vertex).applyMatrix3(pose.rotation).add(pose.position));
    return target;
  }
  /** Exact mass properties of the solid hull, in the body frame. */
  massProperties(specification) {
    const geometry = this.toGeometry().applyMatrix4(new Matrix46().compose(this.offset, this.rotation, new Vector36(1, 1, 1)));
    return MassProperties.fromMesh(geometry, specification);
  }
  /** The hull as triangles in the collider's frame, e.g. to draw it. */
  toGeometry() {
    const corners = [];
    for (const face of this.faces) {
      const [first, ...rest] = face.vertexIndices;
      for (let index = 0; index + 1 < rest.length; index++) {
        for (const vertexIndex of [first, rest[index], rest[index + 1]])
          corners.push(...this.vertices[vertexIndex].toArray());
      }
    }
    return new BufferGeometry2().setAttribute("position", new Float32BufferAttribute2(corners, 3));
  }
};
var cornerScratch = new Vector36();
function buildHull(points) {
  const hull = new ConvexHull().setFromPoints(points.map((point2) => point2.clone()));
  if (hull.faces.length < 4)
    throw new InvalidMeshError("A convex collider needs points that span a volume, not a line or a plane");
  const vertexIndex = /* @__PURE__ */ new Map();
  const vertices = [];
  const indexOf = (point2) => {
    let index = vertexIndex.get(point2);
    if (index === void 0) {
      index = vertices.length;
      vertexIndex.set(point2, index);
      vertices.push(point2.clone());
    }
    return index;
  };
  const extent = Math.max(...points.map((point2) => point2.length()), 1e-9);
  const groups = [];
  for (const triangle of hull.faces) {
    const corners = [0, 1, 2].map((corner2) => indexOf(triangle.getEdge(corner2).head().point));
    const directedEdges = [0, 1, 2].map((corner2) => [indexOf(triangle.getEdge(corner2).tail().point), corners[corner2]]);
    const group = groups.find((candidate2) => 1 - candidate2.normal.dot(triangle.normal) < COPLANAR_TOLERANCE && Math.abs(candidate2.offset - triangle.constant) < COPLANAR_TOLERANCE * extent);
    if (group)
      group.directedEdges.push(...directedEdges);
    else
      groups.push({ normal: triangle.normal.clone(), offset: triangle.constant, directedEdges });
  }
  const faces = groups.map(({ normal, directedEdges }) => {
    const inGroup = new Set(directedEdges.map(([tail, head]) => `${tail}>${head}`));
    const nextVertex = /* @__PURE__ */ new Map();
    for (const [tail, head] of directedEdges) {
      if (!inGroup.has(`${head}>${tail}`))
        nextVertex.set(tail, head);
    }
    const start2 = nextVertex.keys().next().value;
    const vertexIndices = [start2];
    for (let current = nextVertex.get(start2); current !== start2; current = nextVertex.get(current))
      vertexIndices.push(current);
    return { normal, offset: normal.dot(vertices[start2]), vertexIndices };
  });
  const firstFace = faces[0];
  const thickness = Math.max(...vertices.map((vertex) => Math.abs(firstFace.normal.dot(vertex) - firstFace.offset)));
  if (thickness < COPLANAR_TOLERANCE * extent)
    throw new InvalidMeshError("A convex collider needs points that span a volume, not a line or a plane");
  const edgeByKey = /* @__PURE__ */ new Map();
  const edges = [];
  const edgeFaces = [];
  const edgeDirections = [];
  faces.forEach((face, faceIndex) => {
    face.vertexIndices.forEach((tail, position) => {
      const head = face.vertexIndices[(position + 1) % face.vertexIndices.length];
      const key = tail < head ? `${tail}:${head}` : `${head}:${tail}`;
      const existing = edgeByKey.get(key);
      if (existing !== void 0) {
        edgeFaces[existing][1] = faceIndex;
        return;
      }
      edgeByKey.set(key, edges.length);
      edges.push([tail, head]);
      edgeFaces.push([faceIndex, faceIndex]);
      const direction2 = new Vector36().subVectors(vertices[head], vertices[tail]).normalize();
      if (!edgeDirections.some((existing2) => Math.abs(existing2.dot(direction2)) > 1 - COPLANAR_TOLERANCE))
        edgeDirections.push(direction2);
    });
  });
  return { vertices, faces, edges, edgeFaces, edgeDirections };
}

// pkg-core/package/dist/colliders/CylinderCollider.js
import { Vector3 as Vector37 } from "three";
var ROUND_HULL_SIDES = 16;
var axisScratch2 = new Vector37();
var CylinderCollider = class extends Collider {
  shape = "cylinder";
  radius;
  height;
  standIn;
  constructor(options) {
    super(options, ROUND_ROLLING_RESISTANCE);
    if (!(options.radius > 0))
      throw new RangeError(`radius must be positive, got ${options.radius}`);
    if (!(options.height > 0))
      throw new RangeError(`height must be positive, got ${options.height}`);
    this.radius = options.radius;
    this.height = options.height;
  }
  get boundingRadius() {
    return Math.sqrt(this.radius ** 2 + (this.height / 2) ** 2);
  }
  /** @internal The prism it collides as against shapes it has no exact test for, in the collider's frame. */
  get hull() {
    this.standIn ??= new ConvexCollider({ points: roundPrismPoints(this.radius, this.height / 2, this.radius, -this.height / 2) });
    return this.standIn;
  }
  bounds(pose, target) {
    axisAt(pose, axisScratch2);
    for (const component of ["x", "y", "z"]) {
      const along = axisScratch2[component];
      const reach = this.height / 2 * Math.abs(along) + this.radius * Math.sqrt(Math.max(0, 1 - along * along));
      target.min[component] = pose.position[component] - reach;
      target.max[component] = pose.position[component] + reach;
    }
    return target;
  }
  massProperties(specification) {
    const volume = Math.PI * this.radius ** 2 * this.height;
    const mass = "mass" in specification ? specification.mass : specification.density * volume;
    return MassProperties.cylinder(this.radius, this.height, mass).placed(this.offset, this.rotation);
  }
};
function axisAt(pose, target) {
  const elements = pose.rotation.elements;
  return target.set(elements[3], elements[4], elements[5]);
}
function roundPrismPoints(topRadius, top, bottomRadius, bottom) {
  const points = [];
  for (const [radius, height] of [
    [topRadius, top],
    [bottomRadius, bottom]
  ]) {
    if (radius === 0) {
      points.push(new Vector37(0, height, 0));
      continue;
    }
    const cornerRadius = radius / Math.cos(Math.PI / ROUND_HULL_SIDES);
    for (let side = 0; side < ROUND_HULL_SIDES; side++) {
      const angle = 2 * Math.PI * side / ROUND_HULL_SIDES;
      points.push(new Vector37(cornerRadius * Math.cos(angle), height, cornerRadius * Math.sin(angle)));
    }
  }
  return points;
}

// pkg-core/package/dist/colliders/ConeCollider.js
var axisScratch3 = new Vector38();
var ConeCollider = class extends Collider {
  shape = "cone";
  radius;
  height;
  standIn;
  constructor(options) {
    super(options, ROUND_ROLLING_RESISTANCE);
    if (!(options.radius > 0))
      throw new RangeError(`radius must be positive, got ${options.radius}`);
    if (!(options.height > 0))
      throw new RangeError(`height must be positive, got ${options.height}`);
    this.radius = options.radius;
    this.height = options.height;
  }
  get boundingRadius() {
    return Math.sqrt(this.radius ** 2 + (this.height / 2) ** 2);
  }
  /** @internal The pyramid it collides as against shapes it has no exact test for, in the collider's frame. */
  get hull() {
    this.standIn ??= new ConvexCollider({ points: roundPrismPoints(0, this.height / 2, this.radius, -this.height / 2) });
    return this.standIn;
  }
  bounds(pose, target) {
    axisAt(pose, axisScratch3);
    for (const component of ["x", "y", "z"]) {
      const along = axisScratch3[component];
      const tip = pose.position[component] + this.height / 2 * along;
      const baseCenter = pose.position[component] - this.height / 2 * along;
      const baseReach = this.radius * Math.sqrt(Math.max(0, 1 - along * along));
      target.min[component] = Math.min(tip, baseCenter - baseReach);
      target.max[component] = Math.max(tip, baseCenter + baseReach);
    }
    return target;
  }
  massProperties(specification) {
    const volume = Math.PI * this.radius ** 2 * this.height / 3;
    const mass = "mass" in specification ? specification.mass : specification.density * volume;
    return MassProperties.cone(this.radius, this.height, mass).placed(this.offset, this.rotation);
  }
};

// pkg-core/package/dist/colliders/SphereCollider.js
var SphereCollider = class extends Collider {
  shape = "sphere";
  radius;
  constructor(options) {
    super(options, ROUND_ROLLING_RESISTANCE);
    if (!(options.radius > 0))
      throw new RangeError(`radius must be positive, got ${options.radius}`);
    this.radius = options.radius;
  }
  get boundingRadius() {
    return this.radius;
  }
  bounds(pose, target) {
    target.min.copy(pose.position).subScalar(this.radius);
    target.max.copy(pose.position).addScalar(this.radius);
    return target;
  }
  massProperties(specification) {
    const volume = 4 / 3 * Math.PI * this.radius ** 3;
    const mass = "mass" in specification ? specification.mass : specification.density * volume;
    return MassProperties.sphere(this.radius, mass, this.offset);
  }
};

// pkg-core/package/dist/colliders/fitCollider.js
function fitCollider(shape, geometry, options = {}) {
  if (shape === "convex")
    return ConvexCollider.fromGeometry(geometry, options);
  if (shape === "sphere") {
    geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere;
    return new SphereCollider({ ...options, radius: sphere.radius, offset: sphere.center.clone() });
  }
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  const size = bounds.getSize(new Vector39());
  const offset5 = bounds.getCenter(new Vector39());
  const radius = Math.max(size.x, size.z) / 2;
  switch (shape) {
    case "box":
      return new BoxCollider({ ...options, size, offset: offset5 });
    case "cylinder":
      return new CylinderCollider({ ...options, radius, height: size.y, offset: offset5 });
    case "cone":
      return new ConeCollider({ ...options, radius, height: size.y, offset: offset5 });
    case "capsule":
      return new CapsuleCollider({ ...options, radius, length: Math.max(0, size.y - 2 * radius), offset: offset5 });
  }
}

// pkg-core/package/dist/RigidBodyState.js
import { Matrix3 as Matrix34, Quaternion as Quaternion3, Vector3 as Vector310 } from "three";
var zeroMatrix = new Matrix34().set(0, 0, 0, 0, 0, 0, 0, 0, 0);
var leverArm = new Vector310();
var inverseQuaternion = new Quaternion3();
var RigidBodyState = class {
  type;
  position = new Vector310();
  quaternion = new Quaternion3();
  velocity = new Vector310();
  angularVelocity = new Vector310();
  /** Centre of mass in world space, kept in sync with the pose by the world. */
  worldCenterOfMass = new Vector310();
  /**
   * Inverse inertia tensor in world space, kept in sync with the pose by the world: how fast an
   * angular impulse turns the body, for working out how hard it is to push at a point. Read it;
   * don't change it.
   */
  worldInverseInertia = new Matrix34();
  /**
   * @internal Whether the inertia is the same about every axis, as a sphere's is. Such a body has
   * no gyroscopic effect: spinning freely, its angular velocity never changes.
   */
  hasEvenInertia = false;
  currentMassProperties;
  currentInverseMass = 0;
  localInverseInertia = new Matrix34();
  constructor(type) {
    this.type = type;
  }
  get isDynamic() {
    return this.type === "dynamic";
  }
  get massProperties() {
    return this.currentMassProperties;
  }
  /** Total mass in kg, or Infinity for bodies that forces can't move. */
  get mass() {
    return this.isDynamic && this.currentMassProperties ? this.currentMassProperties.mass : Infinity;
  }
  /** 1 / mass, or 0 for bodies that forces can't move. */
  get inverseMass() {
    return this.currentInverseMass;
  }
  /** @internal The inverse inertia tensor in the body frame, about the centre of mass; zero for bodies forces can't move. */
  get localInverseInertiaTensor() {
    return this.localInverseInertia;
  }
  /** Velocity of the material point of the body currently at `worldPoint`. */
  pointVelocity(worldPoint3, target = new Vector310()) {
    leverArm.subVectors(worldPoint3, this.worldCenterOfMass);
    return target.crossVectors(this.angularVelocity, leverArm).add(this.velocity);
  }
  /** Where a point given in the body frame is in world space, written into `target`. */
  pointToWorld(localPoint2, target = new Vector310()) {
    return target.copy(localPoint2).applyQuaternion(this.quaternion).add(this.position);
  }
  /** Transforms `vector` from the body frame to world space in place, like Object3D.localToWorld. */
  localToWorld(vector) {
    return vector.applyQuaternion(this.quaternion).add(this.position);
  }
  /** Transforms `vector` from world space to the body frame in place, like Object3D.worldToLocal. */
  worldToLocal(vector) {
    return vector.sub(this.position).applyQuaternion(inverseQuaternion.copy(this.quaternion).invert());
  }
  /** Rotates a direction from the body frame to world space in place. */
  directionToWorld(vector) {
    return vector.applyQuaternion(this.quaternion);
  }
  /** @internal Recomputes the world centre of mass and world inverse inertia from the pose as it is. */
  refreshDerivedState() {
    this.refreshCenterOfMass();
    turnTensor(this.quaternion, this.localInverseInertia, this.worldInverseInertia);
  }
  /** @internal Recomputes only the world centre of mass. */
  refreshCenterOfMass() {
    const localCenterOfMass = this.currentMassProperties?.centerOfMass;
    if (localCenterOfMass) {
      this.pointToWorld(localCenterOfMass, this.worldCenterOfMass);
    } else {
      this.worldCenterOfMass.copy(this.position);
    }
  }
  /** Sets the mass properties after checking a dynamic body can be moved by them. Doesn't refresh the derived state. */
  assignMassProperties(massProperties) {
    const inverseInertia = massProperties.inertia.clone().invert();
    if (this.isDynamic && !inverseInertia.elements.every(Number.isFinite)) {
      throw new InvalidMassError("Inertia tensor of a dynamic body must be invertible");
    }
    if (this.isDynamic && inverseInertia.determinant() <= 0) {
      throw new InvalidMassError("Inertia tensor of a dynamic body must be positive definite (is it only point masses?)");
    }
    this.currentMassProperties = massProperties;
    this.hasEvenInertia = isEven(massProperties.inertia);
    this.currentInverseMass = this.isDynamic ? 1 / massProperties.mass : 0;
    this.localInverseInertia.copy(this.isDynamic ? inverseInertia : zeroMatrix);
  }
};
function turnTensor(quaternion, tensor, target) {
  const twiceX = quaternion.x + quaternion.x;
  const twiceY = quaternion.y + quaternion.y;
  const twiceZ = quaternion.z + quaternion.z;
  const xx = quaternion.x * twiceX;
  const xy = quaternion.x * twiceY;
  const xz = quaternion.x * twiceZ;
  const yy = quaternion.y * twiceY;
  const yz = quaternion.y * twiceZ;
  const zz = quaternion.z * twiceZ;
  const wx = quaternion.w * twiceX;
  const wy = quaternion.w * twiceY;
  const wz = quaternion.w * twiceZ;
  const r00 = 1 - (yy + zz);
  const r01 = xy - wz;
  const r02 = xz + wy;
  const r10 = xy + wz;
  const r11 = 1 - (xx + zz);
  const r12 = yz - wx;
  const r20 = xz - wy;
  const r21 = yz + wx;
  const r22 = 1 - (xx + yy);
  const elements = tensor.elements;
  const t00 = elements[0];
  const t01 = elements[3];
  const t02 = elements[6];
  const t11 = elements[4];
  const t12 = elements[7];
  const t22 = elements[8];
  const m00 = r00 * t00 + r01 * t01 + r02 * t02;
  const m01 = r00 * t01 + r01 * t11 + r02 * t12;
  const m02 = r00 * t02 + r01 * t12 + r02 * t22;
  const m10 = r10 * t00 + r11 * t01 + r12 * t02;
  const m11 = r10 * t01 + r11 * t11 + r12 * t12;
  const m12 = r10 * t02 + r11 * t12 + r12 * t22;
  const m20 = r20 * t00 + r21 * t01 + r22 * t02;
  const m21 = r20 * t01 + r21 * t11 + r22 * t12;
  const m22 = r20 * t02 + r21 * t12 + r22 * t22;
  const w00 = m00 * r00 + m01 * r01 + m02 * r02;
  const w01 = m00 * r10 + m01 * r11 + m02 * r12;
  const w02 = m00 * r20 + m01 * r21 + m02 * r22;
  const w11 = m10 * r10 + m11 * r11 + m12 * r12;
  const w12 = m10 * r20 + m11 * r21 + m12 * r22;
  const w22 = m20 * r20 + m21 * r21 + m22 * r22;
  target.set(w00, w01, w02, w01, w11, w12, w02, w12, w22);
}
function isEven(tensor) {
  const elements = tensor.elements;
  const scale = Math.max(Math.abs(elements[0]), Math.abs(elements[4]), Math.abs(elements[8]));
  const tolerance = 1e-12 * scale;
  const offDiagonal = [1, 2, 3, 5, 6, 7].every((index) => Math.abs(elements[index]) <= tolerance);
  return offDiagonal && Math.abs(elements[0] - elements[4]) <= tolerance && Math.abs(elements[0] - elements[8]) <= tolerance;
}

// pkg-core/package/dist/Body.js
var DEFAULT_DENSITY = 1e3;
var leverArm2 = new Vector311();
var worldPoint = new Vector311();
var torqueFromForce = new Vector311();
var unitScale = new Vector311(1, 1, 1);
var interpolatedPosition = new Vector311();
var interpolatedQuaternion = new Quaternion4();
var objectWorldMatrix = new Matrix47();
var parentInverseMatrix = new Matrix47();
var ignoredScale = new Vector311();
var identity = new Matrix47();
var instancePose = new Matrix47();
var instancePosition = new Vector311();
var instanceQuaternion = new Quaternion4();
function instanceWorldMatrix({ mesh, index }, target) {
  mesh.updateWorldMatrix(true, false);
  mesh.getMatrixAt(index, target);
  return target.premultiply(mesh.matrixWorld);
}
var Body = class _Body extends RigidBodyState {
  linearDamping;
  angularDamping;
  gravityScale;
  /** Whether the body may fall asleep once it has been still for a while. */
  canSleep;
  object;
  /** The instance of an InstancedMesh that follows the body, if it is drawn as one. */
  instance;
  /** The body's volume as cells, if it was made with them; buoyancy uses it. */
  voxels;
  /** The shapes the body collides with. Change them with `addCollider` and `removeCollider`. */
  colliders;
  /** @internal Force gathered for the current step, in world space; handed to the backend before it steps. */
  force = new Vector311();
  /** @internal Torque about the centre of mass gathered for the current step, in world space. */
  torque = new Vector311();
  /** Pose at the start of the last step, used to interpolate rendering between steps. */
  previousPosition = new Vector311();
  previousQuaternion = new Quaternion4();
  colliderList;
  attachedBehaviors = [];
  owningWorld;
  asleep = false;
  pendingSleepRequest;
  /** Whether the matrix and world inverse inertia are older than the pose the last step ended with. */
  orientationStateStale = false;
  /** The scale the instance is drawn with: the body has none, but the instance keeps its own. */
  instanceScale = new Vector311(1, 1, 1);
  /** Whether the instance has been written since the body fell asleep, so needn't be again. */
  instanceWrittenAsleep = false;
  constructor(options = {}) {
    super(options.type ?? "dynamic");
    this.linearDamping = options.linearDamping ?? 0;
    this.angularDamping = options.angularDamping ?? 0;
    this.gravityScale = options.gravityScale ?? 1;
    this.canSleep = options.canSleep ?? true;
    this.object = options.object;
    this.instance = options.instance;
    this.voxels = options.voxels;
    this.colliderList = [...options.colliders ?? []];
    this.colliders = this.colliderList;
    if (options.massProperties !== void 0) {
      const massProperties = options.mass === void 0 ? options.massProperties : options.massProperties.withMass(options.mass);
      this.assignMassProperties(massProperties);
    } else if (this.type === "dynamic") {
      const specification = options.mass === void 0 ? { density: options.density ?? DEFAULT_DENSITY } : { mass: options.mass };
      const fromColliders = massPropertiesOfColliders(this.colliderList, specification);
      if (!fromColliders) {
        throw new InvalidMassError("A dynamic body needs massProperties, or solid colliders to work them out from, e.g. MassProperties.fromMesh(geometry, { mass })");
      }
      this.assignMassProperties(fromColliders);
    }
    this.readInitialPose(options);
    if (options.velocity)
      this.velocity.copy(options.velocity);
    if (options.angularVelocity)
      this.angularVelocity.copy(options.angularVelocity);
    this.quaternion.normalize();
    this.previousPosition.copy(this.position);
    this.previousQuaternion.copy(this.quaternion);
    this.refreshDerivedState();
  }
  /**
   * A body for a three.js object, with mass properties computed from its meshes and its starting
   * pose read from it. `world.addBody(object, options)` does this for you.
   */
  static fromObject(object, options = {}) {
    const { mass, density, shape, cellSize, collider, ...bodyOptions } = options;
    const geometry = geometryOfObject(object);
    const colliders = collidersFor(collider, geometry);
    if ((bodyOptions.type ?? "dynamic") !== "dynamic")
      return new _Body({ ...bodyOptions, object, colliders });
    const specification = mass === void 0 ? { density: density ?? DEFAULT_DENSITY } : { mass };
    if (!geometry) {
      const fromColliders = massPropertiesOfColliders(colliders, specification);
      if (!fromColliders) {
        throw new InvalidMassError("The object has no meshes or solid colliders to compute mass properties from");
      }
      return new _Body({ ...bodyOptions, object, colliders, massProperties: fromColliders });
    }
    if (shape === "voxels") {
      const voxels = Voxels.fromGeometry(geometry, { cellSize });
      return new _Body({ ...bodyOptions, object, voxels, colliders, massProperties: voxels.massProperties(specification) });
    }
    return new _Body({ ...bodyOptions, object, colliders, massProperties: massPropertiesOfMesh(geometry, colliders, specification) });
  }
  /** Adds a shape to collide with, and wakes the body, since what holds it up may have changed. */
  addCollider(collider) {
    if (this.colliderList.includes(collider))
      return collider;
    this.colliderList.push(collider);
    this.shapeChanged();
    return collider;
  }
  /** Removes a shape, and wakes the body, since what holds it up may have changed. */
  removeCollider(collider) {
    const index = this.colliderList.indexOf(collider);
    if (index === -1)
      return;
    this.colliderList.splice(index, 1);
    this.shapeChanged();
  }
  /**
   * A sleeping body is not simulated until something disturbs it: an awake body running into it,
   * a force, torque or impulse, a new pose or velocity, or `wakeUp()`.
   */
  get isSleeping() {
    return this.asleep;
  }
  /** Wakes the body and restarts its sleep timer. */
  wakeUp() {
    this.asleep = false;
    this.pendingSleepRequest = "wake";
  }
  /** Puts the body to sleep now, stopping it. */
  sleep() {
    if (this.type !== "dynamic")
      return;
    this.asleep = true;
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.pendingSleepRequest = "sleep";
  }
  get world() {
    return this.owningWorld;
  }
  get behaviors() {
    return this.attachedBehaviors;
  }
  /** Replaces the mass properties, and wakes the body. */
  setMassProperties(massProperties) {
    this.assignMassProperties(massProperties);
    this.refreshDerivedState();
    this.shapeChanged();
  }
  /** Changes the mass while keeping the shape, so the inertia scales with it. */
  setMass(mass) {
    if (!this.massProperties) {
      throw new InvalidMassError("Body has no mass properties to rescale");
    }
    this.setMassProperties(this.massProperties.withMass(mass));
  }
  /** Moves the body instantly, without interpolating from the old pose. */
  setPose(position, quaternion) {
    this.wakeUp();
    this.position.copy(position);
    this.quaternion.copy(quaternion).normalize();
    this.previousPosition.copy(this.position);
    this.previousQuaternion.copy(this.quaternion);
    this.refreshDerivedState();
    this.owningWorld?.bodyPosed(this);
  }
  addBehavior(behavior) {
    this.attachedBehaviors.push(behavior);
    behavior.attach?.(this);
    return behavior;
  }
  removeBehavior(behavior) {
    const index = this.attachedBehaviors.indexOf(behavior);
    if (index === -1)
      return;
    this.attachedBehaviors.splice(index, 1);
    behavior.detach?.(this);
  }
  /** Pushes the body for this step. Applied at `worldPoint`, the force also creates a torque. */
  applyForce(force, worldPoint3) {
    if (!this.isDynamic)
      return;
    if (force.lengthSq() > 0)
      this.wakeUp();
    this.force.add(force);
    if (worldPoint3) {
      leverArm2.subVectors(worldPoint3, this.worldCenterOfMass);
      this.torque.add(torqueFromForce.crossVectors(leverArm2, force));
    }
  }
  /** Like applyForce, with the point given in the body's own frame. */
  applyForceAtLocalPoint(force, localPoint2) {
    this.applyForce(force, this.pointToWorld(localPoint2, worldPoint));
  }
  applyTorque(torque) {
    if (!this.isDynamic)
      return;
    if (torque.lengthSq() > 0)
      this.wakeUp();
    this.torque.add(torque);
  }
  /** Changes the velocity at once, as if `impulse` (N·s) were delivered at `worldPoint`. */
  applyImpulse(impulse4, worldPoint3) {
    if (!this.isDynamic)
      return;
    if (impulse4.lengthSq() > 0)
      this.wakeUp();
    this.velocity.addScaledVector(impulse4, this.inverseMass);
    if (worldPoint3) {
      if (this.orientationStateStale)
        this.refreshDerivedState();
      leverArm2.subVectors(worldPoint3, this.worldCenterOfMass);
      torqueFromForce.crossVectors(leverArm2, impulse4).applyMatrix3(this.worldInverseInertia);
      this.angularVelocity.add(torqueFromForce);
    }
  }
  /** @internal */
  clearForces() {
    this.force.set(0, 0, 0);
    this.torque.set(0, 0, 0);
  }
  /** Writes the pose, interpolated `alpha` of the way from the previous step, into the bound object or instance. */
  syncObject(alpha = 1) {
    const object = this.object;
    if (!object && !this.instance)
      return;
    interpolatedPosition.lerpVectors(this.previousPosition, this.position, alpha);
    interpolatedQuaternion.slerpQuaternions(this.previousQuaternion, this.quaternion, alpha);
    if (this.instance)
      this.writeInstance(this.instance);
    if (!object)
      return;
    const parent = object.parent;
    if (parent === null) {
      object.position.copy(interpolatedPosition);
      object.quaternion.copy(interpolatedQuaternion);
      return;
    }
    parent.updateWorldMatrix(true, false);
    objectWorldMatrix.compose(interpolatedPosition, interpolatedQuaternion, unitScale);
    parentInverseMatrix.copy(parent.matrixWorld).invert();
    objectWorldMatrix.premultiply(parentInverseMatrix).decompose(object.position, object.quaternion, ignoredScale);
  }
  /**
   * Writes the interpolated pose into the instance, in the mesh's own frame, with the instance's
   * scale. Once the body sleeps it stays put, so a sleeping body writes it once and then leaves
   * the mesh alone: a scene of sleepers uploads nothing.
   */
  writeInstance({ mesh, index }) {
    if (this.asleep) {
      if (this.instanceWrittenAsleep)
        return;
      this.instanceWrittenAsleep = true;
    } else
      this.instanceWrittenAsleep = false;
    instancePose.compose(interpolatedPosition, interpolatedQuaternion, this.instanceScale);
    mesh.updateWorldMatrix(true, false);
    if (!mesh.matrixWorld.equals(identity))
      instancePose.premultiply(parentInverseMatrix.copy(mesh.matrixWorld).invert());
    mesh.setMatrixAt(index, instancePose);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null;
    mesh.boundingBox = null;
  }
  /**
   * Bodies for every instance of `mesh`, posed as the instances are, colliding as `collider` says
   * and weighed from the mesh's geometry (or their colliders). `world.addInstances` does this for you.
   */
  static fromInstances(mesh, options = {}) {
    const { mass, density, collider, ...bodyOptions } = options;
    const dynamic = (bodyOptions.type ?? "dynamic") === "dynamic";
    const specification = mass === void 0 ? { density: density ?? DEFAULT_DENSITY } : { mass };
    const scaled = /* @__PURE__ */ new Map();
    if (dynamic)
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    const bodies = [];
    for (let index = 0; index < mesh.count; index++) {
      instanceWorldMatrix({ mesh, index }, instancePose).decompose(instancePosition, instanceQuaternion, ignoredScale);
      const key = ignoredScale.toArray().map((component) => component.toFixed(6)).join(",");
      let shape = scaled.get(key);
      if (!shape) {
        const unscaled = Math.abs(ignoredScale.x - 1) < 1e-6 && Math.abs(ignoredScale.y - 1) < 1e-6 && Math.abs(ignoredScale.z - 1) < 1e-6;
        shape = { geometry: unscaled ? mesh.geometry : mesh.geometry.clone().scale(ignoredScale.x, ignoredScale.y, ignoredScale.z) };
        scaled.set(key, shape);
      }
      const made = typeof collider === "function" ? collider(index) : void 0;
      const colliders = made === void 0 ? collidersFor(collider, shape.geometry) : Array.isArray(made) ? [...made] : [made];
      if (dynamic && !shape.massProperties)
        shape.massProperties = massPropertiesOfMesh(shape.geometry, colliders, specification);
      bodies.push(new _Body({ ...bodyOptions, instance: { mesh, index }, colliders, massProperties: dynamic ? shape.massProperties : void 0, position: instancePosition, quaternion: instanceQuaternion }));
    }
    return bodies;
  }
  /** @internal */
  refreshDerivedState() {
    super.refreshDerivedState();
    this.orientationStateStale = false;
  }
  /**
   * @internal Called by World after reading a step's results: refreshes the centre of mass now,
   * and the matrix and world inverse inertia only once something needs them.
   */
  refreshAfterStep() {
    this.refreshCenterOfMass();
    this.orientationStateStale = true;
  }
  /** @internal Called by World when the body is added or removed. */
  setWorld(world) {
    this.owningWorld = world;
  }
  /** @internal Called by World at the start of every step: renormalises the pose and remembers it for interpolation. */
  beginStep() {
    this.quaternion.normalize();
    this.refreshDerivedState();
    this.previousPosition.copy(this.position);
    this.previousQuaternion.copy(this.quaternion);
  }
  /** @internal Whether a wake or sleep request waits to be passed on. */
  get hasSleepRequest() {
    return this.pendingSleepRequest !== void 0;
  }
  /** @internal The wake or sleep request made since the last call, for the world to pass on. */
  takeSleepRequest() {
    const request = this.pendingSleepRequest;
    this.pendingSleepRequest = void 0;
    return request;
  }
  /** @internal Called by World after reading the backend's results. */
  setSleepState(asleep) {
    this.asleep = asleep;
  }
  shapeChanged() {
    if (!this.owningWorld)
      return;
    this.wakeUp();
    this.owningWorld.bodyChanged(this);
  }
  readInitialPose(options) {
    if (this.object) {
      this.object.updateWorldMatrix(true, false);
      this.object.matrixWorld.decompose(this.position, this.quaternion, ignoredScale);
    }
    if (this.instance)
      instanceWorldMatrix(this.instance, instancePose).decompose(this.position, this.quaternion, this.instanceScale);
    if (options.position)
      this.position.copy(options.position);
    if (options.quaternion)
      this.quaternion.copy(options.quaternion);
  }
};
function collidersFor(collider, geometry) {
  if (collider === void 0)
    return [];
  if (typeof collider !== "string")
    return Array.isArray(collider) ? [...collider] : [collider];
  if (!geometry)
    throw new InvalidMeshError(`collider: '${collider}' is fitted to the object's meshes, and it has none`);
  return [fitCollider(collider, geometry)];
}
function massPropertiesOfMesh(geometry, colliders, specification) {
  try {
    return MassProperties.fromMesh(geometry, specification);
  } catch (error) {
    const fromColliders = error instanceof InvalidMeshError ? massPropertiesOfColliders(colliders, specification) : void 0;
    if (!fromColliders)
      throw error;
    return fromColliders;
  }
}
function massPropertiesOfColliders(colliders, specification) {
  const parts = colliders.filter((collider) => !collider.sensor).map((collider) => collider.massProperties({ density: 1 })).filter((part) => part !== void 0);
  if (parts.length === 0)
    return void 0;
  const unitDensity = parts.reduce((combined, part) => combined.combine(part));
  return unitDensity.withMass("mass" in specification ? specification.mass : specification.density * unitDensity.mass);
}

// pkg-core/package/dist/joints/DistanceJoint.js
import { Vector3 as Vector313 } from "three";

// pkg-core/package/dist/joints/BaseJoint.js
import { Vector3 as Vector312 } from "three";
var BaseJoint = class {
  bodyA;
  bodyB;
  /** Whether the two bodies collide with each other; fixed once the joint is in a world. */
  get collideConnected() {
    return this.collidesConnected;
  }
  /** As asked for, before a world decides 'unlessOverlapping'. */
  collideConnectedSetting;
  collidesConnected;
  breakForce;
  breakTorque;
  /**
   * The force the joint put on body B over the last step (on body A, for a joint to the world),
   * in N, world space; on the other it is the opposite. Written by the backend.
   */
  force = new Vector312();
  /** The torque the joint put on the same body over the last step, in N·m. Written by the backend. */
  torque = new Vector312();
  /** Set once the joint has broken. */
  broken = false;
  constructor(options) {
    this.bodyA = options.bodyA;
    this.bodyB = options.bodyB;
    this.collideConnectedSetting = options.collideConnected ?? true;
    this.collidesConnected = this.collideConnectedSetting !== false;
    this.breakForce = options.breakForce ?? Infinity;
    this.breakTorque = options.breakTorque ?? Infinity;
  }
  /** @internal Called by the world when the joint is added, to settle `'unlessOverlapping'`. */
  settleCollideConnected(overlapping) {
    if (this.collideConnectedSetting === "unlessOverlapping")
      this.collidesConnected = !overlapping();
  }
  /** The bodies the joint ties together. */
  get bodies() {
    return this.bodyB ? [this.bodyA, this.bodyB] : [this.bodyA];
  }
  /** Whether the loads of the last step are more than the joint can take. */
  get isOverloaded() {
    return this.force.length() > this.breakForce || this.torque.length() > this.breakTorque;
  }
};

// pkg-core/package/dist/joints/DistanceJoint.js
var worldAnchorA = new Vector313();
var worldAnchorB = new Vector313();
var DistanceJoint = class extends BaseJoint {
  anchorA;
  anchorB;
  length;
  compliance;
  slack;
  damping;
  /** Tension in newtons, written by the backend after each step; 0 while a rope is slack. */
  tension = 0;
  constructor(options) {
    super(options);
    this.anchorA = (options.anchorA ?? new Vector313()).clone();
    this.anchorB = (options.anchorB ?? new Vector313()).clone();
    this.compliance = options.compliance ?? 0;
    this.slack = options.slack ?? false;
    this.damping = options.damping ?? 0;
    this.length = options.length ?? this.currentAnchors().distance;
  }
  /** The anchors in world space and the distance between them, as of the last step. */
  currentAnchors() {
    this.bodyA.pointToWorld(this.anchorA, worldAnchorA);
    if (this.bodyB)
      this.bodyB.pointToWorld(this.anchorB, worldAnchorB);
    else
      worldAnchorB.copy(this.anchorB);
    return { pointA: worldAnchorA, pointB: worldAnchorB, distance: worldAnchorA.distanceTo(worldAnchorB) };
  }
};

// pkg-core/package/dist/joints/SixDofJoint.js
import { Quaternion as Quaternion5, Vector3 as Vector314 } from "three";

// pkg-core/package/dist/joints/sixDofMath.js
function swingAndTwist(relative2, target) {
  splitTurn(relative2.x, relative2.y, relative2.z, relative2.w, splitScratch);
  target.twist = splitScratch[0];
  target.swing.set(0, splitScratch[1], splitScratch[2]);
  return target;
}
var splitScratch = new Float64Array(3);
function splitTurn(relativeX, relativeY, relativeZ, relativeW, target) {
  const twistLength = Math.sqrt(relativeX * relativeX + relativeW * relativeW);
  let twistX = 0;
  let twistW = 1;
  if (twistLength > 1e-12) {
    twistX = relativeX / twistLength;
    twistW = relativeW / twistLength;
  }
  if (twistW < 0) {
    twistX = -twistX;
    twistW = -twistW;
  }
  target[0] = 2 * Math.atan2(twistX, twistW);
  const inverseX = -twistX;
  const inverseY = 0;
  const inverseZ = 0;
  let swingY = relativeY * twistW + relativeW * inverseY + relativeZ * inverseX - relativeX * inverseZ;
  let swingZ = relativeZ * twistW + relativeW * inverseZ + relativeX * inverseY - relativeY * inverseX;
  let swingW = relativeW * twistW - relativeX * inverseX - relativeY * inverseY - relativeZ * inverseZ;
  if (swingW < 0) {
    swingY = -swingY;
    swingZ = -swingZ;
    swingW = -swingW;
  }
  const sine = Math.sqrt(swingY * swingY + swingZ * swingZ);
  const angle = 2 * Math.atan2(sine, swingW);
  if (sine < 1e-12) {
    target[1] = 0;
    target[2] = 0;
  } else {
    target[1] = swingY / sine * angle;
    target[2] = swingZ / sine * angle;
  }
}
function excess(value, motion) {
  if (motion === "free")
    return 0;
  if (motion === "locked")
    return value;
  if (value > motion.upper)
    return value - motion.upper;
  if (value < motion.lower)
    return value - motion.lower;
  return 0;
}
function symmetricLimit(motion) {
  if (typeof motion === "string")
    return void 0;
  return Math.abs(motion.lower + motion.upper) < 1e-12 ? motion.upper : void 0;
}
function swingCone(motionY, motionZ) {
  const aboutY = symmetricLimit(motionY);
  const aboutZ = symmetricLimit(motionZ);
  return aboutY !== void 0 && aboutZ !== void 0 ? { aboutY, aboutZ } : void 0;
}
function coneLimit(cone, swing) {
  return coneLimitToward(cone.aboutY, cone.aboutZ, swing.y, swing.z);
}
function coneLimitToward(aboutY, aboutZ, swingY, swingZ, length = Math.sqrt(swingY * swingY + swingZ * swingZ)) {
  if (length < 1e-12)
    return Math.min(aboutY, aboutZ);
  const cosine = swingY / length;
  const sine = swingZ / length;
  const acrossY = aboutZ * cosine;
  const acrossZ = aboutY * sine;
  return aboutY * aboutZ / Math.sqrt(acrossY * acrossY + acrossZ * acrossZ) || 0;
}
function swingExcess(swing, motionY, motionZ, target) {
  const cone = swingCone(motionY, motionZ);
  if (cone) {
    const length = Math.sqrt(swing.y * swing.y + swing.z * swing.z);
    const limit = coneLimit(cone, swing);
    if (length <= limit)
      return target.set(0, 0, 0);
    return target.copy(swing).multiplyScalar((length - limit) / length);
  }
  return target.set(0, excess(swing.y, motionY), excess(swing.z, motionZ));
}
function driveGains(drive, inverseMass) {
  if (drive.frequency !== void 0) {
    const mass = inverseMass > 0 ? 1 / inverseMass : 0;
    const angularFrequency = 2 * Math.PI * drive.frequency;
    return { stiffness: mass * angularFrequency * angularFrequency, damping: 2 * (drive.dampingRatio ?? 1) * mass * angularFrequency };
  }
  const stiffness = drive.stiffness ?? 0;
  return { stiffness, damping: drive.damping ?? (stiffness === 0 ? Infinity : 0) };
}
function turnsFreely(angular) {
  return angular[0] !== "locked" && angular[1] !== "locked" && angular[2] !== "locked";
}
function hasSpring(drive) {
  return (drive.stiffness ?? 0) > 0 || (drive.frequency ?? 0) > 0;
}
function driveImpulse(drive, position, speed, inverseMass, substep, gainInverseMass = inverseMass) {
  const { stiffness, damping } = driveGains(drive, gainInverseMass);
  if (damping === Infinity)
    return inverseMass > 0 ? ((drive.targetVelocity ?? 0) - speed) / inverseMass : 0;
  const positionPull = drive.targetPosition === void 0 ? 0 : stiffness * (drive.targetPosition - position - substep * speed);
  const speedPull = damping * ((drive.targetVelocity ?? 0) - speed);
  return substep * (positionPull + speedPull) / (1 + substep * inverseMass * (substep * stiffness + damping));
}
function turnToTarget(orientationA2, target, orientationB2, rotation2) {
  turnToTargetInto(orientationA2.x, orientationA2.y, orientationA2.z, orientationA2.w, target.x, target.y, target.z, target.w, orientationB2.x, orientationB2.y, orientationB2.z, orientationB2.w, rotationScratch3);
  return rotation2.set(rotationScratch3[0], rotationScratch3[1], rotationScratch3[2]);
}
var rotationScratch3 = new Float64Array(3);
function turnToTargetInto(orientationAX, orientationAY, orientationAZ, orientationAW, targetX, targetY, targetZ, targetW, orientationBX, orientationBY, orientationBZ, orientationBW, rotation2) {
  const wantedX = orientationAX * targetW + orientationAW * targetX + orientationAY * targetZ - orientationAZ * targetY;
  const wantedY = orientationAY * targetW + orientationAW * targetY + orientationAZ * targetX - orientationAX * targetZ;
  const wantedZ = orientationAZ * targetW + orientationAW * targetZ + orientationAX * targetY - orientationAY * targetX;
  const wantedW = orientationAW * targetW - orientationAX * targetX - orientationAY * targetY - orientationAZ * targetZ;
  const inverseX = -orientationBX;
  const inverseY = -orientationBY;
  const inverseZ = -orientationBZ;
  const turnX = wantedX * orientationBW + wantedW * inverseX + wantedY * inverseZ - wantedZ * inverseY;
  const turnY = wantedY * orientationBW + wantedW * inverseY + wantedZ * inverseX - wantedX * inverseZ;
  const turnZ = wantedZ * orientationBW + wantedW * inverseZ + wantedX * inverseY - wantedY * inverseX;
  const turnW = wantedW * orientationBW - wantedX * inverseX - wantedY * inverseY - wantedZ * inverseZ;
  const sign = turnW < 0 ? -1 : 1;
  const sine = Math.sqrt(turnX * turnX + turnY * turnY + turnZ * turnZ);
  if (sine < 1e-12) {
    rotation2[0] = 0;
    rotation2[1] = 0;
    rotation2[2] = 0;
    return;
  }
  const angle = 2 * Math.atan2(sine, sign * turnW);
  const scale = sign * angle / sine;
  rotation2[0] = turnX * scale;
  rotation2[1] = turnY * scale;
  rotation2[2] = turnZ * scale;
}
function driveLimit(drive, substep) {
  return (drive.maxForce ?? Infinity) * substep;
}
function frameAxis(orientation, axis4, target) {
  return target.set(axis4 === 0 ? 1 : 0, axis4 === 1 ? 1 : 0, axis4 === 2 ? 1 : 0).applyQuaternion(orientation);
}
function invertSymmetric(tensor, target, at = 0) {
  const xx = tensor[0];
  const xy = tensor[1];
  const xz = tensor[2];
  const yy = tensor[3];
  const yz = tensor[4];
  const zz = tensor[5];
  const cofactorXX = yy * zz - yz * yz;
  const cofactorXY = xz * yz - xy * zz;
  const cofactorXZ = xy * yz - xz * yy;
  const determinant = xx * cofactorXX + xy * cofactorXY + xz * cofactorXZ;
  if (!(Math.abs(determinant) > 1e-30)) {
    target.fill(0, at, at + 6);
    return;
  }
  target[at] = cofactorXX / determinant;
  target[at + 1] = cofactorXY / determinant;
  target[at + 2] = cofactorXZ / determinant;
  target[at + 3] = (xx * zz - xz * xz) / determinant;
  target[at + 4] = (xy * xz - xx * yz) / determinant;
  target[at + 5] = (xx * yy - xy * xy) / determinant;
}
var inertiaScratch = new Float64Array(6);
var pinnedScratch = new Float64Array(6);
function pinnedInverseInertia(inverseInertia, inverseMass, armX, armY, armZ, axisX, axisY, axisZ) {
  if (inverseMass <= 0)
    return 0;
  invertSymmetric(inverseInertia, inertiaScratch);
  const mass = 1 / inverseMass;
  const reachSquared = armX * armX + armY * armY + armZ * armZ;
  inertiaScratch[0] = inertiaScratch[0] + mass * (reachSquared - armX * armX);
  inertiaScratch[1] = inertiaScratch[1] - mass * armX * armY;
  inertiaScratch[2] = inertiaScratch[2] - mass * armX * armZ;
  inertiaScratch[3] = inertiaScratch[3] + mass * (reachSquared - armY * armY);
  inertiaScratch[4] = inertiaScratch[4] - mass * armY * armZ;
  inertiaScratch[5] = inertiaScratch[5] + mass * (reachSquared - armZ * armZ);
  invertSymmetric(inertiaScratch, pinnedScratch);
  const xx = pinnedScratch[0];
  const xy = pinnedScratch[1];
  const xz = pinnedScratch[2];
  const yy = pinnedScratch[3];
  const yz = pinnedScratch[4];
  const zz = pinnedScratch[5];
  return axisX * (xx * axisX + xy * axisY + xz * axisZ) + axisY * (xy * axisX + yy * axisY + yz * axisZ) + axisZ * (xz * axisX + yz * axisY + zz * axisZ);
}

// pkg-core/package/dist/joints/SixDofJoint.js
var worldAnchorScratch = new Vector314();
var xAxis = new Vector314(1, 0, 0);
var SixDofJoint = class extends BaseJoint {
  frameA;
  frameB;
  linear;
  angular;
  linearDrives;
  angularDrives;
  orientationDrive;
  friction;
  linearFriction;
  constructor(options) {
    super(options);
    if (options.frameA === void 0 !== (options.frameB === void 0))
      throw new EulerError("Give a joint both frameA and frameB, or neither");
    if (options.frameA && options.frameB) {
      this.frameA = copyFrame(options.frameA);
      this.frameB = copyFrame(options.frameB);
    } else {
      const anchor = options.anchor ?? options.bodyA.position;
      const turn2 = new Quaternion5().setFromUnitVectors(xAxis, (options.axis ?? xAxis).clone().normalize());
      this.frameA = frameIn(options.bodyA, anchor, turn2);
      this.frameB = options.bodyB ? frameIn(options.bodyB, anchor, turn2) : { position: anchor.clone(), quaternion: turn2 };
    }
    this.linear = [...options.linear ?? ["locked", "locked", "locked"]];
    this.angular = [...options.angular ?? ["locked", "locked", "locked"]];
    this.linearDrives = [...options.linearDrives ?? [void 0, void 0, void 0]];
    this.angularDrives = [...options.angularDrives ?? [void 0, void 0, void 0]];
    this.orientationDrive = options.orientationDrive;
    this.friction = options.friction ?? 0;
    this.linearFriction = options.linearFriction ?? 0;
    for (const motion of [...this.linear, ...this.angular])
      checkMotion(motion);
  }
  /**
   * The joint's base frame and the frame that moves against it: frame A on body A and frame B on
   * body B; or, for a joint to the world, the world's frame (frameB) and body A's (frameA), so that
   * either way what is measured is how the second body moves.
   */
  get roles() {
    return this.bodyB ? { base: this.frameA, baseBody: this.bodyA, moving: this.frameB, movingBody: this.bodyB } : { base: this.frameB, baseBody: void 0, moving: this.frameA, movingBody: this.bodyA };
  }
  /** Where the moving frame is relative to the base frame (see `roles`), as the bodies are now. */
  measure() {
    const { base, baseBody, moving, movingBody } = this.roles;
    const baseFrame = worldFrame(base, baseBody);
    const movingFrame = worldFrame(moving, movingBody);
    const inverse2 = baseFrame.quaternion.clone().invert();
    const turn2 = { twist: 0, swing: new Vector314() };
    swingAndTwist(inverse2.clone().multiply(movingFrame.quaternion), turn2);
    return { linear: movingFrame.position.clone().sub(baseFrame.position).applyQuaternion(inverse2), twist: turn2.twist, swing: turn2.swing };
  }
};
function worldFrame(frame, body) {
  if (!body)
    return { position: frame.position.clone(), quaternion: frame.quaternion.clone() };
  return { position: body.pointToWorld(frame.position, new Vector314()), quaternion: body.quaternion.clone().multiply(frame.quaternion) };
}
function copyFrame(frame) {
  return { position: frame.position.clone(), quaternion: frame.quaternion.clone().normalize() };
}
function frameIn(body, anchor, turn2) {
  return { position: body.worldToLocal(worldAnchorScratch.copy(anchor)).clone(), quaternion: body.quaternion.clone().invert().multiply(turn2) };
}
function checkMotion(motion) {
  if (typeof motion === "string")
    return;
  if (!(motion.lower <= motion.upper))
    throw new RangeError(`a joint's lower limit must not be above its upper one, got ${motion.lower} and ${motion.upper}`);
}

// pkg-core/package/dist/javascript/collision/CollisionSystem.js
import { Box3 as Box35, Matrix3 as Matrix310, Quaternion as Quaternion10, Vector3 as Vector329 } from "three";

// pkg-core/package/dist/javascript/collision/AabbTree.js
import { Box3 as Box32 } from "three";
var PADDING = 0.1;
var merged = new Box32();
function mirror(node, box = node.box) {
  node.minX = box.min.x;
  node.minY = box.min.y;
  node.minZ = box.min.z;
  node.maxX = box.max.x;
  node.maxY = box.max.y;
  node.maxZ = box.max.z;
  return node;
}
function halfArea(box) {
  const sizeX = box.max.x - box.min.x;
  const sizeY = box.max.y - box.min.y;
  const sizeZ = box.max.z - box.min.z;
  const area = sizeX * sizeY + sizeY * sizeZ + sizeZ * sizeX;
  return Number.isFinite(area) ? area : Number.MAX_VALUE;
}
var AabbTree = class {
  root;
  /** Reused by every traversal; queries don't run inside one another's visits. */
  stack = [];
  /** The nodes `query` has yet to look in. */
  queryStack = [];
  /** Where the ray enters each node on the stack, for the sweeps. */
  entries = [];
  /** How many leaves there are, and how many have gone in (or moved) since the tree was last built afresh. */
  leafCount = 0;
  insertedSinceRebuild = 0;
  /**
   * Adds `item` with its bounds, padded by `padding` so that small moves needn't move it in the
   * tree (none for an item that won't move: a ray then passes through fewer boxes); keep the leaf
   * to move or remove it.
   */
  insert(item, box, padding = PADDING) {
    const leaf = mirror({ box: box.clone().expandByScalar(padding), minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0, parent: void 0, left: void 0, right: void 0, height: 0, item });
    this.insertLeaf(leaf);
    this.leafCount++;
    this.insertedSinceRebuild++;
    return leaf;
  }
  remove(leaf) {
    this.removeLeaf(leaf);
    leaf.item = void 0;
    this.leafCount--;
  }
  /**
   * Builds the tree afresh, top down, if many leaves have gone in or moved since it last was: one
   * built a leaf at a time depends on the order they came in, and can leave a ray many more boxes
   * to pass through. The leaves stay as they are; only the branches above them change.
   */
  rebuildIfWorthwhile() {
    if (this.leafCount < 8 || this.insertedSinceRebuild * 4 < this.leafCount)
      return;
    this.insertedSinceRebuild = 0;
    const leaves = [];
    const unbounded = [];
    const pending = this.root ? [this.root] : [];
    while (pending.length > 0) {
      const node = pending.pop();
      if (node.height > 0)
        pending.push(node.left, node.right);
      else if (Number.isFinite(node.minX + node.minY + node.minZ + node.maxX + node.maxY + node.maxZ))
        leaves.push(node);
      else
        unbounded.push(node);
    }
    let root = leaves.length > 0 ? buildTopDown(leaves, 0, leaves.length) : void 0;
    for (const leaf of unbounded)
      root = root ? joined(root, leaf) : leaf;
    if (root)
      root.parent = void 0;
    this.root = root;
  }
  /** Gives the leaf its item's new bounds, moving it in the tree only if they leave its padded box. */
  move(leaf, box) {
    if (leaf.box.containsBox(box))
      return;
    this.insertedSinceRebuild++;
    this.removeLeaf(leaf);
    mirror(leaf, leaf.box.copy(box).expandByScalar(PADDING));
    this.insertLeaf(leaf);
  }
  /**
   * Calls `visit` for every item whose box a ray from `origin` along the unit `direction` passes
   * through within `maxDistance`, nearer branches first. `visit` returns how far the ray still
   * needs to reach: less, once it has found something nearer.
   */
  castRay(origin, direction2, maxDistance, visit) {
    this.sweep(origin, void 0, direction2, maxDistance, visit);
  }
  /** Calls `visit` for every item whose box overlaps `box`. */
  query(box, visit) {
    if (!this.root)
      return;
    const stack = this.queryStack;
    const base = stack.length;
    stack.push(this.root);
    while (stack.length > base) {
      const node = stack.pop();
      if (!node.box.intersectsBox(box))
        continue;
      if (node.height === 0)
        visit(node.item);
      else
        stack.push(node.left, node.right);
    }
  }
  /** Calls `visit` for every item whose box a box of half size `halfSize`, slid from `origin` along `direction` within `maxDistance`, passes through. */
  castBox(origin, halfSize, direction2, maxDistance, visit) {
    this.sweep(origin, halfSize, direction2, maxDistance, visit);
  }
  /** A ray, or a box of half size `halfSize` if given, through the tree, nearer branches first. */
  sweep(origin, halfSize, direction2, maxDistance, visit) {
    if (!this.root)
      return;
    const inverseX = 1 / direction2.x;
    const inverseY = 1 / direction2.y;
    const inverseZ = 1 / direction2.z;
    const growX = halfSize?.x ?? 0;
    const growY = halfSize?.y ?? 0;
    const growZ = halfSize?.z ?? 0;
    let reach = maxDistance;
    const originX = origin.x;
    const originY = origin.y;
    const originZ = origin.z;
    const alongX = Number.isFinite(inverseX);
    const alongY = Number.isFinite(inverseY);
    const alongZ = Number.isFinite(inverseZ);
    const enterOf = (node) => {
      let enter = 0;
      let exit = Infinity;
      if (alongX) {
        const toLow = (node.minX - growX - originX) * inverseX;
        const toHigh = (node.maxX + growX - originX) * inverseX;
        if (toLow < toHigh) {
          if (toLow > enter)
            enter = toLow;
          if (toHigh < exit)
            exit = toHigh;
        } else {
          if (toHigh > enter)
            enter = toHigh;
          if (toLow < exit)
            exit = toLow;
        }
      } else if (originX < node.minX - growX || originX > node.maxX + growX)
        return Infinity;
      if (alongY) {
        const toLow = (node.minY - growY - originY) * inverseY;
        const toHigh = (node.maxY + growY - originY) * inverseY;
        if (toLow < toHigh) {
          if (toLow > enter)
            enter = toLow;
          if (toHigh < exit)
            exit = toHigh;
        } else {
          if (toHigh > enter)
            enter = toHigh;
          if (toLow < exit)
            exit = toLow;
        }
      } else if (originY < node.minY - growY || originY > node.maxY + growY)
        return Infinity;
      if (alongZ) {
        const toLow = (node.minZ - growZ - originZ) * inverseZ;
        const toHigh = (node.maxZ + growZ - originZ) * inverseZ;
        if (toLow < toHigh) {
          if (toLow > enter)
            enter = toLow;
          if (toHigh < exit)
            exit = toHigh;
        } else {
          if (toHigh > enter)
            enter = toHigh;
          if (toLow < exit)
            exit = toLow;
        }
      } else if (originZ < node.minZ - growZ || originZ > node.maxZ + growZ)
        return Infinity;
      return enter <= exit ? enter : Infinity;
    };
    const stack = this.stack;
    const entries = this.entries;
    stack.length = 0;
    entries.length = 0;
    stack.push(this.root);
    entries.push(enterOf(this.root));
    while (stack.length > 0) {
      const node = stack.pop();
      if (entries.pop() > reach)
        continue;
      if (node.height === 0) {
        reach = Math.min(reach, visit(node.item, reach));
        continue;
      }
      const left = node.left;
      const right = node.right;
      const enterLeft = enterOf(left);
      const enterRight = enterOf(right);
      if (enterLeft <= enterRight) {
        if (enterRight <= reach) {
          stack.push(right);
          entries.push(enterRight);
        }
        if (enterLeft <= reach) {
          stack.push(left);
          entries.push(enterLeft);
        }
      } else {
        if (enterLeft <= reach) {
          stack.push(left);
          entries.push(enterLeft);
        }
        if (enterRight <= reach) {
          stack.push(right);
          entries.push(enterRight);
        }
      }
    }
  }
  insertLeaf(leaf) {
    if (!this.root) {
      this.root = leaf;
      leaf.parent = void 0;
      return;
    }
    let sibling = this.root;
    while (sibling.height > 0) {
      const left = sibling.left;
      const right = sibling.right;
      const area = halfArea(sibling.box);
      const combinedArea = halfArea(merged.copy(sibling.box).union(leaf.box));
      const costHere = 2 * combinedArea;
      const inheritance = 2 * (combinedArea - area);
      const costLeft = this.descendCost(left, leaf.box) + inheritance;
      const costRight = this.descendCost(right, leaf.box) + inheritance;
      if (costHere < costLeft && costHere < costRight)
        break;
      sibling = costLeft < costRight ? left : right;
    }
    const oldParent = sibling.parent;
    const parent = mirror({ box: sibling.box.clone().union(leaf.box), minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0, parent: oldParent, left: sibling, right: leaf, height: sibling.height + 1, item: void 0 });
    sibling.parent = parent;
    leaf.parent = parent;
    if (!oldParent)
      this.root = parent;
    else if (oldParent.left === sibling)
      oldParent.left = parent;
    else
      oldParent.right = parent;
    this.refitFrom(parent.parent);
  }
  descendCost(child, box) {
    const combined = halfArea(merged.copy(child.box).union(box));
    return child.height === 0 ? combined : combined - halfArea(child.box);
  }
  removeLeaf(leaf) {
    if (leaf === this.root) {
      this.root = void 0;
      return;
    }
    const parent = leaf.parent;
    const grandparent = parent.parent;
    const sibling = parent.left === leaf ? parent.right : parent.left;
    sibling.parent = grandparent;
    if (!grandparent)
      this.root = sibling;
    else if (grandparent.left === parent)
      grandparent.left = sibling;
    else
      grandparent.right = sibling;
    leaf.parent = void 0;
    this.refitFrom(grandparent);
  }
  /** Refits and rebalances the ancestors of a change, from `node` up to the root. */
  refitFrom(start2) {
    let node = start2;
    while (node) {
      node = this.balance(node);
      node.height = 1 + Math.max(node.left.height, node.right.height);
      mirror(node, node.box.copy(node.left.box).union(node.right.box));
      node = node.parent;
    }
  }
  /** Rotates a child up if one side of `node` is two levels taller than the other (an AVL rotation); returns the node now in its place. */
  balance(node) {
    if (node.height < 2)
      return node;
    const left = node.left;
    const right = node.right;
    const lean = right.height - left.height;
    if (lean > 1)
      return this.rotateUp(node, right, left);
    if (lean < -1)
      return this.rotateUp(node, left, right);
    return node;
  }
  /** Puts the taller child `tall` in `node`'s place, `node` taking `tall`'s shorter child. */
  rotateUp(node, tall, short) {
    const tallLeft = tall.left;
    const tallRight = tall.right;
    tall.parent = node.parent;
    if (!tall.parent)
      this.root = tall;
    else if (tall.parent.left === node)
      tall.parent.left = tall;
    else
      tall.parent.right = tall;
    node.parent = tall;
    const [kept, given] = tallLeft.height > tallRight.height ? [tallLeft, tallRight] : [tallRight, tallLeft];
    tall.left = node;
    tall.right = kept;
    if (node.left === tall)
      node.left = given;
    else
      node.right = given;
    given.parent = node;
    node.height = 1 + Math.max(short.height, given.height);
    mirror(node, node.box.copy(short.box).union(given.box));
    tall.height = 1 + Math.max(node.height, kept.height);
    mirror(tall, tall.box.copy(node.box).union(kept.box));
    return tall;
  }
};
var BINS = 12;
var binCounts = new Int32Array(BINS);
var binBounds = new Float64Array(BINS * 6);
var belowBounds = new Float64Array(BINS * 6);
var runningBounds = new Float64Array(6);
function joined(left, right) {
  const parent = mirror({ box: left.box.clone().union(right.box), minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0, parent: void 0, left, right, height: 1 + Math.max(left.height, right.height), item: void 0 });
  left.parent = parent;
  right.parent = parent;
  return parent;
}
function centreOf(node, axis4) {
  return axis4 === 0 ? node.minX + node.maxX : axis4 === 1 ? node.minY + node.maxY : node.minZ + node.maxZ;
}
function halfAreaOf(bounds, at) {
  const sizeX = bounds[at + 3] - bounds[at];
  const sizeY = bounds[at + 4] - bounds[at + 1];
  const sizeZ = bounds[at + 5] - bounds[at + 2];
  return sizeX * sizeY + sizeY * sizeZ + sizeZ * sizeX;
}
function emptyBounds(bounds, at) {
  bounds.fill(Infinity, at, at + 3);
  bounds.fill(-Infinity, at + 3, at + 6);
}
function unionInto(bounds, other, at) {
  for (let value = 0; value < 3; value++) {
    bounds[value] = Math.min(bounds[value], other[at + value]);
    bounds[3 + value] = Math.max(bounds[3 + value], other[at + 3 + value]);
  }
}
function growBounds(bounds, at, node) {
  bounds[at] = Math.min(bounds[at], node.minX);
  bounds[at + 1] = Math.min(bounds[at + 1], node.minY);
  bounds[at + 2] = Math.min(bounds[at + 2], node.minZ);
  bounds[at + 3] = Math.max(bounds[at + 3], node.maxX);
  bounds[at + 4] = Math.max(bounds[at + 4], node.maxY);
  bounds[at + 5] = Math.max(bounds[at + 5], node.maxZ);
}
function buildTopDown(leaves, start2, end2) {
  if (end2 - start2 === 1)
    return leaves[start2];
  let axis4 = 0;
  let lowest = 0;
  let spread = -1;
  for (let candidate2 = 0; candidate2 < 3; candidate2++) {
    let low = Infinity;
    let high = -Infinity;
    for (let index = start2; index < end2; index++) {
      const centre = centreOf(leaves[index], candidate2);
      if (centre < low)
        low = centre;
      if (centre > high)
        high = centre;
    }
    if (high - low > spread) {
      spread = high - low;
      axis4 = candidate2;
      lowest = low;
    }
  }
  let middle2 = start2 + end2 >> 1;
  if (spread > 0) {
    binCounts.fill(0);
    for (let bin = 0; bin < BINS; bin++)
      emptyBounds(binBounds, bin * 6);
    const binOf = (node) => Math.min(BINS - 1, Math.floor((centreOf(node, axis4) - lowest) / spread * BINS));
    for (let index = start2; index < end2; index++) {
      const bin = binOf(leaves[index]);
      binCounts[bin]++;
      growBounds(binBounds, bin * 6, leaves[index]);
    }
    emptyBounds(runningBounds, 0);
    for (let bin = 0; bin < BINS; bin++) {
      unionInto(runningBounds, binBounds, bin * 6);
      belowBounds.set(runningBounds, bin * 6);
    }
    let bestCost = Infinity;
    let bestBoundary = -1;
    emptyBounds(runningBounds, 0);
    let countAbove = 0;
    for (let boundary = BINS - 1; boundary >= 1; boundary--) {
      unionInto(runningBounds, binBounds, boundary * 6);
      countAbove += binCounts[boundary];
      const countBelow = end2 - start2 - countAbove;
      if (countAbove === 0 || countBelow === 0)
        continue;
      const cost = halfAreaOf(belowBounds, (boundary - 1) * 6) * countBelow + halfAreaOf(runningBounds, 0) * countAbove;
      if (cost < bestCost) {
        bestCost = cost;
        bestBoundary = boundary;
      }
    }
    if (bestBoundary > 0) {
      let low = start2;
      let high = end2 - 1;
      while (low <= high) {
        if (binOf(leaves[low]) < bestBoundary)
          low++;
        else {
          const swap = leaves[low];
          leaves[low] = leaves[high];
          leaves[high] = swap;
          high--;
        }
      }
      middle2 = low;
    }
  }
  return joined(buildTopDown(leaves, start2, middle2), buildTopDown(leaves, middle2, end2));
}

// pkg-core/package/dist/javascript/collision/broadphase.js
var AXES = ["x", "y", "z"];
function sweepAxesAlong(along) {
  const [first, second] = AXES.filter((other) => other !== along);
  return { along, first, second };
}
function widestAxisOf(entries) {
  return AXES[widestAxis(entries)];
}
var MOST_INSERTION_MOVES = 4096;
var sortKeys = new Float64Array(0);
function sortAlong(entries, along) {
  const count = entries.length;
  if (sortKeys.length < count)
    sortKeys = new Float64Array(Math.max(count, 2 * sortKeys.length));
  const keys = sortKeys;
  for (let index = 0; index < count; index++)
    keys[index] = entries[index].bounds.min[along];
  let moves = 0;
  for (let index = 1; index < count; index++) {
    const key = keys[index];
    if (!(keys[index - 1] - key > 0))
      continue;
    const entry = entries[index];
    let place2 = index;
    while (place2 > 0 && keys[place2 - 1] - key > 0) {
      keys[place2] = keys[place2 - 1];
      entries[place2] = entries[place2 - 1];
      place2--;
      if (++moves > MOST_INSERTION_MOVES)
        break;
    }
    keys[place2] = key;
    entries[place2] = entry;
    if (moves > MOST_INSERTION_MOVES) {
      entries.sort((one, other) => one.bounds.min[along] - other.bounds.min[along] || 0);
      return;
    }
  }
}
function overlapAcross(bounds, other, axes) {
  if (other.min[axes.first] > bounds.max[axes.first] || other.max[axes.first] < bounds.min[axes.first])
    return false;
  return !(other.min[axes.second] > bounds.max[axes.second] || other.max[axes.second] < bounds.min[axes.second]);
}
function boundsOverlap(bounds, other, axes) {
  if (other.min[axes.along] > bounds.max[axes.along] || other.max[axes.along] < bounds.min[axes.along])
    return false;
  return overlapAcross(bounds, other, axes);
}
function widestAxis(entries) {
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let squareX = 0;
  let squareY = 0;
  let squareZ = 0;
  let count = 0;
  for (let index = 0; index < entries.length; index++) {
    const { min, max } = entries[index].bounds;
    if (!Number.isFinite(min.x + min.y + min.z + max.x + max.y + max.z))
      continue;
    count++;
    const centerX = (min.x + max.x) / 2;
    const centerY = (min.y + max.y) / 2;
    const centerZ = (min.z + max.z) / 2;
    sumX += centerX;
    squareX += centerX * centerX;
    sumY += centerY;
    squareY += centerY * centerY;
    sumZ += centerZ;
    squareZ += centerZ * centerZ;
  }
  if (count < 2)
    return 0;
  const variances = [squareX / count - (sumX / count) ** 2, squareY / count - (sumY / count) ** 2, squareZ / count - (sumZ / count) ** 2];
  return variances.indexOf(Math.max(...variances));
}

// pkg-core/package/dist/javascript/collision/ContactConstraint.js
import { Vector3 as Vector320 } from "three";

// pkg-core/package/dist/javascript/positional.js
import { Quaternion as Quaternion6, Vector3 as Vector315 } from "three";
var leverArm3 = new Vector315();
var angularDirection = new Vector315();
var correction = new Vector315();
var rotationChange = new Vector315();
var orientationChange = new Quaternion6();
var rotatedCenterOfMass = new Vector315();
var newCenterOfMass = new Vector315();
var inertiaTimesDirection = new Vector315();
var inverseStartOrientation = new Quaternion6();
function beginSubstep(body) {
  let state = body.substepStart;
  if (!state) {
    state = { centerOfMass: new Vector315(), quaternion: new Quaternion6(), corrected: false };
    body.substepStart = state;
  }
  state.centerOfMass.copy(body.worldCenterOfMass);
  state.quaternion.copy(body.quaternion);
  state.corrected = false;
}
function deriveVelocitiesIfCorrected(body, substep) {
  const state = body.substepStart;
  if (!state?.corrected)
    return;
  body.refreshDerivedState();
  body.velocity.subVectors(body.worldCenterOfMass, state.centerOfMass).divideScalar(substep);
  orientationChange.multiplyQuaternions(body.quaternion, inverseStartOrientation.copy(state.quaternion).invert());
  const sign = orientationChange.w < 0 ? -1 : 1;
  body.angularVelocity.set(orientationChange.x, orientationChange.y, orientationChange.z).multiplyScalar(2 * sign / substep);
}
function generalizedInverseMass(body, worldPoint3, direction2) {
  if (!body.isMovable)
    return 0;
  leverArm3.subVectors(worldPoint3, body.worldCenterOfMass);
  angularDirection.crossVectors(leverArm3, direction2);
  return body.inverseMass + angularDirection.dot(inertiaTimesDirection.copy(angularDirection).applyMatrix3(body.worldInverseInertia));
}
function applyPositionalImpulse(body, impulse4, worldPoint3) {
  if (!body.isMovable)
    return;
  const state = body.substepStart;
  if (state)
    state.corrected = true;
  leverArm3.subVectors(worldPoint3, body.worldCenterOfMass);
  rotationChange.crossVectors(leverArm3, impulse4).applyMatrix3(body.worldInverseInertia);
  newCenterOfMass.copy(body.worldCenterOfMass).addScaledVector(impulse4, body.inverseMass);
  turnAndMove(body);
}
function applyAngularPositionalImpulse(body, angularImpulse2) {
  if (!body.isMovable)
    return;
  const state = body.substepStart;
  if (state)
    state.corrected = true;
  rotationChange.copy(angularImpulse2).applyMatrix3(body.worldInverseInertia);
  newCenterOfMass.copy(body.worldCenterOfMass);
  turnAndMove(body);
}
function turnAboutPoint(body, rotation2, pivot) {
  if (!body.isMovable)
    return;
  const state = body.substepStart;
  if (state)
    state.corrected = true;
  rotationChange.copy(rotation2);
  leverArm3.subVectors(body.worldCenterOfMass, pivot);
  newCenterOfMass.copy(body.worldCenterOfMass).add(correction.crossVectors(rotation2, leverArm3));
  turnAndMove(body);
}
function turnAndMove(body) {
  orientationChange.set(rotationChange.x, rotationChange.y, rotationChange.z, 0).multiply(body.quaternion);
  body.quaternion.set(body.quaternion.x + 0.5 * orientationChange.x, body.quaternion.y + 0.5 * orientationChange.y, body.quaternion.z + 0.5 * orientationChange.z, body.quaternion.w + 0.5 * orientationChange.w);
  body.quaternion.normalize();
  const localCenterOfMass = body.massProperties?.centerOfMass;
  rotatedCenterOfMass.set(0, 0, 0);
  if (localCenterOfMass)
    rotatedCenterOfMass.copy(localCenterOfMass).applyQuaternion(body.quaternion);
  body.position.subVectors(newCenterOfMass, rotatedCenterOfMass);
  body.refreshCenterOfMass();
}
function correctPosition(correctionRequest, substep) {
  const { bodyA, pointA: pointA4, bodyB, pointB: pointB4, direction: direction2, error } = correctionRequest;
  const inverseMass = correctionRequest.inverseMass ?? generalizedInverseMass(bodyA, pointA4, direction2) + (bodyB ? generalizedInverseMass(bodyB, pointB4, direction2) : 0);
  const scaledCompliance = (correctionRequest.compliance ?? 0) / (substep * substep);
  const totalInverseMass = inverseMass + scaledCompliance;
  if (totalInverseMass === 0)
    return 0;
  const impulseMagnitude = -error / totalInverseMass;
  correction.copy(direction2).multiplyScalar(impulseMagnitude);
  applyPositionalImpulse(bodyA, correction, pointA4);
  if (bodyB)
    applyPositionalImpulse(bodyB, correction.negate(), pointB4);
  return impulseMagnitude;
}
function pointAtSubstepStart(body, localPoint2, target) {
  const state = body.substepStart;
  if (!state)
    return body.pointToWorld(localPoint2, target);
  const localCenterOfMass = body.massProperties?.centerOfMass;
  target.copy(localPoint2);
  if (localCenterOfMass)
    target.sub(localCenterOfMass);
  return target.applyQuaternion(state.quaternion).add(state.centerOfMass);
}
function materialPointNow(body, startPoint, target) {
  const state = body.substepStart;
  if (!state)
    return target.copy(startPoint);
  orientationChange.multiplyQuaternions(body.quaternion, inverseStartOrientation.copy(state.quaternion).invert());
  return target.subVectors(startPoint, state.centerOfMass).applyQuaternion(orientationChange).add(body.worldCenterOfMass);
}
function rotationSinceSubstepStart(body, target) {
  const state = body.substepStart;
  if (!state)
    return target.set(0, 0, 0);
  orientationChange.multiplyQuaternions(body.quaternion, inverseStartOrientation.copy(state.quaternion).invert());
  const sign = orientationChange.w < 0 ? -1 : 1;
  return target.set(orientationChange.x, orientationChange.y, orientationChange.z).multiplyScalar(2 * sign);
}
function angularInverseMass(body, axis4) {
  if (!body.isMovable)
    return 0;
  return axis4.dot(inertiaTimesDirection.copy(axis4).applyMatrix3(body.worldInverseInertia));
}
function applyAngularVelocityImpulse(body, angularImpulse2) {
  if (!body.isMovable)
    return;
  body.angularVelocity.add(rotationChange.copy(angularImpulse2).applyMatrix3(body.worldInverseInertia));
}
function applyVelocityImpulse(body, impulse4, worldPoint3) {
  if (!body.isMovable)
    return;
  body.velocity.addScaledVector(impulse4, body.inverseMass);
  leverArm3.subVectors(worldPoint3, body.worldCenterOfMass);
  rotationChange.crossVectors(leverArm3, impulse4).applyMatrix3(body.worldInverseInertia);
  body.angularVelocity.add(rotationChange);
}

// pkg-core/package/dist/javascript/collision/contactAnchors.js
import { Matrix3 as Matrix37, Quaternion as Quaternion7, Vector3 as Vector319 } from "three";

// pkg-core/package/dist/javascript/collision/round.js
import { Matrix3 as Matrix36, Vector3 as Vector318 } from "three";

// pkg-core/package/dist/javascript/collision/narrowphase.js
import { MathUtils, Matrix3 as Matrix35, Vector3 as Vector317 } from "three";

// pkg-core/package/dist/javascript/collision/manifoldReduction.js
import { Vector3 as Vector316 } from "three";
var MAX_POINTS = 8;
var FACE_PATCH_POINTS = 4;
var EXTREME_POINTS = 4;
var SAME_PATCH_COSINE = Math.cos(10 * Math.PI / 180);
var offset = new Vector316();
var otherOffset = new Vector316();
var across = new Vector316();
function reduceManifold(points, most = MAX_POINTS) {
  if (points.length <= most)
    return;
  const firstNormal = points[0].normal;
  if (points.some((point2) => point2.normal.dot(firstNormal) < SAME_PATCH_COSINE))
    return;
  const kept = [];
  let deepest = points[0];
  for (const point2 of points)
    if (point2.depth > deepest.depth)
      deepest = point2;
  kept.push(deepest);
  const furthest2 = pickBest(points, kept, (point2) => point2.pointA.distanceToSquared(deepest.pointA));
  kept.push(furthest2);
  const baseline = new Vector316().subVectors(furthest2.pointA, deepest.pointA);
  const third = pickBest(points, kept, (point2) => across.crossVectors(baseline, offset.subVectors(point2.pointA, deepest.pointA)).lengthSq());
  kept.push(third);
  const thirdSide = across.crossVectors(baseline, offset.subVectors(third.pointA, deepest.pointA)).clone();
  const fourth = pickBest(points, kept, (point2) => -thirdSide.dot(otherOffset.crossVectors(baseline, offset.subVectors(point2.pointA, deepest.pointA))));
  kept.push(fourth);
  const rest = points.filter((point2) => !kept.includes(point2)).sort((first, second) => second.depth - first.depth);
  kept.push(...rest.slice(0, Math.max(0, most - EXTREME_POINTS)));
  points.length = 0;
  points.push(...kept);
}
function pickBest(points, kept, score) {
  let best;
  let bestScore = -Infinity;
  for (const point2 of points) {
    if (kept.includes(point2))
      continue;
    const pointScore = score(point2);
    if (pointScore > bestScore) {
      bestScore = pointScore;
      best = point2;
    }
  }
  return best;
}

// pkg-core/package/dist/javascript/collision/narrowphase.js
var ContactPointPool = class {
  points = [];
  used = 0;
  /** Hands out every point again, from the first. */
  reset() {
    this.used = 0;
  }
  /** A point with these values. */
  take(pointA4, pointB4, normal, depth) {
    let point2 = this.points[this.used];
    if (!point2) {
      point2 = { pointA: new Vector317(), pointB: new Vector317(), normal: new Vector317(), depth: 0, pooled: true };
      this.points.push(point2);
    }
    this.used++;
    point2.pointA.copy(pointA4);
    point2.pointB.copy(pointB4);
    point2.normal.copy(normal);
    point2.depth = depth;
    return point2;
  }
};
var pointPool;
function usePointPool(pool) {
  pointPool = pool;
}
function contactPoint(pointA4, pointB4, normal, depth) {
  return pointPool ? pointPool.take(pointA4, pointB4, normal, depth) : { pointA: pointA4.clone(), pointB: pointB4.clone(), normal: normal.clone(), depth };
}
var swapScratch = new Vector317();
var collisionTests = /* @__PURE__ */ new Map();
var lastShapeA = "";
var lastShapeB = "";
var lastTest;
var lastReversed = false;
function registerCollisionTest(shapeA, shapeB, test) {
  let byOther = collisionTests.get(shapeA);
  if (!byOther)
    collisionTests.set(shapeA, byOther = /* @__PURE__ */ new Map());
  byOther.set(shapeB, test);
  lastShapeA = lastShapeB = "";
}
function collide(colliderA, poseA2, colliderB, poseB, contacts, margin = 0) {
  const shapeA = colliderA.shape;
  const shapeB = colliderB.shape;
  if (shapeA !== lastShapeA || shapeB !== lastShapeB) {
    const forward = collisionTests.get(shapeA)?.get(shapeB);
    lastShapeA = shapeA;
    lastShapeB = shapeB;
    lastTest = forward ?? collisionTests.get(shapeB)?.get(shapeA);
    lastReversed = !forward;
  }
  const test = lastTest;
  if (!test)
    return;
  if (!lastReversed) {
    test(colliderA, poseA2, colliderB, poseB, contacts, margin);
    return;
  }
  const firstNew = contacts.length;
  test(colliderB, poseB, colliderA, poseA2, contacts, margin);
  for (let index = firstNew; index < contacts.length; index++) {
    const contact = contacts[index];
    if (contact.pooled) {
      swapScratch.copy(contact.pointA);
      contact.pointA.copy(contact.pointB);
      contact.pointB.copy(swapScratch);
      contact.normal.negate();
    } else
      contacts[index] = { pointA: contact.pointB, pointB: contact.pointA, normal: contact.normal.negate(), depth: contact.depth };
  }
}
function addContact(contacts, pointA4, pointB4, normal, depth) {
  contacts.push(contactPoint(pointA4, pointB4, normal, depth));
}
var difference = new Vector317();
var normalScratch = new Vector317();
var pointAScratch = new Vector317();
var pointBScratch = new Vector317();
var localCenter = new Vector317();
var clampedCenter = new Vector317();
var inverseRotation = new Matrix35();
var cornerScratch2 = new Vector317();
function sphereSphere(sphereA, poseA2, sphereB, poseB, contacts, margin) {
  difference.subVectors(poseA2.position, poseB.position);
  const distance = difference.length();
  const depth = sphereA.radius + sphereB.radius - distance;
  if (depth <= -margin)
    return;
  if (distance > 1e-12)
    normalScratch.copy(difference).divideScalar(distance);
  else
    normalScratch.set(0, 1, 0);
  pointAScratch.copy(poseA2.position).addScaledVector(normalScratch, -sphereA.radius);
  pointBScratch.copy(poseB.position).addScaledVector(normalScratch, sphereB.radius);
  addContact(contacts, pointAScratch, pointBScratch, normalScratch, depth);
}
function spherePlane(sphere, spherePose, plane, planePose, contacts, margin) {
  plane.normal(planePose, normalScratch);
  const height = difference.subVectors(spherePose.position, planePose.position).dot(normalScratch);
  const depth = sphere.radius - height;
  if (depth <= -margin)
    return;
  pointAScratch.copy(spherePose.position).addScaledVector(normalScratch, -sphere.radius);
  pointBScratch.copy(spherePose.position).addScaledVector(normalScratch, -height);
  addContact(contacts, pointAScratch, pointBScratch, normalScratch, depth);
}
function boxPlane(box, boxPose, plane, planePose, contacts, margin) {
  plane.normal(planePose, normalScratch);
  const { x: halfX, y: halfY, z: halfZ } = box.halfExtents;
  for (const signX of [-1, 1]) {
    for (const signY of [-1, 1]) {
      for (const signZ of [-1, 1]) {
        cornerScratch2.set(signX * halfX, signY * halfY, signZ * halfZ).applyMatrix3(boxPose.rotation).add(boxPose.position);
        const height = difference.subVectors(cornerScratch2, planePose.position).dot(normalScratch);
        if (height >= margin)
          continue;
        pointBScratch.copy(cornerScratch2).addScaledVector(normalScratch, -height);
        addContact(contacts, cornerScratch2, pointBScratch, normalScratch, -height);
      }
    }
  }
}
function sphereBox(sphere, spherePose, box, boxPose, contacts, margin) {
  inverseRotation.copy(boxPose.rotation).transpose();
  localCenter.subVectors(spherePose.position, boxPose.position).applyMatrix3(inverseRotation);
  const halfExtents = box.halfExtents;
  clampedCenter.set(MathUtils.clamp(localCenter.x, -halfExtents.x, halfExtents.x), MathUtils.clamp(localCenter.y, -halfExtents.y, halfExtents.y), MathUtils.clamp(localCenter.z, -halfExtents.z, halfExtents.z));
  const outside = difference.subVectors(localCenter, clampedCenter);
  const distance = outside.length();
  if (distance > 1e-12) {
    if (distance >= sphere.radius + margin)
      return;
    normalScratch.copy(outside).divideScalar(distance).applyMatrix3(boxPose.rotation);
    pointBScratch.copy(clampedCenter).applyMatrix3(boxPose.rotation).add(boxPose.position);
    pointAScratch.copy(spherePose.position).addScaledVector(normalScratch, -sphere.radius);
    addContact(contacts, pointAScratch, pointBScratch, normalScratch, sphere.radius - distance);
    return;
  }
  const distancesToFaces = [halfExtents.x - Math.abs(localCenter.x), halfExtents.y - Math.abs(localCenter.y), halfExtents.z - Math.abs(localCenter.z)];
  const axis4 = distancesToFaces.indexOf(Math.min(...distancesToFaces));
  const sign = localCenter.getComponent(axis4) >= 0 ? 1 : -1;
  normalScratch.set(0, 0, 0).setComponent(axis4, sign).applyMatrix3(boxPose.rotation);
  clampedCenter.copy(localCenter).setComponent(axis4, sign * halfExtents.getComponent(axis4));
  pointBScratch.copy(clampedCenter).applyMatrix3(boxPose.rotation).add(boxPose.position);
  pointAScratch.copy(spherePose.position).addScaledVector(normalScratch, -sphere.radius);
  addContact(contacts, pointAScratch, pointBScratch, normalScratch, sphere.radius + distancesToFaces[axis4]);
}
var orientedBoxA = { center: new Vector317(), axes: [new Vector317(), new Vector317(), new Vector317()], halfExtents: [0, 0, 0] };
var orientedBoxB = { center: new Vector317(), axes: [new Vector317(), new Vector317(), new Vector317()], halfExtents: [0, 0, 0] };
var centerOffset = new Vector317();
var alignment = new Float64Array(9);
var offsetInA = new Float64Array(3);
var bestEdgeAxis = new Vector317();
var toIncident = new Vector317();
var referenceNormal = new Vector317();
var negatedSideNormal = new Vector317();
var referenceFaceCenter = new Vector317();
var incidentNormal = new Vector317();
var incidentFaceCenter = new Vector317();
var sideFirst = new Vector317();
var sideSecond = new Vector317();
var normalFromBToA = new Vector317();
var onReferenceFace = new Vector317();
var edgeMiddleA = new Vector317();
var edgeMiddleB = new Vector317();
var clipPool = Array.from({ length: 8 }, () => new Vector317());
var facePatch = [];
var clipOtherPool = Array.from({ length: 8 }, () => new Vector317());
function orientedBox(box, pose, target) {
  const elements = pose.rotation.elements;
  target.center.copy(pose.position);
  target.axes[0].set(elements[0], elements[1], elements[2]);
  target.axes[1].set(elements[3], elements[4], elements[5]);
  target.axes[2].set(elements[6], elements[7], elements[8]);
  target.halfExtents[0] = box.halfExtents.x;
  target.halfExtents[1] = box.halfExtents.y;
  target.halfExtents[2] = box.halfExtents.z;
  return target;
}
function projectedRadius(box, axis4) {
  return box.halfExtents[0] * Math.abs(box.axes[0].dot(axis4)) + box.halfExtents[1] * Math.abs(box.axes[1].dot(axis4)) + box.halfExtents[2] * Math.abs(box.axes[2].dot(axis4));
}
function separationAlong(boxA, boxB, offset5, axis4) {
  return Math.abs(offset5.dot(axis4)) - projectedRadius(boxA, axis4) - projectedRadius(boxB, axis4);
}
function boxBox(colliderA, poseA2, colliderB, poseB, contacts, margin) {
  const boxA = orientedBox(colliderA, poseA2, orientedBoxA);
  const boxB = orientedBox(colliderB, poseB, orientedBoxB);
  centerOffset.subVectors(boxB.center, boxA.center);
  let faceIsA = true;
  let faceIndex = -1;
  let faceSeparation = -Infinity;
  for (let side = 0; side < 2; side++) {
    const box = side === 0 ? boxA : boxB;
    for (let index = 0; index < 3; index++) {
      const separation = separationAlong(boxA, boxB, centerOffset, box.axes[index]);
      if (separation > margin)
        return;
      if (faceIndex === -1 || separation > faceSeparation) {
        faceIsA = side === 0;
        faceIndex = index;
        faceSeparation = separation;
      }
    }
  }
  const sizeTolerance = 0.01 * Math.min(boxA.halfExtents[0], boxA.halfExtents[1], boxA.halfExtents[2], boxB.halfExtents[0], boxB.halfExtents[1], boxB.halfExtents[2]);
  let edgeIndexA = -1;
  let edgeIndexB = -1;
  let edgeSeparation = -Infinity;
  for (let indexA = 0; indexA < 3; indexA++) {
    offsetInA[indexA] = centerOffset.dot(boxA.axes[indexA]);
    for (let indexB = 0; indexB < 3; indexB++)
      alignment[3 * indexA + indexB] = boxA.axes[indexA].dot(boxB.axes[indexB]);
  }
  for (let indexA = 0; indexA < 3; indexA++) {
    const nextA = (indexA + 1) % 3;
    const lastA = (indexA + 2) % 3;
    for (let indexB = 0; indexB < 3; indexB++) {
      const nextB = (indexB + 1) % 3;
      const lastB = (indexB + 2) % 3;
      const alongNext = -alignment[3 * lastA + indexB];
      const alongLast = alignment[3 * nextA + indexB];
      const length = Math.sqrt(alongNext * alongNext + alongLast * alongLast);
      if (length < 1e-6)
        continue;
      const reachA = boxA.halfExtents[nextA] * Math.abs(alongNext) + boxA.halfExtents[lastA] * Math.abs(alongLast);
      const reachB = boxB.halfExtents[nextB] * Math.abs(alignment[3 * indexA + lastB]) + boxB.halfExtents[lastB] * Math.abs(alignment[3 * indexA + nextB]);
      const separation = (Math.abs(offsetInA[nextA] * alongNext + offsetInA[lastA] * alongLast) - reachA - reachB) / length;
      if (separation > margin)
        return;
      if (edgeIndexA === -1 || separation > edgeSeparation) {
        edgeIndexA = indexA;
        edgeIndexB = indexB;
        edgeSeparation = separation;
      }
    }
  }
  if (edgeIndexA !== -1)
    bestEdgeAxis.crossVectors(boxA.axes[edgeIndexA], boxB.axes[edgeIndexB]).normalize();
  if (edgeIndexA !== -1 && edgeSeparation > faceSeparation + sizeTolerance) {
    edgeContact(boxA, boxB, edgeIndexA, edgeIndexB, bestEdgeAxis, edgeSeparation, contacts);
  } else if (faceIsA) {
    faceContacts(boxA, boxB, faceIndex, true, contacts, margin);
  } else {
    faceContacts(boxB, boxA, faceIndex, false, contacts, margin);
  }
}
function faceContacts(reference, incident, axisIndex, referenceIsA, contacts, margin) {
  toIncident.subVectors(incident.center, reference.center);
  referenceNormal.copy(reference.axes[axisIndex]);
  if (referenceNormal.dot(toIncident) < 0)
    referenceNormal.negate();
  referenceFaceCenter.copy(reference.center).addScaledVector(referenceNormal, reference.halfExtents[axisIndex]);
  let incidentAxis = 0;
  for (let index = 1; index < 3; index++) {
    if (Math.abs(incident.axes[index].dot(referenceNormal)) > Math.abs(incident.axes[incidentAxis].dot(referenceNormal)))
      incidentAxis = index;
  }
  incidentNormal.copy(incident.axes[incidentAxis]);
  if (incidentNormal.dot(referenceNormal) > 0)
    incidentNormal.negate();
  incidentFaceCenter.copy(incident.center).addScaledVector(incidentNormal, incident.halfExtents[incidentAxis]);
  const sideAxisFirst = incidentAxis === 0 ? 1 : 0;
  const sideAxisSecond = incidentAxis === 2 ? 1 : 2;
  sideFirst.copy(incident.axes[sideAxisFirst]).multiplyScalar(incident.halfExtents[sideAxisFirst]);
  sideSecond.copy(incident.axes[sideAxisSecond]).multiplyScalar(incident.halfExtents[sideAxisSecond]);
  let polygon = clipPool;
  let other = clipOtherPool;
  polygon[0].copy(incidentFaceCenter).add(sideFirst).add(sideSecond);
  polygon[1].copy(incidentFaceCenter).add(sideFirst).sub(sideSecond);
  polygon[2].copy(incidentFaceCenter).sub(sideFirst).sub(sideSecond);
  polygon[3].copy(incidentFaceCenter).sub(sideFirst).add(sideSecond);
  let count = 4;
  for (let sideAxis = 0; sideAxis < 3; sideAxis++) {
    if (sideAxis === axisIndex)
      continue;
    const sideNormal2 = reference.axes[sideAxis];
    const centerAlongSide = reference.center.dot(sideNormal2);
    const halfWidth = reference.halfExtents[sideAxis];
    count = clipInto(polygon, count, sideNormal2, centerAlongSide + halfWidth, other);
    [polygon, other] = [other, polygon];
    count = clipInto(polygon, count, negatedSideNormal.copy(sideNormal2).negate(), -centerAlongSide + halfWidth, other);
    [polygon, other] = [other, polygon];
  }
  normalFromBToA.copy(referenceNormal);
  if (referenceIsA)
    normalFromBToA.negate();
  const firstNew = contacts.length;
  for (let index = 0; index < count; index++) {
    const point2 = polygon[index];
    const separation = difference.subVectors(point2, referenceFaceCenter).dot(referenceNormal);
    if (separation > margin)
      continue;
    onReferenceFace.copy(point2).addScaledVector(referenceNormal, -separation);
    if (referenceIsA)
      addContact(contacts, onReferenceFace, point2, normalFromBToA, -separation);
    else
      addContact(contacts, point2, onReferenceFace, normalFromBToA, -separation);
  }
  if (contacts.length - firstNew > FACE_PATCH_POINTS) {
    facePatch.length = 0;
    for (let index = firstNew; index < contacts.length; index++)
      facePatch.push(contacts[index]);
    contacts.length = firstNew;
    reduceManifold(facePatch, FACE_PATCH_POINTS);
    for (const contact of facePatch)
      contacts.push(contact);
  }
}
function clipInto(polygon, count, normal, offset5, target) {
  let kept = 0;
  for (let index = 0; index < count; index++) {
    const current = polygon[index];
    const next = polygon[(index + 1) % count];
    const currentDistance = current.dot(normal) - offset5;
    const nextDistance = next.dot(normal) - offset5;
    if (currentDistance <= 0)
      target[kept++].copy(current);
    if (currentDistance * nextDistance < 0)
      target[kept++].copy(current).lerp(next, currentDistance / (currentDistance - nextDistance));
  }
  return kept;
}
function clipPolygon(polygon, normal, offset5) {
  const clipped = [];
  polygon.forEach((current, index) => {
    const next = polygon[(index + 1) % polygon.length];
    const currentDistance = current.dot(normal) - offset5;
    const nextDistance = next.dot(normal) - offset5;
    if (currentDistance <= 0)
      clipped.push(current);
    if (currentDistance * nextDistance < 0) {
      clipped.push(current.clone().lerp(next, currentDistance / (currentDistance - nextDistance)));
    }
  });
  return clipped;
}
function edgeContact(boxA, boxB, indexA, indexB, edgeAxisFound, separation, contacts) {
  const axis4 = edgeAxisFound;
  if (axis4.dot(centerOffset) < 0)
    axis4.negate();
  edgeMiddleA.copy(boxA.center);
  edgeMiddleB.copy(boxB.center);
  for (let index = 0; index < 3; index++) {
    if (index !== indexA)
      edgeMiddleA.addScaledVector(boxA.axes[index], Math.sign(boxA.axes[index].dot(axis4)) * boxA.halfExtents[index]);
    if (index !== indexB)
      edgeMiddleB.addScaledVector(boxB.axes[index], -Math.sign(boxB.axes[index].dot(axis4)) * boxB.halfExtents[index]);
  }
  closestPointsOnSegments(edgeMiddleA, boxA.axes[indexA], boxA.halfExtents[indexA], edgeMiddleB, boxB.axes[indexB], boxB.halfExtents[indexB], edgePointA, edgePointB);
  addContact(contacts, edgePointA, edgePointB, axis4.negate(), -separation);
}
var between = new Vector317();
var edgePointA = new Vector317();
var edgePointB = new Vector317();
function closestPointsOnSegments(middleA, directionA, halfLengthA, middleB, directionB, halfLengthB, targetA, targetB) {
  between.subVectors(middleA, middleB);
  const alignment2 = directionA.dot(directionB);
  const alongA = directionA.dot(between);
  const alongB = directionB.dot(between);
  const denominator = 1 - alignment2 * alignment2;
  let offsetA = denominator > 1e-12 ? (alignment2 * alongB - alongA) / denominator : 0;
  offsetA = MathUtils.clamp(offsetA, -halfLengthA, halfLengthA);
  let offsetB = MathUtils.clamp(alignment2 * offsetA + alongB, -halfLengthB, halfLengthB);
  offsetA = MathUtils.clamp(alignment2 * offsetB - alongA, -halfLengthA, halfLengthA);
  offsetB = MathUtils.clamp(alignment2 * offsetA + alongB, -halfLengthB, halfLengthB);
  targetA.copy(middleA).addScaledVector(directionA, offsetA);
  targetB.copy(middleB).addScaledVector(directionB, offsetB);
}
registerCollisionTest("sphere", "sphere", sphereSphere);
registerCollisionTest("sphere", "plane", spherePlane);
registerCollisionTest("box", "plane", boxPlane);
registerCollisionTest("sphere", "box", sphereBox);
registerCollisionTest("box", "box", boxBox);

// pkg-core/package/dist/javascript/collision/round.js
var ROUND_SIDE_SINE = 0.7;
var axis = new Vector318();
var planeNormal = new Vector318();
var across2 = new Vector318();
var sideways = new Vector318();
var ringCenter = new Vector318();
var point = new Vector318();
var localCenter2 = new Vector318();
var nearest = new Vector318();
var offset2 = new Vector318();
var onPlane = new Vector318();
var onSphere = new Vector318();
var outwardScratch = new Vector318();
var inverseRotation2 = new Matrix36();
var RING_DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];
var TIP_DIRECTIONS = [[0, 0]];
function ringsOf(collider) {
  const half = collider.height / 2;
  return collider instanceof CylinderCollider ? [
    [half, collider.radius],
    [-half, collider.radius]
  ] : [
    [half, 0],
    [-half, collider.radius]
  ];
}
function roundOnPlane(collider, pose, plane, planePose, contacts, margin) {
  plane.normal(planePose, planeNormal);
  axisAt(pose, axis);
  across2.copy(planeNormal).addScaledVector(axis, -planeNormal.dot(axis)).negate();
  if (across2.lengthSq() < 1e-12)
    across2.set(axis.y, axis.z, axis.x).cross(axis);
  across2.normalize();
  sideways.crossVectors(axis, across2);
  const planeHeight = planeNormal.dot(planePose.position);
  for (const [height, radius] of ringsOf(collider)) {
    ringCenter.copy(pose.position).addScaledVector(axis, height);
    const directions = radius === 0 ? TIP_DIRECTIONS : RING_DIRECTIONS;
    for (const [alongAcross, alongSideways] of directions) {
      point.copy(ringCenter).addScaledVector(across2, radius * alongAcross).addScaledVector(sideways, radius * alongSideways);
      const above = planeNormal.dot(point) - planeHeight;
      if (above >= margin)
        continue;
      contacts.push(contactPoint(point, onPlane.copy(point).addScaledVector(planeNormal, -above), planeNormal, -above));
    }
  }
}
function sphereCylinder(sphere, spherePose, cylinder, cylinderPose, contacts, margin) {
  const inverse2 = inverseRotation2.copy(cylinderPose.rotation).transpose();
  localCenter2.subVectors(spherePose.position, cylinderPose.position).applyMatrix3(inverse2);
  const half = cylinder.height / 2;
  const radial = Math.hypot(localCenter2.x, localCenter2.z);
  const outward = outwardScratch;
  let depth;
  if (radial <= cylinder.radius && Math.abs(localCenter2.y) <= half) {
    const throughSide = cylinder.radius - radial;
    const throughEnd = half - Math.abs(localCenter2.y);
    if (throughSide < throughEnd && radial > 1e-12) {
      outward.set(localCenter2.x / radial, 0, localCenter2.z / radial);
      nearest.set(outward.x * cylinder.radius, localCenter2.y, outward.z * cylinder.radius);
      depth = sphere.radius + throughSide;
    } else {
      outward.set(0, Math.sign(localCenter2.y) || 1, 0);
      nearest.set(localCenter2.x, outward.y * half, localCenter2.z);
      depth = sphere.radius + throughEnd;
    }
  } else {
    const shrink = radial > cylinder.radius ? cylinder.radius / radial : 1;
    nearest.set(localCenter2.x * shrink, Math.min(Math.max(localCenter2.y, -half), half), localCenter2.z * shrink);
    outward.subVectors(localCenter2, nearest);
    const distance = outward.length();
    if (distance >= sphere.radius + margin || distance < 1e-12)
      return;
    outward.divideScalar(distance);
    depth = sphere.radius - distance;
  }
  const normal = outward.applyMatrix3(cylinderPose.rotation);
  const pointB4 = nearest.applyMatrix3(cylinderPose.rotation).add(cylinderPose.position);
  contacts.push(contactPoint(onSphere.copy(spherePose.position).addScaledVector(normal, -sphere.radius), pointB4, normal, depth));
}
function standInFor(collider) {
  return collider instanceof CylinderCollider || collider instanceof ConeCollider ? collider.hull : collider;
}
function viaHulls(colliderA, poseA2, colliderB, poseB, contacts, margin) {
  collide(standInFor(colliderA), poseA2, standInFor(colliderB), poseB, contacts, margin);
}
function registerRoundCollisionTests() {
  registerCollisionTest("cylinder", "plane", roundOnPlane);
  registerCollisionTest("cone", "plane", roundOnPlane);
  registerCollisionTest("sphere", "cylinder", sphereCylinder);
  registerCollisionTest("sphere", "cone", viaHulls);
  for (const other of ["box", "convex", "capsule", "cylinder", "cone"])
    registerCollisionTest("cylinder", other, viaHulls);
  for (const other of ["box", "convex", "capsule", "cone"])
    registerCollisionTest("cone", other, viaHulls);
}
function roundingAt(collider, pose, contactPoint2, outward) {
  if (collider instanceof SphereCollider)
    return { center: pose.position.clone(), reach: outward.clone().multiplyScalar(collider.radius) };
  if (!(collider instanceof CapsuleCollider || collider instanceof CylinderCollider || collider instanceof ConeCollider))
    return void 0;
  axisAt(pose, axis);
  const half = collider instanceof CapsuleCollider ? collider.length / 2 : collider.height / 2;
  const alongAxis = Math.min(Math.max(offset2.subVectors(contactPoint2, pose.position).dot(axis), -half), half);
  const center2 = pose.position.clone().addScaledVector(axis, alongAxis);
  if (collider instanceof CapsuleCollider)
    return { center: center2, reach: outward.clone().multiplyScalar(collider.radius) };
  across2.copy(outward).addScaledVector(axis, -outward.dot(axis));
  const sine = across2.length();
  if (sine < ROUND_SIDE_SINE)
    return void 0;
  const reach = offset2.subVectors(contactPoint2, center2).dot(across2) / (sine * sine);
  return { center: contactPoint2.clone().addScaledVector(outward, -reach), reach: outward.clone().multiplyScalar(reach) };
}
var RIM_TILT_SINE = 0.01;
var rimCenter = new Vector318();
var rimPoint = new Vector318();
function rimAt(collider, pose, contactPoint2, outward) {
  if (!(collider instanceof CylinderCollider || collider instanceof ConeCollider))
    return void 0;
  axisAt(pose, axis);
  across2.copy(outward).addScaledVector(axis, -outward.dot(axis));
  const sine = across2.length();
  if (sine < RIM_TILT_SINE)
    return void 0;
  across2.divideScalar(sine);
  for (const [height, radius] of ringsOf(collider)) {
    if (radius === 0)
      continue;
    rimCenter.copy(pose.position).addScaledVector(axis, height);
    rimPoint.copy(rimCenter).addScaledVector(across2, radius);
    if (rimPoint.distanceToSquared(contactPoint2) <= (1e-6 * radius) ** 2)
      return { center: rimCenter.clone(), radius, axis: axis.clone(), sine };
  }
  return void 0;
}
function rollingRadius(collider) {
  if (collider instanceof SphereCollider || collider instanceof CapsuleCollider || collider instanceof CylinderCollider)
    return collider.radius;
  if (collider instanceof ConeCollider)
    return collider.radius / 2;
  return void 0;
}

// pkg-core/package/dist/javascript/collision/contactAnchors.js
var colliderPose = { position: new Vector319(), quaternion: new Quaternion7(), rotation: new Matrix37() };
function anchorFor(body, collider, worldPoint3, outward) {
  collider.poseIn(body, colliderPose);
  const rounding = roundingAt(collider, colliderPose, worldPoint3, outward);
  if (rounding) {
    const reach = rounding.reach.length();
    return new SphereSurfaceAnchor(body, body.worldToLocal(rounding.center), reach, reach > 0 ? rounding.reach.divideScalar(reach) : outward);
  }
  const rim = rimAt(collider, colliderPose, worldPoint3, outward);
  if (rim)
    return new RimAnchor(body, body.worldToLocal(rim.center.clone()), body.worldToLocal(rim.center.clone().add(rim.axis)), rim.radius, outward.clone());
  return new MaterialAnchor(body, body.worldToLocal(worldPoint3.clone()));
}
var MaterialAnchor = class {
  body;
  localPoint;
  constructor(body, localPoint2) {
    this.body = body;
    this.localPoint = localPoint2;
  }
  current(target) {
    return this.body.pointToWorld(this.localPoint, target);
  }
  materialMotion(start2, now) {
    pointAtSubstepStart(this.body, this.localPoint, start2);
    this.current(now);
  }
};
var SphereSurfaceAnchor = class {
  body;
  localCenter;
  radius;
  outward;
  constructor(body, localCenter4, radius, outward) {
    this.body = body;
    this.localCenter = localCenter4;
    this.radius = radius;
    this.outward = outward;
  }
  current(target) {
    return this.body.pointToWorld(this.localCenter, target).addScaledVector(this.outward, this.radius);
  }
  materialMotion(start2, now) {
    pointAtSubstepStart(this.body, this.localCenter, start2).addScaledVector(this.outward, this.radius);
    materialPointNow(this.body, start2, now);
  }
};
var rimCenter2 = new Vector319();
var rimAxis = new Vector319();
var RimAnchor = class {
  body;
  localCenter;
  localAxisEnd;
  radius;
  outward;
  constructor(body, localCenter4, localAxisEnd, radius, outward) {
    this.body = body;
    this.localCenter = localCenter4;
    this.localAxisEnd = localAxisEnd;
    this.radius = radius;
    this.outward = outward;
  }
  current(target) {
    this.body.pointToWorld(this.localCenter, rimCenter2);
    rimAxis.subVectors(this.body.pointToWorld(this.localAxisEnd, rimAxis), rimCenter2);
    return this.rimPoint(rimCenter2, rimAxis, target);
  }
  materialMotion(start2, now) {
    pointAtSubstepStart(this.body, this.localCenter, rimCenter2);
    rimAxis.subVectors(pointAtSubstepStart(this.body, this.localAxisEnd, rimAxis), rimCenter2);
    this.rimPoint(rimCenter2, rimAxis, start2);
    materialPointNow(this.body, start2, now);
  }
  rimPoint(center2, axis4, target) {
    target.copy(this.outward).addScaledVector(axis4, -this.outward.dot(axis4));
    const length = target.length();
    return length < 1e-9 ? target.copy(center2) : target.multiplyScalar(this.radius / length).add(center2);
  }
};

// pkg-core/package/dist/javascript/collision/ContactConstraint.js
var pointA = new Vector320();
var pointB = new Vector320();
var startA = new Vector320();
var startB = new Vector320();
var nowA = new Vector320();
var nowB = new Vector320();
var relativeMotion = new Vector320();
var motionB = new Vector320();
var tangent = new Vector320();
var velocityA = new Vector320();
var velocityB = new Vector320();
var impulse = new Vector320();
var rollingSpin = new Vector320();
var rollingImpulse = new Vector320();
var turnA = new Vector320();
var turnB = new Vector320();
var ContactConstraint = class {
  bodyA;
  bodyB;
  colliderA;
  colliderB;
  point = new Vector320();
  normal;
  depth;
  /** Impulse along the normal on the current substep. */
  normalImpulse = 0;
  /** Impulse along the normal summed over the step so far. */
  stepImpulse = 0;
  anchorA;
  anchorB;
  worldPointA = new Vector320();
  worldPointB = new Vector320();
  /** Coulomb coefficient for this pair of colliders. */
  friction;
  restitution;
  /** Rolling resistance times the radius of the round collider that rolls: the most torque per unit of normal force. */
  rollingTorqueArm;
  /** Speed along the normal when the contact first touched, for restitution. */
  normalSpeedBefore;
  touched = false;
  /** Both bodies' generalized inverse masses along the normal, worked out once for the step. */
  normalInverseMass;
  /** Positional impulse along the normal on this substep; 0 if the contact didn't push. */
  substepCorrection = 0;
  /** The slide slideImpulse last measured, kept for removeSlide to use when nothing has moved since. */
  measuredDirection = new Vector320();
  measuredSlide = 0;
  measuredInverseMass = 0;
  slideIsFresh = false;
  constructor(bodyA, bodyB, colliderA, colliderB, contactPoint2) {
    this.bodyA = bodyA;
    this.bodyB = bodyB;
    this.colliderA = colliderA;
    this.colliderB = colliderB;
    this.normal = contactPoint2.normal.clone();
    this.depth = contactPoint2.depth;
    this.anchorA = anchorFor(bodyA, colliderA, contactPoint2.pointA, this.normal.clone().negate());
    this.anchorB = anchorFor(bodyB, colliderB, contactPoint2.pointB, this.normal);
    this.friction = Math.sqrt(colliderA.friction * colliderB.friction);
    this.restitution = Math.max(colliderA.restitution, colliderB.restitution);
    this.rollingTorqueArm = Math.max(colliderA.rollingResistance, colliderB.rollingResistance) * (rollingRadius(colliderA) ?? rollingRadius(colliderB) ?? 0);
    this.normalSpeedBefore = this.relativeVelocity(contactPoint2.pointA, contactPoint2.pointB).dot(this.normal);
    this.normalInverseMass = this.inverseMassAlong(this.normal, contactPoint2.pointA, contactPoint2.pointB);
  }
  /** Forgets what the contact did on the previous substep. */
  beginSubstep() {
    this.substepCorrection = 0;
    this.normalImpulse = 0;
  }
  /** Pushes the bodies apart along the normal until they no longer overlap at this contact. */
  separate(substep) {
    this.anchorA.current(pointA);
    this.anchorB.current(pointB);
    const depth = relativeMotion.subVectors(pointB, pointA).dot(this.normal);
    if (depth <= 0)
      return;
    if (!this.touched) {
      this.touched = true;
      this.normalSpeedBefore = this.relativeVelocity(pointA, pointB).dot(this.normal);
    }
    this.substepCorrection += correctPosition({ bodyA: this.bodyA, pointA, bodyB: this.bodyB, pointB, direction: this.normal, error: -depth, inverseMass: this.normalInverseMass }, substep);
    this.point.addVectors(pointA, pointB).multiplyScalar(0.5);
  }
  /** Positional impulse along the normal on this substep, in kg·m; 0 if the contact didn't push. */
  get normalCorrection() {
    return this.substepCorrection;
  }
  /** Writes the point midway between where the contact is on the two bodies now. */
  midpoint(target) {
    this.anchorA.current(pointA);
    this.anchorB.current(pointB);
    return target.addVectors(pointA, pointB).multiplyScalar(0.5);
  }
  /** The positional impulse it would take to undo how far the touching points slid along each other this substep. */
  slideImpulse() {
    this.measuredSlide = this.measureSlide();
    this.measuredInverseMass = this.measuredSlide === 0 ? 0 : this.inverseMassAlong(tangent, pointA, pointB);
    this.measuredDirection.copy(tangent);
    this.slideIsFresh = true;
    return this.measuredInverseMass === 0 ? 0 : this.measuredSlide / this.measuredInverseMass;
  }
  /**
   * Static friction, once its patch has found it can hold: puts the touching points back where
   * they started. Reuses the slide slideImpulse just measured if nothing has moved since.
   */
  removeSlide(substep) {
    if (this.substepCorrection <= 0)
      return;
    if (this.slideIsFresh) {
      this.slideIsFresh = false;
      if (this.measuredInverseMass === 0)
        return;
      this.anchorA.current(pointA);
      this.anchorB.current(pointB);
      correctPosition({ bodyA: this.bodyA, pointA, bodyB: this.bodyB, pointB, direction: this.measuredDirection, error: this.measuredSlide, inverseMass: this.measuredInverseMass }, substep);
      return;
    }
    const slide2 = this.measureSlide();
    if (slide2 === 0)
      return;
    correctPosition({ bodyA: this.bodyA, pointA, bodyB: this.bodyB, pointB, direction: tangent, error: slide2 }, substep);
  }
  /**
   * Sets the speed along the normal: bouncing back with a share of the impact speed, or, for
   * slow contacts (about as fast as gravity accelerates things in two substeps), none at all.
   */
  settleNormalSpeed(substep, gravityStrength) {
    if (this.substepCorrection <= 0)
      return;
    this.normalImpulse = this.substepCorrection / substep;
    this.anchorA.current(this.worldPointA);
    this.anchorB.current(this.worldPointB);
    pointA.copy(this.worldPointA);
    pointB.copy(this.worldPointB);
    const normalSpeed = this.relativeVelocity(pointA, pointB).dot(this.normal);
    const restitution = Math.abs(this.normalSpeedBefore) > 2 * gravityStrength * substep ? this.restitution : 0;
    const targetSpeed = Math.max(-restitution * this.normalSpeedBefore, 0);
    if (this.normalInverseMass === 0)
      return;
    const speedImpulse = (targetSpeed - normalSpeed) / this.normalInverseMass;
    this.applyVelocityImpulse(impulse.copy(this.normal).multiplyScalar(speedImpulse));
    this.normalImpulse = Math.max(0, this.normalImpulse + speedImpulse);
  }
  /** Sliding friction: an impulse against the sliding, at most friction × the net normal impulse. */
  resistSliding() {
    if (this.normalImpulse <= 0)
      return;
    pointA.copy(this.worldPointA);
    pointB.copy(this.worldPointB);
    const relative2 = this.relativeVelocity(pointA, pointB);
    tangent.copy(relative2).addScaledVector(this.normal, -relative2.dot(this.normal));
    const tangentSpeed = tangent.length();
    if (tangentSpeed < 1e-9)
      return;
    tangent.divideScalar(tangentSpeed);
    const inverseMass = this.inverseMassAlong(tangent);
    if (inverseMass === 0)
      return;
    const frictionImpulse = Math.min(this.friction * this.normalImpulse, tangentSpeed / inverseMass);
    this.applyVelocityImpulse(impulse.copy(tangent).multiplyScalar(-frictionImpulse));
  }
  /**
   * How far the touching material points slid along each other this substep. Leaves the points
   * where the contact is now in `pointA` and `pointB`, and the direction of the slide in `tangent`.
   */
  measureSlide() {
    this.anchorA.current(pointA);
    this.anchorB.current(pointB);
    this.anchorA.materialMotion(startA, nowA);
    this.anchorB.materialMotion(startB, nowB);
    motionB.subVectors(nowB, startB);
    relativeMotion.subVectors(nowA, startA).sub(motionB);
    relativeMotion.addScaledVector(this.normal, -relativeMotion.dot(this.normal));
    const slide2 = relativeMotion.length();
    if (slide2 < 1e-12)
      return 0;
    tangent.copy(relativeMotion).divideScalar(slide2);
    return slide2;
  }
  /**
   * Holds the bodies from rolling over each other, or spinning on the spot, this substep if
   * rolling resistance can: turns them back by how far they turned, when that takes less torque
   * than the rolling resistance times the radius times the normal correction. The rolling
   * counterpart of static friction.
   */
  holdRolling() {
    if (this.rollingTorqueArm === 0 || this.substepCorrection <= 0)
      return;
    rotationSinceSubstepStart(this.bodyA, turnA);
    rotationSinceSubstepStart(this.bodyB, turnB);
    rollingSpin.subVectors(turnA, turnB);
    const angle = rollingSpin.length();
    if (angle < 1e-12)
      return;
    rollingSpin.divideScalar(angle);
    const inverseInertia = angularInverseMass(this.bodyA, rollingSpin) + angularInverseMass(this.bodyB, rollingSpin);
    if (inverseInertia === 0)
      return;
    const angularImpulse2 = angle / inverseInertia;
    if (angularImpulse2 > this.rollingTorqueArm * this.substepCorrection)
      return;
    applyAngularPositionalImpulse(this.bodyA, rollingImpulse.copy(rollingSpin).multiplyScalar(-angularImpulse2));
    applyAngularPositionalImpulse(this.bodyB, rollingImpulse.negate());
  }
  /**
   * Rolling resistance: an angular impulse against the two bodies rolling over each other or
   * spinning on the spot, at most the rolling resistance times the radius times the net normal
   * impulse. A real contact is a small patch, which resists both; a ball that only spun would
   * otherwise never come to rest.
   */
  resistRolling() {
    if (this.rollingTorqueArm === 0 || this.normalImpulse <= 0)
      return;
    rollingSpin.subVectors(this.bodyA.angularVelocity, this.bodyB.angularVelocity);
    const spin = rollingSpin.length();
    if (spin < 1e-9)
      return;
    rollingSpin.divideScalar(spin);
    const inverseInertia = angularInverseMass(this.bodyA, rollingSpin) + angularInverseMass(this.bodyB, rollingSpin);
    if (inverseInertia === 0)
      return;
    const angularImpulse2 = Math.min(spin / inverseInertia, this.rollingTorqueArm * this.normalImpulse);
    applyAngularVelocityImpulse(this.bodyA, rollingImpulse.copy(rollingSpin).multiplyScalar(-angularImpulse2));
    applyAngularVelocityImpulse(this.bodyB, rollingImpulse.negate());
  }
  relativeVelocity(worldPointA, worldPointB) {
    this.bodyA.pointVelocity(worldPointA, velocityA);
    this.bodyB.pointVelocity(worldPointB, velocityB);
    return velocityA.sub(velocityB);
  }
  inverseMassAlong(direction2, worldPointA = pointA, worldPointB = pointB) {
    return generalizedInverseMass(this.bodyA, worldPointA, direction2) + generalizedInverseMass(this.bodyB, worldPointB, direction2);
  }
  /** Adds this substep's normal impulse to the step's total; call once each substep is solved. */
  accumulateImpulse() {
    this.stepImpulse += this.normalImpulse;
  }
  /** What the contact did over the step, reported with the bodies the solver bodies stand for. */
  report() {
    return {
      bodyA: this.bodyA.source,
      bodyB: this.bodyB.source,
      colliderA: this.colliderA,
      colliderB: this.colliderB,
      point: this.point.clone(),
      normal: this.normal.clone(),
      depth: this.depth,
      normalImpulse: this.stepImpulse
    };
  }
  applyVelocityImpulse(impulseOnA) {
    applyVelocityImpulse(this.bodyA, impulseOnA, pointA);
    applyVelocityImpulse(this.bodyB, impulseOnA.negate(), pointB);
  }
};

// pkg-core/package/dist/javascript/collision/ContactPatch.js
import { Vector3 as Vector321 } from "three";
var midpoint = new Vector321();
var center = new Vector321();
var offsetFromCenter = new Vector321();
var localCenter3 = new Vector321();
var startA2 = new Vector321();
var startB2 = new Vector321();
var slide = new Vector321();
var slideDirection = new Vector321();
var turnA2 = new Vector321();
var turnB2 = new Vector321();
var ContactPatch = class {
  bodyA;
  bodyB;
  contacts;
  constructor(bodyA, bodyB, contacts) {
    this.bodyA = bodyA;
    this.bodyB = bodyB;
    this.contacts = contacts;
  }
  /** Whether static friction can hold the patch still over this substep. Call after the normals are solved. */
  canHold() {
    let totalNormal = 0;
    let pushing;
    let pushingCount = 0;
    for (const contact of this.contacts) {
      if (contact.normalCorrection <= 0)
        continue;
      totalNormal += contact.normalCorrection;
      pushing = contact;
      pushingCount++;
    }
    if (!pushing)
      return false;
    const frictionLimit = pushing.friction * totalNormal;
    if (pushingCount === 1)
      return pushing.slideImpulse() <= frictionLimit;
    return this.slideImpulse(totalNormal) / frictionLimit + this.twistShare(totalNormal, frictionLimit) <= 1;
  }
  /** Puts every touching point back where it started this substep. Call right after canHold, or on later passes. */
  removeSlide(substep) {
    for (const contact of this.contacts)
      contact.removeSlide(substep);
  }
  /**
   * The positional impulse that would stop the slide at the patch's centre of pressure, where the
   * normal force acts on average. Leaves that centre in `center`.
   */
  slideImpulse(totalNormal) {
    center.set(0, 0, 0);
    for (const contact of this.contacts) {
      if (contact.normalCorrection > 0)
        center.addScaledVector(contact.midpoint(midpoint), contact.normalCorrection / totalNormal);
    }
    const normal = this.contacts[0].normal;
    slide.subVectors(this.startOfMaterialPoint(this.bodyB, startB2), this.startOfMaterialPoint(this.bodyA, startA2));
    slide.addScaledVector(normal, -slide.dot(normal));
    const distance = slide.length();
    if (distance < 1e-12)
      return 0;
    slideDirection.copy(slide).divideScalar(distance);
    const inverseMass = generalizedInverseMass(this.bodyA, center, slideDirection) + generalizedInverseMass(this.bodyB, center, slideDirection);
    return inverseMass === 0 ? 0 : distance / inverseMass;
  }
  /**
   * How much of the friction limit stopping the patch from twisting about its normal would take:
   * the angular impulse needed, over μ times each point's normal force times its distance from the
   * centre of pressure. Uses `center` from slideImpulse.
   */
  twistShare(totalNormal, frictionLimit) {
    const normal = this.contacts[0].normal;
    let twistLimit = 0;
    for (const contact of this.contacts) {
      if (contact.normalCorrection <= 0)
        continue;
      offsetFromCenter.subVectors(contact.midpoint(midpoint), center);
      offsetFromCenter.addScaledVector(normal, -offsetFromCenter.dot(normal));
      twistLimit += frictionLimit * contact.normalCorrection * offsetFromCenter.length() / totalNormal;
    }
    const twist = rotationSinceSubstepStart(this.bodyA, turnA2).dot(normal) - rotationSinceSubstepStart(this.bodyB, turnB2).dot(normal);
    const inverseInertia = angularInverseMass(this.bodyA, normal) + angularInverseMass(this.bodyB, normal);
    if (twist === 0 || inverseInertia === 0 || twistLimit === 0)
      return 0;
    return Math.abs(twist) / inverseInertia / twistLimit;
  }
  /** Where the material point of `body` now at `center` was when the substep began. */
  startOfMaterialPoint(body, target) {
    return pointAtSubstepStart(body, body.worldToLocal(localCenter3.copy(center)), target);
  }
};

// pkg-core/package/dist/javascript/collision/capsule.js
import { MathUtils as MathUtils2, Matrix3 as Matrix38, Quaternion as Quaternion9, Vector3 as Vector324 } from "three";

// pkg-core/package/dist/javascript/collision/convex.js
import { Quaternion as Quaternion8, Vector3 as Vector323 } from "three";

// pkg-core/package/dist/javascript/collision/gjk.js
import { Vector3 as Vector322 } from "three";
var MAX_ITERATIONS = 64;
var RELATIVE_TOLERANCE = 1e-14;
var localDirection = new Vector322();
var nearer = new Vector322();
function supportShapeOf(collider, pose) {
  const center2 = pose.position.clone();
  if (collider instanceof SphereCollider)
    return { center: center2, radius: collider.radius, support: (_direction, target) => target.copy(center2) };
  if (collider instanceof CapsuleCollider) {
    const axis4 = new Vector322().setFromMatrix3Column(pose.rotation, 1).multiplyScalar(collider.length / 2);
    return { center: center2, radius: collider.radius, support: (direction2, target) => target.copy(center2).addScaledVector(axis4, direction2.dot(axis4) >= 0 ? 1 : -1) };
  }
  const rotation2 = pose.rotation.clone();
  const inverse2 = rotation2.clone().transpose();
  const toWorld = (local, target) => target.copy(local).applyMatrix3(rotation2).add(center2);
  if (collider instanceof BoxCollider) {
    const half = collider.halfExtents.clone();
    return {
      center: center2,
      radius: 0,
      support: (direction2, target) => {
        localDirection.copy(direction2).applyMatrix3(inverse2);
        return toWorld(localDirection.set(Math.sign(localDirection.x) * half.x || half.x, Math.sign(localDirection.y) * half.y || half.y, Math.sign(localDirection.z) * half.z || half.z), target);
      }
    };
  }
  if (collider instanceof ConvexCollider) {
    const placed = place(collider, pose);
    const vertices = placed.vertices;
    return { center: placed.center.clone(), radius: 0, support: (direction2, target) => target.copy(furthest(vertices, direction2)) };
  }
  if (collider instanceof CylinderCollider || collider instanceof ConeCollider) {
    const half = collider.height / 2;
    const isCone = collider instanceof ConeCollider;
    const coreCenter = isCone ? toWorld(new Vector322(0, -half / 2, 0), new Vector322()) : center2;
    return {
      center: coreCenter,
      radius: 0,
      support: (direction2, target) => {
        localDirection.copy(direction2).applyMatrix3(inverse2);
        const across3 = Math.hypot(localDirection.x, localDirection.z);
        const rimX = across3 > 1e-12 ? collider.radius * localDirection.x / across3 : collider.radius;
        const rimZ = across3 > 1e-12 ? collider.radius * localDirection.z / across3 : 0;
        if (isCone) {
          const tipReach = localDirection.y * half;
          const rimReach = rimX * localDirection.x + rimZ * localDirection.z - localDirection.y * half;
          return toWorld(tipReach >= rimReach ? localDirection.set(0, half, 0) : localDirection.set(rimX, -half, rimZ), target);
        }
        return toWorld(localDirection.set(rimX, localDirection.y >= 0 ? half : -half, rimZ), target);
      }
    };
  }
  return void 0;
}
function triangleShape(first, second, third) {
  const corners = [first.clone(), second.clone(), third.clone()];
  return { center: new Vector322().add(first).add(second).add(third).divideScalar(3), radius: 0, support: (direction2, target) => target.copy(furthest(corners, direction2)) };
}
function furthest(points, direction2) {
  let best = points[0];
  let bestReach = best.dot(direction2);
  for (let index = 1; index < points.length; index++) {
    const reach = points[index].dot(direction2);
    if (reach > bestReach) {
      best = points[index];
      bestReach = reach;
    }
  }
  return best;
}
function shapeDistance(shapeA, shapeB) {
  const toward = new Vector322().subVectors(shapeA.center, shapeB.center);
  if (toward.lengthSq() < 1e-24)
    toward.set(1, 0, 0);
  let simplex = [];
  let weights = [];
  const closest = toward.clone();
  const searchDirection = new Vector322();
  let overlapping = false;
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    searchDirection.copy(closest).negate();
    const onA = shapeA.support(searchDirection, new Vector322()).clone();
    const onB = shapeB.support(closest, new Vector322()).clone();
    const difference2 = new Vector322().subVectors(onA, onB);
    const closestSquared = closest.lengthSq();
    if (simplex.length > 0 && closestSquared - closest.dot(difference2) <= RELATIVE_TOLERANCE * closestSquared)
      break;
    if (simplex.some((point2) => point2.difference.distanceToSquared(difference2) < 1e-24))
      break;
    const reduced = nearestToOrigin([...simplex, { difference: difference2, onA, onB }]);
    nearer.set(0, 0, 0);
    reduced.simplex.forEach((point2, index) => nearer.addScaledVector(point2.difference, reduced.weights[index]));
    if (simplex.length > 0 && reduced.simplex.length < 4 && nearer.lengthSq() >= closestSquared)
      break;
    simplex = reduced.simplex;
    weights = reduced.weights;
    closest.copy(nearer);
    if (simplex.length === 4 || closest.lengthSq() < 1e-24) {
      overlapping = true;
      break;
    }
  }
  const coreDistance = overlapping ? 0 : closest.length();
  const pointA4 = new Vector322();
  const pointB4 = new Vector322();
  simplex.forEach((point2, index) => {
    pointA4.addScaledVector(point2.onA, weights[index]);
    pointB4.addScaledVector(point2.onB, weights[index]);
  });
  const normal = coreDistance > 0 ? closest.clone().divideScalar(coreDistance) : new Vector322(0, 1, 0);
  pointA4.addScaledVector(normal, -shapeA.radius);
  pointB4.addScaledVector(normal, shapeB.radius);
  const distance = coreDistance - shapeA.radius - shapeB.radius;
  return { distance: Math.max(distance, 0), pointA: pointA4, pointB: pointB4, normal, overlapping: overlapping || distance <= 0 };
}
function nearestToOrigin(simplex) {
  if (simplex.length === 1)
    return { simplex, weights: [1] };
  if (simplex.length === 2)
    return nearestOnSegment(simplex[0], simplex[1]);
  if (simplex.length === 3)
    return nearestOnTriangle(simplex[0], simplex[1], simplex[2]);
  return nearestOnTetrahedron(simplex);
}
function nearestOnSegment(first, second) {
  const along = new Vector322().subVectors(second.difference, first.difference);
  const lengthSquared = along.lengthSq();
  const fraction = lengthSquared > 0 ? -first.difference.dot(along) / lengthSquared : 0;
  if (fraction <= 0)
    return { simplex: [first], weights: [1] };
  if (fraction >= 1)
    return { simplex: [second], weights: [1] };
  return { simplex: [first, second], weights: [1 - fraction, fraction] };
}
function nearestOnTriangle(first, second, third) {
  const firstPoint = first.difference;
  const secondPoint = second.difference;
  const thirdPoint = third.difference;
  const firstToSecond = new Vector322().subVectors(secondPoint, firstPoint);
  const firstToThird = new Vector322().subVectors(thirdPoint, firstPoint);
  const fromFirst2 = firstPoint.clone().negate();
  const firstAlongSecond = firstToSecond.dot(fromFirst2);
  const firstAlongThird = firstToThird.dot(fromFirst2);
  if (firstAlongSecond <= 0 && firstAlongThird <= 0)
    return { simplex: [first], weights: [1] };
  const fromSecond2 = secondPoint.clone().negate();
  const secondAlongSecond = firstToSecond.dot(fromSecond2);
  const secondAlongThird = firstToThird.dot(fromSecond2);
  if (secondAlongSecond >= 0 && secondAlongThird <= secondAlongSecond)
    return { simplex: [second], weights: [1] };
  const regionFirstSecond = firstAlongSecond * secondAlongThird - secondAlongSecond * firstAlongThird;
  if (regionFirstSecond <= 0 && firstAlongSecond >= 0 && secondAlongSecond <= 0) {
    const fraction = firstAlongSecond / (firstAlongSecond - secondAlongSecond);
    return { simplex: [first, second], weights: [1 - fraction, fraction] };
  }
  const fromThird2 = thirdPoint.clone().negate();
  const thirdAlongSecond = firstToSecond.dot(fromThird2);
  const thirdAlongThird = firstToThird.dot(fromThird2);
  if (thirdAlongThird >= 0 && thirdAlongSecond <= thirdAlongThird)
    return { simplex: [third], weights: [1] };
  const regionFirstThird = thirdAlongSecond * firstAlongThird - firstAlongSecond * thirdAlongThird;
  if (regionFirstThird <= 0 && firstAlongThird >= 0 && thirdAlongThird <= 0) {
    const fraction = firstAlongThird / (firstAlongThird - thirdAlongThird);
    return { simplex: [first, third], weights: [1 - fraction, fraction] };
  }
  const regionSecondThird = secondAlongSecond * thirdAlongThird - thirdAlongSecond * secondAlongThird;
  if (regionSecondThird <= 0 && secondAlongThird - secondAlongSecond >= 0 && thirdAlongSecond - thirdAlongThird >= 0) {
    const fraction = (secondAlongThird - secondAlongSecond) / (secondAlongThird - secondAlongSecond + (thirdAlongSecond - thirdAlongThird));
    return { simplex: [second, third], weights: [1 - fraction, fraction] };
  }
  const total = regionSecondThird + regionFirstThird + regionFirstSecond;
  if (total <= 0)
    return nearestOnSegment(first, second);
  return { simplex: [first, second, third], weights: [regionSecondThird / total, regionFirstThird / total, regionFirstSecond / total] };
}
function nearestOnTetrahedron(simplex) {
  let best;
  let bestDistance = Infinity;
  const faces = [
    [0, 1, 2, 3],
    [0, 2, 3, 1],
    [0, 3, 1, 2],
    [1, 3, 2, 0]
  ];
  for (const [first, second, third, opposite] of faces) {
    if (!originOutsideFace(simplex[first].difference, simplex[second].difference, simplex[third].difference, simplex[opposite].difference))
      continue;
    const candidate2 = nearestOnTriangle(simplex[first], simplex[second], simplex[third]);
    const point2 = new Vector322();
    candidate2.simplex.forEach((corner2, index) => point2.addScaledVector(corner2.difference, candidate2.weights[index]));
    const distance = point2.lengthSq();
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate2;
    }
  }
  return best ?? { simplex, weights: [0.25, 0.25, 0.25, 0.25] };
}
function originOutsideFace(first, second, third, opposite) {
  const normal = new Vector322().subVectors(second, first).cross(new Vector322().subVectors(third, first));
  const originSide = -normal.dot(first);
  const oppositeSide = normal.dot(new Vector322().subVectors(opposite, first));
  if (Math.abs(oppositeSide) < 1e-18)
    return true;
  return originSide * oppositeSide < 0;
}

// pkg-core/package/dist/javascript/collision/convex.js
var tablesOfHull = /* @__PURE__ */ new WeakMap();
function tablesOf(hull) {
  let tables = tablesOfHull.get(hull);
  if (tables)
    return tables;
  const lists = hull.vertices.map(() => []);
  for (const [tail, head] of hull.edges) {
    if (!lists[tail].includes(head))
      lists[tail].push(head);
    if (!lists[head].includes(tail))
      lists[head].push(tail);
  }
  const neighbourStarts = new Int32Array(lists.length + 1);
  lists.forEach((list, index) => neighbourStarts[index + 1] = neighbourStarts[index] + list.length);
  tables = { neighbourStarts, neighbours: Int32Array.from(lists.flat()), edgeFaces: Int32Array.from(hull.edgeFaces.flat()) };
  tablesOfHull.set(hull, tables);
  return tables;
}
var placementsByOwner = /* @__PURE__ */ new WeakMap();
var placementsOfNoOwner = /* @__PURE__ */ new WeakMap();
function place(hull, pose) {
  let placements = placementsOfNoOwner;
  if (pose.owner) {
    placements = placementsByOwner.get(pose.owner) ?? /* @__PURE__ */ new WeakMap();
    placementsByOwner.set(pose.owner, placements);
  }
  const cached = placements.get(hull);
  if (cached && cached.position.equals(pose.position) && cached.quaternion.equals(pose.quaternion))
    return cached.placed;
  if (cached && pose.owner) {
    placeInto(cached.placed, pose);
    cached.position.copy(pose.position);
    cached.quaternion.copy(pose.quaternion);
    return cached.placed;
  }
  const placed = placeAfresh(hull, pose);
  placements.set(hull, { position: pose.position.clone(), quaternion: pose.quaternion.clone(), placed });
  return placed;
}
function placeAfresh(hull, pose) {
  const vertices = hull.vertices.map(() => new Vector323());
  const placed = {
    hull,
    vertices,
    normals: hull.faces.map(() => new Vector323()),
    offsets: hull.faces.map(() => 0),
    origin: new Vector323(),
    center: new Vector323(),
    edgeArcs: hull.edges.map(() => new Vector323()),
    edgeStarts: hull.edges.map(([tail]) => vertices[tail]),
    edgeVectors: hull.edges.map(() => new Vector323()),
    vertexData: new Float64Array(hull.vertices.length * 3),
    normalData: new Float64Array(hull.faces.length * 3),
    arcData: new Float64Array(hull.edges.length * 3),
    edgesPlaced: false
  };
  placeInto(placed, pose);
  return placed;
}
function store(vector, data, at) {
  data[at] = vector.x;
  data[at + 1] = vector.y;
  data[at + 2] = vector.z;
}
function placeInto(placed, pose) {
  const { hull, vertices, normals, offsets, center: center2, vertexData, normalData } = placed;
  const elements = pose.rotation.elements;
  const e0 = elements[0];
  const e1 = elements[1];
  const e2 = elements[2];
  const e3 = elements[3];
  const e4 = elements[4];
  const e5 = elements[5];
  const e6 = elements[6];
  const e7 = elements[7];
  const e8 = elements[8];
  const { x: positionX, y: positionY, z: positionZ } = pose.position;
  let centerX = 0;
  let centerY = 0;
  let centerZ = 0;
  const localVertices = hull.vertices;
  for (let index = 0; index < localVertices.length; index++) {
    const { x, y, z } = localVertices[index];
    const vertexX = e0 * x + e3 * y + e6 * z + positionX;
    const vertexY = e1 * x + e4 * y + e7 * z + positionY;
    const vertexZ = e2 * x + e5 * y + e8 * z + positionZ;
    vertices[index].set(vertexX, vertexY, vertexZ);
    const at = index * 3;
    vertexData[at] = vertexX;
    vertexData[at + 1] = vertexY;
    vertexData[at + 2] = vertexZ;
    centerX += vertexX;
    centerY += vertexY;
    centerZ += vertexZ;
  }
  center2.set(centerX, centerY, centerZ).divideScalar(vertices.length);
  const faces = hull.faces;
  for (let index = 0; index < faces.length; index++) {
    const face = faces[index];
    const { x, y, z } = face.normal;
    const normalX = e0 * x + e3 * y + e6 * z;
    const normalY = e1 * x + e4 * y + e7 * z;
    const normalZ = e2 * x + e5 * y + e8 * z;
    normals[index].set(normalX, normalY, normalZ);
    const at = index * 3;
    normalData[at] = normalX;
    normalData[at + 1] = normalY;
    normalData[at + 2] = normalZ;
    const corner2 = face.vertexIndices[0] * 3;
    offsets[index] = normalX * vertexData[corner2] + normalY * vertexData[corner2 + 1] + normalZ * vertexData[corner2 + 2];
  }
  placed.edgesPlaced = false;
  placed.origin.copy(pose.position);
}
function withEdges(placed) {
  if (placed.edgesPlaced)
    return placed;
  const { hull, vertices, normals, edgeArcs, edgeVectors, arcData } = placed;
  const edgeFaces = hull.edgeFaces;
  const edges = hull.edges;
  for (let index = 0; index < edges.length; index++) {
    const [face, otherFace] = edgeFaces[index];
    store(edgeArcs[index].crossVectors(normals[otherFace], normals[face]), arcData, index * 3);
    const [tail, head] = edges[index];
    edgeVectors[index].subVectors(vertices[head], vertices[tail]);
  }
  placed.edgesPlaced = true;
  return placed;
}
var boxHulls = /* @__PURE__ */ new WeakMap();
function hullOfBox(box) {
  let hull = boxHulls.get(box);
  if (!hull) {
    const { x: halfX, y: halfY, z: halfZ } = box.halfExtents;
    const points = [];
    for (const signX of [-1, 1])
      for (const signY of [-1, 1])
        for (const signZ of [-1, 1])
          points.push(new Vector323(signX * halfX, signY * halfY, signZ * halfZ));
    hull = new ConvexCollider({ points });
    boxHulls.set(box, hull);
  }
  return hull;
}
function bestFace(placed, other, margin) {
  const normals = placed.normalData;
  const vertices = other.vertexData;
  const { neighbourStarts, neighbours } = tablesOf(other.hull);
  let bestIndex = -1;
  let bestSeparation = -Infinity;
  let vertex = 0;
  for (let index = 0; index < placed.offsets.length; index++) {
    const normalX = normals[index * 3];
    const normalY = normals[index * 3 + 1];
    const normalZ = normals[index * 3 + 2];
    let deepest = normalX * vertices[vertex * 3] + normalY * vertices[vertex * 3 + 1] + normalZ * vertices[vertex * 3 + 2];
    if (deepest - placed.offsets[index] <= bestSeparation)
      continue;
    for (let moved = true; moved; ) {
      moved = false;
      for (let at = neighbourStarts[vertex], end2 = neighbourStarts[vertex + 1]; at < end2; at++) {
        const neighbour = neighbours[at];
        const depth = normalX * vertices[neighbour * 3] + normalY * vertices[neighbour * 3 + 1] + normalZ * vertices[neighbour * 3 + 2];
        if (depth < deepest) {
          deepest = depth;
          vertex = neighbour;
          moved = true;
        }
      }
    }
    const separation = deepest - placed.offsets[index];
    if (separation > margin)
      return void 0;
    if (separation > bestSeparation) {
      bestSeparation = separation;
      bestIndex = index;
    }
  }
  return { index: bestIndex, separation: bestSeparation };
}
var candidateAxis = new Vector323();
var offsetScratch = new Vector323();
var keptScratchA = new Int32Array(64);
var keptScratchB = new Int32Array(64);
var towardEdge = new Vector323();
function edgesNear(placed, other, reach, indices) {
  const edgeCount = placed.edgeVectors.length;
  if (indices.length < edgeCount)
    indices = new Int32Array(edgeCount * 2);
  let count = 0;
  const within = reach === void 0 ? Infinity : other.hull.boundingRadius + reach;
  for (let index = 0; index < edgeCount; index++) {
    if (within !== Infinity) {
      const start2 = placed.edgeStarts[index];
      const vector = placed.edgeVectors[index];
      towardEdge.subVectors(other.origin, start2);
      const share = Math.min(Math.max(towardEdge.dot(vector) / vector.lengthSq(), 0), 1);
      towardEdge.addScaledVector(vector, -share);
      if (towardEdge.lengthSq() > within * within)
        continue;
    }
    indices[count++] = index;
  }
  return { indices, count };
}
function bestEdgeAxis2(hullA, hullB, margin, reach) {
  withEdges(hullA);
  withEdges(hullB);
  let best;
  const facesA = tablesOf(hullA.hull).edgeFaces;
  const facesB = tablesOf(hullB.hull).edgeFaces;
  const normalsA = hullA.normalData;
  const normalsB = hullB.normalData;
  const arcsA = hullA.arcData;
  const arcsB = hullB.arcData;
  const keptA = edgesNear(hullA, hullB, reach, keptScratchA);
  const keptB = edgesNear(hullB, hullA, reach, keptScratchB);
  keptScratchA = keptA.indices;
  keptScratchB = keptB.indices;
  for (let atA = 0; atA < keptA.count; atA++) {
    const indexA = keptA.indices[atA];
    const arcX = arcsA[indexA * 3];
    const arcY = arcsA[indexA * 3 + 1];
    const arcZ = arcsA[indexA * 3 + 2];
    const faceA = facesA[indexA * 2] * 3;
    const otherFaceA = facesA[indexA * 2 + 1] * 3;
    for (let atB = 0; atB < keptB.count; atB++) {
      const indexB = keptB.indices[atB];
      const faceB = facesB[indexB * 2] * 3;
      const otherFaceB = facesB[indexB * 2 + 1] * 3;
      const normalBAcrossA = normalsB[faceB] * arcX + normalsB[faceB + 1] * arcY + normalsB[faceB + 2] * arcZ;
      const otherNormalBAcrossA = normalsB[otherFaceB] * arcX + normalsB[otherFaceB + 1] * arcY + normalsB[otherFaceB + 2] * arcZ;
      if (normalBAcrossA * otherNormalBAcrossA >= 0)
        continue;
      const arcBX = arcsB[indexB * 3];
      const arcBY = arcsB[indexB * 3 + 1];
      const arcBZ = arcsB[indexB * 3 + 2];
      const normalAAcrossB = normalsA[faceA] * arcBX + normalsA[faceA + 1] * arcBY + normalsA[faceA + 2] * arcBZ;
      const otherNormalAAcrossB = normalsA[otherFaceA] * arcBX + normalsA[otherFaceA + 1] * arcBY + normalsA[otherFaceA + 2] * arcBZ;
      if (normalAAcrossB * otherNormalAAcrossB >= 0 || normalBAcrossA * otherNormalAAcrossB >= 0)
        continue;
      const vectorA = hullA.edgeVectors[indexA];
      const vectorB = hullB.edgeVectors[indexB];
      candidateAxis.crossVectors(vectorA, vectorB);
      const length = candidateAxis.length();
      if (length < 1e-6 * vectorA.length() * vectorB.length())
        continue;
      candidateAxis.divideScalar(length);
      const startA4 = hullA.edgeStarts[indexA];
      const startB4 = hullB.edgeStarts[indexB];
      if (candidateAxis.dot(offsetScratch.subVectors(startA4, hullA.center)) < 0)
        candidateAxis.negate();
      const separation = candidateAxis.dot(offsetScratch.subVectors(startB4, startA4));
      if (separation > margin)
        return null;
      if (!best || separation > best.separation) {
        best = {
          axis: candidateAxis.clone(),
          edgeA: [startA4.clone(), startA4.clone().add(vectorA)],
          edgeB: [startB4.clone(), startB4.clone().add(vectorB)],
          indexA,
          indexB,
          separation
        };
      }
    }
  }
  return best;
}
var MOST_MOVE = 3e-3;
var MARGIN_ALLOWANCE = 1e-3;
var keptDecisions = /* @__PURE__ */ new WeakMap();
var inverseTurnA = new Quaternion8();
var relativePosition = new Vector323();
var relativeQuaternion = new Quaternion8();
function relativePose(poseA2, poseB) {
  inverseTurnA.copy(poseA2.quaternion).invert();
  relativePosition.subVectors(poseB.position, poseA2.position).applyQuaternion(inverseTurnA);
  relativeQuaternion.multiplyQuaternions(inverseTurnA, poseB.quaternion);
}
function hullContacts(hullA, poseA2, hullB, poseB, contacts, margin) {
  const ownerA = poseA2.owner;
  const ownerB = poseB.owner;
  if (!ownerA || !ownerB) {
    contactsBy(decide(hullA, hullB, margin), hullA, hullB, contacts, margin);
    return;
  }
  let byB = keptDecisions.get(ownerA);
  if (!byB) {
    byB = /* @__PURE__ */ new WeakMap();
    keptDecisions.set(ownerA, byB);
  }
  let pairs = byB.get(ownerB);
  if (!pairs) {
    pairs = [];
    byB.set(ownerB, pairs);
  }
  let kept = pairs.find((pair) => pair.hullA === hullA.hull && pair.hullB === hullB.hull);
  relativePose(poseA2, poseB);
  if (kept && margin <= kept.margin + MARGIN_ALLOWANCE && movedSince(kept, hullB) <= MOST_MOVE && contactsBy(kept.decision, hullA, hullB, contacts, margin))
    return;
  const decision = decide(hullA, hullB, margin);
  contactsBy(decision, hullA, hullB, contacts, margin);
  if (!kept) {
    kept = { hullA: hullA.hull, hullB: hullB.hull, position: new Vector323(), quaternion: new Quaternion8(), margin, decision };
    pairs.push(kept);
  }
  kept.position.copy(relativePosition);
  kept.quaternion.copy(relativeQuaternion);
  kept.margin = margin;
  kept.decision = decision;
}
function movedSince(kept, hullB) {
  const alignment2 = Math.min(Math.abs(relativeQuaternion.dot(kept.quaternion)), 1);
  const halfTurnSine = Math.sqrt(1 - alignment2 * alignment2);
  return relativePosition.distanceTo(kept.position) + 2 * halfTurnSine * hullB.hull.boundingRadius;
}
function decide(hullA, hullB, margin) {
  const reach = hullA.hull.boundingRadius + hullB.hull.boundingRadius + margin;
  if (hullA.origin.distanceToSquared(hullB.origin) > reach * reach)
    return { kind: "apart" };
  const gap = hullGap(hullA, hullB);
  if (gap > margin)
    return { kind: "apart" };
  const faceOfA = bestFace(hullA, hullB, margin);
  if (!faceOfA)
    return { kind: "apart" };
  const faceOfB = bestFace(hullB, hullA, margin);
  if (!faceOfB)
    return { kind: "apart" };
  const faceSeparationBest = Math.max(faceOfA.separation, faceOfB.separation);
  const preference = edgePreference(hullA, hullB);
  let edge;
  if (gap === 0 && faceSeparationBest < 0)
    edge = bestEdgeAxis2(hullA, hullB, margin, -faceSeparationBest * (1 + 1e-9) + 1e-12);
  else if (gap <= faceSeparationBest + preference)
    edge = void 0;
  else
    return { kind: "nearest" };
  if (edge === null)
    return { kind: "apart" };
  if (edge && edge.separation > faceSeparationBest + preference)
    return { kind: "edges", edgeA: edge.indexA, edgeB: edge.indexB };
  return faceOfA.separation >= faceOfB.separation ? { kind: "faceOfA", face: faceOfA.index } : { kind: "faceOfB", face: faceOfB.index };
}
function edgePreference(hullA, hullB) {
  return 0.01 * Math.min(hullA.hull.boundingRadius, hullB.hull.boundingRadius);
}
function contactsBy(decision, hullA, hullB, contacts, margin) {
  switch (decision.kind) {
    case "apart":
      return true;
    case "faceOfA":
    case "faceOfB": {
      const before = contacts.length;
      if (decision.kind === "faceOfA")
        faceContacts2(hullA, decision.face, hullB, true, contacts, margin);
      else
        faceContacts2(hullB, decision.face, hullA, false, contacts, margin);
      return contacts.length > before;
    }
    case "nearest": {
      const between2 = shapeDistance(supportOf(hullA), supportOf(hullB));
      if (between2.overlapping || between2.distance > margin)
        return false;
      contacts.push(contactPoint(between2.pointA, between2.pointB, between2.normal, -between2.distance));
      return true;
    }
    case "edges": {
      if (!edgesFaceEachOther(hullA, hullB, decision.edgeA, decision.edgeB))
        return false;
      const edge = edgeAxisOf(hullA, hullB, decision.edgeA, decision.edgeB);
      if (!edge)
        return false;
      if (edge.separation <= margin)
        edgeContact2(edge, contacts);
      return true;
    }
  }
}
function edgesFaceEachOther(hullA, hullB, indexA, indexB) {
  withEdges(hullA);
  withEdges(hullB);
  const [faceA, otherFaceA] = hullA.hull.edgeFaces[indexA];
  const [faceB, otherFaceB] = hullB.hull.edgeFaces[indexB];
  const arcA = hullA.edgeArcs[indexA];
  const arcB = hullB.edgeArcs[indexB];
  const normalBAcrossA = hullB.normals[faceB].dot(arcA);
  const otherNormalBAcrossA = hullB.normals[otherFaceB].dot(arcA);
  const normalAAcrossB = hullA.normals[faceA].dot(arcB);
  const otherNormalAAcrossB = hullA.normals[otherFaceA].dot(arcB);
  return normalBAcrossA * otherNormalBAcrossA < 0 && normalAAcrossB * otherNormalAAcrossB < 0 && normalBAcrossA * otherNormalAAcrossB < 0;
}
function edgeAxisOf(hullA, hullB, indexA, indexB) {
  withEdges(hullA);
  withEdges(hullB);
  const vectorA = hullA.edgeVectors[indexA];
  const vectorB = hullB.edgeVectors[indexB];
  const axis4 = new Vector323().crossVectors(vectorA, vectorB);
  const length = axis4.length();
  if (length < 1e-6 * vectorA.length() * vectorB.length())
    return void 0;
  axis4.divideScalar(length);
  const startA4 = hullA.edgeStarts[indexA];
  const startB4 = hullB.edgeStarts[indexB];
  if (axis4.dot(offsetScratch.subVectors(startA4, hullA.center)) < 0)
    axis4.negate();
  return { axis: axis4, edgeA: [startA4.clone(), startA4.clone().add(vectorA)], edgeB: [startB4.clone(), startB4.clone().add(vectorB)], indexA, indexB, separation: axis4.dot(offsetScratch.subVectors(startB4, startA4)) };
}
function supportOf(placed) {
  const vertices = placed.vertexData;
  return {
    center: placed.center,
    radius: 0,
    support: (direction2, target) => {
      let best = 0;
      let bestReach = -Infinity;
      for (let index = 0; index < vertices.length; index += 3) {
        const reach = vertices[index] * direction2.x + vertices[index + 1] * direction2.y + vertices[index + 2] * direction2.z;
        if (reach > bestReach) {
          bestReach = reach;
          best = index;
        }
      }
      return target.set(vertices[best], vertices[best + 1], vertices[best + 2]);
    }
  };
}
function hullGap(hullA, hullB) {
  const between2 = shapeDistance(supportOf(hullA), supportOf(hullB));
  return between2.overlapping ? 0 : between2.distance;
}
var clipPool2 = [];
var clipOtherPool2 = [];
var sideNormal = new Vector323();
function faceContacts2(reference, faceIndex, incident, referenceIsA, contacts, margin) {
  const referenceNormal2 = reference.normals[faceIndex];
  const referenceOffset = reference.offsets[faceIndex];
  const referenceIndices = reference.hull.faces[faceIndex].vertexIndices;
  let incidentFace = 0;
  for (let index = 1; index < incident.normals.length; index++) {
    if (incident.normals[index].dot(referenceNormal2) < incident.normals[incidentFace].dot(referenceNormal2))
      incidentFace = index;
  }
  const incidentIndices = incident.hull.faces[incidentFace].vertexIndices;
  const room = incidentIndices.length + referenceIndices.length;
  while (clipPool2.length < room)
    clipPool2.push(new Vector323());
  while (clipOtherPool2.length < room)
    clipOtherPool2.push(new Vector323());
  let polygon = clipPool2;
  let other = clipOtherPool2;
  let count = incidentIndices.length;
  for (let index = 0; index < count; index++)
    polygon[index].copy(incident.vertices[incidentIndices[index]]);
  for (let position = 0; position < referenceIndices.length; position++) {
    const corner2 = reference.vertices[referenceIndices[position]];
    const next = reference.vertices[referenceIndices[(position + 1) % referenceIndices.length]];
    sideNormal.subVectors(next, corner2).cross(referenceNormal2).normalize();
    count = clipInto2(polygon, count, sideNormal, sideNormal.dot(corner2), other);
    [polygon, other] = [other, polygon];
  }
  const normalFromBToA2 = referenceIsA ? normalScratch2.copy(referenceNormal2).negate() : normalScratch2.copy(referenceNormal2);
  const patch = facePatch2;
  patch.length = 0;
  for (let index = 0; index < count; index++) {
    const point2 = polygon[index];
    const separation = referenceNormal2.dot(point2) - referenceOffset;
    if (separation > margin)
      continue;
    const onReference = onReferenceScratch.copy(point2).addScaledVector(referenceNormal2, -separation);
    patch.push(referenceIsA ? contactPoint(onReference, point2, normalFromBToA2, -separation) : contactPoint(point2, onReference, normalFromBToA2, -separation));
  }
  reduceManifold(patch, FACE_PATCH_POINTS);
  for (const contact of patch)
    contacts.push(contact);
  clipPool2 = polygon;
  clipOtherPool2 = other;
}
function clipInto2(polygon, count, normal, offset5, target) {
  let kept = 0;
  for (let index = 0; index < count; index++) {
    const current = polygon[index];
    const next = polygon[(index + 1) % count];
    const currentDistance = current.dot(normal) - offset5;
    const nextDistance = next.dot(normal) - offset5;
    if (currentDistance <= 0)
      target[kept++].copy(current);
    if (currentDistance * nextDistance < 0)
      target[kept++].copy(current).lerp(next, currentDistance / (currentDistance - nextDistance));
  }
  return kept;
}
function edgeContact2(edge, contacts) {
  const [startA4, endA] = edge.edgeA;
  const [startB4, endB] = edge.edgeB;
  edgeMiddleA2.addVectors(startA4, endA).multiplyScalar(0.5);
  edgeDirectionA.subVectors(endA, startA4);
  const halfLengthA = edgeDirectionA.length() / 2;
  edgeMiddleB2.addVectors(startB4, endB).multiplyScalar(0.5);
  edgeDirectionB.subVectors(endB, startB4);
  const halfLengthB = edgeDirectionB.length() / 2;
  closestPointsOnSegments(edgeMiddleA2, edgeDirectionA.normalize(), halfLengthA, edgeMiddleB2, edgeDirectionB.normalize(), halfLengthB, contactPointA, contactPointB);
  contacts.push(contactPoint(contactPointA, contactPointB, normalScratch2.copy(edge.axis).negate(), -edge.separation));
}
function convexConvex(colliderA, poseA2, colliderB, poseB, contacts, margin) {
  hullContacts(place(colliderA, poseA2), poseA2, place(colliderB, poseB), poseB, contacts, margin);
}
function boxConvex(box, boxPose, convex, convexPose, contacts, margin) {
  hullContacts(place(hullOfBox(box), boxPose), boxPose, place(convex, convexPose), convexPose, contacts, margin);
}
var cornerScratch3 = new Vector323();
function convexPlane(convex, convexPose, plane, planePose, contacts, margin) {
  const normal = plane.normal(planePose);
  const planeHeight = normal.dot(planePose.position);
  for (const vertex of convex.vertices) {
    const corner2 = cornerScratch3.copy(vertex).applyMatrix3(convexPose.rotation).add(convexPose.position);
    const height = normal.dot(corner2) - planeHeight;
    if (height >= margin)
      continue;
    contacts.push(contactPoint(corner2, contactPointB.copy(corner2).addScaledVector(normal, -height), normal, -height));
  }
}
function sphereConvex(sphere, spherePose, convex, convexPose, contacts, margin) {
  const placed = place(convex, convexPose);
  const { normals, offsets, vertices } = placed;
  const center2 = spherePose.position;
  let outermost = 0;
  for (let index = 1; index < normals.length; index++) {
    if (normals[index].dot(center2) - offsets[index] > normals[outermost].dot(center2) - offsets[outermost])
      outermost = index;
  }
  const outermostDistance = normals[outermost].dot(center2) - offsets[outermost];
  if (outermostDistance <= 0) {
    const normal2 = normals[outermost];
    contacts.push(contactPoint(contactPointA.copy(center2).addScaledVector(normal2, -sphere.radius), contactPointB.copy(center2).addScaledVector(normal2, -outermostDistance), normal2, sphere.radius - outermostDistance));
    return;
  }
  if (outermostDistance >= sphere.radius + margin)
    return;
  let nearestDistance = Infinity;
  const faces = placed.hull.faces;
  for (let faceIndex = 0; faceIndex < faces.length; faceIndex++) {
    const planeDistance = normals[faceIndex].dot(center2) - offsets[faceIndex];
    if (planeDistance <= 0 || planeDistance > nearestDistance)
      continue;
    const corners = faces[faceIndex].vertexIndices;
    const first = vertices[corners[0]];
    for (let corner2 = 1; corner2 + 1 < corners.length; corner2++) {
      closestPointOnTriangleInto(center2, first, vertices[corners[corner2]], vertices[corners[corner2 + 1]], candidatePoint);
      const distance = candidatePoint.distanceTo(center2);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestPoint.copy(candidatePoint);
      }
    }
  }
  if (nearestDistance === Infinity || nearestDistance >= sphere.radius + margin || nearestDistance < 1e-12)
    return;
  const normal = normalScratch2.subVectors(center2, nearestPoint).divideScalar(nearestDistance);
  contacts.push(contactPoint(contactPointA.copy(center2).addScaledVector(normal, -sphere.radius), nearestPoint, normal, sphere.radius - nearestDistance));
}
var contactPointA = new Vector323();
var contactPointB = new Vector323();
var normalScratch2 = new Vector323();
var onReferenceScratch = new Vector323();
var edgeMiddleA2 = new Vector323();
var edgeMiddleB2 = new Vector323();
var edgeDirectionA = new Vector323();
var edgeDirectionB = new Vector323();
var facePatch2 = [];
var candidatePoint = new Vector323();
var nearestPoint = new Vector323();
var edgeFirstSecond = new Vector323();
var edgeFirstThird = new Vector323();
var fromFirst = new Vector323();
var fromSecond = new Vector323();
var fromThird = new Vector323();
var edgeSecondThird = new Vector323();
function closestPointOnTriangle(point2, first, second, third) {
  return closestPointOnTriangleInto(point2, first, second, third, new Vector323());
}
function closestPointOnTriangleInto(point2, first, second, third, target) {
  edgeFirstSecond.subVectors(second, first);
  edgeFirstThird.subVectors(third, first);
  fromFirst.subVectors(point2, first);
  const firstAlongSecond = edgeFirstSecond.dot(fromFirst);
  const firstAlongThird = edgeFirstThird.dot(fromFirst);
  if (firstAlongSecond <= 0 && firstAlongThird <= 0)
    return target.copy(first);
  fromSecond.subVectors(point2, second);
  const secondAlongSecond = edgeFirstSecond.dot(fromSecond);
  const secondAlongThird = edgeFirstThird.dot(fromSecond);
  if (secondAlongSecond >= 0 && secondAlongThird <= secondAlongSecond)
    return target.copy(second);
  const regionFirstSecond = firstAlongSecond * secondAlongThird - secondAlongSecond * firstAlongThird;
  if (regionFirstSecond <= 0 && firstAlongSecond >= 0 && secondAlongSecond <= 0) {
    return target.copy(first).addScaledVector(edgeFirstSecond, firstAlongSecond / (firstAlongSecond - secondAlongSecond));
  }
  fromThird.subVectors(point2, third);
  const thirdAlongSecond = edgeFirstSecond.dot(fromThird);
  const thirdAlongThird = edgeFirstThird.dot(fromThird);
  if (thirdAlongThird >= 0 && thirdAlongSecond <= thirdAlongThird)
    return target.copy(third);
  const regionFirstThird = thirdAlongSecond * firstAlongThird - firstAlongSecond * thirdAlongThird;
  if (regionFirstThird <= 0 && firstAlongThird >= 0 && thirdAlongThird <= 0) {
    return target.copy(first).addScaledVector(edgeFirstThird, firstAlongThird / (firstAlongThird - thirdAlongThird));
  }
  const regionSecondThird = secondAlongSecond * thirdAlongThird - thirdAlongSecond * secondAlongThird;
  if (regionSecondThird <= 0 && secondAlongThird - secondAlongSecond >= 0 && thirdAlongSecond - thirdAlongThird >= 0) {
    const share = (secondAlongThird - secondAlongSecond) / (secondAlongThird - secondAlongSecond + (thirdAlongSecond - thirdAlongThird));
    return target.copy(second).addScaledVector(edgeSecondThird.subVectors(third, second), share);
  }
  const total = 1 / (regionSecondThird + regionFirstThird + regionFirstSecond);
  return target.copy(first).addScaledVector(edgeFirstSecond, regionFirstThird * total).addScaledVector(edgeFirstThird, regionFirstSecond * total);
}
function registerConvexCollisionTests() {
  registerCollisionTest("convex", "convex", convexConvex);
  registerCollisionTest("box", "convex", boxConvex);
  registerCollisionTest("convex", "plane", convexPlane);
  registerCollisionTest("sphere", "convex", sphereConvex);
}

// pkg-core/package/dist/javascript/collision/capsule.js
var NEAREST_POINT_STEPS = 24;
var INNER_POINT_GAIN = 1e-4;
var PARALLEL = 0.995;
var GOLDEN_RATIO = (Math.sqrt(5) - 1) / 2;
var standIn = new SphereCollider({ radius: 1 });
var standInPose = { position: new Vector324(), quaternion: new Quaternion9(), rotation: new Matrix38() };
var otherStandIn = new SphereCollider({ radius: 1 });
var otherStandInPose = { position: new Vector324(), quaternion: new Quaternion9(), rotation: new Matrix38() };
var start = new Vector324();
var end = new Vector324();
var otherStart = new Vector324();
var otherEnd = new Vector324();
var middle = new Vector324();
var otherMiddle = new Vector324();
var direction = new Vector324();
var otherDirection = new Vector324();
var alongSegment = new Vector324();
var candidate = new Vector324();
var localPoint = new Vector324();
var inverseRotation3 = new Matrix38();
var nearestOnA = new Vector324();
var nearestOnB = new Vector324();
function sphereOf(capsule, center2) {
  standIn.radius = capsule.radius;
  standInPose.position.copy(center2);
  return standIn;
}
function capsulePlane(capsule, pose, plane, planePose, contacts, margin) {
  capsule.endsAt(pose, start, end);
  spherePlane(sphereOf(capsule, start), standInPose, plane, planePose, contacts, margin);
  if (capsule.length > 0)
    spherePlane(sphereOf(capsule, end), standInPose, plane, planePose, contacts, margin);
}
function capsuleSphere(capsule, pose, sphere, spherePose, contacts, margin) {
  capsule.endsAt(pose, start, end);
  nearestOnSegment2(start, end, spherePose.position, candidate);
  sphereSphere(sphereOf(capsule, candidate), standInPose, sphere, spherePose, contacts, margin);
}
function capsuleCapsule(capsuleA, poseA2, capsuleB, poseB, contacts, margin) {
  capsuleA.endsAt(poseA2, start, end);
  capsuleB.endsAt(poseB, otherStart, otherEnd);
  segmentMiddleAndDirection(start, end, middle, direction);
  segmentMiddleAndDirection(otherStart, otherEnd, otherMiddle, otherDirection);
  otherStandIn.radius = capsuleB.radius;
  closestPointsOnSegments(middle, direction, capsuleA.length / 2, otherMiddle, otherDirection, capsuleB.length / 2, nearestOnA, nearestOnB);
  const parallel = capsuleA.length > 0 && capsuleB.length > 0 && Math.abs(direction.dot(otherDirection)) > PARALLEL;
  if (parallel) {
    const aIsShorter = capsuleA.length <= capsuleB.length;
    let nearestEndGap = Infinity;
    for (const shortEnd of aIsShorter ? [start, end] : [otherStart, otherEnd]) {
      if (aIsShorter) {
        nearestOnSegment2(otherStart, otherEnd, shortEnd, otherStandInPose.position);
        nearestEndGap = Math.min(nearestEndGap, shortEnd.distanceTo(otherStandInPose.position));
        sphereSphere(sphereOf(capsuleA, shortEnd), standInPose, otherStandIn, otherStandInPose, contacts, margin);
      } else {
        nearestOnSegment2(start, end, shortEnd, candidate);
        nearestEndGap = Math.min(nearestEndGap, shortEnd.distanceTo(candidate));
        otherStandInPose.position.copy(shortEnd);
        sphereSphere(sphereOf(capsuleA, candidate), standInPose, otherStandIn, otherStandInPose, contacts, margin);
      }
    }
    if (nearestOnA.distanceTo(nearestOnB) > nearestEndGap - INNER_POINT_GAIN)
      return;
  }
  otherStandInPose.position.copy(nearestOnB);
  sphereSphere(sphereOf(capsuleA, nearestOnA), standInPose, otherStandIn, otherStandInPose, contacts, margin);
}
function capsuleBox(capsule, pose, box, boxPose, contacts, margin) {
  inverseRotation3.copy(boxPose.rotation).transpose();
  const distanceToBox = (point2) => signedDistanceToBox(point2, box, boxPose);
  forEachNearSphere(capsule, pose, distanceToBox, (center2) => sphereBox(sphereOf(capsule, center2), standInPose, box, boxPose, contacts, margin));
}
function capsuleConvex(capsule, pose, convex, convexPose, contacts, margin) {
  const placed = place(convex, convexPose);
  const outsideFaces = (point2) => {
    let outermost = -Infinity;
    for (let index = 0; index < placed.normals.length; index++)
      outermost = Math.max(outermost, placed.normals[index].dot(point2) - placed.offsets[index]);
    return outermost;
  };
  forEachNearSphere(capsule, pose, outsideFaces, (center2) => sphereConvex(sphereOf(capsule, center2), standInPose, convex, convexPose, contacts, margin));
}
function forEachNearSphere(capsule, pose, distance, test) {
  capsule.endsAt(pose, start, end);
  if (capsule.length === 0) {
    test(start);
    return;
  }
  const startDistance = distance(start);
  const endDistance = distance(end);
  const pointAt = (fraction) => candidate.lerpVectors(start, end, fraction);
  let low = 0;
  let high = 1;
  for (let step = 0; step < NEAREST_POINT_STEPS; step++) {
    const lower = high - GOLDEN_RATIO * (high - low);
    const upper = low + GOLDEN_RATIO * (high - low);
    if (distance(pointAt(lower)) < distance(pointAt(upper)))
      high = upper;
    else
      low = lower;
  }
  const nearestFraction = (low + high) / 2;
  const innerDistance = distance(pointAt(nearestFraction));
  if (innerDistance < Math.min(startDistance, endDistance) - INNER_POINT_GAIN)
    test(alongSegment.copy(pointAt(nearestFraction)));
  test(start);
  test(end);
}
function signedDistanceToBox(point2, box, boxPose) {
  localPoint.subVectors(point2, boxPose.position).applyMatrix3(inverseRotation3);
  const halfExtents = box.halfExtents;
  const outsideX = Math.abs(localPoint.x) - halfExtents.x;
  const outsideY = Math.abs(localPoint.y) - halfExtents.y;
  const outsideZ = Math.abs(localPoint.z) - halfExtents.z;
  const outside = Math.hypot(Math.max(outsideX, 0), Math.max(outsideY, 0), Math.max(outsideZ, 0));
  return outside > 0 ? outside : Math.max(outsideX, outsideY, outsideZ);
}
function forEachStandInSphere(capsule, pose, distance, test) {
  forEachNearSphere(capsule, pose, distance, (center2) => test(sphereOf(capsule, center2), standInPose));
}
function nearestOnSegment2(segmentStart, segmentEnd, point2, target) {
  alongSegment.subVectors(segmentEnd, segmentStart);
  const lengthSquared = alongSegment.lengthSq();
  const fraction = lengthSquared > 0 ? MathUtils2.clamp(alongSegment.dot(target.subVectors(point2, segmentStart)) / lengthSquared, 0, 1) : 0;
  return target.copy(segmentStart).addScaledVector(alongSegment, fraction);
}
function segmentMiddleAndDirection(segmentStart, segmentEnd, middleTarget, directionTarget) {
  middleTarget.addVectors(segmentStart, segmentEnd).multiplyScalar(0.5);
  directionTarget.subVectors(segmentEnd, segmentStart);
  const length = directionTarget.length();
  if (length > 0)
    directionTarget.divideScalar(length);
  else
    directionTarget.set(0, 1, 0);
}
function registerCapsuleCollisionTests() {
  registerCollisionTest("capsule", "plane", capsulePlane);
  registerCollisionTest("capsule", "sphere", capsuleSphere);
  registerCollisionTest("capsule", "capsule", capsuleCapsule);
  registerCollisionTest("capsule", "box", capsuleBox);
  registerCollisionTest("capsule", "convex", capsuleConvex);
}

// pkg-core/package/dist/javascript/collision/heightfield.js
import { Matrix3 as Matrix39, Vector3 as Vector326 } from "three";

// pkg-core/package/dist/javascript/collision/triangleShapes.js
import { Box3 as Box33 } from "three";

// pkg-core/package/dist/javascript/collision/triangle.js
import { Vector3 as Vector325 } from "three";
var ALL_EDGES = 7;
var ACTIVE_EDGE_COSINE = Math.cos(5 * Math.PI / 180);
function isActiveEdge(normal, start2, end2, neighbourCorner) {
  if (!neighbourCorner)
    return true;
  const neighbourNormal = new Vector325().crossVectors(edgeScratch.subVectors(start2, end2), otherEdgeScratch.subVectors(neighbourCorner, end2)).normalize();
  if (normal.dot(neighbourNormal) > ACTIVE_EDGE_COSINE)
    return false;
  return normal.dot(offsetScratch2.subVectors(neighbourCorner, start2)) < 0;
}
function triangleTestFor(collider, pose) {
  const shape = standInFor(collider);
  if (shape instanceof SphereCollider) {
    return (first, second, third, contacts, margin, oneSided, activeEdges) => sphereTriangle(shape, pose.position, first, second, third, contacts, margin, oneSided ?? false, activeEdges ?? ALL_EDGES);
  }
  if (shape instanceof CapsuleCollider) {
    return (first, second, third, contacts, margin, oneSided, activeEdges) => {
      const distance = (point2) => point2.distanceTo(closestPointOnTriangle(point2, first, second, third));
      forEachStandInSphere(shape, pose, distance, (sphere, spherePose) => sphereTriangle(sphere, spherePose.position, first, second, third, contacts, margin, oneSided ?? false, activeEdges ?? ALL_EDGES));
    };
  }
  const hull = shape instanceof BoxCollider ? hullOfBox(shape) : shape instanceof ConvexCollider ? shape : void 0;
  if (!hull)
    return void 0;
  const placed = withEdges(place(hull, pose));
  const edgeDirections = hull.edgeDirections.map((direction2) => direction2.clone().applyMatrix3(pose.rotation));
  return (first, second, third, contacts, margin, oneSided, activeEdges) => hullTriangle(placed, edgeDirections, [first, second, third], contacts, margin, oneSided ?? false, activeEdges ?? ALL_EDGES);
}
var triangleNormal = new Vector325();
var edgeScratch = new Vector325();
var otherEdgeScratch = new Vector325();
var offsetScratch2 = new Vector325();
var contactPointA2 = new Vector325();
var contactPointB2 = new Vector325();
var normalScratch3 = new Vector325();
function normalOf(first, second, third, target) {
  return target.crossVectors(edgeScratch.subVectors(second, first), otherEdgeScratch.subVectors(third, first)).normalize();
}
function sphereTriangle(sphere, center2, first, second, third, contacts, margin, oneSided, activeEdges) {
  normalOf(first, second, third, triangleNormal);
  if (triangleNormal.lengthSq() === 0)
    return;
  const height = triangleNormal.dot(offsetScratch2.subVectors(center2, first));
  const nearest2 = closestPointOnTriangle(center2, first, second, third);
  if (oneSided && height < 0) {
    if (nearest2.distanceToSquared(offsetScratch2.copy(center2).addScaledVector(triangleNormal, -height)) > 1e-18)
      return;
    contacts.push(contactPoint(contactPointA2.copy(center2).addScaledVector(triangleNormal, -sphere.radius), nearest2, triangleNormal, sphere.radius - height));
    return;
  }
  const distance = nearest2.distanceTo(center2);
  if (distance >= sphere.radius + margin)
    return;
  const onFace = nearest2.distanceToSquared(offsetScratch2.copy(center2).addScaledVector(triangleNormal, -height)) <= 1e-18 * (1 + center2.lengthSq());
  if (!onFace && activeEdges !== ALL_EDGES && !onActiveFeature(nearest2, [first, second, third], activeEdges))
    return;
  const normal = distance > 1e-12 ? normalScratch3.subVectors(center2, nearest2).divideScalar(distance) : normalScratch3.copy(triangleNormal).multiplyScalar(height < 0 ? -1 : 1);
  contacts.push(contactPoint(contactPointA2.copy(center2).addScaledVector(normal, -sphere.radius), nearest2, normal, sphere.radius - distance));
}
function onActiveFeature(point2, corners, activeEdges) {
  const scale = corners[0].distanceTo(corners[1]) + corners[1].distanceTo(corners[2]);
  const tolerance = 1e-9 * scale;
  let onAnyEdge = false;
  for (let edge = 0; edge < 3; edge++) {
    const start2 = corners[edge];
    const along = edgeScratch.subVectors(corners[(edge + 1) % 3], start2);
    const fraction = Math.min(Math.max(along.dot(offsetScratch2.subVectors(point2, start2)) / along.lengthSq(), 0), 1);
    if (offsetScratch2.copy(start2).addScaledVector(along, fraction).distanceTo(point2) > tolerance)
      continue;
    onAnyEdge = true;
    if (activeEdges >> edge & 1)
      return true;
  }
  return !onAnyEdge;
}
function separationAlong2(axis4, placed, corners) {
  let lowestOfHull = Infinity;
  for (const vertex of placed.vertices)
    lowestOfHull = Math.min(lowestOfHull, axis4.dot(vertex));
  let highestOfTriangle = -Infinity;
  for (const corner2 of corners)
    highestOfTriangle = Math.max(highestOfTriangle, axis4.dot(corner2));
  return lowestOfHull - highestOfTriangle;
}
function hullTriangle(placed, edgeDirections, corners, contacts, margin, oneSided, activeEdges) {
  const normal = normalOf(corners[0], corners[1], corners[2], new Vector325());
  if (normal.lengthSq() === 0)
    return;
  const triangleCenter = new Vector325().add(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3);
  const towardHull = new Vector325().subVectors(placed.center, triangleCenter);
  const behind = normal.dot(towardHull) < 0;
  if (behind && !oneSided)
    normal.negate();
  const face = { axis: normal, separation: separationAlong2(normal, placed, corners) };
  if (face.separation > margin)
    return;
  if (behind && oneSided) {
    triangleFaceContacts(placed, corners, face.axis, contacts, margin);
    return;
  }
  let bestHullFace;
  for (let faceIndex = 0; faceIndex < placed.normals.length; faceIndex++) {
    const faceNormal = placed.normals[faceIndex];
    let nearestCorner = Infinity;
    for (const corner2 of corners)
      nearestCorner = Math.min(nearestCorner, faceNormal.dot(corner2));
    const separation = nearestCorner - placed.offsets[faceIndex];
    if (separation > margin)
      return;
    if (!bestHullFace || separation > bestHullFace.separation)
      bestHullFace = { axis: faceNormal.clone().negate(), separation, faceIndex };
  }
  let bestEdge;
  for (const hullDirection of edgeDirections) {
    for (let triangleEdge = 0; triangleEdge < 3; triangleEdge++) {
      edgeScratch.subVectors(corners[(triangleEdge + 1) % 3], corners[triangleEdge]);
      const axis4 = new Vector325().crossVectors(hullDirection, edgeScratch);
      const length = axis4.length();
      if (length < 1e-6 * edgeScratch.length())
        continue;
      axis4.divideScalar(length);
      if (axis4.dot(towardHull) < 0)
        axis4.negate();
      if (oneSided && axis4.dot(normal) < 0)
        continue;
      const separation = separationAlong2(axis4, placed, corners);
      if (separation > margin)
        return;
      if (!bestEdge || separation > bestEdge.separation)
        bestEdge = { axis: axis4, separation, hullDirection, triangleEdge };
    }
  }
  const tolerance = 0.01 * placed.hull.boundingRadius;
  const bestOther = Math.max(bestHullFace?.separation ?? -Infinity, bestEdge?.separation ?? -Infinity);
  if (face.separation >= bestOther - tolerance)
    triangleFaceContacts(placed, corners, face.axis, contacts, margin);
  else if (bestHullFace && bestHullFace.separation >= (bestEdge?.separation ?? -Infinity) - tolerance)
    hullFaceContacts(placed, bestHullFace.faceIndex, corners, contacts, margin);
  else if (bestEdge && !(activeEdges >> bestEdge.triangleEdge & 1))
    triangleFaceContacts(placed, corners, face.axis, contacts, margin);
  else if (bestEdge)
    edgeContact3(placed, corners, bestEdge, contacts);
}
function triangleFaceContacts(placed, corners, axis4, contacts, margin) {
  let incidentFace = 0;
  for (let index = 1; index < placed.normals.length; index++) {
    if (placed.normals[index].dot(axis4) < placed.normals[incidentFace].dot(axis4))
      incidentFace = index;
  }
  let polygon = placed.hull.faces[incidentFace].vertexIndices.map((index) => placed.vertices[index].clone());
  const triangleCenter = new Vector325().add(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3);
  for (let edge = 0; edge < 3; edge++) {
    const start2 = corners[edge];
    const sideNormal2 = new Vector325().subVectors(corners[(edge + 1) % 3], start2).cross(axis4).normalize();
    if (sideNormal2.dot(offsetScratch2.subVectors(triangleCenter, start2)) > 0)
      sideNormal2.negate();
    polygon = clipPolygon(polygon, sideNormal2, sideNormal2.dot(start2));
  }
  const planeOffset = axis4.dot(corners[0]);
  for (const point2 of polygon) {
    const separation = axis4.dot(point2) - planeOffset;
    if (separation > margin)
      continue;
    contacts.push(contactPoint(point2, contactPointB2.copy(point2).addScaledVector(axis4, -separation), axis4, -separation));
  }
}
function hullFaceContacts(placed, faceIndex, corners, contacts, margin) {
  const faceNormal = placed.normals[faceIndex];
  const faceCorners = placed.hull.faces[faceIndex].vertexIndices.map((index) => placed.vertices[index]);
  let polygon = corners.map((corner2) => corner2.clone());
  faceCorners.forEach((corner2, position) => {
    const next = faceCorners[(position + 1) % faceCorners.length];
    const sideNormal2 = new Vector325().subVectors(next, corner2).cross(faceNormal).normalize();
    polygon = clipPolygon(polygon, sideNormal2, sideNormal2.dot(corner2));
  });
  const offset5 = placed.offsets[faceIndex];
  for (const point2 of polygon) {
    const separation = faceNormal.dot(point2) - offset5;
    if (separation > margin)
      continue;
    contacts.push(contactPoint(contactPointA2.copy(point2).addScaledVector(faceNormal, -separation), point2, normalScratch3.copy(faceNormal).negate(), -separation));
  }
}
function edgeContact3(placed, corners, edge, contacts) {
  let hullEdge = -1;
  let lowest = Infinity;
  placed.edgeVectors.forEach((vector, index) => {
    const length = vector.length();
    if (Math.abs(vector.dot(edge.hullDirection)) < (1 - 1e-6) * length)
      return;
    const height = edge.axis.dot(offsetScratch2.copy(placed.edgeStarts[index]).addScaledVector(vector, 0.5));
    if (height < lowest) {
      lowest = height;
      hullEdge = index;
    }
  });
  if (hullEdge === -1)
    return;
  const hullVector = placed.edgeVectors[hullEdge];
  const hullMiddle = placed.edgeStarts[hullEdge].clone().addScaledVector(hullVector, 0.5);
  const triangleStart = corners[edge.triangleEdge];
  const triangleVector = new Vector325().subVectors(corners[(edge.triangleEdge + 1) % 3], triangleStart);
  const triangleMiddle = triangleStart.clone().addScaledVector(triangleVector, 0.5);
  closestPointsOnSegments(hullMiddle, hullVector.clone().normalize(), hullVector.length() / 2, triangleMiddle, triangleVector.clone().normalize(), triangleVector.length() / 2, contactPointA2, contactPointB2);
  contacts.push(contactPoint(contactPointA2, contactPointB2, edge.axis, -edge.separation));
}

// pkg-core/package/dist/javascript/collision/triangleShapes.js
var CONVEX_SHAPES = ["sphere", "capsule", "box", "convex", "cylinder", "cone"];
var triangleShapes = /* @__PURE__ */ new Map();
var region = new Box33();
function registerTriangleShape(shape, triangles) {
  triangleShapes.set(shape, triangles);
  const test = (other, otherPose, collider, pose, contacts, margin) => {
    const againstTriangle = triangleTestFor(other, otherPose);
    if (!againstTriangle)
      return;
    other.bounds(otherPose, region).expandByScalar(margin);
    triangles.forEachTriangle(collider, pose, region, (first, second, third, activeEdges) => againstTriangle(first, second, third, contacts, margin, triangles.oneSided, activeEdges));
  };
  for (const other of CONVEX_SHAPES)
    registerCollisionTest(other, shape, test);
}
function triangleShapeOf(collider) {
  return triangleShapes.get(collider.shape);
}

// pkg-core/package/dist/javascript/collision/heightfield.js
var localMinimum = new Vector326();
var localMaximum = new Vector326();
var corner = new Vector326();
var inverseRotation4 = new Matrix39();
var worldFirst = new Vector326();
var worldSecond = new Vector326();
var worldThird = new Vector326();
function forEachTriangle2(field, pose, region2, visit) {
  inverseRotation4.copy(pose.rotation).transpose();
  localMinimum.setScalar(Infinity);
  localMaximum.setScalar(-Infinity);
  for (const cornerX of [region2.min.x, region2.max.x]) {
    for (const cornerY of [region2.min.y, region2.max.y]) {
      for (const cornerZ of [region2.min.z, region2.max.z]) {
        corner.set(cornerX, cornerY, cornerZ).sub(pose.position).applyMatrix3(inverseRotation4);
        localMinimum.min(corner);
        localMaximum.max(corner);
      }
    }
  }
  const toWorld = (local, target) => target.copy(local).applyMatrix3(pose.rotation).add(pose.position);
  field.forEachTriangleIn(localMinimum, localMaximum, (first, second, third, activeEdges) => {
    visit(toWorld(first, worldFirst), toWorld(second, worldSecond), toWorld(third, worldThird), activeEdges);
  });
}
function registerHeightfieldCollisionTests() {
  registerTriangleShape("heightfield", { forEachTriangle: forEachTriangle2, oneSided: true });
}

// pkg-core/package/dist/javascript/collision/sweep.js
import { Box3 as Box34, Vector3 as Vector328 } from "three";

// pkg-core/package/dist/colliders/PlaneCollider.js
import { Vector3 as Vector327 } from "three";
var PlaneCollider = class extends Collider {
  shape = "plane";
  constructor(options = {}) {
    super(options);
  }
  get boundingRadius() {
    return Infinity;
  }
  /** The plane's normal in world space at `pose`. */
  normal(pose, target = new Vector327()) {
    const elements = pose.rotation.elements;
    return target.set(elements[3], elements[4], elements[5]);
  }
  bounds(_pose, target) {
    target.min.setScalar(-Infinity);
    target.max.setScalar(Infinity);
    return target;
  }
  massProperties() {
    return void 0;
  }
};

// pkg-core/package/dist/javascript/collision/sweep.js
var rayTests = /* @__PURE__ */ new Map();
var TOUCHING = 1e-5;
var MAX_ADVANCES = 64;
function slid(shape, direction2, distance) {
  const offset5 = direction2.clone().multiplyScalar(distance);
  return { center: shape.center.clone().add(offset5), radius: shape.radius, support: (toward, target) => shape.support(toward, target).add(offset5) };
}
function sweepShapes(moving, direction2, fixed, maxDistance) {
  let travelled = 0;
  for (let advance = 0; advance < MAX_ADVANCES; advance++) {
    const gap = shapeDistance(slid(moving, direction2, travelled), fixed);
    if (gap.overlapping) {
      if (travelled === 0)
        return { distance: 0, point: moving.center.clone(), normal: direction2.clone().negate() };
      return { distance: travelled, point: gap.pointB, normal: gap.normal };
    }
    const closing = -direction2.dot(gap.normal);
    if (gap.distance < TOUCHING) {
      const distance = travelled + (closing > 0 ? gap.distance / closing : 0);
      return distance > maxDistance ? void 0 : { distance, point: gap.pointB, normal: gap.normal };
    }
    if (closing <= 1e-12)
      return void 0;
    travelled += (gap.distance - TOUCHING / 2) / closing;
    if (travelled > maxDistance)
      return void 0;
  }
  return void 0;
}
var sweptRegion = new Box34();
var endBounds = new Box34();
function sweepAgainst(moving, movingBounds, direction2, maxDistance, target, targetPose) {
  if (target instanceof PlaneCollider)
    return sweepAgainstPlane(moving, direction2, maxDistance, target, targetPose);
  const convex = supportShapeOf(target, targetPose);
  if (convex)
    return sweepShapes(moving, direction2, convex, maxDistance);
  const triangles = triangleShapeOf(target);
  if (!triangles)
    return void 0;
  const reach = Number.isFinite(maxDistance) ? maxDistance : 0;
  sweptRegion.copy(movingBounds).union(endBounds.copy(movingBounds).translate(direction2.clone().multiplyScalar(reach)));
  if (!Number.isFinite(maxDistance))
    sweptRegion.union(target.bounds(targetPose, endBounds));
  let nearest2;
  triangles.forEachTriangle(target, targetPose, sweptRegion, (first, second, third) => {
    if (triangles.oneSided && behindTriangle(moving.center, first, second, third))
      return;
    const hit = sweepShapes(moving, direction2, triangleShape(first, second, third), nearest2?.distance ?? maxDistance);
    if (hit && (!nearest2 || hit.distance < nearest2.distance))
      nearest2 = hit;
  });
  return nearest2;
}
function sweepAgainstPlane(moving, direction2, maxDistance, plane, planePose) {
  const normal = plane.normal(planePose);
  const lowest = moving.support(normal.clone().negate(), new Vector328()).addScaledVector(normal, -moving.radius);
  const height = normal.dot(lowest) - normal.dot(planePose.position);
  if (height <= 0)
    return { distance: 0, point: lowest.addScaledVector(normal, -height), normal };
  const closing = -direction2.dot(normal);
  if (closing <= 1e-12 || height / closing > maxDistance)
    return void 0;
  const distance = height / closing;
  return { distance, point: lowest.addScaledVector(direction2, distance), normal };
}
function behindTriangle(point2, first, second, third) {
  const normal = new Vector328().subVectors(second, first).cross(new Vector328().subVectors(third, first));
  return normal.dot(new Vector328().subVectors(point2, first)) < 0;
}
function castRayAgainst(origin, direction2, maxDistance, target, targetPose) {
  const ownTest = rayTests.get(target.shape);
  if (ownTest)
    return ownTest(target, targetPose, origin, direction2, maxDistance);
  const triangles = triangleShapeOf(target);
  if (triangles)
    return rayAgainstTriangles(origin, direction2, maxDistance, target, targetPose, triangles.oneSided);
  const point2 = { center: origin, radius: 0, support: (_toward, result) => result.copy(origin) };
  const pointBounds = new Box34(origin.clone(), origin.clone());
  const hit = sweepAgainst(point2, pointBounds, direction2, maxDistance, target, targetPose);
  if (hit)
    hit.point.copy(origin).addScaledVector(direction2, hit.distance);
  return hit;
}
function rayAgainstTriangles(origin, direction2, maxDistance, target, targetPose, oneSided) {
  const triangles = triangleShapeOf(target);
  const bounds = target.bounds(targetPose, new Box34());
  const span = raySpanInBox(origin, direction2, bounds);
  if (!span)
    return void 0;
  const end2 = Math.min(span.exit, maxDistance);
  if (span.enter > end2)
    return void 0;
  const region2 = new Box34().setFromPoints([origin.clone().addScaledVector(direction2, span.enter), origin.clone().addScaledVector(direction2, end2)]);
  let nearest2;
  triangles.forEachTriangle(target, targetPose, region2, (first, second, third) => {
    const hit = rayTriangle(origin, direction2, first, second, third, oneSided);
    if (hit && hit.distance <= end2 && (!nearest2 || hit.distance < nearest2.distance))
      nearest2 = hit;
  });
  return nearest2;
}
function rayTriangle(origin, direction2, first, second, third, oneSided) {
  const edge = new Vector328().subVectors(second, first);
  const otherEdge = new Vector328().subVectors(third, first);
  const across3 = new Vector328().crossVectors(direction2, otherEdge);
  const determinant = edge.dot(across3);
  if (Math.abs(determinant) < 1e-14 || oneSided && determinant < 0)
    return void 0;
  const fromFirst2 = new Vector328().subVectors(origin, first);
  const alongEdge = fromFirst2.dot(across3) / determinant;
  if (alongEdge < 0 || alongEdge > 1)
    return void 0;
  const up = new Vector328().crossVectors(fromFirst2, edge);
  const alongOther = direction2.dot(up) / determinant;
  if (alongOther < 0 || alongEdge + alongOther > 1)
    return void 0;
  const distance = otherEdge.dot(up) / determinant;
  if (distance < 0)
    return void 0;
  const normal = new Vector328().crossVectors(edge, otherEdge).normalize();
  if (normal.dot(direction2) > 0)
    normal.negate();
  return { distance, point: origin.clone().addScaledVector(direction2, distance), normal };
}
function raySpanInBox(origin, direction2, box) {
  let enter = 0;
  let exit = Infinity;
  for (const axis4 of ["x", "y", "z"]) {
    const along = direction2[axis4];
    if (Math.abs(along) < 1e-15) {
      if (origin[axis4] < box.min[axis4] || origin[axis4] > box.max[axis4])
        return void 0;
      continue;
    }
    let near = (box.min[axis4] - origin[axis4]) / along;
    let far = (box.max[axis4] - origin[axis4]) / along;
    if (near > far)
      [near, far] = [far, near];
    enter = Math.max(enter, near);
    exit = Math.min(exit, far);
    if (enter > exit)
      return void 0;
  }
  return { enter, exit };
}
function overlapsCollider(shape, shapeBounds, target, targetPose) {
  if (target instanceof PlaneCollider) {
    const normal = target.normal(targetPose);
    const lowest = shape.support(normal.clone().negate(), new Vector328());
    return normal.dot(lowest) - shape.radius <= normal.dot(targetPose.position);
  }
  const convex = supportShapeOf(target, targetPose);
  if (convex)
    return shapeDistance(shape, convex).overlapping;
  const triangles = triangleShapeOf(target);
  if (!triangles)
    return false;
  let overlapping = false;
  triangles.forEachTriangle(target, targetPose, shapeBounds, (first, second, third) => {
    if (overlapping)
      return;
    if (shapeDistance(shape, triangleShape(first, second, third)).overlapping)
      overlapping = true;
    else if (triangles.oneSided && behindTriangle(shape.center, first, second, third) && underTriangle(shape.center, first, second, third))
      overlapping = true;
  });
  return overlapping;
}
function underTriangle(point2, first, second, third) {
  const normal = new Vector328().subVectors(second, first).cross(new Vector328().subVectors(third, first)).normalize();
  const height = normal.dot(new Vector328().subVectors(point2, first));
  const projected = point2.clone().addScaledVector(normal, -height);
  return rayTriangle(projected.clone().addScaledVector(normal, 1), normal.clone().negate(), first, second, third, false) !== void 0;
}
var boundsScratch = new Box34();
function collidersOverlap(colliderA, poseA2, colliderB, poseB) {
  const convexA = supportShapeOf(colliderA, poseA2);
  if (convexA)
    return overlapsCollider(convexA, colliderA.bounds(poseA2, boundsScratch), colliderB, poseB);
  const convexB = supportShapeOf(colliderB, poseB);
  if (convexB)
    return overlapsCollider(convexB, colliderB.bounds(poseB, boundsScratch), colliderA, poseA2);
  return false;
}

// pkg-core/package/dist/javascript/collision/CollisionSystem.js
var poseA = { position: new Vector329(), quaternion: new Quaternion10(), rotation: new Matrix310() };
var boundsScratch2 = new Box35();
var wakeBounds = new Box35();
var PairKeys = class {
  keys = new Float64Array(64);
  count = 0;
  push(key) {
    if (this.count === this.keys.length) {
      const grown = new Float64Array(2 * this.keys.length);
      grown.set(this.keys);
      this.keys = grown;
    }
    this.keys[this.count++] = key;
  }
  clear() {
    this.count = 0;
  }
  sort() {
    this.keys.subarray(0, this.count).sort();
  }
};
var poseStamp = 0;
registerConvexCollisionTests();
registerCapsuleCollisionTests();
registerRoundCollisionTests();
registerHeightfieldCollisionTests();
var CONTACT_SLOP = 0.01;
var STATIC_FRICTION_PASSES = 2;
var TOUCHING_GAP = 5e-3;
var CollisionSystem = class {
  /**
   * Every body with colliders, its swept bounds and how far it can travel in the step, kept from
   * step to step in the order the pair search last sorted them.
   */
  entries = [];
  /**
   * The fixed entries, static or asleep, in a tree, for the moving ones to find; those without
   * bounds, such as planes, apart. Fixed entries can't collide with each other, so the search
   * never sweeps them against each other, which with a great deal of still scenery is most of it.
   */
  fixedTree = new AabbTree();
  unboundedFixed = /* @__PURE__ */ new Set();
  /**
   * The axes the last search swept along, and whether any entry's bounds, or which entries there
   * are, have changed since: unchanged, the entries are still in order, along the same axis.
   */
  sweepAxes;
  /** The entries' bounds for the sweep, six numbers each: see `findCandidatePairs`. */
  sweepBounds = new Float64Array(0);
  entriesChanged = true;
  /** Whether bodies have fallen asleep since the search last put the fixed ones in the tree: until it does, they are among the entries only. */
  sleepersOutsideTree = false;
  stepNumber = 0;
  /** The step's candidate pairs, the first `candidateCount` of them, the rest kept for later steps. */
  candidatePool = [];
  candidateCount = 0;
  /** The pairs the sweep finds, and those found in the tree of fixed entries, as `PairKeys`. */
  sweptPairs = new PairKeys();
  behindPairs = new PairKeys();
  /** The step's manifolds, and the objects and arrays they are made in, kept from step to step. */
  manifoldList = [];
  manifoldPool = [];
  pointPool = new ContactPointPool();
  /** The entry `collectBehind` and `collectWoken` look from, while they are queried with. */
  queriedEntry;
  /** What `forEachFixedOverlapping` is looking for, while it looks: made once, its tree query needs no new function each time. */
  overlapEntry;
  overlapAxes;
  overlapVisit;
  activeContacts = [];
  patches = [];
  /** The patches static friction holds on the current substep, reused from substep to substep. */
  holdingPatches = [];
  /**
   * The pairs of bodies that touched (or all but touched) when the last step began, at least one
   * of which the solver moves: what keeps a body resting on one that won't sleep awake. Pair `i`
   * is `touchingFirst[i]` and `touchingSecond[i]`.
   */
  touchingFirst = [];
  touchingSecond = [];
  /** The sensors that something overlapped during the last step, as found when the step began. */
  sensorOverlaps = [];
  /** Contacts that pushed during the last step. */
  get contacts() {
    return this.activeContacts.filter((contact) => contact.stepImpulse > 0).map((contact) => contact.report());
  }
  hasColliders(bodies) {
    return bodies.some((body) => body.colliders.length > 0);
  }
  /**
   * Finds the pairs of bodies that may touch during the step. A sleeping body that an awake one
   * is moving toward faster than `wakeSpeed` (m/s) is woken first, then `afterWaking` is called
   * so the bodies tied to it can be woken too, all before any pair is chosen: a body's contacts
   * are worked out for the step as either moving or not, and it must not change in between.
   */
  findCandidatePairs(bodies, timestep, wakeSpeed = 0, afterWaking = () => {
  }) {
    this.updateEntries(bodies, timestep);
    this.fixedTree.rebuildIfWorthwhile();
    const entries = this.entries;
    if (this.entriesChanged || !this.sweepAxes) {
      this.sweepAxes = sweepAxesAlong(widestAxisOf(entries));
      sortAlong(entries, this.sweepAxes.along);
      for (let index = 0; index < entries.length; index++)
        entries[index].order = index;
      this.entriesChanged = false;
    }
    const axes = this.sweepAxes;
    const swept = this.sweptPairs;
    const behind = this.behindPairs;
    swept.clear();
    behind.clear();
    const { along, first: across3, second: up } = axes;
    const count = entries.length;
    if (this.sweepBounds.length < 6 * count)
      this.sweepBounds = new Float64Array(12 * count);
    const sweep = this.sweepBounds;
    for (let index = 0; index < count; index++) {
      const { min, max } = entries[index].bounds;
      const at = 6 * index;
      sweep[at] = min[along];
      sweep[at + 1] = max[along];
      sweep[at + 2] = min[across3];
      sweep[at + 3] = max[across3];
      sweep[at + 4] = min[up];
      sweep[at + 5] = max[up];
    }
    for (let first = 0; first < count; first++) {
      const entry = entries[first];
      if (entry.fixed)
        continue;
      const at = 6 * first;
      const maxAlong = sweep[at + 1];
      const minAcross = sweep[at + 2];
      const maxAcross = sweep[at + 3];
      const minUp = sweep[at + 4];
      const maxUp = sweep[at + 5];
      for (let second = first + 1; second < count; second++) {
        const otherAt = 6 * second;
        if (sweep[otherAt] > maxAlong)
          break;
        if (sweep[otherAt + 2] > maxAcross || sweep[otherAt + 3] < minAcross)
          continue;
        if (sweep[otherAt + 4] > maxUp || sweep[otherAt + 5] < minUp)
          continue;
        swept.push(first * count + second);
      }
      this.queriedEntry = entry;
      this.forEachFixedOverlapping(entry, axes, this.collectBehind);
    }
    for (const pairs of [swept, behind]) {
      for (let index = 0; index < pairs.count; index++) {
        const key = pairs.keys[index];
        const one = entries[Math.floor(key / count)].item;
        const other = entries[key % count].item;
        wakeIfHitHard(one, other, wakeSpeed);
        wakeIfHitHard(other, one, wakeSpeed);
      }
    }
    afterWaking();
    for (const entry of entries) {
      if (!entry.fixed || entry.item.isSleeping || entry.item.type === "static")
        continue;
      this.queriedEntry = entry;
      this.forEachFixedOverlapping(entry, axes, this.collectWoken);
    }
    this.queriedEntry = void 0;
    behind.sort();
    this.candidateCount = 0;
    let fromSwept = 0;
    let fromBehind = 0;
    while (fromSwept < swept.count || fromBehind < behind.count) {
      const takeSwept = fromBehind === behind.count || fromSwept < swept.count && swept.keys[fromSwept] <= behind.keys[fromBehind];
      const key = takeSwept ? swept.keys[fromSwept++] : behind.keys[fromBehind++];
      const entryA = entries[Math.floor(key / count)];
      const entryB = entries[key % count];
      const bodyA = entryA.item;
      const bodyB = entryB.item;
      if (!bodyA.isMovable && !bodyB.isMovable)
        continue;
      if (bodyA.ignoresCollisionsWith(bodyB))
        continue;
      let candidate2 = this.candidatePool[this.candidateCount];
      if (!candidate2) {
        candidate2 = { bodyA, bodyB, margin: 0 };
        this.candidatePool.push(candidate2);
      }
      this.candidateCount++;
      candidate2.bodyA = bodyA.isMovable ? bodyA : bodyB;
      candidate2.bodyB = bodyA.isMovable ? bodyB : bodyA;
      candidate2.margin = contactMargin(entryA, entryB, timestep);
    }
  }
  /** A fixed entry the queried entry overlaps, from before it in the sweep: a pair the sweep forward misses. */
  collectBehind = (fixed) => {
    const entry = this.queriedEntry;
    if (fixed.order < entry.order)
      this.behindPairs.push(fixed.order * this.entries.length + entry.order);
  };
  /** A fixed entry a just woken one overlaps: a pair once, even when both have just woken. */
  collectWoken = (fixed) => {
    const entry = this.queriedEntry;
    const bothWoken = !fixed.item.isSleeping && fixed.item.type !== "static";
    const count = this.entries.length;
    if (!bothWoken || entry.order < fixed.order)
      this.behindPairs.push(entry.order < fixed.order ? entry.order * count + fixed.order : fixed.order * count + entry.order);
  };
  /**
   * The contact points between every pair of colliders of the candidate pairs, including points
   * up to the pair's margin apart. Body A of each is the one the solver can move, if only one can.
   */
  findManifolds() {
    const manifolds = this.manifoldList;
    manifolds.length = 0;
    this.sensorOverlaps = [];
    this.touchingFirst.length = 0;
    this.touchingSecond.length = 0;
    this.pointPool.reset();
    usePointPool(this.pointPool);
    const stamp = ++poseStamp;
    try {
      for (let pairIndex = 0; pairIndex < this.candidateCount; pairIndex++) {
        const { bodyA, bodyB, margin } = this.candidatePool[pairIndex];
        const collidersA = bodyA.colliders;
        const collidersB = bodyB.colliders;
        const posesA = posesOf(bodyA, stamp);
        const posesB = posesOf(bodyB, stamp);
        for (let indexA = 0; indexA < collidersA.length; indexA++) {
          const colliderA = collidersA[indexA];
          const poseOfA = posesA[indexA];
          for (let indexB = 0; indexB < collidersB.length; indexB++) {
            const colliderB = collidersB[indexB];
            if (!colliderA.canCollideWith(colliderB))
              continue;
            const poseOfB = posesB[indexB];
            if (colliderA.sensor || colliderB.sensor) {
              if (collidersOverlap(colliderA, poseOfA, colliderB, poseOfB))
                this.sensorOverlaps.push({ bodyA, bodyB, colliderA, colliderB });
              continue;
            }
            let manifold = this.manifoldPool[manifolds.length];
            if (!manifold) {
              manifold = { bodyA, bodyB, colliderA, colliderB, points: [] };
              this.manifoldPool.push(manifold);
            }
            const points = manifold.points;
            points.length = 0;
            collide(colliderA, poseOfA, colliderB, poseOfB, points, margin);
            reduceManifold(points);
            if (points.length === 0)
              continue;
            manifold.bodyA = bodyA;
            manifold.bodyB = bodyB;
            manifold.colliderA = colliderA;
            manifold.colliderB = colliderB;
            manifolds.push(manifold);
            if (bodyB.type !== "static" && points.some((point2) => point2.depth > -TOUCHING_GAP)) {
              this.touchingFirst.push(bodyA);
              this.touchingSecond.push(bodyB);
            }
          }
        }
      }
    } finally {
      usePointPool(void 0);
    }
    return manifolds;
  }
  /** Makes the position-based solver's contacts for the step from the manifolds. */
  detectContacts() {
    this.activeContacts = [];
    this.patches = [];
    for (const { bodyA, bodyB, colliderA, colliderB, points } of this.findManifolds()) {
      const patch = points.map((contactPoint2) => new ContactConstraint(bodyA, bodyB, colliderA, colliderB, contactPoint2));
      this.activeContacts.push(...patch);
      this.patches.push(new ContactPatch(bodyA, bodyB, patch));
    }
  }
  /**
   * Every contact's normal first, then friction, in both passes: friction applied before another
   * contact's normal correction would be undone by it. Static friction runs twice, since putting
   * one point of a patch back moves the others a little. Each patch decides whether it holds
   * after the ones before it have had their go, so it is only asked to stop what they left.
   */
  solvePositions(substep) {
    for (const contact of this.activeContacts)
      contact.beginSubstep();
    for (const contact of this.activeContacts)
      contact.separate(substep);
    this.holdingPatches.length = 0;
    for (const patch of this.patches) {
      if (!patch.canHold())
        continue;
      patch.removeSlide(substep);
      this.holdingPatches.push(patch);
    }
    for (const contact of this.activeContacts)
      contact.holdRolling();
    for (let pass = 1; pass < STATIC_FRICTION_PASSES; pass++) {
      for (const patch of this.holdingPatches)
        patch.removeSlide(substep);
    }
  }
  solveVelocities(substep, gravityStrength) {
    for (const contact of this.activeContacts)
      contact.settleNormalSpeed(substep, gravityStrength);
    for (const contact of this.activeContacts)
      contact.resistSliding();
    for (const contact of this.activeContacts)
      contact.resistRolling();
    for (const contact of this.activeContacts)
      contact.accumulateImpulse();
  }
  /**
   * Brings the entries up to date with the bodies: adds new ones, drops ones that are gone or have
   * no colliders left, and works out each body's travel and swept bounds. A static or sleeping
   * body keeps the bounds it had until something moves it.
   */
  updateEntries(bodies, timestep) {
    const stepNumber = ++this.stepNumber;
    this.sleepersOutsideTree = false;
    let anyGone = false;
    for (const body of bodies) {
      if (body.colliders.length === 0)
        continue;
      let entry = body.pairSearchEntry;
      if (!entry) {
        entry = { item: body, bounds: new Box35(), travel: 0, slideTravel: 0, turnTravel: 0, seenOnStep: 0, fixed: false, leaf: void 0, order: 0 };
        body.pairSearchEntry = entry;
        this.entries.push(entry);
        this.entriesChanged = true;
      }
      entry.seenOnStep = stepNumber;
      const fixed = body.type === "static" || body.isSleeping;
      const placed = entry.leaf !== void 0 || this.unboundedFixed.has(entry);
      entry.fixed = fixed;
      if (fixed && !body.boundsStale) {
        if (!placed)
          this.placeFixed(entry);
        continue;
      }
      measureTravel(entry, timestep);
      this.sweptBounds(body, entry.travel, entry.bounds);
      body.boundsStale = !fixed;
      this.entriesChanged = true;
      if (placed)
        this.removeFixed(entry);
      if (fixed)
        this.placeFixed(entry);
    }
    for (const entry of this.entries)
      if (entry.seenOnStep !== stepNumber)
        anyGone = true;
    if (!anyGone)
      return;
    for (const entry of this.entries) {
      if (entry.seenOnStep === stepNumber)
        continue;
      this.removeFixed(entry);
      if (entry.item.pairSearchEntry === entry)
        entry.item.pairSearchEntry = void 0;
    }
    this.entries = this.entries.filter((entry) => entry.seenOnStep === stepNumber);
    this.entriesChanged = true;
  }
  /** Notes that bodies have been put to sleep, which the tree has yet to take in (see `wakeAround`). */
  bodiesFellAsleep() {
    this.sleepersOutsideTree = true;
  }
  /**
   * Wakes the sleeping bodies whose bounds overlap `body`'s, where the search last saw it and
   * where it is now: when it is taken away, moved by hand, or given other colliders or mass, what
   * rests on it, hangs on it or has it moved into it can't stay asleep, held up by nothing.
   */
  wakeAround(body) {
    const entry = body.pairSearchEntry;
    if (entry)
      this.wakeSleepersIn(entry.bounds, body);
    if (body.colliders.length > 0)
      this.wakeSleepersIn(this.sweptBounds(body, 0, wakeBounds), body);
  }
  wakeSleepersIn(bounds, body) {
    if (bounds.isEmpty())
      return;
    const wake = (other) => {
      if (other.item !== body && other.item.isSleeping && other.bounds.intersectsBox(bounds))
        other.item.wakeUp();
    };
    this.fixedTree.query(bounds, wake);
    for (const unbounded of this.unboundedFixed)
      wake(unbounded);
    if (this.sleepersOutsideTree) {
      for (const other of this.entries)
        if (!other.leaf && !this.unboundedFixed.has(other))
          wake(other);
    }
  }
  /** Calls `visit` with every fixed entry, but `entry` itself, whose bounds overlap `entry`'s. */
  forEachFixedOverlapping(entry, axes, visit) {
    this.overlapEntry = entry;
    this.overlapAxes = axes;
    this.overlapVisit = visit;
    this.fixedTree.query(entry.bounds, this.visitIfOverlapping);
    for (const fixed of this.unboundedFixed)
      this.visitIfOverlapping(fixed);
    this.overlapEntry = this.overlapAxes = this.overlapVisit = void 0;
  }
  visitIfOverlapping = (fixed) => {
    const entry = this.overlapEntry;
    if (fixed !== entry && boundsOverlap(entry.bounds, fixed.bounds, this.overlapAxes))
      this.overlapVisit(fixed);
  };
  placeFixed(entry) {
    const bounds = entry.bounds;
    if (Number.isFinite(bounds.min.x + bounds.min.y + bounds.min.z + bounds.max.x + bounds.max.y + bounds.max.z))
      entry.leaf = this.fixedTree.insert(entry, bounds, 0);
    else
      this.unboundedFixed.add(entry);
  }
  removeFixed(entry) {
    if (entry.leaf)
      this.fixedTree.remove(entry.leaf);
    entry.leaf = void 0;
    this.unboundedFixed.delete(entry);
  }
  sweptBounds(body, travel, bounds) {
    bounds.makeEmpty();
    for (const collider of body.colliders) {
      collider.poseIn(body, poseA);
      bounds.union(collider.bounds(poseA, boundsScratch2));
    }
    return bounds.expandByScalar(travel + CONTACT_SLOP);
  }
};
function measureTravel(entry, timestep) {
  const body = entry.item;
  entry.travel = entry.slideTravel = entry.turnTravel = 0;
  if (body.type === "static")
    return;
  let largestRadius = 0;
  for (const collider of body.colliders)
    largestRadius = Math.max(largestRadius, collider.boundingRadius + collider.offset.length());
  const slideTravel = body.velocity.length() * timestep;
  const turnTravel = body.angularVelocity.length() * largestRadius * timestep;
  if (!Number.isFinite(slideTravel + turnTravel))
    return;
  entry.travel = slideTravel + turnTravel;
  entry.slideTravel = slideTravel;
  entry.turnTravel = turnTravel;
}
function contactMargin(entryA, entryB, timestep) {
  const apart = entryA.travel + entryB.travel + CONTACT_SLOP;
  if (entryA.fixed || entryB.fixed)
    return apart;
  const closingSpeed = entryA.item.velocity.distanceTo(entryB.item.velocity);
  const closing = Math.max(closingSpeed * timestep, entryA.slideTravel, entryB.slideTravel) + entryA.turnTravel + entryB.turnTravel + CONTACT_SLOP;
  return closing < apart ? closing : apart;
}
function posesOf(body, stamp) {
  const poses = body.colliderPoses;
  if (body.posesStamp === stamp)
    return poses;
  const colliders = body.colliders;
  while (poses.length < colliders.length)
    poses.push({ position: new Vector329(), quaternion: new Quaternion10(), rotation: new Matrix310(), owner: void 0 });
  for (let index = 0; index < colliders.length; index++)
    colliders[index].poseIn(body, poses[index]);
  body.posesStamp = stamp;
  return poses;
}
function wakeIfHitHard(sleeper, other, wakeSpeed) {
  if (!sleeper.isSleeping || other.type === "static" || other.isSleeping || other.isStill)
    return;
  if (other.velocity.lengthSq() > wakeSpeed * wakeSpeed || other.angularVelocity.lengthSq() > wakeSpeed * wakeSpeed)
    sleeper.wakeUp();
}

// pkg-core/package/dist/javascript/collision/SceneQueries.js
import { Box3 as Box36, Matrix3 as Matrix311, Matrix4 as Matrix48, Quaternion as Quaternion11, Vector3 as Vector330 } from "three";
var colliderPose2 = { position: new Vector330(), quaternion: new Quaternion11(), rotation: new Matrix311() };
var rotationScratch4 = new Matrix48();
var SceneQueries = class {
  bodies;
  stepCount;
  tree = new AabbTree();
  leaves = /* @__PURE__ */ new Map();
  /** Bodies added, moved by hand or given new colliders since the tree last saw them. */
  changed = /* @__PURE__ */ new Set();
  removed = /* @__PURE__ */ new Set();
  /** The step the tree last refitted the awake bodies after, and which they were: one may have fallen asleep since, somewhere else. */
  refittedAfterStep = -1;
  awakeAtRefit = /* @__PURE__ */ new Set();
  constructor(bodies, stepCount) {
    this.bodies = bodies;
    this.stepCount = stepCount;
  }
  /** The body is new, or was moved or reshaped by hand. */
  bodyChanged(body) {
    this.changed.add(body);
    this.removed.delete(body);
  }
  bodyRemoved(body) {
    this.changed.delete(body);
    this.removed.add(body);
  }
  castRay(origin, direction2, maxDistance, filter, all) {
    this.refit();
    const hits = [];
    this.tree.castRay(origin, direction2, maxDistance, (body, reach) => {
      let nearest2 = reach;
      forEachFoundCollider(body, filter, (collider, pose) => {
        const hit = castRayAgainst(origin, direction2, nearest2, collider, pose);
        if (!hit || hit.distance > nearest2)
          return;
        if (!all) {
          nearest2 = hit.distance;
          hits.length = 0;
        }
        hits.push({ body: body.source, collider, ...hit });
      });
      return all ? maxDistance : nearest2;
    });
    return hits.sort((first, second) => first.distance - second.distance);
  }
  castShape(shape, position, quaternion, direction2, maxDistance, filter) {
    this.refit();
    const { support, bounds } = placedQueryShape(shape, position, quaternion);
    const center2 = bounds.getCenter(new Vector330());
    const halfSize = bounds.getSize(new Vector330()).multiplyScalar(0.5);
    let nearest2;
    this.tree.castBox(center2, halfSize, direction2, maxDistance, (body, reach) => {
      forEachFoundCollider(body, filter, (collider, pose) => {
        const hit = sweepAgainst(support, bounds, direction2, nearest2?.distance ?? reach, collider, pose);
        if (hit && hit.distance <= (nearest2?.distance ?? reach))
          nearest2 = { body: body.source, collider, ...hit };
      });
      return nearest2?.distance ?? reach;
    });
    return nearest2;
  }
  overlap(shape, position, quaternion, filter) {
    this.refit();
    const { support, bounds } = placedQueryShape(shape, position, quaternion);
    const hits = [];
    this.tree.query(bounds, (body) => {
      forEachFoundCollider(body, filter, (collider, pose) => {
        if (overlapsCollider(support, bounds, collider, pose))
          hits.push({ body: body.source, collider });
      });
    });
    return hits;
  }
  /** Brings the tree up to date: bodies changed by hand, and the awake ones after a step. */
  refit() {
    for (const body of this.removed)
      this.removeLeaf(body);
    this.removed.clear();
    const step = this.stepCount();
    if (step !== this.refittedAfterStep) {
      this.refittedAfterStep = step;
      const awake = /* @__PURE__ */ new Set();
      for (const body of this.bodies()) {
        if (body.type === "static" || body.isSleeping)
          continue;
        awake.add(body);
        this.refitBody(body);
      }
      for (const body of this.awakeAtRefit)
        if (!awake.has(body) && this.leaves.has(body))
          this.refitBody(body);
      this.awakeAtRefit = awake;
    }
    for (const body of this.changed)
      this.refitBody(body);
    this.changed.clear();
    this.tree.rebuildIfWorthwhile();
  }
  refitBody(body) {
    const leaf = this.leaves.get(body);
    if (body.colliders.length === 0) {
      if (leaf)
        this.removeLeaf(body);
      return;
    }
    boundsOf(body, bodyBounds);
    if (leaf)
      this.tree.move(leaf, bodyBounds);
    else
      this.leaves.set(body, this.tree.insert(body, bodyBounds, body.type === "static" ? 0 : void 0));
  }
  removeLeaf(body) {
    const leaf = this.leaves.get(body);
    if (!leaf)
      return;
    this.tree.remove(leaf);
    this.leaves.delete(body);
  }
};
var bodyBounds = new Box36();
var colliderBounds = new Box36();
function boundsOf(body, target) {
  target.makeEmpty();
  for (const collider of body.colliders) {
    collider.poseIn(body, colliderPose2);
    target.union(collider.bounds(colliderPose2, colliderBounds));
  }
  return target;
}
function placedQueryShape(shape, position, quaternion) {
  const pose = {
    position: shape.offset.clone().applyQuaternion(quaternion).add(position),
    quaternion: quaternion.clone().multiply(shape.rotation),
    rotation: new Matrix311()
  };
  pose.rotation.setFromMatrix4(rotationScratch4.makeRotationFromQuaternion(pose.quaternion));
  const support = supportShapeOf(shape, pose);
  if (!support)
    throw new EulerError(`A ${shape.shape} collider can't be cast or tested for overlaps; use a convex shape`);
  return { support, bounds: shape.bounds(pose, new Box36()) };
}
function forEachFoundCollider(body, filter, visit) {
  if (isExcluded(body.source, filter.exclude))
    return;
  for (const collider of body.colliders) {
    if (collider.sensor && !filter.includeSensors)
      continue;
    if (((filter.collidesWith ?? 4294967295) & collider.collisionGroups) === 0)
      continue;
    if (filter.filter && !filter.filter(body.source, collider))
      continue;
    collider.poseIn(body, colliderPose2);
    visit(collider, colliderPose2);
  }
}
function isExcluded(body, exclude) {
  if (!exclude)
    return false;
  return Array.isArray(exclude) ? exclude.includes(body) : exclude === body;
}

// pkg-core/package/dist/javascript/DistanceJointSolver.js
import { Vector3 as Vector331 } from "three";
var pointA2 = new Vector331();
var pointB2 = new Vector331();
var velocityA2 = new Vector331();
var velocityB2 = new Vector331();
var impulse2 = new Vector331();
var DistanceJointSolver = class {
  joint;
  bodyA;
  bodyB;
  bodies;
  direction = new Vector331();
  taut = false;
  constructor(joint, bodyA, bodyB) {
    this.joint = joint;
    this.bodyA = bodyA;
    this.bodyB = bodyB;
    this.bodies = bodyB ? [bodyA, bodyB] : [bodyA];
  }
  solvePositions(substep) {
    const distance = this.measureAnchors();
    const error = distance - this.joint.length;
    this.taut = distance > 1e-12 && !(this.joint.slack && error <= 0);
    if (!this.taut) {
      this.joint.tension = 0;
      return;
    }
    this.direction.subVectors(pointA2, pointB2).divideScalar(distance);
    const impulseMagnitude = correctPosition({ bodyA: this.bodyA, pointA: pointA2, bodyB: this.bodyB, pointB: pointB2, direction: this.direction, error, compliance: this.joint.compliance }, substep);
    this.joint.tension = -impulseMagnitude / (substep * substep);
  }
  /** Reports the tension as the force on body B, toward body A; or, for a joint to the world, on body A toward its fixed point. */
  finishStep() {
    this.joint.force.copy(this.direction).multiplyScalar(this.taut ? (this.bodyB ? 1 : -1) * this.joint.tension : 0);
    this.joint.torque.set(0, 0, 0);
  }
  solveVelocities(substep) {
    const damping = this.joint.damping;
    if (!this.taut || damping <= 0)
      return;
    this.measureAnchors();
    const closingSpeed = this.relativeVelocityAlongJoint();
    const inverseMassA = generalizedInverseMass(this.bodyA, pointA2, this.direction);
    const inverseMassB = this.bodyB ? generalizedInverseMass(this.bodyB, pointB2, this.direction) : 0;
    if (inverseMassA + inverseMassB === 0)
      return;
    const speedChange = -closingSpeed * Math.min(damping * substep, 1);
    impulse2.copy(this.direction).multiplyScalar(speedChange / (inverseMassA + inverseMassB));
    applyVelocityImpulse(this.bodyA, impulse2, pointA2);
    if (this.bodyB)
      applyVelocityImpulse(this.bodyB, impulse2.negate(), pointB2);
  }
  /** Puts the anchors' world positions in `pointA` and `pointB` and returns the distance between them. */
  measureAnchors() {
    this.bodyA.pointToWorld(this.joint.anchorA, pointA2);
    if (this.bodyB)
      this.bodyB.pointToWorld(this.joint.anchorB, pointB2);
    else
      pointB2.copy(this.joint.anchorB);
    return pointA2.distanceTo(pointB2);
  }
  relativeVelocityAlongJoint() {
    this.bodyA.pointVelocity(pointA2, velocityA2);
    if (this.bodyB)
      this.bodyB.pointVelocity(pointB2, velocityB2);
    else
      velocityB2.set(0, 0, 0);
    return velocityA2.sub(velocityB2).dot(this.direction);
  }
};

// pkg-core/package/dist/javascript/SixDofJointSolver.js
import { Matrix3 as Matrix312, Quaternion as Quaternion12, Vector3 as Vector332 } from "three";
var pointA3 = new Vector332();
var pointB3 = new Vector332();
var orientationA = new Quaternion12();
var orientationB = new Quaternion12();
var inverseA = new Quaternion12();
var inverseB = new Quaternion12();
var relative = new Quaternion12();
var turn = { twist: 0, swing: new Vector332() };
var rotationError = new Vector332();
var offset3 = new Vector332();
var axis2 = new Vector332();
var correctionDirection = new Vector332();
var angularImpulse = new Vector332();
var velocityA3 = new Vector332();
var velocityB3 = new Vector332();
var impulse3 = new Vector332();
var rotation = new Vector332();
var relativeSpin = new Vector332();
var turnedBase = new Vector332();
var startA3 = new Vector332();
var startB3 = new Vector332();
var SixDofJointSolver = class {
  joint;
  bodies;
  /** Positional impulses on the moving body summed over the step, for the force and torque it carried. */
  linearImpulse = new Vector332();
  angularImpulse = new Vector332();
  /** Drive impulses on the moving body summed over the step. */
  driveLinearImpulse = new Vector332();
  driveAngularImpulse = new Vector332();
  substepsThisStep = 0;
  /**
   * The angular rows the position pass held on this substep, and for each, the way it pushed (+1
   * or -1 along the axis), or 0 for a locked row, which holds both ways.
   */
  heldAxes = [new Vector332(), new Vector332(), new Vector332()];
  heldDirections = new Float64Array(3);
  heldCount = 0;
  /** The angular rows to take back on the current substep: up to three axes, and how far about each. */
  rowAxes = [new Vector332(), new Vector332(), new Vector332()];
  rowAmounts = new Float64Array(3);
  rowCount = 0;
  substepLength = 0;
  /**
   * What the drives' springs pulled with on this substep, in N or N·m along each axis (linear
   * then angular), and what they would have without their limits: a drive's spring and damping
   * together give no more than its limit, the damping only what the spring leaves.
   */
  servoLoads = new Float64Array(6);
  servoPulls = new Float64Array(6);
  /** The same for the orientation drive, along the axis it turned about. */
  orientationServoAxis = new Vector332();
  orientationServoLoad = 0;
  orientationServoPull = 0;
  /** The angular impulse the last `turnB` would have given without its limit. */
  unlimitedTurn = 0;
  /** The body the joint's base frame is on (none, for a joint to the world), and the one whose frame moves against it. */
  base;
  moving;
  baseFrame;
  movingFrame;
  constructor(joint, bodyA, bodyB) {
    this.joint = joint;
    this.bodies = bodyB ? [bodyA, bodyB] : [bodyA];
    this.base = bodyB ? bodyA : void 0;
    this.moving = bodyB ?? bodyA;
    const roles = joint.roles;
    this.baseFrame = roles.base;
    this.movingFrame = roles.moving;
  }
  solvePositions(substep) {
    this.substepsThisStep++;
    this.substepLength = substep;
    const angular = this.joint.angular;
    this.measure();
    this.rowCount = 0;
    this.heldCount = 0;
    if (angular[0] === "locked" && angular[1] === "locked" && angular[2] === "locked") {
      relative.multiplyQuaternions(orientationA, inverseB.copy(orientationB).invert());
      const sign = relative.w < 0 ? -2 : 2;
      this.addRow(worldX, sign * relative.x, 0, true);
      this.addRow(worldY, sign * relative.y, 0, true);
      this.addRow(worldZ, sign * relative.z, 0, true);
    } else {
      swingExcess(turn.swing, angular[1], angular[2], rotationError);
      if (swingCone(angular[1], angular[2])) {
        const excessAngle = rotationError.length();
        if (excessAngle > 0)
          this.addRow(rotationError.applyQuaternion(orientationA).divideScalar(excessAngle), -excessAngle, -1, true);
      } else {
        for (const index of [1, 2]) {
          const amount = -rotationError.getComponent(index);
          const locked = angular[index] === "locked";
          if (amount !== 0 || locked)
            this.addRow(frameAxis(orientationA, index, axis2), amount, locked ? 0 : Math.sign(amount), locked || amount !== 0);
        }
      }
      const twistExcess = excess(turn.twist, angular[0]);
      const twistLocked = angular[0] === "locked";
      if (twistExcess !== 0 || twistLocked)
        this.addRow(frameAxis(orientationB, 0, axis2), -twistExcess, twistLocked ? 0 : -Math.sign(twistExcess), true);
    }
    if (this.rowCount > 0)
      this.turnAbout();
    this.measure(false);
    offset3.subVectors(pointB3, pointA3).applyQuaternion(inverseA);
    const linear = this.joint.linear;
    offset3.set(excess(offset3.x, linear[0]), excess(offset3.y, linear[1]), excess(offset3.z, linear[2])).applyQuaternion(orientationA);
    const error = offset3.length();
    if (error > 0 && linear.every((motion) => motion === "locked")) {
      this.holdPoint(offset3);
    } else if (error > 0) {
      correctionDirection.copy(offset3).divideScalar(error);
      const impulseMagnitude = correctPosition({ bodyA: this.moving, pointA: pointB3, bodyB: this.base, pointB: pointA3, direction: correctionDirection, error }, substep);
      this.linearImpulse.addScaledVector(correctionDirection, impulseMagnitude);
    }
    this.pullServos(substep);
    this.holdFriction(substep);
  }
  /**
   * Static friction: puts back how far each axis the joint doesn't lock moved on this substep,
   * when that takes no more than the friction allows, as contacts hold a resting body. Friction
   * acting only on velocities would let gravity creep the joint round a little every substep.
   * When it can't hold, the velocity pass slows the axis instead. Not for ball joints: see below.
   */
  holdFriction(substep) {
    const { friction, linearFriction, angular, linear } = this.joint;
    const reachSquared = substep * substep;
    if (friction > 0 && !turnsFreely(angular)) {
      for (let index = 0; index < 3; index++) {
        if (angular[index] === "locked")
          continue;
        this.measure();
        this.angularAxis(index, axis2);
        this.holdTurn(axis2, this.turnSinceSubstepStart(relativeSpin).dot(axis2), friction * reachSquared);
      }
    }
    if (linearFriction > 0) {
      this.measure(false);
      pointAtSubstepStart(this.moving, this.movingFrame.position, startB3);
      if (this.base)
        pointAtSubstepStart(this.base, this.baseFrame.position, startA3);
      else
        startA3.copy(pointA3);
      offset3.subVectors(pointB3, startB3).sub(startA3.sub(pointA3).negate());
      for (let index = 0; index < 3; index++) {
        if (linear[index] === "locked")
          continue;
        frameAxis(orientationA, index, axis2);
        const moved = offset3.dot(axis2);
        const inverseMass = generalizedInverseMass(this.moving, pointB3, axis2) + (this.base ? generalizedInverseMass(this.base, pointA3, axis2) : 0);
        if (moved === 0 || inverseMass === 0 || Math.abs(moved) / inverseMass > linearFriction * reachSquared)
          continue;
        this.linearImpulse.addScaledVector(axis2, correctPosition({ bodyA: this.moving, pointA: pointB3, bodyB: this.base, pointB: pointA3, direction: axis2, error: moved, inverseMass }, substep));
      }
    }
  }
  /**
   * The position part of the drives: each pulls its axis toward its target as an XPBD spring of
   * compliance 1 / stiffness, at most its force, which at rest holds the axis exactly where the
   * spring's pull balances the load. Their damping, and motors, act on velocities.
   */
  pullServos(substep) {
    const { linearDrives, angularDrives, linear, angular, orientationDrive } = this.joint;
    const reachSquared = substep * substep;
    this.servoLoads.fill(0);
    this.servoPulls.fill(0);
    this.orientationServoLoad = 0;
    this.orientationServoPull = 0;
    for (let index = 0; index < 3; index++) {
      const drive = linearDrives[index];
      if (!drive || !hasSpring(drive) || drive.targetPosition === void 0 || linear[index] === "locked")
        continue;
      this.measure();
      offset3.subVectors(pointB3, pointA3).applyQuaternion(inverseA);
      frameAxis(orientationA, index, axis2);
      const inverseMass = generalizedInverseMass(this.moving, pointB3, axis2) + (this.base ? generalizedInverseMass(this.base, pointA3, axis2) : 0);
      const compliance = 1 / driveGains(drive, inverseMass).stiffness;
      const resistance = inverseMass + compliance / reachSquared;
      const error = offset3.getComponent(index) - drive.targetPosition;
      const limited = Math.sign(error) * Math.min(Math.abs(error), driveLimit(drive, substep) * substep * resistance);
      const impulseMagnitude = correctPosition({ bodyA: this.moving, pointA: pointB3, bodyB: this.base, pointB: pointA3, direction: axis2, error: limited, compliance }, substep);
      this.linearImpulse.addScaledVector(axis2, impulseMagnitude);
      this.servoLoads[index] = impulseMagnitude / reachSquared;
      this.servoPulls[index] = -error / resistance / reachSquared;
    }
    for (let index = 0; index < 3; index++) {
      const drive = angularDrives[index];
      if (!drive || !hasSpring(drive) || drive.targetPosition === void 0 || angular[index] === "locked")
        continue;
      this.measure();
      this.angularAxis(index, axis2);
      const position = index === 0 ? turn.twist : turn.swing.getComponent(index);
      const compliance = 1 / driveGains(drive, this.gainInverseMass(axis2)).stiffness;
      const amount = this.turnB(rotation.copy(axis2).multiplyScalar(drive.targetPosition - position), compliance, driveLimit(drive, substep) * substep, substep);
      const along = rotation.dot(axis2);
      this.servoLoads[3 + index] = amount * along / reachSquared;
      this.servoPulls[3 + index] = this.unlimitedTurn * along / reachSquared;
    }
    if (orientationDrive && hasSpring(orientationDrive)) {
      this.measure(false);
      turnToTarget(orientationA, orientationDrive.target, orientationB, rotation);
      const angle = rotation.length();
      if (angle > 1e-12) {
        const compliance = 1 / driveGains(orientationDrive, this.gainInverseMass(axis2.copy(rotation).divideScalar(angle))).stiffness;
        const amount = this.turnB(rotation, compliance, (orientationDrive.maxTorque ?? Infinity) * reachSquared, substep);
        this.orientationServoAxis.copy(rotation);
        this.orientationServoLoad = amount / reachSquared;
        this.orientationServoPull = this.unlimitedTurn / reachSquared;
      }
    }
  }
  solveVelocities(substep) {
    this.settleHeldRows();
    const { linearDrives, angularDrives, linear, angular, orientationDrive, friction, linearFriction } = this.joint;
    if (!linearDrives.some(Boolean) && !angularDrives.some(Boolean) && !orientationDrive && friction <= 0 && linearFriction <= 0)
      return;
    this.measure();
    offset3.subVectors(pointB3, pointA3).applyQuaternion(inverseA);
    for (let index = 0; index < 3; index++) {
      const drive = linearDrives[index];
      if (!drive || linear[index] === "locked")
        continue;
      frameAxis(orientationA, index, axis2);
      const speed = this.pointSpeedAlong(axis2);
      const inverseMass = generalizedInverseMass(this.moving, pointB3, axis2) + (this.base ? generalizedInverseMass(this.base, pointA3, axis2) : 0);
      const driven = driveImpulse(velocityPart(drive, inverseMass), offset3.getComponent(index), speed, inverseMass, substep);
      this.pushAlong(axis2, withinWhatIsLeft(driven, driveLimit(drive, substep), this.servoLoads[index] * substep, this.servoPulls[index] * substep));
    }
    for (let index = 0; index < 3; index++) {
      const drive = angularDrives[index];
      if (!drive || angular[index] === "locked")
        continue;
      this.angularAxis(index, axis2);
      const inverseMass = this.angularInverseMassAbout(axis2);
      const position = index === 0 ? turn.twist : turn.swing.getComponent(index);
      const driven = driveImpulse(velocityPart(drive, this.gainInverseMass(axis2)), position, this.spinAbout(axis2), inverseMass, substep);
      this.turnAlong(axis2, withinWhatIsLeft(driven, driveLimit(drive, substep), this.servoLoads[3 + index] * substep, this.servoPulls[3 + index] * substep));
    }
    if (orientationDrive)
      this.dampSpin(orientationDrive, substep);
    if (friction > 0 && turnsFreely(angular)) {
      relativeSpin.copy(this.moving.angularVelocity);
      if (this.base)
        relativeSpin.sub(this.base.angularVelocity);
      const spin = relativeSpin.length();
      if (spin > 0) {
        axis2.copy(relativeSpin).divideScalar(spin);
        this.turnAlong(axis2, stopping(spin, this.angularInverseMassAbout(axis2), friction * substep));
      }
    } else if (friction > 0) {
      for (let index = 0; index < 3; index++) {
        if (angular[index] === "locked")
          continue;
        this.angularAxis(index, axis2);
        this.turnAlong(axis2, stopping(this.spinAbout(axis2), this.angularInverseMassAbout(axis2), friction * substep));
      }
    }
    if (linearFriction > 0) {
      for (let index = 0; index < 3; index++) {
        if (linear[index] === "locked")
          continue;
        frameAxis(orientationA, index, axis2);
        const inverseMass = generalizedInverseMass(this.moving, pointB3, axis2) + (this.base ? generalizedInverseMass(this.base, pointA3, axis2) : 0);
        this.pushAlong(axis2, stopping(this.pointSpeedAlong(axis2), inverseMass, linearFriction * substep));
      }
    }
  }
  /** How far the moving body has turned relative to the base this substep, as a rotation vector, into `target`. */
  turnSinceSubstepStart(target) {
    rotationSinceSubstepStart(this.moving, target);
    if (this.base)
      target.sub(rotationSinceSubstepStart(this.base, turnedBase));
    return target;
  }
  /**
   * Turns the bodies back by `turned` about the unit `direction`, if an angular impulse no bigger
   * than `limit` can: about the joint's point if it holds one, as the bodies turn about it.
   */
  holdTurn(direction2, turned4, limit) {
    if (turned4 === 0)
      return;
    const linear = this.joint.linear;
    if (linear[0] !== "locked" || linear[1] !== "locked" || linear[2] !== "locked") {
      const inverseMass2 = this.angularInverseMassAbout(direction2);
      if (inverseMass2 > 0 && Math.abs(turned4) / inverseMass2 <= limit)
        this.turnB(rotation.copy(direction2).multiplyScalar(-turned4));
      return;
    }
    const movingShare = pinnedAbout(this.moving, pointB3, direction2);
    const baseShare = this.base ? pinnedAbout(this.base, pointA3, direction2) : 0;
    const inverseMass = movingShare + baseShare;
    if (inverseMass === 0 || Math.abs(turned4) / inverseMass > limit)
      return;
    turnAboutPoint(this.moving, rotation.copy(direction2).multiplyScalar(-turned4 * movingShare / inverseMass), pointB3);
    if (this.base)
      turnAboutPoint(this.base, rotation.copy(direction2).multiplyScalar(turned4 * baseShare / inverseMass), pointA3);
    this.angularImpulse.addScaledVector(direction2, -turned4 / inverseMass);
  }
  /**
   * The velocity part of an orientation drive: its damping against the moving frame's whole spin
   * relative to the base, or for one without a spring, holding the spin at zero as far as its
   * torque allows.
   */
  dampSpin(drive, substep) {
    relativeSpin.copy(this.moving.angularVelocity);
    if (this.base)
      relativeSpin.sub(this.base.angularVelocity);
    const spin = relativeSpin.length();
    if (spin < 1e-9)
      return;
    axis2.copy(relativeSpin).divideScalar(spin);
    const inverseMass = this.angularInverseMassAbout(axis2);
    const damping = hasSpring(drive) ? driveGains(drive, this.gainInverseMass(axis2)).damping : drive.damping ?? Infinity;
    const driven = driveImpulse({ damping }, 0, spin, inverseMass, substep);
    const along = this.orientationServoAxis.dot(axis2) * substep;
    this.turnAlong(axis2, withinWhatIsLeft(driven, (drive.maxTorque ?? Infinity) * substep, this.orientationServoLoad * along, this.orientationServoPull * along));
  }
  /** An angular axis of the joint in world space: the twist about the moving frame's x, the swings about the base's y and z. */
  angularAxis(index, target) {
    return index === 0 ? frameAxis(orientationB, 0, target) : frameAxis(orientationA, index, target);
  }
  /**
   * How hard the joint is to turn about `direction`, for drives set by frequency: about the point
   * it holds, if it holds one, or else about the bodies' centres of mass.
   */
  gainInverseMass(direction2) {
    const linear = this.joint.linear;
    if (linear[0] !== "locked" || linear[1] !== "locked" || linear[2] !== "locked")
      return this.angularInverseMassAbout(direction2);
    return pinnedAbout(this.moving, pointB3, direction2) + (this.base ? pinnedAbout(this.base, pointA3, direction2) : 0);
  }
  angularInverseMassAbout(direction2) {
    return angularInverseMass(this.moving, direction2) + (this.base ? angularInverseMass(this.base, direction2) : 0);
  }
  /** How fast the moving body turns about `direction` relative to the base. */
  spinAbout(direction2) {
    return this.moving.angularVelocity.dot(direction2) - (this.base?.angularVelocity.dot(direction2) ?? 0);
  }
  /** Pushes the moving frame's origin along the unit `direction` by `amount` (N·s), and the base's back; counted in the loads. */
  pushAlong(direction2, amount) {
    if (amount === 0)
      return;
    impulse3.copy(direction2).multiplyScalar(amount);
    applyVelocityImpulse(this.moving, impulse3, pointB3);
    if (this.base)
      applyVelocityImpulse(this.base, impulse3.negate(), pointA3);
    this.driveLinearImpulse.addScaledVector(direction2, amount);
  }
  /** Turns the moving body about the unit `direction` by the angular impulse `amount` (N·m·s), and the base back; counted in the loads. */
  turnAlong(direction2, amount) {
    if (amount === 0)
      return;
    angularImpulse.copy(direction2).multiplyScalar(amount);
    applyAngularVelocityImpulse(this.moving, angularImpulse);
    if (this.base)
      applyAngularVelocityImpulse(this.base, angularImpulse.negate());
    this.driveAngularImpulse.addScaledVector(direction2, amount);
  }
  /** Writes the force and torque the joint carried over the step, then starts the next. */
  finishStep(timestep) {
    const substeps = Math.max(this.substepsThisStep, 1);
    const positional = 1 / (this.substepLength * this.substepLength * substeps) || 0;
    this.joint.force.copy(this.linearImpulse).multiplyScalar(positional).addScaledVector(this.driveLinearImpulse, 1 / timestep);
    this.joint.torque.copy(this.angularImpulse).multiplyScalar(positional).addScaledVector(this.driveAngularImpulse, 1 / timestep);
    this.linearImpulse.set(0, 0, 0);
    this.angularImpulse.set(0, 0, 0);
    this.driveLinearImpulse.set(0, 0, 0);
    this.driveAngularImpulse.set(0, 0, 0);
    this.substepsThisStep = 0;
  }
  /** The joint's frames in world space now, base into the A scratch pose and moving into the B one, with the moving frame's turn in the base's. */
  measure(withTurn = true) {
    worldFrame2(this.base, this.baseFrame, pointA3, orientationA);
    worldFrame2(this.moving, this.movingFrame, pointB3, orientationB);
    inverseA.copy(orientationA).invert();
    if (withTurn)
      swingAndTwist(relative.multiplyQuaternions(inverseA, orientationB), turn);
  }
  /**
   * Moves the frames' origins together by `gap` (the moving one's offset from the base's, world
   * space) with the positional impulse P = K⁻¹ gap, K being the two bodies' effective inverse mass
   * at their anchors, m⁻¹ E - [r]× I⁻¹ [r]× summed: exact in every direction at once. Along the
   * gap alone, a body that turns easily one way and not another would be turned off to the side,
   * and the next correction would have to turn it back.
   */
  holdPoint(gap) {
    pairInverseInertia.set(0, 0, 0, 0, 0, 0, 0, 0, 0);
    addPointInverseMass(this.moving, pointB3, pairInverseInertia);
    if (this.base)
      addPointInverseMass(this.base, pointA3, pairInverseInertia);
    if (!(Math.abs(pairInverseInertia.determinant()) > 1e-30))
      return;
    impulse3.copy(gap).applyMatrix3(pairInverseInertia.invert()).negate();
    applyPositionalImpulse(this.moving, impulse3, pointB3);
    this.linearImpulse.add(impulse3);
    if (this.base)
      applyPositionalImpulse(this.base, impulse3.negate(), pointA3);
  }
  /**
   * Adds a row to take back on this substep: turn the moving frame by `amount` about the unit
   * `rowAxis` (copied). If `held`, the velocity pass then stops spin against it: both ways for a
   * locked axis (`direction` 0), only against `direction` (+1 or -1) for a limit.
   */
  addRow(rowAxis, amount, direction2, held) {
    if (amount !== 0) {
      this.rowAxes[this.rowCount].copy(rowAxis);
      this.rowAmounts[this.rowCount] = amount;
      this.rowCount++;
    }
    if (held) {
      this.heldAxes[this.heldCount].copy(rowAxis);
      this.heldDirections[this.heldCount] = direction2;
      this.heldCount++;
    }
  }
  /**
   * After the positions: takes out the spin that would carry the frames further against the rows
   * held, as contacts take out the speed into them, so that a limb resting against a limit stays
   * still instead of trembling against it.
   */
  settleHeldRows() {
    let count = 0;
    for (let held = 0; held < this.heldCount; held++) {
      const rowAxis = this.heldAxes[held];
      const spin = this.moving.angularVelocity.dot(rowAxis) - (this.base?.angularVelocity.dot(rowAxis) ?? 0);
      const direction2 = this.heldDirections[held];
      if (direction2 !== 0 && spin * direction2 >= 0)
        continue;
      this.rowAxes[count].copy(rowAxis);
      this.rowAmounts[count] = -spin;
      count++;
    }
    this.heldCount = 0;
    if (count === 0)
      return;
    this.rowCount = count;
    if (!this.solveRows())
      return;
    applyAngularVelocityImpulse(this.moving, angularImpulse);
    if (this.base)
      applyAngularVelocityImpulse(this.base, angularImpulse.negate());
  }
  /**
   * Turns the moving body relative to the base by each row's amount about its axis, all at once:
   * the angular positional impulse P = Σ λₖ aₖ for which the turn it makes, (I_A⁻¹ + I_B⁻¹) P,
   * has exactly those amounts along the axes. Taking each axis back on its own would not do:
   * about a long, thin body's axis it turns far more easily than across it, so a turn about one
   * axis spills over onto the others and the corrections ring.
   */
  turnAbout() {
    if (!this.solveRows())
      return;
    applyAngularPositionalImpulse(this.moving, angularImpulse);
    this.angularImpulse.add(angularImpulse);
    if (this.base)
      applyAngularPositionalImpulse(this.base, angularImpulse.negate());
  }
  /** The impulse P = Σ λₖ aₖ, into `angularImpulse`, whose turn has the rows' amounts along their axes; false if there is none. */
  solveRows() {
    pairInverseInertia.set(0, 0, 0, 0, 0, 0, 0, 0, 0);
    if (this.moving.isMovable)
      addInto(pairInverseInertia, this.moving.worldInverseInertia);
    if (this.base?.isMovable)
      addInto(pairInverseInertia, this.base.worldInverseInertia);
    const rows = this.rowCount;
    for (let column = 0; column < rows; column++) {
      spill.copy(this.rowAxes[column]).applyMatrix3(pairInverseInertia);
      for (let row = 0; row < rows; row++)
        effective[3 * row + column] = this.rowAxes[row].dot(spill);
    }
    if (!solveSmall(effective, this.rowAmounts, rows, multipliers))
      return false;
    angularImpulse.set(0, 0, 0);
    for (let row = 0; row < rows; row++)
      angularImpulse.addScaledVector(this.rowAxes[row], multipliers[row]);
    return true;
  }
  /**
   * Turns the moving body by the rotation vector `rotation` (world space) relative to the base,
   * sharing it by how easily each turns; with a compliance, only as far as a spring that soft
   * would, and with a limit, by an angular positional impulse no bigger than it. Returns that
   * impulse, along `rotation`, which it leaves a unit vector.
   */
  turnB(rotation2, compliance = 0, limit = Infinity, substep = 1) {
    const angle = rotation2.length();
    if (angle < 1e-12)
      return 0;
    rotation2.divideScalar(angle);
    const inverseMass = angularInverseMass(this.moving, rotation2) + (this.base ? angularInverseMass(this.base, rotation2) : 0);
    if (inverseMass === 0)
      return 0;
    this.unlimitedTurn = angle / (inverseMass + compliance / (substep * substep));
    const amount = Math.min(this.unlimitedTurn, limit);
    angularImpulse.copy(rotation2).multiplyScalar(amount);
    applyAngularPositionalImpulse(this.moving, angularImpulse);
    this.angularImpulse.add(angularImpulse);
    if (this.base)
      applyAngularPositionalImpulse(this.base, angularImpulse.negate());
    return amount;
  }
  /** How fast the moving frame's origin moves away from the base's along `direction`. */
  pointSpeedAlong(direction2) {
    this.moving.pointVelocity(pointB3, velocityB3);
    if (this.base)
      this.base.pointVelocity(pointA3, velocityA3);
    else
      velocityA3.set(0, 0, 0);
    return velocityB3.sub(velocityA3).dot(direction2);
  }
};
var worldX = new Vector332(1, 0, 0);
var worldY = new Vector332(0, 1, 0);
var worldZ = new Vector332(0, 0, 1);
var pairInverseInertia = new Matrix312();
var spill = new Vector332();
var leverArm4 = new Vector332();
var skew = new Matrix312();
var turned = new Matrix312();
function addPointInverseMass(body, point2, target) {
  if (!body.isMovable)
    return;
  leverArm4.subVectors(point2, body.worldCenterOfMass);
  skew.set(0, -leverArm4.z, leverArm4.y, leverArm4.z, 0, -leverArm4.x, -leverArm4.y, leverArm4.x, 0);
  turned.multiplyMatrices(skew, body.worldInverseInertia).multiply(skew);
  for (let element = 0; element < 9; element++)
    target.elements[element] = target.elements[element] - turned.elements[element];
  for (const diagonal of [0, 4, 8])
    target.elements[diagonal] = target.elements[diagonal] + body.inverseMass;
}
function addInto(target, addend) {
  for (let element = 0; element < 9; element++)
    target.elements[element] = target.elements[element] + addend.elements[element];
}
var effective = new Float64Array(9);
var multipliers = new Float64Array(3);
function solveSmall(matrix, right, size, target) {
  if (size === 1) {
    if (!(matrix[0] > 1e-30))
      return false;
    target[0] = right[0] / matrix[0];
    return true;
  }
  if (size === 2) {
    const determinant2 = matrix[0] * matrix[4] - matrix[1] * matrix[3];
    if (!(Math.abs(determinant2) > 1e-30))
      return false;
    target[0] = (right[0] * matrix[4] - matrix[1] * right[1]) / determinant2;
    target[1] = (matrix[0] * right[1] - matrix[3] * right[0]) / determinant2;
    return true;
  }
  const cofactor00 = matrix[4] * matrix[8] - matrix[5] * matrix[7];
  const cofactor01 = matrix[5] * matrix[6] - matrix[3] * matrix[8];
  const cofactor02 = matrix[3] * matrix[7] - matrix[4] * matrix[6];
  const determinant = matrix[0] * cofactor00 + matrix[1] * cofactor01 + matrix[2] * cofactor02;
  if (!(Math.abs(determinant) > 1e-30))
    return false;
  const first = right[0];
  const second = right[1];
  const third = right[2];
  target[0] = (first * cofactor00 + second * (matrix[2] * matrix[7] - matrix[1] * matrix[8]) + third * (matrix[1] * matrix[5] - matrix[2] * matrix[4])) / determinant;
  target[1] = (first * cofactor01 + second * (matrix[0] * matrix[8] - matrix[2] * matrix[6]) + third * (matrix[2] * matrix[3] - matrix[0] * matrix[5])) / determinant;
  target[2] = (first * cofactor02 + second * (matrix[1] * matrix[6] - matrix[0] * matrix[7]) + third * (matrix[0] * matrix[4] - matrix[1] * matrix[3])) / determinant;
  return true;
}
function velocityPart(drive, inverseMass) {
  if (!hasSpring(drive))
    return drive;
  return { targetVelocity: drive.targetVelocity, damping: driveGains(drive, inverseMass).damping, maxForce: drive.maxForce };
}
var tensorScratch = new Float64Array(6);
function pinnedAbout(body, point2, direction2) {
  if (!body.isMovable)
    return 0;
  const elements = body.worldInverseInertia.elements;
  tensorScratch.set([elements[0], elements[3], elements[6], elements[4], elements[7], elements[8]]);
  leverArm4.subVectors(point2, body.worldCenterOfMass);
  return pinnedInverseInertia(tensorScratch, body.inverseMass, leverArm4.x, leverArm4.y, leverArm4.z, direction2.x, direction2.y, direction2.z);
}
function withinWhatIsLeft(impulse4, limit, used, pull) {
  return Math.min(Math.max(pull + impulse4, -limit), limit) - used;
}
function stopping(speed, inverseMass, limit) {
  if (inverseMass <= 0)
    return 0;
  return Math.min(Math.max(-speed / inverseMass, -limit), limit);
}
function worldFrame2(body, frame, position, orientation) {
  if (!body) {
    position.copy(frame.position);
    orientation.copy(frame.quaternion);
    return;
  }
  body.pointToWorld(frame.position, position);
  orientation.multiplyQuaternions(body.quaternion, frame.quaternion);
}

// pkg-core/package/dist/javascript/integration.js
import { Matrix3 as Matrix313, Quaternion as Quaternion13, Vector3 as Vector333 } from "three";
var acceleration = new Vector333();
var angularAcceleration = new Vector333();
var initialBodyAngularVelocity = new Vector333();
var bodyAngularVelocity = new Vector333();
var midpointAngularVelocity = new Vector333();
var midpointAngularMomentum = new Vector333();
var gyroscopicTorque = new Vector333();
var gyroscopicResidual = new Vector333();
var inverseOrientation = new Quaternion13();
var jacobian = new Matrix313();
var angularVelocityCross = new Matrix313();
var angularMomentumCross = new Matrix313();
var nextCenterOfMass = new Vector333();
var rotationAxis = new Vector333();
var rotationStep = new Quaternion13();
var rotatedCenterOfMass2 = new Vector333();
var stepRotationRate = new Vector333();
var endBodyAngularVelocity = new Vector333();
var MAX_GYROSCOPIC_ITERATIONS = 8;
var GYROSCOPIC_TOLERANCE_SQUARED = 1e-24;
function integrateBody(body, gravity, timestep) {
  if (body.type === "static" || body.isSleeping)
    return;
  const spinsInBodyFrame = body.isDynamic && !body.hasEvenInertia;
  if (body.isDynamic) {
    integrateLinearVelocity(body, gravity, timestep);
    integrateAngularVelocity(body, timestep);
    if (body.angularDamping > 0) {
      const kept = Math.exp(-body.angularDamping * timestep);
      stepRotationRate.multiplyScalar(kept);
      endBodyAngularVelocity.multiplyScalar(kept);
    }
  } else {
    stepRotationRate.copy(body.angularVelocity);
  }
  integratePose(body, timestep);
  if (spinsInBodyFrame) {
    body.angularVelocity.copy(endBodyAngularVelocity).applyQuaternion(body.quaternion);
  } else if (body.isDynamic && body.angularDamping > 0) {
    body.angularVelocity.copy(stepRotationRate);
  }
  body.updateDerivedState();
}
function integrateLinearVelocity(body, gravity, timestep) {
  acceleration.copy(body.force).multiplyScalar(body.inverseMass).addScaledVector(gravity, body.gravityScale);
  body.velocity.addScaledVector(acceleration, timestep);
  if (body.linearDamping > 0)
    body.velocity.multiplyScalar(Math.exp(-body.linearDamping * timestep));
}
function integrateAngularVelocity(body, timestep) {
  angularAcceleration.copy(body.torque).applyMatrix3(body.worldInverseInertia);
  body.angularVelocity.addScaledVector(angularAcceleration, timestep);
  if (body.hasEvenInertia) {
    stepRotationRate.copy(body.angularVelocity);
    return;
  }
  applyGyroscopicTerm(body, timestep);
}
function applyGyroscopicTerm(body, timestep) {
  const inertia = body.massProperties.inertia;
  inverseOrientation.copy(body.quaternion).invert();
  initialBodyAngularVelocity.copy(body.angularVelocity).applyQuaternion(inverseOrientation);
  bodyAngularVelocity.copy(initialBodyAngularVelocity);
  for (let iteration = 0; iteration < MAX_GYROSCOPIC_ITERATIONS; iteration++) {
    midpointAngularVelocity.addVectors(initialBodyAngularVelocity, bodyAngularVelocity).multiplyScalar(0.5);
    midpointAngularMomentum.copy(midpointAngularVelocity).applyMatrix3(inertia);
    gyroscopicResidual.subVectors(bodyAngularVelocity, initialBodyAngularVelocity).applyMatrix3(inertia).add(gyroscopicTorque.crossVectors(midpointAngularVelocity, midpointAngularMomentum).multiplyScalar(timestep));
    setCrossProductMatrix(angularVelocityCross, midpointAngularVelocity).multiply(inertia);
    setCrossProductMatrix(angularMomentumCross, midpointAngularMomentum);
    for (let element = 0; element < 9; element++) {
      jacobian.elements[element] = inertia.elements[element] + 0.5 * timestep * (angularVelocityCross.elements[element] - angularMomentumCross.elements[element]);
    }
    const correction2 = gyroscopicResidual.applyMatrix3(jacobian.invert());
    bodyAngularVelocity.sub(correction2);
    if (correction2.lengthSq() <= GYROSCOPIC_TOLERANCE_SQUARED * Math.max(bodyAngularVelocity.lengthSq(), 1e-30))
      break;
  }
  midpointAngularVelocity.addVectors(initialBodyAngularVelocity, bodyAngularVelocity).multiplyScalar(0.5);
  stepRotationRate.copy(midpointAngularVelocity).applyQuaternion(body.quaternion);
  endBodyAngularVelocity.copy(bodyAngularVelocity);
}
function setCrossProductMatrix(target, vector) {
  return target.set(0, -vector.z, vector.y, vector.z, 0, -vector.x, -vector.y, vector.x, 0);
}
function integratePose(body, timestep) {
  nextCenterOfMass.copy(body.worldCenterOfMass).addScaledVector(body.velocity, timestep);
  const angularSpeed = stepRotationRate.length();
  if (angularSpeed > 0) {
    rotationAxis.copy(stepRotationRate).divideScalar(angularSpeed);
    rotationStep.setFromAxisAngle(rotationAxis, angularSpeed * timestep);
    body.quaternion.premultiply(rotationStep).normalize();
  }
  const localCenterOfMass = body.massProperties?.centerOfMass;
  rotatedCenterOfMass2.set(0, 0, 0);
  if (localCenterOfMass)
    rotatedCenterOfMass2.copy(localCenterOfMass).applyQuaternion(body.quaternion);
  body.position.subVectors(nextCenterOfMass, rotatedCenterOfMass2);
}

// pkg-core/package/dist/javascript/soft/BodyTable.js
var tensorScratch2 = new Float64Array(6);
var GYROSCOPIC_ITERATIONS = 8;
var GYROSCOPIC_TOLERANCE_SQUARED2 = 1e-24;
var BodyTable = class {
  count = 0;
  bodies = [];
  centers = new Float64Array(0);
  orientations = new Float64Array(0);
  velocities = new Float64Array(0);
  spins = new Float64Array(0);
  /** Where each body's centre of mass was, and how it was turned, when the step began. */
  startCenters = new Float64Array(0);
  startOrientations = new Float64Array(0);
  /** How far each body has turned since the step began, as a quaternion: its orientation times the start's inverse. */
  turns = new Float64Array(0);
  forces = new Float64Array(0);
  torques = new Float64Array(0);
  inverseMasses = new Float64Array(0);
  /** World-space inverse inertia, kept up to date as bodies turn. */
  inverseInertias = new Float64Array(0);
  localInverseInertias = new Float64Array(0);
  localInertias = new Float64Array(0);
  /** Centre of mass in the body frame, to put the frame's origin back from. */
  localCenters = new Float64Array(0);
  gravityScales = new Float64Array(0);
  linearDampings = new Float64Array(0);
  angularDampings = new Float64Array(0);
  /** 1 for awake dynamic bodies: the ones forces and constraints move, and the only ones whose masses and inertias count. */
  moving = new Uint8Array(0);
  /** 1 for bodies whose pose changes: moving ones and awake kinematic ones. */
  travelling = new Uint8Array(0);
  /** 1 for bodies whose inertia is the same about every axis, which need no gyroscopic term. */
  evenInertia = new Uint8Array(0);
  /** Which body, at which mass version, each row's mass properties were copied from. */
  loadedBodies = [];
  loadedMassVersions = new Int32Array(0);
  /**
   * Copies the bodies' state in, growing the arrays if there are more bodies than before. Mass
   * properties stay from the last step unless the body in that row, or its mass, has changed.
   */
  load(bodies) {
    this.bodies = bodies;
    this.count = bodies.length;
    if (this.inverseMasses.length < bodies.length)
      this.grow(Math.max(bodies.length, 2 * this.inverseMasses.length, 16));
    for (let index = 0; index < bodies.length; index++) {
      const body = bodies[index];
      body.tableRow = index;
      if (this.loadedBodies[index] !== body || this.loadedMassVersions[index] !== body.massVersion)
        this.loadMass(index, body);
      const moving = body.isMovable;
      this.moving[index] = moving ? 1 : 0;
      this.travelling[index] = moving || body.type === "kinematic" && !body.isSleeping ? 1 : 0;
      const vector = 3 * index;
      const center2 = body.worldCenterOfMass;
      this.centers[vector] = this.startCenters[vector] = center2.x;
      this.centers[vector + 1] = this.startCenters[vector + 1] = center2.y;
      this.centers[vector + 2] = this.startCenters[vector + 2] = center2.z;
      const quaternion = body.quaternion;
      const orientation = 4 * index;
      this.orientations[orientation] = this.startOrientations[orientation] = quaternion.x;
      this.orientations[orientation + 1] = this.startOrientations[orientation + 1] = quaternion.y;
      this.orientations[orientation + 2] = this.startOrientations[orientation + 2] = quaternion.z;
      this.orientations[orientation + 3] = this.startOrientations[orientation + 3] = quaternion.w;
      this.turns[orientation] = this.turns[orientation + 1] = this.turns[orientation + 2] = 0;
      this.turns[orientation + 3] = 1;
      if (!this.travelling[index]) {
        this.velocities.fill(0, vector, vector + 3);
        this.spins.fill(0, vector, vector + 3);
        continue;
      }
      writeVector(this.velocities, index, body.velocity);
      writeVector(this.spins, index, body.angularVelocity);
      if (!moving)
        continue;
      writeVector(this.forces, index, body.force);
      writeVector(this.torques, index, body.torque);
      this.gravityScales[index] = body.gravityScale;
      this.linearDampings[index] = body.linearDamping;
      this.angularDampings[index] = body.angularDamping;
      this.updateInverseInertia(index);
    }
  }
  /** Writes the poses and velocities the step ended with back into the bodies that moved. */
  store() {
    for (let index = 0; index < this.count; index++) {
      if (!this.travelling[index])
        continue;
      const body = this.bodies[index];
      const orientation = 4 * index;
      body.quaternion.set(this.orientations[orientation], this.orientations[orientation + 1], this.orientations[orientation + 2], this.orientations[orientation + 3]);
      rotateInto(this.orientations, index, this.localCenters[3 * index], this.localCenters[3 * index + 1], this.localCenters[3 * index + 2]);
      body.position.set(this.centers[3 * index] - rotated[0], this.centers[3 * index + 1] - rotated[1], this.centers[3 * index + 2] - rotated[2]);
      body.worldCenterOfMass.set(this.centers[3 * index], this.centers[3 * index + 1], this.centers[3 * index + 2]);
      body.velocity.set(this.velocities[3 * index], this.velocities[3 * index + 1], this.velocities[3 * index + 2]);
      body.angularVelocity.set(this.spins[3 * index], this.spins[3 * index + 1], this.spins[3 * index + 2]);
    }
  }
  /** The mass properties of the body now in row `index`, which only the bodies the solver moves use. */
  loadMass(index, body) {
    this.loadedBodies[index] = body;
    this.loadedMassVersions[index] = body.massVersion;
    this.evenInertia[index] = body.hasEvenInertia ? 1 : 0;
    this.inverseMasses[index] = body.inverseMass;
    writeTensor(this.localInverseInertias, index, body.localInverseInertiaTensor.elements);
    writeTensor(this.localInertias, index, body.massProperties?.inertia.elements);
    writeVector(this.localCenters, index, body.massProperties?.centerOfMass);
  }
  /** Velocities on by `substep`: gravity, the step's forces and torques, damping and the gyroscopic term. */
  integrateVelocities(substep, gravity) {
    for (let index = 0; index < this.count; index++) {
      if (!this.moving[index])
        continue;
      const vector = 3 * index;
      const inverseMass = this.inverseMasses[index];
      const gravityScale = this.gravityScales[index];
      const linearKept = this.linearDampings[index] > 0 ? Math.exp(-this.linearDampings[index] * substep) : 1;
      for (let axis4 = 0; axis4 < 3; axis4++) {
        const acceleration2 = this.forces[vector + axis4] * inverseMass + gravity.getComponent(axis4) * gravityScale;
        this.velocities[vector + axis4] = (this.velocities[vector + axis4] + acceleration2 * substep) * linearKept;
      }
      multiplySymmetric(this.inverseInertias, index, this.torques[vector], this.torques[vector + 1], this.torques[vector + 2]);
      for (let axis4 = 0; axis4 < 3; axis4++)
        this.spins[vector + axis4] = this.spins[vector + axis4] + product[axis4] * substep;
      if (!this.evenInertia[index])
        this.applyGyroscopicTerm(index, substep);
      if (this.angularDampings[index] > 0) {
        const angularKept = Math.exp(-this.angularDampings[index] * substep);
        for (let axis4 = 0; axis4 < 3; axis4++)
          this.spins[vector + axis4] = this.spins[vector + axis4] * angularKept;
      }
    }
  }
  /** Moves and turns the travelling bodies by their velocities over `substep`, and turns their inertia with them. */
  integratePositions(substep) {
    for (let index = 0; index < this.count; index++) {
      if (!this.travelling[index])
        continue;
      const vector = 3 * index;
      for (let axis4 = 0; axis4 < 3; axis4++)
        this.centers[vector + axis4] = this.centers[vector + axis4] + this.velocities[vector + axis4] * substep;
      const spinX = this.spins[vector];
      const spinY = this.spins[vector + 1];
      const spinZ = this.spins[vector + 2];
      const speed = Math.sqrt(spinX * spinX + spinY * spinY + spinZ * spinZ);
      if (speed === 0)
        continue;
      const halfAngle = 0.5 * speed * substep;
      const sine = Math.sin(halfAngle) / speed;
      premultiplyQuaternion(this.orientations, index, spinX * sine, spinY * sine, spinZ * sine, Math.cos(halfAngle));
      premultiplyQuaternion(this.turns, index, spinX * sine, spinY * sine, spinZ * sine, Math.cos(halfAngle));
      if (this.moving[index])
        this.updateInverseInertia(index);
    }
  }
  /** Adds `impulse` at the offset `arm` from the centre of mass of body `index`: v += m⁻¹ P, ω += I⁻¹ (r × P). */
  applyImpulse(index, impulseX, impulseY, impulseZ, armX, armY, armZ) {
    if (!this.moving[index])
      return;
    const vector = 3 * index;
    const inverseMass = this.inverseMasses[index];
    this.velocities[vector] = this.velocities[vector] + impulseX * inverseMass;
    this.velocities[vector + 1] = this.velocities[vector + 1] + impulseY * inverseMass;
    this.velocities[vector + 2] = this.velocities[vector + 2] + impulseZ * inverseMass;
    this.applyAngularImpulse(index, armY * impulseZ - armZ * impulseY, armZ * impulseX - armX * impulseZ, armX * impulseY - armY * impulseX);
  }
  /** Adds an angular impulse to body `index`: ω += I⁻¹ L. */
  applyAngularImpulse(index, angularX, angularY, angularZ) {
    if (!this.moving[index])
      return;
    multiplySymmetric(this.inverseInertias, index, angularX, angularY, angularZ);
    const vector = 3 * index;
    this.spins[vector] = this.spins[vector] + product[0];
    this.spins[vector + 1] = this.spins[vector + 1] + product[1];
    this.spins[vector + 2] = this.spins[vector + 2] + product[2];
  }
  /** How hard body `index` is to move along `direction` at the offset `arm`: m⁻¹ + (r × n)ᵀ I⁻¹ (r × n). */
  inverseMassAlong(index, armX, armY, armZ, directionX, directionY, directionZ) {
    if (!this.moving[index])
      return 0;
    const crossX = armY * directionZ - armZ * directionY;
    const crossY = armZ * directionX - armX * directionZ;
    const crossZ = armX * directionY - armY * directionX;
    multiplySymmetric(this.inverseInertias, index, crossX, crossY, crossZ);
    return this.inverseMasses[index] + crossX * product[0] + crossY * product[1] + crossZ * product[2];
  }
  /**
   * Adds into `target` (a symmetric 3 × 3 tensor, xx xy xz yy yz zz) how hard body `index` is to
   * move at the offset `arm` in each direction: m⁻¹ E - [r]× I⁻¹ [r]×, the body's share of a point
   * constraint's effective inverse mass.
   */
  addPointInverseMass(index, armX, armY, armZ, target) {
    if (!this.moving[index])
      return;
    const tensor = 6 * index;
    const xx = this.inverseInertias[tensor];
    const xy = this.inverseInertias[tensor + 1];
    const xz = this.inverseInertias[tensor + 2];
    const yy = this.inverseInertias[tensor + 3];
    const yz = this.inverseInertias[tensor + 4];
    const zz = this.inverseInertias[tensor + 5];
    const xTurnY = yy * armZ - yz * armY;
    const xTurnZ = yz * armZ - zz * armY;
    const yTurnX = xz * armX - xx * armZ;
    const yTurnY = yz * armX - xy * armZ;
    const yTurnZ = zz * armX - xz * armZ;
    const zTurnX = xx * armY - xy * armX;
    const zTurnY = xy * armY - yy * armX;
    const zTurnZ = xz * armY - yz * armX;
    const inverseMass = this.inverseMasses[index];
    target[0] = target[0] + inverseMass - (armY * xTurnZ - armZ * xTurnY);
    target[1] = target[1] - (armY * yTurnZ - armZ * yTurnY);
    target[2] = target[2] - (armY * zTurnZ - armZ * zTurnY);
    target[3] = target[3] + inverseMass - (armZ * yTurnX - armX * yTurnZ);
    target[4] = target[4] - (armZ * zTurnX - armX * zTurnZ);
    target[5] = target[5] + inverseMass - (armX * zTurnY - armY * zTurnX);
  }
  /**
   * How fast body `index` moves at the offset `arm` along `direction` for a unit impulse at the
   * offset `otherArm` along `otherDirection`: the coupling between two contact points of one body,
   * m⁻¹ (d · d') + (r × d) · I⁻¹ (r' × d').
   */
  crossInverseMass(index, armX, armY, armZ, directionX, directionY, directionZ, otherArmX, otherArmY, otherArmZ, otherDirectionX, otherDirectionY, otherDirectionZ) {
    if (!this.moving[index])
      return 0;
    multiplySymmetric(this.inverseInertias, index, otherArmY * otherDirectionZ - otherArmZ * otherDirectionY, otherArmZ * otherDirectionX - otherArmX * otherDirectionZ, otherArmX * otherDirectionY - otherArmY * otherDirectionX);
    const crossX = armY * directionZ - armZ * directionY;
    const crossY = armZ * directionX - armX * directionZ;
    const crossZ = armX * directionY - armY * directionX;
    const along = directionX * otherDirectionX + directionY * otherDirectionY + directionZ * otherDirectionZ;
    return this.inverseMasses[index] * along + crossX * product[0] + crossY * product[1] + crossZ * product[2];
  }
  /** How hard body `index` is to turn about the unit `axis` through the point at the offset `arm`, were it pinned there (see `pinnedInverseInertia`). */
  pinnedInverseInertiaAbout(index, armX, armY, armZ, axisX, axisY, axisZ) {
    if (!this.moving[index])
      return 0;
    for (let element = 0; element < 6; element++)
      tensorScratch2[element] = this.inverseInertias[6 * index + element];
    return pinnedInverseInertia(tensorScratch2, this.inverseMasses[index], armX, armY, armZ, axisX, axisY, axisZ);
  }
  /** How hard body `index` is to turn about the unit `axis`: aᵀ I⁻¹ a. */
  angularInverseMassAbout(index, axisX, axisY, axisZ) {
    if (!this.moving[index])
      return 0;
    multiplySymmetric(this.inverseInertias, index, axisX, axisY, axisZ);
    return axisX * product[0] + axisY * product[1] + axisZ * product[2];
  }
  /** Writes into `target` the velocity of the point of body `index` at the offset `arm` from its centre of mass. */
  pointVelocity(index, armX, armY, armZ, target) {
    const vector = 3 * index;
    const spinX = this.spins[vector];
    const spinY = this.spins[vector + 1];
    const spinZ = this.spins[vector + 2];
    target[0] = this.velocities[vector] + spinY * armZ - spinZ * armY;
    target[1] = this.velocities[vector + 1] + spinZ * armX - spinX * armZ;
    target[2] = this.velocities[vector + 2] + spinX * armY - spinY * armX;
  }
  /**
   * Writes into `target` where the offset `arm`, fixed in body `index` when the step began, has
   * turned to since: the offset turned by the body's rotation over the step so far.
   */
  turnedSinceStart(index, armX, armY, armZ, target) {
    const turn2 = 4 * index;
    rotateByQuaternion(this.turns[turn2], this.turns[turn2 + 1], this.turns[turn2 + 2], this.turns[turn2 + 3], armX, armY, armZ, target);
  }
  /** Writes into `target` a world-space vector turned into the frame body `index` had when the step began. */
  intoStartFrame(index, vectorX, vectorY, vectorZ, target) {
    const offset5 = 4 * index;
    const start2 = this.startOrientations;
    rotateByQuaternion(-start2[offset5], -start2[offset5 + 1], -start2[offset5 + 2], start2[offset5 + 3], vectorX, vectorY, vectorZ, target);
  }
  /** Writes into `target` a vector in the frame body `index` had when the step began, turned out into world space. */
  outOfStartFrame(index, vectorX, vectorY, vectorZ, target) {
    const offset5 = 4 * index;
    const start2 = this.startOrientations;
    rotateByQuaternion(start2[offset5], start2[offset5 + 1], start2[offset5 + 2], start2[offset5 + 3], vectorX, vectorY, vectorZ, target);
  }
  grow(capacity) {
    const vectors = (old, width) => resized(old, capacity * width);
    this.centers = vectors(this.centers, 3);
    this.orientations = vectors(this.orientations, 4);
    this.velocities = vectors(this.velocities, 3);
    this.spins = vectors(this.spins, 3);
    this.startCenters = vectors(this.startCenters, 3);
    this.startOrientations = vectors(this.startOrientations, 4);
    this.turns = vectors(this.turns, 4);
    this.forces = vectors(this.forces, 3);
    this.torques = vectors(this.torques, 3);
    this.inverseMasses = vectors(this.inverseMasses, 1);
    this.inverseInertias = vectors(this.inverseInertias, 6);
    this.localInverseInertias = vectors(this.localInverseInertias, 6);
    this.localInertias = vectors(this.localInertias, 6);
    this.localCenters = vectors(this.localCenters, 3);
    this.gravityScales = vectors(this.gravityScales, 1);
    this.linearDampings = vectors(this.linearDampings, 1);
    this.angularDampings = vectors(this.angularDampings, 1);
    this.moving = new Uint8Array(capacity);
    this.travelling = new Uint8Array(capacity);
    this.evenInertia = new Uint8Array(capacity);
    this.loadedBodies = [];
    this.loadedMassVersions = new Int32Array(capacity);
  }
  /** World inverse inertia of body `index` from its orientation: R I⁻¹ Rᵀ. */
  updateInverseInertia(index) {
    turnSymmetric(this.orientations, index, this.localInverseInertias, this.inverseInertias);
  }
  /**
   * The -ω × Iω term of Euler's equations, solved in the body frame with the implicit midpoint
   * rule, I (ω₁ - ω₀) = -h ωₘ × I ωₘ, by Newton's method: it keeps rotational energy and the
   * size of the angular momentum of a freely spinning body exactly. See integration.ts.
   */
  applyGyroscopicTerm(index, substep) {
    const vector = 3 * index;
    rotateInverse(this.orientations, index, this.spins[vector], this.spins[vector + 1], this.spins[vector + 2]);
    const startX = rotated[0];
    const startY = rotated[1];
    const startZ = rotated[2];
    const inertia = this.localInertias;
    const tensor = 6 * index;
    const inertiaXX = inertia[tensor];
    const inertiaXY = inertia[tensor + 1];
    const inertiaXZ = inertia[tensor + 2];
    const inertiaYY = inertia[tensor + 3];
    const inertiaYZ = inertia[tensor + 4];
    const inertiaZZ = inertia[tensor + 5];
    let endX = startX;
    let endY = startY;
    let endZ = startZ;
    for (let iteration = 0; iteration < GYROSCOPIC_ITERATIONS; iteration++) {
      const middleX = 0.5 * (startX + endX);
      const middleY = 0.5 * (startY + endY);
      const middleZ = 0.5 * (startZ + endZ);
      const momentumX = inertiaXX * middleX + inertiaXY * middleY + inertiaXZ * middleZ;
      const momentumY = inertiaXY * middleX + inertiaYY * middleY + inertiaYZ * middleZ;
      const momentumZ = inertiaXZ * middleX + inertiaYZ * middleY + inertiaZZ * middleZ;
      const changeX = endX - startX;
      const changeY = endY - startY;
      const changeZ = endZ - startZ;
      const residualX = inertiaXX * changeX + inertiaXY * changeY + inertiaXZ * changeZ + substep * (middleY * momentumZ - middleZ * momentumY);
      const residualY = inertiaXY * changeX + inertiaYY * changeY + inertiaYZ * changeZ + substep * (middleZ * momentumX - middleX * momentumZ);
      const residualZ = inertiaXZ * changeX + inertiaYZ * changeY + inertiaZZ * changeZ + substep * (middleX * momentumY - middleY * momentumX);
      const half = 0.5 * substep;
      const j00 = inertiaXX + half * (-middleZ * inertiaXY + middleY * inertiaXZ);
      const j01 = inertiaXY + half * (-middleZ * inertiaYY + middleY * inertiaYZ + momentumZ);
      const j02 = inertiaXZ + half * (-middleZ * inertiaYZ + middleY * inertiaZZ - momentumY);
      const j10 = inertiaXY + half * (middleZ * inertiaXX - middleX * inertiaXZ - momentumZ);
      const j11 = inertiaYY + half * (middleZ * inertiaXY - middleX * inertiaYZ);
      const j12 = inertiaYZ + half * (middleZ * inertiaXZ - middleX * inertiaZZ + momentumX);
      const j20 = inertiaXZ + half * (-middleY * inertiaXX + middleX * inertiaXY + momentumY);
      const j21 = inertiaYZ + half * (-middleY * inertiaXY + middleX * inertiaYY - momentumX);
      const j22 = inertiaZZ + half * (-middleY * inertiaXZ + middleX * inertiaYZ);
      const cofactor00 = j11 * j22 - j12 * j21;
      const cofactor01 = j12 * j20 - j10 * j22;
      const cofactor02 = j10 * j21 - j11 * j20;
      const determinant = j00 * cofactor00 + j01 * cofactor01 + j02 * cofactor02;
      if (determinant === 0)
        break;
      const correctionX = (residualX * cofactor00 + residualY * (j02 * j21 - j01 * j22) + residualZ * (j01 * j12 - j02 * j11)) / determinant;
      const correctionY = (residualX * cofactor01 + residualY * (j00 * j22 - j02 * j20) + residualZ * (j02 * j10 - j00 * j12)) / determinant;
      const correctionZ = (residualX * cofactor02 + residualY * (j01 * j20 - j00 * j21) + residualZ * (j00 * j11 - j01 * j10)) / determinant;
      endX -= correctionX;
      endY -= correctionY;
      endZ -= correctionZ;
      const correctionSquared = correctionX * correctionX + correctionY * correctionY + correctionZ * correctionZ;
      if (correctionSquared <= GYROSCOPIC_TOLERANCE_SQUARED2 * Math.max(endX * endX + endY * endY + endZ * endZ, 1e-30))
        break;
    }
    rotateInto(this.orientations, index, endX, endY, endZ);
    this.spins[vector] = rotated[0];
    this.spins[vector + 1] = rotated[1];
    this.spins[vector + 2] = rotated[2];
  }
};
var product = new Float64Array(3);
var rotated = new Float64Array(3);
function writeVector(target, index, vector) {
  target[3 * index] = vector?.x ?? 0;
  target[3 * index + 1] = vector?.y ?? 0;
  target[3 * index + 2] = vector?.z ?? 0;
}
function writeTensor(target, index, elements) {
  const offset5 = 6 * index;
  target[offset5] = elements?.[0] ?? 0;
  target[offset5 + 1] = elements?.[3] ?? 0;
  target[offset5 + 2] = elements?.[6] ?? 0;
  target[offset5 + 3] = elements?.[4] ?? 0;
  target[offset5 + 4] = elements?.[7] ?? 0;
  target[offset5 + 5] = elements?.[8] ?? 0;
}
function resized(old, length) {
  const grown = new Float64Array(length);
  grown.set(old.subarray(0, Math.min(old.length, length)));
  return grown;
}
function multiplySymmetric(tensors, index, vectorX, vectorY, vectorZ) {
  const offset5 = 6 * index;
  const xx = tensors[offset5];
  const xy = tensors[offset5 + 1];
  const xz = tensors[offset5 + 2];
  const yy = tensors[offset5 + 3];
  const yz = tensors[offset5 + 4];
  const zz = tensors[offset5 + 5];
  product[0] = xx * vectorX + xy * vectorY + xz * vectorZ;
  product[1] = xy * vectorX + yy * vectorY + yz * vectorZ;
  product[2] = xz * vectorX + yz * vectorY + zz * vectorZ;
}
function rotateByQuaternion(quaternionX, quaternionY, quaternionZ, quaternionW, vectorX, vectorY, vectorZ, target) {
  const twiceCrossX = 2 * (quaternionY * vectorZ - quaternionZ * vectorY);
  const twiceCrossY = 2 * (quaternionZ * vectorX - quaternionX * vectorZ);
  const twiceCrossZ = 2 * (quaternionX * vectorY - quaternionY * vectorX);
  target[0] = vectorX + quaternionW * twiceCrossX + quaternionY * twiceCrossZ - quaternionZ * twiceCrossY;
  target[1] = vectorY + quaternionW * twiceCrossY + quaternionZ * twiceCrossX - quaternionX * twiceCrossZ;
  target[2] = vectorZ + quaternionW * twiceCrossZ + quaternionX * twiceCrossY - quaternionY * twiceCrossX;
}
function rotateInto(orientations, index, vectorX, vectorY, vectorZ) {
  const offset5 = 4 * index;
  rotateByQuaternion(orientations[offset5], orientations[offset5 + 1], orientations[offset5 + 2], orientations[offset5 + 3], vectorX, vectorY, vectorZ, rotated);
}
function rotateInverse(orientations, index, vectorX, vectorY, vectorZ) {
  const offset5 = 4 * index;
  rotateByQuaternion(-orientations[offset5], -orientations[offset5 + 1], -orientations[offset5 + 2], orientations[offset5 + 3], vectorX, vectorY, vectorZ, rotated);
}
function premultiplyQuaternion(orientations, index, turnX, turnY, turnZ, turnW) {
  const offset5 = 4 * index;
  const currentX = orientations[offset5];
  const currentY = orientations[offset5 + 1];
  const currentZ = orientations[offset5 + 2];
  const currentW = orientations[offset5 + 3];
  const resultX = turnW * currentX + turnX * currentW + turnY * currentZ - turnZ * currentY;
  const resultY = turnW * currentY + turnY * currentW + turnZ * currentX - turnX * currentZ;
  const resultZ = turnW * currentZ + turnZ * currentW + turnX * currentY - turnY * currentX;
  const resultW = turnW * currentW - turnX * currentX - turnY * currentY - turnZ * currentZ;
  const length = Math.sqrt(resultX * resultX + resultY * resultY + resultZ * resultZ + resultW * resultW);
  orientations[offset5] = resultX / length;
  orientations[offset5 + 1] = resultY / length;
  orientations[offset5 + 2] = resultZ / length;
  orientations[offset5 + 3] = resultW / length;
}
function turnSymmetric(orientations, index, local, world) {
  const offset5 = 4 * index;
  const quaternionX = orientations[offset5];
  const quaternionY = orientations[offset5 + 1];
  const quaternionZ = orientations[offset5 + 2];
  const quaternionW = orientations[offset5 + 3];
  const twiceX = quaternionX + quaternionX;
  const twiceY = quaternionY + quaternionY;
  const twiceZ = quaternionZ + quaternionZ;
  const xx = quaternionX * twiceX;
  const xy = quaternionX * twiceY;
  const xz = quaternionX * twiceZ;
  const yy = quaternionY * twiceY;
  const yz = quaternionY * twiceZ;
  const zz = quaternionZ * twiceZ;
  const wx = quaternionW * twiceX;
  const wy = quaternionW * twiceY;
  const wz = quaternionW * twiceZ;
  const r00 = 1 - (yy + zz);
  const r01 = xy - wz;
  const r02 = xz + wy;
  const r10 = xy + wz;
  const r11 = 1 - (xx + zz);
  const r12 = yz - wx;
  const r20 = xz - wy;
  const r21 = yz + wx;
  const r22 = 1 - (xx + yy);
  const tensor = 6 * index;
  const t00 = local[tensor];
  const t01 = local[tensor + 1];
  const t02 = local[tensor + 2];
  const t11 = local[tensor + 3];
  const t12 = local[tensor + 4];
  const t22 = local[tensor + 5];
  const m00 = r00 * t00 + r01 * t01 + r02 * t02;
  const m01 = r00 * t01 + r01 * t11 + r02 * t12;
  const m02 = r00 * t02 + r01 * t12 + r02 * t22;
  const m10 = r10 * t00 + r11 * t01 + r12 * t02;
  const m11 = r10 * t01 + r11 * t11 + r12 * t12;
  const m12 = r10 * t02 + r11 * t12 + r12 * t22;
  const m20 = r20 * t00 + r21 * t01 + r22 * t02;
  const m21 = r20 * t01 + r21 * t11 + r22 * t12;
  const m22 = r20 * t02 + r21 * t12 + r22 * t22;
  world[tensor] = m00 * r00 + m01 * r01 + m02 * r02;
  world[tensor + 1] = m00 * r10 + m01 * r11 + m02 * r12;
  world[tensor + 2] = m00 * r20 + m01 * r21 + m02 * r22;
  world[tensor + 3] = m10 * r10 + m11 * r11 + m12 * r12;
  world[tensor + 4] = m10 * r20 + m11 * r21 + m12 * r22;
  world[tensor + 5] = m20 * r20 + m21 * r21 + m22 * r22;
}

// pkg-core/package/dist/javascript/soft/ContactTable.js
import { Matrix3 as Matrix314, Quaternion as Quaternion14, Vector3 as Vector334 } from "three";
var MAX_PUSH_OUT_SPEED = 3;
var RESTITUTION_THRESHOLD = 1;
var WARM_START_MATCH = 0.03;
var velocityA4 = new Float64Array(3);
var velocityB4 = new Float64Array(3);
var inFrame = new Float64Array(3);
var outwardA = new Vector334();
var outwardB = new Vector334();
var colliderPose3 = { position: new Vector334(), quaternion: new Quaternion14(), rotation: new Matrix314() };
var turned2 = new Float64Array(3);
var PAIR_IMPACT_SPEED = 1;
var MAX_PAIR_CONDITION = 1e3;
var terms = { bias: 0, massScale: 1, impulseScale: 0 };
var otherTerms = { bias: 0, massScale: 1, impulseScale: 0 };
var ContactTable = class {
  count = 0;
  /** Where each manifold's rows start, and one past the last manifold's end. */
  patchStarts = [];
  bodyA = new Int32Array(0);
  bodyB = new Int32Array(0);
  colliderA = [];
  colliderB = [];
  anchorA = new Float64Array(0);
  anchorB = new Float64Array(0);
  /**
   * The part of each anchor that turns with its body: all of it on a collider with corners, and
   * only the offset to the centre it rolls about on a round one (see `roundingAt`), whose
   * touching point stays facing the other body however it rolls.
   */
  turningA = new Float64Array(0);
  turningB = new Float64Array(0);
  /**
   * For a point on the rim of a cylinder's or cone's end (see `rimAt`): the rim's radius, else 0;
   * the axis when the step began; and its sine with the normal then. The turning part is then
   * the offset to the end's middle, and the rim's reach out from there follows the axis.
   */
  rimRadiusA = new Float64Array(0);
  rimRadiusB = new Float64Array(0);
  rimAxisA = new Float64Array(0);
  rimAxisB = new Float64Array(0);
  rimSineA = new Float64Array(0);
  rimSineB = new Float64Array(0);
  /**
   * The rows on a rim, and their anchors and separations as the step began, which `followRims`
   * moves on before each pass and which are put back once the step is done.
   */
  rimRows = [];
  hasRims = false;
  rimStartAnchors = new Float64Array(0);
  rimStartSeparations = new Float64Array(0);
  normal = new Float64Array(0);
  tangentA = new Float64Array(0);
  tangentB = new Float64Array(0);
  separation = new Float64Array(0);
  normalMass = new Float64Array(0);
  tangentMassA = new Float64Array(0);
  tangentMassB = new Float64Array(0);
  friction = new Float64Array(0);
  restitution = new Float64Array(0);
  /** Rolling resistance times the rolling radius: the most torque per unit of normal force. */
  rollingArm = new Float64Array(0);
  /** Speed along the normal when the point first pushed: negative, closing. */
  approachSpeed = new Float64Array(0);
  normalImpulse = new Float64Array(0);
  frictionImpulseA = new Float64Array(0);
  frictionImpulseB = new Float64Array(0);
  rollingImpulse = new Float64Array(0);
  maxNormalImpulse = new Float64Array(0);
  totalNormalImpulse = new Float64Array(0);
  /**
   * What each point of the last step carried over, in the frame its body A had then, so it turns
   * with the body: where it was on body A, and its impulses. Points of one collider pair are
   * consecutive, a run of them for each manifold: see `keptRunStart`.
   */
  keptAnchors = new Float64Array(0);
  keptNormalImpulses = new Float64Array(0);
  keptFriction = new Float64Array(0);
  keptRolling = new Float64Array(0);
  /** 1 once a point of this step has taken over the kept point's impulses. */
  keptTaken = new Uint8Array(0);
  /**
   * Where each manifold's run of kept points begins and ends (the end not included), and the two
   * bodies and two colliders it was between (one collider is often shared by many bodies). Runs
   * are found by their body A: `keptRunHeads` gives the last run kept for each, and
   * `keptRunBefore` the one kept before it for the same body, or -1.
   */
  keptRunStart = new Int32Array(0);
  keptRunEnd = new Int32Array(0);
  keptRunBefore = new Int32Array(0);
  keptRunBodyB = [];
  keptRunColliderA = [];
  keptRunColliderB = [];
  keptRunHeads = /* @__PURE__ */ new Map();
  /** Rows for every point of the manifolds, with the impulses of the points they match from the last step. */
  prepare(manifolds, bodies) {
    let count = 0;
    for (const manifold of manifolds)
      count += manifold.points.length;
    if (this.normalMass.length < count)
      this.grow(Math.max(count, 2 * this.normalMass.length, 64));
    this.count = count;
    this.patchStarts.length = 0;
    this.rimRows.length = 0;
    let row = 0;
    for (const manifold of manifolds) {
      this.patchStarts.push(row);
      const indexA = manifold.bodyA.tableRow;
      const indexB = manifold.bodyB.tableRow;
      row = this.prepareManifold(row, manifold, indexA, indexB, bodies, this.keptRunOf(manifold));
    }
    this.patchStarts.push(row);
    this.hasRims = this.rimRows.length > 0;
    if (this.rimStartAnchors.length < 6 * this.rimRows.length) {
      this.rimStartAnchors = new Float64Array(12 * this.rimRows.length);
      this.rimStartSeparations = new Float64Array(2 * this.rimRows.length);
    }
    this.rimRows.forEach((rimRow, index) => {
      this.rimStartSeparations[index] = this.separation[rimRow];
      this.rimStartAnchors.set(this.anchorA.subarray(3 * rimRow, 3 * rimRow + 3), 6 * index);
      this.rimStartAnchors.set(this.anchorB.subarray(3 * rimRow, 3 * rimRow + 3), 6 * index + 3);
    });
  }
  /**
   * Moves the anchors of the points on rims to where the rims touch now. A drum rolling on the
   * rim of its end touches at the rim's lowest point, which runs round the rim as it rolls: held
   * at the point that was lowest when the step began, friction would stop the sliding of a point
   * no longer touching, which does work on the drum, more the more substeps there are, and it
   * would roll on for ever. A ball's or a drum on its side needs nothing of the kind, the way
   * from its centre to the ground staying the same as it rolls.
   */
  followRims(bodies) {
    for (let index = 0; index < this.rimRows.length; index++) {
      const row = this.rimRows[index];
      const vector = 3 * row;
      this.separation[row] = this.rimStartSeparations[index] - this.rimReachChange(bodies, row);
      const normalX = this.normal[vector];
      const normalY = this.normal[vector + 1];
      const normalZ = this.normal[vector + 2];
      this.followRim(bodies, row, this.bodyA[row], this.rimRadiusA[row], this.turningA, this.rimAxisA, this.anchorA, -normalX, -normalY, -normalZ);
      this.followRim(bodies, row, this.bodyB[row], this.rimRadiusB[row], this.turningB, this.rimAxisB, this.anchorB, normalX, normalY, normalZ);
      this.normalMass[row] = inverse(this.inverseMassAlong(bodies, row, normalX, normalY, normalZ));
      this.tangentMassA[row] = inverse(this.inverseMassAlong(bodies, row, this.tangentA[vector], this.tangentA[vector + 1], this.tangentA[vector + 2]));
      this.tangentMassB[row] = inverse(this.inverseMassAlong(bodies, row, this.tangentB[vector], this.tangentB[vector + 1], this.tangentB[vector + 2]));
    }
  }
  /** One side's anchor on its rim now: the end's middle as the body has turned, and the rim's radius along the end toward the other body. */
  followRim(bodies, row, index, radius, turning, axes, anchors, outwardX, outwardY, outwardZ) {
    if (radius === 0 || !bodies.travelling[index])
      return;
    const vector = 3 * row;
    bodies.turnedSinceStart(index, axes[vector], axes[vector + 1], axes[vector + 2], turned2);
    const axisX = turned2[0];
    const axisY = turned2[1];
    const axisZ = turned2[2];
    const along = outwardX * axisX + outwardY * axisY + outwardZ * axisZ;
    let towardX = outwardX - along * axisX;
    let towardY = outwardY - along * axisY;
    let towardZ = outwardZ - along * axisZ;
    const length = Math.sqrt(towardX * towardX + towardY * towardY + towardZ * towardZ);
    if (length < 1e-9)
      return;
    towardX /= length;
    towardY /= length;
    towardZ /= length;
    bodies.turnedSinceStart(index, turning[vector], turning[vector + 1], turning[vector + 2], turned2);
    anchors[vector] = turned2[0] + radius * towardX;
    anchors[vector + 1] = turned2[1] + radius * towardY;
    anchors[vector + 2] = turned2[2] + radius * towardZ;
  }
  /** Applies the impulses each point starts the substep with. */
  warmStart(bodies) {
    const { velocities, spins, inverseMasses, inverseInertias, moving } = bodies;
    const { anchorA, anchorB } = this;
    for (let row = 0; row < this.count; row++) {
      const vector = 3 * row;
      const indexA = this.bodyA[row];
      const indexB = this.bodyB[row];
      const normalImpulse = this.normalImpulse[row];
      const frictionA = this.frictionImpulseA[row];
      const frictionB = this.frictionImpulseB[row];
      if (normalImpulse === 0 && frictionA === 0 && frictionB === 0 && this.rollingImpulse[vector] === 0 && this.rollingImpulse[vector + 1] === 0 && this.rollingImpulse[vector + 2] === 0)
        continue;
      const impulseX = this.normal[vector] * normalImpulse + this.tangentA[vector] * frictionA + this.tangentB[vector] * frictionB;
      const impulseY = this.normal[vector + 1] * normalImpulse + this.tangentA[vector + 1] * frictionA + this.tangentB[vector + 1] * frictionB;
      const impulseZ = this.normal[vector + 2] * normalImpulse + this.tangentA[vector + 2] * frictionA + this.tangentB[vector + 2] * frictionB;
      const armAX = anchorA[vector];
      const armAY = anchorA[vector + 1];
      const armAZ = anchorA[vector + 2];
      const armBX = anchorB[vector];
      const armBY = anchorB[vector + 1];
      const armBZ = anchorB[vector + 2];
      if (moving[indexA])
        pushBody(velocities, spins, inverseMasses, inverseInertias, indexA, impulseX, impulseY, impulseZ, armAX, armAY, armAZ);
      if (moving[indexB])
        pushBody(velocities, spins, inverseMasses, inverseInertias, indexB, -impulseX, -impulseY, -impulseZ, armBX, armBY, armBZ);
      const rollingX = this.rollingImpulse[vector];
      const rollingY = this.rollingImpulse[vector + 1];
      const rollingZ = this.rollingImpulse[vector + 2];
      if (rollingX !== 0 || rollingY !== 0 || rollingZ !== 0) {
        bodies.applyAngularImpulse(indexA, rollingX, rollingY, rollingZ);
        bodies.applyAngularImpulse(indexB, -rollingX, -rollingY, -rollingZ);
      }
    }
  }
  /**
   * One pass over the contacts: every point's normal, then every point's friction and rolling
   * resistance. With `softness` the normal pushes overlaps apart as a soft spring, `fixedSoftness`
   * against a body that doesn't move; without them (the relaxing pass), it only stops the points
   * closing, so the push leaves no extra speed.
   */
  solve(bodies, substep, softness, fixedSoftness) {
    if (this.hasRims)
      this.followRims(bodies);
    const patchCount = this.patchStarts.length - 1;
    let runStart = 0;
    for (let patch = 0; patch < patchCount; patch++) {
      const start2 = this.patchStarts[patch];
      if (this.patchStarts[patch + 1] - start2 !== 2)
        continue;
      this.solveNormalPatches(bodies, runStart, patch, substep, softness, fixedSoftness);
      this.solveNormalPair(bodies, start2, start2 + 1, substep, bodies.moving[this.bodyB[start2]] ? softness : fixedSoftness);
      runStart = patch + 1;
    }
    this.solveNormalPatches(bodies, runStart, patchCount, substep, softness, fixedSoftness);
    this.solveFriction(bodies);
    for (let row = 0; row < this.count; row++)
      if (this.rollingArm[row] > 0)
        this.solveRolling(bodies, row);
  }
  /** Adds each point's impulse on this substep to its total for the step. */
  accumulate() {
    for (let row = 0; row < this.count; row++)
      this.totalNormalImpulse[row] = this.totalNormalImpulse[row] + this.normalImpulse[row];
  }
  /** Bounces: sets the speed apart of each point that hit hard enough to a share of the speed it hit at. */
  applyRestitution(bodies) {
    for (let row = 0; row < this.count; row++) {
      const restitution = this.restitution[row];
      const approachSpeed = this.approachSpeed[row];
      if (restitution === 0 || approachSpeed > -RESTITUTION_THRESHOLD || this.maxNormalImpulse[row] === 0)
        continue;
      const normalSpeed = this.normalSpeed(bodies, row);
      const change = -this.normalMass[row] * (normalSpeed + restitution * approachSpeed);
      const impulse4 = Math.max(this.normalImpulse[row] + change, 0);
      const applied = impulse4 - this.normalImpulse[row];
      this.normalImpulse[row] = impulse4;
      this.totalNormalImpulse[row] = this.totalNormalImpulse[row] + applied;
      const vector = 3 * row;
      this.applyImpulse(bodies, row, this.normal[vector] * applied, this.normal[vector + 1] * applied, this.normal[vector + 2] * applied);
    }
  }
  /** Keeps every point's impulses, in body A's frame, for the next step to start from. */
  storeImpulses(bodies) {
    this.rimRows.forEach((rimRow, index) => {
      this.separation[rimRow] = this.rimStartSeparations[index];
      this.anchorA.set(this.rimStartAnchors.subarray(6 * index, 6 * index + 3), 3 * rimRow);
      this.anchorB.set(this.rimStartAnchors.subarray(6 * index + 3, 6 * index + 6), 3 * rimRow);
    });
    if (this.keptNormalImpulses.length < this.count) {
      const capacity = this.normalMass.length;
      this.keptAnchors = new Float64Array(3 * capacity);
      this.keptNormalImpulses = new Float64Array(capacity);
      this.keptFriction = new Float64Array(3 * capacity);
      this.keptRolling = new Float64Array(3 * capacity);
      this.keptTaken = new Uint8Array(capacity);
      this.keptRunStart = new Int32Array(capacity);
      this.keptRunEnd = new Int32Array(capacity);
      this.keptRunBefore = new Int32Array(capacity);
    }
    this.keptRunHeads.clear();
    const { startOrientations } = bodies;
    const { anchorA, tangentA, tangentB, rollingImpulse: rollingImpulse2, keptAnchors, keptFriction, keptRolling } = this;
    let runs = 0;
    for (let row = 0; row < this.count; row++) {
      const indexA = this.bodyA[row];
      const colliderA = this.colliderA[row];
      const colliderB = this.colliderB[row];
      if (row === 0 || indexA !== this.bodyA[row - 1] || this.bodyB[row] !== this.bodyB[row - 1] || colliderA !== this.colliderA[row - 1] || colliderB !== this.colliderB[row - 1]) {
        const bodyA = bodies.bodies[indexA];
        const run = runs++;
        this.keptRunStart[run] = row;
        this.keptRunBefore[run] = this.keptRunHeads.get(bodyA) ?? -1;
        this.keptRunBodyB[run] = bodies.bodies[this.bodyB[row]];
        this.keptRunColliderA[run] = colliderA;
        this.keptRunColliderB[run] = colliderB;
        this.keptRunHeads.set(bodyA, run);
      }
      this.keptRunEnd[runs - 1] = row + 1;
      const vector = 3 * row;
      const orientation = 4 * indexA;
      const quaternionX = -startOrientations[orientation];
      const quaternionY = -startOrientations[orientation + 1];
      const quaternionZ = -startOrientations[orientation + 2];
      const quaternionW = startOrientations[orientation + 3];
      rotateInto2(quaternionX, quaternionY, quaternionZ, quaternionW, anchorA[vector], anchorA[vector + 1], anchorA[vector + 2], keptAnchors, vector);
      const frictionImpulseA = this.frictionImpulseA[row];
      const frictionImpulseB = this.frictionImpulseB[row];
      rotateInto2(quaternionX, quaternionY, quaternionZ, quaternionW, tangentA[vector] * frictionImpulseA + tangentB[vector] * frictionImpulseB, tangentA[vector + 1] * frictionImpulseA + tangentB[vector + 1] * frictionImpulseB, tangentA[vector + 2] * frictionImpulseA + tangentB[vector + 2] * frictionImpulseB, keptFriction, vector);
      rotateInto2(quaternionX, quaternionY, quaternionZ, quaternionW, rollingImpulse2[vector], rollingImpulse2[vector + 1], rollingImpulse2[vector + 2], keptRolling, vector);
      this.keptNormalImpulses[row] = this.normalImpulse[row];
      this.keptTaken[row] = 0;
    }
    this.keptRunBodyB.length = this.keptRunColliderA.length = this.keptRunColliderB.length = runs;
  }
  /** The run of points the manifold's two colliders kept from the last step, or -1. */
  keptRunOf(manifold) {
    let found = -1;
    for (let run = this.keptRunHeads.get(manifold.bodyA) ?? -1; run !== -1; run = this.keptRunBefore[run]) {
      if (this.keptRunBodyB[run] === manifold.bodyB && this.keptRunColliderA[run] === manifold.colliderA && this.keptRunColliderB[run] === manifold.colliderB)
        found = run;
    }
    return found;
  }
  /** The points that pushed during the step, as the world reports them. */
  reports(bodies) {
    const contacts = [];
    for (let row = 0; row < this.count; row++) {
      if (this.totalNormalImpulse[row] <= 0)
        continue;
      const vector = 3 * row;
      const indexA = this.bodyA[row];
      const indexB = this.bodyB[row];
      const pointA4 = new Vector334(bodies.centers[3 * indexA], bodies.centers[3 * indexA + 1], bodies.centers[3 * indexA + 2]).add(new Vector334(this.anchorA[vector], this.anchorA[vector + 1], this.anchorA[vector + 2]));
      const pointB4 = new Vector334(bodies.centers[3 * indexB], bodies.centers[3 * indexB + 1], bodies.centers[3 * indexB + 2]).add(new Vector334(this.anchorB[vector], this.anchorB[vector + 1], this.anchorB[vector + 2]));
      contacts.push({
        bodyA: bodies.bodies[indexA].source,
        bodyB: bodies.bodies[indexB].source,
        colliderA: this.colliderA[row],
        colliderB: this.colliderB[row],
        point: pointA4.add(pointB4).multiplyScalar(0.5),
        normal: new Vector334(this.normal[vector], this.normal[vector + 1], this.normal[vector + 2]),
        depth: -this.separation[row],
        normalImpulse: this.totalNormalImpulse[row]
      });
    }
    return contacts;
  }
  /**
   * The rows for a manifold's points, from `firstRow`, with the impulses of the points they match
   * from the last step; returns the row after its last. One loop over them rather than a call
   * for each, which is too big for the engine to inline into its caller's loop.
   */
  prepareManifold(firstRow, manifold, indexA, indexB, bodies, run) {
    const { centers, inverseMasses, inverseInertias, moving } = bodies;
    const centerAX = centers[3 * indexA];
    const centerAY = centers[3 * indexA + 1];
    const centerAZ = centers[3 * indexA + 2];
    const centerBX = centers[3 * indexB];
    const centerBY = centers[3 * indexB + 1];
    const centerBZ = centers[3 * indexB + 2];
    const movingA = moving[indexA] !== 0;
    const movingB = moving[indexB] !== 0;
    const massA = inverseMasses[indexA];
    const massB = inverseMasses[indexB];
    const tensorA = 6 * indexA;
    const tensorB = 6 * indexB;
    const xxA = inverseInertias[tensorA];
    const xyA = inverseInertias[tensorA + 1];
    const xzA = inverseInertias[tensorA + 2];
    const yyA = inverseInertias[tensorA + 3];
    const yzA = inverseInertias[tensorA + 4];
    const zzA = inverseInertias[tensorA + 5];
    const xxB = inverseInertias[tensorB];
    const xyB = inverseInertias[tensorB + 1];
    const xzB = inverseInertias[tensorB + 2];
    const yyB = inverseInertias[tensorB + 3];
    const yzB = inverseInertias[tensorB + 4];
    const zzB = inverseInertias[tensorB + 5];
    const roundA = ROUND_SHAPES.has(manifold.colliderA.shape);
    const roundB = ROUND_SHAPES.has(manifold.colliderB.shape);
    let row = firstRow;
    for (const point2 of manifold.points) {
      const vector = 3 * row;
      this.bodyA[row] = indexA;
      this.bodyB[row] = indexB;
      this.colliderA[row] = manifold.colliderA;
      this.colliderB[row] = manifold.colliderB;
      const anchorAX = point2.pointA.x - centerAX;
      const anchorAY = point2.pointA.y - centerAY;
      const anchorAZ = point2.pointA.z - centerAZ;
      const anchorBX = point2.pointB.x - centerBX;
      const anchorBY = point2.pointB.y - centerBY;
      const anchorBZ = point2.pointB.z - centerBZ;
      setVector(this.anchorA, vector, anchorAX, anchorAY, anchorAZ);
      setVector(this.anchorB, vector, anchorBX, anchorBY, anchorBZ);
      const normalX = point2.normal.x;
      const normalY = point2.normal.y;
      const normalZ = point2.normal.z;
      setVector(this.normal, vector, normalX, normalY, normalZ);
      if (roundA)
        this.rimRadiusA[row] = this.writeTurningPart(this.turningA, this.rimAxisA, this.rimSineA, row, manifold.bodyA, manifold.colliderA, point2.pointA, outwardA.set(-normalX, -normalY, -normalZ), anchorAX, anchorAY, anchorAZ);
      else {
        setVector(this.turningA, vector, anchorAX, anchorAY, anchorAZ);
        this.rimRadiusA[row] = 0;
      }
      if (roundB)
        this.rimRadiusB[row] = this.writeTurningPart(this.turningB, this.rimAxisB, this.rimSineB, row, manifold.bodyB, manifold.colliderB, point2.pointB, outwardB.set(normalX, normalY, normalZ), anchorBX, anchorBY, anchorBZ);
      else {
        setVector(this.turningB, vector, anchorBX, anchorBY, anchorBZ);
        this.rimRadiusB[row] = 0;
      }
      const pickX = Math.abs(normalX) < 0.57735 ? 1 : 0;
      const pickY = pickX === 1 ? 0 : 1;
      let tangentX = normalY * 0 - normalZ * pickY;
      let tangentY = normalZ * pickX - normalX * 0;
      let tangentZ = normalX * pickY - normalY * pickX;
      const tangentLength = Math.sqrt(tangentX * tangentX + tangentY * tangentY + tangentZ * tangentZ);
      tangentX /= tangentLength;
      tangentY /= tangentLength;
      tangentZ /= tangentLength;
      setVector(this.tangentA, vector, tangentX, tangentY, tangentZ);
      setVector(this.tangentB, vector, normalY * tangentZ - normalZ * tangentY, normalZ * tangentX - normalX * tangentZ, normalX * tangentY - normalY * tangentX);
      this.separation[row] = -point2.depth;
      const otherTangentX = this.tangentB[vector];
      const otherTangentY = this.tangentB[vector + 1];
      const otherTangentZ = this.tangentB[vector + 2];
      this.normalMass[row] = inverse(inverseMassOf(movingA, massA, xxA, xyA, xzA, yyA, yzA, zzA, anchorAX, anchorAY, anchorAZ, normalX, normalY, normalZ) + inverseMassOf(movingB, massB, xxB, xyB, xzB, yyB, yzB, zzB, anchorBX, anchorBY, anchorBZ, normalX, normalY, normalZ));
      this.tangentMassA[row] = inverse(inverseMassOf(movingA, massA, xxA, xyA, xzA, yyA, yzA, zzA, anchorAX, anchorAY, anchorAZ, tangentX, tangentY, tangentZ) + inverseMassOf(movingB, massB, xxB, xyB, xzB, yyB, yzB, zzB, anchorBX, anchorBY, anchorBZ, tangentX, tangentY, tangentZ));
      this.tangentMassB[row] = inverse(inverseMassOf(movingA, massA, xxA, xyA, xzA, yyA, yzA, zzA, anchorAX, anchorAY, anchorAZ, otherTangentX, otherTangentY, otherTangentZ) + inverseMassOf(movingB, massB, xxB, xyB, xzB, yyB, yzB, zzB, anchorBX, anchorBY, anchorBZ, otherTangentX, otherTangentY, otherTangentZ));
      this.friction[row] = Math.sqrt(manifold.colliderA.friction * manifold.colliderB.friction);
      this.restitution[row] = Math.max(manifold.colliderA.restitution, manifold.colliderB.restitution);
      const rollingResistance = Math.max(manifold.colliderA.rollingResistance, manifold.colliderB.rollingResistance);
      this.rollingArm[row] = rollingResistance > 0 ? rollingResistance * (rollingRadius(manifold.colliderA) ?? rollingRadius(manifold.colliderB) ?? 0) : 0;
      this.approachSpeed[row] = 0;
      this.maxNormalImpulse[row] = 0;
      this.totalNormalImpulse[row] = 0;
      this.warmStartFrom(row, bodies, indexA, run);
      if (this.rimRadiusA[row] > 0 || this.rimRadiusB[row] > 0)
        this.rimRows.push(row);
      row++;
    }
    return row;
  }
  /**
   * Writes the part of an anchor on a round shape that turns with its body: the offset to the
   * centre it rolls about, the reach from there to the surface staying put; or
   * on the rim of a cylinder's or cone's end, the offset to the end's middle, with the rim's
   * axis and sine, the radius returned (else 0).
   */
  writeTurningPart(turning, rimAxes, rimSines, row, body, collider, contactPoint2, outward, anchorX, anchorY, anchorZ) {
    const vector = 3 * row;
    collider.poseIn(body, colliderPose3);
    const rounding = roundingAt(collider, colliderPose3, contactPoint2, outward);
    const rim = rounding ? void 0 : rimAt(collider, colliderPose3, contactPoint2, outward);
    if (rim) {
      setVector(turning, vector, anchorX - (contactPoint2.x - rim.center.x), anchorY - (contactPoint2.y - rim.center.y), anchorZ - (contactPoint2.z - rim.center.z));
      setVector(rimAxes, vector, rim.axis.x, rim.axis.y, rim.axis.z);
      rimSines[row] = rim.sine;
      return rim.radius;
    }
    turning[vector] = anchorX - (rounding?.reach.x ?? 0);
    turning[vector + 1] = anchorY - (rounding?.reach.y ?? 0);
    turning[vector + 2] = anchorZ - (rounding?.reach.z ?? 0);
    return 0;
  }
  /**
   * Takes over the impulses of the nearest point the same pair of colliders had in the last
   * step, if one is within reach and no other point has taken it yet.
   */
  warmStartFrom(row, bodies, indexA, run) {
    const vector = 3 * row;
    this.normalImpulse[row] = 0;
    this.frictionImpulseA[row] = 0;
    this.frictionImpulseB[row] = 0;
    this.rollingImpulse[vector] = 0;
    this.rollingImpulse[vector + 1] = 0;
    this.rollingImpulse[vector + 2] = 0;
    if (run === -1)
      return;
    const { startOrientations } = bodies;
    const orientation = 4 * indexA;
    const quaternionX = startOrientations[orientation];
    const quaternionY = startOrientations[orientation + 1];
    const quaternionZ = startOrientations[orientation + 2];
    const quaternionW = startOrientations[orientation + 3];
    rotateInto2(-quaternionX, -quaternionY, -quaternionZ, quaternionW, this.anchorA[vector], this.anchorA[vector + 1], this.anchorA[vector + 2], inFrame, 0);
    const keptAnchors = this.keptAnchors;
    let nearest2 = -1;
    let nearestDistanceSquared = WARM_START_MATCH * WARM_START_MATCH;
    for (let kept = this.keptRunStart[run]; kept < this.keptRunEnd[run]; kept++) {
      if (this.keptTaken[kept])
        continue;
      const offset6 = 3 * kept;
      const gapX = keptAnchors[offset6] - inFrame[0];
      const gapY = keptAnchors[offset6 + 1] - inFrame[1];
      const gapZ = keptAnchors[offset6 + 2] - inFrame[2];
      const distanceSquared = gapX * gapX + gapY * gapY + gapZ * gapZ;
      if (distanceSquared < nearestDistanceSquared) {
        nearest2 = kept;
        nearestDistanceSquared = distanceSquared;
      }
    }
    if (nearest2 === -1)
      return;
    this.keptTaken[nearest2] = 1;
    const offset5 = 3 * nearest2;
    this.normalImpulse[row] = this.keptNormalImpulses[nearest2];
    rotateInto2(quaternionX, quaternionY, quaternionZ, quaternionW, this.keptFriction[offset5], this.keptFriction[offset5 + 1], this.keptFriction[offset5 + 2], inFrame, 0);
    this.frictionImpulseA[row] = inFrame[0] * this.tangentA[vector] + inFrame[1] * this.tangentA[vector + 1] + inFrame[2] * this.tangentA[vector + 2];
    this.frictionImpulseB[row] = inFrame[0] * this.tangentB[vector] + inFrame[1] * this.tangentB[vector + 1] + inFrame[2] * this.tangentB[vector + 2];
    rotateInto2(quaternionX, quaternionY, quaternionZ, quaternionW, this.keptRolling[offset5], this.keptRolling[offset5 + 1], this.keptRolling[offset5 + 2], this.rollingImpulse, vector);
  }
  /**
   * What a point's normal row asks for on this pass, into `target`: the speed apart it aims at
   * (as a bias on its speed), and how softly. A point not touching yet closes its gap, but no
   * faster than to touch by the end of the substep; a touching one, on the biased pass, is
   * pushed apart as a soft spring.
   */
  normalTerms(bodies, row, substep, softness, target) {
    const separation = this.currentSeparation(bodies, row);
    target.bias = 0;
    target.massScale = 1;
    target.impulseScale = 0;
    if (separation > 0)
      target.bias = separation / substep;
    else if (softness) {
      target.bias = Math.max(softness.biasRate * separation, -MAX_PUSH_OUT_SPEED);
      target.massScale = softness.massScale;
      target.impulseScale = softness.impulseScale;
    }
    return target;
  }
  /**
   * One point's normal row. Most of a pile's solving is this and `solveFriction`, so it is written
   * out over the arrays themselves, step for step as `normalTerms`, `normalSpeed` and
   * `setNormalImpulse` work, which the rarer paths still use.
   */
  solveNormal(bodies, row, substep, softness) {
    this.solveNormalRange(bodies, row, row + 1, substep, softness, softness);
  }
  /**
   * The normal rows of the patches from `firstPatch` up to `endPatch`, a patch at a time: the
   * rows of a patch all push the same two bodies, so their velocities are read into locals once,
   * every row is solved against those, one after the other, and they are written back once. The
   * same arithmetic in the same order as row by row (`solveNormalRange`), with a fraction of the
   * array reads and writes, each of which the engine bounds-checks.
   */
  solveNormalPatches(bodies, firstPatch, endPatch, substep, softness, fixedSoftness) {
    const { centers, startCenters, turns, travelling, velocities, spins, inverseMasses, inverseInertias, moving } = bodies;
    const { anchorA, anchorB, turningA, turningB, normal, normalImpulse, maxNormalImpulse, separation: separations, normalMass, approachSpeed, patchStarts } = this;
    for (let patch = firstPatch; patch < endPatch; patch++) {
      const start2 = patchStarts[patch];
      const end2 = patchStarts[patch + 1];
      const indexA = this.bodyA[start2];
      const indexB = this.bodyB[start2];
      const atA = 3 * indexA;
      const atB = 3 * indexB;
      const movingA = moving[indexA] !== 0;
      const movingB = moving[indexB] !== 0;
      const travellingA = travelling[indexA] !== 0;
      const travellingB = travelling[indexB] !== 0;
      const rowSoftness = movingB ? softness : fixedSoftness;
      const shiftX = centers[atA] - startCenters[atA] - (centers[atB] - startCenters[atB]);
      const shiftY = centers[atA + 1] - startCenters[atA + 1] - (centers[atB + 1] - startCenters[atB + 1]);
      const shiftZ = centers[atA + 2] - startCenters[atA + 2] - (centers[atB + 2] - startCenters[atB + 2]);
      const turnA3 = 4 * indexA;
      const turnB3 = 4 * indexB;
      const turnAX = turns[turnA3];
      const turnAY = turns[turnA3 + 1];
      const turnAZ = turns[turnA3 + 2];
      const turnAW = turns[turnA3 + 3];
      const turnBX = turns[turnB3];
      const turnBY = turns[turnB3 + 1];
      const turnBZ = turns[turnB3 + 2];
      const turnBW = turns[turnB3 + 3];
      let velocityAX = velocities[atA];
      let velocityAY = velocities[atA + 1];
      let velocityAZ = velocities[atA + 2];
      let spinAX = spins[atA];
      let spinAY = spins[atA + 1];
      let spinAZ = spins[atA + 2];
      let velocityBX = velocities[atB];
      let velocityBY = velocities[atB + 1];
      let velocityBZ = velocities[atB + 2];
      let spinBX = spins[atB];
      let spinBY = spins[atB + 1];
      let spinBZ = spins[atB + 2];
      const massA = inverseMasses[indexA];
      const massB = inverseMasses[indexB];
      const tensorA = 6 * indexA;
      const tensorB = 6 * indexB;
      const xxA = inverseInertias[tensorA];
      const xyA = inverseInertias[tensorA + 1];
      const xzA = inverseInertias[tensorA + 2];
      const yyA = inverseInertias[tensorA + 3];
      const yzA = inverseInertias[tensorA + 4];
      const zzA = inverseInertias[tensorA + 5];
      const xxB = inverseInertias[tensorB];
      const xyB = inverseInertias[tensorB + 1];
      const xzB = inverseInertias[tensorB + 2];
      const yyB = inverseInertias[tensorB + 3];
      const yzB = inverseInertias[tensorB + 4];
      const zzB = inverseInertias[tensorB + 5];
      for (let row = start2; row < end2; row++) {
        const vector = 3 * row;
        const normalX = normal[vector];
        const normalY = normal[vector + 1];
        const normalZ = normal[vector + 2];
        let movedX = shiftX;
        let movedY = shiftY;
        let movedZ = shiftZ;
        if (travellingA) {
          const turningX = turningA[vector];
          const turningY = turningA[vector + 1];
          const turningZ = turningA[vector + 2];
          const twiceCrossX = 2 * (turnAY * turningZ - turnAZ * turningY);
          const twiceCrossY = 2 * (turnAZ * turningX - turnAX * turningZ);
          const twiceCrossZ = 2 * (turnAX * turningY - turnAY * turningX);
          movedX += turningX + turnAW * twiceCrossX + turnAY * twiceCrossZ - turnAZ * twiceCrossY - turningX;
          movedY += turningY + turnAW * twiceCrossY + turnAZ * twiceCrossX - turnAX * twiceCrossZ - turningY;
          movedZ += turningZ + turnAW * twiceCrossZ + turnAX * twiceCrossY - turnAY * twiceCrossX - turningZ;
        }
        if (travellingB) {
          const turningX = turningB[vector];
          const turningY = turningB[vector + 1];
          const turningZ = turningB[vector + 2];
          const twiceCrossX = 2 * (turnBY * turningZ - turnBZ * turningY);
          const twiceCrossY = 2 * (turnBZ * turningX - turnBX * turningZ);
          const twiceCrossZ = 2 * (turnBX * turningY - turnBY * turningX);
          movedX -= turningX + turnBW * twiceCrossX + turnBY * twiceCrossZ - turnBZ * twiceCrossY - turningX;
          movedY -= turningY + turnBW * twiceCrossY + turnBZ * twiceCrossX - turnBX * twiceCrossZ - turningY;
          movedZ -= turningZ + turnBW * twiceCrossZ + turnBX * twiceCrossY - turnBY * twiceCrossX - turningZ;
        }
        const separation = separations[row] + movedX * normalX + movedY * normalY + movedZ * normalZ;
        let bias = 0;
        let massScale = 1;
        let impulseScale = 0;
        if (separation > 0)
          bias = separation / substep;
        else if (rowSoftness) {
          bias = Math.max(rowSoftness.biasRate * separation, -MAX_PUSH_OUT_SPEED);
          massScale = rowSoftness.massScale;
          impulseScale = rowSoftness.impulseScale;
        }
        const armAX = anchorA[vector];
        const armAY = anchorA[vector + 1];
        const armAZ = anchorA[vector + 2];
        const armBX = anchorB[vector];
        const armBY = anchorB[vector + 1];
        const armBZ = anchorB[vector + 2];
        const relativeX = velocityAX + spinAY * armAZ - spinAZ * armAY - (velocityBX + spinBY * armBZ - spinBZ * armBY);
        const relativeY = velocityAY + spinAZ * armAX - spinAX * armAZ - (velocityBY + spinBZ * armBX - spinBX * armBZ);
        const relativeZ = velocityAZ + spinAX * armAY - spinAY * armAX - (velocityBZ + spinBX * armBY - spinBY * armBX);
        const normalSpeed = relativeX * normalX + relativeY * normalY + relativeZ * normalZ;
        const old = normalImpulse[row];
        const change = -normalMass[row] * massScale * (normalSpeed + bias) - impulseScale * old;
        const impulse4 = Math.max(old + change, 0);
        const applied = impulse4 - old;
        normalImpulse[row] = impulse4;
        if (maxNormalImpulse[row] === 0 && impulse4 > 0)
          approachSpeed[row] = normalSpeed;
        maxNormalImpulse[row] = Math.max(maxNormalImpulse[row], impulse4);
        if (applied === 0)
          continue;
        const impulseX = normalX * applied;
        const impulseY = normalY * applied;
        const impulseZ = normalZ * applied;
        if (movingA) {
          velocityAX = velocityAX + impulseX * massA;
          velocityAY = velocityAY + impulseY * massA;
          velocityAZ = velocityAZ + impulseZ * massA;
          const angularX = armAY * impulseZ - armAZ * impulseY;
          const angularY = armAZ * impulseX - armAX * impulseZ;
          const angularZ = armAX * impulseY - armAY * impulseX;
          spinAX = spinAX + (xxA * angularX + xyA * angularY + xzA * angularZ);
          spinAY = spinAY + (xyA * angularX + yyA * angularY + yzA * angularZ);
          spinAZ = spinAZ + (xzA * angularX + yzA * angularY + zzA * angularZ);
        }
        if (movingB) {
          velocityBX = velocityBX + -impulseX * massB;
          velocityBY = velocityBY + -impulseY * massB;
          velocityBZ = velocityBZ + -impulseZ * massB;
          const angularX = armBY * -impulseZ - armBZ * -impulseY;
          const angularY = armBZ * -impulseX - armBX * -impulseZ;
          const angularZ = armBX * -impulseY - armBY * -impulseX;
          spinBX = spinBX + (xxB * angularX + xyB * angularY + xzB * angularZ);
          spinBY = spinBY + (xyB * angularX + yyB * angularY + yzB * angularZ);
          spinBZ = spinBZ + (xzB * angularX + yzB * angularY + zzB * angularZ);
        }
      }
      if (movingA) {
        velocities[atA] = velocityAX;
        velocities[atA + 1] = velocityAY;
        velocities[atA + 2] = velocityAZ;
        spins[atA] = spinAX;
        spins[atA + 1] = spinAY;
        spins[atA + 2] = spinAZ;
      }
      if (movingB) {
        velocities[atB] = velocityBX;
        velocities[atB + 1] = velocityBY;
        velocities[atB + 2] = velocityBZ;
        spins[atB] = spinBX;
        spins[atB + 1] = spinBY;
        spins[atB + 2] = spinBZ;
      }
    }
  }
  /**
   * The normal rows from `start` up to `end`, one after the other: soft as `softness`, or as
   * `fixedSoftness` against a body that doesn't move. One loop over them all rather than a call
   * for each, which is too big for the engine to inline into its caller's loop.
   */
  solveNormalRange(bodies, start2, end2, substep, softness, fixedSoftness) {
    const { centers, startCenters, turns, travelling, velocities, spins, inverseMasses, inverseInertias, moving } = bodies;
    const { anchorA, anchorB, turningA, turningB, normal, normalImpulse, maxNormalImpulse } = this;
    for (let row = start2; row < end2; row++) {
      const vector = 3 * row;
      const indexA = this.bodyA[row];
      const indexB = this.bodyB[row];
      const atA = 3 * indexA;
      const atB = 3 * indexB;
      const normalX = normal[vector];
      const normalY = normal[vector + 1];
      const normalZ = normal[vector + 2];
      let movedX = centers[atA] - startCenters[atA] - (centers[atB] - startCenters[atB]);
      let movedY = centers[atA + 1] - startCenters[atA + 1] - (centers[atB + 1] - startCenters[atB + 1]);
      let movedZ = centers[atA + 2] - startCenters[atA + 2] - (centers[atB + 2] - startCenters[atB + 2]);
      if (travelling[indexA]) {
        const turn2 = 4 * indexA;
        const turningX = turningA[vector];
        const turningY = turningA[vector + 1];
        const turningZ = turningA[vector + 2];
        const quaternionX = turns[turn2];
        const quaternionY = turns[turn2 + 1];
        const quaternionZ = turns[turn2 + 2];
        const quaternionW = turns[turn2 + 3];
        const twiceCrossX = 2 * (quaternionY * turningZ - quaternionZ * turningY);
        const twiceCrossY = 2 * (quaternionZ * turningX - quaternionX * turningZ);
        const twiceCrossZ = 2 * (quaternionX * turningY - quaternionY * turningX);
        movedX += turningX + quaternionW * twiceCrossX + quaternionY * twiceCrossZ - quaternionZ * twiceCrossY - turningX;
        movedY += turningY + quaternionW * twiceCrossY + quaternionZ * twiceCrossX - quaternionX * twiceCrossZ - turningY;
        movedZ += turningZ + quaternionW * twiceCrossZ + quaternionX * twiceCrossY - quaternionY * twiceCrossX - turningZ;
      }
      if (travelling[indexB]) {
        const turn2 = 4 * indexB;
        const turningX = turningB[vector];
        const turningY = turningB[vector + 1];
        const turningZ = turningB[vector + 2];
        const quaternionX = turns[turn2];
        const quaternionY = turns[turn2 + 1];
        const quaternionZ = turns[turn2 + 2];
        const quaternionW = turns[turn2 + 3];
        const twiceCrossX = 2 * (quaternionY * turningZ - quaternionZ * turningY);
        const twiceCrossY = 2 * (quaternionZ * turningX - quaternionX * turningZ);
        const twiceCrossZ = 2 * (quaternionX * turningY - quaternionY * turningX);
        movedX -= turningX + quaternionW * twiceCrossX + quaternionY * twiceCrossZ - quaternionZ * twiceCrossY - turningX;
        movedY -= turningY + quaternionW * twiceCrossY + quaternionZ * twiceCrossX - quaternionX * twiceCrossZ - turningY;
        movedZ -= turningZ + quaternionW * twiceCrossZ + quaternionX * twiceCrossY - quaternionY * twiceCrossX - turningZ;
      }
      const separation = this.separation[row] + movedX * normalX + movedY * normalY + movedZ * normalZ;
      const rowSoftness = moving[indexB] ? softness : fixedSoftness;
      let bias = 0;
      let massScale = 1;
      let impulseScale = 0;
      if (separation > 0)
        bias = separation / substep;
      else if (rowSoftness) {
        bias = Math.max(rowSoftness.biasRate * separation, -MAX_PUSH_OUT_SPEED);
        massScale = rowSoftness.massScale;
        impulseScale = rowSoftness.impulseScale;
      }
      const armAX = anchorA[vector];
      const armAY = anchorA[vector + 1];
      const armAZ = anchorA[vector + 2];
      const armBX = anchorB[vector];
      const armBY = anchorB[vector + 1];
      const armBZ = anchorB[vector + 2];
      const relativeX = velocities[atA] + spins[atA + 1] * armAZ - spins[atA + 2] * armAY - (velocities[atB] + spins[atB + 1] * armBZ - spins[atB + 2] * armBY);
      const relativeY = velocities[atA + 1] + spins[atA + 2] * armAX - spins[atA] * armAZ - (velocities[atB + 1] + spins[atB + 2] * armBX - spins[atB] * armBZ);
      const relativeZ = velocities[atA + 2] + spins[atA] * armAY - spins[atA + 1] * armAX - (velocities[atB + 2] + spins[atB] * armBY - spins[atB + 1] * armBX);
      const normalSpeed = relativeX * normalX + relativeY * normalY + relativeZ * normalZ;
      const old = normalImpulse[row];
      const change = -this.normalMass[row] * massScale * (normalSpeed + bias) - impulseScale * old;
      const impulse4 = Math.max(old + change, 0);
      const applied = impulse4 - old;
      normalImpulse[row] = impulse4;
      if (maxNormalImpulse[row] === 0 && impulse4 > 0)
        this.approachSpeed[row] = normalSpeed;
      maxNormalImpulse[row] = Math.max(maxNormalImpulse[row], impulse4);
      if (applied === 0)
        continue;
      const impulseX = normalX * applied;
      const impulseY = normalY * applied;
      const impulseZ = normalZ * applied;
      if (moving[indexA])
        pushBody(velocities, spins, inverseMasses, inverseInertias, indexA, impulseX, impulseY, impulseZ, armAX, armAY, armAZ);
      if (moving[indexB])
        pushBody(velocities, spins, inverseMasses, inverseInertias, indexB, -impulseX, -impulseY, -impulseZ, armBX, armBY, armBZ);
    }
  }
  /**
   * The normals of a two-point patch, such as an edge against a face, struck hard: solved together, the pair
   * of impulses, neither pulling, that brings both points to the speeds their rows ask for, or
   * if that would need one to pull, the one point pushing alone, or neither (Box2D's block
   * solver). K is the pair's effective inverse mass, Kᵢⱼ how fast point i moves for a unit
   * impulse at point j.
   */
  solveNormalPair(bodies, first, second, substep, softness) {
    const firstSpeed = this.normalSpeed(bodies, first);
    const secondSpeed = this.normalSpeed(bodies, second);
    if (firstSpeed > -PAIR_IMPACT_SPEED && secondSpeed > -PAIR_IMPACT_SPEED) {
      this.solveNormal(bodies, first, substep, softness);
      this.solveNormal(bodies, second, substep, softness);
      return;
    }
    const firstTerms = this.normalTerms(bodies, first, substep, softness, terms);
    const secondTerms = this.normalTerms(bodies, second, substep, softness, otherTerms);
    const firstImpulse = this.normalImpulse[first];
    const secondImpulse = this.normalImpulse[second];
    const firstFirst = 1 / this.normalMass[first];
    const secondSecond = 1 / this.normalMass[second];
    const coupling = this.normalCoupling(bodies, first, second);
    if (firstFirst * firstFirst > MAX_PAIR_CONDITION * (firstFirst * secondSecond - coupling * coupling)) {
      this.solveNormal(bodies, first, substep, softness);
      this.solveNormal(bodies, second, substep, softness);
      return;
    }
    const firstWithout = firstSpeed - firstFirst * firstImpulse - coupling * secondImpulse + firstTerms.bias;
    const secondWithout = secondSpeed - coupling * firstImpulse - secondSecond * secondImpulse + secondTerms.bias;
    const soften = (rigid, current, rowTerms) => current + rowTerms.massScale * (rigid - current) - rowTerms.impulseScale * current;
    const determinant = firstFirst * secondSecond - coupling * coupling;
    let firstNew = -1;
    let secondNew = -1;
    if (determinant > 1e-12 * firstFirst * secondSecond) {
      firstNew = soften((-secondSecond * firstWithout + coupling * secondWithout) / determinant, firstImpulse, firstTerms);
      secondNew = soften((-firstFirst * secondWithout + coupling * firstWithout) / determinant, secondImpulse, secondTerms);
    }
    if (firstNew < 0 || secondNew < 0) {
      firstNew = Math.max(soften(-firstWithout / firstFirst, firstImpulse, firstTerms), 0);
      secondNew = 0;
      if (secondWithout + coupling * firstNew < 0) {
        secondNew = Math.max(soften(-secondWithout / secondSecond, secondImpulse, secondTerms), 0);
        firstNew = firstWithout + coupling * secondNew < 0 ? soften(-firstWithout / firstFirst, firstImpulse, firstTerms) : 0;
        if (firstNew < 0 || firstNew > 0 && secondNew > 0) {
          this.solveNormal(bodies, first, substep, softness);
          this.solveNormal(bodies, second, substep, softness);
          return;
        }
      }
    }
    this.setNormalImpulse(bodies, first, firstNew, firstSpeed);
    this.setNormalImpulse(bodies, second, secondNew, secondSpeed);
  }
  /** How fast point `first` moves along its normal for a unit impulse along the normal of `second`, of the same pair of bodies. */
  normalCoupling(bodies, first, second) {
    const one = 3 * first;
    const other = 3 * second;
    const normal = this.normal;
    return bodies.crossInverseMass(this.bodyA[first], this.anchorA[one], this.anchorA[one + 1], this.anchorA[one + 2], normal[one], normal[one + 1], normal[one + 2], this.anchorA[other], this.anchorA[other + 1], this.anchorA[other + 2], normal[other], normal[other + 1], normal[other + 2]) + bodies.crossInverseMass(this.bodyB[first], this.anchorB[one], this.anchorB[one + 1], this.anchorB[one + 2], normal[one], normal[one + 1], normal[one + 2], this.anchorB[other], this.anchorB[other + 1], this.anchorB[other + 2], normal[other], normal[other + 1], normal[other + 2]);
  }
  /** Sets a point's normal impulse, applying the change, and notes the speed it hit at. */
  setNormalImpulse(bodies, row, impulse4, normalSpeed) {
    const applied = impulse4 - this.normalImpulse[row];
    this.normalImpulse[row] = impulse4;
    if (this.maxNormalImpulse[row] === 0 && impulse4 > 0)
      this.approachSpeed[row] = normalSpeed;
    this.maxNormalImpulse[row] = Math.max(this.maxNormalImpulse[row], impulse4);
    if (applied === 0)
      return;
    const vector = 3 * row;
    this.applyImpulse(bodies, row, this.normal[vector] * applied, this.normal[vector + 1] * applied, this.normal[vector + 2] * applied);
  }
  /**
   * Sliding friction along both tangents, together held inside the circle of friction × the
   * normal impulse, at every point in turn. Most of a pile's solving is this loop, so it is
   * written out over the arrays themselves: the anchors' velocities as `pointVelocity` works
   * them out, and the impulse applied as `applyImpulse` applies it, step for step.
   */
  solveFriction(bodies) {
    const { velocities, spins, inverseMasses, inverseInertias, moving } = bodies;
    const { bodyA, bodyB, anchorA, anchorB, tangentA, tangentB, friction, normalImpulse, frictionImpulseA, frictionImpulseB, tangentMassA, tangentMassB, patchStarts } = this;
    const patchCount = patchStarts.length - 1;
    for (let patch = 0; patch < patchCount; patch++) {
      const start2 = patchStarts[patch];
      const end2 = patchStarts[patch + 1];
      const indexA = bodyA[start2];
      const indexB = bodyB[start2];
      const atA = 3 * indexA;
      const atB = 3 * indexB;
      const movingA = moving[indexA] !== 0;
      const movingB = moving[indexB] !== 0;
      let loaded = false;
      let velocityAX = 0;
      let velocityAY = 0;
      let velocityAZ = 0;
      let spinAX = 0;
      let spinAY = 0;
      let spinAZ = 0;
      let velocityBX = 0;
      let velocityBY = 0;
      let velocityBZ = 0;
      let spinBX = 0;
      let spinBY = 0;
      let spinBZ = 0;
      let massA = 0;
      let massB = 0;
      let xxA = 0;
      let xyA = 0;
      let xzA = 0;
      let yyA = 0;
      let yzA = 0;
      let zzA = 0;
      let xxB = 0;
      let xyB = 0;
      let xzB = 0;
      let yyB = 0;
      let yzB = 0;
      let zzB = 0;
      let pushed = false;
      for (let row = start2; row < end2; row++) {
        const limit = friction[row] * normalImpulse[row];
        if (limit === 0 && frictionImpulseA[row] === 0 && frictionImpulseB[row] === 0)
          continue;
        if (!loaded) {
          loaded = true;
          velocityAX = velocities[atA];
          velocityAY = velocities[atA + 1];
          velocityAZ = velocities[atA + 2];
          spinAX = spins[atA];
          spinAY = spins[atA + 1];
          spinAZ = spins[atA + 2];
          velocityBX = velocities[atB];
          velocityBY = velocities[atB + 1];
          velocityBZ = velocities[atB + 2];
          spinBX = spins[atB];
          spinBY = spins[atB + 1];
          spinBZ = spins[atB + 2];
          massA = inverseMasses[indexA];
          massB = inverseMasses[indexB];
          const tensorA = 6 * indexA;
          const tensorB = 6 * indexB;
          xxA = inverseInertias[tensorA];
          xyA = inverseInertias[tensorA + 1];
          xzA = inverseInertias[tensorA + 2];
          yyA = inverseInertias[tensorA + 3];
          yzA = inverseInertias[tensorA + 4];
          zzA = inverseInertias[tensorA + 5];
          xxB = inverseInertias[tensorB];
          xyB = inverseInertias[tensorB + 1];
          xzB = inverseInertias[tensorB + 2];
          yyB = inverseInertias[tensorB + 3];
          yzB = inverseInertias[tensorB + 4];
          zzB = inverseInertias[tensorB + 5];
        }
        const vector = 3 * row;
        const armAX = anchorA[vector];
        const armAY = anchorA[vector + 1];
        const armAZ = anchorA[vector + 2];
        const armBX = anchorB[vector];
        const armBY = anchorB[vector + 1];
        const armBZ = anchorB[vector + 2];
        const relativeX = velocityAX + spinAY * armAZ - spinAZ * armAY - (velocityBX + spinBY * armBZ - spinBZ * armBY);
        const relativeY = velocityAY + spinAZ * armAX - spinAX * armAZ - (velocityBY + spinBZ * armBX - spinBX * armBZ);
        const relativeZ = velocityAZ + spinAX * armAY - spinAY * armAX - (velocityBZ + spinBX * armBY - spinBY * armBX);
        const tangentAX = tangentA[vector];
        const tangentAY = tangentA[vector + 1];
        const tangentAZ = tangentA[vector + 2];
        const tangentBX = tangentB[vector];
        const tangentBY = tangentB[vector + 1];
        const tangentBZ = tangentB[vector + 2];
        const speedA = relativeX * tangentAX + relativeY * tangentAY + relativeZ * tangentAZ;
        const speedB = relativeX * tangentBX + relativeY * tangentBY + relativeZ * tangentBZ;
        const oldA = frictionImpulseA[row];
        const oldB = frictionImpulseB[row];
        let newA = oldA - tangentMassA[row] * speedA;
        let newB = oldB - tangentMassB[row] * speedB;
        const size = Math.sqrt(newA * newA + newB * newB);
        if (size > limit) {
          const shrink = size > 0 ? limit / size : 0;
          newA *= shrink;
          newB *= shrink;
        }
        frictionImpulseA[row] = newA;
        frictionImpulseB[row] = newB;
        const changeA = newA - oldA;
        const changeB = newB - oldB;
        if (changeA === 0 && changeB === 0)
          continue;
        pushed = true;
        const impulseX = tangentAX * changeA + tangentBX * changeB;
        const impulseY = tangentAY * changeA + tangentBY * changeB;
        const impulseZ = tangentAZ * changeA + tangentBZ * changeB;
        if (movingA) {
          velocityAX = velocityAX + impulseX * massA;
          velocityAY = velocityAY + impulseY * massA;
          velocityAZ = velocityAZ + impulseZ * massA;
          const angularX = armAY * impulseZ - armAZ * impulseY;
          const angularY = armAZ * impulseX - armAX * impulseZ;
          const angularZ = armAX * impulseY - armAY * impulseX;
          spinAX = spinAX + (xxA * angularX + xyA * angularY + xzA * angularZ);
          spinAY = spinAY + (xyA * angularX + yyA * angularY + yzA * angularZ);
          spinAZ = spinAZ + (xzA * angularX + yzA * angularY + zzA * angularZ);
        }
        if (movingB) {
          velocityBX = velocityBX + -impulseX * massB;
          velocityBY = velocityBY + -impulseY * massB;
          velocityBZ = velocityBZ + -impulseZ * massB;
          const angularX = armBY * -impulseZ - armBZ * -impulseY;
          const angularY = armBZ * -impulseX - armBX * -impulseZ;
          const angularZ = armBX * -impulseY - armBY * -impulseX;
          spinBX = spinBX + (xxB * angularX + xyB * angularY + xzB * angularZ);
          spinBY = spinBY + (xyB * angularX + yyB * angularY + yzB * angularZ);
          spinBZ = spinBZ + (xzB * angularX + yzB * angularY + zzB * angularZ);
        }
      }
      if (!pushed)
        continue;
      if (movingA) {
        velocities[atA] = velocityAX;
        velocities[atA + 1] = velocityAY;
        velocities[atA + 2] = velocityAZ;
        spins[atA] = spinAX;
        spins[atA + 1] = spinAY;
        spins[atA + 2] = spinAZ;
      }
      if (movingB) {
        velocities[atB] = velocityBX;
        velocities[atB + 1] = velocityBY;
        velocities[atB + 2] = velocityBZ;
        spins[atB] = spinBX;
        spins[atB + 1] = spinBY;
        spins[atB + 2] = spinBZ;
      }
    }
  }
  /** Rolling resistance: an angular impulse against rolling (not twisting), at most the rolling arm times the normal impulse. */
  solveRolling(bodies, row) {
    const indexA = this.bodyA[row];
    const indexB = this.bodyB[row];
    const vector = 3 * row;
    const spinX = bodies.spins[3 * indexA] - bodies.spins[3 * indexB];
    const spinY = bodies.spins[3 * indexA + 1] - bodies.spins[3 * indexB + 1];
    const spinZ = bodies.spins[3 * indexA + 2] - bodies.spins[3 * indexB + 2];
    const spin = Math.sqrt(spinX * spinX + spinY * spinY + spinZ * spinZ);
    if (spin < 1e-12)
      return;
    const axisX = spinX / spin;
    const axisY = spinY / spin;
    const axisZ = spinZ / spin;
    const inverseInertia = bodies.angularInverseMassAbout(indexA, axisX, axisY, axisZ) + bodies.angularInverseMassAbout(indexB, axisX, axisY, axisZ);
    if (inverseInertia === 0)
      return;
    const limit = this.rollingArm[row] * this.normalImpulse[row];
    const oldX = this.rollingImpulse[vector];
    const oldY = this.rollingImpulse[vector + 1];
    const oldZ = this.rollingImpulse[vector + 2];
    const stop = spin / inverseInertia;
    let newX = oldX - axisX * stop;
    let newY = oldY - axisY * stop;
    let newZ = oldZ - axisZ * stop;
    const size = Math.sqrt(newX * newX + newY * newY + newZ * newZ);
    if (size > limit) {
      const shrink = size > 0 ? limit / size : 0;
      newX *= shrink;
      newY *= shrink;
      newZ *= shrink;
    }
    this.rollingImpulse[vector] = newX;
    this.rollingImpulse[vector + 1] = newY;
    this.rollingImpulse[vector + 2] = newZ;
    bodies.applyAngularImpulse(indexA, newX - oldX, newY - oldY, newZ - oldZ);
    bodies.applyAngularImpulse(indexB, oldX - newX, oldY - newY, oldZ - newZ);
  }
  /** How far apart the anchors are along the normal now: the step's starting gap plus how they have moved since. */
  currentSeparation(bodies, row) {
    const vector = 3 * row;
    const indexA = this.bodyA[row];
    const indexB = this.bodyB[row];
    let movedX = bodies.centers[3 * indexA] - bodies.startCenters[3 * indexA] - (bodies.centers[3 * indexB] - bodies.startCenters[3 * indexB]);
    let movedY = bodies.centers[3 * indexA + 1] - bodies.startCenters[3 * indexA + 1] - (bodies.centers[3 * indexB + 1] - bodies.startCenters[3 * indexB + 1]);
    let movedZ = bodies.centers[3 * indexA + 2] - bodies.startCenters[3 * indexA + 2] - (bodies.centers[3 * indexB + 2] - bodies.startCenters[3 * indexB + 2]);
    if (bodies.travelling[indexA]) {
      bodies.turnedSinceStart(indexA, this.turningA[vector], this.turningA[vector + 1], this.turningA[vector + 2], turned2);
      movedX += turned2[0] - this.turningA[vector];
      movedY += turned2[1] - this.turningA[vector + 1];
      movedZ += turned2[2] - this.turningA[vector + 2];
    }
    if (bodies.travelling[indexB]) {
      bodies.turnedSinceStart(indexB, this.turningB[vector], this.turningB[vector + 1], this.turningB[vector + 2], turned2);
      movedX -= turned2[0] - this.turningB[vector];
      movedY -= turned2[1] - this.turningB[vector + 1];
      movedZ -= turned2[2] - this.turningB[vector + 2];
    }
    return this.separation[row] + movedX * this.normal[vector] + movedY * this.normal[vector + 1] + movedZ * this.normal[vector + 2];
  }
  /**
   * How much further the rims of the row's bodies reach toward each other along the normal than
   * when the step began, as they have turned since: a tipped drum rolling on its rim keeps
   * touching at the rim's lowest point, not at the point of the rim that was lowest.
   */
  rimReachChange(bodies, row) {
    const vector = 3 * row;
    const normalX = this.normal[vector];
    const normalY = this.normal[vector + 1];
    const normalZ = this.normal[vector + 2];
    let change = 0;
    for (const [radii, axes, sines, index] of [
      [this.rimRadiusA, this.rimAxisA, this.rimSineA, this.bodyA[row]],
      [this.rimRadiusB, this.rimAxisB, this.rimSineB, this.bodyB[row]]
    ]) {
      const radius = radii[row];
      if (radius === 0 || !bodies.travelling[index])
        continue;
      bodies.turnedSinceStart(index, axes[vector], axes[vector + 1], axes[vector + 2], turned2);
      const along = turned2[0] * normalX + turned2[1] * normalY + turned2[2] * normalZ;
      change += radius * (Math.sqrt(Math.max(0, 1 - along * along)) - sines[row]);
    }
    return change;
  }
  /** Writes into `velocityA` the velocity of A's anchor relative to B's. */
  relativeVelocity(bodies, row) {
    const vector = 3 * row;
    bodies.pointVelocity(this.bodyA[row], this.anchorA[vector], this.anchorA[vector + 1], this.anchorA[vector + 2], velocityA4);
    bodies.pointVelocity(this.bodyB[row], this.anchorB[vector], this.anchorB[vector + 1], this.anchorB[vector + 2], velocityB4);
    velocityA4[0] = velocityA4[0] - velocityB4[0];
    velocityA4[1] = velocityA4[1] - velocityB4[1];
    velocityA4[2] = velocityA4[2] - velocityB4[2];
  }
  /** How fast the anchors move apart along the normal: negative while closing. */
  normalSpeed(bodies, row) {
    this.relativeVelocity(bodies, row);
    const vector = 3 * row;
    return velocityA4[0] * this.normal[vector] + velocityA4[1] * this.normal[vector + 1] + velocityA4[2] * this.normal[vector + 2];
  }
  inverseMassAlong(bodies, row, directionX, directionY, directionZ) {
    const vector = 3 * row;
    const { inverseMasses, inverseInertias, moving } = bodies;
    return inverseMassAt(inverseMasses, inverseInertias, moving, this.bodyA[row], this.anchorA[vector], this.anchorA[vector + 1], this.anchorA[vector + 2], directionX, directionY, directionZ) + inverseMassAt(inverseMasses, inverseInertias, moving, this.bodyB[row], this.anchorB[vector], this.anchorB[vector + 1], this.anchorB[vector + 2], directionX, directionY, directionZ);
  }
  /** Pushes A at its anchor by the impulse and B at its anchor by the opposite. */
  applyImpulse(bodies, row, impulseX, impulseY, impulseZ) {
    const vector = 3 * row;
    bodies.applyImpulse(this.bodyA[row], impulseX, impulseY, impulseZ, this.anchorA[vector], this.anchorA[vector + 1], this.anchorA[vector + 2]);
    bodies.applyImpulse(this.bodyB[row], -impulseX, -impulseY, -impulseZ, this.anchorB[vector], this.anchorB[vector + 1], this.anchorB[vector + 2]);
  }
  grow(capacity) {
    const floats = (width) => new Float64Array(capacity * width);
    this.bodyA = new Int32Array(capacity);
    this.bodyB = new Int32Array(capacity);
    this.colliderA = new Array(capacity);
    this.colliderB = new Array(capacity);
    this.anchorA = floats(3);
    this.anchorB = floats(3);
    this.turningA = floats(3);
    this.turningB = floats(3);
    this.normal = floats(3);
    this.tangentA = floats(3);
    this.tangentB = floats(3);
    this.separation = floats(1);
    this.normalMass = floats(1);
    this.tangentMassA = floats(1);
    this.tangentMassB = floats(1);
    this.friction = floats(1);
    this.restitution = floats(1);
    this.rollingArm = floats(1);
    this.rimRadiusA = floats(1);
    this.rimRadiusB = floats(1);
    this.rimAxisA = floats(3);
    this.rimAxisB = floats(3);
    this.rimSineA = floats(1);
    this.rimSineB = floats(1);
    this.approachSpeed = floats(1);
    this.normalImpulse = floats(1);
    this.frictionImpulseA = floats(1);
    this.frictionImpulseB = floats(1);
    this.rollingImpulse = floats(3);
    this.maxNormalImpulse = floats(1);
    this.totalNormalImpulse = floats(1);
  }
};
function pushBody(velocities, spins, inverseMasses, inverseInertias, index, impulseX, impulseY, impulseZ, armX, armY, armZ) {
  const vector = 3 * index;
  const inverseMass = inverseMasses[index];
  velocities[vector] = velocities[vector] + impulseX * inverseMass;
  velocities[vector + 1] = velocities[vector + 1] + impulseY * inverseMass;
  velocities[vector + 2] = velocities[vector + 2] + impulseZ * inverseMass;
  const angularX = armY * impulseZ - armZ * impulseY;
  const angularY = armZ * impulseX - armX * impulseZ;
  const angularZ = armX * impulseY - armY * impulseX;
  const tensor = 6 * index;
  const xx = inverseInertias[tensor];
  const xy = inverseInertias[tensor + 1];
  const xz = inverseInertias[tensor + 2];
  const yy = inverseInertias[tensor + 3];
  const yz = inverseInertias[tensor + 4];
  const zz = inverseInertias[tensor + 5];
  spins[vector] = spins[vector] + (xx * angularX + xy * angularY + xz * angularZ);
  spins[vector + 1] = spins[vector + 1] + (xy * angularX + yy * angularY + yz * angularZ);
  spins[vector + 2] = spins[vector + 2] + (xz * angularX + yz * angularY + zz * angularZ);
}
function inverseMassOf(moving, inverseMass, xx, xy, xz, yy, yz, zz, armX, armY, armZ, directionX, directionY, directionZ) {
  if (!moving)
    return 0;
  const crossX = armY * directionZ - armZ * directionY;
  const crossY = armZ * directionX - armX * directionZ;
  const crossZ = armX * directionY - armY * directionX;
  return inverseMass + crossX * (xx * crossX + xy * crossY + xz * crossZ) + crossY * (xy * crossX + yy * crossY + yz * crossZ) + crossZ * (xz * crossX + yz * crossY + zz * crossZ);
}
function inverseMassAt(inverseMasses, inverseInertias, moving, index, armX, armY, armZ, directionX, directionY, directionZ) {
  if (!moving[index])
    return 0;
  const crossX = armY * directionZ - armZ * directionY;
  const crossY = armZ * directionX - armX * directionZ;
  const crossZ = armX * directionY - armY * directionX;
  const tensor = 6 * index;
  const xx = inverseInertias[tensor];
  const xy = inverseInertias[tensor + 1];
  const xz = inverseInertias[tensor + 2];
  const yy = inverseInertias[tensor + 3];
  const yz = inverseInertias[tensor + 4];
  const zz = inverseInertias[tensor + 5];
  return inverseMasses[index] + crossX * (xx * crossX + xy * crossY + xz * crossZ) + crossY * (xy * crossX + yy * crossY + yz * crossZ) + crossZ * (xz * crossX + yz * crossY + zz * crossZ);
}
function rotateInto2(quaternionX, quaternionY, quaternionZ, quaternionW, vectorX, vectorY, vectorZ, target, at) {
  const twiceCrossX = 2 * (quaternionY * vectorZ - quaternionZ * vectorY);
  const twiceCrossY = 2 * (quaternionZ * vectorX - quaternionX * vectorZ);
  const twiceCrossZ = 2 * (quaternionX * vectorY - quaternionY * vectorX);
  target[at] = vectorX + quaternionW * twiceCrossX + quaternionY * twiceCrossZ - quaternionZ * twiceCrossY;
  target[at + 1] = vectorY + quaternionW * twiceCrossY + quaternionZ * twiceCrossX - quaternionX * twiceCrossZ;
  target[at + 2] = vectorZ + quaternionW * twiceCrossZ + quaternionX * twiceCrossY - quaternionY * twiceCrossX;
}
function inverse(value) {
  return value > 0 ? 1 / value : 0;
}
var ROUND_SHAPES = /* @__PURE__ */ new Set(["sphere", "capsule", "cylinder", "cone"]);
function setVector(array, at, first, second, third) {
  array[at] = first;
  array[at + 1] = second;
  array[at + 2] = third;
}

// pkg-core/package/dist/javascript/soft/JointTable.js
import { Vector3 as Vector335 } from "three";

// pkg-core/package/dist/javascript/soft/softness.js
var RIGID = { biasRate: 0, massScale: 1, impulseScale: 0 };
function makeSoft(hertz, dampingRatio, substep) {
  if (hertz === 0)
    return RIGID;
  const angularFrequency = 2 * Math.PI * hertz;
  const dampingTerm = 2 * dampingRatio + substep * angularFrequency;
  const stiffnessTerm = substep * angularFrequency * dampingTerm;
  const scale = 1 / (1 + stiffnessTerm);
  return { biasRate: angularFrequency / dampingTerm, massScale: stiffnessTerm * scale, impulseScale: scale };
}

// pkg-core/package/dist/javascript/soft/JointTable.js
var velocityA5 = new Float64Array(3);
var velocityB5 = new Float64Array(3);
var turned3 = new Float64Array(3);
var worldAnchor = new Vector335();
function writeOffset(offsets, row, body, anchor) {
  const vector = 3 * row;
  if (!body) {
    offsets[vector] = anchor.x;
    offsets[vector + 1] = anchor.y;
    offsets[vector + 2] = anchor.z;
    return;
  }
  body.pointToWorld(anchor, worldAnchor).sub(body.worldCenterOfMass);
  offsets[vector] = worldAnchor.x;
  offsets[vector + 1] = worldAnchor.y;
  offsets[vector + 2] = worldAnchor.z;
}
var JointTable = class {
  count = 0;
  joints = [];
  bodyA = new Int32Array(0);
  /** Body B's row, or -1 for a joint to a fixed point in the world. */
  bodyB = new Int32Array(0);
  anchorA = new Float64Array(0);
  /** Body B's anchor offset, or the fixed point itself without a body B. */
  anchorB = new Float64Array(0);
  /** The anchors' offsets from their bodies' centres of mass now: the step's offsets turned with the bodies. */
  armA = new Float64Array(0);
  armB = new Float64Array(0);
  /** Unit vector from B's anchor to A's, as of the last time it was measured. */
  direction = new Float64Array(0);
  /** The spring's softness, for joints with compliance. */
  springs = [];
  impulse = new Float64Array(0);
  /** Impulse each joint started the step with: what it ended the last one with. */
  carried = /* @__PURE__ */ new Map();
  /** Rows for the joints, each with its bodies and the impulse it ended the last step with. */
  prepare(joints, bodies, substep) {
    this.count = joints.size;
    if (this.impulse.length < this.count)
      this.grow(Math.max(this.count, 2 * this.impulse.length, 16));
    this.joints.length = this.count;
    let row = 0;
    for (const [joint, [solverA, solverB]] of joints) {
      this.joints[row] = joint;
      this.bodyA[row] = solverA.tableRow;
      this.bodyB[row] = solverB ? solverB.tableRow : -1;
      writeOffset(this.anchorA, row, solverA, joint.anchorA);
      if (solverB)
        writeOffset(this.anchorB, row, solverB, joint.anchorB);
      else
        writeOffset(this.anchorB, row, void 0, joint.anchorB);
      this.turnArms(bodies, row);
      this.measure(bodies, row);
      this.springs[row] = joint.compliance > 0 ? this.springSoftness(bodies, row, joint, substep) : void 0;
      this.impulse[row] = this.carried.get(joint) ?? 0;
      row++;
    }
  }
  /** Turns every joint's anchors with its bodies, after the bodies have moved. */
  updateArms(bodies) {
    for (let row = 0; row < this.count; row++)
      this.turnArms(bodies, row);
  }
  warmStart(bodies) {
    for (let row = 0; row < this.count; row++) {
      const impulse4 = this.impulse[row];
      if (impulse4 === 0)
        continue;
      this.measure(bodies, row);
      this.applyAlongJoint(bodies, row, impulse4);
    }
  }
  /**
   * One pass over the joints. With `softness` a rigid joint pulls its anchors back to its length
   * as a stiff spring; without it (the relaxing pass) it only stops them moving apart. A joint
   * with compliance is the same spring on both passes.
   */
  solve(bodies, substep, softness) {
    for (let row = 0; row < this.count; row++) {
      const joint = this.joints[row];
      const distance = this.measure(bodies, row);
      const error = distance - joint.length;
      const spring = this.springs[row];
      let bias;
      let massScale = 1;
      let impulseScale = 0;
      if (joint.slack && error < 0) {
        bias = error / substep;
      } else {
        const soft = spring ?? softness ?? RIGID;
        bias = soft.biasRate * error;
        massScale = soft.massScale;
        impulseScale = soft.impulseScale;
      }
      const inverseMass = this.inverseMassAlongJoint(bodies, row);
      if (inverseMass === 0)
        continue;
      const speed = this.speedApart(bodies, row);
      const change = -massScale * (speed + bias) / inverseMass - impulseScale * this.impulse[row];
      let impulse4 = this.impulse[row] + change;
      if (joint.slack)
        impulse4 = Math.min(impulse4, 0);
      const applied = impulse4 - this.impulse[row];
      this.impulse[row] = impulse4;
      if (applied !== 0)
        this.applyAlongJoint(bodies, row, applied);
    }
  }
  /** Forgets the impulse of a joint that has been taken out. */
  forget(joint) {
    this.carried.delete(joint);
  }
  /** Writes each joint's tension, and keeps its impulse for the next step. */
  finish(substep) {
    for (let row = 0; row < this.count; row++) {
      const joint = this.joints[row];
      joint.tension = Math.max(-this.impulse[row] / substep, joint.slack ? 0 : -Infinity);
      this.carried.set(joint, this.impulse[row]);
    }
  }
  turnArms(bodies, row) {
    const vector = 3 * row;
    bodies.turnedSinceStart(this.bodyA[row], this.anchorA[vector], this.anchorA[vector + 1], this.anchorA[vector + 2], turned3);
    this.armA[vector] = turned3[0];
    this.armA[vector + 1] = turned3[1];
    this.armA[vector + 2] = turned3[2];
    if (this.bodyB[row] < 0)
      return;
    bodies.turnedSinceStart(this.bodyB[row], this.anchorB[vector], this.anchorB[vector + 1], this.anchorB[vector + 2], turned3);
    this.armB[vector] = turned3[0];
    this.armB[vector + 1] = turned3[1];
    this.armB[vector + 2] = turned3[2];
  }
  /** Measures the anchors as they are now: writes the direction between them, and returns the distance. */
  measure(bodies, row) {
    const vector = 3 * row;
    const indexA = this.bodyA[row];
    const indexB = this.bodyB[row];
    let gapX = bodies.centers[3 * indexA] + this.armA[vector];
    let gapY = bodies.centers[3 * indexA + 1] + this.armA[vector + 1];
    let gapZ = bodies.centers[3 * indexA + 2] + this.armA[vector + 2];
    if (indexB >= 0) {
      gapX -= bodies.centers[3 * indexB] + this.armB[vector];
      gapY -= bodies.centers[3 * indexB + 1] + this.armB[vector + 1];
      gapZ -= bodies.centers[3 * indexB + 2] + this.armB[vector + 2];
    } else {
      gapX -= this.anchorB[vector];
      gapY -= this.anchorB[vector + 1];
      gapZ -= this.anchorB[vector + 2];
    }
    const distance = Math.sqrt(gapX * gapX + gapY * gapY + gapZ * gapZ);
    if (distance > 1e-12) {
      this.direction[vector] = gapX / distance;
      this.direction[vector + 1] = gapY / distance;
      this.direction[vector + 2] = gapZ / distance;
    }
    return distance;
  }
  /** How hard the joint's bodies are to move apart along it, as last measured. */
  inverseMassAlongJoint(bodies, row) {
    const vector = 3 * row;
    const directionX = this.direction[vector];
    const directionY = this.direction[vector + 1];
    const directionZ = this.direction[vector + 2];
    let inverseMass = bodies.inverseMassAlong(this.bodyA[row], this.armA[vector], this.armA[vector + 1], this.armA[vector + 2], directionX, directionY, directionZ);
    if (this.bodyB[row] >= 0)
      inverseMass += bodies.inverseMassAlong(this.bodyB[row], this.armB[vector], this.armB[vector + 1], this.armB[vector + 2], directionX, directionY, directionZ);
    return inverseMass;
  }
  /** How fast the anchors move apart along the joint, as last measured. */
  speedApart(bodies, row) {
    const vector = 3 * row;
    bodies.pointVelocity(this.bodyA[row], this.armA[vector], this.armA[vector + 1], this.armA[vector + 2], velocityA5);
    let speedX = velocityA5[0];
    let speedY = velocityA5[1];
    let speedZ = velocityA5[2];
    if (this.bodyB[row] >= 0) {
      bodies.pointVelocity(this.bodyB[row], this.armB[vector], this.armB[vector + 1], this.armB[vector + 2], velocityB5);
      speedX -= velocityB5[0];
      speedY -= velocityB5[1];
      speedZ -= velocityB5[2];
    }
    return speedX * this.direction[vector] + speedY * this.direction[vector + 1] + speedZ * this.direction[vector + 2];
  }
  /** Pushes A's anchor by `impulse` along the joint's direction, and B's by the opposite, as last measured. */
  applyAlongJoint(bodies, row, impulse4) {
    const vector = 3 * row;
    const impulseX = this.direction[vector] * impulse4;
    const impulseY = this.direction[vector + 1] * impulse4;
    const impulseZ = this.direction[vector + 2] * impulse4;
    bodies.applyImpulse(this.bodyA[row], impulseX, impulseY, impulseZ, this.armA[vector], this.armA[vector + 1], this.armA[vector + 2]);
    if (this.bodyB[row] >= 0)
      bodies.applyImpulse(this.bodyB[row], -impulseX, -impulseY, -impulseZ, this.armB[vector], this.armB[vector + 1], this.armB[vector + 2]);
  }
  /**
   * A spring of stiffness k = 1 / compliance as a soft constraint, for the mass m the joint moves
   * along its line: frequency ω = √(k / m), and damping ratio d / 2ω for the joint's damping d,
   * the rate at which motion along it dies out.
   */
  springSoftness(bodies, row, joint, substep) {
    const angularFrequency = Math.sqrt(this.inverseMassAlongJoint(bodies, row) / joint.compliance);
    if (angularFrequency === 0)
      return RIGID;
    return makeSoft(angularFrequency / (2 * Math.PI), joint.damping / (2 * angularFrequency), substep);
  }
  grow(capacity) {
    this.bodyA = new Int32Array(capacity);
    this.bodyB = new Int32Array(capacity);
    this.anchorA = new Float64Array(3 * capacity);
    this.anchorB = new Float64Array(3 * capacity);
    this.direction = new Float64Array(3 * capacity);
    this.armA = new Float64Array(3 * capacity);
    this.armB = new Float64Array(3 * capacity);
    this.impulse = new Float64Array(capacity);
  }
};

// pkg-core/package/dist/javascript/soft/SixDofTable.js
import { Vector3 as Vector336 } from "three";

// pkg-core/package/dist/javascript/soft/BallJointTable.js
var BallJointTable = class {
  count = 0;
  /** The bodies, or -1 for a joint to the world, whose anchor is then fixed at `worldAnchors`. */
  indexA = new Int32Array(0);
  indexB = new Int32Array(0);
  /** The frames' origins as offsets from the centres of mass when the step began, in world space: A's, then B's. */
  startArms = new Float64Array(0);
  /** The offsets and origins as measured on this substep, A's then B's. */
  arms = new Float64Array(0);
  points = new Float64Array(0);
  worldAnchors = new Float64Array(0);
  /** The impulse each holds its point with, and the inverse of its point's effective inverse mass. */
  impulses = new Float64Array(0);
  masses = new Float64Array(0);
  /** Room for `count` joints, the old impulses kept. */
  reset(count) {
    if (this.indexA.length < count) {
      const capacity = Math.max(count, 2 * this.indexA.length, 32);
      this.indexA = new Int32Array(capacity);
      this.indexB = new Int32Array(capacity);
      this.startArms = new Float64Array(6 * capacity);
      this.arms = new Float64Array(6 * capacity);
      this.points = new Float64Array(6 * capacity);
      this.worldAnchors = new Float64Array(3 * capacity);
      this.impulses = new Float64Array(3 * capacity);
      this.masses = new Float64Array(6 * capacity);
    }
    this.count = 0;
  }
  /** Adds a joint: its bodies, its frames' origins' offsets when the step began, where its world anchor is, and the impulse it ended the last step with. */
  add(indexA, indexB, startArmA2, startArmB2, worldAnchor2, impulse4) {
    const joint = this.count++;
    this.indexA[joint] = indexA;
    this.indexB[joint] = indexB;
    const six = 6 * joint;
    this.startArms[six] = startArmA2.x;
    this.startArms[six + 1] = startArmA2.y;
    this.startArms[six + 2] = startArmA2.z;
    this.startArms[six + 3] = startArmB2.x;
    this.startArms[six + 4] = startArmB2.y;
    this.startArms[six + 5] = startArmB2.z;
    const three = 3 * joint;
    this.worldAnchors[three] = worldAnchor2.x;
    this.worldAnchors[three + 1] = worldAnchor2.y;
    this.worldAnchors[three + 2] = worldAnchor2.z;
    this.impulses[three] = impulse4[0];
    this.impulses[three + 1] = impulse4[1];
    this.impulses[three + 2] = impulse4[2];
    return joint;
  }
  /**
   * Measures every joint, works out its point's mass for the substep, and applies the impulse it
   * ended the last one with. Written out over the arrays, as each pass is: the bodies' helpers
   * hand their results back through scratch arrays, which are more reads and writes than the
   * arithmetic they save.
   */
  warmStart(bodies) {
    const { centers, turns, velocities, spins, inverseMasses, inverseInertias, moving } = bodies;
    const { arms, points, startArms, worldAnchors, impulses, masses } = this;
    for (let joint = 0; joint < this.count; joint++) {
      const six = 6 * joint;
      const indexA = this.indexA[joint];
      const indexB = this.indexB[joint];
      let armAX = 0;
      let armAY = 0;
      let armAZ = 0;
      let armBX;
      let armBY;
      let armBZ;
      let pointAX;
      let pointAY;
      let pointAZ;
      let pointBX;
      let pointBY;
      let pointBZ;
      {
        if (indexA >= 0) {
          const turnA3 = 4 * indexA;
          const quaternionAX = turns[turnA3];
          const quaternionAY = turns[turnA3 + 1];
          const quaternionAZ = turns[turnA3 + 2];
          const quaternionAW = turns[turnA3 + 3];
          const startAX = startArms[six + 0];
          const startAY = startArms[six + 1];
          const startAZ = startArms[six + 2];
          const twiceAX = 2 * (quaternionAY * startAZ - quaternionAZ * startAY);
          const twiceAY = 2 * (quaternionAZ * startAX - quaternionAX * startAZ);
          const twiceAZ = 2 * (quaternionAX * startAY - quaternionAY * startAX);
          armAX = startAX + quaternionAW * twiceAX + quaternionAY * twiceAZ - quaternionAZ * twiceAY;
          armAY = startAY + quaternionAW * twiceAY + quaternionAZ * twiceAX - quaternionAX * twiceAZ;
          armAZ = startAZ + quaternionAW * twiceAZ + quaternionAX * twiceAY - quaternionAY * twiceAX;
          const centerA = 3 * indexA;
          pointAX = centers[centerA] + armAX;
          pointAY = centers[centerA + 1] + armAY;
          pointAZ = centers[centerA + 2] + armAZ;
        } else {
          const three2 = 3 * joint;
          pointAX = worldAnchors[three2];
          pointAY = worldAnchors[three2 + 1];
          pointAZ = worldAnchors[three2 + 2];
        }
        const turnB3 = 4 * indexB;
        const quaternionBX = turns[turnB3];
        const quaternionBY = turns[turnB3 + 1];
        const quaternionBZ = turns[turnB3 + 2];
        const quaternionBW = turns[turnB3 + 3];
        const startBX = startArms[six + 3];
        const startBY = startArms[six + 4];
        const startBZ = startArms[six + 5];
        const twiceBX = 2 * (quaternionBY * startBZ - quaternionBZ * startBY);
        const twiceBY = 2 * (quaternionBZ * startBX - quaternionBX * startBZ);
        const twiceBZ = 2 * (quaternionBX * startBY - quaternionBY * startBX);
        armBX = startBX + quaternionBW * twiceBX + quaternionBY * twiceBZ - quaternionBZ * twiceBY;
        armBY = startBY + quaternionBW * twiceBY + quaternionBZ * twiceBX - quaternionBX * twiceBZ;
        armBZ = startBZ + quaternionBW * twiceBZ + quaternionBX * twiceBY - quaternionBY * twiceBX;
        const centerB = 3 * indexB;
        pointBX = centers[centerB] + armBX;
        pointBY = centers[centerB + 1] + armBY;
        pointBZ = centers[centerB + 2] + armBZ;
        arms[six] = armAX;
        arms[six + 1] = armAY;
        arms[six + 2] = armAZ;
        arms[six + 3] = armBX;
        arms[six + 4] = armBY;
        arms[six + 5] = armBZ;
        points[six] = pointAX;
        points[six + 1] = pointAY;
        points[six + 2] = pointAZ;
        points[six + 3] = pointBX;
        points[six + 4] = pointBY;
        points[six + 5] = pointBZ;
      }
      let massXX = 0;
      let massXY = 0;
      let massXZ = 0;
      let massYY = 0;
      let massYZ = 0;
      let massZZ = 0;
      {
        if (moving[indexB]) {
          const tensor = 6 * indexB;
          const xx = inverseInertias[tensor];
          const xy = inverseInertias[tensor + 1];
          const xz = inverseInertias[tensor + 2];
          const yy = inverseInertias[tensor + 3];
          const yz = inverseInertias[tensor + 4];
          const zz = inverseInertias[tensor + 5];
          const xTurnY = yy * armBZ - yz * armBY;
          const xTurnZ = yz * armBZ - zz * armBY;
          const yTurnX = xz * armBX - xx * armBZ;
          const yTurnY = yz * armBX - xy * armBZ;
          const yTurnZ = zz * armBX - xz * armBZ;
          const zTurnX = xx * armBY - xy * armBX;
          const zTurnY = xy * armBY - yy * armBX;
          const zTurnZ = xz * armBY - yz * armBX;
          const inverseMass = inverseMasses[indexB];
          massXX = massXX + inverseMass - (armBY * xTurnZ - armBZ * xTurnY);
          massXY = massXY - (armBY * yTurnZ - armBZ * yTurnY);
          massXZ = massXZ - (armBY * zTurnZ - armBZ * zTurnY);
          massYY = massYY + inverseMass - (armBZ * yTurnX - armBX * yTurnZ);
          massYZ = massYZ - (armBZ * zTurnX - armBX * zTurnZ);
          massZZ = massZZ + inverseMass - (armBX * zTurnY - armBY * zTurnX);
        }
        if (indexA >= 0) {
          if (moving[indexA]) {
            const tensor = 6 * indexA;
            const xx = inverseInertias[tensor];
            const xy = inverseInertias[tensor + 1];
            const xz = inverseInertias[tensor + 2];
            const yy = inverseInertias[tensor + 3];
            const yz = inverseInertias[tensor + 4];
            const zz = inverseInertias[tensor + 5];
            const xTurnY = yy * armAZ - yz * armAY;
            const xTurnZ = yz * armAZ - zz * armAY;
            const yTurnX = xz * armAX - xx * armAZ;
            const yTurnY = yz * armAX - xy * armAZ;
            const yTurnZ = zz * armAX - xz * armAZ;
            const zTurnX = xx * armAY - xy * armAX;
            const zTurnY = xy * armAY - yy * armAX;
            const zTurnZ = xz * armAY - yz * armAX;
            const inverseMass = inverseMasses[indexA];
            massXX = massXX + inverseMass - (armAY * xTurnZ - armAZ * xTurnY);
            massXY = massXY - (armAY * yTurnZ - armAZ * yTurnY);
            massXZ = massXZ - (armAY * zTurnZ - armAZ * zTurnY);
            massYY = massYY + inverseMass - (armAZ * yTurnX - armAX * yTurnZ);
            massYZ = massYZ - (armAZ * zTurnX - armAX * zTurnZ);
            massZZ = massZZ + inverseMass - (armAX * zTurnY - armAY * zTurnX);
          }
        }
      }
      const cofactorXX = massYY * massZZ - massYZ * massYZ;
      const cofactorXY = massXZ * massYZ - massXY * massZZ;
      const cofactorXZ = massXY * massYZ - massXZ * massYY;
      const determinant = massXX * cofactorXX + massXY * cofactorXY + massXZ * cofactorXZ;
      if (!(Math.abs(determinant) > 1e-30))
        masses.fill(0, six, six + 6);
      else {
        masses[six] = cofactorXX / determinant;
        masses[six + 1] = cofactorXY / determinant;
        masses[six + 2] = cofactorXZ / determinant;
        masses[six + 3] = (massXX * massZZ - massXZ * massXZ) / determinant;
        masses[six + 4] = (massXY * massXZ - massXX * massYZ) / determinant;
        masses[six + 5] = (massXX * massYY - massXY * massXY) / determinant;
      }
      const three = 3 * joint;
      const impulseX = impulses[three];
      const impulseY = impulses[three + 1];
      const impulseZ = impulses[three + 2];
      if (impulseX === 0 && impulseY === 0 && impulseZ === 0)
        continue;
      if (moving[indexB]) {
        const at = 3 * indexB;
        const inverseMass = inverseMasses[indexB];
        velocities[at] = velocities[at] + impulseX * inverseMass;
        velocities[at + 1] = velocities[at + 1] + impulseY * inverseMass;
        velocities[at + 2] = velocities[at + 2] + impulseZ * inverseMass;
        const angularX = armBY * impulseZ - armBZ * impulseY;
        const angularY = armBZ * impulseX - armBX * impulseZ;
        const angularZ = armBX * impulseY - armBY * impulseX;
        const tensor = 6 * indexB;
        const xx = inverseInertias[tensor];
        const xy = inverseInertias[tensor + 1];
        const xz = inverseInertias[tensor + 2];
        const yy = inverseInertias[tensor + 3];
        const yz = inverseInertias[tensor + 4];
        const zz = inverseInertias[tensor + 5];
        spins[at] = spins[at] + (xx * angularX + xy * angularY + xz * angularZ);
        spins[at + 1] = spins[at + 1] + (xy * angularX + yy * angularY + yz * angularZ);
        spins[at + 2] = spins[at + 2] + (xz * angularX + yz * angularY + zz * angularZ);
      }
      if (indexA >= 0) {
        if (moving[indexA]) {
          const at = 3 * indexA;
          const inverseMass = inverseMasses[indexA];
          velocities[at] = velocities[at] + -impulseX * inverseMass;
          velocities[at + 1] = velocities[at + 1] + -impulseY * inverseMass;
          velocities[at + 2] = velocities[at + 2] + -impulseZ * inverseMass;
          const angularX = armAY * -impulseZ - armAZ * -impulseY;
          const angularY = armAZ * -impulseX - armAX * -impulseZ;
          const angularZ = armAX * -impulseY - armAY * -impulseX;
          const tensor = 6 * indexA;
          const xx = inverseInertias[tensor];
          const xy = inverseInertias[tensor + 1];
          const xz = inverseInertias[tensor + 2];
          const yy = inverseInertias[tensor + 3];
          const yz = inverseInertias[tensor + 4];
          const zz = inverseInertias[tensor + 5];
          spins[at] = spins[at] + (xx * angularX + xy * angularY + xz * angularZ);
          spins[at + 1] = spins[at + 1] + (xy * angularX + yy * angularY + yz * angularZ);
          spins[at + 2] = spins[at + 2] + (xz * angularX + yz * angularY + zz * angularZ);
        }
      }
    }
  }
  /**
   * One pass: with `softness`, the biased one, straight after the warm start, before anything
   * has moved, so with its measurements; without, the relaxing one, after the bodies have moved.
   */
  solve(bodies, softness) {
    const soft = softness ?? RIGID;
    const { centers, turns, velocities, spins, inverseMasses, inverseInertias, moving } = bodies;
    const { arms, points, startArms, worldAnchors, impulses, masses } = this;
    for (let joint = 0; joint < this.count; joint++) {
      const six = 6 * joint;
      const three = 3 * joint;
      const indexA = this.indexA[joint];
      const indexB = this.indexB[joint];
      let armAX = 0;
      let armAY = 0;
      let armAZ = 0;
      let armBX;
      let armBY;
      let armBZ;
      let pointAX;
      let pointAY;
      let pointAZ;
      let pointBX;
      let pointBY;
      let pointBZ;
      if (!softness) {
        if (indexA >= 0) {
          const turnA3 = 4 * indexA;
          const quaternionAX = turns[turnA3];
          const quaternionAY = turns[turnA3 + 1];
          const quaternionAZ = turns[turnA3 + 2];
          const quaternionAW = turns[turnA3 + 3];
          const startAX = startArms[six + 0];
          const startAY = startArms[six + 1];
          const startAZ = startArms[six + 2];
          const twiceAX = 2 * (quaternionAY * startAZ - quaternionAZ * startAY);
          const twiceAY = 2 * (quaternionAZ * startAX - quaternionAX * startAZ);
          const twiceAZ = 2 * (quaternionAX * startAY - quaternionAY * startAX);
          armAX = startAX + quaternionAW * twiceAX + quaternionAY * twiceAZ - quaternionAZ * twiceAY;
          armAY = startAY + quaternionAW * twiceAY + quaternionAZ * twiceAX - quaternionAX * twiceAZ;
          armAZ = startAZ + quaternionAW * twiceAZ + quaternionAX * twiceAY - quaternionAY * twiceAX;
          const centerA = 3 * indexA;
          pointAX = centers[centerA] + armAX;
          pointAY = centers[centerA + 1] + armAY;
          pointAZ = centers[centerA + 2] + armAZ;
        } else {
          const three2 = 3 * joint;
          pointAX = worldAnchors[three2];
          pointAY = worldAnchors[three2 + 1];
          pointAZ = worldAnchors[three2 + 2];
        }
        const turnB3 = 4 * indexB;
        const quaternionBX = turns[turnB3];
        const quaternionBY = turns[turnB3 + 1];
        const quaternionBZ = turns[turnB3 + 2];
        const quaternionBW = turns[turnB3 + 3];
        const startBX = startArms[six + 3];
        const startBY = startArms[six + 4];
        const startBZ = startArms[six + 5];
        const twiceBX = 2 * (quaternionBY * startBZ - quaternionBZ * startBY);
        const twiceBY = 2 * (quaternionBZ * startBX - quaternionBX * startBZ);
        const twiceBZ = 2 * (quaternionBX * startBY - quaternionBY * startBX);
        armBX = startBX + quaternionBW * twiceBX + quaternionBY * twiceBZ - quaternionBZ * twiceBY;
        armBY = startBY + quaternionBW * twiceBY + quaternionBZ * twiceBX - quaternionBX * twiceBZ;
        armBZ = startBZ + quaternionBW * twiceBZ + quaternionBX * twiceBY - quaternionBY * twiceBX;
        const centerB = 3 * indexB;
        pointBX = centers[centerB] + armBX;
        pointBY = centers[centerB + 1] + armBY;
        pointBZ = centers[centerB + 2] + armBZ;
        arms[six] = armAX;
        arms[six + 1] = armAY;
        arms[six + 2] = armAZ;
        arms[six + 3] = armBX;
        arms[six + 4] = armBY;
        arms[six + 5] = armBZ;
        points[six] = pointAX;
        points[six + 1] = pointAY;
        points[six + 2] = pointAZ;
        points[six + 3] = pointBX;
        points[six + 4] = pointBY;
        points[six + 5] = pointBZ;
      } else {
        armAX = arms[six];
        armAY = arms[six + 1];
        armAZ = arms[six + 2];
        armBX = arms[six + 3];
        armBY = arms[six + 4];
        armBZ = arms[six + 5];
        pointAX = points[six];
        pointAY = points[six + 1];
        pointAZ = points[six + 2];
        pointBX = points[six + 3];
        pointBY = points[six + 4];
        pointBZ = points[six + 5];
      }
      const atB = 3 * indexB;
      let speedX = velocities[atB] + spins[atB + 1] * armBZ - spins[atB + 2] * armBY;
      let speedY = velocities[atB + 1] + spins[atB + 2] * armBX - spins[atB] * armBZ;
      let speedZ = velocities[atB + 2] + spins[atB] * armBY - spins[atB + 1] * armBX;
      if (indexA >= 0) {
        const atA = 3 * indexA;
        speedX -= velocities[atA] + spins[atA + 1] * armAZ - spins[atA + 2] * armAY;
        speedY -= velocities[atA + 1] + spins[atA + 2] * armAX - spins[atA] * armAZ;
        speedZ -= velocities[atA + 2] + spins[atA] * armAY - spins[atA + 1] * armAX;
      }
      const pullX = speedX + soft.biasRate * (pointBX - pointAX);
      const pullY = speedY + soft.biasRate * (pointBY - pointAY);
      const pullZ = speedZ + soft.biasRate * (pointBZ - pointAZ);
      const impulseX = -soft.massScale * (masses[six] * pullX + masses[six + 1] * pullY + masses[six + 2] * pullZ) - soft.impulseScale * impulses[three];
      const impulseY = -soft.massScale * (masses[six + 1] * pullX + masses[six + 3] * pullY + masses[six + 4] * pullZ) - soft.impulseScale * impulses[three + 1];
      const impulseZ = -soft.massScale * (masses[six + 2] * pullX + masses[six + 4] * pullY + masses[six + 5] * pullZ) - soft.impulseScale * impulses[three + 2];
      impulses[three] = impulses[three] + impulseX;
      impulses[three + 1] = impulses[three + 1] + impulseY;
      impulses[three + 2] = impulses[three + 2] + impulseZ;
      if (moving[indexB]) {
        const at = 3 * indexB;
        const inverseMass = inverseMasses[indexB];
        velocities[at] = velocities[at] + impulseX * inverseMass;
        velocities[at + 1] = velocities[at + 1] + impulseY * inverseMass;
        velocities[at + 2] = velocities[at + 2] + impulseZ * inverseMass;
        const angularX = armBY * impulseZ - armBZ * impulseY;
        const angularY = armBZ * impulseX - armBX * impulseZ;
        const angularZ = armBX * impulseY - armBY * impulseX;
        const tensor = 6 * indexB;
        const xx = inverseInertias[tensor];
        const xy = inverseInertias[tensor + 1];
        const xz = inverseInertias[tensor + 2];
        const yy = inverseInertias[tensor + 3];
        const yz = inverseInertias[tensor + 4];
        const zz = inverseInertias[tensor + 5];
        spins[at] = spins[at] + (xx * angularX + xy * angularY + xz * angularZ);
        spins[at + 1] = spins[at + 1] + (xy * angularX + yy * angularY + yz * angularZ);
        spins[at + 2] = spins[at + 2] + (xz * angularX + yz * angularY + zz * angularZ);
      }
      if (indexA >= 0) {
        if (moving[indexA]) {
          const at = 3 * indexA;
          const inverseMass = inverseMasses[indexA];
          velocities[at] = velocities[at] + -impulseX * inverseMass;
          velocities[at + 1] = velocities[at + 1] + -impulseY * inverseMass;
          velocities[at + 2] = velocities[at + 2] + -impulseZ * inverseMass;
          const angularX = armAY * -impulseZ - armAZ * -impulseY;
          const angularY = armAZ * -impulseX - armAX * -impulseZ;
          const angularZ = armAX * -impulseY - armAY * -impulseX;
          const tensor = 6 * indexA;
          const xx = inverseInertias[tensor];
          const xy = inverseInertias[tensor + 1];
          const xz = inverseInertias[tensor + 2];
          const yy = inverseInertias[tensor + 3];
          const yz = inverseInertias[tensor + 4];
          const zz = inverseInertias[tensor + 5];
          spins[at] = spins[at] + (xx * angularX + xy * angularY + xz * angularZ);
          spins[at + 1] = spins[at + 1] + (xy * angularX + yy * angularY + yz * angularZ);
          spins[at + 2] = spins[at + 2] + (xz * angularX + yz * angularY + zz * angularZ);
        }
      }
    }
  }
  /** Joint `joint`'s impulse now, into `target`'s first three slots: what it holds its point with, kept for the next step and reported as its load. */
  impulseInto(joint, target) {
    const three = 3 * joint;
    target[0] = this.impulses[three];
    target[1] = this.impulses[three + 1];
    target[2] = this.impulses[three + 2];
  }
};

// pkg-core/package/dist/javascript/soft/SixDofTable.js
var LINEAR_SLOTS = 0;
var TWIST_SLOTS = 6;
var SWING_SLOTS = 8;
var DRIVE_SLOTS = 12;
var FRICTION_SLOTS = 18;
var LINEAR_FRICTION_SLOTS = 21;
var SLOT_COUNT = 24;
var FREE = 0;
var LOCKED = 1;
var LIMITED = 2;
var HOLDS_POINT = 1;
var LOCKS_TURN = 2;
var CONE = 4;
var TURNS_FREELY = 8;
var DRIVEN = 16;
var LAST_LINEAR = 0;
var LAST_ANGULAR = 3;
var ORIENTATION_IMPULSE = 6;
var LOAD_COUNT = 9;
var BASE_QUATERNION = 0;
var BASE_POSITION = 4;
var MOVING_QUATERNION = 7;
var FRAME_COUNT = 11;
var startArmA = new Vector336();
var startArmB = new Vector336();
var worldPoint2 = new Vector336();
var worldCenter = new Vector336();
var axis3 = new Float64Array(3);
var offset4 = new Float64Array(3);
var scratch = new Float64Array(3);
var otherScratch = new Float64Array(3);
var turnScratch = new Float64Array(3);
var pointInverseMass = new Float64Array(6);
var SixDofTable = class {
  count = 0;
  joints = [];
  /** The body each joint's base frame is on, or -1 for a joint to the world; the body whose frame moves against it (see `SixDofJoint.roles`). */
  indexA = new Int32Array(0);
  indexB = new Int32Array(0);
  layouts = new Uint8Array(0);
  /** Six per joint, linear then angular: FREE, LOCKED or LIMITED, and each limit's lower and upper. */
  motions = new Uint8Array(0);
  limits = new Float64Array(0);
  /** A cone's half widths about y and z. */
  cones = new Float64Array(0);
  /** The friction about the angular axes, then along the linear ones. */
  frictions = new Float64Array(0);
  frames = new Float64Array(0);
  /** The frames' origins as offsets from the centres of mass when the step began, in world space, A's then B's. */
  startArms = new Float64Array(0);
  impulses = new Float64Array(0);
  /** Each row's inverse mass along its axis, worked out once a substep when it warm starts. */
  masses = new Float64Array(0);
  /**
   * For a joint whose linear axes are all locked, the point is held as one block rather than three
   * rows: the inverse of its effective inverse mass K, a symmetric tensor (xx xy xz yy yz zz).
   */
  pointMasses = new Float64Array(0);
  loads = new Float64Array(0);
  /** Each joint's impulses from step to step, which its rows take up when the step begins. */
  keptImpulses = [];
  kept = /* @__PURE__ */ new Map();
  /** The ball joints that are nothing more, solved apart, and where their impulses are kept, in the same order. */
  balls = new BallJointTable();
  ballJoints = [];
  ballImpulses = [];
  /** The joint being worked on, as `measure` found it: its two bodies, its frames' turns, arms and origins, and the turn of B in A, split. */
  base = -1;
  moving = -1;
  orientationAX = 0;
  orientationAY = 0;
  orientationAZ = 0;
  orientationAW = 1;
  orientationBX = 0;
  orientationBY = 0;
  orientationBZ = 0;
  orientationBW = 1;
  relativeX = 0;
  relativeY = 0;
  relativeZ = 0;
  relativeW = 1;
  twist = 0;
  swingY = 0;
  swingZ = 0;
  armAX = 0;
  armAY = 0;
  armAZ = 0;
  armBX = 0;
  armBY = 0;
  armBZ = 0;
  pointAX = 0;
  pointAY = 0;
  pointAZ = 0;
  pointBX = 0;
  pointBY = 0;
  pointBZ = 0;
  prepare(joints) {
    this.count = 0;
    this.ballJoints.length = 0;
    this.ballImpulses.length = 0;
    this.balls.reset(joints.size);
    if (this.indexA.length < joints.size)
      this.grow(Math.max(joints.size, 2 * this.indexA.length, 16));
    for (const [joint, [solverA, solverB]] of joints) {
      let kept = this.kept.get(joint);
      if (!kept) {
        kept = new Float64Array(SLOT_COUNT);
        this.kept.set(joint, kept);
      }
      const base = solverB ? solverA : void 0;
      const moving = solverB ?? solverA;
      const roles = joint.roles;
      const indexA = base ? base.tableRow : -1;
      const indexB = moving.tableRow;
      if (base)
        startArm(base, roles.base, startArmA);
      else
        startArmA.set(0, 0, 0);
      startArm(moving, roles.moving, startArmB);
      if (isPlainBall(joint)) {
        this.balls.add(indexA, indexB, startArmA, startArmB, roles.base.position, kept);
        this.ballJoints.push(joint);
        this.ballImpulses.push(kept);
        continue;
      }
      const row = this.count++;
      this.joints[row] = joint;
      this.keptImpulses[row] = kept;
      this.indexA[row] = indexA;
      this.indexB[row] = indexB;
      this.readSettings(row, joint);
      const frame = FRAME_COUNT * row;
      writeQuaternion(this.frames, frame + BASE_QUATERNION, roles.base);
      this.frames[frame + BASE_POSITION] = roles.base.position.x;
      this.frames[frame + BASE_POSITION + 1] = roles.base.position.y;
      this.frames[frame + BASE_POSITION + 2] = roles.base.position.z;
      writeQuaternion(this.frames, frame + MOVING_QUATERNION, roles.moving);
      const six = 6 * row;
      this.startArms[six] = startArmA.x;
      this.startArms[six + 1] = startArmA.y;
      this.startArms[six + 2] = startArmA.z;
      this.startArms[six + 3] = startArmB.x;
      this.startArms[six + 4] = startArmB.y;
      this.startArms[six + 5] = startArmB.z;
      const slots = SLOT_COUNT * row;
      for (let slot = 0; slot < SLOT_COUNT; slot++)
        this.impulses[slots + slot] = kept[slot];
      clear(this.masses, slots, SLOT_COUNT);
      clear(this.loads, LOAD_COUNT * row, LOAD_COUNT);
    }
    this.joints.length = this.count;
    this.keptImpulses.length = this.count;
  }
  /** Works out every row's inverse mass for the substep, and applies the impulses the rows ended the last one with. */
  warmStart(bodies) {
    this.balls.warmStart(bodies);
    const impulses = this.impulses;
    for (let row = 0; row < this.count; row++) {
      this.measure(bodies, row);
      const slots = SLOT_COUNT * row;
      clear(this.masses, slots, SLOT_COUNT);
      const layout = this.layouts[row];
      if (layout & HOLDS_POINT) {
        this.preparePoint(bodies, row);
        if (impulses[slots] !== 0 || impulses[slots + 1] !== 0 || impulses[slots + 2] !== 0)
          this.applyPoint(bodies, impulses[slots], impulses[slots + 1], impulses[slots + 2]);
      }
      this.warmRows(bodies, row, layout);
      this.warmFriction(bodies, row, layout);
      if (this.frictions[2 * row] > 0 && layout & TURNS_FREELY) {
        this.turnByVector(bodies, impulses[slots + FRICTION_SLOTS], impulses[slots + FRICTION_SLOTS + 1], impulses[slots + FRICTION_SLOTS + 2]);
      }
    }
  }
  /** One pass over every joint's rows; with `softness`, the biased pass, which also runs the drives. */
  solve(bodies, substep, softness) {
    this.balls.solve(bodies, softness);
    for (let row = 0; row < this.count; row++) {
      clear(this.loads, LOAD_COUNT * row + LAST_LINEAR, 6);
      this.measure(bodies, row);
      const layout = this.layouts[row];
      this.solveConstraints(bodies, row, layout, substep, softness);
      if (softness) {
        if (layout & DRIVEN)
          this.solveDrives(bodies, row, layout, substep);
      } else
        this.countDriveLoads(row);
      this.solveFriction(bodies, row, layout, substep);
    }
  }
  /** Writes each joint's loads over the last substep, and keeps its impulses for the next step. */
  finish(substep) {
    const { loads, impulses } = this;
    for (let row = 0; row < this.count; row++) {
      const joint = this.joints[row];
      const at = LOAD_COUNT * row;
      joint.force.set(loads[at + LAST_LINEAR], loads[at + LAST_LINEAR + 1], loads[at + LAST_LINEAR + 2]).divideScalar(substep);
      joint.torque.set(loads[at + LAST_ANGULAR], loads[at + LAST_ANGULAR + 1], loads[at + LAST_ANGULAR + 2]).divideScalar(substep);
      const kept = this.keptImpulses[row];
      const slots = SLOT_COUNT * row;
      for (let slot = 0; slot < SLOT_COUNT; slot++)
        kept[slot] = impulses[slots + slot];
    }
    this.ballJoints.forEach((joint, ball) => {
      const kept = this.ballImpulses[ball];
      this.balls.impulseInto(ball, kept);
      joint.force.set(kept[0], kept[1], kept[2]).divideScalar(substep);
      joint.torque.set(0, 0, 0);
    });
  }
  forget(joint) {
    this.kept.delete(joint);
  }
  /** Reads what the joint lets each axis do, and the rest of its settings, into row `row`'s numbers. */
  readSettings(row, joint) {
    const { linear, angular, linearDrives, angularDrives } = joint;
    for (let index = 0; index < 6; index++) {
      const motion = index < 3 ? linear[index] : angular[index - 3];
      const at = 6 * row + index;
      if (motion === "free")
        this.motions[at] = FREE;
      else if (motion === "locked")
        this.motions[at] = LOCKED;
      else {
        this.motions[at] = LIMITED;
        this.limits[2 * at] = motion.lower;
        this.limits[2 * at + 1] = motion.upper;
      }
    }
    const cone = swingCone(angular[1], angular[2]);
    if (cone) {
      this.cones[2 * row] = cone.aboutY;
      this.cones[2 * row + 1] = cone.aboutZ;
    }
    const driven = joint.orientationDrive || linearDrives.some(Boolean) || angularDrives.some(Boolean);
    this.layouts[row] = (allLocked(linear) ? HOLDS_POINT : 0) | (allLocked(angular) ? LOCKS_TURN : 0) | (cone ? CONE : 0) | (turnsFreely(angular) ? TURNS_FREELY : 0) | (driven ? DRIVEN : 0);
    this.frictions[2 * row] = joint.friction;
    this.frictions[2 * row + 1] = joint.linearFriction;
  }
  solveConstraints(bodies, row, layout, substep, softness) {
    if (layout & HOLDS_POINT)
      this.solvePoint(bodies, row, softness);
    else {
      this.offsetInFrameA();
      for (let index = 0; index < 3; index++) {
        this.axisOfA(index);
        this.solveAxis(bodies, row, LINEAR_SLOTS + 2 * index, true, axis3[0], axis3[1], axis3[2], offset4[index], index, substep, softness);
      }
    }
    if (layout & LOCKS_TURN) {
      const sign = this.relativeW < 0 ? -1 : 1;
      for (let index = 0; index < 3; index++) {
        this.axisOfA(index);
        const value = 2 * sign * (index === 0 ? this.relativeX : index === 1 ? this.relativeY : this.relativeZ);
        this.solveRow(bodies, row, TWIST_SLOTS + 2 * index, false, axis3[0], axis3[1], axis3[2], value, false, substep, softness);
      }
      return;
    }
    this.axisOfB();
    this.solveAxis(bodies, row, TWIST_SLOTS, false, axis3[0], axis3[1], axis3[2], this.twist, 3, substep, softness);
    if (layout & CONE) {
      const lean = Math.sqrt(this.swingY * this.swingY + this.swingZ * this.swingZ);
      if (lean < 1e-9)
        return;
      this.leanAxis(lean);
      const limit = coneLimitToward(this.cones[2 * row], this.cones[2 * row + 1], this.swingY, this.swingZ, lean);
      this.solveRow(bodies, row, SWING_SLOTS, false, axis3[0], axis3[1], axis3[2], limit - lean, true, substep, softness);
      return;
    }
    for (let index = 1; index < 3; index++) {
      this.axisOfA(index);
      this.solveAxis(bodies, row, SWING_SLOTS + 2 * (index - 1), false, axis3[0], axis3[1], axis3[2], index === 1 ? this.swingY : this.swingZ, 3 + index, substep, softness);
    }
  }
  /** The rows for axis `axisIndex` (0 to 5, linear then angular): one held at zero if it is locked, one for each limit if it has limits, none if it is free. */
  solveAxis(bodies, row, slot, linear, axisX, axisY, axisZ, value, axisIndex, substep, softness) {
    const at = 6 * row + axisIndex;
    const motion = this.motions[at];
    if (motion === FREE)
      return;
    if (motion === LOCKED) {
      this.solveRow(bodies, row, slot, linear, axisX, axisY, axisZ, value, false, substep, softness);
      return;
    }
    this.solveRow(bodies, row, slot, linear, axisX, axisY, axisZ, value - this.limits[2 * at], true, substep, softness);
    this.solveRow(bodies, row, slot + 1, linear, -axisX, -axisY, -axisZ, this.limits[2 * at + 1] - value, true, substep, softness);
  }
  /**
   * One row: drives `value` to zero along the axis (frame B's motion relative to frame A), or,
   * if `oneSided`, keeps it from going below zero, pushing only once it would.
   */
  solveRow(bodies, row, slot, linear, axisX, axisY, axisZ, value, oneSided, substep, softness) {
    const at = SLOT_COUNT * row + slot;
    let inverseMass = this.masses[at];
    if (inverseMass === 0)
      inverseMass = this.masses[at] = this.inverseMassAlong(bodies, linear, axisX, axisY, axisZ);
    if (inverseMass === 0)
      return;
    const speed = this.speedAlong(bodies, linear, axisX, axisY, axisZ);
    let biasRate = 1 / substep;
    let massScale = 1;
    let impulseScale = 0;
    if (!(oneSided && value > 0)) {
      const soft = softness ?? RIGID;
      biasRate = soft.biasRate;
      massScale = soft.massScale;
      impulseScale = soft.impulseScale;
    }
    const accumulated = this.impulses[at];
    const change = -massScale * (speed + biasRate * value) / inverseMass - impulseScale * accumulated;
    let impulse4 = accumulated + change;
    if (oneSided)
      impulse4 = Math.max(impulse4, 0);
    this.impulses[at] = impulse4;
    const applied = impulse4 - accumulated;
    if (applied !== 0)
      this.apply(bodies, linear, axisX, axisY, axisZ, applied);
    this.addLoad(row, linear ? LAST_LINEAR : LAST_ANGULAR, axisX, axisY, axisZ, impulse4);
  }
  solveDrives(bodies, row, layout, substep) {
    const { linearDrives, angularDrives } = this.joints[row];
    this.offsetInFrameA();
    for (let index = 0; index < 6; index++) {
      const isLinear = index < 3;
      const axisIndex = index % 3;
      const drive = isLinear ? linearDrives[axisIndex] : angularDrives[axisIndex];
      if (!drive || this.motions[6 * row + index] === LOCKED)
        continue;
      if (!isLinear && axisIndex === 0)
        this.axisOfB();
      else
        this.axisOfA(axisIndex);
      const axisX = axis3[0];
      const axisY = axis3[1];
      const axisZ = axis3[2];
      const position = isLinear ? offset4[axisIndex] : axisIndex === 0 ? this.twist : axisIndex === 1 ? this.swingY : this.swingZ;
      const inverseMass = this.inverseMassAlong(bodies, isLinear, axisX, axisY, axisZ);
      const gainInverseMass = isLinear ? inverseMass : this.gainInverseMass(bodies, layout, axisX, axisY, axisZ);
      const limit = driveLimit(drive, substep);
      const impulse4 = Math.min(Math.max(driveImpulse(drive, position, this.speedAlong(bodies, isLinear, axisX, axisY, axisZ), inverseMass, substep, gainInverseMass), -limit), limit);
      this.impulses[SLOT_COUNT * row + DRIVE_SLOTS + index] = impulse4;
      if (impulse4 === 0)
        continue;
      this.apply(bodies, isLinear, axisX, axisY, axisZ, impulse4);
      this.addLoad(row, isLinear ? LAST_LINEAR : LAST_ANGULAR, axisX, axisY, axisZ, impulse4);
    }
    this.solveOrientationDrive(bodies, row, layout, substep);
  }
  /**
   * The orientation drive, as two rows: a spring and damper about the axis of the turn to the
   * target, then its damping against whatever spin is left across that axis, so that it damps
   * the same every way and still damps once the target is reached.
   */
  solveOrientationDrive(bodies, row, layout, substep) {
    clear(this.loads, LOAD_COUNT * row + ORIENTATION_IMPULSE, 3);
    const drive = this.joints[row].orientationDrive;
    if (!drive)
      return;
    const limit = (drive.maxTorque ?? Infinity) * substep;
    let turning = false;
    let axisX = 0;
    let axisY = 0;
    let axisZ = 0;
    if (hasSpring(drive)) {
      const target = drive.target;
      turnToTargetInto(this.orientationAX, this.orientationAY, this.orientationAZ, this.orientationAW, target.x, target.y, target.z, target.w, this.orientationBX, this.orientationBY, this.orientationBZ, this.orientationBW, scratch);
      const rotationX = scratch[0];
      const rotationY = scratch[1];
      const rotationZ = scratch[2];
      const angle = Math.sqrt(rotationX * rotationX + rotationY * rotationY + rotationZ * rotationZ);
      turning = angle > 1e-12;
      if (turning) {
        const inverseAngle = 1 / angle;
        axisX = rotationX * inverseAngle;
        axisY = rotationY * inverseAngle;
        axisZ = rotationZ * inverseAngle;
        const inverseMass2 = this.inverseMassAlong(bodies, false, axisX, axisY, axisZ);
        const speed = this.speedAlong(bodies, false, axisX, axisY, axisZ);
        const spring = { stiffness: drive.stiffness, damping: drive.damping, frequency: drive.frequency, dampingRatio: drive.dampingRatio, targetPosition: angle };
        const impulse4 = driveImpulse(spring, 0, speed, inverseMass2, substep, this.gainInverseMass(bodies, layout, axisX, axisY, axisZ));
        this.turnOrientation(bodies, row, axisX, axisY, axisZ, Math.min(Math.max(impulse4, -limit), limit));
      }
    }
    const spins = bodies.spins;
    const moving = 3 * this.moving;
    let spinX = spins[moving];
    let spinY = spins[moving + 1];
    let spinZ = spins[moving + 2];
    if (this.base >= 0) {
      const base = 3 * this.base;
      spinX = spinX - spins[base];
      spinY = spinY - spins[base + 1];
      spinZ = spinZ - spins[base + 2];
    }
    if (turning) {
      const across3 = -(spinX * axisX + spinY * axisY + spinZ * axisZ);
      spinX = spinX + axisX * across3;
      spinY = spinY + axisY * across3;
      spinZ = spinZ + axisZ * across3;
    }
    const spin = Math.sqrt(spinX * spinX + spinY * spinY + spinZ * spinZ);
    if (spin < 1e-9)
      return;
    const inverseSpin = 1 / spin;
    axisX = spinX * inverseSpin;
    axisY = spinY * inverseSpin;
    axisZ = spinZ * inverseSpin;
    const inverseMass = this.inverseMassAlong(bodies, false, axisX, axisY, axisZ);
    const damping = hasSpring(drive) ? driveGains(drive, this.gainInverseMass(bodies, layout, axisX, axisY, axisZ)).damping : drive.damping ?? Infinity;
    this.turnOrientation(bodies, row, axisX, axisY, axisZ, Math.min(Math.max(driveImpulse({ damping }, 0, spin, inverseMass, substep), -limit), limit));
  }
  /**
   * How hard the joint is to turn about the axis, for drives set by frequency: about the point
   * it holds, if it holds one, or else about the bodies' centres of mass.
   */
  gainInverseMass(bodies, layout, axisX, axisY, axisZ) {
    if (!(layout & HOLDS_POINT))
      return this.inverseMassAlong(bodies, false, axisX, axisY, axisZ);
    const pinnedB = bodies.pinnedInverseInertiaAbout(this.moving, this.armBX, this.armBY, this.armBZ, axisX, axisY, axisZ);
    return pinnedB + (this.base >= 0 ? bodies.pinnedInverseInertiaAbout(this.base, this.armAX, this.armAY, this.armAZ, axisX, axisY, axisZ) : 0);
  }
  turnOrientation(bodies, row, axisX, axisY, axisZ, impulse4) {
    if (impulse4 === 0)
      return;
    this.apply(bodies, false, axisX, axisY, axisZ, impulse4);
    this.addLoad(row, ORIENTATION_IMPULSE, axisX, axisY, axisZ, impulse4);
    this.addLoad(row, LAST_ANGULAR, axisX, axisY, axisZ, impulse4);
  }
  /**
   * Friction: on each axis the joint doesn't lock, an impulse against the motion along it, kept
   * through the substep's passes and held within the friction force (or torque) times the substep.
   * A joint that locks no angular axis resists its whole spin at once instead, within a circle.
   */
  solveFriction(bodies, row, layout, substep) {
    const friction = this.frictions[2 * row];
    const linearFriction = this.frictions[2 * row + 1];
    if (friction <= 0 && linearFriction <= 0)
      return;
    if (friction > 0 && layout & TURNS_FREELY)
      this.solveBallFriction(bodies, row, friction * substep);
    const perAxis = !(layout & TURNS_FREELY);
    for (let index = 0; index < 3; index++) {
      if (perAxis && friction > 0 && this.motions[6 * row + 3 + index] !== LOCKED) {
        if (index === 0)
          this.axisOfB();
        else
          this.axisOfA(index);
        this.solveFrictionRow(bodies, row, FRICTION_SLOTS + index, false, axis3[0], axis3[1], axis3[2], friction * substep);
      }
      if (linearFriction > 0 && this.motions[6 * row + index] !== LOCKED) {
        this.axisOfA(index);
        this.solveFrictionRow(bodies, row, LINEAR_FRICTION_SLOTS + index, true, axis3[0], axis3[1], axis3[2], linearFriction * substep);
      }
    }
  }
  solveFrictionRow(bodies, row, slot, linear, axisX, axisY, axisZ, limit) {
    const at = SLOT_COUNT * row + slot;
    let inverseMass = this.masses[at];
    if (inverseMass === 0)
      inverseMass = this.masses[at] = this.inverseMassAlong(bodies, linear, axisX, axisY, axisZ);
    if (inverseMass === 0)
      return;
    const accumulated = this.impulses[at];
    const impulse4 = Math.min(Math.max(accumulated - this.speedAlong(bodies, linear, axisX, axisY, axisZ) / inverseMass, -limit), limit);
    this.impulses[at] = impulse4;
    if (impulse4 !== accumulated)
      this.apply(bodies, linear, axisX, axisY, axisZ, impulse4 - accumulated);
    this.addLoad(row, linear ? LAST_LINEAR : LAST_ANGULAR, axisX, axisY, axisZ, impulse4);
  }
  /**
   * A ball joint's friction: the angular impulse stopping its relative spin, kept as a vector in
   * the friction slots through the substep, and no longer than `limit`.
   */
  solveBallFriction(bodies, row, limit) {
    const spins = bodies.spins;
    const moving = 3 * this.moving;
    let spinX = spins[moving];
    let spinY = spins[moving + 1];
    let spinZ = spins[moving + 2];
    if (this.base >= 0) {
      const base = 3 * this.base;
      spinX = spinX - spins[base];
      spinY = spinY - spins[base + 1];
      spinZ = spinZ - spins[base + 2];
    }
    const spin = Math.sqrt(spinX * spinX + spinY * spinY + spinZ * spinZ);
    const impulses = this.impulses;
    const slots = SLOT_COUNT * row + FRICTION_SLOTS;
    let accumulatedX = impulses[slots];
    let accumulatedY = impulses[slots + 1];
    let accumulatedZ = impulses[slots + 2];
    if (spin > 1e-12) {
      const inverseSpin = 1 / spin;
      const axisX = spinX * inverseSpin;
      const axisY = spinY * inverseSpin;
      const axisZ = spinZ * inverseSpin;
      const inverseMass = this.inverseMassAlong(bodies, false, axisX, axisY, axisZ);
      if (inverseMass > 0) {
        const stopping2 = -spin / inverseMass;
        let heldX = accumulatedX + axisX * stopping2;
        let heldY = accumulatedY + axisY * stopping2;
        let heldZ = accumulatedZ + axisZ * stopping2;
        const length = Math.sqrt(heldX * heldX + heldY * heldY + heldZ * heldZ);
        if (length > limit) {
          const inverseLength = 1 / (length || 1);
          heldX = heldX * inverseLength * limit;
          heldY = heldY * inverseLength * limit;
          heldZ = heldZ * inverseLength * limit;
        }
        this.turnByVector(bodies, heldX - accumulatedX, heldY - accumulatedY, heldZ - accumulatedZ);
        impulses[slots] = heldX;
        impulses[slots + 1] = heldY;
        impulses[slots + 2] = heldZ;
        accumulatedX = heldX;
        accumulatedY = heldY;
        accumulatedZ = heldZ;
      }
    }
    const loads = LOAD_COUNT * row + LAST_ANGULAR;
    this.loads[loads] = this.loads[loads] + accumulatedX;
    this.loads[loads + 1] = this.loads[loads + 1] + accumulatedY;
    this.loads[loads + 2] = this.loads[loads + 2] + accumulatedZ;
  }
  /** Turns the moving body by the angular impulse (world space), and the base the other way. */
  turnByVector(bodies, impulseX, impulseY, impulseZ) {
    const size = Math.sqrt(impulseX * impulseX + impulseY * impulseY + impulseZ * impulseZ);
    if (!(size > 0))
      return;
    const inverseSize = 1 / size;
    this.apply(bodies, false, impulseX * inverseSize, impulseY * inverseSize, impulseZ * inverseSize, size);
  }
  /** Works out the inverse of the point's effective inverse mass for the substep. */
  preparePoint(bodies, row) {
    clear(pointInverseMass, 0, 6);
    bodies.addPointInverseMass(this.moving, this.armBX, this.armBY, this.armBZ, pointInverseMass);
    if (this.base >= 0)
      bodies.addPointInverseMass(this.base, this.armAX, this.armAY, this.armAZ, pointInverseMass);
    invertSymmetric(pointInverseMass, this.pointMasses, 6 * row);
  }
  /**
   * The point as one block: the impulse vector that, with the soft spring's pull back toward
   * where the frames' origins meet, stops them moving apart, kept in the first three slots.
   */
  solvePoint(bodies, row, softness) {
    const soft = softness ?? RIGID;
    bodies.pointVelocity(this.moving, this.armBX, this.armBY, this.armBZ, scratch);
    let speedX = scratch[0];
    let speedY = scratch[1];
    let speedZ = scratch[2];
    if (this.base >= 0) {
      bodies.pointVelocity(this.base, this.armAX, this.armAY, this.armAZ, otherScratch);
      speedX -= otherScratch[0];
      speedY -= otherScratch[1];
      speedZ -= otherScratch[2];
    }
    const pullX = speedX + soft.biasRate * (this.pointBX - this.pointAX);
    const pullY = speedY + soft.biasRate * (this.pointBY - this.pointAY);
    const pullZ = speedZ + soft.biasRate * (this.pointBZ - this.pointAZ);
    const mass = this.pointMasses;
    const tensor = 6 * row;
    const impulses = this.impulses;
    const slots = SLOT_COUNT * row;
    const changeX = -soft.massScale * (mass[tensor] * pullX + mass[tensor + 1] * pullY + mass[tensor + 2] * pullZ) - soft.impulseScale * impulses[slots];
    const changeY = -soft.massScale * (mass[tensor + 1] * pullX + mass[tensor + 3] * pullY + mass[tensor + 4] * pullZ) - soft.impulseScale * impulses[slots + 1];
    const changeZ = -soft.massScale * (mass[tensor + 2] * pullX + mass[tensor + 4] * pullY + mass[tensor + 5] * pullZ) - soft.impulseScale * impulses[slots + 2];
    impulses[slots] = impulses[slots] + changeX;
    impulses[slots + 1] = impulses[slots + 1] + changeY;
    impulses[slots + 2] = impulses[slots + 2] + changeZ;
    this.applyPoint(bodies, changeX, changeY, changeZ);
    const loads = LOAD_COUNT * row + LAST_LINEAR;
    this.loads[loads] = this.loads[loads] + impulses[slots];
    this.loads[loads + 1] = this.loads[loads + 1] + impulses[slots + 1];
    this.loads[loads + 2] = this.loads[loads + 2] + impulses[slots + 2];
  }
  /** Pushes the moving frame's origin by the impulse, and the base's by the opposite. */
  applyPoint(bodies, impulseX, impulseY, impulseZ) {
    bodies.applyImpulse(this.moving, impulseX, impulseY, impulseZ, this.armBX, this.armBY, this.armBZ);
    if (this.base >= 0)
      bodies.applyImpulse(this.base, -impulseX, -impulseY, -impulseZ, this.armAX, this.armAY, this.armAZ);
  }
  /** Adds the impulses the drives gave on this substep to the loads the joint reports. */
  countDriveLoads(row) {
    const slots = SLOT_COUNT * row + DRIVE_SLOTS;
    for (let index = 0; index < 6; index++) {
      const impulse4 = this.impulses[slots + index];
      if (impulse4 === 0)
        continue;
      if (index === 3)
        this.axisOfB();
      else
        this.axisOfA(index % 3);
      this.addLoad(row, index < 3 ? LAST_LINEAR : LAST_ANGULAR, axis3[0], axis3[1], axis3[2], impulse4);
    }
    const loads = LOAD_COUNT * row;
    for (let component = 0; component < 3; component++) {
      this.loads[loads + LAST_ANGULAR + component] = this.loads[loads + LAST_ANGULAR + component] + this.loads[loads + ORIENTATION_IMPULSE + component];
    }
  }
  /** Works out each row's mass for the substep and applies its impulse, in the order the rows are solved in. */
  warmRows(bodies, row, layout) {
    const motions = 6 * row;
    for (let index = 0; index < 3; index++) {
      const motion = this.motions[motions + index];
      if (motion === FREE || layout & HOLDS_POINT)
        continue;
      this.axisOfA(index);
      this.warmRow(bodies, row, LINEAR_SLOTS + 2 * index, true, axis3[0], axis3[1], axis3[2]);
      if (motion !== LOCKED)
        this.warmRow(bodies, row, LINEAR_SLOTS + 2 * index + 1, true, -axis3[0], -axis3[1], -axis3[2]);
    }
    if (layout & LOCKS_TURN) {
      for (let index = 0; index < 3; index++) {
        this.axisOfA(index);
        this.warmRow(bodies, row, TWIST_SLOTS + 2 * index, false, axis3[0], axis3[1], axis3[2]);
      }
      return;
    }
    const twist = this.motions[motions + 3];
    if (twist !== FREE) {
      this.axisOfB();
      this.warmRow(bodies, row, TWIST_SLOTS, false, axis3[0], axis3[1], axis3[2]);
      if (twist !== LOCKED)
        this.warmRow(bodies, row, TWIST_SLOTS + 1, false, -axis3[0], -axis3[1], -axis3[2]);
    }
    if (layout & CONE) {
      const lean = Math.sqrt(this.swingY * this.swingY + this.swingZ * this.swingZ);
      if (lean >= 1e-9) {
        this.leanAxis(lean);
        this.warmRow(bodies, row, SWING_SLOTS, false, axis3[0], axis3[1], axis3[2]);
      }
      return;
    }
    for (let index = 1; index < 3; index++) {
      const motion = this.motions[motions + 3 + index];
      if (motion === FREE)
        continue;
      this.axisOfA(index);
      this.warmRow(bodies, row, SWING_SLOTS + 2 * (index - 1), false, axis3[0], axis3[1], axis3[2]);
      if (motion !== LOCKED)
        this.warmRow(bodies, row, SWING_SLOTS + 2 * (index - 1) + 1, false, -axis3[0], -axis3[1], -axis3[2]);
    }
  }
  /** The same for each friction row the joint has. */
  warmFriction(bodies, row, layout) {
    const friction = this.frictions[2 * row];
    const linearFriction = this.frictions[2 * row + 1];
    const perAxis = !(layout & TURNS_FREELY);
    for (let index = 0; index < 3; index++) {
      if (perAxis && friction > 0 && this.motions[6 * row + 3 + index] !== LOCKED) {
        if (index === 0)
          this.axisOfB();
        else
          this.axisOfA(index);
        this.warmRow(bodies, row, FRICTION_SLOTS + index, false, axis3[0], axis3[1], axis3[2]);
      }
      if (linearFriction > 0 && this.motions[6 * row + index] !== LOCKED) {
        this.axisOfA(index);
        this.warmRow(bodies, row, LINEAR_FRICTION_SLOTS + index, true, axis3[0], axis3[1], axis3[2]);
      }
    }
  }
  warmRow(bodies, row, slot, linear, axisX, axisY, axisZ) {
    const at = SLOT_COUNT * row + slot;
    this.masses[at] = this.inverseMassAlong(bodies, linear, axisX, axisY, axisZ);
    const impulse4 = this.impulses[at];
    if (impulse4 !== 0)
      this.apply(bodies, linear, axisX, axisY, axisZ, impulse4);
  }
  /** The frames as the bodies are now, base as A and moving as B, with the moving frame's turn in the base's. */
  measure(bodies, row) {
    const { orientations, centers } = bodies;
    const frames = this.frames;
    const frame = FRAME_COUNT * row;
    const six = 6 * row;
    const base = this.base = this.indexA[row];
    const moving = this.moving = this.indexB[row];
    const baseX = frames[frame + BASE_QUATERNION];
    const baseY = frames[frame + BASE_QUATERNION + 1];
    const baseZ = frames[frame + BASE_QUATERNION + 2];
    const baseW = frames[frame + BASE_QUATERNION + 3];
    if (base >= 0) {
      const at2 = 4 * base;
      const bodyX2 = orientations[at2];
      const bodyY2 = orientations[at2 + 1];
      const bodyZ2 = orientations[at2 + 2];
      const bodyW2 = orientations[at2 + 3];
      this.orientationAX = bodyX2 * baseW + bodyW2 * baseX + bodyY2 * baseZ - bodyZ2 * baseY;
      this.orientationAY = bodyY2 * baseW + bodyW2 * baseY + bodyZ2 * baseX - bodyX2 * baseZ;
      this.orientationAZ = bodyZ2 * baseW + bodyW2 * baseZ + bodyX2 * baseY - bodyY2 * baseX;
      this.orientationAW = bodyW2 * baseW - bodyX2 * baseX - bodyY2 * baseY - bodyZ2 * baseZ;
      bodies.turnedSinceStart(base, this.startArms[six], this.startArms[six + 1], this.startArms[six + 2], scratch);
      this.armAX = scratch[0];
      this.armAY = scratch[1];
      this.armAZ = scratch[2];
      this.pointAX = centers[3 * base] + this.armAX;
      this.pointAY = centers[3 * base + 1] + this.armAY;
      this.pointAZ = centers[3 * base + 2] + this.armAZ;
    } else {
      this.orientationAX = baseX;
      this.orientationAY = baseY;
      this.orientationAZ = baseZ;
      this.orientationAW = baseW;
      this.pointAX = frames[frame + BASE_POSITION];
      this.pointAY = frames[frame + BASE_POSITION + 1];
      this.pointAZ = frames[frame + BASE_POSITION + 2];
    }
    const movingX = frames[frame + MOVING_QUATERNION];
    const movingY = frames[frame + MOVING_QUATERNION + 1];
    const movingZ = frames[frame + MOVING_QUATERNION + 2];
    const movingW = frames[frame + MOVING_QUATERNION + 3];
    const at = 4 * moving;
    const bodyX = orientations[at];
    const bodyY = orientations[at + 1];
    const bodyZ = orientations[at + 2];
    const bodyW = orientations[at + 3];
    const orientationBX = this.orientationBX = bodyX * movingW + bodyW * movingX + bodyY * movingZ - bodyZ * movingY;
    const orientationBY = this.orientationBY = bodyY * movingW + bodyW * movingY + bodyZ * movingX - bodyX * movingZ;
    const orientationBZ = this.orientationBZ = bodyZ * movingW + bodyW * movingZ + bodyX * movingY - bodyY * movingX;
    const orientationBW = this.orientationBW = bodyW * movingW - bodyX * movingX - bodyY * movingY - bodyZ * movingZ;
    bodies.turnedSinceStart(moving, this.startArms[six + 3], this.startArms[six + 4], this.startArms[six + 5], scratch);
    this.armBX = scratch[0];
    this.armBY = scratch[1];
    this.armBZ = scratch[2];
    this.pointBX = centers[3 * moving] + this.armBX;
    this.pointBY = centers[3 * moving + 1] + this.armBY;
    this.pointBZ = centers[3 * moving + 2] + this.armBZ;
    const inverseX = -this.orientationAX;
    const inverseY = -this.orientationAY;
    const inverseZ = -this.orientationAZ;
    const inverseW = this.orientationAW;
    const relativeX = this.relativeX = inverseX * orientationBW + inverseW * orientationBX + inverseY * orientationBZ - inverseZ * orientationBY;
    const relativeY = this.relativeY = inverseY * orientationBW + inverseW * orientationBY + inverseZ * orientationBX - inverseX * orientationBZ;
    const relativeZ = this.relativeZ = inverseZ * orientationBW + inverseW * orientationBZ + inverseX * orientationBY - inverseY * orientationBX;
    const relativeW = this.relativeW = inverseW * orientationBW - inverseX * orientationBX - inverseY * orientationBY - inverseZ * orientationBZ;
    splitTurn(relativeX, relativeY, relativeZ, relativeW, turnScratch);
    this.twist = turnScratch[0];
    this.swingY = turnScratch[1];
    this.swingZ = turnScratch[2];
  }
  /** Frame A's axis `index` (0, 1 or 2) as it is turned now, into `axis`. */
  axisOfA(index) {
    rotate(this.orientationAX, this.orientationAY, this.orientationAZ, this.orientationAW, index === 0 ? 1 : 0, index === 1 ? 1 : 0, index === 2 ? 1 : 0, axis3);
  }
  /** Frame B's x axis, its twist axis, as it is turned now, into `axis`. */
  axisOfB() {
    rotate(this.orientationBX, this.orientationBY, this.orientationBZ, this.orientationBW, 1, 0, 0, axis3);
  }
  /** The way a cone's axis leans, `lean` being the swing's length, in frame A turned into the world, and against it: into `axis`. */
  leanAxis(lean) {
    rotate(this.orientationAX, this.orientationAY, this.orientationAZ, this.orientationAW, 0, this.swingY / lean, this.swingZ / lean, axis3);
    axis3[0] = -axis3[0];
    axis3[1] = -axis3[1];
    axis3[2] = -axis3[2];
  }
  /** Where frame B's origin is from frame A's, in frame A's axes, into `offset`. */
  offsetInFrameA() {
    rotate(-this.orientationAX, -this.orientationAY, -this.orientationAZ, this.orientationAW, this.pointBX - this.pointAX, this.pointBY - this.pointAY, this.pointBZ - this.pointAZ, offset4);
  }
  /** How fast frame B moves relative to frame A along a linear axis, or turns about an angular one. */
  speedAlong(bodies, linear, axisX, axisY, axisZ) {
    if (!linear) {
      const spins = bodies.spins;
      const moving = 3 * this.moving;
      const spinB = spins[moving] * axisX + spins[moving + 1] * axisY + spins[moving + 2] * axisZ;
      if (this.base < 0)
        return spinB - 0;
      const base = 3 * this.base;
      return spinB - (spins[base] * axisX + spins[base + 1] * axisY + spins[base + 2] * axisZ);
    }
    bodies.pointVelocity(this.moving, this.armBX, this.armBY, this.armBZ, scratch);
    let speed = scratch[0] * axisX + scratch[1] * axisY + scratch[2] * axisZ;
    if (this.base >= 0) {
      bodies.pointVelocity(this.base, this.armAX, this.armAY, this.armAZ, otherScratch);
      speed -= otherScratch[0] * axisX + otherScratch[1] * axisY + otherScratch[2] * axisZ;
    }
    return speed;
  }
  inverseMassAlong(bodies, linear, axisX, axisY, axisZ) {
    if (!linear) {
      return bodies.angularInverseMassAbout(this.moving, axisX, axisY, axisZ) + (this.base >= 0 ? bodies.angularInverseMassAbout(this.base, axisX, axisY, axisZ) : 0);
    }
    return bodies.inverseMassAlong(this.moving, this.armBX, this.armBY, this.armBZ, axisX, axisY, axisZ) + (this.base >= 0 ? bodies.inverseMassAlong(this.base, this.armAX, this.armAY, this.armAZ, axisX, axisY, axisZ) : 0);
  }
  /** Pushes the moving frame along (or turns it about) the axis by `impulse`, and the base the opposite way. */
  apply(bodies, linear, axisX, axisY, axisZ, impulse4) {
    const impulseX = axisX * impulse4;
    const impulseY = axisY * impulse4;
    const impulseZ = axisZ * impulse4;
    if (!linear) {
      bodies.applyAngularImpulse(this.moving, impulseX, impulseY, impulseZ);
      if (this.base >= 0)
        bodies.applyAngularImpulse(this.base, -impulseX, -impulseY, -impulseZ);
      return;
    }
    bodies.applyImpulse(this.moving, impulseX, impulseY, impulseZ, this.armBX, this.armBY, this.armBZ);
    if (this.base >= 0)
      bodies.applyImpulse(this.base, -impulseX, -impulseY, -impulseZ, this.armAX, this.armAY, this.armAZ);
  }
  /** Adds the axis times `impulse` to row `row`'s load from `slot` (LAST_LINEAR, LAST_ANGULAR or ORIENTATION_IMPULSE). */
  addLoad(row, slot, axisX, axisY, axisZ, impulse4) {
    const at = LOAD_COUNT * row + slot;
    const loads = this.loads;
    loads[at] = loads[at] + axisX * impulse4;
    loads[at + 1] = loads[at + 1] + axisY * impulse4;
    loads[at + 2] = loads[at + 2] + axisZ * impulse4;
  }
  grow(capacity) {
    this.indexA = new Int32Array(capacity);
    this.indexB = new Int32Array(capacity);
    this.layouts = new Uint8Array(capacity);
    this.motions = new Uint8Array(6 * capacity);
    this.limits = new Float64Array(12 * capacity);
    this.cones = new Float64Array(2 * capacity);
    this.frictions = new Float64Array(2 * capacity);
    this.frames = new Float64Array(FRAME_COUNT * capacity);
    this.startArms = new Float64Array(6 * capacity);
    this.impulses = new Float64Array(SLOT_COUNT * capacity);
    this.masses = new Float64Array(SLOT_COUNT * capacity);
    this.pointMasses = new Float64Array(6 * capacity);
    this.loads = new Float64Array(LOAD_COUNT * capacity);
  }
};
function rotate(quaternionX, quaternionY, quaternionZ, quaternionW, vectorX, vectorY, vectorZ, target) {
  const twiceCrossX = 2 * (quaternionY * vectorZ - quaternionZ * vectorY);
  const twiceCrossY = 2 * (quaternionZ * vectorX - quaternionX * vectorZ);
  const twiceCrossZ = 2 * (quaternionX * vectorY - quaternionY * vectorX);
  target[0] = vectorX + quaternionW * twiceCrossX + quaternionY * twiceCrossZ - quaternionZ * twiceCrossY;
  target[1] = vectorY + quaternionW * twiceCrossY + quaternionZ * twiceCrossX - quaternionX * twiceCrossZ;
  target[2] = vectorZ + quaternionW * twiceCrossZ + quaternionX * twiceCrossY - quaternionY * twiceCrossX;
}
function clear(array, at, count) {
  for (let index = at; index < at + count; index++)
    array[index] = 0;
}
function writeQuaternion(target, at, frame) {
  target[at] = frame.quaternion.x;
  target[at + 1] = frame.quaternion.y;
  target[at + 2] = frame.quaternion.z;
  target[at + 3] = frame.quaternion.w;
}
function startArm(body, frame, target) {
  return target.copy(body.pointToWorld(frame.position, worldPoint2)).sub(worldCenter.copy(body.worldCenterOfMass));
}
function allLocked(motions) {
  return motions[0] === "locked" && motions[1] === "locked" && motions[2] === "locked";
}
function isPlainBall(joint) {
  const { linear, angular, linearDrives, angularDrives } = joint;
  return allLocked(linear) && angular[0] === "free" && angular[1] === "free" && angular[2] === "free" && joint.friction <= 0 && joint.linearFriction <= 0 && !joint.orientationDrive && !linearDrives[0] && !linearDrives[1] && !linearDrives[2] && !angularDrives[0] && !angularDrives[1] && !angularDrives[2];
}

// pkg-core/package/dist/javascript/soft/SoftStepSolver.js
var STIFFNESS_PER_SUBSTEP_RATE = 0.25;
var CONTACT_HERTZ = 30;
var FIXED_CONTACT_STIFFENING = 2;
var CONTACT_DAMPING_RATIO = 10;
var JOINT_DAMPING_RATIO = 2;
var SoftStepSolver = class {
  bodies = new BodyTable();
  contactTable = new ContactTable();
  jointTable = new JointTable();
  sixDofTable = new SixDofTable();
  reported = [];
  get contacts() {
    this.reported ??= this.contactTable.reports(this.bodies);
    return this.reported;
  }
  /** The bodies the last step loaded, kept to reuse its array. */
  loaded = [];
  loadedStatics = /* @__PURE__ */ new Set();
  /**
   * `movingBodies`: every body but the static ones, in the order they are solved in. The static
   * ones the step's contacts and joints reach are loaded after them: no others take part.
   */
  step(movingBodies, jointBodies, sixDofBodies, manifolds, settings) {
    const substep = settings.timestep / settings.substeps;
    const stiffest = STIFFNESS_PER_SUBSTEP_RATE / substep;
    const contactHertz = Math.min(CONTACT_HERTZ, stiffest);
    const contactSoftness = makeSoft(contactHertz, CONTACT_DAMPING_RATIO, substep);
    const fixedSoftness = makeSoft(Math.min(FIXED_CONTACT_STIFFENING * contactHertz, stiffest), CONTACT_DAMPING_RATIO, substep);
    const jointSoftness = makeSoft(stiffest, JOINT_DAMPING_RATIO, substep);
    const bodies = this.bodies;
    bodies.load(this.withStaticsReached(movingBodies, manifolds, jointBodies, sixDofBodies));
    this.contactTable.prepare(manifolds, bodies);
    this.jointTable.prepare(jointBodies, bodies, substep);
    this.sixDofTable.prepare(sixDofBodies);
    for (let substepIndex = 0; substepIndex < settings.substeps; substepIndex++) {
      bodies.integrateVelocities(substep, settings.gravity);
      this.jointTable.updateArms(bodies);
      this.jointTable.warmStart(bodies);
      this.sixDofTable.warmStart(bodies);
      this.contactTable.warmStart(bodies);
      this.jointTable.solve(bodies, substep, jointSoftness);
      this.sixDofTable.solve(bodies, substep, jointSoftness);
      this.contactTable.solve(bodies, substep, contactSoftness, fixedSoftness);
      bodies.integratePositions(substep);
      this.jointTable.updateArms(bodies);
      this.jointTable.solve(bodies, substep, void 0);
      this.sixDofTable.solve(bodies, substep, void 0);
      this.contactTable.solve(bodies, substep, void 0, void 0);
      this.contactTable.accumulate();
    }
    this.contactTable.applyRestitution(bodies);
    this.contactTable.storeImpulses(bodies);
    this.jointTable.finish(substep);
    this.sixDofTable.finish(substep);
    bodies.store();
    this.reported = void 0;
  }
  /** `movingBodies` and, after them, the static bodies any manifold or joint of the step reaches. */
  withStaticsReached(movingBodies, manifolds, jointBodies, sixDofBodies) {
    const loaded = this.loaded;
    const statics = this.loadedStatics;
    loaded.length = 0;
    statics.clear();
    for (const body of movingBodies)
      loaded.push(body);
    const reach = (body) => {
      if (body?.type !== "static" || statics.has(body))
        return;
      statics.add(body);
      loaded.push(body);
    };
    for (const manifold of manifolds) {
      reach(manifold.bodyA);
      reach(manifold.bodyB);
    }
    for (const [bodyA, bodyB] of jointBodies.values()) {
      reach(bodyA);
      reach(bodyB);
    }
    for (const [bodyA, bodyB] of sixDofBodies.values()) {
      reach(bodyA);
      reach(bodyB);
    }
    return loaded;
  }
  /** Forgets what it kept of a joint that has been taken out. */
  forget(joint) {
    if (joint instanceof SixDofJoint)
      this.sixDofTable.forget(joint);
    else
      this.jointTable.forget(joint);
  }
};

// pkg-core/package/dist/javascript/SolverBody.js
import { Quaternion as Quaternion15, Vector3 as Vector337 } from "three";
var IN_PLACE_DISTANCE = 2e-3;
var IN_PLACE_ANGLE = 0.5 * Math.PI / 180;
var SolverBody = class extends RigidBodyState {
  source;
  /** Force accumulated for the current step, in world space. */
  force = new Vector337();
  /** Torque about the centre of mass accumulated for the current step, in world space. */
  torque = new Vector337();
  /** Where the body was when the current substep began; set by beginSubstep, undefined before the first. */
  substepStart;
  /**
   * Whether the bounds the collision system keeps for this body may be out of date. Static and
   * sleeping bodies don't move, so their bounds are kept until this is set: when the body is
   * moved, changes shape or wakes.
   */
  boundsStale = true;
  /** The collision system's entry for it, in its search for pairs that may touch. */
  pairSearchEntry;
  /** Its colliders' poses, in their order, as the collision system last worked them out, and the stamp of the step it did. */
  colliderPoses = [];
  posesStamp = -1;
  /** Goes up whenever the mass properties change, so copies of them know to refresh. */
  massVersion = 0;
  /**
   * The bodies it fell asleep with, all of them touching or tied together, itself among them:
   * they wake together, as they fell asleep. Undefined when it is awake, or fell asleep on its own.
   */
  sleepingIsland;
  /** Where it is among the bodies the backend groups into islands, while it does. */
  islandIndex = -1;
  /** Its row in the soft-step solver's table of bodies, while a step works on them. */
  tableRow = -1;
  /** Bodies this one doesn't collide with, and how many joints say so. */
  ignoredBodies = /* @__PURE__ */ new Map();
  asleep;
  /** How long the body has been still, in seconds. */
  stillTime = 0;
  /** Where the body was when it last moved; it counts as still while it stays close to this. */
  restingPosition = new Vector337();
  restingQuaternion = new Quaternion15();
  constructor(source) {
    super(source.type);
    this.source = source;
    this.copyMassFrom(source);
    this.copyPoseFrom(source);
    this.copyVelocityFrom(source);
    this.asleep = source.isSleeping;
  }
  get colliders() {
    return this.source.colliders;
  }
  get linearDamping() {
    return this.source.linearDamping;
  }
  get angularDamping() {
    return this.source.angularDamping;
  }
  get gravityScale() {
    return this.source.gravityScale;
  }
  get isSleeping() {
    return this.asleep;
  }
  /** True for dynamic bodies that are awake: the ones the solver can move. */
  get isMovable() {
    return this.isDynamic && !this.asleep;
  }
  copyMassFrom(body) {
    this.boundsStale = true;
    this.massVersion++;
    if (body.massProperties)
      this.assignMassProperties(body.massProperties);
    this.refreshDerivedState();
  }
  copyPoseFrom(body) {
    this.boundsStale = true;
    this.position.copy(body.position);
    this.quaternion.copy(body.quaternion);
    this.restingPosition.copy(this.position);
    this.restingQuaternion.copy(this.quaternion);
    this.refreshDerivedState();
  }
  copyVelocityFrom(body) {
    this.velocity.copy(body.velocity);
    this.angularVelocity.copy(body.angularVelocity);
  }
  /** Stops this body colliding with `other`, until as many calls to `collideAgainWith`. */
  ignoreCollisionsWith(other) {
    this.ignoredBodies.set(other, (this.ignoredBodies.get(other) ?? 0) + 1);
  }
  collideAgainWith(other) {
    const count = this.ignoredBodies.get(other) ?? 0;
    if (count <= 1)
      this.ignoredBodies.delete(other);
    else
      this.ignoredBodies.set(other, count - 1);
  }
  ignoresCollisionsWith(other) {
    return this.ignoredBodies.size > 0 && this.ignoredBodies.has(other);
  }
  wakeUp() {
    this.boundsStale = true;
    this.asleep = false;
    this.stillTime = 0;
    this.restingPosition.copy(this.position);
    this.restingQuaternion.copy(this.quaternion);
    const island = this.sleepingIsland;
    if (!island)
      return;
    for (const body of island)
      body.sleepingIsland = void 0;
    for (const body of island)
      if (body.isSleeping)
        body.wakeUp();
  }
  sleep() {
    if (!this.isDynamic)
      return;
    this.asleep = true;
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
  }
  /**
   * Counts how long the body has been still: slower than `speed` (m/s) and `spin` (rad/s), or
   * staying within a hair of one place, however fast its velocity says it moves. The solver
   * works velocities out from small corrections to positions, so a body held by several joints
   * and contacts can tremble in place by a fraction of a millimetre with a velocity that looks
   * lively; it should still fall asleep.
   */
  updateStillness(timestep, speed, spin) {
    if (!this.isMovable)
      return;
    const slow = this.velocity.lengthSq() < speed * speed && this.angularVelocity.lengthSq() < spin * spin;
    const inPlace = this.restingPosition.distanceToSquared(this.position) < IN_PLACE_DISTANCE ** 2 && this.restingQuaternion.angleTo(this.quaternion) < IN_PLACE_ANGLE;
    if (!inPlace) {
      this.restingPosition.copy(this.position);
      this.restingQuaternion.copy(this.quaternion);
    }
    this.stillTime = slow || inPlace ? this.stillTime + timestep : 0;
  }
  /** Whether the body was still on the last step: slow, or staying where it was. */
  get isStill() {
    return this.stillTime > 0;
  }
  /** Whether the body may sleep and has been still for `timeToSleep` seconds. */
  isReadyToSleep(timeToSleep) {
    return this.isMovable && this.source.canSleep && this.stillTime >= timeToSleep;
  }
  clearForces() {
    this.force.set(0, 0, 0);
    this.torque.set(0, 0, 0);
  }
  /**
   * Renormalises the quaternion, against rounding drift, and recomputes the matrix, world centre
   * of mass and world inverse inertia from the pose.
   */
  updateDerivedState() {
    this.quaternion.normalize();
    this.refreshDerivedState();
  }
  /**
   * Renormalises the quaternion and recomputes only the world centre of mass. The solver uses
   * this after each small correction: within a substep a body turns so little that refreshing the
   * matrix and world inverse inertia once per substep is enough.
   */
  updatePoseState() {
    this.quaternion.normalize();
    this.refreshCenterOfMass();
  }
};

// pkg-core/package/dist/javascript/JavaScriptBackend.js
var JavaScriptBackend = class {
  name = "javascript";
  solverBodies = /* @__PURE__ */ new Map();
  /** The solver bodies in the order their bodies were added, which is the order they are solved in. */
  bodyList = [];
  /**
   * The same but for static ones, in the same order: what moves, or may. A static body's state
   * is brought up to date when it is added or moved by hand, and nothing in a step changes it, so
   * the step's loops over bodies needn't visit it: with a great deal of still scenery, that is
   * most of the bodies.
   */
  movingList = [];
  /** The union-find of `putIslandsToSleep`, reused from step to step: each body's parent, and whether each island may sleep. */
  islandParents = new Int32Array(0);
  islandReady = new Uint8Array(0);
  constraints = /* @__PURE__ */ new Map();
  /** The same constraints, in an array to go through quickly on every substep. */
  constraintList = [];
  /** Each joint's two solver bodies, by kind, for the soft-step solver. */
  distanceJointBodies = /* @__PURE__ */ new Map();
  sixDofJointBodies = /* @__PURE__ */ new Map();
  collisions = new CollisionSystem();
  stepsTaken = 0;
  queries = new SceneQueries(() => this.movingList, () => this.stepsTaken);
  /** The soft-step solver, if this backend uses it rather than XPBD. */
  softStep;
  constructor(options = {}) {
    if ((options.solver ?? "soft-step") === "soft-step")
      this.softStep = new SoftStepSolver();
  }
  get contacts() {
    return this.softStep ? this.softStep.contacts : this.collisions.contacts;
  }
  get sensorOverlaps() {
    return this.collisions.sensorOverlaps.map(({ bodyA, bodyB, colliderA, colliderB }) => ({ bodyA: bodyA.source, bodyB: bodyB.source, colliderA, colliderB }));
  }
  addBody(body) {
    if (this.solverBodies.has(body))
      return;
    const solverBody = new SolverBody(body);
    this.solverBodies.set(body, solverBody);
    this.bodyList.push(solverBody);
    if (solverBody.type === "static")
      this.settleStatic(solverBody);
    else
      this.movingList.push(solverBody);
    this.queries.bodyChanged(solverBody);
  }
  /**
   * Brings a static body's state up to date for the steps to come, as each step would otherwise
   * do for it: its pose renormalised, the matrix and inertia it gives, and, for the position-based
   * solver, where it is at the start of each substep.
   */
  settleStatic(solverBody) {
    solverBody.updateDerivedState();
    beginSubstep(solverBody);
  }
  removeBody(body) {
    const solverBody = this.solverBodies.get(body);
    if (!solverBody)
      return;
    this.collisions.wakeAround(solverBody);
    this.solverBodies.delete(body);
    this.bodyList = this.bodyList.filter((candidate2) => candidate2 !== solverBody);
    this.movingList = this.movingList.filter((candidate2) => candidate2 !== solverBody);
    this.queries.bodyRemoved(solverBody);
  }
  updateBody(body) {
    const solverBody = this.solverBodyOf(body);
    this.collisions.wakeAround(solverBody);
    solverBody.copyMassFrom(body);
    this.queries.bodyChanged(solverBody);
  }
  addJoint(joint) {
    if (this.constraints.has(joint))
      return;
    if (!(joint instanceof DistanceJoint || joint instanceof SixDofJoint)) {
      throw new EulerError(`The JavaScript backend can't simulate a ${joint.constructor.name}`);
    }
    const bodyA = this.solverBodyOf(joint.bodyA);
    const bodyB = joint.bodyB && this.solverBodyOf(joint.bodyB);
    const constraint = joint instanceof DistanceJoint ? new DistanceJointSolver(joint, bodyA, bodyB) : new SixDofJointSolver(joint, bodyA, bodyB);
    this.constraints.set(joint, constraint);
    this.constraintList.push(constraint);
    if (joint instanceof DistanceJoint)
      this.distanceJointBodies.set(joint, [bodyA, bodyB]);
    else
      this.sixDofJointBodies.set(joint, [bodyA, bodyB]);
    if (bodyB && !joint.collideConnected) {
      bodyA.ignoreCollisionsWith(bodyB);
      bodyB.ignoreCollisionsWith(bodyA);
    }
  }
  removeJoint(joint) {
    const constraint = this.constraints.get(joint);
    if (!constraint)
      return;
    this.constraints.delete(joint);
    if (joint instanceof DistanceJoint)
      this.distanceJointBodies.delete(joint);
    else
      this.sixDofJointBodies.delete(joint);
    this.softStep?.forget(joint);
    this.constraintList = this.constraintList.filter((candidate2) => candidate2 !== constraint);
    const [bodyA, bodyB] = constraint.bodies ?? [];
    for (const held of [bodyA, bodyB])
      if (held?.isSleeping)
        held.wakeUp();
    if (bodyA && bodyB && !joint.collideConnected) {
      bodyA.collideAgainWith(bodyB);
      bodyB.collideAgainWith(bodyA);
    }
  }
  setCollisionsBetween(bodyA, bodyB, enabled) {
    const solverA = this.solverBodyOf(bodyA);
    const solverB = this.solverBodyOf(bodyB);
    if (enabled) {
      solverA.collideAgainWith(solverB);
      solverB.collideAgainWith(solverA);
    } else {
      solverA.ignoreCollisionsWith(solverB);
      solverB.ignoreCollisionsWith(solverA);
    }
  }
  writePose(body) {
    const solverBody = this.solverBodyOf(body);
    this.collisions.wakeAround(solverBody);
    solverBody.copyPoseFrom(body);
    this.collisions.wakeAround(solverBody);
    if (solverBody.type === "static")
      this.settleStatic(solverBody);
    this.queries.bodyChanged(solverBody);
  }
  writeVelocity(body) {
    this.solverBodyOf(body).copyVelocityFrom(body);
  }
  wakeUp(body) {
    this.solverBodyOf(body).wakeUp();
  }
  sleep(body) {
    this.solverBodyOf(body).sleep();
    this.collisions.bodiesFellAsleep();
  }
  applyLoads(body, force, torque) {
    const solverBody = this.solverBodyOf(body);
    if (solverBody.type === "static")
      return;
    solverBody.force.add(force);
    solverBody.torque.add(torque);
  }
  readMotion(body, target) {
    const solverBody = this.solverBodyOf(body);
    target.position.copy(solverBody.position);
    target.quaternion.copy(solverBody.quaternion);
    target.velocity.copy(solverBody.velocity);
    target.angularVelocity.copy(solverBody.angularVelocity);
  }
  castRay(origin, direction2, maxDistance, filter, all) {
    return this.queries.castRay(origin, direction2, maxDistance, filter, all);
  }
  castShape(shape, position, quaternion, direction2, maxDistance, filter) {
    return this.queries.castShape(shape, position, quaternion, direction2, maxDistance, filter);
  }
  overlap(shape, position, quaternion, filter) {
    return this.queries.overlap(shape, position, quaternion, filter);
  }
  isSleeping(body) {
    return this.solverBodyOf(body).isSleeping;
  }
  step(settings) {
    this.stepsTaken++;
    const { gravity, timestep } = settings;
    const moving = this.movingList;
    for (const body of moving)
      body.updateDerivedState();
    const colliding = this.collisions.hasColliders(this.bodyList);
    if (!colliding) {
      this.collisions.sensorOverlaps = [];
      this.collisions.touchingFirst.length = 0;
      this.collisions.touchingSecond.length = 0;
    }
    if (this.constraints.size === 0 && !colliding) {
      for (const body of moving)
        integrateBody(body, gravity, timestep);
    } else {
      this.wakeJointPartners();
      if (colliding)
        this.collisions.findCandidatePairs(this.bodyList, timestep, 2 * settings.sleepSpeed, () => this.wakeJointPartners());
      if (this.softStep) {
        this.softStep.step(moving, this.distanceJointBodies, this.sixDofJointBodies, colliding ? this.collisions.findManifolds() : [], settings);
      } else {
        if (colliding)
          this.collisions.detectContacts();
        this.runSubsteps(settings, colliding);
      }
    }
    for (const body of moving) {
      body.clearForces();
      body.updateStillness(timestep, settings.sleepSpeed, settings.sleepSpin);
    }
    this.putStillBodiesToSleep(settings.timeToSleep);
  }
  dispose() {
    this.solverBodies.clear();
    this.bodyList = [];
    this.movingList = [];
    this.constraints.clear();
    this.constraintList = [];
    this.distanceJointBodies.clear();
    this.sixDofJointBodies.clear();
  }
  /**
   * Puts bodies that have been still long enough to sleep. Bodies tied together by joints sleep
   * only all at once, when every one of them is ready: one asleep on its own would wake the
   * others, and be woken by them, on the next step. And none sleeps while it touches, directly or
   * through other awake bodies, one that won't sleep, such as a lift that may not or a moving
   * kinematic platform: asleep, it would be an immovable wall to it (a box resting on the lift
   * would hold it down when it rose).
   */
  putStillBodiesToSleep(timeToSleep) {
    if (!this.movingList.some((body) => body.isReadyToSleep(timeToSleep)))
      return;
    const keptAwake = this.keptAwakeByContact();
    if (this.softStep)
      this.putIslandsToSleep(timeToSleep, keptAwake);
    else {
      const groups = this.jointGroups();
      for (const body of this.movingList) {
        if (!body.isReadyToSleep(timeToSleep) || keptAwake.has(body))
          continue;
        const group = groups.get(body);
        if (!group)
          body.sleep();
        else if (group.every((member) => !member.isMovable || member.isReadyToSleep(timeToSleep) && !keptAwake.has(member)))
          for (const member of group)
            member.sleep();
      }
    }
    this.collisions.bodiesFellAsleep();
  }
  /**
   * Under soft step, bodies sleep island by island: the awake bodies touching or tied to one
   * another, directly or through others of them (static ones hold things up without joining
   * them), fall asleep together once every one of them is ready, and wake together (see
   * `SolverBody.sleepingIsland`), so a pile is never half asleep, its sleeping half a wall to the
   * rest. XPBD sleeps body by body instead: a tall stack of its creeps too much to be still all at once.
   */
  putIslandsToSleep(timeToSleep, keptAwake) {
    const bodies = this.movingList;
    const count = bodies.length;
    for (let index = 0; index < count; index++)
      bodies[index].islandIndex = index;
    if (this.islandParents.length < count)
      this.islandParents = new Int32Array(2 * count);
    const parents = this.islandParents;
    for (let index = 0; index < count; index++)
      parents[index] = index;
    const rootOf = (index) => {
      let root = index;
      while (parents[root] !== root)
        root = parents[root] = parents[parents[root]];
      return root;
    };
    const join = (first, second) => {
      if (!first.isMovable || !second.isMovable || first.isSleeping || second.isSleeping)
        return;
      const firstRoot = rootOf(first.islandIndex);
      const secondRoot = rootOf(second.islandIndex);
      if (firstRoot < secondRoot)
        parents[secondRoot] = firstRoot;
      else if (secondRoot < firstRoot)
        parents[firstRoot] = secondRoot;
    };
    const { touchingFirst, touchingSecond } = this.collisions;
    for (let index = 0; index < touchingFirst.length; index++)
      join(touchingFirst[index], touchingSecond[index]);
    for (const constraint of this.constraintList) {
      const tied = constraint.bodies ?? [];
      for (let index = 1; index < tied.length; index++)
        join(tied[0], tied[index]);
    }
    if (this.islandReady.length < count)
      this.islandReady = new Uint8Array(2 * count);
    const ready = this.islandReady;
    ready.fill(1, 0, count);
    for (let index = 0; index < count; index++) {
      const body = bodies[index];
      if (body.isSleeping || !body.isMovable)
        ready[index] = 0;
      else if (!body.isReadyToSleep(timeToSleep) || keptAwake.has(body))
        ready[rootOf(index)] = 0;
    }
    const islands = /* @__PURE__ */ new Map();
    for (let index = 0; index < count; index++) {
      const body = bodies[index];
      if (body.isSleeping || !body.isMovable)
        continue;
      const root = rootOf(index);
      if (!ready[root])
        continue;
      let island = islands.get(root);
      if (!island)
        islands.set(root, island = []);
      island.push(body);
    }
    for (const island of islands.values()) {
      for (const body of island) {
        body.sleep();
        body.sleepingIsland = island.length > 1 ? island : void 0;
      }
    }
  }
  /** The sets of awake bodies that joints tie together, each body mapped to its set. */
  jointGroups() {
    const groups = /* @__PURE__ */ new Map();
    for (const constraint of this.constraintList) {
      const movable = (constraint.bodies ?? []).filter((body) => body.isMovable);
      if (movable.length < 2)
        continue;
      const merged2 = [...new Set(movable.flatMap((body) => groups.get(body) ?? [body]))];
      for (const body of merged2)
        groups.set(body, merged2);
    }
    return groups;
  }
  /**
   * The awake bodies tied, by touching or by joints, to one that won't sleep: one that may not, or
   * a kinematic body on the move. Found by spreading out from those through the bodies they touch.
   */
  keptAwakeByContact() {
    const neighbours = /* @__PURE__ */ new Map();
    const link = (first, second) => {
      for (const [one, other] of [[first, second], [second, first]]) {
        const list = neighbours.get(one);
        if (list)
          list.push(other);
        else
          neighbours.set(one, [other]);
      }
    };
    const { touchingFirst, touchingSecond } = this.collisions;
    for (let index = 0; index < touchingFirst.length; index++)
      link(touchingFirst[index], touchingSecond[index]);
    for (const constraint of this.constraintList) {
      const bodies = constraint.bodies ?? [];
      for (let index = 1; index < bodies.length; index++)
        link(bodies[0], bodies[index]);
    }
    const sleepless = (body) => body.isMovable && !body.source.canSleep || body.type === "kinematic" && !body.isSleeping && (body.velocity.lengthSq() > 0 || body.angularVelocity.lengthSq() > 0);
    const kept = /* @__PURE__ */ new Set();
    const frontier = [...neighbours.keys()].filter(sleepless);
    for (const body of frontier)
      kept.add(body);
    while (frontier.length > 0) {
      const body = frontier.pop();
      for (const other of neighbours.get(body) ?? []) {
        if (kept.has(other) || !other.isMovable)
          continue;
        kept.add(other);
        frontier.push(other);
      }
    }
    return kept;
  }
  /** Bodies tied by a constraint sleep and wake together: a sleeping end would act like a wall. */
  wakeJointPartners() {
    for (const constraint of this.constraints.values()) {
      const bodies = constraint.bodies;
      if (bodies?.some((body) => body.isSleeping) && bodies.some((body) => body.isMovable)) {
        for (const body of bodies)
          body.wakeUp();
      }
    }
  }
  /** The forces gathered for the step act through every substep; constraints run in each. */
  runSubsteps(settings, colliding) {
    const substep = settings.timestep / settings.substeps;
    const gravityStrength = settings.gravity.length();
    for (let substepIndex = 0; substepIndex < settings.substeps; substepIndex++) {
      for (const body of this.movingList) {
        beginSubstep(body);
        integrateBody(body, settings.gravity, substep);
      }
      for (const constraint of this.constraintList)
        constraint.solvePositions(substep);
      if (colliding)
        this.collisions.solvePositions(substep);
      for (const body of this.movingList)
        deriveVelocitiesIfCorrected(body, substep);
      for (const constraint of this.constraintList)
        constraint.solveVelocities?.(substep);
      if (colliding)
        this.collisions.solveVelocities(substep, gravityStrength);
    }
    for (const constraint of this.constraintList)
      constraint.finishStep?.(settings.timestep);
  }
  solverBodyOf(body) {
    const solverBody = this.solverBodies.get(body);
    if (!solverBody)
      throw new EulerError("That body is not in this world");
    return solverBody;
  }
};

// pkg-core/package/dist/events.js
var colliderIds = /* @__PURE__ */ new WeakMap();
var nextColliderId = 0;
function idOf(collider) {
  let id = colliderIds.get(collider);
  if (id === void 0)
    colliderIds.set(collider, id = nextColliderId++);
  return id;
}
function ordered(pair) {
  const idA = idOf(pair.colliderA);
  const idB = idOf(pair.colliderB);
  if (idA <= idB)
    return { key: `${idA}:${idB}`, pair };
  return { key: `${idB}:${idA}`, pair: { bodyA: pair.bodyB, bodyB: pair.bodyA, colliderA: pair.colliderB, colliderB: pair.colliderA } };
}
function isMoving(body) {
  return body.type !== "static" && !body.isSleeping;
}
function stillThere(pair) {
  return pair.bodyA.world !== void 0 && pair.bodyB.world !== void 0 && pair.bodyA.colliders.includes(pair.colliderA) && pair.bodyB.colliders.includes(pair.colliderB);
}
function posesOf2(pair) {
  return [...pair.bodyA.position.toArray(), ...pair.bodyA.quaternion.toArray(), ...pair.bodyB.position.toArray(), ...pair.bodyB.quaternion.toArray()];
}
var PairWatcher = class {
  watched = /* @__PURE__ */ new Map();
  /** Compares this step's pairs with the last's: calls `began` for the new ones and `ended` for those gone. */
  update(current, began, ended) {
    const now = /* @__PURE__ */ new Map();
    for (const found of current) {
      const { key, pair } = ordered(found);
      if (now.has(key))
        continue;
      now.set(key, { pair, poses: posesOf2(pair) });
      if (!this.watched.has(key))
        began(pair, key);
    }
    for (const [key, sighting] of this.watched) {
      if (now.has(key))
        continue;
      const { pair } = sighting;
      const resting = stillThere(pair) && !isMoving(pair.bodyA) && !isMoving(pair.bodyB) && posesOf2(pair).every((value, index) => value === sighting.poses[index]);
      if (resting)
        now.set(key, sighting);
      else
        ended(pair);
    }
    this.watched = now;
  }
  /** The pairs being watched that have `collider` in them. */
  pairsWith(collider) {
    const pairs = [];
    for (const { pair } of this.watched.values())
      if (pair.colliderA === collider || pair.colliderB === collider)
        pairs.push(pair);
    return pairs;
  }
  /** Ends every pair with a body that is being removed. */
  removeBody(body, ended) {
    for (const [key, { pair }] of this.watched) {
      if (pair.bodyA !== body && pair.bodyB !== body)
        continue;
      this.watched.delete(key);
      ended(pair);
    }
  }
  clear() {
    this.watched.clear();
  }
};
var EventHub = class {
  listeners = /* @__PURE__ */ new Map();
  contactPairs = new PairWatcher();
  sensorPairs = new PairWatcher();
  on(name, listener) {
    let set = this.listeners.get(name);
    if (!set)
      this.listeners.set(name, set = /* @__PURE__ */ new Set());
    set.add(listener);
    return () => this.off(name, listener);
  }
  off(name, listener) {
    this.listeners.get(name)?.delete(listener);
  }
  emit(name, event) {
    const set = this.listeners.get(name);
    if (!set)
      return;
    for (const listener of [...set])
      listener(event);
  }
  wants(...names) {
    return names.some((name) => (this.listeners.get(name)?.size ?? 0) > 0);
  }
  /** After a step: compares the contacts and sensor overlaps with the last step's and sends the differences. */
  afterStep(contacts, overlaps) {
    if (this.wants("contactBegin", "contactEnd")) {
      const touching = contacts();
      const byPair = /* @__PURE__ */ new Map();
      for (const contact of touching) {
        const { key } = ordered(contact);
        const list = byPair.get(key);
        if (list)
          list.push(contact);
        else
          byPair.set(key, [contact]);
      }
      this.contactPairs.update(touching, (pair, key) => this.emit("contactBegin", { ...pair, contacts: byPair.get(key) ?? [] }), (pair) => this.emit("contactEnd", { ...pair, contacts: [] }));
    } else {
      this.contactPairs.clear();
    }
    this.sensorPairs.update(overlaps(), (pair) => this.sendSensor("sensorEnter", pair), (pair) => this.sendSensor("sensorExit", pair));
  }
  /** Everything overlapping `sensor` as of the last step, including bodies asleep in it. */
  inSensor(sensor) {
    return this.sensorPairs.pairsWith(sensor).map((pair) => pair.colliderA === sensor ? { body: pair.bodyB, collider: pair.colliderB } : { body: pair.bodyA, collider: pair.colliderA });
  }
  /** Ends the pairs of a body that is being removed. */
  removeBody(body) {
    this.contactPairs.removeBody(body, (pair) => this.emit("contactEnd", { ...pair, contacts: [] }));
    this.sensorPairs.removeBody(body, (pair) => this.sendSensor("sensorExit", pair));
  }
  /** One event for each sensor of the pair, as seen from it. */
  sendSensor(name, pair) {
    if (pair.colliderA.sensor)
      this.emit(name, { sensor: pair.colliderA, sensorBody: pair.bodyA, collider: pair.colliderB, body: pair.bodyB });
    if (pair.colliderB.sensor)
      this.emit(name, { sensor: pair.colliderB, sensorBody: pair.bodyB, collider: pair.colliderA, body: pair.bodyA });
  }
};

// pkg-core/package/dist/World.js
var identity2 = new Quaternion16();
var DEFAULT_SUBSTEPS = 4;
var ACCUMULATOR_EPSILON = 1e-9;
var World = class {
  gravity;
  timestep;
  maxStepsPerFrame;
  substeps;
  sleepSpeed;
  sleepSpin;
  timeToSleep;
  backend;
  bodyList = [];
  pluginList = [];
  jointList = [];
  /** For each body, the bodies it doesn't collide with because `setCollisionsBetween` said so. */
  noCollisions = /* @__PURE__ */ new Map();
  /** Each body's motion as the backend last had it, to tell which ones you changed: in the order of `bodyList`. */
  syncedList = [];
  /**
   * The step after which queries last looked at every body for poses changed by hand: they look
   * once a step, at the first query after it (and the step itself passes every change on as it
   * begins, so queries during it, from behaviours, needn't). Between, `setPose` tells them.
   */
  posesLookedAtAfterStep = -1;
  /** The bodies given poses by `setPose` since queries last looked, each with its synced motion. */
  posedByHand = /* @__PURE__ */ new Set();
  syncedOf = /* @__PURE__ */ new WeakMap();
  /**
   * For each body in `bodyList`, 1 while this step leaves it be: a static body that nothing has
   * moved, woken or put to sleep since the last step, which the backend already has as it is.
   */
  leftBe = new Uint8Array(0);
  bodiesByObject = /* @__PURE__ */ new Map();
  bodiesByInstance = /* @__PURE__ */ new Map();
  events = new EventHub();
  simulatedTime = 0;
  completedSteps = 0;
  accumulatedTime = 0;
  constructor(options = {}) {
    this.gravity = options.gravity?.clone() ?? new Vector338(0, -9.81, 0);
    this.timestep = options.timestep ?? 1 / 60;
    this.maxStepsPerFrame = options.maxStepsPerFrame ?? 8;
    this.substeps = options.substeps ?? DEFAULT_SUBSTEPS;
    this.sleepSpeed = options.sleepSpeed ?? 0.05;
    this.sleepSpin = options.sleepSpin ?? 2 * Math.PI / 180;
    this.timeToSleep = options.timeToSleep ?? 0.5;
    this.backend = options.backend ?? new JavaScriptBackend();
    if (!Number.isInteger(this.substeps) || this.substeps < 1) {
      throw new EulerError(`substeps must be a whole number of at least 1, got ${this.substeps}`);
    }
    if (!(this.timestep > 0) || !Number.isFinite(this.timestep)) {
      throw new EulerError(`timestep must be a positive number of seconds, got ${this.timestep}`);
    }
  }
  /** Simulated time in seconds: the number of completed steps times the timestep. */
  get time() {
    return this.simulatedTime;
  }
  get stepCount() {
    return this.completedSteps;
  }
  /** How far rendering is between the last two steps, from 0 to 1. */
  get interpolationAlpha() {
    return this.accumulatedTime / this.timestep;
  }
  /**
   * The moment bodies are drawn at after `syncObjects`: alpha of the way through the last step.
   * Animate anything that should match the bodies, such as water, with this time.
   */
  get renderTime() {
    return Math.max(0, this.simulatedTime - (1 - this.interpolationAlpha) * this.timestep);
  }
  get bodies() {
    return this.bodyList;
  }
  get plugins() {
    return this.pluginList;
  }
  get joints() {
    return this.jointList;
  }
  /** The contacts that pushed bodies apart during the last step, one for each touching point. */
  get contacts() {
    return this.backend.contacts;
  }
  /**
   * The first collider a ray from `origin` along `direction` meets, with where and how far away:
   * for shooting, picking, line of sight and checking for ground. Sensors are skipped unless the
   * options include them, and a ray starting inside a solid meets it at once.
   */
  castRay(origin, direction2, options = {}) {
    return this.queryRay(origin, direction2, options, false)[0];
  }
  /** Every collider a ray from `origin` along `direction` meets, nearest first. */
  castRayAll(origin, direction2, options = {}) {
    return this.queryRay(origin, direction2, options, true);
  }
  /**
   * Where a convex `shape` (a sphere, capsule, box, hull, cylinder or cone), starting at
   * `position` and sliding along `direction`, first touches a collider: the usual way to move a
   * character or check that something fits. The shape needn't belong to any body.
   */
  castShape(shape, position, direction2, options = {}) {
    const unit = this.unitDirection(direction2);
    this.writePosesForQuery();
    return this.backend.castShape(shape, position, options.quaternion ?? identity2, unit, options.maxDistance ?? Infinity, options);
  }
  /** Every collider a convex `shape` at `position` overlaps or touches: what is inside an explosion, say. */
  overlap(shape, position, options = {}) {
    this.writePosesForQuery();
    return this.backend.overlap(shape, position, options.quaternion ?? identity2, options);
  }
  /**
   * Listens for an event, sent after each step: contacts beginning and ending, things entering
   * and leaving sensors, joints breaking. Returns a function that stops listening.
   */
  on(name, listener) {
    return this.events.on(name, listener);
  }
  off(name, listener) {
    this.events.off(name, listener);
  }
  /**
   * Every collider in a sensor as of the last step, and its body: what `sensorEnter` brought in
   * and `sensorExit` hasn't taken out, including bodies asleep in it.
   */
  inSensor(sensor) {
    return this.events.inSensor(sensor);
  }
  /** Adds a joint between bodies already in this world. */
  addJoint(joint) {
    if (this.jointList.includes(joint))
      return joint;
    if (joint.bodies.some((body) => body.world !== this)) {
      throw new EulerError("Add the bodies a joint ties together to the world before the joint");
    }
    joint.settleCollideConnected(() => this.jointBodiesOverlap(joint.bodyA, joint.bodyB));
    this.backend.addJoint(joint);
    this.jointList.push(joint);
    return joint;
  }
  /** Whether any collider of one body overlaps one of the other, for `collideConnected: 'unlessOverlapping'`. */
  jointBodiesOverlap(bodyA, bodyB) {
    if (!bodyB)
      return false;
    for (const [one, other] of [[bodyA, bodyB], [bodyB, bodyA]]) {
      for (const collider of one.colliders) {
        if (collider.sensor)
          continue;
        try {
          if (this.overlap(collider, one.position, { quaternion: one.quaternion, filter: (body, found) => body === other && !found.sensor }).length > 0)
            return true;
        } catch (error) {
          if (!(error instanceof EulerError))
            throw error;
        }
      }
    }
    return false;
  }
  removeJoint(joint) {
    const index = this.jointList.indexOf(joint);
    if (index === -1)
      return;
    this.jointList.splice(index, 1);
    this.backend.removeJoint(joint);
  }
  addBody(bodyOrObject, options) {
    if (!(bodyOrObject instanceof Body) && bodyOrObject.isInstancedMesh) {
      throw new EulerError("An InstancedMesh draws many bodies, not one: world.addInstances(mesh, options) makes a body for each instance");
    }
    const body = bodyOrObject instanceof Body ? bodyOrObject : Body.fromObject(bodyOrObject, options);
    if (body.world === this)
      return body;
    if (body.world !== void 0) {
      throw new EulerError("Body already belongs to another world; remove it there first");
    }
    if (body.object && this.bodiesByObject.has(body.object)) {
      throw new EulerError("That object already has a body in this world");
    }
    if (body.instance && this.bodiesByInstance.get(body.instance.mesh)?.has(body.instance.index)) {
      throw new EulerError(`Instance ${body.instance.index} of that mesh already has a body in this world`);
    }
    this.backend.addBody(body);
    this.bodyList.push(body);
    const synced = new SyncedMotion(body);
    this.syncedList.push(synced);
    this.syncedOf.set(body, synced);
    if (body.object)
      this.bodiesByObject.set(body.object, body);
    if (body.instance) {
      let byIndex = this.bodiesByInstance.get(body.instance.mesh);
      if (!byIndex)
        this.bodiesByInstance.set(body.instance.mesh, byIndex = /* @__PURE__ */ new Map());
      byIndex.set(body.instance.index, body);
    }
    body.setWorld(this);
    return body;
  }
  /**
   * Adds a body for every instance of an InstancedMesh, each drawn as its instance: posed where
   * the instance is, colliding as `options.collider` says, and weighed from the mesh's geometry
   * (water density unless you give a mass or density, which is each body's). Returns them in the
   * instances' order.
   */
  addInstances(mesh, options) {
    return Body.fromInstances(mesh, options).map((body) => this.addBody(body));
  }
  /** Removes the body, and the joints that tie it to others. */
  removeBody(body) {
    const index = this.bodyList.indexOf(body);
    if (index === -1)
      return;
    for (const joint of this.jointList.filter((candidate2) => candidate2.bodies.includes(body)))
      this.removeJoint(joint);
    this.events.removeBody(body);
    for (const other of [...this.noCollisions.get(body) ?? []])
      this.setCollisionsBetween(body, other, true);
    this.bodyList.splice(index, 1);
    this.syncedList.splice(index, 1);
    this.posedByHand.delete(body);
    if (body.object)
      this.bodiesByObject.delete(body.object);
    if (body.instance)
      this.bodiesByInstance.get(body.instance.mesh)?.delete(body.instance.index);
    this.backend.removeBody(body);
    body.setWorld(void 0);
  }
  /**
   * Stops two bodies in this world colliding with each other, or lets them again: say, parts of a
   * ragdoll near each other that touch when it folds up. Bodies tied by a joint can instead have
   * it set `collideConnected: false`.
   */
  setCollisionsBetween(bodyA, bodyB, enabled) {
    if (bodyA.world !== this || bodyB.world !== this)
      throw new EulerError("Both bodies must be in this world");
    const colliding = !(this.noCollisions.get(bodyA)?.has(bodyB) ?? false);
    if (colliding === enabled)
      return;
    for (const [one, other] of [[bodyA, bodyB], [bodyB, bodyA]]) {
      if (enabled) {
        this.noCollisions.get(one).delete(other);
      } else {
        if (!this.noCollisions.has(one))
          this.noCollisions.set(one, /* @__PURE__ */ new Set());
        this.noCollisions.get(one).add(other);
      }
    }
    this.backend.setCollisionsBetween(bodyA, bodyB, enabled);
  }
  /** @internal Called by a body in this world given a pose by `setPose`, for queries to see at once. */
  bodyPosed(body) {
    this.posedByHand.add(body);
  }
  /** @internal Called by a body in this world when its mass properties or colliders change. */
  bodyChanged(body) {
    this.backend.updateBody(body);
  }
  /**
   * The body that moves `object`, or one of its ancestors: e.g. the body of a mesh a raycast hit.
   * For an InstancedMesh, give the instance too, as a three.js raycast's `instanceId` gives it.
   */
  bodyOf(object, instanceId) {
    if (instanceId !== void 0 && object.isInstancedMesh)
      return this.bodiesByInstance.get(object)?.get(instanceId);
    for (let current = object; current; current = current.parent) {
      const body = this.bodiesByObject.get(current);
      if (body)
        return body;
    }
    return void 0;
  }
  use(plugin) {
    if (this.pluginList.includes(plugin))
      return plugin;
    this.pluginList.push(plugin);
    plugin.install?.(this);
    return plugin;
  }
  removePlugin(plugin) {
    const index = this.pluginList.indexOf(plugin);
    if (index === -1)
      return;
    this.pluginList.splice(index, 1);
    plugin.dispose?.(this);
  }
  /**
   * Advances the simulation by a frame's worth of real time, in as many fixed steps as fit.
   * Returns the interpolation alpha to pass to `syncObjects`.
   */
  step(frameDelta) {
    if (frameDelta > 0) {
      this.accumulatedTime = Math.min(this.accumulatedTime + frameDelta, this.maxStepsPerFrame * this.timestep);
    }
    while (this.accumulatedTime >= this.timestep - ACCUMULATOR_EPSILON) {
      this.fixedStep();
      this.accumulatedTime = Math.max(0, this.accumulatedTime - this.timestep);
    }
    return this.interpolationAlpha;
  }
  /** `step` then `syncObjects`: everything a render loop needs. Returns the interpolation alpha. */
  update(frameDelta) {
    const alpha = this.step(frameDelta);
    this.syncObjects(alpha);
    return alpha;
  }
  /**
   * Runs exactly one fixed step. Useful for tests and for driving the clock yourself.
   *
   * Changes you make to bodies between steps reach the backend before the behaviours run;
   * changes made by behaviours and plugins reach it before it simulates.
   */
  fixedStep() {
    const timestep = this.timestep;
    const bodies = this.bodyList;
    const syncedList = this.syncedList;
    if (this.leftBe.length < bodies.length)
      this.leftBe = new Uint8Array(Math.max(bodies.length, 2 * this.leftBe.length));
    const leftBe = this.leftBe;
    let behaviorsRun = false;
    let loadsWaiting = false;
    for (let index = 0; index < bodies.length; index++) {
      const body = bodies[index];
      const synced = syncedList[index];
      if (body.behaviors.length > 0)
        behaviorsRun = true;
      if (isUntouchedStatic(body, synced)) {
        leftBe[index] = 1;
        if (!hasNoLoads(body))
          loadsWaiting = true;
        continue;
      }
      leftBe[index] = 0;
      if (body.isSleeping && (body.velocity.lengthSq() > 0 || body.angularVelocity.lengthSq() > 0))
        body.wakeUp();
      body.beginStep();
      this.writeChanges(body, synced);
    }
    let pluginsRun = false;
    this.posesLookedAtAfterStep = this.completedSteps;
    this.posedByHand.clear();
    for (const plugin of this.pluginList) {
      if (!plugin.beforeStep)
        continue;
      pluginsRun = true;
      plugin.beforeStep(this, timestep);
    }
    if (behaviorsRun) {
      for (const body of bodies) {
        for (const behavior of body.behaviors)
          behavior.fixedUpdate(body, timestep, this);
      }
    }
    for (const plugin of this.pluginList) {
      if (!plugin.applyForces)
        continue;
      pluginsRun = true;
      plugin.applyForces(this, timestep);
    }
    const mayHaveTouched = behaviorsRun || pluginsRun || loadsWaiting;
    for (let index = 0; index < bodies.length; index++) {
      if (leftBe[index] && !mayHaveTouched)
        continue;
      const body = bodies[index];
      const synced = syncedList[index];
      if (leftBe[index] && !isUntouchedStatic(body, synced)) {
        leftBe[index] = 0;
        body.previousPosition.copy(synced.position);
        body.previousQuaternion.copy(synced.quaternion);
      }
      if (!leftBe[index])
        this.writeChanges(body, synced);
      this.writeLoads(body);
    }
    this.backend.step(this);
    for (let index = 0; index < bodies.length; index++)
      if (!leftBe[index])
        this.readResults(bodies[index], syncedList[index]);
    for (const joint of this.jointList.filter((candidate2) => candidate2.isOverloaded)) {
      const force = joint.force.length();
      const torque = joint.torque.length();
      joint.broken = true;
      this.removeJoint(joint);
      this.events.emit("jointBreak", { joint, force, torque });
    }
    this.events.afterStep(() => this.backend.contacts, () => this.backend.sensorOverlaps);
    this.completedSteps++;
    this.simulatedTime = this.completedSteps * timestep;
    for (const plugin of this.pluginList)
      plugin.afterStep?.(this, timestep);
  }
  queryRay(origin, direction2, options, all) {
    const unit = this.unitDirection(direction2);
    this.writePosesForQuery();
    return this.backend.castRay(origin, unit, options.maxDistance ?? Infinity, options, all);
  }
  unitDirection(direction2) {
    const length = direction2.length();
    if (!(length > 0) || !Number.isFinite(length))
      throw new EulerError("A query needs a direction that is not zero");
    return direction2.clone().divideScalar(length);
  }
  /**
   * Lets the backend see poses changed by hand before it answers a query: at the first query after
   * a step, a look at every body, about 10 ns each; after it, only those `setPose` has moved.
   */
  writePosesForQuery() {
    if (this.posesLookedAtAfterStep !== this.completedSteps) {
      this.posesLookedAtAfterStep = this.completedSteps;
      this.posedByHand.clear();
      const bodies = this.bodyList;
      const syncedList = this.syncedList;
      for (let index = 0; index < bodies.length; index++)
        this.writePoseIfChanged(bodies[index], syncedList[index]);
      return;
    }
    for (const body of this.posedByHand)
      this.writePoseIfChanged(body, this.syncedOf.get(body));
    this.posedByHand.clear();
  }
  writePoseIfChanged(body, synced) {
    if (synced.hasPoseOf(body))
      return;
    this.backend.writePose(body);
    synced.copyPose(body);
  }
  /** Passes on whatever about the body's motion and sleep has changed since the backend last had it. */
  writeChanges(body, synced) {
    if (!synced.hasPoseOf(body))
      this.backend.writePose(body);
    if (!synced.hasVelocityOf(body))
      this.backend.writeVelocity(body);
    synced.copy(body);
    const request = body.takeSleepRequest();
    if (request === "wake")
      this.backend.wakeUp(body);
    else if (request === "sleep")
      this.backend.sleep(body);
  }
  writeLoads(body) {
    if (body.force.lengthSq() === 0 && body.torque.lengthSq() === 0)
      return;
    this.backend.applyLoads(body, body.force, body.torque);
    body.clearForces();
  }
  readResults(body, synced) {
    this.backend.readMotion(body, body);
    body.setSleepState(this.backend.isSleeping(body));
    body.refreshAfterStep();
    if (body.type === "static")
      synced.copy(body);
    else
      synced.copyRenormalized(body);
  }
  /** Moves every bound three.js object to its body's pose, interpolated between the last two steps. */
  syncObjects(alpha = this.interpolationAlpha) {
    for (const body of this.bodyList)
      body.syncObject(alpha);
  }
  /** Removes every plugin (calling their dispose hooks) and body, then disposes of the backend. */
  dispose() {
    for (const plugin of [...this.pluginList])
      this.removePlugin(plugin);
    for (const body of [...this.bodyList])
      this.removeBody(body);
    this.backend.dispose?.();
  }
};
function hasNoLoads(body) {
  const { force, torque } = body;
  return force.x === 0 && force.y === 0 && force.z === 0 && torque.x === 0 && torque.y === 0 && torque.z === 0;
}
function isUntouchedStatic(body, synced) {
  return body.type === "static" && !body.hasSleepRequest && synced.hasPoseOf(body) && synced.hasVelocityOf(body);
}
var SyncedMotion = class {
  position = new Vector338();
  quaternion = new Quaternion16();
  velocity = new Vector338();
  angularVelocity = new Vector338();
  constructor(motion) {
    this.copyRenormalized(motion);
  }
  hasPoseOf(motion) {
    const position = motion.position;
    const quaternion = motion.quaternion;
    return this.position.x === position.x && this.position.y === position.y && this.position.z === position.z && this.quaternion.x === quaternion.x && this.quaternion.y === quaternion.y && this.quaternion.z === quaternion.z && this.quaternion.w === quaternion.w;
  }
  hasVelocityOf(motion) {
    const velocity = motion.velocity;
    const angularVelocity = motion.angularVelocity;
    return this.velocity.x === velocity.x && this.velocity.y === velocity.y && this.velocity.z === velocity.z && this.angularVelocity.x === angularVelocity.x && this.angularVelocity.y === angularVelocity.y && this.angularVelocity.z === angularVelocity.z;
  }
  copyPose(motion) {
    this.position.copy(motion.position);
    this.quaternion.copy(motion.quaternion);
  }
  copy(motion) {
    this.position.copy(motion.position);
    this.quaternion.copy(motion.quaternion);
    this.velocity.copy(motion.velocity);
    this.angularVelocity.copy(motion.angularVelocity);
  }
  /**
   * Copies the motion of a body that is about to wait for the next step, with the quaternion
   * renormalised: the body's own is renormalised when the step begins, before they are compared,
   * and the backend renormalises its copy too, so renormalising alone never counts as a change.
   */
  copyRenormalized(motion) {
    this.copy(motion);
    this.quaternion.normalize();
  }
};

// pkg-core/package/dist/joints/presets.js
import { Quaternion as Quaternion17, Vector3 as Vector339 } from "three";
function motionOf(limits) {
  return limits ? { lower: limits.lower, upper: limits.upper } : "free";
}
function limitsOf(motion) {
  return typeof motion === "string" ? void 0 : motion;
}
var HingeJoint = class extends SixDofJoint {
  constructor(options) {
    super({ ...options, linear: ["locked", "locked", "locked"], angular: [motionOf(options.limits), "locked", "locked"], angularDrives: [options.motor, void 0, void 0] });
  }
  get limits() {
    return limitsOf(this.angular[0]);
  }
  set limits(limits) {
    this.angular[0] = motionOf(limits);
  }
  get motor() {
    return this.angularDrives[0];
  }
  set motor(motor) {
    this.angularDrives[0] = motor;
  }
  /** How far it has turned from where it was made, in radians. */
  get angle() {
    return this.measure().twist;
  }
};
var SliderJoint = class extends SixDofJoint {
  constructor(options) {
    super({ ...options, linear: [motionOf(options.limits), "locked", "locked"], angular: ["locked", "locked", "locked"], linearDrives: [options.motor, void 0, void 0] });
  }
  get limits() {
    return limitsOf(this.linear[0]);
  }
  set limits(limits) {
    this.linear[0] = motionOf(limits);
  }
  get motor() {
    return this.linearDrives[0];
  }
  set motor(motor) {
    this.linearDrives[0] = motor;
  }
  /** How far it has slid from where it was made, in metres. */
  get position() {
    return this.measure().linear.x;
  }
};
var FixedJoint = class extends SixDofJoint {
  constructor(options) {
    super({ ...options, linear: ["locked", "locked", "locked"], angular: ["locked", "locked", "locked"] });
  }
};
var ConeTwistJoint = class extends SixDofJoint {
  constructor(options) {
    const swing = options.swingLimit;
    const aboutY = typeof swing === "number" ? swing : swing?.aboutY;
    const aboutZ = typeof swing === "number" ? swing : swing?.aboutZ;
    super({
      ...options,
      linear: ["locked", "locked", "locked"],
      angular: [motionOf(options.twistLimits), aboutY === void 0 ? "free" : { lower: -aboutY, upper: aboutY }, aboutZ === void 0 ? "free" : { lower: -aboutZ, upper: aboutZ }]
    });
  }
};
var unturned = new Quaternion17();
var targetInverse = new Quaternion17();
var localVelocity = new Vector339();
var TargetJoint = class extends SixDofJoint {
  settings;
  constructor(options) {
    const body = options.body;
    const anchor = options.anchor ?? new Vector339();
    const position = options.position ?? body.pointToWorld(anchor, new Vector339());
    super({
      bodyA: body,
      breakForce: options.breakForce,
      breakTorque: options.breakTorque,
      frameA: { position: anchor, quaternion: unturned },
      frameB: { position, quaternion: options.quaternion ?? body.quaternion },
      linear: ["free", "free", "free"],
      angular: ["free", "free", "free"]
    });
    this.settings = {
      frequency: options.frequency ?? 5,
      turnFrequency: options.turnFrequency,
      dampingRatio: options.dampingRatio ?? 1,
      maxForce: options.maxForce ?? Infinity,
      maxTorque: options.maxTorque ?? Infinity,
      turns: options.turns ?? true
    };
    this.applySettings();
  }
  /** Where the anchor is pulled to and how the body is turned, in world space. */
  get target() {
    return this.frameB;
  }
  /** How fast it springs to the target, in Hz; 0 lets the body go. */
  get frequency() {
    return this.settings.frequency;
  }
  set frequency(frequency) {
    this.settings.frequency = frequency;
    this.applySettings();
  }
  /**
   * Moves the target: where to pull the anchor to, how to turn the body, and how fast the target
   * itself is moving, which the body is pulled to match so that it keeps up instead of lagging.
   */
  setTarget(position, quaternion, velocity) {
    this.frameB.position.copy(position);
    if (quaternion)
      this.frameB.quaternion.copy(quaternion);
    if (velocity)
      localVelocity.copy(velocity).applyQuaternion(targetInverse.copy(this.frameB.quaternion).invert());
    else
      localVelocity.set(0, 0, 0);
    for (let index = 0; index < 3; index++) {
      const drive = this.linearDrives[index];
      if (drive)
        drive.targetVelocity = localVelocity.getComponent(index);
    }
  }
  applySettings() {
    const { frequency, turnFrequency, dampingRatio, maxForce, maxTorque, turns } = this.settings;
    for (let index = 0; index < 3; index++) {
      const targetVelocity = this.linearDrives[index]?.targetVelocity ?? 0;
      this.linearDrives[index] = frequency > 0 ? { targetPosition: 0, targetVelocity, frequency, dampingRatio, maxForce } : void 0;
    }
    this.orientationDrive = frequency > 0 && turns ? { target: new Quaternion17(), frequency: turnFrequency ?? frequency, dampingRatio, maxTorque } : void 0;
  }
};

// pkg-core/package/dist/colliders/HeightfieldCollider.js
import { BufferAttribute, BufferGeometry as BufferGeometry3, Vector3 as Vector340 } from "three";
var cornerScratch4 = new Vector340();
var HeightfieldCollider = class extends Collider {
  shape = "heightfield";
  rows;
  columns;
  /** Distance between neighbouring columns, along x. */
  cellSize;
  /** Distance between neighbouring rows, along z. */
  cellDepth;
  thickness;
  heights;
  lowest;
  highest;
  constructor(options) {
    super(options);
    const rows = options.heights.length;
    const columns = options.heights[0]?.length ?? 0;
    if (rows < 2 || columns < 2)
      throw new RangeError(`a heightfield needs at least 2 rows and 2 columns, got ${rows} by ${columns}`);
    if (options.heights.some((row) => row.length !== columns))
      throw new RangeError("every row of a heightfield needs the same number of columns");
    if (!(options.cellSize > 0))
      throw new RangeError(`cellSize must be positive, got ${options.cellSize}`);
    if (options.cellDepth !== void 0 && !(options.cellDepth > 0))
      throw new RangeError(`cellDepth must be positive, got ${options.cellDepth}`);
    this.rows = rows;
    this.columns = columns;
    this.cellSize = options.cellSize;
    this.cellDepth = options.cellDepth ?? options.cellSize;
    this.thickness = options.thickness ?? 1;
    if (!(this.thickness >= 0))
      throw new RangeError(`thickness must not be negative, got ${this.thickness}`);
    this.heights = Float64Array.from(options.heights.flat());
    if (!this.heights.every(Number.isFinite))
      throw new RangeError("heights must be finite numbers");
    this.lowest = Math.min(...this.heights);
    this.highest = Math.max(...this.heights);
  }
  /** Width along x, from the first column to the last. */
  get width() {
    return (this.columns - 1) * this.cellSize;
  }
  /** Depth along z, from the first row to the last. */
  get depth() {
    return (this.rows - 1) * this.cellDepth;
  }
  get boundingRadius() {
    return Math.hypot(this.width / 2, this.depth / 2, Math.max(Math.abs(this.lowest - this.thickness), Math.abs(this.highest)));
  }
  /** The height stored for a grid point. */
  heightAt(row, column) {
    return this.heights[row * this.columns + column];
  }
  /** Writes the grid point in the collider's frame. */
  pointAt(row, column, target) {
    return target.set(column * this.cellSize - this.width / 2, this.heightAt(row, column), row * this.cellDepth - this.depth / 2);
  }
  /** The surface's height above the point (`localX`, `localZ`) of the collider's frame, or undefined off the grid. */
  surfaceHeight(localX, localZ) {
    const column = (localX + this.width / 2) / this.cellSize;
    const row = (localZ + this.depth / 2) / this.cellDepth;
    if (column < 0 || row < 0 || column > this.columns - 1 || row > this.rows - 1)
      return void 0;
    const cellColumn = Math.min(Math.floor(column), this.columns - 2);
    const cellRow = Math.min(Math.floor(row), this.rows - 2);
    const across3 = column - cellColumn;
    const along = row - cellRow;
    const nearCorner = this.heightAt(cellRow, cellColumn);
    const farCorner = this.heightAt(cellRow + 1, cellColumn + 1);
    if (along >= across3)
      return nearCorner + across3 * (farCorner - this.heightAt(cellRow + 1, cellColumn)) + along * (this.heightAt(cellRow + 1, cellColumn) - nearCorner);
    return nearCorner + across3 * (this.heightAt(cellRow, cellColumn + 1) - nearCorner) + along * (farCorner - this.heightAt(cellRow, cellColumn + 1));
  }
  /**
   * @internal Calls `visit` with the corners, in the collider's frame and wound anticlockwise seen
   * from above, of every triangle of the cells that a box spanning `minimum` to `maximum` in the
   * collider's frame stands over and reaches down to, with the bit mask of the triangle's edges
   * that may push on their own (see `isActiveEdge`).
   */
  forEachTriangleIn(minimum, maximum, visit) {
    if (minimum.y > this.highest)
      return;
    const firstColumn = Math.max(0, Math.floor((minimum.x + this.width / 2) / this.cellSize));
    const lastColumn = Math.min(this.columns - 2, Math.floor((maximum.x + this.width / 2) / this.cellSize));
    const firstRow = Math.max(0, Math.floor((minimum.z + this.depth / 2) / this.cellDepth));
    const lastRow = Math.min(this.rows - 2, Math.floor((maximum.z + this.depth / 2) / this.cellDepth));
    const near = new Vector340();
    const across3 = new Vector340();
    const along = new Vector340();
    const far = new Vector340();
    const normal = new Vector340();
    for (let row = firstRow; row <= lastRow; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        this.pointAt(row, column, near);
        this.pointAt(row, column + 1, across3);
        this.pointAt(row + 1, column, along);
        this.pointAt(row + 1, column + 1, far);
        if (minimum.y > Math.max(near.y, across3.y, along.y, far.y))
          continue;
        triangleNormal2(near, along, far, normal);
        visit(near, along, far, edgeMask(normal, [near, along, far], [this.optionalPoint(row, column - 1), this.optionalPoint(row + 2, column + 1), this.optionalPoint(row, column + 1)]));
        triangleNormal2(near, far, across3, normal);
        visit(near, far, across3, edgeMask(normal, [near, far, across3], [this.optionalPoint(row + 1, column), this.optionalPoint(row + 1, column + 2), this.optionalPoint(row - 1, column)]));
      }
    }
  }
  /** The grid point, or undefined off the grid. */
  optionalPoint(row, column) {
    if (row < 0 || column < 0 || row >= this.rows || column >= this.columns)
      return void 0;
    return this.pointAt(row, column, new Vector340());
  }
  /**
   * The surface as triangles in the collider's frame, the same ones it collides as, with normals:
   * to draw the terrain exactly where things roll on it.
   */
  toGeometry() {
    const positions = new Float32Array(3 * this.rows * this.columns);
    const point2 = new Vector340();
    for (let row = 0; row < this.rows; row++) {
      for (let column = 0; column < this.columns; column++)
        this.pointAt(row, column, point2).toArray(positions, 3 * (row * this.columns + column));
    }
    const indices = [];
    for (let row = 0; row + 1 < this.rows; row++) {
      for (let column = 0; column + 1 < this.columns; column++) {
        const near = row * this.columns + column;
        const across3 = near + 1;
        const along = near + this.columns;
        const far = along + 1;
        indices.push(near, along, far, near, far, across3);
      }
    }
    const geometry = new BufferGeometry3().setAttribute("position", new BufferAttribute(positions, 3)).setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  bounds(pose, target) {
    target.makeEmpty();
    for (const cornerX of [-this.width / 2, this.width / 2]) {
      for (const cornerY of [this.lowest - this.thickness, this.highest]) {
        for (const cornerZ of [-this.depth / 2, this.depth / 2])
          target.expandByPoint(cornerScratch4.set(cornerX, cornerY, cornerZ).applyMatrix3(pose.rotation).add(pose.position));
      }
    }
    return target;
  }
  massProperties() {
    return void 0;
  }
};
function triangleNormal2(first, second, third, target) {
  return target.subVectors(second, first).cross(cornerScratch4.subVectors(third, first)).normalize();
}
function edgeMask(normal, corners, neighbourCorners) {
  let mask = 0;
  for (let edge = 0; edge < 3; edge++) {
    if (isActiveEdge(normal, corners[edge], corners[(edge + 1) % 3], neighbourCorners[edge]))
      mask |= 1 << edge;
  }
  return mask;
}
export {
  BaseJoint,
  Body,
  BoxCollider,
  CapsuleCollider,
  Collider,
  ConeCollider,
  ConeTwistJoint,
  ConvexCollider,
  CylinderCollider,
  DEFAULT_CELLS_ALONG_LONGEST_SIDE,
  DEFAULT_DENSITY,
  DistanceJoint,
  EulerError,
  FixedJoint,
  HeightfieldCollider,
  HingeJoint,
  InvalidMassError,
  InvalidMeshError,
  JavaScriptBackend,
  MassProperties,
  PlaneCollider,
  ROUND_ROLLING_RESISTANCE,
  SixDofJoint,
  SliderJoint,
  SphereCollider,
  TargetJoint,
  Voxels,
  World,
  analyzeTopology,
  fitCollider,
  forEachTriangle,
  geometryOfObject
};
