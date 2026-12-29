// A visit to a tool belongs to the current Review. It must not require
// knowing the name of the layout the Player was using.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { board, boxOf, expect, fenOf, finishedReview, reviewMade, settled, test, type AppFixture } from '../fixtures/app.ts';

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
  await settled(p);
  const exit = button(p, 'Back to Review');
  await expect(exit).toHaveCount(1);
  await expect(exit).toBeInViewport({ ratio: 1 });
  const rect = await boxOf(exit);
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
  await tool(p, 'Game summary');
  await expect(summary).toBeVisible();
  await expect(button(p, 'Try this position')).toHaveCount(0);
  await p.goBack();
  await expect(summary).toHaveCount(0);
  await intact();
  await p.goForward();
  await expect(summary).toBeVisible();
  await button(p, 'Back to 12. Bg5').click();
  await expect(summary).toHaveCount(0);
  await intact();

  for (const name of ['Settings', 'Second chances', 'Puzzles', 'How you play: Player Profile']) {
    await p.getByRole('link', { name, exact: true }).click();
    await expect(board(p, 'Review board')).toHaveCount(0);
    await button(p, 'Back to Review').click();
    await intact();
  }
  await p.getByRole('link', { name: 'Lessons', exact: true }).click();
  await expect(p).toHaveURL(/#\/lessons\?/);
  await button(p, 'Back to Review').click();
  await intact();
  await p.getByRole('link', { name: 'Settings', exact: true }).click();
  await p.getByRole('link', { name: 'How you play: Player Profile', exact: true }).click();
  await expect(p).toHaveURL(/#\/profile$/);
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

  test('a Lesson offers both navigation and a way back to Review', async ({ paired: p, app }) => {
    await enter(p, app);
    await tool(p, 'Lessons');
    await p.getByRole('navigation', { name: 'Tracks' }).getByRole('link', { name: /^Openings/ }).tap();
    await p.getByRole('link', { name: /^Italian Game/ }).tap();
    await p.getByRole('button', { name: 'Start the Lesson' }).tap();
    await exitAtStart(p);
    const menu = button(p, 'More');
    await expect(menu).toBeVisible({ timeout: 3000 });
    await menu.tap();
    await p.getByRole('menuitem', { name: 'Settings', exact: true }).tap();
    // The Lesson, with a way back of its own, stays up until Settings can show at once.
    await expect(p.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await (await exitAtStart(p)).tap();
    await expect(button(p, 'Review options')).toBeVisible();
  });

  test('Next visits every key moment once, then leads to the summary', async ({ paired: p, app }) => {
    await enter(p, app);
    const seen = await p.getByRole('group', { name: 'Key moments' }).innerText();
    await button(p, 'Next key moment').tap();
    await expect(p.getByRole('group', { name: 'Key moments' })).not.toHaveText(seen);
    await expect(button(p, 'Next key moment')).toHaveCount(0);
    await button(p, 'Game summary').tap();
    await expect(p.getByRole('region', { name: 'Game summary' })).toBeVisible();
    // It is over: the way on isn't back to the last mistake.
    await p.getByRole('link', { name: 'Main menu', exact: true }).tap();
    await expect(p.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  });

  test('after a try the Review counts on from the move just tried', async ({ paired: p, app }) => {
    await finishedReview(app);
    await p.goto(`${app.url}/#/review/1?ply=0&tried=21`);
    await button(p, 'Next key moment').tap();
    await expect(p.getByRole('group', { name: 'Key moments' })).toContainText('2 / 2');
    await expect(button(p, 'Next key moment')).toHaveCount(0);
    await button(p, 'Previous key moment').tap();
    await expect(p.locator('.pair')).toContainText('11. Bxf7+');
  });

  test('Lessons keep the return visible while scrolling lists and traversing history', async ({ paired: p, app }) => {
    await enter(p, app);
    await button(p, 'Next key moment').tap();
    await tool(p, 'Flip board');
    const before = await fenOf(p);
    await button(p, 'Ask why').tap();
    const draft = p.getByRole('textbox', { name: 'Your Why Question' });
    await draft.fill('Can I save the knight?');
    await button(p, 'Close question').tap();

    await tool(p, 'Lessons');
    await p.getByRole('navigation', { name: 'Tracks' }).getByRole('link', { name: /^Openings/ }).tap();
    const heading = p.getByRole('heading', { name: 'Openings', exact: true });
    const exit = await exitAtStart(p);
    const target = await boxOf(exit);
    expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(target.y + target.height);
    // On into a Lesson, back, and forward again: the way back to the Review stays.
    const lesson = p.getByRole('link', { name: /^Italian Game/ });
    await lesson.scrollIntoViewIfNeeded();
    await lesson.tap();
    const start = p.getByRole('button', { name: 'Start the Lesson' });
    await expect(start).toBeVisible();
    await p.goBack();
    await expect(lesson).toBeInViewport();
    await exitAtStart(p);
    await p.goForward();
    await expect(start).toBeVisible();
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
      await tool(p, 'Settings');
      const back = await exitAtStart(p);
      await back.tap();
      await expect(button(p, 'Review options')).toBeVisible();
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

  // WebKit crashed here while the app added its steps with `pushState`.
  test('two steps above the Review, a step back and a reload', { tag: '@browsers' }, async ({ paired: p, app }) => {
    await enter(p, app);
    const prior = await fenOf(p);
    await button(p, 'Try a move').tap();
    await expect(button(p, 'Back to Review')).toBeVisible();
    await tool(p, 'Settings');
    await expect(p.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await p.goBack();
    await expect(button(p, 'Back to Review')).toBeVisible();
    await p.reload();
    await reviewMade(p);
    await expect(board(p)).toHaveAttribute('data-fen', prior);
  });
});

test('two addresses one right after the other end on the second', async ({ paired: p, app }) => {
  await enter(p, app);
  await p.goto(`${app.url}/#/games`);
  await settled(p);
  await p.evaluate(() => {
    location.hash = '#/second-chances';
    // The router hears of the first, and the browser hasn't shown it yet.
    addEventListener('hashchange', () => (location.hash = '#/second-chances?game=1'), { once: true });
  });
  // Among all games it would ask "What would you play".
  await expect(p.getByText('Find a better move for')).toBeVisible();
});

test('a screen left and opened again at once is a new one', async ({ paired: p, app }) => {
  await enter(p, app);
  await p.goto(`${app.url}/#/games`);
  await settled(p);
  await p.locator('main h1').evaluate((h) => h.setAttribute('data-before', ''));
  await p.evaluate(() => {
    location.hash = '#/settings';
    addEventListener('hashchange', () => (location.hash = '#/games'), { once: true });
  });
  await expect(p.locator('[data-before]')).toHaveCount(0);
  await expect(p.getByRole('heading', { level: 1, name: 'Games' })).toBeVisible();
});

for (const [width, height] of [[1280, 800], [390, 664]] as const) {
  test(`at ${width}px, a Review leads through the two costliest of five key moments, and the others wait behind one line`, async ({ paired: page, app }) => {
    const phone = width < 980;
    await page.setViewportSize({ width, height });
    const c = await CoachClient.connect(app.url, app.token);
    const { game } = await c.request('games.importPgn', { playerSide: 'white', pgn: '[White "Us"]\n[Black "Them"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 f5 3. Nxe5 Qf6 4. Nc4 fxe4 5. Nc3 c6 6. d3 d5 7. Na3 Bf5 8. dxe4 dxe4 9. Bc4 Bb4 10. Bd2 Nd7 11. O-O O-O-O 12. Qe2 Nh6 13. h3 g5 14. g4 Bg6 15. Nd1 Ne5 16. Bxb4 Nf3+ 17. Kh1 Qf4 18. Qxf3 Qxf3+ 19. Kh2 Nxg4+ 20. hxg4 h5 21. Be6+ Kb8 22. Ne3 hxg4+ 23. Kg1 Rh1# 0-1' });
    const { moments } = await c.request('review.start', { gameId: game.id });
    await c.close();
    expect(moments.map((m) => m.san)).toEqual(['Na3', 'h3', 'g4', 'Nd1', 'Kh1']);
    const wrote = () => app.rows<{ moments: string }>('reviews').then((rows) => (JSON.parse(rows[0]!.moments) as { san: string; explanation: string }[]).filter((m) => m.explanation).map((m) => m.san));

    await page.goto(`${app.url}/#/review/${game.id}`);
    const count = (text: string) => expect(phone ? page.getByRole('group', { name: 'Key moments' }) : page.locator('.subject')).toContainText(text);
    await count('1 / 2');
    // One left at once isn't written about, and the Coach is paid for nothing.
    await expect.poll(wrote).toContain('g4');
    await page.getByRole('button', { name: 'Next key moment' }).click();
    await count('2 / 2');
    // The way ends there: the story of the game comes next.
    await page.getByRole('button', { name: phone ? 'Game summary' : /^Game summary$/ }).last().click();
    const summary = page.getByRole('region', { name: 'Game summary' });
    const listed = summary.locator('ol').first().getByRole('button');
    await expect(listed).toHaveText([/14\. g4/, /15\. Nd1/]);
    // The Coach is paid only for what the Player is led to.
    await expect.poll(wrote).toEqual(['g4', 'Nd1']);

    await summary.getByRole('button', { name: '3 more' }).press('Enter');
    await expect(listed).toHaveText([/14\. g4/, /15\. Nd1/, /7\. Na3/, /13\. h3/, /17\. Kh1/]);
    await expect(summary.getByRole('button', { name: '3 more' })).toHaveCount(0);
    await expect(listed.nth(2)).toBeFocused();
    // 7. Na3 stands after 15. Nd1: the numbers go on, and the game goes back.
    await listed.nth(2).click();
    await count(phone ? 'Earlier 3 / 5' : 'Earlier in the game');
    await page.getByRole('button', { name: 'Next key moment' }).click();
    await count('4 / 5');
    await expect(page.getByText(/^Earlier/)).toHaveCount(0);
  });
}
