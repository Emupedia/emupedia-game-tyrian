// The rows of Gamepad controls in the game bar (Controls): the settings of the game's own Joystick screen (Options, Joystick), on the same values, so that the two
// screens agree.  `game` is host.js's: pads() the names of the gamepads the game has open; padOption(j, i) and setPadOption(j, i, v), where i is 0 analog axes,
// 1 sensitivity, 2 threshold; padAssigned(j, action) as the game writes it ("AX 2-, BTN 13"); padAssign(j, action, type, number, negative); padReset(j); and
// padMute(on), which keeps the game from acting on the gamepads while a button is waited for here.

// the actions in the order the game's screen lists them
const ACTIONS = [
  ['Up', 'up', 'Flies the ship up, and goes up in the menus.'],
  ['Right', 'right', 'Flies the ship right.'],
  ['Down', 'down', 'Flies the ship down, and goes down in the menus.'],
  ['Left', 'left', 'Flies the ship left.'],
  ['Fire', 'target', 'Fires the guns: hold it. In the menus it chooses.'],
  ['Change fire', 'repeat', 'Switches the rear weapon between its two ways of firing. In the menus it goes back.'],
  ['Left sidekick', 'rocket', 'Fires the sidekick on the left.'],
  ['Right sidekick', 'rocket', 'Fires the sidekick on the right.'],
  ['Menu', 'list', 'The game\'s menu in a level. In the menus it chooses.'],
  ['Pause', 'stopwatch', 'Pauses a level. In the menus it goes back.'],
];

// the names of a gamepad whose layout the browser knows (the "standard" one)
const BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L-stick press', 'R-stick press', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'Home'];
const AXES = [['Stick ←', 'Stick →'], ['Stick ↑', 'Stick ↓'], ['R-stick ←', 'R-stick →'], ['R-stick ↑', 'R-stick ↓']];

/** The game's "AX 2-, BTN 13" in the names of the buttons; a gamepad of another layout keeps the numbers. */
export function describePad(codes, standard) {
  return codes.split(',').map((code) => code.trim()).filter(Boolean).map((code) => {
    const button = /^BTN (\d+)$/.exec(code), axis = /^AX (\d+)([+-])$/.exec(code);
    if (button) return (standard && BUTTONS[button[1] - 1]) || `Button ${button[1]}`;
    if (axis) return (standard && AXES[axis[1] - 1]?.[axis[2] === '+' ? 1 : 0]) || `Axis ${axis[1]}${axis[2]}`;
    return code;
  }).join(', ');
}

const connected = () => [...(navigator.getGamepads?.() ?? [])].filter(Boolean);
// the browser's gamepads that are the game's joystick of that name (the game has the first 63 letters of it)
const named = (name) => { const all = connected(), same = all.filter((p) => p.id.slice(0, 63).trim() === name); return same.length ? same : all; };

