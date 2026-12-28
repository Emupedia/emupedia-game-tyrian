// Everything the page runs is published in one folder, v-<hash of its files>/, so that a deploy cannot mix files of two builds (the CDN and the browser keep files for 10 minutes, and a
// page that is open asks for some of them late).  page-version.mjs has the rules and pack-web.mjs writes by them.  No browser: it drives the rules with made-up sites and reads docs/.
//
//   node wasm/tools/page-version-test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as pack from '../page-version.mjs';
import { loadEngine } from '../web/engine-files.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const docs = path.join(root, 'docs');
const scratch = path.join(root, 'wasm/build/page-version-test');
const tree = (folder) => new Map(pack.filesUnder(folder).map((name) => [name, fs.readFileSync(path.join(folder, name))]));
const site = (files) => ({ names: Object.keys(files), read: (name) => Buffer.from(files[name]) });
const [A, B, Z] = ['v-aaaaaaaaaaaa', 'v-bbbbbbbbbbbb', 'v-999999999999'];

test('the engine is asked for in the folder of the script that loads it, by its own names', async () => {
  const scripts = [];
  const locateFile = await loadEngine('jspi', { addScript: async (src) => { scripts.push(src); } });
  const folder = new URL('../web/', import.meta.url).href;
  assert.deepEqual(scripts, [`${folder}tyrian/jspi/tyrian.js`]);
  assert.equal(locateFile('tyrian.wasm'), `${folder}tyrian/jspi/tyrian.wasm`);
});

test('a script that does not load is an error for the page to show', async () => {
  await assert.rejects(loadEngine('jspi', { addScript: async () => { throw new Error('could not load tyrian.js'); } }), /could not load/);
});

test('the folder is named by the names and the contents of its files, in any order', () => {
  const files = (entries) => new Map(entries.map(([name, text]) => [name, Buffer.from(text)]));
  const one = pack.pageFolder(files([['host.js', 'a'], ['shell/shell.js', 'b']]));
  assert.match(one, pack.PAGE_FOLDER);
  assert.equal(pack.pageFolder(files([['shell/shell.js', 'b'], ['host.js', 'a']])), one);
  assert.notEqual(pack.pageFolder(files([['host.js', 'a '], ['shell/shell.js', 'b']])), one);
  assert.notEqual(pack.pageFolder(files([['host2.js', 'a'], ['shell/shell.js', 'b']])), one);
});

const PAGE = '<head>\n  <link rel="icon" href="favicon.ico">\n  <link rel="stylesheet" href="shell/style.css">\n  <link rel="stylesheet" href="tyrian.css">\n</head>\n<body>\n  <script type="module" src="host.js"></script>\n</body>\n';

test('index.html names the folder in the three addresses that moved into it, and nothing else changes', () => {
  assert.equal(pack.rewriteIndex(PAGE, A), PAGE.replace('shell/style.css', `${A}/shell/style.css`).replace('"tyrian.css', `"${A}/tyrian.css`).replace('"host.js', `"${A}/host.js`));
  assert.throws(() => pack.rewriteIndex(PAGE.replace('tyrian.css', 'other.css'), A), /tyrian\.css/);
  assert.throws(() => pack.rewriteIndex(PAGE + PAGE, A), /2 of/);
});

test('a publish keeps the folder of the publish before, and nothing older', () => {
  const published = site({ 'version.json': `{"page":"${A}","kept":"${Z}"}`, [`${A}/host.js`]: 'a', [`${Z}/host.js`]: 'z', 'index.html': 'i', 'data/tyrian.snd': 'd' });
  const got = pack.carriedOver(published, B);
  assert.equal(got.kept, A);
  assert.deepEqual([...got.files].map(([name, bytes]) => [name, String(bytes)]), [[`${A}/host.js`, 'a']]);
});

test('a publish that changes nothing in the page keeps what was kept', () => {
  const published = site({ 'version.json': `{"page":"${A}","kept":"${Z}"}`, [`${A}/host.js`]: 'a', [`${Z}/host.js`]: 'z' });
  const got = pack.carriedOver(published, A);
  assert.equal(got.kept, Z);
  assert.deepEqual([...got.files.keys()], [`${Z}/host.js`]);
});

test('the publish that brings the folder in keeps the files where the pages of before ask for them', () => {
  const published = site(Object.fromEntries(['.nojekyll', 'index.html', '404.html', 'favicon.ico', 'host.js', 'tyrian.css', 'shell/shell.js', 'shell/keys/a.svg', 'tyrian/version.json', 'tyrian/jspi/tyrian.wasm', 'data/index.json'].map((name) => [name, name])));
  const got = pack.carriedOver(published, A);
  assert.equal(got.kept, undefined);
  assert.deepEqual([...got.files.keys()].sort(), ['host.js', 'shell/keys/a.svg', 'shell/shell.js', 'tyrian.css', 'tyrian/jspi/tyrian.wasm', 'tyrian/version.json']);
});

