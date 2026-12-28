/*
 * The browser build of OpenTyrian: the page's side of the game.  No SDL window is opened: the page (EmuShell) reads the 320x200 picture and its palette from
 * here and draws them itself, and sends keys and the pointer, which become SDL events.
 *
 * This program is free software; you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software
 * Foundation; either version 2 of the License, or (at your option) any later version.
 */
#include "web_host.h"

#include "config.h"
#include "helptext.h"
#include "joystick.h"
#include "loudness.h"
#include "nortsong.h"
#include "opentyr.h"
#include "palette.h"
#include "params.h"
#include "player.h"
#include "video.h"

#include <emscripten.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

/* ---- the picture ---------------------------------------------------------------------------------------------------------------------- */

static uint8_t stage[vga_width * vga_height];   /* drawn, not presented yet */
static uint8_t frame[vga_width * vga_height];   /* what the page reads */
static uint8_t frame_pal[256 * 3];              /* 6 bits a part, as the VGA had them and EmuShell reads them */
static int frames;

EMSCRIPTEN_KEEPALIVE uint8_t *wasm_get_fb(void)  { return frame; }
EMSCRIPTEN_KEEPALIVE uint8_t *wasm_get_pal(void) { return frame_pal; }
EMSCRIPTEN_KEEPALIVE int wasm_frames(void)       { return frames; }

void wasm_stage_frame(const SDL_Surface *src)
{
	for (int y = 0; y < vga_height; ++y)
		memcpy(stage + y * vga_width, (const uint8_t *)src->pixels + y * src->pitch, vga_width);
}

void wasm_present_frame(void)
{
	memcpy(frame, stage, sizeof frame);

	for (int i = 0; i < 256; ++i)
	{
		Uint8 r, g, b;
		SDL_GetRGB(rgb_palette[i], main_window_tex_format, &r, &g, &b);
		frame_pal[i * 3 + 0] = r >> 2;
		frame_pal[i * 3 + 1] = g >> 2;
		frame_pal[i * 3 + 2] = b >> 2;
	}
	++frames;

	/* the browser paints and delivers input only between turns of the program: one turn for every frame, also for a frame that was late and waited for nothing */
	emscripten_sleep(0);
}

/* ---- keys and pointer ----------------------------------------------------------------------------------------------------------------- */

enum { IN_KEY, IN_MOTION, IN_BUTTON };
typedef struct { int type, a, b, c, d; } Input;

#define QUEUE 256
static Input queue[QUEUE];
static unsigned head, tail;

static void push(int type, int a, int b, int c, int d)
{
	if (tail - head == QUEUE)
		++head;                              /* a game that does not look for a long while loses the oldest */
	queue[tail++ % QUEUE] = (Input){ type, a, b, c, d };
}

