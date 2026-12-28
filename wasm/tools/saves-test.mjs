// The saved games in the game bar (Game, Saved Data), made with the game's own Save Game, on the packed site (docs/) in a visible, muted Chromium (run on a desktop
// of its own, through a wrapper script).  Pictures go to wasm/build/saves-test/ for a look.
import path from 'node:path';
import { errorsOf, folderOf, inTheAir, launch, listed, panelOf, press, quietAndSafe, report, serve, toTitle, until } from './lib/check.mjs';

const shots = folderOf('saves');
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
  const flying = () => page.evaluate(() => window.__tyrian.module._wasm_touch_playing() === 1);
  const ready = () => toTitle(page);
  const reload = async () => { await page.waitForTimeout(1200); await page.reload(); await ready(); };           // (a moment for the browser to keep the files)
  const { panel, text, open, close, pick } = panelOf(page);
  // the Game section's text, and Saved Data's
  const look = async (name) => {
    await open('Game');
    const section = await text();
    await pick('Saved Data');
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

  await page.goto(server.url);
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
  await until(page, () => window.__tyrian.module._wasm_touch_playing() === 1, 3000);
  if (!(await flying())) await key('Enter', 3000);
  await inTheAir(page, 30000);
  say(await flying(), 'a two player level is flown');
  seen = await look('07-two-players');
  say(/ONE PLAYER.*TWO PLAYERS \| Last level \| Episode 1 · /i.test(seen.saved), `two players have their own list: ${seen.saved}`);
  say(/Saved Data \| 2 saved games/.test(seen.section), 'the LAST LEVEL is not counted');

  say(errors.length === 0, `no page errors${listed(errors)}`);
} finally { await browser.close(); server.close(); }
done();
