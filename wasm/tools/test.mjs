#!/usr/bin/env node
// Runs the checks that the changed files call for (tools/affected.mjs): the files that git says changed in the work tree and in the commits not pushed yet, and the checks that did not
// pass the last time.  (The same name and flags as the shell's tools/test.mjs.)
//
//   node wasm/tools/test.mjs                  those checks
//   node wasm/tools/test.mjs --list           say which and why, run nothing
//   node wasm/tools/test.mjs --base=<commit>  for what changed since a commit
//   node wasm/tools/test.mjs --all            every check
//   node wasm/tools/test.mjs page quit        these
//   node wasm/tools/test.mjs --jobs=1         one after another (three run at a time otherwise)
//
// The browser checks open windows: run this on a desktop of its own, as for a single one (they take its desktop).  They play docs/, so the runner stops when docs/ is older than a changed
// source (--stale-ok runs them all the same).  The whole output of each check is in wasm/build/test-logs/; what a check puts in Temp goes to a folder of the run, removed at its end.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECKS, changedFiles, select, stale } from './affected.mjs';
import { inPool } from './lib/pool.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const base = args.find((arg) => arg.startsWith('--base='))?.slice(7);
const named = args.filter((arg) => !arg.startsWith('--'));
const fail = (text) => { console.error(text); process.exit(2); };
const known = CHECKS.map((check) => check.name);
const strange = [...named.filter((name) => !known.includes(name)), ...args.filter((arg) => arg.startsWith('--') && !/^--(all|list|stale-ok|base=.+|jobs=[1-9]\d*)$/.test(arg))];
if (strange.length) fail(`not known: ${strange.join(', ')} (checks: ${known.join(', ')}; --all, --list, --base=<commit>, --jobs=<n>, --stale-ok)`);
const jobs = Number(args.find((arg) => arg.startsWith('--jobs='))?.slice(7) ?? 3);

// how each check did the last time it ran, and how long it took
const logs = path.join(root, 'wasm/build/test-logs'), temp = path.join(root, 'wasm/build/test-tmp'), results = path.join(logs, 'results.json');
const last = fs.existsSync(results) ? JSON.parse(fs.readFileSync(results, 'utf8')) : {};
const changed = changedFiles(root, base);
let chosen = named.length ? known.filter((name) => named.includes(name)) : known;
if (!named.length && !flag('all')) {
  const { run, why, unknown } = select(changed, known.filter((name) => last[name]?.ok === false));
  chosen = run;
  const expected = run.every((name) => last[name]) ? ` (${Math.round(run.reduce((sum, name) => sum + last[name].ms, 0) / 1000)} s the last time)` : '';
  console.log(`${changed.length} changed files call for ${run.length} of ${known.length} checks${expected}`);
  for (const name of run) console.log(`  ${name.padEnd(13)} ${why.get(name).slice(0, 3).join(', ')}${why.get(name).length > 3 ? ` and ${why.get(name).length - 3} more` : ''}`);
  if (unknown.length) console.log(`  every check, because no rule of tools/affected.mjs knows: ${unknown.slice(0, 8).join(', ')}`);
}
if (flag('list')) process.exit(0);

const plays = CHECKS.some((check) => check.browser && chosen.includes(check.name));
const behind = plays ? stale(root, changed) : [];
if (behind.length && !flag('stale-ok')) fail(`the browser checks play docs/, which is behind:\n  ${behind.join('\n  ')}`);

fs.mkdirSync(logs, { recursive: true });
fs.mkdirSync(temp, { recursive: true });
const failed = [];
const started = Date.now();
const seconds = (from) => `${((Date.now() - from) / 1000).toFixed(1)} s`;
// a check in a program of its own: {status, output}
const check = (name) => new Promise((resolve) => {
  const program = spawn(process.execPath, [path.join(root, 'wasm/tools', `${name}-test.mjs`)], { cwd: root, env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp }, timeout: 600000 });
  let output = '';
  for (const stream of [program.stdout, program.stderr]) stream.setEncoding('utf8').on('data', (text) => { output += text; });
  program.on('error', (error) => { output += `${error.message}\n`; });
  program.on('close', (status) => resolve({ status, output }));
});
// those without a browser first; then the browser's, the longest first when several run at once, so that none is left to run alone at the end
const took = (name) => last[name]?.ms ?? Infinity;
const browser = (name) => CHECKS.find((one) => one.name === name).browser;
const order = [...chosen].sort((a, b) => browser(a) - browser(b) || (browser(a) && jobs > 1 ? took(b) - took(a) || 0 : 0));
try {
  await inPool(order, jobs, async (name) => {
    const from = Date.now();
    const { status, output } = await check(name);
    const log = path.join(logs, `${name}.log`);
    fs.writeFileSync(log, output);
    const passed = status === 0;
    last[name] = { ok: passed, ms: Date.now() - from };
    fs.writeFileSync(results, `${JSON.stringify(last)}\n`);
    console.log(`${passed ? 'ok  ' : 'FAIL'} ${name.padEnd(13)} ${seconds(from)}`);
    if (!passed) {
      failed.push(name);
      for (const line of output.split(/\r?\n/).filter((l) => /^\s*(FAIL|not ok|✖)|Error/.test(l)).slice(0, 8)) console.log(`       ${line.trim().slice(0, 300)}`);
      console.log(`       all of it: ${path.relative(root, log).replace(/\\/g, '/')}`);
    }
  });
} finally {
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
console.log(`${chosen.length - failed.length} of ${chosen.length} passed in ${seconds(started)}${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
process.exit(failed.length ? 1 : 0);
