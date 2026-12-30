import { expect, it, vi } from 'vitest';
import { alreadyGraded, answerTo, gradeTried, mistakeFor, reasonsFor } from '@chess-coach/shared/chance-answer';
import { INITIAL_FEN, legalMoves, playLine, playUci, positionKey } from '@chess-coach/shared/chess';
import type { Engine } from '@chess-coach/shared/engine';
import type { SecondChance } from '@chess-coach/shared/protocol';
import { wonButNotWon } from '@chess-coach/shared/overview';
import { asksReply, CHANCE_RULES, chooseToday, NEW_PER_DAY } from '@chess-coach/shared/second-chance';
import { isSoundGrade } from '@chess-coach/shared/grader';
import { MIGRATIONS, openDb } from '../src/db.ts';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { chancesFirst, scanIdle } from '../src/second-chances.ts';
import { copyGame, mistakesApart } from '../src/verify/seed.ts';
import type { VerifyOptions } from '../src/verify/instance.ts';
import { client, instance, rows, reviewed, sentAsleep } from './helpers.ts';

const DAY = 86_400_000;
const fenOf = (c: SecondChance) => playLine(c.startFen, c.moves).at(-1)?.fenAfter ?? c.startFen;

/** An instance whose Player has the seeded game as their own, looked through. */
async function scanned(options: VerifyOptions = {}) {
  const app = await instance(options);
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  return { app, c, db: app.app.db };
}

/** The same, with its two mistakes in games of their own. */
async function scannedApart() {
  const all = await scanned();
  mistakesApart(all.db);
  return all;
}

it('finds the Player\'s Mistakes and Blunders with the Engine alone, and gives nothing away', async () => {
  const { app, c } = await scanned();
  const next = await c.request('chances.next', {});
  expect(rows(app, 'SELECT ply FROM second_chances ORDER BY ply').map((r) => r.ply)).toEqual([21, 23]);
  expect(next).toMatchObject({ due: 0, fresh: 2, newToday: 0, backIn: null, scan: { done: 1, total: 1, running: false } });
  expect(next.chance).toMatchObject({ gameId: 1, playerSide: 'white', games: 1, tried: 0 });
  expect(next.chance!.moves).toHaveLength(next.chance!.ply - 1);
  expect(positionKey(fenOf(next.chance!))).toBe(next.chance!.position);
  // Nothing in the message names the game's move or a better one.
  expect(Object.keys(next.chance!).sort()).toEqual(['asksReply', 'gameId', 'games', 'moves', 'opening', 'opponent', 'playerSide', 'ply', 'position', 'startFen', 'tried']);
  expect(rows(app, 'SELECT * FROM coach_calls')).toEqual([]);
  expect(rows(app, 'SELECT * FROM reviews')).toEqual([]);
});

it('refuses the game\'s own move, keeps the answer back, then says what the game and the Engine did', async () => {
  const { c } = await scanned();
  const { chance } = await c.request('chances.next', {});
  const game = await c.request('games.get', { gameId: 1 });
  const again = await c.request('chances.answer', { position: chance!.position, uci: game.moves[chance!.ply - 1]! });
  expect(again).toMatchObject({ sound: false, repeated: true, chance: null, solution: null });
  expect(again.move!.candidates).toEqual([]);
  expect(playLine(again.move!.fenAfter, again.replies)).toHaveLength(again.replies.length);
  const shown = await c.request('chances.answer', { position: chance!.position, uci: null });
  expect(shown).toMatchObject({ move: null, sound: false, solution: { done: false, game: { move: { uci: game.moves[chance!.ply - 1] } } } });
  const best = await c.request('chances.answer', { position: chance!.position, uci: shown.solution!.best[0]! });
  expect(best).toMatchObject({ sound: true, repeated: false });
  // Found only after a miss: it comes back tomorrow all the same.
  expect(await c.request('chances.next', {})).toMatchObject({ backIn: 1 });
});

