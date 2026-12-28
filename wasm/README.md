# Tyrian in the browser

> [!IMPORTANT]
> ## 🤖 Slopcoded with AI, from start to finish
>
> **This whole port was made with AI, from the first line to the last.** The C platform layer that runs the game as WebAssembly, the lines it adds to the game's sources,
> the web page and its game bar, the audio output, the tools and tests, and every word of this documentation were written by an AI (Claude, through Claude Code), with a
> human giving the directions and trying out the results. It was **slopcoded**: it was not written by hand and has not had a human code review. It works in the checks it
> was given (they are described below), but read it with that in mind, and do not take it for the work of the people who made the game or OpenTyrian.
>
> **Not AI work:** OpenTyrian (`../src/` as it was) and the Tyrian 2.1 data (`web/data/`).

OpenTyrian compiled to WebAssembly, inside the Emupedia Shell (EmuShell, the `shell/` submodule), with the freeware Tyrian 2.1. The packed site is `docs/`.

## Building

Needs the Emscripten SDK (`EMSDK`, default `C:\emsdk`) with its SDL2 port, and the submodule (`git submodule update --init`).

```sh
node wasm/build.mjs --target=web                 # Asyncify, which works in every browser
node wasm/build.mjs --target=web --yield=jspi    # JSPI, smaller and faster (Chrome 137 and later)
node wasm/shell/tools/build-depixel.mjs --out=wasm/build/depixel
node wasm/pack-web.mjs                           # into docs/
```

`build.mjs` compiles only the sources that changed, and links (which takes minutes) only when an object or a flag did; `--force` does both again.

`docs/404.html` is what GitHub Pages sends for an address that does not exist, so that a wrong or old link opens the game instead of GitHub's error page (the HTTP status stays 404). `pack-web.mjs` writes it from `index.html`, with the lines of `wasm/not-found.mjs` first in its head: Pages serves the file at the address that was asked for, whatever its depth (`/repository/a/b/c/`), and the page's relative addresses would start in the wrong folder, so the lines walk up from that address until a folder answers for `favicon.ico`, make it the `<base>` and put the site's own address in the address bar (the query and the hash stay). `node wasm/tools/not-found-test.mjs` runs the lines against made-up addresses, and checks that `docs/404.html` is what the packer writes.

## Publishing

