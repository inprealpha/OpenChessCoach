// Feature map: talking about a whole game, under its summary.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, fenOf, finishedReview, play, test, type AppFixture } from '../fixtures/app.ts';

const AFTER_QXD5 = 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3';

/** Two games of the Player's on different days: in the second they give their queen away. */
async function lostGame(app: AppFixture): Promise<number> {
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const c = await CoachClient.connect(app.url, app.token);
  const pgn = ['1. e4 e5 2. Qh5 Nc6 3. a3 Nf6', '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4 4. h3 Bh5'].map((moves, i) =>
    `[White "Us"]\n[Black "Them"]\n[Result "0-1"]\n[UTCDate "2026.01.0${i + 1}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Site "https://lichess.org/abcdef0${i}"]\n[TimeControl "300+0"]\n[Termination "Normal"]\n\n${moves} 0-1`).join('\n\n');
  await c.request('games.importPgns', { pgn, names: ['Us'] });
  await c.close();
  const { id } = app.app.db.prepare("SELECT id FROM games WHERE moves LIKE '%h3 Bh5' OR moves LIKE '%h2h3 g4h5'").get() as { id: number };
  await finishedReview(app, id);
  return id;
}

const box = (page: Page) => page.getByRole('textbox', { name: /^Your (Why Question|question)$/ });
async function ask(page: Page, question: string): Promise<void> {
  await box(page).fill(question);
  await page.getByRole('button', { name: /^Ask the Coach/ }).click();
}
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

for (const [width, height] of [[1280, 800], [390, 664], [320, 568], [740, 360]] as const) {
  test(`at ${width}px, a Player asks about the game they lost, and the Coach shows it on the board`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    const phone = width < 980;
    await page.setViewportSize({ width, height });
    const id = await lostGame(app);
    await page.goto(`${app.url}/#/review/${id}?ply=0`);
    const summary = page.getByRole('region', { name: 'Game summary' });
    const coachs = page.getByRole('region', { name: 'The Coach’s board' });
    const openBox = async () => { if (phone) await page.getByRole('button', { name: 'Ask', exact: true }).click(); };
    await expect(summary).toBeVisible();
    await shot(page, `summary-${width}`);
    await openBox();
    await expect(box(page)).toBeEnabled();
    await expect(box(page)).toHaveAttribute('placeholder', 'Ask about this game');

    // The Coach knows which game it is, and where it turned.
    app.coach.script({ kind: 'reply', show: { day: '2 January 2026', move: '3. Qg4' }, reply: { text: 'You lost it with 3. Qg4: the bishop takes your queen.', arrows: [{ uci: 'd1g4', brush: 'red' }], line: ['Qg4', 'Bxg4'], start: 'Game: from this position as White' } });
    await ask(page, 'Where did I lose this?');
    await expect(coachs).toBeInViewport({ ratio: 1 });
    await expect.poll(() => fenOf(page)).toBe(AFTER_QXD5);
    await expect(page.locator('.board')).toHaveCount(1);
    await expect(coachs.getByRole('heading')).toHaveText('This game');
    expect(app.coach.briefs.at(-1)).toMatchObject({ job: 'about-player', thisGame: expect.stringMatching(/Friday 2 January.*from under its summary.*The Player's [0-9]+: .*3\. Qg4 \d+→\d+.*The opponent's .*They have just read there: “/s) });
    await expect(page.getByRole('link', { name: 'Play on from here' })).toBeVisible();
    await shot(page, `shown-${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // Its line, then the way back to the game.
    await coachs.getByRole('button', { name: 'Next move' }).click();
    await expect.poll(() => fenOf(page)).toContain('/6Q1/');
    await coachs.getByRole('button', { name: 'Back to the Review' }).click();
    await expect(coachs).toHaveCount(0);
    await expect(page.locator('.arrows [data-brush="red"], .arrows .red')).toHaveCount(0);

    // Another game of theirs comes to the same place, and can be opened.
    app.coach.script({ kind: 'reply', show: { day: '1 January 2026', move: '3. a3' }, reply: { text: 'Here is one.' } });
    await ask(page, 'Show me one like it');
    await expect(coachs.getByRole('heading')).toHaveText('1 January, before 3. a3');
    await expect(coachs.getByRole('link', { name: 'Open game' })).toBeVisible();
    await shot(page, `another-${width}`);

    // To find: the move isn't told, and a wrong one is answered.
    app.coach.script({ kind: 'reply', show: { day: '2 January 2026', move: '3. Qg4', find: true }, reply: { text: 'What would you play here?' } });
    await ask(page, 'Let me try it');
    await expect(coachs.locator('.says')).toHaveText('Find White’s move.');
    await expect(coachs.getByRole('button', { name: /^Go to move/ })).toHaveCount(0);
    await play(page, 'd1g4');
    await expect(coachs.locator('.says')).toContainText('Qg4 is a blunder.');
    await shot(page, `tried-${width}`);
    await coachs.getByRole('button', { name: 'Show the move' }).click();
    await expect(coachs.locator('.says')).toContainText('3. Nc3 is the best move.');

    // From there to the Review's own page about the move.
    await coachs.getByRole('button', { name: 'Go to move 3' }).click();
    await expect(coachs).toHaveCount(0);
    await expect(summary).toHaveCount(0);
    await expect.poll(() => fenOf(page)).toBe(AFTER_QXD5);
    await expect(page.getByRole('button', { name: /3\. Qg4/ }).first()).toBeVisible();
    // The conversation about the game is put away: it isn't about this move.
    await expect(page.getByText('What would you play here?')).toBeHidden();
  });

  test(`at ${width}px, a question about a move of the game leads to the move, and to practice`, async ({ paired: page, app }) => {
    const phone = width < 980;
    await page.setViewportSize({ width, height });
    const id = await lostGame(app);
    await page.goto(`${app.url}/#/review/${id}?ply=5`);
    if (phone) await page.getByRole('button', { name: 'Ask why' }).click();
    app.coach.script({ kind: 'reply', reply: { text: 'Yes. In this game 4. h3 came too late as well.', start: 'Again: this position' } });
    await ask(page, 'Can we practise it?');
    await expect(page.locator('.log').getByRole('link', { name: /Play (this position again|on from here)/ })).toBeVisible();
    expect(app.coach.briefs.at(-1)).toMatchObject({ job: 'why' });
    expect(app.coach.lastStarts).not.toContain('Review: your last loss');
    await shot(page, `practise-${width}`);
    await page.getByRole('button', { name: '4. h3', exact: true }).last().click();
    const coachs = page.getByRole('region', { name: 'The Coach’s board' });
    await expect(coachs).toBeVisible();
    // A press of the keyboard's way back closes the board first.
    await page.keyboard.press('Escape');
    await expect(coachs).toHaveCount(0);
    await expect.poll(() => fenOf(page)).toBe(AFTER_QXD5);
  });
}
