import { expect, it, vi } from 'vitest';
import { INITIAL_FEN, legalMoves, playLine, playSan, positionKey } from '@chess-coach/shared/chess';
import type { PracticeAttempt, PracticeTurn } from '@chess-coach/shared/protocol';
import { gradeFromAnalyses, type GradedMove } from '@chess-coach/shared/analysis';
import { searchesDisagree } from '../src/practice-check.ts';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { getGame, importSiteGame } from '../src/games.ts';
import { updateProfile } from '../src/profile.ts';
import { SEED_GAME_PGN } from '../src/verify/seed.ts';
import { client, instance, rows } from './helpers.ts';

const DAY = 86_400_000;
const pgn = (moves: string) => `[Event "Finished game"]\n[White "Us"]\n[Black "Them"]\n[Result "1-0"]\n\n${moves} 1-0`;
const first = pgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Bc5 5. O-O');
const another = pgn('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7 5. e3');
const attempt = ({ gameId, ply, followUpOf }: PracticeTurn, first: string, reply: string | null, final = first): PracticeAttempt =>
  ({ gameId, ply, followUpOf, first, reply, final });

/** Exercise grading on a particular board independently of the picker. */
function offer(app: Awaited<ReturnType<typeof instance>>, gameId: number, ply: number) {
  const db = app.app.db;
  const game = getGame(db, gameId);
  const key = positionKey(playLine(game.startFen, game.moves.slice(0, ply - 1)).at(-1)!.fenAfter);
  db.prepare('INSERT OR REPLACE INTO practice_offers(position, game_id, ply) VALUES (?, ?, ?)').run(key, gameId, ply);
}

/** Split a forecast between a listed error, an unlisted move and the top move. */
function forecast({ fenBefore, candidates }: GradedMove, error: number, unlisted: number) {
  const other = legalMoves(fenBefore).find((uci) => !candidates.some((c) => c.uci === uci))!;
  const probabilities = new Map([
    [candidates.at(-1)!.uci, error], [other, unlisted], [candidates[0]!.uci, 1 - error - unlisted],
  ]);
  return { moves: [...probabilities.keys()], probabilities };
}

it('starts blind after a capture, no search or prediction, then checks three decisions from one root', async () => {
  const app = await instance();
  const c = await client(app);
  const { desktopEngine, temptingMoves } = app.app.context;
  const analyse = vi.spyOn(desktopEngine, 'analyse');
  const remote = vi.spyOn(temptingMoves, 'suggest');
  const local = vi.spyOn(temptingMoves, 'suggestMaia');
  const before = await c.request('profile.get', {});
  const { turn, record } = await c.request('practice.next', {});
  const game = await c.request('games.get', { gameId: 1 });
  expect(turn).toEqual({ gameId: 1, ply: 11, followUpOf: null, sample: false, startFen: game.startFen, moves: game.moves.slice(0, 10) });
  expect(record.considered).toBe(0);
  expect(analyse).not.toHaveBeenCalled();
  // A change from a poor move to a near tie, including a reply outside the top lines.
  const decision = await c.request('practice.check', attempt(turn!, 'd1d4', 'a7a6', 'c3d4'));
  expect(decision.first.san).toBe('Qxd4');
  expect(decision.reply?.san).toBe('a6');
  expect(decision.revised?.san).toBe('cxd4');
  expect(decision.played).toEqual(['c3d4', 'c5b4']);
  const root = playLine(game.startFen, turn!.moves).at(-1)!.fenAfter;
  expect(analyse.mock.calls.filter(([fen]) => fen === root)).toHaveLength(1);
  expect(analyse.mock.calls.length).toBeLessThanOrEqual(4);
  expect(analyse.mock.calls.every(([, pv]) => pv === undefined)).toBe(true);
  for (const m of [decision.first, decision.reply!, decision.revised!]) {
    expect(m.line[0]).toBe(m.uci);
    expect(playLine(m.fenBefore, m.line)).toHaveLength(m.line.length);
  }
  expect(remote).not.toHaveBeenCalled();
  expect(local).not.toHaveBeenCalled();
  expect(rows(app, 'SELECT * FROM coach_calls')).toEqual([]);
  expect(rows(app, 'SELECT * FROM reviews')).toEqual([]);
  expect(await c.request('profile.get', {})).toEqual(before);
});

