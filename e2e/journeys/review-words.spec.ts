// How the Coach's words reach a Review that is already open.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { coachIdle, expect, openQuestion, openSummary, reviewMade, settled, test, type AppFixture } from '../fixtures/app.ts';

const comparison = (page: Page) => page.getByRole('region', { name: 'Move comparison' });
const writing = (page: Page) => page.getByText(/^The Coach is writing about/);
const listed = (page: Page, name: RegExp) => page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name });
/** Read by the board, with no Coach. */
const CHECKED = 'Black plays Qd5, which costs you a move to save the knight on f3.';
/** The fake Coach's own words about the same move, the game's costliest: a Review opens there. */
const COACH = 'Bg5 was a mistake.';

/** The fake Coach thinks until told to go on. `asked` has the move of each call, or its job. */
function thinking(app: AppFixture) {
  const ask = app.coach.ask.bind(app.coach);
  const waiting = new Map<string, () => void>();
  const asked: string[] = [];
  app.coach.ask = async (call, onText) => {
    const about = call.brief.job === 'review-moment' ? call.brief.move!.san : call.brief.job;
    asked.push(about);
    await new Promise<void>((resolve) => waiting.set(about, resolve));
    return ask(call, onText);
  };
  // Two are asked for at once, in either order.
  return { asked: () => [...asked].sort(), answer: (about: string) => waiting.get(about)!() };
}

async function make(page: Page, app: AppFixture) {
  await page.goto(`${app.url}/#/review/1`);
  await page.getByRole('button', { name: 'Start the Review' }).click();
  await reviewMade(page);
}

test('a Review opens once it is graded, and the Coach’s words come for what the Player opens', async ({ paired: page, app }) => {
  const coach = thinking(app);
  await make(page, app);
  // Everything but the Coach's words is there, with the reason read from the board.
  await expect(comparison(page)).toContainText(CHECKED);
  await expect(writing(page)).toHaveText('The Coach is writing about this move…');
  await expect.poll(coach.asked).toEqual(['Bg5', 'Bxf7+']);
  const first = comparison(page).getByText(CHECKED);
  await expect(comparison(page)).toContainText('Ng5 attacks Black’s pawn on e4');

  // Its words take the place of both reasons: they say the same and more.
  coach.answer('Bg5');
  await expect(comparison(page)).toContainText(COACH);
  await expect(first).toHaveCount(0);
  await expect(comparison(page)).not.toContainText('Ng5 attacks Black’s pawn on e4');
  await expect(writing(page)).toHaveCount(0);

  // The next moment was read ahead, so its words are there as it opens, first.
  coach.answer('Bxf7+');
  await expect.poll(async () => JSON.parse((await app.rows<{ moments: string }>('reviews'))[0]!.moments)[0].explanation).toBeTruthy();
  const next = page.getByRole('button', { name: 'Next moment' });
  await next.click();
  await expect(comparison(page)).toContainText('Bxf7+ was a mistake.');
  await expect(writing(page)).toHaveCount(0);
  // After the last one, the overview is read ahead, and Next has nowhere left to go.
  await expect(next).toHaveCount(0);
  await expect.poll(coach.asked).toEqual(['Bg5', 'Bxf7+', 'review-overview']);

  // Back at the costliest, the Coach's words are still there alone.
  await listed(page, /^12\. Bg5,/).click();
  await expect(comparison(page)).toContainText(COACH);
  await expect(first).toHaveCount(0);

  const summary = await openSummary(page);
  await expect(summary).toContainText('The Coach is writing about the whole game…');
  coach.answer('review-overview');
  await expect(summary).toContainText('Black had little room for error at 9… d5');
  await expect(writing(page)).toHaveCount(0);

  // It is all saved: reopened, nothing is asked for again.
  await page.reload();
  await expect(comparison(page)).toContainText(COACH);
  await page.waitForTimeout(1000);
  expect(coach.asked()).toHaveLength(3);
  expect((await app.rows<{ job: string }>('coach_calls'))).toHaveLength(3);
});

for (const height of [664, 844]) {
  test(`on a phone at 390×${height}, the line about the Coach writing stands below the reason`, { tag: '@browsers' }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width: 390, height });
    thinking(app);
    await make(page, app);
    await page.getByRole('button', { name: CHECKED }).click();
    await expect(writing(page)).toBeVisible();
    const textEnds = await comparison(page).getByText(CHECKED).evaluate((p) => {
      const text = document.createRange();
      text.selectNodeContents(p);
      return text.getBoundingClientRect().bottom;
    });
    expect((await writing(page).boundingBox())!.y).toBeGreaterThanOrEqual(textEnds);
  });
}

test('leaving a Review while the Coach writes costs nothing, and it is there on return', async ({ paired: page, app }) => {
  const coach = thinking(app);
  await make(page, app);
  await expect.poll(coach.asked).toHaveLength(2);
  await page.reload();
  await expect(writing(page)).toBeVisible();
  coach.answer('Bg5');
  await expect(comparison(page)).toContainText(COACH);
  expect(coach.asked()).toEqual(['Bg5', 'Bxf7+']);
});

