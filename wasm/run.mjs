#!/usr/bin/env node
// Runs the headless (Node) build with the game data, presses keys on a script, saves the picture as PNG files and renders the sound.
//
//   node wasm/run.mjs [--shots=<folder>] [--script=<ms>:<key>,...]
//
// Keys: names of the table below, each pressed for 100 ms.  Without --script it waits for the title menu, goes down twice and presses Enter.  It fails if the game
// stops, presents fewer than 100 pictures, shows a blank one, or makes no sound.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const opt = (name, dflt) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? dflt;
const shots = path.resolve(opt('shots', path.join(here, 'build/node/shots')));
fs.mkdirSync(shots, { recursive: true });

const KEYS = { esc: 0x01, enter: 0x1c, space: 0x39, up: 0x48, down: 0x50, left: 0x4b, right: 0x4d, a: 0x1e, c: 0x2e, e: 0x12, y: 0x15, n: 0x31, ctrl: 0x1d };

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const o = Buffer.alloc(12 + data.length); o.writeUInt32BE(data.length, 0); o.write(type, 4, 'latin1'); data.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + data.length)), 8 + data.length); return o; };
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const createTyrian = createRequire(import.meta.url)(path.join(here, 'build/node/tyrian.js'));
const data = path.join(here, 'web/data');
let aborted = null;
const M = await createTyrian({
  print: (t) => console.log(`  [game] ${t}`),
  printErr: (t) => console.log(`  [game] ${t}`),
  onAbort: (why) => { aborted = String(why); },
  preRun: [(m) => {
    m.FS.mkdir('/data');
    for (const f of fs.readdirSync(data)) m.FS.writeFile(`/data/${f}`, fs.readFileSync(path.join(data, f)));
    m.FS.mkdir('/cfg');
    m.ENV.XDG_CONFIG_HOME = '/cfg';
  }],
});

M._wasm_audio_set_rate(44100);
let peak = 0, since = 0, rendered = 0;                  // the loudest sample: of the whole run, and since the last picture
const mixer = setInterval(() => {                       // the audio device of the test: about what a real one would ask for
  const ptr = M._wasm_audio_render(1024);
  const samples = new Float32Array(M.HEAPU8.buffer, ptr, 2048);
  for (const s of samples) since = Math.max(since, Math.abs(s));
  peak = Math.max(peak, since);
  rendered += 1024;
}, 23);

// no joystick; and no Christmas question, unless --christmas (in December the game asks it first: start the script with esc)
M.callMain(['--data=/data', '-j', ...(process.argv.includes('--christmas') ? [] : ['-x'])]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const picture = (name) => {
  const f = M._wasm_get_fb(), p = M._wasm_get_pal(), fb = M.HEAPU8.subarray(f, f + 64000), pal = M.HEAPU8.subarray(p, p + 768);
  const rgba = Buffer.alloc(640 * 400 * 4);
  const colours = new Set();
  for (let y = 0; y < 400; y++) for (let x = 0; x < 640; x++) {
    const i = fb[(y >> 1) * 320 + (x >> 1)] * 3, o = (y * 640 + x) * 4;
    rgba[o] = pal[i] * 4; rgba[o + 1] = pal[i + 1] * 4; rgba[o + 2] = pal[i + 2] * 4; rgba[o + 3] = 255;
    colours.add((rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2]);
  }
  fs.writeFileSync(path.join(shots, `${name}.png`), png(640, 400, rgba));
  console.log(`${name}: frame ${M._wasm_frames()}, ${colours.size} colours, sound up to ${since.toFixed(3)} since the last`);
  since = 0;
  return { colours: colours.size, bytes: Buffer.from(fb) };
};
const press = async (name) => { M._wasm_key_event(KEYS[name], 1); await sleep(100); M._wasm_key_event(KEYS[name], 0); };

const script = opt('script', '9000:down,600:down,600:enter');
await sleep(Number(script.split(':')[0]));
const first = picture('00-start');
let i = 1;
for (const [n, step] of script.split(',').entries()) {
  const [ms, key] = step.split(':');
  if (n > 0) await sleep(Number(ms));
  await press(key);
  await sleep(500);
  picture(`${String(i++).padStart(2, '0')}-${key}`);
}
await sleep(1500);
const last = picture(`${String(i).padStart(2, '0')}-end`);
clearInterval(mixer);

const problems = [];
if (aborted) problems.push(`the game aborted: ${aborted}`);
if (M._wasm_frames() < 100) problems.push(`only ${M._wasm_frames()} pictures presented`);
if (first.colours < 8) problems.push(`the picture at the start is nearly blank (${first.colours} colours)`);
if (first.bytes.equals(last.bytes)) problems.push('the keys changed nothing on the screen');
if (peak < 0.05) problems.push(`no sound (peak ${peak.toFixed(3)} over ${(rendered / 44100).toFixed(1)} s)`);
console.log(`sound: peak ${peak.toFixed(3)} over ${(rendered / 44100).toFixed(1)} s; pictures in ${shots}`);
console.log(problems.length ? `FAIL: ${problems.join('; ')}` : 'OK');
process.exit(problems.length ? 1 : 0);
