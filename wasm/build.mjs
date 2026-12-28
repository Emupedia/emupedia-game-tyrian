#!/usr/bin/env node
// Builds OpenTyrian with Emscripten.  Needs the Emscripten SDK (EMSDK, default C:\emsdk) with its SDL2 port, and for the web target the wasm/shell submodule.
//
//   node wasm/build.mjs [--target=node|web] [--yield=asyncify|jspi] [--force] [-j8]
//
// Output: wasm/build/<tag>/tyrian.js and tyrian.wasm, <tag> being node, web or web-jspi.  --target=node (default) is the headless test harness (wasm/run.mjs);
// --target=web is what the page loads.  The game waits inside its own loops, so the program has to be able to pause and go on: Asyncify works everywhere, JSPI
// (Chrome 137 and later) is smaller and faster.

import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emcc, env } from './emsdk.mjs';
import { isLinked, rememberLink } from './link-cache.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? dflt;
const target = opt('target', 'node');
const yieldMode = opt('yield', 'asyncify');
if (!['node', 'web'].includes(target) || !['asyncify', 'jspi'].includes(yieldMode)) {
  console.error('--target must be node|web and --yield must be asyncify|jspi');
  process.exit(2);
}
const web = target === 'web';
const tag = web ? (yieldMode === 'jspi' ? 'web-jspi' : 'web') : 'node';
const jobs = Number(args.find((a) => /^-j\d+$/.test(a))?.slice(2) ?? Math.min(8, os.cpus().length));
const out = path.join(root, 'wasm/build', tag), obj = path.join(out, 'obj');
fs.mkdirSync(obj, { recursive: true });

const scalers = 'wasm/shell/native/scalers';
if (web && !fs.existsSync(path.join(root, scalers, 'scalers.c'))) {
  console.error('wasm/shell is empty: git submodule update --init');
  process.exit(2);
}
const sources = [
  ...fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.c')).map((f) => `src/${f}`),
  'wasm/platform/web_host.c',
  ...(web ? [`${scalers}/scalers.c`, `${scalers}/depixel.c`] : []),            // the shell's CPU scalers (its 2D renderer)
];

let version = 'web';
try { version = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim(); } catch { /* not a checkout */ }

const cflags = ['-O2', '-std=gnu99', '-sUSE_SDL=2', '-DNDEBUG', '-DTARGET_UNIX', '-DTYRIAN_DIR="/data"', `-DOPENTYRIAN_VERSION="${version}"`,
  '-Isrc', '-Iwasm/platform', ...(web ? [`-I${scalers}`] : [])];

const link = ['-O2', '-sUSE_SDL=2', '-sMODULARIZE=1', '-sEXPORT_NAME=createTyrian', '-sINVOKE_RUN=0', '-sFORCE_FILESYSTEM=1', '-sALLOW_MEMORY_GROWTH=1',
  '-sINITIAL_MEMORY=67108864', '-sSTACK_SIZE=1048576', '-sEXPORTED_RUNTIME_METHODS=HEAPU8,FS,callMain,ENV,stackSave,stackRestore',
  ...(yieldMode === 'jspi' ? ['-sJSPI'] : ['-sASYNCIFY=1', '-sASYNCIFY_STACK_SIZE=65536']),
  '-sEXIT_RUNTIME=1',                                          // Quit in the game's menu ends the program: the page says so
  ...(web ? ['-sENVIRONMENT=web', '-lidbfs.js'] : ['-sENVIRONMENT=node'])];

const run = (list) => new Promise((resolve) => {
  const p = spawn(emcc, list, { cwd: root, env });
  let text = '';
  p.stdout.on('data', (d) => (text += d));
  p.stderr.on('data', (d) => (text += d));
  p.on('close', (code) => resolve({ code, text }));
});

// an object is reused while it is newer than its source and every header, and was made with the same flags
const signature = JSON.stringify(cflags);
const sigFile = path.join(out, 'flags.json');
const same = !args.includes('--force') && fs.existsSync(sigFile) && fs.readFileSync(sigFile, 'utf8') === signature;
const headers = [path.join(root, 'src'), path.join(root, 'wasm/platform'), ...(web ? [path.join(root, scalers)] : [])]
  .flatMap((d) => fs.readdirSync(d).filter((f) => /\.(h|inc)$/.test(f)).map((f) => fs.statSync(path.join(d, f)).mtimeMs));
const newestHeader = Math.max(0, ...headers);

const objects = [];
let built = 0, failed = 0;
const queue = [...sources];
await Promise.all(Array.from({ length: jobs }, async () => {
  while (queue.length) {
    const src = queue.shift();
    const o = path.join(obj, `${path.basename(src, '.c')}.o`);
    objects.push(o);
    if (same && fs.existsSync(o) && fs.statSync(o).mtimeMs > Math.max(newestHeader, fs.statSync(path.join(root, src)).mtimeMs)) continue;
    const r = await run(['-c', ...cflags, src, '-o', o]);
    if (r.code) { failed++; console.error(`\nFAILED ${src}\n${r.text.split('\n').slice(0, 30).join('\n')}`); }
    else { built++; if (r.text.trim()) console.log(`== ${src}\n${r.text.trim().split('\n').slice(0, 8).join('\n')}`); }
  }
}));
console.log(`compile: ${built} built, ${sources.length - built - failed} up to date, ${failed} failed`);
if (failed) process.exit(1);
fs.writeFileSync(sigFile, signature);

// the link takes minutes: left out when the objects and the flags are those of the program that is there (--force links again)
const record = path.join(out, 'link.json'), how = JSON.stringify([...objects.sort(), ...link]);
const size = () => `wasm ${Math.round(fs.statSync(path.join(out, 'tyrian.wasm')).size / 1024)} KiB`;
if (!args.includes('--force') && isLinked(record, how, objects, ['tyrian.js', 'tyrian.wasm'].map((f) => path.join(out, f)))) {
  console.log(`wasm/build/${tag}/tyrian.js is linked already (${size()})`);
} else {
  fs.rmSync(record, { force: true });       // (a link that fails can leave a half-written program, newer than the objects)
  const r = await run([...objects.sort(), ...link, '-o', path.join(out, 'tyrian.js')]);
  if (r.code) { console.error(r.text); process.exit(1); }
  if (r.text.trim()) console.log(r.text.trim().split('\n').slice(0, 20).join('\n'));
  rememberLink(record, how);
  console.log(`linked wasm/build/${tag}/tyrian.js (${size()})`);
}
