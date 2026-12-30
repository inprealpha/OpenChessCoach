// What a Player sees between two states: a journey's own checks wait for the end of a change, and
// never see what blinks, jumps or shows for an instant on the way there.
import type { Page } from '@playwright/test';

/**
 * Reads the page in every frame it draws while `act` runs, and gives each reading that differs from
 * the one before. `read` runs in the page, so it can use nothing from outside itself.
 */
export async function everyFrame<T>(page: Page, read: () => T, act: () => Promise<unknown>): Promise<T[]> {
  await page.evaluate((source) => {
    const look = (0, eval)(`(${source})`) as () => unknown;
    const seen: string[] = [];
    const watch = { on: true, seen };
    const next = (): void => {
      const now = JSON.stringify(look());
      if (now !== seen.at(-1)) seen.push(now);
      if (watch.on) requestAnimationFrame(next);
    };
    next();
    Object.assign(window, { framesWatched: watch });
  }, read.toString());
  await act();
  return page.evaluate(async () => {
    // What `act` waited for is in the page, but may not have been drawn and read yet.
    await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
    const { framesWatched: watch } = window as unknown as { framesWatched: { on: boolean; seen: string[] } };
    watch.on = false;
    return watch.seen.map((frame) => JSON.parse(frame) as never);
  });
}
