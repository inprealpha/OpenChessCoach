// Feature map: Second look, practice from finished games.
import type { Page } from '@playwright/test';
import { board, coachIdle, coachPanel, expect, fenOf, play, square, test, type AppFixture } from '../fixtures/app.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const choices = (page: Page) => page.getByRole('group', { name: 'Your choices' });

async function enter(page: Page, app: AppFixture) {
  await page.goto(`${app.url}/#/games`);
  await page.getByRole('link', { name: 'Second look' }).click();
  await expect(page.getByRole('heading', { name: /What would you play/ })).toBeVisible();
}

async function blind(page: Page) {
  await expect(coachPanel(page)).toHaveCount(0);
  await expect(board(page).locator('[data-grade]')).toHaveCount(0);
  await expect(page.getByText(/Best|Good|Mistake|Inaccuracy|Blunder/)).toHaveCount(0);
}

async function phase(page: Page, name: string) {
  const steps = page.getByRole('list', { name: 'Second look steps' });
  await expect(steps).toBeInViewport({ ratio: 1 });
  await expect(steps.locator('[aria-current="step"]')).toHaveText(name);
}

async function importGame(page: Page, game: string, name: string) {
  await page.getByLabel('PGN', { exact: true }).fill(`[White "Player"]\n[Black "${name}"]\n[Result "1-0"]\n\n${game} 1-0`);
  await button(page, 'Import PGN').click();
  await page.getByRole('radio', { name: 'White' }).check();
  await button(page, 'Import PGN').click();
  await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible();
}

for (const width of [1280, 390]) {
  test(`at ${width}px, stick or switch before the grades and try the same capture on both boards`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await enter(page, app);
    await expect(board(page)).toHaveAccessibleName('Second look board');
    await expect(page.getByText(/5… exd4/)).toBeVisible();
    await expect(page.getByText('White to play', { exact: true })).toBeVisible();
    await phase(page, 'Move');
    const start = await fenOf(page);
    await blind(page);
    await play(page, 'd1d4');
    await expect(page.getByRole('heading', { name: 'Play as Black.' })).toBeVisible();
    await phase(page, 'Reply');
    await blind(page);
    await page.keyboard.press('ArrowLeft');
    expect(await fenOf(page)).toBe(start);
    await button(page, 'Back to the reply').click();
    await play(page, 'a7a6');
    await expect(button(page, 'Keep Qxd4')).toBeInViewport({ ratio: 1 });
    await phase(page, 'Decide');
    await button(page, 'Change my move').click();
    expect(await fenOf(page)).toBe(start);
    await blind(page);
    expect(await app.rows('practice_turns')).toEqual([]);
    await play(page, 'c3d4');
    await expect(page.getByText('The change helped.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Second look steps' })).toHaveCount(0);
    await expect(page.getByText(/Bxd4 takes your queen.*same move takes your pawn/)).toBeInViewport({ ratio: 1 });
    await expect(choices(page)).toBeInViewport({ ratio: 1 });
    await expect(choices(page)).toContainText('First move Qxd4');
    await expect(choices(page).getByRole('button', { name: /First move/ })).toContainText('Blunder');
    await expect(choices(page).getByRole('button', { name: /As Black/ })).toContainText('a6');
    await expect(choices(page).getByRole('button', { name: /New move/ })).toContainText('Best');
    await expect(page.getByRole('button', { name: /In the game/ })).toContainText('cxd4 Bb4+');
    await button(page, 'Qxd4 Bxd4').click();
    await expect(square(page, 'd1')).toHaveAccessibleName(/empty/);
    await expect(square(page, 'd4')).toHaveAccessibleName(/black bishop/);
    await button(page, 'cxd4 Bxd4').click();
    await expect(square(page, 'd1')).toHaveAccessibleName(/white queen/);
    await page.keyboard.press('ArrowLeft');
    await expect(square(page, 'd4')).toHaveAccessibleName(/white pawn/);
    await choices(page).getByRole('button', { name: /New move/ }).click();
    const changed = await fenOf(page);
    await play(page, 'd7d6');
    await expect(page.getByRole('heading', { name: 'Your own line' })).toBeVisible();
    await button(page, 'Back to choices').click();
    expect(await fenOf(page)).toBe(changed);
    expect(await app.rows('practice_turns')).toMatchObject([{ game_id: 1, ply: 11, first_move: 'd1d4', reply: 'a7a6', final_move: 'c3d4', solo: 0 }]);
    expect(await app.rows('reviews')).toEqual([]);
    expect(await app.rows('coach_calls')).toEqual([]);
    await button(page, 'Ask the Coach why').click();
    await coachIdle(page);
    const [row] = await app.rows<{ brief: string }>('coach_calls');
    const brief = JSON.parse(row!.brief);
    expect(brief).toMatchObject({ fen: start, job: 'why', move: { uci: 'c3d4' } });
    expect(brief.question).toContain('Qxd4');
    expect(brief.candidates).toContainEqual(expect.objectContaining({ san: 'Qxd4', asked: true }));
    await page.keyboard.press('Escape');
    await button(page, 'Next turn').click();
    await expect(page.getByRole('heading', { name: /What would you play/ })).toBeVisible();
    await blind(page);
    expect(await fenOf(page)).not.toBe(start);
  });
}