it('has searched for an answer before the Player asks for it, and says nothing', async () => {
  /** Those the Player waits for. */
  let searches = 0;
  const engineStarter = async () => {
    const engine = await createNodeEngine(1);
    return { lanes: 2, analyse: (fen, options) => (searches += options.waiting === 'player' ? 1 : 0, engine.analyse(fen, options)), dispose: () => engine.dispose() } satisfies Partial<Engine> as Engine;
  };
  const { app, c } = await scanned({ engineStarter });
  const { position, ply } = (await c.request('chances.next', {})).chance!;
  const own = (await c.request('games.get', { gameId: 1 })).moves[ply - 1]!;
  const other = legalMoves(`${position} 0 1`).find((m) => m !== own)!;
  // Any answer the Engine lists after the move, not only its best one, costs no search either.
  const lookAfter = async (uci: string) => {
    const reply = (await c.request('engine.analyse', { fen: playUci(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', position).map((r) => JSON.parse(r.data))[0].fenBefore, uci)!.fenAfter })).lines[1]!.pv[0]!;
    return { reply, moveMs: 1, replyMs: 1 };
  };
  // As on a desktop that was started again since it looked through the game.
  app.app.context.desktopEngine['cache'].clear();
  for (const uci of [null, own, other]) {
    expect(await c.request('chances.ahead', { position, uci })).toEqual({});
    searches = 0;
    const look = uci && { look: await lookAfter(uci) };
    expect((await c.request('chances.answer', { position, uci, ...look })).solution === null).toBe(uci !== null);
    expect([uci, searches]).toEqual([uci, 0]);
  }
  expect(rows(app, 'SELECT uci FROM chance_tries')).toEqual([{ uci: null }, { uci: own }, { uci: other }]);
});

it('has searched for the moves the Player is likely to try before they try one', async () => {
  let searches = 0;
  const engineStarter = async () => {
    const engine = await createNodeEngine(1);
    return { lanes: 2, analyse: (fen, options) => (searches += options.waiting === 'player' ? 1 : 0, engine.analyse(fen, options)), dispose: () => engine.dispose() } satisfies Partial<Engine> as Engine;
  };
  const { app, c } = await scanned({ engineStarter });
  const { position, ply } = (await c.request('chances.next', {})).chance!;
  const own = (await c.request('games.get', { gameId: 1 })).moves[ply - 1]!;
  const [likely, rare] = legalMoves(`${position} 0 1`).filter((m) => m !== own) as [string, string];
  vi.spyOn(app.app.context.temptingMoves, 'suggestMaia').mockResolvedValue({ moves: [], probabilities: new Map([[likely, 0.9]]) });
  const fen = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', position)[0]!.data).fenBefore;
  app.app.context.desktopEngine['cache'].clear();
  await c.request('chances.ahead', { position, uci: null });
  const searched = async (uci: string) => {
    searches = 0;
    await c.request('engine.grade', { fen, uci });
    return searches;
  };
  expect([await searched(likely), await searched(rare)]).toEqual([0, 1]);
});

it('gets the answer ready while the game is graded for its Review', async () => {
  // Grading keeps every Engine busy, so what nobody waits for never gets one.
  let busy = false;
  const engineStarter = async () => {
    const engine = await createNodeEngine(1);
    return { lanes: 2, analyse: (fen, options) => (busy && options.waiting === 'nobody' ? new Promise(() => {}) : engine.analyse(fen, options)), dispose: () => engine.dispose() } satisfies Partial<Engine> as Engine;
  };
  const { app, c } = await scanned({ engineStarter });
  const { position } = (await c.request('chances.next', {})).chance!;
  app.app.context.desktopEngine['cache'].clear();
  busy = true;
  expect(await c.request('chances.ahead', { position, uci: null })).toEqual({});
});

it.each([
  // Three days, found at once each time or not.
  [true, [[0, 3], [3, 10], [10, null]]],
  [false, [[1, 3], [3, null]]],
] as const)('brings a position back on two later days at most, found at once at first: %s', async (found, days) => {
  const { app, c } = await scannedApart();
  const { chance } = await c.request('chances.next', {});
  const { position } = chance!;
  if (!found) {
    await c.request('chances.answer', { position, uci: null });
    expect((await c.request('chances.next', {})).chance!.position).not.toBe(position);
  }
  const best = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', position)[0]!.data).candidates[0].uci;
  for (const [later, backIn] of days) {
    app.clock.advance(later * DAY);
    expect((await c.request('chances.next', { position })).chance).toMatchObject({ position });
    expect((await c.request('chances.answer', { position, uci: best })).solution).toMatchObject({ done: backIn === null });
    expect(await c.request('chances.next', {})).toMatchObject({ backIn });
  }
  app.clock.advance(400 * DAY);
  expect(await c.request('chances.next', {})).toMatchObject({ due: 0, fresh: 1 });
});

it('counts one position from two games once, and offers it first', async () => {
  const { app, c } = await scanned();
  // The same mistakes again in a game that ended sooner.
  const { moves } = await c.request('games.get', { gameId: 1 });
  const shorter = `[White "Us"]\n[Black "Them"]\n[Result "1-0"]\n\n${playLine(INITIAL_FEN, moves.slice(0, 30)).map((m) => m.san).join(' ')} 1-0`;
  await c.request('games.importPgn', { pgn: shorter, playerSide: 'white' });
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(await c.request('chances.next', {})).toMatchObject({ fresh: 2, chance: { games: 2 } });
});

it('takes a position that came up twice in a game as the first time, when a move that loses wasn’t yet a draw by repetition', async () => {
  const { app, c, db } = await scanned();
  const { position } = (await c.request('chances.next', {})).chance!;
  const row = rows<{ game_id: number; ply: number; data: string }>(app, 'SELECT game_id, ply, data FROM second_chances WHERE position = ?', position)[0]!;
  const first = JSON.parse(row.data);
  // Four moves later the same position, where another move was wrong and one that loses now repeats it a third time.
  const [wrong, loses] = legalMoves(first.fenBefore).filter((uci) => uci !== first.uci && !first.candidates.some((l: { uci: string }) => l.uci === uci));
  const again = { ...first, ply: row.ply + 8, uci: wrong, candidates: [{ uci: loses, san: playUci(first.fenBefore, loses!)!.san, score: { cp: 0 }, pv: [loses], repeats: loses }] };
  db.prepare('INSERT INTO second_chances SELECT game_id, ply + 8, position, win_loss, reach, ? FROM second_chances WHERE game_id = ? AND ply = ?').run(JSON.stringify(again), row.game_id, row.ply);
  expect((await c.request('chances.next', { position })).chance).toMatchObject({ position, ply: row.ply });
  expect((await c.request('chances.answer', { position, uci: wrong! })).move!.ply).toBe(row.ply);
  expect((await c.request('chances.answer', { position, uci: null })).solution!.best[0]).toBe(first.candidates[0].uci);
});

it('leaves out positions almost nobody at the Player\'s rating solves, and ranks the rest by worth', async () => {
  const { app, c, db } = await scanned();
  db.prepare('UPDATE second_chances SET reach = 0.05 WHERE ply = 21').run();
  db.prepare('UPDATE second_chances SET reach = 0.6 WHERE ply = 23').run();
  expect(await c.request('chances.next', { more: true })).toMatchObject({ fresh: 1, chance: { ply: 23 } });
  db.prepare('UPDATE second_chances SET reach = 0.9, win_loss = 0.3 WHERE ply = 21').run();
  db.prepare('UPDATE second_chances SET reach = 0.2, win_loss = 0.6 WHERE ply = 23').run();
  expect(await c.request('chances.next', {})).toMatchObject({ chance: { ply: 21 } });
  expect(rows(app, 'SELECT * FROM chance_tries')).toEqual([]);
});

it('asks for the move that decided a game last when it is too hard, and no lesser one that hard', async () => {
  const { c, db } = await scanned();
  const { data } = db.prepare('SELECT data FROM second_chances WHERE ply = 21').get() as { data: string };
  const mistake = JSON.parse(data) as { candidates: object[] };
  db.prepare('DELETE FROM second_chances').run();
  // Neither better move shows in the other's lines.
  const add = (ply: number, uci: string, loss: number, reach: number) => db.prepare('INSERT INTO second_chances (game_id, ply, position, win_loss, reach, data) VALUES (1, ?, ?, ?, ?, ?)')
    .run(ply, `made up ${ply}`, loss, reach, JSON.stringify({ ...mistake, candidates: [{ ...mistake.candidates[0], uci, pv: [uci] }] }));
  add(101, 'h2h3', 0.6, 0.02);
  add(103, 'g2g3', 0.3, 0.6);
  const ask = () => c.request('chances.next', { gameId: 1 });
  expect(await ask()).toMatchObject({ fresh: 2, chance: { ply: 103 } });
  await c.request('chances.answer', { position: 'made up 103', uci: null });
  expect(await ask()).toMatchObject({ fresh: 1, chance: { ply: 101 } });
  db.prepare('UPDATE second_chances SET win_loss = 0.2 WHERE ply = 101').run();
  expect(await ask()).toMatchObject({ fresh: 0, chance: null });
});

it('counts a mistake double when the opponent punishes it with a capture that wins something', async () => {
  const { c, db } = await scanned();
  db.prepare('UPDATE second_chances SET reach = 0.5, win_loss = 0.4').run();
  const worths = async () => (await c.request('chances.keep', {})).positions.map((k) => k.worth);
  // 12. Bg5 Qd5 is a quiet answer, and 11. Bxf7+ Rxf7 only takes back.
  expect(await worths()).toEqual([0.2, 0.2]);
  const { data } = db.prepare('SELECT data FROM second_chances WHERE ply = 23').get() as { data: string };
  db.prepare('UPDATE second_chances SET data = ? WHERE ply = 23').run(JSON.stringify({ ...JSON.parse(data), replies: ['e4f3', 'd1f3', 'd8g5'] }));
  expect((await worths()).sort()).toEqual([0.2, 0.4]);
});

it('counts a missed chance to win something double, and a quiet better move once', async () => {
  const { c, db } = await scanned();
  db.prepare('UPDATE second_chances SET reach = 0.5, win_loss = 0.4').run();
  const { data } = db.prepare('SELECT data FROM second_chances WHERE ply = 23').get() as { data: string };
  // The knight on d5 can be taken. White moves the king instead, and the knight goes.
  const missed = (pv: string[]) => {
    const known = JSON.parse(data);
    const [best] = known.candidates;
    db.prepare('UPDATE second_chances SET data = ? WHERE ply = 23').run(JSON.stringify({
      ...known, side: 'white', san: 'Kd1', uci: 'e1d1', fenBefore: '4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1', fenAfter: '4k3/8/8/3n4/4P3/8/8/3K4 b - - 1 1',
      playedScore: { cp: -50 }, replies: ['d5f6', 'd1e2'], candidates: [{ ...best, uci: pv[0], score: { cp: 300 }, pv }],
    }));
  };
  const worths = async () => (await c.request('chances.keep', {})).positions.map((k) => k.worth).sort();
  missed(['e4d5', 'e8d7']);
  expect(await worths()).toEqual([0.2, 0.4]);
  missed(['e4e5', 'e8d7']);
  expect(await worths()).toEqual([0.2, 0.2]);
});

it('stops at the day\'s share of new positions unless the Player asks for more, and starts again the next day', async () => {
  const { app, c, db } = await scannedApart();
  const add = db.prepare('INSERT INTO second_chances SELECT ?, ?, ?, win_loss, reach, data FROM second_chances WHERE ply = 21');
  for (let i = 0; i < NEW_PER_DAY; i++) add.run(copyGame(db), 100 + i, `made up ${i}`);
  for (let i = 0; i < NEW_PER_DAY; i++) await c.request('chances.answer', { position: `made up ${i}`, uci: null });
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, newToday: NEW_PER_DAY, fresh: 2, due: 0 });
  expect((await c.request('chances.next', { more: true })).chance).not.toBeNull();
  app.clock.advance(DAY);
  expect(await c.request('chances.next', {})).toMatchObject({ newToday: 0, due: NEW_PER_DAY, chance: { tried: 0 } });
});

it('leaves out the sample game and other people\'s games', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'sample' WHERE id = 1").run();
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, scan: { total: 0, running: false } });
});

