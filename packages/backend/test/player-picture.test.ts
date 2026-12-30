import { expect, it, vi } from 'vitest';
import { INITIAL_FEN, playLine, positionKey } from '@chess-coach/shared/chess';
import { lookIdle } from '../src/player-picture.ts';
import { scanIdle } from '../src/second-chances.ts';
import { leftBehind } from '../src/turns.ts';
import { client, instance, rows } from './helpers.ts';

/** An instance with 12 rated games of the linked Player, each day one, White and Black in turn. */
async function withGames() {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  app.app.db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  const lines = ['1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7', '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nf6 5. Qb3 Nd4 6. Bxf7+ Ke7'];
  for (let i = 0; i < 12; i++) {
    const [white, black] = i % 2 ? ['Them', 'Us'] : ['Us', 'Them'];
    // Two plies differ, so no game counts as a copy of another.
    const tail = ['a3 a6', 'h3 h6', 'a4 g5', 'h4 h5', 'd3 b6', 'f3 b5'][i >> 1];
    const pgn = `[White "${white}"]\n[Black "${black}"]\n[Result "${i % 4 < 2 ? '1-0' : '0-1'}"]\n[UTCDate "2026.01.${String(i + 1).padStart(2, '0')}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Site "https://lichess.org/abcdef${String(i).padStart(2, '0')}"]\n\n${lines[i % 2]} 7. ${tail} ${i % 4 < 2 ? '1-0' : '0-1'}`;
    await c.request('games.importPgn', { pgn });
  }
  return { app, c };
}

type Client = Awaited<ReturnType<typeof client>>;
const trait = async (c: Client, topic: string) => (await c.request('play.picture', {})).traits.find((t) => t.topic === topic)!;

it('counts from the games the Player has now, and keeps nothing', async () => {
  const { app, c } = await withGames();
  app.app.db.prepare(`UPDATE games SET pgn = replace(pgn, '[Result', '[TimeControl "600"]\n[Result')`).run();
  const lost = async () => (await c.request('play.picture', {})).clock.kinds[0]?.lost;
  expect(await trait(c, 'time')).toMatchObject({ verdict: 'few', again: null });
  expect(await lost()).toBe(6);
  // A deleted game no longer counts, with nothing to clean up.
  await c.request('games.delete', { gameId: rows<{ id: number }>(app, "SELECT id FROM games WHERE player_side = 'black' AND result = '1-0' LIMIT 1")[0]!.id });
  expect(await lost()).toBe(5);
  expect(rows(app, 'SELECT * FROM coach_calls')).toEqual([]);
  await lookIdle(app.app.context);
});

it('holds the Player’s clock against the opponents’, with White and with Black', async () => {
  const { app, c } = await withGames();
  const add = app.app.db.prepare("UPDATE games SET player_side = ?, result = ?, pgn = ? WHERE id = ?");
  const ids = rows<{ id: number }>(app, 'SELECT id FROM games').map((g) => g.id);
  const copy = app.app.db.prepare("INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at) SELECT kind, source, source_id || 'b', pgn, start_fen, moves || ' a2a4', white, black, player_side, result, opening, played_at, imported_at FROM games WHERE id = ?");
  for (const id of [...ids]) ids.push(Number(copy.run(id).lastInsertRowid));
  // The Player is Black in 16 of 24 and loses 10 of those on time; as White they win 4 on time.
  ids.forEach((id, i) => {
    const side = i < 16 ? 'black' : 'white';
    add.run(side, '1-0', `[White "${side === 'white' ? 'Us' : 'Them'}"]\n[Black "${side === 'white' ? 'Them' : 'Us'}"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[TimeControl "600"]\n[Termination "${i < 10 || i >= 20 ? 'Time forfeit' : 'Normal'}"]\n\n1. Nf3 Nf6 1-0`, id);
  });
  app.app.db.exec("UPDATE games SET white = 'Us', black = 'Them' WHERE player_side = 'white'; UPDATE games SET white = 'Them', black = 'Us' WHERE player_side = 'black'");
  expect((await trait(c, 'time')).because).toEqual([
    'In your last 24 rated games slower than bullet your time ran out 10 times, and your opponents’ 4 times.',
  ]);
  await lookIdle(app.app.context);
});

