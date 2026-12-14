// One number per Review position: the Winning Chances bar, the graph and a key moment's card all
// read the score of a position from the same graded move, the one its Move Grade was computed from
// (ADR 0002), so they never disagree.
import { describe, expect, it } from 'vitest';
import { gradeFromAnalyses } from '../src/analysis.ts';
import { playLine } from '../src/chess.ts';
import { scoreAfterCandidate, scoreAfterPly } from '../src/position-score.ts';
import { winningChancesGraph } from '../src/winning-chances-graph.ts';
import { winningChancesFor } from '../src/winning-chances.ts';
import { game } from './golden.ts';

const whiteChances = (id: string, ply: number) => {
  const s = scoreAfterPly(game(id).moves, ply);
  return s ? winningChancesFor(s.score, s.pov, 'white') : null;
};

const line = (mate: number, ...pv: string[]) => ({ depth: 10, score: { mate }, pv });

describe('the score of a Review position', () => {
  it('after a move the Engine ranked below its best, is the score that graded that move', () => {
    // 10. a3 (ply 19) was the Engine's fourth line, at -0.20 for White; the next search, one ply
    // deeper, put the position at -0.25. The Move Grade used -0.20, so every view shows -0.20.
    const chances = whiteChances('i425hmuv', 19);
    expect(chances?.evaluation).toBe('-0.20');
    expect(chances?.text).toBe('White’s winning chances: 48%');
    const point = winningChancesGraph(game('i425hmuv').moves)[19];
    expect(point?.label).toBe('10. a3: White’s winning chances: 48%');
    expect(point?.percent).toBe(chances?.percent);
  });

  it('after 12. Bg5, the Player’s Mistake, is White 19% (-3.88), on the graph too', () => {
    const chances = whiteChances('i425hmuv', 23);
    expect(chances?.evaluation).toBe('-3.88');
    expect(chances?.short).toBe('19%');
    expect(winningChancesGraph(game('i425hmuv').moves)[23]?.label).toBe('12. Bg5: White’s winning chances: 19%');
  });

  it('at the start, is the Engine’s best line there', () => {
    expect(whiteChances('i425hmuv', 0)?.evaluation).toBe('+0.38');
  });

  it.each([
    ['6. Bxf7+', '6… Ke7', '7. Nd5#', 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6', ['c4f7', 'e8e7', 'c3d5']],
    ['16. Qb8+', '16… Nxb8', '17. Rd8#', '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16', ['b3b8', 'd7b8', 'd1d8']],
  ])('after %s, counts only White’s remaining moves to mate', (check, reply, mate, fen, pv) => {
    // Légal's mate and the Opera Game. Each check leaves Black just one legal move.
    const moves = playLine(fen, pv).map(({ uci, fenBefore }, i) => {
      const candidate = line(i === 0 ? 2 : i === 1 ? -1 : 1, ...pv.slice(i));
      return gradeFromAnalyses(i + 1, uci, { fen: fenBefore, depth: 10, lines: [candidate] }, undefined);
    });
    const saved = JSON.parse(JSON.stringify(moves)) as typeof moves;
    expect(winningChancesGraph(saved).map((p) => p.label)).toEqual([
      'Start: White mates in 2',
      `${check}: White mates in 1`,
      `${reply}: White mates in 1`,
      `${mate}: White has checkmated`,
    ]);
    expect(saved).toEqual(moves);
  });

  it('counts Black’s moves too, including a candidate below the best', () => {
    const fen = 'r7/8/8/8/8/6k1/8/7K b - - 0 1';
    const lines = [line(1, 'a8a1'), line(2, 'a8b8', 'h1g1', 'b8b1')];
    const move = gradeFromAnalyses(1, 'a8b8', { fen, depth: 10, lines }, undefined);
    expect(winningChancesGraph([move])[1]?.label).toBe('1… Rb8: Black mates in 1');
    // A stale mate-in-one score cannot turn Rb8 into checkmate.
    expect(scoreAfterCandidate('black', move.fenAfter, { mate: 1 })).toEqual({ score: { mate: 1 }, pov: 'black' });
  });

  it('keeps a mate found by searching after an unlisted move', () => {
    // 1. Kf6 misses Ra8# but still leaves White a forced mate in four.
    const before = { fen: '7k/8/6K1/8/8/8/8/R7 w - - 0 1', depth: 10, lines: [line(1, 'a1a8')] };
    const after = { fen: '7k/8/5K2/8/8/8/8/R7 b - - 1 1', depth: 10, lines: [line(-4, 'h8g8')] };
    const move = gradeFromAnalyses(1, 'g6f6', before, after);
    expect(scoreAfterPly([move], 1)).toEqual({ score: { mate: 4 }, pov: 'white' });
  });

  it('after the last move, is that move’s score, and checkmate once it is on the board', () => {
    expect(whiteChances('i425hmuv', 48)?.evaluation).toBe('-8.57');
    // c1n2u39k ends 23. Qd8#.
    const moves = game('c1n2u39k').moves;
    expect(whiteChances('c1n2u39k', moves.length)?.text).toBe('White has checkmated');
    expect(winningChancesGraph(moves).at(-1)?.label).toBe('23. Qd8#: White has checkmated');
  });

  it('is unknown outside the game', () => {
    expect(scoreAfterPly(game('i425hmuv').moves, 49)).toBeNull();
    expect(scoreAfterPly([], 0)).toBeNull();
  });
});
