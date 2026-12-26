// Chrome on Linux can lock up for good while a screen that is just opening asks the system for a font:
// the system's answer waits for a worker, and every worker waits for the page. The Board did so about
// once in 1,300 openings, and then no click landed. So the app draws all it says in its own fonts.
import type { Page } from '@playwright/test';
import { board, expect, play, test } from '../fixtures/app.ts';

/** Each piece of text drawn in a font of the system, and the font. */
async function inSystemFonts(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('DOM.enable');
  await devtools.send('CSS.enable');
  const { root } = await devtools.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await devtools.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'body *' });
  const found: string[] = [];
  for (const nodeId of nodeIds) {
    // What left the page meanwhile is no longer drawn.
    const { fonts } = await devtools.send('CSS.getPlatformFontsForNode', { nodeId }).catch(() => ({ fonts: [] }));
    const system = fonts.filter((f) => !f.isCustomFont).map((f) => f.familyName);
    if (system.length) found.push(`${system.join(', ')}: ${(await devtools.send('DOM.getOuterHTML', { nodeId }).catch(() => ({ outerHTML: 'gone' }))).outerHTML.slice(0, 200)}`);
  }
  await devtools.detach();
  return found;
}

for (const viewport of [{ width: 1200, height: 900 }, { width: 390, height: 844 }]) {
  test(`every screen is drawn in the app's own fonts at ${viewport.width} px`, async ({ paired: page, app, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium says which fonts it drew with');
    await page.setViewportSize(viewport);
    for (const [route, shows] of [
      ['', page.getByRole('navigation', { name: 'Main menu' })],
      ['puzzles', page.getByRole('button', { name: 'Hint' })],
      ['lessons', page.locator('a[href*="#/lesson/"]').first()],
      ['games', page.getByRole('table', { name: 'Game list' })],
      ['engine-game', page.getByRole('button', { name: 'Start the Engine Game' })],
      ['board', board(page)],
    ] as const) {
      await page.goto(`${app.url}/#/${route}`);
      await expect(shows).toBeVisible();
      expect(await inSystemFonts(page), `#/${route}`).toEqual([]);
    }
    // A move brings its Grade, the Engine's lines and the Coach's words.
    await play(page, 'f2f3');
    await expect(page.getByRole('img', { name: /Inaccuracy|Mistake|Good|Blunder/ }).first()).toBeVisible();
    expect(await inSystemFonts(page), 'after a move').toEqual([]);
  });
}
