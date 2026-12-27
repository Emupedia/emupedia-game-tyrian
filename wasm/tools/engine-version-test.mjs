// The engine's files and the page's scripts and style sheets are asked for under the version of the pack, so that a deploy cannot mix files of two builds (a CDN and the browser keep files for
// 10 minutes; web/engine-files.js, page-version.mjs).  No browser: it reads docs/ and drives the loader with a made-up page.   node wasm/tools/engine-version-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ENGINE_FILES, engineVersion, siteVersion } from '../engine-version.mjs';
import { pageFiles, pageVersion, versionedPage } from '../page-version.mjs';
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
  for (const file of ENGINE_FILES.filter((f) => f.endsWith('.js'))) assert.ok(!fs.readFileSync(path.join(docs, file)).includes('\r\n'), `${file} has CR LF line ends, which git does not keep: its hash would differ in another checkout`);
  assert.equal(published.engine, engineVersion(docs), 'not of this build: node wasm/pack-web.mjs');
  assert.equal(published.site, siteVersion(docs), 'not of this pack: node wasm/pack-web.mjs');
  const changed = (file) => { const bytes = fs.readFileSync(path.join(docs, file)); return file === ENGINE_FILES[0] ? Buffer.concat([bytes, Buffer.from(' ')]) : bytes; };
  assert.notEqual(engineVersion(docs, changed), published.engine);
});

const PAGE = '<!doctype html>\n<head>\n  <meta charset="utf-8">\n  <link rel="icon" href="favicon.ico">\n  <link rel="stylesheet" href="a.css">\n</head>\n<body>\n  <script type="module" src="host.js"></script>\n</body>\n';

test('the page gets an import map for its scripts, and the version on its entry script and style sheets, and nothing else changes', () => {
  const page = versionedPage(PAGE, 'abc', ['host.js', 'shell/shell.js']);
  assert.ok(page.includes('<meta charset="utf-8">\n  <script type="importmap">{"imports":{"./host.js":"./host.js?v=abc","./shell/shell.js":"./shell/shell.js?v=abc"}}</script>\n'));
  assert.ok(page.includes('href="a.css?v=abc"') && page.includes('src="host.js?v=abc"') && page.includes('href="favicon.ico"'));
  assert.throws(() => versionedPage('<head>\n<meta charset="utf-8">\n</head>', 'abc', []), /no module script or no style sheet/);
  assert.throws(() => versionedPage('<head></head>', 'abc', []), /no <meta charset/);
});

test('docs/index.html and 404.html ask for every script and style sheet of the site under one version of them', () => {
  const version = pageVersion(docs), scripts = pageFiles(docs).filter((file) => file.endsWith('.js'));
  assert.ok(scripts.includes('host.js') && scripts.includes('audio.js') && scripts.includes('shell/shell.js') && !scripts.some((file) => file.startsWith('tyrian/')));
  for (const name of ['index.html', '404.html']) {
    const html = fs.readFileSync(path.join(docs, name), 'utf8');
    const map = JSON.parse(/<script type="importmap">(.*?)<\/script>/.exec(html)[1]).imports;
    assert.deepEqual(Object.keys(map).sort(), scripts.map((file) => `./${file}`).sort(), name);
    for (const [from, to] of Object.entries(map)) assert.equal(to, `${from}?v=${version}`, name);
    for (const [, address] of html.matchAll(/(?:<script type="module" src|<link rel="stylesheet" href)="([^"]+)"/g)) assert.ok(address.endsWith(`?v=${version}`), `${name}: ${address}`);
    assert.ok(html.indexOf('<script type="importmap">') < html.indexOf('type="module"'), name);
  }
  const notFound = fs.readFileSync(path.join(docs, '404.html'), 'utf8');
  assert.ok(notFound.indexOf('document.write(') < notFound.indexOf('<script type="importmap">'), 'the <base> of 404.html is there before the import map is read');
  const changed = (file) => { const bytes = fs.readFileSync(path.join(docs, file)); return file === 'host.js' ? Buffer.concat([bytes, Buffer.from(' ')]) : bytes; };
  assert.notEqual(pageVersion(docs, changed), version);
});
