// The start of a browser check.  The game plays its publisher's logos before the title screen, about five seconds of them on every load, and a key press ends each one, so the checks
// press a key that no menu takes until the title screen is there.  (Not at the question "Activate Christmas?", which that key does not answer: a check that wants the title screen
// keeps Christmas off.)

/** Waits for the title screen of a page that has loaded the game, past the logos, and then `settle` ms: the title screen fades in, and takes no press meanwhile. */
export async function toTitle(page, { settle = 1200, timeout = 90000 } = {}) {
  const until = Date.now() + timeout;
  for (;;) {
    const at = await page.evaluate(() => {
      const game = window.__tyrian;
      if (!game || !game.running || game.module._wasm_frames() === 0) return 'loading';
      return game.module._wasm_at_title() === 1 ? 'title' : 'logos';
    });
    if (at === 'title') break;
    if (Date.now() > until) throw new Error('the game did not come to its title screen');
    if (at === 'logos') await page.keyboard.press('KeyQ', { delay: 60 });
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(settle);
}
