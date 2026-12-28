// The game bar's Sound section (Music and Sound FX, the game's own two volumes) against the game's Setup, Sound, on the packed site (docs/) in a visible, muted
// Chromium (run on a desktop of its own, through a wrapper script).  Pictures go to wasm/build/sound-test/ for a look.
import path from 'node:path';
import { errorsOf, folderOf, launch, listed, panelOf, press, quietAndSafe, report, serve, toTitle, until } from './lib/check.mjs';

const shots = folderOf('sound');
const server = await serve();
const browser = await launch();
const { say, done } = report();
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 640 } });
  await context.addInitScript(quietAndSafe);
  const page = await context.newPage();
  const errors = errorsOf(page);
  const key = (code, most = 700) => press(page, code, most);
  const times = async (n, code, most = 350) => { for (let i = 0; i < n; i++) await key(code, most); };
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
  const game = () => page.evaluate(() => { const M = window.__tyrian.module; return [M._wasm_volume(0), M._wasm_volume(1)]; });
  // waits for the game's two volumes, which the page sets a moment after a slider moved
  const volumes = (music, effects) => until(page, ([a, b]) => window.__tyrian.module._wasm_volume(0) === a && window.__tyrian.module._wasm_volume(1) === b, 2000, [music, effects]);
  const ready = () => toTitle(page);
  const reload = async () => { await page.waitForTimeout(1200); await page.reload(); await ready(); };           // (a moment for the browser to keep the files)
  const { panel, text, open: openAt, close } = panelOf(page);
  const open = () => openAt('Sound');
  const slider = (name) => panel.locator(`input[type=range][aria-label="${name} volume"]`);
  const bar = async () => [await slider('Music').inputValue(), await slider('Sound FX').inputValue()].map(Number);

  await page.goto(server.url);
  await ready();
  await open();
  let at = await bar();
  const section = await text();
  say(/Master \| .*Music \| .*Sound FX/.test(section) && String(at) === '87,87', `the Sound section: ${section} (game ${await game()})`);
  await shot('01-sound-section');

  await slider('Music').fill('50');
  await slider('Sound FX').fill('20');
  await volumes(127, 51);
  say(String(await game()) === '127,51', `the bar sets the game's volumes: ${await game()} (127,51)`);
  await close();
  await reload();
  await open();
  at = await bar();
  say(String(at) === '50,20' && String(await game()) === '127,51', `kept after a reload: bar ${at}, game ${await game()}`);

  // the game's own Setup, Sound, with the panel left open: the sliders follow
  await close();
  await times(4, 'ArrowDown');
  await key('Enter', 1500);                                              // Setup
  await key('ArrowDown');
  await key('Enter', 900);                                               // Sound...
  await shot('02-game-sound-menu');
  await times(2, 'ArrowLeft');                                           // Music Volume, two steps down
  await key('ArrowDown');
  await key('ArrowRight');                                               // Sound Volume, one step up
  const now = await game();
  await open();
  at = await bar();
  say(String(now) === '111,59' && String(at) === '44,23', `the game's menu sets them: game ${now} (111,59), bar ${at} (44,23)`);
  await shot('03-after-the-game-menu');

  // and the other way while that menu is up
  await slider('Music').fill('100');
  await until(page, () => window.__tyrian.module._wasm_volume(0) === 255, 2000);
  await close();
  await key('ArrowDown', 900);                                           // (a key, so that the menu draws again)
  await shot('04-game-menu-after-the-bar');
  say((await game())[0] === 255, `the bar moves the game's slider too: ${await game()}`);
  await key('Escape', 900);
  await key('Escape', 1500);
  await reload();
  say(String(await game()) === '255,59', `kept: ${await game()}`);

  say(errors.length === 0, `no page errors${listed(errors)}`);
} finally { await browser.close(); server.close(); }
done();
