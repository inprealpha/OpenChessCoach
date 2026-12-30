// Feature map: the plan the Player asks the Coach for, and keeps on the main menu one step at a time.
import { CoachClient } from '../../packages/backend/src/client.ts';
import { readFileSync } from 'node:fs';
import type { NewPosition } from '../../packages/backend/src/new-positions.ts';
import { legalMoves } from '@chess-coach/shared/chess';
import { decisions, type LessonData } from '../../packages/shared/src/content/lessons.ts';
import { expect, fenOf, play, test } from '../fixtures/app.ts';
import { playedGames } from '../fixtures/played-games.ts';
import { tryMove, twoToTry } from '../fixtures/second-chances.ts';

const newPositions = (JSON.parse(readFileSync(new URL('../../data/new-positions.json', import.meta.url), 'utf8')) as { positions: NewPosition[] }).positions;
test.use({ appOptions: { newPositions } });

const STEPS = ['Safe moves', 'Lesson: Pins', 'Game: somebody of your level'];

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, a plan stays on the menu, a step at a time, until they drop it`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    const region = page.getByRole('region', { name: 'How you play' });
    await expect(region.getByText('What do you think costs you most games?')).toBeVisible({ timeout: 60_000 });
    app.coach.script({ kind: 'reply', reply: { text: 'You leave pieces to be taken, so it begins with those.', start: 'Safe moves', plan: STEPS } });
    await region.getByRole('textbox', { name: 'Your question' }).fill('Make me a plan for this week');
    await region.getByRole('button', { name: 'Ask the Coach' }).click();
    const plan = region.locator('.plan');
    await expect(plan.getByRole('listitem')).toHaveText(STEPS.map((name) => new RegExp(`^${name}`)));
    // It asks one thing: the button for its first step comes once they keep it.
    await expect(plan.getByRole('link')).toHaveCount(0);
    await plan.getByRole('button', { name: 'Keep this plan' }).click();
    await expect(plan).toContainText('On your main menu: one step for each time you sit down.');
    await expect(plan.getByRole('button', { name: 'Take it off the main menu' })).toBeFocused();
    await expect(plan.getByRole('link', { name: 'Begin: Safe moves' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    await page.goto(app.url);
    // The big button is the one people press: it opens the step that is next, whatever else the menu would have offered.
    const card = page.getByRole('region', { name: 'Your plan' });
    const next = async (n: number, name: string) => {
      await expect(card).toContainText(name);
      await expect(card.getByRole('link', { name: `Step ${n} of 3` })).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('Your plan, step')).toHaveCount(0);
      return card.getByRole('link', { name: 'Begin' });
    };
    const first = await next(1, 'Safe moves');
    await expect(page.getByRole('link', { name: width === 320 ? /^Puzzles/ : /^Your games/ })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await first.click();
    await expect(page.getByRole('heading', { name: 'Safe moves' })).toBeVisible();
    // To have looked is not to have done it.
    await page.goto(app.url);
    await (await next(1, 'Safe moves')).click();
    const none = page.getByRole('button', { name: 'None of them' });
    await expect(none.or(page.getByText(/^What would you play/))).toBeVisible();
    if (await none.isVisible()) await none.click();
    else await tryMove(page, legalMoves(await fenOf(page))[0]!);
    await expect.poll(() => app.app.db.prepare('SELECT COUNT(*) AS n FROM chance_tries').get()).toEqual({ n: 1 });
    // Practice has no end of its own, so it says when it has counted for the plan.
    // It stands beside the verdict: under the reasons it was below a phone's edge.
    const saysDone = page.getByText('Plan: step 1 done.');
    const showMe = page.getByRole('button', { name: 'Show me' });
    await expect(saysDone.or(showMe)).toBeVisible();
    if (await showMe.isVisible()) await showMe.click();
    await expect(saysDone).toBeInViewport({ ratio: 1 });
    // One step is enough for an evening: the card is what it always was, and the plan waits below it.
    await page.goto(app.url);
    const waits = page.getByRole('link', { name: 'Lesson: Pins Next in your plan: step 2 of 3' });
    await expect(waits).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Second chance' })).toBeVisible();
    // The next evening. They don't want a Lesson.
    app.clock.advance(24 * 3_600_000);
    await page.goto('about:blank');
    await page.goto(app.url);
    await next(2, 'Lesson: Pins');
    await card.getByRole('link', { name: 'Step 2 of 3' }).click();
    await expect(plan.getByRole('listitem').first()).toHaveText(/, done$/);
    await plan.getByRole('button', { name: 'Skip this step' }).click();
    await expect(plan.getByRole('listitem').nth(1)).toHaveText(/^Lesson: Pins, *skipped$/);
    await expect(plan.getByRole('link', { name: 'Next: Game: somebody of your level' })).toBeVisible();
    // A game against somebody on another site is one too.
    await page.goto(app.url);
    await next(3, 'Game: somebody of your level');
    app.clock.advance(3_600_000);
    app.app.db.prepare("INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, date_known, imported_at) SELECT kind, 'lichess', 'played-since', pgn, start_fen, moves || ' a1a1', white, black, player_side, result, opening, ?1, 1, ?1 FROM games WHERE source NOT IN ('sample', 'engine') ORDER BY played_at DESC LIMIT 1").run(app.clock.now().toISOString());
    await page.goto('about:blank');
    await page.goto(app.url);

    await page.getByRole('link', { name: /^Your plan is done/ }).click();
    await expect(region.getByRole('heading', { name: 'Your plan' })).toBeVisible();
    await expect(plan).toContainText('You have been through it. Ask the Coach for the next one.');
    await plan.getByRole('button', { name: 'Take it off the main menu' }).click();
    await expect(region.getByRole('heading', { name: 'Your plan' })).toHaveCount(0);
    await page.goto(app.url);
    await expect(page.getByRole('link', { name: /^Your games/ })).toBeVisible();
    await expect(page.getByText('Your plan')).toHaveCount(0);
  });
}

test('a step whose doing takes it off the list of exercises counts as done, not as skipped', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await playedGames(app);
  const c = await CoachClient.connect(app.url, app.token);
  let again = '';
  await expect.poll(async () => {
    const repeat = (await c.request('play.picture', {})).repeats.find((x) => x.tryIt && x.state === 'again');
    return (again = repeat ? `Again: ${repeat.opening}, ${repeat.moves[0]!.move}` : '');
  }, { timeout: 60_000 }).not.toBe('');
  await c.request('play.keepPlan', { names: [again, 'Safe moves'] });
  await page.goto(app.url);
  await page.getByRole('region', { name: 'Your plan' }).getByRole('link', { name: 'Begin' }).click();
  await play(page, 'b1c3');
  await expect(page.getByText('Plan: step 1 done.')).toBeVisible();
  expect(await c.request('play.plan', {})).toMatchObject({ past: [{ name: again, did: true }] });
  await c.close();
});

test('a Lesson of the plan is continued from the menu, and its end leads back there, not to another Lesson', { tag: '@browsers' }, async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const lesson = JSON.parse(readFileSync(new URL('../../data/lessons/skewers.json', import.meta.url), 'utf8')) as LessonData;
  const steps = decisions(lesson);
  const c = await CoachClient.connect(app.url, app.token);
  await c.request('play.keepPlan', { names: [`Lesson: ${lesson.name}`, 'Safe moves'] });
  await c.request('lessons.update', { lessonId: lesson.id, step: steps.length - 1, completed: false });
  await c.close();
  await page.goto(app.url);
  const card = page.getByRole('region', { name: 'Your plan' });
  await expect(card.getByRole('link', { name: `Step 1 of 2 · ${steps.length - 1} of ${steps.length} decisions` })).toBeInViewport({ ratio: 1 });
  await card.getByRole('link', { name: 'Continue the Lesson' }).click();
  await page.getByRole('button', { name: 'Resume the Lesson' }).click();
  await play(page, steps.at(-1)!.node.main, `${lesson.name} Lesson board`);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(page.getByRole('region', { name: 'Lesson complete' })).toContainText('Step 1 of your plan is done. Next time: Safe moves.');
  await expect(page.getByRole('link', { name: /next Lesson/i })).toHaveCount(0);
  await page.getByRole('link', { name: 'Main menu' }).last().click();
  await expect(page.getByRole('link', { name: 'Safe moves Next in your plan: step 2 of 2' })).toBeVisible();
});

test('a game in progress comes first, and the plan waits in a line below it', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const c = await CoachClient.connect(app.url, app.token);
  await c.request('play.keepPlan', { names: STEPS });
  await c.close();
  await page.goto(`${app.url}/#/engine-game`);
  await page.getByRole('button', { name: 'Start the Engine Game' }).click();
  await play(page, 'e2e4', 'Engine Game board');
  await page.goto(app.url);
  await expect(page.getByRole('link', { name: 'Continue your game' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Your plan' })).toHaveCount(0);
  // Nothing else on the menu says what is next.
  await expect(page.getByText(/^Next:/)).toHaveCount(0);
  await page.getByRole('link', { name: 'Safe moves Next in your plan: step 1 of 3' }).click();
  await expect(page.getByRole('heading', { name: 'Safe moves' })).toBeVisible();
  await page.goto(app.url);
  await page.getByRole('link', { name: 'All steps' }).click();
  await expect(page.getByRole('heading', { name: 'Your plan' })).toBeVisible();
});

test('with nothing else to offer, the menu goes on with the plan and names no other Lesson', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await twoToTry(app);
  const c = await CoachClient.connect(app.url, app.token);
  await c.request('play.keepPlan', { names: ['Game: somebody of your level', 'Lesson: Pins'] });
  await c.close();
  await page.goto(`${app.url}/#/engine-game`);
  await page.getByRole('button', { name: 'Start the Engine Game' }).click();
  await play(page, 'e2e4', 'Engine Game board');
  await page.getByRole('button', { name: 'Game options' }).click();
  await page.getByRole('menuitem', { name: 'Resign' }).click();
  await page.getByRole('button', { name: 'Yes, resign' }).click();
  await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible();
  // Their own mistakes are tried for today.
  app.app.db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated) SELECT DISTINCT position, ?, 'e2e4', 'Best', 1, 0 FROM second_chances").run(app.clock.now().toISOString());
  await page.goto(app.url);
  const card = page.getByRole('region', { name: 'Your plan' });
  await expect(card).toContainText('Lesson: Pins');
  await expect(card.getByRole('link', { name: 'Step 2 of 2' })).toBeVisible();
  await expect(page.getByText('Your next Lesson')).toHaveCount(0);
});

test('whoever agrees to work on something can have a plan for it with one press', { tag: '@browsers' }, async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await playedGames(app);
  await page.goto(`${app.url}/#/profile`);
  const region = page.getByRole('region', { name: 'How you play' });
  await expect(region.getByRole('button', { name: 'Yes, work on it' })).toBeVisible({ timeout: 60_000 });
  await expect(region.getByRole('link', { name: 'Make me a plan for it' })).toHaveCount(0);
  await region.getByRole('button', { name: 'Yes, work on it' }).click();
  app.coach.script({ kind: 'reply', reply: { text: 'It begins with your own mistakes.', plan: STEPS } });
  await region.getByRole('link', { name: 'Make me a plan for it' }).click();
  await expect(region.getByText('Make me a plan for the next days.')).toBeVisible();
  await region.getByRole('button', { name: 'Keep this plan' }).click();
  await expect(region.getByRole('link', { name: 'Make me a plan for it' })).toHaveCount(0);
  const asked = app.coach.briefs.length;
  // It isn't asked again by a reload.
  await page.reload();
  await expect(region.getByRole('heading', { name: 'Your plan' })).toBeVisible();
  expect(app.coach.briefs.length).toBe(asked);
});
