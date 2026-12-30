// Feature map: every board screen on a phone, as Safari shows it with its bars. One header line, the
// whole board, and what to do now at the foot, with nothing to scroll the page for.
import type { Locator, Page } from '@playwright/test';
import { board, boxOf, expect, fenOf, play, settled, test } from '../fixtures/app.ts';
import { legalMoves } from '../../packages/shared/src/chess.ts';
import { answerTo } from '../fixtures/second-chances.ts';

const more = (p: Page) => p.getByRole('button', { name: /^(More|Board options|Game options)$/ });

/** Wholly on the screen, and big enough for a finger. */
async function inReach(control: Locator): Promise<void> {
  await expect(control).toBeInViewport({ ratio: 1 });
  const box = (await control.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
  // Its words fit in it.
  expect(await control.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
}

async function framed(p: Page, foot: Locator[]): Promise<void> {
  await expect(board(p)).toBeInViewport({ ratio: 1 });
  await expect(p.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  await inReach(more(p));
  // The app's own header has left the screen: the board starts right under the one line.
  await expect(p.getByRole('link', { name: 'OpenChessCoach' })).not.toBeInViewport();
  for (const control of foot) await inReach(control);
  const page = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
  expect(page[0]).toBeLessThanOrEqual(0);
  expect(page[1]).toBeLessThanOrEqual(0);
}

for (const viewport of [{ width: 390, height: 664 }, { width: 320, height: 568 }]) {
  test.describe(`on a ${viewport.width}×${viewport.height} phone`, { tag: '@browsers' }, () => {
    test.skip(({ browserName }) => browserName === 'firefox', 'Playwright’s Firefox stops reporting a touch pointer once the app has loaded');
    test.use({ viewport, isMobile: true, hasTouch: true });
    const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: true });

    test('every screen with a board keeps its name, the board and the next step in view', async ({ paired: p, app }) => {
      await p.goto(`${app.url}/#/board`);
      await framed(p, [p.getByLabel('Your Why Question')]);
      await p.goto(`${app.url}/#/puzzles`);
      await framed(p, [button(p, 'Hint')]);
      await p.goto(`${app.url}/#/lessons`);
      await p.locator('a[href*="#/lesson/"]').first().tap();
      await button(p, 'Start the Lesson').tap();
      await framed(p, [button(p, 'Hint')]);
      await p.goto(`${app.url}/#/engine-game`);
      // The whole choice fits: each colour and strength, and the way on, with nothing to scroll for.
      const choices = p.getByRole('form', { name: 'New Engine Game' }).locator('label');
      // On the smallest phone the clock is half behind the button: it shows that there is more.
      await expect(choices).toHaveCount(13);
      for (const choice of await choices.all()) await inReach(choice);
      await inReach(button(p, 'Start the Engine Game'));
      await button(p, 'Start the Engine Game').tap();
      await framed(p, [button(p, 'Hint')]);
      // The menu is the way to the rest of the app, and to the board's other tools.
      await more(p).tap();
      for (const name of ['Flip board', 'Main menu', 'Settings']) await inReach(p.getByRole('menuitem', { name }));
      await p.getByRole('menuitem', { name: 'Main menu' }).tap();
      await expect(p.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    });

    test('a second chance keeps the board the same size from the question to the Coach’s answer', async ({ paired: p, app }) => {
      await p.goto(`${app.url}/#/second-chances?game=1`);
      await framed(p, []);
      await expect(p.getByText('Play your move first.')).toBeInViewport({ ratio: 1 });
      const size = (await board(p).boundingBox())!;
      const same = async () => expect((await board(p).boundingBox())!).toEqual(size);
      // Whichever of the game's mistakes the desktop has found first.
      const mistake = await answerTo(app, await fenOf(p));
      const best = mistake.candidates[0]!;
      await play(p, mistake.uci);
      await framed(p, [button(p, 'Show Black’s move')]);
      await same();
      await play(p, legalMoves(await fenOf(p))[0]!);
      await framed(p, [button(p, 'Show me'), button(p, 'Try again')]);
      await same();
      await button(p, 'Try again').tap();
      await play(p, best.uci);
      await framed(p, [button(p, 'Ask why'), p.getByRole('link', { name: /^The (whole )?game$/ })]);
      await same();
      await button(p, 'Ask why').tap();
      const ask = p.getByLabel('Your Why Question');
      await framed(p, [ask, button(p, 'Ask the Coach why'), button(p, 'Close question')]);
      await same();
      await button(p, 'Ask the Coach why').tap();
      await expect(p.getByRole('log')).toContainText(best.san);
      await same();
      await button(p, 'Close question').tap();
      await inReach(button(p, 'Ask why'));
      await expect(ask).toBeHidden();
    });

    for (const coach of ['on', 'off']) {
      test(`an Engine Game with the Coach ${coach} keeps the board’s size and the newest move in view`, async ({ paired: p, app }) => {
        if (coach === 'off') {
          await p.goto(`${app.url}/#/settings`);
          await p.getByRole('radio', { name: /^Coach off/ }).check();
        }
        await p.goto(`${app.url}/#/engine-game`);
        await button(p, 'Start the Engine Game').tap();
        const live = p.getByRole('checkbox', { name: 'Live Coaching in this game' });
        await framed(p, [button(p, 'Hint')]);
        await play(p, 'a2a3');
        // When a game stops stays there to read, once the first words have gone.
        const says = p.getByRole('region', { name: 'Coach' }).getByText('The game stops only when a move badly hurts your chances of winning or loses your queen.', { exact: true });
        await expect(says).toBeInViewport({ ratio: 1 });
        const size = (await board(p).boundingBox())!;
        await live.uncheck();
        await expect(says).toHaveCount(0);
        // The board takes no move until the opponent has answered.
        await expect(board(p)).toHaveAttribute('data-fen', / w .* 2$/);
        for (const [i, move] of ['e2e4', 'd2d3', 'g1f3', 'b1c3', 'f1e2'].entries()) {
          await play(p, move);
          await expect(board(p)).toHaveAttribute('data-fen', new RegExp(` w .* ${i + 3}$`));
        }
        const moves = p.getByRole('list', { name: 'Moves' }).getByRole('button');
        await expect(moves).toHaveCount(12);
        await expect(moves.last()).toBeInViewport({ ratio: 0.99 });
        expect((await board(p).boundingBox())!).toEqual(size);
        await button(p, 'Hint').tap();
        await framed(p, [button(p, 'Show the move')]);
        await expect(live).toBeInViewport({ ratio: 1 });
        await expect(moves.last()).toBeInViewport({ ratio: 0.99 });
        expect((await board(p).boundingBox())!).toEqual(size);
      });
    }

    test('an answer in a Lesson and a Blunder in an Engine Game keep the two ways on at the foot', async ({ paired: p, app }) => {
      const log = p.getByRole('log');
      await p.goto(`${app.url}/#/lesson/italian-game`);
      await button(p, 'Start the Lesson').tap();
      await play(p, 'g2g4');
      await framed(p, [button(p, 'Continue with the Lesson’s move'), button(p, 'Try another move')]);
      await button(p, 'Continue with the Lesson’s move').tap();
      await framed(p, [button(p, 'Ask why'), button(p, 'Continue')]);
      await button(p, 'Ask why').tap();
      await framed(p, [p.getByLabel('Your Why Question'), button(p, 'Close question')]);
      await button(p, 'Close question').tap();

      await p.goto(`${app.url}/#/engine-game`);
      await button(p, 'Start the Engine Game').tap();
      await play(p, 'f2f3');
      // The Engine has answered: move 2 is the Player's.
      await expect(board(p)).toHaveAttribute('data-fen', / w .* 2$/);
      await play(p, 'g2g4');
      // The question a Blunder brings first, and the reason once the Player asks for it: three buttons each time.
      const choices = (show: string) => [show, 'Carry on', 'Take the move back'].map((name) => button(p, name));
      await expect(p.getByText('What does Black play now?')).toBeInViewport({ ratio: 1 });
      await framed(p, choices('Show answer'));
      await button(p, 'Show answer').tap();
      await framed(p, choices('Better move'));
      // The whole reason, not its first lines.
      await expect(log).toContainText('give checkmate');
      await expect(log).toBeInViewport({ ratio: 1 });
      expect(await log.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    });
  });
}

for (const { width, height, least } of [{ width: 1280, height: 800, least: 600 }, { width: 1024, height: 768, least: 570 }]) {
  test(`on a ${width}×${height} desktop the board fills the height, with nothing to scroll for`, { tag: '@browsers' }, async ({ paired: p, app }) => {
    await p.setViewportSize({ width, height });
    // From one screen to the next the board keeps its size and its top, and the tools stay under it.
    let first: { y: number; width: number } | undefined;
    const fills = async () => {
      await settled(p);
      await expect(board(p)).toBeInViewport({ ratio: 1 });
      const { y, width: size, height: tall } = await boxOf(board(p));
      first ??= { y, width: size };
      expect(Math.abs(y - first.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(size - first.width)).toBeLessThanOrEqual(1);
      const flip = await boxOf(p.getByRole('button', { name: 'Flip board' }));
      expect(flip.y).toBeGreaterThanOrEqual(y + tall);
      await expect.poll(async () => (await board(p).boundingBox())!.width).toBeGreaterThanOrEqual(least);
      expect(await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);
    };
    for (const screen of ['board', 'puzzles', 'second-chances']) {
      await p.goto(`${app.url}/#/${screen}`);
      await fills();
    }
    await p.goto(`${app.url}/#/lessons`);
    await p.locator('a[href*="#/lesson/"]').first().click();
    // What the Lesson is about stands beside the position it starts from.
    await expect(p.getByRole('region', { name: 'About this Lesson' })).toBeVisible();
    await fills();
    await p.getByRole('button', { name: 'Start the Lesson' }).click();
    await fills();
    await p.goto(`${app.url}/#/engine-game`);
    await p.getByRole('button', { name: 'Start the Engine Game' }).click();
    await fills();
  });
}

test('on a desktop the Coach’s answer to a Second chance stands under the reason for the move, both in view', async ({ paired: p, app }) => {
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.goto(`${app.url}/#/second-chances?game=1`);
  await expect(board(p)).toBeVisible();
  const best = (await answerTo(app, await fenOf(p))).candidates[0]!;
  await play(p, best.uci);
  const why = p.getByRole('region', { name: 'Second chance' });
  const lead = why.getByText(/ works\.$/);
  await expect(lead).toBeVisible();
  await p.getByRole('textbox', { name: 'Your Why Question' }).fill('Why?');
  await p.getByRole('button', { name: 'Ask the Coach why' }).click();
  const answer = p.getByRole('log', { name: 'Coach conversation' }).locator('.from-coach').last();
  await expect(answer).toContainText('Engine');
  await expect(answer).toBeInViewport({ ratio: 1 });
  await expect(lead).toBeInViewport({ ratio: 1 });
});
