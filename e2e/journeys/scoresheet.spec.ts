// The Review as a Player reads it, on a desktop and a phone. Start from the app,
// never stand up a separate game to render the example.
import type { Locator, Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { INITIAL_FEN, playLine } from '../../packages/shared/src/chess.ts';
import { board, bothSides, coachIdle, endWithQf3, expect, fenOf, finishedReview, openSummary, play, reviewMade, square, test, type AppFixture } from '../fixtures/app.ts';

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const first = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';
const caption = (page: Page) => btn(page, /^Bxf7\+ was a mistake/);
const note = (page: Page) => page.getByRole('region', { name: 'Move details' });

async function start(page: Page, app: AppFixture) {
  await finishedReview(app);
  await page.goto(`${app.url}/#/games`);
  // Its first key moment, not the costliest it would open on.
  await page.goto(`${app.url}/#/review/1?ply=21`);
  await reviewMade(page);
  await expect(board(page)).toHaveAttribute('data-fen', first);
}

async function fits(page: Page) {
  await expect(board(page)).toBeInViewport({ ratio: 1 });
  const [dw, dh] = await page.evaluate(() => [
    document.documentElement.scrollWidth - innerWidth,
    document.documentElement.scrollHeight - innerHeight,
  ]);
  expect(dw).toBeLessThanOrEqual(1);
  expect(dh).toBeLessThanOrEqual(1);
}

async function inside(control: Locator) {
  // Firefox rounds edges to its own fractions of a pixel, so allow half a pixel of a 44px control.
  await expect(control).toBeInViewport({ ratio: 0.985 });
  const box = (await control.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(43.9);
  expect(box.height).toBeGreaterThanOrEqual(43.9);
  return box;
}

/** A control further down the note, which scrolls beside the board. */
async function reach(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await inside(control);
}

test('keyboard returns restore the launcher and a move’s source square', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page, app);
  const draft = page.getByLabel('Your Why Question');
  await draft.fill('Does the rook have to take?');
  const back = btn(page, 'Back to Review');
  await btn(page, 'Compare moves').click();
  for (const phone of [false, true]) {
    if (phone) {
      await page.setViewportSize({ width: 393, height: 659 });
      await caption(page).press('Enter');
    }
    if (phone) {
      // The explanation and the action bar can both offer the same move.
      const footer = btn(page, 'Try axb4');
      await footer.press('Enter');
      await expect(btn(page, 'Your line, 11… exf3')).toBeVisible({ timeout: 18_000 });
      await back.press('Enter');
      await expect(footer).toBeFocused();
      await btn(page, 'Close').press('Enter');
    } else {
      await expect(draft).toHaveValue('Does the rook have to take?');
      const played = btn(page, /^Try .*Bxf7\+, played/);
      // Reached with Tab, as from a keyboard: Firefox tells that apart from a focus set by script.
      await played.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await expect(btn(page, 'Your line, 11… Rxf7')).toBeVisible({ timeout: 18_000 });
      await back.press('Enter');
      await expect(played).toBeFocused();
      await expect(played).toBeInViewport({ ratio: 1 });
    }
    const source = square(page, 'a3');
    await source.press('Enter');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect(btn(page, 'Your line, 11… exf3')).toBeVisible({ timeout: 18_000 });
    await back.press('Enter');
    await expect(source).toBeFocused();
    await expect(board(page)).toHaveAttribute('data-fen', first);
    await page.keyboard.press('ArrowRight');
    await expect(square(page, 'b3')).toBeFocused();
  }
});

test('the scoresheet lines up the position, both moves and the Engine replies with the game', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page, app);
  const calls = await app.rows('coach_calls');
  const saved = await app.rows('reviews');
  const scores = page.getByRole('region', { name: 'Game moves' });
  await expect(scores.getByRole('button', { name: /^11\. Bxf7\+, Mistake.*42%/ })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('heading', { name: 'Italian Game' })).toBeVisible();
  // The other moves wait until they are asked for, on a desktop too.
  const choices = page.getByRole('region', { name: 'Compare moves' });
  await expect(choices.getByRole('button', { name: /^Try / })).toHaveCount(0);
  await btn(page, 'Compare moves').click();
  await expect(choices.getByRole('button', { name: /^Try / })).toHaveCount(6);
  await expect(choices.getByRole('button', { name: /played.*42%/ })).toBeInViewport({ ratio: 1 });
  await expect(btn(page, /Showing White chances/)).toBeVisible();
  await btn(page, /Showing White chances/).click();
  await expect(btn(page, /Showing White evaluation/)).toBeVisible();
  await expect(choices.getByRole('button', { name: /White evaluation .*0\.20/ })).toHaveAttribute('title', /White evaluation .*0\.20/);
  await fits(page);
  const [bishop] = playLine(first, ['c4f7']);
  const move = scores.getByRole('button', { name: /^11\. Bxf7\+/ });
  await move.focus();
  await page.keyboard.press('Tab');
  await expect(scores.getByRole('button', { name: /Game summary/ })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(move).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(board(page)).toHaveAttribute('data-fen', bishop!.fenAfter);
  await page.keyboard.press('ArrowRight');
  await expect(scores.getByRole('button', { name: /Rxf7,/ })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await btn(page, 'Before').click();
  expect(await fenOf(page)).toBe(first);
  await square(page, 'c4').press('f');
  await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  await btn(page, 'Flip board').click();
  const tryIt = btn(page, 'Try this position');
  await tryIt.press('Enter');
  await expect(page.getByRole('switch', { name: 'Auto reply' })).toBeChecked();
  await expect(board(page)).toHaveAccessibleName('Review board');
  await btn(page, 'Back to Review').press('Enter');
  await expect(tryIt).toBeFocused();
  expect(await fenOf(page)).toBe(first);
  expect(await app.rows('coach_calls')).toEqual(calls);
  expect(await app.rows('reviews')).toEqual(saved);
});