/* PC set-1 scancodes, as EmuShell sends them (without the E0 prefix: the grey keys arrive with the codes of the number pad) */
static const SDL_Scancode set1[0x59] = {
	[0x01] = SDL_SCANCODE_ESCAPE,
	[0x02] = SDL_SCANCODE_1, SDL_SCANCODE_2, SDL_SCANCODE_3, SDL_SCANCODE_4, SDL_SCANCODE_5, SDL_SCANCODE_6, SDL_SCANCODE_7, SDL_SCANCODE_8, SDL_SCANCODE_9, SDL_SCANCODE_0,
	[0x0C] = SDL_SCANCODE_MINUS, SDL_SCANCODE_EQUALS, SDL_SCANCODE_BACKSPACE, SDL_SCANCODE_TAB,
	[0x10] = SDL_SCANCODE_Q, SDL_SCANCODE_W, SDL_SCANCODE_E, SDL_SCANCODE_R, SDL_SCANCODE_T, SDL_SCANCODE_Y, SDL_SCANCODE_U, SDL_SCANCODE_I, SDL_SCANCODE_O, SDL_SCANCODE_P,
	[0x1A] = SDL_SCANCODE_LEFTBRACKET, SDL_SCANCODE_RIGHTBRACKET, SDL_SCANCODE_RETURN, SDL_SCANCODE_LCTRL,
	[0x1E] = SDL_SCANCODE_A, SDL_SCANCODE_S, SDL_SCANCODE_D, SDL_SCANCODE_F, SDL_SCANCODE_G, SDL_SCANCODE_H, SDL_SCANCODE_J, SDL_SCANCODE_K, SDL_SCANCODE_L,
	[0x27] = SDL_SCANCODE_SEMICOLON, SDL_SCANCODE_APOSTROPHE, SDL_SCANCODE_GRAVE, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_BACKSLASH,
	[0x2C] = SDL_SCANCODE_Z, SDL_SCANCODE_X, SDL_SCANCODE_C, SDL_SCANCODE_V, SDL_SCANCODE_B, SDL_SCANCODE_N, SDL_SCANCODE_M,
	[0x33] = SDL_SCANCODE_COMMA, SDL_SCANCODE_PERIOD, SDL_SCANCODE_SLASH, SDL_SCANCODE_RSHIFT, SDL_SCANCODE_KP_MULTIPLY, SDL_SCANCODE_LALT, SDL_SCANCODE_SPACE, SDL_SCANCODE_CAPSLOCK,
	[0x3B] = SDL_SCANCODE_F1, SDL_SCANCODE_F2, SDL_SCANCODE_F3, SDL_SCANCODE_F4, SDL_SCANCODE_F5, SDL_SCANCODE_F6, SDL_SCANCODE_F7, SDL_SCANCODE_F8, SDL_SCANCODE_F9, SDL_SCANCODE_F10,
	[0x45] = SDL_SCANCODE_NUMLOCKCLEAR, SDL_SCANCODE_SCROLLLOCK,
	[0x47] = SDL_SCANCODE_HOME, SDL_SCANCODE_UP, SDL_SCANCODE_PAGEUP, SDL_SCANCODE_KP_MINUS, SDL_SCANCODE_LEFT, SDL_SCANCODE_KP_5, SDL_SCANCODE_RIGHT, SDL_SCANCODE_KP_PLUS,
	[0x4F] = SDL_SCANCODE_END, SDL_SCANCODE_DOWN, SDL_SCANCODE_PAGEDOWN, SDL_SCANCODE_INSERT, SDL_SCANCODE_DELETE,
	[0x56] = SDL_SCANCODE_NONUSBACKSLASH, SDL_SCANCODE_F11, SDL_SCANCODE_F12,
};

/* the characters of a US keyboard, for the names the game lets the player type (the page sends keys, not characters) */
static const char plain[0x39]   = "\0\0" "1234567890-=" "\0\0" "qwertyuiop[]" "\0\0" "asdfghjkl;'`" "\0\\" "zxcvbnm,./";
static const char shifted[0x39] = "\0\0" "!@#$%^&*()_+" "\0\0" "QWERTYUIOP{}" "\0\0" "ASDFGHJKL:\"~" "\0|" "ZXCVBNM<>?";

static Uint8 held[SDL_NUM_SCANCODES];
static int caps;

/* the key's symbol on a US keyboard (SDL_GetKeyFromScancode has a table only with a window) */
static SDL_Keycode symbol(int code, SDL_Scancode scancode)
{
	switch (scancode)
	{
	case SDL_SCANCODE_ESCAPE:    return SDLK_ESCAPE;
	case SDL_SCANCODE_RETURN:    return SDLK_RETURN;
	case SDL_SCANCODE_BACKSPACE: return SDLK_BACKSPACE;
	case SDL_SCANCODE_TAB:       return SDLK_TAB;
	case SDL_SCANCODE_SPACE:     return SDLK_SPACE;
	case SDL_SCANCODE_DELETE:    return SDLK_DELETE;
	default:
		if (code < 0x39 && plain[code] != 0)
			return (SDL_Keycode)plain[code];
		return SDL_SCANCODE_TO_KEYCODE(scancode);
	}
}

static Uint16 modifiers(void)
{
	return (held[SDL_SCANCODE_LSHIFT] ? KMOD_LSHIFT : 0) | (held[SDL_SCANCODE_RSHIFT] ? KMOD_RSHIFT : 0)
	     | (held[SDL_SCANCODE_LCTRL] ? KMOD_LCTRL : 0) | (held[SDL_SCANCODE_LALT] ? KMOD_LALT : 0) | (caps ? KMOD_CAPS : 0);
}

