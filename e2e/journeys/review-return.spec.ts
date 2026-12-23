// A visit to a tool belongs to the current Review. It must not require
// knowing the name of the layout the Player was using.
import type { Page } from '@playwright/test';
import { board, expect, fenOf, finishedReview, reviewMade, test, type AppFixture } from '../fixtures/app.ts';

function button(p: Page, name: string | RegExp) {
  return p.getByRole('button', { name, exact: true });
}

async function enter(p: Page, app: AppFixture) {
  await finishedReview(app);
  await p.goto(app.url + '/#/games');
  // Its first key moment, not the costliest it would open on.
  await p.goto(app.url + '/#/review/1?ply=21');
  await reviewMade(p);
}

async function tool(p: Page, name: string) {
  await button(p, 'Review options').click();
  await p.getByRole('menuitem', { name, exact: true }).click();
}

async function exitAtStart(p: Page) {
  const exit = button(p, 'Back to Review');
  await expect(exit).toHaveCount(1);
  await expect(exit).toBeInViewport({ ratio: 1 });
  const rect = (await exit.boundingBox())!;
  expect(rect.x).toBeLessThanOrEqual(24);
  expect(rect.y).toBeLessThanOrEqual(8);
  expect(rect.height).toBeGreaterThanOrEqual(44);
  return exit;
}

