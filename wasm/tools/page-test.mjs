// The packed site (docs/) in a visible, muted Chromium, with the keyboard and mouse going through the page (the shell's input): both engines come to the title screen, draw, sound and take
// input, the renderers and scalers run, and everything comes from the page's folder.  (Quit and what it saves are quit-test's.)  Run it on a desktop of its own so that its window never
// takes the focus: run it through a wrapper script.  Pictures are written to wasm/build/page-test/.
import fs from 'node:fs';
import path from 'node:path';
import { docs, errorsOf, folderOf, launch, listed, press, quietAndSafe, report, serve, settle, toTitle } from './lib/check.mjs';

const { page: folder } = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));      // the folder of the page: everything it runs has to come from it
const shots = folderOf('page');
const server = await serve();
const browser = await launch('1400,950', ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist']);
const { say, done } = report();
try {
  const context = await browser.newContext({ viewport: null });
  await context.addInitScript(quietAndSafe);
  for (const build of ['jspi', 'asyncify']) {
    const page = await context.newPage();
    const errors = errorsOf(page);
    const fb = () => page.evaluate(() => { const M = window.__tyrian.module, f = M._wasm_get_fb(); let h = 0; const seen = new Set(); for (let i = 0; i < 64000; i++) { const v = M.HEAPU8[f + i]; h = (h * 31 + v) >>> 0; seen.add(v); } return { hash: h, colours: seen.size, frames: M._wasm_frames() }; });
    const shot = (name) => page.screenshot({ path: path.join(shots, `${build}-${name}.png`) });

    await page.goto(`${server.url}?build=${build}`);
    await toTitle(page, { settle: 0 });
    // the title menu starts the title song: wait for it to sound
    await page.waitForFunction(() => { const M = window.__tyrian.module, p = M._wasm_audio_render(2048); return new Float32Array(M.HEAPU8.buffer, p, 4096).some((v) => Math.abs(v) > 0.02); }, null, { timeout: 60000, polling: 500 });
    await settle(page, 1500);
    const title = await fb();
    await shot('1-title');
    say(title.colours > 40 && title.frames > 100, `${build}: the title screen is drawn (${title.colours} colours, ${title.frames} pictures)`);

    await press(page, 'ArrowDown');
    const down = await fb();
    say(down.hash !== title.hash, `${build}: a key of the page's keyboard moves the menu`);
    await page.waitForTimeout(1000);                                        // (for the sound to have been asked for more than once)
    const sound = await page.evaluate(() => ({ state: window.__tyrian.audio.ctx && window.__tyrian.audio.ctx.state, pulls: window.__tyrian.audio.pulls, peak: window.__tyrian.audio.peakSeen }));
    say(sound.state === 'running' && sound.pulls > 10 && sound.peak > 0.05, `${build}: sound plays after a key (${JSON.stringify(sound)})`);

    const box = await page.locator('#screen').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * (240 / 400));           // over "Instructions"
    await settle(page, 900);
    const hovered = await fb();
    say(hovered.hash !== down.hash, `${build}: the mouse moves over the menu`);
    await shot('2-mouse');

    // the renderers and scalers are the page's and the same with either engine, so they run with one.  (The depixelizer's worker on the 2D canvas, for its files: WebGL 2 takes most of a minute
    // to be ready for its picture here.)
    if (build === 'jspi') {
      for (const [renderer, scaler] of [['canvas2d', 'depixel'], ['webgl2', 'xbr'], ['webgpu', 'fsr'], ['webgl', 'hq3x'], ['canvas2d', 'epx']]) {
        const got = await page.evaluate(([r, s]) => {
          const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); return e.value; };
          const out = { renderer: set('renderer', r) };
          out.scaling = set('scaling', s);
          return out;
        }, [renderer, scaler]);
        await page.waitForTimeout(1200);                                    // (the renderer is the page's: the game says nothing of it)
        say(got.renderer === renderer && got.scaling === scaler && (await fb()).frames > 0, `${build}: renderer ${renderer} with ${scaler}`);
        if (renderer === 'webgpu') await shot('3-fsr');
      }
    }
    say(errors.length === 0, `${build}: no page errors${listed(errors, 900)}`);
    await page.close();
  }
  const scripted = server.asked.filter((address) => /\.(js|css|wasm|svg)(\?|$)/.test(address));        // every script, style sheet, engine and SVG picture asked for
  const outside = [...new Set(scripted)].filter((r) => !r.startsWith(`${folder}/`) || r.includes('?'));
  const due = ['host.js', 'audio.js', 'audio-worklet.js', 'shell/shell.js', 'shell/style.css', 'shell/depixel-worker.js', 'shell/depixel.js', 'tyrian.css',
    'tyrian/jspi/tyrian.js', 'tyrian/jspi/tyrian.wasm', 'tyrian/asyncify/tyrian.js', 'tyrian/asyncify/tyrian.wasm'].filter((f) => !scripted.includes(`${folder}/${f}`));
  say(outside.length === 0 && due.length === 0, `the page, the shell and both engines come from ${folder}/ (${new Set(scripted).size} files${outside.length ? ', from outside it: ' + outside.join(', ') : ''}${due.length ? ', not asked for: ' + due.join(', ') : ''})`);
  const missing = server.missing.filter((u) => !u.includes('favicon'));
  say(missing.length === 0, `nothing was asked for that is not there${missing.length ? ': ' + [...new Set(missing)].join(', ') : ''}`);
} finally { await browser.close(); server.close(); }
done();