test('the summary button beside the moves is there only when it opens something', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page, app);
  const open = page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /Game summary/ });
  const summary = page.getByRole('region', { name: 'Game summary' });
  await page.keyboard.press('Home');
  await expect(summary).toBeVisible();
  await expect(open).toHaveCount(0);
  // Nobody wants to try the first move of the game there.
  await expect(btn(page, 'Try this position')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(summary).toHaveCount(0);
  await btn(page, /^Try this position|^Try a move/).click();
  await expect(open).toHaveCount(0);
  await btn(page, 'Back to Review').click();
  await open.click();
  await expect(summary).toBeVisible();
});

for (const phone of [false, true]) test(`a line the Coach checked opens beside the game${phone ? ' on a phone' : ''}, and Back returns to the move`, async ({ paired: page, app }) => {
  if (phone) await page.setViewportSize({ width: 390, height: 844 });
  await start(page, app);
  if (phone) await btn(page, 'Ask why').click();
  await page.getByLabel('Your Why Question').fill('What if I play axb4, they answer exf3 and I go Qxf3?');
  await page.keyboard.press('Enter');
  await coachIdle(page);
  await page.getByRole('button', { name: '11. axb4 exf3 12. Qxf3', exact: true }).click();
  await expect(board(page)).toHaveAttribute('data-fen', /^\S+ b - - 0 12$/);
  await expect(square(page, 'f3')).toHaveAccessibleName(/white queen/);
  await page.goBack();
  await expect(board(page)).toHaveAttribute('data-fen', first);
});

test('on a phone a long answer begins under the whole question', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await start(page, app);
  await btn(page, 'Ask why').click();
  await app.script({ kind: 'reply', reply: { text: 'The bishop on b4 is attacked by nothing yet. '.repeat(6).trim() } });
  await page.getByLabel('Your Why Question').fill('why was that bad?');
  await page.keyboard.press('Enter');
  await coachIdle(page);
  const log = page.getByRole('log', { name: 'Coach conversation' });
  await expect.poll(() => log.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(log.locator('.entry.from-player')).toBeInViewport({ ratio: 0.99 });
});

for (const [width, height] of [[320, 568], [390, 664], [390, 844], [430, 932], [844, 390]] as const) test(`at ${width}×${height} the move played, the best one and their words fit side by side`, async ({ paired: page, app }) => {
  await page.setViewportSize({ width, height });
  await start(page, app);
  const over = await page.locator('.pair .choice').evaluateAll((choices) => {
    if (choices.length !== 2) return ['no two moves'];
    /** A move as long as they come, in the place of the one that is there. */
    const beyond = (choice: Element, move: string, word: string) => {
      const name = choice.querySelector<HTMLElement>('.name')!;
      name.querySelector('strong')!.textContent = move;
      name.querySelector('span')!.textContent = word;
      name.style.setProperty('--move', String(move.length));
      name.style.setProperty('--word', String(word.length));
      return name.querySelector('span')!.getBoundingClientRect().right - choice.getBoundingClientRect().right;
    };
    return [['15… Nxd5??', 'Played'], ['15… Qxd5+??', 'Played'], ['15… Nxd5', 'Also good'], ['15… Nbxd5+', 'Also good'], ['15… O-O-O!', 'Best']]
      .flatMap(([move, word]) => choices.map((c) => [move, word, Math.round(beyond(c, move!, word!))] as const)).filter(([, , by]) => by > 0);
  });
  expect(over).toEqual([]);
});