export function gamepadRows(game) {
  let chosen = 0, waiting = null, shown = null;        // waiting: the action a button is waited for; shown: the shell's ui of the last drawing

  const stop = () => {
    if (!waiting) return;
    clearInterval(waiting.timer);
    removeEventListener('keydown', waiting.onKey, true);
    waiting = null;
    game.padMute(false);
    shown?.render();
  };

  // waits for a button, or a stick pushed most of the way, then for it to be let go, so that the game does not take the same press as its own
  function listen(j, action, name) {
    const again = waiting?.action === action;
    stop();
    if (again) return;
    const before = new Map(named(name).map((p) => [p.index, { buttons: p.buttons.map((b) => b.pressed), axes: [...p.axes] }]));
    const started = performance.now();
    let held = null;
    const look = () => {
      const pads = named(name);
      if (held) {                                       // given: wait for the release
        const p = pads.find((x) => x.index === held.index);
        if (!p || (held.type === 2 ? !p.buttons[held.num]?.pressed : Math.abs(p.axes[held.num] - held.rest) < 0.4)) stop();
        return;
      }
      if (performance.now() - started > 8000) { stop(); return; }
      for (const p of pads) {
        const was = before.get(p.index) ?? { buttons: [], axes: p.axes.map(() => 0) };
        for (let i = 0; i < p.buttons.length && !held; i++) {
          if (!p.buttons[i].pressed) was.buttons[i] = false;
          else if (!was.buttons[i]) held = { index: p.index, type: 2, num: i, negative: false };
        }
        for (let i = 0; i < p.axes.length && !held; i++) {
          const rest = was.axes[i] ?? 0;
          if (Math.abs(p.axes[i] - rest) > 0.66) held = { index: p.index, type: 1, num: i, negative: p.axes[i] < rest, rest };
        }
        if (held) { game.padAssign(j, action, held.type, held.num, held.negative); shown?.render(); return; }
      }
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); } };
    addEventListener('keydown', onKey, true);
    game.padMute(true);
    waiting = { action, onKey, timer: setInterval(look, 30) };
    shown?.render();
  }

  // a gamepad that comes or goes while the list is up: draw it again once the game has seen it too
  for (const event of ['gamepadconnected', 'gamepaddisconnected']) addEventListener(event, () => setTimeout(() => shown?.render(), 400));

  return (d, ui) => {
    shown = ui;
    const pads = game.running() ? game.pads() : [];
    if (!pads.length) {
      d.push({ kind: 'note', info: true, label: game.running() ? 'No gamepad yet: connect one and press a button on it.' : 'The game has not started yet.' });
      return d;
    }
    const j = Math.min(chosen, pads.length - 1), name = pads[j];
    const standard = named(name)[0]?.mapping === 'standard';
    if (pads.length > 1) {
      d.push(ui.choiceRow({
        label: 'Gamepad', value: name, help: 'Which of the gamepads the rows below are for.',
        choices: () => pads.map((label, i) => ({ label, help: 'The rows below are for this one.', checked: i === j, set: () => { chosen = i; } })),
      }));
    } else d.push({ kind: 'grp', label: name.replace(/\s*\((?:STANDARD GAMEPAD )?[^()]*Vendor:[^()]*\)\s*$/i, '') || name });
    const analog = game.padOption(j, 0) === 1;
    d.push({
      kind: 'toggle', label: 'Analog axes', icon: 'joystick', value: analog ? 'On' : 'Off',
      help: 'On: the ship moves by how far the stick is pushed. Off: past half way it moves as the arrow keys move it.',
      act: () => { game.setPadOption(j, 0, analog ? 0 : 1); ui.render(); },
    });
    if (analog) {
      for (const [label, icon, i, help] of [['Sensitivity', 'gauge', 1, 'How fast the ship moves for a push of the stick: 0 to 10.'], ['Threshold', 'contrast', 2, 'How far the stick has to be pushed before the ship moves: 0 to 10.']]) {
        d.push({ kind: 'range', label, icon, min: 0, max: 10, step: 1, dflt: 5, live: true, help, fmt: (v) => String(v), get: () => game.padOption(j, i), set: (v) => game.setPadOption(j, i, v) });
      }
    }
    d.push({ kind: 'grp', label: 'Buttons and sticks' });
    ACTIONS.forEach(([label, icon, help], action) => {
      const listening = waiting?.action === action;
      d.push({
        kind: 'action', label, icon, listening, value: listening ? 'Press…' : describePad(game.padAssigned(j, action), standard) || 'none',
        help: `${help} Click, then press a button or push a stick: a new one is added (two at most), one that is there already is taken away. Esc cancels.`,
        act: () => listen(j, action, name),
      });
    });
    d.push({ kind: 'sep' });
    d.push({ kind: 'action', label: 'Reset the gamepad', icon: 'reset', help: 'The game\'s Reset to Defaults: these settings as they were at first.', act: () => { stop(); game.padReset(j); ui.render(); } });
    return d;
  };
}
