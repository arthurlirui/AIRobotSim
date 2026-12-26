// Push Alphabet · 字母推排 — browser demo entry point.
// Wires the DOM HUD, the Rapier 2D planner runner (src/sim) and the Three.js scene.

import { initRapier } from './sim/sim.js';
import { buildWord } from './sim/layout.js';
import { WordRunner, PLAN } from './sim/planner.js';
import { PushScene } from './view/scene.js';
import { applyLang, detectLang, getLang, setLang, t } from './i18n.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') === '1';
const EMBED = params.get('embed') === '1';
if (SHOT) document.body.classList.add('shot');
if (EMBED) document.body.classList.add('embed');
applyLang(detectLang());

const PRESETS = ['AUTOLAB', 'CAT', 'ROBOTIC', 'HELLO', 'JAZZ'];
const CAMERAS = ['side', 'top', 'corner'];
const SPEEDS = [1, 2, 4, 8];

const els = {
  loading: document.getElementById('loading'),
  wordInput: document.getElementById('word-input'),
  seedInput: document.getElementById('seed-input'),
  bRun: document.getElementById('b-run'),
  bReset: document.getElementById('b-reset'),
  bLang: document.getElementById('b-lang'),
  error: document.getElementById('word-error'),
  presetRow: document.getElementById('preset-row'),
  speedRow: document.getElementById('speed-row'),
  camRow: document.getElementById('cam-row'),
  tmStatus: document.getElementById('tm-status'),
  tmPlaced: document.getElementById('tm-placed'),
  tmSteps: document.getElementById('tm-steps'),
  tmPushes: document.getElementById('tm-pushes'),
  tmTime: document.getElementById('tm-time'),
  tmLeft: document.getElementById('tm-left'),
  tmRight: document.getElementById('tm-right'),
  letterList: document.getElementById('letter-list'),
  banner: document.getElementById('banner'),
  bannerMain: document.getElementById('banner-main'),
  bannerSub: document.getElementById('banner-sub'),
  bootError: document.getElementById('boot-error'),
};

const app = {
  R: null,
  scene: null,
  ready: false,
  wordInfo: null,
  seed: 7,
  runner: null,
  speed: 2,
  paused: false,
  accum: 0,
  doneShown: false,
  lastErrorKey: null,
  lastErrorVars: null,
  renderClock: 0,
  lastTelemetry: -1,
  letterRows: [],
};

