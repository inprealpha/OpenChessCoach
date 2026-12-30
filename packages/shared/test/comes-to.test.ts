// What a mistake comes to by the end of the lines, on mistakes from real games that nothing on the board explains.
import { expect, it, vi } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import { whatItComesTo } from '@chess-coach/shared/comes-to';

type Listed = [cp: number, ...pv: string[]];

/** A mistake with the Engine's list of moves, and the line that answers it. */
function mistake(fen: string, uci: string, played: number, listed: Listed[]): GradedMove {
  const candidates = listed.map(([cp, ...pv]) => ({ uci: pv[0]!, san: playUci(fen, pv[0]!)!.san, score: { cp }, pv }));
  return { ...playUci(fen, uci)!, ply: 1, side: turnOf(fen), candidates, playedScore: { cp: played }, grade: 'Mistake', winLoss: 0.2 };
}
/** What is said when the search from where the material goes finds `on`. */
const said = (m: GradedMove, replies: string[], on: string[]) => whatItComesTo(async () => ({ lines: [{ pv: on }] }), m, replies);

// 6. h3 Bxf3 7. Qxf3 Bxd4: the knight guarded that pawn.
const H3 = 'r2qk1nr/ppp1ppbp/2np2p1/8/3PP1b1/3BBN2/PPP2PPP/RN1QK2R w KQkq - 5 6';
const TAKEN = ['g4f3', 'd1f3', 'g7d4', 'e3d4', 'c6d4', 'f3e3', 'e7e5', 'e1g1', 'g8f6', 'f2f4', 'd8e7', 'b1d2', 'd4e6', 'f4e5', 'd6e5', 'd3b5', 'f6d7', 'b5d7', 'e7d7', 'g1h2'];
const GUARDS = ['c2c3', 'e7e5', 'd4d5', 'c6e7', 'c3c4', 'f7f5', 'h2h3', 'g4f3', 'd1f3', 'f5f4', 'e3d2', 'g8f6', 'h3h4'];
const h3 = (best = 66, pv = GUARDS) => mistake(H3, 'h2h3', -98, [[best, ...pv]]);
const GONE = ['e3d4', 'c6d4', 'f3e3', 'e7e5', 'e1g1', 'g8f6'];

// 9. c3 Bc5 10. exf6 wins a knight for two pawns; 9. Bc3 lets it go.
const C3 = 'rn1qk2r/pp3pp1/2p2n1p/3pPb2/1b6/1P2P1P1/PBP1NPBP/RN1QK2R w KQkq - 1 9';
const AFTER_BC3 = ['b4c3', 'b1c3', 'f6g4', 'e2d4', 'f5c8', 'e5e6', 'g4f6', 'e6f7', 'e8f7', 'e1g1', 'h8e8', 'a2a4', 'f7g8', 'a4a5', 'b8d7'];
const WINS: Listed = [400, 'c2c3', 'b4c5', 'e5f6', 'd8f6', 'b3b4', 'c5b4', 'e2d4', 'b4e7', 'd4f5', 'f6f5', 'b1d2', 'b8d7', 'c3c4', 'd5c4'];
const bc3 = (...others: Listed[]) => mistake(C3, 'b2c3', 170, [WINS, ...others]);

it('says what the move loses, with the moves that take it', async () => {
  expect(await said(h3(), TAKEN, GONE)).toBe('White loses a pawn (6… Bxf3 7. Qxf3 Bxd4).');
});

it('says what the best move would have won', async () => {
  expect(await said(bc3(), AFTER_BC3, ['d8f6', 'b3b4', 'c5b4', 'e2d4', 'b4e7', 'e1g1', 'e8g8'])).toBe('Bc3 misses c3, which wins a knight for two pawns (9. c3 Bc5 10. exf6).');
});

it('says nothing of a pawn when the move cost far more than one, or far less', async () => {
  const analyse = vi.fn();
  expect(await whatItComesTo(analyse, h3(200), TAKEN)).toBeUndefined();
  expect(await whatItComesTo(analyse, { ...h3(), grade: 'Inaccuracy' }, TAKEN)).toBeUndefined();
  expect(analyse).not.toHaveBeenCalled();
});

it('says nothing where the search from there wins it back', async () => {
  // 8. e5 dxe5 9. Bxd4 is made up: a bishop for two pawns.
  expect(await said(h3(), TAKEN, ['e4e5', 'd6e5', 'e3d4', 'e7e6', 'e1g1', 'g8f6'])).toBeUndefined();
  expect(await said(h3(), TAKEN, [])).toBeUndefined();
});

it('blames the move for no piece that the best one loses as well', async () => {
  // 35… Rxf2 loses the pawn on a3 later, too.
  const rde8 = mistake('3r1r2/kp4p1/2p1P2p/2qp4/8/p6B/PP1N1P2/KR5Q b - - 1 35', 'd8e8', 101, [[239, 'f8f2', 'h1d1', 'c5e3', 'd1b3', 'e3b3', 'd2b3', 'f2f3', 'b1h1', 'f3e3', 'b2a3', 'd8f8', 'b3d4', 'g7g6', 'a3a4']]);
  expect(await said(rde8, ['f2f3', 'c5e3', 'h1c1', 'f8f4', 'b2a3', 'f4h4', 'h3g4', 'e3d4', 'b1b2', 'h4h2', 'd2b3', 'd4b2', 'c1b2', 'h2b2', 'a1b2', 'h6h5', 'g4h3', 'a7b6', 'f3f4', 'c6c5', 'f4f5', 'b6c6', 'b3a5', 'c6c7'], ['f4h4', 'h3g4', 'e3d4', 'b1b2', 'h4h2', 'd2b3', 'd4b2', 'c1b2', 'h2b2', 'a1b2', 'h6h5', 'g4h3', 'a7b6', 'f3f4', 'c6c5', 'f4f5', 'b6c6', 'b3a5', 'c6c7'])).toBeUndefined();
});

it('blames the move for no piece that goes there only later', async () => {
  // 18. Nd5 Nxd5 19. exd5 Bxd5: the pawn that falls stood on e4.
  const nd5 = mistake('r3k2r/2p1bpp1/pp1p1n1p/8/4P3/1b2NN1P/1P2BPP1/R1B1K2R w KQkq - 0 18', 'e3d5', 127, [[366, 'e2b5', 'f6d7', 'e1g1', 'c7c5', 'a1a3', 'b3e6', 'b5c6', 'a8a7', 'c6d5']]);
  expect(await said(nd5, ['f6d5', 'e4d5', 'b3d5', 'e1g1', 'e7f6', 'f3h2', 'e8d7', 'h2g4', 'f6d4', 'g4e3', 'd5e6', 'f1d1', 'd4f6', 'a1a6'], ['e1g1', 'e7f6', 'f3h2', 'e8d7'])).toBeUndefined();
});

it('blames no missed chance when a move without it would have done as well', async () => {
  const on = ['d8f6', 'b3b4', 'c5b4', 'e2d4', 'b4e7', 'e1g1', 'e8g8'];
  expect(await said(bc3([380, 'b1d2', 'f6e4', 'c2c3', 'e4d2', 'd1d2', 'b4a5', 'e2d4', 'f5h7', 'e1g1', 'b8a6']), AFTER_BC3, on)).toBeUndefined();
  expect(await said(bc3([169, 'b1d2', 'f6e4', 'c2c3', 'e4d2', 'd1d2', 'b4a5', 'e2d4', 'f5h7', 'e1g1', 'b8a6']), AFTER_BC3, on)).toContain('misses c3');
});
