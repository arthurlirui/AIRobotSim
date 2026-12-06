// City Online — application assembly.
//
// Wires the reconstruction pipeline (vision/), the mesh city (city/), the
// editor (edit/) and the DOM together. ?e2e=1 runs the whole flow headless:
// sample aerial → reconstruct → build, and exposes window.__E2E__.

import { createScene } from './scene.js';
import { initThemes, setTheme, getTheme, THEMES } from './theme.js';
import { initFacades, initRoadTextures } from './textures.js';
import { fileToImageData, drawPreview } from './vision/raster.js';
import { classificationPreview } from './vision/classify.js';
import { generateSampleAerial } from './vision/synthetic.js';
import { reconstruct, drawTrace } from './vision/pipeline.js';
import { adopt, connectModel, modelStats, createModel } from './city/model.js';
import { buildCity } from './city/build.js';
import { buildRoadGraph, createCars } from './city/cars.js';
import { createHistory } from './edit/history.js';
import { createEditor } from './edit/editor.js';
import { exportCity, importCityFile, saveDraft, loadDraft } from './edit/persistence.js';

const $ = (id) => document.getElementById(id);
const viewport = $('viewport');
const runtime = createScene(viewport);

initFacades();
initRoadTextures();

// ---------------------------------------------------------------- state
let imagery = null;
let dsmData = null;
let model = createModel();
let ops = connectModel(model, onModelChange);
let city = buildCity(model); // empty city until reconstruction
runtime.scene.add(city.group);

const history = createHistory();

// ---------------------------------------------------------------- ui glue
const ui = {
  setStatus(msg) {
    $('status-message').textContent = msg;
  },
  setHint(text) {
    $('tool-hint').textContent = text;
  },
  setToolActive(tool) {
    for (const btn of document.querySelectorAll('.tool-btn')) {
      btn.classList.toggle('is-active', btn.dataset.tool === tool);
    }
  },
  setCoords(x, z) {
    $('hud-coords').textContent = `x ${x.toFixed(0)} · z ${z.toFixed(0)} m`;
  },
  setRoadPreview(info) {
    const el = $('road-preview-info');
    if (!info || info.points < 2) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.textContent = `${info.points} pts · ${info.length.toFixed(0)} m — double-click to finish`;
  },
  showInspector(selection) {
    const empty = $('inspector-empty');
    const body = $('inspector-body');
    const desc = selection ? editor.describeSelection() : null;
    currentInspector = desc;
    if (!desc) {
      empty.hidden = false;
      body.hidden = true;
      return;
    }
    empty.hidden = true;
    body.hidden = false;
    $('inspector-title').textContent = desc.title;
    $('inspector-content').innerHTML = renderInspector(desc);
    bindInspector(desc);
  },
};
let currentInspector = null;

const editor = createEditor({ runtime, model, ops, history, city, ui, rebuildCars });

function onModelChange() {
  updateStats();
  saveDraft(model);
}

function updateStats() {
  const s = modelStats(model);
  $('stat-buildings').textContent = s.buildings;
  $('stat-roads').textContent = s.roadKm.toFixed(1);
  $('stat-trees').textContent = s.trees;
  $('stat-blocks').textContent = s.blocks;
}

function rebuildCars() {
  const graph = buildRoadGraph(model.roads);
  cars = createCars(runtime.scene, graph);
  $('status-cars').textContent = `${cars.count} cars`;
}
let cars = null;

// ---------------------------------------------------------------- city swap
function installCity(nextModel) {
  runtime.scene.remove(city.group);
  disposeGroup(city.group);
  model = nextModel;
  ops = connectModel(model, onModelChange);
  city = buildCity(model);
  runtime.scene.add(city.group);
  city.setNight(runtime.isNight());
  runtime.fitShadowCamera(model.extentM);
  editor.replaceModel(model, ops, city);
  history.clear();
  rebuildCars();
  updateStats();
}

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    // materials are shared per-city registries — skip disposing here
  });
}

// ---------------------------------------------------------------- imagery
function setImageData(data, label) {
  imagery = data;
  drawPreview($('canvas-aerial'), data);
  $('source-status').textContent = label;
  $('btn-reconstruct').disabled = false;
  $('canvas-classify').getContext('2d').clearRect(0, 0, 256, 256);
  $('canvas-trace').getContext('2d').clearRect(0, 0, 256, 256);
}

