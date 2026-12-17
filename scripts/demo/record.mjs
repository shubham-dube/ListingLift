// Records the narrated product demo with Playwright, timed to the narration.
//
//   node scripts/demo/record.mjs <audio_dir> <out_dir>
//
// Needs the app running (APP_URL, default http://localhost:3000) against an API
// with a working LLM key: the "submit" scene starts a REAL optimization.
// Writes <out_dir>/video.webm and <out_dir>/timeline.json (scene start offsets).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// Resolved like require() so a globally installed Playwright is found too.
const { chromium } = createRequire(import.meta.url)('playwright');
const [audioDir, outDir] = process.argv.slice(2);
if (!audioDir || !outDir) throw new Error('usage: record.mjs <audio_dir> <out_dir>');
const APP = process.env.APP_URL ?? 'http://localhost:3000';
const script = JSON.parse(readFileSync(path.join(here, 'script.json'), 'utf8'));
const durations = JSON.parse(readFileSync(path.join(audioDir, 'durations.json'), 'utf8'));
const slidesUrl = pathToFileURL(path.join(here, 'slides.html')).href;
mkdirSync(outDir, { recursive: true });

const W = 1280;
const H = 720;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: W, height: H },
  recordVideo: { dir: outDir, size: { width: W, height: H } },
  colorScheme: 'light',
});
// Subtitle bar, re-created on every document.
await context.addInitScript(() => {
  const mount = () => {
    if (document.getElementById('demo-sub')) return;
    const el = document.createElement('div');
    el.id = 'demo-sub';
    el.style.cssText =
      'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);max-width:1040px;z-index:99999;' +
      'background:rgba(20,20,24,.82);color:#fff;font:500 17px/1.45 Inter,system-ui,sans-serif;' +
      'padding:9px 16px;border-radius:10px;text-align:center;pointer-events:none;transition:opacity .2s;opacity:0';
    document.body.appendChild(el);
  };
  window.__setSub = (text) => {
    mount();
    const el = document.getElementById('demo-sub');
    el.textContent = text;
    el.style.opacity = text ? '1' : '0';
  };
  window.__sub && window.__setSub(window.__sub);
});
if (process.env.DEMO_RUN_ID) {
  // Replay mode never presents canned output as a live run.
  await context.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const w = document.createElement('div');
      w.textContent = 'PREVIEW · demo data, not a live AI run';
      w.style.cssText = 'position:fixed;top:12px;right:12px;z-index:99999;background:#b91c1c;color:#fff;font:600 12px/1 system-ui;padding:6px 10px;border-radius:6px;pointer-events:none';
      document.body.appendChild(w);
    });
  });
}
const page = await context.newPage();
const t0 = Date.now();
const timeline = [];

let subToken = 0;
let currentSub = '';
async function applySub() {
  await page.evaluate((t) => window.__setSub?.(t), currentSub).catch(() => {});
}
page.on('load', () => applySub());

