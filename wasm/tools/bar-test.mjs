// The game bar's parts for Tyrian, on the packed site (docs/) in a visible, muted Chromium (run on a desktop of its own, through a wrapper script): Redefine keyboard
// keys (and a rebound key in a level), How to play, Export and Import data, and the touch controls with emulated fingers.  Pictures go to wasm/build/bar-test/.
import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toTitle as pastTheLogos } from './lib/boot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const shots = path.resolve(here, '../build/bar-test');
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
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ headless: false, args: ['--mute-audio', '--raptor-other-desktop', '--window-size=1200,900', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion'] });
let bad = 0;
const say = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) bad++; };

async function open(context) {
  await context.addInitScript(() => { try { localStorage.setItem('tyrian.muted', '1'); if (localStorage.getItem('tyrian.christmas') === null) localStorage.setItem('tyrian.christmas', 'off'); } catch {} Element.prototype.requestPointerLock = function () { return Promise.resolve(); }; });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', (d) => { console.log(`     asked: ${d.message().replace(/\s+/g, ' ').slice(0, 220)}`); d.accept(); });
  const wait = (ms) => page.waitForTimeout(ms);
  const key = async (code, hold = 90, after = 800) => { await page.keyboard.down(code); await wait(hold); await page.keyboard.up(code); await wait(after); };
  const ready = async () => {
    await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_frames() > 20, null, { timeout: 90000 });
    await wait(500);
  };
  const toTitle = async () => {
    await pastTheLogos(page, { settle: 0 });
    await page.waitForFunction(() => { const M = window.__tyrian.module, p = M._wasm_audio_render(2048); return new Float32Array(M.HEAPU8.buffer, p, 4096).some((v) => Math.abs(v) > 0.02); }, null, { timeout: 60000, polling: 500 });
    await wait(1500);
  };
  const toLevel = async () => {
    for (let i = 0; i < 4; i++) await key('Enter', 90, 1500);             // new game, 1 player full game, episode 1, normal
    await wait(1000);
    for (let i = 0; i < 4; i++) await key('ArrowDown', 90, 400);          // Play Next Level
    await key('Enter', 90, 1200);
    await key('Enter', 90, 1200);                                         // Tyrian
    await wait(6000);
  };
  const keys = () => page.evaluate(() => Array.from({ length: 8 }, (_, i) => window.__tyrian.module._wasm_key_binding(i)));
  const panel = page.locator('#bar-panel');
  const text = async () => (await panel.innerText()).replace(/\s*\n\s*/g, ' | ');
  const go = async (...labels) => {
    if (await panel.isHidden()) await page.locator('#b-settings').click();
    for (const label of labels) { await panel.getByText(label, { exact: true }).first().click(); await wait(250); }
  };
  const close = async () => { if (!(await panel.isHidden())) await page.locator('#b-settings').click(); await wait(300); };
  await page.goto(url);
  await ready();
  return { page, errors, wait, key, ready, toTitle, toLevel, keys, panel, text, go, close };
}

// the column of the first player's ship
const shipColumn = (page) => page.evaluate(() => (window.__tyrian.module._wasm_ship() << 16) >> 16);

