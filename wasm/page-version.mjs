// The page's own scripts and style sheets are asked for under one version of the pack, so that a deploy cannot give a visitor some files of the build before and some of the new one: the CDN and the
// browser keep a script or a style sheet for 10 minutes, and the page's scripts import each other.  pack-web.mjs writes the version into docs/index.html (and so into 404.html):
//   - an import map, which gives every import of a script (static or import()) its address with ?v=<version>, so the scripts themselves stay as they are;
//   - ?v=<version> on the page's entry script and style sheets, which an import map does not reach;
// and web/audio.js asks for its worklet under its own version.  (The shell's depixelizing worker, and what it loads, are started by address inside the shell and are not versioned.)
// A browser without import maps asks for the imports by their plain names, as before.
import { filesUnder, hashOf } from './engine-version.mjs';

/** The scripts and style sheets of the page: not the engine's (tyrian/, engine-version.mjs) and not the game's data. */
export const pageFiles = (out) => filesUnder(out).filter((file) => /\.(js|css)$/.test(file) && !/^(tyrian|data)\//.test(file));
export const pageVersion = (out, read) => hashOf(out, pageFiles(out), read);

/** `html` with the import map for `modules` right after its <meta charset="utf-8">, and ?v=version on its module scripts and style sheets. */
export function versionedPage(html, version, modules) {
  const charset = /^([ \t]*)<meta charset="utf-8">/m.exec(html);
  if (!charset) throw new Error('index.html has no <meta charset="utf-8"> to put the import map after');
  const found = { script: 0, link: 0 };
  const add = (kind) => (match, head, address, tail) => { found[kind]++; return `${head}${address}?v=${version}${tail}`; };
  const addressed = html
    .replace(/(<script type="module" src=")([^":?#]+\.js)(")/g, add('script'))
    .replace(/(<link rel="stylesheet" href=")([^":?#]+\.css)(")/g, add('link'));
  if (!found.script || !found.link) throw new Error(`index.html has no module script or no style sheet to version (${JSON.stringify(found)})`);
  const imports = Object.fromEntries(modules.map((file) => [`./${file}`, `./${file}?v=${version}`]));
  return addressed.replace(charset[0], () => `${charset[0]}\n${charset[1]}<script type="importmap">${JSON.stringify({ imports })}</script>`);
}
