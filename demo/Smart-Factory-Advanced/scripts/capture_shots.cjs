// Smart Factory Twin — deterministic screenshot capture.
// Loads the demo in ?capture=1 mode, drives window.__setTime(t), and saves
// the README interface screenshots into docs/screenshots/.
//
// Usage: node scripts/capture_shots.cjs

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
// Reuse the puppeteer install from the sibling Robot-Arm-Simulator project.
const puppeteer = require('../../Robot-Arm-Simulator/node_modules/puppeteer');

const ROOT = resolve(__dirname, '..');
const PORT = 8235;
const URL = `http://127.0.0.1:${PORT}/?capture=1`;

// [output name, timeline time]
const SHOTS = [
  ['desktop-overview', 12],
  ['desktop-pick-and-place', 26],
  ['desktop-agv-logistics', 58],
  ['dashboard-telelemetry', 96],
];

function startServer() {
  const child = spawn(process.execPath, [resolve(ROOT, 'scripts', 'serve.mjs')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
    detached: false,
  });
  return () => stopServerTree(child);
}

(async () => {
  const stopServer = startServer();
  const outDir = resolve(ROOT, 'docs', 'screenshots');
  mkdirSync(outDir, { recursive: true });

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle', '--enable-webgl', '--window-size=1280,720'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error('PAGE_ERROR', e.message));
    await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
    for (let i = 0; i < 100 && !(await page.evaluate(() => window.__ready === true)); i += 1) {
      await new Promise((r) => setTimeout(r, 200));
    }

    for (const [name, t] of SHOTS) {
      await page.evaluate((tt) => {
        window.__setTime(tt);
        // Refresh the HUD immediately so the panels match the frame.
        for (let k = 0; k < 8; k += 1) window.__setTime(tt + k * 0.01);
      }, t);
      await page.screenshot({ path: resolve(outDir, `${name}.png`) });
      console.log('saved', name, 'at t =', t);
    }

    // Fault-injection shot: trigger the alarm, advance, capture.
    await page.evaluate(() => {
      document.getElementById('btn-fault').click();
      window.__setTime(120);
      for (let k = 0; k < 8; k += 1) window.__setTime(120 + k * 0.01);
    });
    await page.screenshot({ path: resolve(outDir, 'desktop-fault-alarm.png') });
    console.log('saved desktop-fault-alarm at t = 120');
  } finally {
    await browser.close();
    stopServer();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