test('a part the Coach fails to write says so and is asked for again only on request', async ({ paired: page, app }) => {
  const ask = app.coach.ask.bind(app.coach);
  let calls = 0;
  app.coach.ask = async (call, onText) => {
    if (call.brief.move?.san === 'Bg5' && ++calls === 1) throw new Error('no answer');
    return ask(call, onText);
  };
  await make(page, app);
  await expect(comparison(page)).toContainText('The Coach couldn’t write about this move.');
  await expect(comparison(page)).toContainText(CHECKED);
  // The others don't mind.
  await page.getByRole('button', { name: 'Next moment' }).click();
  await expect(comparison(page)).toContainText('Bxf7+ was a mistake.');
  await listed(page, /^12\. Bg5,/).click();
  await page.waitForTimeout(1000);
  expect(calls).toBe(1);
  // A link in the sentence: the screen has its one filled button already.
  await expect(page.getByRole('button', { name: 'Ask again' })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.getByRole('button', { name: 'Ask again' }).click();
  await expect(comparison(page)).toContainText(COACH);
  expect(calls).toBe(2);
});

test('at a limit a phone keeps the grades, and the open part comes once the limit is over', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await app.script({ kind: 'limit' });
  await page.goto(`${app.url}/#/review/1?view=score`);
  const start = page.getByRole('button', { name: 'Start the Review' });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.click();
  const saved = page.getByRole('button', { name: /Grades saved .*Coach options/ });
  await expect(saved).toBeVisible({ timeout: 90_000 });
  expect(await app.rows('graded_moves')).toHaveLength(48);
  await page.reload();
  await saved.click();
  await expect(page.getByText(/Explanations pending/)).toBeVisible();
  app.clock.advance(16 * 60_000);
  await expect(saved).toHaveCount(0);
  await expect.poll(async () => JSON.parse((await app.rows<{ moments: string }>('reviews'))[0]!.moments)[1].explanation).toBeTruthy();
});

for (const [width, height] of [[1280, 800], [390, 664], [320, 568]] as const) {
  test(`at ${width}px, the opening's last note says what strong players often do next with the Player's side`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height });
    const client = await CoachClient.connect(app.url, app.token);
    const moves = '1. e4 c5 2. Nc3 Nc6 3. Nf3 g6 4. Bc4 Bg7 5. d3 d6 6. O-O Nf6 7. Bg5 O-O 8. Qd2 Bg4 9. Ne2 Bxf3 10. gxf3 Qd7 11. Kh1 Ne5 12. Qf4 Nxc4 13. dxc4 Rac8';
    const { game } = await client.request('games.importPgn', { pgn: `[White "Me"]\n[Black "Pat"]\n[Result "1-0"]\n\n${moves} 1-0`, playerSide: 'white' });
    await client.close();
    await page.goto(`${app.url}/#/review/${game.id}?view=score`);
    await page.getByRole('button', { name: 'Start the Review' }).click();
    // This game has one key moment, so a phone has no "Next key moment" to wait for.
    await expect(page.getByRole('button', { name: 'Previous key moment' })).toBeVisible({ timeout: 90_000 });
    await page.keyboard.press('Home');
    const forward = page.getByRole('button', { name: 'Next move', exact: true });
    await forward.click();
    await expect(page.getByText(/^The most common first move/)).toBeVisible();
    await expect(page.getByText(/strong players/)).toHaveCount(0);
    await forward.click();
    await forward.click();
    const note = page.getByText('As White, strong players often push the f-pawn to f4 soon.');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${width}.png` });
    // A phone shows the first two lines, and the rest with a tap.
    if (width < 980) await page.getByRole('button', { name: /^The Closed Sicilian/ }).click();
    await expect(note.last()).toBeInViewport({ ratio: 1 });
    await expect(note.last()).toContainText('The Closed Sicilian.');
    if (process.env.SHOTS && width < 980) await page.screenshot({ path: `${process.env.SHOTS}/${width}-open.png` });
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText(/strong players/)).toHaveCount(0);
  });
}

test('a piece that the better move leaves to be taken: the Review says why it can’t be', async ({ paired: page, app }) => {
  const client = await CoachClient.connect(app.url, app.token);
  // 5… Bxf3 was better than 5… Nxe4, and leaves the knight on f6 to a pawn.
  const { game } = await client.request('games.importPgn', { playerSide: 'black', pgn: '[White "Ann"]\n[Black "Ben"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. c3 Nf6 5. dxe5 Nxe4 6. Qa4+ Nc6 7. Qxe4 Bxf3 8. gxf3 dxe5 9. Bb5 Qd7 1-0' });
  await client.request('review.start', { gameId: game.id });
  client.close();
  const why = 'If White’s pawn takes your knight on f6, White loses a queen for a knight (6… Bxd1).';
  await page.goto(`${app.url}/#/review/${game.id}?ply=10`);
  await reviewMade(page);
  // Words that come after the first 400 ms wait until the Player leaves the move, so that nothing changes while they read.
  const move = (name: RegExp) => page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name });
  await expect(async () => {
    await move(/^5\. dxe5/).click();
    await expect(comparison(page)).toContainText('5. dxe5');
    await move(/^5… Nxe4/).click();
    await expect(comparison(page)).toContainText(why, { timeout: 2000 });
  }).toPass();
});

