// What the browser checks share: the server of the packed site, the browser, the report, keys and the settings panel, and waits that end when the game is ready for more.

import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export { toTitle } from './boot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
/** The packed site, which the checks play. */
export const docs = path.resolve(here, '../../../docs');

/** wasm/build/<name>-test/, for the pictures and files of a check. */
export function folderOf(name) {
  const folder = path.resolve(here, `../../build/${name}-test`);
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain' };

/** Serves a site from a sub-path, as GitHub Pages does: {url, asked (with the queries), missing, close()}. */
export async function serve(folder = docs) {
  const asked = [], missing = [];
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    asked.push(req.url.replace('/game-tyrian/', ''));
    let rel = url.startsWith('/game-tyrian/') ? url.slice('/game-tyrian'.length) : null;
    if (rel === '/') rel = '/index.html';
    const file = rel && path.join(folder, rel);
    if (!file || !file.startsWith(folder + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { missing.push(url); res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://localhost:${server.address().port}/game-tyrian/`, asked, missing, close: () => server.close() };
}

/** Chrome's flags for a check. */
export const launchArgs = (size, extra = []) => ['--mute-audio', '--raptor-other-desktop', `--window-size=${size}`,
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion', ...extra];

/** A Chrome with a window (run the check on a desktop of its own), from the Playwright that npx has. */
export async function launch(size = '1000,720', extra = []) {
  const npx = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
  const have = path.join(process.env.LOCALAPPDATA, 'ms-playwright');
  const home = fs.readdirSync(npx).map((d) => path.join(npx, d, 'node_modules')).find((d) => {
    const list = path.join(d, 'playwright-core', 'browsers.json');
    if (!fs.existsSync(path.join(d, 'playwright')) || !fs.existsSync(list)) return false;
    const c = JSON.parse(fs.readFileSync(list, 'utf8')).browsers.find((b) => b.name === 'chromium');
    return !!c && fs.existsSync(path.join(have, `chromium-${c.revision}`));
  });
  const { chromium } = createRequire(path.join(home, 'x.js'))('playwright');
  return chromium.launch({ headless: false, args: launchArgs(size, extra) });
}

/** say(ok, text) for each thing a check looks at; done() ends the program with what they came to. */
export function report() {
  let bad = 0;
  return {
    say: (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) bad++; },
    done: () => { console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0); },
  };
}

/** What every page of a check starts with (context.addInitScript): the sound muted, Christmas off unless the check chose otherwise (the key that skips the logos does not answer its
 * question), and no real pointer lock, which would hold the mouse of the person who runs the check. */
export const quietAndSafe = () => {
  try { localStorage.setItem('tyrian.muted', '1'); if (localStorage.getItem('tyrian.christmas') === null) localStorage.setItem('tyrian.christmas', 'off'); } catch {}
  Element.prototype.requestPointerLock = function () { return Promise.resolve(); };
};

/** The errors a page makes from now on: its exceptions, and what it writes as an error (but for a file that is not there). */
export function errorsOf(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
  return errors;
}

/** `: ` and the errors, for the line of a check; nothing when there are none. */
export const listed = (errors, most = 600) => (errors.length ? `: ${[...new Set(errors)].join(' | ').slice(0, most)}` : '');

/**
 * Waits until the game's picture and its palette have stood still for `quiet` ms, which is a menu that has drawn and faded in and waits for its next key; at the latest after `most` ms (a
 * level, or a screen that moves, takes all of it), and at the earliest after `least` ms, which gives a key that was just sent its time to be taken.  A picture that is black or all of one
 * colour never stands still: the game is between two screens (it can stay there while it loads).
 */
export const settle = (page, most, { quiet = 250, least = 100 } = {}) => page.evaluate(async ({ most: longest, quiet: still, least: shortest }) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const M = window.__tyrian?.module;
  if (!M?._wasm_get_fb) return sleep(longest);
  const picture = () => {
    const fb = M._wasm_get_fb(), pal = M._wasm_get_pal(), heap = M.HEAPU8;
    let hash = 0x811c9dc5, oneColour = true, lit = false;
    for (let i = fb; i < fb + 320 * 200; i++) { hash = Math.imul(hash ^ heap[i], 0x01000193); if (heap[i] !== heap[fb]) oneColour = false; }
    for (let i = pal; i < pal + 256 * 3; i++) { hash = Math.imul(hash ^ heap[i], 0x01000193); if (heap[i]) lit = true; }
    return { hash, blank: oneColour || !lit };
  };
  const start = performance.now();
  let last = picture().hash, since = start;
  while (performance.now() - start < longest) {
    await sleep(Math.min(30, longest));
    const now = performance.now(), got = picture();
    if (got.blank || got.hash !== last) { last = got.hash; since = now; } else if (now - since >= still && now - start >= shortest) return undefined;
  }
  return undefined;
}, { most, quiet, least });

/** A key into the page, held for `hold` ms; then the game is given until its picture stands still, `most` ms at the longest. */
export async function press(page, code, most = 700, hold = 90) {
  await page.keyboard.down(code);
  await page.waitForTimeout(hold);
  await page.keyboard.up(code);
  await settle(page, most);
}

/** Waits for something to hold in the page, at most `most` ms, and goes on either way: the check that follows says whether it does. */
export const until = (page, holds, most = 10000, arg = undefined) => page.waitForFunction(holds, arg, { timeout: most, polling: 100 }).catch(() => {});

/** Waits for the level that was just chosen to be flown, and a moment more for the ship to answer. */
export async function inTheAir(page, most = 15000) {
  await until(page, () => window.__tyrian.module._wasm_touch_playing() === 1, most);
  await page.waitForTimeout(500);
}

/** Waits until the page's own transitions and animations are over (a list of the panel sliding in, which a click would otherwise catch on its way). */
export const still = (page) => page.evaluate(async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  await frame();
  const moving = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
  await Promise.race([Promise.all(moving.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]);
  await frame();
});

/** The settings panel of the game bar. */
export function panelOf(page) {
  const panel = page.locator('#bar-panel');
  const row = (label) => panel.getByText(label, { exact: true }).first();
  const text = async () => (await panel.innerText()).replace(/\s*\n\s*/g, ' | ');
  const close = async () => { if (!(await panel.isHidden())) await page.locator('#b-settings').click(); await still(page); };
  /** Opens the panel anew and goes down the labels, each list given its time to slide in. */
  const open = async (...labels) => {
    await page.mouse.move(990, 5);
    if (!(await panel.isHidden())) await page.locator('#b-settings').click();
    await page.locator('#b-settings').click();
    for (const label of labels) { await still(page); await row(label).click(); }
    await still(page);
  };
  const pick = async (label) => { await row(label).click(); await still(page); };
  return { panel, text, open, close, pick };
}