test('change moments and explore another move without editing the Review', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page, app);
  const calls = await app.rows('coach_calls');
  const saved = await app.rows('reviews');
  await btn(page, 'Next moment').click();
  await expect(page.getByText(/Ng5 gets the knight away from the pawn on e4/).first()).toBeVisible();
  await btn(page, /, Show the move played$/).click();
  const after = await fenOf(page);
  await btn(page, /^Try Ng5, best move/).click();
  await expect(board(page)).not.toHaveAttribute('data-fen', after);
  await btn(page, 'Back to Review').click();
  await expect(board(page)).toHaveAttribute('data-fen', after);
  // The summary keeps the question and the place on the board.
  const ask = page.getByLabel('Your Why Question');
  await ask.fill('Could I still take the knight?');
  await openSummary(page);
  await expect(page.getByLabel('Your question')).toHaveValue('');
  await btn(page, /^Back to 12\. Bg5/).click();
  await expect(ask).toHaveValue('Could I still take the knight?');
  expect(await fenOf(page)).toBe(after);
  expect(await app.rows('coach_calls')).toEqual(calls);
  expect(await app.rows('reviews')).toEqual(saved);
});

/** A line that leaves the game at Black's first reply, with both sides played by hand. */
async function changeReply(page: Page) {
  for (const move of ['c4f7', 'g8f7', 'a3b4', 'e4f3', 'd1f3']) await play(page, move);
}

test('a short window still shows choices and never cuts a move into different notation', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 980, height: 600 });
  await start(page, app);
  await fits(page);
  const choices = page.getByRole('region', { name: 'Compare moves' }).getByRole('button', { name: /^Try / });
  const compare = btn(page, 'Compare moves');
  await compare.press('Enter');
  await expect(compare).toHaveAttribute('aria-expanded', 'true');
  await expect(choices.first()).toBeInViewport({ ratio: 1 });
  await expect(choices.last()).toBeInViewport({ ratio: 1 });
  await compare.press('Enter');
  await expect(choices).toHaveCount(0);
  await expect(btn(page, '11. Bxf7+?, Show the move played')).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 1024, height: 768 });
  await bothSides(page);
  await changeReply(page);
  await play(page, 'f7g8');
  const prior = btn(page, /^Your line, 13\. Qxf3\+/);
  const last = btn(page, /^Your line, 13… Kg8/);
  await expect(last).toHaveAttribute('aria-current', 'step');
  const strip = page.locator('.fork .own');
  await strip.evaluate(node => { node.scrollLeft -= 51; });
  const whole = () => strip.evaluate(node => {
    const { left, right } = node.getBoundingClientRect();
    const shown = [...node.querySelectorAll('button')].filter(b => getComputedStyle(b).opacity === '1');
    return shown.length > 0 && shown.every(b => {
      const rect = b.getBoundingClientRect();
      return rect.left >= left - 1 && rect.right <= right + 1;
    });
  });
  await expect.poll(whole).toBe(true);
  await prior.press('Enter');
  await page.keyboard.press('ArrowRight');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect.poll(whole).toBe(true);
  const position = await fenOf(page);
  await page.keyboard.press('Enter');
  expect(await fenOf(page)).toBe(position);
  await btn(page, 'Back to Review').click();
  await expect(board(page)).toHaveAttribute('data-fen', first);
  await fits(page);
});

test('open the summary from an ordinary move, step to the start, and stop playback to act or ask', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page, app);
  const moves = page.getByRole('region', { name: 'Game moves' });
  await moves.getByRole('button', { name: /11… Rxf7,/ }).click();
  await expect(square(page, 'f7')).toHaveAccessibleName(/white bishop/);
  const here = await fenOf(page);
  const summary = await openSummary(page);
  expect(await fenOf(page)).toBe(here);
  await page.keyboard.press('Escape');
  await expect(summary).toHaveCount(0);
  expect(await fenOf(page)).toBe(here);
  // The start of the game has no move to explain: it shows the summary by itself.
  await btn(page, 'First position').click();
  await expect(summary).toBeVisible();
  // The first key moment was open already, so the way on is to the one after it.
  await btn(page, 'Next moment').click();
  await expect(summary).toHaveCount(0);
  await expect(moves.getByRole('button', { name: /^12\. Bg5,/ })).toHaveAttribute('aria-current', 'step');
  await moves.getByRole('button', { name: /^11\. Bxf7/ }).click();
});

