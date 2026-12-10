# Tyrian in the browser

OpenTyrian compiled to WebAssembly, inside the Emupedia Shell (EmuShell, the `shell/` submodule), with the freeware Tyrian 2.1. The packed site is `docs/`.

## Building

Needs the Emscripten SDK (`EMSDK`, default `C:\emsdk`) with its SDL2 port, and the submodule (`git submodule update --init`).

```sh
node wasm/build.mjs --target=web                 # Asyncify, which works in every browser
node wasm/build.mjs --target=web --yield=jspi    # JSPI, smaller and faster (Chrome 137 and later)
node wasm/shell/tools/build-depixel.mjs --out=wasm/build/depixel
node wasm/pack-web.mjs                           # into docs/
```

## Testing

```sh
node wasm/build.mjs --target=node && node wasm/run.mjs       # headless: pictures as PNG files, and the sound
```

`wasm/tools/page-test.mjs` plays the packed site in a muted Chromium, and `wasm/tools/bar-test.mjs` the game bar's parts (keys, How to play, export and import,
touch); run them on a desktop of their own so that their windows do not take the focus.

## How it works

- `src/` is OpenTyrian's; what differs in the browser is behind `#ifdef __EMSCRIPTEN__`: no window (`video.c`), no audio device (`loudness.c`), input from the page
  (`keyboard.c`), and a turn for the browser also on a late frame (`nortsong.c`). The native builds are unchanged.
- `platform/web_host.c`: the page reads the 320x200 picture and its palette and sends keys (PC scancodes) and the pointer; they become SDL events.
- `web/host.js`: loads the program and the data, keeps `opentyrian.cfg`, `tyrian.cfg` and `tyrian.sav` in the browser (IndexedDB `/emupedia-tyrian`), and starts the
  shell. `web/audio.js` and `audio-worklet.js` play what the game's own mixer renders.
- `web/data/`: the files of `tyrian21.zip` (https://camanis.net/tyrian/) without its DOS programs, and the freeware licence.

## The game bar

- **Controls, Redefine keyboard keys** changes the game's own keys at once, also in a level (`wasm_key_bind`); the game keeps one key an action, in
  `opentyrian.cfg`, which its own Setup menu changes too.
- **Game** exports and imports `tyrian.sav`, `tyrian.cfg` and `opentyrian.cfg` (the save and settings of the DOS game are the same formats), and deletes them.
- **Touch:** a joystick under the thumb in a level (it moves the ship as the mouse does, in `mainint.c`), Auto, Mode (the rear weapon), Side (both sidekicks) and Fire;
  in the menus a finger is the mouse, and a keyboard comes up where a name is typed.

## Not yet

Frames between the game's own steps with the sub-pixel scroll. Network play does not exist in a browser. The game's own graphics settings (its scalers, fullscreen)
change nothing here: the shell's Video settings do that.
