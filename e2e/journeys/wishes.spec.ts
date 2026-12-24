// The Player tells the Coach how to teach them (ADR 0031): the Coach asks "Always?" once, a yes is kept
// in the Player's own words, and Settings shows every line and deletes it.
import type { Page } from '@playwright/test';
import { coachIdle, expect, test } from '../fixtures/app.ts';

const WISH = 'short answers please';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const card = (page: Page) => page.getByRole('region', { name: 'How the Coach teaches you' });

async function ask(page: Page, question: string): Promise<void> {
  const box = page.getByRole('textbox', { name: 'Your Why Question' });
  await box.fill(question);
  await box.press('Enter');
  await coachIdle(page);
}

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 664 }]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a wish is kept after a yes, reaches the next answer, and goes when it is deleted', async ({ paired: page, app }) => {
      const kept = async () => (await app.rows<{ key: string; value: string }>('settings')).find((r) => r.key === 'wishes')?.value;
      const told = async () => JSON.parse((await app.rows<{ brief: string }>('coach_calls')).at(-1)!.brief).wishes;
      const offer = page.getByRole('group', { name: 'Always answer like this?' });
      await page.goto(`${app.url}/#/board`);

      await app.script({ kind: 'reply', reply: { text: 'White has the first move.', wish: WISH } });
      await ask(page, `who is better? ${WISH}`);
      await expect(offer).toContainText(WISH);
      // Not kept until the Player says so.
      expect(await kept()).toBeUndefined();
      await offer.getByRole('button', { name: 'Just this time' }).click();
      await expect(offer).toHaveCount(0);
      await expect(page.getByRole('textbox', { name: 'Your Why Question' })).toBeFocused();
      expect(await kept()).toBeUndefined();

      await app.script({ kind: 'reply', reply: { text: 'White has the first move.', wish: WISH } });
      await ask(page, `and why? ${WISH}`);
      await offer.getByRole('button', { name: 'Always' }).click();
      const settings = page.getByRole('link', { name: 'Change it in Settings' });
      await expect(settings).toBeFocused();
      expect(JSON.parse((await kept())!)).toEqual([WISH]);
      await ask(page, 'what should White do?');
      expect(await told()).toEqual([WISH]);

      await page.goto(`${app.url}/#/settings`);
      await expect(card(page).getByRole('listitem')).toHaveText([/short answers please/]);
      await card(page).getByRole('textbox', { name: 'How you want to be taught' }).fill('show me the plan too');
      await button(page, 'Add').click();
      await expect(card(page).getByRole('listitem')).toHaveCount(2);
      await button(page, `Delete “${WISH}”`).click();
      await expect(card(page).getByRole('listitem')).toHaveText([/show me the plan too/]);
      // The button went with its line: the keyboard goes on from the card.
      await expect(card(page).getByRole('heading')).toBeFocused();
      expect(JSON.parse((await kept())!)).toEqual(['show me the plan too']);
    });

    test('what the Player keeps asking for is offered once, and never again', async ({ paired: page, app }) => {
      const kept = async () => (await app.rows<{ key: string; value: string }>('settings')).find((r) => r.key === 'wishes')?.value;
      const offer = page.getByRole('group', { name: 'You often ask for this. Always do it?' });
      const often = (...questions: number[]) => app.script({ kind: 'reply', reply: { text: 'White has the first move, and the pawns in the centre decide where the pieces go. '.repeat(12), often: { wish: 'Say what the plan is', questions } } });
      await page.goto(`${app.url}/#/board`);
      await ask(page, 'what should I aim for here?');
      await ask(page, 'and what is the idea after that?');
      await often(1, 2, 3);
      await ask(page, 'where are my pieces going?');
      await expect(offer).toContainText('Say what the plan is');
      // However long the answer, the buttons are in view, clear of the Ask box.
      for (const name of ['Always', 'No']) await expect(offer.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
      const [box, question] = await Promise.all([offer.boundingBox(), page.getByRole('textbox', { name: 'Your Why Question' }).boundingBox()]);
      expect(box!.y + box!.height).toBeLessThanOrEqual(question!.y);
      expect(await kept()).toBeUndefined();
      await offer.getByRole('button', { name: 'No', exact: true }).click();
      await expect(offer).toHaveCount(0);
      await often(1, 2, 3, 4);
      await ask(page, 'so what is the plan?');
      await expect(page.getByRole('log')).toContainText('so what is the plan?');
      await expect(offer).toHaveCount(0);
      expect(await kept()).toBeUndefined();
    });
  });
}
