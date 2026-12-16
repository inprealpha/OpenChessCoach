import { expect, it } from 'vitest';
import { legalMoves, playUci } from '../src/chess.ts';
import { blockAndTrade, moveWithTempo } from '../src/coach/review-idea.ts';

it('declines a block still covered by the same piece, even if the line trades rooks', () => {
  for (const row of ['1r6/2P5', '1r2R3/8']) {
    const attack = playUci(`3q2k1/8/8/8/${row}/8/1R4K1 w - - 0 1`, 'b1d1')!;
    const block = playUci(attack.fenAfter, 'b4d4')!;
    expect(legalMoves(block.fenAfter)).toContain(row.startsWith('1r6') ? 'c3d4' : 'e4d4');
    expect(blockAndTrade(attack, ['b4d4', 'd1d4', 'd8d4'])).toBeUndefined();
  }
});

it('checks promotion captures too before claiming a rook has escaped a pawn', () => {
  const fen = '7k/2q5/8/8/8/8/1p6/R5K1 w - - 0 1';
  expect(legalMoves(playUci(fen, 'a1c1')!.fenAfter).filter(m => m.startsWith('b2c1'))).toHaveLength(4);
  expect(moveWithTempo(fen, ['a1c1', 'h8h7', 'c1c7'])).toBeUndefined();
});

it('does not let counterplay replace the reason a move answers check', () => {
  const fen = '4qrk1/5ppp/8/8/2p5/3R3Q/5P2/4K1n1 w - - 0 17';
  expect(moveWithTempo(fen, ['d3e3', 'g1h3', 'e3e8'])).toBeUndefined();
});
