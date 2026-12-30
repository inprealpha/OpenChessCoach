// Feature map: Engine Game, Live Coaching and Hints.
import type { Page } from '@playwright/test';
import { startVerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import type { FakeClock } from '../../packages/backend/src/clock.ts';
import { INITIAL_FEN, playLine, playUci, turnOf } from '../../packages/shared/src/chess.ts';
import { RATING_FOR_LEVEL } from '../../packages/shared/src/opponent.ts';
import { winningChancesFor } from '../../packages/shared/src/winning-chances.ts';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { coachIdle, connection, engineGate, expect, fenOf, gameMenu, openSummary, play, resign, square, putOnDevice, storedOnDevice, test, type AppFixture } from '../fixtures/app.ts';
import { playedGames } from '../fixtures/played-games.ts';

const BOARD = 'Engine Game board';
/** A Move Grade symbol on the board, named like "Mistake on g4". */
const GRADE_SYMBOL = /^(Best|Inaccuracy|Mistake|Blunder) on [a-h][1-8]$/;

// Nothing on the screen says that the browser's Engine has searched while a game is on, so its Worker is counted.
test.beforeEach(({ page }) => page.addInitScript(() => {
  const w = window as unknown as { asked: number; answered: number };
  w.asked = w.answered = 0;
  const known = new WeakSet<Worker>();
  const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    if (typeof args[0] === 'string' && /^go\b/.test(args[0])) {
      if (!known.has(this)) this.addEventListener('message', (e) => { if (String(e.data).startsWith('bestmove')) w.answered++; });
      known.add(this);
      w.asked++;
    }
    post.apply(this, args);
  } as Worker['postMessage'];
}));

/** The browser's Engine has started, and has answered every search it was asked for. */
async function engineIdle(page: Page): Promise<void> {
  await page.waitForFunction(() => { const w = window as unknown as { asked: number; answered: number }; return w.asked > 0 && w.answered >= w.asked; });
}

async function startGame(page: Page, url: string, side: 'White' | 'Black' = 'White', level = 'About 1200'): Promise<void> {
  await page.goto(`${url}/#/engine-game`);
  await page.getByRole('radio', { name: side }).check();
  await page.getByRole('radio', { name: level }).check();
  await page.getByRole('button', { name: 'Start the Engine Game' }).click();
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText(side === 'White' ? 'Your move' : /Your move|thinking/);
}

async function moveAndWaitForReply(page: Page, uci: string, plies: number): Promise<void> {
  await play(page, uci, BOARD);
  await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(plies);
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Your move');
}

/** Engine Games the Player lost earlier, as the app saves them. */
async function lostGames(app: AppFixture, strength: number, count: number): Promise<void> {
  const client = await CoachClient.connect(app.url, app.token);
  for (let i = 1; i <= count; i++) {
    const at = `2026-01-0${i}T10:00:00.000Z`;
    await client.request('games.saveEngineGame', { game: { clientId: `lost-before-${i}`, playerSide: 'white', strength, moves: ['e2e4'], result: '0-1', termination: 'resignation', startedAt: at, finishedAt: at } });
  }
  client.close();
}

/** Puts an Engine Game in progress on the device, as the app saves it, and opens it: a journey starts from a known position. */
async function resumeGame(page: Page, url: string, playerSide: 'white' | 'black', moves: string[], live = false): Promise<void> {
  await putGameOnDevice(page, url, playerSide, moves, [], [], live);
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Your move');
}

/** Saves an Engine Game on the device, as the app does while it is on, with the Move Grades given so far, and opens it. */
async function putGameOnDevice(page: Page, url: string, playerSide: 'white' | 'black', moves: string[], grades: (string | undefined)[] = [], looks: object[] = [], live = false, more: object = {}): Promise<void> {
  await page.goto(`${url}/#/engine-game`);
  await putOnDevice(page, 'engineGame', { clientId: `journey-${Date.now()}`, playerSide, strength: 1, moves, grades, looks, live, startedAt: new Date().toISOString(), ...more });
  await page.reload();
}

test('a phone keeps the game controls and shows the chosen side and strength even when flipped', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 393, height: 659 });
  await startGame(paired, app.url, 'Black', 'About 1600');
  const status = paired.getByRole('status', { name: 'Game status' });
  await expect(status).toContainText('Your move');
  await paired.getByRole('button', { name: 'Game options' }).click();
  await paired.getByRole('menuitem', { name: 'Flip board' }).click();
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-orientation', 'white');
  await expect(paired.getByText('You play Black', { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(paired.getByText('Engine strength: about 1600')).toBeInViewport({ ratio: 1 });
  const live = paired.getByRole('checkbox', { name: 'Live Coaching in this game' });
  await expect(live).toBeInViewport({ ratio: 1 });
  await live.uncheck();
  await expect(live).not.toBeChecked();
  await paired.getByRole('button', { name: 'Hint' }).click();
  const show = paired.getByRole('button', { name: 'Show the move' });
  await expect(show).toBeVisible();
  for (const [width, height] of [[393, 659], [375, 548], [773, 320], [320, 568]] as const) {
    await paired.setViewportSize({ width, height });
    for (const control of [show, paired.getByRole('button', { name: 'Game options' }), live, paired.getByRole('group', { name: BOARD })]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    await expect.poll(() => paired.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await expect(paired.getByRole('heading', { name: 'Engine Game' })).toBeInViewport({ ratio: 1 });
  }
  await show.click();
  await expect(paired.getByLabel('Coach conversation')).toContainText('Try ');
});

test('play to resignation, resume after a reload, save and review the game', { tag: '@browsers' }, async ({ paired, app }) => {
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await moveAndWaitForReply(paired, 'e4d5', 4);
  const fen = await fenOf(paired, BOARD);

  await paired.reload();
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', fen);
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(4);

  await resign(paired);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();
  const games = await app.rows<{ id: number; kind: string; result: string; player_side: string; moves: string }>('games');
  const saved = games.find((g) => g.kind === 'engine');
  expect(saved).toMatchObject({ result: '0-1', player_side: 'white' });
  expect(saved?.moves.split(' ')).toHaveLength(4);

  // One press: the Review starts by itself.
  await paired.getByRole('link', { name: 'Review this game' }).click();
  await expect.poll(async () => (await app.rows<{ game_id: number }>('reviews')).map((r) => r.game_id), { timeout: 90_000 }).toContain(saved?.id);
  // The finished game shows its grades too, so this comes after.
  await expect(paired).toHaveURL(/#\/review\//);
  await expect(paired.getByRole('button', { name: /^(Move )?1\. e4, (Best|Good|Inaccuracy|Mistake|Blunder)/ })).toBeVisible();
});

test('the desktop looks at each move while the game is played, so the Review and the next opponent have little to wait for', async ({ paired, app }) => {
  const sent: { type: string; uci?: string; ahead?: boolean; moves?: string[] }[] = [];
  paired.on('websocket', (ws) => ws.on('framesent', (f) => sent.push(JSON.parse(String(f.payload)))));
  await paired.reload();
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await moveAndWaitForReply(paired, 'e4d5', 4);
  const looks = () => sent.filter((m) => m.type === 'engine.grade');
  await expect.poll(() => looks().map((m) => m.uci)).toEqual(['e2e4', 'e4d5']);
  // On a slow machine the first move is graded for the Player there, as the browser's Engine still
  // loads. It has answered by the second, which nobody waits for.
  expect(looks()[1]!.ahead).toBe(true);
  // After the opponent's move, which the Player waits for and the same model finds.
  await expect.poll(() => sent.filter((m) => m.type === 'opponent.heard').map((m) => m.moves)).toEqual([['e2e4'], ['e2e4', 'd7d5', 'e4d5']]);
});

test('the end of a game gives a move the grade its Review will give it: the desktop’s, which looks deeper', async ({ paired, app }) => {
  // Here it finds that exd5 is a Blunder, which the browser's Engine calls a good move.
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    desktop.onMessage((text) => {
      const reply = JSON.parse(String(text)) as { data?: { move?: { uci?: string; grade?: string } } };
      if (reply.data?.move?.uci === 'e4d5') reply.data.move.grade = 'Blunder';
      ws.send(JSON.stringify(reply));
    });
  });
  await paired.reload();
  await startGame(paired, app.url);
  // So that it doesn't offer the move back.
  await paired.getByRole('checkbox', { name: 'Live Coaching in this game' }).uncheck();
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await moveAndWaitForReply(paired, 'e4d5', 4);
  await resign(paired);
  await expect(paired.getByRole('button', { name: /^(Move )?2\. exd5, Blunder/ })).toBeVisible();
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();
});

test('Resign asks first: Keep playing (or Escape) carries on, Yes, resign ends the game', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);

  await gameMenu(paired, 'Resign');
  const confirm = paired.getByRole('alertdialog', { name: 'Resign this game?' });
  await expect(confirm).toBeVisible();
  // Focus goes to the safe choice, so a stray Enter does not end the game.
  await expect(confirm.getByRole('button', { name: 'Keep playing' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Keep playing' }).click();
  await expect(confirm).toHaveCount(0);
  // Focus goes back to the menu Resign was picked from.
  await expect(paired.getByRole('button', { name: 'Game options' })).toBeFocused();

  await gameMenu(paired, 'Resign');
  await paired.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  // Escape still keeps playing after a click elsewhere took focus out of the question.
  await gameMenu(paired, 'Resign');
  await paired.getByRole('heading', { name: 'Engine Game' }).click();
  await paired.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(connection(paired)).toHaveText(/Desktop connected/);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await moveAndWaitForReply(paired, 'e4d5', 4);
  expect((await app.rows<{ kind: string }>('games')).filter((g) => g.kind === 'engine')).toHaveLength(0);

  await gameMenu(paired, 'Resign');
  await confirm.getByRole('button', { name: 'Yes, resign' }).click();
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
  // Resign is gone with the game: focus carries on from the end-of-game card, not the page.
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeFocused();
  await expect
    .poll(async () => (await app.rows<{ kind: string; result: string }>('games')).filter((g) => g.kind === 'engine').map((g) => g.result))
    .toEqual(['0-1']);
});

test('New game asks first in the middle of a game: Keep playing (or Escape) carries on', async ({ paired, app }) => {
  // The app's own dialog, never the browser's.
  paired.on('dialog', () => {
    throw new Error('New game used the browser’s confirm()');
  });
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);

  // New game sits in the ⋯ Game menu, away from Hint; focus comes back to the menu's button.
  const menu = paired.getByRole('button', { name: 'Game options' });
  const confirm = paired.getByRole('alertdialog', { name: 'Abandon this game?' });
  await gameMenu(paired, 'New game');
  await expect(confirm.getByRole('button', { name: 'Keep playing' })).toBeFocused();
  await paired.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(menu).toBeFocused();
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);

  await gameMenu(paired, 'New game');
  await confirm.getByRole('button', { name: 'Yes, start a new game' }).click();
  await expect(paired.getByRole('form', { name: 'New Engine Game' })).toBeVisible();
  await expect(paired.getByRole('radio', { name: 'White' })).toBeFocused();
  expect((await app.rows<{ kind: string }>('games')).filter((g) => g.kind === 'engine')).toHaveLength(0);
});

test('once the game ends, the board and the controls are cleared: no arrows, no empty Coach', async ({ paired, app }) => {
  // Switched on for the Board, Show threat stays there.
  await paired.goto(`${app.url}/#/board`);
  await paired.getByRole('button', { name: 'Show threat' }).click();
  await startGame(paired, app.url);
  // The Coach panel says what it is for before it has anything to say.
  const coach = paired.getByRole('region', { name: 'Coach' });
  await expect(coach).toContainText('The game stops only when a move badly hurts your chances of winning or loses your queen, and you can take it back. Everything else waits until the end. Press Hint for a nudge.');
  await moveAndWaitForReply(paired, 'e2e4', 2);
  const board = paired.getByRole('group', { name: BOARD });
  // Nothing on the screen looks for the opponent's threat in the Player's place.
  await expect(paired.getByRole('button', { name: /threat/i })).toHaveCount(0);
  await expect(board.getByRole('img', { name: /^Threat: / })).toHaveCount(0);
  await resign(paired);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();
  await expect(board.getByRole('img', { name: /^(Threat: |Reply: |Arrow )/ })).toHaveCount(0);
  await expect(coach).toHaveCount(0);
});

test('after the first moves, when the game stops gives way to what a new player asks later: whether the game is kept', async ({ paired, app }) => {
  await resumeGame(paired, app.url, 'white', BEFORE_STALEMATE, true);
  const coach = paired.getByRole('region', { name: 'Coach' });
  await expect(coach).toContainText('You can leave at any time. The game waits for you here.');
  await expect(coach).not.toContainText('The game stops only when');
});

test('the Engine’s shown move does not stay on the board once the game ends', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await paired.getByRole('button', { name: 'Hint' }).click();
  await coachIdle(paired);
  await paired.getByRole('button', { name: 'Show the move' }).click();
  const board = paired.getByRole('group', { name: BOARD });
  await expect(board.getByRole('img', { name: /^Arrow .* \(best\)$/ })).toHaveCount(1);
  await resign(paired);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
  await expect(board.getByRole('img', { name: /^Arrow / })).toHaveCount(0);
  // Nothing the Coach said during play stays once the game is over: the card says how it went.
  await expect(paired.getByRole('region', { name: 'Coach' })).toHaveCount(0);
  await expect(paired.getByText('Try ')).toHaveCount(0);
});

test('the game list and the Review name the Engine by the level the Player chose', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await resign(paired);
  await paired.getByRole('link', { name: 'Review this game' }).click();
  await expect(paired.getByRole('main').getByText(/Engine \(about 1200\)/).first()).toBeVisible();
  await paired.goto(`${app.url}/#/games`);
  await expect(paired.getByRole('cell', { name: 'Engine (about 1200)', exact: true })).toBeVisible();
});

test('somebody from chess.com reads every opponent’s strength in chess.com’s numbers', async ({ paired, app }) => {
  app.app.db.prepare("UPDATE profile SET rating = 430, rating_site = 'chesscom', rating_username = 'sam' WHERE id = 1").run();
  app.app.db.prepare("INSERT OR REPLACE INTO rating_pools (id, pool, blitz) VALUES (1, 'chess_rapid', NULL)").run();
  await paired.goto(`${app.url}/#/engine-game`);
  await paired.reload();
  await expect(paired.getByRole('radio', { name: 'About 550' })).toBeChecked();
  await expect(paired.getByText(/550 in rapid on chess\.com.* About as strong as you\./)).toBeVisible();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  await expect(paired.getByText('Engine strength: about 550')).toBeVisible();
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await resign(paired);
  // Kept on Lichess's scale, on which the next opponent is chosen.
  await expect.poll(async () => (await app.rows<{ black: string }>('games')).map((g) => g.black)).toContain('Engine (about 800)');
  await paired.getByRole('link', { name: 'Review this game' }).click();
  await expect(paired.getByRole('main').getByText(/Engine \(about 550\)/).first()).toBeVisible();
});

