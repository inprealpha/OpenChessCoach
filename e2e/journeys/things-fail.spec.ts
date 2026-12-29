// Feature map: Storage or the Engine failing in the middle of an exercise. The Player is told
// something true, can go on, and loses nothing without a word.
import type { Page } from '@playwright/test';
import { createNodeEngine } from '../../packages/backend/src/engine/node-engine.ts';
import { startVerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import type { GradedMove } from '../../packages/shared/src/analysis.ts';
import { legalMoves } from '../../packages/shared/src/chess.ts';
import type { Engine } from '../../packages/shared/src/engine.ts';
import type { KeptChances } from '../../packages/shared/src/protocol.ts';
import { connection, expect, fenOf, play, resign, storedOnDevice, test, type AppFixture } from '../fixtures/app.ts';
import { answerTo, tryMove, twoToTry, type ChanceRow } from '../fixtures/second-chances.ts';

const NOTICE = 'This device can’t save what you do now';
const GAME_BOARD = 'Engine Game board';

/** From now on this browser refuses to store anything, as with a full disk: a write is taken, then its transaction aborts. */
async function fillStorage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      const request = put.apply(this, args);
      queueMicrotask(() => this.transaction.abort());
      return request;
    };
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
    Object.assign(window, { makeRoom: () => { IDBObjectStore.prototype.put = put; Storage.prototype.setItem = setItem; } });
  });
}

/** Waits until this device keeps the day's two positions, with what it needs to judge them. */
async function keepTwo(page: Page, app: AppFixture): Promise<void> {
  await twoToTry(app);
  await page.reload();
  const kept = async () => new Set(((await storedOnDevice(page, 'chances')) as KeptChances | null)?.positions.map((k) => k.chance.gameId)).size;
  await expect.poll(kept, { timeout: 40_000 }).toBe(2);
}

/** Goes to a screen without loading the page again, which would lose what is only in memory. */
async function go(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => { location.hash = h; }, hash);
}

test('storage full and the desktop there: a finished Engine Game goes straight to the desktop', async ({ paired: page, app }) => {
  await go(page, '#/engine-game');
  await page.getByRole('button', { name: 'Start the Engine Game' }).click();
  await play(page, 'e2e4', GAME_BOARD);
  await expect(page.getByRole('group', { name: GAME_BOARD })).toHaveAttribute('data-fen', / w /);
  await fillStorage(page);
  await resign(page);
  await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible();
  await expect(page.getByText('Not saved')).toHaveCount(0);
  await expect(page.getByText(NOTICE)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New game' })).toBeEnabled();
  const saved = () => app.rows<{ source: string }>('games').then((rows) => rows.filter((g) => g.source === 'engine').length);
  expect(await saved()).toBe(1);
  // Opened again, the older copy this device still holds doesn't come back as a game to finish.
  await page.reload();
  await expect(connection(page)).toHaveText(/Desktop connected/);
  expect(await saved()).toBe(1);
});

test('storage full and the desktop away: a try, a Puzzle and a Lesson are kept until the desktop is back', async ({ paired: page, app }) => {
  await keepTwo(page, app);
  await expect(connection(page)).toHaveText(/Desktop connected/);
  const known = await app.rows<ChanceRow>('second_chances');
  const { port } = app.app;
  await app.stop({ keepData: true });
  await expect(connection(page)).toHaveText(/Desktop offline/);
  await fillStorage(page);

  await go(page, '#/second-chances');
  const start = await fenOf(page);
  const { data } = known.find((row) => start.startsWith(row.position))!;
  await tryMove(page, (JSON.parse(data) as GradedMove).candidates[0]!.uci);
  await expect(page.getByText('This one will be back another day, to see if you still find it.')).toBeVisible();
  await expect(page.getByText('Saved on this device')).toHaveCount(0);
  await expect(page.getByText(NOTICE)).toBeVisible();

  await go(page, '#/puzzles');
  await nextPuzzle(page);

  await go(page, '#/lesson/blunder-check');
  await page.getByRole('button', { name: 'Start the Lesson' }).click();
  await play(page, 'e4e3');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText(/^Decision 2 of/)).toBeVisible();

  const back = await startVerifyInstance({ dataDir: app.dataDir, port });
  try {
    await expect(connection(page)).toHaveText(/Desktop connected/, { timeout: 30_000 });
    await expect(page.getByText(NOTICE)).toHaveCount(0);
    const count = (table: string) => (back.app.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
    await expect.poll(() => [count('chance_tries'), count('puzzle_attempts'), count('lesson_progress')]).toEqual([1, 1, 1]);
  } finally {
    await back.stop({ keepData: true });
  }
});

/** The next writes this browser refuses: one, or the connection to its database dropped with nothing said, as Safari does in the background. */
async function failOnce(page: Page, how: 'write' | 'connection'): Promise<void> {
  await page.evaluate((what) => {
    if (what === 'write') {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
        IDBObjectStore.prototype.put = put;
        const request = put.apply(this, args);
        queueMicrotask(() => this.transaction.abort());
        return request;
      };
    } else {
      const start = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function () {
        IDBDatabase.prototype.transaction = start;
        this.close();
        throw new DOMException('Connection to Indexed Database server lost.', 'UnknownError');
      };
    }
  }, how);
}

