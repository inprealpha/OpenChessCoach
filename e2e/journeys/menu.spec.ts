// Feature map: Main menu and navigation. A Continue card that follows the Player (an Engine Game
// in progress, or their next Lesson), everything there is to do in five rows (Second chances, Lessons, Puzzles, Play a game, Your games),
// an import prompt while the Player has no games, and Settings and the Player Profile
// as icons in the top right of every screen. A sample Review for a Player with no games yet.
import { type Page } from '@playwright/test';
import { startVerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { connection, expect, setUp, play, resign, square, openSummary, test } from '../fixtures/app.ts';

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' });
const choice = (page: Page, name: string) => menu(page).getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });

/** Everything there is to do, in the menu's order: nothing is a second list behind a first one. */
const THINGS_TO_DO = ['Second chances', 'Lessons', 'Puzzles', 'Play a game', 'Your games'];

test.describe('a Player with no games', () => {
  test.use({ seed: 'empty' });

  test('sees the import prompt and everything there is to do, and nothing else competes with them', async ({ page, app }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await setUp(page);
    await expect(menu(page)).toBeVisible();

    const prompt = menu(page).getByRole('region', { name: 'Import your games' });
    await expect(prompt).toBeVisible();
    await expect(prompt.getByRole('link', { name: 'Import your games' })).toHaveAttribute('href', '#/games/import');
    // One filled button leads: the card's.
    await expect(prompt.getByRole('link', { name: 'Import your games' })).toHaveClass(/secondary/);
    for (const name of THINGS_TO_DO) await expect(choice(page, name)).toBeVisible();
    await expect(menu(page).getByRole('link', { name: 'Import more' })).toHaveCount(0);
    // The next Lesson first, then the things to do, and the import prompt: nothing else.
    const choices = menu(page).getByRole('link');
    const order = [/^Start the Lesson$/, /^Second chances/, /^Lessons/, /^Puzzles/, /^Play a game/, /^Your games/, /^Import your games$/];
    for (const [i, name] of order.entries()) await expect(choices.nth(i)).toHaveAccessibleName(name);
    await expect(page.getByRole('main').getByRole('link')).toHaveCount(7);
    await expect(menu(page).getByRole('region', { name: 'Your next Lesson' })).toBeVisible();

    await prompt.getByRole('link', { name: 'Import your games' }).click();
    await expect(page.getByRole('heading', { name: 'Your games', level: 1 })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Username' })).toBeFocused();
  });

  test('can try a sample Review before importing anything, and trying again opens the same game', async ({ page, app, browser }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await setUp(page);
    // A second device on the menu too, so the sample is tried twice.
    const other = await browser.newPage();
    await other.goto(`${app.url}/#pair=${app.code}`);
    await expect(menu(other)).toBeVisible();

    await menu(page).getByRole('region', { name: 'Import your games' }).getByRole('button', { name: 'Try a sample Review' }).click();
    await expect(page).toHaveURL(/#\/review\/\d+\?view=score$/);
    await expect(page.getByRole('region', { name: 'Move comparison' })).toBeVisible({ timeout: 90_000 });
    // The questions for the Player's own moves aren't asked of a game that isn't theirs.
    await expect(page.getByText('Questions to ask about this move', { exact: true })).toHaveCount(0);
    await expect((await openSummary(page)).getByRole('listitem')).toHaveCount(2);
    const games = await app.rows<{ id: number; player_side: string; source: string }>('games');
    expect(games).toEqual([expect.objectContaining({ player_side: 'white', source: 'sample' })]);
    // Not the Player's game, and its Review says so.
    expect(await app.rows('reviews')).toEqual([expect.objectContaining({ counted: 0 })]);

    await menu(other).getByRole('button', { name: 'Try a sample Review' }).click();
    await expect(other).toHaveURL(new RegExp(`#/review/${games[0]?.id}\\?view=score$`));
    expect(await app.rows('games')).toHaveLength(1);
    await other.close();

    // The sample stays easy to find alongside the invitation to import a game.
    await page.getByRole('link', { name: 'OpenChessCoach' }).click();
    await expect(menu(page)).toBeVisible();
    const prompt = menu(page).getByRole('region', { name: 'Import your games' });
    await expect(prompt.getByRole('link', { name: 'Import your games' })).toBeVisible();
    await expect(menu(page).getByRole('button', { name: 'Try a sample Review' })).toBeVisible();
    await expect(menu(page).getByRole('link', { name: 'Import more' })).toHaveCount(0);
    // Nor did the Player win or lose it.
    await choice(page, 'Your games').getByRole('link', { name: /^Your games/ }).click();
    const row = page.getByRole('table', { name: 'Game list' }).getByRole('row').filter({ hasText: 'ikatsca (sample)' });
    await expect(row).toContainText('Black won');
    await expect(row).not.toContainText(/You (won|lost)/);
  });

  test('the sample Review needs the desktop, like the import it is part of', async ({ page }) => {
    const app = await startVerifyInstance({ seed: 'empty' });
    try {
      await page.goto(`${app.url}/#pair=${app.code}`);
      await setUp(page);
      // Skip saves the Player Profile, then opens the menu: wait for it, or that late step would
      // take the page back to the menu from the game list.
      await expect(menu(page)).toBeVisible();
      // Open the game list once, so this device keeps it (empty) for offline use.
      await page.goto(`${app.url}/#/games`);
      await expect(page.getByText('No games yet', { exact: false })).toBeVisible();
      await page.goto(`${app.url}/#/menu`);
      await expect(menu(page).getByRole('button', { name: 'Try a sample Review' })).toBeEnabled();
      await app.stop();
      await expect(connection(page)).toHaveText(/Desktop offline/);
      await expect(menu(page).getByRole('button', { name: 'Try a sample Review' })).toBeDisabled();
    } finally {
      await app.stop();
    }
  });
});

test('with games, the import prompt and the sample are gone, and Your games has Import more', async ({ paired }) => {
  await expect(choice(paired, 'Your games')).toBeVisible();
  await expect(menu(paired).getByRole('region', { name: 'Import your games' })).toHaveCount(0);
  await expect(menu(paired).getByRole('button', { name: 'Try a sample Review' })).toHaveCount(0);
  const importMore = choice(paired, 'Your games').getByRole('link', { name: 'Import more' });
  await expect(importMore).toBeVisible();

  await choice(paired, 'Your games').getByRole('link', { name: /^Your games/ }).click();
  await expect(paired.getByRole('table', { name: 'Game list' }).getByRole('row')).toHaveCount(2);

  await paired.goBack();
  await importMore.click();
  await expect(paired).toHaveURL(/#\/games\/import$/);
  await expect(paired.getByRole('textbox', { name: 'Username' })).toBeFocused();
});

test('an Engine Game in progress shows on the menu as Continue your game, until it is over', async ({ paired }) => {
  await expect(choice(paired, 'Play a game')).toBeVisible();
  await expect(paired.getByRole('link', { name: 'Continue your game' })).toHaveCount(0);

  await choice(paired, 'Play a game').getByRole('link').click();
  await paired.getByRole('radio', { name: 'About 1200' }).check();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  const moves = paired.getByRole('list', { name: 'Moves' }).getByRole('button');
  for (const [uci, plies] of [['e2e4', 2], ['e4d5', 4]] as const) {
    await play(paired, uci, 'Engine Game board');
    await expect(moves).toHaveCount(plies);
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  }

  await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
  // The Continue card leads the menu, above the things to do.
  const card = menu(paired).getByRole('region', { name: 'Continue' });
  await expect(card.getByRole('link', { name: 'Continue your game' })).toBeVisible();
  await expect(card).toContainText('move 3, you play White');
  expect((await card.boundingBox())!.y).toBeLessThan((await choice(paired, 'Second chances').boundingBox())!.y);
  await card.getByRole('link', { name: 'Continue your game' }).click();
  await expect(moves).toHaveCount(4);

  await resign(paired);
  await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
  await expect(choice(paired, 'Play a game')).toBeVisible();
  await expect(paired.getByRole('link', { name: 'Continue your game' })).toHaveCount(0);
});

/** Puts an Engine Game on the device, as the Engine Game screen keeps it. */
const keepGame = (page: Page, value: unknown) =>
  page.evaluate(
    (v) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('ai-chess-coach', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(v, 'engineGame');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    value,
  );

for (const width of [1280, 390]) {
  test(`at ${width}px, a game left days ago comes after a position that is due, and waits under Play a game`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await expect.poll(async () => (await app.rows('second_chances')).length).toBeGreaterThan(0);
    const kept = (hours: number) => ({ clientId: 'x', playerSide: 'white', strength: 2, moves: ['e2e4', 'e7e5'], grades: [], live: false, startedAt: '2026-10-25T00:00:00.000Z', playedAt: new Date(Date.now() - hours * 3_600_000).toISOString() });
    const carryOn = paired.getByRole('link', { name: 'Continue your game' });
    const due = paired.getByRole('link', { name: 'Choose your move' });

    await keepGame(paired, kept(1));
    await paired.reload();
    await expect(carryOn).toBeVisible();
    await expect(due).toHaveCount(0);

    await keepGame(paired, kept(7 * 24));
    await paired.reload();
    await expect(due).toBeInViewport({ ratio: 1 });
    await expect(carryOn).toHaveCount(0);
    await expect(choice(paired, 'Play a game')).toContainText('Your game waits at move 2.');
    await choice(paired, 'Play a game').getByRole('link').click();
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
  });
}

test('a saved Engine Game that is over on the board, or can’t be replayed, is not offered to continue', async ({ paired, app }) => {
  const errors: string[] = [];
  // WebKit reports a file still on its way when the page reloads as an error of the page.
  paired.on('pageerror', (e) => void (/due to access control checks/.test(e.message) || errors.push(e.message)));
  const keep = (value: unknown) => keepGame(paired, value);
  const game = (over: Record<string, unknown>) => ({ clientId: 'x', playerSide: 'white', strength: 2, moves: ['e2e4'], grades: [], live: false, startedAt: '2026-10-25T00:00:00.000Z', playedAt: new Date().toISOString(), ...over });
  const card = paired.getByRole('region', { name: 'Continue' });

  // A game in progress, as the Engine Game screen keeps it: the menu offers it.
  await keep(game({ playerSide: 'black' }));
  await paired.goto(`${app.url}/#/menu`);
  await paired.reload();
  await expect(card).toContainText('Your Engine Game: move 1, you play Black.');

  for (const saved of [
    // Checkmate on the board, the app closed before the result was saved.
    game({ moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'] }),
    game({ playerSide: 'red' }),
    game({ moves: ['e2e5', 'e7e5'] }),
  ]) {
    await keep(saved);
    await paired.reload();
    await expect(choice(paired, 'Your games').getByRole('link', { name: 'Import more' })).toBeVisible();
    // The menu reads the saved game once it opens; give it the time it took above.
    await paired.waitForTimeout(500);
    await expect(paired.getByRole('link', { name: 'Continue your game' })).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('each thing to do opens in one step; the Board opens from the header', async ({ paired }) => {
  await choice(paired, 'Play a game').getByRole('link').click();
  await expect(paired.getByRole('heading', { name: 'Engine Game', exact: true })).toBeVisible();

  await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
  // A position that is due stands on the card with the day's count, so its row is left out: one place, once.
  const card = menu(paired).getByRole('region', { name: 'Second chance' });
  await expect(card).toContainText('2 to try today', { timeout: 30_000 });
  await expect(choice(paired, 'Second chances')).toHaveCount(0);
  await card.getByRole('link', { name: 'Choose your move' }).click();
  await expect(paired.getByRole('heading', { name: 'Second chances', exact: true, level: 1 })).toBeVisible();
  await paired.goBack();
  for (const name of ['Lessons', 'Puzzles', 'Your games']) {
    await choice(paired, name).getByRole('link', { name: new RegExp(`^${name}`) }).click();
    await expect(paired.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible();
    await paired.goBack();
  }

  // The Board is where games come in, not beside the five.
  await expect(paired.getByRole('banner').getByRole('link', { name: 'Board', exact: true })).toHaveCount(0);
  await choice(paired, 'Your games').getByRole('link', { name: /^Your games/ }).click();
  await paired.getByRole('link', { name: 'open the Board' }).click();
  await expect(paired.getByRole('heading', { name: 'Board', exact: true })).toBeVisible();
  await paired.getByRole('link', { name: 'Games', exact: true }).last().click();
  await expect(paired.getByRole('heading', { name: 'Your games', level: 1 })).toBeVisible();
});

test('an old link to the Learn screen opens the main menu', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/learn`);
  await expect(choice(paired, 'Lessons')).toBeVisible();
});

test('on a desktop the header holds the same places, from the width where they begin', async ({ paired, app }) => {
  for (const width of [821, 844, 1001, 1280]) {
    await paired.setViewportSize({ width, height: 700 });
    await paired.goto(`${app.url}/#/lessons`);
    const places = paired.getByRole('navigation', { name: 'Places' });
    await expect(places.getByRole('link')).toHaveText(['Second chances', 'Lessons', 'Puzzles', 'Play', 'Games']);
    await expect(places.getByRole('link', { name: 'Lessons' })).toHaveAttribute('aria-current', 'page');
    // Nothing in the header runs over its neighbour.
    const boxes = await paired.getByRole('banner').locator('a').evaluateAll((links) => links.map((a) => a.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
    for (const [i, box] of boxes.entries()) if (i) expect(box.left, `${width}px, link ${i}`).toBeGreaterThanOrEqual(boxes[i - 1]!.right);
    expect(await paired.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('each screen names itself in the page title', async ({ paired, app }) => {
  const titles: [string, string][] = [
    ['', 'OpenChessCoach'],
    ['board', 'Board · OpenChessCoach'],
    ['games', 'Your games · OpenChessCoach'],
    // A Review, a Lesson and a set of Puzzles say which, so two open in tabs can be told apart.
    ['review/1', 'Review: bijean vs ikatsca · OpenChessCoach'],
    ['engine-game', 'Engine Game · OpenChessCoach'],
    ['lessons', 'Lessons · OpenChessCoach'],
    ['lesson/italian-game', 'Lesson: Italian Game · OpenChessCoach'],
    ['lesson/pins', 'Lesson: Pins · OpenChessCoach'],
    ['lesson/nope', 'Lesson · OpenChessCoach'],
    ['puzzles', 'Puzzles · OpenChessCoach'],
    ['puzzles/forks', 'Puzzles: Forks · OpenChessCoach'],
    ['settings', 'Settings · OpenChessCoach'],
    ['profile', 'Player Profile · OpenChessCoach'],
    // An address that names no screen shows the menu, whatever it is called.
    ['nonsense', 'OpenChessCoach'],
    ['constructor', 'OpenChessCoach'],
    ['toString', 'OpenChessCoach'],
    ['__proto__', 'OpenChessCoach'],
  ];
  for (const [route, title] of titles) {
    await paired.goto(`${app.url}/#/${route}`);
    await expect(paired).toHaveTitle(title);
  }
});

test('no card starts or ends with a blank band', async ({ paired, app }) => {
  for (const route of ['', 'games', 'engine-game', 'settings', 'profile', 'first-run']) {
    await paired.goto(`${app.url}/#/${route}`);
    // On the lists, rows are separated by rules. Require them to render and
    // check the same spacing there and on every section and card.
    const rows = paired.getByRole('main').locator('.menu a.main, .games form, .engine-game form.setup:visible, .columns section:visible, .first-run > :not(header):visible, .card:visible');
    await expect(rows.first()).toBeVisible();
    // The card's padding is its spacing: the first and last things shown in it add no margin of their own.
    const extra = await rows.evaluateAll((cards) =>
      cards.flatMap((card) => {
        const shown = [...card.children].filter((el) => el.getClientRects().length > 0 && !el.classList.contains('visually-hidden'));
        const first = shown[0];
        const last = shown[shown.length - 1];
        const out: string[] = [];
        if (first && getComputedStyle(first).marginTop !== '0px') out.push(`${first.tagName} at the top: ${first.textContent?.trim().slice(0, 30)}`);
        if (last && getComputedStyle(last).marginBottom !== '0px') out.push(`${last.tagName} at the bottom: ${last.textContent?.trim().slice(0, 30)}`);
        return out;
      }),
    );
    expect(extra, `#/${route}`).toEqual([]);
  }
});

test('Settings and the Player Profile open from the icons in the top right of every screen but the Review, which has its own', async ({ paired, app }) => {
  const banner = paired.getByRole('banner');
  for (const route of ['', 'second-chances', 'lessons', 'puzzles', 'games', 'engine-game', 'board', 'lesson/italian-game', 'settings', 'profile']) {
    await paired.goto(`${app.url}/#/${route}`);
    await banner.getByRole('link', { name: 'Settings' }).click();
    await expect(paired.getByRole('heading', { name: 'Settings', exact: true, level: 1 })).toBeVisible();
    await expect(banner.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');

    await paired.goto(`${app.url}/#/${route}`);
    await banner.getByRole('link', { name: 'Player Profile' }).click();
    await expect(paired.getByRole('heading', { name: 'Player Profile', exact: true, level: 1 })).toBeVisible();
  }
});

test('How you play has its name in a desktop’s header, and leads there from the games on every size', async ({ paired, app }) => {
  await expect(paired.getByRole('banner').getByText('How you play', { exact: true })).toBeVisible();
  for (const width of [1280, 390]) {
    await paired.setViewportSize({ width, height: 664 });
    await paired.goto(`${app.url}/#/games`);
    await paired.getByRole('main').getByRole('link', { name: 'How you play', exact: true }).click();
    // Without scrolling: the level and the account come after it.
    await expect(paired.getByRole('heading', { name: 'How you play' })).toBeInViewport({ ratio: 1 });
  }
});

test('Settings offer the source code, as the AGPL of the Maia-3 model asks', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/settings`);
  const about = paired.getByRole('region', { name: 'About' });
  await expect(about.getByRole('link', { name: 'Source code' })).toHaveAttribute('href', 'https://github.com/inprealpha/OpenChessCoach');
  await expect(about.getByRole('link', { name: 'Third-party notices' })).toHaveAttribute('href', /THIRD_PARTY_NOTICES\.md$/);
  await expect(about).toContainText('GNU AGPL');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('from the smallest menu I can play, turn sideways and navigate back', async ({ paired }) => {
    await paired.setViewportSize({ width: 320, height: 568 });
    await expect(menu(paired).getByRole('link', { name: 'Choose your move' })).toBeInViewport({ ratio: 1, timeout: 30_000 });
    for (const name of THINGS_TO_DO.slice(1)) {
      await expect(choice(paired, name)).toBeInViewport({ ratio: 1 });
    }
    for (const description of ['Find the move in a real game.', 'At your level, or like somebody you know.', '1 game so far.']) {
      await expect(menu(paired).getByText(description, { exact: true })).toBeInViewport({ ratio: 1 });
    }
    const importMore = menu(paired).getByRole('link', { name: 'Import more' });
    expect((await importMore.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await importMore.tap();
    await paired.getByRole('link', { name: 'open the Board' }).tap();
    await square(paired, 'e2').tap();
    await square(paired, 'e4').tap();
    await expect(paired.getByRole('list', { name: 'Moves' })).toContainText('e4');
    await paired.setViewportSize({ width: 812, height: 375 });
    await expect(paired.getByRole('group', { name: 'Chess board' })).toBeInViewport({ ratio: 1 });
    await expect(paired.getByLabel('Your Why Question')).toBeInViewport({ ratio: 1 });
    const nav = paired.getByRole('button', { name: 'Board options', exact: true });
    await nav.tap();
    await expect(paired.getByRole('menuitem', { name: 'Settings' })).toBeInViewport({ ratio: 1 });
    await paired.keyboard.press('Escape');
    await expect(nav).toBeFocused();
    await expect(nav).toHaveAttribute('aria-expanded', 'false');
    await nav.tap();
    await paired.getByRole('menuitem', { name: 'Settings' }).tap();
    await expect(paired.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await paired.goBack();
    await expect(nav).toHaveAttribute('aria-expanded', 'false');
    await nav.tap();
    await paired.getByRole('menuitem', { name: 'Main menu' }).tap();
    await expect(menu(paired)).toBeVisible();
  });

  test('the icons and the things to do fit without scrolling sideways', async ({ paired }) => {
    const banner = paired.getByRole('banner');
    await expect(banner.getByRole('link', { name: 'Settings' })).toBeInViewport();
    await expect(banner.getByRole('link', { name: 'Player Profile' })).toBeInViewport();
    await expect(choice(paired, 'Your games')).toBeInViewport({ ratio: 1 });
    expect(await paired.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test('on a phone, Back to Settings returns to the place the Player had scrolled to, once the settings have loaded', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 664 });
  await paired.goto(`${app.url}/#/settings`);
  const about = paired.getByRole('region', { name: 'About' });
  await expect(paired.getByRole('region', { name: 'Pairing' })).toBeVisible();
  await about.scrollIntoViewIfNeeded();
  const y = await paired.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(500);
  // Leave from where the Player is. A click on the header's link would first scroll the page to the
  // top, as a Player reaching for it would, and that is then the place Back returns to.
  await paired.evaluate(() => (location.hash = '#/profile'));
  await expect(paired.getByRole('heading', { name: 'Player Profile', level: 1 })).toBeVisible();
  await paired.goBack();
  await expect(paired.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect.poll(() => paired.evaluate(() => scrollY)).toBe(y);
});

test('Back returns to the place the Player left a screen at, even when they left before their last scroll was heard', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 664 });
  await paired.goto(`${app.url}/#/settings`);
  await expect(paired.getByRole('region', { name: 'Pairing' })).toBeVisible();
  // Scroll and open the Player Profile in one go, before the browser delivers the scroll event, as a
  // slow phone (or a busy CI runner) can: the router must keep the place of the step it leaves.
  const y = await paired.evaluate(() => {
    scrollTo(0, 900);
    history.pushState(null, '', '#/profile');
    dispatchEvent(new HashChangeEvent('hashchange'));
    return 900;
  });
  await expect(paired.getByRole('heading', { name: 'Player Profile', level: 1 })).toBeVisible();
  await paired.goBack();
  await expect(paired.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect.poll(() => paired.evaluate(() => scrollY)).toBe(y);
});

test('Settings lets the Player switch between Claude, Codex, Pi and OpenCode, and offers a Coach quality where it knows the models', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/settings`);
  const backendCard = paired.getByRole('group', { name: 'Choose a Coach' });
  const qualityCard = paired.getByRole('group', { name: 'Coach quality' });
  await expect(backendCard).toBeVisible();
  await expect(backendCard.getByRole('radio', { name: /^Claude/ })).toBeChecked();
  await qualityCard.getByRole('radio', { name: /^Thrifty/ }).check();
  await expect(qualityCard.getByRole('status')).toHaveText('Saved.');

  // Codex lists models like Claude's three. They are chosen apart from Claude's, and the owner's own comes first.
  await backendCard.getByRole('radio', { name: /^Codex/ }).check();
  await expect(qualityCard.getByRole('radio')).toHaveCount(4);
  await expect(qualityCard.getByRole('radio', { name: /^Your own default/ })).toBeChecked();
  await expect(qualityCard).toContainText('We haven’t tested them as your Coach.');
  await qualityCard.getByRole('radio', { name: /^Best \(recommended\).*gpt-6\.3-astra for everything\.$/ }).check();
  await expect(qualityCard.getByRole('status')).toHaveText('Saved.');
  expect(await app.rows<{ key: string; value: string }>('settings')).toContainEqual({ key: 'otherQuality', value: '"best"' });

  // Without such a list a Coach runs on its own default model.
  for (const [name, model] of [['OpenCode', 'Uses your OpenCode default model.'], ['Pi', 'Uses your Pi default model.']] as const) {
    const choice = backendCard.getByRole('radio', { name: new RegExp(`^${name}`) });
    await choice.check();
    await expect(backendCard.getByText('Saved.')).toBeVisible();
    await expect(qualityCard).toHaveCount(0);
    const option = backendCard.locator('label').filter({ hasText: model });
    await expect(option.getByRole('radio')).toBeChecked();
  }

  // Persisted in the desktop database and survives a reload.
  const rows = await app.rows<{ key: string; value: string }>('settings');
  const providerRow = rows.find((r) => r.key === 'coachProvider');
  expect(JSON.parse(providerRow?.value ?? 'null')).toBe('pi');
  await paired.reload();
  await expect(paired.getByRole('group', { name: 'Choose a Coach' }).getByRole('radio', { name: /^Pi/ })).toBeChecked();

  await backendCard.getByRole('radio', { name: /^Coach off/ }).check();
  await expect(qualityCard).toHaveCount(0);
  await paired.goto(`${app.url}/#/board`);
  await paired.getByRole('link', { name: 'Settings for the Coach' }).click();
  await backendCard.getByRole('radio', { name: /^Claude/ }).check();
  await expect(qualityCard.getByRole('radio', { name: /^Thrifty/ })).toBeChecked();
});
