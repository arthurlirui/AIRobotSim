// MuJoCo Playground — headless browser verification (puppeteer).
//
// Drives the real page in headless Chromium with WebGL enabled, walks all
// three scenes, and captures a screenshot of each into docs/screenshots/.
// Exposed for pixel-diff verification (scripts/verify_shots style) and as
// the source of README imagery. Requires puppeteer; resolved from this
// demo's node_modules or the sibling Robot-Arm-Simulator install.
//
// Usage:
//   node scripts/verify_ui.cjs            # screenshots + assertions
//
// Exits non-zero on any page error or failed assertion.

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

let puppeteer;
try {
  puppeteer = require('puppeteer');
} catch {
  // reuse the sibling demo's install rather than shipping our own copy
  puppeteer = require(require.resolve('puppeteer', {
    paths: [resolve(__dirname, '..', '..', 'Robot-Arm-Simulator')],
  }));
}

const ROOT = resolve(__dirname, '..');
const PORT = 8011;
const URL = `http://127.0.0.1:${PORT}/`;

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
  const outDir = resolve(ROOT, 'docs', 'screenshots');
  mkdirSync(outDir, { recursive: true });

  const errors = [];
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle',
      '--enable-webgl', '--window-size=1280,720'],
  });
  let failed = false;
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => { errors.push(e.message); console.error('PAGE_ERROR', e.message); });
    await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
    await waitForReady(page);

    // let the pushbot settle, then screenshot
    await new Promise((r) => setTimeout(r, 2500));
    const scenes = [
      ['pushbot', 'Push Bot'],
      ['arm', 'Arm & Blocks'],
      ['tower', 'Block Tower'],
    ];
    for (const [id, label] of scenes) {
      if (id !== 'pushbot') {
        await page.evaluate((l) => {
          const btn = [...document.querySelectorAll('#scene-tabs button')]
            .find((b) => b.textContent === l);
          if (btn) btn.click();
        }, label);
        await new Promise((r) => setTimeout(r, 2500));
      }
      const before = await page.evaluate(() => ({
        time: document.getElementById('v-time')?.textContent,
        contacts: document.getElementById('v-contacts')?.textContent,
      }));
      await page.screenshot({ path: resolve(outDir, `${id}.png`) });
      console.log(`[ok] ${id}: time=${before.time} contacts=${before.contacts} -> docs/screenshots/${id}.png`);
    }

    // sim-time must advance while running
    const t1 = await page.evaluate(() => document.getElementById('v-time')?.textContent);
    await new Promise((r) => setTimeout(r, 1200));
    const t2 = await page.evaluate(() => document.getElementById('v-time')?.textContent);
    const advancing = parseFloat(t2) > parseFloat(t1);
    console.log(`time advancing: ${advancing} (${t1} -> ${t2})`);
    if (!advancing) failed = true;

    // pause/resume must stop the clock
    await page.click('#b-pause');
    const p1 = await page.evaluate(() => document.getElementById('v-time')?.textContent);
    await new Promise((r) => setTimeout(r, 1000));
    const p2 = await page.evaluate(() => document.getElementById('v-time')?.textContent);
    const paused = p1 === p2;
    console.log(`pause holds time: ${paused} (${p1} vs ${p2})`);
    if (!paused) failed = true;

    // reset must rewind it
    await page.click('#b-pause'); // resume
    await page.click('#b-reset');
    await new Promise((r) => setTimeout(r, 300)); // let a tick re-render the HUD
    const t0 = await page.evaluate(() => document.getElementById('v-time')?.textContent);
    console.log(`reset rewinds time: ${parseFloat(t0) < 1.0} (${t0})`);
    if (parseFloat(t0) >= 1.0) failed = true;

    // mouse-grab drag must shove the pushbot over (scene is back on Push Bot)
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('#scene-tabs button')]
        .find((b) => b.textContent === 'Push Bot');
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 1500));
    // switch the assist off so a hard shove actually topples the robot
    await page.evaluate(() => {
      const b = document.getElementById('b-assist');
      if (b.textContent === 'ON') b.click();
    });
    await new Promise((r) => setTimeout(r, 300));
    const center = await page.evaluate(() => {
      const r = document.querySelector('#app canvas').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    // drag from the robot's torso area sharply to the left
    await page.mouse.move(center.x, center.y - 40);
    await page.mouse.down();
    for (let i = 1; i <= 10; i += 1) {
      await page.mouse.move(center.x - i * 45, center.y - 40 + i * 6);
      await new Promise((r) => setTimeout(r, 40));
    }
    await page.mouse.up();
    await new Promise((r) => setTimeout(r, 2500));
    const tilt = await page.evaluate(() => window.__sim.torsoTiltDeg());
    console.log(`drag shove tilts robot: ${tilt > 30} (${tilt.toFixed(0)} deg)`);
    if (!(tilt > 30)) failed = true;
  } finally {
    await browser.close();
    stopServer();
  }

  if (errors.length) failed = true;
  console.log(failed ? 'VERIFY FAILED' : 'VERIFY OK');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
