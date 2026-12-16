import type { Locator } from '@playwright/test';
import { INITIAL_FEN, playLine } from '../../packages/shared/src/chess.ts';
import { board, expect, play, test } from '../fixtures/app.ts';

async function unobscured(item: Locator, ratio = 1) {
  await expect(item).toBeInViewport({ ratio });
  await expect.poll(() => item.evaluate(el => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    return [top + 3, bottom - 3].every(y => el.contains(document.elementFromPoint((left + right) / 2, y)));
  })).toBe(true);
}

for (const viewport of [{ width: 390, height: 844 }, { width: 375, height: 635 }])
test(`each comparison status appears clear of the tabs and Ask at ${viewport.width}×${viewport.height}`, async ({ paired, app }) => {
  await paired.setViewportSize(viewport);
  let respond: ((body: object) => void) | undefined;
  let disconnect: () => Promise<void>;
  let offline = false;
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    if (offline) return ws.close();
    disconnect = () => ws.close();
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const { type, id, v } = JSON.parse(String(message)) as { type: string; id: string; v: number };
      if (type === 'engine.nextTurn') respond = (body) => ws.send(JSON.stringify({ v, id, ...body }));
      else server.send(message);
    });
  });
  await paired.goto(`${app.url}/#/board`);
  await paired.reload();
  await paired.getByRole('tab', { name: 'Lines' }).click();
  await expect(paired.getByRole('img', { name: /^Engine’s best:/ })).toHaveCount(1);
  const firstMove = paired.getByRole('button', { name: 'Try 1. e4 on the board', exact: true });
  const before = await firstMove.boundingBox();
  await firstMove.hover();
  await expect(paired.getByRole('img', { name: /^Engine’s best:/ })).toHaveCount(0);
  // Allow subpixel rounding across browsers, not the jump of a whole legend row.
  const after = await firstMove.boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(0.5);
  await paired.getByRole('tab', { name: 'Lines' }).hover();
  const feedback = paired.getByRole('region', { name: 'Next turn' });
  const fits = async (text: string) => {
    await expect(feedback.getByRole('status')).toContainText(text);
    await unobscured(feedback.getByRole('status'));
    if (viewport.width === 390) await expect(feedback).toBeInViewport({ ratio: 1 });
    await expect(board(paired, 'Chess board')).toBeInViewport({ ratio: 1 });
    await expect(paired.getByLabel('Your Why Question')).toBeInViewport({ ratio: 1 });
    await expect(paired.getByRole('img', { name: /^Engine’s best:/ })).toHaveCount(0);
  };
  const lines = [
    { move: 'e2e4', reply: 'e7e5', lower: 0.6, upper: 0.8 },
    { move: 'd2d4', reply: 'd7d5', lower: 0.1, upper: 0.3 },
  ];
  for (const [kind, text, at] of [
    ['unavailable', 'aren’t ready'], ['insufficient', 'two good moves'], ['failed', 'Try again'],
    ['repetition', 'come up three times', 'board'], ['repetition', 'draw by repetition', 'line'],
    ['unclear', 'Too close'], ['ranked', 'Estimate for 1500 Lichess blitz'],
  ] as const) {
    respond = undefined;
    await paired.getByRole('button', { name: 'Compare next turns' }).click();
    await expect.poll(() => !!respond).toBe(true);
    await fits('Finding two moves');
    for (const done of [0, 1]) {
      respond!({ type: 'progress', done, total: 2 });
      await fits(`Checking move ${done + 1} of 2`);
    }
    if (kind === 'failed') respond!({ type: 'error', ok: false, code: 'engine-unavailable', message: 'Test error' });
    else respond!({ type: 'result', ok: true, data: kind === 'ranked' || kind === 'unclear' ? { kind, lines, sample: false, rating: 1500 } : { kind, at } });
    await fits(text);
    if (kind === 'unclear') {
      await expect(feedback.getByRole('button', { name: '1. e4 e5', exact: true })).toBeVisible();
      await expect(feedback.getByRole('button', { name: '1. d4 d5', exact: true })).toBeVisible();
    }
    if (viewport.width === 375) {
      for (const button of await feedback.getByRole('button').all()) {
        await button.evaluate(el => el.scrollIntoView({ block: 'end' }));
        await unobscured(button, 0.98); // Scroll offsets round to whole pixels.
      }
    }
    await feedback.getByRole('button', { name: 'Back to Engine lines' }).click();
    await expect(paired.getByRole('img', { name: /^Engine’s best:/ })).toHaveCount(1);
  }
  offline = true;
  await paired.getByRole('button', { name: 'Compare next turns' }).scrollIntoViewIfNeeded();
  await disconnect!();
  await unobscured(paired.getByText('Connect to your desktop to compare moves.'));
  await firstMove.evaluate(el => el.scrollIntoView({ block: 'end' }));
  await unobscured(firstMove, 0.98);
  await paired.getByRole('tab', { name: 'Coach', exact: true }).click();
  await expect(paired.getByText(/Your desktop can’t be reached/).first()).toBeVisible();
});

