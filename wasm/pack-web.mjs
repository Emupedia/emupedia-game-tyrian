#!/usr/bin/env node
// Assembles the static site, by default into docs/ at the root of the repository: the folder GitHub Pages serves.
//
//   node wasm/pack-web.mjs [--out=docs]
//
// Needs both web builds and the depixelizer's module first:
//   node wasm/build.mjs --target=web
//   node wasm/build.mjs --target=web --yield=jspi
//   node wasm/shell/tools/build-depixel.mjs --out=wasm/build/depixel
//
// Result: the page (index.html, host.js, ...) and data/ (the freeware Tyrian 2.1, with data/index.json listing it), shell/ (the wasm/shell submodule's web folder)
// and tyrian/jspi/ and tyrian/asyncify/ with the program, and tyrian/version.json with the versions of the engine and of the site.  Every address in the page is relative, so it works from a sub-path.
// 404.html is what GitHub Pages sends for an address that does not exist: the page itself, with the lines that find the site's root first in its head (wasm/not-found.mjs).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { engineVersion, siteVersion, VERSION_FILE } from './engine-version.mjs';
import { notFoundPage } from './not-found.mjs';
import { pageFiles, pageVersion, versionedPage } from './page-version.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.resolve(process.argv.slice(2).find((a) => a.startsWith('--out='))?.slice(6) ?? path.join(root, 'docs'));

const inside = (a, b) => { const r = path.relative(a, b); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
if (inside(out, root) || inside(out, here) || path.dirname(out) === out) {
  console.error(`refusing to empty ${out}: it is, or holds, the sources`);
  process.exit(2);
}

const need = (file, hint) => { if (!fs.existsSync(file)) { console.error(`missing ${file}: ${hint}`); process.exit(1); } return file; };
const modules = [['web-jspi', 'jspi'], ['web', 'asyncify']].flatMap(([tag, dir]) => ['tyrian.js', 'tyrian.wasm'].map((f) =>
  [need(path.join(here, 'build', tag, f), 'node wasm/build.mjs --target=web [--yield=jspi]'), path.join('tyrian', dir, f)]));
const depixel = need(path.join(here, 'build/depixel/depixel.js'), 'node wasm/shell/tools/build-depixel.mjs --out=wasm/build/depixel');
const shell = path.dirname(need(path.join(here, 'shell/web/shell.js'), 'git submodule update --init'));

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(here, 'web'), out, { recursive: true });
fs.cpSync(shell, path.join(out, 'shell'), { recursive: true });
fs.copyFileSync(depixel, path.join(out, 'shell/depixel.js'));
for (const [from, to] of modules) {
  fs.mkdirSync(path.dirname(path.join(out, to)), { recursive: true });
  // (a script with the line ends git keeps it with: version.json is a hash of the files, and has to be the same for any checkout)
  if (to.endsWith('.js')) fs.writeFileSync(path.join(out, to), fs.readFileSync(from, 'utf8').replace(/\r\n/g, '\n'));
  else fs.copyFileSync(from, path.join(out, to));
}
const data = fs.readdirSync(path.join(out, 'data')).filter((f) => f !== 'index.json').sort();
fs.writeFileSync(path.join(out, 'data/index.json'), `${JSON.stringify(data.filter((f) => f !== 'LICENSE.txt'))}\n`);
// every script and style sheet of the page under one version (page-version.mjs); before 404.html, which is written from the page
const index = path.join(out, 'index.html');
fs.writeFileSync(index, versionedPage(fs.readFileSync(index, 'utf8'), pageVersion(out), pageFiles(out).filter((f) => f.endsWith('.js'))));
fs.writeFileSync(path.join(out, '404.html'), notFoundPage(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), 'host.js'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.writeFileSync(path.join(out, '.gitattributes'), '# a push that changes this folder publishes the site (.github/workflows/pages.yml)\n# the game data stays byte for byte\ndata/** -text -diff\ntyrian/** -diff\n');
fs.writeFileSync(path.join(out, '.gitignore'), '# the repository\'s rules would ignore some names of the game data (newsh~.shp)\n!data/*\n');
// last, over everything above: the version of the engine, under which the page asks for its files (web/engine-files.js), and of the whole site
fs.writeFileSync(path.join(out, VERSION_FILE), JSON.stringify({ engine: engineVersion(out), site: siteVersion(out) }) + '\n');

let files = 0, bytes = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { files++; bytes += fs.statSync(p).size; } } };
walk(out);
console.log(`wrote ${out}: ${files} files, ${(bytes / 1048576).toFixed(1)} MiB`);
