// A key moment's words said aloud, with their moves on the board.
import type { Page } from '@playwright/test';
import { expect, reviewMade, test } from '../fixtures/app.ts';

/** Stands in for the browser's voice, and says how far it is when told. A voice elsewhere (`local` false) would send the words away. */
async function voice(page: Page, local: boolean) {
  await page.addInitScript((localService) => {
    const said: SpeechSynthesisUtterance[] = [];
    Object.assign(window, { said });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { text: string; constructor(text: string) { this.text = text; } } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ name: 'Samantha', lang: 'en-US', localService, default: true }],
      addEventListener: () => undefined,
      speak: (u: SpeechSynthesisUtterance) => said.push(u),
      cancel: () => said.push({ text: 'quiet' } as SpeechSynthesisUtterance),
    } });
  }, local);
}
type Heard = Window & typeof globalThis & { said: SpeechSynthesisUtterance[] };
const saidSoFar = (page: Page) => page.evaluate(() => (window as Heard).said.map((u) => u.text));
const reach = (page: Page, word: string) => page.evaluate((w) => {
  const u = (window as Heard).said.at(-1)!;
  u.onboundary!({ charIndex: u.text.indexOf(w) } as SpeechSynthesisEvent);
}, word);
const end = (page: Page) => page.evaluate(() => (window as Heard).said.at(-1)!.onend!({} as SpeechSynthesisEvent));
const WORDS = 'Black plays Qd5, and the queen looks at your knight. Ng5 was better: it attacks the pawn on e4.';

test.describe('Listen', () => {
  async function open(page: Page, app: { url: string; coach: { ask: (...a: never[]) => Promise<unknown> } }) {
    const ask = app.coach.ask.bind(app.coach) as (call: { brief: { job: string } }, ...rest: unknown[]) => Promise<object>;
    app.coach.ask = (async (call: { brief: { job: string } }, ...rest: unknown[]) => {
      const reply = await ask(call, ...rest);
      return call.brief.job === 'review-moment' ? { ...reply, text: WORDS } : reply;
    }) as never;
    await page.goto(`${app.url}/#/review/1`);
    await page.reload();
    await page.getByRole('button', { name: 'Start the Review' }).click();
    await reviewMade(page);
    await expect(page.getByRole('region', { name: 'Move comparison' })).toContainText('and the queen looks at your knight');
  }

  test('the board plays each move as it is heard, and goes back at the end or on Stop', async ({ paired: page, app }) => {
    await voice(page, true);
    await open(page, app);
    const board = page.getByRole('group', { name: 'Review board' });
    // The position before the move, where the Player decided, with nothing said yet.
    await expect(board.getByRole('button', { name: 'd5, empty' })).toBeVisible();
    expect(await saidSoFar(page)).toEqual([]);

    await page.getByRole('button', { name: 'Listen' }).click();
    expect(await saidSoFar(page)).toEqual(['Black plays queen to d5, and the queen looks at your knight.']);
    await expect(board.getByRole('button', { name: 'd5, empty' })).toBeVisible();
    await reach(page, 'queen');
    await expect(board.getByRole('button', { name: 'd5, black queen' })).toBeVisible();
    await end(page);
    await expect.poll(async () => (await saidSoFar(page)).length).toBe(2);
    await reach(page, 'Knight');
    await expect(board.getByRole('button', { name: 'g5, white knight' })).toBeVisible();
    await expect(board.getByRole('button', { name: 'd5, empty' })).toBeVisible();
    await end(page);
    await expect(page.getByRole('button', { name: 'Listen' })).toBeVisible();
    await expect(board.getByRole('button', { name: 'g5, empty' })).toBeVisible();

    // Going elsewhere ends it, and so does Stop.
    await page.getByRole('button', { name: 'Listen' }).click();
    await page.getByRole('button', { name: 'Stop' }).click();
    expect((await saidSoFar(page)).at(-1)).toBe('quiet');
    await page.getByRole('button', { name: 'Listen' }).click();
    await page.getByRole('button', { name: 'Next key moment' }).click();
    expect((await saidSoFar(page)).at(-1)).toBe('quiet');
  });

  test('says so when the voice doesn’t speak', async ({ paired: page, app }) => {
    await voice(page, true);
    await open(page, app);
    await page.getByRole('button', { name: 'Listen' }).click();
    await page.evaluate(() => (window as Heard).said.at(-1)!.onerror!({} as SpeechSynthesisErrorEvent));
    await expect(page.getByText('This device’s voice didn’t answer.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Listen' })).toBeVisible();
  });

  test('there is no Listen where the only voice is a company’s', async ({ paired: page, app }) => {
    await voice(page, false);
    await open(page, app);
    await expect(page.getByRole('button', { name: 'Listen' })).toHaveCount(0);
  });
});