#define CODES (int)(sizeof set1 / sizeof set1[0])
#define BOTH_SIDEKICKS 0x70        /* not a key of the keyboard: the touch button that fires the left and the right sidekick together */

EMSCRIPTEN_KEEPALIVE void wasm_key_event(int code, int down)
{
	if (code == BOTH_SIDEKICKS || (code > 0 && code < CODES && set1[code] != SDL_SCANCODE_UNKNOWN))
		push(IN_KEY, code, down != 0, 0, 0);
}

/* ---- the game's own keys (Setup, Keyboard), for the page's Redefine keyboard keys: action 0..7 as in KeySettingsIndex, keys as set-1 codes, 0 for none -------- */

EMSCRIPTEN_KEEPALIVE int wasm_key_binding(int action)
{
	if (action < 0 || action >= (int)(sizeof keySettings / sizeof keySettings[0]))
		return 0;
	for (int code = 1; code < CODES; ++code)
		if (set1[code] != SDL_SCANCODE_UNKNOWN && set1[code] == keySettings[action])
			return code;
	return 0;                                  /* a key the page cannot send: shown as none */
}

EMSCRIPTEN_KEEPALIVE void wasm_key_bind(int action, int code)
{
	if (action < 0 || action >= (int)(sizeof keySettings / sizeof keySettings[0]))
		return;
	keySettings[action] = (code > 0 && code < CODES) ? set1[code] : SDL_SCANCODE_UNKNOWN;
	saveConfiguration();
}

EMSCRIPTEN_KEEPALIVE void wasm_keys_reset(void)
{
	memcpy(keySettings, defaultKeySettings, sizeof keySettings);
	saveConfiguration();
}

/* Detail Level (1 Low .. 4 Pentium) and Game Speed (1 Slug Mode .. 4 Normal, 5 Turbo) of the in-level menu, for the page's Game section: set as that menu does */
EMSCRIPTEN_KEEPALIVE int wasm_detail(void) { return processorType; }
EMSCRIPTEN_KEEPALIVE int wasm_speed(void)  { return gameSpeed; }

static void apply_detail_and_speed(void)
{
	JE_initProcessorType();
	JE_setNewGameSpeed();
	saveConfiguration();
}

EMSCRIPTEN_KEEPALIVE void wasm_set_detail(int level)
{
	if (level < 1 || level > 4)
		return;
	processorType = (JE_byte)level;
	apply_detail_and_speed();
}

EMSCRIPTEN_KEEPALIVE void wasm_set_speed(int speed)
{
	if (speed < 1 || speed > 5)
		return;
	gameSpeed = (JE_byte)speed;
	apply_detail_and_speed();
}

/* the game's two volumes (Music Volume and Sound Volume of its menus), 0..255, for the page's Sound section: 0 is the music, 1 the effects */
EMSCRIPTEN_KEEPALIVE int wasm_volume(int effects) { return effects ? fxVolume : tyrMusicVolume; }

EMSCRIPTEN_KEEPALIVE void wasm_set_volume(int effects, int volume)
{
	*(effects ? &fxVolume : &tyrMusicVolume) = (JE_word)MIN(MAX(0, volume), 255);
	set_volume(tyrMusicVolume, fxVolume);
	saveConfiguration();
}

/* ---- the page's Gamepad controls: the settings of the game's Joystick screen, for joystick j.  Options: 0 analog axes, 1 sensitivity, 2 threshold.  Actions 0..9 as
 * that screen lists them: up, right, down, left, fire, change fire, left sidekick, right sidekick, menu, pause -------------------------------------------------- */

static int joystick_muted;
int wasm_joystick_muted(void) { return joystick_muted; }
EMSCRIPTEN_KEEPALIVE void wasm_joy_mute(int on) { joystick_muted = on != 0; }

static bool open_pad(int j) { return !ignore_joystick && j >= 0 && j < joysticks && joystick[j].handle != NULL; }

EMSCRIPTEN_KEEPALIVE int wasm_joy_count(void) { return ignore_joystick ? 0 : joysticks; }
EMSCRIPTEN_KEEPALIVE const char *wasm_joy_name(int j) { return open_pad(j) ? SDL_JoystickName(joystick[j].handle) : ""; }