test('a rated opponent plays the desktop’s person-like moves, and the Engine takes over when the desktop has none', async ({ paired, app }) => {
  const asked: { moves: readonly string[]; rating?: number }[] = [];
  const service = app.app.context.temptingMoves;
  const status = service.status.bind(service);
  // Stands in for Maia-3, which verify mode never loads: a move no Engine setting would pick.
  service.status = () => ({ ...status(), source: 'maia' });
  service.suggestMaia = async (req) => {
    // Second chances ask it about the seeded game too, at the Player's own rating.
    if (req.rating !== 1800) return undefined;
    asked.push({ moves: req.moves, rating: req.rating });
    return asked.length === 1 ? { moves: ['g7g5'], probabilities: new Map([['g7g5', 1]]) } : undefined;
  };
  await paired.goto(`${app.url}/#/engine-game`);
  await paired.getByRole('radio', { name: 'About 1800' }).check();
  await expect(paired.getByText('Plays like a person, mistakes included.')).toBeVisible();
  await paired.getByRole('radio', { name: 'Strong' }).check();
  await expect(paired.getByText('The Engine at full strength.')).toBeVisible();

  await paired.getByRole('radio', { name: 'About 1800' }).check();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await expect(square(paired, 'g5', BOARD)).toHaveAccessibleName(/black pawn/);
  // The desktop gives no move this time: the browser's Engine answers, and the game goes on.
  await moveAndWaitForReply(paired, 'd2d4', 4);
  expect(asked).toEqual([
    { moves: ['e2e4'], rating: 1800 },
    { moves: ['e2e4', 'g7g5', 'd2d4'], rating: 1800 },
  ]);
  await resign(paired);
  await expect.poll(async () => (await app.rows<{ black: string }>('games')).map((g) => g.black)).toContain('Engine (about 1800)');
});

/** Stands in for Maia-3 on the desktop: these moves, one for each time the opponent is to answer. */
function personLikeMoves(app: { app: { context: { temptingMoves: { status: () => unknown; suggestMaia: unknown } } } }, moves: string[]): void {
  const service = app.app.context.temptingMoves;
  const status = service.status.bind(service);
  service.status = () => ({ ...(status() as object), source: 'maia' });
  service.suggestMaia = async (req: { moves: readonly string[]; rating?: number }) => {
    const move = req.rating === 1800 ? moves[(req.moves.length - 1) / 2] : undefined;
    return move ? { moves: [move], probabilities: new Map([[move, 1]]) } : undefined;
  };
}

test('the opponent answers without waiting for a search, unless the move may be offered back', async ({ paired, app }) => {
  personLikeMoves(app, ['g8f6', 'b8c6', 'a7a6']);
  await startGame(paired, app.url, 'White', 'About 1800');
  const grades = async () => ((await storedOnDevice(paired, 'engineGame')) as { grades: unknown[] }).grades;
  const engine = await holdBrowserEngine(paired);
  // The Engine's lines from the start already hold 1. e4, so its Move Grade needs no other search.
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await expect.poll(async () => (await grades())[0]).toMatch(/Best|Good/);
  await engine.release();

  // 2. Qh5 loses the queen and is in none of the lines: Live Coaching looks first, and offers it back.
  await play(paired, 'd1h5', BOARD);
  await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeVisible();
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(3);
  await paired.getByRole('button', { name: 'Take the move back' }).click();

  // With Live Coaching off nothing can be offered: the answer comes first, and the Move Grade is still given.
  await paired.getByRole('checkbox', { name: 'Live Coaching in this game' }).uncheck();
  const held = await holdBrowserEngine(paired);
  await moveAndWaitForReply(paired, 'e1e2', 4);
  await expect(paired.getByRole('button', { name: 'Move 2. Ke2', exact: true })).toBeVisible();
  await held.release();
  await expect.poll(async () => (await grades())[2]).toMatch(/Mistake|Blunder/);
});

test('while the browser’s Engine is still downloading, the desktop grades the move and the game goes on', async ({ page, app }) => {
  personLikeMoves(app, ['d7d5', 'b7a6']);
  await page.context().route('**/engine/*.wasm', () => undefined);
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(page.getByText(/Desktop connected/).first()).toBeVisible();
  await startGame(page, app.url, 'White', 'About 1800');
  await moveAndWaitForReply(page, 'e2e4', 2);
  await play(page, 'f1a6', BOARD);
  await page.getByRole('button', { name: 'Carry on' }).click();
  await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(4);
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Your move');
});

test('the opponent offered first follows the Player’s linked rating', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/engine-game`);
  await expect(paired.getByRole('radio', { name: 'About 1200' })).toBeChecked();
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'chesscom', rating_username = 'someone'").run();
  app.app.db.prepare("INSERT OR REPLACE INTO rating_pools (id, pool, blitz) VALUES (1, 'chess_rapid', NULL)").run();
  await paired.reload();
  await expect(paired.getByRole('radio', { name: 'About 1500' })).toBeChecked();
  await expect(paired.getByText('About as strong as you.')).toBeVisible();
  // A beginner's rating gets one of the opponents below 800.
  app.app.db.prepare('UPDATE profile SET rating = 250').run();
  await paired.reload();
  await expect(paired.getByRole('radio', { name: 'About 200' })).toBeChecked();
  await expect(paired.getByRole('radio', { name: 'Under 100' })).toBeVisible();
  await expect(paired.getByText('About as strong as you.')).toBeVisible();
  // The longest note still leaves the whole form within the screen's width.
  for (const [width, height] of [[1280, 800], [390, 844], [320, 568]] as const) {
    await paired.setViewportSize({ width, height });
    await expect(paired.getByRole('radio', { name: 'Strong' })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => paired.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
});

test('a desktop slow to answer leaves the opponent this device last offered', async ({ paired, app }) => {
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'chesscom', rating_username = 'someone'").run();
  app.app.db.prepare("INSERT OR REPLACE INTO rating_pools (id, pool, blitz) VALUES (1, 'chess_rapid', NULL)").run();
  await paired.goto(`${app.url}/#/engine-game`);
  await expect(paired.getByText('About as strong as you.')).toBeVisible();
  // It never says who the opponents are.
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => {
      if ((JSON.parse(String(m)) as { type: string }).type !== 'opponent.info') server.send(m);
    });
  });
  await paired.goto(`${app.url}/#/`);
  await paired.reload();
  await expect(connection(paired)).toHaveText(/Desktop connected/);
  await paired.getByRole('link', { name: /^Play a game/ }).click();
  await expect(paired.getByRole('radio', { name: 'About 1500' })).toBeChecked();
  await expect(paired.getByText('About as strong as you.')).toBeVisible();
});

