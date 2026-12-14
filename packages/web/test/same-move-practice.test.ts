import { describe, expect, it } from 'vitest';
import { legalMoves, playLine, playUci, turnOf } from '@chess-coach/shared/chess';
import { sameMoveExample } from '@chess-coach/shared/same-move';
import { describe as describeMove, gameRound, learnRounds } from '../src/lib/same-move-practice.ts';

describe('Would you still play it?', () => {
  it('stops before each move to find and keeps that move out of the prompt and hint', () => {
    expect(learnRounds().map(r => r.boards.map(b => b.opponent.san))).toEqual([['a4', 'Nbd2'], ['Qe2', 'a3'], ['b5']]);
    for (const round of learnRounds()) {
      for (const board of round.boards) {
        expect(round.choices).toEqual(expect.arrayContaining([board.preferred, board.other]));
        for (const uci of round.choices) expect(playUci(board.opponent.fenAfter, uci)).toBeDefined();
        for (const line of [board.line, ...(board.also ? [board.also] : [])]) {
          expect(playLine(board.opponent.fenAfter, line.map(m => m.uci))).toEqual(line);
          for (const question of board.questions) {
            const answer = line[question.at]!;
            expect(question.ask).not.toContain(answer.san);
            expect(question.hint).not.toContain(answer.san);
          }
        }
      }
    }
  });

  it('builds the same comparison with the resource in the actual game or in the variation', () => {
    const pair = sameMoveExample();
    const swapped = gameRound({
      ...pair, actual: pair.alternative, alternative: pair.actual,
      played: pair.answer, answer: pair.played, witness: { ...pair.witness!, branch: 'actual' },
    });
    const regular = gameRound(pair);
    expect(swapped.boards.map(b => b.inGame)).toEqual([false, true]);
    expect(regular.boards.map(b => b.inGame)).toEqual([true, false]);
    expect(swapped.boards.map(t => t.line)).toEqual(regular.boards.map(t => t.line));
    expect(swapped.boards.map(t => t.line[t.questions[0]!.at]!.san)).toEqual(['Nxe4+', 'Nxe4']);
  });

  it('asks for both replies when a capture is available immediately after the common move', () => {
    const startFen = '4k3/8/2p5/8/8/3P4/8/4K3 b - - 0 9';
    function position(uci: string, preferred: string, other: string) {
      const opponent = playUci(startFen, uci)!;
      return { opponent, preferred, other, start: { startFen, moves: [opponent] }, line: [] };
    }
    const actual = position('c6c5', 'e1f2', 'd3d4');
    const alternative = position('e8f7', 'd3d4', 'e1f2');
    const round = gameRound({
      actual, alternative, side: 'white', ply: 2, played: 'd3d4', answer: 'e1f2',
      witness: {
        branch: 'actual', shared: ['d3d4'], square: 'd4',
        resource: playLine(actual.opponent.fenAfter, ['d3d4', 'c5d4'])[1]!,
        parallel: playLine(alternative.opponent.fenAfter, ['d3d4', 'f7e6']).slice(1),
      },
    });
    expect(round.compareAt).toBe(1);
    expect(round.boards.map(t => t.line[t.questions[0]!.at]!.san)).toEqual(['Ke6', 'cxd4']);
    expect(round.difference).toContain('After c5, Black can capture on d4');
  });

  it('after b5 White has no capture on e4 if the bishop is accepted, but can decline in two ways', () => {
    const round = learnRounds()[2]!;
    const last = round.boards[0]!;
    expect(last.accepted!.map(m => m.san)).toEqual(['Bxf2+', 'Kxf2', 'Nxe4+', 'Kg1', 'Nxg5', 'bxc6']);
    const fen = last.accepted![2]!.fenAfter;
    expect(legalMoves(fen).filter(u => u.slice(2, 4) === 'e4')).toEqual([]);
    expect(last.line.map(m => m.san)).toEqual(['Bxf2+', 'Ke2', 'Bg3', 'bxc6']);
    expect(last.also!.map(m => m.san)).toEqual(['Bxf2+', 'Kf1', 'Bg3', 'bxc6']);
    for (const id of ['line', 'also', 'accepted'] as const) {
      const parallel = round.extra![id]!;
      expect(last[id]!.slice(0, -1).map(m => m.uci)).toEqual(parallel.map(m => m.uci));
      expect(legalMoves(parallel.at(-1)!.fenAfter)).not.toContain('b5c6');
    }
  });

  it('uses the replies in the checked lines when there is no proved difference in legal moves', () => {
    const round = gameRound({ ...sameMoveExample(), witness: undefined });
    expect(round.compareAt).toBeUndefined();
    expect(round.boards.map(b => b.line[b.questions[0]!.at]!.san)).toEqual(['Bxf6', 'Kxf2']);
    expect(round.boards.map(b => turnOf(b.line[b.questions[0]!.at]!.fenBefore))).toEqual(['white', 'white']);
    expect(round.difference).not.toContain('capture');
  });

  it('reads a piece from the current board, including pawns, knights and castling', () => {
    const pair = sameMoveExample();
    expect(describeMove(pair.alternative.opponent)).toEqual({ text: 'Knight to d2', image: '/pieces/wN.svg' });
    expect(describeMove(pair.actual.opponent)).toEqual({ text: 'Pawn to a4', image: '/pieces/wP.svg' });
    expect(describeMove(pair.alternative.line[0]!)).toEqual({ text: 'Take on f2', image: '/pieces/bB.svg' });
    expect(describeMove(playUci(pair.actual.opponent.fenAfter, 'e8g8')!).text).toBe('Castle short');
  });
});