it('gives unlisted moves half weight only in selection and keeps the Review intact', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('profile.update', { levelFromGames: true });
  const { game } = await c.request('games.importPgn', {
    pgn: SEED_GAME_PGN.replace('Rated Classical', 'Rated Blitz'), playerSide: 'white',
  });
  const gameId = game.id;
  const review = await c.request('review.start', { gameId });
  const calls = rows(app, 'SELECT job FROM coach_calls');
  const { desktopEngine, temptingMoves } = app.app.context;
  const analyse = vi.spyOn(desktopEngine, 'analyse');
  const remote = vi.spyOn(temptingMoves, 'suggest');
  const local = vi.spyOn(temptingMoves, 'suggestMaia');
  const fallback = await c.request('practice.next', {});
  expect(local).not.toHaveBeenCalled();
  vi.spyOn(temptingMoves, 'status').mockReturnValue({ source: 'maia', model: 'ready', detail: '' });
  app.app.db.exec('DELETE FROM practice_offers');
  local.mockResolvedValueOnce(undefined);
  expect(await c.request('practice.next', {})).toEqual(fallback);
  expect(local).toHaveBeenCalledOnce();
  app.app.db.exec('DELETE FROM practice_offers');
  local.mockClear();
  // In shortlist order, listed errors favour the first and full weight
  // favours the last two. Half weight gives 8, 10, 10, 9 over 32.
  const weights = [[1 / 4, 0], [1 / 8, 3 / 8], [1 / 16, 1 / 2], [0, 9 / 16]] as const;
  local.mockImplementation(async ({ moves }) => {
    const [error, unlisted] = weights[local.mock.calls.length - 1]!;
    return forecast(review.moves[moves.length]!, error, unlisted);
  });
  const { turn } = await c.request('practice.next', {});
  expect(local.mock.calls.map(([req]) => req.moves.length + 1)).toEqual([15, 25, 23, 39]);
  expect(turn?.ply).toBe(25);
  expect((await (await client(app)).request('practice.next', {})).turn).toEqual(turn);
  expect(local).toHaveBeenCalledTimes(4);
  for (const [request, options] of local.mock.calls) {
    expect(options).toEqual({ skipColdStart: true });
    expect(request).toMatchObject({ rating: 1456, opponentRating: 1645, moves: review.moves.slice(0, request.moves.length).map((m) => m.uci) });
  }
  // Losing a later forecast discards the provisional winner.
  app.app.db.exec('DELETE FROM practice_offers');
  local.mockClear()
    .mockResolvedValueOnce(forecast(review.moves[14]!, 0, 0))
    .mockResolvedValueOnce(forecast(review.moves[24]!, 1, 0))
    .mockResolvedValueOnce(undefined);
  expect(await c.request('practice.next', {})).toEqual(fallback);
  expect(local).toHaveBeenCalledTimes(3);
  expect(remote).not.toHaveBeenCalled();
  expect(analyse).not.toHaveBeenCalled();
  // 11.Bxf7+ Rxf7 as in the game, reconsidered for axb4. Both sides
  // of the original move are already in the Review.
  offer(app, gameId, 21);
  const answer = await c.request('practice.check', {
    gameId, ply: 21, first: 'c4f7', reply: 'f8f7', final: 'a3b4', followUpOf: null,
  });
  expect(answer.first.grade).toBe(review.moves[20]!.grade);
  expect(answer.reply?.grade).toBe('Best');
  expect(answer.revised?.grade).toBe('Best');
  expect(answer.record).toMatchObject({ considered: 1, improved: 1, worsened: 0, later: 0 });
  expect(analyse).not.toHaveBeenCalled();
  expect(rows(app, 'SELECT job FROM coach_calls')).toEqual(calls);
  expect((await c.request('review.get', { gameId })).review).toEqual(review);
});

