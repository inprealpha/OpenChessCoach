import { expect, it } from 'vitest';
import { gradeFromAnalyses } from '../src/analysis.ts';
import { INITIAL_FEN, playLine } from '../src/chess.ts';
import { resignation, resignedEarly, resignedOrMated } from '../src/resigning.ts';

const game = (termination: string, source: 'lichess' | 'chesscom' | 'pgn' | 'engine' = 'lichess', result = '0-1') =>
  ({ source, result, pgn: `[Site "${source === 'chesscom' ? 'Chess.com' : 'https://lichess.org/abcdefgh'}"]\n[Termination "${termination}"]\n\n1. e4 ${result}` });
/** A game of White's that ends after these moves, with this score for White. */
const ended = (cp: number, moves = ['e2e4', 'e7e5']) => {
  const graded = playLine(INITIAL_FEN, moves).map((m, i) => {
    const forMover = i % 2 ? -cp : cp;
    return gradeFromAnalyses(i + 1, m.uci, { fen: m.fenBefore, depth: 10, lines: [{ depth: 10, score: { cp: forMover }, pv: [m.uci] }] }, undefined);
  });
  return { playerSide: 'white' as const, result: '0-1', moves: graded };
};

it('knows a resignation from the clock, from leaving and from a draw', () => {
  expect([game('Normal'), game('Normal', 'pgn'), game('Sam won by resignation', 'chesscom')].map(resignedOrMated)).toEqual([true, true, true]);
  expect([game('Time forfeit'), game('Normal', 'chesscom'), game('Sam won on time', 'chesscom'), game('Normal', 'lichess', '1/2-1/2'), game('resignation', 'engine')].map(resignedOrMated)).toEqual([false, false, false, false, false]);
});

it('finds only a game that wasn’t lost when the Player resigned', () => {
  expect([-20, -300, -360, -361].map((cp) => resignedEarly(game('Normal'), ended(cp)))).toEqual([true, true, true, false]);
  // The opponent resigned, the clock ran out, or it was checkmate, which Lichess calls "Normal" too.
  expect(resignedEarly(game('Normal', 'lichess', '1-0'), { ...ended(-300), result: '1-0' })).toBe(false);
  expect(resignedEarly(game('Time forfeit'), ended(-300))).toBe(false);
  expect(resignedEarly(game('Normal'), ended(-300, ['f2f3', 'e7e5', 'g2g4', 'd8h4']))).toBe(false);
  expect(resignedEarly(game('Normal'), { ...ended(0), moves: [] })).toBe(false);
});

it('tells a game that was lost when the Player resigned from one that ended in checkmate', () => {
  expect([-360, -361].map((cp) => resignation(game('Normal'), ended(cp)))).toEqual(['early', 'lost']);
  expect(resignation(game('Normal'), ended(-900, ['f2f3', 'e7e5', 'g2g4', 'd8h4']))).toBeUndefined();
  expect(resignation(game('Time forfeit'), ended(-900))).toBeUndefined();
});
