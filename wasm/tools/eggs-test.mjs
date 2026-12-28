// Game: Destruct, Cheats and Easter eggs, on the packed site (docs/) in a visible, muted Chromium (run on a desktop of its own, through a wrapper script).  Each thing is
// started or switched from the settings panel, what it does is asked of the game (wasm_player), and it is pictured into wasm/build/eggs-test/ for a look.
import path from 'node:path';
import { errorsOf, folderOf, inTheAir, launch, listed, panelOf, press, quietAndSafe, report, serve, settle, toTitle, until } from './lib/check.mjs';

const shots = folderOf('eggs');
const server = await serve();
const browser = await launch();
const { say, done } = report();

// a page of its own, in a context with a fixed viewport (screenshots of an unseen window came out shifted)
async function open(...setups) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 640 } });
  for (const setup of [quietAndSafe, ...setups]) await context.addInitScript(setup);
  const page = await context.newPage();
  const errors = errorsOf(page);
  page.on('dialog', (d) => d.accept());
  await page.goto(server.url);
  return { context, page, errors, shot: (name) => page.screenshot({ path: path.join(shots, `${name}.png`) }), ...panelOf(page) };
}
const shipNames = (page) => page.evaluate(() => Array.from({ length: 7 }, (_, i) => { const M = window.__tyrian.module; let s = ''; for (let p = M._wasm_ship_name(i + 1); M.HEAPU8[p]; p++) s += String.fromCharCode(M.HEAPU8[p]); return s.trim(); }));

// Easter eggs while the game asks "Activate Christmas?" (it does in December, when the page's Christmas is on Ask): the secret ships are listed with their names at once, not after the
// question.  The page's clock is set to a day in December, so that the question comes in any month.
async function whileItAsks() {
  const asks = () => {
    try { localStorage.removeItem('tyrian.christmas'); } catch {}              // (Christmas: Ask in December)
    const Real = Date, shift = new Real('2026-12-20T12:00:00Z').getTime() - Real.now();
    window.Date = class extends Real {
      constructor(...args) { if (args.length) super(...args); else super(Real.now() + shift); }
      static now() { return Real.now() + shift; }
    };
  };
  const { context, page, errors, shot, text, open: go, close } = await open(asks);
  await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_frames() > 0, null, { timeout: 90000, polling: 100 });
  await settle(page, 3000, { quiet: 600 });
  const asking = await page.evaluate(() => window.__tyrian.module._wasm_at_title() === 0 && window.__tyrian.module._wasm_frames() > 0);
  await shot('00-question');
  say(asking, 'the game is at its first question, not at the title screen');

  const found = await shipNames(page);
  say(found.every(Boolean), `the ships have names while it waits: ${found.join(', ')}`);
  await go('Game', 'Easter eggs');
  const t = await text();
  await shot('00-easter-eggs-while-it-asks');
  say(found.every((n) => t.includes(n)) && !/listed here once/.test(t), `the list shows them, with no waiting note: ${t.slice(0, 220)}`);
  await close();

  await page.locator('#screen').focus();
  await page.keyboard.press('Enter');                                    // the game's own answer: Yes
  await toTitle(page, { settle: 800 });
  await go('Game', 'Easter eggs');
  say(found.every((n) => n) && (await shipNames(page)).join() === found.join(), 'the same names at the title screen, after the answer');
  say(errors.length === 0, `no page errors at the question${listed(errors)}`);
  await context.close();
}

