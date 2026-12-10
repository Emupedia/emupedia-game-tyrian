// What Tyrian gives the Emupedia Shell (EmuShell, shell/): its name, its About block and the words that speak of the game.  Key remapping from the bar, export and
// import of saves and the touch buttons are the next step (wasm/docs/); until then the game's own Setup menu has its controls.

const ABOUT = `<section class="about-block" data-about="game">
  <img class="about-logo" src="tyrian-icon.png" width="88" height="88" alt="Tyrian">
  <h3>Tyrian</h3>
  <p>A vertically scrolling shoot 'em up for MS-DOS, made by Eclipse Software and published by Epic MegaGames in 1995. You fly Trent Hawkins's fighter against MicroSol, and spend what you earn on the ship between the levels.</p>
  <p>The game was released as freeware in 2004; this is version 2.1, with its data as it was released (<a href="data/LICENSE.txt">licence</a>). The program is OpenTyrian, the open-source form of the game (GPL 2 or later), compiled to WebAssembly. Your saved games and settings stay in this browser.</p>
</section>`;

export function tyrianShell(game) {
  return {
    id: 'tyrian',
    stage: {
      label: 'Tyrian game screen',
      about: ABOUT,
      storageHint: 'This browser would not keep saved games or settings, so they are lost when the tab closes.',
    },
    bar: {
      about: { label: 'About Tyrian', help: 'The game: what it is, who made it, and what this page runs.' },
    },
    forget: { confirm: 'Delete your Tyrian saved games and settings kept in this browser?', clear: () => game.forget() },
  };
}
