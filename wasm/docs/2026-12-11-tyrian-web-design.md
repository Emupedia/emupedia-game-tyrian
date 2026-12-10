# Tyrian in the browser, with EmuShell: design

Date: 2026-12-11. Status: approved by the owner ("Yes, start"). Repository: `emupedia-game-tyrian` (a fork of `opentyrian/opentyrian`), branch `wasm-port`.

## Why

Tyrian should play in the browser with EmuShell around it, the way Raptor does (`emupedia-game-raptor`), as another Emupedia game.

## Approaches

1. **EmuShell draws the picture** (chosen). OpenTyrian renders to a 320x200 256-colour surface. The build gives EmuShell that surface and its palette, and takes keys and mouse
   from it, so every scaler, screen effect and renderer of the shell works, as for Raptor.
2. SDL draws its own canvas and the shell's canvas mode wraps it, as for Half-Life. Less code in the game, but no pixel-art scalers and no choice of renderer.

## Goals

- Step 1, playable: picture, keyboard, mouse, sound and music, saved games kept in the browser.
- Step 2, game bar: key remapping, export and import of saves and settings, touch controls.
- The page starts straight into the freeware Tyrian 2.1.

## Not in this project

Network play (no UDP in a browser), Tyrian 2000 data, frames drawn between the game's own steps and the sub-pixel scroll (possibly later: they took game-specific work in Raptor).

## Decisions

- Layout as in Raptor: `wasm/` (build, platform, page), EmuShell as the submodule `wasm/shell`, the packed site in `docs/` for GitHub Pages.
- OpenTyrian's own sources are changed only behind `#ifdef __EMSCRIPTEN__`, so the native builds stay as they are.
- Data: the Tyrian 2.1 freeware archive `tyrian21.zip` from https://camanis.net/tyrian/ (the mirror OpenTyrian's README names). Its licence
  (`doc/tyrian-freeware-license.txt`): "Feel free to play it all you want and share it with friends."
- The game's own mixer renders the sound; an AudioWorklet plays it, as in Raptor.
- Nothing is committed or pushed without the owner saying so.

## Left to the builder

The mapping of the game's graphics settings menu (EmuShell has the scalers and fullscreen), how keys are remapped (the game keeps key names in `opentyrian.cfg`, not the
scancodes Raptor's `SETUP.INI` has), the file layout inside `wasm/`.
