// Feature map: the plan the Player asks the Coach for, and keeps on the main menu one step at a time.
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, play, test } from '../fixtures/app.ts';
import { playedGames } from '../fixtures/played-games.ts';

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
    // The next evening.
    await page.goto(app.url);
    await (await next(2, 'Lesson: Pins')).click();
    await expect(page).toHaveURL(/#\/lesson/);
    await page.goto(app.url);
    await (await next(3, 'Game: somebody of your level')).click();
    await expect(page).toHaveURL(/#\/engine-game/);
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
  await page.getByRole('link', { name: 'Safe moves Your plan, step 1 of 3' }).click();
  await expect(page.getByRole('heading', { name: 'Safe moves' })).toBeVisible();
  await page.goto(app.url);
  await expect(page.getByRole('link', { name: 'Lesson: Pins Your plan, step 2 of 3' })).toBeVisible();
  await page.getByRole('link', { name: 'All steps' }).click();
  await expect(page.getByRole('heading', { name: 'Your plan' })).toBeVisible();
});
