// The two grades are prerequisites in the caller. These tests challenge the
// narrower claim about legal moves. The altered positions are synthetic.
import { describe, expect, it } from 'vitest';
import { legalMoves, otherSide, playLine, turnOf } from '../src/chess.ts';
import { counterplayExample, type Counterplay } from '../src/counterplay.ts';
import { counterplayFeedback } from '../src/counterplay-feedback.ts';

const castle = counterplayExample('castle');
const guard = counterplayExample('guard');

function position(fen: string, plan = 'a7a6'): Counterplay {
  return { ...guard, fen, startFen: fen, moves: [], side: otherSide(turnOf(fen)), ply: 2, plan };
}

// Check the branches from scratch, without the comparison's capture helper.
function takes(fen: string, path: string, square: string) {
  const moves = path.split(' ');
  const played = playLine(fen, moves);
  expect(played.map(m => m.uci)).toEqual(moves);
  const board = played.at(-1)!.fenAfter;
  return legalMoves(board).filter(u => u.slice(2, 4) === square && playLine(board, [u])[0]!.san.includes('x')).sort();
}

describe('when the same trade is possible on both boards', () => {
  it('checks every recapture on c6 and highlights the pawn the knight guarded', () => {
    expect(takes(guard.fen, 'c4b5 a7a6 b5c6', 'c6')).toEqual(['b7c6', 'd7c6']);
    expect(takes(guard.fen, 'c4b5 d7d6 b5c6', 'c6')).toEqual(['b7c6']);
    expect(takes(guard.fen, 'c4b5 a7a6 f3e5', 'e5')).toEqual(['c6e5']);
    expect(takes(guard.fen, 'c4b5 a7a6 b5c6 b7c6 f3e5', 'e5')).toEqual([]);
    expect(takes(guard.fen, 'c4b5 a7a6 b5c6 d7c6 f3e5', 'e5')).toEqual([]);
    expect(takes(guard.fen, 'c4b5 d7d6 b5c6 b7c6 f3e5', 'e5')).toEqual(['d6e5']);
    expect(counterplayFeedback(guard, 'c4b5', 'b5c6', 'd7d6')).toEqual({
      planSquare: 'e5', repairSquare: 'e5', continuation: [],
      caption: 'After the trade on c6, who can recapture if White plays Nxe5? With a6, no one. With d6, the pawn.',
    });
    expect(counterplayFeedback(guard, 'c4d5', 'd5c6', 'f8e8')!.caption).toMatch(/With Re8, the rook\./);
    expect(counterplayFeedback(guard, 'c4d5', 'd5c6', 'd8e7')!.caption).toMatch(/With Qe7, the queen\./);
  });

  it('uses the other color and squares from the current board', () => {
    const reversed = position('r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2N2N1P/PPPP1PP1/R1BQ1RK1 b - - 4 7', 'a2a3');
    expect(counterplayFeedback(reversed, 'c5b4', 'b4c3', 'd2d3')).toEqual({
      planSquare: 'e4', repairSquare: 'e4', continuation: [],
      caption: 'After the trade on c3, who can recapture if Black plays Nxe4? With a3, no one. With d3, the pawn.',
    });
  });

  it('abstains when even one recapture after the plan restores the guard', () => {
    const card = position('rnbq1rk1/p1pp1pp1/2n4p/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7');
    expect(takes(card.fen, 'c4b5 a7a6 b5c6 d7c6 f3e5', 'e5')).toEqual([]);
    expect(takes(card.fen, 'c4b5 a7a6 b5c6 b8c6 f3e5', 'e5')).toEqual(['c6e5']);
    expect(counterplayFeedback(card, 'c4b5', 'b5c6', 'd7d6')).toBeUndefined();
  });

  it('abstains when just one recapture after the repair loses the new guard', () => {
    const card = position('r1bq1rk1/p1pp1pp1/2n2n1p/4p3/2B1P3/2rP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7');
    expect(takes(card.fen, 'c4b5 c3c5 b5c6 d7c6 f3e5', 'e5')).toEqual(['c5e5']);
    expect(takes(card.fen, 'c4b5 c3c5 b5c6 c5c6 f3e5', 'e5')).toEqual([]);
    expect(counterplayFeedback(card, 'c4b5', 'b5c6', 'c3c5')).toBeUndefined();
  });

  it('requires both old and new guards to be legal and excludes a second old guard', () => {
    for (const fen of [
      'r1bk1r2/pppp1pp1/2n2n1p/2b1p3/2B1P3/2N2N2/PPP2PPP/R1BR2K1 w - - 4 7', // d-pawn pinned
      'r1kq1r2/pp1p1pp1/2n2n1p/4p3/2B1P3/3P1N2/PP3PPP/R1RQ2K1 w - - 4 7', // knight pinned
      'r1bqr1k1/pppp1pp1/2n2n1p/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7', // rook on e8
    ]) expect(counterplayFeedback(position(fen), 'c4b5', 'b5c6', 'd7d6')).toBeUndefined();
    expect(counterplayFeedback(guard, 'c4b5', 'b5c6', 'd7d5')).toBeUndefined();
    // The same UCI now plays Bc6, not Bxc6. The knight is still capturable.
    expect(counterplayFeedback(guard, 'c4b5', 'b5c6', 'c6d4')).toBeUndefined();
  });
});