// ------------------------------------------------------------------ helpers
function errorText(key, vars) {
  let s = t(key);
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

function buildErrorText(info) {
  if (!info || info.ok) return '';
  if (info.code) return errorText(`error.${info.code}`, info.vars);
  return info.reason || t('error.empty');
}

function showError(text) {
  els.error.hidden = false;
  els.error.textContent = text;
}
function hideError() {
  els.error.hidden = true;
  els.error.textContent = '';
  app.lastErrorKey = null;
  app.lastErrorVars = null;
}

function updateLangButton() {
  els.bLang.textContent = getLang() === 'zh' ? 'EN' : '中文';
}

function syncSpeedButtons() {
  els.speedRow.querySelectorAll('.sp').forEach((b) => {
    b.classList.toggle('on', Number(b.dataset.speed) === app.speed);
  });
}

function highlightPresets() {
  const w = (app.wordInfo?.word || '').toUpperCase();
  els.presetRow.querySelectorAll('.chip').forEach((b) => {
    b.classList.toggle('on', b.dataset.word === w);
  });
}

function letterStates() {
  const runner = app.runner;
  if (!runner) return [];
  const n = runner.wordInfo.letters.length;
  const out = new Array(n).fill('idle');
  for (let i = 0; i < n; i++) {
    if (runner.done) {
      out[i] = runner.verdict.letters[i].placed ? 'placed' : 'failed';
      continue;
    }
    const l = runner.runners.left, r = runner.runners.right;
    if (l.placed.has(i) || r.placed.has(i)) out[i] = 'placed';
    else if (runner.failed.has(i)) out[i] = 'failed';
    else if (l.active === i || r.active === i) out[i] = 'active';
    else out[i] = 'idle';
  }
  return out;
}

function makeView(instant = false) {
  const runner = app.runner;
  if (!runner) return null;
  return {
    poses: runner.sim.getPoses(),
    pushers: {
      left: runner.sim.getPusher('left'),
      right: runner.sim.getPusher('right'),
    },
    letterState: letterStates(),
    instant,
  };
}

function buildLetterRows() {
  els.letterList.innerHTML = '';
  app.letterRows = [];
  const info = app.wordInfo;
  if (!info) return;
  for (const l of info.letters) {
    const row = document.createElement('div');
    row.className = `letter-row ${l.ink}`;
    row.innerHTML = `
      <span class="glyph">${l.ch}</span>
      <span class="tag">${l.tag}</span>
      <span class="state"></span>
      <span class="err">—</span>`;
    els.letterList.appendChild(row);
    app.letterRows.push(row);
  }
}

function updateLetterRows(states) {
  const runner = app.runner;
  if (!runner) return;
  const poses = runner.sim.getPoses();
  const info = runner.wordInfo;
  for (let i = 0; i < app.letterRows.length; i++) {
    const row = app.letterRows[i];
    const st = states[i];
    row.classList.remove('placed', 'active', 'failed');
    if (st === 'placed') row.classList.add('placed');
    else if (st === 'active') row.classList.add('active');
    else if (st === 'failed') row.classList.add('failed');
    const stateEl = row.querySelector('.state');
    const stateKey = st === 'placed' ? 'letter.placed'
      : st === 'failed' ? 'letter.failed'
      : st === 'active' ? 'letter.working' : 'letter.waiting';
    let label = t(stateKey);
    if (st === 'active') {
      const arm = runner.runners.left.active === i ? 'left'
        : runner.runners.right.active === i ? 'right' : null;
      if (arm) label = `${arm === 'left' ? 'L' : 'R'} · ${label}`;
    }
    stateEl.textContent = label;
    const p = poses[i];
    const g = info.letters[i].goal;
    if (p) {
      const dp = Math.hypot(p.x - g.x, p.y - g.y) * 1000;
      row.querySelector('.err').textContent = `${dp.toFixed(1)}mm`;
    }
  }
}

function armLabel(arm) {
  const runner = app.runner;
  const r = runner.runners[arm];
  let label = t(`arm.${r.state}`);
  if (runner.done) label = r.active == null && r.queue.length === 0 ? t('arm.done') : label;
  if (r.active != null) {
    const ch = runner.wordInfo.letters[r.active].ch;
    label = `${ch} · ${label}`;
  }
  return label;
}

function updateTelemetry(force = false) {
  if (!app.runner) return;
  if (!force && app.renderClock - app.lastTelemetry < 0.1) return;
  app.lastTelemetry = app.renderClock;
  const runner = app.runner;
  const states = letterStates();
  let placed = 0;
  for (const s of states) if (s === 'placed') placed++;
  const n = runner.wordInfo.letters.length;
  const statusKey = runner.done
    ? (runner.success ? 'status.spelled' : 'status.incomplete')
    : 'status.running';
  els.tmStatus.textContent = t(statusKey);
  els.tmStatus.className = 'val ' + (runner.done ? (runner.success ? 'green' : 'bad') : 'ok');
  els.tmPlaced.textContent = `${placed}/${n}`;
  els.tmPlaced.className = 'val' + (placed === n ? ' green' : '');
  els.tmSteps.textContent = String(runner.plannerSteps);
  els.tmPushes.textContent = String(runner.pushes);
  els.tmTime.textContent = `${runner.time.toFixed(1)} s`;
  els.tmLeft.textContent = armLabel('left');
  els.tmRight.textContent = armLabel('right');
  updateLetterRows(states);
}

function updateBanner() {
  if (!app.runner?.verdict) return;
  const v = app.runner.verdict;
  els.banner.hidden = false;
  els.banner.classList.toggle('fail', !v.success);
  els.bannerMain.textContent = `${t(v.success ? 'banner.spelled' : 'banner.incomplete')} · ${v.word}`;
  let sub;
  if (v.success) {
    sub = `${v.nPlaced}/${v.nLetters} ${t('banner.spelledSub')} · ${v.simTime.toFixed(1)} s · ${v.pushes} ${t('telemetry.pushes').toLowerCase()}`;
  } else {
    const missing = v.letters.filter((l) => !l.placed).map((l) => l.letter).join(', ');
    sub = `${v.nPlaced}/${v.nLetters} ${t('banner.incompleteSub')} · ${t('banner.missing')}: ${missing}`;
  }
  els.bannerSub.textContent = sub;
}

function showVerdictIfDone() {
  if (!app.runner?.done || app.doneShown) return;
  app.doneShown = true;
  updateBanner();
}

function hideBanner() {
  els.banner.hidden = true;
}

// ------------------------------------------------------------------ sessions
function startSession(rawWord, seed) {
  const info = buildWord(rawWord);
  if (!info.ok) {
    app.lastErrorKey = info.code ? `error.${info.code}` : null;
    app.lastErrorVars = info.vars || null;
    showError(buildErrorText(info));
    return false;
  }
  let runner;
  try {
    runner = new WordRunner(app.R, info, Number.isFinite(seed) ? seed : 0);
  } catch (e) {
    app.lastErrorKey = 'error.layout';
    app.lastErrorVars = null;
    showError(t('error.layout'));
    return false;
  }
  hideError();
  if (app.runner) app.runner.dispose();
  app.wordInfo = info;
  app.seed = seed;
  app.runner = runner;
  app.doneShown = false;
  app.paused = false;
  app.accum = 0;
  els.wordInput.value = info.word;
  els.seedInput.value = String(seed);
  app.scene.setWord(info);
  buildLetterRows();
  hideBanner();
  highlightPresets();
  app.scene.update(makeView(true), 0, 0);
  app.scene.render();
  updateTelemetry(true);
  return true;
}

function runFromUI() {
  const raw = els.wordInput.value;
  const seed = Math.max(0, Math.floor(Number(els.seedInput.value) || 0));
  if (!raw.trim()) {
    app.lastErrorKey = 'error.empty';
    app.lastErrorVars = null;
    showError(t('error.empty'));
    return;
  }
  startSession(raw, seed);
}

// ------------------------------------------------------------------ frame loop
let lastFrame = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  app.renderClock += dt;
  if (!app.ready || !app.scene) return;
  if (app.runner) {
    if (!app.paused && !app.runner.done) {
      app.accum += dt * app.speed;
      let budget = 160;
      while (app.accum >= PLAN.ctrlDt && budget-- > 0 && !app.runner.done) {
        app.runner.stepOnce();
        app.accum -= PLAN.ctrlDt;
      }
      if (app.accum > PLAN.ctrlDt * 12) app.accum = 0;
    }
    app.scene.update(makeView(false), dt, app.renderClock);
    app.scene.render();
    updateTelemetry(false);
    showVerdictIfDone();
  } else {
    app.scene.render();
  }
}