test('small phones can reach the reply, change and return controls in either orientation', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await enter(page, app);
  async function fits() {
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    const size = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
    expect(size[0]).toBe(size[1]);
  }
  for (const [width, height] of [[393, 659], [375, 548], [773, 320], [320, 568]] as const) {
    await page.setViewportSize({ width, height });
    await fits();
    const menu = (await button(page, 'Navigation').boundingBox())!;
    const title = (await page.getByRole('heading', { name: 'Second look' }).boundingBox())!;
    expect(title.x).toBeGreaterThanOrEqual(menu.x + menu.width);
    await phase(page, 'Move');
    await expect(page.getByText(/Try the reply that worries you/)).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Flip board')).toBeInViewport({ ratio: 1 });
  }
  await play(page, 'd1d4');
  await page.setViewportSize({ width: 568, height: 320 });
  await fits();
  await play(page, 'c5d4');
  await blind(page);
  await button(page, 'Change my move').click();
  await fits();
  await play(page, 'c3d4');
  await expect(choices(page)).toBeVisible();
  await button(page, 'Qxd4 Bxd4').click();
  await expect(square(page, 'd1')).toHaveAccessibleName(/empty/);
  await fits();
  await page.setViewportSize({ width: 320, height: 568 });
  await button(page, 'cxd4 Bxd4').click();
  await expect(square(page, 'd1')).toHaveAccessibleName(/white queen/);
  await expect(page.getByRole('link', { name: 'Back to games' })).toBeInViewport({ ratio: 1 });
  await fits();
});

test('keeping a good move shows three different kinds of evidence and a later solo check', async ({ paired: page, app }) => {
  await enter(page, app);
  await play(page, 'c3d4');
  await play(page, 'c5b4');
  await button(page, 'Keep cxd4').click();
  await expect(page.getByText(/stayed with cxd4/)).toBeVisible();
  await expect(choices(page).getByRole('button')).toHaveCount(2);
  await page.getByText(/My Second look record/).click();
  await expect(page.getByText(/0 times in 1 turn/)).toBeVisible();
  await page.getByRole('link', { name: 'Back to games' }).click();
  app.clock.advance(86_400_000);
  await importGame(page, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7 5. cxd5 exd5 6. e3', 'Return');
  await enter(page, app);
  await expect(page.getByText(/One move this time/)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Second look steps' })).toHaveCount(0);
  await expect(page.getByText(/5… exd5/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/One move this time/)).toBeVisible();
  await blind(page);
  await play(page, 'g1f3');
  await expect(page.getByText(/One move today/)).toBeVisible();
  await expect(choices(page).getByRole('button')).toHaveCount(1);
  await page.getByText(/My Second look record/).click();
  await expect(page.getByText(/of 1 earned Best or Good without/)).toBeVisible();
  expect(await app.rows('practice_turns')).toMatchObject([{ solo: 0 }, { solo: 1, follows: 1, first_move: 'g1f3', reply: null }]);
  expect(await app.rows('coach_calls')).toEqual([]);
  await page.getByRole('link', { name: 'Back to games' }).click();
  const more = button(page, /^More: Return/);
  await more.click();
  await button(page, 'I played Black').click();
  await expect(page.getByRole('alertdialog')).toContainText('Changing sides removes');
  await button(page, 'Cancel').click();
  expect(await app.rows('practice_turns')).toHaveLength(2);
  await more.click();
  await button(page, 'I played Black').click();
  await button(page, 'Yes, I played Black').click();
  await expect.poll(() => app.rows('practice_turns')).toHaveLength(1);
  await button(page, /^More: Player/).click();
  await button(page, 'Delete game').click();
  await button(page, 'Yes, delete it').click();
  await expect.poll(() => app.rows('games')).toHaveLength(1);
});

test('two devices cannot record duplicate improvements', async ({ paired: page, app }) => {
  await enter(page, app);
  const second = await page.context().newPage();
  await enter(second, app);
  expect(await fenOf(second)).toBe(await fenOf(page));
  for (const device of [page, second]) {
    await play(device, 'c3d4');
    await play(device, 'c5b4');
    await button(device, 'Change my move').click();
    await play(device, 'd1d4');
  }
  await expect(page.getByText('Your first move graded higher.')).toBeVisible();
  await expect(second.getByRole('alert')).toContainText('already been checked');
  await button(second, 'Try another turn').click();
  await expect(second.getByRole('heading', { name: /What would you play/ })).toBeVisible();
  expect(await app.rows('practice_turns')).toHaveLength(1);
  await second.close();
});

test('at 360px a mate checks itself, and a completed turn cannot be repeated', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${app.url}/#/games`);
  await importGame(page, '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. a3 a6 5. Qxf7#', 'Mate');
  await enter(page, app);
  await play(page, 'h5f7');
  await expect(page.getByText('Checkmate with Qxf7#.')).toBeVisible();
  await expect(choices(page).getByRole('button')).toHaveCount(1);
  await expect(square(page, 'f7')).toHaveAccessibleName(/white queen/);
  expect(await app.rows('practice_turns')).toMatchObject([{ first_move: 'h5f7', final_move: 'h5f7', reply: null }]);
  await page.reload();
  await expect(page.getByRole('heading', { name: /What would you play/ })).toBeVisible();
  await expect(square(page, 'f7')).toHaveAccessibleName(/black pawn/);
});