it('leaves out the sample game and Engine Games', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'sample'").run();
  const picture = await c.request('play.picture', {});
  expect(picture).toMatchObject({ games: 0, looking: null, repeats: [], ideas: [] });
  expect(picture.traits.map((t) => t.verdict)).toEqual(picture.traits.map(() => 'few'));
});

it('has the Engine look through each game once, also one looked through before ideas had a name', async () => {
  const { app, c } = await withGames();
  expect((await c.request('play.picture', {})).looking).toEqual({ done: 0, total: 12 });
  await lookIdle(app.app.context);
  expect(await c.request('play.picture', {})).toMatchObject({ games: 12, looking: null });
  // Second chances looks through the newest games itself and keeps the same counts.
  const before = rows(app, 'SELECT * FROM game_turns ORDER BY game_id');
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  expect(rows(app, 'SELECT * FROM game_turns ORDER BY game_id')).toEqual(before);
  app.app.db.prepare('UPDATE game_turns SET ideas = NULL WHERE game_id = (SELECT MIN(game_id) FROM game_turns)').run();
  expect((await c.request('play.picture', {})).looking).toEqual({ done: 11, total: 12 });
  await lookIdle(app.app.context);
  expect(rows(app, 'SELECT * FROM game_turns ORDER BY game_id')).toEqual(before);
});

it('counts games beside Second chances once that has two to practise on, not when it is through with all of them', async () => {
  const { app, c } = await withGames();
  const scans = () => rows<{ n: number }>(app, 'SELECT COUNT(*) AS n FROM game_scans')[0]!.n;
  const { sweep } = app.app.context.desktopEngine;
  const beside: number[] = [];
  vi.spyOn(app.app.context.desktopEngine, 'sweep').mockImplementation(function (this: unknown, ...args) { if (args[0].length > 1) beside.push(scans()); return sweep.apply(app.app.context.desktopEngine, args); });
  await Promise.all([c.request('chances.next', {}), c.request('play.picture', {})]);
  await lookIdle(app.app.context);
  expect(beside.slice(0, 2)).toEqual([0, 1]);
  // More than one for each scan: the other ones are this picture's.
  expect(beside.filter((n) => n >= 2 && n < 12).length).toBeGreaterThan(10);
  await scanIdle(app.app.context);
});

it('tells a screen that follows along of each game Second chances has looked through, not only of the last', async () => {
  const { app, c } = await withGames();
  const heard = () => c.events.filter((e) => e.kind === 'player-picture').length;
  const before = heard();
  await Promise.all([c.request('chances.next', {}), c.request('play.picture', {})]);
  await vi.waitFor(() => expect(heard()).toBeGreaterThan(before), 20_000);
  const picture = await c.request('play.picture', {});
  expect(picture.games).toBeGreaterThan(0);
  expect(picture.games).toBeLessThan(12);
  await lookIdle(app.app.context);
});

it('compares the Player with others rated as they were in these games, not as they are now or in other time controls', async () => {
  const { app, c } = await withGames();
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  const { db } = app.app;
  // The profile's rating says 1500, and so did these games.
  const typical = async () => /do it (\d+) times/.exec((await trait(c, 'taken')).because[0]!)![1];
  expect(await typical()).toBe('2');
  db.prepare("INSERT OR REPLACE INTO rating_pools (id, pool, blitz) VALUES (1, 'rapid', 900)").run();
  db.prepare(`UPDATE games SET source = 'lichess', pgn = replace(pgn, '[Result', '[Event "Rated rapid game"]\n[Result')`).run();
  expect(await typical()).toBe('2');
  db.prepare(`UPDATE games SET pgn = replace(pgn, '"1500"', '"1000"')`).run();
  expect(await typical()).toBe('4');
});

