// Feature map: First run and Player Profile. The real usage service (scripts/usage-service) runs in
// this process, with SQLite in place of its database.
import type { DayOfUse } from '../../packages/shared/src/usage.ts';
import { recordedFetch } from '../../packages/backend/src/verify/recorded-sites.ts';
import { localDatabase } from '../../scripts/usage-service/local.ts';
import worker from '../../scripts/usage-service/worker.ts';
import { answerFirstRun, expect, phoneLater, play, test, type AppFixture } from '../fixtures/app.ts';

const { db, d1 } = localDatabase();
const SERVICE = 'https://usage.test/';
let now: () => number;
const service: typeof fetch = (input, init) =>
  String(input) === SERVICE ? worker.fetch(new Request(SERVICE, init), { DB: d1 }, undefined, now()) : recordedFetch()(input, init);
const received = () => (db.prepare('SELECT data FROM days').all() as { data: string }[]).map((r) => JSON.parse(r.data) as DayOfUse);
const send = async (app: AppFixture) => {
  now = () => app.clock.now().getTime();
  await app.app.context.usage.send();
};

test.beforeEach(() => void db.exec('DELETE FROM days'));

test.describe('with a service to send to', () => {
  test.use({ seed: 'empty', appOptions: { usageAddress: SERVICE, fetch: service } });

  test('first run asks before anything is sent, shows all of it, and Settings stops it and has it deleted', async ({ page, app }) => {
    now = () => app.clock.now().getTime();
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(`${app.url}/#pair=${app.code}`);
    const ask = page.getByRole('region', { name: 'Help make the app better?' });
    await expect(page.getByRole('button', { name: 'Find my games' })).toBeInViewport({ ratio: 1 });
    await ask.getByText('See everything that is sent').click();
    await expect(ask.getByRole('listitem').filter({ hasText: 'Screens opened: Welcome 1' })).toBeVisible();
    await send(app);
    expect(received()).toEqual([]);

    await ask.getByRole('button', { name: 'Share the numbers' }).click();
    await expect(page.getByText('Thank you. You can stop at any time in Settings.')).toBeVisible();
    await answerFirstRun(page);
    await phoneLater(page);
    await expect(page.getByRole('heading', { name: 'Main menu' })).toBeVisible();
    // Answered: the menu doesn't ask again.
    await expect(ask).toHaveCount(0);
    await send(app);
    expect(received()).toMatchObject([{ screens: { 'first-run': 1, menu: 1 }, linked: false }]);

    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    const card = page.getByRole('region', { name: 'Help make the app better' });
    const box = card.getByRole('checkbox', { name: 'Tell the people who make it how much I use each part' });
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(card.getByRole('status')).toHaveText('Saved. What you sent is being deleted.');
    await expect(box).not.toBeChecked();
    await send(app);
    expect(received()).toEqual([]);
  });

  test('left unanswered or answered no, nothing is sent, and a no is final', async ({ page, app }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await answerFirstRun(page);
    await phoneLater(page);
    const ask = page.getByRole('region', { name: 'Help make the app better?' });
    await ask.getByRole('button', { name: 'No thanks' }).click();
    await expect(ask).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Main menu' })).toBeVisible();
    await expect(ask).toHaveCount(0);
    await send(app);
    expect(received()).toEqual([]);
  });
});

test('while the app has nowhere to send it, nobody is asked and Settings doesn’t mention it', async ({ paired: page, app }) => {
  await expect(page.getByRole('heading', { name: 'Main menu' })).toBeVisible();
  await expect(page.getByText('Help make the app better')).toHaveCount(0);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByText('Help make the app better')).toHaveCount(0);
  // The desktop still counts for its own Player: `npm start -- --counts`.
  await expect.poll(() => app.rows('day_counts')).toMatchObject([{ name: 'screen:menu' }, { name: 'screen:settings' }]);
});

test('going on in a Lesson before the Coach’s words arrive is counted, and hearing them out isn’t', async ({ paired: page, app }) => {
  const left = async () => (await app.rows<{ name: string; times: number }>('day_counts')).filter((r) => r.name.startsWith('left:')).map((r) => [r.name, r.times]);
  const { coach } = app.app.context;
  const ask = coach.ask;
  await page.goto(`${app.url}/#/lesson/back-rank-mate`);
  await page.getByRole('button', { name: 'Start the Lesson' }).click();
  const choice = page.getByRole('region', { name: 'Your choice' });
  const again = page.getByRole('button', { name: 'Try another move' });
  const thoughts = page.getByLabel('Explain your thinking (optional)');
  await thoughts.fill('I want to bring my king closer.');
  await play(page, 'e4d3', 'Back-rank mate Lesson board');
  await expect(choice).toContainText('You played Kxd3');
  await expect.poll(() => app.rows('coach_calls')).toHaveLength(1);
  await again.click();
  expect(await left()).toEqual([]);

  let asked = 0;
  coach.ask = () => new Promise(() => void asked++);
  await thoughts.fill('I want to bring my king closer.');
  await play(page, 'e4d3', 'Back-rank mate Lesson board');
  await expect.poll(() => asked).toBe(1);
  await again.click();
  await expect.poll(left).toEqual([['left:lesson-turn', 1]]);
  coach.ask = ask;
});
