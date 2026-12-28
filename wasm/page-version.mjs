// Everything the page runs (its scripts and style sheets, the shell, the engine) is published in one folder, v-<hash of its files>/, and only index.html and 404.html name it.  The CDN and the
// browser keep files for 10 minutes, and a page that is open asks for some of its files late: all of them are asked for by relative addresses, so they are found in the folder the page came from.
// The folder of the publish before is kept, so that such a page still finds its files after a deploy, and nothing older is.  version.json says which is which: {"site", "page", "kept"}.
// At the root of the site stay the page, its icons, data/ (the game), version.json and what the host and git read.  (pack-web.mjs writes all of it.)

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const PAGE_FOLDER = /^v-[0-9a-f]{12}$/;
export const VERSION_FILE = 'version.json';

/** Every file below a folder, as names with / and in a fixed order; none where there is no folder. */
export const filesUnder = (folder) => (fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).replace(/\\/g, '/'))
  .sort() : []);

/** A short hash of the names and contents of files (name -> bytes), whatever their order. */
export function hashOf(files) {
  const hash = crypto.createHash('sha256');
  for (const name of [...files.keys()].sort()) hash.update(`${name}\n`).update(crypto.createHash('sha256').update(files.get(name)).digest());
  return hash.digest('hex').slice(0, 12);
}

export const pageFolder = (files) => `v-${hashOf(files)}`;

/** index.html with the addresses of the page's entry script and style sheets under its folder (each has to be there once). */
export function rewriteIndex(html, folder) {
  let text = html;
  for (const address of ['href="shell/style.css"', 'href="tyrian.css"', 'src="host.js"']) {
    const parts = text.split(address);
    if (parts.length !== 2) throw new Error(`index.html has ${parts.length - 1} of ${address}, and the packer needs one`);
    text = parts.join(address.replace('"', `"${folder}/`));
  }
  return text;
}

/**
 * The files of the published site that the publish of `folder` has to keep, as {kept, files: name -> bytes}: the folder of the publish before, or the one that was kept already when the page
 * did not change.  A site of before the folders, with its scripts at the root, keeps those, the shell and the engine where they were: a page that a browser kept still asks for them there.
 */
export function carriedOver(published, folder) {
  let prior = {};
  try { prior = JSON.parse(published.read(VERSION_FILE)) ?? {}; } catch { /* none, or not one of this layout */ }
  const folders = PAGE_FOLDER.test(prior.page ?? '');
  const before = folders ? (prior.page === folder ? prior.kept : prior.page) : undefined;
  const kept = PAGE_FOLDER.test(before ?? '') ? before : undefined;
  const old = !folders && published.names.includes('host.js');
  const wanted = (name) => (old ? /^[^/]+\.(js|css)$/.test(name) || name.startsWith('shell/') || name.startsWith('tyrian/') : !!kept && name.startsWith(`${kept}/`));
  const files = new Map(published.names.filter(wanted).map((name) => [name, published.read(name)]));
  return { kept: files.size ? kept : undefined, files };
}

/**
 * The site as it is published, {names, read(name)}: the folder as the pushed branch has it (the last commit where the branch has no upstream), not as the disk has it, so that packing twice
 * before a push does not drop the folder that the live page uses.  A folder that git does not have is read from the disk.
 */
export function publishedSite(folder) {
  const git = (...args) => execFileSync('git', args, { cwd: folder, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  for (const ref of ['@{upstream}', 'HEAD']) {
    try {
      const names = String(git('ls-tree', '-r', '-z', '--name-only', ref)).split('\0').filter(Boolean);       // (below `folder` and relative to it, as git runs there)
      if (names.length) return { names, read: (name) => git('cat-file', 'blob', `${ref}:./${name}`) };
    } catch { /* no such ref, not a repository, or no such folder */ }
  }
  return { names: filesUnder(folder), read: (name) => fs.readFileSync(path.join(folder, name)) };
}
