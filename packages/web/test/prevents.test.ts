// What a better move does about the reply to the move played, on mistakes from real games.
import { describe, expect, it } from 'vitest';
import { whyRight } from '../src/score/reasons.ts';

const why = (fen: string, [best, ...line]: string[], uci: string, replies: string[], cp = 0) =>
  whyRight(fen, best!, line, { cp }, {}, { uci, replies }).why;

describe('what a better move prevents', () => {
  it('moves the piece the reply would take', () => {
    expect(why('1r2qrk1/5ppp/Q4p2/3P4/P3P3/3n1P2/1P2N1PP/R4K1R b - - 0 21', ['d3b2', 'a6c6', 'e8e7', 'c6c3'], 'b8b2', ['a6d3', 'f6f5']))
      .toEqual(['Nxb2 takes the knight out of reach of White’s queen.']);
    expect(why('r1bqr1k1/ppppbppp/2n5/8/4P1n1/2PBBN2/PP1N1PPP/R2QK2R w KQ - 9 10', ['e3f4', 'd7d5', 'h2h3', 'g4f6'], 'h2h3', ['g4e3', 'f2e3']))
      .toEqual(['Bf4 takes the bishop out of reach of Black’s knight.']);
  });

  it('says where the reply would attack the piece from', () => {
    expect(why('2kq3r/ppp2p1p/4bnp1/8/3P1Q2/2N1R2P/PPP3P1/2K1R3 w - - 2 19', ['e3e5', 'h7h5', 'b2b3', 'h5h4'], 'c3b5', ['f6d5', 'f4e5', 'd5e3', 'e1e3']))
      .toEqual(['Re5 moves the rook off e3, which Black’s knight would attack from d5.']);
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
      .toEqual(['g4 leaves Black’s bishop no safe way to g4.']);
    expect(why('r1bq1rk1/ppp2ppp/2nb1n2/3pp3/3P4/2NBP1P1/PPP1NP1P/R1BQ1RK1 w - - 0 8', ['e3e4', 'd5e4', 'c3e4', 'e5d4'], 'f1e1', ['e5e4', 'd3b5']))
      .toEqual(['e4 keeps Black’s pawn off e4.']);
    // The queen can still take on h5: then the rook takes her.
    expect(why('r1bqk2r/ppp2ppp/2nbp3/4N3/3PpP2/4P3/PPPB2PP/R2QKB1R b KQkq - 1 8', ['h7h5', 'e5c6', 'b7c6', 'd2c3'], 'f7f6', ['d1h5', 'g7g6']))
      .toEqual(['h5 leaves White’s queen no safe way to h5.']);
    // 19. Nd2 shuts the bishop in, and 19… Qe3+ mates.
    expect(why('r4b1r/p3p1kp/5np1/8/2Pq4/8/PPQ3PP/RNB1K2n w - - 0 19', ['e1f1', 'h8g8', 'g2g3', 'a8c8'], 'b1d2', ['d4e3', 'e1d1', 'h1f2']))
      .toEqual(['Kf1 keeps the bishop on c1 covering e3, where Black’s queen would go.']);
  });

  it('says nothing where the piece goes anyway', () => {
    expect(why('r1bqr1k1/ppppbppp/2n5/8/4P1n1/2PBBN2/PP1N1PPP/R2QK2R w KQ - 9 10', ['e3f4', 'd7d5', 'h2h3', 'e7d6', 'e1g1', 'd6f4'], 'h2h3', ['g4e3', 'f2e3'])).toEqual([]);
  });

  it('says what it does for a piece that could be taken already, whatever the other move did', () => {
    expect(why('3rr1k1/2p2ppp/2n2n2/2b1p3/1p6/1NP2NBP/1P3PP1/2KR1R2 b - - 1 19', ['c5d6', 'c1c2', 'f6d7', 'f3d2', 'f7f6', 'g3h2'], 'c5b6', ['d1d8', 'c6d8', 'g3e5', 'f6d7']))
      .toEqual(['Bd6 takes the bishop out of reach of White’s knight and guards the pawn on e5.']);
    expect(why('rnbq1b1r/pppp1kpp/8/2n5/8/3B4/PPPP1PPP/RNBQK2R w KQ - 2 6', ['d3c4', 'd7d5', 'd1f3', 'f7g8', 'c4d5'], 'b2b4', ['c5d3', 'c2d3']))
      .toEqual(['Bc4+ takes the bishop out of reach of Black’s knight, with check.']);
  });

  it('says when a check leaves time to save a second piece', () => {
    // The pawn on e4 attacks the queen and the knight.
    const fen = 'r2qr1k1/pp1n2pp/2p2n2/2P5/1P1Pp3/3Q1N2/P4PPP/R4RK1 w - - 0 17';
    expect(why(fen, ['d3c4', 'f6d5', 'f3d2', 'g8h8', 'c4c2', 'd7f6', 'd2c4'], 'd3e3', ['e4f3', 'e3f3']))
      .toEqual(['Qc4+ takes the queen out of reach of Black’s pawn.', 'The check leaves time to save the knight on f3.']);
    // Not where the line leaves the knight there.
    expect(why(fen, ['d3c4', 'f6d5', 'f1e1', 'e4f3'], 'd3e3', ['e4f3', 'e3f3'])).toHaveLength(1);
  });

  it('names a trade it offers, a piece it drives away and a pin', () => {
    expect(why('3r2k1/2p2ppp/8/B7/4n3/1N5P/1PK2bP1/5R2 b - - 1 25', ['f2b6', 'a5b6', 'c7b6', 'f1f4'], 'f2h4', ['f1f4', 'd8e8', 'f4h4']))
      .toEqual(['Bb6 offers to trade bishops.']);
    expect(why('r1bqk2r/pp2bp1p/5npQ/2p5/2p1P3/2N5/PPP2PPP/R1B2RK1 b kq - 1 11', ['f6g4', 'h6h3', 'e8g8', 'h3g3'], 'h8g8', ['c1g5', 'g8f8']))
      .toEqual(['Ng4 attacks White’s queen on h6 and drives it away.']);
    expect(why('r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQ - 5 6', ['c1g5', 'c5e7', 'e1g1', 'd7d6'], 'f3h4', ['d7d5', 'e4d5']))
      .toEqual(['Bg5 pins Black’s knight on f6 to the queen on d8.']);
    // Pinned from b4 already.
    expect(why('r1bqk2r/ppp2ppp/2n5/3p4/1bPPn3/2N1BN2/PPQ2PPP/R3KB1R b KQkq - 8 8', ['b4a5', 'a2a3', 'e4c3', 'b2c3'], 'd5c4', ['c2e4', 'd8e7']))
      .toEqual(['Ba5 keeps White’s knight on c3 pinned to the king on e1.']);
  });

  it('says why to castle only where a queen or a rook faces the king', () => {
    expect(why('r1b1k1nr/ppppq1pp/1bn2p2/8/1PBPP3/N4N2/P4PPP/R1BQK2R w KQkq - 1 9', ['e1g1', 'd7d6', 'a3c2', 'c8g4'], 'd1c2', ['d7d5', 'c4d5']))
      .toEqual(['O-O takes the king off the e-file, where Black’s queen faces it.']);
    expect(why('r1b1k1nr/pppp1qpp/1bn2p2/8/1PBPP3/N4N2/P4PPP/R1BQK2R w KQkq - 1 9', ['e1g1', 'd7d6', 'a3c2', 'c8g4'], 'd1c2', ['d7d5', 'c4d5'])).toEqual([]);
  });
});

describe('what a better move takes', () => {
  it('says when nothing can take back', () => {
    expect(why('r1bqk2r/pppp1ppp/2n2n2/8/1b1NP3/2N5/PPPB1PPP/R2QKB1R b KQkq - 4 6', ['c6d4', 'e4e5', 'f6g8', 'd1g4'], 'b4c3', ['d2c3', 'f6e4'], 300))
      .toEqual(['Nxd4 takes White’s knight on d4, and nothing can take back.']);
  });

  it('shows how a pawn is won that seems to be guarded', () => {
    expect(why('1rbq1rk1/2ppbpp1/2n2n1p/4p3/N3P3/p2PBN2/BPP2PPP/R2QR1K1 w - - 0 15', ['b2a3', 'e7a3', 'a2f7', 'f8f7', 'a1a3', 'd7d5', 'a3c3', 'd8d6', 'e3c5'], 'b2b3', ['d7d5', 'e4d5'], 150))
      .toEqual(['bxa3 wins a pawn (15. bxa3 Bxa3 16. Bxf7+ Rxf7 17. Rxa3).']);
  });
});
