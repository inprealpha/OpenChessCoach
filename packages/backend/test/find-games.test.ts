import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { findGames, playingDay, type GameFilters } from '../src/find-games.ts';
import { dayOf } from '../src/lately.ts';
import { client, instance } from './helpers.ts';

type App = Awaited<ReturnType<typeof instance>>;
interface Game { won: boolean; clock?: string; opening?: string; side?: 'white' | 'black'; mine?: number; theirs?: number; daysAgo?: number; moves?: number }

/** One rated chess.com game of the Player's, with the ratings its PGN gives. */
function add({ app: { db, context } }: App, { won, clock = '600', opening = 'Italian Game', side = 'white', mine = 1000, theirs = 1000, daysAgo = 1, moves = 30 }: Game): number {
  const [white, black] = side === 'white' ? [mine, theirs] : [theirs, mine];
  const at = new Date(context.clock.now().getTime() - daysAgo * 86_400_000).toISOString();
  const n = Number((db.prepare('SELECT count(*) AS n FROM games').get() as { n: number }).n);
  return Number(db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES ('imported', 'chesscom', ?, ?, ?, ?, 'a', 'b', ?, ?, ?, ?, ?)`).run(
    `g${n}`, `[WhiteElo "${white}"]\n[BlackElo "${black}"]\n[TimeControl "${clock}"]\n\n1. e4 *`, INITIAL_FEN, Array.from({ length: moves / 2 }, () => 'e2e4 e7e5 e1e2 e8e7').join(' '),
    side, won === (side === 'white') ? '1-0' : '0-1', opening, at, at).lastInsertRowid);
}

const many = (app: App, n: number, wins: number, game: Omit<Game, 'won'>) => Array.from({ length: n }, (_, i) => add(app, { ...game, won: i < wins }));
const empty = () => instance({ seed: 'empty' });
const find = (app: App, f: GameFilters) => findGames(app.app.context, f);

it('says that a bad score in an opening is luck unless it is far more than luck does', async () => {
  const app = await empty();
  many(app, 15, 5, { opening: 'Three Knights Opening' });
  many(app, 300, 60, { opening: 'Caro-Kann Defense: Advance Variation', side: 'black' });
  many(app, 300, 170, {});
  expect(find(app, { opening: 'three knights' })).toMatch(/^15 of their 615 games since .*: won 5, lost 10, drew 0\.\n.*a score of 33%.*not more than luck/);
  expect(find(app, { opening: 'Caro Kann Defence' })).toMatch(/a score of 20%.*worse than in the other games, and more than luck/);
  expect(find(app, { opening: 'Dutch' })).toMatch(/^None of the 615 games since Yesterday fits\. The openings they play most: .*Caro-Kann Defense/);
});

it('counts what was played after midnight to the evening before, as the main menu does', async () => {
  const app = await empty();
  const at = (day: number, hour: number) => new Date(2026, 4, day, hour).toISOString();
  const played = [[19, 23], [20, 1], [20, 22], [21, 0]].map(([day, hour]) => ({ id: add(app, { won: true }), at: at(day!, hour!) }));
  for (const g of played) app.app.db.prepare('UPDATE games SET played_at = ? WHERE id = ?').run(g.at, g.id);
  const now = new Date(2026, 4, 21, 0, 30);
  expect(played.map((g) => dayOf(g.at, now))).toEqual(['Yesterday', 'Yesterday', 'Today', 'Today']);
  expect(playingDay(now)).toBe('2026-05-20');
  expect(find(app, { from: '2026-05-20' })).toMatch(/^2 of their 4 games/);
});

it('counts by opening only the rated games, as the score beside it does', async () => {
  const app = await empty();
  many(app, 20, 5, {});
  many(app, 300, 150, { opening: 'Ruy Lopez' });
  for (const id of many(app, 8, 8, {})) app.app.db.prepare("UPDATE games SET pgn = '[Event \"Casual game\"]\n' || pgn WHERE id = ?").run(id);
  expect(find(app, {})).toContain('Italian Game as White: won 5, lost 15, drew 0, 25% where');
});

it('says how long the games were, so that 3 minutes aren’t taken for slow', async () => {
  const app = await empty();
  many(app, 3, 1, { clock: '180' });
  many(app, 5, 1, { clock: '300+5' });
  expect(find(app, {})).toContain('\nMinutes and added seconds: 5 at 5+5, 3 at 3+0.\n');
});

it('says how many of the wins and of the losses were on time', async () => {
  const app = await empty();
  const ids = many(app, 5, 2, {});
  for (const id of [ids.at(-1)!, ids[0]!]) app.app.db.prepare("UPDATE games SET pgn = '[Termination \"b won on time\"]\n' || pgn WHERE id = ?").run(id);
  expect(find(app, {})).toContain('Won on time: 1 of the 2.\nLost on time: 1 of the 3.');
});

it('calls nothing more than luck that luck alone does one time in ten', async () => {
  const app = await empty();
  many(app, 24, 7, { side: 'black' });
  many(app, 300, 150, {});
  expect(find(app, { color: 'black' })).toMatch(/a score of 29%.*not more than luck.* about 1 time in 10/);
});

it('never takes who plays on in lost games for somebody weak at long ones', async () => {
  const app = await empty();
  const looked = (id: number, turns: number[][]) => app.app.db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(id, JSON.stringify(turns));
  // Losing when move 41 begins; lost since move 25, so without a turn after it; and level until move 50.
  looked(add(app, { won: false, moves: 60 }), [[81, -0.7, 0, 0]]);
  looked(add(app, { won: false, moves: 60 }), [[49, -0.2, 0.7, 0]]);
  looked(add(app, { won: false, moves: 60 }), [[81, 0, 0, 0], [99, 0, 0.9, 0]]);
  many(app, 30, 0, { moves: 60 });
  many(app, 60, 60, {});
  const text = find(app, { minMoves: 41 });
  expect(text).toContain('whoever seldom resigns loses more long ones');
  expect(text).toContain('Of the 3 they lost that were looked through, they were already losing at move 41 in 2.');
  expect(text).not.toMatch(/luck|expected/);
});

it('takes the ratings before the game, which chess.com writes down after it', async () => {
  const app = await empty();
  // Ten losses and ten wins between equals, by turns: after each the loser looks 32 points weaker.
  for (let i = 0; i < 20; i++) add(app, { won: i % 2 === 1, mine: i % 2 ? 1016 : 1000, theirs: i % 2 ? 984 : 1016 + 16, daysAgo: 30 - i });
  add(app, { won: false, mine: 1000, theirs: 1200, daysAgo: 1 });
  expect(find(app, { opponent: 'stronger' })).toMatch(/^1 of their 21 games/);
  expect(find(app, { opponent: 'weaker' })).toMatch(/^None/);
});

it('gives no verdict on chess.com opponents who may only look weaker because they lost, but one that goes against that', async () => {
  const against = async (won: boolean) => {
    const app = await empty();
    many(app, 60, 30, { daysAgo: 60 });
    // The Player's own rating moves 8 points with each of these, the opponent's looks 60 lower after it.
    for (let i = 0; i < 20; i++) add(app, { won, mine: 1000 + (won ? 8 : -8) * (i + 1), theirs: 940 + (won ? 8 : -8) * (i + 1), daysAgo: 30 - i });
    return find(app, { opponent: 'weaker' });
  };
  const beaten = await against(true);
  expect(beaten).toMatch(/^20 of their 80 games since .*: won 20, lost 0, drew 0\.\nWeaker is by 30 points or more before the game/);
  expect(beaten).toContain('That says nothing: chess.com keeps only the ratings after a game');
  expect(beaten).not.toContain('luck');
  expect(await against(false)).toMatch(/a score of 0%, where 57% would be expected.*Luck seldom gives a gap that size/);
});

it('says what made drawn games a draw', async () => {
  const app = await empty();
  const drew = (end: string, moves?: string, start = INITIAL_FEN) => app.app.db.prepare("UPDATE games SET result = '1/2-1/2', start_fen = ?, moves = coalesce(?, moves), pgn = '[Termination \"' || ? || '\"]' || pgn WHERE id = ?")
    .run(start, moves ?? null, end, add(app, { won: true }));
  drew('Normal', 'c1c7', 'k7/8/1K6/8/8/8/8/2Q5 w - - 0 1');
  drew('Game drawn by timeout vs insufficient material', 'e2e4');
  drew('Game drawn by timeout vs insufficient material', 'e2e4');
  drew('Normal', 'e2e4');
  const text = find(app, { result: 'drew' });
  expect(text).toContain('Drawn by: time running out 2, something its record doesn’t say 1, stalemate 1.');
  expect(text).toContain('Italian Game, drew by stalemate in 1 moves');
});

it('counts a kind of mistake against the other games that ended the same way', async () => {
  const app = await empty();
  const looked = (id: number, left: number) => app.app.db.prepare('INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, ?)').run(id, JSON.stringify([[1, 0.8, left ? 0.4 : 0, left]]), '[]');
  looked(add(app, { won: false, opening: 'Ruy Lopez' }), 1);
  looked(add(app, { won: false }), 1);
  looked(add(app, { won: false }), 0);
  looked(add(app, { won: true }), 0);
  const text = find(app, { opening: 'Ruy', result: 'lost', mistake: 'left a piece' });
  expect(text).toContain('Counted in the games they lost that were looked through move by move: 1 of 1 fit "left a piece". Of the others: 1 of 2. Too few games to say whether that is more than luck.');
  expect(text).toContain('Yesterday, chess.com rapid, White, Ruy Lopez, lost in 30 moves, game 1 of 4 that day (1000 against 1000). 1. e4?? left something to be taken');
});

it('counts the wins that got away among the games they were winning, at every speed', async () => {
  const app = await empty();
  const looked = (id: number, before: number) => app.app.db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(id, JSON.stringify([[1, before, 0, 0]]));
  looked(add(app, { won: true }), 0.8);
  looked(add(app, { won: false, clock: '60' }), 0.8);
  looked(add(app, { won: false, clock: '60' }), 0.8);
  looked(add(app, { won: false }), 0.1);
  looked(add(app, { won: true }), 0.1);
  expect(find(app, { gotAway: true })).toContain('Counted in the games they were winning at some point that were looked through move by move: 2 of 3 fit "didn’t win".');
  expect(find(app, { gotAway: true, result: 'lost' })).toContain('2 of 3 fit "lost".');
  expect(find(app, { gotAway: true, color: 'black' })).toMatch(/^None/);
});

it('says of a kind of mistake too whether it is more than luck', async () => {
  const app = await empty();
  const looked = (ids: readonly number[], left: number) => ids.forEach((id, i) => app.app.db.prepare('INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, ?)').run(id, JSON.stringify([[1, 0, i < left ? 0.4 : 0, Number(i < left)]]), '[]'));
  looked(many(app, 40, 20, { side: 'black' }), 24);
  looked(many(app, 40, 20, {}), 20);
  looked(many(app, 40, 20, { opening: 'Ruy Lopez' }), 4);
  expect(find(app, { color: 'black', opening: 'Italian', mistake: 'left a piece' })).toContain('24 of 40 fit "left a piece". Of the others: 24 of 80. Luck seldom gives');
  expect(find(app, { newest: 40, opening: 'Ruy', mistake: 'left a piece' })).toContain('4 of 40 fit "left a piece". Of the others: 44 of 80. That difference is more than luck.');
  expect(find(app, { color: 'white', mistake: 'left a piece', opening: 'Italian' })).toMatch(/20 of 40 fit "left a piece"\. Of the others: 28 of 80\. That difference is not more than luck, .* about 1 time in 10/);
  // Only of the losses: whether a mistake sets them apart shows beside the games they didn't lose.
  expect(find(app, { result: 'lost', mistake: 'missed a mate' })).toMatch(/of 60 fit "missed a mate"\. In the games that ended otherwise: \d+ of 60\. /);
});

it('holds games of one speed against the others at that speed, and finds every saved game', async () => {
  const app = await empty();
  many(app, 1100, 600, { clock: '60' });
  many(app, 30, 10, { daysAgo: 200 });
  many(app, 30, 20, { daysAgo: 200, side: 'black' });
  expect(find(app, { speed: 'rapid' })).toMatch(/^60 of their 60 rapid games since .*: won 30, lost 30, drew 0\.\n\w/);
  expect(find(app, { speed: 'rapid', color: 'black' })).toMatch(/^30 of their 60 rapid games .*\nIn the 30 rated ones a score of 67%/);
  expect(find(app, { speed: 'blitz' })).toBe('None of their 1160 games is blitz.');
  expect(find(app, { newest: 20 })).toMatch(/^20 of their 1160 games/);
});

it('lets the Coach look for what the Player typed about their play, and for nothing else', async () => {
  const app = await empty();
  const c = await client(app);
  add(app, { won: true });
  const asked = async (job: 'about-player' | 'why', question?: string) => {
    await c.request('coach.ask', { job, fen: INITIAL_FEN, recentMoves: [], playerSide: 'white', ...(question ? { question } : { moveUci: 'f2f3' }) });
    return app.coach.lastGames;
  };
  expect(await (await asked('about-player', 'How do I do in the Italian?'))?.findGames({ opening: 'Italian' })).toMatch(/^1 of their 1 games/);
  expect(await asked('why', 'Do I often do this?')).toBeDefined();
  expect(await asked('why')).toBeUndefined();
});

it('tells the Player while the Coach looks through their games', async () => {
  const app = await empty();
  const c = await client(app);
  const answer = app.coach.ask.bind(app.coach);
  app.coach.ask = async (call, show) => (await call.games?.findGames({ color: 'black' }), answer(call, show));
  const said: string[] = [];
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'And as Black?' }, (_text, status) => void (status && said.push(status)));
  expect(said).toEqual(['The Coach is looking through your games…']);
});

it('stops the Coach after a few looks, and tells it what a filter should be', async () => {
  const app = await empty();
  const c = await client(app);
  add(app, { won: true });
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'And as Black?' });
  const games = app.coach.lastGames!;
  expect(await games.findGames({ color: 'blue' })).toMatch(/^That didn't fit/);
  expect(await games.findGames({ from: 'last week' })).toMatch(/^Write a day as/);
  for (let i = 2; i < games.maxCalls; i++) await games.findGames({});
  expect(await games.findGames({})).toBe('You have looked often enough. Answer now.');
});

it('names the piece that was left to be taken, which need not be the one that moved', async () => {
  const app = await empty();
  const id = add(app, { won: false });
  app.app.db.prepare("UPDATE games SET moves = 'e2e4 e7e5 d1h5 g8f6 a2a3 f6h5' WHERE id = ?").run(id);
  app.app.db.prepare('INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, ?)').run(id, '[[5, 0, 0.9, 1]]', '[[5, "free-piece", "allowed"]]');
  expect(find(app, { mistake: 'left a piece' })).toMatch(/3\. a3\?\? left the queen on h5 to be taken \(it could be taken before the move too\)$/);
});

it('says of a move that let the opponent mate only that, and nothing of a piece it left', async () => {
  const app = await empty();
  const id = add(app, { won: false });
  app.app.db.prepare("UPDATE games SET moves = 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7' WHERE id = ?").run(id);
  app.app.db.prepare("UPDATE games SET player_side = 'black' WHERE id = ?").run(id);
  app.app.db.prepare('INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, ?)').run(id, '[[6, 0, 1, 1, "g7g6", "h5f7"]]', '[[6, "mate", "allowed"]]');
  expect(find(app, { mistake: 'allowed a mate' })).toMatch(/3… Nf6\?\? allowed a mate in one or two$/);
  expect(find(app, { mistake: 'left a piece' })).not.toContain('Nf6');
});

it('says that a piece left to be taken wasn’t taken, and what the opponent played', async () => {
  const app = await empty();
  const said = (moves: string) => {
    const id = add(app, { won: false });
    app.app.db.prepare('UPDATE games SET moves = ? WHERE id = ?').run(moves, id);
    app.app.db.prepare('INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, ?)').run(id, '[[5, 0, 0.9, 1, "h5e2", "f6h5"]]', '[]');
    return find(app, { mistake: 'left a piece' });
  };
  expect(said('e2e4 e7e5 d1h5 g8f6 a2a3 b8c6')).toMatch(/3\. a3\?\? left the queen on h5 to be taken \(it could be taken before the move too\) \(the opponent answered 3… Nc6, not 3… Nxh5\)$/);
  expect(said('e2e4 e7e5 d1h5 g8f6 a2a3 f6h5')).toMatch(/to be taken \(it could be taken before the move too\)\n/);
});

it('says when a kind of mistake is what everybody of that rating makes', async () => {
  const says = async (left: number, f: GameFilters = {}, clock?: string) => {
    const app = await empty();
    many(app, 22, 22, { mine: 1400, theirs: 1400, ...(clock ? { clock } : {}) }).forEach((id, i) => app.app.db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(id, JSON.stringify([[1, 0, i < left ? 0.4 : 0, Number(i < left)]])));
    return find(app, { mistake: 'left a piece', ...f });
  };
  expect(await says(13)).toMatch(/13 of 22 fit "left a piece"\. Players of their strength do it in about 1\d of 22 such games, so this is usual, and no habit of their own\./);
  expect(await says(2)).toMatch(/so they do it less often than others\./);
  // Measured for slower games only, and not for every kind of mistake; of won games, only how often it comes in all games.
  expect(await says(13, { mistake: 'any' })).toContain('How often other players do that isn’t counted.');
  expect(await says(13, {}, '60')).toContain('in all their games slower than bullet: too few chances so far to say.');
  expect(await says(13, { result: 'won' })).toContain('Beside other players, in all their games slower than bullet: Keeping your pieces safe: ');
});

it('tells how often others miss a mate where “How you play” compares it', async () => {
  const app = await empty();
  const says = (f: GameFilters) => find(app, { mistake: 'missed a mate', ...f });
  many(app, 40, 20, { mine: 1400, theirs: 1400 }).forEach((id, i) => app.app.db.prepare('INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, ?)').run(id, '[[1, 0, 0, 0]]', JSON.stringify(i < 5 ? [] : [[1, 'mate', i < 20 ? 'missed' : 'took']])));
  expect(says({})).toMatch(/15 of 40 fit "missed a mate"\. Beside other players, in all their games slower than bullet: Seeing a quick mate: .*You had a mate in one or two moves 35 times and played one 20 times \(57%\)\. Players of your strength do in \d+%/);
  expect(says({})).not.toContain('isn’t counted');
});

it('holds the score in endings against how they stood as each began, not against how many they lost', async () => {
  const app = await empty();
  // King, pawn and rooks against the same after 8 plies, and only kings and pawns after 10.
  const START = 'r3k3/p7/8/8/8/8/P7/R2QK3 w - - 0 1';
  const MOVES = 'd1a4 e8f8 a4a7 a8a7 a1b1 a7a2 b1b8 f8g7 b8b2 a2b2 e1d1 b2b8 d1c1 g7g6 c1c2 g6g5';
  const played = (n: number, won: number, before: number | undefined) => {
    for (const id of many(app, n, won, {})) {
      app.app.db.prepare('UPDATE games SET start_fen = ?, moves = ? WHERE id = ?').run(START, MOVES, id);
      app.app.db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')").run(id, JSON.stringify([[1, -0.5, 0, 0], ...(before === undefined ? [] : [[5, before, 0, 0]])]));
    }
  };
  played(40, 18, -0.2);
  played(6, 0, undefined);
  many(app, 5, 5, {});
  const rooks = find(app, { ending: 'rooks' });
  expect(rooks).toMatch(/^46 of their 46 games that were looked through move by move, since .*: won 18, lost 28, drew 0\.\nAs the ending began, 6 were as good as lost already and 0 as good as won\. In the other 40 they scored 45%, where 40% would be expected from how they stood as it began: a difference that may well be luck\./);
  expect(rooks).not.toContain('By opening');
  expect(find(app, { ending: 'pawns' })).toMatch(/^None/);
  app.app.db.prepare('UPDATE game_turns SET turns = replace(turns, ?, ?)').run('-0.2', '0.5');
  expect(find(app, { ending: 'rooks' })).toContain('scored 45%, where 75% would be expected from how they stood as it began: worse, and more than luck.');
});
