// Feature map: Decision Book index and navigation. Continue follows the Player (an Engine Game
// in progress, or their next Lesson), three equal choices (Learn, Play a game, Review your games),
// an import prompt while the Player has no games, and the Board, Settings and the Player Profile
// in the banner, behind Navigation on compact boards. A sample Review for a Player with no games yet.
import { type Page } from '@playwright/test';
import { startVerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { connection, expect, phoneLater, play, resign, test } from '../fixtures/app.ts';

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' });
const choice = (page: Page, name: string) => menu(page).getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });

test.describe('a Player with no games', () => {
  test.use({ seed: 'empty' });

  test('can use the Book immediately and has an import prompt and three choices in the index', async ({ page, app }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await phoneLater(page);
    await page.getByRole('button', { name: 'Skip to the main menu' }).click();
    await expect(menu(page)).toBeVisible();

    const prompt = menu(page).getByRole('region', { name: 'Import your games' });
    await expect(prompt).toBeVisible();
    await expect(prompt.getByRole('link', { name: 'Import your games' })).toHaveAttribute('href', '#/games/import');
    for (const name of ['Review your games', 'Play a game', 'Learn']) await expect(choice(page, name)).toBeVisible();
    await expect(menu(page).getByRole('link', { name: 'Import more' })).toHaveCount(0);
    // The four playable examples lead to the next Lesson, the three choices and the import prompt.
    const names = [/Castling/, /The a-pawn/, /A rook check/, /The knight/, /^Start the Lesson$/, /^Learn/, /^Play a game/, /^Review your games/, /^Import your games$/];
    for (const [i, name] of names.entries()) await expect(menu(page).getByRole('link').nth(i)).toHaveAccessibleName(name);
    await expect(menu(page).getByRole('link')).toHaveCount(names.length);
    await expect(page.getByRole('heading', { name: 'White wants to castle.' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Chess board' })).toBeInViewport({ ratio: 1 });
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
    await expect(page).toHaveURL(/#\/review\/\d+$/);
    await expect(page.getByText('You had White · Lost 0-1 · vs ikatsca', { exact: false })).toBeVisible();
    await expect(page.getByRole('note')).toHaveText('A sample game: it doesn’t count towards your Player Profile.');
    await page.getByRole('button', { name: 'Start the Review' }).click();
    await expect(page.getByRole('region', { name: 'Key moments' }).getByRole('listitem')).toHaveCount(4);
    await expect(page.getByText('Ask about this move', { exact: true })).toHaveCount(0);
    const games = await app.rows<{ id: number; player_side: string; source: string }>('games');
    expect(games).toEqual([expect.objectContaining({ player_side: 'white', source: 'sample' })]);
    // Not the Player's game: its Move Grades stay out of the Player Profile.
    expect(await app.rows('grade_counts')).toEqual([]);

    await menu(other).getByRole('button', { name: 'Try a sample Review' }).click();
    await expect(other).toHaveURL(new RegExp(`#/review/${games[0]?.id}$`));
    expect(await app.rows('games')).toHaveLength(1);
    await other.close();

    // The sample isn't the Player's game: the menu still asks for theirs, but no longer offers the sample.
    await page.getByRole('link', { name: 'OpenChessCoach' }).click();
    await expect(menu(page)).toBeVisible();
    const prompt = menu(page).getByRole('region', { name: 'Import your games' });
    await expect(prompt.getByRole('link', { name: 'Import your games' })).toBeVisible();
    await expect(menu(page).getByRole('button', { name: 'Try a sample Review' })).toHaveCount(0);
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
  await paired.setViewportSize({ width: 1280, height: 800 });
  await expect(choice(paired, 'Review your games')).toBeVisible();
  await expect(menu(paired).getByRole('region', { name: 'Import your games' })).toHaveCount(0);
  const importMore = choice(paired, 'Review your games').getByRole('link', { name: 'Import more' });
  await expect(importMore).toBeInViewport({ ratio: 1 });
  await expect(menu(paired).getByRole('link', { name: 'Second look' })).toHaveAttribute('href', '#/second-look');
  const latest = paired.getByRole('complementary', { name: 'Latest game' });
  await expect(latest).toContainText('You had White · vs ikatsca');
  await expect(menu(paired).getByRole('link', { name: 'Find a decision' })).toHaveCount(0);
  // The cover's Explore link opens the displayed position.
  const origin = await paired.getByRole('group', { name: 'Chess board' }).getAttribute('data-fen');
  await paired.getByRole('link', { name: 'Explore this position' }).click();
  await expect(paired.getByRole('group', { name: 'Chess board' })).toHaveAttribute('data-fen', origin!);
  await paired.goBack();
  await expect(latest.getByRole('link', { name: 'Review this game' })).toHaveAttribute('href', '#/review/1');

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
  await paired.getByRole('radio', { name: 'Beginner' }).check();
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

test('a saved Engine Game that is over on the board, or can’t be replayed, is not offered to continue', async ({ paired, app }) => {
  const errors: string[] = [];
  paired.on('pageerror', (e) => errors.push(e.message));
  const keep = (value: unknown) =>
    paired.evaluate(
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
  const game = (over: Record<string, unknown>) => ({ clientId: 'x', playerSide: 'white', strength: 2, moves: ['e2e4'], grades: [], live: false, startedAt: '2026-10-25T00:00:00.000Z', ...over });
  const card = paired.getByRole('region', { name: 'Continue' });

  // A game in progress, as the Engine Game screen keeps it: the menu offers it.
  await keep(game({ playerSide: 'black' }));
  await paired.goto(`${app.url}/#/menu`);
  await paired.reload();
  await expect(card).toContainText('Engine Game · move 1, you play Black');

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
    ['book/guard', 'Decision Book · OpenChessCoach'],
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

test('no card or ruled section starts or ends with a blank band', async ({ paired, app }) => {
  for (const route of ['', 'games', 'games/import', 'review/1', 'engine-game', 'learn', 'puzzles', 'settings', 'profile', 'first-run']) {
    await paired.goto(`${app.url}/#/${route}`);
    // The import forms stay mounted while folded so a draft survives a trip to the list.
    const visible = paired.getByRole('main').locator(
      '.card:visible, .book .exercise:visible, section[aria-labelledby="continue-heading"]:visible, .games-list:visible, form.setup:visible',
    );
    await expect(visible.first()).toBeVisible();
    // The card's padding is its spacing: the first and last things shown in it add no margin of their own.
    const extra = await visible.evaluateAll((cards) =>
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

test('Settings and the Player Profile open from the icons in the top right of every screen', async ({ paired, app }) => {
  const banner = paired.getByRole('banner');
  for (const route of ['', 'learn', 'lessons', 'puzzles', 'games', 'engine-game', 'board', 'review/1', 'lesson/italian-game', 'settings', 'profile']) {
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
  test.use({ viewport: { width: 390, height: 844 } });

  test('a phone opens the latest game from the index without fetching its moves', async ({ paired }) => {
    const fetched: string[] = [];
    paired.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => {
        if (typeof payload === 'string' && payload.includes('"games.get"')) fetched.push(payload);
      }),
    );
    await paired.setViewportSize({ width: 393, height: 659 });
    await paired.reload();
    const navigation = paired.getByRole('button', { name: 'Navigation', exact: true });
    await navigation.click();
    const latest = paired.getByRole('complementary', { name: 'Latest game' });
    const review = latest.getByRole('link', { name: 'Review this game' });
    await expect(review).toBeInViewport({ ratio: 1 });
    await expect(latest).toContainText('You had White');
    await expect(latest.getByRole('link', { name: 'Explore position' })).toHaveCount(0);
    await expect(menu(paired).getByRole('link', { name: 'Second look' })).toBeVisible();
    expect(fetched).toEqual([]);
    await review.click();
    await expect(paired).toHaveURL(/#\/review\/1$/);
    await expect(paired.getByRole('button', { name: 'Start the Review' })).toBeVisible();
    await paired.goBack();
    await expect(navigation).toBeVisible();
    await expect(paired.getByRole('dialog', { name: 'Navigation' })).toBeHidden();
    await paired.setViewportSize({ width: 1280, height: 800 });
    await expect(review).toBeInViewport({ ratio: 1 });
  });

  test('the Engine Game setup keeps the chosen side and the start button in view', async ({ paired }) => {
    await paired.setViewportSize({ width: 320, height: 568 });
    await menu(paired).getByRole('button', { name: 'Navigation', exact: true }).click();
    await choice(paired, 'Play a game').getByRole('link').click();
    const form = paired.getByRole('form', { name: 'New Engine Game' });
    await expect(form.getByRole('img', { name: 'Starting position with White at the bottom' })).toBeInViewport({ ratio: 1 });
    await form.getByRole('radio', { name: 'Black' }).check();
    await expect(form.getByRole('img', { name: 'Starting position with Black at the bottom' })).toBeInViewport({ ratio: 1 });
    await expect(form).toContainText('The Engine moves first.');
    await expect(form.getByRole('button', { name: 'Start the Engine Game' })).toBeInViewport({ ratio: 1 });
    expect(await paired.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test('the icons and the three choices fit without scrolling sideways', async ({ paired }) => {
    const open = menu(paired).getByRole('button', { name: 'Navigation', exact: true });
    await open.press('Enter');
    const drawer = paired.getByRole('dialog', { name: 'Navigation' });
    await expect(drawer.getByRole('button', { name: 'Close navigation' })).toBeFocused();
    await expect(drawer.getByRole('link', { name: 'Settings' })).toBeInViewport();
    await expect(drawer.getByRole('link', { name: 'Player Profile' })).toBeInViewport();
    await expect(choice(paired, 'Learn')).toBeVisible();
    await paired.keyboard.press('Escape');
    await expect(open).toBeFocused();
    expect(await paired.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test('a compact board has one Navigation button, with keyboard access to every activity and shortcut', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const navigation = paired.getByRole('button', { name: 'Navigation', exact: true });
  const dialog = paired.getByRole('dialog', { name: 'Navigation' });
  for (const [width, height] of [[320, 568], [844, 390], [320, 400], [640, 400], [390, 844]] as const) {
    await paired.setViewportSize({ width, height });
    await expect(navigation).toBeInViewport({ ratio: 1 });
    await expect(connection(paired)).toHaveText('Desktop connected');
    await navigation.press('Enter');
    await expect(dialog.getByRole('button', { name: 'Close navigation' })).toBeFocused();
    for (const label of ['OpenChessCoach', 'Learn', 'Play a game', 'Review your games', 'Board', 'Player Profile', 'Settings']) {
      await paired.keyboard.press('Tab');
      await expect(dialog.getByRole('link', { name: label, exact: true })).toBeFocused();
    }
    await paired.keyboard.press('Escape');
    await expect(navigation).toBeFocused();
    await expect(dialog).toBeHidden();
  }
  await navigation.click();
  await dialog.getByRole('link', { name: 'Learn' }).click();
  await expect(paired.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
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
});
