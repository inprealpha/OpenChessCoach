// The piece of work on the main menu: what the Player says yes to stays, and code counts what the games since show.
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import type { PlayTopic } from '@chess-coach/shared/traits';
import type { FakeClock } from '../src/clock.ts';
import { leftAgain, workIn, workSoFar } from '../src/work.ts';
import { client, instance } from './helpers.ts';

const TAKEN = 'taken';
const DAY = 86_400_000;

/** 60 games before today, in half of which the Player lost a queen they left to be taken. */
async function setUp() {
  const app = await instance({ seed: 'empty' });
  const { db, context } = app.app;
  const clock = context.clock as FakeClock;
  db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  let n = 0;
  /** `left`: whether something was left to be taken; undefined for a game that wasn't looked through. */
  const play = (left: boolean | undefined, { bullet = false, at = clock.now().getTime() } = {}) => {
    const { lastInsertRowid } = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, ?, ?, 'e2e4 d7d5 e4d5 d8d5 d1g4 c8g4', 'Us', 'Them', 'white', '1-0', '', ?, '2025-12-31')`)
      .run(`g${++n}`, `[Site "https://lichess.org/x"]\n[TimeControl "${bullet ? 60 : 600}+0"]\n\n1. e4 *`, INITIAL_FEN, new Date(at).toISOString());
    if (left !== undefined) db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(lastInsertRowid, JSON.stringify([[5, 0, left ? 0.3 : 0, left ? 2 : 0, 'b1c3', 'c8g4']]));
  };
  for (let i = 0; i < 60; i++) play(i % 2 === 0, { at: clock.now().getTime() - DAY * (i + 1) });
  const c = await client(app);
  return { app, clock, play, keep: (topic: PlayTopic | null) => c.request('play.keepWork', { topic }), since: () => workSoFar(context)?.since, c };
}

it('keeps one thing until the Player changes it or drops it', async () => {
  const { app, keep, c } = await setUp();
  expect(await c.request('play.work', {})).toBeNull();
  expect(await keep(TAKEN)).toMatchObject({ topic: 'taken', since: 'Your next game against another person counts.' });
  expect(await keep('time')).toEqual({ topic: 'time', since: 'Your next game against another person counts.' });
  await expect(keep('luck' as PlayTopic)).rejects.toThrow('no piece of work');
  expect(workSoFar(app.app.context)?.topic).toBe('time');
  expect(await keep(null)).toBeNull();
  expect(await c.request('play.work', {})).toBeNull();
});

it('says what the games since show, and calls a change clear only when luck hardly gives it', async () => {
  const { app, clock, play, keep, since } = await setUp();
  await keep(TAKEN);
  const next = (left?: boolean, bullet = false) => { clock.advance(60_000); play(left, { bullet }); return since(); };
  expect(next(false)).toBe('1 game since: they took nothing you left hanging while the game was still open. In your 60 games before you began, you lost such a piece in 30.');
  expect(next(true)).toBe('2 games since: you lost a piece you left hanging in 1. In your 60 games before you began, you lost such a piece in 30.');
  expect(next(true, true)).toBe('3 games since, 2 counted (bullet isn’t): you lost a piece you left hanging in 1. In your 60 games before you began, you lost such a piece in 30.');
  // No number that would change while they look at it, but one game that the Engine can't get through doesn't hold up twenty.
  expect(next()).toBe('4 games since, still being looked through.');
  await keep(TAKEN);
  expect(next(true)).toBe('1 game since: you lost a piece you left hanging. In your 62 games before you began, you lost such a piece in 31.');
  await keep(TAKEN);
  expect(workSoFar(app.app.context)).not.toHaveProperty('counted');
  for (let i = 0; i < 5; i++) next(false);
  expect(next(false)).toBe('6 games since: they took nothing you left hanging while the game was still open. In your 63 games before you began, you lost such a piece in 32.');
  for (let i = 0; i < 17; i++) next(false);
  expect(next(false)).toBe('24 games since: they took nothing you left hanging while the game was still open. In your 63 games before you began, you lost such a piece in 32. You leave something clearly less often than before.');
  // The page then leaves its own count of the same thing out: two numbers for it stood side by side.
  expect(workSoFar(app.app.context)).toMatchObject({ changed: 'Clearly less often than before.' });
  await keep(TAKEN);
  for (let i = 0; i < 9; i++) next(i % 2 === 0);
  expect(next(false)).toBe('10 games since: you lost a piece you left hanging in 5. In your 87 games before you began, you lost such a piece in 32. No clear change yet.');
  expect(next()).toBe('11 games since, 10 looked through: you lost a piece you left hanging in 5. In your 87 games before you began, you lost such a piece in 32. No clear change yet.');
  expect(workSoFar(app.app.context)).not.toHaveProperty('stuck');
  for (let i = 0; i < 10; i++) next(i % 2 === 0);
  expect(workSoFar(app.app.context)).toMatchObject({ stuck: true });
  expect(workSoFar(app.app.context)).not.toHaveProperty('changed');
});

it('calls nothing clearly less often while more pieces go', async () => {
  const { app, clock, play, keep, since } = await setUp();
  await keep(TAKEN);
  for (let i = 0; i < 20; i++) { clock.advance(60_000); play(true); }
  // Of ten moves in each of these games one left something, where it was every other move before. But it cost a queen each time.
  const turns = [[5, 0, 0.3, 2, 'b1c3', 'c8g4'], ...Array.from({ length: 9 }, (_, i) => [7 + 2 * i, 0, 0, 0, 'b1c3', 'c8g4'])];
  app.app.db.prepare('UPDATE game_turns SET turns = ? WHERE game_id IN (SELECT id FROM games ORDER BY played_at DESC LIMIT 20)').run(JSON.stringify(turns));
  expect(since()).toBe('20 games since: you lost a piece you left hanging in 20. In your 60 games before you began, you lost such a piece in 30. No clear change yet.');
  expect(workSoFar(app.app.context)).not.toHaveProperty('changed');
});

it('says that bullet isn’t counted, to whoever played it on the day shown or since', async () => {
  const { app, clock, play, keep } = await setUp();
  const says = () => { const { day, bullet } = workSoFar(app.app.context)!; return [day?.says.match(/’s (.*?games?)/)?.[1], bullet]; };
  play(false, { bullet: true });
  clock.advance(60_000);
  await keep(TAKEN);
  expect(says()).toEqual([undefined, undefined]);
  clock.advance(60_000);
  play(false, { bullet: true });
  expect(says()).toEqual([undefined, true]);
  clock.advance(DAY);
  play(false);
  expect(says()).toEqual(['game', undefined]);
  clock.advance(DAY);
  play(false, { bullet: true });
  expect(says()).toEqual(['non-bullet game', undefined]);
});

it('tells the Coach of it before anything the Coach said itself', async () => {
  const { app, keep, c } = await setUp();
  await keep(TAKEN);
  const ask = () => c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'What should I work on?' });
  await ask();
  await ask();
  expect(app.coach.lastBrief!.told).toEqual([expect.stringMatching(/^Today, they said they would work on this: “They moved: .*” Your next game against another person counts\.$/), expect.stringContaining('You said:')]);
});

it('says that something was left to be taken again: once a day, on another day of the week, and only to somebody who works on it', async () => {
  const { app, clock, keep } = await setUp();
  const { db } = app.app;
  const at = (daysAgo: number, left = 1) => db.prepare('INSERT INTO chance_tries (position, at, uci, first, repeated, left_taken) VALUES (?, ?, ?, 1, 0, ?)').run(`p${daysAgo}`, new Date(clock.now().getTime() - daysAgo * DAY).toISOString(), 'a2a3', left);
  const says = () => leftAgain(app.app.context, clock.now().getTime());
  at(9);
  at(0);
  await keep(TAKEN);
  // Last week's is over, and a first time is no return.
  expect(says()).toBeUndefined();
  at(3);
  at(2, 0);
  expect(says()).toBe(2);
  await keep('time');
  expect(says()).toBeUndefined();
  await keep(TAKEN);
  at(0);
  expect(says()).toBeUndefined();
});

describe('in the Review of a game', () => {
  /** Three games in which a queen went for a pawn, one that lost a knight, and others where nothing was left. */
  async function played() {
    const made = await setUp();
    const { db, context } = made.app.app;
    // In the games before, of one move each, nothing was left.
    db.exec("UPDATE game_turns SET turns = '[[1, 0, 0, 0]]'");
    let n = 0;
    const game = (moves: string, turns: [number, number, number, number, string, string][], black: string, result = '0-1') => {
      made.clock.advance(60_000);
      db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
        VALUES ('imported', 'pgn', ?, '[TimeControl "600+0"]', ?, ?, 'Us', ?, 'white', ?, '', ?, '2025-12-31')`).run(`own${++n}`, INITIAL_FEN, moves, black, result, made.clock.now().toISOString());
      return looked(turns);
    };
    const looked = (turns: unknown[]) => {
      const { id } = db.prepare('SELECT max(id) AS id FROM games').get() as { id: number };
      db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(id, JSON.stringify(turns));
      return id;
    };
    const queen = (black: string) => game('e2e4 d7d5 e4d5 d8d5 d1g4 c8g4', [[5, 0, 0.9, 2, 'b1c3', 'c8g4']], black);
    const knight = (black: string) => game('e2e4 e7e5 g1f3 b8c6 f3e5 c6e5', [[5, 0, 0.5, 2, 'f1b5', 'c6e5']], black);
    const nothing = (black: string, result: string) => game('e2e4 e7e5', [[1, 0, 0, 0, 'e2e4', '']], black, result);
    return { ...made, game, queen, knight, nothing, says: (id: number) => workIn(context, id) };
  }

  it('names the dearest piece lost the same way in another game', async () => {
    const { queen, knight, nothing, says } = await played();
    const first = queen('Ann');
    knight('Bob');
    const fine = nothing('Cy', '1-0');
    const tonight = queen('Dee');
    const said = says(tonight)!;
    expect(said).toMatchObject({ topic: 'taken', moves: [{ ply: 5, move: '3. Qg4', role: 'queen' }] });
    expect(said.went).toBeUndefined();
    expect(said.before).toEqual({ gameId: first, ply: 5, move: '3. Qg4', lost: 'a queen', opponent: 'Ann' });
    // Nothing to say of a game in which nothing was left.
    expect(says(fine)).toBeNull();
  });

  it('names no piece that went when the game was lost already', async () => {
    const { game, queen, knight, says } = await played();
    game('e2e4 d7d5 e4d5 d8d5 d1g4 c8g4', [[5, -0.6, 0.3, 2, 'b1c3', 'c8g4']], 'Ann');
    knight('Bob');
    expect(says(queen('Cy'))!.before).toMatchObject({ lost: 'a knight for a pawn', opponent: 'Bob' });
  });

  it('calls no piece lost that was won back, by the move after or the one after that', async () => {
    const { game, says } = await played();
    // The queens go off: 3. Qf3 Qxf3 4. Nxf3.
    game('e2e4 d7d5 e4d5 d8d5 d1f3 d5f3 g1f3', [[5, 0, 0.3, 2, 'b1c3', 'd5f3']], 'Ann');
    expect(says(game('e2e4 d7d5 e4d5 d8d5 d1g4 c8g4', [[5, 0, 0.9, 2, 'b1c3', 'c8g4']], 'Bob'))!.before).toBeNull();
  });

  it('names the two moves of a game that lost the most, not its first two', async () => {
    const { game, says } = await played();
    // 2. a3 leaves a pawn, 3. Qg4 the queen and 4. Ba6 a bishop.
    const id = game('e2e4 d7d5 a2a3 d5e4 d1g4 c8g4 f1a6 b8a6', [[3, 0, 0.2, 1, 'e4d5', 'd5e4'], [5, 0, 0.9, 2, 'b1c3', 'c8g4'], [7, 0, 0.3, 2, 'f2f3', 'b8a6']], 'Ann');
    expect(says(id)!.moves).toEqual([{ ply: 5, move: '3. Qg4', role: 'queen', lost: 'a queen' }, { ply: 7, move: '4. Ba6', role: 'bishop', lost: 'a bishop' }]);
  });

  it('says how it went in each game since they agreed, also where it went well', async () => {
    const { game, queen, nothing, keep, says } = await played();
    const before = queen('Ann');
    await keep(TAKEN);
    expect(says(before)!.went).toBeUndefined();
    expect(says(nothing('Bob', '1-0'))).toMatchObject({ went: 'left nothing to be taken', moves: [] });
    // 4. Nxd5 Qxd5: a knight for a knight.
    expect(says(game('e2e4 g8f6 b1c3 d7d5 e4d5 f6d5 c3d5 d8d5', [[7, 0, 0.2, 2, 'f1c4', 'd8d5']], 'Al', '1-0'))).toMatchObject({ went: 'left nothing to be taken', moves: [] });
    // 8. bxc3 takes back a knight, and the other one still hangs: 8… Qxg5.
    expect(says(game('e2e4 e7e5 g1f3 b8c6 f3g5 c6d4 b1c3 d4c2 d1c2 g8f6 a2a3 f6d5 h2h3 d5c3 b2c3 d8g5', [[15, 0, 0.6, 1, 'c2c3', 'd8g5']], 'Al', '1-0'))).toMatchObject({ went: 'left something', moves: [{ ply: 15, role: 'knight' }] });
    // Nobody believes it of a game they lost.
    expect(says(nothing('Dee', '0-1'))).toBeNull();
    expect(says(queen('Cy'))).toMatchObject({ went: 'left something', moves: [{ move: '3. Qg4' }], before: null });
  });

  it('says of the last day they played whether a piece they left was taken', async () => {
    const { app, clock, game, queen, knight, nothing, keep } = await played();
    const day = () => workSoFar(app.app.context)!.day;
    // Nothing before they agreed, not even that day's games.
    const ann = queen('Ann');
    await keep(TAKEN);
    expect(day()).toBeUndefined();
    nothing('Al', '1-0');
    // From the first game on, "today’s 2 games" are all of them.
    expect(day()).toMatchObject({ says: 'In 1 of today’s 2 games you lost a piece you left hanging:', at: { gameId: ann } });
    clock.advance(DAY);
    nothing('Bob', '0-1');
    expect(day()).toEqual({ says: 'In today’s game they took nothing you left hanging while the game was still open.', usual: 'In your 62 games before today, you lost such a piece in 1.' });
    const bishop = game('e2e4 d7d5 f1a6 b8a6', [[3, 0, 0.3, 2, 'e4d5', 'b8a6']], 'Cy');
    // Gone too, but in a game that was lost already: it counts, and isn't the one that is named.
    game('e2e4 d7d5 e4d5 d8d5 d1g4 c8g4', [[5, -0.6, 0.3, 2, 'b1c3', 'c8g4']], 'Dee');
    expect(day()).toMatchObject({ says: 'In 2 of today’s 3 games you lost a piece you left hanging, among them', at: { gameId: bishop, ply: 3, text: 'a bishop', after: '.' } });
    // No number that would change while they look at it.
    const newest = knight('Ed');
    app.app.db.prepare('DELETE FROM game_turns WHERE game_id = ?').run(newest);
    expect(day()).toEqual({ says: 'Looking through today’s 4 games…' });
    app.app.db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, '[]', '[]')").run(newest);
    clock.advance(DAY);
    expect(day()!.says).toMatch(/^In 2 of yesterday’s 4 games/);
    nothing('Flo', '1-0');
    expect(day()!.says).toMatch(/^In today’s game/);
    clock.advance(2 * DAY);
    expect(day()!.says).toContain(`In ${new Date(clock.now().getTime() - 2 * DAY).toLocaleDateString('en-GB', { weekday: 'long' })}’s game`);
    // The same weekday again would be read as the last one.
    clock.advance(5 * DAY);
    expect(day()).toBeUndefined();
    await keep('time');
    nothing('Gus', '1-0');
    expect(day()).toBeUndefined();
  });

  it('says that they missed a piece only where they could have had it and did nothing as good instead', async () => {
    const { app, game, keep } = await played();
    const day = () => workSoFar(app.app.context)!.day!;
    await keep(TAKEN);
    const queenLeft = (after: number | null) => game('e2e4 d7d5 e4d5 d8d5 d1g4 a7a6 g4e2 e7e6', [[5, 0, 0.6, 2, 'b1c3', 'c8g4'], ...(after === null ? [] : [[7, after, 0, 0, 'g4e2', ''] as [number, number, number, number, string, string]])], 'Cy');
    // Their other move was as good, or the game was decided by it: no turn was kept.
    queenLeft(-0.6);
    queenLeft(null);
    expect(day().says).toBe('In today’s 2 games they took nothing you left hanging while the game was still open.');
    const id = queenLeft(0);
    expect(day()).toEqual({ says: 'In today’s 3 games you left your queen hanging with', at: { gameId: id, ply: 5, text: '3. Qg4', after: ' against Cy, and they missed it.' } });
  });

  it('names the move that cost the most where no piece went, from a game they didn’t win', async () => {
    const { app, game, keep } = await played();
    const day = () => workSoFar(app.app.context)!.day!;
    await keep(TAKEN);
    const pawnUp = (loss: number, result: string, opponent: string, before = 0) => game('e2e4 e7e5 g1f3 b8c6', [[3, before, loss, 0, 'f1c4', 'b8c6']], opponent, result);
    pawnUp(0.7, '1-0', 'Won');
    pawnUp(0.9, '0-1', 'Lost before it', -0.6);
    pawnUp(0.2, '0-1', 'Little');
    expect(day()).toEqual({ says: 'In today’s 3 games they took nothing you left hanging while the game was still open.', usual: 'In your 60 games before today, you lost such a piece in none.' });
    pawnUp(0.4, '0-1', 'Cy');
    const id = pawnUp(0.5, '1/2-1/2', 'Dee');
    expect(day()).toEqual({ says: 'In today’s 5 games they took nothing you left hanging while the game was still open. What cost you most was something else:', at: { gameId: id, ply: 3, text: '2. Nf3', after: ' against Dee.' } });
    // A queen left, and they did as well another way: that isn't another kind.
    game('e2e4 d7d5 e4d5 d8d5 d1g4 a7a6 g4e2 e7e6', [[5, 0, 0.8, 2, 'b1c3', 'c8g4'], [7, -0.8, 0, 0, 'g4e2', '']], 'Ed');
    expect(day()).toMatchObject({ says: 'In today’s 6 games they took nothing you left hanging while the game was still open.' });
  });

  it('says what came of the move that cost the most, where something did', async () => {
    const { app, game, keep } = await played();
    const says = () => { const { says, at } = workSoFar(app.app.context)!.day!; return `${says} ${at!.text}${at!.after}`.replace(/^In today’s (\d+ )?games? /, ''); };
    await keep(TAKEN);
    let cost = 0.4;
    const worse = (moves: string, opponent: string, next: [number, number, number, number, string, string][] = []) => game(moves, [[3, 0, cost += 0.05, 0, 'b1c3', 'e5d4'], ...next], opponent, '0-1');
    const nothing = 'they took nothing you left hanging while the game was still open. What cost you most was';
    worse('e2e4 e7e5 d1h5 b8c6 a2a3 g8f6 h5e5 c6e5 b1c3 a7a6', 'Ann');
    expect(says()).toBe('what cost you most was 2. Qh5 against Ann: you lost a queen for a pawn.');
    // It may have come of the next mistake instead.
    worse('e2e4 e7e5 d1h5 b8c6 a2a3 g8f6 h5e5 c6e5 b1c3 a7a6', 'Cy', [[7, 0, 0.3, 0, 'h5e2', 'c6e5']]);
    expect(says()).toBe(`${nothing} something else: 2. Qh5 against Cy.`);
    // The game ended before they could take back, and with nothing to take back.
    worse('e2e4 d7d5 b1c3 d5e4', 'Dee');
    expect(says()).toBe(`${nothing} something else: 2. Nc3 against Dee.`);
    worse('e2e4 e7e5 d1h5 b8c6 a2a3 g8f6 h5e5 c6e5', 'Ed');
    expect(says()).toBe('what cost you most was 2. Qh5 against Ed: you lost a queen for a pawn.');
    game('f2f3 e7e5 g2g4 d8h4', [[3, 0, 0.9, 0, 'e2e4', 'd8h4']], 'Flo', '0-1');
    expect(says()).toBe(`${nothing} 2. g4 against Flo: they mated you.`);
  });

  it('says beside it in how many of the hundred games before that day a piece went', async () => {
    const { app, clock, queen, nothing, keep } = await played();
    const { db, context } = app.app;
    const usual = () => workSoFar(context)!.day!.usual;
    await keep(TAKEN);
    for (let i = 0; i < 50; i++) if (i % 5) nothing('Ann', '0-1'); else queen('Ann');
    // Of 60 older games, in which nothing went, 50 are among the hundred; the day itself isn't.
    clock.advance(DAY);
    queen('Bob');
    expect(usual()).toBe('In your 100 games before today, you lost such a piece in 10.');
    // From a few games nobody has a usual.
    db.prepare('DELETE FROM game_turns WHERE game_id NOT IN (SELECT id FROM games ORDER BY played_at DESC, id DESC LIMIT 20)').run();
    expect(usual()).toBeUndefined();
  });

  it('says how a game against the app went, taken back or not, and never counts it', async () => {
    const { app, clock, nothing, keep, says } = await played();
    const { db, context } = app.app;
    let n = 0;
    const against = (moves: string, turns: unknown[], { result = '1-0', back = [] as [string, string][], pgn = '' } = {}) => {
      clock.advance(60_000);
      const { lastInsertRowid } = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
        VALUES ('engine', 'engine', ?, ?, ?, ?, 'Us', 'Engine', 'white', ?, '', ?, '2025-12-31')`).run(`app${++n}`, pgn, INITIAL_FEN, moves, result, clock.now().toISOString());
      const id = Number(lastInsertRowid);
      db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(id, JSON.stringify(turns));
      for (const [after, uci] of back) {
        const position = after ? playLine(INITIAL_FEN, after.split(' ')).at(-1)!.fenAfter : INITIAL_FEN;
        db.prepare('INSERT INTO game_looks (game_id, position, uci, at, taken_back) VALUES (?, ?, ?, ?, 1)').run(id, position, uci, clock.now().toISOString());
      }
      return id;
    };
    const queen = 'e2e4 d7d5 e4d5 d8d5 d1g4 c8g4';
    const lost: unknown[] = [[5, 0, 0.9, 2, 'b1c3', 'c8g4']];
    expect(says(against(queen, lost))).toBeNull();
    await keep(TAKEN);
    const since = () => workSoFar(context)!.since;
    expect(since()).toBe('Your next game against another person counts.');
    expect(says(against(queen, lost))).toMatchObject({ went: 'left something', moves: [{ ply: 5, move: '3. Qg4' }] });
    expect(since()).toBe('Your next game against another person counts. Games against the app aren’t counted, as the app can stop you at a mistake. In your last game against it you left your queen to be taken with 3. Qg4.');
    expect(workSoFar(context)!.day).toBeUndefined();
    // Taken back, it isn't among the game's moves, and "left nothing" would be false.
    const three = 'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5';
    expect(says(against(three, [[5, 0, 0, 0, 'b1c3', '']], { back: [['e2e4 d7d5 e4d5 d8d5', 'd1g4']] }))).toMatchObject({ went: 'left something', moves: [{ ply: 5, move: '3. Qg4', takenBack: true }] });
    expect(since()).toContain('In your last game against it you left your queen to be taken with 3. Qg4 (you took the move back).');
    // The last thing they did: then they resigned.
    expect(says(against(queen.slice(0, 19), [], { result: '0-1', back: [['e2e4 d7d5 e4d5 d8d5', 'd1g4']] }))).toMatchObject({ went: 'left something', moves: [{ ply: 5, move: '3. Qg4', takenBack: true }] });
    // Taken back for another reason: it let them mate.
    expect(says(against('f2f3 e7e5 e2e4 b8c6', [], { back: [['f2f3 e7e5', 'g2g4']] }))).toMatchObject({ went: 'left nothing to be taken', moves: [] });
    expect(says(against(three, [], { result: '0-1' }))).toMatchObject({ went: 'lost to something else' });
    // Nothing about time in it, but where they look for their progress it says all the same that it isn't counted.
    await keep('time');
    expect(says(against(three, []))).toBeNull();
    expect(since()).toMatch(/Games against the app aren’t counted, as the app can stop you at a mistake\.$/);
    // With a clock it can say.
    const clocked = (termination: string) => `[TimeControl "300+3"]\n[Termination "${termination}"]\n\n*`;
    expect(says(against(three, [], { result: '0-1', pgn: clocked('Time forfeit') }))!.went).toBe('lost on time');
    expect(says(against(three, [], { pgn: clocked('resignation') }))!.went).toBe('didn’t lose on time');
    expect(says(against(three, [], { result: '1/2-1/2', pgn: clocked('Game drawn by timeout vs insufficient material') }))!.went).toBe('ran out of time');
    await keep(TAKEN);
    against(queen, lost);
    nothing('Ann', '1-0');
    expect(since()).toMatch(/^1 game since: they took nothing .* Games against the app aren’t counted/);
  });

  it('waits until the game was looked through', async () => {
    const { app, queen, says } = await played();
    const id = queen('Ann');
    app.app.db.prepare('DELETE FROM game_turns WHERE game_id = ?').run(id);
    expect(says(id)).toBeNull();
  });
});
