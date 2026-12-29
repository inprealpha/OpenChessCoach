import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { LEFT } from '@chess-coach/shared/traits';
import { apartIn, besideOpponents, findMoves } from '../src/find-moves.ts';
import { LOOK_GAMES } from '../src/player-picture.ts';
import { client, instance } from './helpers.ts';

type App = Awaited<ReturnType<typeof instance>>;
const nothing = () => false;

/** A game of the Player's as White that was looked through, with what some of their moves gave up. From the ply `decided` on it was as good as over. */
function add({ app: { db, context } }: App, moves: string, lost: Record<number, number> = {}, already: number[] = [], decided = Infinity): number {
  const at = context.clock.now().toISOString();
  const n = (db.prepare('SELECT count(*) AS n FROM games').get() as { n: number }).n;
  const id = Number(db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES ('imported', 'chesscom', ?, '1. e4 *', ?, ?, 'a', 'b', 'white', '1-0', 'Italian Game', ?, ?)`).run(`g${n}`, INITIAL_FEN, moves, at, at).lastInsertRowid);
  const turns = moves.split(' ').flatMap((uci, i) => (i % 2 || i + 1 >= decided ? [] : [[i + 1, 0.5, lost[i + 1] ?? 0, already.includes(i + 1) ? 1 + LEFT.indexOf('already') : 0, uci]]));
  db.prepare('INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, ?)').run(id, JSON.stringify(turns), '[]');
  return id;
}
const empty = () => instance({ seed: 'empty' });
const find = (app: App, where: string | undefined, { instead, waiting = nothing, quiet = false }: { instead?: string; waiting?: (game: number, ply: number) => boolean; quiet?: boolean } = {}) =>
  findMoves(app.app.context, { where, instead }, waiting, quiet);
/** Which moves fit, by how many: every game has the moves of `line` once. */
const fits = async (line: string, where: string) => {
  const app = await empty();
  add(app, line);
  return Number((await find(app, where)).match(/^Fits: (\d+) of/)?.[1] ?? 0);
};

const QUEEN_OUT = 'e2e4 e7e5 d1h5 b8c6 h5e5 c6e5'; // 1. e4 e5 2. Qh5 Nc6 3. Qxe5+ Nxe5
const CASTLED = 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6 d7c6 e1g1 c8g4 d2d3 g4f3 g2f3';

it('counts how often the Player does something, and how often it was a mistake beside all their moves', async () => {
  const app = await empty();
  add(app, QUEEN_OUT, { 3: 0.05, 5: 0.6 });
  add(app, CASTLED);
  const says = await find(app, "piece = 'queen' AND move <= 8", { instead: "piece = 'knight'" });
  expect(says).toMatch(/^Fits: 2 of their 10 moves, in 1 of all 2 games, with White and with Black\. 1 were a mistake: 50 in 100, where it is 10 in 100 for all their moves\. That is 1 of the 1 mistakes they made in all\. They won 1, lost 0, drew 0 of those games\. Too few rated games to say whether the score means anything\. Their opponents did it 0 times in 0 of the same games: the difference may be luck, so it is too early to say who does it more\. Instead: 1 of their 10 moves, in 1 of all 2 games, with White and with Black\. 0 were a mistake/);
  expect(says).toContain('3. Qxe5+? The Player has White.');
  expect(says).toMatch(/After it the engine goes on Nxe5 .*Better was /);
  expect(await find(app, "castles = 'long'")).toBe('None of the 10 moves in 2 games fits. Their opponents did it 0 times in 0 of the same games: about as often.');
});

it('says how the games went in which they did something early, and nothing of what comes late, where who wins does it more', async () => {
  const app = await empty();
  for (let i = 0; i < 12; i++) add(app, QUEEN_OUT);
  for (let i = 0; i < 12; i++) add(app, CASTLED);
  app.app.db.prepare(`UPDATE games SET pgn = '[WhiteElo "1000"]\n[BlackElo "1000"]\n[TimeControl "600"]\n\n1. e4 *', result = iif(id % 2, '1-0', '0-1')`).run();
  const says = await find(app, "piece = 'queen'");
  expect(says).toContain('They won 6, lost 6, drew 0 of those games. In the 12 rated ones a score of 50%, where 50% would be expected from the ratings and the other games. That is not more than luck');
  const long = await empty();
  add(long, QUEEN_OUT);
  add(long, `${CASTLED} ${'e8e7 g1h1 e7e8 h1g1 '.repeat(2).trim()}`);
  expect(await find(long, "piece = 'king'")).not.toContain('of those games');
});

it('counts moves made once the game was decided too, and says that nobody judged them', async () => {
  const app = await empty();
  add(app, QUEEN_OUT, { 3: 0.6 }, [], 5);
  expect(await find(app, "piece = 'queen'")).toMatch(/^Fits: 2 of their 3 moves, in 1 of all 1 games, with White and with Black\. 1 came once the game was as good as won or lost, where moves aren't judged\. Of the other 1, 1 were a mistake: 100 in 100, where it is 50 in 100/);
  const late = await find(app, "takes = 'pawn'");
  expect(late).toMatch(/^Fits: 1 of their 3 moves, in 1 of all 1 games, with White and with Black, each once the game was as good as won or lost, where moves aren't judged\./);
  expect(late).not.toContain('Qxe5');
});

it('tells what a move is from the side of who moves', async () => {
  expect(await fits(CASTLED, "castles = 'short'")).toBe(1);
  expect(await fits(CASTLED, "piece = 'pawn' AND castled = 'short'")).toBe(2);
  expect(await fits(CASTLED, "takes_back = 1 AND makes_doubled = 1 AND towards_centre = 1 AND takes = 'bishop'")).toBe(1);
  expect(await fits(CASTLED, "piece = 'bishop' AND moved_before = 1 AND was_attacked = 1 AND takes = 'knight' AND pawn_guards = 2")).toBe(1);
  expect(await fits(QUEEN_OUT, 'gives_check = 1 AND guards = 1 AND pawn_guards = 0')).toBe(1);
  expect(await fits('e2e4 e7e5 d2d4 f8b4 b1c3 g8f6 a2a3', "attacks = 'bishop' AND they_moved = 'knight'")).toBe(1);
});

it('says so where a piece hung before the move already, and gives other mistakes as examples first', async () => {
  const app = await empty();
  add(app, QUEEN_OUT, { 1: 0.3, 5: 0.9 }, [5]);
  const says = await find(app, 'move < 9');
  expect(says).toContain('In 1 of the 2 something of theirs could be taken before the move already');
  expect(says.indexOf('1. e4?')).toBeLessThan(says.indexOf('3. Qxe5+?'));
});

it('says whether the Player does it more than their opponents, only where that is more than luck', async () => {
  const each = (n: number, own: (i: number) => number, theirs: (i: number) => number) =>
    besideOpponents(Array.from({ length: n }, (_, i) => own(i)), Array.from({ length: n }, (_, i) => theirs(i)));
  expect(each(100, () => 1, (i) => (i % 2 ? 1 : 0))).toBe('more');
  expect(each(100, (i) => (i % 5 ? 0 : 1), (i) => (i % 2 ? 1 : 0))).toBe('less');
  expect(each(10, (i) => (i % 2 ? 1 : 0), (i) => (i % 5 ? 0 : 1))).toBe('luck');
  expect(each(500, () => 6, () => 5)).toBe('alike'); // sure, but too little to call a habit
  expect(each(1, () => 3, () => 0)).toBe('luck');
});

it('names what stands out in how they play beside their opponents', async () => {
  const app = await empty();
  for (let i = 0; i < 12; i++) add(app, QUEEN_OUT, i < 6 ? { 5: 0.6 } : {});
  const says = await find(app, undefined);
  expect(says).toContain('Clearly more than their opponents: brings the queen out by move 8 without taking anything, 12 times in 12 games, and the opponents 0 times in 0 of the same games.');
  expect(says).toContain('Clearly more than their opponents: gives check, 12 times in 12 games');
  expect(says).toMatch(/No clear difference: .*starts with the e-pawn/);
  expect(says).not.toContain('Qxe5'); // no example, so nothing that Second chances may still ask about
  expect(await find(app, "castles = 'long'")).toContain('Their opponents did it 0 times');
  expect(await find(app, 'loss >= 0.2')).not.toContain('opponents did it'); // what theirs gave up isn't kept
});

it('tells the Player what sets them apart, the biggest difference first, and nothing where nothing does', async () => {
  const app = await empty();
  expect(await apartIn(app.app.context)).toEqual([]);
  for (let i = 0; i < 12; i++) add(app, QUEEN_OUT);
  expect(await apartIn(app.app.context)).toEqual([
    'More than the people you play, you bring the queen out by move 8 without taking anything: in 12 of 12 games, and they in none.',
    'More than they do, you give check: in 12 of 12 games, and they in none.',
  ]);
});

it('counts what sets them apart in the games that the page says it is from', async () => {
  const app = await empty();
  for (let i = 0; i < LOOK_GAMES + 10; i++) add(app, QUEEN_OUT);
  expect((await apartIn(app.app.context))[0]).toContain(`in ${LOOK_GAMES} of ${LOOK_GAMES} games`);
});

it('sees the board from the side of the opponent for their moves', async () => {
  const app = await empty();
  add(app, CASTLED);
  const theirs = async (where: string) => Number((await find(app, where)).match(/opponents did it (\d+) times/)?.[1]);
  expect(await theirs("takes_back = 1 AND makes_doubled = 1 AND to_rank = 3 AND result = 'lost'")).toBe(1); // 4… dxc6
  expect(await theirs("opponent_castled = 'short'")).toBe(2);
  expect(await theirs("piece = 'bishop' AND color = 'black' AND ahead = 0")).toBe(2);
});

it('takes nothing but a comparison of its columns', async () => {
  const app = await empty();
  add(app, QUEEN_OUT);
  for (const where of ["load_extension('x')", '1) UNION SELECT name FROM sqlite_master', 'move = 1; DROP TABLE moves', 'move = "x"', 'randomblob(9)', 'ply = 1']) {
    expect(await find(app, where)).toMatch(/^That didn't fit: ".+" is no column/);
    expect(await find(app, 'move = 1', { instead: where })).toMatch(/^That didn't fit/);
  }
  expect(await find(app, 'move = ')).toMatch(/^That didn't fit: .*syntax/);
});

it('gives no better move away that Second chances may still ask for', async () => {
  const app = await empty();
  const game = add(app, QUEEN_OUT, { 5: 0.9 });
  const waiting = (g: number, ply: number) => g === game && ply === 5;
  const says = await find(app, "piece = 'queen'", { waiting });
  expect(says).toContain('3. Qxe5+?');
  expect(says).toContain('Second chances may ask what was better');
  expect(says).not.toContain('Better was');
  const quiet = await find(app, "piece = 'queen'", { waiting, quiet: true });
  expect(quiet).toContain('1 were a mistake');
  expect(quiet).not.toContain('Qxe5+?');
});

it('is there for what the Player typed, and keeps back what waits', async () => {
  const app = await empty();
  const c = await client(app);
  add(app, QUEEN_OUT, { 5: 0.9 }); // not looked through for Second chances yet, so any move may be asked about
  const said: string[] = [];
  const asked = async (hideWinningChances: boolean) => {
    await c.request('coach.ask', { job: 'why', fen: INITIAL_FEN, recentMoves: [], playerSide: 'white', question: 'Is it bad to bring the queen out early?', hideWinningChances });
    return app.coach.lastGames!.findMoves({ where: "piece = 'queen'" });
  };
  expect(await asked(false)).toContain('Second chances may ask what was better');
  expect(await asked(true)).not.toContain('Qxe5+?');
  const answer = app.coach.ask.bind(app.coach);
  app.coach.ask = async (call, show) => (await call.games?.findMoves({ where: 'move = 1' }), answer(call, show));
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'And the queen?' }, (_text, status) => void (status && said.push(status)));
  expect(said).toContain('The Coach is looking through your moves…');
});