it('forgets a game\'s mistakes when it is deleted or the Player turns out to be the other side', async () => {
  const { app, c } = await scanned();
  const { position } = (await c.request('chances.next', {})).chance!;
  await c.request('games.setSide', { gameId: 1, playerSide: 'black' });
  await expect(c.request('chances.answer', { position, uci: null })).rejects.toThrow('no longer');
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(rows<{ ply: number }>(app, 'SELECT ply FROM second_chances').every((r) => r.ply % 2 === 0)).toBe(true);
  await c.request('games.delete', { gameId: 1 });
  expect(rows(app, 'SELECT * FROM second_chances')).toEqual([]);
  expect(rows(app, 'SELECT * FROM game_scans')).toEqual([]);
});

it('uses Maia-3 on this desktop to judge what is within reach', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const { temptingMoves } = app.app.context;
  vi.spyOn(temptingMoves, 'suggestMaia').mockResolvedValue({ moves: ['c1g5'], probabilities: new Map([['c1g5', 1]]) } as never);
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(rows<{ reach: number }>(app, 'SELECT reach FROM second_chances').every((r) => r.reach === 0)).toBe(true);
});

it('counts a sound move the Engine had no room to list, so the move that lost the game isn’t taken for too hard', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const { temptingMoves, desktopEngine } = app.app.context;
  // A level rook ending: nearly every rook move holds it, and trading the rooks loses it.
  const fen = '8/5p2/6k1/5r1p/R5pP/6P1/6K1/8 w - - 0 44';
  const { move } = await desktopEngine.grade(fen, 'a4f4');
  const listed = move.candidates.map((m) => m.uci);
  let unlisted = '';
  for (const uci of legalMoves(fen)) if (!unlisted && !listed.includes(uci) && isSoundGrade((await desktopEngine.grade(fen, uci)).move.grade)) unlisted = uci;
  expect(unlisted).not.toBe('');
  vi.spyOn(temptingMoves, 'suggestMaia').mockResolvedValue({ moves: [], probabilities: new Map([[unlisted, 0.8], ['a4f4', 0.15]]) });
  await c.request('games.importPgn', { playerSide: 'white', pgn: `[SetUp "1"]\n[FEN "${fen}"]\n\n44. Rf4 Rxf4 0-1` });
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(rows(app, 'SELECT ply, reach FROM second_chances')).toEqual([{ ply: 1, reach: 0.8 }]);
});

it('keeps a position open after a wrong move, until it is solved or shown', async () => {
  const { app, c } = await scannedApart();
  const { position } = (await c.request('chances.next', {})).chance!;
  const wrong = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', position)[0]!.data).uci;
  await c.request('chances.answer', { position, uci: wrong });
  // The screen was left or reloaded before the Player put it right.
  expect(await c.request('chances.next', {})).toMatchObject({ due: 1, chance: { position }, today: { tried: 1, found: 0 } });
  await c.request('chances.answer', { position, uci: null });
  const next = await c.request('chances.next', {});
  expect(next).toMatchObject({ due: 0, today: { tried: 1, found: 0 } });
  expect(next.chance!.position).not.toBe(position);
  const best = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', next.chance!.position)[0]!.data).candidates[0].uci;
  await c.request('chances.answer', { position: next.chance!.position, uci: best });
  expect((await c.request('chances.next', {})).today).toEqual({ tried: 2, found: 1, again: { tried: 0, found: 0 } });
});

it('counts a game imported from two places once', async () => {
  const { app, c, db } = await scanned();
  const columns = 'kind, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at, date_known';
  db.prepare(`UPDATE games SET date_known = 1 WHERE id = 1`).run();
  db.prepare(`INSERT INTO games (source, source_id, ${columns}) SELECT 'lichess', 'abc', ${columns} FROM games WHERE id = 1`).run();
  const next = await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(next).toMatchObject({ chance: { games: 1 }, scan: { done: 1, total: 1, running: false } });
  expect(rows(app, 'SELECT * FROM game_scans')).toHaveLength(1);
});

it('knows a mistake from any of the games that reached the position', async () => {
  const { app, c, db } = await scanned();
  const { position, ply } = (await c.request('chances.next', {})).chance!;
  const { data } = rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', position)[0]!;
  const older = { ...JSON.parse(data), uci: 'a2a3', replies: ['a7a6'] };
  db.prepare("INSERT INTO games SELECT 99, kind, source, 'older', pgn, start_fen, moves, white, black, player_side, result, opening, '2001-01-01T00:00:00.000Z', imported_at, date_known FROM games WHERE id = 1").run();
  db.prepare('INSERT INTO second_chances SELECT 99, ply, position, win_loss, reach, ? FROM second_chances WHERE ply = ?').run(JSON.stringify(older), ply);
  expect(await c.request('chances.answer', { position, uci: 'a2a3' })).toMatchObject({ repeated: true, replies: ['a7a6'] });
});

it('skips a game the Engine can\'t get through, says so, and tries it again later', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const sweep = vi.spyOn(app.app.context.desktopEngine, 'sweep').mockRejectedValue(new Error('no Engine'));
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, scan: { done: 0, total: 1, running: false, failed: 1 } });
  expect(sweep).toHaveBeenCalledTimes(1);
  sweep.mockRestore();
  app.clock.advance(11 * 60_000);
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(await c.request('chances.next', {})).toMatchObject({ scan: { done: 1, failed: 0 } });
});

it('refuses an answer without a move', async () => {
  const { c } = await scanned();
  const { position } = (await c.request('chances.next', {})).chance!;
  await expect(c.request('chances.answer', { position } as never)).rejects.toMatchObject({ code: 'bad-request' });
});

it('works on a desktop that ran the 0.6 test build, which had its own migrations in the same places', async () => {
  const { app, db } = await scanned();
  const counted = rows(app, 'SELECT * FROM games');
  db.exec('DROP TABLE game_scans; DROP TABLE second_chances; DROP TABLE chance_tries; DROP TABLE game_turns;');
  // That build had every migration up to the one that makes these tables again.
  db.prepare('UPDATE schema_version SET version = ?').run(MIGRATIONS.findLastIndex((sql) => sql.includes('CREATE TABLE IF NOT EXISTS game_scans')));
  openDb(app.dataDir).close();
  expect(rows(app, 'SELECT * FROM game_scans')).toEqual([]);
  expect(rows(app, 'SELECT * FROM games')).toEqual(counted);
  const c = await client(app);
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect((await c.request('chances.next', {})).fresh).toBe(2);
});

it('goes through one game from its worst moment on, and keeps back what it has just shown the answer to', async () => {
  const { app, c } = await scanned();
  const first = await c.request('chances.next', { gameId: 1 });
  // The other mistake is a move earlier, with the same answer, Ng5, so it isn't promised either.
  expect(first).toMatchObject({ fresh: 1, scan: { done: 1, total: 1, running: false }, chance: { ply: 23 } });
  const over = await c.request('chances.answer', { position: first.chance!.position, uci: null });
  expect(playLine(fenOf(first.chance!), over.solution!.best)[0]!.san).toBe('Ng5');
  for (const req of [{ gameId: 1 }, {}]) expect(await c.request('chances.next', req)).toMatchObject({ chance: null, fresh: 0, backIn: 1, today: { tried: 1, found: 0 } });
  app.clock.advance(DAY);
  const next = await c.request('chances.next', { position: first.chance!.position });
  expect(next).toMatchObject({ due: 1, fresh: 1, chance: { ply: 23 } });
  await c.request('chances.answer', { position: next.chance!.position, uci: null });
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, fresh: 0 });
});

