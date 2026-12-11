// Detail Level and Game Speed (the game bar's Game section, the game's Setup, Graphics, the campaign's Options, Graphics and the in-level menu), on the packed site
// (docs/) in a visible, muted Chromium (run on a desktop of its own, through a wrapper script).  Pictures go to wasm/build/menus-test/ for a look.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const shots = path.resolve(here, '../build/menus-test');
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
  const state = () => page.evaluate(() => { const M = window.__tyrian.module; return { detail: M._wasm_detail(), speed: M._wasm_speed(), title: M._wasm_at_title(), flying: M._wasm_touch_playing(), frames: M._wasm_frames() }; });
  const ready = async () => {
    await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_at_title() === 1, null, { timeout: 90000, polling: 100 });
    await wait(1200);
  };
  const reload = async () => { await wait(1200); await page.reload(); await ready(); };           // (a moment for the browser to keep the files)
  const panel = page.locator('#bar-panel');
  const text = async () => (await panel.innerText()).replace(/\s*\n\s*/g, ' | ');
  const open = async (...labels) => {
    await page.mouse.move(990, 5);
    if (!(await panel.isHidden())) await page.locator('#b-settings').click();
    await page.locator('#b-settings').click();
    // let each list finish sliding in before the next click: the test tool scrolls a row that is still moving into view, and the whole picture with it
    for (const label of labels) { await wait(600); await panel.getByText(label, { exact: true }).first().click(); }
    await wait(600);
  };
  const press = async (label) => { await panel.getByText(label, { exact: true }).first().click(); await wait(400); };
  const close = async () => { if (!(await panel.isHidden())) await page.locator('#b-settings').click(); await wait(400); };

  await page.goto(`http://localhost:${server.address().port}/`);
  await ready();
  let s = await state();
  say(s.detail === 4 && s.speed === 4, `a new browser starts with Detail Level ${s.detail} (4 Pentium) and Game Speed ${s.speed} (4 Normal)`);

  // the game bar
  await open('Game');
  let t = await text();
  say(/Detail Level \| Pentium/.test(t) && /Game Speed \| Normal/.test(t), `the Game section: ${t}`);
  await shot('01-game-section');
  await open('Game', 'Detail Level');
  await shot('02-detail-choices');
  await press('High');
  await open('Game', 'Game Speed');
  await shot('03-speed-choices');
  await press('Slow');
  await close();
  s = await state();
  say(s.detail === 3 && s.speed === 3, `the bar sets them: detail ${s.detail}, speed ${s.speed}`);
  await reload();
  s = await state();
  say(s.detail === 3 && s.speed === 3, `kept after a reload: detail ${s.detail}, speed ${s.speed}`);

  // High kept from before the new default: given Pentium once, and a High chosen after that stays
  await page.evaluate(() => localStorage.removeItem('tyrian.pentium'));
  await reload();
  s = await state();
  say(s.detail === 4 && s.speed === 3, `a kept High becomes Pentium once: detail ${s.detail}, speed ${s.speed}`);
  await page.evaluate(() => { const M = window.__tyrian.module; M._wasm_set_detail(3); M._wasm_set_speed(4); });
  await reload();
  s = await state();
  say(s.detail === 3 && s.speed === 4, `a High chosen afterwards stays: detail ${s.detail}`);

  // title screen: Setup, Graphics
  await times(4, 'ArrowDown');
  await key('Enter', 1500);                                              // Setup
  await key('Enter', 900);                                               // Graphics...
  await times(3, 'ArrowDown');
  await shot('04-setup-graphics');
  await key('Enter');                                                    // the picker
  await shot('05-setup-graphics-picker');
  await key('ArrowDown');
  await key('Enter');
  s = await state();
  say(s.detail === 4, `Setup, Graphics sets Detail Level: ${s.detail}`);
  await shot('06-setup-graphics-pentium');
  await key('Escape', 900);
  await key('Escape', 2500);
  await reload();
  s = await state();
  say(s.detail === 4, `kept after a reload: ${s.detail}`);

  // the campaign: Options, Graphics
  await key('Enter', 1500);                                              // Start New Game
  await key('Enter', 1500);                                              // 1 Player Full Game
  await key('Enter', 1500);                                              // episode
  await key('Enter', 3000);                                              // difficulty
  await shot('07-game-menu');
  await times(3, 'ArrowDown');
  await key('Enter', 1200);                                              // Options
  await times(6, 'ArrowDown');
  await shot('08-options-graphics');
  await key('Enter', 2000);
  await shot('09-campaign-graphics');
  await times(3, 'ArrowDown');
  await key('Enter');
  await key('ArrowUp');
  await key('Enter');
  s = await state();
  say(s.detail === 3, `the campaign's Graphics sets Detail Level: ${s.detail}`);
  await key('Escape', 2500);
  await shot('10-options-again');
  await key('ArrowDown');                                                // Done, under Graphics
  await shot('11-options-done');

  // the mouse: a click picks the row, a second one opens it
  const box = await page.locator('#screen').boundingBox();
  const at = async (x, y) => { await page.mouse.move(box.x + (x / 320) * box.width, box.y + (y / 200) * box.height, { steps: 4 }); await wait(200); };
  const click = async () => { await page.mouse.down(); await wait(90); await page.mouse.up(); await wait(600); };
  await at(200, 139);
  await click();
  await click();
  await wait(1500);
  await shot('12-campaign-graphics-by-mouse');
  await at(100, 105);                                                    // Detail Level's name in that menu
  await click();
  await shot('13-picker-by-mouse');
  await key('ArrowDown');
  await key('Enter');
  s = await state();
  say(s.detail === 4, `by mouse too: ${s.detail}`);
  await at(60, 126);                                                     // Done
  await click();
  await wait(2000);
  await shot('14-options-after-mouse');
  await at(200, 155);                                                    // Options' own Done
  await click();
  await click();
  await wait(1000);
  await shot('15-game-menu-again');

  // a level: its own menu, and the game bar while it is flown
  await times(1, 'ArrowDown');                                           // Options -> Play Next Level
  await key('Enter', 1200);
  await key('Enter', 7000);
  s = await state();
  say(s.flying === 1, 'a level is flown');
  await open('Game', 'Game Speed');
  await press('Turbo');
  await close();
  s = await state();
  const before = s.frames;
  await wait(1500);
  say((await state()).frames > before && s.speed === 5, `Game Speed changes while a level is flown: ${s.speed}`);
  await key('Escape', 1500);
  await shot('16-in-level-menu');
  await times(2, 'ArrowDown');
  await key('ArrowLeft');                                                // Detail Level: Pentium -> High
  await shot('17-in-level-menu-high');
  await key('Escape', 1500);
  await reload();
  s = await state();
  say(s.detail === 3 && s.speed === 5, `the in-level menu's choice is kept: detail ${s.detail}, speed ${s.speed}`);

  say(errors.length === 0, `no page errors${errors.length ? ': ' + [...new Set(errors)].join(' | ').slice(0, 600) : ''}`);
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
