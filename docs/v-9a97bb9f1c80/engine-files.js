// The engine's files (tyrian/<build>/: the script and its .wasm) are next to this script, in the folder of the publish that the page came from (wasm/page-version.mjs), so they are of the same
// build as the page: the CDN and the browser keep files for 10 minutes, and the script of one build does not start with the .wasm of another.

const scriptTag = (src) => new Promise((resolve, reject) => {
  const script = Object.assign(document.createElement('script'), { src, onload: () => resolve(), onerror: () => reject(new Error(`could not load ${src}`)) });
  document.head.append(script);
});

/** Loads the script of a build ('jspi' or 'asyncify'), which defines createTyrian, and gives the locateFile to start it with. */
export async function loadEngine(build, { addScript = scriptTag } = {}) {
  const address = (file) => new URL(`tyrian/${build}/${file}`, import.meta.url).href;
  await addScript(address('tyrian.js'));
  return address;
}