test('after a lost game the Player is offered an opponent nearer to their level, and a strength they pick stays', async ({ paired, app }) => {
  await lostGames(app, 1000, 1);
  await paired.goto(`${app.url}/#/engine-game`);
  const strength = (name: string) => paired.getByRole('radio', { name });
  const why = paired.getByText('800 should be a more even game for you than 1000.');
  // One lost game isn't enough to leave the strength they last played.
  await expect(strength('About 1000')).toBeChecked();
  await expect(why).toBeHidden();
  // Lost again, with Live Coaching on as it is by default.
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  await resign(paired);
  await paired.getByRole('button', { name: 'New game' }).click();
  await expect(strength('About 800')).toBeChecked();
  await expect(why).toBeVisible();
  for (const [width, height] of [[1280, 800], [390, 844], [320, 568]] as const) {
    await paired.setViewportSize({ width, height });
    await expect(strength('Strong')).toBeInViewport({ ratio: 1 });
    await expect(paired.getByRole('button', { name: 'Start the Engine Game' })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => paired.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }

  // A pick stays over a game that is never finished.
  await strength('About 1400').check();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  await gameMenu(paired, 'New game');
  await expect(strength('About 1400')).toBeChecked();
  // And over one that is, however it ends. The reason goes with the pick.
  await strength('About 1000').check();
  await expect(why).toBeHidden();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  await resign(paired);
  await paired.getByRole('button', { name: 'New game' }).click();
  await expect(strength('About 1000')).toBeChecked();
  await expect(why).toBeHidden();
  // The next visit starts from their level again.
  await paired.reload();
  await expect(strength('About 800')).toBeChecked();
  await expect(why).toBeVisible();
});

test('the Player practises an opening of their own: the opponent heads for it as their opponents did, and the plan comes once it is there', { tag: '@browsers' }, async ({ paired, app }) => {
  const client = await CoachClient.connect(app.url, app.token);
  for (let i = 1; i <= 6; i++) {
    const third = i > 4 ? '3. Nc3 dxe4 4. Nxe4' : '3. e5 Bf5 4. Nf3 e6 5. Be2 h6 6. O-O';
    await client.request('games.importPgn', { pgn: `[White "them${i}"]\n[Black "bijean"]\n[Result "1-0"]\n[UTCDate "2015.01.0${i}"]\n\n1. e4 c6 2. d4 d5 ${third} 1-0`, playerSide: 'black' });
  }
  client.close();
  await paired.goto(`${app.url}/#/engine-game`);
  const opening = paired.getByRole('combobox', { name: 'Opening' });
  await expect(paired.getByRole('radio', { name: 'White' })).toBeVisible();
  await expect(opening).toHaveCount(0);
  await paired.getByRole('radio', { name: 'Black' }).check();
  await opening.selectOption({ label: 'Caro-Kann Defense' });
  await expect(paired.getByText('6 of your games, most of them with 1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 h6.')).toBeVisible();
  await paired.getByRole('radio', { name: 'About 1200' }).check();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  const moves = paired.getByRole('list', { name: 'Moves' }).getByRole('button');
  const plan = paired.getByText('As Black, strong players often bring the g8 knight to e7', { exact: false });
  await expect(moves).toHaveCount(1);
  for (const [i, uci] of ['c7c6', 'd7d5', 'c8f5', 'e7e6', 'h7h6'].entries()) {
    await expect(plan).toHaveCount(0);
    await play(paired, uci, BOARD);
    await expect(moves).toHaveCount(3 + 2 * i);
    // The opening is kept with the game.
    if (i === 1) await paired.reload();
  }
  // A move is saved just after it shows.
  await expect.poll(async () => ((await storedOnDevice(paired, 'engineGame')) as { moves: string[] }).moves.filter((_, i) => i % 2 === 0)).toEqual(['e2e4', 'd2d4', 'e4e5', 'g1f3', 'f1e2', 'e1g1']);
  await expect(plan).toBeVisible();
});

test('offering a draw early is declined, and the Engine moves first when the Player is Black', async ({ paired, app }) => {
  await startGame(paired, app.url, 'Black');
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(1);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await gameMenu(paired, 'Offer a draw');
  await expect(paired.getByText('The Engine declines the draw.')).toBeVisible();
});

test('a small edge in the opening is no reason for the Engine to agree a draw', async ({ paired, app }) => {
  // After 1. e4 the Player as White is a little better: the Engine still plays on.
  await startGame(paired, app.url, 'White', 'About 1400');
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await gameMenu(paired, 'Offer a draw');
  await expect(paired.getByText('The Engine declines the draw.')).toBeVisible();
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
});

test('the Engine agrees a draw when it is clearly lost, and the game says Draw agreed', async ({ paired, app }) => {
  // 1. e4 e5 2. Qh5 Qg5 3. Qxg5: the Engine, as Black, is a queen down.
  await resumeGame(paired, app.url, 'white', ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5']);
  await gameMenu(paired, 'Offer a draw');
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Draw agreed.');
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeFocused();
  await expect
    .poll(async () => (await app.rows<{ kind: string; result: string }>('games')).filter((g) => g.kind === 'engine').map((g) => g.result))
    .toEqual(['1/2-1/2']);
});

test('a position that occurs a third time ends the game in a draw', async ({ paired, app }) => {
  // Both knights out and back twice; the Player, as Black, brings theirs home a second time.
  await resumeGame(paired, app.url, 'black', ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']);
  await play(paired, 'f6g8', BOARD);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Draw by threefold repetition.');
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(8);
  await expect
    .poll(async () => (await app.rows<{ kind: string; result: string }>('games')).filter((g) => g.kind === 'engine').map((g) => g.result))
    .toEqual(['1/2-1/2']);
});

test('a game over on the board but not yet saved as over (the app closed in between) ends when it is opened', async ({ paired, app }) => {
  const errors: string[] = [];
  // WebKit reports a download the page left behind, such as the Engine's, as an error of the page.
  paired.on('pageerror', (e) => /due to access control checks/.test(e.message) || errors.push(e.message));
  // 1. f3 e5 2. g4 Qh4#: the Player, as Black, mated with a move already graded; the result wasn't saved.
  await putGameOnDevice(paired, app.url, 'black', ['f2f3', 'e7e5', 'g2g4', 'd8h4'], [undefined, undefined, undefined, 'Best']);
  const status = paired.getByRole('status', { name: 'Game status' });
  await expect(status).toContainText('You won by checkmate.');
  await expect(status).toContainText('2 moves · no Mistakes');
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();
  await expect
    .poll(async () => (await app.rows<{ kind: string; result: string }>('games')).filter((g) => g.kind === 'engine').map((g) => g.result))
    .toEqual(['0-1']);

  // The same moves with the Player as White: the Engine mated them, and the board has no move for the Player.
  await putGameOnDevice(paired, app.url, 'white', ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  await expect(status).toContainText('The Engine won by checkmate.');
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('throwing a won game into a threefold repetition is a Blunder, and the drawn board reads level', async ({ paired, app }) => {
  // 1. e4 e5 2. Qh5 Qg5 3. Qxg5, then both knights out and back twice: White, the Player, is a
  // queen up, and 7. Ng1 brings the same position a third time.
  await resumeGame(paired, app.url, 'white', ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5', 'b8c6', 'g1f3', 'c6b8', 'f3g1', 'b8c6', 'g1f3', 'c6b8']);
  await play(paired, 'f3g1', BOARD);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Draw by threefold repetition.');
  await expect(paired.getByRole('button', { name: 'Move 7. Ng1, Blunder' })).toBeVisible();
  await expect(paired.getByRole('meter', { name: /^Winning Chances bar/ })).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 50%');
});

test('with Live Coaching the Player’s own move that repeats a won position a third time can be taken back', async ({ paired, app }) => {
  await resumeGame(paired, app.url, 'white', ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5', 'b8c6', 'g1f3', 'c6b8', 'f3g1', 'b8c6', 'g1f3', 'c6b8'], true);
  await play(paired, 'f3g1', BOARD);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Take the move back, or accept the draw?');
  await expect(paired.getByRole('main')).toContainText('Ng1 repeats the position a third time, which is a draw.');
});

test('a move that lets the Engine repeat a won position a third time stops the game, with the reason', async ({ paired, app }) => {
  // A queen up, White lets the position after 4… a6 come back once more with 8… Nc6.
  await resumeGame(paired, app.url, 'white', ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5', 'b8c6', 'g1f3', 'a7a6', 'f3g1', 'c6b8', 'g1f3', 'b8c6', 'f3g1', 'c6b8'], true);
  await play(paired, 'g1f3', BOARD);
  const status = paired.getByRole('status', { name: 'Game status' });
  await expect(status).toContainText('Nf3 is a Blunder. Play Black’s best answer on the board.');
  await play(paired, 'b8c6', BOARD);
  await expect(paired.getByRole('main')).toContainText('Nf3 lets Black repeat the position a third time with Nc6, which is a draw.');
  await paired.getByRole('button', { name: 'Take the move back' }).click();
  await expect(status).toContainText('Your move');
});

/** White is far ahead, and 10. Qe6 leaves Black without a legal move. */
const BEFORE_STALEMATE = ['e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'h2h4', 'a6h6', 'a5c7', 'f7f6', 'c7d7', 'e8f7', 'd7b7', 'd8d3', 'b7b8', 'd3h7', 'b8c8', 'f7g6'];

test('a stalemate in a won game stops it before the draw counts, and the move can be taken back', async ({ paired, app }) => {
  await resumeGame(paired, app.url, 'white', BEFORE_STALEMATE, true);
  await play(paired, 'c8e6', BOARD);
  const status = paired.getByRole('status', { name: 'Game status' });
  await expect(status).toContainText('Take the move back, or accept the draw?');
  await expect(paired.getByRole('main')).toContainText('Qe6 is stalemate: Black has no legal move, so the game is a draw. Before a move that isn’t check, make sure Black still has a move.');
  // Still there after a reload, and not over yet.
  await paired.reload();
  await expect(status).toContainText('Take the move back, or accept the draw?');
  await paired.getByRole('button', { name: 'Take the move back' }).click();
  await expect(status).toContainText('Your move');
  await play(paired, 'c8e6', BOARD);
  await paired.getByRole('button', { name: 'Accept the draw' }).click();
  await expect(status).toContainText('Draw by stalemate.');
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();
  // The Lesson on it stands under the result, and comes next among the Lessons.
  await expect(paired.getByRole('link', { name: 'Lesson: Stalemate and other draws' })).toHaveAttribute('href', '#/lesson/draws');
  await paired.goto(`${app.url}/#/lessons`);
  const next = paired.getByRole('region', { name: 'Your next Lesson' });
  await expect(next.getByRole('heading', { name: 'Stalemate and other draws' })).toBeVisible();
  await expect(next).toContainText('From one of your games: you were far ahead, and it ended in stalemate, a draw.');
});

test('a mate the Player took long to find leads to its Lesson, or straight to the board to try it again', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  const moves = 'Qc2 Kg8 Qd3 Kh8 Qe4 Kg8 Qf5 Kh8 Qc2 Kg8 Qd3 Kh8 Qe4 Kg8 Qf5 Kh8 Qb1 Kg8 Qc2 Kh8 Qd3 Kg8 Qe4 Kh8 Qb7 Kg8 Qg7#';
  const { game } = await desktop.request('games.importPgn', { pgn: `[SetUp "1"]\n[FEN "7k/8/7K/8/8/8/8/1Q6 w - - 0 1"]\n[Result "1-0"]\n\n${moves} 1-0`, playerSide: 'white' });
  await desktop.close();
  await paired.goto(`${app.url}/#/review/${game.id}`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await openSummary(paired);
  const summary = paired.getByRole('region', { name: 'Game summary' });
  await expect(summary).toContainText('You had a queen against a lone king, and mate took you 14 moves. It never needs more than 10.');
  await expect(summary.getByRole('link', { name: 'Lesson: Mate with king and queen' })).toBeVisible();
  await summary.getByRole('link', { name: 'Try it now' }).click();
  await expect(paired).toHaveURL(/#\/play-out\/queen-mate$/);
  await expect(paired.getByRole('main')).toContainText('You play White against the Engine at full strength.');
});

test('without Live Coaching a stalemate ends the game at once', async ({ paired, app }) => {
  await resumeGame(paired, app.url, 'white', BEFORE_STALEMATE);
  await play(paired, 'c8e6', BOARD);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Draw by stalemate.');
});

test('the move that ends the game gets its Move Grade too', async ({ page, app }) => {
  // 1. f3 e5 2. g4: the Player, as Black, mates with Qh4.
  // While that move is still graded, nobody is thinking. Neither Engine is there from the start: the position before the mate is searched as soon as it shows.
  await page.context().route('**/engine/*.wasm', () => undefined);
  const engine = engineGate(app);
  engine.hold();
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(page.getByText(/Desktop connected/).first()).toBeVisible();
  await resumeGame(page, app.url, 'black', ['f2f3', 'e7e5', 'g2g4']);
  await play(page, 'd8h4', BOARD);
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Checkmate. Black wins.');
  engine.release();
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText('You won by checkmate.');
  await expect(page.getByRole('button', { name: 'Move 2… Qh4#, Best' })).toBeVisible();
  await expect(page.getByRole('group', { name: BOARD }).getByRole('img', { name: 'Best on h4' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText('2 moves · no Mistakes');
});

test('the end-of-game card sums the game up in one line: the Move Grades that need a look, the worst first', async ({ paired, app }) => {
  // Four of the Player's moves graded as given, one never graded (a reload came first), then resign.
  const moves = ['g2g4', 'e7e5', 'f2f4', 'd7d5', 'a2a3', 'b8c6', 'h2h3', 'g8f6', 'b2b3', 'c8e6'];
  await putGameOnDevice(paired, app.url, 'white', moves, ['Mistake', undefined, 'Blunder', undefined, undefined, undefined, 'Blunder', undefined, 'Inaccuracy']);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await resign(paired);
  // Only the Move Grades the game has are counted; nothing is judged anew.
  await expect(paired.getByRole('status', { name: 'Game status' })).toHaveText('The Engine won by resignation. 5 moves · 2 Blunders, 1 Mistake, 1 Inaccuracy');
});

test('a finished game ends on one card: the result, how the Player’s moves were graded, Review this game and New game', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await moveAndWaitForReply(paired, 'e4d5', 4);
  // The card counts what the move list shows for the Player's moves.
  const names = await paired.getByRole('list', { name: 'Moves' }).getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
  const graded = names.filter((n) => /^Move \d+\. /.test(n)).map((n) => /, (\w+)$/.exec(n)?.[1]);
  expect(graded).toHaveLength(2);
  const count = (g: string) => graded.filter((x) => x === g).length;
  await resign(paired);
  const status = paired.getByRole('status', { name: 'Game status' });
  // The result, then one line: the moves played and the Move Grades that need a look, as the move list shows them.
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const needLook = (
    [
      ['Blunder', 'Blunders'],
      ['Mistake', 'Mistakes'],
      ['Inaccuracy', 'Inaccuracies'],
    ] as const
  )
    .filter(([one]) => count(one))
    .map(([one, many]) => plural(count(one), one, many));
  await expect(status).toHaveText(`The Engine won by resignation. 2 moves · ${needLook.length ? needLook.join(', ') : 'no Mistakes'}`);
  // One New game, on the card under Review this game; the thumb bar keeps the step buttons.
  const card = status.locator('xpath=..');
  await expect(paired.getByRole('button', { name: 'New game' })).toHaveCount(1);
  await expect(card.getByRole('button', { name: 'New game' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Review this game' })).toBeVisible();
  const top = async (l: ReturnType<typeof card.getByRole>) => (await l.boundingBox())?.y ?? NaN;
  const order = [await top(status.getByText('The Engine won by resignation.')), await top(status.getByText(/^2 moves · /)), await top(card.getByRole('link', { name: 'Review this game' }))];
  expect(order).toEqual([...order].sort((a, b) => a - b));
  // The card's actions sit outside the status region: a screen reader reads the result and the
  // summary once, and not the whole card again when the Review link arrives.
  await expect(status.getByRole('link')).toHaveCount(0);
  await expect(status.getByRole('button')).toHaveCount(0);
  await card.getByRole('link', { name: 'Review this game' }).click();
  // It was asked for once: no second button starts it.
  await expect(paired.getByRole('region', { name: 'Game summary' })).toBeVisible();
});

test('from the end of a game to trying its worst moment is one press, for what the Player wasn’t told', async ({ paired, app }) => {
  // 2. g4 allows mate, and Live Coaching was off.
  const game = [['f2f3', 'e7e5', 'g2g4', 'd8h4'], ['Inaccuracy', undefined, 'Blunder']] as const;
  await putGameOnDevice(paired, app.url, 'white', [...game[0]], [...game[1]]);
  const worst = paired.getByRole('link', { name: 'Try your worst moment' });
  await expect(worst).not.toHaveClass(/secondary/);
  await expect(paired.getByRole('link', { name: 'Review this game' })).toHaveClass(/secondary/);
  await worst.click();
  await expect(paired.getByRole('group', { name: 'Second chance board' })).toHaveAttribute('data-fen', fenAfter(['f2f3', 'e7e5']));
  // From the main menu the next game can start at once; Back still finds the one that ended.
  await paired.goto(`${app.url}/#/`);
  await paired.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: /Play a game/ }).click();
  await expect(paired.getByRole('button', { name: 'Start the Engine Game' })).toBeVisible();

  // Told the better move during the game, there is nothing left to find: the Review leads.
  await putGameOnDevice(paired, app.url, 'white', [...game[0]], [...game[1]], [{ position: fenAfter(['f2f3', 'e7e5']), uci: 'g2g4', at: new Date().toISOString(), told: true }]);
  await expect(paired.getByRole('link', { name: 'Review this game' })).not.toHaveClass(/secondary/);
  await expect(worst).toHaveCount(0);
});

test('a Mistake that left the game as won as before is nothing to try after it: the Review leads', async ({ paired, app }) => {
  const won =
    'd2d4 d7d5 g1f3 c8f5 e2e3 e7e6 f1d3 f5d3 d1d3 g8f6 d3b5 b8c6 b5b7 c6a5 b7b5 a5c6 b5c6 f6d7 f3e5 f8b4 c2c3 b4a5 e5d7 d8d7 c6a8 e8e7 a8h8 e6e5 h8g7 e5d4 e3d4 d7e6 g7e5 e6e5 d4e5 a5c3 b1c3 f7f5 e1g1 e7e6 c1g5 e6e5 f1e1 e5d4 a1d1 d4c5 e1e5 c5c4 e5f5 h7h5';
  await putGameOnDevice(paired, app.url, 'white', won.split(' '));
  // Two rooks, a bishop and a knight up, White misses a mate in 2.
  await play(paired, 'f5f7', BOARD);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await gameMenu(paired, 'Resign');
  await paired.getByRole('button', { name: 'Yes, resign' }).click();
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('1 Mistake');
  await expect(paired.getByRole('link', { name: 'Review this game' })).not.toHaveClass(/secondary/);
  await expect(paired.getByRole('link', { name: 'Try your worst moment' })).toHaveCount(0);
});

/** Ways a game ends, each with the Move Grades that make its summary line long. */
const ENDINGS = [
  {
    // Eleven moves in, so the move list under the card has rows to scroll to; the Player resigns.
    moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6', 'e1g1', 'e8g8', 'f1e1', 'a7a6', 'c4b3', 'c5a7', 'h2h3', 'h7h6', 'b1d2', 'f8e8', 'd2f1', 'c8e6'],
    playerGrades: ['Blunder', 'Best', 'Mistake', 'Best', 'Good', 'Inaccuracy', 'Blunder', 'Good', 'Mistake', 'Inaccuracy', 'Best'],
    resign: true,
    headline: 'The Engine won by resignation.',
    summary: '11 moves · 2 Blunders, 2 Mistakes, 2 Inaccuracies',
  },
  {
    // 1. f3 e5 2. g4 Qh4#: over on the board when it is opened.
    moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
    playerGrades: ['Inaccuracy', 'Blunder'],
    resign: false,
    headline: 'The Engine won by checkmate.',
    summary: '2 moves · 1 Blunder, 1 Inaccuracy',
  },
  {
    // Both knights out and back twice: the starting position a third time.
    moves: ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'],
    playerGrades: ['Blunder', 'Mistake', 'Mistake', 'Inaccuracy'],
    resign: false,
    headline: 'Draw by threefold repetition.',
    summary: '4 moves · 1 Blunder, 2 Mistakes, 1 Inaccuracy',
  },
] as const;

/** How the end-of-game card's text is set: the app's fonts, a wider one, and the wider one with the result and the summary forced onto two lines each. */
const CARD_TEXT = {
  'the app’s font': '',
  'a wide font': '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }',
  'a wide font, the result and the summary on two lines each':
    '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; } .game-status .live > p::after { content: "\\A ·"; white-space: pre; }',
} as const;

// Safari's visible area on current iPhones: an iPhone 13 (390×664), 16 Pro (402×714), 16 Pro Max
// (440×790) and a taller 390×844. The longest results and summaries, in the app's fonts and in a
// wider one (DejaVu Sans, as on a Linux runner, where the card once came out 20 px too tall), and
// with room to spare when a font wraps the result and the summary onto two lines each.
for (const [width, height] of [[390, 664], [402, 714], [440, 790], [390, 844]] as const) {
  for (const [text, css] of Object.entries(CARD_TEXT)) {
    test(`on a phone at ${width}×${height} in ${text}, the end-of-game card sits under the board, all of it in the first screen`, async ({ paired, app }) => {
      await paired.setViewportSize({ width, height });
      if (css)
        await paired.addInitScript((rules) => {
          document.addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.textContent = rules;
            document.head.append(style);
          });
        }, css);
      for (const ending of ENDINGS) {
        const grades = ending.moves.map((_, i) => (i % 2 ? undefined : ending.playerGrades[i / 2]));
        await putGameOnDevice(paired, app.url, 'white', [...ending.moves], grades);
        const status = paired.getByRole('status', { name: 'Game status' });
        if (ending.resign) {
          await expect(status).toContainText('Your move');
          await resign(paired);
        }
        await expect(status).toContainText(ending.headline);
        await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();
        const card = status.locator('xpath=..');
        for (const part of [
          status.getByText(ending.headline),
          status.getByText(ending.summary),
          card.getByRole('link', { name: 'Review this game' }),
          card.getByRole('button', { name: 'New game' }),
          paired.getByRole('link', { name: 'Try your worst moment' }),
        ]) {
          await expect(part, `${ending.headline} ${part}`).toBeInViewport({ ratio: 1 });
        }
        expect(await paired.evaluate(() => window.scrollY)).toBe(0);
        const board = await paired.getByRole('group', { name: BOARD }).boundingBox();
        const shown = await status.boundingBox();
        expect(shown && board && shown.y > board.y + board.height).toBe(true);
      }
    });
  }
}

// A finished game reopened shows its whole card too (the Verdict's note on #72): after a reload, and
// coming back to it with Back. The move list once scrolled the panel to the
// last move as the screen opened, which hid the result under the panel's top edge.
for (const [width, height] of [[390, 664], [402, 714], [440, 790], [390, 844]] as const) {
  test(`on a phone at ${width}×${height}, a finished game reopened shows its whole end-of-game card`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    const [ending] = ENDINGS;
    await putGameOnDevice(paired, app.url, 'white', [...ending.moves], ending.moves.map((_, i) => (i % 2 ? undefined : ending.playerGrades[i / 2])));
    const status = paired.getByRole('status', { name: 'Game status' });
    await expect(status).toContainText('Your move');
    await resign(paired);
    const card = status.locator('xpath=..');
    const wholeCard = async (how: string) => {
      await expect(status).toContainText(ending.headline);
      await expect(card.getByRole('link', { name: 'Review this game' })).toBeVisible();
      for (const part of [status.getByText(ending.headline), status.getByText(ending.summary), card.getByRole('link', { name: 'Review this game' }), card.getByRole('button', { name: 'New game' })]) {
        await expect(part, how).toBeInViewport({ ratio: 1 });
      }
    };
    await wholeCard('when the game ends');
    await paired.reload();
    await wholeCard('after a reload');
    await paired.evaluate(() => (location.hash = '#/'));
    await expect(paired.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    await paired.goBack();
    await wholeCard('after Back');
  });
}

// The end-of-game card while the game waits on this device, the desktop away (independent review, R4):
// the note takes Review this game's place, and the card fits as it does online, its lines wrapped too.
for (const [width, height] of [[390, 664], [402, 714], [440, 790], [390, 844]] as const) {
  test(`on a phone at ${width}×${height} with the desktop away, the end-of-game card and its note fit the first screen`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.addInitScript((rules) => {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = rules;
        document.head.append(style);
      });
    }, CARD_TEXT['a wide font, the result and the summary on two lines each']);
    const [ending] = ENDINGS;
    await putGameOnDevice(paired, app.url, 'white', [...ending.moves], ending.moves.map((_, i) => (i % 2 ? undefined : ending.playerGrades[i / 2])));
    const status = paired.getByRole('status', { name: 'Game status' });
    await expect(status).toContainText('Your move');
    // The offline app shell in control of the page, as on a phone that has used the app before.
    await paired.evaluate(() => navigator.serviceWorker.ready);
    await paired.reload();
    await expect.poll(() => paired.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(status).toContainText('Your move');
    await app.stop({ keepData: true });
    await expect(connection(paired)).toHaveText(/Desktop offline/);
    await resign(paired);
    const card = status.locator('xpath=..');
    await expect(card.getByText(/^Saved on this device\./)).toBeVisible();
    for (const part of [status.getByText(ending.headline), status.getByText(ending.summary), card.getByText(/^Saved on this device\./), card.getByRole('button', { name: 'New game' })]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }
    expect(await paired.evaluate(() => window.scrollY)).toBe(0);
  });
}

test('a finished game still offers its Review after a reload, and its New game starts a fresh one', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await resign(paired);
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();
  const href = await paired.getByRole('link', { name: 'Review this game' }).getAttribute('href');
  await paired.reload();
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
  await expect(paired.getByRole('link', { name: 'Review this game' })).toHaveAttribute('href', href ?? '');

  // The card's New game starts a fresh game.
  await paired.getByRole('button', { name: 'New game' }).click();
  await expect(paired.getByRole('form', { name: 'New Engine Game' })).toBeVisible();
  // The button is gone with the game: focus carries on from the form's first control.
  await expect(paired.getByRole('radio', { name: 'White' })).toBeFocused();
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', INITIAL_FEN);
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(0);
  await expect(paired.getByRole('link', { name: 'Review this game' })).toHaveCount(0);
  await expect(paired.getByText(/^\d+ moves? · /)).toHaveCount(0);
});

test('a finished game deleted from the game list no longer offers a stale Review', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await resign(paired);
  await expect(paired.getByRole('link', { name: 'Review this game' })).toBeVisible();

  await paired.goto(`${app.url}/#/games`);
  const row = paired.getByRole('table', { name: 'Game list' }).getByRole('row').filter({ hasText: 'Engine (about 1200)' });
  await row.getByRole('button', { name: /^More: / }).click();
  await row.getByRole('button', { name: 'Delete game' }).click();
  await paired.getByRole('alertdialog').getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(row).toHaveCount(0);

  // The device forgets the finished game as well as its Review link.
  await paired.goto(`${app.url}/#/engine-game`);
  await expect(paired.getByRole('form', { name: 'New Engine Game' })).toBeVisible();
  await expect(paired.getByRole('link', { name: 'Review this game' })).toHaveCount(0);
  expect((await app.rows<{ source: string }>('games')).filter((g) => g.source === 'engine')).toEqual([]);
});

test('once the game ends, a declined draw is no longer reported', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await gameMenu(paired, 'Offer a draw');
  await expect(paired.getByText('The Engine declines the draw.')).toBeVisible();
  await resign(paired);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
  await expect(paired.getByText('The Engine declines the draw.')).toHaveCount(0);
});

test('a finished game’s board drops a piece picked up during the game, and a move there is a variation', async ({ paired, app }) => {
  await startGame(paired, app.url);
  // A piece picked up before the game ends does not stay picked up afterwards.
  await square(paired, 'e2', BOARD).click();
  await expect(square(paired, 'e2', BOARD)).toHaveAttribute('aria-pressed', 'true');
  await resign(paired);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
  await expect(square(paired, 'e2', BOARD)).toHaveAttribute('aria-pressed', 'false');
  await square(paired, 'e4', BOARD).click();
  await square(paired, 'g1', BOARD).click();
  await square(paired, 'f3', BOARD).click();
  await expect(paired.getByText(/isn’t legal|not your move/)).toHaveCount(0);
  // The finished game is explored on a variation of its own (explore.spec.ts); the game stays as it was.
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', playUci(INITIAL_FEN, 'g1f3')?.fenAfter ?? '');
  await paired.getByRole('button', { name: 'Back to the game' }).click();
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', INITIAL_FEN);
});

test('an Engine Game steps through its moves during play and once it is over, with the buttons or the arrow keys', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);
  const live = await fenOf(paired, BOARD);
  const board = paired.getByRole('group', { name: BOARD });
  const afterE4Now = playUci(INITIAL_FEN, 'e2e4')?.fenAfter as string;
  // During play the steps show earlier positions; the game stays where it is.
  await paired.keyboard.press('ArrowLeft');
  await expect(board).toHaveAttribute('data-fen', afterE4Now);
  // The bar names the position by the move that reached it, as the move list does.
  await expect(awayBar(paired)).toContainText('Looking at 1. e4');
  await paired.getByRole('button', { name: 'First position' }).click();
  await expect(board).toHaveAttribute('data-fen', INITIAL_FEN);
  await expect(awayBar(paired)).toContainText('Looking at the start');
  // The game's own next move, played on an earlier position, steps to it: no line of the Player's own.
  await play(paired, 'e2e4', BOARD);
  await expect(board).toHaveAttribute('data-fen', afterE4Now);
  await expect(awayBar(paired)).toContainText('Looking at 1. e4');
  await paired.keyboard.press('End');
  await expect(board).toHaveAttribute('data-fen', live);
  await expect(awayBar(paired)).toHaveCount(0);
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
  expect(((await storedOnDevice(paired, 'engineGame')) as { moves: string[] }).moves).toHaveLength(2);
  // Stepping back and on again leaves the game to carry on from its latest position.
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await paired.getByRole('button', { name: 'Next move' }).click();
  await expect(awayBar(paired)).toHaveCount(0);
  await moveAndWaitForReply(paired, 'e4d5', 4);
  const finalFen = await fenOf(paired, BOARD);

  await resign(paired);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
  const afterE4 = afterE4Now;
  await paired.keyboard.press('Home');
  await paired.keyboard.press('ArrowRight');
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', afterE4);
  // The Move Grade symbol follows the steps too: 1.e4 is the Engine's best in verify mode.
  await expect(paired.getByRole('group', { name: BOARD }).getByRole('img', { name: 'Best on e4' })).toBeVisible();
  await paired.keyboard.press('Home');
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', INITIAL_FEN);
  await expect(paired.getByRole('group', { name: BOARD }).getByRole('img', { name: GRADE_SYMBOL })).toHaveCount(0);
  await paired.getByRole('button', { name: 'Last position' }).click();
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', finalFen);
  await paired.getByRole('button', { name: /^Move 1\. e4/ }).click();
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', afterE4);
});

test('the arrow keys leave the board alone while the Game options menu is open', async ({ paired, app }) => {
  // Found by the break-it pass: ← with the menu open stepped the board back behind it.
  await resumeGame(paired, app.url, 'white', ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  const live = await fenOf(paired, BOARD);
  await paired.getByRole('button', { name: 'Game options' }).click();
  await expect(paired.getByRole('menu', { name: 'Game options' })).toBeVisible();
  for (const key of ['ArrowLeft', 'Home', 'ArrowUp']) await paired.keyboard.press(key);
  await expect(paired.getByRole('menu', { name: 'Game options' })).toBeVisible();
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', live);
  await expect(paired.getByRole('group', { name: 'Away from the game' })).toHaveCount(0);
  // Closed, the keys step again.
  await paired.keyboard.press('Escape');
  await paired.keyboard.press('ArrowLeft');
  await expect(paired.getByRole('group', { name: 'Away from the game' })).toContainText('Looking at 2. Nf3');
});

/** The bar at the top of the panel while the board is away from the game's latest position. */
function awayBar(page: Page) {
  return page.getByRole('group', { name: 'Away from the game' });
}

/**
 * Holds the browser's Engine: while held, the commands to its Worker wait, and `release` sends them
 * in order. A journey can then look back or try a line while the Engine is still to reply. The Engine
 * has started by then: held any earlier, it would never get to say so and count as failed.
 */
async function holdBrowserEngine(page: Page): Promise<{ release: () => Promise<void> }> {
  await engineIdle(page);
  await page.evaluate(() => {
    const w = window as unknown as { engineHeld: [Worker, unknown[]][] | null };
    w.engineHeld = [];
    const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      if (w.engineHeld) w.engineHeld.push([this, args]);
      else post.apply(this, args);
    } as Worker['postMessage'];
    (window as unknown as { releaseEngine: () => void }).releaseEngine = () => {
      const held = w.engineHeld ?? [];
      w.engineHeld = null;
      for (const [worker, args] of held) post.apply(worker, args);
    };
  });
  return { release: () => page.evaluate(() => (window as unknown as { releaseEngine: () => void }).releaseEngine()) };
}

/** The position after the given moves from the start. */
function fenAfter(moves: string[]): string {
  return moves.reduce((fen, uci) => playUci(fen, uci)?.fenAfter ?? fen, INITIAL_FEN);
}

/** Records each position the browser Engine is asked to search, from the commands sent to its Worker. */
async function recordSearches(page: Page): Promise<void> {
  await page.evaluate(() => {
    const searched: string[] = [];
    (window as unknown as { searched: string[] }).searched = searched;
    const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const [command] = args;
      if (typeof command === 'string' && command.startsWith('position fen ')) searched.push(command.slice('position fen '.length));
      post.apply(this, args);
    } as Worker['postMessage'];
  });
}

/** The positions searched since recording began, in order. */
async function searches(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window as unknown as { searched: string[] }).searched]);
}

const ITALIAN = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];

