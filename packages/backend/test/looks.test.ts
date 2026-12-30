import { expect, it, vi } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import type { BlunderLook, EngineGameRecord } from '@chess-coach/shared/protocol';
import { judgeLooks } from '../src/looks.ts';
import { scanIdle } from '../src/second-chances.ts';
import { client, instance, rows } from './helpers.ts';

const position = playLine(INITIAL_FEN, ['e2e4', 'd7d5'])[1]!.fenAfter;
const at = '2026-01-01T10:01:00.000Z';
const DAY = 86_400_000;
/** 2. Ba6 gives the bishop to the knight or the pawn. */
const look = (more: Partial<BlunderLook> = {}): BlunderLook => ({ position, uci: 'f1a6', at, ...more });
const game = (clientId: string, looks: unknown): EngineGameRecord => ({
  clientId, playerSide: 'white', strength: 1200, moves: ['e2e4', 'd7d5', 'e4d5'], result: '0-1', termination: 'resignation',
  startedAt: '2026-01-01T10:00:00.000Z', finishedAt: '2026-01-01T10:05:00.000Z', ...(looks === undefined ? {} : { looks: looks as BlunderLook[] }),
});

it('keeps what the Player played for the opponent after a Blunder, judged by the desktop’s Engine, once', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const looks = [look({ reply: 'b8a6', replyMs: 3200.4, takenBack: true }), look({ reply: 'h7h6', replyMs: 900 }), look({ takenBack: true })];
  const saved = await c.request('games.saveEngineGame', { game: game('client-a', looks) });
  await c.request('games.saveEngineGame', { game: game('client-a', looks) });
  await judgeLooks(app.app.context);
  expect(rows(app, 'SELECT game_id, position, uci, at, reply, reply_good, reply_ms, taken_back FROM game_looks ORDER BY id')).toEqual([
    { game_id: saved.game.id, position, uci: 'f1a6', at, reply: 'b8a6', reply_good: 1, reply_ms: 3200, taken_back: 1 },
    { game_id: saved.game.id, position, uci: 'f1a6', at, reply: 'h7h6', reply_good: 0, reply_ms: 900, taken_back: 0 },
    { game_id: saved.game.id, position, uci: 'f1a6', at, reply: null, reply_good: null, reply_ms: null, taken_back: 1 },
  ]);
  // The Review counts it once, as the end of the game did.
  expect((await c.request('games.get', { gameId: saved.game.id })).takenBack).toBe(1);
  // Asked about its Blunders, the Coach had found one fewer than the app.
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'What went wrong?', gameId: saved.game.id });
  expect(app.coach.lastBrief!.thisGame).toContain('they took back 2. Ba6: mistakes too');
  await c.request('review.start', { gameId: saved.game.id });
  await c.request('review.explain', { gameId: saved.game.id });
  expect(app.coach.lastBrief!.game!.takenBack).toMatch(/^The game stopped 1 of the Player's mistakes/);
  expect(app.coach.lastBrief!.game).not.toHaveProperty('ending');
  await c.request('games.delete', { gameId: saved.game.id, dropReview: true });
  expect(rows(app, 'SELECT * FROM game_looks')).toEqual([]);
});

it('finds a Blunder that didn’t stop the game even where a quick look sees none', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  vi.spyOn(app.app.context.desktopEngine, 'sweep').mockResolvedValue([]);
  const saved = await c.request('games.saveEngineGame', { game: { ...game('client-a', undefined), moves: ['e2e4', 'd7d5', 'f1a6'] } });
  await c.request('chances.next', { gameId: saved.game.id });
  await scanIdle(app.app.context);
  expect(rows(app, 'SELECT ply FROM second_chances')).toEqual([{ ply: 3 }]);
});

it('counts no move as taken back that was played again after all', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const saved = await c.request('games.saveEngineGame', { game: { ...game('client-b', [look({ takenBack: true })]), moves: ['e2e4', 'd7d5', 'f1a6'] } });
  expect(await c.request('games.get', { gameId: saved.game.id })).not.toHaveProperty('takenBack');
});

it('saves the game whatever its looks say', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const wrong = [null, look({ position: 'nonsense' }), look({ uci: 'e2e5' }), look({ at: 'soon' }), look({ reply: 'a2a3' })];
  await c.request('games.saveEngineGame', { game: game('client-a', wrong) });
  await c.request('games.saveEngineGame', { game: game('client-b', 'none') });
  await c.request('games.saveEngineGame', { game: game('client-c', undefined) });
  await judgeLooks(app.app.context);
  expect(rows(app, 'SELECT * FROM games')).toHaveLength(3);
  // An answer that isn't legal after the Blunder counts as none.
  expect(rows(app, 'SELECT reply, reply_good FROM game_looks')).toEqual([{ reply: null, reply_good: null }]);
});

