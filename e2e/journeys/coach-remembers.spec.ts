// What the Coach remembers, in the Player Profile: the Player sees it, puts it right and has it forgotten.
import type { Page } from '@playwright/test';
import { coachIdle, expect, test } from '../fixtures/app.ts';

const card = (page: Page) => page.getByRole('region', { name: 'What the Coach remembers' });
const play = (page: Page) => page.getByRole('region', { name: 'How you play' });

async function ask(page: Page, question: string): Promise<void> {
  await play(page).getByRole('textbox', { name: 'Your question' }).fill(question);
  await play(page).getByRole('button', { name: 'Ask the Coach' }).click();
  await coachIdle(page);
}

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 664 }]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a Player puts the Coach right, and has it forget what they talked about', async ({ paired: page, app }) => {
      app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
      await page.goto(`${app.url}/#/profile`);
      // Nothing said, nothing to show.
      await expect(play(page).getByRole('textbox', { name: 'Your question' })).toBeVisible();
      await expect(card(page)).toHaveCount(0);

      await app.script({ kind: 'reply', reply: { text: 'You give up too early.' } });
      await ask(page, 'Why do I lose?');
      // Folded, and nothing to type in: a second box under the question box took questions for facts.
      await expect(card(page).getByRole('listitem')).toHaveCount(0);
      await card(page).getByText('See or forget it').click();
      await expect(card(page).getByRole('listitem')).toHaveText([/“Why do I lose\?”\s*What the Coach said\s*You give up too early\./]);
      await card(page).getByText('What the Coach said').click();
      await expect(card(page).getByText('You give up too early.')).toBeVisible();
      await expect(page.getByRole('textbox')).toHaveCount(1);
      await app.script({ kind: 'reply', reply: { text: 'Good to know.', aboutThem: 'I resign when I have to go' } });
      await ask(page, 'I resign when I have to go');
      await page.getByRole('button', { name: 'Remember', exact: true }).click();
      await expect(card(page).getByRole('button', { name: 'Delete “I resign when I have to go”' })).toBeVisible();

      await ask(page, 'And now?');
      expect(app.coach.briefs.at(-1)).toMatchObject({ corrections: ['I resign when I have to go'], summary: expect.stringContaining('give up too early') });

      await card(page).getByRole('button', { name: 'Forget “Why do I lose?”' }).click();
      await expect(card(page).getByText('Why do I lose?')).toHaveCount(0);
      await expect(play(page).getByText('You give up too early.')).toHaveCount(0);
      await expect(card(page).getByRole('heading', { level: 2 })).toBeFocused();
      await ask(page, 'What did you tell me?');
      expect(JSON.stringify(app.coach.briefs.at(-1))).not.toContain('give up too early');

      await card(page).getByRole('button', { name: 'Forget all 3' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Forget all' }).click();
      await expect(card(page).getByRole('button', { name: /^Forget/ })).toHaveCount(0);
      await card(page).getByRole('button', { name: /^Delete/ }).click();
      await expect(card(page)).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
      await page.reload();
      await ask(page, 'Hello?');
      const brief = app.coach.briefs.at(-1)!;
      for (const gone of ['told', 'summary', 'corrections']) expect(brief).not.toHaveProperty(gone);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });

    test('what a Player tells about themselves in the conversation is kept after a yes', async ({ paired: page, app }) => {
      app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
      await page.goto(`${app.url}/#/profile`);
      const offer = page.getByRole('group', { name: 'Should the Coach remember this?' });
      const said = 'I play on the bus';
      const line = card(page).getByRole('button', { name: `Delete “${said}”` });
      for (const answer of ['Don’t remember', 'Remember']) {
        await app.script({ kind: 'reply', reply: { text: 'Then leave the clock.', aboutThem: said } });
        await ask(page, `${said}. What else?`);
        await expect(offer).toContainText(said);
        await expect(line).toHaveCount(0);
        await offer.getByRole('button', { name: answer, exact: true }).click();
        await expect(offer).toHaveCount(0);
      }
      await expect(line).toBeHidden();
      await expect(page.getByRole('button', { name: 'See what it remembers' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(card(page).getByRole('heading', { level: 2 })).toBeFocused();
      await expect(line).toBeInViewport();
      await line.click();
      await expect(line).toHaveCount(0);
    });
  });
}
