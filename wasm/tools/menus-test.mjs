// Detail Level and Game Speed (the game bar's Game section, the game's Setup, Graphics, the campaign's Options, Graphics and the in-level menu), on the packed site
// (docs/) in a visible, muted Chromium (run on a desktop of its own, through a wrapper script).  Pictures go to wasm/build/menus-test/ for a look.
import path from 'node:path';
import { errorsOf, folderOf, inTheAir, launch, listed, panelOf, press as sendKey, quietAndSafe, report, serve, settle, toTitle } from './lib/check.mjs';

const shots = folderOf('menus');
const server = await serve();
const browser = await launch();
const { say, done } = report();
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 640 } });
  await context.addInitScript(quietAndSafe);
  const page = await context.newPage();
  const errors = errorsOf(page);
  const key = (code, most = 700) => sendKey(page, code, most);
  const times = async (n, code, most = 350) => { for (let i = 0; i < n; i++) await key(code, most); };
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
  const state = () => page.evaluate(() => { const M = window.__tyrian.module; return { detail: M._wasm_detail(), speed: M._wasm_speed(), title: M._wasm_at_title(), flying: M._wasm_touch_playing(), frames: M._wasm_frames() }; });
  const ready = () => toTitle(page);
  const reload = async () => { await page.waitForTimeout(1200); await page.reload(); await ready(); };           // (a moment for the browser to keep the files)
  const { text, open, close, pick } = panelOf(page);

  await page.goto(server.url);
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
  await pick('High');
  await open('Game', 'Game Speed');
  await shot('03-speed-choices');
  await pick('Slow');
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
  const at = async (x, y) => { await page.mouse.move(box.x + (x / 320) * box.width, box.y + (y / 200) * box.height, { steps: 4 }); await settle(page, 200); };
  const click = async () => { await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up(); await settle(page, 600); };
  await at(200, 139);
  await click();
  await click();
  await settle(page, 1500);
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
  await settle(page, 2000);
  await shot('14-options-after-mouse');
  await at(200, 155);                                                    // Options' own Done
  await click();
  await click();
  await settle(page, 1000);
  await shot('15-game-menu-again');

  // a level: its own menu, and the game bar while it is flown
  await times(1, 'ArrowDown');                                           // Options -> Play Next Level
  await key('Enter', 1200);
  await key('Enter', 1500);
  await inTheAir(page);
  s = await state();
  say(s.flying === 1, 'a level is flown');
  await open('Game', 'Game Speed');
  await pick('Turbo');
  await close();
  s = await state();
  const before = s.frames;
  await page.waitForTimeout(500);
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

  // the campaign's Options, Keyboard: a click just above the first row is on the heading, not on a row.  Twice used to choose it, and the key that followed was written before the table of keys
  const keys = () => page.evaluate(() => Array.from({ length: 8 }, (_, i) => window.__tyrian.module._wasm_key_binding(i)).join());
  await times(4, 'Enter', 1500);                                         // new game, 1 player full game, episode, difficulty
  await settle(page, 2000);
  await times(3, 'ArrowDown');
  await key('Enter', 1200);                                              // Options
  await times(5, 'ArrowDown');
  await key('Enter', 1500);                                              // Keyboard
  await shot('18-keyboard');
  const had = await keys();
  const again = await page.locator('#screen').boundingBox();
  await page.mouse.move(again.x + (200 / 320) * again.width, again.y + (23 / 200) * again.height, { steps: 4 });
  await settle(page, 200);
  await click();
  await click();
  await key('ArrowUp');
  await shot('19-keyboard-after-heading');
  const has = await keys();
  say(had.split(',').every(Number) && has === had, `clicks on the heading of the Keyboard menu leave the keys alone (${had} -> ${has})`);
  await page.mouse.move(again.x + (200 / 320) * again.width, again.y + (41 / 200) * again.height, { steps: 4 });
  await settle(page, 200);
  await click();                                                         // the first row, twice: it waits for a key
  await click();
  await key('KeyQ');
  const set = await keys();                                              // (the page's key codes are DOS scan codes: Q is 16)
  say(set === ['16', ...had.split(',').slice(1)].join(), `a click on the first row still sets its key: Move up becomes Q (${set})`);

  say(errors.length === 0, `no page errors${listed(errors)}`);
} finally { await browser.close(); server.close(); }
done();