it('has nothing to try in the sample game or a friend\'s', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'sample' WHERE id = 1").run();
  expect(await c.request('chances.next', { gameId: 1 })).toMatchObject({ chance: null, scan: { total: 0, running: false } });
  expect(rows(app, 'SELECT * FROM game_scans')).toEqual([]);
});

it('reads nothing more once the desktop is stopped while other work waits for the first games', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  let end!: () => void;
  vi.spyOn(app.app.context.desktopEngine, 'sweep').mockImplementation(() => new Promise((_, no) => { end = () => no(new Error('stopped')); }));
  await c.request('chances.next', {});
  const waiting = chancesFirst(app.app.context);
  await app.app.close();
  end();
  await expect(waiting).resolves.toBeUndefined();
});

it('goes on looking for positions before other work until three wait for the Player', async () => {
  const { app, c, db } = await scanned();
  // Two games looked through, two positions: that was the whole of a first evening.
  copyGame(db);
  const more = copyGame(db);
  db.prepare('DELETE FROM game_scans WHERE game_id = ?').run(more);
  let go!: () => void;
  const { sweep } = app.app.context.desktopEngine;
  vi.spyOn(app.app.context.desktopEngine, 'sweep').mockImplementation(async (...args) => { await new Promise<void>((r) => { go = r; }); return sweep.apply(app.app.context.desktopEngine, args); });
  await c.request('chances.next', {});
  let over = false;
  const first = chancesFirst(app.app.context).then(() => { over = true; });
  await new Promise((r) => setTimeout(r, 50));
  expect(over).toBe(false);
  go();
  await first;
});

it('doesn’t ask for a better move where the game’s own was a premove', async () => {
  const app = await instance();
  const c = await client(app);
  const { db, context } = app.app;
  const { moves, startFen } = await c.request('games.get', { gameId: 1 });
  // chess.com takes a tenth of a second for one: here the Player's 11th, 21 plies in.
  const clocks = playLine(startFen, moves).map((m, i) => `${m.san} {[%clk 0:0${i < 20 ? '9' : '8'}:59${i === 18 ? '' : i === 20 ? '.9' : ''}]}`);
  const pgn = clocks.map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(' ').replace(clocks[18]!, clocks[18]!.replace('0:09:59', '0:09:00'));
  db.prepare("UPDATE games SET source = 'chesscom', pgn = ? WHERE id = 1").run(`[TimeControl "600"]\n\n${pgn} *`);
  await c.request('chances.next', {});
  await scanIdle(context);
  expect(rows(app, 'SELECT ply, reach FROM second_chances WHERE reach = 0')).toEqual([{ ply: 21, reach: 0 }]);
  expect(await c.request('chances.next', {})).toMatchObject({ fresh: 1, chance: { ply: 23 } });
});

it('looks through the game the Player is waiting for before the others', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const order: number[] = [];
  const { desktopEngine } = app.app.context;
  vi.spyOn(desktopEngine, 'sweep').mockImplementation(async (moves) => {
    order.push(moves.length);
    await new Promise((r) => setTimeout(r, 50));
    return [];
  });
  const { moves } = await c.request('games.get', { gameId: 1 });
  const sans = playLine(INITIAL_FEN, moves).map((m) => m.san);
  const ids: number[] = [];
  for (const n of [10, 12, 14]) {
    const { game } = await c.request('games.importPgn', { pgn: `[White "Us"]\n[Black "Them ${n}"]\n[Result "1-0"]\n\n${sans.slice(0, n).join(' ')} 1-0`, playerSide: 'white' });
    ids.push(game.id);
  }
  await c.request('chances.next', {});
  expect((await c.request('chances.next', { gameId: ids[0]! })).scan).toMatchObject({ done: 0, total: 1, running: true });
  await scanIdle(app.app.context);
  expect(order).toHaveLength(4);
  expect(new Set(order).size).toBe(4);
  expect(order.indexOf(10)).toBeLessThanOrEqual(1);
});

it('grades the newest games ahead of their Review, after everything anybody waits for, and saves none', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const { desktopEngine } = app.app.context;
  vi.spyOn(desktopEngine, 'lanes').mockResolvedValue(2);
  const ahead: string[] = [];
  const analyse = desktopEngine.analyse.bind(desktopEngine);
  vi.spyOn(desktopEngine, 'analyse').mockImplementation((fen, lines, signal, waiting) => {
    if (waiting === 'nobody') ahead.push(fen);
    return analyse(fen, lines, signal, waiting);
  });
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  const { moves } = await c.request('games.get', { gameId: 1 });
  const fens = [INITIAL_FEN, ...playLine(INITIAL_FEN, moves).map((m) => m.fenAfter)];
  await vi.waitFor(() => expect(new Set(ahead)).toEqual(new Set([...ahead, ...fens])), { timeout: 30_000 });
  expect(rows(app, 'SELECT * FROM reviews')).toEqual([]);
  // A move of a game that is still played, which its Review will ask about.
  ahead.length = 0;
  await c.request('engine.grade', { fen: INITIAL_FEN, uci: 'h2h4', ahead: true });
  expect(ahead).toEqual([INITIAL_FEN, playUci(INITIAL_FEN, 'h2h4')!.fenAfter]);
  await c.request('engine.grade', { fen: INITIAL_FEN, uci: 'h2h4' });
  expect(ahead).toHaveLength(2);
});

it('grades the newest games again after a restart, once, when there is nothing left to look through', async () => {
  const app = await instance();
  const c = await client(app);
  const { db, context } = app.app;
  db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  db.prepare("INSERT INTO game_scans (game_id, scanned_at, decisions, mistakes, held) VALUES (1, ?, 9, 2, 0)").run(context.clock.now().toISOString());
  vi.spyOn(context.desktopEngine, 'lanes').mockResolvedValue(2);
  const graded = vi.spyOn(context.desktopEngine, 'gradeGame').mockResolvedValue([]);
  for (const _ of [1, 2]) expect((await c.request('chances.next', {})).scan).toMatchObject({ done: 1, running: false });
  const { moves } = await c.request('games.get', { gameId: 1 });
  await vi.waitFor(() => expect(graded.mock.calls).toEqual([[moves, INITIAL_FEN, undefined, context.stopping, 'nobody']]));
});

it('asks for a game’s other mistakes when the Player was told the better moves of its worst ones during the game', async () => {
  const { app, c, db } = await scanned();
  // The worst five are one mistake over and over, told each time. The better moves of the other two show in none of its lines, nor in each other's.
  const told = rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE ply = 21')[0]!.data;
  const mistake = JSON.parse(told) as { candidates: object[] };
  const other = (uci: string) => JSON.stringify({ ...mistake, candidates: [{ ...mistake.candidates[0], uci, pv: [uci] }] });
  db.prepare('DELETE FROM second_chances').run();
  for (let i = 1; i <= NEW_PER_DAY + 2; i++) {
    const position = `told-${i}`;
    db.prepare('INSERT INTO second_chances (game_id, ply, position, win_loss, reach, data) VALUES (1, ?, ?, ?, 1, ?)').run(100 + i, position, 1 - i / 10, i <= NEW_PER_DAY ? told : other(i % 2 ? 'h2h3' : 'g2g3'));
    if (i <= NEW_PER_DAY) db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated) VALUES (?, ?, NULL, NULL, 0, 0)').run(position, app.app.context.clock.now().toISOString());
  }
  expect(await c.request('chances.next', { gameId: 1 })).toMatchObject({ backIn: 1, today: { tried: 0 }, fresh: 2 });
  // Shown while trying the game, each keeps its place: no more are asked than the Player was promised.
  db.prepare('UPDATE chance_tries SET first = 1').run();
  expect(await c.request('chances.next', { gameId: 1 })).toMatchObject({ chance: null, fresh: 0 });
});

