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
// Result: at the root the page (index.html and its icons), data/ (the freeware Tyrian 2.1, with data/index.json listing it) and version.json; in one folder v-<hash of its files>/ everything the page
// runs: its scripts and style sheet, shell/ (the wasm/shell submodule's web folder) and tyrian/jspi/ and tyrian/asyncify/ with the program.  The folder of the publish before is kept, read from the
// pushed branch (wasm/page-version.mjs).  Every address in the page is relative, so it works from a sub-path.
// 404.html is what GitHub Pages sends for an address that does not exist: the page itself, with the lines that find the site's root first in its head (wasm/not-found.mjs).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notFoundPage } from './not-found.mjs';
import { carriedOver, filesUnder, hashOf, pageFolder, publishedSite, rewriteIndex, VERSION_FILE } from './page-version.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.resolve(process.argv.slice(2).find((a) => a.startsWith('--out='))?.slice(6) ?? path.join(root, 'docs'));
const ROOT_FILES = ['index.html', 'favicon.ico', 'tyrian-icon.png'];      // of web/, with data/: the rest of it goes into the page's folder

const inside = (a, b) => { const r = path.relative(a, b); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
if (inside(out, root) || inside(out, here) || path.dirname(out) === out) {
  console.error(`refusing to empty ${out}: it is, or holds, the sources`);
  process.exit(2);
}

const need = (file, hint) => { if (!fs.existsSync(file)) { console.error(`missing ${file}: ${hint}`); process.exit(1); } return file; };
const modules = [['web-jspi', 'jspi'], ['web', 'asyncify']].flatMap(([tag, dir]) => ['tyrian.js', 'tyrian.wasm'].map((f) =>
  [need(path.join(here, 'build', tag, f), 'node wasm/build.mjs --target=web [--yield=jspi]'), `tyrian/${dir}/${f}`]));
const depixel = need(path.join(here, 'build/depixel/depixel.js'), 'node wasm/shell/tools/build-depixel.mjs --out=wasm/build/depixel');
const shell = path.dirname(need(path.join(here, 'shell/web/shell.js'), 'git submodule update --init'));
const web = path.join(here, 'web');

// text with LF line ends, whatever the checkout or the tool that wrote it gave it (the shell's SVG pictures end their lines with CR CR LF): the folder is named by a hash of its files, and
// has to be the same for any checkout.  Everything else as it is.
const contents = (file, name) => (/\.(js|css|html|svg|json)$/.test(name) ? Buffer.from(fs.readFileSync(file).toString('latin1').replace(/\r+\n/g, '\n'), 'latin1') : fs.readFileSync(file));

const atRoot = new Map(), inFolder = new Map();
for (const name of filesUnder(web)) {
  if (name.startsWith('data/')) atRoot.set(name, fs.readFileSync(path.join(web, name)));       // byte for byte
  else (ROOT_FILES.includes(name) ? atRoot : inFolder).set(name, contents(path.join(web, name), name));
}
for (const name of filesUnder(shell)) inFolder.set(`shell/${name}`, contents(path.join(shell, name), name));
inFolder.set('shell/depixel.js', contents(depixel, 'depixel.js'));
for (const [from, to] of modules) inFolder.set(to, contents(from, to));

const data = [...atRoot.keys()].filter((name) => name.startsWith('data/')).map((name) => name.slice(5)).filter((name) => name !== 'index.json' && name !== 'LICENSE.txt').sort();
atRoot.set('data/index.json', `${JSON.stringify(data)}\n`);
const folder = pageFolder(inFolder);
const index = rewriteIndex(atRoot.get('index.html').toString(), folder);
atRoot.set('index.html', index);
atRoot.set('404.html', notFoundPage(index, 'favicon.ico'));
atRoot.set('.nojekyll', '');
atRoot.set('.gitattributes', '# a push that changes this folder publishes the site (.github/workflows/pages.yml)\n# byte for byte: git keeps what the packer wrote, and the page\'s folder is named by a hash of it\n* -text\ndata/** -diff\n**/tyrian/** -diff\n');
atRoot.set('.gitignore', '# the repository\'s rules would ignore some names of the game data (newsh~.shp)\n!data/*\n');

// what the publish before leaves to this one, read before the folder is emptied
const { kept, files: carried } = carriedOver(publishedSite(out), folder);

fs.rmSync(out, { recursive: true, force: true });
const put = (name, content) => {
  const to = path.join(out, name);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, content);
};
for (const [name, content] of carried) put(name, content);
for (const [name, content] of atRoot) put(name, content);
for (const [name, content] of inFolder) put(`${folder}/${name}`, content);
// last, over everything above: the version of the whole site (a check of the live site waits for it), the page's folder and the one that is kept
const written = () => new Map(filesUnder(out).map((name) => [name, fs.readFileSync(path.join(out, name))]));
put(VERSION_FILE, `${JSON.stringify({ site: hashOf(written()), page: folder, ...(kept ? { kept } : {}) })}\n`);

const all = written();
const bytes = [...all.values()].reduce((sum, content) => sum + content.length, 0);
console.log(`wrote ${out}: ${all.size} files, ${(bytes / 1048576).toFixed(1)} MiB; the page is in ${folder}${kept ? `, ${kept} is kept` : ''}`);