/** Shows the narration as sentence-sized subtitles, paced by character count. */
async function subtitles(text, totalMs) {
  const token = ++subToken;
  const parts = text.match(/[^.!?:]+[.!?:]+(\s|$)|[^.!?:]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  const chars = parts.reduce((n, p) => n + p.length, 0);
  for (const part of parts) {
    if (token !== subToken) return;
    currentSub = part;
    await applySub();
    await sleep((part.length / chars) * totalMs);
  }
  if (token === subToken) {
    currentSub = '';
    await applySub();
  }
}

const smooth = (selectorOrY) =>
  page.evaluate((s) => {
    if (typeof s === 'number') return window.scrollTo({ top: s, behavior: 'smooth' });
    const el = document.querySelector(s);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
  }, selectorOrY);
const scrollToText = (text) =>
  page.evaluate((t) => {
    const el = [...document.querySelectorAll('h1,h2,h3,summary,span,p')].find((n) => n.textContent?.trim().startsWith(t));
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
  }, text);
async function typeSlowly(selector, text, delay = 70) {
  await page.click(selector);
  await page.keyboard.type(text, { delay });
}

const actions = {
  async home() {
    await page.goto(APP, { waitUntil: 'networkidle' });
  },
  async homeTour(ms) {
    await sleep(ms * 0.2);
    await typeSlowly('#asin-input', 'https://www.amazon.in/dp/B0CHWRXH8B', 35);
    await sleep(ms * 0.2);
    await page.fill('#asin-input', '');
    await page.selectOption('#marketplace', 'US');
    await smooth('#how');
    await sleep(ms * 0.2);
    await smooth('#recent');
    await sleep(ms * 0.15);
    await smooth(0);
  },
  async submit(ms) {
    await sleep(ms * 0.25);
    await typeSlowly('#asin-input', script.asin, 110);
    await sleep(ms * 0.2);
    await page.check('text=Re-fetch live listing');
    await sleep(Math.max(0, ms * 0.85 - (Date.now() - sceneStart)));
    // DEMO_RUN_ID replays an existing run (pipeline testing without an LLM key).
    if (process.env.DEMO_RUN_ID) await page.goto(`${APP}/runs/${process.env.DEMO_RUN_ID}`);
    else await page.click('button[type=submit]');
  },
  async progress() {
    await page.waitForURL(/\/runs\//, { timeout: 30_000 });
    await page.waitForSelector('[aria-label="Listing score"], .card[role="alert"]', { timeout: 300_000 });
    if (await page.$('.card[role="alert"]')) throw new Error('The live run failed; check the API logs.');
  },
  async score() {
    await smooth(0);
  },
  async compareTitle(ms) {
    await smooth('[aria-label="Side-by-side comparison"]');
    await sleep(ms * 0.45);
    await page.click('button[aria-pressed]');
    await sleep(ms * 0.12);
    await page.click('button[aria-pressed]');
  },
  async bullets(ms) {
    await scrollToText('Bullet points');
    for (let i = 0; i < 4; i++) {
      await sleep(ms / 5);
      await page.mouse.wheel(0, 230);
    }
  },
  async description(ms) {
    await scrollToText('Description');
    await sleep(ms * 0.45);
    await scrollToText('Suggested keywords');
  },
  async compliance(ms) {
    await scrollToText('Amazon style');
    await sleep(ms * 0.45);
    await page.click('summary');
    await sleep(300);
    await smooth(999_999);
  },
  async history(ms) {
    await page.click('a[href="/history"]');
    await page.waitForURL(/\/history$/);
    await sleep(ms * 0.45);
    await typeSlowly('#history-search', 'airpods', 120);
  },
  async timeline() {
    await page.click('a[href^="/history/"]');
    await page.waitForSelector('[aria-labelledby="timeline"] li', { timeout: 15_000 });
  },
};

let sceneStart = 0;
for (const scene of script.scenes) {
  const ms = durations[scene.id] * 1000;
  sceneStart = Date.now();
  timeline.push({ id: scene.id, startMs: sceneStart - t0 });
  console.log(`▶ ${scene.id} (${(ms / 1000).toFixed(1)}s)`);
  const sub = subtitles(scene.text, ms);
  if (scene.action.startsWith('slide:')) {
    await page.goto(`${slidesUrl}?s=${scene.action.split(':')[1]}`);
  } else {
    await actions[scene.action](ms);
  }
  // Each scene lasts at least as long as its narration, plus a short pause.
  const rest = ms + 500 - (Date.now() - sceneStart);
  if (rest > 0) await sleep(rest);
  await sub;
}
await sleep(1500);
const totalMs = Date.now() - t0;
await context.close();
await browser.close();

const webm = readdirSync(outDir).find((f) => f.endsWith('.webm') && f !== 'video.webm');
renameSync(path.join(outDir, webm), path.join(outDir, 'video.webm'));
writeFileSync(path.join(outDir, 'timeline.json'), JSON.stringify({ totalMs, scenes: timeline }, null, 2));
console.log(`recorded ${(totalMs / 60000).toFixed(1)} min`);