it('offers the biggest mistake while the rest of the game is still being looked through', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const { desktopEngine } = app.app.context;
  const grade = desktopEngine.grade.bind(desktopEngine);
  let go = (): void => undefined;
  const held = new Promise<void>((r) => (go = r));
  const asked: number[] = [];
  vi.spyOn(desktopEngine, 'grade').mockImplementation(async (fen, uci, ply, signal) => {
    asked.push(ply!);
    if (asked.length > 1) await held;
    return grade(fen, uci, ply, signal);
  });
  await c.request('chances.next', { gameId: 1 });
  await vi.waitFor(() => expect(asked).toHaveLength(2), { timeout: 30_000 });
  const early = await c.request('chances.next', { gameId: 1 });
  expect(early).toMatchObject({ fresh: 1, scan: { done: 0, total: 1, running: true }, chance: { ply: asked[0]! } });
  // The game doesn't count as looked through yet, so a restart here would look again.
  expect(rows(app, 'SELECT * FROM game_scans')).toEqual([]);
  go();
  await scanIdle(app.app.context);
  const saved = rows<{ ply: number; win_loss: number }>(app, 'SELECT ply, win_loss FROM second_chances ORDER BY win_loss DESC');
  expect(saved.map((r) => r.ply).sort()).toEqual([21, 23]);
  expect(saved[0]!.ply).toBe(asked[0]);
  expect(await c.request('chances.next', { gameId: 1 })).toMatchObject({ fresh: 1, scan: { done: 1, running: false } });
});

it('saves nothing for a side the Player turned out not to have, even halfway through the game', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const { desktopEngine } = app.app.context;
  const grade = desktopEngine.grade.bind(desktopEngine);
  let changed = false;
  vi.spyOn(desktopEngine, 'grade').mockImplementation(async (...args) => {
    if (!changed) {
      changed = true;
      await c.request('games.setSide', { gameId: 1, playerSide: 'black' });
    }
    return grade(...args);
  });
  await c.request('chances.next', { gameId: 1 });
  await vi.waitFor(() => expect(changed).toBe(true));
  await scanIdle(app.app.context);
  expect(rows(app, "SELECT * FROM second_chances")).toEqual([]);
  expect(rows(app, 'SELECT * FROM game_scans')).toEqual([]);
});

it('waits a day with a mistake whose answer the Player has read in the Review', async () => {
  const { app, c } = await scannedApart();
  const position = rows<{ position: string }>(app, 'SELECT position FROM second_chances WHERE ply = 21')[0]!.position;
  await c.request('chances.seen', { gameId: 2, ply: 21 });
  expect(rows(app, 'SELECT * FROM chance_tries')).toEqual([]);
  await reviewed(c, 2);
  await c.request('chances.seen', { gameId: 2, ply: 21 });
  await c.request('chances.seen', { gameId: 2, ply: 21 });
  // The opponent's move and a sound one of the Player's are no mistakes to try again.
  await c.request('chances.seen', { gameId: 2, ply: 22 });
  await c.request('chances.seen', { gameId: 2, ply: 1 });
  expect(rows(app, 'SELECT position, grade, first FROM chance_tries')).toEqual([{ position, grade: null, first: 0 }]);
  expect(await c.request('chances.next', {})).toMatchObject({ fresh: 1, newToday: 0, backIn: 1, today: { tried: 0 }, chance: { ply: 23 } });
  // Read again on the day it is due, it waits once more; found at once on a later day, it counts.
  app.clock.advance(DAY);
  expect(await c.request('chances.next', { position })).toMatchObject({ due: 1, chance: { position, tried: 0 } });
  await c.request('chances.seen', { gameId: 2, ply: 21 });
  expect(await c.request('chances.next', {})).toMatchObject({ due: 0 });
  app.clock.advance(DAY);
  const best = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE ply = 21')[0]!.data).candidates[0].uci;
  await c.request('chances.answer', { position, uci: best });
  expect(await c.request('chances.next', {})).toMatchObject({ backIn: 3 });
});

it('says what the Coach wrote about the move once the game has its Review, with no new Coach call', async () => {
  const { app, c } = await scanned();
  const { chance } = await c.request('chances.next', { gameId: 1 });
  const { position } = chance!;
  expect((await c.request('chances.answer', { position, uci: null })).solution).not.toHaveProperty('explained');
  const review = await reviewed(c, 1);
  const calls = rows(app, 'SELECT * FROM coach_calls').length;
  const { explanation } = review.moments.find((m) => m.ply === chance!.ply)!;
  const tried = await c.request('chances.answer', { position, uci: (await c.request('games.get', { gameId: 1 })).moves[chance!.ply - 1]! });
  // Not while the position is still open: the Coach names the better move.
  expect(tried.solution).toBeNull();
  expect((await c.request('chances.answer', { position, uci: null })).solution).toMatchObject({ explained: explanation });
  expect(rows(app, 'SELECT * FROM coach_calls')).toHaveLength(calls);
});

it('opens the position the menu showed, unless it was tried since', async () => {
  const { app, c } = await scannedApart();
  const top = (await c.request('chances.next', {})).chance!.position;
  const other = rows<{ position: string }>(app, 'SELECT position FROM second_chances').map((r) => r.position).find((p) => p !== top)!;
  expect((await c.request('chances.next', { position: other })).chance!.position).toBe(other);
  await c.request('chances.answer', { position: other, uci: null });
  expect((await c.request('chances.next', { position: other })).chance!.position).toBe(top);
});

it('gives a device what it needs to go on alone: the same choice, and the same answers', async () => {
  const { app, c } = await scanned();
  const { positions, ...rest } = await c.request('chances.keep', {});
  const next = await c.request('chances.next', {});
  expect(rest).toEqual({ now: app.clock.now().getTime(), games: 1, everTried: 0 });
  const waiting = positions.map((k) => ({ ...k, position: k.chance.position, game: k.chance.gameId, ply: k.chance.ply, times: k.chance.games, inReach: true }));
  expect(chooseToday(waiting, rest.now).next!.chance).toEqual(next.chance);
  expect(positions.map((k) => k.chance.ply).sort()).toEqual([21, 23]);
  let searched = 0;
  for (const { chance, mistakes } of positions) {
    const fen = fenOf(chance);
    const known = [mistakes[0]!.uci, ...mistakes[0]!.candidates.map((m) => m.uci)];
    for (const uci of [null, ...known, ...legalMoves(fen).filter((m) => !known.includes(m)).slice(0, 4)]) {
      const mistake = mistakeFor(mistakes, uci);
      const ready = uci === null ? null : alreadyGraded(mistake, uci);
      if (uci && !ready) searched++;
      const tried = uci === null ? null : ready ?? gradeTried(mistake, uci, await c.request('engine.analyse', { fen: playUci(fen, uci)!.fenAfter }));
      app.app.db.exec('DELETE FROM chance_tries');
      const why = await reasonsFor((f, multiPv) => app.app.context.desktopEngine.analyse(f, multiPv), mistake, tried);
      const here = answerTo(mistake, tried, [], rest.now, why).answer;
      const desktop = await c.request('chances.answer', { position: chance.position, uci });
      // The line after a move the Engine listed comes from the search before it, so it can go on differently.
      const listed = !!ready && uci !== mistake.uci;
      expect(listed ? { ...here, replies: [], open: undefined, further: {} } : here).toEqual(listed ? { ...desktop, replies: [], open: undefined, further: {} } : desktop);
      expect(playLine(tried?.move.fenAfter ?? fen, here.replies)).toHaveLength(here.replies.length);
    }
  }
  expect(searched).toBe(8);
});