EMSCRIPTEN_KEEPALIVE int wasm_joy_option(int j, int option)
{
	if (!open_pad(j))
		return 0;
	return option == 0 ? joystick[j].analog : option == 1 ? joystick[j].sensitivity : joystick[j].threshold;
}

EMSCRIPTEN_KEEPALIVE void wasm_joy_set_option(int j, int option, int value)
{
	if (!open_pad(j))
		return;
	if (option == 0)
		joystick[j].analog = value != 0;
	else if (option == 1)
		joystick[j].sensitivity = MIN(MAX(0, value), 10);
	else
		joystick[j].threshold = MIN(MAX(0, value), 10);
	saveConfiguration();
}

/* what an action has, as the game writes it: "AX 2-, BTN 13" */
EMSCRIPTEN_KEEPALIVE const char *wasm_joy_assigned(int j, int action)
{
	static char text[32];

	text[0] = '\0';
	if (open_pad(j) && action >= 0 && action < (int)COUNTOF(joystick[j].assignment))
		joystick_assignments_to_string(text, sizeof text, joystick[j].assignment[action]);
	return text;
}

/* an axis (type 1) or a button (type 2) pressed for an action, as the game's screen takes it: the same one again takes it away; else it has the first free place,
 * or the older one goes */
EMSCRIPTEN_KEEPALIVE void wasm_joy_assign(int j, int action, int type, int num, int negative)
{
	if (!open_pad(j) || action < 0 || action >= (int)COUNTOF(joystick[j].assignment) || (type != AXIS && type != BUTTON) || num < 0)
		return;

	const Joystick_assignment given = { .type = (Joystick_assignment_types)type, .num = num, .negative_axis = negative != 0 };
	Joystick_assignment *const slot = joystick[j].assignment[action];
	const int slots = (int)COUNTOF(joystick[j].assignment[action]);

	int free_slot = -1;
	for (int i = slots - 1; i >= 0; --i)
	{
		if (joystick_assignment_cmp(&given, &slot[i]))
		{
			slot[i].type = NONE;
			saveConfiguration();
			return;
		}
		if (slot[i].type == NONE)
			free_slot = i;
	}
	if (free_slot < 0)
	{
		for (int i = 0; i + 1 < slots; ++i)
			slot[i] = slot[i + 1];
		free_slot = slots - 1;
	}
	slot[free_slot] = given;
	saveConfiguration();
}

EMSCRIPTEN_KEEPALIVE void wasm_joy_reset(int j)
{
	if (!open_pad(j))
		return;
	reset_joystick_assignments(j);
	saveConfiguration();
}

/* the page's Export data: the settings and the saved games as they are now, written to their files */
EMSCRIPTEN_KEEPALIVE void wasm_save(void)
{
	saveConfiguration();
	saveSaves();
}

/* the page's Saved Data lists the saved games: slot 1..22 (1-11 one player, 12-22 two players; 11 and 22 are the game's own LAST LEVEL) as
 * "name \t level \t episode \t cash \t second player's cash \t difficulty", or "" for an empty slot */
EMSCRIPTEN_KEEPALIVE const char *wasm_save_slot(int slot)
{
	static char text[96];

	if (slot < 1 || slot > SAVE_FILES_NUM || saveFiles[slot - 1].level == 0)
		return "";

	const JE_SaveFileType *const save = &saveFiles[slot - 1];
	const int difficulty = save->difficulty < COUNTOF(difficultyNameB) ? save->difficulty : 0;

	snprintf(text, sizeof text, "%s\t%s\t%d\t%u\t%u\t%s", save->name, save->levelName, save->episode,
	         (unsigned)save->score, (unsigned)save->score2, difficultyNameB[difficulty]);
	return text;
}

/* where the first player's ship is (tests): y in the high half, x in the low */
EMSCRIPTEN_KEEPALIVE int wasm_ship(void)
{
	return (int)(((unsigned)player[0].y << 16) | ((unsigned)player[0].x & 0xFFFF));
}

/* the first player and the game's modes (tests: the cheats and easter eggs): 0 the ship, 1 the cash, 2 the difficulty, 3 whether it is cheating (then no damage is taken),
 * 4 whether it is SuperTyrian */
