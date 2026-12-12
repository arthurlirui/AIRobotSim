// RF Coverage Lab — headless browser verification (puppeteer).
// Loads the real page with ?e2e=1 (in-page assertions report via
// window.__E2E__), verifies WebGL actually advances (double-frame pixel
// compare), walks all four technologies and captures screenshots into
// docs/screenshots/. Puppeteer is resolved from this demo's node_modules or
// the sibling Robot-Arm-Simulator install.
//
//   node scripts/verify_ui.cjs            # screenshots + assertions
//
// Exits non-zero on any page error or failed assertion.

const { spawn, spawnSync } = require("node:child_process");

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
const { mkdirSync } = require("node:fs");
const { resolve } = require("node:path");

let puppeteer;
try {
  puppeteer = require("puppeteer");
} catch {
  // reuse the sibling demo's install rather than shipping our own copy
  puppeteer = require(require.resolve("puppeteer", {
    paths: [resolve(__dirname, "..", "..", "Robot-Arm-Simulator")],
  }));
}

const ROOT = resolve(__dirname, "..");
const PORT = Number(process.env.PORT || 8031);
const URL = `http://127.0.0.1:${PORT}/`;

function startServer() {
  const child = spawn(process.execPath, [resolve(ROOT, "scripts", "serve.mjs")], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });
  return () => stopServerTree(child);
}

/** Guard against port collisions: a zombie server from another demo would
 * happily answer on our port and the test would verify the WRONG page. */
async function assertServerIdentity() {
  const res = await fetch(`${URL}src/main.js`);
  if (!res.ok) throw new Error(`server identity check failed: HTTP ${res.status}`);
  const body = await res.text();
  if (!body.includes("RF Coverage Lab")) {
    throw new Error("port collision: server on this port is not RF Coverage Lab — pick another PORT");
  }
}

(async () => {
  mkdirSync(resolve(ROOT, "docs", "screenshots"), { recursive: true });
  const stop = startServer();
  const browser = await puppeteer.launch({
    headless: true,
    // same flags as demo/Robot-Arm-Simulator's capture pipeline
    args: ["--no-sandbox", "--use-gl=angle", "--enable-webgl", "--window-size=1440,900"],
    defaultViewport: { width: 1440, height: 900 },
  });

  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });

  try {
    await assertServerIdentity();
    await page.goto(`${URL}?e2e=1`, { waitUntil: "networkidle2", timeout: 60_000 });
    await page.waitForSelector("canvas", { timeout: 30_000 });
    // boot handshake instead of a fixed sleep: the app sets window.__ready
    // after the first coverage pass, so cold starts can't race the probe
    await page.waitForFunction(() => window.__ready === true, {
      timeout: 60_000, polling: 250,
    });

    // WebGL must actually advance: two frames must differ
    await new Promise((r) => setTimeout(r, 1500));
    const f1 = await page.screenshot({ encoding: "binary" });
    await new Promise((r) => setTimeout(r, 900));
    const f2 = await page.screenshot({ encoding: "binary" });
    if (f1.equals(f2)) throw new Error("render is not advancing (frames identical)");

    // in-page e2e report
    const probe = await page.evaluate(() => ({
      lab: typeof window.__LAB__,
      e2e: window.__E2E__ ?? null,
      link: window.__LINK__ ?? null,
    }));
    console.log("pre-wait probe:", JSON.stringify(probe));
    const report = await page.waitForFunction(
      () => window.__E2E__ != null, { timeout: 60_000, polling: 500 }
    ).then(() => page.evaluate(() => window.__E2E__));
    console.log("e2e report:", JSON.stringify(report));
    if (!report.ok) throw new Error(`in-page e2e failed: ${report.why}`);

    // screenshots across technologies
    for (const tech of ["nr", "mmwave60", "thz"]) {
      await page.evaluate((id) => window.__LAB__.setTech(id), tech);
      await new Promise((r) => setTimeout(r, 1200));
      await page.screenshot({ path: resolve(ROOT, "docs", "screenshots", `${tech}.png`) });
      console.log(`[shot] ${tech}`);
    }

    if (errors.length) throw new Error(`page errors: ${errors.slice(0, 4).join(" | ")}`);
    console.log("VERIFY OK");
  } finally {
    await browser.close();
    stop();
  }
})().catch((err) => {
  console.error("VERIFY FAILED:", err.message);
  process.exit(1);
});
