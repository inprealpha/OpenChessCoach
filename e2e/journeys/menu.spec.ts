// Feature map: Main menu and navigation. A Continue card that follows the Player (an Engine Game
// in progress, or their next Lesson), three equal choices (Learn, Play a game, Review your games),
// an import prompt while the Player has no games, and the Board, Settings and the Player Profile
// as icons in the top right of every screen. A sample Review for a Player with no games yet.
import { type Page } from '@playwright/test';
import { startVerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { connection, expect, phoneLater, play, resign, square, openSummary, test } from '../fixtures/app.ts';

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' });
const choice = (page: Page, name: string) => menu(page).getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });

test.describe('a Player with no games', () => {
  test.use({ seed: 'empty' });

  test('sees the import prompt and the three big choices, and nothing else competes with them', async ({ page, app }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await phoneLater(page);
    await page.getByRole('button', { name: 'Skip to the main menu' }).click();
    await expect(menu(page)).toBeVisible();

    const prompt = menu(page).getByRole('region', { name: 'Import your games' });
    await expect(prompt).toBeVisible();
    await expect(prompt.getByRole('link', { name: 'Import your games' })).toHaveAttribute('href', '#/games/import');
    for (const name of ['Review your games', 'Play a game', 'Learn']) await expect(choice(page, name)).toBeVisible();
    await expect(menu(page).getByRole('link', { name: 'Import more' })).toHaveCount(0);
    // The next Lesson first, then the three choices, Learn first, and the import prompt: nothing else.
    const choices = menu(page).getByRole('link');
    const order = [/^Start the Lesson$/, /^Learn/, /^Play a game/, /^Review your games/, /^Import your games$/];
    for (const [i, name] of order.entries()) await expect(choices.nth(i)).toHaveAccessibleName(name);
    await expect(page.getByRole('main').getByRole('link')).toHaveCount(5);
    await expect(menu(page).getByRole('region', { name: 'Your next Lesson' })).toBeVisible();

    await prompt.getByRole('link', { name: 'Import your games' }).click();
    await expect(page.getByRole('heading', { name: 'Imported Games and Reviews' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Username' })).toBeFocused();
  });

  test('can try a sample Review before importing anything, and trying again opens the same game', async ({ page, app, browser }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await phoneLater(page);
    await page.getByRole('button', { name: 'Skip to the main menu' }).click();
    // A second device on the menu too, so the sample is tried twice.
    const other = await browser.newPage();
    await other.goto(`${app.url}/#pair=${app.code}`);
    await expect(menu(other)).toBeVisible();

    await menu(page).getByRole('region', { name: 'Import your games' }).getByRole('button', { name: 'Try a sample Review' }).click();
    await expect(page).toHaveURL(/#\/review\/\d+\?view=score$/);
    await expect(page.getByText('You lost with White', { exact: false })).toBeVisible();
    await expect(page.getByRole('note')).toHaveText('A sample game: it doesn’t count towards your Player Profile.');
    await page.getByRole('button', { name: 'Start the Review' }).click();
    await expect(page.getByRole('region', { name: 'Move comparison' })).toBeVisible({ timeout: 90_000 });
    // The questions for the Player's own moves aren't asked of a game that isn't theirs.
    await expect(page.getByText('Questions to ask about this move', { exact: true })).toHaveCount(0);
    await expect((await openSummary(page)).getByRole('listitem')).toHaveCount(4);
    const games = await app.rows<{ id: number; player_side: string; source: string }>('games');
    expect(games).toEqual([expect.objectContaining({ player_side: 'white', source: 'sample' })]);
    // Not the Player's game: its Move Grades stay out of the Player Profile.
    expect(await app.rows('grade_counts')).toEqual([]);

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
    await choice(page, 'Review your games').getByRole('link', { name: /^Review your games/ }).click();
    const row = page.getByRole('table', { name: 'Game list' }).getByRole('row').filter({ hasText: 'ikatsca (sample)' });
    await expect(row).toContainText('Black won');
    await expect(row).not.toContainText(/You (won|lost)/);
  });

  test('the sample Review needs the desktop, like the import it is part of', async ({ page }) => {
    const app = await startVerifyInstance({ seed: 'empty' });
    try {
      await page.goto(`${app.url}/#pair=${app.code}`);
      await phoneLater(page);
      await page.getByRole('button', { name: 'Skip to the main menu' }).click();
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

  test('the first-run screen’s suggested start opens the Lessons', async ({ page, app }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await phoneLater(page);
    await page.getByRole('button', { name: 'Start with the Lessons' }).click();
    await expect(page.getByRole('heading', { name: 'Lessons', exact: true })).toBeVisible();
    await expect(page).toHaveURL(/#\/lessons$/);
  });
});

test('with games, the import prompt is gone and Review your games has Import more', async ({ paired }) => {
  await expect(choice(paired, 'Review your games')).toBeVisible();
  await expect(menu(paired).getByRole('region', { name: 'Import your games' })).toHaveCount(0);
  const importMore = choice(paired, 'Review your games').getByRole('link', { name: 'Import more' });
  await expect(importMore).toBeVisible();

  await choice(paired, 'Review your games').getByRole('link', { name: /^Review your games/ }).click();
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
  // The Continue card leads the menu, above the three choices.
  const card = menu(paired).getByRole('region', { name: 'Continue' });
  await expect(card.getByRole('link', { name: 'Continue your game' })).toBeVisible();
  await expect(card).toContainText('move 3, you play White');
  expect((await card.boundingBox())!.y).toBeLessThan((await choice(paired, 'Learn').boundingBox())!.y);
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
  paired.on('pageerror', (e) => errors.push(e.message));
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
    await expect(choice(paired, 'Review your games').getByRole('link', { name: 'Import more' })).toBeVisible();
    // The menu reads the saved game once it opens; give it the time it took above.
    await paired.waitForTimeout(500);
    await expect(paired.getByRole('link', { name: 'Continue your game' })).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('Play a game opens an Engine Game; Learn offers Lessons and Puzzles; the Board opens from the header', async ({ paired }) => {
  await choice(paired, 'Play a game').getByRole('link').click();
  await expect(paired.getByRole('heading', { name: 'Engine Game', exact: true })).toBeVisible();

  await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
  await choice(paired, 'Learn').getByRole('link').click();
  await expect(paired.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
  const learn = paired.getByRole('navigation', { name: 'Learn' });
  await learn.getByRole('link', { name: /^Lessons/ }).click();
  await expect(paired.getByRole('heading', { name: 'Lessons', exact: true })).toBeVisible();
  await paired.goBack();
  await learn.getByRole('link', { name: /^Puzzles/ }).click();
  await expect(paired.getByRole('heading', { name: 'Puzzles', exact: true })).toBeVisible();

  await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
  await paired.getByRole('banner').getByRole('link', { name: 'Board', exact: true }).click();
  await expect(paired.getByRole('heading', { name: 'Board', exact: true })).toBeVisible();
});

test('each screen names itself in the page title', async ({ paired, app }) => {
  const titles: [string, string][] = [
    ['', 'OpenChessCoach'],
    ['board', 'Board · OpenChessCoach'],
    ['games', 'Your games · OpenChessCoach'],
    // A Review, a Lesson and a set of Puzzles say which, so two open in tabs can be told apart.
    ['review/1', 'Review: bijean vs ikatsca · OpenChessCoach'],
    ['engine-game', 'Engine Game · OpenChessCoach'],
    ['learn', 'Learn · OpenChessCoach'],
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
  for (const route of ['', 'games', 'engine-game', 'learn', 'settings', 'profile', 'first-run']) {
    await paired.goto(`${app.url}/#/${route}`);
    // On the lists, rows are separated by rules. Require them to render and
    // check the same spacing there and on every remaining card.
    const rows = paired.getByRole('main').locator('.menu a.main, .learn a.entry, .games form, .engine-game form.setup:visible, .card:visible');
    await expect(rows.first()).toBeVisible();
    // The card's padding is its spacing: the first and last things shown in it add no margin of their own.
    const extra = await rows.evaluateAll((cards) =>
      cards.flatMap((card) => {
        const shown = [...card.children].filter((el) => el.getClientRects().length > 0);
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
  for (const route of ['', 'learn', 'lessons', 'puzzles', 'games', 'engine-game', 'board', 'lesson/italian-game', 'settings', 'profile']) {
    await paired.goto(`${app.url}/#/${route}`);
    await banner.getByRole('link', { name: 'Settings' }).click();
    await expect(paired.getByRole('heading', { name: 'Settings', exact: true, level: 1 })).toBeVisible();
    await expect(banner.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');

    await paired.goto(`${app.url}/#/${route}`);
    await banner.getByRole('link', { name: 'Player Profile' }).click();
    await expect(paired.getByRole('heading', { name: 'Player Profile', exact: true, level: 1 })).toBeVisible();
  }
});

test('Settings offer the source code, as the AGPL of the Maia-3 model asks (ADR 0011)', async ({ paired, app }) => {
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
    for (const name of ['Learn', 'Play a game', 'Review your games']) {
      await expect(choice(paired, name)).toBeInViewport({ ratio: 1 });
    }
    for (const description of ['Your own games, a course and Puzzles.', 'Play the Engine at your level.', 'Study one move at a time.']) {
      await expect(menu(paired).getByText(description, { exact: true })).toBeInViewport({ ratio: 1 });
    }
    const importMore = menu(paired).getByRole('link', { name: 'Import more' });
    expect((await importMore.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await paired.getByRole('banner').getByRole('link', { name: 'Board' }).tap();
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

  test('the icons and the three choices fit without scrolling sideways', async ({ paired }) => {
    const banner = paired.getByRole('banner');
    await expect(banner.getByRole('link', { name: 'Settings' })).toBeInViewport();
    await expect(banner.getByRole('link', { name: 'Player Profile' })).toBeInViewport();
    await expect(choice(paired, 'Learn')).toBeVisible();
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

test('Settings lets the Player switch between Claude, Codex, Pi and OpenCode Coach backends and updates presets and Think deeper notice', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/settings`);
  const backendCard = paired.getByRole('group', { name: 'Coach backend' });
  await expect(backendCard).toBeVisible();
  await expect(backendCard.getByRole('radio', { name: /^Claude/ })).toBeChecked();
  await paired.getByRole('radio', { name: /^Thrifty/ }).check();
  await expect(paired.getByTestId('think-deeper-haiku')).toBeVisible();

  // Switch to Codex: model presets update to a single Default option (no misleading Thrifty/Balanced) and Think deeper shows the unsupported notice.
  await backendCard.getByRole('radio', { name: /^Codex/ }).check();
  await expect(backendCard.getByText('Saved.')).toBeVisible();
  const qualityCard = paired.getByRole('group', { name: 'Coach quality' });
  await expect(qualityCard).toContainText('Codex default');
  await expect(qualityCard.getByRole('radio', { name: /^Default/ })).toBeChecked();
  await expect(qualityCard.getByRole('radio', { name: /^Thrifty/ })).toHaveCount(0);
  await expect(paired.getByTestId('think-deeper-unsupported')).toContainText('Codex does not support Think deeper Engine questions yet');

  // Switch to OpenCode: presets update to OpenCode default/free Zen copy and Think deeper shows unsupported notice.
  await backendCard.getByRole('radio', { name: /^OpenCode/ }).check();
  await expect(qualityCard).toContainText('OpenCode default');
  await expect(qualityCard.getByRole('radio', { name: /^Default/ })).toBeChecked();
  await expect(paired.getByTestId('think-deeper-unsupported')).toContainText('OpenCode does not support Think deeper Engine questions yet');

  // Switch to Pi: Pi supports Think deeper, so the unsupported notice disappears and Pi default shows.
  await backendCard.getByRole('radio', { name: /^Pi/ }).check();
  await expect(qualityCard).toContainText('Pi default');
  await expect(qualityCard.getByRole('radio', { name: /^Default/ })).toBeChecked();
  await expect(paired.getByTestId('think-deeper-unsupported')).toHaveCount(0);

  // Persisted in the desktop database and survives a reload.
  const rows = await app.rows<{ key: string; value: string }>('settings');
  const providerRow = rows.find((r) => r.key === 'coachProvider');
  expect(JSON.parse(providerRow?.value ?? 'null')).toBe('pi');
  await paired.reload();
  await expect(paired.getByRole('group', { name: 'Coach backend' }).getByRole('radio', { name: /^Pi/ })).toBeChecked();

  await backendCard.getByRole('radio', { name: /^Coach off/ }).check();
  await expect(qualityCard).toHaveCount(0);
  await paired.goto(`${app.url}/#/board`);
  await paired.getByRole('link', { name: 'Settings for the Coach' }).click();
  await backendCard.getByRole('radio', { name: /^Claude/ }).check();
  await expect(qualityCard.getByRole('radio', { name: /^Thrifty/ })).toBeChecked();
});
