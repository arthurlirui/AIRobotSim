// Browser end-to-end smoke: loads ?e2e=1 (auto: sample aerial → reconstruct →
// build), then reports window.__E2E__ and any page errors.
//
// Puppeteer is resolved from the sibling Robot-Arm-Simulator demo (which
// keeps it as a devDependency) so City-Online itself stays dependency-free.
//
//   node scripts/e2e.mjs            [port]

import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let puppeteer;
try {
  puppeteer = require('puppeteer');
} catch {
  puppeteer = require(
    resolve(here, '../../Robot-Arm-Simulator/node_modules/puppeteer')
  );
}

const port = Number(process.argv[2] || 4173);
const url = `http://127.0.0.1:${port}/?e2e=1`;

const browser = await puppeteer.launch({
  headless: true,
  // same flags as demo/Robot-Arm-Simulator's capture pipeline — plain
  // swiftshader fails to create a WebGL context on this Chrome build
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle',
    '--enable-webgl', '--window-size=1440,900'],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

  // wait for the pipeline result (reconstruction is CPU-side, allow 60s)
  await page.waitForFunction(() => window.__E2E__ !== undefined, { timeout: 60000 });
  const result = await page.evaluate(() => window.__E2E__);

  const pipelineLog = await page.evaluate(() => {
    const el = document.getElementById('pipeline-log');
    return el ? el.textContent.trim() : '';
  });

  // ------------------------------------------------ edit-layer assertions:
  // select a building, change its height through the inspector descriptor,
  // then verify undo/redo round-trips the model + mesh.
  const editResult = await page.evaluate(() => {
    const dbg = window.__cityDebug;
    const { editor, history } = dbg;
    const model = dbg.model;
    const b = model.buildings[0];
    if (!b) return { ok: false, error: 'no buildings to edit' };
    const before = b.heightM;

    editor.selectEntity('building', b.id);
    const desc = editor.describeSelection();
    if (!desc || desc.type !== 'building') return { ok: false, error: 'selection failed' };

    const target = before + 17;
    desc.onHeight(target, true); // live=false + commit
    const afterEdit = model.buildings[0].heightM;
    if (afterEdit !== target) return { ok: false, error: `height not applied (${afterEdit})` };

    history.undo();
    const afterUndo = model.buildings[0].heightM;
    if (afterUndo !== before) return { ok: false, error: `undo failed (${afterUndo})` };

    history.redo();
    const afterRedo = model.buildings[0].heightM;
    if (afterRedo !== target) return { ok: false, error: `redo failed (${afterRedo})` };

    // serialization round-trip via the persistence path
    const json = JSON.stringify({
      version: 1,
      name: 'x',
      extentM: model.extentM,
      mpp: model.mpp,
      buildings: model.buildings,
      roads: model.roads,
      trees: model.trees,
      blocks: model.blocks,
      waters: model.waters,
    });
    return { ok: true, roundTripKB: Math.round(json.length / 1024) };
  });

  // ------------------------------------------------ visual proof
  await new Promise((r) => setTimeout(r, 2500)); // let the fps counter tick
  await page.screenshot({ path: new URL('../docs/screenshots/e2e-city.png', import.meta.url).pathname.replace(/^\//, '') });

  console.log('E2E result:', JSON.stringify(result, null, 2));
  console.log('edit layer:', JSON.stringify(editResult));
  console.log('pipeline log:\n' + pipelineLog);
  const fps2 = await page.evaluate(() => document.getElementById('stat-fps').textContent);
  console.log('fps readout:', fps2);
  if (pageErrors.length) console.log('page errors:', pageErrors);
  if (consoleErrors.length) console.log('console errors:', consoleErrors.slice(0, 10));

  const ok =
    result &&
    result.ok &&
    result.buildings > 5 &&
    result.roads > 3 &&
    result.trees > 10 &&
    result.blocks > 0 &&
    editResult &&
    editResult.ok &&
    pageErrors.length === 0;

  console.log(ok ? '\n[e2e] PASS' : '\n[e2e] FAIL');
  process.exitCode = ok ? 0 : 1;
} finally {
  await browser.close();
}
