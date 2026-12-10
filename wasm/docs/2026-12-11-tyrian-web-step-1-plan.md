# Tyrian in the browser, step 1 (playable): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the freeware Tyrian 2.1 plays in a browser page inside EmuShell: picture, keyboard, mouse, sound, saves.

**Architecture:** OpenTyrian built with Emscripten and its SDL2 port, with no SDL window and no SDL audio device: the page reads the game's 320x200 surface and palette
through exports, feeds keys and mouse in, and pulls samples from the game's own mixer. Changes to `src/` are only behind `#ifdef __EMSCRIPTEN__`.

**Tech Stack:** C99, Emscripten 6 (`C:\emsdk`), SDL2 port (events, surfaces, timers), Asyncify and JSPI, plain ES modules, EmuShell (`wasm/shell`).

**Spec:** `wasm/docs/2026-12-11-tyrian-web-design.md`

## Global Constraints

- Native builds of OpenTyrian stay as they are: every change in `src/` is inside `#ifdef __EMSCRIPTEN__`.
- The picture handed to the page is 320x200, 8-bit, with 256 colours of 6 bits (VGA), as EmuShell reads it.
- Keys arrive as PC set-1 scancodes without the E0 prefix (`wasm/shell/web/keymap.js`); the pointer as 640x200.
- Browser tests run muted, headful on another desktop (through a wrapper script), with pointer lock stubbed.
- No commit or push without the owner saying so.

## Review Focus

- A slow machine or a late frame: the page must stay responsive (every presented frame gives the browser a turn).
- First visit with no click yet: the game runs and sound starts at the first key or click.
- A saved game survives a reload, also a reload soon after saving.
- Keys held when the page loses focus are released (the shell does it; the game must take the releases).
- The page is opened from a sub-path (GitHub Pages): every address is relative.

---

### Task 1: The game data

**Files:** Create `wasm/web/data/` (the 2.1 files, lowercase names), `wasm/web/data/LICENSE.txt` (copy of `doc/tyrian-freeware-license.txt`), `wasm/web/data/index.json` (file names).

- [ ] Download `https://camanis.net/tyrian/tyrian21.zip` into the scratchpad, unzip into an empty folder, copy the files flat with lowercase names.
- [ ] Verify: `tyrian1.lvl`, `tyrian.shp`, `tyrian.snd`, `music.mus`, `palette.dat` exist, and the first 16-bit word of `tyrian.shp` is neither 11 (v1.x) nor 13 (Tyrian 2000).

### Task 2: A build that runs without a window (Node)

**Files:** Create `wasm/platform/web_host.c`, `wasm/platform/web_host.h`, `wasm/build.mjs`, `wasm/run.mjs`; modify `src/video.c`, `src/keyboard.c`, `src/nortsong.c`, `src/opentyr.c` (only under `__EMSCRIPTEN__`).

**Interfaces (Produces):**
- `uint8_t *wasm_get_fb(void)` (64000 bytes), `uint8_t *wasm_get_pal(void)` (768 bytes, 0..63), `int wasm_frames(void)` (frames presented).
- `void wasm_key_event(int set1, int down)`, `void wasm_pointer_event(int relative, int x, int y, int buttons)` (buttons: 1 left, 2 right, 4 middle).
- `node wasm/build.mjs [--target=node|web] [--yield=asyncify|jspi]` writing `wasm/build/<tag>/tyrian.js|wasm`.

- [ ] Write `wasm/run.mjs`: load the node build with the data, run, send keys on a script, save the picture as PNG, fail on an abort or if fewer than 100 frames are presented.
- [ ] Run it: it fails (no build).
- [ ] Implement: video without window (surfaces, a pixel format for the palette, `present_screen` copies surface and palette and yields if nothing has yielded since the last frame), events pushed from the exports (key, text, mouse), `findDataFiles` given `/data`.
- [ ] Run `node wasm/build.mjs --target=node` then `node wasm/run.mjs`: the title menu is on the picture, and Down and Enter change it.

### Task 3: Sound

**Files:** modify `src/loudness.c`; add to `wasm/platform/web_host.c`.

**Interfaces (Produces):** `void wasm_audio_set_rate(int hz)` (before `main`), `float *wasm_audio_render(int frames)` (interleaved stereo, -1..1).

- [ ] Extend `wasm/run.mjs`: render 2 s of audio while the title music plays and assert the peak is above 0.05.
- [ ] Run: fails (no export).
- [ ] Implement: no SDL audio device under `__EMSCRIPTEN__`, the mixer's callback driven by `wasm_audio_render`, the locks as nothing.
- [ ] Run: passes.

### Task 4: The page and EmuShell

**Files:** Add submodule `wasm/shell` (`https://github.com/Emupedia/emupedia-shell.git`); create `wasm/web/index.html`, `host.js`, `shell-config.js`, `audio.js`, `audio-worklet.js`, `tyrian.css`, `wasm/pack-web.mjs`; `wasm/web/favicon.ico` from `visualc/` or `linux/icons/`.

**Interfaces (Consumes):** Tasks 2 and 3; `createShell` (`wasm/shell/web/shell.js`), `wasm/shell/native/scalers/{scalers.c,depixel.c}`.

- [ ] Write `wasm/tools/page-test.mjs`: packed `docs/` in headful muted Chromium; assert no page errors, the title picture, a key changes it, samples pulled with sound after a key, a scaler and a renderer change work.
- [ ] Build both web flavours, pack, run the test on the other desktop: passes.

### Task 5: Saves and settings

**Files:** modify `wasm/web/host.js`, `wasm/build.mjs` (`-lidbfs.js`), `wasm/tools/page-test.mjs`.

- [ ] Test first: after a saved setting changes, reload; `opentyrian.cfg` still has it.
- [ ] Mount IDBFS with `autoPersist` at `/emupedia-tyrian`, set `XDG_CONFIG_HOME` to it before `main`, load it before the game starts.
- [ ] Run: passes. "Forget data" in the shell deletes that store only.