it('skips an all-sound shortlist entry and keeps solo follow-ups ranked by listed errors', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('games.importPgn', {
    pgn: pgn('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5 5. Bg5'), playerSide: 'white',
  });
  const opening = (await c.request('practice.next', {})).turn!;
  await c.request('practice.check', attempt(opening, 'c1g5', 'f8e7'));
  const { game } = await c.request('games.importPgn', {
    pgn: pgn('1. e4 e5 2. Bc4 Nc6 3. Nf3 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O O-O 9. Nxe4'),
    playerSide: 'white',
  });
  const review = await c.request('review.start', { gameId: game.id });
  const service = app.app.context.temptingMoves;
  vi.spyOn(service, 'status').mockReturnValue({ source: 'maia', model: 'ready', detail: '' });
  const local = vi.spyOn(service, 'suggestMaia').mockImplementation(async ({ moves }) =>
    forecast(review.moves[moves.length]!, moves.length === 14 ? 0.25 : 0, moves.length === 10 ? 0.75 : 0));
  expect((await c.request('practice.next', {})).turn).toMatchObject({ ply: 11, followUpOf: null });
  // At ply 17 all five listed moves are sound. No fifth turn replaces it.
  expect(local.mock.calls.map(([req]) => req.moves.length + 1)).toEqual([15, 11, 9]);
  app.app.db.exec('DELETE FROM practice_offers');
  local.mockClear();
  app.clock.advance(DAY);
  expect((await c.request('practice.next', {})).turn).toMatchObject({ ply: 15, followUpOf: 1 });
  expect(local.mock.calls.map(([req]) => req.moves.length + 1)).toEqual([15, 11]);
});

it('counts a switch away from a sound choice and rejects forged, stale and duplicate turns', async () => {
  const app = await instance();
  const c = await client(app);
  const req = { gameId: 1, ply: 21, first: 'a3b4', reply: 'e4f3', final: 'c4f7', followUpOf: null };
  const analyse = vi.spyOn(app.app.context.desktopEngine, 'analyse');
  await expect(c.request('practice.check', req)).rejects.toMatchObject({ code: 'bad-request' });
  offer(app, 1, 21);
  for (const bad of [{ ply: 0 }, { ply: 20 }, { first: 'a1b7' }, { reply: null }, { reply: 'd1f3' }, { final: 'xx' }, { followUpOf: 3 }]) {
    await expect(c.request('practice.check', { ...req, ...bad })).rejects.toMatchObject({ code: 'bad-request' });
  }
  expect(analyse).not.toHaveBeenCalled();
  const secondDevice = await client(app);
  const results = await Promise.allSettled([c.request('practice.check', req), secondDevice.request('practice.check', req)]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  await expect(c.request('practice.check', req)).rejects.toMatchObject({ code: 'bad-request' });
  expect((await c.request('practice.next', {})).record).toMatchObject({ considered: 1, worsened: 1, improved: 0 });
  expect(rows(app, 'SELECT * FROM practice_turns')).toHaveLength(1);
  await c.request('games.setSide', { gameId: 1, playerSide: 'white' });
  await expect(c.request('games.setSide', { gameId: 1, playerSide: 'black' })).rejects.toMatchObject({ code: 'needs-confirm' });
  expect(rows(app, 'SELECT * FROM practice_turns')).toHaveLength(1);
  await c.request('games.setSide', { gameId: 1, playerSide: 'black', dropPractice: true });
  expect(rows(app, 'SELECT * FROM practice_turns')).toEqual([]);
  await expect(c.request('practice.check', req)).rejects.toMatchObject({ code: 'bad-request' });
});

it('matches the setting in a fresh game after a day, counting only the unaided choice', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  expect((await c.request('practice.next', {})).turn).toBeNull();
  const { game } = await c.request('games.importPgn', { pgn: first, playerSide: 'white' });
  const opening = (await c.request('practice.next', {})).turn!;
  await c.request('practice.check', attempt(opening, 'e1g1', 'e8g8'));
  expect((await c.request('practice.next', {})).turn).toBeNull();
  // A different game that repeats the exact position isn't new.
  await c.request('games.importPgn', { pgn: first.replace('O-O', 'Nc3'), playerSide: 'white' });
  expect((await c.request('practice.next', {})).turn).toBeNull();
  await c.request('games.importPgn', { pgn: another.replace('Nc3', 'Nf3'), playerSide: 'white' });
  app.clock.advance(DAY - 1);
  const early = (await c.request('practice.next', {})).turn!;
  expect(early.followUpOf).toBeNull();
  await expect(c.request('practice.check', { ...attempt(early, 'e2e3', null), followUpOf: 1 })).rejects.toMatchObject({ code: 'bad-request' });
  app.clock.advance(1);
  // Even a position we left without answering must not be counted as fresh.
  expect((await c.request('practice.next', {})).turn).toEqual(early);
  const next = await c.request('games.importPgn', { pgn: another, playerSide: 'white' });
  const { turn } = await c.request('practice.next', {});
  expect(turn).toMatchObject({ gameId: next.game.id, ply: 9, followUpOf: 1 });
  expect((await c.request('practice.next', {})).turn).toEqual(turn);
  for (const invalid of [attempt(turn!, 'e2e3', 'c7c6'), attempt(turn!, 'e2e3', null, 'c4d5')]) {
    await expect(c.request('practice.check', invalid)).rejects.toMatchObject({ code: 'bad-request' });
  }
  const solo = await c.request('practice.check', attempt(turn!, 'e2e3', null));
  expect(solo).toMatchObject({ reply: null, revised: null, record: { considered: 1, later: 1, laterSound: 1 } });
  await c.request('games.delete', { gameId: game.id, dropPractice: true });
  expect((await c.request('practice.next', {})).record).toMatchObject({ considered: 0, later: 1 });
  expect(rows(app, 'SELECT follows FROM practice_turns')).toEqual([{ follows: null }]);
  await c.request('games.delete', { gameId: next.game.id, dropPractice: true });
  expect(rows(app, 'SELECT * FROM practice_turns')).toEqual([]);
});