it('tells the Coach each of the Player’s ratings by name, and which kinds of games were counted', async () => {
  const { app, c } = await withGames();
  // Four of the twelve were blitz, and the Player's rating there is another one.
  app.app.db.prepare(`UPDATE games SET source = 'lichess', pgn = replace(pgn, '[Result', '[Event "Rated rapid game"]\n[Result')`).run();
  app.app.db.prepare(`UPDATE games SET pgn = replace(replace(pgn, 'Rated rapid', 'Rated blitz'), '"1500"', '"1210"') WHERE id IN (SELECT id FROM games ORDER BY played_at LIMIT 4)`).run();
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'Is my blitz rating improving?' });
  expect(app.coach.lastBrief?.player?.slice(0, 4)).toEqual([
    expect.stringMatching(/^What to work on: They moved: what can they take, now and after your move\? In 12 games you left a piece or pawn to be taken 0 times/),
    'Rating, Lichess rapid: 1500 now, after 8 rated games in the past year. Too early to say whether it is getting better.',
    'Rating, Lichess blitz: 1210 now, after 4 rated games in the past year. Too early to say whether it is getting better.',
    "Counted in the Player's last 12 games (8 Lichess rapid, 4 Lichess blitz).",
  ]);
});

it('holds no bullet against what is typical, and says so', async () => {
  const { app, c } = await withGames();
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  expect((await trait(c, 'taken')).because[0]).toContain('In 12 games you left');
  app.app.db.prepare(`UPDATE games SET pgn = replace(pgn, '[Result', '[TimeControl "60+0"]\n[Result') WHERE id IN (SELECT id FROM games ORDER BY played_at LIMIT 5)`).run();
  expect((await trait(c, 'taken')).verdict).toBe('few');
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'What are my weaknesses?' });
  expect(app.coach.lastBrief?.player?.join('\n')).toContain("in the Player's last 12 games (5 Lichess bullet). Your bullet games aren’t compared");
});

it('counts losses on time, those in a winning position apart, not games they left with time to spare, and mistakes played at once', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  app.app.db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  // The Player is White: Black gives a queen away at move 3, or White does at once with 9 minutes left.
  const won = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Qg5 4. Nxg5 Nf6 5. d3';
  const hung = '1. e4 {[%clk 0:10:00]} d5 {[%clk 0:10:00]} 2. exd5 {[%clk 0:09:00]} Qxd5 {[%clk 0:09:50]} 3. Qg4 {[%clk 0:08:58]} Bxg4 {[%clk 0:09:40]}';
  const games = [[won, 'a6', 'Time forfeit'], [won, 'b6', 'Normal'], [hung, '', 'Time forfeit'], [`${hung} 4. f3 {[%clk 0:08:00]}`, '', 'Normal']];
  for (const [i, [moves, last, how]] of games.entries()) {
    await c.request('games.importPgn', { pgn: `[Event "Rated rapid game"]\n[Site "https://lichess.org/abcdef0${i}"]\n[White "Us"]\n[Black "Them"]\n[UTCDate "2026.01.0${i + 1}"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[TimeControl "600+0"]\n[Termination "${how}"]\n\n${moves} ${last} 0-1` });
  }
  // The clock needs no Engine: every loss on time counts before a game is looked through.
  expect((await c.request('play.picture', {})).clock.kinds).toEqual([{ name: 'Lichess rapid', looked: 0, lost: 4, onTime: 1 }]);
  await lookIdle(app.app.context);
  expect((await c.request('play.picture', {})).clock).toMatchObject({ kinds: [{ name: 'Lichess rapid', looked: 4, lost: 4, onTime: 1, winning: 1 }], moves: { of: 5, quick: 2 }, mistakes: { of: 2, quick: 2 } });
  // Of the two that weren't lost on time, they were a queen up when they resigned the second and a queen down in the last.
  expect(await trait(c, 'resigning')).toMatchObject({ verdict: 'few', last: [{ gameId: 2, ply: 10, move: 'move 5' }] });
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'How many games did I lose on time?' });
  const { player, lately } = app.coach.lastBrief!;
  expect(player).toContain('The clock: Lichess rapid: 1 of your last 4 losses was on time (other players: about 1 in 20). You were winning then.');
  for (const how of ['lost on time in', 'lost by leaving the game in']) expect(lately!.filter((l) => l.includes(how))).toHaveLength(1);
  expect(lately!.filter((l) => l.includes('Clocks at the end: the Player 8:00, the opponent 9:40, of 10:00.'))).toHaveLength(1);
});