async function nextPuzzle(page: Page): Promise<void> {
  const puzzle = page.getByRole('group', { name: 'Puzzle board' });
  const before = await puzzle.getAttribute('data-fen');
  await page.getByRole('button', { name: 'Hint' }).click();
  await page.getByRole('button', { name: 'Show the solution' }).click();
  await page.getByRole('button', { name: 'Next Puzzle' }).click();
  await expect(puzzle).not.toHaveAttribute('data-fen', before!);
}

for (const how of ['write', 'connection'] as const) {
  test(`one failed ${how} is made again: nothing lost, nothing twice, nothing said`, { tag: '@browsers' }, async ({ paired: page, app }) => {
    const { port } = app.app;
    await go(page, '#/puzzles');
    await expect(page.getByRole('group', { name: 'Puzzle board' })).toBeVisible();
    await app.stop({ keepData: true });
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await failOnce(page, how);
    await nextPuzzle(page);
    await expect.poll(() => storedOnDevice(page, 'puzzlesUnsent')).toHaveLength(1);
    await nextPuzzle(page);
    await expect.poll(() => storedOnDevice(page, 'puzzlesUnsent')).toHaveLength(2);
    await expect(page.getByText(NOTICE)).toHaveCount(0);
    const back = await startVerifyInstance({ dataDir: app.dataDir, port });
    try {
      await expect(connection(page)).toHaveText(/Desktop connected/, { timeout: 30_000 });
      await expect.poll(() => storedOnDevice(page, 'puzzlesUnsent')).toEqual([]);
      expect(back.app.db.prepare('SELECT count(*) AS n FROM puzzle_attempts').get()).toEqual({ n: 2 });
    } finally {
      await back.stop({ keepData: true });
    }
  });
}

test('what one tab couldn’t store doesn’t overwrite what another tab stored since', { tag: '@browsers' }, async ({ paired: page, app }) => {
  const other = await page.context().newPage();
  await go(page, '#/puzzles');
  await expect(page.getByRole('group', { name: 'Puzzle board' })).toBeVisible();
  await other.goto(`${app.url}/#/puzzles`);
  await expect(other.getByRole('group', { name: 'Puzzle board' })).toBeVisible();
  const { port } = app.app;
  await app.stop({ keepData: true });
  await expect(connection(page)).toHaveText(/Desktop offline/);
  await expect(connection(other)).toHaveText(/Desktop offline/);
  await fillStorage(page);
  await nextPuzzle(page);
  await expect(page.getByText(NOTICE)).toBeVisible();
  await nextPuzzle(other);
  await expect.poll(() => storedOnDevice(page, 'puzzlesUnsent')).toHaveLength(1);
  await page.evaluate(() => (window as unknown as { makeRoom: () => void }).makeRoom());
  await nextPuzzle(page);
  await expect.poll(() => storedOnDevice(page, 'puzzlesUnsent')).toHaveLength(3);
  await expect(page.getByText(NOTICE)).toHaveCount(0);
  await other.close();
  const back = await startVerifyInstance({ dataDir: app.dataDir, port });
  try {
    await expect.poll(() => storedOnDevice(page, 'puzzlesUnsent'), { timeout: 30_000 }).toEqual([]);
    expect(back.app.db.prepare('SELECT count(*) AS n FROM puzzle_attempts').get()).toEqual({ n: 3 });
  } finally {
    await back.stop({ keepData: true });
  }
});

test.describe('the desktop’s Engine stops', () => {
  let broken = false;
  test.use({
    appOptions: {
      engineStarter: async (): Promise<Engine> => {
        const engine = await createNodeEngine(1);
        const analyse: Engine['analyse'] = async (...args) => {
          if (broken) throw new Error('The Engine stopped (1).');
          return engine.analyse(...args);
        };
        return new Proxy(engine, {
          get(target, name) {
            if (name === 'analyse') return analyse;
            const value: unknown = Reflect.get(target, name);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
      },
    },
  });

  test('a second chance and a Lesson move are judged by this browser’s Engine', async ({ paired: page, app }) => {
    broken = false;
    await keepTwo(page, app);
    broken = true;
    await go(page, '#/second-chances');
    // A move the kept answer doesn't list, so an Engine has to judge it.
    const start = await fenOf(page);
    const listed = (await answerTo(app, start)).candidates.map((c) => c.uci);
    const move = legalMoves(start).find((m) => m.length === 4 && !listed.includes(m))!;
    await tryMove(page, move);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

    await go(page, '#/lesson/blunder-check');
    await page.getByRole('button', { name: 'Start the Lesson' }).click();
    await play(page, 'e4e3');
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
