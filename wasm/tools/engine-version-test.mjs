// The engine's files are asked for under the version of the pack, so that a deploy cannot pair an old script with a new engine (a CDN and the browser keep files for 10 minutes; web/engine-files.js).
// No browser: it reads docs/ and drives the loader with a made-up page.   node wasm/tools/engine-version-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ENGINE_FILES, engineVersion, siteVersion } from '../engine-version.mjs';
import { loadEngine } from '../web/engine-files.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const docs = path.join(root, 'docs');

const page = (answer) => {
  const asked = [], scripts = [];
  return { asked, scripts, fetchFile: async (url, how) => { asked.push([url, how]); return answer(); }, addScript: async (src) => { scripts.push(src); } };
};

test('the version is asked for past every cache, and the script and every file of the engine are asked for under it', async () => {
  const made = page(() => ({ ok: true, json: async () => ({ engine: 'a1b2c3' }) }));
  const locateFile = await loadEngine('jspi', made);
  assert.deepEqual(made.asked, [['tyrian/version.json', { cache: 'no-store' }]]);
  assert.deepEqual(made.scripts, ['tyrian/jspi/tyrian.js?v=a1b2c3']);
  assert.equal(locateFile('tyrian.wasm'), 'tyrian/jspi/tyrian.wasm?v=a1b2c3');
});

test('where no version can be read, the files are asked for by their names and the game still starts', async () => {
  for (const answer of [() => ({ ok: false, json: async () => ({}) }), () => { throw new Error('offline'); }, () => ({ ok: true, json: async () => { throw new SyntaxError('not JSON'); } })]) {
    const made = page(answer);
    const locateFile = await loadEngine('asyncify', made);
    assert.deepEqual(made.scripts, ['tyrian/asyncify/tyrian.js']);
    assert.equal(locateFile('tyrian.wasm'), 'tyrian/asyncify/tyrian.wasm');
  }
});

test('a script that does not load is an error for the page to show', async () => {
  await assert.rejects(loadEngine('jspi', { fetchFile: async () => ({ ok: false }), addScript: async () => { throw new Error('could not load tyrian/jspi/tyrian.js'); } }), /could not load/);
});

test('the page does not name the engine script itself: it would be fetched before the version is known', () => {
  for (const file of ['wasm/web/index.html', 'docs/index.html', 'docs/404.html']) assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /<script[^>]+src=["']?tyrian\//, file);
});

test('docs/tyrian/version.json is that of the published files, and another engine has another', () => {
  const published = JSON.parse(fs.readFileSync(path.join(docs, 'tyrian/version.json'), 'utf8'));
  assert.match(published.engine, /^[0-9a-f]{12}$/);
  assert.match(published.site, /^[0-9a-f]{12}$/);
  assert.equal(published.engine, engineVersion(docs), 'not of this build: node wasm/pack-web.mjs');
  assert.equal(published.site, siteVersion(docs), 'not of this pack: node wasm/pack-web.mjs');
  const changed = (file) => { const bytes = fs.readFileSync(path.join(docs, file)); return file === ENGINE_FILES[0] ? Buffer.concat([bytes, Buffer.from(' ')]) : bytes; };
  assert.notEqual(engineVersion(docs, changed), published.engine);
});
