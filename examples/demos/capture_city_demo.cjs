// Three.js 动态城市 demo —— 逐帧确定性截屏（配 make_threejs_city_demo.py）。
//
// 页面暴露 window.__setTime(t)：冻结自动播放并渲染 sim-time t 的一帧。
// 本脚本按 fps 逐帧推进 t 并截屏，产出可直接用 cv2 合成视频的 JPEG 序列。
//
// 用法（NODE_PATH 指向 city-shot 的 node_modules 以复用 puppeteer）：
//   NODE_PATH=/home/pz03-b-003-pcl/tools/city-shot/node_modules \
//     node capture_city_demo.cjs <URL> <输出目录> [总秒数] [fps]
const puppeteer = require('puppeteer');
const { mkdirSync } = require('node:fs');
const { resolve } = require('node:path');

const url = process.argv[2];
const outDir = resolve(process.argv[3] ?? '.');
const totalSec = Number(process.argv[4] ?? 38);
const fps = Number(process.argv[5] ?? 24);
if (!url) { console.error('usage: node capture_city_demo.cjs <URL> <outDir> [sec] [fps]'); process.exit(1); }
mkdirSync(outDir, { recursive: true });

const nFrames = Math.round(totalSec * fps);

(async () => {
const browser = await puppeteer.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle',
         '--enable-webgl', '--window-size=1280,720'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('PAGE_ERROR', e.message));

await page.goto(url, { waitUntil: 'load', timeout: 60000 });
// 等 importmap 模块加载 + 首帧渲染完成
await page.waitForFunction('window.__ready === true', { timeout: 60000 });
console.log(`capturing ${nFrames} frames @ ${fps} fps -> ${outDir}`);

const t0 = Date.now();
for (let i = 0; i < nFrames; i++) {
  const t = i / fps;
  await page.evaluate((tt) => window.__setTime(tt), t);
  await page.screenshot({
    path: resolve(outDir, `f${String(i).padStart(5, '0')}.jpg`),
    type: 'jpeg', quality: 92,
  });
  if (i % 96 === 0 || i === nFrames - 1)
    console.log(`  frame ${i + 1}/${nFrames} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
await browser.close();
console.log('ALL_DONE');
})().catch((e) => { console.error(e); process.exit(1); });