EMSCRIPTEN_KEEPALIVE int wasm_player(int what)
{
	const int values[] = { player[0].items.ship, (int)player[0].cash, difficultyLevel, youAreCheating, superTyrian };
	return what >= 0 && what < (int)COUNTOF(values) ? values[what] : -1;
}

/* ---- the page's Game section: secret modes, cheats and easter eggs --------------------------------------------------------------------- */

static int request, titled;
static Uint32 titled_at;
static int god, nort, skip, all_difficulties;

EMSCRIPTEN_KEEPALIVE void wasm_request(int code)
{
	if (code >= 1 && code <= 10)
		request = code;
}

EMSCRIPTEN_KEEPALIVE int wasm_at_title(void) { return titled && SDL_GetTicks() - titled_at < 250; }

void wasm_title_frame(void)
{
	titled = 1;
	titled_at = SDL_GetTicks();
}

int wasm_requested(void) { return request; }

int wasm_take_request(void)
{
	const int taken = request;
	request = 0;
	return taken;
}

EMSCRIPTEN_KEEPALIVE void wasm_set_god(int on)
{
	if (god && !on)
		youAreCheating = false;
	god = on != 0;
}
int wasm_god(void) { return god; }

EMSCRIPTEN_KEEPALIVE void wasm_set_rich(int on) { richMode = on != 0; }                /* a new full game starts with a million (params.c: --loot) */
EMSCRIPTEN_KEEPALIVE void wasm_set_all_difficulties(int on) { all_difficulties = on != 0; }
int wasm_all_difficulties(void) { return all_difficulties; }

/* Game, Easter eggs, Christmas On: the game's Christmas without its question (read as the game starts, with --xmas) */
static int christmas_chosen;
EMSCRIPTEN_KEEPALIVE void wasm_set_christmas(int on) { christmas_chosen = on != 0; }
int wasm_christmas_chosen(void) { return christmas_chosen; }

EMSCRIPTEN_KEEPALIVE void wasm_nort_ship(void)  { nort = 1; }
EMSCRIPTEN_KEEPALIVE void wasm_skip_level(void) { skip = 1; }
int wasm_take_nort(void) { const int taken = nort; nort = 0; return taken; }
int wasm_take_skip(void) { const int taken = skip; skip = 0; return taken; }

/* the names the game has for its secret ships (1..7) and the words that start them at the title screen (0..8: the ships, Destruct, SuperTyrian) */
EMSCRIPTEN_KEEPALIVE const char *wasm_ship_name(int i) { return (i >= 1 && i <= 7) ? superShips[i] : ""; }
EMSCRIPTEN_KEEPALIVE const char *wasm_code_word(int i) { return (i >= 0 && i < HELPTEXT_SPECIALNAME_COUNT) ? specialName[i] : ""; }

/* ---- touch ---------------------------------------------------------------------------------------------------------------------------- */

static int touch_x, touch_y, touch_on;
static Uint32 flown_at, typed_at;
static int flown, typed;

static int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

EMSCRIPTEN_KEEPALIVE void wasm_touch_stick(int x, int y, int on)
{
	touch_x = clampi(x, -8, 8);
	touch_y = clampi(y, -8, 8);
	touch_on = on != 0;
}

/* the page asks whether a level is being flown, and whether a field takes text: said by the game each frame, so it ends a quarter second after the last */
EMSCRIPTEN_KEEPALIVE int wasm_touch_playing(void) { return flown && SDL_GetTicks() - flown_at < 250; }
EMSCRIPTEN_KEEPALIVE int wasm_touch_text(void)    { return typed && SDL_GetTicks() - typed_at < 250; }

void wasm_touch_frame(void)
{
	flown = 1;
	flown_at = SDL_GetTicks();
}

int wasm_touch_move(int *x, int *y)
{
	if (!touch_on)
		return 0;
	*x = touch_x;
	*y = touch_y;
	return 1;
}

void wasm_touch_text_frame(void)
{
	typed = 1;
	typed_at = SDL_GetTicks();
}

/* the pointer: 640x200, as the DOS mouse driver had it in mode 13h, absolute or as a movement; buttons: 1 left, 2 right, 4 middle */
static int mouse_x = 320, mouse_y = 100, mouse_buttons;

