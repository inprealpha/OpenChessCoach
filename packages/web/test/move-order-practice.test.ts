import { describe, expect, it } from 'vitest';
import { playLine, playUci } from '@chess-coach/shared/chess';
import { moveOrderExample, type MoveOrder } from '@chess-coach/shared/move-order';
import { difference, feedback, firstMove, interruption, replayMoves, replyLater } from '../src/lib/move-order-practice.ts';

describe('the interruption and the same move later', () => {
  const bishop = moveOrderExample();
  const mate = moveOrderExample('mate');

  it.each([bishop, mate])('replays both plans and both attempts from their common start', order => {
    for (const plan of ['played', 'swapped'] as const) {
      expect(replayMoves(order, plan, false)).toEqual(order[plan]);
      const moves = replayMoves(order, plan, true);
      expect(playLine(moves[0]!.fenBefore, moves.map(m => m.uci))).toMatchObject(moves.map(({ fenAfter }) => ({ fenAfter })));
    }
    expect(replyLater(order)?.uci).toBe(order.reply.uci);
    expect(replayMoves(order, 'swapped', true)).toHaveLength(2);
    expect(replayMoves(order, 'played', true)).toHaveLength(5);
    expect(firstMove(order, 'played')).not.toBe(firstMove(order, 'swapped'));
  });

  it('reads the changed defence from the two boards, including check where it was mate', () => {
    expect(interruption(bishop)).toMatch(/bishop.*g1.*knight.*queen.*g5/);
    expect(difference(bishop, false)).toMatch(/f3.*knight can take.*queen.*g5/);
    expect(difference(bishop, true)).toMatch(/knight took/);
    expect(interruption(mate)).toMatch(/Checkmate.*d8/);
    expect(replyLater(mate)?.san).toBe('Qxf7+');
    expect(difference(mate, false)).toMatch(/e7.*queen.*f7/);
  });

  it('distinguishes a cooperating, unchecked, weaker or also strong reply', () => {
    const other = playUci(bishop.reply.fenBefore, 'f8e7')!;
    const unknown = playUci(bishop.reply.fenBefore, 'a6a5')!;
    expect(feedback(bishop, 'played', bishop.played[1])).toMatch(/first move/);
    expect(feedback(bishop, 'swapped', bishop.swapped[1])).toMatch(/finish.*Nf3/);
    expect(feedback(bishop, 'swapped', unknown)).toMatch(/wasn’t among/);
    expect(feedback(bishop, 'swapped', other)).toMatch(/stronger/);
    const replies = bishop.replies.map(m => m.uci === other.uci ? { ...m, score: { cp: 300 } } : m);
    expect(feedback({ ...bishop, replies }, 'swapped', other)).toMatch(/also gives/);
  });

  // Other kinds of interruption a Review can turn up. Only the positions matter to the replay.
  function example(fen: string, moves: string[], uci: string, contrast: MoveOrder['contrast']): MoveOrder {
    const played = playLine(fen, moves) as MoveOrder['played'];
    const swapped = playLine(fen, moves.toReversed()) as MoveOrder['swapped'];
    return { ...bishop, played, swapped, reply: playUci(swapped[0].fenAfter, uci)!, contrast };
  }

  it('plays the same trip to an empty square without describing it as a capture', () => {
    const order = example('2r4k/8/8/8/8/8/4P3/2Q4K w - - 0 1', ['c1d1', 'h8h7', 'e2e4'], 'c8c1',
      { kind: 'moved', piece: 'queen', square: 'c1' });
    expect(order.reply.san).toBe('Rxc1+');
    expect(replyLater(order)?.san).toBe('Rc1');
    expect(replayMoves(order, 'played', true)).toHaveLength(4);
    expect(difference(order, true)).toMatch(/queen.*d1.*c1/);
  });

  it('never asks the Player to move a piece the other order has taken', () => {
    const order = example('rn1qkbnr/ppp2ppp/3p4/4p3/4P3/2N2b2/PPPPBPPP/R1BQK2R w KQkq - 0 5',
      ['e2f3', 'b8c6', 'c3d5'], 'f3g4', { kind: 'escaped', piece: 'bishop', square: 'f3' });
    expect(interruption(order)).toContain('bishop gets away');
    expect(replyLater(order)).toBeUndefined();
    expect(replayMoves(order, 'played', true)).toEqual(order.played);
    expect(difference(order, true)).toContain('took your bishop on f3');
  });
});
