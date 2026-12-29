// A long evening on one page: a screen that was left mustn't stay in the phone's memory. Safari loads a page that
// grows too large anew, in the middle of whatever the Player was doing.
import { connection, expect, settled, test } from '../fixtures/app.ts';

test('screens that were left are let go of', async ({ paired, app }) => {
  const browser = await paired.context().newCDPSession(paired);
  await browser.send('Performance.enable');
  const nodes = async () => {
    await browser.send('HeapProfiler.collectGarbage');
    return (await browser.send('Performance.getMetrics')).metrics.find((m) => m.name === 'Nodes')!.value;
  };
  const round = async () => {
    for (const where of ['board', 'review/1', 'second-chances', 'lesson/italian-game', 'engine-game', '']) {
      await paired.evaluate((to) => { location.hash = `#/${to}`; }, where);
      await settled(paired);
      // Long enough for the Engine to begin on what the board shows.
      await paired.waitForTimeout(300);
    }
  };
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  await expect(connection(paired)).toHaveText(/Desktop connected/);
  for (let i = 0; i < 2; i++) await round();
  const before = await nodes();
  for (let i = 0; i < 5; i++) await round();
  // One Board that stays behind is more than 700.
  expect(await nodes() - before).toBeLessThan(500);
});
