// Which checks a change calls for, for tools/test.mjs.  A new check goes into CHECKS (tools/affected-test.mjs says so), and a new kind of source into RULES: a file that no rule
// knows calls for every check.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { filesUnder, rewriteIndex } from '../page-version.mjs';

/** The checks, in the order they run: those without a browser first, then the browser's from the shortest to the longest. */
export const CHECKS = [
  ...['affected', 'harness', 'not-found', 'eggs-rows', 'page-version'].map((name) => ({ name, browser: false })),
  ...['sound', 'quit', 'page', 'saves', 'gamepad', 'bar', 'menus', 'eggs'].map((name) => ({ name, browser: true })),
];
const ALL = CHECKS.map((check) => check.name);
const BROWSER = CHECKS.filter((check) => check.browser).map((check) => check.name);

/** [patterns, checks]: the first rule with a pattern that fits a file says what it calls for.  ** is any folders, * any name. */
const RULES = [
  [['**/*.md', '.github/**', 'Makefile', 'Doxyfile', 'make_macos.sh', 'visualc/**', 'linux/**', '**/.gitignore', '**/.gitattributes', 'wasm/assets/**', 'wasm/tools/make-favicon.mjs', 'wasm/run.mjs'], []],
  // sources of the game with one job; any other source calls for every browser check
  [['src/joystick.c'], ['gamepad', 'page']],
  [['src/destruct.c'], ['eggs', 'page']],
  [['src/loudness.c', 'src/lds_play.c', 'src/opl.c'], ['sound', 'quit', 'page']],
  [['src/**', 'wasm/platform/**', 'wasm/build.mjs', 'wasm/emsdk.mjs', 'wasm/shell/native/**'], BROWSER],
  // the shell: its tools are not in the page, but for those that make the depixelizer's module; the rest of it (web/, or the submodule named as a whole) is
  [['wasm/shell/tools/build-depixel.mjs', 'wasm/shell/tools/emsdk.mjs'], ['page']],
  [['wasm/shell/tools/**'], []],
  [['wasm/shell', 'wasm/shell/**'], [...BROWSER, 'eggs-rows', 'page-version']],
  [['wasm/web/host.js'], [...BROWSER, 'page-version']],
  [['wasm/web/shell-config.js'], ['sound', 'saves', 'gamepad', 'bar', 'page', 'menus', 'eggs', 'eggs-rows', 'page-version']],
  [['wasm/web/gamepad-rows.js'], ['gamepad', 'page', 'eggs-rows', 'page-version']],
  [['wasm/web/audio.js', 'wasm/web/audio-worklet.js'], ['sound', 'quit', 'page', 'page-version']],
  [['wasm/web/index.html'], ['bar', 'page', 'not-found', 'page-version']],
  [['wasm/web/data/**'], ['page', 'page-version']],
  [['wasm/web/**'], ['bar', 'page', 'page-version']],
  [['wasm/pack-web.mjs', 'wasm/page-version.mjs'], ['page', 'page-version', 'not-found']],
  [['wasm/not-found.mjs'], ['not-found']],
  [['wasm/tools/affected.mjs'], ['affected']],
  [['wasm/tools/test.mjs'], ['affected', 'harness']],  [['wasm/tools/lib/boot.mjs', 'wasm/tools/lib/check.mjs'], [...BROWSER, 'harness']],
  [['wasm/tools/lib/pool.mjs', 'wasm/link-cache.mjs'], ['harness']],
  [['wasm/tools/*-test.mjs'], (file) => ALL.filter((name) => file === `wasm/tools/${name}-test.mjs`)],
  [['docs/**'], ['page', 'page-version', 'not-found']],
];