GitHub Pages deploys `docs/` with `.github/workflows/pages.yml` (the repository's Pages source is GitHub Actions), and only when a push to `wasm-port` changes `docs/`: a deployment gives every file a new `Last-Modified` and `ETag`, changed or not. After a push that should publish, check that a `Pages` run appeared. GitHub can miss the path on a very large push, such as a rebase, and `[skip ci]` in a commit message skips it; `gh workflow run pages.yml --ref wasm-port` then deploys by hand. Upstream's `linux.yml`, `macos.yml` and `windows.yml` are turned off in this repository (they run on every push), and a new workflow that upstream brings in starts turned on.

**Everything the page runs is in one folder.** `pack-web.mjs` puts the page's scripts and style sheet, the shell and the engine into `docs/v-<hash of its files>/`, and only `index.html` and `404.html` name it (`wasm/page-version.mjs`). The CDN and the browser keep files for 10 minutes, and a page that is open asks for some of them late (the engine when the game starts, the depixelizing worker when it is chosen): by their relative addresses it finds them in the folder it came from. At the root stay the page, its icons, `data/` and `version.json` (`{"site", "page", "kept"}`).

The folder of the publish before is kept, and nothing older, so a tab that stays open across two deploys has to be reloaded. Which folder that is, the packer reads from `docs/` as the pushed branch has it (`HEAD` where the branch has no upstream), not as the disk has it, so packing several times before a push keeps the folder that the live page uses. Pull before packing in a checkout that is behind. The publish that brought the folder in also keeps the scripts, `shell/` and `tyrian/` at the root, as they were, for the pages that browsers still had; the first pack after that one is pushed removes them.

## Testing

```sh
node wasm/tools/test.mjs                 # the checks that the changed files call for
node wasm/tools/test.mjs --list          # which, and why; runs nothing
node wasm/tools/test.mjs --all           # every check
node wasm/build.mjs --target=node && node wasm/run.mjs       # headless, for a look without a browser (not a routine check: page-test sees the same)
```

`test.mjs` asks git what changed (the work tree and the commits not pushed yet, inside the shell submodule too) and runs the checks that cover it, and those that did not pass the last time: `wasm/tools/affected.mjs` has the table, and a file that it does not know calls for every check.
`--base=<commit>` compares with another commit, and checks can be named (`test.mjs page quit`). The browser checks play `docs/`, so the runner stops when `docs/` is behind a changed source. Three checks run at a time (`--jobs=1` runs them one after another). Run it on a desktop of its own, as a single browser check; the whole output of each check is in `wasm/build/test-logs/`.

The browser checks share `wasm/tools/lib/check.mjs`. They press a key past the publisher's logos (with Christmas off, since that key does not answer its question), and after a key of their own they wait until the game's picture stands still (not black, nor of one colour) rather than a fixed time.

`wasm/tools/page-test.mjs` plays the packed site in a muted Chromium with both engines, `wasm/tools/bar-test.mjs` the game bar's parts (keys, How to play, export and import, touch),
`wasm/tools/menus-test.mjs` Detail Level and Game Speed in the bar and in the game's menus, `wasm/tools/saves-test.mjs` the saved games the bar lists,
`wasm/tools/sound-test.mjs` the volumes, `wasm/tools/gamepad-test.mjs` a gamepad (a made-up one), `wasm/tools/eggs-test.mjs` Destruct, the cheats and the easter eggs (what each does is asked of the game), also while the game
asks about Christmas (with the page's clock in December), and `wasm/tools/quit-test.mjs` that Quit gives the mouse back, ends the sound for good and keeps what the game saved (the pointer lock is a model in it); run them on a desktop of their own so that their windows do not take the focus.

`node wasm/tools/page-version-test.mjs` (no browser) checks the rules of the page's folder (see Publishing), and that `docs/` is what they make.

## How it works

- `src/` is OpenTyrian's; what differs in the browser is behind `#ifdef __EMSCRIPTEN__`: no window (`video.c`), no audio device (`loudness.c`), input from the page
  (`keyboard.c`), a turn for the browser also on a late frame (`nortsong.c`), and the game's texts read before the Christmas question rather than after it, because the
  page lists the secret ships and their code words from them (`opentyr.c`). The native builds are unchanged.
- `platform/web_host.c`: the page reads the 320x200 picture and its palette and sends keys (PC scancodes) and the pointer; they become SDL events.
- `web/host.js`: loads the program and the data, keeps `opentyrian.cfg`, `tyrian.cfg` and `tyrian.sav` in the browser (IndexedDB `/emupedia-tyrian`), and starts the
  shell. `web/audio.js` and `audio-worklet.js` play what the game's own mixer renders.
- `web/data/`: the files of `tyrian21.zip` (https://camanis.net/tyrian/) without its DOS programs, and the freeware licence.
- `web/favicon.ico` and `web/tyrian-icon.png` (the picture of About Tyrian, which is the favicon's 256), made by `tools/make-favicon.mjs` from the gold ship. 16 to 64 are `assets/ship.png`, the game's in-flight sprite (sprite 233 of `tyrian.shp`'s
  ship sheet), pixel for pixel; 96 to 256 are `assets/ship-hires.png`, the upgrade screen's picture of the ship, cut from the 4x upscale of Tyrian 2000's sprites
  that comes with OpenTyrian2000-Enhanced (made with the 4x-PixelPerfectV4 model). The art is Tyrian's.

## The game bar

- **Sound** has the shell's Master and, under it, the game's own **Music** and **Sound FX** volumes: the same settings as in its menus, in both directions.
- **Controls, Gamepad controls** (`web/gamepad-rows.js`) is the game's own Joystick screen: analog axes, sensitivity, threshold, and which button or stick does each of
  the ten actions. A gamepad works as soon as the browser shows it to the page (after a first button press), which the DOS-era code could not do: it looked only as
  it started (`rescan_joysticks` in `src/joystick.c`). A pad of the browser's standard layout starts with the left stick and the D-pad to move, A (or the right
  trigger) to fire, B to change the rear weapon, X and Y (or the bumpers) for the sidekicks, Start for the menu and Back to pause.
- **Controls, Redefine keyboard keys** changes the game's own keys at once, also in a level (`wasm_key_bind`); the game keeps one key an action, in
  `opentyrian.cfg`, which its own Setup menu changes too.
- **Game** has **Detail Level** and **Game Speed**, the two settings of the game's in-level menu; **Destruct**, the artillery game hidden in Tyrian; **Cheats** (God mode, a rich new game, the Nort Ship, winning a level); **Easter eggs** (the seven
  secret ships, SuperTyrian, the hidden difficulty levels, Christmas); and **Saved Data**, which lists the saved games as the game's Load Game does, and exports,
  imports and deletes `tyrian.sav`, `tyrian.cfg` and `opentyrian.cfg` (the save and settings of the DOS game are the same formats). What starts from the title
  screen starts at once there; elsewhere the page asks and restarts into it. `wasm/tools/eggs-test.mjs` tries each of them.
- **Touch:** a joystick under the thumb in a level (it moves the ship as the mouse does, in `mainint.c`), Auto, Mode (the rear weapon), Side (both sidekicks) and Fire;
  in the menus a finger is the mouse, and a keyboard comes up where a name is typed.

## The game's own menus

Different here from OpenTyrian:

- **Detail Level** starts at **Pentium** (OpenTyrian starts at High). A browser that kept High from before is given Pentium once.
- **Setup, Graphics** has Detail Level too, and the campaign's **Options** has **Graphics**, which is that same menu.
- Settings are written when a menu is left, not only when the game is quit: a page is seldom left that way.

## Not yet

Frames between the game's own steps with the sub-pixel scroll. Network play does not exist in a browser. The game's own Display, Scaler and Scaling Mode change nothing
here: the shell's Video settings do that.
