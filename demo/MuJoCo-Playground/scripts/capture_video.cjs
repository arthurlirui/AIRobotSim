// MuJoCo Playground — deterministic video capture (pairs with sim/timeline.js).
//
// ?capture=1 freezes the realtime loop; window.__setTime(t) advances the
// scripted timeline deterministically and renders exactly one frame. This
// script steps t at the requested fps, screenshots each frame into
// output_demos/frames/, and scripts/assemble_video.py muxes them into an
// mp4v mp4 (the site pipeline transcodes to H.264).
//
// Usage:
//   node scripts/capture_video.cjs            # 34 s @ 24 fps (CAP_TOTAL)
//   node scripts/capture_video.cjs --fps 30
//
// Physics source of truth: sim/test/headless.mjs asserts the very timeline
// this script records (assisted recovery, unassisted topple, arm sweep,
// Jenga yank).

const { spawn, spawnSync } = require('node:child_process');
const { mkdirSync, rmSync } = require('node:fs');
const { resolve } = require('node:path');

let puppeteer;
try {
  puppeteer = require('puppeteer');
} catch {
  puppeteer = require(require.resolve('puppeteer', {
    paths: [resolve(__dirname, '..', '..', 'Robot-Arm-Simulator')],
  }));
}

const ROOT = resolve(__dirname, '..');
const PORT = 8014;
const URL = `http://127.0.0.1:${PORT}/?capture=1`;
const FPS = Number(process.argv.includes('--fps') ? process.argv[process.argv.indexOf('--fps') + 1] : 24);

// Windows 上 child.kill() 只能杀到直接子进程，node 孙进程会变成占着端口的
// 僵尸服务器（taskkill 整树强杀，其他平台退回 kill）
function stopServerTree(child) {
  if (process.platform === 'win32' && child.pid) {
    try {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      return;
    } catch { /* fall through */ }
  }
  child.kill();
}

function startServer() {
  const child = spawn(process.execPath, [resolve(ROOT, 'scripts', 'serve.mjs')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
    detached: false,
  });
  return () => stopServerTree(child);
}

async function waitForReady(page) {
  for (let i = 0; i < 100; i += 1) {
    if (await page.evaluate(() => window.__ready === true)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('page did not reach __ready within 20s');
}

(async () => {
  const stopServer = startServer();
  const outDir = resolve(ROOT, 'output_demos', 'frames');
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const errors = [];
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle',
      '--enable-webgl', '--window-size=1280,720'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => { errors.push(e.message); console.error('PAGE_ERROR', e.message); });
    await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
    await waitForReady(page);

    const duration = await page.evaluate(() => window.__duration);
    const nFrames = Math.round(duration * FPS);
    console.log(`capturing ${nFrames} frames @ ${FPS} fps (${duration}s) -> ${outDir}`);
    const t0 = Date.now();
    for (let i = 0; i < nFrames; i += 1) {
      const t = i / FPS;
      await page.evaluate((tt) => window.__setTime(tt), t);
      await page.screenshot({
        path: resolve(outDir, `f${String(i).padStart(5, '0')}.jpg`),
        type: 'jpeg', quality: 92,
      });
      if (i % 120 === 0 || i === nFrames - 1) {
        console.log(`  frame ${i + 1}/${nFrames} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
      }
    }
    console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  } finally {
    await browser.close();
    stopServer();
  }

  if (errors.length) {
    console.error(`page errors: ${errors.slice(0, 4).join(' | ')}`);
    process.exit(1);
  }
})().catch((e) => { console.error(e); process.exit(1); });