for (const width of [1280, 390]) {
  test(`at ${width}px, the Coach says what is wrong with a move the app has no reason for, once the Player stays on it`, async ({ paired: page, app }) => {
    const client = await CoachClient.connect(app.url, app.token);
    const { game } = await client.request('games.importPgn', { playerSide: 'white', pgn: '[White "Ann"]\n[Black "Ben"]\n[Result "1-0"]\n\n1. e4 e5 2. f3 Nc6 3. h4 a5 4. Na3 h5 5. Rh3 d5 6. b3 f6 1-0' });
    await client.request('review.start', { gameId: game.id });
    client.close();
    const ask = app.coach.ask.bind(app.coach);
    const tried: string[] = [];
    const briefs: unknown[] = [];
    let answer = () => {};
    let moment = () => {};
    app.coach.ask = async (call, onText) => {
      if (call.job !== 'review-move') {
        if (call.job === 'review-moment') await new Promise<void>((done) => (moment = done));
        return ask(call, onText);
      }
      tried.push(call.brief.move!.san);
      briefs.push(call.brief);
      await new Promise<void>((done) => (answer = done));
      return { text: 'Your knight looks at nothing from the edge.', arrows: [], highlights: [] };
    };
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${app.url}/#/review/${game.id}?ply=4`);
    await reviewMade(page);
    await settled(page);
    const words = width < 820 ? page.locator('.caption') : comparison(page);
    // Stepping over 3. h4 and 3… a5 to 4. Na3, all Inaccuracies without a reason, asks about the one they stay on.
    // It opens on a sound move, which the first step shows on the board.
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await expect(words).toContainText('Looking at why…');
    await expect.poll(() => tried).toEqual(['Na3']);
    // What it writes about a key moment comes in between, and asks for nothing twice.
    moment();
    await expect.poll(async () => (await app.rows<{ job: string }>('coach_calls')).filter((c) => c.job === 'review-moment').length).toBeGreaterThan(0);
    await page.waitForTimeout(1200);
    expect(tried).toEqual(['Na3']);
    await expect(words).toContainText('Looking at why…');
    answer();
    await expect(words).toContainText('Your knight looks at nothing from the edge.');

    // Coming back finds it there, without another call.
    await page.keyboard.press('ArrowRight');
    await expect(words).not.toContainText('Your knight looks');
    await page.keyboard.press('ArrowLeft');
    await expect(words).toContainText('Your knight looks at nothing from the edge.');
    expect(tried).toEqual(['Na3']);

    // The opponent's mistakes get their reason in the same way.
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => tried).toEqual(['Na3', 'h5']);
    expect(briefs[1]).toMatchObject({ playerSide: 'white' });
    answer();
    await expect(words).toContainText('Your knight looks at nothing from the edge.');
    await page.keyboard.press('ArrowLeft');

    // Asked about the move, the Coach knows what the Player has just read.
    if (width < 820) await openQuestion(page);
    await page.getByRole('button', { name: 'Ask the Coach why' }).click();
    await coachIdle(page);
    const calls = await app.rows<{ job: string; brief: string }>('coach_calls');
    expect(JSON.parse(calls.findLast((c) => c.job === 'why')!.brief)).toMatchObject({ shown: 'Your knight looks at nothing from the edge.' });
  });
}

test('beside the Coach’s words on a move, the app says nothing of the better one, and says it when none come', async ({ paired: page, app }) => {
  const client = await CoachClient.connect(app.url, app.token);
  // 3. Nxe5 takes a pawn that nothing guards.
  const { game } = await client.request('games.importPgn', { playerSide: 'white', pgn: '[White "Ann"]\n[Black "Ben"]\n[Result "1-0"]\n\n1. Nc3 d5 2. Nf3 e5 3. e4 d4 4. Ne2 Nc6 5. Ng3 Qg5 6. h3 Qxg3 1-0' });
  await client.request('review.start', { gameId: game.id });
  client.close();
  const ask = app.coach.ask.bind(app.coach);
  let text = '';
  app.coach.ask = async (call, onText) => (call.job === 'review-move' ? { text, arrows: [], highlights: [] } : ask(call, onText));
  await page.goto(`${app.url}/#/review/${game.id}?ply=5`);
  await reviewMade(page);
  await settled(page);
  const works = 'Nxe5 takes Black’s pawn on e5.';
  await expect(comparison(page)).toContainText(works);
  // Opened again, it is asked again.
  text = 'You missed a free pawn on e5.';
  const move = (name: RegExp) => page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name });
  await move(/^2\. Nf3/).click();
  await expect(comparison(page)).toContainText('2. Nf3');
  await move(/^3\. e4/).click();
  await expect(comparison(page)).toContainText(text);
  await expect(comparison(page)).not.toContainText(works);
});
