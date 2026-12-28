// Linking takes minutes (build.mjs), so it is left out when it has been done: what it made is there, was made with the same flags and objects, and none of the objects is newer.

import fs from 'node:fs';

/** Whether `outputs` are what a link with `signature` (the flags and the names of the objects) made of `inputs` as they are now.  `record` is the file rememberLink wrote. */
export function isLinked(record, signature, inputs, outputs) {
  if (![record, ...outputs].every((file) => fs.existsSync(file)) || fs.readFileSync(record, 'utf8') !== signature) return false;
  const made = Math.min(...outputs.map((file) => fs.statSync(file).mtimeMs));
  return inputs.every((file) => fs.statSync(file).mtimeMs <= made);
}

export const rememberLink = (record, signature) => fs.writeFileSync(record, signature);
