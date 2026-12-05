/* 对本地站点截屏验证：hero / 视频墙 / 在线体验 / 整页滚动
 * 运行：NODE_PATH=/home/pz03-b-003-pcl/tools/city-shot/node_modules node scripts/screenshot_check.mjs
 */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire("/home/pz03-b-003-pcl/tools/city-shot/node_modules/");
const puppeteer = require("puppeteer");

const OUT = "/tmp/site-shots";
mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--use-gl=angle", "--enable-unsafe-swiftshader", "--window-size=1440,900"],
  defaultViewport: { width: 1440, height: 900 },
});

const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));

await page.goto("http://localhost:3100/", { waitUntil: "networkidle0", timeout: 60000 });
// 等 WebGL 首帧
await new Promise((r) => setTimeout(r, 3500));
await page.screenshot({ path: `${OUT}/1-hero.png` });

for (const [name, sel] of [
  ["2-videos", "#videos"],
  ["3-demo", "#demo"],
  ["4-pipeline", "#pipeline"],
]) {
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView(), sel);
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

// 打开一个视频弹层
await page.evaluate(() => document.querySelector("#videos button")?.click());
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: `${OUT}/5-modal.png` });

const webgl = await page.evaluate(() => {
  const c = document.querySelector("canvas");
  return c ? { w: c.width, h: c.height } : null;
});

console.log("canvas:", JSON.stringify(webgl));
console.log("errors:", errors.length ? errors.slice(0, 8).join("\n") : "none");
await browser.close();