describe('the other piece matters after the exchange', () => {
  it('recomputes SAN on each board, including check, without proposing a continuation', () => {
    expect(counterplayFeedback(castle, 'd7d5', 'b4c3', 'c4d3')).toEqual({
      planSquare: 'c4', repairSquare: 'd3', continuation: [],
      caption: 'After O-O Bxc3 bxc3, dxc4 takes the bishop. After Bd3 Bxc3+ bxc3, no move takes it.',
    });
    expect(counterplayFeedback(castle, 'd7d5', 'b4c3', 'c4b5')!.caption).toMatch(/Bb5\+ moves it with check. Bxc3 is then illegal\./);
  });

  it('rejects a still-capturable bishop, a missing recapture and an unrelated setup', () => {
    const board = (fen: string) => position(fen, 'e1g1');
    const attacked = board('rnb1k2r/pppp2pp/5n2/4n3/1bB5/2N2N2/PPP2PPP/R1B1K2R b KQkq - 5 9');
    expect(takes(attacked.fen, 'd7d5 c4d3 b4c3 b2c3', 'd3')).toEqual(['e5d3']);
    expect(counterplayFeedback(attacked, 'd7d5', 'b4c3', 'c4d3')).toBeUndefined();
    const noPawn = board('rnb1k2r/pppp2pp/5n2/8/1bB5/2N2N2/P1P2PPP/R1B1K2R b KQkq - 5 9');
    expect(counterplayFeedback(noPawn, 'd7d5', 'b4c3', 'c4d3')).toBeUndefined();
    const unrelated = board('rnb1k2r/ppp3pp/5n2/3p4/1bB5/2N2N2/PPP2PPP/R1B1K2R b KQkq - 5 9');
    expect(counterplayFeedback(unrelated, 'f6h5', 'b4c3', 'c4d3')).toBeUndefined();
  });

  it('does not mistake a quiet rook move for taking the bishop that just recaptured', () => {
    const card = position('3k4/4b3/3N4/2B4r/8/8/7P/6K1 b - - 0 9', 'h2h3');
    const path = ['h5e5', 'h2h3', 'e7d6', 'c5d6', 'e5c5'];
    expect(playLine(card.fen, path).map(m => m.san)).toEqual(['Re5', 'h3', 'Bxd6', 'Bxd6', 'Rc5']);
    expect(counterplayFeedback(card, 'h5e5', 'e7d6', 'c5b6')).toBeUndefined();
  });

  it('distinguishes taking the attacker from preventing every capture', () => {
    const stopped = counterplayFeedback(guard, 'c4d5', 'd5c6', 'f6d5')!;
    expect(stopped.caption).toMatch(/knight on c6 cannot be taken this turn/);
    const moved = counterplayFeedback(guard, 'd3d4', 'd4c5', 'c5d4')!;
    expect(moved.planSquare).toBe('c5');
    expect(moved.repairSquare).toBe('d4');
    expect(moved.caption).toMatch(/Both captures on d4 allow a recapture/);
    expect(moved.continuation).toEqual([]);
    expect(counterplayFeedback(guard, 'c1e3', 'e3c5', 'c5d4')).toBeUndefined();
  });

  it('declines a pair of captures when one gives a discovered check that rules out the recapture', () => {
    const card = position('5k2/p7/8/2b1p3/8/3P1N2/8/3Q1R1K w - - 0 12');
    expect(takes(card.fen, 'd3d4 c5d4', 'd4')).toEqual(['d1d4', 'f3d4']);
    expect(takes(card.fen, 'd3d4 c5d4 d1d4', 'd4')).toEqual(['e5d4']);
    expect(takes(card.fen, 'd3d4 c5d4 f3d4', 'd4')).toEqual([]);
    expect(counterplayFeedback(card, 'd3d4', 'd4c5', 'c5d4')).toBeUndefined();
  });

  it('discards stale cards, illegal submissions and end positions', () => {
    expect(counterplayFeedback({ ...guard, moves: [] }, 'c4b5', 'b5c6', 'd7d6')).toBeUndefined();
    expect(counterplayFeedback(guard, 'c4b5', 'b5c7', 'd7d6')).toBeUndefined();
    expect(counterplayFeedback(guard, 'c4b5', 'b5c6', 'd7d3')).toBeUndefined();
    expect(counterplayFeedback(guard, 'c4b5', 'b5c6', 'a7a6')).toBeUndefined();
    const draws = position(guard.fen.replace(/ \d+ 7$/, ' 98 7'));
    expect(counterplayFeedback(draws, 'c4b5', 'b5c6', 'f8e8')).toBeUndefined();
  });
});