test.describe('returning to Engine lines on a short phone', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 635 } });

  test('Back restores the board until the pointer actually moves', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await paired.getByRole('tab', { name: 'Lines' }).click();
    const best = paired.getByRole('img', { name: /^Engine’s best:/ });
    const first = paired.getByRole('button', { name: 'Try 1. e4 on the board', exact: true });
    await expect(best).toHaveCount(1);
    const rect = (await first.boundingBox())!;
    for (const action of ['tap', 'click', 'Enter', 'Space'] as const) {
      if (action === 'Space') await paired.getByRole('button', { name: /^More lines/ }).click();
      await paired.getByRole('button', { name: 'Compare next turns' }).click();
      const back = paired.getByRole('button', { name: 'Back to Engine lines' });
      await back.evaluate(el => el.scrollIntoView({ block: 'end' }));
      let point: { clientX: number; clientY: number };
      if (action === 'Enter' || action === 'Space') {
        point = { clientX: Math.round(rect.x + 8), clientY: Math.round(rect.y + 12) };
        await paired.mouse.move(point.clientX, point.clientY);
        await back.press(action);
      } else {
        [point] = await Promise.all([
          paired.evaluate(() => new Promise<{ clientX: number; clientY: number }>(resolve => {
            window.addEventListener('click', ({ clientX, clientY }) => resolve({ clientX, clientY }), { once: true });
          })),
          back[action](),
        ]);
      }
      // Reproduce WebKit's synthetic mouse move even when the layout doesn't put a move under Back.
      await first.dispatchEvent('pointermove', { pointerType: 'mouse', ...point });
      await expect(best).toHaveCount(1);
      await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', INITIAL_FEN);
      await unobscured(first);
      expect(Math.abs((await first.boundingBox())!.y - rect.y)).toBeLessThan(0.5);
      if (action === 'Space') await expect(paired.getByRole('button', { name: 'Fewer lines' })).toBeVisible();
      await first.hover();
      await expect(best).toHaveCount(0);
      await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', playLine(INITIAL_FEN, ['e2e4'])[0]!.fenAfter);
      await paired.getByRole('tab', { name: 'Lines' }).hover();
      await expect(best).toHaveCount(1);
    }
  });
});

test('a third visit to the same position explains the draw on the phone', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/board`);
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  for (const move of ['e2e4', 'e7e5', ...cycle, ...cycle]) await play(paired, move);
  await paired.getByRole('tab', { name: 'Lines' }).click();
  await paired.getByRole('button', { name: 'Compare next turns' }).click();
  const result = paired.getByRole('region', { name: 'Next turn' });
  await expect(result).toContainText('Draw. This position has come up three times.');
  await expect(result).toBeInViewport({ ratio: 1 });
  await expect(paired.getByLabel('Your Why Question')).toBeInViewport({ ratio: 1 });
});

for (const width of [1280, 390]) {
  test(`compare next turns and practise a line without losing the game at ${width}px`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await paired.goto(`${app.url}/#/board`);
    for (const move of ['e2e4', 'e7e5', 'a2a3']) await play(paired, move);
    await paired.getByRole('button', { name: 'Previous move' }).click();
    const lines = paired.getByRole('tab', { name: 'Lines' });
    await lines.click();
    const compare = paired.getByRole('button', { name: 'Compare next turns' });
    const best = paired.getByRole('img', { name: /^Engine’s best:/ });
    await expect(best).toBeVisible();
    await compare.click();
    const result = paired.getByRole('region', { name: 'Next turn' });
    await expect(result.getByRole('button', { name: /Nf3 Nf6 Easier next move/ })).toBeVisible();
    await expect(result.getByText(/sample moves/)).toBeVisible();
    await expect(result).not.toContainText('Lichess blitz');
    await expect(result).toBeInViewport({ ratio: 1 });
    expect(await app.rows('coach_calls')).toHaveLength(0);
    await expect(best).toHaveCount(0);
    await result.getByRole('button', { name: 'Back to Engine lines' }).click();
    await expect(best).toBeVisible();
    await compare.click();
    const practice = result.getByRole('button', { name: /Nc3 Nc6 For practice/ });
    await practice.click();
    const path = playLine(INITIAL_FEN, ['e2e4', 'e7e5', 'b1c3', 'b8c6']);
    const chess = board(paired, 'Chess board');
    await expect(chess).toHaveAttribute('data-fen', path[3]!.fenAfter);
    await expect(best).toHaveCount(0);
    await expect(paired.getByRole('tab', { name: 'Moves' })).toHaveAttribute('aria-selected', 'true');
    await paired.getByRole('button', { name: 'Back to the main line' }).click();
    await expect(chess).toHaveAttribute('data-fen', path[1]!.fenAfter);
    await expect(paired.getByRole('button', { name: /^Move 2\. a3/ })).toBeVisible();

    await lines.click();
    await compare.click();
    await expect(result).toBeVisible();
    await paired.getByRole('button', { name: 'Previous move' }).click();
    await expect(result).toHaveCount(0);
    await expect(compare).toBeEnabled();
    await expect(best).toHaveAccessibleName('Engine’s best: 1… e6');
  });
}