$('btn-sample').addEventListener('click', () => {
  const data = generateSampleAerial(512, {
    sunElevation: Number($('param-sunelev').value),
    sunAzimuth: Number($('param-sunazim').value),
  });
  setImageData(data, 'Sample aerial generated (512×512, synthetic drone flight).');
  ui.setStatus('Sample aerial ready — press “Reconstruct city”.');
});

$('file-aerial').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = await fileToImageData(file);
    setImageData(data, `Aerial loaded: ${file.name} (${data.width}×${data.height}).`);
    ui.setStatus('Aerial loaded — adjust parameters, then reconstruct.');
  } catch (err) {
    ui.setStatus(`Failed to load aerial: ${err.message}`);
  } finally {
    event.target.value = '';
  }
});

$('file-dsm').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    dsmData = await fileToImageData(file);
    $('source-status').textContent += ` DSM: ${file.name} (white = tall, 0–${DSM_RANGE_M} m).`;
  } catch (err) {
    ui.setStatus(`Failed to load DSM: ${err.message}`);
  } finally {
    event.target.value = '';
  }
});

const DSM_RANGE_M = 80;

// ---------------------------------------------------------------- params
function bindSlider(paramId, outId, format) {
  const input = $(paramId);
  const out = $(outId);
  const apply = () => {
    out.textContent = format(Number(input.value));
  };
  input.addEventListener('input', apply);
  apply();
}
bindSlider('param-mpp', 'out-mpp', (v) => `${v.toFixed(1)} m/px`);
bindSlider('param-road', 'out-road', (v) => v.toFixed(2));
bindSlider('param-veg', 'out-veg', (v) => v.toFixed(2));
bindSlider('param-sunelev', 'out-sunelev', (v) => `${v}°`);
bindSlider('param-sunazim', 'out-sunazim', (v) => `${v}°`);
bindSlider('param-minb', 'out-minb', (v) => `${v} px`);

function pipelineParams() {
  return {
    mpp: Number($('param-mpp').value),
    roadSensitivity: Number($('param-road').value),
    vegThreshold: Number($('param-veg').value),
    sunElevation: Number($('param-sunelev').value),
    sunAzimuth: Number($('param-sunazim').value),
    minBuildingPx: Number($('param-minb').value),
    dsm: dsmData,
    dsmRangeM: DSM_RANGE_M,
    treeSpacingM: Number($('brush-treespacing').value),
  };
}

// ---------------------------------------------------------------- reconstruct
$('btn-reconstruct').addEventListener('click', () => {
  if (!imagery) return;
  const logEl = $('pipeline-log');
  logEl.textContent = '';
  const log = (msg) => {
    logEl.textContent += msg + '\n';
    logEl.scrollTop = logEl.scrollHeight;
  };

  ui.setStatus('Reconstructing… (CPU-side vision pipeline)');
  $('btn-reconstruct').disabled = true;

  setTimeout(() => {
    try {
      const result = reconstruct(imagery, pipelineParams(), log);
      drawPreview($('canvas-classify'), classificationPreview(result.classification));
      drawTrace($('canvas-trace'), result, imagery);

      installCity(adopt(result));
      model.name = 'Reconstructed city';
      frameCamera();
      ui.setStatus('City reconstructed — pick a tool and start editing.');
      if (e2e) {
        window.__E2E__ = {
          ok: true,
          buildings: model.buildings.length,
          roads: model.roads.length,
          trees: model.trees.length,
          blocks: model.blocks.length,
        };
        console.log('[e2e]', window.__E2E__);
      }
    } catch (err) {
      console.error(err);
      log('ERROR: ' + err.message);
      ui.setStatus('Reconstruction failed: ' + err.message);
      if (e2e) {
        window.__E2E__ = { ok: false, error: String(err) };
      }
    } finally {
      $('btn-reconstruct').disabled = !imagery;
    }
  }, 30);
});

function frameCamera() {
  const [w, d] = model.extentM;
  const r = Math.max(w, d) * 0.7;
  runtime.camera.position.set(r, r * 0.75, r);
  runtime.controls.target.set(0, 0, 0);
}

// ---------------------------------------------------------------- theme + sun
initThemes((themeId, conf) => {
  runtime.applyThemeScene(themeId, conf);
  city.setNight(!!conf.night);
});

const themeSelect = $('theme-select');
for (const [id, t] of Object.entries(THEMES)) {
  const opt = document.createElement('option');
  opt.value = id;
  opt.textContent = t.label;
  themeSelect.appendChild(opt);
}
themeSelect.value = getTheme();
themeSelect.addEventListener('change', () => setTheme(themeSelect.value));

