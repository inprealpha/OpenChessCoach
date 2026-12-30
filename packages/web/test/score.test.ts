import { expect, it, vi } from 'vitest';
import { gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, playLine, playUci } from '@chess-coach/shared/chess';
import { wonButNotWon } from '@chess-coach/shared/overview';
import type { GameDetail, KeyMoment, Review } from '@chess-coach/shared/protocol';
import { chances, change, continuation, gameInfo, material, options, ranOutWith, resignedWith, scoreRows, value, valueOfLine, valueSpoken, worstMoment } from '../src/score/score.ts';

vi.mock('../src/lib/profile.svelte.ts', () => ({ profile: { lichessRating: 1200 } }));

const sample = 'r1b3k1/pppq1rpp/2n5/2R5/3Pp3/4B3/1P3PPP/3Q1RK1 w - - 4 18';
const assessed = (fen: string, cp: number, ...pv: string[]) =>
  ({ fen, depth: 10, lines: [{ depth: 10, score: { cp }, pv }] });
const after = playUci(sample, 'd4d5')!.fenAfter;
const first = gradeFromAnalyses(1, 'd4d5', assessed(sample, -400, 'd1e2', 'c6d4', 'e2c4'), assessed(after, 600, 'd7d6'));
const second = gradeFromAnalyses(2, 'c6e5', assessed(after, 600, 'd7d6'), assessed(playUci(after, 'c6e5')!.fenAfter, -580, 'd1e2'));
const turn: KeyMoment = { ...first, arrows: [], betterOptions: [], explanation: '' };
const review: Review = { playerSide: 'white', result: '1-0', counted: true, gameId: 23, createdAt: '', moves: [first, second], moments: [turn], overview: null };

it('keeps a move missed by the top candidates, taking its reply from the next search, never the actual reply', () => {
  const lines = options(review, first, 'white');
  expect(lines.map(l => l.played)).toEqual([false, true]);
  expect(lines[1]?.moves.map(m => m.san)).toEqual(['d5', 'Qd6']);
  expect(second.san).toBe('Ne5');
  expect(lines[1]?.chances).toEqual(chances(review, 1, 'white'));
  const mirror = chances(review, 1, 'black')!;
  expect(mirror.percent).toBeGreaterThan(50);
  expect(valueOfLine(mirror, true)).toBe('-6.00');
  const before = chances(review, 0, 'white')!;
  expect(before.percent).toBeLessThan(50);
  expect(before.percent).toBeGreaterThan(lines[1]!.chances.percent);
  expect(chances(review, -1, 'white')).toBeUndefined();
  expect(chances(review, 5, 'white')).toBeUndefined();
});

it('calls a mate they played the best move, whatever other mate the Engine names first', () => {
  const fen = '6k1/5ppp/8/8/8/8/8/K2RR3 w - - 0 1';
  const mate = (...pv: string[]) => ({ depth: 10, score: { mate: 1 }, pv });
  for (const lines of [[mate('d1d8'), mate('e1e8')], [mate('d1d8')]]) {
    const played = gradeFromAnalyses(1, 'e1e8', { fen, depth: 10, lines }, assessed(playUci(fen, 'e1e8')!.fenAfter, 0));
    const shown = options({ ...review, moves: [played], moments: [] }, played, 'white');
    expect(shown.filter((o) => o.best).map((o) => o.moves[0]?.san)).toEqual(['Re8#']);
  }
});

it('goes on with a saved line only from its own position and moves', () => {
  const lines = options(review, first, 'white');
  const [m, answer] = lines[0]!.moves;
  expect(continuation(lines, [m!, answer!])?.san).toBe('Qc4');
  expect(continuation(lines, [m!, playUci(m!.fenAfter, 'd7d6')!])).toBeUndefined();
  expect(continuation(lines, [{ ...m!, fenBefore: INITIAL_FEN }])).toBeUndefined();
});

it('counts a mate only where one line is held against another: elsewhere the words count from a move earlier', () => {
  // Rb8+ starts a mate in 2. Once it is played, one move is left.
  const fen = '6k1/p4ppp/4p3/8/4K3/PR1r2P1/5r1P/8 w - - 0 32';
  const missed = gradeFromAnalyses(1, 'e4d3', { fen, depth: 10, lines: [{ depth: 10, score: { mate: 2 }, pv: ['b3b8', 'd3d8', 'b8d8'] }] }, assessed(playUci(fen, 'e4d3')!.fenAfter, 500, 'f2f3'));
  const [best] = options({ ...review, moves: [missed] }, missed, 'white');
  expect(value(best!.chances)).toBe('White mates');
  expect(valueSpoken(best!.chances)).toBe('White mates');
  expect(valueOfLine(best!.chances)).toBe('White M1');
});

