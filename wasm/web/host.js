// Tyrian in the browser: loads the module and the game data, keeps saved games and settings in the browser, and puts the Emupedia Shell (EmuShell) around it.

import { createShell } from './shell/shell.js';
import { bindVolumes } from './shell/volumes.js';
import { tyrianShell, tyrianVolumes } from './shell-config.js';
import { Sound } from './audio.js';

const SAVES = '/emupedia-tyrian';                    // also the name of the IndexedDB database: every Emupedia game on this site has its own
const query = new URLSearchParams(location.search);
// JSPI (Chrome 137 and later) where there is one, else Asyncify, which works everywhere.  ?build=jspi|asyncify forces one.
const build = ['jspi', 'asyncify'].includes(query.get('build')) ? query.get('build') : typeof WebAssembly.Suspending === 'function' ? 'jspi' : 'asyncify';

let M = null, sound = null;
const loader = document.getElementById('loader');
const status = (text) => { document.getElementById('loader-status').textContent = text; };

// what the shell's menus and touch controls ask of the running game (shell-config.js)
const USER = `${SAVES}/opentyrian`;                       // where the game keeps its files
const exists = (path) => M.FS.analyzePath(path).exists;
// a string of the module (the game's names, in plain ASCII)
const text = (ptr) => { let s = ''; for (let i = ptr; M.HEAPU8[i]; i++) s += String.fromCharCode(M.HEAPU8[i]); return s; };
const cstr = (ptr) => text(ptr).trim();
const PLAY = 'tyrian.play';                               // sessionStorage: what the restarted page starts (Game: Destruct, the secret ships, SuperTyrian)
let christmasRunning = 'ask';
// the cheats and easter eggs kept by the page: [its choice's name, the export that sets it]
const flag = (name, send) => ({
  get: () => shell.prefs.get(name, '0') === '1',
  set: (on) => { shell.prefs.set(name, on ? '1' : '0'); if (M) send(on ? 1 : 0); },
});
const god = flag('god', (on) => M._wasm_set_god(on)), rich = flag('rich', (on) => M._wasm_set_rich(on)), difficulties = flag('difficulties', (on) => M._wasm_set_all_difficulties(on));
const christmas = () => { const kept = shell.prefs.get('christmas', 'ask'); return ['ask', 'on', 'off'].includes(kept) ? kept : 'ask'; };
const game = {
  running: () => !!M && shell.running,
  flying: () => !!M && shell.running && M._wasm_touch_playing() === 1,
  // starts it at once when the game is at its title screen; false when it is not (shell-config.js then asks, and restartInto)
  play(code) {
    if (!M || !shell.running || M._wasm_at_title() !== 1) return false;
    M._wasm_request(code);
    shell.el.canvas.focus();
    return true;
  },
  restartInto(code) {
    try { sessionStorage.setItem(PLAY, String(code)); } catch { /* no storage: the restart ends at the title screen */ }
    shell.core.reload();
  },
  shipName: (i) => cstr(M._wasm_ship_name(i)),
  codeWord: (i) => cstr(M._wasm_code_word(i)),
  detail: () => M._wasm_detail(), setDetail: (n) => M._wasm_set_detail(n),
  speed: () => M._wasm_speed(), setSpeed: (n) => M._wasm_set_speed(n),
  // the music (0) and the effects (1): percent here, 0..255 in the game
  volume: (effects) => (M && shell.running ? Math.round(M._wasm_volume(effects) / 2.55) : null),
  setVolume: (effects, percent) => { if (M && shell.running) M._wasm_set_volume(effects, Math.round(percent * 2.55)); },
  nortShip: () => { M._wasm_nort_ship(); shell.el.canvas.focus(); },
  skipLevel: () => { M._wasm_skip_level(); shell.el.canvas.focus(); },
  god: god.get, setGod: god.set,
  rich: rich.get, setRich: rich.set,
  difficulties: difficulties.get, setDifficulties: difficulties.set,
  christmas,
  christmasRunning: () => christmasRunning,
  setChristmas: (value) => shell.prefs.set('christmas', value),
  binding: (action) => (M ? M._wasm_key_binding(action) : 0),
  bind: (action, code) => M._wasm_key_bind(action, code),
  resetKeys: () => M._wasm_keys_reset(),
  // the gamepads, for Controls, Gamepad controls (gamepad-rows.js): the settings of the game's Joystick screen
  pads: () => (M && shell.running ? Array.from({ length: M._wasm_joy_count() }, (_, j) => cstr(M._wasm_joy_name(j))) : []),
  padOption: (j, i) => M._wasm_joy_option(j, i), setPadOption: (j, i, value) => M._wasm_joy_set_option(j, i, value),
  padAssigned: (j, action) => cstr(M._wasm_joy_assigned(j, action)),
  padAssign: (j, action, type, num, negative) => M._wasm_joy_assign(j, action, type, num, negative ? 1 : 0),
  padReset: (j) => M._wasm_joy_reset(j),
  padMute: (on) => M?._wasm_joy_mute(on ? 1 : 0),
  // the saved games, from the list the game's Load Game shows: slots 1-11 one player, 12-22 two players; 11 and 22 are the game's own LAST LEVEL
  saves() {
    if (!M || !shell.running) return [];
    const out = [];
    for (let slot = 1; slot <= 22; slot++) {
      const [name, level, episode, cash, cash2, difficulty] = text(M._wasm_save_slot(slot)).split('\t').map((field) => field.trim());
      if (level === undefined) continue;                  // an empty slot
      out.push({ slot, two: slot > 11, auto: slot % 11 === 0, name, level, episode: Number(episode), cash: Number(cash), cash2: Number(cash2), difficulty });
    }
    return out;
  },
  savedFiles() {
    if (!M) return [];
    if (shell.running) M._wasm_save();                    // as they are now, also what the game would only write when it quits
    return ['opentyrian.cfg', 'tyrian.cfg', 'tyrian.sav'].filter((name) => exists(`${USER}/${name}`))
      .map((name) => ({ name, bytes: new Uint8Array(M.FS.readFile(`${USER}/${name}`)) }));
  },
  async importFiles(files) {
    if (!exists(USER)) M.FS.mkdir(USER);
    for (const { name, bytes } of files) M.FS.writeFile(`${USER}/${name}`, bytes);
    await new Promise((resolve, reject) => M.FS.syncfs(false, (e) => (e ? reject(e) : resolve())));       // kept before the page restarts the game
  },
  async forget() {
    if (!M) return;
    if (exists(USER)) for (const name of M.FS.readdir(USER)) if (name !== '.' && name !== '..') M.FS.unlink(`${USER}/${name}`);
    await sync(false);
  },
};
const shell = createShell(tyrianShell(game));
const { log, storageProblem } = shell;
// Tyrian takes the mouse and the keyboard at the same time, so there is no "Steer with" to choose: the shell's control for it goes (the panel lists what it finds)
document.getElementById('control')?.closest('label')?.remove();

