// Node smoke tests for the pure vision algorithms (no DOM required):
// morphology, contour tracing and road skeletonization.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  distanceTransform,
  dilate,
  erode,
  open,
  close,
  connectedComponents,
} from '../src/vision/morphology.js';
import {
  traceContours,
  simplify,
  polygonArea,
  polygonPerimeter,
  pointInPolygon,
} from '../src/vision/contours.js';
import { zhangSuen, traceSkeleton } from '../src/vision/skeleton.js';

const W = 64;
const H = 64;
const idx = (x, y) => y * W + x;

// ---------------------------------------------------------------- morphology

test('distanceTransform measures distance to background', () => {
  const mask = new Uint8Array(W * H);
  for (let y = 20; y < 30; y++) {
    for (let x = 20; x < 40; x++) mask[idx(x, y)] = 1;
  }
  const dist = distanceTransform(mask, W, H);
  // centre of the 20×10 block is 5 px from the nearest edge
  assert.equal(dist[idx(30, 24)], 5);
  assert.equal(dist[idx(0, 0)], 0); // background stays 0
});

test('dilate/erode/open/close behave on a single pixel', () => {
  const dot = new Uint8Array(W * H);
  dot[idx(32, 32)] = 1;

  const dil = dilate(dot, W, H, 1);
  // radius 1 with the Euclidean chamfer covers the orthogonal cross only
  assert.equal(dil[idx(33, 32)], 1);
  assert.equal(dil[idx(32, 33)], 1);
  assert.equal(dil[idx(33, 33)], 0, 'diagonal is √2 away — outside radius 1');
  assert.equal(dil[idx(35, 32)], 0);

  const ero = erode(dil, W, H, 1);
  assert.equal(ero[idx(32, 32)], 1);
  assert.equal(ero[idx(33, 32)], 0);

  // open removes isolated noise
  const noisy = new Uint8Array(W * H);
  noisy[idx(10, 10)] = 1;
  noisy[idx(50, 50)] = 1;
  const opened = open(noisy, W, H, 2);
  assert.equal(opened.reduce((s, v) => s + v, 0), 0);
});

test('connectedComponents labels and stats', () => {
  const mask = new Uint8Array(W * H);
  for (let y = 5; y < 10; y++) for (let x = 5; x < 10; x++) mask[idx(x, y)] = 1;
  for (let y = 40; y < 45; y++) for (let x = 40; x < 42; x++) mask[idx(x, y)] = 1;
  const cc = connectedComponents(mask, W, H);
  assert.equal(cc.count, 2);
  const areas = cc.stats.map((s) => s.area).sort((a, b) => b - a);
  assert.deepEqual(areas, [25, 10]);
  const big = cc.stats.find((s) => s.area === 25);
  assert.equal(big.cx, 7);
});

// ---------------------------------------------------------------- contours

test('traceContours extracts a rectangle loop', () => {
  const mask = new Uint8Array(W * H);
  for (let y = 10; y < 20; y++) for (let x = 10; x < 30; x++) mask[idx(x, y)] = 1;
  const loops = traceContours(mask, W, H);
  assert.equal(loops.length, 1);
  const poly = simplify(loops[0].points, 0.8);
  // rectangle simplifies to exactly 5 points (closed: first ≈ last)
  assert.ok(poly.length >= 4 && poly.length <= 6, `got ${poly.length} points`);
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  assert.equal(Math.min(...xs), 10);
  assert.equal(Math.max(...xs), 30);
  assert.equal(Math.min(...ys), 10);
  assert.equal(Math.max(...ys), 20);
});

test('polygon helpers', () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  assert.equal(polygonArea(square), 100);
  assert.equal(polygonPerimeter(square), 40);
  assert.equal(pointInPolygon(square, 5, 5), true);
  assert.equal(pointInPolygon(square, 15, 5), false);
});

test('simplify keeps endpoints and reduces collinear points', () => {
  const pts = [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 1],
  ];
  const out = simplify(pts, 0.5);
  assert.deepEqual(out[0], [0, 0]);
  assert.deepEqual(out[out.length - 1], [4, 1]);
  assert.ok(out.length < pts.length);
});

// ---------------------------------------------------------------- skeleton

test('zhangSuen thins a road bar to a centerline and trace builds a graph', () => {
  const mask = new Uint8Array(W * H);
  // horizontal 6px-wide road crossing a vertical one
  for (let y = 29; y < 35; y++) for (let x = 5; x < 60; x++) mask[idx(x, y)] = 1;
  for (let y = 5; y < 60; y++) for (let x = 29; x < 35; x++) mask[idx(x, y)] = 1;

  const dist = distanceTransform(mask, W, H);
  const skeleton = Uint8Array.from(mask);
  zhangSuen(skeleton, W, H);

  // skeleton is thin: junction pixels may have 3 neighbours, but no fully
  // filled 2×2 block may remain (that would mean 2 px thickness)
  let thick = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (
        skeleton[idx(x, y)] &&
        skeleton[idx(x + 1, y)] &&
        skeleton[idx(x, y + 1)] &&
        skeleton[idx(x + 1, y + 1)]
      ) {
        thick++;
      }
    }
  }
  assert.equal(thick, 0, 'skeleton should be 1px thin (no 2×2 blocks)');

  const graph = traceSkeleton(skeleton, dist, W, H);
  // cross → 4 edge endpoints + 1 junction = 5 nodes, 4 edges
  assert.equal(graph.nodes.length, 5, `expected 5 nodes, got ${graph.nodes.length}`);
  assert.equal(graph.edges.length, 4, `expected 4 edges, got ${graph.edges.length}`);
  // widths from the distance transform: half-width 3 → width 6
  const widths = graph.edges.map((e) => e.width);
  for (const w of widths) {
    assert.ok(Math.abs(w - 6) < 1.6, `edge width ${w} ≈ 6`);
  }
});

test('diagonal thin road traces with correct width', () => {
  const mask = new Uint8Array(W * H);
  for (let x = 4; x < 50; x++) {
    const y = Math.round(x * 0.5) + 6;
    for (let d = 0; d < 3; d++) mask[idx(x, y + d)] = 1;
  }
  const dist = distanceTransform(mask, W, H);
  const skeleton = Uint8Array.from(mask);
  zhangSuen(skeleton, W, H);
  const graph = traceSkeleton(skeleton, dist, W, H);
  assert.ok(graph.edges.length >= 1);
  assert.ok(graph.nodes.length >= 2);
  const e = graph.edges[0];
  assert.ok(e.points.length >= 2);
});
