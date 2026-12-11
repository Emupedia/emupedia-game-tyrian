// The saved games in the game bar (Game, Saved Data), made with the game's own Save Game, on the packed site (docs/) in a visible, muted Chromium (run on a desktop
// of its own, through a wrapper script).  Pictures go to wasm/build/saves-test/ for a look.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const shots = path.resolve(here, '../build/saves-test');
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
  const flying = () => page.evaluate(() => window.__tyrian.module._wasm_touch_playing() === 1);
  const ready = async () => {
    await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_at_title() === 1, null, { timeout: 90000, polling: 100 });
    await wait(1200);
  };
  const reload = async () => { await wait(1200); await page.reload(); await ready(); };           // (a moment for the browser to keep the files)
  const panel = page.locator('#bar-panel');
  const text = async () => (await panel.innerText()).replace(/\s*\n\s*/g, ' | ');
  const close = async () => { if (!(await panel.isHidden())) await page.locator('#b-settings').click(); await wait(400); };
  // the Game section's text, and Saved Data's
  const look = async (name) => {
    await page.mouse.move(990, 5);
    await close();
    await page.locator('#b-settings').click();
    await wait(600);
    await panel.getByText('Game', { exact: true }).first().click();
    await wait(600);
    const section = await text();
    await panel.getByText('Saved Data', { exact: true }).first().click();
    await wait(600);
    const saved = await text();
    if (name) await shot(name);
    await close();
    return { section, saved };
  };
  // a new game, up to the campaign's menu (full game) or into the first level (arcade): `down` rows below 1 Player Full Game
  const newGame = async (down) => {
    await key('Enter', 1500);                                            // Start New Game
    await times(down, 'ArrowDown');
    await key('Enter', 1500);                                            // the kind of game
    await key('Enter', 1500);                                            // episode
    await key('Enter', 3000);                                            // difficulty
  };

  await page.goto(`http://localhost:${server.address().port}/`);
  await ready();
  let seen = await look('01-none');
  say(/Saved Data \| no saved games/.test(seen.section) && /No saved games yet/.test(seen.saved), `a new browser has none: ${seen.saved}`);

  await newGame(0);
  await times(3, 'ArrowDown');
  await key('Enter', 1200);                                              // Options
  await key('ArrowDown');
  await key('Enter', 1500);                                              // Save Game
  await key('Enter', 1200);                                              // slot 1
  await shot('02-name-box');
  for (const code of ['KeyA', 'KeyL', 'KeyP', 'KeyH', 'KeyA']) await key(code, 200);
  await key('Enter', 1500);
  await shot('03-saved-one');
  seen = await look('04-one');
  say(/Saved Data \| 1 saved game(?!s)/.test(seen.section), `one saved: ${seen.section}`);
  say(/alpha \| Episode 1 · /.test(seen.saved), `its row: ${seen.saved}`);

  await key('ArrowDown');
  await key('Enter', 1200);                                              // slot 2
  await key('Digit2', 200);
  await key('Enter', 1500);
  seen = await look('05-two');
  say(/Saved Data \| 2 saved games/.test(seen.section), `two saved: ${seen.section}`);
  say(/alpha \| Episode 1 · .*\| 2 \| Episode 1 · /.test(seen.saved), `both rows, in the slots' order: ${seen.saved}`);

  await reload();
  seen = await look('06-after-reload');
  say(/Saved Data \| 2 saved games/.test(seen.section) && /alpha \| Episode 1/.test(seen.saved), `kept after a reload: ${seen.saved}`);

  await newGame(2);                                                      // 2 Player Arcade: the game keeps a LAST LEVEL as its level starts
  await key('Enter', 2500);                                              // Play Next Level
  if (!(await flying())) await key('Enter', 3000);
  await page.waitForFunction(() => window.__tyrian.module._wasm_touch_playing() === 1, null, { timeout: 30000, polling: 100 }).catch(() => {});
  say(await flying(), 'a two player level is flown');
  seen = await look('07-two-players');
  say(/ONE PLAYER.*TWO PLAYERS \| Last level \| Episode 1 · /i.test(seen.saved), `two players have their own list: ${seen.saved}`);
  say(/Saved Data \| 2 saved games/.test(seen.section), 'the LAST LEVEL is not counted');

  say(errors.length === 0, `no page errors${errors.length ? ': ' + [...new Set(errors)].join(' | ').slice(0, 600) : ''}`);
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
