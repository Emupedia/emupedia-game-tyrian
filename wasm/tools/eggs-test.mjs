// Game: Destruct, Cheats and Easter eggs, on the packed site (docs/) in a visible, muted Chromium (run on a desktop of its own, through a wrapper script).  Each thing is
// started or switched from the settings panel and pictured into wasm/build/eggs-test/ for a look.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const shots = path.resolve(here, '../build/eggs-test');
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
  const context = await browser.newContext({ viewport: { width: 1000, height: 640 } });   // (a fixed viewport: screenshots of an unseen window came out shifted)
  await context.addInitScript(() => { try { localStorage.setItem('tyrian.muted', '1'); } catch {} Element.prototype.requestPointerLock = function () { return Promise.resolve(); }; });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  const wait = (ms) => page.waitForTimeout(ms);
  const key = async (code, hold = 90, after = 900) => { await page.keyboard.down(code); await wait(hold); await page.keyboard.up(code); await wait(after); };
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
  const state = () => page.evaluate(() => { const M = window.__tyrian.module; return { title: M._wasm_at_title(), flying: M._wasm_touch_playing(), frames: M._wasm_frames() }; });
  const ready = async () => { await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_frames() > 20, null, { timeout: 90000 }); await wait(2500); };
  const toTitle = async () => {
    await wait(2500);
    if (new Date().getMonth() === 11 && (await page.evaluate(() => localStorage.getItem('tyrian.christmas'))) === null) await key('Escape');
    await page.waitForFunction(() => window.__tyrian.module._wasm_at_title() === 1, null, { timeout: 60000, polling: 100 });
    await wait(1000);
  };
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
  const press = async (label) => { await panel.getByText(label, { exact: true }).first().click(); await wait(300); };
  const close = async () => { if (!(await panel.isHidden())) await page.locator('#b-settings').click(); await wait(300); };
  const restarted = async (label) => {                         // the second click of a row that asked first: the page reloads
    await Promise.all([page.waitForEvent('load', { timeout: 60000 }), press(label)]);
    await ready();
  };

  await page.goto(`http://localhost:${server.address().port}/`);
  await ready();
  await toTitle();

  await open('Game');
  const game = await text();
  say(/Destruct/.test(game) && /Cheats \| all off/.test(game) && /Easter eggs/.test(game) && /Saved Data/.test(game), `the Game section: ${game}`);
  await shot('01-game-section');
  await press('Destruct');
  await wait(2500);
  say((await state()).title === 0, 'Destruct starts from the title screen');
  await shot('02-destruct-intro');
  await key('Enter', 90, 2000);
  await shot('03-destruct-menu');
  await key('Enter', 90, 3500);
  await key('ArrowLeft', 600, 300);
  await key('Enter', 90, 900);
  await shot('04-destruct-battle');
  await key('Escape', 90, 2500);
  await key('Escape', 90, 3500);
  say((await state()).title === 1, 'Esc leaves Destruct to the title screen');

  // away from the title screen: the row asks, then restarts into it
  await key('Enter', 90, 1500);                                          // Start New Game: the players screen
  const names = await page.evaluate(() => Array.from({ length: 7 }, (_, i) => { const M = window.__tyrian.module; let s = ''; for (let p = M._wasm_ship_name(i + 1); M.HEAPU8[p]; p++) s += String.fromCharCode(M.HEAPU8[p]); return s.trim(); }));
  console.log(`     secret ships: ${names.join(', ')}`);
  await open('Game', 'Easter eggs');
  await shot('05-easter-eggs');
  await press(names[0]);
  say(/not at its title screen/.test(await text()) && (await state()).frames > 0, 'away from the title the row asks first');
  await restarted(names[0]);
  await wait(3500);
  await shot('06-restarted-into-ship');
  await key('Enter', 90, 1500);                                          // episode
  await key('Enter', 90, 2500);                                          // difficulty
  await shot('07-secret-ship');
  await key('Enter', 90, 2500);
  await shot('07b-secret-ship-menu');
  await key('Enter', 90, 1500);                                          // Play Next Level
  await key('Enter', 90, 7000);                                          // the level
  say((await state()).flying === 1, 'the secret ship flies its first level');
  await shot('08-secret-ship-level');

  // cheats and the hidden difficulties for a full game
  await open('Game', 'Cheats');
  await press('God mode');
  await press('Rich new game');
  await shot('09-cheats');
  await open('Game', 'Easter eggs');
  await press('All difficulty levels');
  await close();
  await page.reload();
  await ready();
  await toTitle();
  await key('Enter', 90, 1500);                                          // new game
  await key('Enter', 90, 1500);                                          // full game
  await key('Enter', 90, 1500);                                          // episode 1
  await shot('10-difficulties');
  await key('Enter', 90, 2500);
  await shot('11-rich-game-menu');
  for (let i = 0; i < 4; i++) await key('ArrowDown', 90, 400);
  await key('Enter', 90, 1200);
  await key('Enter', 90, 7000);
  say((await state()).flying === 1, 'a full game flies');
  await shot('12-god-mode');
  await open('Game', 'Cheats');
  await press('Nort Ship');
  await wait(1500);
  await shot('13-nort-ship');
  await open('Game', 'Cheats');
  await press('Win this level');
  await wait(6000);
  say((await state()).flying === 0, 'Win this level ends the level');
  await shot('14-level-won');

  // SuperTyrian, and Christmas
  await open('Game', 'Easter eggs');
  await press('SuperTyrian');
  await restarted('SuperTyrian');
  await wait(4000);
  await shot('15-supertyrian');
  await open('Game', 'Easter eggs', 'Christmas');
  await press('On');
  await shot('16-christmas-choice');
  await press('Restart the game');                                         // the shell's row: a second click restarts
  await Promise.all([page.waitForEvent('load', { timeout: 60000 }), panel.getByText(/click again/i).first().click()]);
  await ready();
  await toTitle().catch(() => {});
  await wait(1500);
  say((await state()).title === 1, 'with Christmas On the title screen comes without the question');
  await shot('17-christmas-title');
  say(errors.length === 0, `no page errors${errors.length ? ': ' + [...new Set(errors)].join(' | ').slice(0, 600) : ''}`);
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
