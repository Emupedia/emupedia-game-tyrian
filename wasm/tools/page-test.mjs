// The packed site (docs/) in a visible, muted Chromium, with the keyboard and mouse going through the page (the shell's input).  Run it on a desktop of its own so that
// its window never takes the focus: run it through a wrapper script.  Pictures are written to wasm/build/page-test/.
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageVersion } from '../page-version.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../docs');
const shots = path.resolve(here, '../build/page-test');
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

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const missing = [];
const scripted = [];                                                      // every script and style sheet asked for (not the engine's), with its query
const server = http.createServer((req, res) => {                         // served from a sub-path, as GitHub Pages does
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (/\.(js|css)$/.test(url) && !url.includes('/tyrian/')) scripted.push(req.url.replace('/game-tyrian/', ''));
  let rel = url.startsWith('/game-tyrian/') ? url.slice('/game-tyrian'.length) : null;
  if (rel === '/') rel = '/index.html';
  const file = rel && path.join(root, rel);
  if (!file || !file.startsWith(root + path.sep) || !fs.existsSync(file)) { missing.push(url); res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://localhost:${server.address().port}/game-tyrian/`;

const browser = await chromium.launch({ headless: false, args: ['--mute-audio', '--raptor-other-desktop', '--window-size=1400,950', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion'] });
let bad = 0;
const say = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) bad++; };
try {
  const context = await browser.newContext({ viewport: null });
  await context.addInitScript(() => {
    try { localStorage.setItem('tyrian.muted', '1'); } catch {}
    Element.prototype.requestPointerLock = function () { return Promise.resolve(); };      // a pointer lock would hold the user's real mouse
  });
  for (const build of ['jspi', 'asyncify']) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const requested = [];                                                        // (the engine files of this build, to see that each was asked for under the version of the pack)
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes(`/tyrian/${build}/`)) requested.push(u.pathname.split('/').pop() + u.search); });
    page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
    const wait = (ms) => page.waitForTimeout(ms);
    const fb = () => page.evaluate(() => { const M = window.__tyrian.module, f = M._wasm_get_fb(); let h = 0; const seen = new Set(); for (let i = 0; i < 64000; i++) { const v = M.HEAPU8[f + i]; h = (h * 31 + v) >>> 0; seen.add(v); } return { hash: h, colours: seen.size, frames: M._wasm_frames() }; });
    const key = async (code) => { await page.keyboard.down(code); await wait(90); await page.keyboard.up(code); await wait(700); };
    const shot = (name) => page.screenshot({ path: path.join(shots, `${build}-${name}.png`) });

    await page.goto(`${base}?build=${build}`);
    await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_frames() > 20, null, { timeout: 90000 });
    await wait(5000);
    if (new Date().getMonth() === 11) { await shot('0-christmas'); await key('Escape'); }      // December: the game asks about its Christmas mode first
    // the publisher's logos come first, without music: wait for the title menu, which starts the title song
    await page.waitForFunction(() => { const M = window.__tyrian.module, p = M._wasm_audio_render(2048); return new Float32Array(M.HEAPU8.buffer, p, 4096).some((v) => Math.abs(v) > 0.02); }, null, { timeout: 60000, polling: 500 });
    await wait(3000);
    const title = await fb();
    await shot('1-title');
    say(title.colours > 40 && title.frames > 100, `${build}: the title screen is drawn (${title.colours} colours, ${title.frames} pictures)`);

    await key('ArrowDown');
    const down = await fb();
    say(down.hash !== title.hash, `${build}: a key of the page's keyboard moves the menu`);
    await wait(1500);
    const sound = await page.evaluate(() => ({ state: window.__tyrian.audio.ctx && window.__tyrian.audio.ctx.state, pulls: window.__tyrian.audio.pulls, peak: window.__tyrian.audio.peakSeen }));
    say(sound.state === 'running' && sound.pulls > 10 && sound.peak > 0.05, `${build}: sound plays after a key (${JSON.stringify(sound)})`);

    const box = await page.locator('#screen').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * (240 / 400));           // over "Instructions"
    await wait(900);
    const hovered = await fb();
    say(hovered.hash !== down.hash, `${build}: the mouse moves over the menu`);
    await shot('2-mouse');

    for (const [renderer, scaler] of [['webgl2', 'xbr'], ['webgpu', 'fsr'], ['webgl', 'hq3x'], ['canvas2d', 'epx']]) {
      const got = await page.evaluate(([r, s]) => {
        const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); return e.value; };
        const out = { renderer: set('renderer', r) };
        out.scaling = set('scaling', s);
        return out;
      }, [renderer, scaler]);
      await wait(1500);
      say(got.renderer === renderer && got.scaling === scaler && (await fb()).frames > 0, `${build}: renderer ${renderer} with ${scaler}`);
      if (renderer === 'webgpu') await shot('3-fsr');
    }

    if (build === 'jspi') {
      // Quit, with a click of the mouse: the settings are written, and the page says the game ended
      const names = () => page.evaluate(() => { const FS = window.__tyrian.module.FS, d = '/emupedia-tyrian/opentyrian'; return FS.analyzePath(d).exists ? FS.readdir(d).filter((n) => n[0] !== '.').sort() : []; });
      await page.mouse.move(box.x + box.width / 2, box.y + box.height * (374 / 400));           // over "Quit"
      await wait(900);
      await shot('4-before-quit');
      await page.mouse.down();
      await wait(120);
      await page.mouse.up();
      await wait(4000);
      await shot('5-after-quit');
      const ended = await page.evaluate(() => ({ running: window.__tyrian.running, title: document.getElementById('overlay-title').textContent, shown: !document.getElementById('overlay').hidden }));
      say(!ended.running && ended.shown && ended.title === 'Game ended', `${build}: Quit ends the game and the page says so (${JSON.stringify(ended)})`);
      const written = await names();
      await page.reload();
      await page.waitForFunction(() => window.__tyrian && window.__tyrian.running, null, { timeout: 90000 });
      const kept = await names();
      say(written.length > 0 && written.every((n) => kept.includes(n)), `${build}: what the game saved is there after a reload (${written.join(', ') || 'nothing'} -> ${kept.join(', ') || 'nothing'})`);
    }
    const version = JSON.parse(fs.readFileSync(path.join(root, 'tyrian/version.json'), 'utf8')).engine;
    say(requested.length >= 2 && requested.every((r) => r.endsWith(`?v=${version}`)) && ['tyrian.js', 'tyrian.wasm'].every((f) => requested.some((r) => r.startsWith(f))), `${build}: every file of the engine is asked for under the version of the pack (${[...new Set(requested)].join(', ')})`);
    say(errors.length === 0, `${build}: no page errors${errors.length ? ': ' + [...new Set(errors)].join(' | ').slice(0, 900) : ''}`);
    await page.close();
  }
  const page = pageVersion(root), plain = [...new Set(scripted)].filter((r) => !r.endsWith(`?v=${page}`));
  say(plain.length === 0 && ['host.js', 'audio.js', 'audio-worklet.js', 'shell/shell.js', 'shell/style.css', 'tyrian.css'].every((f) => scripted.includes(`${f}?v=${page}`)), `every script and style sheet is asked for under the version of the page (${new Set(scripted).size} files${plain.length ? ', not so: ' + plain.join(', ') : ''})`);
  say(missing.filter((u) => !u.includes('favicon')).length === 0, `nothing was asked for that is not there${missing.length ? ': ' + [...new Set(missing)].join(', ') : ''}`);
} finally { await browser.close(); server.close(); }
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
