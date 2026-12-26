/*
 * 首页 UI 验证。使用真实 Chromium，而非 DOM 是否存在的伪断言。
 * 前置：site dev / production server 已运行，且 prepare_demo.py 已分发。
 *
 *   node site/scripts/verify_homepage.mjs [homepage-url]
 */
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const base = process.argv[2] || "http://127.0.0.1:3010/";
const shots = mkdtempSync(join(tmpdir(), "airobotsim-home-"));
const errors = [];
const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require("puppeteer");
} catch {
  puppeteer = require(resolve(here, "../../demo/Robot-Arm-Simulator/node_modules/puppeteer"));
}

const assert = (condition, name, details = {}) => {
  if (!condition) throw new Error(`${name}: ${JSON.stringify(details)}`);
  console.log(JSON.stringify({ name, pass: true, ...details }));
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--use-gl=angle", "--enable-webgl", "--window-size=1440,900"],
  defaultViewport: { width: 1440, height: 900 },
});

try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !/favicon|Download the React DevTools|\/_next\/hmr/i.test(message.text())) {
      errors.push(message.text());
    }
  });

  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForSelector("#solutions h2", { visible: true, timeout: 30_000 });
  const heroFont = await page.$eval("#top h1", (el) => parseFloat(getComputedStyle(el).fontSize));
  assert(heroFont >= 72, "desktop hero typography is loaded", { heroFont, base });
  assert((await page.$$("#solutions article")).length === 4, "four scenario cards");
  await page.screenshot({ path: join(shots, "desktop-home.png") });

  await page.click("header button[aria-label='Switch language']");
  await page.waitForFunction(() => document.documentElement.lang === "zh-CN", { timeout: 10_000 });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForFunction(
    () => document.documentElement.lang === "zh-CN" && localStorage.getItem("airobotsim.lang") === "zh",
    { timeout: 10_000 }
  );
  await page.waitForFunction(() => document.querySelector("#solutions h2")?.textContent.includes("四种世界"));
  assert(true, "Chinese language persists after reload");

  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(1400);
  const mobile = await page.evaluate(() => ({
    viewport: innerWidth,
    content: document.documentElement.scrollWidth,
    language: document.documentElement.lang,
  }));
  assert(mobile.viewport === mobile.content, "mobile has no horizontal document overflow", mobile);
  await page.screenshot({ path: join(shots, "mobile-home-zh.png") });

  await page.click("header button[aria-label='菜单']");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("header a[href='/#solutions']")].some((el) => el.getBoundingClientRect().height > 0)
  );
  assert(true, "mobile navigation opens");
  await page.evaluate(() => {
    [...document.querySelectorAll("header a[href='/#solutions']")]
      .find((el) => el.getBoundingClientRect().height > 0)
      ?.click();
  });
  await page.waitForFunction(() => location.hash === "#solutions");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("header a[href='/#solutions']")].every((el) => el.getBoundingClientRect().height === 0)
  );
  assert(true, "mobile navigation follows the anchor and closes");

  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("header button[aria-label='切换语言']")].filter(
      (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0
    );
    if (buttons.length !== 1) throw new Error(`Expected one visible language button, found ${buttons.length}`);
    buttons[0].click();
  });
  await page.waitForFunction(() => document.documentElement.lang === "en");
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.$eval("#top a[href='#demo']", (el) => el.click());
  await page.waitForFunction(() => location.hash === "#demo");
  assert(true, "primary CTA reaches the live lab");

  const featured = [
    { title: "RF Coverage Lab", ready: "THz 140 GHz" },
    { title: "Six-Axis Robot Arm Simulator", ready: "Six-Axis Industrial Robot Workcell" },
    { title: "Aerial-to-3D City", ready: "Generate sample aerial" },
    { title: "3D Virtual Chemistry Lab", ready: "Reagents" },
  ];

  for (const [index, demo] of featured.entries()) {
    await page.click(`button[aria-label='Open fullscreen: ${demo.title}']`);
    await page.waitForSelector(`iframe[title='${demo.title}']`, { timeout: 45_000 });
    await page.waitForFunction(
      ({ title, ready }) => {
        const frame = [...document.querySelectorAll("iframe")].find((el) => el.title === title);
        return frame?.contentDocument?.body?.innerText.includes(ready) ?? false;
      },
      { timeout: 60_000 },
      { title: demo.title, ready: demo.ready }
    );
    assert(true, `live demo renders in fullscreen: ${demo.title}`);
    if (index === 0) {
      await page.click("button[aria-label='Fullscreen']");
      await page.waitForFunction(() => document.fullscreenElement !== null);
      assert(true, "native fullscreen opens");
      await page.screenshot({ path: join(shots, "rf-fullscreen.png") });
      await page.keyboard.press("Escape");
      const nativeEscapeObserved = await page.evaluate(() => document.fullscreenElement === null);
      // Headless Chromium may not perform the browser-level native escape shortcut.
      // Exit through the browser API, then verify the application's own Escape handler.
      if (!nativeEscapeObserved) await page.evaluate(() => document.exitFullscreen());
      console.log(JSON.stringify({ name: "native fullscreen Escape observation", nativeEscapeObserved }));
      await page.waitForFunction(() => document.fullscreenElement === null);
      await page.focus("button[aria-label='Close']");
      await page.keyboard.press("Escape");
    } else {
      await page.click("button[aria-label='Close']");
    }
    // 弹层退出后，首页小窗会恢复，不能用同名 iframe 消失判断关闭是否完成。
    await page.waitForFunction(
      () => !document.querySelector("button[aria-label='Close']"),
      { timeout: 15_000 }
    );
    assert(true, `fullscreen closes: ${demo.title}`);
  }

  await page.click("button[aria-label='Dismiss announcement']");
  await page.waitForFunction(() => !document.querySelector("button[aria-label='Dismiss announcement']"));
  assert(true, "announcement dismisses");

  await page.evaluate(() => {
    [...document.querySelectorAll("button")]
      .find((el) => el.textContent.includes("How do I deploy and self-host locally?"))
      ?.click();
  });
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some(
      (el) => el.textContent.includes("How do I deploy and self-host locally?") && el.getAttribute("aria-expanded") === "true"
    )
  );
  assert(true, "FAQ accordion opens");

  assert(errors.length === 0, "no console or page errors", errors.slice(0, 5));
  console.log(`\nScreenshots: ${shots}`);
  console.log("HOME VERIFY OK");
} finally {
  await browser.close();
}
