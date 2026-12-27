// The versions written to docs/tyrian/version.json (pack-web.mjs): of the engine, under which the page asks for its files (web/engine-files.js), and of the whole published site.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ENGINE_FILES = ['jspi', 'asyncify'].flatMap((build) => ['tyrian.js', 'tyrian.wasm'].map((file) => `tyrian/${build}/${file}`));
export const VERSION_FILE = 'tyrian/version.json';

export const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replace(/\\/g, '/'))
  .sort();

/** A short hash of the names and contents of files of a site folder.  read(file) gives the contents of one. */
export function hashOf(out, files, read = (file) => fs.readFileSync(path.join(out, file))) {
  const hash = crypto.createHash('sha256');
  for (const file of files) hash.update(`${file}\n`).update(crypto.createHash('sha256').update(read(file)).digest());
  return hash.digest('hex').slice(0, 12);
}

export const engineVersion = (out, read) => hashOf(out, ENGINE_FILES, read);
export const siteVersion = (out) => hashOf(out, filesUnder(out).filter((file) => file !== VERSION_FILE));
