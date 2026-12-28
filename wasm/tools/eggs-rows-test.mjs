// The rows of Game, Easter eggs, on the packed site (shell-config.js in the page's folder of docs/), with a game that is made up: no browser and no game files.  The game reads its texts (the names of the
// secret ships, the code words) after its first question, which in December is "Activate Christmas?"; until then they are empty, and the page must not list seven rows with no name.
//
//   node wasm/tools/eggs-rows-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

globalThis.addEventListener = () => {};          // (the gamepad rows listen for gamepads: Node has no window)
const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../../docs');
const { page } = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));
const { tyrianShell } = await import(pathToFileURL(path.join(docs, page, 'shell-config.js')).href);

const NAMES = ['Ninja Star', 'StormWind - The Elemental', 'The Experimental PQZ', 'Captured U-Fighter', 'FoodShip Nine', 'TX SilverCloud', 'Nort-Ship Z'];
const game = (loaded) => new Proxy({}, {
  get: (_, key) => ({
    running: () => true, flying: () => false, shipName: (i) => (loaded ? NAMES[i - 1] : ''), codeWord: (i) => (loaded ? `CODE${i}` : ''),
    difficulties: () => false, christmas: () => 'ask', christmasRunning: () => 'ask', saves: () => [], god: () => false, rich: () => false,
  }[key] ?? (() => 0)),
});
const ui = { armed: () => '', goRow: (label, view, value, help) => ({ kind: 'go', label, value, help }), render() {}, arm() {}, disarm() {}, closePanel() {} };
const eggs = (loaded) => { const config = tyrianShell(game(loaded)); return (config.bar?.menu ?? config.menu ?? config).views.eggs([], ui); };

let bad = 0;
const check = (name, fn) => { try { fn(); console.log(`ok    ${name}`); } catch (error) { bad++; console.log(`FAIL  ${name}\n      ${error.message}`); } };

check('with the game\'s texts loaded, the seven secret ships are rows with their names, and the code word is in their help', () => {
  const rows = eggs(true);
  assert.deepEqual(rows.filter((r) => r.kind === 'action').slice(0, 7).map((r) => r.label), NAMES);
  assert.ok(rows.filter((r) => r.kind === 'action').slice(0, 7).every((r, i) => r.help.includes(`type CODE${i} at the title screen`)));
});
check('before the game has read its texts, no row has an empty name: a note says when the ships come, and the rest of the list is there', () => {
  const rows = eggs(false);
  const named = rows.filter((r) => r.kind !== 'sep' && r.kind !== 'note' && r.kind !== 'grp');
  assert.ok(named.every((r) => r.label), `a row has no name: ${JSON.stringify(named.map((r) => r.label))}`);
  assert.deepEqual(rows.filter((r) => r.kind === 'action').map((r) => r.label), ['SuperTyrian', 'SuperTyrian, easier']);
  assert.ok(rows.some((r) => r.kind === 'note' && /secret ships/.test(r.label)), 'no note about the ships');
  assert.deepEqual(rows.filter((r) => r.kind === 'toggle' || r.kind === 'go').map((r) => r.label), ['All difficulty levels', 'Christmas']);
  assert.ok(rows.every((r) => !/type\s+at the title screen/.test(r.help || '')), 'a help text asks for a code word that is not there');
});

console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
