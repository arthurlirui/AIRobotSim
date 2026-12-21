// City Online route explainer — genuine e2e reconstruction + deterministic capture.
//
// Records the deployed ?e2e=1 pipeline (synthetic aerial → classification /
// contours / road graph → editable city), then encodes 8 s at 1280×720 / 24 fps.
// Only this script and output_demos/route_explainer/ are capture-specific.
//
//   node scripts/capture_route_demo.cjs [url]
//
// The default URL is the already-running local site on port 3010. No server or
// dependency is started or installed by this script.

const { spawnSync } = require('node:child_process');
const { mkdirSync, rmSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const ROOT = resolve(__dirname, '..');
const OUT = resolve(ROOT, 'output_demos', 'route_explainer');
const FRAMES = resolve(OUT, 'frames');
const OUTPUT = resolve(OUT, 'city-online-sequence.mp4');
const URL = process.argv[2] ||
  'http://127.0.0.1:3010/demos/city-online/index.html?e2e=1';
const FPS = 24;
const SECONDS = 8;
const WIDTH = 1280;
const HEIGHT = 720;

let puppeteer;
try {
  puppeteer = require('puppeteer');
} catch {
  puppeteer = require(resolve(
    ROOT, '..', 'Robot-Arm-Simulator', 'node_modules', 'puppeteer'
  ));
}

function run(command, args) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} exited with status ${result.status}`);
  }
}

function probe() {
  const result = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries',
    'format=duration,size:stream=index,codec_name,codec_type,width,height,pix_fmt,color_range,color_space,color_transfer,color_primaries,r_frame_rate,avg_frame_rate,nb_frames,duration',
    '-of', 'json',
    OUTPUT,
  ], { encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || 'ffprobe failed');
  return JSON.parse(result.stdout);
}

async function buildCapturePresentation(page, e2e) {
  await page.evaluate((result) => {
    const byId = (id) => document.getElementById(id);
    const style = document.createElement('style');
    style.id = 'route-capture-style';
    style.textContent = `
      .route-demo-layer, .route-demo-disclosure, .route-demo-chapter {
        font-family: 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif;
      }
      .route-demo-disclosure {
        position: fixed; z-index: 70; left: 0; right: 0; bottom: 26px;
        height: 27px; display: flex; align-items: center; justify-content: center;
        padding: 0 14px; background: rgba(247,250,252,.96); color: #105b75;
        border-top: 1px solid #b9c6d3; border-bottom: 1px solid #b9c6d3;
        font-size: 12px; font-weight: 650; letter-spacing: .065em;
        pointer-events: none;
      }
      .route-demo-layer {
        position: absolute; z-index: 20; inset: 56px 18px 58px;
        display: flex; flex-direction: column; overflow: hidden;
        background: rgba(247,250,252,.975); border: 1px solid #9fb6c6;
        border-radius: 12px; box-shadow: 0 14px 36px rgba(27,52,70,.14);
        color: #16222e; pointer-events: none;
      }
      .route-demo-layer[hidden] { display: none; }
      .route-demo-heading {
        display: flex; align-items: center; justify-content: space-between;
        gap: 12px; padding: 10px 14px 9px; border-bottom: 1px solid #ccd6e0;
        color: #0e7ea8; font-size: 12px; font-weight: 750; letter-spacing: .09em;
      }
      .route-demo-heading span:last-child {
        color: #5c6f81; font-size: 10px; font-weight: 550; letter-spacing: .035em;
        text-align: right;
      }
      .route-demo-inputs[hidden], .route-demo-explain[hidden],
      .route-demo-vector[hidden] { display: none; }
      .route-demo-inputs {
        display: grid; grid-template-columns: 1fr 1fr; gap: 12px;
        flex: 1; min-height: 0; padding: 13px 13px 7px;
      }
      .route-demo-inputs figure, .route-demo-vector figure {
        display: flex; flex-direction: column; align-items: center;
        min-width: 0; min-height: 0; margin: 0; overflow: hidden;
        background: #e9eef4; border: 1px solid #b9c6d3; border-radius: 8px;
      }
      .route-demo-inputs figcaption, .route-demo-vector figcaption {
        align-self: stretch; padding: 7px 9px; color: #16222e;
        background: #dfe6ee; font-size: 11px; font-weight: 700;
        letter-spacing: .045em;
      }
      .route-demo-source-canvas {
        display: block; width: min(100%, 280px); height: auto;
        aspect-ratio: 1; margin: auto; image-rendering: auto;
      }
      .route-demo-explain {
        margin: 0 13px 11px; padding: 8px 10px; border-radius: 7px;
        background: #dfe6ee; color: #33455a; font-size: 11px; line-height: 1.55;
      }
      .route-demo-explain strong { color: #0e7ea8; }
      .route-demo-vector {
        display: grid; grid-template-columns: 1.15fr .85fr; gap: 14px;
        flex: 1; min-height: 0; padding: 14px;
      }
      .route-demo-vector aside { min-width: 0; overflow: hidden; }
      .route-demo-vector h3 {
        margin: 3px 0 10px; color: #0e7ea8; font-size: 15px; line-height: 1.35;
      }
      .route-demo-vector p { margin: 0 0 9px; color: #33455a; font-size: 11px; line-height: 1.6; }
      .route-demo-vector pre {
        margin: 0; padding: 9px; max-height: 157px; overflow: hidden;
        border: 1px solid #ccd6e0; border-radius: 6px; background: #dfe6ee;
        color: #33455a; font: 9.5px/1.55 Consolas, monospace; white-space: pre-wrap;
      }
      .route-demo-chapter {
        position: absolute; z-index: 18; left: 50%; bottom: 40px;
        transform: translateX(-50%); min-width: 310px; max-width: 86%;
        padding: 8px 16px; text-align: center; border: 1px solid #90a9bc;
        border-radius: 8px; background: rgba(247,250,252,.94); color: #16222e;
        box-shadow: 0 5px 18px rgba(27,52,70,.10); pointer-events: none;
      }
      .route-demo-chapter strong {
        display: block; color: #0e7ea8; font-size: 12px;
        letter-spacing: .09em; margin-bottom: 2px;
      }
      .route-demo-chapter span { font-size: 11px; line-height: 1.4; }
      .route-demo-chapter[hidden] { display: none; }
      #hud-coords { visibility: hidden; }
    `;
    document.head.appendChild(style);

    const viewport = byId('viewport');
    const layer = document.createElement('section');
    layer.className = 'route-demo-layer';
    layer.setAttribute('aria-label', 'Synthetic input and genuine reconstruction');
    layer.innerHTML = `
      <div class="route-demo-heading">
        <span id="route-heading">01 · SYNTHETIC AERIAL INPUT → CLASSIFICATION</span>
        <span id="route-heading-detail">Actual browser vision output · not stock footage</span>
      </div>
      <div class="route-demo-inputs">
        <figure><figcaption>INPUT · SYNTHETIC SAMPLE AERIAL</figcaption></figure>
        <figure><figcaption>OUTPUT · PIXEL CLASSIFICATION</figcaption></figure>
      </div>
      <div class="route-demo-explain">
        The input is <strong>generated locally, not a real drone recording</strong>.
        The classification pixels and all following contours are produced by the live City Online pipeline.
      </div>
    `;
    viewport.appendChild(layer);

    function cloneCanvas(sourceId, className = 'route-demo-source-canvas') {
      const source = byId(sourceId);
      const canvas = document.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      canvas.className = className;
      canvas.getContext('2d').drawImage(source, 0, 0);
      return canvas;
    }

    const figures = layer.querySelectorAll('.route-demo-inputs figure');
    figures[0].appendChild(cloneCanvas('canvas-aerial'));
    figures[1].appendChild(cloneCanvas('canvas-classify'));

    const vector = document.createElement('div');
    vector.className = 'route-demo-vector';
    vector.hidden = true;
    vector.innerHTML = `
      <figure><figcaption>OUTPUT · CONTOURS + ROAD CENTERLINES</figcaption></figure>
      <aside>
        <h3>Genuine reconstruction, running in Chromium</h3>
        <p>Marching-squares contours, orthogonalized building footprints, skeletonized road graph, canopy and block extraction.</p>
        <pre id="route-vector-log"></pre>
        <p id="route-vector-stats"></p>
      </aside>
    `;
    layer.appendChild(vector);
    vector.querySelector('figure').appendChild(cloneCanvas('canvas-trace'));
    byId('route-vector-log').textContent = byId('pipeline-log').textContent.trim();
    byId('route-vector-stats').textContent =
      `${result.buildings} buildings · ${result.roads} road segments · ` +
      `${result.trees} trees · ${result.blocks} blocks (window.__E2E__)`;

    const chapter = document.createElement('div');
    chapter.className = 'route-demo-chapter';
    chapter.hidden = true;
    chapter.innerHTML = '<strong></strong><span></span>';
    viewport.appendChild(chapter);

    const disclosure = document.createElement('div');
    disclosure.className = 'route-demo-disclosure';
    disclosure.textContent =
      'SYNTHETIC AERIAL SAMPLE / NOT LIVE FLIGHT FOOTAGE  ·  Genuine browser-side reconstruction and editing';
    document.body.appendChild(disclosure);

    window.__routeCapture = {
      setPhase(phase, detail = '') {
        const input = phase === 'input';
        const trace = phase === 'trace';
        layer.hidden = !(input || trace);
        layer.querySelector('.route-demo-inputs').hidden = !input;
        layer.querySelector('.route-demo-explain').hidden = !input;
        vector.hidden = !trace;
        if (trace) {
          byId('route-heading').textContent = '02 · CONTOURS + ROAD NETWORK RECONSTRUCTION';
          byId('route-heading-detail').textContent = 'Real vector output from the actual vision pipeline';
        }
        chapter.hidden = input || trace;
        if (!chapter.hidden) {
          chapter.querySelector('strong').textContent = phase === 'edit'
            ? '04 · LIVE EDIT IN THE 3D CITY'
            : '03 · EDITABLE 3D CITY RECONSTRUCTED';
          chapter.querySelector('span').textContent = detail ||
            'Real Three.js city from the same reconstruction · orbit and inspect';
        }
      },
    };
    window.__routeCapture.setPhase('input');
  }, e2e);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  rmSync(FRAMES, { recursive: true, force: true });
  mkdirSync(FRAMES, { recursive: true });

  const browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox', '--disable-setuid-sandbox',
      '--use-gl=angle', '--enable-webgl',
      `--window-size=${WIDTH},${HEIGHT}`,
    ],
  });

  const pageErrors = [];
  const consoleErrors = [];
  let manifest;

  try {
    const page = await browser.newPage();
    await page.setViewport({
      width: WIDTH, height: HEIGHT, deviceScaleFactor: 1,
    });
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    // Freeze only rAF. The application's genuine e2e boot and CPU pipeline still
    // run; __cityDebug.render() advances cars and renders exactly one frame.
    await page.evaluateOnNewDocument(() => {
      window.requestAnimationFrame = () => 0;
      window.cancelAnimationFrame = () => {};
    });

    console.log(`[capture] ${URL}`);
    await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(
      () => window.__E2E__ && window.__cityDebug,
      { timeout: 60000 }
    );
    const e2e = await page.evaluate(() => window.__E2E__);
    if (!e2e.ok || e2e.buildings < 1 || e2e.roads < 1) {
      throw new Error(`e2e reconstruction failed or empty: ${JSON.stringify(e2e)}`);
    }

    // Damping settles before the visible orbit; the city is already the real
    // e2e result even while the explanatory input layer covers the viewport.
    for (let i = 0; i < 18; i += 1) {
      await page.evaluate(() => window.__cityDebug.render());
    }
    await buildCapturePresentation(page, e2e);

    const captureInfo = await page.evaluate(() => ({
      source: document.getElementById('source-status').textContent,
      pipelineLog: document.getElementById('pipeline-log').textContent.trim(),
      canvases: ['canvas-aerial', 'canvas-classify', 'canvas-trace'].map((id) => {
        const canvas = document.getElementById(id);
        return { id, width: canvas.width, height: canvas.height };
      }),
    }));

    const count = FPS * SECONDS;
    let pointerDown = false;
    let previousX = 0;
    let previousY = 0;
    let selectedAt = null;
    let editDescription = null;
    let editBefore = 0;
    const editTargetExtra = 16;
    let lastChapter = '';
    console.log(`[capture] ${count} frames, ${WIDTH}x${HEIGHT}, ${FPS} fps`);

    for (let frame = 0; frame < count; frame += 1) {
      const t = frame / FPS;

      if (t < 2) {
        await page.evaluate(() => window.__routeCapture.setPhase('input'));
      } else if (t < 3) {
        await page.evaluate(() => window.__routeCapture.setPhase('trace'));
      } else if (t < 5.25) {
        if (lastChapter !== 'result') {
          await page.evaluate(() => window.__routeCapture.setPhase('result'));
          lastChapter = 'result';
        }
      } else {
        if (selectedAt === null) {
          selectedAt = await page.evaluate(() => {
            const debug = window.__cityDebug;
            const centroidZ = (building) => building.footprint.reduce(
              (sum, point) => sum + point[1], 0
            ) / building.footprint.length;
            // Prefer a tall building in the foreground third so the edit is
            // legible rather than attached to a distant background footprint.
            const building = [...debug.model.buildings]
              .sort((a, b) => centroidZ(b) - centroidZ(a))
              .slice(0, Math.max(1, Math.ceil(debug.model.buildings.length / 3)))
              .sort((a, b) => b.heightM - a.heightM)[0];
            debug.editor.selectEntity('building', building.id);
            // Keep this exact descriptor for every preview frame and the final
            // commit: its closure records heightBefore for genuine undo/redo.
            window.__routeEditDescription = debug.editor.describeSelection();
            window.__routeCapture.setPhase(
              'edit', `Building selected through the real editor · preparing height adjustment`
            );
            return {
              id: building.id,
              heightM: building.heightM,
              areaM2: debug.editor.describeSelection().areaM2,
              origin: debug.editor.describeSelection().source,
            };
          });
          editBefore = selectedAt.heightM;
          lastChapter = 'edit';
          console.log(
            `[edit] building ${selectedAt.id}: ${editBefore} → ${editBefore + editTargetExtra} m`
          );
        }

        if (t < 5.8) {
          await page.evaluate(() => window.__routeCapture.setPhase(
            'edit', 'Real building selected · inspector is bound to the editable city model'
          ));
        } else if (t < 6.7) {
          const progress = Math.min(1, (t - 5.8) / 0.9);
          await page.evaluate((height) => {
            const debug = window.__cityDebug;
            const desc = window.__routeEditDescription;
            desc.onHeight(height, false); // genuine non-committing editor preview
            debug.render();
            window.__routeCapture.setPhase(
              'edit', `Editor height preview → ${height.toFixed(1)} m`
            );
          }, editBefore + editTargetExtra * progress);
        } else if (!editDescription) {
          editDescription = await page.evaluate((height) => {
            const debug = window.__cityDebug;
            const desc = window.__routeEditDescription;
            desc.onHeight(height, true); // genuine command + history commit
            debug.render();
            const current = debug.editor.describeSelection();
            const detail =
              `Height committed through editor · ${current.heightM.toFixed(1)} m · undo available`;
            window.__routeCapture.setPhase('edit', detail);
            return {
              type: current.type,
              id: current.id,
              areaM2: current.areaM2,
              origin: current.source,
              finalHeightM: current.heightM,
              detail,
            };
          }, editBefore + editTargetExtra);
        }
      }

      // A small, natural pointer orbit: real OrbitControls input, not a camera
      // substitute. Manual rendering makes its damping deterministic per frame.
      if (t >= 3.12 && t < 4.62) {
        const orbit = (t - 3.12) / 1.5;
        const x = 430 + orbit * 82;
        const y = 165 - orbit * 5;
        if (!pointerDown) {
          await page.mouse.move(430, 165);
          await page.mouse.down();
          pointerDown = true;
        } else {
          await page.mouse.move(x, y, { steps: 1 });
        }
        previousX = x;
        previousY = y;
      } else if (pointerDown) {
        await page.mouse.move(previousX, previousY);
        await page.mouse.up();
        pointerDown = false;
      }

      if (frame === Math.round(4.75 * FPS)) {
        await page.mouse.move(650, 385);
        await page.mouse.wheel({ deltaY: -120 });
      }

      await page.evaluate(() => window.__cityDebug.render());
      const name = `f${String(frame).padStart(5, '0')}.jpg`;
      await page.screenshot({
        path: resolve(FRAMES, name),
        type: 'jpeg',
        quality: 94,
      });
      if (frame % 48 === 0 || frame === count - 1) {
        console.log(`[frame] ${frame + 1}/${count} (t=${t.toFixed(3)}s)`);
      }
    }
    if (pointerDown) await page.mouse.up();

    const editVerification = await page.evaluate(() => {
      const debug = window.__cityDebug;
      const selectedBeforeUndo = debug.editor.describeSelection();
      const id = selectedBeforeUndo.id;
      debug.history.undo();
      const undoHeightM = debug.model.buildings.find((item) => item.id === id).heightM;
      debug.history.redo();
      const redoHeightM = debug.model.buildings.find((item) => item.id === id).heightM;
      return {
        modelBuildingCount: debug.model.buildings.length,
        modelRoadCount: debug.model.roads.length,
        historyCheck: {
          undoHeightM,
          redoHeightM,
        },
        selected: debug.editor.describeSelection(),
      };
    });
    if (!editDescription || editDescription.finalHeightM !== editBefore + editTargetExtra ||
        editVerification.historyCheck.undoHeightM !== editBefore ||
        editVerification.historyCheck.redoHeightM !== editBefore + editTargetExtra) {
      throw new Error(`The building-height edit / undo / redo did not verify: ${
        JSON.stringify(editVerification)
      }`);
    }

    manifest = {
      title: 'City Online — synthetic aerial to editable 3D city',
      sourceUrl: URL,
      viewport: { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 },
      fps: FPS,
      durationSeconds: SECONDS,
      capturedFrames: count,
      disclosure: 'Synthetic generated aerial input; no real aerial flight footage is claimed.',
      execution: 'Deployed ?e2e=1 pipeline in genuine headless Chromium via Puppeteer.',
      captureMethod: 'Frozen rAF plus __cityDebug.render() per output frame; real OrbitControls pointer orbit and real editor height preview/commit.',
      source: captureInfo.source,
      pipelineLog: captureInfo.pipelineLog,
      e2e,
      edit: {
        ...editDescription,
        previousHeightM: editBefore,
        addedHeightM: editTargetExtra,
        committed: true,
      },
      editVerification,
      chapters: [
        { name: 'input + classification', sourceStart: 0, sourceEnd: 2 },
        { name: 'contours + road reconstruction', sourceStart: 2, sourceEnd: 3 },
        { name: 'editable reconstructed 3D result', sourceStart: 3, sourceEnd: 5.25 },
        { name: 'live building-height edit', sourceStart: 5.25, sourceEnd: 8 },
      ],
      selectableNarrativeRanges: [
        { sourceStart: 0, sourceEnd: 3, content: 'synthetic input → real classification → contours / road network' },
        { sourceStart: 3, sourceEnd: 8, content: 'continuous orbit of reconstructed 3D city → selection → real height edit' },
      ],
      pageErrors,
      consoleErrors,
    };
  } finally {
    await browser.close();
  }

  if (pageErrors.length) {
    throw new Error(`Browser page errors: ${pageErrors.join(' | ')}`);
  }

  console.log('[encode] H.264 / yuv420p / no audio');
  run('ffmpeg', [
    '-hide_banner', '-y',
    '-framerate', String(FPS),
    '-start_number', '0',
    '-i', resolve(FRAMES, 'f%05d.jpg'),
    '-frames:v', String(FPS * SECONDS),
    '-vf', 'scale=1280:720:flags=lanczos:in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-c:v', 'libx264',
    '-preset', 'slow',
    '-crf', '17',
    '-color_range', 'tv',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-r', String(FPS),
    '-an',
    '-movflags', '+faststart',
    OUTPUT,
  ]);

  const mediaProbe = probe();
  const stream = mediaProbe.streams[0];
  const videoOnly = mediaProbe.streams.length === 1 && stream.codec_type === 'video';
  if (!videoOnly || stream.codec_name !== 'h264' ||
      stream.width !== WIDTH || stream.height !== HEIGHT ||
      stream.pix_fmt !== 'yuv420p' || stream.avg_frame_rate !== `${FPS}/1` ||
      Math.abs(Number(mediaProbe.format.duration) - SECONDS) > 0.05) {
    throw new Error(`Unexpected output format: ${JSON.stringify(mediaProbe)}`);
  }

  manifest.mediaProbe = mediaProbe;
  manifest.output = OUTPUT;
  writeFileSync(resolve(OUT, 'capture-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(resolve(OUT, 'media-probe.json'), `${JSON.stringify(mediaProbe, null, 2)}\n`);
  console.log(`[done] ${OUTPUT}`);
  console.log(JSON.stringify(mediaProbe, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