it('resumes an unanswered one-move turn after a bulk import moves it out of the search window', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('games.importPgn', { pgn: first, playerSide: 'white' });
  await c.request('practice.check', attempt((await c.request('practice.next', {})).turn!, 'e1g1', 'e8g8'));
  app.clock.advance(DAY);
  const follow = await c.request('games.importPgn', { pgn: another, playerSide: 'white' });
  const { turn } = await c.request('practice.next', {});
  expect(turn).toMatchObject({ gameId: follow.game.id, followUpOf: 1 });
  for (const move of ['a3', 'b3', 'c3', 'd3', 'e3', 'f3', 'g3', 'h3', 'a4', 'b4', 'c4', 'd4']) {
    await c.request('games.importPgn', { pgn: pgn('1. ' + move + ' e5'), playerSide: 'white' });
  }
  const next = await c.request('games.importPgn', { pgn: another.replace('Nc3', 'Nf3'), playerSide: 'white' });
  expect((await c.request('practice.next', {})).turn).toEqual(turn);
  const checked = await c.request('practice.check', attempt(turn!, 'e2e3', null));
  expect(checked.record.later).toBe(1);
  expect((await c.request('practice.next', {})).turn).toMatchObject({ gameId: next.game.id, followUpOf: null });
});

it.each([
  pgn('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. e4 e5 6. Nf3'),
  '[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 92 47"]\n' +
    pgn('47. Nf3 Nf6 48. Nc3 Nc6 49. Nb5 Nb4 50. Nh4 Nh5 51. e4 e5 52. Nf3'),
])('skips a claimable draw and offers a later decision when the game continued (%#)', async (game) => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('games.importPgn', { pgn: game, playerSide: 'white' });
  const { turn } = await c.request('practice.next', {});
  expect(turn).toMatchObject({ ply: 11 });
  const checked = await c.request('practice.check', attempt(turn!, 'd2d4', 'e5d4'));
  expect(checked.first.san).toBe('d4');
});

it.each([
  pgn('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. Nf3 Nf6 6. Ng1 Ng8 7. Nf3 Nf6 8. Ng1 Ng8 9. e4 e5 10. Nf3'),
  '[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 142 72"]\n' +
    pgn('72. Nf3 Nf6 73. Nc3 Nc6 74. Nb5 Nb4 75. Nh4 Nh5 76. e4 e5 77. Nf3'),
  '[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 150 76"]\n' +
    pgn('76. e4 e5 77. Nf3 Nf6 78. Nc3 Nc6 79. Nb5 Nb4 80. Nh4 Nh5 81. a4'),
])('does not use a continuation beyond an automatic draw (%#)', async (game) => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await expect(c.request('games.importPgn', { pgn: game, playerSide: 'white' })).rejects.toMatchObject({ code: 'invalid-pgn' });
  // A previous install could already have saved this line. Practice must still stop at the draw.
  const start = game.match(/\[FEN "([^"]+)"/)?.[1] ?? INITIAL_FEN;
  let fen = start;
  const moves = game.split('\n\n')[1]!.split(' ').filter((word) => /^[A-Za-z]/.test(word)).map((san) => {
    const move = playSan(fen, san)!;
    fen = move.fenAfter;
    return move.uci;
  });
  const legacy = await c.request('games.importPgn', { pgn: first, playerSide: 'white' });
  app.app.db.prepare('UPDATE games SET pgn = ?, start_fen = ?, moves = ? WHERE id = ?').run(game, start, moves.join(' '), legacy.game.id);
  expect((await c.request('practice.next', {})).turn).toBeNull();
});