it('counts losses on time by speed in the games whose number stands beside them, however much bullet came after', async () => {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  const { db } = app.app;
  db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  const add = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES ('imported', 'pgn', ?, ?, ?, 'e2e4', 'Us', 'Them', 'white', '0-1', '', ?, '2026-01-01')`);
  const lost = (i: number, seconds: number, how: string) => {
    const id = add.run(`${i}`, `[Site "https://lichess.org/x"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[TimeControl "${seconds}+0"]\n[Termination "${how}"]\n\n1. e4 0-1`, INITIAL_FEN, new Date(Date.UTC(2025, 0, 1, i)).toISOString()).lastInsertRowid;
    db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, '[]', '[]')").run(id);
  };
  for (let i = 0; i < 30; i++) lost(i, 600, i < 12 ? 'Time forfeit' : 'Normal');
  for (let i = 30; i < 340; i++) lost(i, 60, i % 2 ? 'Time forfeit' : 'Normal');
  const { clock, traits } = await c.request('play.picture', {});
  expect(traits.find((t) => t.topic === 'time')!.because[0]).toContain('In your last 30 rated games slower than bullet your time ran out 12 times');
  expect(clock.kinds).toMatchObject([{ name: 'Lichess bullet', looked: 300, lost: 300, onTime: 150 }, { name: 'Lichess rapid', looked: 0, lost: 30, onTime: 12 }]);
});

it('looks through the newest games first, also those that come in meanwhile', async () => {
  const { app, c } = await withGames();
  const swept: string[] = [];
  const engine = app.app.context.desktopEngine;
  const sweep = engine.sweep.bind(engine);
  let imported: Promise<unknown> | undefined;
  engine.sweep = async (moves, ...rest) => {
    swept.push(moves.join(' '));
    await (imported ??= c.request('games.importPgn', { pgn: '[White "Us"]\n[Black "Them"]\n[Result "1-0"]\n[UTCDate "2026.02.01"]\n\n1. d4 d5 2. c4 e6 1-0' }));
    return sweep(moves, ...rest);
  };
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  expect(swept).toHaveLength(13);
  expect(swept[1]).toBe('d2d4 d7d5 c2c4 e7e6');
});

it('counts a game again from the other side when the Player says they were the other side', async () => {
  const { app, c } = await withGames();
  app.app.db.prepare('UPDATE profile SET rating_username = NULL, rating_site = NULL').run();
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  const { id } = rows<{ id: number }>(app, "SELECT id FROM games WHERE player_side = 'white' LIMIT 1")[0]!;
  const turns = () => rows<{ turns: string }>(app, 'SELECT turns FROM game_turns WHERE game_id = ?', id)[0]?.turns;
  const asWhite = turns();
  await c.request('games.setSide', { gameId: id, playerSide: 'black' });
  expect(turns()).toBeUndefined();
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  expect(turns()).toBeDefined();
  expect(turns()).not.toBe(asWhite);
});

/** Games of the linked Player, one a day, oldest first, each from its first moves. */
async function withOpenings(openings: { side: 'white' | 'black'; moves: string }[]) {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  app.app.db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  for (const [i, { side, moves }] of openings.entries()) {
    const [white, black] = side === 'white' ? ['Us', 'Them'] : ['Them', 'Us'];
    const day = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10).replaceAll('-', '.');
    await c.request('games.importPgn', { pgn: `[White "${white}"]\n[Black "${black}"]\n[Result "1/2-1/2"]\n[UTCDate "${day}"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n\n${moves} 1/2-1/2` });
  }
  return { app, c };
}
const positionAfter = (...uci: string[]) => positionKey(playLine(INITIAL_FEN, uci).at(-1)!.fenAfter);

it('knows a mistake the Player keeps making and one they got over, and offers the first again', async () => {
  const wrong = { side: 'black' as const, moves: '1. e4 e5 2. Qh5 g6 3. Qxe5+ Qe7' };
  const right = (last: string) => ({ side: 'black' as const, moves: `1. e4 e5 2. Qh5 Nc6 3. ${last}` });
  const queen = { side: 'white' as const, moves: '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4' };
  const { app, c } = await withOpenings([wrong, queen, wrong, right('Bc4 g6'), queen, right('Nc3 Nf6'), right('d3 Nf6'), right('g3 g6'), right('c3 Nf6'), queen]);
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  const { repeats } = await c.request('play.picture', {});
  const givesQueen = positionAfter('e2e4', 'd7d5', 'e4d5', 'd8d5');
  expect(repeats).toEqual([
    { positions: [givesQueen], state: 'again', opening: expect.stringContaining('Scandinavian') as string, moves: [{ move: '3. Qg4', times: 3 }], last: [expect.objectContaining({ ply: 5, move: '3. Qg4' }), expect.anything(), expect.anything()], times: 3, wrong: 3, since: 0, right: [], tryIt: givesQueen },
    { positions: [positionAfter('e2e4', 'e7e5', 'd1h5')], state: 'over', opening: expect.any(String) as string, moves: [{ move: '2… g6', times: 2 }], last: [expect.objectContaining({ ply: 4 }), expect.anything()], times: 7, wrong: 2, since: 5, right: [expect.anything(), expect.anything(), expect.anything()], tryIt: positionAfter('e2e4', 'e7e5', 'd1h5') },
  ]);
  expect((await c.request('chances.next', { position: givesQueen })).chance).toMatchObject({ position: givesQueen });
  // One of the moves there is new, and the search that counts hasn't got to it: what the others show still stands.
  app.app.db.prepare("DELETE FROM checked_moves WHERE uci = 'b8c6'").run();
  expect((await c.request('play.picture', {})).repeats.map((r) => r.wrong)).toEqual([3, 2]);
  await lookIdle(app.app.context);
  expect((await c.request('play.picture', {})).repeats).toEqual(repeats);

  // The Coach hears of it when the Player asks about that move, and of nothing when they ask about another.
  const fen = playLine(INITIAL_FEN, ['e2e4', 'd7d5', 'e4d5', 'd8d5']).at(-1)!.fenAfter;
  const ask = (moveUci: string) => c.request('coach.ask', { job: 'why', fen, recentMoves: ['e4', 'd5', 'exd5', 'Qxd5'], playerSide: 'white', moveUci, question: 'Why?' });
  await ask('d1g4');
  expect(app.coach.lastBrief?.player?.[0]).toBe('You had this position 3 times and went wrong every time, with 3. Qg4.');
  await ask('b1c3');
  expect(app.coach.lastBrief).not.toHaveProperty('player');
});

it('still knows what the Player got over 300 games later, and no longer says that an old mistake keeps happening', async () => {
  const wrong = { side: 'black' as const, moves: '1. e4 e5 2. Qh5 g6 3. Qxe5+ Qe7' };
  const right = (last: string) => ({ side: 'black' as const, moves: `1. e4 e5 2. Qh5 Nc6 3. ${last}` });
  const queen = { side: 'white' as const, moves: '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4' };
  const { app, c } = await withOpenings([wrong, queen, wrong, right('Bc4 g6'), queen, right('Nc3 Nf6'), right('d3 Nf6'), right('g3 g6'), right('c3 Nf6'), queen]);
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  const states = async () => (await c.request('play.picture', {})).repeats.map((r) => r.state);
  expect(await states()).toEqual(['again', 'over']);
  const { db } = app.app;
  const game = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    SELECT kind, source, ?, pgn, start_fen, 'd2d4 d7d5', white, black, player_side, result, opening, ?, imported_at FROM games LIMIT 1`);
  const turns = db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, '[]', '[]')");
  for (let i = 0; i < 300; i++) turns.run(game.run(`later${i}`, new Date(Date.UTC(2027, 0, 1) + i * 3_600_000).toISOString()).lastInsertRowid);
  expect(await states()).toEqual(['over']);
});

