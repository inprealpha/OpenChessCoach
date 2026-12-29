// Feature map: the app without a mouse, without seeing the board, and with large text. The first
// journey runs axe over every screen; the others hold what no tool can check.
import { readFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { INITIAL_FEN, legalMoves, playUci } from '../../packages/shared/src/chess.ts';
import type { PuzzleFile } from '../../packages/shared/src/content/puzzles.ts';
import type { Screen } from '../../packages/shared/src/usage.ts';
import { board, connection, expect, fenOf, endWithQf3, finishedReview, openSummary, play, resign, reviewMade, square, test } from '../fixtures/app.ts';
import { listen } from '../fixtures/ear.ts';
import { answerTo, tryMove } from '../fixtures/second-chances.ts';

/** An address of every screen, and words on it once it has loaded. A new screen doesn't compile until it is here. */
const SCREENS: Record<Screen, [address: string, words: string] | 'opened by hand below'> = {
  menu: ['', 'Play a game'],
  'first-run': 'opened by hand below',
  lessons: ['lessons', 'Your next Lesson'],
  lesson: ['lesson/italian-game', 'What you will learn'],
  'play-out': ['play-out/queen-mate', 'Checkmate the black king.'],
  puzzles: ['puzzles', 'Find the best move for White.'],
  'second-chances': 'opened by hand below',
  'engine-game': ['engine-game', 'Your colour'],
  games: ['games', 'Your games'],
  review: 'opened by hand below',
  board: ['board', 'Moves'],
  meeting: ['meeting', 'What keeps going wrong'],
  profile: ['profile', 'Your mistakes'],
  settings: ['settings', 'Choose a Coach'],
};
const ADDRESSES = Object.values(SCREENS).filter((screen) => typeof screen !== 'string');

/** How far the page reaches past the right of the screen. A phone's own `innerWidth` grows with it. */
async function tooWide(page: Page): Promise<number> {
  return (await page.evaluate(() => document.documentElement.scrollWidth)) - page.viewportSize()!.width;
}

/** What axe finds to fix on the screen as it stands. */
async function axe(page: Page, screen: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // A move's button says "Try axb4, best" where the screen shows "11. axb4!": the same, in words.
    .options({ rules: { 'label-content-name-mismatch': { enabled: false }, 'heading-order': { enabled: true } } })
    .analyze();
  expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)), screen).toEqual([]);
}

/** Moves the focus to a square with the arrow keys, from the square it is on. */
async function arrowTo(page: Page, sq: string): Promise<void> {
  const at = (await page.evaluate(() => (document.activeElement as HTMLElement).dataset.square))!;
  const [files, ranks] = [sq.charCodeAt(0) - at.charCodeAt(0), Number(sq[1]) - Number(at[1])];
  for (let i = 0; i < Math.abs(files); i++) await page.keyboard.press(files > 0 ? 'ArrowRight' : 'ArrowLeft');
  for (let i = 0; i < Math.abs(ranks); i++) await page.keyboard.press(ranks > 0 ? 'ArrowUp' : 'ArrowDown');
  await expect(square(page, sq)).toBeFocused();
}

/** All that is heard from now on: two parts of a sentence may come in two looks. */
function allOf(heard: () => Promise<string[]>): () => Promise<string> {
  let said = '';
  return async () => (said += ` ${(await heard()).join(' ')}`);
}

/** The opponent has answered White's first move. "Your move" alone still stands for a moment after a move is played. */
async function answered(page: Page): Promise<void> {
  await expect(board(page)).toHaveAttribute('data-fen', / w \S+ \S+ \d+ 2$/);
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Your move');
}

/** Plays a move from White's side with the keyboard alone, once the focus is on the board. */
async function type(page: Page, uci: string): Promise<void> {
  await arrowTo(page, uci.slice(0, 2));
  await page.keyboard.press('Enter');
  await arrowTo(page, uci.slice(2, 4));
  await page.keyboard.press('Enter');
}

