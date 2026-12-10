// What Tyrian gives the Emupedia Shell (EmuShell, shell/): its About block, its keys (the game keeps them itself, in opentyrian.cfg, one key an action), its saved
// data for Export and Import, the buttons of the touch controls and its part of How to play.  `game` is what host.js knows about the running game.

import { SCANCODES } from './shell/keymap.js';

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

const FILES = ['opentyrian.cfg', 'tyrian.cfg', 'tyrian.sav'];
const WHAT = { 'opentyrian.cfg': 'the keys and other settings', 'tyrian.cfg': 'the game\'s settings, as the DOS game keeps them', 'tyrian.sav': 'saved games and high scores' };
const SAVE_SIZE = 2502;                                    // tyrian.sav: SAVE_FILE_SIZE + 4 of src/config.c, the same as the DOS game's

export function tyrianShell(game) {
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

  const menu = {
    game: {
      value: () => '',
      help: 'Your saved games and settings: export them, bring them in, or delete them.',
      rows: (d, ui) => ui.dataRows(d),
    },
    howTo: {
      keyboard({ keysOf, cluster, row }) {
        const one = (id) => { const [key] = keysOf(id); return key ? [id, key] : undefined; };
        return row(cluster({ up: one('up'), down: one('down'), left: one('left'), right: one('right') }), 'Move the ship');
      },
      more: ({ capCode, row }) => '<section class="how-sec"><h3>While you play</h3><ul class="how-keys">'
        + row(capCode('Escape', 'Esc'), 'The game\'s menu') + row(capCode('KeyP', 'P'), 'Pause') + '</ul>'
        + '<p class="how-note">The mouse steers the ship as well as the keys: the left button fires, the right one fires the left sidekick and the middle one the right.</p></section>',
    },
  };

  return {
    id: 'tyrian',
    stage: {
      label: 'Tyrian game screen',
      about: ABOUT,
      storageHint: 'This browser would not keep saved games or settings, so they are lost when the tab closes.',
    },
    bar: {
      menu,
      keys,
      data,
      about: { label: 'About Tyrian', help: 'The game: what it is, who made it, and what this page runs.' },
      texts: { controls: 'The keys, how the mouse is read and the touch controls.' },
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