it('keeps a week of new positions and everything started on, and not what is done with', async () => {
  const { app, c, db } = await scannedApart();
  const add = db.prepare('INSERT INTO second_chances SELECT ?, ?, ?, win_loss, reach, data FROM second_chances WHERE ply = 21');
  for (let i = 0; i < 40; i++) add.run(copyGame(db), 100 + i, `made up ${i}`);
  expect((await c.request('chances.keep', {})).positions).toHaveLength(7 * NEW_PER_DAY);
  await c.request('chances.answer', { position: 'made up 39', uci: null });
  const { chance } = await c.request('chances.next', {});
  const best = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', chance!.position)[0]!.data).candidates[0].uci as string;
  for (const days of [0, 3, 10]) {
    app.clock.advance(days * DAY);
    await c.request('chances.answer', { position: chance!.position, uci: best });
  }
  const today = await c.request('chances.keep', {});
  expect(today.positions.map((k) => k.tries.length).filter(Boolean).sort()).toEqual([1, 3]);
  app.clock.advance(DAY);
  expect((await c.request('chances.keep', {})).positions.map((k) => k.chance.position)).not.toContain(chance!.position);
});

it('takes in tries made away in the order they were made, once each, and grades them itself', async () => {
  const { app, c } = await scanned();
  const [a, b] = (await c.request('chances.keep', {})).positions.map((k) => ({ position: k.chance.position, best: k.mistakes[0]!.candidates[0]!.uci, game: k.mistakes[0]!.uci }));
  const start = app.clock.now().getTime();
  const at = (minutes: number) => start + minutes * 60_000;
  app.clock.advance(120 * 60_000);
  // On the desktop meanwhile, at once right; but away the Player had missed it an hour before.
  await c.request('chances.answer', { position: a!.position, uci: a!.best });
  expect(await c.request('chances.next', {})).toMatchObject({ backIn: 3, today: { tried: 1, found: 1 } });
  const missed = { position: a!.position, uci: a!.game, at: at(60) };
  await c.request('chances.answer', missed);
  await c.request('chances.answer', missed);
  expect(rows(app, 'SELECT at, uci, grade, first, repeated FROM chance_tries ORDER BY id')).toMatchObject([
    { uci: a!.best, first: 1 },
    { uci: a!.game, at: new Date(at(60)).toISOString(), first: 1, repeated: 1 },
  ]);
  expect(await c.request('chances.next', {})).toMatchObject({ backIn: 1, today: { tried: 1, found: 0 } });
  // A device whose clock runs ahead can't try something tomorrow.
  await c.request('chances.answer', { position: b!.position, uci: b!.best, at: at(9999) });
  expect(rows(app, 'SELECT at FROM chance_tries WHERE position = ?', b!.position)).toEqual([{ at: app.clock.now().toISOString() }]);
  await expect(c.request('chances.answer', { position: b!.position, uci: b!.best, at: Number.NaN })).rejects.toThrow('not a time');
});

it('counts no try or answer read that the desktop finds on waking, hours after its Player went on', async () => {
  const { app, c } = await scanned();
  await reviewed(c, 1);
  const { chance } = await c.request('chances.next', {});
  await sentAsleep(app, 'chances.answer', { position: chance!.position, uci: null });
  await sentAsleep(app, 'chances.seen', { gameId: 1, ply: 23 });
  // Grading takes a moment; the same request again is answered after it.
  await c.request('chances.next', {});
  await new Promise((r) => setTimeout(r, 300));
  expect(rows(app, 'SELECT * FROM chance_tries')).toEqual([]);
});

it('takes in an answer read away at its own time, once, before the tries made after it', async () => {
  const { app, c } = await scanned();
  await reviewed(c, 1);
  const { position } = rows<{ position: string }>(app, 'SELECT position FROM second_chances WHERE ply = 21')[0]!;
  const best = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE ply = 21')[0]!.data).candidates[0].uci;
  const at = app.clock.now().getTime();
  app.clock.advance(3 * 3_600_000);
  for (let i = 0; i < 2; i++) await c.request('chances.seen', { gameId: 1, ply: 21, at });
  await c.request('chances.answer', { position, uci: best, at: at + 60_000 });
  expect(rows(app, 'SELECT at, first FROM chance_tries ORDER BY at')).toEqual([
    { at: new Date(at).toISOString(), first: 0 },
    { at: new Date(at + 60_000).toISOString(), first: 0 },
  ]);
  await expect(c.request('chances.seen', { gameId: 1, ply: 21, at: Number.NaN })).rejects.toThrow('not a time');
});

it('keeps what the Player expected the opponent to answer, and says no to a good answer only when it isn\'t one', async () => {
  const { app, c, db } = await scanned();
  const { chance } = await c.request('chances.next', {});
  expect(chance!.asksReply).toBe(true);
  const { position } = chance!;
  const known = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', position)[0]!.data);
  const graded = [];
  for (const reply of legalMoves(known.fenAfter)) graded.push((await c.request('engine.grade', { fen: known.fenAfter, uci: reply, ply: known.ply + 1 })).move);
  const best = graded.find((m) => m.uci === known.replies[0])!;
  const good = graded.find((m) => m.grade === 'Good');
  const bad = graded.find((m) => m.grade === 'Blunder')!;
  const look = { moveMs: 4000.4, replyMs: 2500 };
  for (const m of [best, good, bad]) {
    if (m) expect(await c.request('chances.answer', { position, uci: known.uci, look: { ...look, reply: m.uci } })).toMatchObject({ sound: false, solution: null, expected: { uci: m.uci, san: m.san, grade: m.grade } });
  }
  expect(await c.request('chances.answer', { position, uci: null })).not.toHaveProperty('expected');
  const stored = rows(app, 'SELECT uci, reply, reply_good, move_ms, reply_ms FROM chance_tries ORDER BY id');
  expect(stored[0]).toEqual({ uci: known.uci, reply: best.uci, reply_good: 1, move_ms: 4000, reply_ms: 2500 });
  expect(stored.at(-2)).toMatchObject({ reply: bad.uci, reply_good: 0 });
  expect(stored.at(-1)).toEqual({ uci: null, reply: null, reply_good: null, move_ms: null, reply_ms: null });
  for (const wrong of [{ ...look, reply: 'the best one' }, { ...look, reply: best.uci, moveMs: -1 }]) {
    await expect(c.request('chances.answer', { position, uci: known.uci, look: wrong as never })).rejects.toMatchObject({ code: 'bad-request' });
  }
  // An answer that isn't legal after the move, from a device that got them mixed up, leaves the try as it is.
  expect(await c.request('chances.answer', { position, uci: known.uci, look: { ...look, reply: 'a2a3' } })).not.toHaveProperty('expected');

  // Twenty good answers in a row: from now on it is asked in one position out of four, here and away.
  db.exec('DELETE FROM chance_tries');
  const add = db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, reply, reply_good) VALUES (?, '2025-12-01T10:00:00.000Z', 'e2e4', 'Best', 1, 0, 'e7e5', 1)");
  for (let i = 0; i < 21; i++) add.run(`made up ${i}`);
  expect((await c.request('chances.next', {})).chance!.asksReply).toBe(false);
  expect((await c.request('chances.keep', {})).positions.map((k) => k.chance.asksReply)).toEqual([false, false]);
  for (let i = 0; i < 2; i++) add.run(`made up again ${i}`);
  expect((await c.request('chances.keep', {})).positions.map((k) => k.chance.asksReply)).toEqual([false, true]);
});