test.describe('reading and playing in a mobile browser', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 393, height: 659 } });

  test('name the opening, show the resource against Bg5, and check what happens on a recapture', async ({ paired: page, app }) => {
    await start(page, app);
    const calls = await app.rows('coach_calls');
    const ribbon = page.getByRole('navigation', { name: 'Game moves' });
    const choose = (ply: number) => ribbon.locator(`button[data-ply="${ply}"]`).tap();
    await choose(5);
    await expect(btn(page, /The Italian Game.*knight attacks e5/)).toBeVisible();
    await expect(btn(page, /Try d3, also good/)).toBeVisible();
    await choose(23);
    const why = btn(page, /Bg5 was a mistake.*Be7 to shield the queen/);
    await inside(why);
    const before = await fenOf(page);
    await why.tap();
    await expect(note(page)).toContainText('Bxe7 Rxe7');
    await expect(note(page)).toContainText('attacks the rook on f7');
    await expect(note(page)).not.toContainText(/graded|the Engine/i);
    expect(await fenOf(page)).toBe(before);
    await btn(page, 'Close').tap();
    await choose(24);
    await expect(ribbon.locator('[aria-current="step"]')).toContainText('Qd5');
    await choose(48);
    await expect(btn(page, /If you take back with Rxd1, Black has checkmate with Rxd1#/)).toBeVisible();
    await fits(page);
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('the ribbon identifies the position, before and after the move', async ({ paired: page, app }) => {
    await start(page, app);
    const move = page.getByRole('navigation', { name: 'Game moves' }).locator('[aria-current="step"]');
    await expect(move).toHaveText('Before 11. Bxf7+?');
    await expect(move).toHaveAccessibleName(/Before this move/);
    await expect(square(page, 'c4')).toHaveAccessibleName(/white bishop/);
    const labels = page.getByText('White’s winning chances', { exact: true });
    await expect(labels).toHaveCount(2);
    for (const label of await labels.all()) await expect(label).toBeInViewport({ ratio: 1 });
    const arrows = board(page).locator('svg.overlay');
    await expect(arrows.locator('marker[id$="-played"] path')).toHaveAttribute('fill', 'none');
    await expect(arrows.locator('marker[id$="-best"] path')).toHaveAttribute('stroke', /arrow-played/);
    const width = (item: Locator) => item.evaluate(el => Number(el.getAttribute('stroke-width')));
    expect(await width(arrows.locator(':scope > path[aria-hidden]'))).toBeGreaterThan(await width(arrows.locator('[data-kind="best"]')));

    await btn(page, /^Show after 11/).tap();
    await expect(move).toHaveText('After 11. Bxf7+?');
    await expect(square(page, 'f7')).toHaveAccessibleName(/white bishop/);
    for (const name of ['c4', 'f7']) {
      expect(await square(page, name).evaluate(el => getComputedStyle(el, '::before').backgroundImage)).toContain('linear-gradient');
    }
    await btn(page, /^Show before 11/).tap();
    await fits(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await inside(caption(page));
  });

  test('return to the same place in the note after a move and a question', { tag: '@browsers' }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width: 393, height: 659 });
    await start(page, app);
    await caption(page).tap();
    const panel = note(page);
    const paragraph = panel.getByText('Questions to ask about this move');
    const offset = () => panel.evaluate(el => el.scrollTop);
    await btn(page, 'Compare moves').tap();
    await btn(page, /Showing White chances/).tap();
    await panel.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(paragraph).toBeInViewport({ ratio: 1 });
    const top = await offset();
    expect(top).toBeGreaterThan(100);
    async function samePlace() {
      await expect(board(page)).toHaveAttribute('data-fen', first);
      await expect(paragraph).toBeInViewport({ ratio: 1 });
      await expect.poll(offset).toBeCloseTo(top, 0);
      await expect(btn(page, /Showing White evaluation/)).toBeVisible();
    }

    await square(page, 'a3').tap();
    await square(page, 'b4').tap();
    await expect(btn(page, 'Your line, 11… exf3')).toBeVisible({ timeout: 18_000 });
    await btn(page, 'Back to Review').tap();
    await samePlace();
    await btn(page, 'Ask why').tap();
    await page.getByLabel('Your Why Question').fill('What happens if I take on f7 first?');
    await btn(page, 'Close question').tap();
    await samePlace();

    await btn(page, 'Close').tap();
    await btn(page, 'Next key moment').tap();
    await page.locator('.caption').tap();
    await expect.poll(offset).toBe(0);
  });

  test('the entire description opens more detail, leaving the same board playable', async ({ paired: page, app }) => {
    await start(page, app);
    await bothSides(page);
    const saved = await app.rows('reviews');
    const calls = await app.rows('coach_calls');
    await expect(btn(page, 'Ask why')).toHaveText('Ask why');
    await expect(btn(page, 'Try a move')).toHaveText('Try a move');
    for (const [width, height, fraction] of [[320, 568, .02], [375, 548, .5], [375, 635, .5], [375, 812, .5], [390, 844, .98], [393, 659, .2]] as const) {
      await page.setViewportSize({ width, height });
      await fits(page);
      await inside(btn(page, 'Ask why'));
      await inside(btn(page, 'Try a move'));
      const original = (await board(page).boundingBox())!;
      const row = await inside(caption(page));
      await page.touchscreen.tap(row.x + row.width * fraction, row.y + row.height / 2);
      await expect(note(page)).toContainText('the pawn on e4 still attacks the knight');
      await inside(btn(page, 'Close'));
      await inside(btn(page, 'Ask why'));
      if (width === 393) {
        const compare = btn(page, 'Compare moves');
        await reach(compare);
        await compare.tap();
        const choices = page.getByRole('region', { name: 'Compare moves' }).getByRole('button', { name: /^Try / });
        await expect(choices).toHaveCount(6);
        await inside(choices.first());
        await btn(page, /Showing White chances/).tap();
        await inside(btn(page, /Showing White evaluation/));
        await choices.last().scrollIntoViewIfNeeded();
        await inside(choices.last());
        await compare.tap();
        await expect(choices).toHaveCount(0);
        await inside(compare);
      }
      await note(page).evaluate((e) => { e.scrollTop = e.scrollHeight; });
      const smaller = (await board(page).boundingBox())!;
      if (height >= 635) expect(Math.min(original.width, smaller.width)).toBeGreaterThanOrEqual(352);
      expect(smaller.width).toBeGreaterThanOrEqual(original.width * .78);
      expect(await fenOf(page)).toBe(first);
      await fits(page);
      await btn(page, 'Close').tap();
      await expect(caption(page)).toBeVisible();
      expect((await board(page).boundingBox())!.width).toBeCloseTo(original.width, 0);
    }
    await caption(page).tap();
    await btn(page, 'Show after move').tap();
    await expect(square(page, 'f7')).toHaveAccessibleName(/white bishop/);
    await btn(page, 'Show before move').tap();
    await square(page, 'a3').tap();
    await square(page, 'b4').tap();
    const tried = await fenOf(page);
    await btn(page, /^Try exf3 or play a reply/).tap();
    await expect(page.getByRole('region', { name: 'Your line in detail' })).toBeVisible();
    await fits(page);
    expect(await fenOf(page)).toBe(tried);
    await page.keyboard.press('Escape');
    await btn(page, /^Play …exf3/).tap();
    await expect(square(page, 'f3')).toHaveAccessibleName(/black pawn/);
    await btn(page, 'Back to Review').tap();
    await expect(note(page)).toBeVisible();
    await btn(page, 'Close').tap();
    expect(await fenOf(page)).toBe(first);
    expect(await app.rows('reviews')).toEqual(saved);
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('a trial keeps the different reply and current move in view as the line grows', async ({ paired: page, app }) => {
    await start(page, app);
    await bothSides(page);
    await caption(page).tap();
    await changeReply(page);
    const firstMove = btn(page, 'Your line, 11. Bxf7+');
    const reply = btn(page, 'Your line, 11… Kxf7');
    const queen = btn(page, 'Your line, 13. Qxf3+');
    const shown = async (move: Locator) => {
      await inside(move);
      await expect(move).toHaveCSS('opacity', '1');
      await expect.poll(() => move.evaluate(button => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })).toBe(true);
    };
    for (const move of [firstMove, reply, queen]) await shown(move);
    await expect(reply).toHaveCSS('text-decoration-line', 'underline');
    await expect(queen).toHaveAttribute('aria-current', 'step');
    await play(page, 'f7g8');
    await play(page, 'c1e3');
    const last = btn(page, 'Your line, 14. Be3');
    const position = await fenOf(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await shown(reply);
    await shown(last);
    await last.press('Home');
    await expect(firstMove).toBeFocused();
    await shown(firstMove);
    await page.keyboard.press('End');
    await expect(last).toBeFocused();
    await shown(last);
    expect(await fenOf(page)).toBe(position);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(queen).toBeFocused();
    await shown(queen);
    for (const move of [btn(page, 'Your line, 13… Kg8'), last]) {
      await page.keyboard.press('Tab');
      await expect(move).toBeFocused();
      await shown(move);
    }
    await page.keyboard.press('Enter');
    expect(await fenOf(page)).toBe(position);
    await fits(page);
  });

  test('a dot opens its own move, and either reply to the better move can be played without changing the Review or asking the Coach', async ({ paired: page, app }) => {
    endWithQf3(app);
    await start(page, app);
    await bothSides(page);
    const saved = await app.rows('reviews');
    const calls = await app.rows('coach_calls');
    const moment = btn(page, /^Move 12\. Bg5/);
    const hit = await inside(moment);
    await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height - 9);
    await expect(moment).toHaveAttribute('aria-current', 'step');
    await expect(square(page, 'f7')).toHaveAccessibleName(/black rook/);
    // 18. Qf3, the third key moment.
    await page.goto(`${app.url}/#/games`);
    await page.goto(`${app.url}/#/review/1?ply=35`);
    await reviewMade(page);
    const before = await fenOf(page);
    await btn(page, /^Try Qe2, best/).tap();
    await expect(btn(page, 'Your line, 18. Qe2')).toBeVisible();
    await play(page, 'c6d4');
    await expect(square(page, 'd4')).toHaveAccessibleName(/black knight/);
    await btn(page, 'Your line, 18. Qe2').tap();
    await play(page, 'd7d6');
    await expect(square(page, 'd6')).toHaveAccessibleName(/black queen/);
    await play(page, 'e2c4');
    const other = await fenOf(page);
    await fits(page);
    // Once a line is longer, returning to this position can't erase its tail.
    await square(page, 'g8').tap();
    await square(page, 'h8').tap();
    const longer = await fenOf(page);
    expect(longer).not.toBe(other);
    await btn(page, 'Your line, 19. Qc4').tap();
    expect(await fenOf(page)).toBe(other);
    await btn(page, 'Your line, 18. Qe2').tap();
    await btn(page, 'Your line, 19… Kh8').tap();
    expect(await fenOf(page)).toBe(longer);
    await btn(page, 'Back to Review').tap();
    await expect(board(page)).toHaveAttribute('data-fen', before);
    expect(await app.rows('reviews')).toEqual(saved);
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('board feedback stays off the pieces even on the smallest screen', async ({ paired: page, app, browserName }) => {
    test.skip(browserName === 'firefox', 'Playwright’s Firefox stops reporting a touch pointer once the app has loaded');
    await start(page, app);
    await page.setViewportSize({ width: 320, height: 568 });
    await square(page, 'a3').tap();
    await square(page, 'a3').tap();
    await expect(square(page, 'a3')).toHaveAttribute('aria-pressed', 'false');
    await btn(page, /^Show after 11/).tap();
    await btn(page, 'Review options').tap();
    await page.getByRole('menuitem', { name: 'Flip board' }).tap();
    await square(page, 'd8').tap();
    await square(page, 'd5').tap();
    const warning = btn(page, /’s king is in check/);
    expect((await inside(warning)).y).toBeGreaterThan((await square(page, 'g8').boundingBox())!.y);
    await warning.tap();
    await expect(note(page).getByText(/’s king is in check/)).toBeVisible();
    await fits(page);
    await btn(page, 'Close').tap();
    await square(page, 'f8').tap();
    await expect(warning).toHaveCount(0);
    await square(page, 'f7').tap();
    await expect(square(page, 'f7')).toHaveAccessibleName(/black rook/);
    // Even the game's own move is a trial when played directly on the board.
    await btn(page, 'Back to Review').tap();
    await expect(square(page, 'f7')).toHaveAccessibleName(/white bishop/);
    await page.setViewportSize({ width: 1024, height: 768 });
    for (const key of ['First position', 'Last position', 'Before', 'After']) await inside(btn(page, key));
    await fits(page);
  });

  test('keep the game and the full note on screen in landscape, even while changing the reply', async ({ paired: page, app }) => {
    await start(page, app);
    await bothSides(page);
    for (const [width, height] of [[660, 274], [773, 320], [844, 390], [932, 430]] as const) {
      await page.setViewportSize({ width, height });
      await inside(btn(page, 'Try a move'));
      await caption(page).tap();
      await inside(btn(page, 'Close'));
      await inside(btn(page, 'Ask why'));
      await fits(page);
      expect(await fenOf(page)).toBe(first);
      await btn(page, 'Close').tap();
    }
    await caption(page).tap();
    await btn(page, 'Compare moves').tap();
    await btn(page, /^Try .*Bxf7.*played/).tap();
    await expect(page.getByText('After 11. Bxf7+', { exact: true })).toBeVisible();
    await btn(page, 'Show reply').tap();
    await btn(page, /^Play …Rxf7/).tap();
    await expect(page.getByText('After 11… Rxf7', { exact: true })).toBeVisible();
    await btn(page, 'Reveal move').tap();
    await btn(page, /^Play Ng5/).tap();
    await expect(page.getByText('Instead of 12. Bg5', { exact: true })).toBeVisible();
    await fits(page);
  });

  for (const height of [635, 812]) {
    test(`a folded answer leaves the Review controls tappable at both edges at 375×${height}`, async ({ paired: page, app, browserName }) => {
      test.skip(browserName === 'firefox', 'Playwright’s Firefox stops reporting a touch pointer once the page has loaded, so the app gives the moves a mouse’s size');
      await page.setViewportSize({ width: 375, height });
      await start(page, app);
      await caption(page).tap();
      await btn(page, 'Ask why').tap();
      await page.getByLabel('Your Why Question').fill('Why not Ng5?');
      await btn(page, 'Ask the Coach why').tap();
      await coachIdle(page);
      await btn(page, 'Close question').tap();

      async function edges(target: Locator) {
        await inside(target);
        await expect.poll(() => target.evaluate(el => {
          const r = el.getBoundingClientRect();
          return [r.top + 2, r.top + r.height / 2, r.bottom - 2].every(y => el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
        }), { message: target.toString() }).toBe(true);
      }
      for (const name of ['Close', 'Ask why', 'Try axb4']) await edges(btn(page, name));
      await btn(page, 'Close').tap();
      for (const name of ['Review options', 'Ask why', 'Previous key moment', 'Next key moment', 'Try a move']) await edges(btn(page, name));
      const summary = await openSummary(page);
      for (const move of [summary.getByRole('listitem').getByRole('button').last(), summary.getByRole('button', { name: /^16… Nc6,/ })]) {
        await move.scrollIntoViewIfNeeded();
        await edges(move);
      }
      expect((await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(340);
      await btn(page, 'Close').tap();
      const box = await inside(btn(page, 'Try a move'));
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 2);
      await expect(btn(page, 'Back to Review')).toBeVisible();
    });
  }

  test('typing, a reply and a blind retry at the position being read', async ({ paired: page, app }) => {
    await start(page, app);
    await caption(page).tap();
    await btn(page, 'Ask why').tap();
    const box = page.getByLabel('Your Why Question');
    await expect(box).toBeFocused();
    for (const [width, height] of [[393, 364], [320, 240]] as const) {
      await page.setViewportSize({ width, height });
      await box.fill('a'.repeat(249));
      const diagram = page.getByRole('grid', { name: /at the bottom/ });
      const ask = btn(page, 'Ask the Coach why');
      const geometry = () => Promise.all([diagram, box, ask].map(control => control.boundingBox()));
      const initial = await geometry();
      await box.press('b');
      await expect(page.getByText('50 characters left')).toBeInViewport({ ratio: 1 });
      const visible = (await diagram.boundingBox())!;
      expect(await geometry()).toEqual(initial);
      expect(visible.y + visible.height).toBeLessThan((await box.boundingBox())!.y);
      await box.press('Backspace');
      await expect(page.getByTestId('why-chars-left')).toBeHidden();
      expect(await geometry()).toEqual(initial);
      await fits(page);
    }
    await page.setViewportSize({ width: 393, height: 335 });
    await box.fill('Why not Ng5?');
    await page.setViewportSize({width: 844, height: 187});
    await fits(page);
    await expect(box).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({width: 393, height: 335});
    await expect(box).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await box.press('Enter');
    await page.setViewportSize({ width: 393, height: 659 });
    await expect(page.getByLabel('Coach conversation')).toContainText('Why not Ng5?');
    await coachIdle(page);
    await expect(page.getByRole('region', { name: 'Coach', exact: true }).getByRole('button', { name: 'Done' })).toHaveCount(0);
    await fits(page);
    await btn(page, 'Close question').tap();
    await expect(note(page)).toBeVisible();
    await page.setViewportSize({ width: 375, height: 635 });
    await fits(page);
    await btn(page, 'Close').tap();
    await expect(caption(page)).toBeVisible();
    expect(await fenOf(page)).toBe(first);
  });
});

test('no key moments and a setup starting with Black still allow a move from the first position', async ({ paired: page, app }) => {
  const fen = '8/8/8/8/8/4k3/8/R3K3 b - - 0 40';
  const pgn = `[White "Alexanderthegreatest"]\n[Black "NewChessAccount"]\n[SetUp "1"]\n[FEN "${fen}"]\n\n40... Kd3 41. Ra3+ Kc4 42. Kd2 1/2-1/2`;
  const client = await CoachClient.connect(app.url, app.token);
  try {
    const { game } = await client.request('games.importPgn', { pgn, playerSide: 'black' });
    await page.goto(`${app.url}/#/review/${game.id}?view=score`);
    await expect(btn(page, 'Review options')).toBeVisible();
    await btn(page, 'First position').click();
    await expect(board(page)).toHaveAttribute('data-fen', fen);
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
    await expect(page.getByRole('button', { name: /^40… Kd3,/ })).toBeVisible();
    await btn(page, 'Next move').click();
    await btn(page, 'Compare moves').click();
    await expect(btn(page, /Showing Black chances/)).toBeVisible();
    await btn(page, 'First position').click();
    await page.setViewportSize({ width: 320, height: 568 });
    await fits(page);
    await play(page, 'e3d3');
    await expect(board(page)).not.toHaveAttribute('data-fen', fen);
  } finally {
    await client.close();
  }
});

test('with the Coach off, every mistake says why it fails and what the better move does', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const client = await CoachClient.connect(app.url, app.token);
  try {
    await client.request('settings.update', { coachProvider: 'off' });
    await page.goto(`${app.url}/#/review/1?ply=21`);
    await btn(page, 'Start the Review').click();
    await reviewMade(page);
    const words = page.getByRole('region', { name: 'Move comparison' });
    await expect(words).toContainText('Bxf7+ puts the bishop where Black’s rook can take it.');
    await expect(words).toContainText('axb4 takes Black’s bishop on b4.');
    // The desktop searches for what the quiet reply threatens.
    await btn(page, 'Next moment').click();
    await expect(words).toContainText('Black plays Qd5, which costs you a move to save the knight on f3.');
    await expect(words).toContainText('Ng5 attacks Black’s pawn on e4 and Black’s rook on f7.');
    // Nothing on the board shows a reason: the moves and their winning chances stand alone, and "Compare moves" stays.
    await page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /^16… Nc6,/ }).click();
    await expect(words).toContainText('16… Nc6');
    await expect(words).not.toContainText('best reply');
    // The same for a sound move with nothing to say.
    await page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /^13… Nxe5,/ }).click();
    await expect(words).toContainText('Best');
    await expect(words).not.toContainText('What changes');
    await expect(btn(page, 'Compare moves')).toBeVisible();
    // A phone shows the reason without opening anything.
    await page.setViewportSize({ width: 390, height: 664 });
    await btn(page, 'Previous key moment').click();
    await inside(btn(page, /^Black plays Qd5, which costs you a move/));
    await fits(page);
    // Nobody to ask, so nothing at the foot offers it.
    await inside(btn(page, 'Try a move'));
    await expect(btn(page, 'Ask why')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Coach off/ })).toHaveCount(0);

    const pgn = '[White "Legal"]\n[Black "Black"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0';
    const { game } = await client.request('games.importPgn', { pgn, playerSide: 'black' });
    await page.goto(app.url + '/#/review/' + game.id + '?view=score');
    await btn(page, 'Start the Review').click();
    await expect(btn(page, 'White mates in 2 (6. Bxf7+ Ke7 7. Nd5#).')).toBeVisible({ timeout: 60_000 });
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
    expect(await app.rows('coach_calls')).toEqual([]);
  } finally {
    await client.close();
  }
});

