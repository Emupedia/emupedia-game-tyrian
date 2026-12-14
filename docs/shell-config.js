// What Tyrian gives the Emupedia Shell (EmuShell, shell/): its About block, its keys (the game keeps them itself, in opentyrian.cfg, one key an action), its saved
// data for Export and Import, the buttons of the touch controls and its part of How to play.  `game` is what host.js knows about the running game.

import { SCANCODES } from './shell/keymap.js';
import { volumeControls } from './shell/volumes.js';
import { gamepadRows } from './gamepad-rows.js';

const ABOUT = `<section class="about-block" data-about="game">
  <img class="about-logo" src="tyrian-icon.png" width="88" height="88" alt="Tyrian">
  <h3>Tyrian</h3>
  <p>A vertically scrolling shoot 'em up for MS-DOS, made by Eclipse Software and published by Epic MegaGames in 1995. You fly Trent Hawkins's fighter against MicroSol, and spend what you earn on the ship between the levels.</p>
  <p>The game was released as freeware in 2004; this is version 2.1, with its data as it was released (<a href="data/LICENSE.txt">licence</a>). The program is OpenTyrian, the open-source form of the game (GPL 2 or later), compiled to WebAssembly. Your saved games and settings stay in this browser.</p>
</section>`;

// the actions in the order the game numbers them (KeySettingsIndex of src/config.h)
const ACTIONS = [
  { id: 'up', label: 'Move up', group: 'Movement', icon: 'up' },
  { id: 'down', label: 'Move down', group: 'Movement', icon: 'down' },
  { id: 'left', label: 'Move left', group: 'Movement', icon: 'left' },
  { id: 'right', label: 'Move right', group: 'Movement', icon: 'right' },
  { id: 'fire', label: 'Fire', group: 'Weapons', icon: 'target', help: 'Fires the front and rear guns: hold it.' },
  { id: 'mode', label: 'Rear weapon mode', group: 'Weapons', icon: 'repeat', help: 'Switches the rear weapon between its two ways of firing.' },
  { id: 'leftSidekick', label: 'Left sidekick', group: 'Weapons', icon: 'rocket', help: 'Fires the sidekick on the left.' },
  { id: 'rightSidekick', label: 'Right sidekick', group: 'Weapons', icon: 'rocket', help: 'Fires the sidekick on the right.' },
];
const FIRE = 4, MODE = 5, BOTH_SIDEKICKS = 0x70;           // 0x70: wasm/platform/web_host.c