it('checks the linked account and side again before grading an offered site game', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('games.importUser', { site: 'lichess', username: 'CoachVerify' });
  await c.request('profile.update', { rating: { site: 'lichess', username: 'CoachVerify' } });
  const turn = (await c.request('practice.next', {})).turn!;
  const game = getGame(app.app.db, turn.gameId);
  const move = game.moves[turn.ply - 1]!;
  const reply = game.moves[turn.ply] ?? null;
  expect(game[game.playerSide].toLowerCase()).toBe('coachverify');
  const analyse = vi.spyOn(app.app.context.desktopEngine, 'analyse');
  app.app.db.prepare('UPDATE profile SET rating_username = ?').run('DifferentAccount');
  await expect(c.request('practice.check', attempt(turn, move, reply))).rejects.toMatchObject({ code: 'bad-request' });
  expect((await c.request('practice.next', {})).turn).toBeNull();
  expect(analyse).not.toHaveBeenCalled();
  app.app.db.prepare('UPDATE profile SET rating_username = ?').run('CoachVerify');
  expect((await c.request('practice.next', {})).turn).toEqual(turn);
  await c.request('games.setSide', { gameId: game.id, playerSide: game.playerSide === 'white' ? 'black' : 'white' });
  expect((await c.request('practice.next', {})).turn?.gameId).not.toBe(game.id);
  expect(rows(app, 'SELECT * FROM practice_turns')).toEqual([]);
});

function link(app: Awaited<ReturnType<typeof instance>>, username: string | null) {
  updateProfile(app.app.db, { rating: username ? { site: 'lichess', username, rating: 1200 } : null });
}

function siteGame(app: Awaited<ReturnType<typeof instance>>, white: string, game: string) {
  const text = game.replace('"Us"', `"${white}"`);
  importSiteGame(app.app.db, app.clock, 'lichess', white, parseSinglePgn(text), white, text);
}

it("keeps a friend's saved Review out of practice after unlinking but still offers a reviewed sample", async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  siteGame(app, 'Friend', first);
  const { turn } = await c.request('practice.next', {});
  link(app, 'Owner');
  await c.request('review.start', { gameId: turn!.gameId });
  expect(rows(app, 'SELECT counted FROM reviews')).toEqual([{ counted: 0 }]);
  for (const name of [null, 'Friend']) {
    link(app, name);
    expect((await c.request('practice.next', {})).turn).toBeNull();
    await expect(c.request('practice.check', attempt(turn!, 'e1g1', 'e8g8'))).rejects.toMatchObject({ code: 'bad-request' });
  }
  expect(rows(app, 'SELECT * FROM practice_turns')).toEqual([]);
  const { game } = await c.request('games.importSample', {});
  await c.request('review.start', { gameId: game.id });
  expect((await c.request('practice.next', {})).turn).toMatchObject({ gameId: game.id, sample: true });
});

it("keeps another account's decisions out of the record and the queue of later turns", async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  link(app, 'BIJEAN');
  siteGame(app, 'bijean', first);
  await c.request('practice.check', attempt((await c.request('practice.next', {})).turn!, 'e1g1', 'e8g8'));
  app.clock.advance(DAY);
  link(app, 'Eve');
  siteGame(app, 'Eve', another);
  const next = await c.request('practice.next', {});
  expect(next).toMatchObject({ turn: { gameId: 2, followUpOf: null }, record: { considered: 0 } });
  const answer = await c.request('practice.check', attempt(next.turn!, 'e2e3', 'c7c6'));
  expect(answer.record).toMatchObject({ considered: 1, later: 0 });
});

it.each(['clock', 'account'])('reserves a saved follow-up when the %s changes until it is eligible again', async (change) => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  link(app, 'bijean');
  siteGame(app, 'bijean', first);
  await c.request('practice.check', attempt((await c.request('practice.next', {})).turn!, 'e1g1', 'e8g8'));
  app.clock.advance(DAY);
  await c.request('games.importPgn', { pgn: another, playerSide: 'white' });
  const { turn } = await c.request('practice.next', {});
  expect(turn).toMatchObject({ gameId: 2, followUpOf: 1 });
  const submit = () => c.request('practice.check', attempt(turn!, 'e2e3', null));
  if (change === 'clock') app.clock.advance(-1);
  else link(app, 'Eve');
  expect((await c.request('practice.next', {})).turn).toBeNull();
  await expect(submit()).rejects.toMatchObject({ code: 'bad-request' });
  await c.request('games.importPgn', { pgn: another.replace('Nc3', 'Nf3'), playerSide: 'white' });
  expect((await c.request('practice.next', {})).turn).toMatchObject({ gameId: 3, followUpOf: null });
  if (change === 'clock') app.clock.advance(1);
  else link(app, 'bijean');
  expect((await c.request('practice.next', {})).turn).toEqual(turn);
  expect((await submit()).record).toMatchObject({ considered: 1, later: 1 });
  link(app, 'Eve');
  expect((await c.request('practice.next', {})).record).toMatchObject({ considered: 0, later: 0 });
});

