/* 模块化改动的全链路验证：模块页 + 首页 tab 筛选 + 新分发 demo 的可运行性。
 *
 * 前置：site dev server 已在本机运行（默认 3001），且 prepare_demo.py 已分发。
 *
 *   node scripts/verify_modules.mjs [port]
 *
 * 检查项：
 *   1. demos.json 里全部 demo src 在站点上返回 200
 *   2. /modules/<slug> 四个模块页可渲染：标题、demo 卡片数、空态
 *   3. 首页 #demo 的模块 tab：5 个按钮，点击后网格按模块过滤
 *   4. 新上线的分发副本 mujoco-playground / city-online 无 JS 错误且
 *      WebGL 真实推进（双帧像素对比，不信任 toDataURL）
 *
 * Puppeteer 从 demo/Robot-Arm-Simulator 借用（与 demo/City-Online e2e 同一模式）。
 */
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let puppeteer;
try {
  puppeteer = require("puppeteer");
} catch {
  puppeteer = require(
    resolve(here, "../../demo/Robot-Arm-Simulator/node_modules/puppeteer")
  );
}

const port = Number(process.argv[2] || 3000);
const base = `http://127.0.0.1:${port}`;
const demos = require("../content/demos.json").demos;
const modules = require("../content/modules.json").modules;
const shots = mkdtempSync(join(tmpdir(), "airobotsim-verify-"));

const failures = [];
const ok = (name) => console.log(`[ok] ${name}`);
const bad = (name, detail) => {
  failures.push(`${name}: ${detail}`);
  console.log(`[FAIL] ${name} — ${detail}`);
};

const countBy = (slug) => demos.filter((d) => d.category === slug).length;

// ---------- 1. 全部 demo src 可达 ----------
for (const d of demos) {
  const res = await fetch(`${base}${d.src}`, { redirect: "follow" });
  if (res.ok) ok(`src 200 ${d.id}`);
  else bad(`src 200 ${d.id}`, `HTTP ${res.status}`);
}

const browser = await puppeteer.launch({
  headless: true,
  // 与 demo/Robot-Arm-Simulator capture pipeline 同一套 WebGL flags
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--use-gl=angle",
    "--enable-webgl",
    "--window-size=1440,900",
  ],
  defaultViewport: { width: 1440, height: 900 },
});

const newPage = async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error" && !/favicon|Download the React DevTools|\/_next\/hmr/i.test(text)) {
      errors.push(`console: ${text}`);
    }
  });
  return { page, errors };
};