// ------------------------------------------------------------------ UI wiring
function buildPresets() {
  els.presetRow.innerHTML = '';
  for (const w of PRESETS) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.dataset.word = w;
    b.textContent = w;
    b.addEventListener('click', () => {
      els.wordInput.value = w;
      startSession(w, Math.max(0, Math.floor(Number(els.seedInput.value) || 0)));
    });
    els.presetRow.appendChild(b);
  }
}

function wireUI() {
  buildPresets();
  els.bRun.addEventListener('click', runFromUI);
  els.wordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runFromUI(); }
  });
  els.wordInput.addEventListener('input', () => {
    const pos = els.wordInput.selectionStart;
    els.wordInput.value = els.wordInput.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 7);
    els.wordInput.setSelectionRange(pos, pos);
  });
  els.bReset.addEventListener('click', () => {
    els.wordInput.value = app.wordInfo?.word || els.wordInput.value;
    startSession(els.wordInput.value, Math.max(0, Math.floor(Number(els.seedInput.value) || 0)));
  });
  els.seedInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runFromUI(); }
  });
  els.speedRow.addEventListener('click', (e) => {
    const b = e.target.closest('.sp');
    if (!b) return;
    app.speed = Number(b.dataset.speed);
    syncSpeedButtons();
  });
  els.camRow.addEventListener('click', (e) => {
    const b = e.target.closest('.cam');
    if (!b) return;
    els.camRow.querySelectorAll('.cam').forEach((x) => x.classList.toggle('on', x === b));
    app.scene.setCamera(b.dataset.cam, true);
  });
  els.bLang.addEventListener('click', () => {
    setLang(getLang() === 'zh' ? 'en' : 'zh');
  });
  document.addEventListener('langchange', () => {
    updateLangButton();
    if (app.lastErrorKey) showError(errorText(app.lastErrorKey, app.lastErrorVars));
    if (app.doneShown) updateBanner();
    updateTelemetry(true);
  });
  updateLangButton();
}

