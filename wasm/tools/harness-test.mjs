// What makes the checks quick: how many run at once (tools/lib/pool.mjs), the way past the publisher's logos (tools/lib/boot.mjs) and a build that does not link what it has
// linked already (link-cache.mjs).  No browser.
//
//   node wasm/tools/harness-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { inPool } from './lib/pool.mjs';
import { toTitle } from './lib/boot.mjs';
import { launchArgs, settle } from './lib/check.mjs';
import { isLinked, rememberLink } from '../link-cache.mjs';

const scratch = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../build/harness-test');

test('every item runs, no more than so many at once, and the results are in the order of the items', async () => {
  for (const [jobs, together] of [[3, 3], [1, 1], [9, 5]]) {
    let running = 0, most = 0;
    const started = [];
    const got = await inPool([30, 10, 20, 5, 1], jobs, async (ms) => { started.push(ms); most = Math.max(most, ++running); await sleep(ms); running--; return `r${ms}`; });
    assert.deepEqual(got, ['r30', 'r10', 'r20', 'r5', 'r1']);
    assert.equal(most, together, `${jobs} jobs`);
    assert.deepEqual(started, [30, 10, 20, 5, 1]);
  }
});

// a page with a made-up game, which is one state further after every wait
const fakePage = (states) => {
  let now = 0;
  const did = [];
  const state = () => states[Math.min(now, states.length - 1)];
  return {
    did,
    evaluate: async (fn) => {
      const { running, frames, title } = state();
      globalThis.window = running === undefined ? {} : { __tyrian: { running, module: { _wasm_frames: () => frames, _wasm_at_title: () => title } } };
      try { return fn(); } finally { delete globalThis.window; }
    },
    keyboard: { press: async (key) => { did.push(`${key} in ${state().name}`); } },
    waitForTimeout: async (ms) => { did.push(ms); now++; },
  };
};

test('a key is pressed while the logos play, not before the game draws and not at the title screen, which is then given a moment', async () => {
  const page = fakePage([{ name: 'loading' }, { name: 'starting', running: true, frames: 0, title: 0 }, { name: 'the first logo', running: true, frames: 5, title: 0 },
    { name: 'the second logo', running: true, frames: 40, title: 0 }, { name: 'the title', running: true, frames: 90, title: 1 }]);
  await toTitle(page, { settle: 1234 });
  assert.deepEqual(page.did, [150, 150, 'KeyQ in the first logo', 150, 'KeyQ in the second logo', 150, 1234]);
});

test('a game that never comes to its title screen is an error', async () => {
  await assert.rejects(toTitle(fakePage([{ name: 'a logo', running: true, frames: 5, title: 0 }]), { timeout: 0 }), /title screen/);
});

test('a check\'s browser is muted, marked for a desktop of its own, not slowed for being unseen, and draws as a player\'s does', () => {
  const args = launchArgs('1000,720', ['--more']);
  for (const flag of ['--mute-audio', '--raptor-other-desktop', '--window-size=1000,720', '--disable-renderer-backgrounding', '--more']) assert.ok(args.includes(flag), flag);
  assert.ok(!args.some((flag) => flag.startsWith('--use-angle')), 'Chrome\'s OpenGL made the checks slower than Direct3D');
});

// a page with a made-up game whose picture (some colours, lit) is what `draw(ms since the start)` leaves of it
const picturePage = (draw) => {
  const HEAPU8 = new Uint8Array(65536), from = Date.now();
  HEAPU8.fill(7, 0, 32000);
  HEAPU8.fill(20, 64000, 64768);
  return {
    evaluate: async (fn, arg) => {
      globalThis.window = { __tyrian: { module: { HEAPU8, _wasm_get_fb: () => { draw(HEAPU8, Date.now() - from); return 0; }, _wasm_get_pal: () => 64000 } } };
      try { return await fn(arg); } finally { delete globalThis.window; }
    },
  };
};
const timed = async (promise) => { const from = Date.now(); await promise; return Date.now() - from; };

test('a wait ends when the picture and its palette have stood still, and at the latest when the time it is given is up', async () => {
  // a fade: the palette changes for 200 ms, then nothing does
  let ms = await timed(settle(picturePage((heap, at) => { if (at < 200) heap[64000] = at & 63; }), 3000, { quiet: 150 }));
  assert.ok(ms >= 300 && ms < 1500, `after the fade and the quiet time: ${ms} ms`);   // (the fade's last change is seen up to one look, 30 ms, before its end)
  // a level: the picture never stops
  ms = await timed(settle(picturePage((heap, at) => { heap[at % 64000]++; }), 500, { quiet: 150 }));
  assert.ok(ms >= 500 && ms < 1200, `all the time it was given: ${ms} ms`);
  // nothing moves at all: the key that was sent is given its least time to be taken
  ms = await timed(settle(picturePage(() => {}), 3000, { quiet: 60, least: 250 }));
  assert.ok(ms >= 250 && ms < 1000, `the least: ${ms} ms`);
});

test('a picture that is black, or all of one colour, is not one that waits for a key: the game is between two screens', async () => {
  // faded out for 300 ms, then lit again
  let ms = await timed(settle(picturePage((heap, at) => { heap.fill(at < 300 ? 0 : 20, 64000, 64768); }), 3000, { quiet: 60 }));
  assert.ok(ms >= 340 && ms < 1500, `after the black: ${ms} ms`);
  // cleared to one colour for 300 ms, then drawn
  ms = await timed(settle(picturePage((heap, at) => { heap.fill(at < 300 ? 3 : 7, 0, 32000); heap.fill(3, 32000, 64000); }), 3000, { quiet: 60 }));
  assert.ok(ms >= 340 && ms < 1500, `after the cleared screen: ${ms} ms`);
});

test('a link is left out only when what it made is there, made with these flags and not older than what went into it', () => {
  fs.rmSync(scratch, { recursive: true, force: true });
  try {
    fs.mkdirSync(scratch, { recursive: true });
    const file = (name, when) => { const to = path.join(scratch, name); fs.writeFileSync(to, name); fs.utimesSync(to, new Date(when), new Date(when)); return to; };
    const object = file('a.o', '2026-01-01'), record = path.join(scratch, 'link.json');
    const made = () => [file('game.js', '2026-02-01'), file('game.wasm', '2026-02-01')];
    const outputs = [path.join(scratch, 'game.js'), path.join(scratch, 'game.wasm')];
    assert.equal(isLinked(record, 'flags', [object], outputs), false, 'nothing made yet');
    made();
    assert.equal(isLinked(record, 'flags', [object], outputs), false, 'made by a link that left no record');
    rememberLink(record, 'flags');
    assert.equal(isLinked(record, 'flags', [object], outputs), true);
    assert.equal(isLinked(record, 'other flags', [object], outputs), false);
    file('a.o', '2026-03-01');
    assert.equal(isLinked(record, 'flags', [object], outputs), false, 'an object is newer');
    file('a.o', '2026-01-01');
    fs.rmSync(outputs[1]);
    assert.equal(isLinked(record, 'flags', [object], outputs), false, 'an output is gone');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
