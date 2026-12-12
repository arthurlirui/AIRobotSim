// Smart Factory — headless smoke test + screenshots.
//
// Verifies the demo end-to-end in a real Chromium (unthrottled rAF):
//   1. scene boots without errors and stats go live
//   2. InstancedMesh mode keeps draw calls low
//   3. individual-mesh mode explodes draw calls (the point of the comparison)
//   4. the instance-count slider rebuilds the field live
//   5. the particle toggle flips state
// Also saves two screenshots to docs/screenshots/.
//
// Usage: node scripts/smoke_test.cjs
// Puppeteer is borrowed from ../Robot-Arm-Simulator to avoid a second install.

const { spawn, spawnSync } = require('node:child_process');

// Windows 上 child.kill() 只能杀到直接子进程，node 孙进程会变成占着端口的
// 僵尸服务器（taskkill 整树强杀，其他平台退回 kill）
function stopServerTree(child) {
  if (process.platform === "win32" && child.pid) {
    try {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      return;
    } catch { /* fall through */ }
  }
  child.kill();
}
const { mkdirSync } = require('node:fs');
const { resolve } = require('node:path');
const puppeteer = require(resolve(__dirname, '..', '..', 'Robot-Arm-Simulator', 'node_modules', 'puppeteer'));

const ROOT = resolve(__dirname, '..');
const PORT = 5199;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = resolve(ROOT, 'docs', 'screenshots');

function startServer() {
  const child = spawn(process.execPath, [resolve(ROOT, 'scripts', 'serve.mjs')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
    detached: false,
  });
  return () => stopServerTree(child);
}

const readStats = (page) =>
  page.evaluate(() => ({
    fps: Number(document.getElementById('fps').textContent),
    calls: Number(document.getElementById('calls').textContent),
    tris: Number(document.getElementById('tris').textContent.replace(/,/g, '')),
    count: Number(document.getElementById('count-label').textContent),
    bootErrorVisible: !document.getElementById('boot-error').hidden,
    canvasPresent: !!document.querySelector('#app canvas'),
  }));

// Poll until the stats panel refreshes past `prev.calls`, or time out.
async function waitFreshStats(page, prev, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const next = await readStats(page);
    if (next.calls > 0 && (next.calls !== prev.calls || next.tris !== prev.tris)) return next;
    if (Date.now() > deadline) return next;
  }
}

let failures = 0;
function check(name, ok, detail) {
  console.log(`${ok ? '[pass]' : '[FAIL]'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

(async () => {
  const stopServer = startServer();
  mkdirSync(SHOT_DIR, { recursive: true });
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--enable-webgl',
      '--window-size=1280,720',
    ],
  });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    await page.goto(URL, { waitUntil: 'load', timeout: 60000 });

    // 1. Boot: stats must go live (rAF running) with no page errors.
    // Number('--') is NaN, which JSON-serializes to null — treat both as "not live".
    const deadline = Date.now() + 15000;
    let stats = await readStats(page);
    while ((!Number.isFinite(stats.fps) || !stats.calls) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 400));
      stats = await readStats(page);
    }
    check('boots with canvas and live stats', stats.canvasPresent && stats.calls > 0 && !stats.bootErrorVisible,
      `fps=${stats.fps} calls=${stats.calls} tris=${stats.tris}`);
    check('no page errors', pageErrors.length === 0, pageErrors.join('; '));

    // 2. Instanced mode: 1200 tanks in ~2 draw calls for the field.
    const instanced = await waitFreshStats(page, { calls: 0, tris: 0 });
    check('instanced mode keeps draw calls low', instanced.calls < 120,
      `calls=${instanced.calls} @ ${instanced.count} instances`);
    await page.screenshot({ path: resolve(SHOT_DIR, 'smart-factory-instanced.png'), type: 'png' });
    console.log('[shot] smart-factory-instanced.png');

    // 3. Individual meshes: draw calls must scale with instance count.
    await page.click('#btn-meshes');
    const meshes = await waitFreshStats(page, instanced);
    check('mesh mode scales draw calls up', meshes.calls >= instanced.count * 2,
      `calls=${meshes.calls} vs instanced ${instanced.calls} @ ${meshes.count} instances`);
    await page.screenshot({ path: resolve(SHOT_DIR, 'smart-factory-meshes.png'), type: 'png' });
    console.log('[shot] smart-factory-meshes.png');

    // 4. Back to instanced + max slider: field rebuilds with more triangles.
    await page.click('#btn-instanced');
    const backInstanced = await waitFreshStats(page, meshes);
    check('switching back restores low draw calls', backInstanced.calls < 120,
      `calls=${backInstanced.calls}`);
    await page.evaluate(() => {
      const slider = document.getElementById('count');
      slider.value = '5000';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const maxed = await waitFreshStats(page, backInstanced);
    check('slider rebuilds field at 5000 instances', maxed.count === 5000 && maxed.tris > backInstanced.tris,
      `tris ${backInstanced.tris} -> ${maxed.tris}, calls=${maxed.calls}`);
    await page.screenshot({ path: resolve(SHOT_DIR, 'smart-factory-5000-instanced.png'), type: 'png' });
    console.log('[shot] smart-factory-5000-instanced.png');

    // 5. Particle toggle flips the button state.
    await page.click('#btn-particles');
    const offText = await page.$eval('#btn-particles', (el) => el.textContent);
    await page.click('#btn-particles');
    const onText = await page.$eval('#btn-particles', (el) => el.textContent);
    check('particle toggle flips Off/On', offText === 'Off' && onText === 'On',
      `${offText} -> ${onText}`);

    console.log(failures === 0 ? 'ALL_PASS' : `${failures} FAILURE(S)`);
    process.exitCode = failures === 0 ? 0 : 1;
  } finally {
    await browser.close();
    stopServer();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