async function cheatsAndEggs() {
  const { page, errors, shot, panel, text, open: go, close, pick } = await open();
  const key = (code, hold = 90, most = 900) => press(page, code, most, hold);
  const state = () => page.evaluate(() => { const M = window.__tyrian.module; return { title: M._wasm_at_title(), flying: M._wasm_touch_playing(), frames: M._wasm_frames() }; });
  const ready = async () => { await page.waitForFunction(() => window.__tyrian && window.__tyrian.running && window.__tyrian.module._wasm_frames() > 20, null, { timeout: 90000 }); await settle(page, 1000); };
  const player = () => page.evaluate(() => { const M = window.__tyrian.module; const [ship, cash, difficulty, cheating, superTyrian] = [0, 1, 2, 3, 4].map((what) => M._wasm_player(what)); return { ship, cash, difficulty, cheating, superTyrian }; });
  const takeOff = async () => { await key('Enter', 90, 1500); await inTheAir(page); };
  const restarted = async (label) => {                         // the second click of a row that asked first: the page reloads
    await Promise.all([page.waitForEvent('load', { timeout: 60000 }), pick(label)]);
    await ready();
  };

  await ready();
  await toTitle(page, { settle: 1000 });

  await go('Game');
  const game = await text();
  say(/Destruct/.test(game) && /Cheats \| all off/.test(game) && /Easter eggs/.test(game) && /Saved Data/.test(game), `the Game section: ${game}`);
  await shot('01-game-section');
  await pick('Destruct');
  await until(page, () => window.__tyrian.module._wasm_at_title() === 0, 5000);
  await settle(page, 2500);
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
  await until(page, () => window.__tyrian.module._wasm_at_title() === 1, 5000);
  say((await state()).title === 1, 'Esc leaves Destruct to the title screen');

  // away from the title screen: the row asks, then restarts into it
  await key('Enter', 90, 1500);                                          // Start New Game: the players screen
  const names = await shipNames(page);
  console.log(`     secret ships: ${names.join(', ')}`);
  await go('Game', 'Easter eggs');
  await shot('05-easter-eggs');
  await pick(names[0]);
  say(/not at its title screen/.test(await text()) && (await state()).frames > 0, 'away from the title the row asks first');
  await restarted(names[0]);
  await settle(page, 30000, { quiet: 600 });
  await shot('06-restarted-into-ship');
  await key('Enter', 90, 1500);                                          // episode
  await key('Enter', 90, 2500);                                          // difficulty
  await shot('07-secret-ship');
  await key('Enter', 90, 2500);
  await shot('07b-secret-ship-menu');
  await key('Enter', 90, 1500);                                          // Play Next Level
  await takeOff();                                                        // the level
  say((await state()).flying === 1, 'the secret ship flies its first level');
  await shot('08-secret-ship-level');

  // cheats and the hidden difficulties for a full game
  await go('Game', 'Cheats');
  await pick('God mode');
  await pick('Rich new game');
  await shot('09-cheats');
  await go('Game', 'Easter eggs');
  await pick('All difficulty levels');
  await close();
  await page.reload();
  await ready();
  await toTitle(page, { settle: 1000 });
  await key('Enter', 90, 1500);                                          // new game
  await key('Enter', 90, 1500);                                          // full game
  await key('Enter', 90, 1500);                                          // episode 1
  await shot('10-difficulties');
  await key('ArrowUp', 90, 400);                                         // two up from Normal: with all difficulty levels the last of six, Lord of Game
  await key('ArrowUp', 90, 400);
  await key('Enter', 90, 2500);
  await shot('11-rich-game-menu');
  let me = await player();
  say(me.difficulty === 8, `All difficulty levels: Lord of Game can be chosen (difficulty ${me.difficulty})`);
  say(me.cash >= 1000000, `Rich new game: a new full game starts with a million (${me.cash})`);
  for (let i = 0; i < 4; i++) await key('ArrowDown', 90, 400);
  await key('Enter', 90, 1200);
  await takeOff();
  say((await state()).flying === 1, 'a full game flies');
  me = await player();
  say(me.cheating === 1, `God mode: the level is flown with no damage taken (cheating ${me.cheating})`);
  await shot('12-god-mode');
  await go('Game', 'Cheats');
  await pick('Nort Ship');
  await until(page, () => window.__tyrian.module._wasm_player(0) === 12, 3000);
  await shot('13-nort-ship');
  me = await player();
  say(me.ship === 12, `Nort Ship: it is the ship that flies (ship ${me.ship})`);
  await go('Game', 'Cheats');
  await pick('Win this level');
  await until(page, () => window.__tyrian.module._wasm_touch_playing() === 0);
  await settle(page, 6000, { quiet: 600 });
  say((await state()).flying === 0, 'Win this level ends the level');
  await shot('14-level-won');

  // SuperTyrian, and Christmas
  await go('Game', 'Easter eggs');
  await pick('SuperTyrian');
  await restarted('SuperTyrian');
  await settle(page, 30000, { quiet: 600 });                             // (a long warp effect, black here, comes before its first screen)
  await shot('15-supertyrian');
  await key('Enter', 90, 2500);                                          // its own first screen
  await until(page, () => window.__tyrian.module._wasm_player(4) === 1, 5000);
  me = await player();
  say(me.superTyrian === 1 && me.ship === 13 && me.difficulty === 8, `SuperTyrian: its ship and its difficulty (ship ${me.ship}, difficulty ${me.difficulty}, SuperTyrian ${me.superTyrian})`);
  await go('Game', 'Easter eggs', 'Christmas');
  await pick('On');
  await shot('16-christmas-choice');
  await pick('Restart the game');                                         // the shell's row: a second click restarts
  await Promise.all([page.waitForEvent('load', { timeout: 60000 }), panel.getByText(/click again/i).first().click()]);
  await ready();
  await toTitle(page, { settle: 1000 }).catch(() => {});
  say((await state()).title === 1, 'with Christmas On the title screen comes without the question');
  await shot('17-christmas-title');
  say(errors.length === 0, `no page errors${listed(errors)}`);
}

try {
  await whileItAsks();
  await cheatsAndEggs();
} finally { await browser.close(); server.close(); }
done();