it('searches the expected answer while it still works out the reasons', async () => {
  const { app, c } = await scanned();
  const { position } = (await c.request('chances.next', {})).chance!;
  const known = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE position = ?', position)[0]!.data);
  const engine = app.app.context.desktopEngine;
  const reply = playUci(known.fenAfter, legalMoves(known.fenAfter).find((m) => m !== known.replies[0])!)!;
  const search = engine.analyse.bind(engine);
  // The reasons' searches wait until the answer's own has started: one after the other, that never comes.
  let started = () => {};
  const asked = new Promise<void>((resolve) => (started = resolve));
  let held = 0;
  vi.spyOn(engine, 'analyse').mockImplementation(async (fen, ...rest) => {
    if (fen === reply.fenAfter) started();
    else if (fen !== known.fenAfter) {
      held++;
      await asked;
    }
    const found = await search(fen, ...rest);
    // One that the Engine lists needs no search.
    return fen === known.fenAfter ? { ...found, lines: found.lines.filter((l) => l.pv[0] !== reply.uci) } : found;
  });
  const look = { moveMs: 1, replyMs: 1, reply: reply.uci };
  expect((await c.request('chances.answer', { position, uci: known.uci, look })).expected).toMatchObject({ uci: reply.uci });
  expect(held).toBeGreaterThan(0);
});

it('asks everyone at first, and goes back to always asking once answers go wrong again', () => {
  const answers = (good: number, bad: number) => [...Array<boolean>(bad).fill(false), ...Array<boolean>(good).fill(true)];
  const turns = [1, 2, 3, 4, 5, 6, 7, 8];
  expect(turns.every((t) => asksReply([], t))).toBe(true);
  expect(turns.every((t) => asksReply(answers(19, 0), t))).toBe(true);
  expect(turns.filter((t) => asksReply(answers(18, 2), t))).toEqual([4, 8]);
  expect(turns.every((t) => asksReply(answers(40, 3), t))).toBe(true);
});

it('tells every device when the second chances changed', async () => {
  const { app, c } = await scanned();
  const events: string[] = [];
  const { broadcast } = app.app.context;
  app.app.context.broadcast = (e) => (events.push(e.kind), broadcast(e));
  const { chance } = await c.request('chances.next', {});
  await c.request('chances.answer', { position: chance!.position, uci: null, at: 1_000_000_000_000 });
  await c.request('chances.answer', { position: chance!.position, uci: null, at: 1_000_000_000_000 });
  expect(events.filter((kind) => kind === 'chances')).toHaveLength(1);
});

/** Maia-3 as if it were on this desktop: six players in ten make `usual` where it is legal, the others the game's own move. */
async function withMaia(usual: (fen: string) => string | undefined) {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const { moves: game } = await c.request('games.get', { gameId: 1 });
  const { temptingMoves } = app.app.context;
  vi.spyOn(temptingMoves, 'status').mockReturnValue({ source: 'maia', model: 'ready', detail: '' });
  vi.spyOn(temptingMoves, 'suggestMaia').mockImplementation(async ({ startFen, moves }) => {
    // Nothing on the two mistakes of this game: how many would find those is another question.
    if (moves.length === 20 || moves.length === 22) return undefined;
    const fen = playLine(startFen, moves).at(-1)?.fenAfter ?? startFen;
    const uci = usual(fen);
    return { moves: [], probabilities: new Map(uci && uci !== game[moves.length] ? [[uci, 0.6], [game[moves.length]!, 0.4]] : []) };
  });
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  return { app, c, db: app.app.db };
}

/** The queen or a rook to a square where it can be taken for nothing, if there is one. */
const queenAway = (fen: string) => legalMoves(fen).find((uci) => {
  const after = playUci(fen, uci)!.fenAfter;
  return /^[a-h][1-8]/.test(uci) && playLine(fen, [uci])[0]!.san.startsWith('Q') && legalMoves(after).some((r) => r.slice(2, 4) === uci.slice(2, 4));
});

it('finds where the Player held and many go wrong, says so only afterwards, and doesn\'t bring it back', async () => {
  const { app, c, db } = await withMaia(queenAway);
  const held = rows<{ position: string; ply: number; data: string }>(app, 'SELECT * FROM second_chances').filter((r) => JSON.parse(r.data).held);
  expect(held.length).toBeGreaterThan(0);
  expect(held.length).toBeLessThanOrEqual(2);
  expect(rows(app, 'SELECT mistakes, held FROM game_scans')).toEqual([{ mistakes: 2, held: held.length }]);
  const { moves } = await c.request('games.get', { gameId: 1 });
  const { position, ply, data } = held[0]!;
  const known = JSON.parse(data);
  expect(known.uci).toBe(moves[ply - 1]);
  // The question looks the same as for a mistake.
  // Its turn comes within three days, and until then a mistake is on the board.
  let chance = (await c.request('chances.next', { position })).chance!;
  for (let day = 0; day < 2 && chance.position !== position; day++) {
    app.clock.advance(DAY);
    chance = (await c.request('chances.next', { position })).chance!;
  }
  expect(chance.position).toBe(position);
  const other = (await c.request('chances.next', { position: rows<{ position: string }>(app, 'SELECT position FROM second_chances WHERE ply = 21')[0]!.position })).chance!;
  expect(Object.keys(chance)).toEqual(Object.keys(other));
  const { position: _p, ply: _y, moves: _m, ...same } = other;
  expect(chance).toMatchObject(same);
  // Before one game's Review only its mistakes are offered: of these two one, as they have the same answer.
  expect(await c.request('chances.next', { gameId: 1 })).toMatchObject({ fresh: 1, chance: { ply: 23 } });
  const wrong = await c.request('chances.answer', { position, uci: known.held.trap.move.uci });
  expect(wrong).toMatchObject({ sound: false, repeated: false, solution: null });
  db.exec('DELETE FROM chance_tries');
  const right = await c.request('chances.answer', { position, uci: known.uci });
  expect(right).toMatchObject({ sound: true, repeated: true, solution: { done: true, held: { trap: { move: { uci: known.held.trap.move.uci } } } } });
  expect(right.solution!.held!.danger).toBeGreaterThanOrEqual(0.35);
  expect(await c.request('chances.next', {})).toMatchObject({ backIn: null, today: { tried: 1, found: 1 } });
  expect(rows(app, 'SELECT DISTINCT held, rules FROM chance_tries')).toEqual([{ held: 1, rules: CHANCE_RULES }]);
});

it('names the hardest move the Player got right once in a Review, from what it found already, and keeps it for another day', async () => {
  const { app, c, db } = await withMaia(queenAway);
  await expect(c.request('review.held', { gameId: 1 })).rejects.toMatchObject({ code: 'not-found' });
  await reviewed(c, 1);
  const calls = rows(app, 'SELECT id FROM coach_calls');
  const swept = vi.spyOn(app.app.context.desktopEngine, 'sweep');
  const { held } = await c.request('review.held', { gameId: 1 });
  const known = rows<{ ply: number; position: string; data: string }>(app, 'SELECT * FROM second_chances').map((r) => ({ ...r, ...JSON.parse(r.data) })).filter((r) => r.held);
  const hardest = known.sort((a, b) => b.held.danger - a.held.danger)[0]!;
  expect(held).toMatchObject({ ply: hardest.ply, danger: hardest.held.danger, trap: { move: { uci: hardest.held.trap.move.uci } } });
  expect(held!.danger).toBeGreaterThanOrEqual(0.5);
  expect(held!.ply).toBeGreaterThanOrEqual(11);
  expect(swept).not.toHaveBeenCalled();
  // Told about it in the Review, the Player isn't asked for it as new today, only from tomorrow on.
  await c.request('chances.seen', { gameId: 1, ply: held!.ply });
  await c.request('chances.seen', { gameId: 1, ply: held!.ply });
  expect(rows(app, 'SELECT position, grade, first, held FROM chance_tries')).toEqual([{ position: hardest.position, grade: null, first: 0, held: 1 }]);
  expect((await c.request('chances.next', { position: hardest.position, more: true })).chance!.position).not.toBe(hardest.position);
  app.clock.advance(DAY);
  expect((await c.request('chances.next', { position: hardest.position })).chance!.position).toBe(hardest.position);
  // Held again, it is over.
  expect(await c.request('chances.answer', { position: hardest.position, uci: hardest.uci })).toMatchObject({ sound: true, solution: { done: true } });
  // Where fewer than about half go wrong, the Review says nothing.
  const under = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances WHERE ply = ?', hardest.ply)[0]!.data);
  db.prepare("DELETE FROM second_chances WHERE json_extract(data, '$.held') IS NOT NULL AND ply <> ?").run(hardest.ply);
  db.prepare('UPDATE second_chances SET data = ? WHERE ply = ?').run(JSON.stringify({ ...under, held: { ...under.held, danger: 0.49 } }), hardest.ply);
  expect(await c.request('review.held', { gameId: 1 })).toEqual({ held: null });
  expect(rows(app, 'SELECT id FROM coach_calls')).toEqual(calls);
});