it('respects a setup starting with Black and checkmate on the board', () => {
  const from = playLine(INITIAL_FEN, ['f2f3', 'e7e5', 'g2g4']).at(-1)!.fenAfter;
  const mate = gradeFromAnalyses(1, 'd8h4', assessed(from, 999, 'd8h4'), undefined);
  expect(scoreRows([mate])).toEqual([{ number: 2, black: mate }]);
  const result = chances({ ...review, moves: [mate] }, 1, 'white')!;
  expect(value(result)).toBe('Black mates');
  expect(valueOfLine(result, true)).toBe('-M0');
  expect(valueOfLine(result)).toBe('Black mates');
  expect(scoreRows([first, second])).toEqual([{ number: 18, white: first, black: second }]);
});

it('counts en passant and promotions separately from pieces missing in a setup', () => {
  const ep = playLine(INITIAL_FEN, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
  expect(material(ep, ep.at(-1)!.fenAfter)).toEqual({ white: ['pawn'], black: [], balance: 1 });
  const setup = 'k6r/6P1/8/8/8/8/8/6K1 w - - 0 20';
  expect(material([], setup)).toEqual({ white: [], black: [], balance: -4 });
  const promo = playUci(setup, 'g7h8n')!;
  expect(material([promo], promo.fenAfter)).toEqual({ white: ['rook'], black: [], balance: 3 });
});

it('uses the saved game when tags are absent and reads the time control and ratings from the PGN when present', () => {
  const game: GameDetail = {
    id: 4, white: 'White', black: 'Black', opponent: 'Black', playerSide: 'white', source: 'pgn', sourceId: '4',
    startFen: INITIAL_FEN, result: '1/2-1/2', opening: 'Italian Game: Giuoco Piano', pgn: '', date: null, moves: [], hasReview: true,
  };
  expect(gameInfo(game, false)).toMatchObject({ title: 'Against Black', onlyNames: true });
  // The strength stands beside the board; in the title it ran into the result.
  expect(gameInfo({ ...game, source: 'engine', opponent: 'Engine (about 1900)' }, false).title).toBe('Against the Engine');
  expect(gameInfo(game, true).onlyNames).toBe(false);
  expect(gameInfo(game, true)).toMatchObject({ title: 'Italian Game', result: '½–½', clock: '', code: '', date: '', white: undefined });
  const pgn = '[WhiteElo "1599"]\n[BlackElo "?"]\n[TimeControl "90+1"]\n[ECO "C54"]\n[Result "1/2-1/2"]\n\n1.e4 e5 1/2-1/2';
  expect(gameInfo({ ...game, pgn, date: '2013-01-05' }, true)).toMatchObject({ clock: '1:30+1', code: 'C54', date: '5 Jan 2013', white: '1599', black: undefined });
});

it('ends a saved continuation at the third occurrence of a position', () => {
  const out = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  const line = playLine(INITIAL_FEN, [...out, ...out]);
  const moves = line.map((m, i) => gradeFromAnalyses(i + 1, m.uci,
    assessed(m.fenBefore, 0, m.uci, ...i === 6 ? ['f6g8', 'e2e4', 'e7e5'] : []), undefined));
  const [option] = options({ ...review, moves }, moves[6]!, 'white');
  expect(option?.moves.map(m => m.san)).toEqual(['Ng1', 'Ng8']);
});

it('says the Player was winning when their time ran out or they left only for such a loss in a winning position', () => {
  const ended = (how: string) => ({ pgn: `[White "Alex"]\n[Termination "${how}"]\n\n1. e4 0-1` });
  // Black is six pawns up after 18. d5, and after 18… Ne5 too.
  const lost: Review = { ...review, result: '0-1' };
  expect([1, 2].map((ply) => chances(lost, ply, 'white')!.percent < 35)).toEqual([true, true]);
  const black: Review = { ...lost, playerSide: 'black', result: '1-0' };
  for (const [how, says] of [['Time forfeit', 'time ran out'], ['Sam won on time', 'time ran out'], ['Sam won - game abandoned', 'left the game']] as const) {
    expect(wonButNotWon(ended(how), black)).toEqual({ text: expect.stringContaining(says), byMove: false });
    // Losing on the board as well, or the one who won.
    expect(wonButNotWon(ended(how), lost)).toBeUndefined();
    expect(wonButNotWon(ended(how), { ...black, result: '0-1' })).toBeUndefined();
  }
  // Black's time ran out against too little to mate with, or a draw was agreed.
  expect(wonButNotWon(ended('Time forfeit'), { ...black, result: '1/2-1/2' })).toEqual({ text: expect.stringContaining('too little left'), byMove: false });
  expect(wonButNotWon(ended('Normal'), { ...black, result: '1/2-1/2' })).toEqual({ text: 'You were winning when the game ended in a draw.', byMove: false });
  expect(wonButNotWon(ended('Normal'), { ...lost, result: '1/2-1/2' })).toBeUndefined();
  for (const how of ['Normal', 'Abandoned', 'Sam won by resignation']) expect(wonButNotWon(ended(how), black)).toBeUndefined();
  expect(wonButNotWon({ pgn: '1. e4 0-1' }, black)).toBeUndefined();
  // Level until the last move of the game.
  expect(wonButNotWon(ended('Time forfeit'), { ...black, moves: [{ ...first, playedScore: { cp: 0 } }, second] })).toBeUndefined();
  expect(wonButNotWon(ended('Time forfeit'), { ...black, moves: [] })).toBeUndefined();
});

it('says of a loss on time how the Player stood and what the opponent had left, and nothing of any other loss', () => {
  // Black is six pawns up at the end, and White moved last but one.
  const clocks = (white: string, black: string, how = 'Time forfeit') => ({ pgn: `[TimeControl "600+0"]\n[Termination "${how}"]\n\n1. d4 {[%clk 0:${white}]} d5 {[%clk 0:${black}]} *` }) as GameDetail;
  const as = (playerSide: 'white' | 'black', moves = review.moves): Review => ({ ...review, moves, playerSide, result: playerSide === 'white' ? '0-1' : '1-0' });
  const level = review.moves.map((m) => ({ ...m, playedScore: { cp: 0 } }));
  expect(ranOutWith(clocks('00:04', '05:36'), as('white'))).toBe('You were already losing when your time ran out. Your opponent had 5:36 left.');
  expect(ranOutWith(clocks('00:04', '05:36'), as('white', level))).toMatch(/^Your time ran out, but your winning chances were still \d\d%\. Your opponent had 5:36 left\.$/);
  expect(ranOutWith(clocks('00:09', '00:02'), as('black'))).toBe('You were winning when your time ran out. Your opponent had 0:09 left.');
  // Left with most of the time still there, won, resigned, or without a clock.
  expect(ranOutWith(clocks('08:00', '05:36'), as('white'))).toBeUndefined();
  expect(ranOutWith(clocks('00:04', '05:36'), { ...as('white'), result: '1-0' })).toBeUndefined();
  expect(ranOutWith(clocks('00:04', '05:36', 'Normal'), as('white'))).toBeUndefined();
  expect(ranOutWith({ pgn: '[Termination "Time forfeit"]\n\n1. d4 *' } as GameDetail, as('white'))).toBe('You were already losing when your time ran out.');
});

it('says whether a game was lost when the Player resigned, and nothing of a checkmate', () => {
  const game = { source: 'lichess', result: '0-1', pgn: '[Termination "Normal"]\n\n1. e4 0-1', playerSide: 'white' } as GameDetail;
  const at = (score: { cp: number } | { mate: number }) => resignedWith(game, { ...review, playerSide: 'white', result: '0-1', moves: [{ ...first, side: 'white', candidates: [{ ...first.candidates[0]!, score: 'cp' in score ? score : { cp: -900 } }], playedScore: score }] });
  expect(at({ cp: -100 })).toMatch(/^You resigned, but your winning chances were still \d\d%\.$/);
  expect(at({ cp: -400 })).toMatch(/^You were losing when you resigned: your winning chances were \d\d%\.$/);
  expect(at({ cp: -900 })).toMatch(/^The game was lost when you resigned: your winning chances were \d%\.$/);
  expect(at({ mate: -3 })).toBe('The game was lost when you resigned: Black mates in 3.');
});

it('a mistake never seems to raise the chances, even right after the opponent’s blunder', () => {
  // 18. d5 goes from four pawns down to six; the move before it, the opponent had blundered from winning by more.
  const blundered = { ...first, ply: 2, side: 'white' as const };
  const reply = { ...second, ply: 1, side: 'black' as const, candidates: [{ ...second.candidates[0]!, score: { cp: 1400 } }] };
  const [before, after] = change({ ...review, moves: [reply, blundered] }, 2);
  expect(before!.percent).toBeGreaterThan(after!.percent);
});

it('calls a key moment the worst only where no other lost more, by its grade or by the numbers beside it', () => {
  const lost = (ply: number, before: number, after: number, winLoss: number) => ({ ...first, ply, winLoss, playedScore: { cp: after }, candidates: [{ ...first.candidates[0]!, score: { cp: before } }] });
  const worst = (...moves: ReturnType<typeof lost>[]) => worstMoment({ ...review, moves, moments: moves.map((m) => ({ ...turn, ply: m.ply })) })?.ply;
  expect(worst(lost(1, 0, -100, 0.2), lost(2, 100, -300, 0.6))).toBe(2);
  // The second lost more by its grade, and the first more on the screen.
  expect(worst(lost(1, 100, -300, 0.4), lost(2, 0, -100, 0.6))).toBeUndefined();
  expect(worst(lost(1, 100, -300, 0.4))).toBeUndefined();
});
