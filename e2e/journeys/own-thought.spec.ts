// On the Player's own Mistake the Ask box invites the one thing only they know: why they chose the move.
// What they say is an ordinary Why Question about that move (ADR 0009).
import type { Page } from '@playwright/test';
import { coachIdle, expect, test } from '../fixtures/app.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const box = (page: Page) => page.getByRole('textbox', { name: 'Your Why Question' });
const THOUGHT = 'i wanted to attack the queen';

test('the Ask box starts the Player’s sentence on their own Mistake, and their words reach the Coach', async ({ paired: page, app }) => {
  const whyCalls = async () =>
    (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why').map((c) => JSON.parse(c.brief));
  const listed = (name: RegExp) => page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name });
  await page.goto(`${app.url}/#/review/1?view=score`);
  await button(page, 'Start the Review').click();
  await button(page, 'Next key moment').click({ timeout: 90_000 });
  await expect(box(page)).toHaveAttribute('placeholder', 'I played 12. Bg5 because…');
  expect(await whyCalls()).toHaveLength(0);

  await box(page).fill(THOUGHT);
  await box(page).press('Enter');
  await coachIdle(page);
  await expect(page.getByLabel('Coach conversation')).toContainText(THOUGHT);
  expect(await whyCalls()).toMatchObject([{ question: THOUGHT, move: { san: 'Bg5', grade: 'Mistake' } }]);

  // Said once is enough: the box goes back to the plain question for whatever comes next.
  await expect(box(page)).toHaveAttribute('placeholder', 'Ask why about 12. Bg5');
  // It is only an invitation: sent empty, the box asks why, as on any move.
  await box(page).press('Enter');
  await coachIdle(page);
  const calls = await whyCalls();
  expect(calls).toHaveLength(2);
  expect(calls[1]).toMatchObject({ move: { san: 'Bg5' } });
  expect(calls[1].question).toBeUndefined();

  // The opponent's moves, and the Player's own that weren't Mistakes, keep the plain question.
  await listed(/^11… Rxf7,/).click();
  await expect(box(page)).toHaveAttribute('placeholder', 'Ask why about 11… Rxf7');
  await listed(/^18\. d5,/).click();
  await expect(box(page)).toHaveAttribute('placeholder', 'Ask why about 18. d5');
  // Another Mistake of theirs is a new invitation.
  await listed(/^11\. Bxf7\+,/).click();
  await expect(box(page)).toHaveAttribute('placeholder', 'I played 11. Bxf7+ because…');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

  test('Ask why opens the started sentence, whole, under the move it is about', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/review/1?view=score`);
    await button(page, 'Start the Review').tap();
    await button(page, 'Next key moment').tap({ timeout: 90_000 });
    await button(page, 'Ask why').tap();
    await expect(page.getByText('Ask about 12. Bg5')).toBeVisible();
    await expect(box(page)).toBeFocused();
    await expect(box(page)).toHaveAttribute('placeholder', 'I played it because…');
    // The whole invitation fits the box on the smallest phone.
    const room = await box(page).evaluate((input: HTMLInputElement) => {
      const style = getComputedStyle(input);
      const pen = document.createElement('canvas').getContext('2d')!;
      pen.font = style.font;
      return input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - pen.measureText(input.placeholder).width;
    });
    expect(room).toBeGreaterThanOrEqual(0);
  });
});