test('if the Engine moves while the Player looks back, the board stays put and the bar says what it played', async ({ paired, app }) => {
  await resumeGame(paired, app.url, 'white', ITALIAN);
  const engine = await holdBrowserEngine(paired);
  await play(paired, 'f1c4', BOARD);
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine is thinking');
  // Back to the position after 1… e5, while the Engine is still to reply to 3. Bc4.
  for (let i = 0; i < 3; i++) await paired.keyboard.press('ArrowLeft');
  const looked = fenAfter(ITALIAN.slice(0, 2));
  const board = paired.getByRole('group', { name: BOARD });
  await expect(board).toHaveAttribute('data-fen', looked);
  await expect(awayBar(paired)).toHaveText(/^Looking at 1… e5\s*Back to the game$/);
  await engine.release();
  await expect(paired.getByRole('button', { name: /^Move 3… / })).toBeVisible();
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  // The board stays where the Player is looking; the bar says what the Engine played.
  await expect(board).toHaveAttribute('data-fen', looked);
  const reply = ((await storedOnDevice(paired, 'engineGame')) as { moves: string[] }).moves;
  expect(reply.slice(0, 5)).toEqual([...ITALIAN, 'f1c4']);
  const san = playUci(fenAfter(reply.slice(0, 5)), reply[5] as string)?.san;
  await expect(awayBar(paired)).toContainText(`Looking at 1… e5 · The Engine has played 3… ${san}`);
  // Away from the position to play from: no Hint and no arrows.
  await expect(paired.getByRole('button', { name: 'Hint' })).toHaveCount(0);
  await expect(board.getByRole('img', { name: /^(Threat: |Reply: |Arrow |Engine’s best)/ })).toHaveCount(0);
  await expect(paired.getByText('Press Hint for a nudge')).toHaveCount(0);
  // On a phone the bar keeps to one row: which move it is, and the way back.
  await paired.setViewportSize({ width: 390, height: 664 });
  await expect(awayBar(paired).getByText('Looking at 1… e5')).toBeInViewport({ ratio: 0.99 });
  await expect(awayBar(paired).getByRole('button', { name: 'Back to the game' })).toBeInViewport({ ratio: 1 });
  await expect(awayBar(paired).getByText(/The Engine has played/)).toBeHidden();
  await paired.setViewportSize({ width: 1200, height: 900 });

  await awayBar(paired).getByRole('button', { name: 'Back to the game' }).click();
  await expect(board).toHaveAttribute('data-fen', fenAfter(reply));
  await expect(awayBar(paired)).toHaveCount(0);
  await expect(paired.getByRole('button', { name: 'Hint' })).toBeVisible();
});

