// The game bar's Sound section (Music and Sound FX, the game's own two volumes) against the game's Setup, Sound, on the packed site (docs/) in a visible, muted
// Chromium (run on a desktop of its own, through a wrapper script).  Pictures go to wasm/build/sound-test/ for a look.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const shots = path.resolve(here, '../build/sound-test');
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
  await context.addInitScript(() => { try { localStorage.setItem('tyrian.muted', '1'); localStorage.setItem('tyrian.christmas', 'off'); } catch {} Element.prototype.requestPointerLock = function () { return Promise.resolve(); }; });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
  const wait = (ms) => page.waitForTimeout(ms);
  const key = async (code, after = 700) => { await page.keyboard.down(code); await wait(90); await page.keyboard.up(code); await wait(after); };
  const times = async (n, code, after = 350) => { for (let i = 0; i < n; i++) await key(code, after); };
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
  const game = () => page.evaluate(() => { const M = window.__tyrian.module; return [M._wasm_volume(0), M._wasm_volume(1)]; });
  const ready = async () => {
    await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_at_title() === 1, null, { timeout: 90000, polling: 100 });
    await wait(1200);
  };
  const reload = async () => { await wait(1200); await page.reload(); await ready(); };           // (a moment for the browser to keep the files)
  const panel = page.locator('#bar-panel');
  const slider = (name) => panel.locator(`input[type=range][aria-label="${name} volume"]`);
  const bar = async () => [await slider('Music').inputValue(), await slider('Sound FX').inputValue()].map(Number);
  const open = async () => {
    await page.mouse.move(990, 5);
    if (!(await panel.isHidden())) await page.locator('#b-settings').click();
    await page.locator('#b-settings').click();
    await wait(600);
    await panel.getByText('Sound', { exact: true }).first().click();
    await wait(600);
  };
  const close = async () => { if (!(await panel.isHidden())) await page.locator('#b-settings').click(); await wait(400); };

  await page.goto(`http://localhost:${server.address().port}/`);
  await ready();
  await open();
  let at = await bar();
  const text = (await panel.innerText()).replace(/\s*\n\s*/g, ' | ');
  say(/Master \| .*Music \| .*Sound FX/.test(text) && String(at) === '87,87', `the Sound section: ${text} (game ${await game()})`);
  await shot('01-sound-section');

  await slider('Music').fill('50');
  await slider('Sound FX').fill('20');
  await wait(400);
  say(String(await game()) === '127,51', `the bar sets the game's volumes: ${await game()} (127,51)`);
  await close();
  await reload();
  await open();
  at = await bar();
  say(String(at) === '50,20' && String(await game()) === '127,51', `kept after a reload: bar ${at}, game ${await game()}`);

  // the game's own Setup, Sound, with the panel left open: the sliders follow
  await close();
  await times(4, 'ArrowDown');
  await key('Enter', 1500);                                              // Setup
  await key('ArrowDown');
  await key('Enter', 900);                                               // Sound...
  await shot('02-game-sound-menu');
  await times(2, 'ArrowLeft');                                           // Music Volume, two steps down
  await key('ArrowDown');
  await key('ArrowRight');                                               // Sound Volume, one step up
  const now = await game();
  await open();
  at = await bar();
  say(String(now) === '111,59' && String(at) === '44,23', `the game's menu sets them: game ${now} (111,59), bar ${at} (44,23)`);
  await shot('03-after-the-game-menu');

  // and the other way while that menu is up
  await slider('Music').fill('100');
  await wait(400);
  await close();
  await key('ArrowDown', 900);                                           // (a key, so that the menu draws again)
  await shot('04-game-menu-after-the-bar');
  say((await game())[0] === 255, `the bar moves the game's slider too: ${await game()}`);
  await key('Escape', 900);
  await key('Escape', 1500);
  await reload();
  say(String(await game()) === '255,59', `kept: ${await game()}`);

  say(errors.length === 0, `no page errors${errors.length ? ': ' + [...new Set(errors)].join(' | ').slice(0, 600) : ''}`);
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