it('sees one decision in positions that hardly differ, and asks the second one only when the first is no longer fresh', async () => {
  // The queen goes to g4 again, where the bishop takes it, whatever the pawns on the edge do.
  const plain = { side: 'white' as const, moves: '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4' };
  const edge = { side: 'white' as const, moves: '1. a4 d5 2. e4 a6 3. exd5 Qxd5 4. Qg4 Bxg4' };
  const right = { side: 'white' as const, moves: '1. h3 d5 2. e4 h6 3. exd5 Qxd5 4. Nc3 Qa5' };
  // Here the queen on g4 is safe: another decision, though all the rest is alike.
  const covered = { side: 'white' as const, moves: '1. e4 d5 2. exd5 e6 3. dxe6 Bxe6 4. d4 Bd5' };
  const { app, c } = await withOpenings([plain, edge, covered, right]);
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  const first = positionAfter('e2e4', 'd7d5', 'e4d5', 'd8d5');
  const second = positionAfter('a2a4', 'd7d5', 'e2e4', 'a7a6', 'e4d5', 'd8d5');
  const known = async () => (await c.request('play.picture', {})).repeats;
  expect(await known()).toMatchObject([{
    positions: [second, first, positionAfter('h2h3', 'd7d5', 'e2e4', 'h7h6', 'e4d5', 'd8d5')], state: 'again', asked: 'Qxd5', moves: [{ move: 'Qg4', times: 2 }], times: 3, wrong: 2, since: 1,
    last: [{ move: '4. Qg4' }, { move: '3. Qg4' }], right: [{ move: '4. Nc3' }], tryIt: second,
  }]);
  // Solved once, it comes back in some days, and until then the other position would only repeat the answer.
  await c.request('chances.answer', { position: second, uci: 'b1c3' });
  expect((await known())[0]!.tryIt).toBeNull();
  app.clock.advance(8 * 86_400_000);
  expect((await known())[0]!.tryIt).toBe(first);
});

