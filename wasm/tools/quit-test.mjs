// Quit gives the mouse back, as Raptor's page does, and ends the sound: a game that quits (or stops) has its page say so, a mouse that the page had captured is let go of, so that Restart can be clicked,
// and the music does not start again when the page is clicked, a key is pressed or the tab is shown.  What the game writes as it quits is there after a reload.
// The packed site (docs/) in a visible, muted Chromium, run on a desktop of its own so that its window never takes the focus: run it through a wrapper script.
// The pointer lock is a model here (it is held by an element until exitPointerLock): a real one would hold the mouse of the person who runs the test.
import { errorsOf, launch, listed, press, quietAndSafe, report, serve, settle, toTitle, until } from './lib/check.mjs';

const server = await serve();
const browser = await launch();
const { say, done } = report();
try {
  const context = await browser.newContext({ viewport: null });
  await context.addInitScript(quietAndSafe);
  await context.addInitScript(() => {
    let lockEl = null;
    window.__lock = { requests: 0, exits: 0 };
    Object.defineProperty(document, 'pointerLockElement', { get: () => lockEl, configurable: true });
    Element.prototype.requestPointerLock = function () { window.__lock.requests++; lockEl = this; document.dispatchEvent(new Event('pointerlockchange')); return Promise.resolve(); };
    document.exitPointerLock = function () { window.__lock.exits++; if (lockEl) { lockEl = null; document.dispatchEvent(new Event('pointerlockchange')); } };
  });
  for (const build of ['jspi', 'asyncify']) {
    const page = await context.newPage();
    const errors = errorsOf(page);
    const state = () => page.evaluate(() => ({
      running: window.__tyrian.running, locked: !!document.pointerLockElement, marked: document.getElementById('frame').classList.contains('capture'),
      overlay: !document.getElementById('overlay').hidden, title: document.getElementById('overlay-title').textContent, lock: window.__lock,
    }));
    const sound = () => page.evaluate(() => { const a = window.__tyrian.audio; return { state: a.ctx && a.ctx.state, pulls: a.pulls }; });
    const saved = () => page.evaluate(() => { const FS = window.__tyrian.module.FS, d = '/emupedia-tyrian/opentyrian'; return FS.analyzePath(d).exists ? FS.readdir(d).filter((n) => n[0] !== '.').sort() : []; });

    await page.goto(`${server.url}?build=${build}`);
    await toTitle(page, { settle: 0 });
    await page.waitForFunction(() => { const M = window.__tyrian.module, p = M._wasm_audio_render(2048); return new Float32Array(M.HEAPU8.buffer, p, 4096).some((v) => Math.abs(v) > 0.02); }, null, { timeout: 60000, polling: 500 });
    await settle(page, 1200);

    const box = await page.locator('#screen').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);     // a click on the game takes the mouse
    await page.waitForTimeout(500);
    const playing = await state();
    say(playing.running && playing.locked && playing.marked, `${build}: a click on the game captures the mouse (${JSON.stringify(playing)})`);

    await press(page, 'ArrowUp');                                               // the title menu wraps to its last entry, Quit
    await press(page, 'Enter');
    await until(page, () => !window.__tyrian.running && !document.getElementById('overlay').hidden && window.__tyrian.audio.ctx.state !== 'running');
    const quit = await state();
    say(!quit.running && quit.overlay && quit.title === 'Game ended', `${build}: Quit ends the game and the page says so`);
    say(!quit.locked && !quit.marked && quit.lock.exits >= 1, `${build}: the page lets go of the mouse when the game quits (${JSON.stringify(quit)})`);

    // the music does not come back: the mixer of the game that has quit still holds the song, and a click, a key or the tab being shown again are what would start the sound output (they are what lets a page make sound at all)
    const silent = await sound();
    say(silent.state !== 'running', `${build}: the sound is off when the game has quit (${JSON.stringify(silent)})`);
    await page.mouse.click(box.x + 20, box.y + 20);
    await press(page, 'Space');
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(1500);                                            // (a time in which nothing must happen)
    const later = await sound();
    say(later.state !== 'running' && later.pulls === silent.pulls, `${build}: a click, a key and the tab coming back do not start the music again (${JSON.stringify(later)})`);

    const written = await saved();
    await page.reload();
    await page.waitForFunction(() => window.__tyrian && window.__tyrian.running, null, { timeout: 90000 });
    const kept = await saved();
    say(written.length > 0 && written.every((n) => kept.includes(n)), `${build}: what the game saved is there after a reload (${written.join(', ') || 'nothing'} -> ${kept.join(', ') || 'nothing'})`);
    say(errors.length === 0, `${build}: no page errors${listed(errors)}`);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
done();