const sunSlider = $('sun-slider');
sunSlider.addEventListener('input', () => {
  const deg = Number(sunSlider.value);
  $('sun-readout').textContent = `${deg}°`;
  runtime.positionSun(deg);
});

// ---------------------------------------------------------------- tools
for (const btn of document.querySelectorAll('.tool-btn')) {
  btn.addEventListener('click', () => editor.setTool(btn.dataset.tool));
}
editor.setTool('select');

// brush bindings
$('brush-type').addEventListener('change', (e) => {
  editor.brush.type = e.target.value;
});
$('brush-height').addEventListener('input', (e) => {
  editor.brush.height = Number(e.target.value);
  $('out-brushheight').textContent = `${e.target.value} m`;
});
$('brush-roadclass').addEventListener('change', (e) => {
  editor.brush.roadClass = e.target.value;
});
$('brush-treespacing').addEventListener('input', (e) => {
  editor.brush.treeSpacing = Number(e.target.value);
  $('out-treespacing').textContent = `${e.target.value} m`;
});
for (const chip of document.querySelectorAll('.zone-chip')) {
  chip.addEventListener('click', () => {
    editor.brush.zone = chip.dataset.zone;
    for (const c of document.querySelectorAll('.zone-chip')) {
      c.classList.toggle('is-active', c === chip);
    }
  });
}
document.querySelector('.zone-chip[data-zone="residential"]').classList.add('is-active');

// inspector buttons
$('btn-inspect-delete').addEventListener('click', () => {
  if (currentInspector?.onDelete) currentInspector.onDelete();
  ui.showInspector(null);
});
$('btn-inspect-close').addEventListener('click', () => ui.showInspector(null));

// history
history.onStateChange((canUndo, canRedo) => {
  $('btn-undo').disabled = !canUndo;
  $('btn-redo').disabled = !canRedo;
});
$('btn-undo').addEventListener('click', () => history.undo());
$('btn-redo').addEventListener('click', () => history.redo());

// export / import
$('btn-export').addEventListener('click', () => {
  exportCity(model);
  ui.setStatus('City exported as JSON.');
});
$('file-city').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const imported = await importCityFile(file);
    installCity(imported);
    frameCamera();
    ui.setStatus(`Imported “${model.name}” — ${model.buildings.length} buildings.`);
  } catch (err) {
    ui.setStatus('Import failed: ' + err.message);
  } finally {
    event.target.value = '';
  }
});

// ---------------------------------------------------------------- shortcuts
window.addEventListener('keydown', (event) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) history.redo();
    else history.undo();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    history.redo();
    return;
  }

  const tools = ['select', 'build', 'road', 'tree', 'erase', 'zone'];
  if (/^[1-6]$/.test(event.key)) {
    editor.setTool(tools[Number(event.key) - 1]);
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    if (editor.getTool() === 'road') return; // road tool handles its own
    event.preventDefault();
    editor.deleteSelection();
    return;
  }
  if (event.key === 'Escape') {
    editor.cancel();
    return;
  }
  if (event.key === 'Enter' && editor.getTool() === 'road') {
    editor.finishRoad();
    return;
  }
  if (event.key.toLowerCase() === 'n') {
    const nightTheme = getTheme() === 'night' ? 'daylight' : 'night';
    setTheme(nightTheme);
    themeSelect.value = nightTheme;
  }
});

