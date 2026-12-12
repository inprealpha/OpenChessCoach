import { INITIAL_FEN, playLine } from '../../packages/shared/src/chess.ts';
import { board, expect, play, test } from '../fixtures/app.ts';

test('comparison progress stays above the phone Ask box while waiting', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const { type, id, v } = JSON.parse(String(message)) as { type: string; id: string; v: number };
      if (type === 'engine.nextTurn') ws.send(JSON.stringify({ v, id, type: 'progress', done: 0, total: 2 }));
      else server.send(message);
    });
  });
  await paired.goto(`${app.url}/#/board`);
  await paired.reload();
  await paired.getByRole('tab', { name: 'Lines' }).click();
  await expect(paired.getByRole('img', { name: /^Engine’s best:/ })).toHaveCount(1);
  await paired.getByRole('button', { name: 'Compare next turns' }).click();
  await expect(paired.getByText('Checking replies for line 1 of 2…')).toBeInViewport({ ratio: 1 });
  await expect(paired.getByLabel('Your Why Question')).toBeInViewport({ ratio: 1 });
  await expect(paired.getByRole('img', { name: /^Engine’s best:/ })).toHaveCount(0);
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
    await expect(result.getByRole('button', { name: /Nf3 Nf6 Practical choice/ })).toBeVisible();
    await expect(result.getByText(/sample moves/)).toBeVisible();
    await expect(best).toHaveCount(0);
    await result.getByRole('button', { name: 'Back to Engine lines' }).click();
    await expect(best).toBeVisible();
    await compare.click();
    const practice = result.getByRole('button', { name: /Nc3 Nc6 Practise this line/ });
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