test('a move on an earlier position during play starts the Player’s own line: the game is unchanged and the line shows no Move Grades or Winning Chances', async ({ paired, app }) => {
  await resumeGame(paired, app.url, 'white', ITALIAN);
  await recordSearches(paired);
  const engine = await holdBrowserEngine(paired);
  await play(paired, 'f1c4', BOARD);
  for (let i = 0; i < 3; i++) await paired.keyboard.press('ArrowLeft');
  // 2. d4 exd4 instead of the game's 2. Nf3 Nc6, while the Engine is still to reply to 3. Bc4.
  await play(paired, 'd2d4', BOARD);
  await play(paired, 'e5d4', BOARD);
  const board = paired.getByRole('group', { name: BOARD });
  await expect(board).toHaveAttribute('data-fen', fenAfter(['e2e4', 'e7e5', 'd2d4', 'e5d4']));
  await expect(awayBar(paired)).toContainText('Your own line after 1… e5');
  await engine.release();
  // The game's Engine still replies, and the board stays on the Player's line.
  await expect(paired.getByRole('button', { name: /^Move 3… / })).toBeVisible();
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await expect(board).toHaveAttribute('data-fen', fenAfter(['e2e4', 'e7e5', 'd2d4', 'e5d4']));
  // No Move Grades and no Winning Chances on the line until the Player asks for them.
  const variation = paired.getByRole('list', { name: /^Variation from / });
  await expect(variation.getByRole('button')).toHaveCount(2);
  await expect(variation.getByRole('button', { name: 'Variation move 2. d4', exact: true })).toBeVisible();
  await expect(variation.getByRole('button', { name: 'Variation move 2… exd4', exact: true })).toBeVisible();
  await expect(board.getByRole('img', { name: GRADE_SYMBOL })).toHaveCount(0);
  await expect(paired.getByLabel(/^Winning Chances bar/)).toHaveCount(0);
  // The browser's Engine searched none of the line's positions, and the Coach was never called.
  const lineFens = [fenAfter(['e2e4', 'e7e5', 'd2d4']), fenAfter(['e2e4', 'e7e5', 'd2d4', 'e5d4'])];
  expect((await searches(paired)).filter((f) => lineFens.includes(f))).toEqual([]);
  expect(await app.rows('coach_calls')).toHaveLength(0);
  // The game and its saved record are unchanged: the Player's moves are not in it.
  const saved = (await storedOnDevice(paired, 'engineGame')) as { moves: string[]; grades: (string | null)[] };
  expect(saved.moves).toHaveLength(6);
  expect(saved.moves.slice(0, 5)).toEqual([...ITALIAN, 'f1c4']);
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button', { name: /^Move / })).toHaveCount(6);

  await awayBar(paired).getByRole('button', { name: 'Back to the game' }).click();
  await expect(board).toHaveAttribute('data-fen', fenAfter(saved.moves));
  await expect(variation).toHaveCount(0);
  // The game carries on from its latest position.
  await moveAndWaitForReply(paired, 'e1g1', 8);
});

test('Analyze on the Player’s own line shows its Move Grades, and the Engine’s best move as an arrow, with no Coach call', async ({ paired, app }) => {
  await resumeGame(paired, app.url, 'white', ITALIAN);
  await paired.keyboard.press('ArrowLeft');
  await paired.keyboard.press('ArrowLeft');
  // 2. d4 exd4 instead of the game's 2. Nf3 Nc6.
  await play(paired, 'd2d4', BOARD);
  await play(paired, 'e5d4', BOARD);
  const board = paired.getByRole('group', { name: BOARD });
  const variation = paired.getByRole('list', { name: /^Variation from / });
  await awayBar(paired).getByRole('button', { name: 'Analyze' }).click();
  // The browser Engine's Move Grades on the line, the symbol of the move shown on its square.
  await expect(variation.getByRole('button', { name: /^Variation move 2\. d4, (Best|Good|Inaccuracy|Mistake|Blunder)$/ })).toBeVisible();
  await expect(variation.getByRole('button', { name: /^Variation move 2… exd4, (Best|Good|Inaccuracy|Mistake|Blunder)$/ })).toBeVisible();
  // The Engine's best move here in green, with the board's legend, and the Winning Chances back.
  await expect(board.getByRole('img', { name: /^Engine’s best: / })).toHaveCount(1);
  await expect(paired.getByRole('meter', { name: /^Winning Chances bar/ })).toHaveAccessibleName(/^Winning Chances bar: White’s winning chances: \d+%$/);
  // The button goes, the keyboard goes on to the board, and the next move is graded by itself.
  await expect(awayBar(paired).getByRole('button', { name: 'Analyze' })).toHaveCount(0);
  await expect(board).toBeFocused();
  await play(paired, 'd1d4', BOARD);
  await expect(variation.getByRole('button', { name: /^Variation move 3\. Qxd4, (Best|Good|Inaccuracy|Mistake|Blunder)$/ })).toBeVisible();
  expect(await app.rows('coach_calls')).toHaveLength(0);
  await awayBar(paired).getByRole('button', { name: 'Back to the game' }).click();
  await expect(board.getByRole('img', { name: /^Engine’s best: / })).toHaveCount(0);
});

test('Back to the game leaves the focus on the board, where the next move is played', async ({ paired, app }) => {
  // Found by the independent review (R3): the button went with the bar and the focus dropped to the page.
  await resumeGame(paired, app.url, 'white', ITALIAN);
  await paired.keyboard.press('ArrowLeft');
  await awayBar(paired).getByRole('button', { name: 'Back to the game' }).focus();
  await paired.keyboard.press('Enter');
  await expect(awayBar(paired)).toHaveCount(0);
  await expect(paired.getByRole('group', { name: BOARD })).toBeFocused();
});

test('when the Engine’s reply ends the game while the Player looks back, the board shows how it ended', async ({ paired, app }) => {
  // The one time the board doesn't stay where the Player is looking (independent review, R9): the
  // game is over, and the end-of-game card is about the final position.
  await resumeGame(paired, app.url, 'white', ['f2f3', 'e7e5']);
  const engine = await holdBrowserEngine(paired);
  await play(paired, 'g2g4', BOARD);
  await paired.keyboard.press('Home');
  const board = paired.getByRole('group', { name: BOARD });
  await expect(board).toHaveAttribute('data-fen', INITIAL_FEN);
  await engine.release();
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by checkmate.');
  await expect(board).toHaveAttribute('data-fen', fenAfter(['f2f3', 'e7e5', 'g2g4', 'd8h4']));
  await expect(awayBar(paired)).toHaveCount(0);
});