// ---------------------------------------------------------------- inspector
function renderInspector(desc) {
  const kv = (label, value) =>
    `<div class="insp-kv"><span>${label}</span><strong>${value}</strong></div>`;

  if (desc.type === 'building') {
    return [
      kv('Footprint area', `${desc.areaM2} m²`),
      kv('Levels (est.)', desc.levels),
      kv('Origin', desc.source),
      `<label class="field-row"><span>Height</span>
        <span class="field-value"><input id="insp-height" type="range" min="4" max="160" step="1" value="${desc.heightM}" />
        <output id="out-inspheight">${desc.heightM} m</output></span></label>`,
      `<label class="field-row"><span>Zone</span>
        <select id="insp-zone" class="mini-select">
          ${['house', 'residential', 'commercial']
            .map((z) => `<option value="${z}" ${z === desc.zone ? 'selected' : ''}>${z}</option>`)
            .join('')}
        </select></label>`,
    ].join('');
  }
  if (desc.type === 'road') {
    return [
      kv('Length', `${desc.lengthM} m`),
      kv('Origin', 'reconstructed'),
      `<label class="field-row"><span>Width</span>
        <span class="field-value"><input id="insp-width" type="range" min="4" max="32" step="0.5" value="${desc.widthM}" />
        <output id="out-inspwidth">${desc.widthM} m</output></span></label>`,
      `<label class="field-row"><span>Class</span>
        <select id="insp-roadclass" class="mini-select">
          ${['street', 'avenue', 'highway']
            .map((c) => `<option value="${c}" ${c === desc.class ? 'selected' : ''}>${c}</option>`)
            .join('')}
        </select></label>`,
    ].join('');
  }
  if (desc.type === 'tree') {
    return [
      kv('Crown', `${desc.crownM} m`),
      `<label class="field-row"><span>Height</span>
        <span class="field-value"><input id="insp-height" type="range" min="2" max="40" step="0.5" value="${desc.heightM}" />
        <output id="out-inspheight">${desc.heightM} m</output></span></label>`,
    ].join('');
  }
  if (desc.type === 'block') {
    return [
      kv('Buildings', desc.buildingCount),
      kv('Area', `${desc.areaM2} m²`),
      `<label class="field-row"><span>Label</span>
        <input id="insp-label" class="mini-select" value="${desc.labelInput ?? ''}" placeholder="name this community" /></label>`,
      `<div class="zone-row" id="insp-zone-row">
        ${['residential', 'commercial', 'industrial', 'park']
          .map(
            (k) =>
              `<button class="zone-chip ${k === desc.kind ? 'is-active' : ''}" data-kind="${k}">${k}</button>`
          )
          .join('')}
      </div>`,
    ].join('');
  }
  return '';
}

function bindInspector(desc) {
  const height = $('insp-height');
  if (height) {
    height.addEventListener('input', () => {
      $('out-inspheight').textContent = `${height.value} m`;
      desc.onHeight(Number(height.value), false);
    });
    height.addEventListener('change', () => desc.onHeight(Number(height.value), true));
  }
  const width = $('insp-width');
  if (width) {
    width.addEventListener('input', () => {
      $('out-inspwidth').textContent = `${width.value} m`;
      desc.onWidth(Number(width.value), false);
    });
    width.addEventListener('change', () => desc.onWidth(Number(width.value), true));
  }
  const zone = $('insp-zone');
  if (zone) zone.addEventListener('change', () => desc.onZone(zone.value));
  const roadClass = $('insp-roadclass');
  if (roadClass) roadClass.addEventListener('change', () => desc.onClass(roadClass.value));
  const label = $('insp-label');
  if (label) label.addEventListener('change', () => desc.onLabel(label.value.trim()));
  for (const chip of document.querySelectorAll('#insp-zone-row .zone-chip')) {
    chip.addEventListener('click', () => desc.onKind(chip.dataset.kind));
  }
}

// ---------------------------------------------------------------- loop
let lastT = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;

  runtime.controls.update();
  if (cars) cars.update(dt);
  runtime.renderer.render(runtime.scene, runtime.camera);

  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum > 0.5) {
    $('stat-fps').textContent = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0;
    fpsFrames = 0;
  }
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------- boot
const e2e = new URLSearchParams(location.search).has('e2e');
if (e2e) {
  // test hooks for scripts/e2e.mjs — never exposed in normal sessions
  window.__cityDebug = {
    get model() {
      return model;
    },
    editor,
    history,
    render() {
      // manual frame for headless/occluded windows where rAF is suspended —
      // lets harnesses screenshot a presented canvas
      runtime.controls.update();
      if (cars) cars.update(1 / 60);
      runtime.renderer.render(runtime.scene, runtime.camera);
    },
  };
  $('btn-sample').click();
  $('btn-reconstruct').click();
  // reconstruction runs in a setTimeout — render one frame once it lands so
  // the very first screenshot already shows the built city
  setTimeout(() => window.__cityDebug.render(), 400);
} else {
  const draft = loadDraft();
  if (draft && (draft.buildings.length || draft.roads.length)) {
    installCity(draft);
    frameCamera();
    ui.setStatus(`Restored draft “${model.name}” from your last session.`);
  }
  ui.setStatus('Ready — generate a sample aerial or upload your own orthophoto.');
}
updateStats();