test('on a phone, Ask why isn’t offered before the first move, where there is no move to ask about', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const client = await CoachClient.connect(app.url, app.token);
  try {
    const { game } = await client.request('games.importPgn', { pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 1/2-1/2', playerSide: 'white' });
    await page.goto(app.url + '/#/review/' + game.id + '?view=score');
    await expect(page.getByText('No key moments')).toBeVisible({ timeout: 60_000 });
    await expect(btn(page, 'Ask why')).toHaveCount(0);
    await btn(page, 'Next move').click();
    await expect(btn(page, 'Ask why')).toBeVisible();
  } finally {
    await client.close();
  }
});

test('a repetition the players continued is not displayed as the end of their game', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const client = await CoachClient.connect(app.url, app.token);
  try {
    const pgn = '[Result "0-1"]\n\n1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. f3 e5 6. g4 Qh4# 0-1';
    const { game } = await client.request('games.importPgn', { pgn, playerSide: 'white' });
    await page.goto(app.url + '/#/review/' + game.id + '?view=score');
    await btn(page, 'Start the Review').click();
    await btn(page, /^4… Ng8,/).click({ timeout: 60_000 });
    await btn(page, 'After').click();
    await expect(page.getByText('White to play', { exact: true })).toBeVisible();
    await btn(page, 'Last position').click();
    await expect(page.getByText('Black wins', { exact: true })).toBeVisible();
  } finally {
    await client.close();
  }
});