const sync = (populate) => new Promise((resolve) => M.FS.syncfs(populate, (error) => { if (error) storageProblem(error); resolve(); }));

const loadScript = (src) => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src;
  s.onload = resolve;
  s.onerror = () => reject(new Error(`could not load ${src}`));
  document.head.appendChild(s);
});

const fetchBytes = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
};

let volumes;                                              // the Sound section's Music and Sound FX, which follow the game's own sliders

// The game is over: the page has the mouse back (the shell's stop() does not let go of a captured mouse), as Raptor's does
const releaseMouse = () => { if (document.pointerLockElement) document.exitPointerLock(); };

function ended(code) {
  volumes?.stop();
  shell.stop();
  releaseMouse();
  sound?.stop();
  shell.showEnd(code === 0 ? 'Game ended' : `Game ended (exit code ${code})`, '');
}

async function boot() {
  const names = JSON.parse(new TextDecoder().decode(await fetchBytes('data/index.json')));
  let done = 0;
  const files = await Promise.all(names.map(async (name) => {
    const bytes = await fetchBytes(`data/${encodeURIComponent(name)}`);       // (some names have # or ~ in them)
    status(`Loading Tyrian… ${++done} of ${names.length} files`);
    return [name, bytes];
  }));
  await loadScript(`tyrian/${build}/tyrian.js`);
  M = await window.createTyrian({
    print: (t) => log(t),
    printErr: (t) => log(t, true),
    locateFile: (p) => `tyrian/${build}/${p}`,
    onExit: ended,
    preRun: [(m) => { m.ENV.XDG_CONFIG_HOME = SAVES; }],
  });

  M.FS.mkdir('/data');
  for (const [name, bytes] of files) M.FS.writeFile(`/data/${name}`, bytes);

  // saved games and settings: the browser's IndexedDB, written whenever the game closes a file there
  M.FS.mkdir(SAVES);
  try {
    M.FS.mount(M.FS.filesystems.IDBFS, { autoPersist: true }, SAVES);
    await sync(true);
  } catch (e) { storageProblem(e); }

  // Detail Level: Pentium became the default.  A browser that kept the old one (High, byte 5 of tyrian.cfg) is given the new one, once.
  if (shell.prefs.get('pentium', '0') !== '1') {
    const cfg = `${USER}/tyrian.cfg`;
    if (exists(cfg)) {
      const bytes = M.FS.readFile(cfg);
      if (bytes.length === 28 && bytes[5] === 3) { bytes[5] = 4; M.FS.writeFile(cfg, bytes); }
    }
    shell.prefs.set('pentium', '1');
  }

  loader.hidden = true;
  shell.show();
  shell.attach(M);
  sound = new Sound(M, { volume: shell.sound.volume, muted: shell.sound.muted, log });
  await sound.start();
  shell.sound.attach(sound);
  shell.start();

  window.__tyrian = {   // debugging and automated tests
    get module() { return M; }, get running() { return shell.running; }, get audio() { return sound; }, build,
    get renderer() { return shell.video.renderer; },
  };

  // the choices of Game: Cheats and Easter eggs, and what a restart was asked to play
  let asked = 0;
  try { asked = Number(sessionStorage.getItem(PLAY)) || 0; sessionStorage.removeItem(PLAY); } catch { /* no storage */ }
  christmasRunning = christmas();
  M._wasm_set_god(god.get() ? 1 : 0);
  M._wasm_set_rich(rich.get() ? 1 : 0);
  M._wasm_set_all_difficulties(difficulties.get() ? 1 : 0);
  M._wasm_set_christmas(christmasRunning === 'on' ? 1 : 0);
  if (asked) M._wasm_request(asked);
  const args = ['--data=/data'];
  if (christmasRunning === 'on') args.push('--xmas');
  else if (christmasRunning === 'off' || asked) args.push('--no-xmas');       // (a restart into something does not stop at the question)

  Promise.resolve(M.callMain(args)).catch((e) => {
    if (e && e.name === 'ExitStatus') return;                 // Quit: onExit has said so
    log(String((e && e.stack) || e), true);
    shell.stop();
    releaseMouse();
    sound?.stop();
    shell.showEnd('The game stopped unexpectedly', String((e && e.message) || e));
  });

  // the game has read its settings by now: show its volumes, and keep up with its own menus
  volumes = bindVolumes(tyrianVolumes(game), document, { watch: 250 });
  volumes.start();
}

boot().catch((e) => {
  loader.hidden = false;
  status(`Tyrian could not start: ${(e && e.message) || e}`);
  console.error(e);
});
