// How the Coach's words reach a Review that is already open (ADR 0021).
import type { Page } from '@playwright/test';
import { expect, openSummary, reviewMade, test, type AppFixture } from '../fixtures/app.ts';

const comparison = (page: Page) => page.getByRole('region', { name: 'Move comparison' });
const writing = (page: Page) => page.getByText(/^The Coach is writing about/);
const listed = (page: Page, name: RegExp) => page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name });
/** Read by the board, with no Coach. */
const CHECKED = 'Black plays Qd5, threatening exf3, which wins a knight.';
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
  await expect.poll(coach.asked).toEqual(['Bg5', 'd5']);
  const first = comparison(page).getByText(CHECKED);
  await expect(comparison(page)).toContainText('Ng5 attacks Black’s pawn on e4');

  // Its words take the place of both reasons: they say the same and more.
  coach.answer('Bg5');
  await expect(comparison(page)).toContainText(COACH);
  await expect(first).toHaveCount(0);
  await expect(comparison(page)).not.toContainText('Ng5 attacks Black’s pawn on e4');
  await expect(writing(page)).toHaveCount(0);

  // The next moment was read ahead, so its words are there as it opens, first.
  coach.answer('d5');
  await expect.poll(async () => JSON.parse((await app.rows<{ moments: string }>('reviews'))[0]!.moments)[2].explanation).toBeTruthy();
  const next = page.getByRole('button', { name: 'Next moment' });
  await next.click();
  await expect(comparison(page)).toContainText('The pawn push d5 chases the knight');
  await expect(writing(page)).toHaveCount(0);
  await expect.poll(coach.asked).toEqual(['Bg5', 'Bxc5', 'd5']);

  // Back at the costliest, the Coach's words are still there alone.
  await listed(page, /^12\. Bg5,/).click();
  await expect(comparison(page)).toContainText(COACH);
  await expect(first).toHaveCount(0);

  // Next skips what was open, and after the last goes back to the one before the costliest.
  await next.click();
  await expect(comparison(page)).toContainText('Bxc5');
  await expect.poll(coach.asked).toEqual(['Bg5', 'Bxc5', 'd5']);
  coach.answer('Bxc5');
  await expect.poll(coach.asked).toEqual(['Bg5', 'Bxc5', 'Bxf7+', 'd5']);
  coach.answer('Bxf7+');
  await next.click();
  await expect(comparison(page)).toContainText('Bxf7+ was a mistake.');

  // After the last one, the overview is read ahead, and Next has nowhere left to go.
  await expect(next).toHaveCount(0);
  await expect.poll(coach.asked).toEqual(['Bg5', 'Bxc5', 'Bxf7+', 'd5', 'review-overview']);
  const summary = await openSummary(page);
  await expect(summary).toContainText('The Coach is writing about the whole game…');
  coach.answer('review-overview');
  await expect(summary).toContainText('Black had little room for error at 9… d5');
  await expect(writing(page)).toHaveCount(0);

  // It is all saved: reopened, nothing is asked for again.
  await page.reload();
  await expect(comparison(page)).toContainText(COACH);
  await page.waitForTimeout(1000);
  expect(coach.asked()).toHaveLength(5);
  expect((await app.rows<{ job: string }>('coach_calls'))).toHaveLength(5);
});

test('leaving a Review while the Coach writes costs nothing, and it is there on return', async ({ paired: page, app }) => {
  const coach = thinking(app);
  await make(page, app);
  await expect.poll(coach.asked).toHaveLength(2);
  await page.reload();
  await expect(writing(page)).toBeVisible();
  coach.answer('Bg5');
  await expect(comparison(page)).toContainText(COACH);
  expect(coach.asked()).toEqual(['Bg5', 'd5']);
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
  await expect(comparison(page)).toContainText('The pawn push d5 chases the knight');
  await listed(page, /^12\. Bg5,/).click();
  await page.waitForTimeout(1000);
  expect(calls).toBe(1);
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