test('where nothing is published, or version.json does not name a folder, nothing is kept', () => {
  for (const published of [site({}), site({ 'version.json': '{"page":"../.."}', '../../x': 'x' }), site({ 'version.json': 'not JSON' })]) {
    const got = pack.carriedOver(published, A);
    assert.equal(got.kept, undefined);
    assert.equal(got.files.size, 0);
  }
});

test('what is published is what the pushed branch has, not what a pack that is not pushed yet left in the folder', () => {
  fs.rmSync(scratch, { recursive: true, force: true });
  try {
    const remote = path.join(scratch, 'remote.git'), work = path.join(scratch, 'work'), folder = path.join(work, 'docs');
    const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=check', '-c', 'user.email=check@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: 'pipe' });
    const write = (text) => fs.writeFileSync(path.join(folder, 'version.json'), text);
    const commit = (text) => { write(text); git(work, 'add', 'docs'); git(work, 'commit', '-q', '-m', text); };
    const published = () => String(pack.publishedSite(folder).read('version.json'));
    fs.mkdirSync(remote, { recursive: true });
    git(remote, 'init', '-q', '--bare');
    git(scratch, 'clone', '-q', remote, work);
    fs.mkdirSync(folder);
    commit('pushed');
    write('packed');
    assert.equal(published(), 'pushed', 'no upstream yet: the last commit');
    git(work, 'push', '-q', '-u', 'origin', 'HEAD');
    commit('committed');
    write('packed again');
    assert.equal(published(), 'pushed', 'the upstream of the branch');
    assert.deepEqual(pack.publishedSite(folder).names, ['version.json']);
    const loose = path.join(scratch, 'loose');
    fs.mkdirSync(loose);
    fs.writeFileSync(path.join(loose, 'version.json'), 'on disk');
    assert.equal(String(pack.publishedSite(loose).read('version.json')), 'on disk', 'a folder git does not have');
    assert.deepEqual(pack.publishedSite(path.join(scratch, 'nothing')).names, []);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('docs/version.json names the folder of the page, which is named by what is in it, and so is the one that is kept', () => {
  const { page, kept, site: whole } = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));
  assert.match(page, pack.PAGE_FOLDER);
  const folders = [page, kept].filter(Boolean);
  for (const folder of folders) assert.equal(pack.pageFolder(tree(path.join(docs, folder))), folder, 'not of this pack: node wasm/pack-web.mjs');
  assert.deepEqual(fs.readdirSync(docs).filter((name) => pack.PAGE_FOLDER.test(name)).sort(), folders.sort());
  const all = tree(docs);
  all.delete('version.json');
  assert.equal(whole, pack.hashOf(all), 'not of this pack: node wasm/pack-web.mjs');
});

test('the folder of the page holds everything the page runs', () => {
  const { page } = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));
  for (const file of ['host.js', 'audio.js', 'audio-worklet.js', 'engine-files.js', 'shell-config.js', 'gamepad-rows.js', 'tyrian.css', 'shell/shell.js', 'shell/style.css', 'shell/depixel-worker.js', 'shell/depixel.js',
    'tyrian/jspi/tyrian.js', 'tyrian/jspi/tyrian.wasm', 'tyrian/asyncify/tyrian.js', 'tyrian/asyncify/tyrian.wasm']) assert.ok(fs.existsSync(path.join(docs, page, file)), file);
});

test('docs/index.html and 404.html load the page from that folder', () => {
  const { page } = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));
  for (const name of ['index.html', '404.html']) {
    const html = fs.readFileSync(path.join(docs, name), 'utf8');
    const addresses = [...html.matchAll(/(?:<script type="module" src|<link rel="stylesheet" href)="([^"]+)"/g)].map((found) => found[1]);
    assert.deepEqual(addresses.sort(), [`${page}/host.js`, `${page}/shell/style.css`, `${page}/tyrian.css`], name);
    assert.doesNotMatch(html, /importmap|\?v=/, name);
  }
});

test('the text files of the folder have LF line ends, so that a checkout with other line ends packs the same folder', () => {
  const { page } = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));
  for (const [name, bytes] of tree(path.join(docs, page))) if (/\.(js|css|html|svg|json)$/.test(name)) assert.ok(!bytes.includes('\r\n'), name);
});

test('git keeps every published file byte for byte, so that a checkout has the files that the folders are named by', () => {
  const names = pack.filesUnder(docs);
  const ids = (...how) => String(execFileSync('git', ['hash-object', ...how, '--stdin-paths'], { cwd: root, input: names.map((name) => `docs/${name}`).join('\n'), maxBuffer: 1 << 24 })).trim().split('\n');
  const asCommitted = ids(), asWritten = ids('--no-filters');
  assert.deepEqual(names.filter((name, i) => asCommitted[i] !== asWritten[i]), []);
});