try {
  const context = await browser.newContext({ viewport: null, acceptDownloads: true });
  const t = await open(context);
  await t.toTitle();

  // ---- Redefine keyboard keys ----
  await t.go('Controls', 'Keyboard controls', 'Redefine keyboard keys');
  const list = await t.text();
  console.log(`     ${list}`);
  say(/Move up \| Up/.test(list) && /Fire \| Space/.test(list) && !/key 2/.test(list), 'the keys are listed, one row an action');
  await t.panel.getByText('Move left', { exact: true }).click();
  await t.page.keyboard.press('KeyA');
  await t.wait(500);
  await t.panel.getByText('Fire', { exact: true }).click();
  await t.page.keyboard.press('KeyZ');
  await t.wait(500);
  let k = await t.keys();
  say(k[2] === 0x1e && k[4] === 0x2c, `Move left is A and Fire is Z in the game (${k.join(',')})`);
  await t.page.screenshot({ path: path.join(shots, '1-keys.png') });
  await t.panel.getByText('Move up', { exact: true }).click();
  await t.page.keyboard.press('KeyZ');
  await t.wait(500);
  k = await t.keys();
  say(k[0] === 0x2c && k[4] === 0 && /Z no longer does Fire/.test(await t.text()), `giving Z to Move up takes it from Fire, and says so (${k.join(',')})`);
  await t.panel.getByText('Fire', { exact: true }).click();
  await t.page.keyboard.press('KeyP');
  await t.wait(400);
  say(/P pauses the game/.test(await t.text()), 'P is refused');
  await t.page.keyboard.press('Escape');
  await t.wait(300);
  await t.panel.getByText('Reset the keys', { exact: true }).click();
  await t.wait(400);
  k = await t.keys();
  say(k.join(',') === '72,80,75,77,57,28,29,56', `Reset gives the game's own keys back (${k.join(',')})`);
  await t.panel.getByText('Move left', { exact: true }).click();
  await t.page.keyboard.press('KeyA');
  await t.wait(500);
  await t.close();

  // ---- How to play ----
  await t.go('How to play');
  await t.wait(500);
  const how = await t.text();
  say(/Move the ship/i.test(how) && /While you play/i.test(how), 'How to play shows the keys and the game\'s section');
  await t.page.screenshot({ path: path.join(shots, '2-how-to-play.png') });
  await t.close();

  // ---- a rebound key, kept over a reload, in a level ----
  await t.page.mouse.move(5, 5);                 // (a mouse over the picture moves the title menu's highlight)
  await t.page.reload();
  await t.ready();
  say((await t.keys())[2] === 0x1e, 'Move left is still A after a reload');
  await t.toTitle();
  await t.toLevel();
  const before = await shipColumn(t.page);
  await t.key('KeyA', 900, 200);
  const after = await shipColumn(t.page);
  say(before > 0 && after > 0 && before - after > 20, `holding A moves the ship left in a level (column ${before} -> ${after})`);
  await t.page.screenshot({ path: path.join(shots, '3-level.png') });

  // ---- Export data, then Import data after a change ----
  await t.go('Game', 'Saved Data');
  const [download] = await Promise.all([t.page.waitForEvent('download', { timeout: 20000 }), t.panel.getByText('Export data', { exact: true }).click()]);
  const zip = path.join(shots, 'export.zip');
  await download.saveAs(zip);
  const bytes = fs.readFileSync(zip);
  const names = [];
  for (let i = 0; i + 46 < bytes.length; i++) if (bytes.readUInt32LE(i) === 0x02014b50) names.push(bytes.toString('latin1', i + 46, i + 46 + bytes.readUInt16LE(i + 28)));
  say(['opentyrian.cfg', 'tyrian.cfg', 'tyrian.sav'].every((n) => names.includes(n)), `Export data gives the game's files (${names.join(', ')})`);
  await t.close();
  await t.page.evaluate(() => window.__tyrian.module._wasm_keys_reset());
  say((await t.keys())[2] === 0x4b, 'the keys are reset before the import');
  await t.go('Game', 'Saved Data');
  const [chooser] = await Promise.all([t.page.waitForEvent('filechooser', { timeout: 20000 }), t.panel.getByText('Import data…', { exact: true }).click()]);
  await Promise.all([t.page.waitForEvent('load', { timeout: 60000 }), chooser.setFiles(zip)]);
  await t.ready();
  k = await t.keys();
  say(k[2] === 0x1e, `after the import and its restart Move left is A again (${k.join(',')})`);
  say(t.errors.length === 0, `no page errors${t.errors.length ? ': ' + [...new Set(t.errors)].join(' | ').slice(0, 600) : ''}`);
  await context.close();

  // ---- touch ----
  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const m = await open(phone);
  await m.toTitle();
  await m.toLevel();
  const shown = await m.page.evaluate(() => ({ playing: window.__tyrian.module._wasm_touch_playing(), fire: !!document.querySelector('.tc-fire') && document.querySelector('.tc-fire').offsetParent !== null, labels: [...document.querySelectorAll('.tc-keys button')].map((b) => b.textContent) }));
  say(shown.playing === 1 && shown.fire, `in a level the touch controls show (${JSON.stringify(shown)})`);
  const cdp = await phone.newCDPSession(m.page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const x0 = await shipColumn(m.page);
  await touch('touchStart', [{ x: 200, y: 250, id: 1 }]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [{ x: 200 - i * 9, y: 250, id: 1 }]); await m.wait(40); }
  await m.wait(500);
  await m.page.screenshot({ path: path.join(shots, '4-touch.png') });
  const x1 = await shipColumn(m.page);
  await touch('touchEnd', []);
  say(x0 > 0 && x1 > 0 && x0 - x1 > 20, `the joystick under the thumb flies the ship left (column ${x0} -> ${x1})`);
  say(m.errors.length === 0, `no page errors on the phone${m.errors.length ? ': ' + [...new Set(m.errors)].join(' | ').slice(0, 600) : ''}`);
  await phone.close();
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