it('leaves a small shift out of the record when it crosses the line for either decision', () => {
  // A ten-centipawn change can be enough to switch between Good and Inaccuracy.
  const root = { fen: INITIAL_FEN, depth: 14, lines: [
    { score: { cp: 60 }, pv: ['d2d4'], depth: 14 },
    { score: { cp: 10 }, pv: ['e2e4'], depth: 14 },
  ] };
  const d4 = gradeFromAnalyses(1, 'd2d4', root, undefined);
  const e4 = gradeFromAnalyses(1, 'e2e4', root, undefined);
  expect(e4.grade).toBe('Good');
  expect(searchesDisagree(e4, d4, { cp: -8 })).toBe(false);
  expect(searchesDisagree(e4, d4, { cp: 0 })).toBe(true);
  expect(searchesDisagree(d4, e4, { cp: -70 })).toBe(true);
  expect(searchesDisagree(d4, null, { cp: -70 })).toBe(false);
  // Even dropping the top move a little below its rival can leave both sound.
  expect(searchesDisagree(d4, e4, { cp: -2 })).toBe(false);
});

it('excludes a misleading comparison when the next search finds mate after a nominal Best', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const { game } = await c.request('games.importPgn', {
    pgn: pgn('1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#'),
    playerSide: 'black',
  });
  offer(app, game.id, 30);
  const answer = await c.request('practice.check', { gameId: game.id, ply: 30, followUpOf: null, first: 'f6d7', reply: 'b3b8', final: 'e6d7' });
  expect(answer.first.line).toEqual(['f6d7', ...answer.reply!.candidates[0]!.pv]);
  expect(answer).toMatchObject({
    first: { grade: 'Best' }, reply: { playedScore: { mate: 2 } }, disagreement: true,
    record: { considered: 0, changed: 0, improved: 0, worsened: 0, uncertain: 1 },
  });
});

it('does not ask for a reply to mate, include a one-move game or treat the sample as personal history', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('games.importPgn', { pgn: pgn('1. d4 d5'), playerSide: 'white' });
  expect((await c.request('practice.next', {})).turn).toBeNull();
  await c.request('games.importPgn', { pgn: pgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. a3 a6 5. Qxf7#'), playerSide: 'white' });
  const terminal = (await c.request('practice.next', {})).turn!;
  await expect(c.request('practice.check', attempt(terminal, 'h5f7', 'a6a5'))).rejects.toMatchObject({ code: 'bad-request' });
  const answer = await c.request('practice.check', attempt(terminal, 'h5f7', null));
  expect(answer.first.grade).toBe('Best');
  expect(answer.reply).toBeNull();
  expect(answer.record.considered).toBe(0);
  await c.request('games.importSample', {});
  const example = (await c.request('practice.next', {})).turn!;
  expect(example.sample).toBe(true);
  const sample = await c.request('practice.check', attempt(example, 'c3d4', 'c5b4'));
  expect(sample.record.considered).toBe(0);
});

it('leaves no half-checked attempt if a game disappears during the search', async () => {
  const app = await instance();
  const c = await client(app);
  offer(app, 1, 21);
  const engine = app.app.context.desktopEngine;
  const analyse = engine.analyse.bind(engine);
  const d = await client(app);
  vi.spyOn(engine, 'analyse').mockImplementationOnce(async (...args) => {
    await d.request('games.delete', { gameId: 1 });
    return analyse(...args);
  });
  await expect(c.request('practice.check', { gameId: 1, ply: 21, first: 'a3b4', reply: 'e4f3', final: 'a3b4', followUpOf: null }))
    .rejects.toMatchObject({ code: 'not-found' });
  expect(rows(app, 'SELECT * FROM practice_turns')).toEqual([]);
});