const fits = (pattern, file) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/|\*\*|\*/g, (stars) => (stars === '**/' ? '(?:.*/)?' : stars === '**' ? '.*' : '[^/]*'))}$`).test(file);

/**
 * The checks for changed files (paths from the root of the repository, with /) and for those that did not pass the last time: {run: names in running order, why: name -> files,
 * unknown: files that no rule knows}.
 */
export function select(changed, failed = []) {
  const why = new Map(), unknown = [];
  for (const file of changed) {
    const rule = RULES.find(([patterns]) => patterns.some((pattern) => fits(pattern, file)));
    if (!rule) unknown.push(file);
    const checks = !rule ? ALL : typeof rule[1] === 'function' ? rule[1](file) : rule[1];
    for (const name of checks) why.set(name, [...(why.get(name) ?? []), file]);
  }
  for (const name of failed) why.set(name, [...(why.get(name) ?? []), 'failed the last time']);
  return { run: ALL.filter((name) => why.has(name)), why, unknown };
}

/**
 * The files that changed: the work tree, staged or not, new files included, and the commits that are not pushed (from where the branch left its upstream; HEAD where it has none).
 * With `from`, against that commit instead.  A submodule is named by the files that differ inside it from the commit that was pinned, or by itself where that commit is not in it.
 */
export function changedFiles(root, from) {
  const git = (cwd, ...args) => String(execFileSync('git', args, { cwd, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }));
  const list = (text) => text.split('\0').filter(Boolean);
  const differing = (cwd, commit) => [...list(git(cwd, 'diff', '--name-only', '--no-renames', '-z', commit)), ...list(git(cwd, 'ls-files', '--others', '--exclude-standard', '-z'))];
  let base = from;
  if (!base) try { base = git(root, 'merge-base', 'HEAD', '@{upstream}').trim(); } catch { base = 'HEAD'; }
  const files = new Set(differing(root, base));
  for (const entry of list(git(root, 'ls-tree', '-r', '-z', base))) {
    const [, pinned, name] = /^160000 commit ([0-9a-f]+)\t(.+)$/s.exec(entry) ?? [];
    if (!name || !fs.existsSync(path.join(root, name, '.git'))) continue;
    try {
      const inside = differing(path.join(root, name), pinned);
      files.delete(name);
      for (const file of inside) files.add(`${name}/${file}`);
    } catch { /* the pinned commit is not there: the submodule stays named as a whole */ }
  }
  return [...files].sort();
}

/** Why the browser checks, which play docs/, would not see the changed sources: a sentence each, with the command that brings docs/ up to them.  None when it is of them. */
export function stale(root, changed) {
  const docs = path.join(root, 'docs');
  const read = (file) => { try { return fs.readFileSync(file); } catch { return null; } };
  const version = read(path.join(docs, 'version.json'));
  if (!version) return ['docs/ has no version.json: node wasm/pack-web.mjs'];
  const { page } = JSON.parse(version);
  const lf = (bytes) => bytes.toString('latin1').replace(/\r+\n/g, '\n');
  const packed = (source, published) => !!published && lf(source) === lf(published);
  const found = [];
  const pack = (file) => found.push(`${file} is not what docs/ has: node wasm/pack-web.mjs`);

  // whether docs/ has a source of the page as it is now (true for a file that is none, or that is gone)
  const current = (file) => {
    const web = /^wasm\/web\/(.+)$/.exec(file)?.[1], shell = /^wasm\/shell\/web\/(.+)$/.exec(file)?.[1];
    const source = (web || shell) && read(path.join(root, file));
    if (!source) return true;
    if (shell) return packed(source, read(path.join(docs, page, 'shell', shell)));
    if (web === 'index.html') return packed(Buffer.from(rewriteIndex(lf(source), page)), read(path.join(docs, web)));
    return packed(source, read(path.join(docs, /^(data\/|favicon\.ico$|tyrian-icon\.png$)/.test(web) ? '' : page, web)));
  };
  for (const file of changed) if (!current(file)) pack(file);
  if (changed.includes('wasm/shell')) {
    const behind = filesUnder(path.join(root, 'wasm/shell/web')).map((name) => `wasm/shell/web/${name}`).find((file) => !current(file));
    if (behind) pack(behind);
  }

  const engine = changed.filter((file) => /^(src\/|wasm\/platform\/|wasm\/shell\/native\/|wasm\/build\.mjs$|wasm\/shell$)/.test(file));
  if (!engine.length) return found;
  for (const [folder, variant] of [['web', 'asyncify'], ['web-jspi', 'jspi']]) {
    const built = path.join(root, 'wasm/build', folder, 'tyrian.wasm');
    if (!fs.existsSync(built)) continue;
    const at = fs.statSync(built).mtimeMs;
    const newer = engine.find((file) => file !== 'wasm/shell' && fs.existsSync(path.join(root, file)) && fs.statSync(path.join(root, file)).mtimeMs > at);
    if (newer) return [...found, `${newer} is newer than the built engine: node wasm/build.mjs --target=web, the same with --yield=jspi, then node wasm/pack-web.mjs`];
    if (!read(built).equals(read(path.join(docs, page, 'tyrian', variant, 'tyrian.wasm')) ?? Buffer.alloc(0))) return [...found, `the engine in docs/ (${variant}) is not the built one: node wasm/pack-web.mjs`];
  }
  return found;
}
