// The engine's files (tyrian/<build>/: the script and its .wasm) are asked for under the version of the pack, so that they are all of one build.  The site is behind a CDN and a browser cache that
// keep a file for 10 minutes: asked for by their names, after a deploy the script of the build before could come with the engine of the new one, and that pair does not start.  The version is read
// from tyrian/version.json (written by pack-web.mjs), past every cache, when the game starts.

export const FOLDER = 'tyrian/';

const scriptTag = (src) => new Promise((resolve, reject) => {
  const script = Object.assign(document.createElement('script'), { src, onload: () => resolve(), onerror: () => reject(new Error(`could not load ${src}`)) });
  document.head.append(script);
});

/** Loads the script of a build ('jspi' or 'asyncify'), which defines createTyrian, and gives the locateFile to start it with. */
export async function loadEngine(build, { fetchFile = (...request) => fetch(...request), addScript = scriptTag } = {}) {
  let version = '';
  try {
    const answer = await fetchFile(`${FOLDER}version.json`, { cache: 'no-store' });
    if (answer.ok) version = (await answer.json()).engine ?? '';
  } catch { /* no version to be had: the files are asked for by their names */ }
  const address = (file) => `${FOLDER}${build}/${file}${version ? `?v=${version}` : ''}`;
  await addScript(address('tyrian.js'));
  return (file) => address(file);
}
