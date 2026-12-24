// Feature map: Two devices. The phone on the sofa and the desktop in another room are one Player: what
// is done on one while it is away counts once, when it was done, and the other shows it without a reload.
import { readFileSync } from 'node:fs';
import type { Browser, Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import type { PuzzleFile } from '../../packages/shared/src/content/puzzles.ts';
import { legalMoves, playUci } from '../../packages/shared/src/chess.ts';
import type { KeptChances } from '../../packages/shared/src/protocol.ts';
import { connection, expect, fenOf, finishedReview, play, resign, storedOnDevice, test, type AppFixture } from '../fixtures/app.ts';

const puzzles = ['puzzles', 'theme-puzzles'].flatMap((f) => (JSON.parse(readFileSync(new URL(`../../data/${f}.json`, import.meta.url), 'utf8')) as PuzzleFile).puzzles);
const BOARD = 'Puzzle board';

/** A paired phone whose connection the journey can cut and bring back. */
async function phoneOf(browser: Browser, app: AppFixture): Promise<{ phone: Page; away(): Promise<void>; back(): Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await context.newPage();
  let cut = false;
  let drop = () => {};
  await phone.routeWebSocket(/\/ws\b/, (ws) => {
    if (cut) return void ws.close();
    ws.connectToServer();
    drop = () => void ws.close();
  });
  await phone.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(phone)).toHaveText(/Desktop connected/);
  return {
    phone,
    async away() {
      cut = true;
      drop();
      // A phone's Review has no banner; it says so itself.
      await expect(connection(phone).filter({ hasText: 'Desktop offline' }).or(phone.getByText(/^Offline copy/)).first()).toBeVisible({ timeout: 30_000 });
    },
    async back() {
      cut = false;
      await expect(connection(phone)).toHaveText(/Desktop connected/, { timeout: 40_000 });
    },
  };
}

/** Solves the Puzzle on the board, and says which it was. */
async function solve(page: Page, says = 'Solved without a wrong move.', wrongFirst = false): Promise<string> {
  const region = page.getByRole('region', { name: 'Puzzle', exact: true });
  await expect(region).toHaveAttribute('data-puzzle-id', /.+/);
  const id = (await region.getAttribute('data-puzzle-id'))!;
  const { fen, moves } = puzzles.find((p) => p.id === id)!;
  const board = page.getByRole('group', { name: BOARD });
  let at = playUci(fen, moves[0]!)!.fenAfter;
  await expect(board).toHaveAttribute('data-fen', at);
  if (wrongFirst) await wrong(page, moves[1]!);
  for (let i = 1; i < moves.length; i += 2) {
    await play(page, moves[i]!, BOARD);
    at = playUci(at, moves[i]!)!.fenAfter;
    if (moves[i + 1]) at = playUci(at, moves[i + 1]!)!.fenAfter;
    await expect(board).toHaveAttribute('data-fen', at);
  }
  await expect(page.getByText(says)).toBeVisible();
  return id;
}

async function wrong(page: Page, right: string): Promise<void> {
  const fen = await fenOf(page, BOARD);
  await play(page, legalMoves(fen).find((m) => m !== right)!, BOARD);
  await expect(page.getByText(/is not the move\. Try again\./)).toBeVisible();
  await expect(page.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', fen);
}

test('a Puzzle missed on the phone and then solved on the desktop counts as missed, and both devices go on from the same place', async ({ paired: desktop, app, browser }) => {
  const { phone, away, back } = await phoneOf(browser, app);
  await phone.goto(`${app.url}/#/puzzles`);
  await away();
  const missed = await solve(phone, 'Solved after 1 wrong try.', true);
  await phone.getByRole('button', { name: 'Next Puzzle' }).click();
  await expect(phone.getByRole('region', { name: 'Puzzle', exact: true })).not.toHaveAttribute('data-puzzle-id', missed);
  const second = await solve(phone);

  // An hour later on the desktop, which can't know yet.
  await desktop.goto(`${app.url}/#/puzzles`);
  await phone.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 3_600_000;
  });
  expect(await solve(desktop)).toBe(missed);
  await expect.poll(() => app.rows('puzzle_attempts')).toMatchObject([{ puzzle_id: missed, solved: 1 }]);
  await expect(desktop.getByText(/1 of [\d,]+ done\./)).toBeVisible();

  await back();
  const reader = await CoachClient.connect(app.url, app.token);
  const stats = async () => (await reader.request('profile.get', {})).puzzles;
  await expect.poll(stats).toEqual({ attempted: 2, solved: 1 });
  await reader.close();
  // The desktop hears of it with its screen open, and both say the same: the miss has been solved since.
  for (const page of [desktop, phone]) await expect(page.getByText(/2 of [\d,]+ done\./)).toBeVisible();
  await desktop.getByRole('button', { name: 'Next Puzzle' }).click();
  await expect(desktop.getByRole('region', { name: 'Puzzle', exact: true })).not.toHaveAttribute('data-puzzle-id', new RegExp(`^(${missed}|${second})?$`));
  await phone.context().close();
});

