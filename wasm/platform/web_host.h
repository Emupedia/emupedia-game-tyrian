/* The browser build of OpenTyrian: what the game's sources call when they are compiled with Emscripten (see wasm/README.md). */
#ifndef WEB_HOST_H
#define WEB_HOST_H

#include "SDL.h"

/* video.c: the picture the game has finished drawing (kept aside until it is presented), and its presentation, which also gives the browser a turn */
void wasm_stage_frame(const SDL_Surface *src);
void wasm_present_frame(void);

/* keyboard.c: turns what the page sent into SDL events; called before the game looks at its events */
void wasm_input_pump(void);

/* mainint.c: the page's touch controls.  A level is being flown (the page shows the joystick and the buttons then, and a finger on the picture is not the mouse);
 * where the joystick is, in pixels a frame (0 while it is not held); and a field takes typed text (the page opens a keyboard on a touch screen) */
void wasm_touch_frame(void);
int wasm_touch_move(int *x, int *y);
void wasm_touch_text_frame(void);

#endif
