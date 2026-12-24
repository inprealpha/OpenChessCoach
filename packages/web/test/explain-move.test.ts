// What a Review says about a mistake with no Coach, on mistakes from real games.
import { expect, it } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import { gradeMove } from '@chess-coach/shared/grader';
import { explainMove, whyItFails } from '../src/score/explain-move.ts';

function mistake(fen: string, uci: string, playedScore: Score, best: readonly string[], score: Score, replies: string[]): GradedMove[] {
  const move = playUci(fen, uci)!;
  const candidates = [{ uci: best[0]!, san: playUci(fen, best[0]!)!.san, score, pv: [...best] }];
  const m = { ...move, ply: 1, side: turnOf(fen), candidates, playedScore, ...gradeMove({ best: score, played: playedScore, isTopMove: false, givesMate: false, queenOrRookEnding: false }) };
  return [m, { ...m, ply: 2, fenBefore: m.fenAfter, candidates: [{ uci: replies[0]!, san: '', score, pv: replies }] }];
}
const explain = (...args: Parameters<typeof mistake>) => explainMove(mistake(...args), 1)!;

it('says which pawn goes where nothing bigger does', () => {
  expect(explain('3rr1k1/2p2ppp/2n2n2/ppb1p3/8/P1P2NBP/1P1N1PP1/2KR1R2 b - - 0 17', 'b5b4', { cp: 100 }, ['f6d5', 'f1e1', 'f7f6', 'h3h4', 'a5a4', 'd2e4', 'c5b6', 'h4h5', 'c6a5'], { cp: 227 },
    ['a3b4', 'a5b4', 'd2c4', 'b4c3', 'b2c3', 'f6d5', 'f3e5', 'c6e5', 'g3e5', 'f7f6']).fails).toBe('White’s pawn takes the pawn on b4, and Black takes back. Black loses a pawn.');
});

it('says nothing rather than that nothing was lost', () => {
  expect(explain('3q1r2/3bbpk1/3p1n2/n2B3p/P5pP/P5P1/2PQ1P2/R3R1K1 b - - 4 26', 'd7a4', { cp: 95 }, ['f6d5', 'd2d5', 'e7f6', 'a1d1', 'd8c7', 'c2c4', 'f8h8', 'c4c5', 'c7c6'], { cp: 442 },
    ['d2g5', 'g7h8', 'd5e4', 'f6e4', 'g5h5', 'h8g7', 'e1e4', 'a4d7', 'e4g4', 'd7g4']).fails).toBe('');
});

it('names the first move of a mate too long to follow, missed or allowed', () => {
  expect(explain('4r1k1/Q5pp/2p2q2/2Pn4/3P1n2/5P1P/Pr4P1/R4RK1 w - - 1 27', 'a2a4', { mate: -6 }, ['g1h1', 'b2g2', 'a7d7', 'e8d8', 'd7d6'], { cp: -743 },
    ['f4h3', 'g1h1', 'h3f2', 'h1g1', 'f6h4', 'a7f7', 'g8f7', 'f1f2', 'h4f2', 'g1h1'])).toEqual({ fails: 'a4 allows a forced checkmate that starts with Nxh3+.', works: '' });
  expect(explain('r1b2rk1/pppp1ppp/2n5/4p1N1/2Bb4/3P4/PPP3PP/R2Q1K1R w - - 1 11', 'd1f3', { cp: 394 }, ['d1h5', 'h7h6', 'c4f7', 'g8h8', 'h5g6', 'f8f7', 'g5f7', 'h8g8', 'f7h6'], { mate: 10 },
    ['d7d5', 'c4d5', 'd4b2', 'f3h5', 'c8f5', 'd5f7', 'g8h8', 'f1e2', 'c6d4', 'e2d2']).fails).toBe('Qf3 misses a forced checkmate that starts with Qh5.');
  // In a second chance too, where the reply only seems to take a pawn.
  const replies = ['h5h2', 'g1f1', 'g7g3', 'c4e6', 'c5e6', 'f1e1', 'h2f2', 'c1c7', 'e6c7', 'd4c5', 'g3g1', 'e1f2', 'h6h2'];
  const [m] = mistake('2k5/2p3rp/1p1p3q/pPn2p1r/P1QBbP2/4P1P1/7P/2R2RK1 w - - 1 31', 'f1f2', { mate: -7 }, ['d4g7'], { cp: -440 }, replies);
  expect(whyItFails({ ...m!, candidates: [] }, replies, null, {}, 'shown').why).toEqual(['Rf2 allows a forced checkmate that starts with Rxh2.']);
});

it('says what the move stopped guarding once the answer is out, and not before', () => {
  const [m] = mistake('r7/pkp2Q1p/1p1p4/5b1P/5B2/6P1/2q2P2/4R1K1 b - - 1 28', 'c2c6', { cp: -500 }, ['a8d8', 'h5h6', 'a7a5', 'f4g5'], { cp: 248 }, ['f7f5']);
  const replies = ['f7f5', 'a8e8', 'e1e8', 'c6e8', 'f5h7', 'a7a5', 'h5h6', 'a5a4'];
  const [bare] = [{ ...m!, candidates: [] }];
  expect(whyItFails(bare, replies, null, {}, 'shown').why).toEqual(['Qc6 stops guarding the bishop on f5, so White’s queen can take it.', 'Black loses a bishop.']);
  expect(whyItFails(bare, replies, null, {}, 'hidden').why[0]).toContain('White plays Qxf5');
});
