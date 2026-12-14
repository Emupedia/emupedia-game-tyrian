// Easter eggs while the game asks "Activate Christmas?" (it does in December, when the page's Christmas is on Ask): the secret ships are listed with their names at once,
// not after the question.  The page's clock is set to a day in December, so that the question comes in any month.  On the packed site (docs/) in a visible, muted
// Chromium (run on a desktop of its own, through a wrapper script).  Pictures go to wasm/build/xmas-ask-test/ for a look.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const shots = path.resolve(here, '../build/xmas-ask-test');
fs.mkdirSync(shots, { recursive: true });
const npx = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
const have = path.join(process.env.LOCALAPPDATA, 'ms-playwright');
const home = fs.readdirSync(npx).map((d) => path.join(npx, d, 'node_modules')).find((d) => {
  const list = path.join(d, 'playwright-core', 'browsers.json');
  if (!fs.existsSync(path.join(d, 'playwright')) || !fs.existsSync(list)) return false;
  const c = JSON.parse(fs.readFileSync(list, 'utf8')).browsers.find((b) => b.name === 'chromium');
  return !!c && fs.existsSync(path.join(have, `chromium-${c.revision}`));
});
const { chromium } = createRequire(path.join(home, 'x.js'))('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.join(root, rel);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const browser = await chromium.launch({ headless: false, args: ['--mute-audio', '--raptor-other-desktop', '--window-size=1000,720', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion'] });
let bad = 0;
const say = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) bad++; };
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 640 } });
  await context.addInitScript(() => {
    try { localStorage.setItem('tyrian.muted', '1'); localStorage.removeItem('tyrian.christmas'); } catch {}       // (Christmas: Ask in December)
    Element.prototype.requestPointerLock = function () { return Promise.resolve(); };
    const Real = Date, shift = new Real('2026-12-20T12:00:00Z').getTime() - Real.now();
    window.Date = class extends Real {
      constructor(...args) { if (args.length) super(...args); else super(Real.now() + shift); }
      static now() { return Real.now() + shift; }
    };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
  const wait = (ms) => page.waitForTimeout(ms);
  const panel = page.locator('#bar-panel');
  const text = async () => (await panel.innerText()).replace(/\s*\n\s*/g, ' | ');
  const open = async () => {
    await page.mouse.move(990, 5);
    if (!(await panel.isHidden())) await page.locator('#b-settings').click();
    await page.locator('#b-settings').click();
    for (const label of ['Game', 'Easter eggs']) { await wait(600); await panel.getByText(label, { exact: true }).first().click(); }
    await wait(600);
  };
  const close = async () => { if (!(await panel.isHidden())) await page.locator('#b-settings').click(); await wait(400); };
  const names = () => page.evaluate(() => { const M = window.__tyrian.module, cstr = (p) => { let s = ''; for (let i = p; M.HEAPU8[i]; i++) s += String.fromCharCode(M.HEAPU8[i]); return s.trim(); }; return [1, 2, 3, 4, 5, 6, 7].map((i) => cstr(M._wasm_ship_name(i))); });

  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => window.__tyrian && window.__tyrian.running, null, { timeout: 90000, polling: 100 });
  await wait(3000);
  const asking = await page.evaluate(() => window.__tyrian.module._wasm_at_title() === 0 && window.__tyrian.module._wasm_frames() > 0);
  await page.screenshot({ path: path.join(shots, '01-question.png') });
  say(asking, 'the game is at its first question, not at the title screen');

  const found = await names();
  say(found.every(Boolean), `the ships have names while it waits: ${found.join(', ')}`);
  await open();
  const t = await text();
  await page.screenshot({ path: path.join(shots, '02-easter-eggs.png') });
  say(found.every((n) => t.includes(n)) && !/listed here once/.test(t), `the list shows them, with no waiting note: ${t.slice(0, 220)}`);
  await close();

  await page.locator('#screen').focus();
  await page.keyboard.press('Enter');                                    // the game's own answer: Yes
  await page.waitForFunction(() => window.__tyrian.module._wasm_at_title() === 1, null, { timeout: 30000, polling: 100 });
  await wait(800);
  await open();
  say(found.every((n) => n) && (await names()).join() === found.join(), 'the same names at the title screen, after the answer');
  say(errors.length === 0, `no page errors${errors.length ? ': ' + [...new Set(errors)].join(' | ').slice(0, 600) : ''}`);
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
