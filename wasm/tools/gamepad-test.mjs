// A gamepad: plugged in while the game runs, flying with it, and Controls, Gamepad controls in the game bar, on the packed site (docs/) in a visible, muted
// Chromium (run on a desktop of its own, through a wrapper script).  The gamepad is a made-up one that the browser's own events and navigator.getGamepads give.
// Pictures go to wasm/build/gamepad-test/ for a look.
import path from 'node:path';
import { errorsOf, folderOf, inTheAir, launch, listed, panelOf, quietAndSafe, report, serve, settle, toTitle, until } from './lib/check.mjs';

const shots = folderOf('gamepad');
const server = await serve();
const browser = await launch();
const { say, done } = report();
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 760 } });
  await context.addInitScript(quietAndSafe);
  await context.addInitScript(() => {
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
  const errors = errorsOf(page);
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
  const plug = async (on) => {
    await page.evaluate((v) => window.__pad.plug(v), on);
    await until(page, (n) => window.__tyrian.module._wasm_joy_count() === n, 3000, on ? 1 : 0);
    await wait(300);                                                        // (for the list in the panel to follow)
  };
  const hold = async (i, ms) => { await page.evaluate((n) => window.__pad.button(n, true), i); await wait(ms); await page.evaluate((n) => window.__pad.button(n, false), i); };
  const tap = async (i, most = 900) => { await hold(i, 120); await settle(page, most); };
  const stick = async (i, value, ms) => { await page.evaluate(([n, v]) => window.__pad.axis(n, v), [i, value]); await wait(ms); await page.evaluate((n) => window.__pad.axis(n, 0), i); };
  const state = () => page.evaluate(() => { const M = window.__tyrian.module; return { title: M._wasm_at_title(), flying: M._wasm_touch_playing(), x: M._wasm_ship() & 0xffff, y: M._wasm_ship() >>> 16, pads: M._wasm_joy_count() }; });
  const ready = () => toTitle(page);
  const reload = async () => { await wait(1200); await page.reload(); await ready(); };           // (a moment for the browser to keep the files)
  const { panel, text, open, close } = panelOf(page);
  const controls = () => open('Controls', 'Gamepad controls');
  const row = (label) => panel.locator('.prow').filter({ has: page.getByText(label, { exact: true }) }).first();
  const value = async (label) => (await row(label).locator('.rv').innerText()).trim();

  await page.goto(server.url);
  await ready();
  await controls();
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
  await until(page, () => window.__tyrian.module._wasm_at_title() === 0, 3000);
  say((await state()).title === 0, 'A chooses at the title screen');
  await tap(1, 2500);                                                    // B: back
  await until(page, () => window.__tyrian.module._wasm_at_title() === 1);
  say((await state()).title === 1, 'B goes back');
  await settle(page, 1500, { quiet: 500 });                              // (the title screen fades in, and takes no press meanwhile)

  // a level: 1 Player Arcade
  await tap(0, 1500);
  await tap(13, 600);                                                    // D-pad down
  await tap(0, 1500);
  await tap(0, 1500);                                                    // episode
  await tap(0, 3000);                                                    // difficulty
  await tap(0, 3000);                                                    // Play Next Level
  await inTheAir(page, 30000);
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
  await until(page, () => window.__tyrian.module._wasm_touch_playing() === 0, 3000);
  s = await state();
  say(s.flying === 0, 'Start opens the game\'s menu');
  await shot('02-in-level-menu');
  await tap(1, 1500);                                                    // B
  await until(page, () => window.__tyrian.module._wasm_touch_playing() === 1, 3000);
  say((await state()).flying === 1, 'B closes it');

  // a button given from the bar, which the game does not act on meanwhile
  await controls();
  await row('Fire').click();
  await wait(200);
  say(await value('Fire') === 'Press…', 'a row waits for a button');
  await hold(7, 120); await wait(500);                                   // RT, which it has: taken away
  say(await value('Fire') === 'A', `one that is there is taken away: ${await value('Fire')}`);
  await row('Fire').click();
  await wait(200);
  await hold(3, 120); await wait(500);                                   // Y
  say(await value('Fire') === 'A, Y', `a new one is added: ${await value('Fire')}`);
  await row('Pause').click();
  await wait(200);
  const before = (await state()).flying;
  await hold(9, 120); await wait(700);                                   // Start, which is the menu in the game
  say(before === (await state()).flying && await value('Pause') === 'Back, Start', `the game does not take the press as its own: ${await value('Pause')}`);
  await row('Change fire').click();
  await wait(200);
  await page.keyboard.press('Escape');
  await wait(300);
  say(await value('Change fire') === 'B', 'Esc cancels');

  await row('Analog axes').click();
  await wait(300);
  await panel.locator('input[type=range]').first().fill('8');
  await wait(300);
  t = await text();
  say(/Sensitivity \| 8 \| Threshold \| 5/.test(t), `Analog axes brings its two sliders: ${t.slice(0, 160)}`);
  await shot('03-analog-and-given');
  await close();

  await reload();
  await plug(true);
  await controls();
  t = await text();
  say(/Fire \| A, Y/.test(t) && /Pause \| Back, Start/.test(t) && /Sensitivity \| 8/.test(t), `kept after a reload: ${t.slice(0, 260)}`);
  await row('Reset the gamepad').click();
  await wait(300);
  say(await value('Fire') === 'A, RT' && await value('Pause') === 'Back' && !/Sensitivity/.test(await text()), `Reset gives the first settings back: Fire ${await value('Fire')}`);
  await plug(false);
  say(/No gamepad yet/.test(await text()) && (await state()).pads === 0, 'unplugged, the list says so');
  await close();

  say(errors.length === 0, `no page errors${listed(errors)}`);
} finally { await browser.close(); server.close(); }
done();
