// A gamepad: plugged in while the game runs, flying with it, and Controls, Gamepad controls in the game bar, on the packed site (docs/) in a visible, muted
// Chromium (run on a desktop of its own, through a wrapper script).  The gamepad is a made-up one that the browser's own events and navigator.getGamepads give.
// Pictures go to wasm/build/gamepad-test/ for a look.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const shots = path.resolve(here, '../build/gamepad-test');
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
  const context = await browser.newContext({ viewport: { width: 1000, height: 760 } });
  await context.addInitScript(() => {
    try { localStorage.setItem('tyrian.muted', '1'); localStorage.setItem('tyrian.christmas', 'off'); } catch {}
    Element.prototype.requestPointerLock = function () { return Promise.resolve(); };
    const pad = { id: 'Test Pad (STANDARD GAMEPAD Vendor: 045e Product: 028e)', index: 0, mapping: 'standard', connected: true, timestamp: 1, axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    let plugged = false;
    navigator.getGamepads = () => (plugged ? [pad, null, null, null] : [null, null, null, null]);
    const tell = (name) => { const e = new Event(name); Object.defineProperty(e, 'gamepad', { value: pad }); dispatchEvent(e); };
    window.__pad = {
      plug(on) { plugged = on; pad.connected = on; tell(on ? 'gamepadconnected' : 'gamepaddisconnected'); },
      button(i, down) { pad.buttons[i] = { pressed: down, touched: down, value: down ? 1 : 0 }; pad.timestamp++; },
      axis(i, value) { pad.axes[i] = value; pad.timestamp++; },
    };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
  const plug = async (on) => { await page.evaluate((v) => window.__pad.plug(v), on); await wait(900); };
  const hold = async (i, ms) => { await page.evaluate((n) => window.__pad.button(n, true), i); await wait(ms); await page.evaluate((n) => window.__pad.button(n, false), i); };
  const tap = async (i, after = 900) => { await hold(i, 120); await wait(after); };
  const stick = async (i, value, ms) => { await page.evaluate(([n, v]) => window.__pad.axis(n, v), [i, value]); await wait(ms); await page.evaluate((n) => window.__pad.axis(n, 0), i); };
  const state = () => page.evaluate(() => { const M = window.__tyrian.module; return { title: M._wasm_at_title(), flying: M._wasm_touch_playing(), x: M._wasm_ship() & 0xffff, y: M._wasm_ship() >>> 16, pads: M._wasm_joy_count() }; });
  const ready = async () => {
    await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_at_title() === 1, null, { timeout: 90000, polling: 100 });
    await wait(1200);
  };
  const reload = async () => { await wait(1200); await page.reload(); await ready(); };
  const panel = page.locator('#bar-panel');
  const text = async () => (await panel.innerText()).replace(/\s*\n\s*/g, ' | ');
  const open = async () => {
    await page.mouse.move(990, 5);
    if (!(await panel.isHidden())) await page.locator('#b-settings').click();
    await page.locator('#b-settings').click();
    for (const label of ['Controls', 'Gamepad controls']) { await wait(600); await panel.getByText(label, { exact: true }).first().click(); }
    await wait(600);
  };
  const close = async () => { if (!(await panel.isHidden())) await page.locator('#b-settings').click(); await wait(400); };
  const row = (label) => panel.locator('.prow').filter({ has: page.getByText(label, { exact: true }) }).first();
  const value = async (label) => (await row(label).locator('.rv').innerText()).trim();

  await page.goto(`http://localhost:${server.address().port}/`);
  await ready();
  await open();
  let t = await text();
  say(/No gamepad yet/.test(t), `without a gamepad: ${t}`);
  await plug(true);
  t = await text();
  say((await state()).pads === 1 && /Test Pad/i.test(t) && /Fire \| A, RT/.test(t), `plugged in while running, the list fills: ${t}`);
  say(await value('Up') === 'Stick ↑, D-pad ↑' && await value('Menu') === 'Start' && await value('Pause') === 'Back', `the first settings: Up ${await value('Up')}, Menu ${await value('Menu')}, Pause ${await value('Pause')}`);
  await shot('01-gamepad-controls');
  // a fresh title screen: the pointer that opened the bar has left the menu on another row
  await reload();
  await plug(true);

  // the menus, with the pad
  await tap(0, 1500);                                                    // A: Start New Game
  say((await state()).title === 0, 'A chooses at the title screen');
  await tap(1, 2500);                                                    // B: back
  await page.waitForFunction(() => window.__tyrian.module._wasm_at_title() === 1, null, { timeout: 10000, polling: 100 }).catch(() => {});
  say((await state()).title === 1, 'B goes back');
  await wait(1500);                                                      // (the title screen fades in, and takes no press meanwhile)

  // a level: 1 Player Arcade
  await tap(0, 1500);
  await tap(13, 600);                                                    // D-pad down
  await tap(0, 1500);
  await tap(0, 1500);                                                    // episode
  await tap(0, 3000);                                                    // difficulty
  await tap(0, 3000);                                                    // Play Next Level
  await page.waitForFunction(() => window.__tyrian.module._wasm_touch_playing() === 1, null, { timeout: 30000, polling: 100 }).catch(() => {});
  let s = await state();
  say(s.flying === 1, 'a level is started with the pad');
  const from = s.x;
  await hold(14, 700);                                                   // D-pad left
  s = await state();
  say(s.x < from - 20, `the D-pad flies the ship left (column ${from} -> ${s.x})`);
  const left = s.x;
  await stick(0, 1, 700);                                                // left stick right
  s = await state();
  say(s.x > left + 20, `the stick flies it right (column ${left} -> ${s.x})`);
  await tap(9, 1500);                                                    // Start
  s = await state();
  say(s.flying === 0, 'Start opens the game\'s menu');
  await shot('02-in-level-menu');
  await tap(1, 1500);                                                    // B
  say((await state()).flying === 1, 'B closes it');

  // a button given from the bar, which the game does not act on meanwhile
  await open();
  await row('Fire').click();
  await wait(300);
  say(await value('Fire') === 'Press…', 'a row waits for a button');
  await tap(7, 700);                                                     // RT, which it has: taken away
  say(await value('Fire') === 'A', `one that is there is taken away: ${await value('Fire')}`);
  await row('Fire').click();
  await wait(300);
  await tap(3, 700);                                                     // Y
  say(await value('Fire') === 'A, Y', `a new one is added: ${await value('Fire')}`);
  await row('Pause').click();
  await wait(300);
  const before = (await state()).flying;
  await tap(9, 900);                                                     // Start, which is the menu in the game
  say(before === (await state()).flying && await value('Pause') === 'Back, Start', `the game does not take the press as its own: ${await value('Pause')}`);
  await row('Change fire').click();
  await wait(300);
  await page.keyboard.press('Escape');
  await wait(500);
  say(await value('Change fire') === 'B', 'Esc cancels');

  await row('Analog axes').click();
  await wait(500);
  await panel.locator('input[type=range]').first().fill('8');
  await wait(400);
  t = await text();
  say(/Sensitivity \| 8 \| Threshold \| 5/.test(t), `Analog axes brings its two sliders: ${t.slice(0, 160)}`);
  await shot('03-analog-and-given');
  await close();

  await reload();
  await plug(true);
  await open();
  t = await text();
  say(/Fire \| A, Y/.test(t) && /Pause \| Back, Start/.test(t) && /Sensitivity \| 8/.test(t), `kept after a reload: ${t.slice(0, 260)}`);
  await row('Reset the gamepad').click();
  await wait(500);
  say(await value('Fire') === 'A, RT' && await value('Pause') === 'Back' && !/Sensitivity/.test(await text()), `Reset gives the first settings back: Fire ${await value('Fire')}`);
  await plug(false);
  say(/No gamepad yet/.test(await text()) && (await state()).pads === 0, 'unplugged, the list says so');
  await close();
  await reload();
  await plug(true);

  // the game's own Joystick screen: campaign, Options, Joystick
  await tap(0, 1500);                                                    // Start New Game
  await tap(0, 1500);                                                    // 1 Player Full Game
  await tap(0, 1500);                                                    // episode
  await tap(0, 3000);                                                    // difficulty
  for (let i = 0; i < 3; i++) await tap(13, 350);
  await tap(0, 1200);                                                    // Options
  for (let i = 0; i < 4; i++) await tap(13, 350);
  await tap(0, 1500);                                                    // Joystick
  await shot('04-game-joystick-screen');

  say(errors.length === 0, `no page errors${errors.length ? ': ' + [...new Set(errors)].join(' | ').slice(0, 600) : ''}`);
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