test('browser Back and the visible return lead to the same live decision without accumulating pages', async ({ paired: p, app }) => {
  await enter(p, app);
  const calls = await app.rows('coach_calls');
  await button(p, 'Next moment').click();
  await button(p, 'Flip board').click();
  const prior = await fenOf(p);
  const draft = p.getByRole('textbox', { name: 'Your Why Question' });
  await draft.fill('Can I save the knight?');
  async function intact() {
    await expect(button(p, 'Review options')).toBeVisible();
    await expect(board(p)).toHaveAttribute('data-fen', prior);
    await expect(board(p)).toHaveAttribute('data-orientation', 'black');
    await expect(draft).toHaveValue('Can I save the knight?');
  }

  const summary = p.getByRole('region', { name: 'Game summary' });
  const other = board(p, 'Switch sides board');
  for (const [name, there, back] of [['Game summary', summary, 'Back to 12. Bg5'], ['Switch sides', other, 'Back to Review']] as const) {
    await tool(p, name);
    await expect(there).toBeVisible();
    await p.goBack();
    await expect(there).toHaveCount(0);
    await intact();
    await p.goForward();
    await expect(there).toBeVisible();
    await button(p, back).click();
    await expect(there).toHaveCount(0);
    await intact();
  }

  // From the summary to Switch sides is still one step above the Review.
  await tool(p, 'Game summary');
  await summary.getByRole('button', { name: 'Switch sides', exact: true }).click();
  await expect(other).toBeVisible();
  await button(p, 'Back to Review').click();
  await intact();

  for (const name of ['Board', 'Settings', 'Learn', 'Player Profile']) {
    await p.getByRole('link', { name, exact: true }).click();
    await expect(board(p, 'Review board')).toHaveCount(0);
    await button(p, 'Back to Review').click();
    await intact();
  }
  await p.getByRole('link', { name: 'Learn', exact: true }).click();
  await p.locator('a[href="#/lessons"]').click();
  await expect(p).toHaveURL(/#\/lessons$/);
  await button(p, 'Back to Review').click();
  await intact();
  await p.getByRole('link', { name: 'Settings', exact: true }).click();
  await p.getByRole('link', { name: 'Board', exact: true }).click();
  await expect(p).toHaveURL(/#\/board$/);
  await p.goBack();
  await expect(p).toHaveURL(/#\/settings\?/);
  await button(p, 'Back to Review').click();
  await intact();
  expect(await app.rows('coach_calls')).toEqual(calls);
  await p.goBack();
  await expect(p).toHaveURL(/#\/games$/);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 393, height: 659 } });

  test('the Board offers both navigation and a way back to Review', async ({ paired: p, app }) => {
    await enter(p, app);
    await tool(p, 'Board');
    await exitAtStart(p);
    const menu = button(p, 'Board options');
    await expect(menu).toBeVisible({ timeout: 3000 });
    await menu.tap();
    await p.getByRole('menuitem', { name: 'Settings', exact: true }).tap();
    await (await exitAtStart(p)).tap();
    await expect(button(p, 'Review options')).toBeVisible();
  });

  test('Next visits every key moment once, then leads to the summary', async ({ paired: p, app }) => {
    await enter(p, app);
    const seen = [await p.getByRole('group', { name: 'Key moments' }).innerText()];
    for (let left = 3; left > 0; left--) {
      await button(p, 'Next key moment').tap();
      await expect(p.getByRole('group', { name: 'Key moments' })).not.toHaveText(seen.at(-1)!);
      seen.push(await p.getByRole('group', { name: 'Key moments' }).innerText());
    }
    expect(new Set(seen).size).toBe(4);
    await expect(button(p, 'Next key moment')).toHaveCount(0);
    await button(p, 'Game summary').tap();
    await expect(p.getByRole('region', { name: 'Game summary' })).toBeVisible();
  });

  test('Practice keeps the return visible while scrolling lists and traversing history', async ({ paired: p, app }) => {
    await enter(p, app);
    await button(p, 'Next key moment').tap();
    await tool(p, 'Flip board');
    const before = await fenOf(p);
    await button(p, 'Ask why').tap();
    const draft = p.getByRole('textbox', { name: 'Your Why Question' });
    await draft.fill('Can I save the knight?');
    await button(p, 'Close question').tap();
    const learn = p.getByRole('navigation', { name: 'Learn' });

    await tool(p, 'Practice');
    const chances = learn.getByRole('link', { name: /^Second chances/ });
    await chances.scrollIntoViewIfNeeded();
    await exitAtStart(p);
    await chances.tap();
    await expect(p.getByRole('heading', { level: 1, name: 'Second chances' })).toBeVisible();
    await p.goBack();
    await expect(chances).toBeInViewport();
    await exitAtStart(p);
    await p.goForward();
    await expect(p.getByRole('heading', { level: 1, name: 'Second chances' })).toBeVisible();
    await (await exitAtStart(p)).tap();

    await tool(p, 'Practice');
    await learn.getByRole('link', { name: /^Lessons/ }).tap();
    await p.getByRole('navigation', { name: 'Tracks' }).getByRole('link', { name: /^Openings/ }).tap();
    const heading = p.getByRole('heading', { name: 'Openings', exact: true });
    const exit = await exitAtStart(p);
    const target = (await exit.boundingBox())!;
    expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(target.y + target.height);
    await exit.tap();

    await tool(p, 'Practice');
    await learn.getByRole('link', { name: /^Puzzles/ }).tap();
    await expect(board(p, 'Puzzle board')).toBeVisible();
    await p.getByText('Choose what to practise', { exact: true }).tap();
    await p.getByRole('link', { name: /^Italian Game/ }).scrollIntoViewIfNeeded();
    await (await exitAtStart(p)).tap();
    await expect(board(p)).toHaveAttribute('data-fen', before);
    await expect(board(p)).toHaveAttribute('data-orientation', 'black');
    await expect(p.getByRole('navigation', { name: 'Game moves' }).locator('[aria-current="step"]')).toHaveText(/Before\s+12\. Bg5/);
    await button(p, 'Ask why').tap();
    await expect(draft).toHaveValue('Can I save the knight?');
  });

  test('the same upper-left target in both orientations, and a move picked in the summary stays', async ({ paired: p, app }) => {
    await enter(p, app);
    for (const viewport of [{ width: 393, height: 659 }, { width: 812, height: 375 }, { width: 320, height: 568 }]) {
      await p.setViewportSize(viewport);
      for (const name of ['Switch sides', 'Why axb4 first?']) {
        if (name.startsWith('Why')) await button(p, name).tap();
        else await tool(p, name);
        const back = await exitAtStart(p);
        await expect(board(p)).toBeInViewport({ ratio: 1 });
        await back.tap();
        await expect(button(p, 'Review options')).toBeVisible();
      }
    }
    await p.setViewportSize({ width: 393, height: 659 });
    // A move picked in the summary is the new place, and Back doesn't undo it.
    await tool(p, 'Summary and all moves');
    await button(p, /Go to move 9… d5/).tap();
    await expect(button(p, 'Review options')).toBeVisible();
    await expect(p.getByRole('navigation', { name: 'Game moves' }).locator('[aria-current="step"]')).toHaveText(/After\s+9… d5/);
    await p.goBack();
    await expect(p).toHaveURL(/#\/games$/);
  });

  test('a back gesture closes the question and retains the decision and draft', async ({ paired: p, app }) => {
    await enter(p, app);
    await button(p, 'Next key moment').tap();
    const prior = await fenOf(p);
    await button(p, 'Ask why').tap();
    const draft = p.getByRole('textbox', { name: 'Your Why Question' });
    await expect(draft).toBeFocused();
    await draft.fill('How about a pin?');
    expect(p.url()).not.toContain('pin');
    await p.goBack();
    await expect(button(p, 'Ask why')).toBeVisible();
    await expect(board(p)).toHaveAttribute('data-fen', prior);
    await p.goForward();
    await expect(draft).toHaveValue('How about a pin?');
    await button(p, 'Close question').tap();
    await expect(button(p, 'Ask why')).toBeVisible();
    await p.goBack();
    await expect(p).toHaveURL(/#\/games$/);
  });

  test('the browser can leave a timing comparison without losing the explanation or the position', async ({ paired: p, app }) => {
    await enter(p, app);
    const prior = await fenOf(p);
    await button(p, /^Bxf7\+ was a mistake/).tap();
    await button(p, 'Why axb4 first?').tap();
    await expect(board(p, 'Timing board')).toBeVisible();
    await p.goBack();
    await expect(button(p, 'Done')).toBeVisible();
    await expect(board(p)).toHaveAttribute('data-fen', prior);
    await p.goForward();
    await expect(board(p, 'Timing board')).toBeVisible();
    await (await exitAtStart(p)).tap();
    await expect(button(p, 'Done')).toBeVisible();
    await button(p, 'Done').tap();
    await tool(p, 'Settings');
    await (await exitAtStart(p)).tap();
    await expect(board(p)).toHaveAttribute('data-fen', prior);
  });
});