// ------------------------------------------------------------------ boot
async function boot() {
  wireUI();
  try {
    app.R = await initRapier();
    app.scene = new PushScene(document.getElementById('app'));
    app.ready = true;
    els.loading.classList.add('hide');

    const sp = Number(params.get('speed'));
    if (SPEEDS.includes(sp)) {
      app.speed = sp;
      syncSpeedButtons();
    }
    const cam = params.get('camera');
    if (CAMERAS.includes(cam)) {
      app.scene.setCamera(cam, false);
      els.camRow.querySelectorAll('.cam').forEach((x) => x.classList.toggle('on', x.dataset.cam === cam));
    }

    const initWord = params.get('word') || 'AUTOLAB';
    const seedRaw = parseInt(params.get('seed'), 10);
    const initSeed = Number.isFinite(seedRaw) ? Math.max(0, seedRaw) : 7;
    const ok = startSession(initWord, initSeed);
    if (!ok) {
      // keep the demo usable if a URL word was invalid; show why in the HUD
      const badInfo = buildWord(initWord);
      const savedKey = app.lastErrorKey, savedVars = app.lastErrorVars;
      if (String(initWord).toUpperCase() !== 'AUTOLAB') {
        startSession('AUTOLAB', 7);
        app.lastErrorKey = savedKey || (badInfo.code ? `error.${badInfo.code}` : null);
        app.lastErrorVars = savedVars || badInfo.vars || null;
        if (app.lastErrorKey) showError(errorText(app.lastErrorKey, app.lastErrorVars));
        els.wordInput.value = String(initWord).toUpperCase().slice(0, 7) || 'AUTOLAB';
      }
    }
    if (params.get('autoplay') === '0') app.paused = true;

    // test / poster hook
    window.__pushAlphabet = {
      get ready() { return app.ready; },
      get runner() { return app.runner; },
      get scene() { return app.scene; },
      app,
      setWord(word, seed) {
        app.paused = true;
        return startSession(word, seed == null ? app.seed : seed);
      },
      setSeed(seed) {
        return startSession(app.wordInfo?.word || els.wordInput.value, seed);
      },
      setSpeed(speed) {
        if (SPEEDS.includes(Number(speed))) { app.speed = Number(speed); syncSpeedButtons(); }
      },
      state() {
        const r = app.runner;
        if (!r) return null;
        return {
          word: r.wordInfo.word,
          seed: r.seed,
          time: r.time,
          done: r.done,
          success: r.success,
          verdict: r.verdict,
          placedNow: letterStates().filter((s) => s === 'placed').length,
          letterState: letterStates(),
          plannerSteps: r.plannerSteps,
          pushes: r.pushes,
          pushers: { left: r.sim.getPusher('left'), right: r.sim.getPusher('right') },
          poses: r.sim.getPoses(),
        };
      },
      pause() { app.paused = true; },
      resume() { app.paused = false; },
      fastForward(seconds) {
        app.paused = true;
        const r = app.runner;
        if (!r) return 0;
        const ticks = Math.round(seconds / PLAN.ctrlDt);
        for (let i = 0; i < ticks && !r.done; i++) r.stepOnce();
        app.scene.update(makeView(true), 0, app.renderClock);
        app.scene.render();
        updateTelemetry(true);
        showVerdictIfDone();
        return r.time;
      },
      advanceUntilPlaced(n, maxSeconds = 90) {
        app.paused = true;
        const r = app.runner;
        if (!r) return 0;
        const maxTicks = Math.round(maxSeconds / PLAN.ctrlDt);
        for (let i = 0; i < maxTicks && !r.done; i++) {
          r.stepOnce();
          if (letterStates().filter((s) => s === 'placed').length >= n) break;
        }
        app.scene.update(makeView(true), 0, app.renderClock);
        app.scene.render();
        updateTelemetry(true);
        showVerdictIfDone();
        return r.time;
      },
      advanceUntilDone(maxSeconds = 90) {
        app.paused = true;
        const r = app.runner;
        if (!r) return 0;
        const maxTicks = Math.round(maxSeconds / PLAN.ctrlDt);
        for (let i = 0; i < maxTicks && !r.done; i++) r.stepOnce();
        app.scene.update(makeView(true), 0, app.renderClock);
        app.scene.render();
        updateTelemetry(true);
        showVerdictIfDone();
        return r.time;
      },
    };
    requestAnimationFrame(frame);
  } catch (e) {
    console.error(e);
    els.loading.classList.add('hide');
    els.bootError.hidden = false;
    els.bootError.textContent = `Failed to start: ${e?.message || e}`;
  }
}

boot();