for (const look of [
  { name: 'on a light desktop', colorScheme: 'light', viewport: { width: 1200, height: 800 } },
  { name: 'on a dark phone', colorScheme: 'dark', viewport: { width: 390, height: 664 } },
] as const) {
  test.describe('on a fresh install', () => {
    test.use({ seed: 'empty' });

    test(`axe finds nothing to fix in first run ${look.name}`, async ({ page, app }) => {
      await page.emulateMedia({ colorScheme: look.colorScheme });
      await page.setViewportSize(look.viewport);
      await page.goto(`${app.url}/#pair=${app.code}`);
      await expect(page.getByRole('group', { name: 'Where do you play?' })).toBeVisible();
      await axe(page, 'where the Player plays');
      await page.getByRole('button', { name: 'Choose my level instead' }).click();
      await expect(page.getByRole('radio', { name: /Beginner/ })).toBeVisible();
      await axe(page, 'the level');
    });
  });

  test(`axe finds nothing to fix on any screen ${look.name}`, async ({ paired: page, app }) => {
    test.slow();
    await page.emulateMedia({ colorScheme: look.colorScheme });
    await page.setViewportSize(look.viewport);
    const check = (screen: string) => axe(page, screen);
    async function open(hash: string, ready: string): Promise<void> {
      await page.goto(`${app.url}/#/${hash}`);
      await expect(page.getByText(ready, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await check(hash);
    }
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    for (const [hash, ready] of ADDRESSES) await open(hash, ready);

    await page.goto(`${app.url}/#/`);
    await page.getByRole('link', { name: 'Choose your move' }).click();
    await expect(board(page)).toBeVisible();
    await check('a second chance');
    const mistake = await answerTo(app, await fenOf(page));
    await tryMove(page, mistake.uci);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await check('a wrong second chance');
    await page.getByRole('button', { name: 'Try again' }).click();
    await tryMove(page, mistake.candidates[0]!.uci);
    await expect(page.getByRole('button', { name: 'Next position' })).toBeVisible();
    await check('a solved second chance');

    await open('engine-game', 'Your colour');
    await page.getByRole('radio', { name: 'White' }).check();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await play(page, 'f2f3');
    await answered(page);
    await check('an Engine Game');
    await resign(page);
    await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible();
    await check('a finished Engine Game');

    await finishedReview(app);
    await page.goto(`${app.url}/#/review/1`);
    await reviewMade(page);
    await check('a Review');
    await openSummary(page);
    await check("a Review's summary");
  });
}

test('by ear, the Board says which knight moved, also after a jump, and how the game ended', async ({ paired: page, app }) => {
  const heard = await listen(page);
  await page.goto(`${app.url}/#/board`);
  await page.reload();
  for (const uci of ['g1f3', 'g8f6', 'd2d3', 'd7d6', 'b1d2', 'b8d7']) await play(page, uci);
  const said = await heard();
  expect(said).toContain('White knight from b1 to d2.');
  expect(said).toContain('Black knight from b8 to d7.');
  await page.getByRole('button', { name: 'First position' }).press('Enter');
  await expect.poll(async () => (await heard()).at(-1)).toBe('It’s White’s turn.');
  await page.getByRole('button', { name: 'Last position' }).press('Enter');
  await expect.poll(async () => (await heard()).at(-1)).toBe('Last move: Black knight from b8 to d7.');

  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByRole('button', { name: 'Yes, a new board' }).click();
  for (const uci of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) await play(page, uci);
  await expect(page.getByText(/^White: king e1.* Checkmate\. Black wins\.$/)).toHaveCount(1);
});

test('without a mouse or a look at the board, an Engine Game says every move and where the pieces stand', async ({ paired: page, app }) => {
  const heard = await listen(page);
  await page.goto(`${app.url}/#/engine-game`);
  await page.reload();
  await page.getByRole('radio', { name: 'White' }).check();
  await page.getByRole('radio', { name: 'About 1200' }).check();
  await page.getByRole('button', { name: 'Start the Engine Game' }).press('Enter');
  // Start goes away once pressed. The keyboard is at the board, not back at the top of the page.
  await expect(board(page)).toBeFocused();
  await expect(page.getByText('White: king e1, queen d1, rooks a1 and h1, bishops c1 and f1, knights b1 and g1, pawns a2, b2, c2, d2, e2, f2, g2 and h2.')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await type(page, 'f2f3');
  const status = page.getByRole('status', { name: 'Game status' });
  await answered(page);
  await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
  const said = await heard();
  expect(said).toContain('White pawn to f3.');
  const reply = said.find((words) => /^Black (pawn|knight) to [a-h][1-8]\.$/.test(words));
  expect(reply, said.join('\n')).toBeTruthy();
  // The reply comes before the news that it is the Player's turn.
  expect(said.lastIndexOf('Your move')).toBeGreaterThan(said.indexOf(reply!));

  // Stepping back says which position is on the board, and letting go of a piece doesn't repeat it.
  await page.getByRole('button', { name: 'Previous move' }).press('Enter');
  await expect.poll(async () => (await heard()).at(-1)).toBe('Last move: White pawn to f3.');
  await page.getByRole('button', { name: 'Next move' }).press('Enter');
  await expect.poll(async () => (await heard()).at(-1)).toBe(reply);
  await square(page, 'g2').press('Enter');
  await page.keyboard.press('Escape');
  await expect(square(page, 'g2')).toHaveAttribute('aria-pressed', 'false');
  expect((await heard()).join(' ')).not.toContain(reply!);

  // A Blunder stops the game with a question, and the reason is said once the Player asks for it.
  await type(page, 'g2g4');
  await expect(status).toContainText('What does Black play now?', { timeout: 60_000 });
  await expect.poll(allOf(heard)).toContain('What does Black play now? g4 is a Blunder.');
  await page.getByRole('button', { name: 'Black’s reply' }).press('Enter');
  await expect.poll(allOf(heard)).toContain('Black can give checkmate with Qh4#.');
  // Every one of the answers goes away once pressed, and none leaves the keyboard at the top of the page.
  await page.getByRole('button', { name: 'Better move' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Better move' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Take the move back' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(status).toContainText('Your move');
  await expect(board(page)).toBeFocused();
});

test('on a phone, the reason for a Blunder is said when it comes', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const heard = await listen(page);
  await page.goto(`${app.url}/#/engine-game`);
  await page.reload();
  await page.getByRole('radio', { name: 'White' }).check();
  await page.getByRole('radio', { name: 'About 1200' }).check();
  await page.getByRole('button', { name: 'Start the Engine Game' }).click();
  await play(page, 'f2f3');
  await answered(page);
  await play(page, 'g2g4');
  await page.getByRole('button', { name: 'Black’s reply' }).click({ timeout: 60_000 });
  await expect.poll(allOf(heard)).toContain('Black can give checkmate with Qh4#.');
});

test('a second chance says what to do and the verdict, and each screen opens with the focus on its name', { tag: '@browsers' }, async ({ paired: page, app }) => {
  const heard = await listen(page);
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  await page.reload();
  await page.getByRole('link', { name: 'Choose your move' }).press('Enter');
  await expect(board(page)).toBeVisible();
  // The screen drew its name twice, as it loaded and with the position. The focus is on the second.
  await expect(page.getByRole('heading', { level: 1, name: 'Second chances' })).toBeFocused();
  const mistake = await answerTo(app, await fenOf(page));
  await square(page, 'e2').focus();
  await heard();
  await type(page, mistake.uci);
  await expect.poll(allOf(heard)).toMatch(/White bishop takes pawn on f7, check\..*Black has a good answer to that\. Play it\./);
  await type(page, legalMoves(await fenOf(page))[0]!);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect.poll(allOf(heard)).toMatch(/11\. Bxf7\+ \? ?Mistake .*You played this in the game too\./);

  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(board(page)).toBeFocused();
  if (page.viewportSize()!.width > 820) {
    // A link in the app's own header stays, and the focus goes to the new screen all the same.
    await page.getByRole('link', { name: 'Settings' }).press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeFocused();
  }
});

test('starting a Lesson puts the keyboard at its board', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/lesson/italian-game`);
  await page.getByRole('button', { name: 'Start the Lesson' }).press('Enter');
  await expect(board(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await type(page, 'e2e4');
  await expect(board(page)).toHaveAttribute('data-fen', playUci(INITIAL_FEN, 'e2e4')!.fenAfter);
});

test('off the desktop, the mark for the connection changes its shape and not only its colour', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const mark = () => connection(page).evaluate((el) => {
    const { backgroundColor, boxShadow } = getComputedStyle(el, '::before');
    return { filled: backgroundColor !== 'rgba(0, 0, 0, 0)', ring: boxShadow !== 'none' };
  });
  expect(await mark()).toEqual({ filled: true, ring: false });
  await app.stop();
  await expect(connection(page)).toHaveText(/Desktop offline/, { timeout: 60_000 });
  expect(await mark()).toEqual({ filled: false, ring: true });
});

test('in a Review, the keyboard keeps its place and the grade and the reason are said', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const heard = await listen(page);
  endWithQf3(app);
  await finishedReview(app);
  await page.goto(`${app.url}/#/review/1`);
  await page.reload();
  await reviewMade(page);
  // Everything said since the last question.
  let said = '';
  const saying = async (): Promise<string> => (said += ` ${(await heard()).join(' ')}`);
  await saying();
  await page.getByRole('button', { name: 'Next key moment' }).press('Enter');
  await expect.poll(saying).toMatch(/Before 18 .*18\. Qf3, Mistake\. \w+/);
  await expect(page.getByRole('button', { name: 'Next key moment' })).toBeFocused();

  // Each of these goes away once pressed.
  await page.getByRole('button', { name: 'Try a move' }).press('Enter');
  await expect(board(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await type(page, 'd1e2');
  await expect.poll(saying, { timeout: 60_000 }).toMatch(/White queen to e2\..*18\. Qe2, Best\./);
  await page.getByRole('button', { name: 'Retry' }).press('Enter');
  await expect(board(page)).toBeFocused();
  await page.getByRole('button', { name: 'Back to Review' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Try a move' })).toBeFocused();
  await page.getByRole('button', { name: 'Ask why' }).press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Ask why' })).toBeFocused();
  // The first key moment has none before it, so the button is switched off under the keyboard.
  await page.getByRole('button', { name: 'Previous key moment' }).press('Enter');
  await page.getByRole('button', { name: 'Previous key moment' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Previous key moment' })).toBeDisabled();
  await expect(board(page)).toBeFocused();
});

/** The buttons in sight at the foot of a board screen, each with its words inside it and clear of the others. */
async function apart(page: Page, foot = '.action-bar'): Promise<void> {
  const boxes = await page.locator(foot).getByRole('button').evaluateAll((buttons) =>
    buttons.filter((b) => b.getClientRects().length).map((b) => {
      const { left, right, top, bottom } = b.getBoundingClientRect();
      return { name: b.textContent!.trim(), left, right, top, bottom, spills: b.scrollWidth > b.clientWidth + 1 };
    }));
  expect(boxes.length).toBeGreaterThan(1);
  for (const [i, a] of boxes.entries()) {
    expect(a.spills, `${a.name} fits its button`).toBe(false);
    expect(a.right, `${a.name} is on the screen`).toBeLessThanOrEqual(page.viewportSize()!.width);
    for (const b of boxes.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${a.name} and ${b.name}`).toBe(true);
  }
}

/** The words that don't fit their own box, or are drawn over other words, on the whole page. */
async function squeezed(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const words: { text: string; box: DOMRect }[] = [];
    const width = document.documentElement.clientWidth;
    const walk = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const [text, holder] = [node.textContent!.trim(), node.parentElement!];
      // The board draws its letters over its squares, a strip of moves scrolls sideways, and the foot stays over the page.
      if (!text || !holder.checkVisibility() || holder.closest('.board, .under, .visually-hidden, .ribbon, .played, .actions, [aria-hidden]')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) words.push({ text, box });
    }
    const over = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 3;
    return words.flatMap((a, i) => [
      ...a.box.right > width + 1 || a.box.left < -1 ? [`${a.text}: off the screen`] : [],
      ...words.slice(i + 1).filter((b) => b.text !== a.text && over(a.box, b.box)).map((b) => `${a.text} | ${b.text}`),
    ]);
  });
}

test.describe('with text at twice its size on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });
  // What Chrome on Android does for a Player whose phone shows text at 200%. No other browser does it.
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chrome on Android makes the text larger and nothing else');
  test.beforeEach(({ paired: page }) => page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = 'html { text-size-adjust: 200%; }';
    document.head.append(style);
  })));

  test('a Review shows every word whole, and nothing over anything else', async ({ paired: page, app }) => {
    await finishedReview(app);
    await page.goto(`${app.url}/#/review/1`);
    await page.reload();
    await reviewMade(page);
    async function check(what: string): Promise<void> {
      await apart(page, '.folio .actions');
      expect(await squeezed(page), what).toEqual([]);
      expect(await tooWide(page), what).toBeLessThanOrEqual(0);
    }
    await check('a key moment');
    await page.getByRole('button', { name: /^Bg5 was a mistake/ }).click();
    await expect(page.getByRole('heading', { name: 'Compare moves' })).toBeVisible();
    await check('its details');
    await page.getByRole('button', { name: 'Done' }).click();
    await openSummary(page);
    await check('the summary');
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Try a move' }).click();
    await play(page, 'f3g5');
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await check("the Player's own line");
  });

  test('no screen is wider than the phone', async ({ paired: page, app }) => {
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await page.reload();
    for (const [hash, ready] of ADDRESSES) {
      await page.goto(`${app.url}/#/${hash}`);
      await expect(page.getByText(ready, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      expect.soft(await tooWide(page), hash).toBeLessThanOrEqual(0);
    }
  });

  test('the page scrolls, no button runs into the next, and the words are whole', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/engine-game`);
    await page.reload();
    const name = (await page.getByRole('link', { name: 'OpenChessCoach' }).boundingBox())!;
    const next = (await page.getByRole('link', { name: 'How you play: Player Profile', exact: true }).boundingBox())!;
    expect(name.x + name.width).toBeLessThanOrEqual(next.x);
    // Each strength's words fit its own cell.
    const cells = page.getByRole('radio', { name: /^(About \d+|Strong)$/ }).locator('..');
    await expect(cells).toHaveCount(10);
    expect(await cells.evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent.trim()))).toEqual([]);
    await page.getByRole('radio', { name: 'White' }).check();
    await page.getByRole('radio', { name: 'About 1200' }).check();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await play(page, 'f2f3');
    await answered(page);
    await play(page, 'g2g4');
    await expect(page.getByRole('button', { name: 'Carry on' })).toBeVisible({ timeout: 60_000 });
    await apart(page);
    // Everything the panel says is on the page, not behind a line that scrolls by itself.
    const panel = page.locator('.panel-body').first();
    expect(await panel.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Black’s reply' }).click();
    const said = page.getByText('Black can give checkmate with Qh4#.');
    await said.scrollIntoViewIfNeeded();
    await expect(said).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Take the move back' })).toBeInViewport({ ratio: 1 });
    expect(await tooWide(page)).toBeLessThanOrEqual(0);
  });

  test('what a Puzzle and the Coach say next comes into view under the board', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/puzzles/italian-game`);
    await page.reload();
    const BOARD = 'Puzzle board';
    await expect(page.getByText(/^Find the best move for/)).toBeVisible();
    const id = await page.locator('[data-puzzle-id]').getAttribute('data-puzzle-id');
    const { puzzles } = JSON.parse(readFileSync(new URL('../../data/puzzles.json', import.meta.url), 'utf8')) as PuzzleFile;
    const { fen: start, moves } = puzzles.find((p) => p.id === id)!;
    // The opponent's move that sets the Puzzle is played for the Player.
    const fen = playUci(start, moves[0]!)!.fenAfter;
    await expect(board(page, BOARD)).toHaveAttribute('data-fen', fen);
    await play(page, legalMoves(fen).find((m) => m !== moves[1])!, BOARD);
    await expect(page.getByText(/is not the move\. Try again\./)).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => scrollTo(0, 0));
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    await expect(page.getByText(/^Hint · /)).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Show the solution' }).click();
    await page.getByRole('button', { name: 'Ask why' }).click();
    await app.script({ kind: 'reply', reply: { text: 'The knight guards that square.' } });
    const box = page.getByRole('textbox', { name: 'Your Why Question' });
    await box.fill('Why?');
    await box.press('Enter');
    await expect(page.getByText('The knight guards that square.')).toBeInViewport({ ratio: 1 });
    await expect(box).toBeInViewport({ ratio: 1 });
  });
});

test('in a window zoomed in to 400%, the board fills it and the words follow whole', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 320, height: 256 });
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toBeVisible();
  expect((await board(page).boundingBox())!.width).toBeGreaterThan(230);
  const question = page.getByText('What would you play for White?');
  await question.scrollIntoViewIfNeeded();
  await expect(question).toBeInViewport({ ratio: 1 });
  // Room again, and the board screen is one screen again.
  await page.setViewportSize({ width: 390, height: 664 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  await expect(board(page)).toBeInViewport({ ratio: 1 });
});