it('looks through the game of an open Review first, and says nothing about someone else\'s game or without Maia-3', async () => {
  const { app, c, db } = await withMaia(queenAway);
  await reviewed(c, 1);
  const before = await c.request('review.held', { gameId: 1 });
  db.exec('DELETE FROM second_chances; DELETE FROM game_scans');
  expect(await c.request('review.held', { gameId: 1 })).toEqual(before);
  expect(rows(app, 'SELECT game_id FROM game_scans')).toEqual([{ game_id: 1 }]);
  db.prepare("UPDATE games SET source = 'sample' WHERE id = 1").run();
  expect(await c.request('review.held', { gameId: 1 })).toEqual({ held: null });
  db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  vi.spyOn(app.app.context.temptingMoves, 'status').mockReturnValue({ source: 'off', model: 'off', detail: '' });
  expect(await c.request('review.held', { gameId: 1 })).toEqual({ held: null });
});

it('finds none where players do as well as the Engine, and looks again once Maia-3 is here', async () => {
  const { app } = await withMaia(() => undefined);
  expect(rows(app, 'SELECT held FROM game_scans')).toEqual([{ held: 0 }]);
  const without = await scanned();
  expect(rows(without.app, 'SELECT held FROM game_scans')).toEqual([{ held: null }]);
  const { temptingMoves } = without.app.app.context;
  vi.spyOn(temptingMoves, 'status').mockReturnValue({ source: 'maia', model: 'ready', detail: '' });
  vi.spyOn(temptingMoves, 'suggestMaia').mockResolvedValue({ moves: [], probabilities: new Map() });
  await without.c.request('chances.next', {});
  await scanIdle(without.app.app.context);
  expect(rows(without.app, 'SELECT mistakes, held FROM game_scans')).toEqual([{ mistakes: 2, held: 0 }]);
});

it('says how common a mistake is only once the position is over', async () => {
  const { app, c } = await scanned();
  const { chance } = await c.request('chances.next', {});
  const { position, ply } = chance!;
  const { moves } = await c.request('games.get', { gameId: 1 });
  const game = moves[ply - 1]!;
  const sound = JSON.parse(rows<{ data: string }>(app, 'SELECT data FROM second_chances')[0]!.data).candidates;
  expect(sound.length).toBeGreaterThan(0);
  const maia = vi.spyOn(app.app.context.temptingMoves, 'suggestMaia').mockResolvedValue({ moves: [], probabilities: new Map([[game, 0.7], ['a2a3', 0.02]]) });
  const wrong = await c.request('chances.answer', { position, uci: game });
  expect(wrong).toMatchObject({ sound: false, solution: null });
  expect(maia).not.toHaveBeenCalled();
  const shown = await c.request('chances.answer', { position, uci: null });
  expect(shown.solution!.common).toBe(1);
  maia.mockResolvedValue({ moves: [], probabilities: new Map([[game, 0.2], [shown.solution!.best[0]!, 0.8]]) });
  expect((await c.request('chances.answer', { position, uci: shown.solution!.best[0]! })).solution).not.toHaveProperty('common');
});

it('asks about the move that let the opponent repeat a won position, and says so in the Review too', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  // A queen up, White lets the position after 4… a6 come back a third time with 8… Nc6.
  const { game } = await c.request('games.importPgn', { playerSide: 'white', pgn: '[White "Alex"]\n[Black "Sam"]\n\n1. e4 e5 2. Qh5 Qg5 3. Qxg5 Nc6 4. Nf3 a6 5. Ng1 Nb8 6. Nf3 Nc6 7. Ng1 Nb8 8. Nf3 Nc6 1/2-1/2' });
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  const [row] = rows(app, 'SELECT position FROM second_chances WHERE game_id = ? AND ply = 15', game.id);
  const again = await c.request('chances.answer', { position: row!.position as string, uci: 'g1f3' });
  expect(again).toMatchObject({ sound: false, repeated: true, replies: ['b8c6'], move: { grade: 'Blunder', repeats: 'b8c6' } });
  const review = await c.request('review.start', { gameId: game.id });
  expect(review.moments.map((m) => m.ply)).toContain(15);
  expect(wonButNotWon(await c.request('games.get', { gameId: game.id }), review)).toMatchObject({ byMove: true, text: expect.stringContaining('three times') });
  await c.request('coach.ask', { job: 'why', fen: review.moves[14]!.fenBefore, moveUci: 'g1f3', recentMoves: review.moves.slice(0, 14).map((m) => m.san), gameId: game.id, playerSide: 'white', question: 'Why?' });
  expect(app.coach.lastBrief!.move?.draw).toMatch(/^Nf3 lets Black repeat the position a third time with Nc6, which is a draw\./);
});

it('has the Coach’s words written before the Player needs them, and gives them only with the verdict', async () => {
  const engineStarter = async () => Object.assign(await createNodeEngine(1), { lanes: 2 });
  const { app, c } = await scanned({ engineStarter });
  const calls = () => rows(app, "SELECT * FROM coach_calls WHERE job = 'try'").length;
  const at = (ply: number) => rows<{ position: string; data: string }>(app, 'SELECT * FROM second_chances WHERE ply = ?', ply)[0]!;
  // The best move of the other one takes a bishop, and its mistake gives one away: the app says that itself.
  const plain = at(21);
  for (const uci of [null, JSON.parse(plain.data).uci]) await c.request('chances.ahead', { position: plain.position, uci });
  expect(calls()).toBe(0);
  const { position, data } = at(23);
  const mistake = JSON.parse(data);
  app.coach.script({ kind: 'reply', reply: { text: 'It opens the way for your bishop.' } });
  expect(await c.request('chances.ahead', { position, uci: null })).toEqual({});
  app.coach.script({ kind: 'reply', reply: { text: 'It leaves your king in the open.' } });
  expect(await c.request('chances.ahead', { position, uci: mistake.uci })).toEqual({});
  expect(calls()).toBe(2);

  const failed = await c.request('chances.answer', { position, uci: mistake.uci });
  expect(failed).toMatchObject({ said: 'It leaves your king in the open.', solution: null });
  expect(JSON.stringify(failed)).not.toContain('your bishop');
  expect(await c.request('chances.answer', { position, uci: null })).toMatchObject({ move: null, solution: { said: 'It opens the way for your bishop.' } });
  expect(await c.request('chances.answer', { position, uci: mistake.candidates[0].uci })).toMatchObject({ said: 'It opens the way for your bishop.' });
  // Asked for once more, on this day or another, they are there.
  await c.request('chances.ahead', { position, uci: null });
  expect(calls()).toBe(2);
  // A model that doesn't speak here isn't asked, and what the other said is gone with it.
  await c.request('settings.update', { quality: 'balanced' });
  await c.request('chances.ahead', { position, uci: null });
  expect(calls()).toBe(2);
  expect((await c.request('chances.answer', { position, uci: null })).solution).not.toHaveProperty('said');
});
