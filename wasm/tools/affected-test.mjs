// Which checks a change calls for (tools/affected.mjs, run by tools/test.mjs): from the files that git says changed, the checks that cover them; a file that no rule knows calls for
// every check.  No browser.
//
//   node wasm/tools/affected-test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as affected from './affected.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const scratch = path.resolve(here, '../build/affected-test');
const run = (...changed) => affected.select(changed).run.slice().sort();
const names = () => affected.CHECKS.map((check) => check.name);
const browser = () => affected.CHECKS.filter((check) => check.browser).map((check) => check.name).sort();

test('every check in the folder is in the table, and every check of the table is in the folder', () => {
  assert.deepEqual(names().slice().sort(), fs.readdirSync(here).filter((file) => file.endsWith('-test.mjs')).map((file) => file.slice(0, -'-test.mjs'.length)).sort());
});

test('a script of the page calls for the checks that cover it, and no others', () => {
  assert.deepEqual(run('wasm/web/gamepad-rows.js'), ['eggs-rows', 'gamepad', 'page', 'page-version']);
  assert.deepEqual(run('wasm/web/audio-worklet.js'), ['page', 'page-version', 'quit', 'sound']);
});

test('a source of the game with one job calls for that job\'s checks and the page', () => {
  assert.deepEqual(run('src/joystick.c'), ['gamepad', 'page']);
  assert.deepEqual(run('src/destruct.c'), ['eggs', 'page']);
});

test('any other source of the game, the platform layer and the shell call for every browser check', () => {
  for (const file of ['src/video.c', 'src/tyrian2.c', 'wasm/platform/web_host.c']) assert.deepEqual(run(file), browser(), file);
  for (const name of browser()) assert.ok(run('wasm/shell').includes(name), name);
});

test('inside the shell, what the page or the engine takes calls for the browser checks, and its tools and documents for nothing', () => {
  for (const file of ['wasm/shell/web/bar.js', 'wasm/shell/native/scalers/scalers.c']) for (const name of browser()) assert.ok(run(file).includes(name), `${file}: ${name}`);
  assert.deepEqual(run('wasm/shell/tools/stage-check.mjs', 'wasm/shell/README.md'), []);
  assert.deepEqual(run('wasm/shell/tools/build-depixel.mjs'), ['page']);
});

test('a changed submodule is named by the files that changed inside it, and by itself when its old commit is not there', () => {
  fs.rmSync(scratch, { recursive: true, force: true });
  try {
    const work = path.join(scratch, 'work'), shell = path.join(work, 'wasm/shell');
    const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=check', '-c', 'user.email=check@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: 'pipe' });
    const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(work, name)), { recursive: true }); fs.writeFileSync(path.join(work, name), text); };
    const commit = (cwd) => { git(cwd, 'add', '-A'); git(cwd, 'commit', '-q', '-m', 'c'); };
    fs.mkdirSync(shell, { recursive: true });
    git(work, 'init', '-q');
    git(shell, 'init', '-q');
    write('wasm/shell/web/a.js', '1'); write('wasm/shell/tools/t.mjs', '1'); commit(shell);
    commit(work);
    assert.deepEqual(affected.changedFiles(work), []);
    write('wasm/shell/tools/t.mjs', '2'); commit(shell);
    assert.deepEqual(affected.changedFiles(work), ['wasm/shell/tools/t.mjs'], 'a commit in the submodule');
    write('wasm/shell/web/a.js', '2'); write('wasm/shell/web/new.js', 'n');
    assert.deepEqual(affected.changedFiles(work), ['wasm/shell/tools/t.mjs', 'wasm/shell/web/a.js', 'wasm/shell/web/new.js'], 'and its work tree');
    fs.rmSync(shell, { recursive: true, force: true });
    fs.mkdirSync(shell, { recursive: true });
    git(shell, 'init', '-q');
    write('wasm/shell/web/a.js', 'another history'); commit(shell);
    assert.deepEqual(affected.changedFiles(work), ['wasm/shell'], 'the commit that was pinned is not in it');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('a check calls for itself, and the packer for the checks of what it writes', () => {
  assert.deepEqual(run('wasm/tools/saves-test.mjs'), ['saves']);
  assert.deepEqual(run('wasm/page-version.mjs'), ['not-found', 'page', 'page-version']);
  assert.deepEqual(run('wasm/not-found.mjs'), ['not-found']);
});

test('the helpers of the checks call for what they are part of', () => {
  for (const name of [...browser(), 'harness']) assert.ok(run('wasm/tools/lib/boot.mjs').includes(name), name);
  assert.deepEqual(run('wasm/tools/lib/pool.mjs', 'wasm/link-cache.mjs'), ['harness']);
});

test('documents, workflows and the files of the native builds call for nothing', () => {
  assert.deepEqual(run('README.md', 'wasm/README.md', '.github/workflows/pages.yml', 'Makefile', 'visualc/opentyrian.vcxproj', 'wasm/tools/make-favicon.mjs'), []);
});

