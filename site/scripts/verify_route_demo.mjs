// Verify the route explainer against a real, visible Chromium media pipeline.
// Reuses an existing local Puppeteer package and the current site on port 3010.
// Usage: node site/scripts/verify_route_demo.mjs [homepage-url]

import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require('puppeteer');
} catch {
  puppeteer = require('../../demo/Robot-Arm-Simulator/node_modules/puppeteer');
}

const home = process.argv[2] || 'http://127.0.0.1:3010/#how';
const review = resolve('examples/demos/output_demos/route_explainer_review');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const record = (name, data) => {
  results.push({ name, ...data });
  console.log(JSON.stringify({ name, ...data }));
};
const assert = (condition, name, details = {}) => {
  if (!condition) throw new Error(`${name}: ${JSON.stringify(details)}`);
  record(name, { pass: true, ...details });
};

async function scrollToTour(page) {
  await page.evaluate(() => {
    const video = document.querySelector('video[aria-label*="Video playback controls"], video[aria-label*="视频播放控制"]');
    if (!video) throw new Error('Route video not found');
    video.closest('section')?.scrollIntoView({ block: 'center' });
  });
  await page.waitForFunction(() => {
    const host = document.querySelector('video')?.closest('section');
    if (!host) return false;
    const rect = host.getBoundingClientRect();
    const overlap = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
    return overlap / Math.max(1, Math.min(rect.height, innerHeight)) >= 0.3;
  }, { timeout: 6000, polling: 100 });
  await sleep(250);
}

async function media(page) {
  return page.evaluate(() => {
    const video = document.querySelector('video');
    return video ? {
      paused: video.paused,
      time: video.currentTime,
      ready: video.readyState,
      src: video.getAttribute('src'),
      error: video.error?.code || null,
    } : null;
  });
}

function observeErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
try {
  await mkdir(review, { recursive: true });
  const page = await browser.newPage();
  const errors = observeErrors(page);
  await page.setViewport({ width: 1440, height: 1100, deviceScaleFactor: 1 });
  await page.goto(home, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('video[aria-label*="Video playback controls"]', { timeout: 15000 });
  await scrollToTour(page);
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && !video.paused && video.readyState >= 2 && video.currentTime > 0.4;
  }, { timeout: 10000, polling: 150 });
  const live = await media(page);
  assert(live && !live.paused && live.ready >= 2, 'actual desktop playback', live);
  assert(live.error === null, 'no media decoding error', live);

  await page.evaluate(() => {
    const pause = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === 'Pause');
    if (!pause) throw new Error('Pause control not found');
    pause.click();
  });
  await page.waitForFunction(() => document.querySelector('video').paused, { timeout: 5000, polling: 100 });
  const pauseTime = (await media(page)).time;
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(600);
  const offscreen = await media(page);
  assert(offscreen.paused, 'leaving viewport pauses media', offscreen);
  assert(Math.abs(offscreen.time - pauseTime) < 0.08, 'offscreen pause retains time', { pauseTime, offscreen });

  await scrollToTour(page);
  await sleep(500);
  assert((await media(page)).paused, 'manual pause is not automatically resumed', await media(page));

  record('available chapter labels', await page.evaluate(() => [...document.querySelectorAll('nav button')].map((el) => el.textContent.replace(/\s+/g, ' ').trim())));
  await page.evaluate(() => {
    const chapter = [...document.querySelectorAll('button')].find((el) =>
      el.textContent.replace(/\s+/g, ' ').toLowerCase().includes('from task intent to an executable chain')
    );
    if (!chapter) throw new Error('Chapter five not found');
    chapter.click();
  });
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && !video.paused && Math.abs(video.currentTime - 17) < 0.75;
  }, { timeout: 7000, polling: 100 });
  await page.evaluate(() => document.querySelector('video').pause());
  record('chapter seek', await media(page));

  await page.evaluate(() => {
    const toggle = [...document.querySelectorAll('header button[title="Switch language"]')].find((el) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return style.display !== 'none' && box.width > 0;
    });
    if (!toggle) throw new Error('Language switch not found');
    toggle.click();
  });
  await page.waitForFunction(() => document.documentElement.lang === 'zh-CN', { timeout: 3000, polling: 100 });
  const headings = await page.$$eval('h2', (elements) => elements.map((element) => element.textContent));
  assert(headings.some((text) => text.includes('从真实世界到智能行动')), 'Chinese route copy', { headings });

  await page.setViewport({ width: 390, height: 1050, deviceScaleFactor: 1 });
  await scrollToTour(page);
  const widths = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }));
  assert(widths.content <= widths.viewport, 'mobile has no horizontal document overflow', widths);
  const touch = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')].filter((button) => button.textContent.includes('播放') || button.textContent.includes('暂停'));
    return buttons.map((button) => button.getBoundingClientRect().height);
  });
  assert(touch.length > 0 && touch.every((height) => height >= 44), 'mobile play controls meet touch size', { touch });
  await page.evaluate(() => {
    const chapter = [...document.querySelectorAll('button')].find((el) => el.textContent.includes('02 从影像到可计算场景'));
    if (chapter) chapter.click();
  });
  await page.waitForFunction(() => document.querySelector('video').currentTime > 5.4, { timeout: 6000, polling: 120 });
  await page.evaluate(() => document.querySelector('video').pause());
  await scrollToTour(page);
  await page.screenshot({ path: resolve(review, 'route-mobile.png') });

  await page.setViewport({ width: 1440, height: 1100, deviceScaleFactor: 1 });
  await scrollToTour(page);
  await page.screenshot({ path: resolve(review, 'route-desktop.png') });

  await page.evaluate(() => {
    const video = document.querySelector('video');
    video.pause();
    video.currentTime = video.duration - 0.15;
  });
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video.paused && Math.abs(video.currentTime - 26.85) < 0.08;
  }, { timeout: 4000, polling: 80 });
  record('seek-to-end', await media(page));
  const clicked = await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find((element) => {
      const rect = element.getBoundingClientRect();
      return element.textContent.includes('播放技术巡览') && rect.width > 0;
    });
    if (!button) throw new Error('Playback control not found');
    button.click();
    return button.textContent;
  });
  record('requested playback to the end', { clicked, visibility: await page.evaluate(() => document.visibilityState) });
  try {
    await page.waitForFunction(() => document.querySelector('video').ended, { timeout: 7000, polling: 100 });
  } catch (error) {
    record('timeout waiting for end', { media: await media(page), status: await page.$$eval('[role="status"]', (elements) => elements.map((element) => element.textContent)) });
    throw error;
  }
  const replayVisible = await page.$$eval('button', (buttons) => buttons.some((button) => button.textContent.includes('重新播放')));
  assert(replayVisible, 'completed video offers replay');
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find((element) => element.textContent.includes('重新播放'));
    if (!button) throw new Error('Replay control not found');
    button.click();
  });
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && !video.paused && video.currentTime < 2;
  }, { timeout: 6000, polling: 100 });
  record('replay starts again from the beginning', await media(page));
  await page.evaluate(() => document.querySelector('video').pause());

  assert(errors.length === 0, 'no uncaught page errors', { errors });

  const reduced = await browser.newPage();
  await reduced.setViewport({ width: 1440, height: 1100, deviceScaleFactor: 1 });
  await reduced.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await reduced.goto(home, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await scrollToTour(reduced);
  await sleep(1400);
  const reducedMedia = await media(reduced);
  assert(reducedMedia.paused && reducedMedia.time === 0, 'reduced motion starts as a still poster', reducedMedia);
  await reduced.close();

  const rejected = await browser.newPage();
  await rejected.setViewport({ width: 1440, height: 1100, deviceScaleFactor: 1 });
  await rejected.evaluateOnNewDocument(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('Blocked by test', 'NotAllowedError'));
  });
  await rejected.goto(home, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await scrollToTour(rejected);
  await rejected.waitForFunction(() => /Autoplay was blocked|阻止了自动播放/.test(document.querySelector('[role="status"]')?.textContent || ''), { timeout: 7000, polling: 120 });
  record('play rejection keeps an explicit retry path', await rejected.$$eval('[role="status"]', (elements) => elements.map((element) => element.textContent)));
  await rejected.close();

  const failed = await browser.newPage();
  await failed.setViewport({ width: 1440, height: 1100, deviceScaleFactor: 1 });
  await failed.setRequestInterception(true);
  failed.on('request', (request) => {
    if (request.url().endsWith('/videos/route-explainer.mp4')) request.abort();
    else request.continue();
  });
  await failed.goto(home, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await scrollToTour(failed);
  await failed.waitForFunction(() => /recording could not load|暂时无法加载/.test(document.querySelector('[role="status"]')?.textContent || ''), { timeout: 8000, polling: 120 });
  record('media failure retains default controls and poster', await failed.$$eval('[role="status"]', (elements) => elements.map((element) => element.textContent)));
  await failed.close();
} finally {
  await browser.close();
}

console.log(JSON.stringify({ ok: true, results }, null, 2));