test.describe('Live Coaching', () => {
  /** 2. Ba6 gives the bishop away, and `Show answer` answers the question every Blunder brings first. */
  async function blunder(page: Page): Promise<void> {
    await play(page, 'f1a6', BOARD);
    await expect(page.getByRole('status', { name: 'Game status' })).toContainText('What does Black play now?');
    await page.getByRole('button', { name: 'Show answer' }).click();
    await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Take the move back, or carry on?');
  }

  /** Their last 20 answers in Second chances were good, so a game no longer asks for one. */
  function alwaysFindsIt(app: AppFixture): void {
    const add = app.app.db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, reply, reply_good) VALUES ('made up', '2026-01-02T10:00:00.000Z', 'e2e4', 'Best', 1, 0, 'e7e5', 1)");
    for (let i = 0; i < 20; i++) add.run();
  }

  test('after a Blunder the Player plays the opponent’s best answer before they are told why it fails', async ({ paired, app }) => {
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    const status = paired.getByRole('status', { name: 'Game status' });
    const said = paired.getByLabel('Coach conversation');
    const board = paired.getByRole('group', { name: BOARD });
    const threat = board.getByRole('img', { name: 'Reply: Black answers Nxa6 (b8 to a6)' });
    await play(paired, 'f1a6', BOARD);
    // Neither the words nor the board give the answer away, a reload included, and going on stays one press away.
    for (const reloaded of [false, true]) {
      if (reloaded) await paired.reload();
      await expect(status).toContainText('What does Black play now?');
      await expect(status).toContainText('Ba6 is a Blunder. Play Black’s best answer on the board.');
      for (const name of ['Show answer', 'Carry on', 'Take the move back']) await expect(paired.getByRole('button', { name })).toBeEnabled();
      await expect(threat).toHaveCount(0);
      await expect(paired.getByText(/loses? a bishop|Nxa6|exd5/)).toHaveCount(0);
      // Nor does the panel send them to a Hint button that isn't there now.
      await expect(paired.getByText('Press Hint for a nudge')).toHaveCount(0);
    }
    const asked = await board.getAttribute('data-fen');
    await play(paired, 'b8a6', BOARD);
    // They saw it themselves, so only what it costs is said, and the game waits where it was.
    await expect(said).toContainText('You found Black’s best answer. You lose a bishop');
    await expect(said).not.toContainText('puts the bishop where');
    await expect(status).toContainText('Take the move back, or carry on?');
    await expect(threat).toHaveCount(1);
    await expect(board).toHaveAttribute('data-fen', asked!);
    await expect(paired.getByText(/exd5/)).toHaveCount(0);
    await paired.reload();
    await expect(said).toContainText('You found Black’s best answer.');
    await paired.getByRole('button', { name: 'Take the move back' }).click();

    // The same move again isn't asked about twice.
    await play(paired, 'f1a6', BOARD);
    await expect(said).toContainText('Ba6 puts the bishop where Black’s knight can take it. You lose a bishop');
    await expect(status).toContainText('Take the move back, or carry on?');
    await paired.getByRole('button', { name: 'Carry on' }).click();
    await expect(status).toContainText('Your move');
    await resign(paired);
    // How long it took isn't known after a reload.
    await expect.poll(() => app.rows('game_looks')).toEqual([expect.objectContaining({ uci: 'f1a6', reply: 'b8a6', reply_good: 1, reply_ms: null, taken_back: 1 })]);
  });

  test('somebody who works on what can be taken is asked just that, where a piece was left', async ({ paired, app }) => {
    const c = await CoachClient.connect(app.url, app.token);
    await c.request('play.keepWork', { topic: 'taken' });
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    const status = paired.getByRole('status', { name: 'Game status' });
    await play(paired, 'f1a6', BOARD);
    await expect(status).toContainText('What can Black take now? Ba6 is a Blunder. Play Black’s best answer on the board.');
    // Dropped meanwhile, the question on the screen stays the one that was asked, a reload included.
    await c.request('play.keepWork', { topic: null });
    await c.close();
    await paired.reload();
    await expect(status).toContainText('What can Black take now?');
    await play(paired, 'b8a6', BOARD);
    await expect(paired.getByLabel('Coach conversation')).toContainText('You found Black’s best answer. You lose a bishop');
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    // And from the next move on it is the old one.
    await play(paired, 'd1g4', BOARD);
    await expect(status).toContainText('What does Black play now?');
  });

  test('on a phone, the moves stay whole after a move was taken back and the game goes on', async ({ paired, app }) => {
    await paired.setViewportSize({ width: 390, height: 664 });
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await moveAndWaitForReply(paired, 'd2d3', 4);
    // What was said about the Blunder folds away, and takes no room from the moves.
    await expect(paired.getByText(/^Earlier \(\d+\)$/)).toBeVisible();
    await expect(paired.getByRole('button', { name: /^Move 2\. d3/ })).toBeInViewport({ ratio: 0.99 });
  });

  test('a wrong answer to a Blunder is corrected, and Carry on and Take the move back need no answer', async ({ paired, app }) => {
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    const status = paired.getByRole('status', { name: 'Game status' });
    const said = paired.getByLabel('Coach conversation');
    await play(paired, 'd1g4', BOARD);
    await expect(status).toContainText('What does Black play now?');
    await play(paired, 'h7h6', BOARD);
    await expect(said).toContainText('Black has better than h6: Bxg4.');
    await expect(said).toContainText('You lose a queen');
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await expect(status).toContainText('Your move');
    // Unanswered: the move goes back in one press, and the game goes on in one press.
    await play(paired, 'f1a6', BOARD);
    await expect(status).toContainText('What does Black play now?');
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    // Another look alone didn't help: the second time in one position the idea comes with it, and the third time the move.
    await expect(said).toContainText('Hint · Look at every check, capture and threat');
    await expect(said).not.toContainText('exd5');
    await expect(paired.getByRole('button', { name: 'Show the move' })).toBeEnabled();
    await play(paired, 'f1c4', BOARD);
    await expect(status).toContainText('What does Black play now?');
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await expect(said).toContainText('The better move was exd5, which takes Black’s pawn on d5');
    await play(paired, 'f1c4', BOARD);
    await paired.getByRole('button', { name: 'Carry on' }).click();
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(4);
  });

  test('a queen that goes in a game still won stops it too', async ({ paired, app }) => {
    // 11. Qxg8+ takes a rook, and White is far ahead before and after it (a beginner's game on Lichess).
    await resumeGame(paired, app.url, 'white', 'e2e4 e7e5 g1f3 d8f6 f1b5 g7g5 e1g1 g5g4 f3e1 f8c5 b1c3 g4g3 d1g4 f6h6 g4g3 g8f6 d2d3 h8g8 c1h6 a7a6'.split(' '), true);
    await play(paired, 'g3g8', BOARD);
    const status = paired.getByRole('status', { name: 'Game status' });
    await expect(status).toContainText('Qxg8+ loses your queen. Play Black’s best answer on the board.');
    await play(paired, 'f6g8', BOARD);
    await expect(paired.getByLabel('Coach conversation')).toContainText('You found Black’s best answer. You lose a queen for a rook.');
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await expect(status).toContainText('Your move');
  });

  test('the same Blunder again gets the reason the app has already given, before the browser’s Engine is back from a reload', async ({ paired, app }) => {
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
    await paired.context().route('**/engine/*.wasm', () => undefined);
    await paired.reload();
    await play(paired, 'f1a6', BOARD);
    await expect(paired.getByLabel('Coach conversation')).toContainText('Ba6 puts the bishop where Black’s knight can take it. You lose a bishop');
  });

  test('a Player who nearly always finds the answer isn’t asked for it in a game', async ({ paired, app }) => {
    alwaysFindsIt(app);
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await play(paired, 'f1a6', BOARD);
    await expect(paired.getByLabel('Coach conversation')).toContainText('Ba6 puts the bishop where Black’s knight can take it.');
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Take the move back, or carry on?');
  });

  test('a reload while the Coach still writes about a Blunder keeps the reason', async ({ paired, app }) => {
    alwaysFindsIt(app);
    let asked = 0;
    app.coach.ask = () => (asked++, new Promise(() => undefined));
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await play(paired, 'f1a6', BOARD);
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Take the move back, or carry on?');
    await expect.poll(() => asked).toBe(1);
    await expect.poll(async () => JSON.stringify(await storedOnDevice(paired, 'engineGame'))).toContain('knight can take it');
    // Saved already, with the Coach's sentence still awaited.
    const said = paired.getByLabel('Coach conversation');
    await expect(said).toContainText('Looking at why…');
    await expect(said).not.toContainText('Ba6 puts', { timeout: 1 });
    await paired.reload();
    await expect(said).toContainText('Ba6 puts the bishop where Black’s knight can take it. You lose a bishop');
  });

  for (const [n, says] of [[2, 'What does Black play now?'], [3, 'Take the move back, or carry on?']] as const) test(`after ${n} questions in one game a move that fails gets: ${says}`, async ({ paired, app }) => {
    const asked = Array.from({ length: n }, (_, i) => ({ position: `earlier ${i}`, uci: 'a2a3', at: new Date().toISOString(), grade: 'Blunder', reason: 'It loses a pawn.' }));
    const status = paired.getByRole('status', { name: 'Game status' });
    await putGameOnDevice(paired, app.url, 'white', ['e2e4', 'd7d5'], ['Best'], asked, true);
    await expect(status).toContainText('Your move');
    await play(paired, 'f1a6', BOARD);
    await expect(status).toContainText(says);
    if (n === 3) await expect(paired.getByLabel('Coach conversation')).toContainText('Ba6 puts the bishop where Black’s knight can take it');
  });

  test('after a Blunder the better move shows only when the Player asks, and taking the move back keeps it hidden', async ({ paired, app }) => {
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    // Ba6 gives the bishop away; the better move is exd5.
    await blunder(paired);
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeVisible();
    await coachIdle(paired);
    const said = paired.getByLabel('Coach conversation');
    const best = paired.getByRole('group', { name: BOARD }).getByRole('img', { name: /Engine’s best|\(best\)/ });
    const showMe = paired.getByRole('button', { name: 'Better move' });
    // What the move allows, in words and on the board; not what was better.
    await expect(said).toContainText('Ba6 puts the bishop where Black’s knight can take it. You lose a bishop.');
    await expect(paired.getByRole('group', { name: BOARD }).getByRole('img', { name: 'Reply: Black answers Nxa6 (b8 to a6)' })).toHaveCount(1);
    await expect(said).not.toContainText('exd5');
    await expect(best).toHaveCount(0);

    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await expect(said).toContainText('Move taken back. Have another look.');
    await expect(paired.getByText(/exd5/)).toHaveCount(0);
    await expect(best).toHaveCount(0);

    // The same move again, and this time the Player asks. It still shows after a reload.
    await play(paired, 'f1a6', BOARD);
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeVisible();
    await coachIdle(paired);
    await showMe.focus();
    // Second chances waits a day before asking a move the Player was told, so the game keeps that they were.
    const told = async () => ((await storedOnDevice(paired, 'engineGame')) as { looks?: { told?: boolean }[] }).looks?.some((l) => l.told) ?? false;
    expect(await told()).toBe(false);
    await paired.keyboard.press('Enter');
    await expect.poll(told).toBe(true);
    for (const reloaded of [false, true]) {
      if (reloaded) await paired.reload();
      await expect(said).toContainText('The better move was exd5, which takes Black’s pawn on d5');
      await expect(paired.getByRole('group', { name: BOARD }).getByRole('img', { name: 'Engine’s best: exd5' })).toHaveCount(1);
      await expect(showMe).toHaveCount(0);
    }
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await expect(said).toContainText('Move taken back. The better move was exd5.');
  });

  test('a better move that wins nothing is explained by what it does about the reply', async ({ paired, app }) => {
    // Black's knight takes on e4 after 5. Bc4; each of the good moves guards the pawn.
    await paired.goto(`${app.url}/#/engine-game?side=white&moves=e2e4+d7d6+g1f3+g7g6+d2d4+f8g7+c1g5+g8f6`);
    await paired.getByRole('button', { name: 'Play on' }).click();
    // Until the browser's Engine is here the Coach answers instead.
    await engineIdle(paired);
    await play(paired, 'f1c4', BOARD);
    const said = paired.getByLabel('Coach conversation');
    // After a Blunder the first press gives the reply, the next one the better move.
    await paired.getByRole('button', { name: 'Show answer' }).click();
    await expect(said).toContainText('Black’s knight can take it');
    await paired.getByRole('button', { name: 'Better move' }).click();
    await expect(said).toContainText(/The better move was \S+, which guards the pawn on e4\./);
  });

  test('a better move asked for while the Coach still writes gets its reason too', async ({ paired, app }) => {
    alwaysFindsIt(app);
    app.coach.ask = () => new Promise(() => undefined);
    // The search that grades the move finds no reason for the better one, so it takes a few more.
    await paired.goto(`${app.url}/#/engine-game?side=white&moves=b1b8+c8d7&fen=${encodeURIComponent('2kr3r/4q1bp/N1b2p1n/3p2p1/p2Pp3/2P1P1B1/P4PPP/1R1Q1RK1 w - - 0 20')}`);
    await paired.getByRole('button', { name: 'Play on' }).click();
    await engineIdle(paired);
    await play(paired, 'd1b1', BOARD);
    const said = paired.getByLabel('Coach conversation');
    await expect(said).toContainText('Looking at why…');
    await paired.getByRole('button', { name: 'Better move' }).click();
    await expect(said).toContainText(/The better move was \S+\. \S/);
  });

  const COACHS = 'The knight on b8 takes your bishop, and you get nothing for it.';

  test('the game’s menu opens the list of signs, and the focus comes back to it', async ({ paired, app }) => {
    await startGame(paired, app.url);
    for (const width of [1280, 390]) {
      await paired.setViewportSize({ width, height: 664 });
      await paired.getByRole('button', { name: 'Game options' }).click();
      await paired.getByRole('menuitem', { name: 'How to read moves and signs' }).click();
      const list = paired.getByRole('dialog', { name: 'How to read moves and signs' });
      for (const text of ['Nxe5 is a knight taking on e5', 'Blunder: far worse', 'winning chances: players of your level']) await expect(list).toContainText(text);
      expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      await list.getByRole('button', { name: 'Close' }).click();
      await expect(list).toHaveCount(0);
      await expect(paired.getByRole('button', { name: 'Game options' })).toBeFocused();
    }
  });

  test('the Coach’s sentence on a Blunder takes the place of the app’s, once the Player has answered', async ({ paired, app }) => {
    await app.script({ kind: 'reply', reply: { text: COACHS } });
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await play(paired, 'f1a6', BOARD);
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('What does Black play now?');
    await expect.poll(() => app.rows('coach_calls')).toHaveLength(1);
    await coachIdle(paired);
    await expect(paired.getByText(COACHS)).toHaveCount(0);
    await play(paired, 'b8a6', BOARD);
    const said = paired.getByLabel('Coach conversation');
    await expect(said).toContainText(`You found Black’s best answer. ${COACHS}`);
    await expect(said).not.toContainText('You lose a bishop');
    // The same move again gets the same words, and no other call.
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await play(paired, 'f1a6', BOARD);
    await expect(said).toContainText(COACHS);
    expect(await app.rows('coach_calls')).toHaveLength(1);
  });

  test('a Coach’s sentence that gives the better move away is never shown: the app says its own', async ({ paired, app }) => {
    await app.script({ kind: 'reply', reply: { text: 'Taking the pawn with exd5 was better.' } });
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await play(paired, 'f1a6', BOARD);
    await expect.poll(() => app.rows('coach_calls')).toHaveLength(1);
    await paired.getByRole('button', { name: 'Show answer' }).click();
    await expect(paired.getByLabel('Coach conversation')).toContainText('Black’s knight can take it. You lose a bishop');
    await expect(paired.getByText(/exd5/)).toHaveCount(0);
  });

  test('a Coach that is still writing when the Player answers is waited for, and not for long', async ({ paired, app }) => {
    const allows = 'Black’s knight can take it. You lose a bishop';
    let answer = (): void => undefined;
    const ask = app.coach.ask.bind(app.coach);
    app.coach.ask = async (...call) => {
      await new Promise<void>((done) => (answer = done));
      return ask(...call);
    };
    await app.script({ kind: 'reply', reply: { text: COACHS } });
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    const said = paired.getByLabel('Coach conversation');
    await expect(said).toContainText('Looking at why…');
    await expect(said).not.toContainText(allows, { timeout: 1 });
    answer();
    await expect(said).toContainText(COACHS);
    await expect(said).not.toContainText(allows);
    // The same move again gets the same words.
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await play(paired, 'f1a6', BOARD);
    // The first words are still in the log, folded: only the choice says that this one is judged and saved.
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeVisible();
    await expect(said).toContainText(COACHS);

    // One that never comes: the app speaks itself.
    alwaysFindsIt(app);
    await paired.reload();
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await play(paired, 'd1g4', BOARD);
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Take the move back, or carry on?');
    await expect(said).toContainText('You lose a queen', { timeout: 20_000 });
  });

  test('without a Coach a Blunder still stops the game, says what it allows and keeps the better move back', async ({ paired, app }) => {
    await paired.request.post(`${app.url}/__verify/coach/status`, { headers: { authorization: `Bearer ${app.token}` }, data: { unavailable: 'The Coach is off for this test.' } });
    await startGame(paired, app.url);
    // The app has words of its own, so nothing says that the Coach is away.
    await expect(paired.getByRole('region', { name: 'Coach' })).toContainText('The game stops only when a move badly hurts your chances of winning');
    await expect(paired.getByRole('main')).not.toContainText(/Coach unavailable|The Coach is off/);
    await expect(paired.getByRole('checkbox', { name: 'Live Coaching in this game' })).toBeChecked();
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    const said = paired.getByLabel('Coach conversation');
    const allows = 'Ba6 puts the bishop where Black’s knight can take it. You lose a bishop';
    await expect(said).toContainText(allows);
    await expect(paired.getByRole('group', { name: BOARD }).getByRole('img', { name: 'Reply: Black answers Nxa6 (b8 to a6)' })).toHaveCount(1);
    await expect(paired.getByText(/exd5/)).toHaveCount(0);
    await paired.reload();
    await expect(said).toContainText(allows);
    await paired.getByRole('button', { name: 'Better move' }).click();
    await expect(said).toContainText('The better move was exd5');
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await moveAndWaitForReply(paired, 'e4d5', 4);
    // Switched off, the game goes on.
    await paired.getByRole('checkbox', { name: 'Live Coaching in this game' }).uncheck();
    await moveAndWaitForReply(paired, 'f1a6', 6);
    expect(await app.rows('coach_calls')).toEqual([]);
  });

  test('with the Coach off, nothing says it is answering while the app works out its own words', async ({ paired, app }) => {
    const client = await CoachClient.connect(app.url, app.token);
    await client.request('settings.update', { coachProvider: 'off' });
    await client.close();
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    // Every word that shows up, however briefly.
    await paired.evaluate(() => {
      const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
      new MutationObserver(() => seen.push(document.querySelector('main')?.textContent ?? '')).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await blunder(paired);
    await expect(paired.getByLabel('Coach conversation')).toContainText('Black’s knight can take it');
    const seen = (await paired.evaluate(() => (window as unknown as { seen: string[] }).seen)).join('\n');
    expect(seen).toContain('Black’s knight can take it');
    expect(seen).not.toContain('Answering…');
    expect(seen).not.toContain('to choose a Coach');
    // On a phone a longer text opens over the panel, and closes again.
    await paired.setViewportSize({ width: 320, height: 568 });
    await paired.getByRole('button', { name: 'Carry on' }).click();
    await paired.getByRole('button', { name: 'Read all' }).click();
    await paired.getByRole('button', { name: 'Done' }).click();
    await expect(paired.getByRole('button', { name: 'Done' })).toHaveCount(0);
  });

  test('a Blunder that only misses a chance lets the game go on; one that leaves a piece hanging again stops it', async ({ paired, app }) => {
    personLikeMoves(app, ['d7d5', 'h7h6', 'a7a6']);
    // Black has put a knight where White's own can take it. White doesn't, and stands as before.
    await paired.goto(`${app.url}/#/engine-game?side=white&moves=d2d4+g8f6+b1c3+f6e4`);
    await paired.getByRole('radio', { name: 'About 1800' }).check();
    await paired.getByRole('button', { name: 'Play on' }).click();
    await moveAndWaitForReply(paired, 'e2e3', 2);
    await expect(paired.getByText(/misses|Nxe4/)).toHaveCount(0);
    // The Move Grade is there for the end of the game.
    expect(((await storedOnDevice(paired, 'engineGame')) as { grades: unknown[] }).grades[0]).toBe('Blunder');
    await gameMenu(paired, 'New game');
    await paired.getByRole('button', { name: 'Yes, start a new game' }).click();

    await startGame(paired, app.url, 'White', 'About 1800');
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    await paired.getByRole('button', { name: 'Carry on' }).click();
    // Black overlooks the bishop too, so White stands where they stood. It can still be saved.
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(4);
    await play(paired, 'h2h3', BOARD);
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('What does Black play now?');
    await play(paired, 'b8a6', BOARD);
    // The three answers fit their buttons, on a desktop too.
    await paired.setViewportSize({ width: 1280, height: 800 });
    for (const name of ['Better move', 'Carry on', 'Take the move back']) expect(await paired.getByRole('button', { name }).evaluate((b) => b.scrollWidth - b.clientWidth), name).toBeLessThanOrEqual(0);
  });

  test('Better move still works after a reload, and Carry on names the better move once', async ({ paired, app }) => {
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeVisible();
    await coachIdle(paired);
    await paired.reload();
    await expect(paired.getByRole('button', { name: 'Better move' })).toBeVisible();
    await expect(paired.getByText(/exd5/)).toHaveCount(0);
    await paired.getByRole('button', { name: 'Carry on' }).click();
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(4);
    await expect(paired.getByLabel('Coach conversation').getByText(/The better move was exd5/)).toHaveCount(1);
    await expect(paired.getByRole('group', { name: BOARD }).getByRole('img', { name: /Engine’s best|\(best\)/ })).toHaveCount(0);
  });

  for (const [width, height] of [[1280, 800], [390, 844], [390, 664], [320, 568]] as const) {
    test(`at ${width}×${height}, the three take-back choices are in the first screen, clear of the Coach`, async ({ paired, app }) => {
      await paired.setViewportSize({ width, height });
      await startGame(paired, app.url);
      await moveAndWaitForReply(paired, 'e2e4', 2);
      await blunder(paired);
      await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeVisible();
      await coachIdle(paired);
      const coach = (await paired.getByRole('region', { name: 'Coach' }).boundingBox())!;
      const tops = new Set<number>();
      for (const name of ['Take the move back', 'Carry on', 'Better move']) {
        const button = paired.getByRole('button', { name });
        await expect(button).toBeInViewport({ ratio: 1 });
        const box = (await button.boundingBox())!;
        expect(box.y + box.height <= coach.y || box.y >= coach.y + coach.height).toBe(true);
        if (width < 500) expect(box.height).toBeGreaterThanOrEqual(44);
        tops.add(Math.round(box.y));
      }
      expect(tops.size).toBe(1);
      expect(await paired.evaluate(() => window.scrollY)).toBe(0);
    });
  }

  test('after a Hint and two Blunders, a phone shows what the second one allows, not the older words', async ({ paired, app }) => {
    await paired.setViewportSize({ width: 390, height: 664 });
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await paired.getByRole('button', { name: 'Hint' }).click();
    await coachIdle(paired);
    await blunder(paired);
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await play(paired, 'd1g4', BOARD);
    await paired.getByRole('button', { name: 'Show answer' }).click();
    await expect(paired.getByText(/Qg4 puts the queen where Black’s bishop can take it/)).toBeInViewport({ ratio: 1 });
    await expect(paired.getByText(/Ba6 puts/)).toBeHidden();
    // No list from move 1 under the choice.
    await expect(paired.getByRole('list', { name: 'Moves' })).toHaveCount(0);
  });

  /** The game just played has its position in Second chances, but doesn't ask for it today. */
  async function nothingToTry(page: Page, app: AppFixture): Promise<void> {
    await expect.poll(async () => (await app.rows<{ source: string }>('games')).map((g) => g.source)).toContain('engine');
    const { id } = (await app.rows<{ id: number; source: string }>('games')).find((g) => g.source === 'engine')!;
    await page.goto(`${app.url}/#/second-chances?game=${id}`);
    await expect(page).toHaveURL(new RegExp(`#/review/${id}\\?`));
    expect(await app.rows<{ game_id: number; data: string }>('second_chances')).toContainEqual(expect.objectContaining({ game_id: id, data: expect.stringContaining('"f1a6"') }));
    expect(await app.rows('chance_tries')).toMatchObject([{ uci: null, first: 0 }]);
  }

  test('a Blunder taken back still counts after the game, and comes back in Second chances', async ({ paired, app }) => {
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await moveAndWaitForReply(paired, 'e4d5', 4);
    await resign(paired);
    // Not among the game's moves, so not counted with them.
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('2 moves · 1 Blunder taken back');
    await paired.goto(`${app.url}/#/second-chances`);
    await expect.poll(async () => (await app.rows<{ data: string }>('second_chances')).map((c) => (JSON.parse(c.data) as { uci: string }).uci)).toContain('f1a6');
    // They looked for the better move a moment ago: it is asked for tomorrow.
    await nothingToTry(paired, app);
  });

  test('a better move the app named during the game isn’t asked for as new that day', async ({ paired, app }) => {
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    await paired.getByRole('button', { name: 'Carry on' }).click();
    await expect(paired.getByLabel('Coach conversation')).toContainText('The better move was exd5');
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
    await resign(paired);
    await nothingToTry(paired, app);
  });

  test('once the game ends, nothing the Coach said during play is left in the panel', async ({ paired, app }) => {
    await paired.setViewportSize({ width: 402, height: 714 });
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    await coachIdle(paired);
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await expect(paired.getByLabel('Coach conversation')).toContainText('Move taken back. Have another look.');
    await resign(paired);
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
    // The card says how the game went, and the thumb bar keeps only the steps.
    await expect(paired.getByRole('region', { name: 'Coach' })).toHaveCount(0);
    await expect(paired.getByText(/Move taken back|Ba6 puts/)).toHaveCount(0);
    await expect(paired.getByRole('link', { name: 'Review this game' })).toBeInViewport({ ratio: 1 });
    await paired.reload();
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('The Engine won by resignation.');
    await expect(paired.getByText(/Move taken back|Ba6 puts/)).toHaveCount(0);
  });

  // Safari's visible area on current iPhones too: a short panel must still show the choice, not the move list under it.
  for (const [width, height] of [[402, 714], [440, 790]] as const) {
    test(`on an iPhone at ${width}×${height}, the choice to take a Blunder back shows in the panel`, async ({ paired, app }) => {
      await paired.setViewportSize({ width, height });
      // A few moves in, so the move list under the choice has rows to scroll to.
      await startGame(paired, app.url);
      await moveAndWaitForReply(paired, 'e2e4', 2);
      await coachIdle(paired);
      // Ba6 gives the bishop away: a Blunder.
      await blunder(paired);
      const status = paired.getByRole('status', { name: 'Game status' });
      await expect(status).toContainText('Take the move back, or carry on?');
      await coachIdle(paired);
      await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeInViewport({ ratio: 1 });
      await expect(paired.getByRole('button', { name: 'Carry on' })).toBeInViewport({ ratio: 1 });
      expect(await paired.evaluate(() => window.scrollY)).toBe(0);
    });
  }

  test('during the choice to take a Blunder back, the board stays on the move it is about and the choice stays in view', async ({ paired, app }) => {
    // Found by the independent review (R7, R7b): a tap on the move list looked back and scrolled the
    // choice out of view, and a look back taken while the move was graded kept the board away from it.
    await paired.setViewportSize({ width: 390, height: 664 });
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await coachIdle(paired);
    // Ba6 gives the bishop away; the Player looks back while it is graded.
    const engine = await holdBrowserEngine(paired);
    await play(paired, 'f1a6', BOARD);
    await paired.keyboard.press('ArrowLeft');
    await paired.keyboard.press('ArrowLeft');
    await expect(awayBar(paired)).toBeVisible();
    await engine.release();
    const status = paired.getByRole('status', { name: 'Game status' });
    await expect(status).toContainText('What does Black play now?');
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeInViewport({ ratio: 1 });
    await expect(awayBar(paired)).toHaveCount(0);
    await paired.getByRole('button', { name: 'Show answer' }).click();
    await expect(status).toContainText('Take the move back, or carry on?');
    await coachIdle(paired);
    const afterBa6 = fenAfter([...(((await storedOnDevice(paired, 'engineGame')) as { moves: string[] }).moves)]);
    const board = paired.getByRole('group', { name: BOARD });
    await expect(awayBar(paired)).toHaveCount(0);
    await expect(board).toHaveAttribute('data-fen', afterBa6);
    // Nothing looks back while the choice waits: not the arrow keys, nor the move list of a wider screen.
    await paired.keyboard.press('ArrowLeft');
    await paired.setViewportSize({ width: 1280, height: 800 });
    await paired.getByRole('list', { name: 'Moves' }).getByRole('button', { name: /^Move 1\. e4/ }).dispatchEvent('click');
    await expect(board).toHaveAttribute('data-fen', afterBa6);
    await paired.setViewportSize({ width: 390, height: 664 });
    await play(paired, 'e7e5', BOARD);
    await expect(awayBar(paired)).toHaveCount(0);
    await expect(board).toHaveAttribute('data-fen', afterBa6);
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeInViewport({ ratio: 1 });
    await expect(paired.getByRole('button', { name: 'Carry on' })).toBeInViewport({ ratio: 1 });
  });

  test('the takeback offer survives a reload, and the Engine waits for the Player’s choice', async ({ paired, app }) => {
    await startGame(paired, app.url);
    await moveAndWaitForReply(paired, 'e2e4', 2);
    await blunder(paired);
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeVisible();
    await coachIdle(paired);

    await paired.reload();
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Take the move back, or carry on?');
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toBeVisible();
    await expect(paired.getByLabel('Coach conversation')).toContainText('Ba6 puts the bishop where');
    // Long enough for the Engine to have replied if it were going to.
    await paired.waitForTimeout(1500);
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(3);

    await paired.getByRole('button', { name: 'Carry on' }).click();
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(4);
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
    // Once answered, the offer stays answered after another reload.
    await paired.reload();
    await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
    await expect(paired.getByRole('button', { name: 'Take the move back' })).toHaveCount(0);
  });

  test('the Player can take a Blunder back or ask for the better move before the reason is found', async ({ page: paired, app }) => {
    // They nearly always find the opponent's answer, so nothing is asked before the choice.
    alwaysFindsIt(app);
    personLikeMoves(app, ['d7d5']);
    // The desktop searches while the browser's Engine is still on its way: it grades the move, and then looks no further.
    await paired.context().route('**/engine/*.wasm', () => undefined);
    const engine = app.app.context.desktopEngine;
    const analyse = engine.analyse.bind(engine);
    let release = (): void => undefined;
    let held = Promise.resolve();
    // The first search after Ba6 grades it, and the next one looks for the reason.
    let graded = true;
    const hold = (): void => void ((graded = false), (held = new Promise((resolve) => (release = resolve))));
    engine.analyse = async (fen, ...rest) => {
      if (fen === fenAfter(['e2e4', 'd7d5', 'f1a6'])) {
        if (graded) await held;
        graded = true;
      }
      return analyse(fen, ...rest);
    };
    await paired.goto(`${app.url}/#pair=${app.code}`);
    await expect(paired.getByText(/Desktop connected/).first()).toBeVisible();
    await startGame(paired, app.url, 'White', 'About 1800');
    await moveAndWaitForReply(paired, 'e2e4', 2);
    const status = paired.getByRole('status', { name: 'Game status' });
    const conversation = paired.getByLabel('Coach conversation');

    hold();
    await play(paired, 'f1a6', BOARD);
    await expect(status).toContainText('Take the move back, or carry on?');
    await expect(conversation).not.toContainText('Ba6');
    await paired.getByRole('button', { name: 'Take the move back' }).click();
    await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', fenAfter(['e2e4', 'd7d5']));
    await expect(paired.getByRole('button', { name: 'Hint' })).toBeEnabled();
    release();
    await expect(conversation).toContainText('Move taken back. Have another look.');
    // Long enough for a late reason to have shown if it were going to.
    await paired.waitForTimeout(1500);
    await expect(conversation).not.toContainText('Ba6');

    hold();
    await play(paired, 'f1a6', BOARD);
    await paired.getByRole('button', { name: 'Better move' }).click();
    const better = conversation.getByText('The better move was exd5');
    await expect(better).toBeVisible();
    release();
    // The reason goes where it was asked for, above the better move, which stays.
    await expect(conversation).toContainText(/You lose a bishop.*\s+The better move was exd5/);
  });

  for (const live of [true, false]) test(`with Live Coaching ${live ? 'on' : 'off'}, a Mistake goes by unmentioned until the game is over`, async ({ paired, app }) => {
    await startGame(paired, app.url);
    if (!live) await paired.getByRole('checkbox', { name: 'Live Coaching in this game' }).uncheck();
    await moveAndWaitForReply(paired, 'g2g4', 2);
    const grades = async () => ((await storedOnDevice(paired, 'engineGame')) as { grades: unknown[] }).grades;
    await expect.poll(async () => (await grades())[0]).toBe('Mistake');
    await moveAndWaitForReply(paired, 'e2e4', 4);
    // Nothing on the screen says that something is there to see, a look back and a reload included.
    const symbols = paired.getByRole('group', { name: BOARD }).getByRole('img', { name: GRADE_SYMBOL });
    const quiet = async () => {
      await expect(paired.getByRole('button', { name: 'Move 1. g4', exact: true })).toBeVisible();
      await expect(paired.getByLabel(/^Winning Chances bar/)).toHaveCount(0);
      await expect(symbols).toHaveCount(0);
      await expect(paired.getByRole('button', { name: 'Take the move back' })).toHaveCount(0);
      await expect(paired.getByRole('main')).not.toContainText(/a Mistake|better move was|best reply/);
    };
    await quiet();
    for (let i = 0; i < 3; i++) await paired.keyboard.press('ArrowLeft');
    await expect(awayBar(paired)).toContainText('Looking at');
    await quiet();
    await paired.reload();
    await quiet();
    // Once it is over, everything is there.
    await resign(paired);
    await expect(paired.getByRole('button', { name: 'Move 1. g4, Mistake' })).toBeVisible();
    await expect(paired.getByRole('meter', { name: /^Winning Chances bar/ })).toHaveAccessibleName(/\d+%$/);
    for (let i = 0; i < 3; i++) await paired.keyboard.press('ArrowLeft');
    await expect(symbols).toHaveAccessibleName('Mistake on g4');
    expect(await app.rows('coach_calls')).toHaveLength(0);
  });

  test('switched off in one game, the next one starts without it', async ({ paired, app }) => {
    const live = paired.getByRole('checkbox', { name: 'Live Coaching in this game' });
    await startGame(paired, app.url);
    await live.uncheck();
    await expect.poll(async () => (await app.rows<{ value: string }>('settings')).map((r) => r.value).join()).toContain('false');
    await gameMenu(paired, 'New game');
    await startGame(paired, app.url);
    await expect(live).not.toBeChecked();
    await moveAndWaitForReply(paired, 'g2g4', 2);
    expect(await app.rows('coach_calls')).toHaveLength(0);
  });
});

test('the first Hint gives the idea with no move, the second shows the Engine’s move, and no Coach is asked', async ({ paired, app }) => {
  await startGame(paired, app.url);
  const conversation = paired.getByLabel('Coach conversation');
  await paired.getByRole('button', { name: 'Hint' }).click();
  await expect(conversation).toContainText(/Hint · .+[?.]/);
  await expect(paired.getByRole('img', { name: /^Arrow / })).toHaveCount(0);

  await paired.getByRole('button', { name: 'Show the move' }).click();
  await expect(paired.getByRole('img', { name: /^Arrow \w\d to \w\d \(best\)$/ })).toHaveCount(1);
  await expect(conversation).toContainText('Try ');
  expect(await app.rows('coach_calls')).toHaveLength(0);
  // Once they play, the Hint is about a position that is gone.
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await expect(conversation.getByText('Try ')).toBeHidden();
  await expect(paired.getByRole('region', { name: 'Coach', exact: true })).toContainText('Press Hint for a nudge.');
});

test('late in a game a Hint is read whole, however long the list of moves', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 1280, height: 800 });
  await resumeGame(paired, app.url, 'white', 'c2c4 e7e5 b1c3 g8f6 e2e3 f8c5 g1f3 b8c6 d2d4 e5d4 e3d4 c5d6 c4c5 d6e7 f1d3 e8g8 e1g1 d7d6 c5d6 e7d6 c1g5 d6e7 d3c2 f6g4 d1d3 g7g6 h2h3 e7g5 h3g4 c8g4 f3g5 d8g5 c2d1 g4h3'.split(' '));
  await paired.getByRole('button', { name: 'Hint' }).click();
  await expect(paired.getByLabel('Coach conversation').getByText('Hint · ')).toBeInViewport({ ratio: 0.99 });
});

