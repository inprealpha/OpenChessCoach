import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, legalMoves, outcomeOfLine, playLine } from '@chess-coach/shared/chess';
import { checkingTrade, positionAt } from '@chess-coach/shared/test-plan';
import { boardNote, delayedCapture, demonstration, ending, example, queenRaid, rematch, sameIdea } from '../src/lib/plan.ts';

describe('the explanation of a plan', () => {
  it('distinguishes a newly possible recapture, the same recapture and moves ruled out by a check', () => {
    const start = playLine(INITIAL_FEN, ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5']).at(-1)!.fenAfter;
    const original = playLine(start, ['g8f6', 'h5f7'])[1]!;
    const defence = playLine(start, ['d8e7'])[0]!;
    const again = sameIdea(original, defence.fenAfter);
    expect(again.reply?.san).toBe('Qxf7');
    expect(again.note).toContain('was checkmate.');
    expect(sameIdea(again.now!, defence.fenAfter).reply).toBeUndefined();
    const line = playLine(positionAt(example), [...queenRaid, 'e2e4']);
    const check = playLine(line[3]!.fenBefore, ['f8b4'])[0]!;
    expect(sameIdea(line[4]!, check.fenAfter).blocked).toContain('in check');
    const threat = playLine(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'c6d4', 'f3e5', 'd8g5', 'e5f7', 'g5g2', 'h1f1', 'g2e4']).at(-1)!;
    const mate = playLine(threat.fenAfter, ['c4e2', 'd4f3'])[1]!;
    const escape = sameIdea(mate, playLine(threat.fenAfter, ['d1e2'])[0]!.fenAfter);
    expect(escape.now?.san).toBe('Nf3+');
    expect(escape.reply?.san).toBe('Kd1');
    expect(escape.note).toContain('only legal reply');
  });

  it('only describes the extra capture if the line actually gets both pieces', () => {
    const plan = playLine(positionAt(example), queenRaid);
    expect(plan.map((m) => m.san)).toEqual(['Nxd5', 'Nxd5', 'Bxd8', 'Kxd8']);
    const fen = plan[3]!.fenBefore;
    const line = demonstration(playLine(fen, ['f8b4', 'd1d2', 'b4d2', 'e1d2', 'e8d8', 'e2e4']));
    expect(line.map((m) => m.san)).toEqual(['Bb4+', 'Qd2', 'Bxd2+', 'Kxd2', 'Kxd8']);
    expect(delayedCapture(fen, 'e8d8', line)).toContain('take the queen on d2 and still take the bishop on d8');
    expect(delayedCapture(fen, 'e8d8', line.slice(0, 4))).toBe('');
    expect(delayedCapture(fen, undefined, line)).toBe('');
    expect(boardNote({ startFen: fen, moves: [] }, line.slice(0, 1))).toContain('White has only one legal reply.');
  });

  it('finds the trade even when the Engine leaves the queen pinned, and rejects it when another block exists', () => {
    const plan = playLine(positionAt(example), queenRaid);
    const at = { ...example, moves: [...example.moves, ...plan.slice(0, 3)] };
    // At depth 18, the first line went on to Kxd8 before taking the queen.
    const pinned = playLine(positionAt(at), ['f8b4', 'd1d2', 'e8d8', 'e2e4', 'h8e8']);
    expect(pinned).toHaveLength(5);
    expect(delayedCapture(positionAt(at), 'e8d8', pinned)).not.toContain('take the queen');
    const exchange = checkingTrade(at, 'f8b4', 'e8d8');
    expect(exchange?.map((m) => m.san)).toEqual(['Bb4+', 'Qd2', 'Bxd2+', 'Kxd2', 'Kxd8']);
    expect(legalMoves(exchange![0]!.fenAfter)).toEqual(['d1d2']);
    expect(legalMoves(exchange![2]!.fenAfter)).toHaveLength(2);
    const changed = { ...rematch, moves: rematch.moves.slice(0, -1) };
    expect(checkingTrade(changed, 'f8b4', 'e8d8')).toBeUndefined();
    expect(legalMoves(positionAt(rematch)).sort()).toEqual(['d1d2', 'f3d2']);
    expect(checkingTrade(at, 'e8d8', 'f8b4')).toBeUndefined();
    expect(checkingTrade(at, 'f8b4', 'h7h6')).toBeUndefined();
  });

  it('a piece that moved away and a different one put on that square do not count', () => {
    const fen = '7k/8/8/8/8/6R1/1r4B1/7K b - - 0 1';
    const line = playLine(fen, ['b2b1', 'g2f1', 'b1b2', 'g3g2', 'b2g2']);
    expect(line.map((m) => m.san)).toEqual(['Rb1+', 'Bf1', 'Rb2', 'Rg2', 'Rxg2']);
    expect(delayedCapture(fen, 'b2g2', line)).toBe('');
  });

  it('explains en passant, promotion, check and castling on the right move', () => {
    const start = { startFen: 'k7/4P3/8/3pP3/8/8/8/K7 w - d6 0 1', moves: [] };
    const line = playLine(start.startFen, ['e5d6', 'a8b8', 'e7e8q']);
    expect(boardNote(start, line.slice(0, 1))).toBe('White takes the pawn on d5 en passant.');
    expect(boardNote(start, line)).toContain('promotes to a queen with check');
    const castle = { startFen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1', moves: [] };
    expect(boardNote(castle, playLine(castle.startFen, ['e1g1']))).toBe('White castles.');
  });

  it('names the result, even when the losing side made a good move', () => {
    const start = { startFen: 'rn1q1rk1/4bpp1/b1p1pN1p/p7/1p1P4/2PQ4/PPB1NPPP/R4RK1 b - - 3 16', moves: [] };
    expect(boardNote(start, playLine(start.startFen, ['g7f6', 'd3h7']))).toBe('Checkmate. White wins.');
    const twice = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    expect(ending(outcomeOfLine(INITIAL_FEN, playLine(INITIAL_FEN, [...twice, ...twice])))).toContain('three times');
  });
});
