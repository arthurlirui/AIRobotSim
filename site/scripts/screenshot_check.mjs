/* 对本地站点截屏验证：首屏 / 场景区 / 实时 Demo 弹层。
 * 运行：node scripts/screenshot_check.mjs [homepage-url]
 * 默认 http://127.0.0.1:3010/，截图目录可用 SCREENSHOT_DIR 覆盖。
 */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require("puppeteer");
} catch {
  puppeteer = require(resolve(here, "../../demo/Robot-Arm-Simulator/node_modules/puppeteer"));
}

const base = process.argv[2] || "http://127.0.0.1:3010/";
const out = process.env.SCREENSHOT_DIR || join(tmpdir(), "site-shots");
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--use-gl=angle", "--enable-webgl", "--window-size=1440,900"],
  defaultViewport: { width: 1440, height: 900 },
});

const page = await browser.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error" && !/favicon|\/_next\/hmr/i.test(message.text())) {
    errors.push(`console: ${message.text()}`);
  }
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForSelector("#solutions h2", { visible: true, timeout: 30_000 });
  await sleep(2500);
  await page.screenshot({ path: join(out, "1-hero.png") });

  for (const [name, selector] of [
    ["2-solutions", "#solutions"],
    ["3-demo", "#demo"],
    ["4-how", "#how"],
    ["5-pipeline", "#pipeline"],
    ["6-faq", "#faq"],
  ]) {
    await page.evaluate((target) => document.querySelector(target)?.scrollIntoView(), selector);
    await sleep(1200);
    await page.screenshot({ path: join(out, `${name}.png`) });
  }

  await page.click("button[aria-label='Open fullscreen: RF Coverage Lab']");
  await page.waitForSelector("iframe[title='RF Coverage Lab']", { timeout: 45_000 });
  await page.waitForFunction(() => {
    const frame = document.querySelector("iframe[title='RF Coverage Lab']");
    return frame?.contentDocument?.body?.innerText.includes("THz 140 GHz") ?? false;
  }, { timeout: 45_000 });
  await sleep(500);
  await page.screenshot({ path: join(out, "7-rf-fullscreen.png") });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("button[aria-label='Close']"));

  const canvas = await page.evaluate(() => {
    const first = document.querySelector("canvas");
    return first ? { width: first.width, height: first.height } : null;
  });
  console.log("hero canvas:", JSON.stringify(canvas));
  console.log("errors:", errors.length ? errors.slice(0, 8).join("\n") : "none");
  if (errors.length) throw new Error("Console/page errors were captured");
  console.log(`Screenshots: ${out}`);
  console.log("SCREENSHOT CHECK OK");
} finally {
  await browser.close();
}