test('late in a game the newest move shows in the list, under whose move it is', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 1280, height: 800 });
  const moves = 'c2c4 e7e5 b1c3 g8f6 e2e3 f8c5 g1f3 b8c6 d2d4 e5d4 e3d4 c5d6 c4c5 d6e7 f1d3 e8g8 e1g1 d7d6 c5d6 e7d6 c1g5 d6e7 d3c2 f6g4 d1d3 g7g6 h2h3 e7g5 h3g4 c8g4 f3g5 d8g5 c2d1 g4h3'.split(' ');
  await resumeGame(paired, app.url, 'white', moves);
  const newest = paired.getByRole('list', { name: 'Moves' }).getByRole('button', { name: /Bh3/ });
  await expect(newest).toBeInViewport({ ratio: 0.99 });
  await expect(paired.getByRole('status', { name: 'Game status' }).getByText('Your move')).toBeInViewport({ ratio: 0.99 });
  // A Hint takes room from the list, which moves up with it.
  await paired.getByRole('button', { name: 'Hint' }).click();
  await expect(paired.getByLabel('Coach conversation').getByText('Hint · ')).toBeInViewport({ ratio: 0.99 });
  await expect(newest).toBeInViewport({ ratio: 0.99 });
});

test('once a game is over its last move shows in the list, and so does how it ended', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 1280, height: 800 });
  await resumeGame(paired, app.url, 'white', 'c2c4 e7e5 b1c3 g8f6 e2e3 f8c5 g1f3 b8c6 d2d4 e5d4 e3d4 c5d6 c4c5 d6e7 f1d3 e8g8 e1g1 d7d6 c5d6 e7d6 c1g5 d6e7 d3c2 f6g4 d1d3 g7g6 h2h3 e7g5 h3g4 c8g4 f3g5 d8g5 c2d1 g4h3'.split(' '));
  await gameMenu(paired, 'Resign');
  await paired.getByRole('button', { name: 'Yes, resign' }).click();
  for (const size of [{ width: 1280, height: 800 }, { width: 1280, height: 640 }, { width: 390, height: 664 }]) {
    await paired.setViewportSize(size);
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button', { name: /Bh3/ })).toBeInViewport({ ratio: 0.99 });
    await expect(paired.getByRole('status', { name: 'Game status' })).toBeInViewport({ ratio: 0.99 });
    await expect(paired.getByRole('button', { name: 'New game' })).toBeInViewport({ ratio: 0.99 });
  }
});

