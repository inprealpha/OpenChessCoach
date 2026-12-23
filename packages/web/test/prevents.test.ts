// What a better move does about the reply to the move played, on mistakes from real games.
import { describe, expect, it } from 'vitest';
import { whyRight } from '../src/score/reasons.ts';

const why = (fen: string, [best, ...line]: string[], uci: string, replies: string[]) =>
  whyRight(fen, best!, line, { cp: 0 }, {}, { uci, replies }).why;

describe('what a better move prevents', () => {
  it('moves the piece the reply would take', () => {
    expect(why('1r2qrk1/5ppp/Q4p2/3P4/P3P3/3n1P2/1P2N1PP/R4K1R b - - 0 21', ['d3b2', 'a6c6', 'e8e7', 'c6c3'], 'b8b2', ['a6d3', 'f6f5']))
      .toEqual(['Nxb2 takes the knight out of reach of White’s queen.']);
    expect(why('r1bqr1k1/ppppbppp/2n5/8/4P1n1/2PBBN2/PP1N1PPP/R2QK2R w KQ - 9 10', ['e3f4', 'd7d5', 'h2h3', 'g4f6'], 'h2h3', ['g4e3', 'f2e3']))
      .toEqual(['Bf4 takes the bishop out of reach of Black’s knight.']);
  });

  it('does not call a piece out of reach where the same piece still attacks it', () => {
    // 27. d5 is guarded, but the rook on d8 still looks at the pawn.
    expect(why('r2r2k1/5ppp/b7/R7/2PP4/3B2P1/3K1P1P/8 w - - 2 27', ['d4d5', 'g8f8', 'h2h4', 'd8c8'], 'd3e4', ['d8d4', 'e4d3', 'd4d3'])).toEqual([]);
  });

  it('guards it, itself or by letting another piece', () => {
    expect(why('rnb1k1nr/pppp1ppp/8/1N3q2/8/2P1b3/PPK1P1PP/RNBQ1B1R w kq - 4 8', ['d1d3', 'f5d3', 'e2d3', 'e3b6'], 'c2b3', ['f5b5', 'b3c2']))
      .toEqual(['Qd3 guards the knight on b5.']);
    expect(why('1nbqkbnr/1ppp1ppp/4r3/p6P/2N5/8/PPPPPPP1/R1BQKBNR b KQk - 2 6', ['c7c5', 'd2d3', 'd7d5', 'c4a3'], 'd8e7', ['c4a5', 'd7d5']))
      .toEqual(['c5 lets the queen on d8 guard the pawn on a5.']);
  });

  it('keeps the reply off its square', () => {
    expect(why('r2q1b1r/p3p1kp/2Q2np1/3n4/3P4/8/PPP2PPP/RNB1K2R w KQ - 1 14', ['c2c3', 'h7h6', 'b1d2', 'g7h7'], 'c2c4', ['d5b4', 'c6a4', 'b4d3']))
      .toEqual(['c3 covers b4, where Black’s knight would go.']);
    expect(why('r1bbr1k1/p4p1p/2p3p1/8/4N3/3BP1PP/PqPQR3/2RK4 w - - 1 22', ['g3g4', 'c8e6', 'c2c4', 'b2e5'], 'h3h4', ['c8g4', 'c2c3']))
      .toEqual(['g4 keeps Black’s bishop off g4.']);
    // 19. Nd2 shuts the bishop in, and 19… Qe3+ mates.
    expect(why('r4b1r/p3p1kp/5np1/8/2Pq4/8/PPQ3PP/RNB1K2n w - - 0 19', ['e1f1', 'h8g8', 'g2g3', 'a8c8'], 'b1d2', ['d4e3', 'e1d1', 'h1f2']))
      .toEqual(['Kf1 keeps the bishop on c1 covering e3, where Black’s queen would go.']);
  });

  it('says nothing where the piece goes anyway', () => {
    expect(why('r1bqr1k1/ppppbppp/2n5/8/4P1n1/2PBBN2/PP1N1PPP/R2QK2R w KQ - 9 10', ['e3f4', 'd7d5', 'h2h3', 'e7d6', 'e1g1', 'd6f4'], 'h2h3', ['g4e3', 'f2e3'])).toEqual([]);
  });
});