EMSCRIPTEN_KEEPALIVE void wasm_pointer_event(int relative, int x, int y, int buttons)
{
	const int dx = relative ? x : x - mouse_x;
	const int dy = relative ? y : y - mouse_y;

	mouse_x = clampi(mouse_x + dx, 0, 639);
	mouse_y = clampi(mouse_y + dy, 0, 199);
	if (dx != 0 || dy != 0)
		push(IN_MOTION, mouse_x, mouse_y, dx, dy);

	const int changed = (buttons & 7) ^ mouse_buttons;
	mouse_buttons = buttons & 7;
	for (int bit = 0; bit < 3; ++bit)
		if (changed & (1 << bit))
			push(IN_BUTTON, bit, (mouse_buttons >> bit) & 1, mouse_x, mouse_y);
}

void wasm_input_pump(void)
{
	static const Uint8 sdl_button[3] = { SDL_BUTTON_LEFT, SDL_BUTTON_RIGHT, SDL_BUTTON_MIDDLE };

	rescan_joysticks();                    /* a gamepad that came or went since the last look */

	while (head != tail)
	{
		const Input in = queue[head++ % QUEUE];
		SDL_Event ev;
		SDL_zero(ev);

		if (in.type == IN_KEY && in.a == BOTH_SIDEKICKS)
		{
			const SDL_Scancode both[2] = { keySettings[KEY_SETTING_LEFT_SIDEKICK], keySettings[KEY_SETTING_RIGHT_SIDEKICK] };
			for (int i = 0; i < 2; ++i)
			{
				SDL_zero(ev);
				ev.type = in.b ? SDL_KEYDOWN : SDL_KEYUP;
				ev.key.state = in.b ? SDL_PRESSED : SDL_RELEASED;
				ev.key.keysym.scancode = both[i];
				ev.key.keysym.sym = SDL_SCANCODE_TO_KEYCODE(both[i]);
				SDL_PushEvent(&ev);
			}
		}
		else if (in.type == IN_KEY)
		{
			const SDL_Scancode scancode = set1[in.a];
			const Uint8 repeat = in.b && held[scancode];
			held[scancode] = (Uint8)in.b;
			if (scancode == SDL_SCANCODE_CAPSLOCK && in.b && !repeat)
				caps = !caps;

			ev.type = in.b ? SDL_KEYDOWN : SDL_KEYUP;
			ev.key.state = in.b ? SDL_PRESSED : SDL_RELEASED;
			ev.key.repeat = repeat;
			ev.key.keysym.scancode = scancode;
			ev.key.keysym.sym = symbol(in.a, scancode);
			ev.key.keysym.mod = modifiers();
			SDL_PushEvent(&ev);

			if (in.b && !held[SDL_SCANCODE_LCTRL] && !held[SDL_SCANCODE_LALT])
			{
				char ch = 0;
				if (in.a == 0x39)
					ch = ' ';
				else if (in.a < 0x39)
				{
					const int upper = held[SDL_SCANCODE_LSHIFT] || held[SDL_SCANCODE_RSHIFT];
					ch = (upper ? shifted : plain)[in.a];
					if (caps && ch >= 'a' && ch <= 'z' && !upper)
						ch -= 'a' - 'A';
				}
				if (ch != 0)
				{
					SDL_zero(ev);
					ev.type = SDL_TEXTINPUT;
					ev.text.text[0] = ch;
					SDL_PushEvent(&ev);
				}
			}
		}
		else if (in.type == IN_MOTION)
		{
			ev.type = SDL_MOUSEMOTION;
			ev.motion.x = in.a;
			ev.motion.y = in.b;
			ev.motion.xrel = in.c;
			ev.motion.yrel = in.d;
			SDL_PushEvent(&ev);
		}
		else
		{
			ev.type = in.b ? SDL_MOUSEBUTTONDOWN : SDL_MOUSEBUTTONUP;
			ev.button.button = sdl_button[in.a];
			ev.button.state = in.b ? SDL_PRESSED : SDL_RELEASED;
			ev.button.x = in.c;
			ev.button.y = in.d;
			SDL_PushEvent(&ev);
		}
	}
}
