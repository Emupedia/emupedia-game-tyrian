// Tyrian in the browser: loads the module and the game data, keeps saved games and settings in the browser, and puts the Emupedia Shell (EmuShell) around it.

import { createShell } from './shell/shell.js';
import { tyrianShell } from './shell-config.js';
import { Sound } from './audio.js';

const SAVES = '/emupedia-tyrian';                    // also the name of the IndexedDB database: every Emupedia game on this site has its own
const query = new URLSearchParams(location.search);
// JSPI (Chrome 137 and later) where there is one, else Asyncify, which works everywhere.  ?build=jspi|asyncify forces one.
const build = ['jspi', 'asyncify'].includes(query.get('build')) ? query.get('build') : typeof WebAssembly.Suspending === 'function' ? 'jspi' : 'asyncify';

let M = null, sound = null;
const loader = document.getElementById('loader');
const status = (text) => { document.getElementById('loader-status').textContent = text; };

const game = {
  async forget() {
    if (!M) return;
    for (const dir of [`${SAVES}/opentyrian`]) {
      if (!M.FS.analyzePath(dir).exists) continue;
      for (const name of M.FS.readdir(dir)) if (name !== '.' && name !== '..') M.FS.unlink(`${dir}/${name}`);
    }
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

function ended(code) {
  shell.stop();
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

  Promise.resolve(M.callMain(['--data=/data'])).catch((e) => {
    if (e && e.name === 'ExitStatus') return;                 // Quit: onExit has said so
    log(String((e && e.stack) || e), true);
    shell.stop();
    shell.showEnd('The game stopped unexpectedly', String((e && e.message) || e));
  });
}

boot().catch((e) => {
  loader.hidden = false;
  status(`Tyrian could not start: ${(e && e.message) || e}`);
  console.error(e);
});
