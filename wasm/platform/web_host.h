/* The browser build of OpenTyrian: what the game's sources call when they are compiled with Emscripten (see wasm/README.md). */
#ifndef WEB_HOST_H
#define WEB_HOST_H

#include "SDL.h"

/* video.c: the picture the game has finished drawing (kept aside until it is presented), and its presentation, which also gives the browser a turn */
void wasm_stage_frame(const SDL_Surface *src);
void wasm_present_frame(void);

/* keyboard.c: turns what the page sent into SDL events; called before the game looks at its events */
void wasm_input_pump(void);

#endif