test('a file that no rule knows calls for every check, and is named', () => {
  const got = affected.select(['wasm/something-new.mjs', 'README.md']);
  assert.deepEqual(got.run.slice().sort(), names().slice().sort());
  assert.deepEqual(got.unknown, ['wasm/something-new.mjs']);
});

test('each check that is chosen says which files called for it', () => {
  assert.deepEqual(affected.select(['src/joystick.c', 'wasm/web/gamepad-rows.js']).why.get('gamepad'), ['src/joystick.c', 'wasm/web/gamepad-rows.js']);
});

test('a check that did not pass the last time runs again, whatever changed', () => {
  const got = affected.select(['README.md'], ['quit', 'a check that is gone']);
  assert.deepEqual(got.run, ['quit']);
  assert.deepEqual(got.why.get('quit'), ['failed the last time']);
  assert.deepEqual(affected.select(['src/joystick.c'], ['gamepad']).why.get('gamepad'), ['src/joystick.c', 'failed the last time']);
});

test('the changed files are those of the work tree, new ones too, and of the commits that are not pushed', () => {
  fs.rmSync(scratch, { recursive: true, force: true });
  try {
    const remote = path.join(scratch, 'remote.git'), work = path.join(scratch, 'work');
    const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=check', '-c', 'user.email=check@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: 'pipe' });
    const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(work, name)), { recursive: true }); fs.writeFileSync(path.join(work, name), text); };
    const commit = () => { git(work, 'add', '-A'); git(work, 'commit', '-q', '-m', 'c'); };
    fs.mkdirSync(remote, { recursive: true });
    git(remote, 'init', '-q', '--bare');
    git(scratch, 'clone', '-q', remote, work);
    write('pushed.txt', 'a'); write('edited.txt', 'a'); write('moved.txt', 'a long enough line for git to see a move\n'); write('gone.txt', 'b'); commit();
    git(work, 'push', '-q', '-u', 'origin', 'HEAD');
    assert.deepEqual(affected.changedFiles(work), []);
    write('not-pushed.txt', 'a'); commit();
    write('edited.txt', 'b');
    write('new folder/new file.txt', 'n');
    git(work, 'mv', 'moved.txt', 'renamed.txt');
    fs.rmSync(path.join(work, 'gone.txt'));
    assert.deepEqual(affected.changedFiles(work), ['edited.txt', 'gone.txt', 'moved.txt', 'new folder/new file.txt', 'not-pushed.txt', 'renamed.txt']);
    assert.deepEqual(affected.changedFiles(work, 'HEAD'), ['edited.txt', 'gone.txt', 'moved.txt', 'new folder/new file.txt', 'renamed.txt'], 'since a commit that is named');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a browser check of a docs/ that is older than the sources is noticed', () => {
  fs.rmSync(scratch, { recursive: true, force: true });
  try {
    const write = (name, text, when) => {
      const file = path.join(scratch, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
      if (when) fs.utimesSync(file, when, when);
    };
    const old = new Date('2026-01-01'), now = new Date('2026-06-01');
    write('docs/version.json', '{"page":"v-aaaaaaaaaaaa"}');
    write('wasm/web/host.js', 'new\r\n');
    write('docs/v-aaaaaaaaaaaa/host.js', 'new\n');
    write('wasm/build/web/tyrian.wasm', 'engine', now);
    write('docs/v-aaaaaaaaaaaa/tyrian/asyncify/tyrian.wasm', 'engine');
    write('src/a.c', 'c', old);
    assert.deepEqual(affected.stale(scratch, ['wasm/web/host.js', 'src/a.c']), [], 'docs/ is of these sources');
    write('wasm/web/host.js', 'newer');
    assert.match(affected.stale(scratch, ['wasm/web/host.js'])[0], /host\.js.*pack-web/);
    write('src/a.c', 'c', new Date('2026-07-01'));
    assert.match(affected.stale(scratch, ['src/a.c'])[0], /src\/a\.c.*build\.mjs/);
    write('src/a.c', 'c', old);
    write('wasm/build/web/tyrian.wasm', 'another engine', now);
    assert.match(affected.stale(scratch, ['src/a.c'])[0], /pack-web/);
    write('wasm/shell/web/bar.js', 'newer');
    write('docs/v-aaaaaaaaaaaa/shell/bar.js', 'older');
    assert.match(affected.stale(scratch, ['wasm/shell/web/bar.js'])[0], /shell\/web\/bar\.js.*pack-web/);
    assert.match(affected.stale(scratch, ['wasm/shell'])[0], /shell\/web\/bar\.js.*pack-web/, 'the submodule named as a whole');
    write('docs/v-aaaaaaaaaaaa/shell/bar.js', 'newer');
    assert.deepEqual(affected.stale(scratch, ['wasm/shell/web/bar.js', 'wasm/shell/tools/t.mjs']), []);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