it('offers a move that went wrong for the first ten moves, not a newer one that was right', async () => {
  const queen = { side: 'white' as const, moves: '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4' };
  const { app, c } = await withOpenings([queen, { side: 'white', moves: '1. d4 d5 2. c4 e6 3. Nc3 Nf6' }]);
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  // The newest game's 2. c4, as a position the Player held: Second chances asks about those too (issue 764).
  const { db } = app.app;
  const held = positionAfter('d2d4', 'd7d5');
  const wrong = rows<{ data: string }>(app, 'SELECT data FROM second_chances')[0]!;
  db.prepare('INSERT INTO second_chances (game_id, ply, position, win_loss, reach, data) SELECT id, 3, ?, 0, 1, ? FROM games ORDER BY played_at DESC LIMIT 1').run(held, wrong.data);
  expect(rows(app, 'SELECT position FROM second_chances')).toHaveLength(2);
  expect((await trait(c, 'opening-moves')).again).toBe(positionAfter('e2e4', 'd7d5', 'e4d5', 'd8d5'));
});

it('keeps offering a mistake that repeats once it is older than the games Second chances looks through', async () => {
  const queen = { side: 'white' as const, moves: '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4' };
  const later = Array.from({ length: 40 }, (_, i) => ({ side: 'white' as const, moves: `1. d4 d5 2. c4 e6 3. Nc3 Nf6 ${i % 2 ? '4. Bg5' : '4. Nf3'}` }));
  const { app, c } = await withOpenings([queen, queen, ...later]);
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  const position = positionAfter('e2e4', 'd7d5', 'e4d5', 'd8d5');
  expect((await c.request('play.picture', {})).repeats).toMatchObject([{ positions: [position], state: 'again', tryIt: position }]);
  // It is asked when the Player comes for it, and stays out of the day's own.
  expect((await c.request('chances.next', { position })).chance?.position).toBe(position);
  expect((await c.request('chances.next', {})).chance?.position).not.toBe(position);
});

it('gives the Coach the whole picture, and no position, for a question about the Player', async () => {
  const { app, c } = await withGames();
  await c.request('play.picture', {});
  await lookIdle(app.app.context);
  const ask = (question?: string) => c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], ...(question ? { question } : {}) });
  const reply = await ask('What should I work on?');
  expect(reply).toMatchObject({ arrows: [], engineQuestions: 0 });
  const brief = app.coach.lastBrief!;
  expect(brief).toMatchObject({ job: 'about-player', question: 'What should I work on?', candidates: [] });
  expect(brief.player!.slice(0, 2)).toEqual([expect.stringMatching(/^What to work on: They moved: what can they take, now and after your move\? In 12 games you left a piece or pawn to be taken 0 times/), "Counted in the Player's last 12 games."]);
  await expect(ask()).rejects.toThrow('There is no question.');
});

it.each([
  // White's knight on e5 could be taken before the move too.
  ['already', 'e2e4 e7e5 g1f3 b8c6 f3e5 a7a6', 'a2a3', { role: 'knight', square: 'e5' }],
  ['moved', 'e2e4 d7d5', 'd1g4', { role: 'queen', square: 'g4' }],
  // The knight on c3 kept the pawn on e4.
  ['uncovered', 'e2e4 g8f6 b1c3 a7a6', 'c3b5', { role: 'pawn', square: 'e4' }, 'f6e4'],
])('tells a piece that was %s from the others', (how, before, uci, piece, reply?: string) => {
  const moves = before.split(' ');
  const { fenBefore, fenAfter } = playLine(INITIAL_FEN, [...moves, uci]).at(-1)!;
  expect(leftBehind({ side: 'white', uci, fenBefore, fenAfter }, reply)).toMatchObject({ how, piece });
});

