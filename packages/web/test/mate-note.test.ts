import { expect, it } from 'vitest';
import { gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { playLine } from '@chess-coach/shared/chess';
import { mateNote } from '../src/lib/mate-note.ts';

it('changes mate to check when a viable alternative allows four replies', () => {
  // Légal. The played move was outside the saved list. Only the next
  // analysis supplies the opponent's continuation.
  const fen = 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5';
  const line = playLine(fen, ['g4d1', 'c4f7', 'e8e7', 'c3d5']);
  expect(line.map(m => m.san)).toEqual(['Bxd1', 'Bxf7+', 'Ke7', 'Nd5#']);
  const before = { fen, depth: 10, lines: [{ depth: 10, score: { cp: -169 }, pv: ['d6e5'] }] };
  const after = { fen: line[0]!.fenAfter, depth: 10, lines: [{ depth: 10, score: { mate: 2 }, pv: line.slice(1).map(m => m.uci) }] };
  const move = gradeFromAnalyses(1, 'g4d1', before, after);
  const response = gradeFromAnalyses(2, 'c4f7', after, undefined);
  const fact = mateNote([move, response], 1);
  expect(fact?.played).toContain('Bxf7+ Ke7 7. Nd5#');
  expect(fact?.better).toContain('dxe5 6. Bxf7+ Ke7 7. Nd5+, Black has 4 legal replies.');
  expect(mateNote([move], 1)?.played).not.toContain('Bxf7+');
  expect(mateNote([move, { ...response, fenBefore: fen }], 1)?.played).not.toContain('Bxf7+');
  expect(mateNote([{ ...move, playedScore: { cp: -300 } }, response], 1)).toBeUndefined();
});

it('a mating capture takes precedence even when it looks like a trade', () => {
  const fen = '5r1k/7p/8/8/2B1p3/1b1N4/P3PP1P/5RKR w - - 0 1';
  const move = gradeFromAnalyses(1, 'c4g8', { fen, depth: 10, lines: [
    { depth: 10, score: { cp: 120 }, pv: ['a2b3', 'e4d3', 'e2d3'] },
    { depth: 10, score: { mate: -1 }, pv: ['c4g8', 'f8g8'] },
  ] }, undefined);
  expect(mateNote([move], 1)?.played).toContain('Rxg8#');
  expect(mateNote([move], 1)?.better).not.toContain('Rxg8');
});
