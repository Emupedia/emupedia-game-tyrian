// Quit gives the mouse back, as Raptor's page does, and ends the sound: a game that quits (or stops) has its page say so, a mouse that the page had captured is let go of, so that Restart can be clicked,
// and the music does not start again when the page is clicked, a key is pressed or the tab is shown.
// The packed site (docs/) in a visible, muted Chromium, run on a desktop of its own so that its window never takes the focus: run it through a wrapper script.
// The pointer lock is a model here (it is held by an element until exitPointerLock): a real one would hold the mouse of the person who runs the test.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const npx = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
const have = path.join(process.env.LOCALAPPDATA, 'ms-playwright');
const home = fs.readdirSync(npx).map((d) => path.join(npx, d, 'node_modules')).find((d) => {
  const list = path.join(d, 'playwright-core', 'browsers.json');
  if (!fs.existsSync(path.join(d, 'playwright')) || !fs.existsSync(list)) return false;
  const c = JSON.parse(fs.readFileSync(list, 'utf8')).browsers.find((b) => b.name === 'chromium');
  return !!c && fs.existsSync(path.join(have, `chromium-${c.revision}`));
});
const { chromium } = createRequire(path.join(home, 'x.js'))('playwright');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.join(root, rel);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ headless: false, args: ['--mute-audio', '--raptor-other-desktop', '--window-size=1000,720', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion'] });
let bad = 0;
const say = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) bad++; };
try {
  const context = await browser.newContext({ viewport: null });
  await context.addInitScript(() => {
    try { localStorage.setItem('tyrian.muted', '1'); } catch {}
    let lockEl = null;
    window.__lock = { requests: 0, exits: 0 };
    Object.defineProperty(document, 'pointerLockElement', { get: () => lockEl, configurable: true });
    Element.prototype.requestPointerLock = function () { window.__lock.requests++; lockEl = this; document.dispatchEvent(new Event('pointerlockchange')); return Promise.resolve(); };
    document.exitPointerLock = function () { window.__lock.exits++; if (lockEl) { lockEl = null; document.dispatchEvent(new Event('pointerlockchange')); } };
  });
  for (const build of ['jspi', 'asyncify']) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const wait = (ms) => page.waitForTimeout(ms);
    const key = async (code) => { await page.keyboard.down(code); await wait(90); await page.keyboard.up(code); await wait(700); };
    const state = () => page.evaluate(() => ({
      running: window.__tyrian.running, locked: !!document.pointerLockElement, marked: document.getElementById('frame').classList.contains('capture'),
      overlay: !document.getElementById('overlay').hidden, title: document.getElementById('overlay-title').textContent, lock: window.__lock,
    }));

    const sound = () => page.evaluate(() => { const a = window.__tyrian.audio; return { state: a.ctx && a.ctx.state, pulls: a.pulls }; });

    await page.goto(`${base}?build=${build}`);
    await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_frames() > 20, null, { timeout: 90000 });
    await wait(5000);
    if (new Date().getMonth() === 11) await key('Escape');                     // December: the game asks about its Christmas mode first
    await page.waitForFunction(() => { const M = window.__tyrian.module, p = M._wasm_audio_render(2048); return new Float32Array(M.HEAPU8.buffer, p, 4096).some((v) => Math.abs(v) > 0.02); }, null, { timeout: 60000, polling: 500 });
    await wait(2000);

    const box = await page.locator('#screen').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);     // a click on the game takes the mouse
    await wait(800);
    const playing = await state();
    say(playing.running && playing.locked && playing.marked, `${build}: a click on the game captures the mouse (${JSON.stringify(playing)})`);

    await key('ArrowUp');                                                       // the title menu wraps to its last entry, Quit
    await key('Enter');
    await wait(4000);
    const quit = await state();
    say(!quit.running && quit.overlay && quit.title === 'Game ended', `${build}: Quit ends the game and the page says so`);
    say(!quit.locked && !quit.marked && quit.lock.exits >= 1, `${build}: the page lets go of the mouse when the game quits (${JSON.stringify(quit)})`);

    // the music does not come back: the mixer of the game that has quit still holds the song, and a click, a key or the tab being shown again are what would start the sound output (they are what lets a page make sound at all)
    const silent = await sound();
    say(silent.state !== 'running', `${build}: the sound is off when the game has quit (${JSON.stringify(silent)})`);
    await page.mouse.click(box.x + 20, box.y + 20);
    await key('Space');
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await wait(1500);
    const later = await sound();
    say(later.state !== 'running' && later.pulls === silent.pulls, `${build}: a click, a key and the tab coming back do not start the music again (${JSON.stringify(later)})`);
    say(errors.length === 0, `${build}: no page errors${errors.length ? ': ' + [...new Set(errors)].join(' | ').slice(0, 600) : ''}`);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