/** 10. Nxe4 is clearly the best move, and on the board it isn't the only capture that suggests itself. */
const HARD = '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5 6. Bb5+ Bd7 7. Bxd7+ Qxd7 8. Nf5 Nxe4 9. Nxg7+ Bxg7 10. Nxe4 d5';

/** One game of the Player's with that move, where Maia-3 expects it of this share of players. */
async function withHard(share: number, tails = ['O-O']) {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  app.app.db.prepare("UPDATE profile SET onboarded = 1, rating = 1500, rating_site = 'lichess', rating_username = 'Us' WHERE id = 1").run();
  for (const [i, tail] of tails.entries()) await c.request('games.importPgn', { pgn: `[White "Us"]\n[Black "Them"]\n[Result "1-0"]\n[UTCDate "2026.01.0${i + 1}"]\n\n${HARD} 11. ${tail} 1-0` });
  const { moves: game } = await c.request('games.get', { gameId: 1 });
  const { temptingMoves } = app.app.context;
  const status = vi.spyOn(temptingMoves, 'status').mockReturnValue({ source: 'off', model: 'off', detail: '' });
  vi.spyOn(temptingMoves, 'suggestMaia').mockImplementation(async ({ moves }) => ({ moves: [], probabilities: new Map([[game[moves.length]!, moves.length === 18 ? share : 0.9]]) }));
  const look = async () => {
    await c.request('play.picture', {});
    await lookIdle(app.app.context);
    await scanIdle(app.app.context);
    return (await c.request('play.picture', {})).best;
  };
  return { app, c, look, arrive: () => status.mockReturnValue({ source: 'maia', model: 'ready', detail: '' }) };
}

it('keeps the hard moves the Player found, once Maia-3 is here, and tells the Coach', async () => {
  const { app, c, look, arrive } = await withHard(0.1);
  expect(await look()).toEqual([]);
  expect(rows(app, 'SELECT hard_finds FROM game_turns')).toEqual([{ hard_finds: null }]);
  arrive();
  expect(await look()).toMatchObject([{ ply: 19, move: '10. Nxe4' }]);
  expect((await c.request('play.picture', {})).looking).toBeNull();
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'What is the best move I ever played?' });
  expect(app.coach.lastBrief?.player?.join('\n')).toContain('10. Nxe4 on 1 January 2026.');
});

it('looks through a game that comes in before it goes on to the best moves of older ones', async () => {
  const { app, c, look, arrive } = await withHard(0.1, ['O-O', 'Bg5']);
  arrive();
  const count = (which: string) => rows(app, `SELECT 1 FROM game_turns WHERE ${which}`).length;
  const known: boolean[] = [];
  const maia = vi.mocked(app.app.context.temptingMoves.suggestMaia);
  const guess = maia.getMockImplementation()!;
  maia.mockImplementation(async (req) => {
    if (maia.mock.calls.length === 1) await c.request('games.importPgn', { pgn: `[White "Us"]\n[Black "Them"]\n[Result "1-0"]\n[UTCDate "2026.01.09"]\n\n${HARD} 11. O-O 1-0` });
    if (count('hard_finds IS NOT NULL') === 1) known.push(count('game_id = 3') === 1);
    return guess(req);
  });
  await look();
  expect(count('hard_finds IS NOT NULL')).toBe(3);
  expect(new Set(known)).toEqual(new Set([true]));
});

it.each([['many at their level find', 0.4, ['O-O']], ['they had met before', 0.1, ['O-O', 'Bg5']]])('names no move that %s', async (_, share, tails) => {
  const { app, look, arrive } = await withHard(share, tails);
  arrive();
  expect(await look()).toEqual([]);
  expect(rows<{ hard_finds: string }>(app, 'SELECT hard_finds FROM game_turns').map((r) => r.hard_finds)).toEqual(tails.map(() => (share < 0.2 ? '[[19,0.1]]' : '[]')));
});
