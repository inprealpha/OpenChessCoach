import { describe, expect, it } from 'vitest';
import { answersOf, hardest, inTen, soundMoves, type TestedMove } from '../src/testing-move.ts';
import { INITIAL_FEN, playUci } from '../src/chess.ts';
import type { GradedMove } from '../src/analysis.ts';

const tested = (san: string, cp: number, wrong: number, danger: number, ownDanger = 0): TestedMove =>
  ({ uci: san, san, score: { cp }, wrong, danger, ownDanger, ...(wrong ? { trap: { uci: 'e7e5', share: wrong } } : {}) });

describe('the hardest move to answer', () => {
  it('is the one most go wrong after, even where the Engine likes another a little more', () => {
    expect(hardest([tested('Bd3', 30, 0.1, 0.02), tested('Qa4', 20, 0.6, 0.15)])?.move.san).toBe('Qa4');
  });

  it('is none where two are about as hard, few go wrong, or the Player goes wrong as easily', () => {
    expect(hardest([tested('Bd3', 30, 0.5, 0.12), tested('Qa4', 20, 0.6, 0.15)])).toBeUndefined();
    expect(hardest([tested('Bd3', 30, 0, 0), tested('Qa4', 20, 0.25, 0.1)])).toBeUndefined();
    expect(hardest([tested('Bd3', 30, 0.1, 0.02), tested('Qa4', 20, 0.6, 0.15, 0.15)])).toBeUndefined();
    expect(hardest([tested('Qa4', 20, 0.6, 0.15)])).toBeUndefined();
  });

  it('is none where the wrong answers are all rare', () => {
    expect(hardest([tested('Bd3', 30, 0, 0), { ...tested('Qa4', 20, 0.4, 0.15), trap: { uci: 'e7e5', share: 0.08 } }])).toBeUndefined();
  });
});

it('counts answers by how often they are played, and names the wrong one played most', () => {
  expect(answersOf([
    { uci: 'a', share: 0.4, winLoss: 0, bad: false }, { uci: 'b', share: 0.1, winLoss: 0.4, bad: true }, { uci: 'c', share: 0.3, winLoss: 0.2, bad: true },
  ])).toEqual({ wrong: 0.5, danger: expect.closeTo(0.0625), trap: { uci: 'c', share: 0.3 } });
  expect(answersOf([])).toEqual({ wrong: 0, danger: 0 });
});

it('says what happened in real games, not what was expected', () => {
  expect([0.3, 0.45, 0.6, 0.85].map(inTen)).toEqual([3, 5, 6, 8]);
});

describe('the moves to choose from', () => {
  const at = (uci: string, ply: number, candidates: [string, number][], cp = candidates.find(([u]) => u === uci)?.[1] ?? 0): GradedMove => ({
    ply, side: 'white', uci, san: playUci(INITIAL_FEN, uci)!.san, fenBefore: INITIAL_FEN, fenAfter: playUci(INITIAL_FEN, uci)!.fenAfter, grade: 'Good', winLoss: 0,
    playedScore: { cp }, candidates: candidates.map(([u, score]) => ({ uci: u, san: playUci(INITIAL_FEN, u)!.san, score: { cp: score }, pv: [u] })),
  });

  it('are the sound ones, four at the most, with the move played', () => {
    const five: [string, number][] = [['e2e4', 30], ['d2d4', 28], ['g1f3', 25], ['c2c4', 20], ['b1c3', 15]];
    expect(soundMoves(at('b1c3', 13, five), 'white')?.map((m) => m.uci)).toEqual(['e2e4', 'd2d4', 'g1f3', 'b1c3']);
    expect(soundMoves(at('a2a3', 13, [['e2e4', 30], ['d2d4', -200]], 10), 'white')?.map((m) => m.uci)).toEqual(['e2e4', 'a2a3']);
  });

  it('are none in the opening moves, for the other side, after a mistake, once decided or without a choice', () => {
    const two: [string, number][] = [['e2e4', 30], ['d2d4', 28]];
    expect(soundMoves(at('e2e4', 9, two), 'white')).toBeUndefined();
    expect(soundMoves(at('e2e4', 13, two), 'black')).toBeUndefined();
    expect(soundMoves({ ...at('e2e4', 13, two), grade: 'Mistake' }, 'white')).toBeUndefined();
    expect(soundMoves(at('e2e4', 13, [['e2e4', 900], ['d2d4', 880]]), 'white')).toBeUndefined();
    expect(soundMoves(at('e2e4', 13, [['e2e4', 30], ['d2d4', -200]]), 'white')).toBeUndefined();
  });
});