// a set-1 code to the key that names it (the number pad shares its codes with the grey keys: the grey ones are what people use)
const CODE_OF = new Map();
for (const [code, sc] of Object.entries(SCANCODES)) if (!CODE_OF.has(sc)) CODE_OF.set(sc, code);
for (const code of ['Enter', 'ControlLeft', 'AltLeft', 'Slash', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete']) CODE_OF.set(SCANCODES[code], code);
const NAMES = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ControlLeft: 'Ctrl', AltLeft: 'Alt', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', CapsLock: 'Caps Lock',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', IntlBackslash: '\\', PageUp: 'Page Up', PageDown: 'Page Down',
};
const keyName = (key) => {
  const code = CODE_OF.get(Number(key));
  return code ? NAMES[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad(.+)/, 'Num $1') : `key ${key}`;
};

// what the title screen can be asked to start (wasm_request): the codes are the game's own order of the words typed there
const DESTRUCT = 8, SUPERTYRIAN = 9, SUPERTYRIAN_EASIER = 10;
const CHRISTMAS = {
  ask: ['Ask in December', 'As the game does: in December it asks whether to activate Christmas.'],
  on: ['On', 'The Christmas ships, enemies and sounds, without the question, all year.'],
  off: ['Off', 'Never, and no question.'],
};

// Detail Level and Game Speed of the game's in-level menu: its own numbers and names
const DETAIL = [
  [1, 'Low', 'No second background layer, no see-through explosions and no score on the screen.'],
  [2, 'Normal', 'The whole picture, with some of the effects that levels have.'],
  [3, 'High', 'More of the effects that levels have.'],
  [4, 'Pentium', 'All of the effects, the colour filters of the levels and a see-through second background. The default.'],
];
const SPEEDS = [
  [1, 'Slug Mode', 'The slowest.'],
  [2, 'Slower', 'Slower than Slow.'],
  [3, 'Slow', 'A little slower than the game\'s own pace.'],
  [4, 'Normal', 'The game\'s own pace. The default.'],
  [5, 'Turbo', 'Faster than the game\'s own pace.'],
];
const nameOf = (list, n) => (list.find(([value]) => value === n) || [0, n === 6 ? 'Wild' : ''])[1];      // 6: the hidden level (W in the game's menu)

const FILES = ['opentyrian.cfg', 'tyrian.cfg', 'tyrian.sav'];
const WHAT = { 'opentyrian.cfg': 'the keys and other settings', 'tyrian.cfg': 'the game\'s settings, as the DOS game keeps them', 'tyrian.sav': 'saved games and high scores' };
const SAVE_SIZE = 2502;                                    // tyrian.sav: SAVE_FILE_SIZE + 4 of src/config.c, the same as the DOS game's

// the game's own two volumes, under the shell's Master: the sliders of Sound, which host.js links to the game (shell/volumes.js)
export const tyrianVolumes = (game) => [
  { id: 'music', label: 'Music', dflt: 87, get: () => game.volume(0), set: (v) => game.setVolume(0, v),
    help: 'How loud the music is, under the Master volume: the same setting as Music Volume in the game\'s menus. Double-click the slider to go back to 87%.' },
  { id: 'sfx', label: 'Sound FX', dflt: 87, get: () => game.volume(1), set: (v) => game.setVolume(1, v),
    help: 'How loud the sound effects are, under the Master volume: the same setting as Sound Volume in the game\'s menus. Double-click the slider to go back to 87%.' },
];

export function tyrianShell(game) {
  const { model, sound } = volumeControls(tyrianVolumes(game));
  const keys = {
    actions: ACTIONS,
    slots: 1,
    live: true,
    available: () => game.running(),
    fromEvent(e) {
      const sc = SCANCODES[e.code];
      if (!sc || e.code === 'F11' || e.code === 'F12') return { refused: 'The game cannot use that key.' };
      if (e.code === 'KeyP') return { refused: 'P pauses the game.' };
      return { key: String(sc) };
    },
    label: keyName,
    code: (key) => CODE_OF.get(Number(key)) || '',
    read() {
      const out = {};
      ACTIONS.forEach((a, i) => { const sc = game.binding(i); if (sc) out[sc] = a.id; });
      return out;
    },
    bind(key, id) {
      const sc = Number(key), want = ACTIONS.findIndex((a) => a.id === id);
      ACTIONS.forEach((a, i) => { if (i !== want && game.binding(i) === sc) game.bind(i, 0); });      // a key does one thing
      if (want >= 0) game.bind(want, sc);
    },
    reset: () => game.resetKeys(),
  };

  const data = {
    accept: '.zip,.sav,.cfg,.json',
    edition: () => 'freeware',
    available: () => game.running(),
    files: () => game.savedFiles(),
    importable: (name) => FILES.includes(name.toLowerCase()),
    read(entries) {
      const files = [], unusable = [];
      for (const { name, bytes } of entries) {
        const low = name.toLowerCase();
        if (FILES.includes(low) && (low === 'tyrian.sav' ? bytes.length === SAVE_SIZE : bytes.length > 0 && bytes.length <= 65536)) files.push({ name: low, bytes });
        else unusable.push(name);
      }
      return { lines: files.map((f) => `• ${f.name}: ${WHAT[f.name]}`), later: [], unusable, parts: files };
    },
    apply: (parts) => game.importFiles(parts),
  };

  // a row that starts something from the title screen: at once when the game is there, else the page restarts into it, after a second click
  const playRow = (d, ui, label, code, help) => {
    const asking = `play:${code}`;
    d.push({
      kind: 'action', label, help,
      act: () => {
        if (game.play(code)) { ui.disarm(); ui.closePanel(false); return; }
        if (ui.armed() !== asking) { ui.arm(asking); return; }
        ui.disarm();
        game.restartInto(code);
      },
    });
    if (ui.armed() === asking) d.push({ kind: 'note', label: `The game is not at its title screen: click ${label} again to restart straight into it. What is not saved is lost.` });
  };
  const toggle = (label, on, help, set, ui) => ({ kind: 'toggle', label, value: on ? 'On' : 'Off', help, act: () => { set(!on); ui.render(); } });
  const waiting = (d) => { d.push({ kind: 'note', info: true, label: 'The game has not started yet.' }); return d; };

  // one of the game's settings with a few named values, as a list of its own
  const choices = (list, get, set) => (d, ui) => {
    if (!game.running()) return waiting(d);
    const now = get();
    for (const [value, label, help] of list) d.push({ kind: 'opt', label, help, checked: value === now, act: () => { set(value); ui.render(); } });
    return d;
  };

  const describeGame = (d, ui) => {
    if (game.running()) {
      d.push(ui.goRow('Detail Level', 'detail', nameOf(DETAIL, game.detail()), 'How much of the picture the game draws. Works at once.'));
      d.push(ui.goRow('Game Speed', 'speed', nameOf(SPEEDS, game.speed()), 'How fast the game runs. Works at once.'));
      d.push({ kind: 'sep' });
    }
    playRow(d, ui, 'Destruct', DESTRUCT, 'The game hidden in Tyrian, in the manner of Scorched Earth: two sides on a landscape that the shots dig away, aim and power against each other. You are the right side; the computer takes the left (F10 changes that). '
      + 'Arrows aim and set the power, Enter fires, \\ takes the next unit, Page Up and Page Down change its weapon, F1 shows the help and Esc leaves. It needs a keyboard.');
    d.push({ kind: 'sep' });
    const cheats = [game.god() && 'God mode', game.rich() && 'Rich'].filter(Boolean);
    d.push(ui.goRow('Cheats', 'cheats', cheats.length ? `${cheats.join(' + ')} on` : 'all off', 'God mode, a rich new game, the Nort Ship and winning a level.'));
    d.push(ui.goRow('Easter eggs', 'eggs', '', 'The secret ships, SuperTyrian, the hidden difficulty levels and Christmas.'));
    d.push({ kind: 'sep' });
    const saves = game.saves(), own = saves.filter((s) => !s.auto).length;
    const summary = own ? `${own} saved ${own === 1 ? 'game' : 'games'}` : saves.length ? 'last level only' : 'no saved games';
    d.push(ui.goRow('Saved Data', 'saved', game.running() ? summary : '', 'Your saved games and settings: see them, export them, bring them in, or delete them.'));
    return d;
  };

  // the Saved Data section: the games saved in this browser, and the buttons that export, import and forget them (the shell's)
  const saveRow = (save) => {
    const credits = save.two ? `${save.cash.toLocaleString('en-US')} and ${save.cash2.toLocaleString('en-US')} credits` : `${save.cash.toLocaleString('en-US')} credits`;
    const where = save.auto ? 'Kept by the game itself as a level starts' : `Slot ${save.two ? save.slot - 11 : save.slot} of Load Game`;
    return {
      kind: 'info', label: save.auto ? 'Last level' : save.name || `Slot ${save.two ? save.slot - 11 : save.slot}`, value: `Episode ${save.episode} · ${save.level}`,
      help: `${where}: ${credits}, ${save.difficulty}. Load it from the title screen with Load Game.`,
    };
  };
  const describeSaved = (d, ui) => {
    if (!game.running()) waiting(d);
    else {
      const saves = game.saves(), one = saves.filter((s) => !s.two), two = saves.filter((s) => s.two);
      d.push({ kind: 'grp', label: two.length ? 'One player' : 'Game saves' });
      for (const save of one) d.push(saveRow(save));
      if (!one.length) d.push({ kind: 'note', info: true, label: 'No saved games yet: the campaign\'s Options has Save Game.' });
      if (two.length) {
        d.push({ kind: 'grp', label: 'Two players' });
        for (const save of two) d.push(saveRow(save));
      }
    }
    ui.dataRows(d);
    return d;
  };

  const describeCheats = (d, ui) => {
    d.push(toggle('God mode', game.god(), 'The game\'s own cheat (F2, F3 and F6 together in a level): the ship is not destroyed, and the screen says "Cheaters always prosper." Works at once. The game does not allow it in SuperTyrian.', game.setGod, ui));
    d.push(toggle('Rich new game', game.rich(), 'A new 1 Player Full Game starts with 1,000,000 credits (the game\'s --loot option). Works for the next new game.', game.setRich, ui));
    d.push({ kind: 'sep' });
    const flying = game.flying();
    d.push({ kind: 'action', label: 'Nort Ship', disabled: !flying, help: 'In a level: your ship becomes the Nort Ship, with its guns and its special weapon (the game\'s own key combination).', act: () => { game.nortShip(); ui.closePanel(false); } });
    d.push({ kind: 'action', label: 'Win this level', disabled: !flying, help: 'In a level: it ends as won (the game\'s own key combination, which the secret ships and SuperTyrian do not allow).', act: () => { game.skipLevel(); ui.closePanel(false); } });
    if (!flying) d.push({ kind: 'note', info: true, label: 'Nort Ship and Win this level work while a level is flown.' });
    return d;
  };

  const describeEggs = (d, ui) => {
    if (!game.running()) return waiting(d);
    // the game reads its texts (the names of the secret ships, the code words) after its first question, which in December is "Activate Christmas?": until then they are empty, and
    // seven rows with no name would be a list that looks empty
    const typed = (word) => (word ? ` In the game itself: type ${word} at the title screen.` : '');
    d.push({ kind: 'grp', label: 'Secret ships' });
    if (game.shipName(1)) {
      for (let i = 1; i <= 7; i++) {
        playRow(d, ui, game.shipName(i), i, `A super arcade game with a ship of its own: choose an episode and a difficulty.${typed(game.codeWord(i - 1))}`);
      }
    } else {
      d.push({ kind: 'note', info: true, label: 'The seven secret ships are listed here once the game has got past its first question (in December: the Christmas one).' });
    }
    d.push({ kind: 'sep' });
    playRow(d, ui, 'SuperTyrian', SUPERTYRIAN, `The hardest game there is: Lord of the Game, the Stalker 21.126, no cheats.${typed(game.codeWord(8))}`);
    playRow(d, ui, 'SuperTyrian, easier', SUPERTYRIAN_EASIER, 'SuperTyrian on the Suicide level instead (in the game itself: with Scroll Lock held).');
    d.push({ kind: 'sep' });
    d.push(toggle('All difficulty levels', game.difficulties(), 'The difficulty screen shows the three hidden levels as well (in the game itself they are unlocked by keys pressed there). Works the next time the screen opens.', game.setDifficulties, ui));
    d.push(ui.goRow('Christmas', 'christmas', CHRISTMAS[game.christmas()][0], 'The game\'s Christmas mode.'));
    return d;
  };

  const describeChristmas = (d, ui) => {
    const now = game.christmas();
    for (const [value, [label, help]] of Object.entries(CHRISTMAS)) d.push({ kind: 'opt', label, help, checked: value === now, act: () => { game.setChristmas(value); ui.render(); } });
    if (now !== game.christmasRunning()) {
      d.push({ kind: 'note', label: 'The game decides this when it starts, so restart it to use the change.' });
      ui.restartRow(d, 'Restarts the game now. What is not saved is lost.');
    }
    return d;
  };

  const menu = {
    icons: {
      'About Tyrian': 'talon',                  // the game's own, which the Game row takes too
      'Detail Level': 'sparkles', 'Game Speed': 'gauge', Destruct: 'bomb', Cheats: 'sparkles', 'Easter eggs': 'egg', 'God mode': 'shield', 'Rich new game': 'sparkles', 'Nort Ship': 'jet', 'Win this level': 'ffwd',
      SuperTyrian: 'target', 'SuperTyrian, easier': 'target', 'All difficulty levels': 'gauge', Christmas: 'tree', Music: 'note', 'Sound FX': 'sparkles',
    },
    sound,
    // Controls, Gamepad controls: the settings of the game's own Joystick screen
    gamepad: {
      help: 'How a gamepad plays the game, as the game\'s own Joystick screen has it: analog sticks with their sensitivity and threshold, and which button or stick does what.',
      rows: gamepadRows(game),
    },
    game: {
      value: () => '',
      help: 'Detail level, game speed, Destruct, cheats, easter eggs and your saved games.',
      rows: describeGame,
    },
    views: {
      detail: choices(DETAIL, () => game.detail(), (n) => game.setDetail(n)),
      speed: choices(SPEEDS, () => game.speed(), (n) => game.setSpeed(n)),
      cheats: describeCheats,
      eggs: describeEggs,
      christmas: describeChristmas,
      saved: describeSaved,
    },
    howTo: {
      mouse: ['Fire', 'Left sidekick', 'Right sidekick'],            // left, right, middle: the game's own, which it does not let change
      mouseNote: 'The ship flies as the mouse moves, and the keys steer it too. A click on the picture captures the mouse (Controls, Mouse controls turns that off); Esc lets it go.',
      keyboard({ keysOf, cluster, row }) {
        const one = (id) => { const [key] = keysOf(id); return key ? [id, key] : undefined; };
        return row(cluster({ up: one('up'), down: one('down'), left: one('left'), right: one('right') }), 'Move the ship');
      },
      more: ({ capCode, row }) => '<section class="how-sec"><h3>While you play</h3><ul class="how-keys">'
        + row(capCode('Escape', 'Esc'), 'The game\'s menu') + row(capCode('KeyP', 'P'), 'Pause') + '</ul></section>'
        + '<section class="how-sec"><h3>Gamepad</h3><p class="how-note">Press a button on it once for the browser to show it to the page. The left stick or the D-pad moves, A fires, B changes the rear weapon, '
        + 'X and Y (or the bumpers) fire the sidekicks, Start opens the menu and Back pauses. Controls, Gamepad controls changes all of it.</p></section>'
        + '<section class="how-sec"><h3>Destruct</h3><ul class="how-keys">'
        + row(`${capCode('ArrowLeft', 'Left')}${capCode('ArrowRight', 'Right')}`, 'Aim') + row(`${capCode('ArrowUp', 'Up')}${capCode('ArrowDown', 'Down')}`, 'Power')
        + row(capCode('Enter', 'Enter'), 'Fire') + row(capCode('Backslash', '\\'), 'Next unit') + row(`${capCode('PageUp', 'Page Up')}${capCode('PageDown', 'Page Down')}`, 'Weapon')
        + row(capCode('F10', 'F10'), 'The left side: the computer or a second player') + '</ul>'
        + '<p class="how-note">Destruct is in the settings under Game.</p></section>',
    },
  };

  return {
    id: 'tyrian',
    stage: {
      label: 'Tyrian game screen',
      about: ABOUT,
      model,
      storageHint:'This browser would not keep saved games or settings, so they are lost when the tab closes.',
    },
    bar: {
      menu,
      keys,
      data,
      about: { label: 'About Tyrian', help: 'The game: what it is, who made it, and what this page runs.' },
      texts: { controls: 'The keys, how the mouse is read and the touch controls.', sound: 'The volumes: everything, the music and the sound effects.' },
    },
    touch: {
      fire: () => game.binding(FIRE),
      buttons: [
        { name: 'mode', label: 'Mode', aria: 'Rear weapon mode', key: () => game.binding(MODE) },
        { name: 'side', label: 'Side', aria: 'Fire both sidekicks', key: () => BOTH_SIDEKICKS },
      ],
      top: [8, 8],
    },
    forget: { confirm: 'Delete your Tyrian saved games and settings kept in this browser?', clear: () => game.forget() },
  };
}