// ---------- 2. 四个模块页 ----------
for (const m of modules) {
  const expected = countBy(m.slug);
  const { page, errors } = await newPage();
  // io-fallback 在无头环境会全量挂载 demo iframe，networkidle2 永不满足
  await page.goto(`${base}/modules/${m.slug}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await new Promise((r) => setTimeout(r, 1200));
  const h1 = await page.$eval("h1", (el) => el.textContent.trim()).catch(() => "");
  const tiles = (await page.$$("section article")).length;
  const nameOk = h1 === (m.name_en ?? m.name);
  if (!nameOk) bad(`module page ${m.slug}`, `h1=${JSON.stringify(h1)} 期望 ${m.name_en ?? m.name}`);
  else ok(`module page ${m.slug} h1`);
  if (tiles !== expected)
    bad(`module page ${m.slug}`, `demo 卡片数 ${tiles} ≠ ${expected}`);
  else ok(`module page ${m.slug} tiles=${tiles}`);
  // 无 demo 的模块（wireless）应显示建设中占位而非空白
  if (expected === 0) {
    const empty = await page.evaluate(() =>
      /in the making|建设中/.test(document.body.textContent)
    );
    if (empty) ok(`module page ${m.slug} empty-state`);
    else bad(`module page ${m.slug}`, "无 demo 但未显示建设中占位");
  }
  if (errors.length) bad(`module page ${m.slug}`, errors.slice(0, 3).join(" | "));
  await page.screenshot({ path: join(shots, `module-${m.slug}.png`) });
  await page.close();
}

// ---------- 3. 首页 tab 筛选 ----------
{
  const { page, errors } = await newPage();
  await page.goto(`${base}/#demo`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForSelector("#demo", { timeout: 30_000 });
  const tabs = await page.$$eval("#demo .mb-8.flex > button", (els) =>
    els.map((e) => e.textContent.trim())
  );
  if (tabs.length !== modules.length + 1)
    bad("homepage tabs", `按钮数 ${tabs.length} ≠ ${modules.length + 1}（全部 + 四模块）`);
  else ok(`homepage tabs ${tabs.length}`);

  const allTiles = (await page.$$("#demo .grid article")).length;
  if (allTiles !== demos.length) bad("homepage all tiles", `${allTiles} ≠ ${demos.length}`);
  else ok(`homepage all tiles=${allTiles}`);

  // 点 robotics tab（modules 顺序：wireless, robotics, ...）。SSR 的 DOM 会先于
  // React 水合出现——先等水合完成（按钮可点），点击后未生效则重试一次
  await new Promise((r) => setTimeout(r, 2500));
  let filtered = 0;
  for (let attempt = 0; attempt < 3 && filtered !== countBy("robotics"); attempt++) {
    await page.click("#demo .mb-8.flex > button:nth-child(3)");
    await new Promise((r) => setTimeout(r, 800));
    filtered = (await page.$$("#demo .grid article")).length;
  }
  const expectedRobotics = countBy("robotics");
  if (filtered !== expectedRobotics)
    bad("homepage robotics filter", `${filtered} ≠ ${expectedRobotics}`);
  else ok(`homepage robotics filter tiles=${filtered}`);

  // 筛选中应出现「模块详情页」入口
  const moduleLink = await page.evaluate(() =>
    [...document.querySelectorAll("#demo a")].some((a) =>
      /modules\/robotics/.test(a.getAttribute("href") ?? "")
    )
  );
  if (moduleLink) ok("homepage module-page link");
  else bad("homepage module-page link", "未找到 /modules/robotics 链接");

  if (errors.length) bad("homepage", errors.slice(0, 3).join(" | "));
  await page.screenshot({ path: join(shots, "homepage-demo.png") });
  await page.close();
}

// ---------- 4. 新分发副本：真实 WebGL 推进 ----------
async function verifyLiveDemo(id, url, { hasCanvas = true, extraCheck } = {}) {
  const { page, errors } = await newPage();
  await page.goto(url, { waitUntil: "networkidle2", timeout: 120_000 });
  await new Promise((r) => setTimeout(r, 3000));
  if (hasCanvas) {
    const canvas = await page.$("canvas");
    if (!canvas) {
      bad(`live ${id}`, "无 canvas（WebGL 未启动）");
    } else {
      // 双帧像素对比：帧缓存确实在变（rAF 挂起陷阱的可靠验证）
      const f1 = await page.screenshot({ encoding: "binary" });
      await new Promise((r) => setTimeout(r, 900));
      const f2 = await page.screenshot({ encoding: "binary" });
      if (f1.equals(f2)) bad(`live ${id}`, "两帧完全一致——渲染未推进");
      else ok(`live ${id} WebGL 推进（双帧不同）`);
    }
  }
  if (extraCheck) await extraCheck(page);
  if (errors.length) bad(`live ${id}`, errors.slice(0, 3).join(" | "));
  else ok(`live ${id} 无 JS 错误`);
  await page.screenshot({ path: join(shots, `live-${id}.png`) });
  await page.close();
}

await verifyLiveDemo("mujoco-playground", `${base}/demos/mujoco-playground/index.html`);
await verifyLiveDemo(
  "city-online",
  `${base}/demos/city-online/index.html?e2e=1`,
  {
    extraCheck: async (page) => {
      // ?e2e=1 自动跑完航拍→重建管线，读回页面上报的 {ok, buildings, ...}
      const report = await page
        .waitForFunction(() => window.__E2E__ != null, { timeout: 60_000 })
        .then(() => page.evaluate(() => window.__E2E__));
      if (report.ok && report.buildings > 0)
        ok(`city-online e2e 重建 ${report.buildings} 栋建筑 / ${report.roads} 条路`);
      else bad("city-online e2e", JSON.stringify(report).slice(0, 200));
    },
  }
);
await verifyLiveDemo(
  "rf-coverage-lab",
  `${base}/demos/rf-coverage-lab/index.html?e2e=1`,
  {
    extraCheck: async (page) => {
      // ?e2e=1 自检：NR 覆盖远大于 THz（6G 覆盖难题），机器人链路遥测存在
      const report = await page
        .waitForFunction(() => window.__E2E__ != null, { timeout: 90_000, polling: 500 })
        .then(() => page.evaluate(() => window.__E2E__));
      if (report.ok && report.thzCoveredPct < report.nrCoveredPct)
        ok(`rf-coverage-lab e2e NR ${report.nrCoveredPct.toFixed(0)}% vs THz ${report.thzCoveredPct.toFixed(0)}%`);
      else bad("rf-coverage-lab e2e", JSON.stringify(report).slice(0, 200));
    },
  }
);
await verifyLiveDemo(
  "city-simulation",
  `${base}/demos/city-simulation/index.html?scene=dubai-frame`,
  {
    extraCheck: async (page) => {
      // 等待城市模型 + 行人 + TreeGen 植被层全部就绪
      const report = await page
        .waitForFunction(() => window.__citySim?.ready === true, { timeout: 120_000, polling: 500 })
        .then(() =>
          page.evaluate(() => ({
            scene: window.__citySim.state.sceneId,
            peds: window.__citySim.state.pedsCount,
            trees: window.__citySim.state.treesCount,
            tris: window.__citySim.state.triangleCount,
          }))
        );
      if (report.scene === "dubai-frame" && report.peds > 0 && report.trees > 0 && report.tris > 0)
        ok(`city-simulation ready ${report.tris} tris · ${report.peds} peds · ${report.trees} trees`);
      else bad("city-simulation ready", JSON.stringify(report).slice(0, 200));
    },
  }
);

await browser.close();
console.log(`\n截图目录：${shots}`);
if (failures.length) {
  console.error(`\n${failures.length} 项失败：`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("\nVERIFY OK");