test('a wrong Puzzle move still counts after the page is loaded again', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/puzzles`);
  const region = page.getByRole('region', { name: 'Puzzle', exact: true });
  await expect(region).toHaveAttribute('data-puzzle-id', /.+/);
  const id = await region.getAttribute('data-puzzle-id');
  const { fen, moves } = puzzles.find((p) => p.id === id)!;
  await expect(page.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', playUci(fen, moves[0]!)!.fenAfter);
  await wrong(page, moves[1]!);
  await page.reload();
  expect(await solve(page, 'Solved after 1 wrong try.')).toBe(id);
  await expect.poll(() => app.rows('puzzle_attempts')).toMatchObject([{ puzzle_id: id, solved: 0, mistakes: 1 }]);
});

test('a game finished away shows in a main menu left open on either device', async ({ paired: desktop, app, browser }) => {
  const { phone, away, back } = await phoneOf(browser, app);
  await desktop.goto(`${app.url}/#/`);
  await expect(desktop.getByRole('main')).not.toContainText('Engine (');
  await away();
  await phone.goto(`${app.url}/#/engine-game`);
  await phone.getByRole('button', { name: 'Start the Engine Game' }).click();
  await play(phone, 'e2e4', 'Engine Game board');
  await resign(phone);
  await phone.goto(`${app.url}/#/`);
  await back();
  await expect.poll(async () => (await app.rows<{ kind: string }>('games')).filter((g) => g.kind === 'engine').length).toBe(1);
  for (const page of [desktop, phone]) await expect(page.getByRole('main')).toContainText('Engine (');
  await phone.context().close();
});

test('a better move read in a Review kept on the phone isn’t asked for as new that day', async ({ paired: desktop, app, browser }) => {
  await desktop.goto(`${app.url}/#/`);
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  await finishedReview(app);
  const { phone, away, back } = await phoneOf(browser, app);
  await phone.goto(`${app.url}/#/review/1`);
  // It opens on the costliest key moment, 12. Bg5, which the desktop hears of at once.
  await expect.poll(() => app.rows('chance_tries')).toHaveLength(1);
  await expect.poll(async () => ((await storedOnDevice(phone, 'chances')) as KeptChances | null)?.positions.length, { timeout: 40_000 }).toBe(2);

  await away();
  await phone.getByRole('button', { name: 'Previous key moment' }).click();
  await expect.poll(() => storedOnDevice(phone, 'chance-tries')).toContainEqual(expect.objectContaining({ read: { gameId: 1, ply: 21 }, sent: false }));
  await phone.goto(`${app.url}/#/second-chances`);
  await expect(phone.getByRole('main')).toContainText('Nothing left for today.');
  await expect(phone.getByRole('main')).not.toContainText('Saved on this device');

  await back();
  await expect.poll(() => app.rows('chance_tries')).toMatchObject([{ first: 0, uci: null }, { first: 0, uci: null }]);
  await desktop.goto(`${app.url}/#/second-chances`);
  await expect(desktop.getByRole('main')).toContainText('Nothing left for today.');
  await phone.context().close();
});