test('Show the move adds the Engine’s move to the Coach log once per position', async ({ paired, app }) => {
  await startGame(paired, app.url);
  await paired.getByRole('button', { name: 'Hint' }).click();
  await coachIdle(paired);
  const engineMove = paired.getByLabel('Coach conversation').getByText(/Try /);
  await paired.getByRole('button', { name: 'Show the move' }).click();
  await expect(engineMove).toHaveCount(1);
  await paired.getByRole('button', { name: 'Show the move' }).click();
  await paired.getByRole('button', { name: 'Show the move' }).dblclick();
  // Long enough for another analysis from the desktop to have come back.
  await paired.waitForTimeout(1000);
  await expect(engineMove).toHaveCount(1);
  await expect(paired.getByRole('img', { name: /^Arrow \w\d to \w\d \(best\)$/ })).toHaveCount(1);
});

test('the Winning Chances bar follows a finished Engine Game from the browser Engine, the Player’s side at the bottom', async ({ paired, app }) => {
  const bar = paired.getByRole('meter', { name: /^Winning Chances bar/ });
  await startGame(paired, app.url);
  await moveAndWaitForReply(paired, 'e2e4', 2);
  await resign(paired);
  // The same verdict as the desktop's Engine on the same position (one Engine build).
  const fen = await fenOf(paired, BOARD);
  const desktop = await CoachClient.connect(app.url, app.token);
  try {
    const top = (await desktop.request('engine.analyse', { fen })).lines[0];
    if (!top) throw new Error(`No Engine line for ${fen}`);
    await expect(bar).toHaveAccessibleName(`Winning Chances bar: ${winningChancesFor(top.score, turnOf(fen), 'white', { rating: RATING_FOR_LEVEL.casual }).text}`);
  } finally {
    await desktop.close();
  }
  expect(await app.rows('coach_calls')).toHaveLength(0);

  // Playing Black, the Player's side is at the bottom of the board and of the bar.
  await paired.getByRole('button', { name: 'New game' }).click();
  await startGame(paired, app.url, 'Black');
  await expect(paired.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await resign(paired);
  await expect(bar).toHaveAccessibleName(/^Winning Chances bar: Black’s winning chances: \d+%$/);
  await expect(bar.getByTestId('bar-fill')).toHaveAttribute('data-side', 'black');
});

async function engineResults(app: AppFixture) {
  const rows = await app.rows<{ source: string; id: number; moves: string; result: string; player_side: string }>('games');
  return rows.filter((g) => g.source === 'engine');
}

for (const interruption of ['send', 'receipt']) {
  test(`New game and close before the ${interruption} still save the result exactly once`, async ({ page, app }) => {
    let held: string | undefined;
    await page.routeWebSocket(/\/ws\b/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((data) => {
        const request = JSON.parse(String(data));
        if (request.type === 'games.saveEngineGame') {
          held = request.id;
          if (interruption === 'send') return;
        }
        server.send(data);
      });
      server.onMessage((data) => {
        if (!held || JSON.parse(String(data)).id !== held) ws.send(data);
      });
    });
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await startGame(page, app.url);
    await moveAndWaitForReply(page, 'e2e4', 2);
    await resign(page);
    await expect.poll(() => held).toBeDefined();
    await page.getByRole('button', { name: 'New game' }).click();
    await expect(page.getByRole('form', { name: 'New Engine Game' })).toBeVisible();
    expect(await storedOnDevice(page, 'offlineQueue')).toMatchObject([{ moves: ['e2e4', 'd7d5'], result: '0-1' }]);
    await expect.poll(() => engineResults(app)).toHaveLength(interruption === 'send' ? 0 : 1);
    const other = await page.context().newPage();
    await page.close();
    await other.goto(`${app.url}/#/profile`);
    await expect.poll(() => storedOnDevice(other, 'offlineQueue')).toEqual([]);
    await other.reload();
    await expect(connection(other)).toHaveText(/Desktop connected/);
    expect(await engineResults(app)).toMatchObject([{ moves: 'e2e4 d7d5', result: '0-1', player_side: 'white' }]);
    await other.close();
  });
}

test('a stale toggle and divergent moves in another tab preserve both games and their own Review links', async ({ paired: first, app }) => {
  await startGame(first, app.url);
  await expect.poll(() => storedOnDevice(first, 'engineGame')).toMatchObject({ moves: [] });
  const second = await first.context().newPage();
  await second.goto(first.url());
  await expect(second.getByRole('status', { name: 'Game status' })).toContainText('Your move');
  await moveAndWaitForReply(first, 'e2e4', 2);
  const position = await fenOf(first);
  await second.getByRole('checkbox', { name: 'Live Coaching in this game' }).click();
  await expect(second.getByText(/Another tab changed the game/)).toBeVisible();
  await first.reload();
  await expect(first.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', position);
  await moveAndWaitForReply(second, 'd2d4', 2);
  await resign(first);
  await resign(second);
  for (const [page, firstMove] of [[first, 'e2e4'], [second, 'd2d4']] as const) {
    const link = page.getByRole('link', { name: 'Review this game' });
    await expect(link).toBeVisible();
    const game = (await engineResults(app)).find((g) => g.moves.startsWith(firstMove));
    expect(game).toBeDefined();
    await expect(link).toHaveAttribute('href', `#/review/${game!.id}?view=score&start=1`);
  }
  expect(await engineResults(app)).toHaveLength(2);
  await second.close();
});

test('with the desktop away, a failed local transaction never says saved, blocks replacement and retries once', async ({ paired: page, app }) => {
  await startGame(page, app.url);
  await moveAndWaitForReply(page, 'e2e4', 2);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      const request = original.call(this, value, key);
      if (key === 'offlineQueue') queueMicrotask(() => this.transaction.abort());
      return request;
    };
    Object.assign(window, { restoreStorage: () => { IDBObjectStore.prototype.put = original; } });
  });
  const { port } = app.app;
  await app.stop({ keepData: true });
  await expect(connection(page)).toHaveText(/Desktop offline/);
  await resign(page);
  await expect(page.getByRole('alert')).toContainText('Not saved');
  await expect(page.getByText(/^Saved on this device/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New game' })).toBeDisabled();
  await page.evaluate(() => (window as unknown as { restoreStorage: () => void }).restoreStorage());
  await page.getByRole('button', { name: 'Retry save' }).click();
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  const back = await startVerifyInstance({ dataDir: app.dataDir, port });
  try {
    await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible({ timeout: 30_000 });
    const games = back.app.db.prepare("SELECT moves, result FROM games WHERE source = 'engine'").all();
    expect(games).toMatchObject([{ moves: 'e2e4 d7d5', result: '0-1' }]);
    expect(await storedOnDevice(page, 'offlineQueue')).toEqual([]);
  } finally {
    await back.stop({ keepData: true });
  }
});

for (const width of [1280, 390]) {
  test(`at ${width}px, a game says how it went for what the Player works on, and that it isn’t counted`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await playedGames(app);
    const c = await CoachClient.connect(app.url, app.token);
    await c.request('play.keepWork', { topic: 'taken' });
    (app.app.context.clock as FakeClock).advance(3_600_000);
    // 3. Qg4 stopped the game and was taken back.
    const before = playLine(INITIAL_FEN, ['e2e4', 'd7d5', 'e4d5', 'd8d5']).at(-1)!.fenAfter;
    await putGameOnDevice(page, app.url, 'white', ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5'], ['Best', undefined, 'Best', undefined, 'Best'], [{ position: before, uci: 'd1g4', at: new Date().toISOString(), takenBack: true, grade: 'Blunder' }]);
    await resign(page);
    const status = page.locator('.game-status');
    await expect(status).toContainText('They moved: what can they take, now and after your move? In this game you left your queen to be taken with 3. Qg4 (you took the move back). Games against the app aren’t counted, as the app can stop you at a mistake.', { timeout: 30_000 });
    await expect(page.getByRole('link', { name: 'Review this game' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/end-${width}.png` });

    // Its Review says the same, and so does How you play.
    await page.getByRole('link', { name: 'Review this game' }).click();
    const summary = width === 390 ? await openSummary(page) : page.getByRole('region', { name: 'Game summary' });
    await expect(summary).toContainText('In this game you left your queen to be taken with 3. Qg4 (you took the move back). Games against the app aren’t counted', { timeout: 60_000 });
    if (process.env.SHOTS) { await summary.getByText('You are working on this').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/review-${width}.png` }); }
    await page.goto(`${app.url}/#/profile`);
    await expect(page.getByText('Your next game against another person counts. Games against the app aren’t counted, as the app can stop you at a mistake. In your last game against it you left your queen to be taken with 3. Qg4 (you took the move back).')).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/profile-${width}.png` });
    await page.goto(app.url);
    await expect(page.getByText('After your next games against other people it says here how it went.')).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-${width}.png` });
    await c.close();
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, the Player’s own clock runs on their turn, stands still at a mistake and ends the game`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await page.clock.install();
    await page.goto(`${app.url}/#/engine-game`);
    const choice = page.getByRole('combobox', { name: 'Your clock' });
    await choice.selectOption('5 min + 3 sec a move');
    await expect(page.getByText('It stops when the game stops at a mistake, and when you leave.')).toBeVisible();
    if (process.env.SHOTS) { await choice.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/clock-form-${width}.png` }); }
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    const time = page.getByRole('timer', { name: 'Your time' });
    const seconds = async () => { const [m, s] = (await time.innerText()).split(':').map(Number); return m! * 60 + s!; };
    // The first move is free. (`fastForward` spends no time: the clock takes such a jump for a computer that slept.)
    await page.clock.runFor(20_000);
    await expect(time).toHaveText('5:00');
    await moveAndWaitForReply(page, 'e2e4', 2);
    await page.clock.runFor(30_000);
    expect(await seconds()).toBeLessThanOrEqual(270);
    expect(await seconds()).toBeGreaterThan(240);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clock-game-${width}.png` });

    // 2. Ba6 is a Blunder: the move brings its three seconds, and then the clock waits for the Player.
    const before = await seconds();
    await play(page, 'f1a6', BOARD);
    await expect(page.getByRole('button', { name: 'Take the move back' })).toBeVisible({ timeout: 30_000 });
    const stopped = await seconds();
    expect(stopped).toBeGreaterThan(before - 3);
    await page.clock.runFor(60_000);
    expect(await seconds()).toBe(stopped);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clock-stop-${width}.png` });
    await page.getByRole('button', { name: 'Take the move back' }).click();
    await page.clock.runFor(5000);
    expect(await seconds()).toBeLessThan(stopped);
    // Left and opened again, the game goes on with the time that was there.
    await page.reload();
    await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Your move');
    expect(await seconds()).toBeGreaterThan(stopped - 5);

    await page.clock.runFor((await seconds() - 15) * 1000);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clock-low-${width}.png` });
    await page.clock.runFor(20_000);
    await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Your time ran out. The Engine won.');
    await expect(time).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible({ timeout: 30_000 });
    const [game] = (await app.rows<{ kind: string; result: string; pgn: string }>('games')).filter((g) => g.kind === 'engine');
    expect(game!.result).toBe('0-1');
    expect(game!.pgn).toContain('[Termination "Time forfeit"]');
    expect(game!.pgn).toContain('[TimeControl "300+3"]');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clock-end-${width}.png` });
    // The next game begins with the same clock.
    await page.getByRole('button', { name: 'New game' }).click();
    await expect(choice).toHaveValue('5 min + 3 sec a move');
  });
}

for (const text of [100, 150]) {
  test(`on the smallest phone with text at ${text}%, the clock can be chosen and cuts nothing off`, { tag: '@browsers' }, async ({ paired: page, app }) => {
    await page.setViewportSize(text === 100 ? { width: 320, height: 568 } : { width: 375, height: 553 });
    await page.goto(`${app.url}/#/engine-game`);
    await page.addStyleTag({ content: `html { font-size: ${text}% !important; }` });
    const choice = page.getByRole('combobox', { name: 'Your clock' });
    // In sight without scrolling, not behind the button at the foot.
    if (text === 100) expect((await choice.boundingBox())!.y + 30).toBeLessThan((await page.getByRole('button', { name: 'Start the Engine Game' }).boundingBox())!.y);
    await choice.selectOption('5 min + 3 sec a move');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await expect(page.getByRole('timer', { name: 'Your time' })).toBeVisible();
    const line = page.getByText(/^Strength: /);
    expect(await line.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('when the time runs out against a bare king, the game is a draw', async ({ paired: page, app }) => {
  await page.clock.install();
  await putGameOnDevice(page, app.url, 'white', ['a2a3', 'h8h7'], ['Best'], [], false, { from: { startFen: '7k/8/8/8/8/8/P7/K7 w - - 0 1', moves: [] }, clock: { base: 300, increment: 3, left: 2000 } });
  await expect(page.getByRole('timer', { name: 'Your time' })).toBeVisible();
  await page.clock.runFor(3000);
  await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Your time ran out. It’s a draw, as the Engine has too little left to checkmate you.');
});
