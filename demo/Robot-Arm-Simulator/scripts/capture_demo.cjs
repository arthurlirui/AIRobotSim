// Robot Arm Simulator — deterministic frame capture (pairs with src/demo_timeline.js).
//
// The page exposes window.__setTime(t) in ?capture=1 mode: it freezes autoplay,
// applies the demo timeline at sim-time t, advances every subsystem and renders
// exactly one frame. This script steps t at a fixed fps and screenshots each
// frame, producing a JPEG sequence that scripts/assemble_demo.py turns into an
// mp4. --shots also saves the five README interface screenshots.
//
// Usage:
//   node scripts/capture_demo.cjs --shots            # 5 UI screenshots -> docs/screenshots/
//   node scripts/capture_demo.cjs --video [sec fps]  # frame sequence -> output_demos/frames/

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
const { mkdirSync, copyFileSync } = require('node:fs');
const { resolve } = require('node:path');
const puppeteer = require('puppeteer');

const ROOT = resolve(__dirname, '..');
const args = process.argv.slice(2);
const mode = args.includes('--shots') ? 'shots' : 'video';
const themeIndex = args.indexOf('--theme');
const theme = themeIndex >= 0 ? args[themeIndex + 1] : null;
const numericArgs = args.filter((a, i) => !a.startsWith('--') && i !== themeIndex + 1);
const totalSec = Number(numericArgs[0]) || 40;
const fps = Number(numericArgs[1]) || 24;
const suffix = theme ? `-${theme}` : '';
const PORT = 8123;
const URL = `http://127.0.0.1:${PORT}/?capture=1${theme ? `&theme=${theme}` : ''}`;

// [output name, timeline time, learning step or null]
const SHOTS = [
  ['desktop-workbench', 3.0, null],
  ['desktop-ik-control', 18.5, null],
  ['desktop-grab-task', 28.5, null],
  ['desktop-sensor-monitor', 37.0, null],
  ['desktop-kinematics-learning', 37.0, 8],
];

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
  const outDir = mode === 'shots'
    ? resolve(ROOT, 'docs', 'screenshots')
    : resolve(ROOT, 'output_demos', 'frames');
  mkdirSync(outDir, { recursive: true });

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle',
      '--enable-webgl', '--window-size=1280,720'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error('PAGE_ERROR', e.message));
    await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
    await waitForReady(page);

    if (mode === 'shots') {
      for (const [name, t, learningStep] of SHOTS) {
        await page.evaluate((tt) => window.__setTime(tt), t);
        if (learningStep != null) {
          await page.evaluate((step) => window.__showLearning(step), learningStep);
          await page.evaluate((tt) => window.__setTime(tt + 0.05), t);
        }
        await page.screenshot({ path: resolve(outDir, `${name}${suffix}.png`), type: 'png' });
        console.log(`[shot] ${name}${suffix}.png @ t=${t}s`);
      }
      // Poster for the project site: mid pick-and-place frame.
      mkdirSync(resolve(ROOT, 'output_demos'), { recursive: true });
      await page.evaluate(() => window.__setTime(28.5));
      await page.screenshot({ path: resolve(ROOT, 'output_demos', 'robot-arm-poster.jpg'), type: 'jpeg', quality: 92 });
      console.log('[shot] robot-arm-poster.jpg');
    } else {
      const nFrames = Math.round(totalSec * fps);
      console.log(`capturing ${nFrames} frames @ ${fps} fps -> ${outDir}`);
      const t0 = Date.now();
      for (let i = 0; i < nFrames; i += 1) {
        const t = i / fps;
        await page.evaluate((tt) => window.__setTime(tt), t);
        await page.screenshot({
          path: resolve(outDir, `f${String(i).padStart(5, '0')}.jpg`),
          type: 'jpeg', quality: 92,
        });
        if (i % 120 === 0 || i === nFrames - 1) {
          console.log(`  frame ${i + 1}/${nFrames} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
        }
      }
      console.log('ALL_DONE');
    }
  } finally {
    await browser.close();
    stopServer();
  }
})().catch((e) => { console.error(e); process.exit(1); });