it('shares one record with Second chances: whoever nearly always finds the answer isn’t stopped for it', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const asks = async () => (await c.request('opponent.info', {})).asksReply;
  await c.request('games.saveEngineGame', { game: game('client-a', Array.from({ length: 10 }, () => look({ reply: 'b8a6' }))) });
  await judgeLooks(app.app.context);
  expect(await asks()).toBe(true);
  const add = app.app.db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, reply, reply_good) VALUES ('made up', '2026-01-02T10:00:00.000Z', 'e2e4', 'Best', 1, 0, 'e7e5', 1)");
  for (let i = 0; i < 10; i++) add.run();
  expect(await asks()).toBe(false);
  // The latest twenty count: three wrong ones, and it is asked again.
  await c.request('games.saveEngineGame', { game: game('client-b', Array.from({ length: 3 }, () => look({ at: '2026-01-03T10:00:00.000Z', reply: 'h7h6' }))) });
  await judgeLooks(app.app.context);
  expect(await asks()).toBe(true);
});

it('brings a Mistake that was taken back into Second chances, from the position it was played in', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const chances = async (clientId: string, moves: string[], looks: BlunderLook[]) => {
    const saved = await c.request('games.saveEngineGame', { game: { ...game(clientId, looks), moves } });
    await c.request('chances.next', { gameId: saved.game.id });
    await scanIdle(app.app.context);
    return { found: rows<{ ply: number; data: string }>(app, 'SELECT ply, data FROM second_chances WHERE game_id = ? ORDER BY ply', saved.game.id).map((r) => [r.ply, JSON.parse(r.data).uci]), next: await c.request('chances.next', { gameId: saved.game.id }) };
  };
  const back = look({ takenBack: true });
  // Ba6 taken back, and exd5 kept: found a moment ago, so it comes back tomorrow. Resigned at once, the position is the game's last.
  const kept = await chances('client-a', ['e2e4', 'd7d5', 'e4d5'], [back]);
  expect(kept).toMatchObject({ found: [[3, 'f1a6']], next: { chance: null, backIn: 1 } });
  app.clock.advance(DAY);
  expect((await c.request('chances.next', {})).chance).toMatchObject({ ply: 3, moves: ['e2e4', 'd7d5'], tried: 0 });
  expect((await chances('client-b', ['e2e4', 'd7d5'], [back])).found).toEqual([[3, 'f1a6']]);
  // The move kept went wrong too: one position, told by the game's own move. A sound move taken back is no mistake.
  expect((await chances('client-c', ['e2e4', 'd7d5', 'd1g4', 'c8g4'], [back])).found).toEqual([[3, 'd1g4']]);
  expect((await chances('client-d', ['e2e4', 'd7d5', 'e4d5'], [look({ uci: 'b1c3', takenBack: true }), look()])).found).toEqual([]);
});

it('waits a day with a Mistake whose better move was named during the game, and counts no answer until then', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const played = { ...game('client-a', [look({ told: true })]), moves: ['e2e4', 'd7d5', 'f1a6', 'b8a6'] };
  const { game: { id } } = await c.request('games.saveEngineGame', { game: played });
  await c.request('chances.next', { gameId: id });
  await scanIdle(app.app.context);
  expect(await c.request('chances.next', { gameId: id })).toMatchObject({ chance: null, fresh: 0 });
  const next = () => c.request('chances.next', {});
  expect(await next()).toMatchObject({ chance: null, fresh: 0, backIn: 1, today: { tried: 0, found: 0 }, everTried: 0 });
  // Reached all the same, as with an old link: finding it a minute later is no first try.
  const key = rows<{ position: string }>(app, 'SELECT position FROM second_chances')[0]!.position;
  expect(await c.request('chances.answer', { position: key, uci: 'e4d5' })).toMatchObject({ sound: true });
  expect(rows(app, 'SELECT uci, first FROM chance_tries ORDER BY id')).toEqual([{ uci: null, first: 0 }, { uci: 'e4d5', first: 0 }]);
  app.clock.advance(DAY);
  expect(await next()).toMatchObject({ chance: { ply: 3, tried: 0 } });
  await c.request('chances.answer', { position: key, uci: 'e4d5' });
  expect(await next()).toMatchObject({ chance: null, backIn: 3, today: { tried: 1, found: 1 } });
  // The same Mistake in a game without Live Coaching is asked about at once.
  const other = await instance({ seed: 'empty' });
  const d = await client(other);
  const quiet = await d.request('games.saveEngineGame', { game: { ...played, looks: undefined as never } });
  await d.request('chances.next', { gameId: quiet.game.id });
  await scanIdle(other.app.context);
  expect(await d.request('chances.next', { gameId: quiet.game.id })).toMatchObject({ chance: { ply: 3 }, fresh: 1 });
});

it('tells the Coach that writes a game’s story when the Player’s time ran out', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const ending = async (how: string, last: string) => {
    const { game: { id } } = await c.request('games.importPgn', { pgn: `[White "Me"]\n[Black "Sam"]\n[Result "0-1"]\n[Termination "${how}"]\n\n1. e4 e5 2. Nf3 ${last} 0-1`, playerSide: 'white' });
    await c.request('review.start', { gameId: id });
    await c.request('review.explain', { gameId: id });
    return app.coach.lastBrief!.game!.ending;
  };
  expect(await ending('Time forfeit', 'Nc6')).toContain('time ran out');
  expect(await ending('Normal', 'Nf6')).toBeUndefined();
});