test('at the start of the game the way on names the worst moment, which needn’t be the first', async ({ paired: page, app }) => {
  await finishedReview(app, 1);
  await page.goto(`${app.url}/#/review/1?view=score&ply=0`);
  await page.getByRole('button', { name: 'Worst moment' }).click();
  await expect(page.getByRole('heading', { name: 'Worst moment' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next moment' })).toBeVisible();
});

test('a summary opens over how the game ended, and only a move that went wrong is red', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const client = await CoachClient.connect(app.url, app.token);
  try {
    const { game } = await client.request('games.importPgn', { pgn: '[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Nxe5 Nxe5 0-1', playerSide: 'white' });
    await page.goto(`${app.url}/#/review/${game.id}?view=score`);
    await btn(page, 'Start the Review').click();
    await expect(btn(page, /^3\. Nxe5,/)).toBeVisible({ timeout: 60_000 });
    await page.goto(`${app.url}/#/games`);
    await expect(page.getByRole('heading', { name: 'Your games', exact: true })).toBeVisible();
    await page.goto(`${app.url}/#/review/${game.id}?view=score&ply=0`);
    const end = playLine(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f3e5', 'c6e5']).at(-1)!.fenAfter;
    await expect(board(page)).toHaveAttribute('data-fen', end);
    // Nothing on the board says that White resigned.
    await expect(page.getByText('Black wins', { exact: true })).toBeVisible();
    // A move of the Player's own goes on from there, and the way back leads there again.
    await play(page, 'd2d4', 'Review board');
    await btn(page, 'Back to Review').click();
    await expect(board(page)).toHaveAttribute('data-fen', end);
    await btn(page, 'Next move').click();
    const tint = (name: string) => square(page, name).evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(board(page)).not.toHaveAttribute('data-fen', end);
    const fine = await tint('e4');
    await btn(page, /^3\. Nxe5,/).click();
    await btn(page, 'After').click();
    await expect(page.locator('.grade-symbols')).toBeVisible();
    // Both squares are light or dark together with e4: only the grade can change the colour.
    await expect.poll(() => tint('f3')).not.toBe(fine);
  } finally {
    await client.close();
  }
});
