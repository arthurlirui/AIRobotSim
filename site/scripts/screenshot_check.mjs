/* 对本地站点截屏验证：hero / 各区块 / 视频弹层
 * 运行：node scripts/screenshot_check.mjs（依赖 tools/city-shot 的 puppeteer）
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
  ["2-how", "#how"],
  ["3-features", "#features"],
  ["4-videos", "#videos"],
  ["5-demo", "#demo"],
  ["6-pipeline", "#pipeline"],
  ["7-faq", "#faq"],
]) {
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView(), sel);
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

// 打开一个视频弹层（注意：#videos 下第一个 button 是分类筛选，卡片在 .grid 内）
await page.evaluate(() => document.querySelector("#videos .grid button")?.click());
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: `${OUT}/8-modal.png` });
// 验证弹层确实打开（存在 video 元素）
const modalVideo = await page.evaluate(
  () => !!document.querySelector("video[controls]")
);

// 验证分类筛选可用
await page.keyboard.press("Escape");
await new Promise((r) => setTimeout(r, 500));
const filterWorked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll("#videos > div > div.mb-8 button")];
  if (btns.length < 2) return false;
  btns[1].click();
  return new Promise((resolve) =>
    setTimeout(() => {
      resolve(document.querySelectorAll("#videos .grid button").length > 0);
    }, 800)
  );
});

const webgl = await page.evaluate(() => {
  const c = document.querySelector("canvas");
  return c ? { w: c.width, h: c.height } : null;
});

console.log("canvas:", JSON.stringify(webgl));
console.log("modal-opened:", modalVideo, "| filter-worked:", filterWorked);
console.log("errors:", errors.length ? errors.slice(0, 8).join("\n") : "none");
await browser.close();
process.exit(errors.length || !modalVideo || !filterWorked ? 1 : 0);
