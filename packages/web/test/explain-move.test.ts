// What a Review says about a mistake with no Coach, on mistakes from real games.
import { expect, it } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import { gradeMove } from '@chess-coach/shared/grader';
import { explainMove, whyItFails } from '../src/score/explain-move.ts';
import { chanceMissed } from '../src/score/reasons.ts';

function mistake(fen: string, uci: string, playedScore: Score, best: readonly string[], score: Score, replies: string[]): GradedMove[] {
  const move = playUci(fen, uci)!;
  const candidates = [{ uci: best[0]!, san: playUci(fen, best[0]!)!.san, score, pv: [...best] }];
  const m = { ...move, ply: 1, side: turnOf(fen), candidates, playedScore, ...gradeMove({ best: score, played: playedScore, isTopMove: false, givesMate: false, ending: undefined }) };
  return [m, { ...m, ply: 2, fenBefore: m.fenAfter, candidates: [{ uci: replies[0]!, san: '', score, pv: replies }] }];
}
const explain = (...args: Parameters<typeof mistake>) => explainMove(mistake(...args), 1)!;

it('says first which piece could have been taken, not what the reply prepares', () => {
  // 37. Bxc2 takes a queen that nothing guards. The reply goes to d2, which the king guarded.
  const { fails, works } = explain('1k1r4/pp3ppp/8/4RB2/8/5P2/2q1K1nP/1R6 w - - 1 37', 'e2f1', { cp: -700 }, ['f5c2', 'g2f4', 'e2f2'], { cp: 780 }, ['c2d2', 'f5d3', 'g2e3']);
  expect(fails).toBe('Kf1 misses Bxc2, which wins a queen.');
  expect(works).toBe('');
});

it('says which pawn goes where nothing bigger does', () => {
  expect(explain('r3r1k1/pp3pb1/3p1npp/2qPp3/8/2N2PPK/PPP1N2P/R2Q1R2 w - - 4 19', 'c3a4', { cp: -268 }, ['c3e4', 'f6e4', 'f3e4', 'e8c8', 'e2c3', 'c5b6', 'a1b1', 'c8c4', 'd1f3'], { cp: -65 },
    ['c5d5', 'd1d5', 'f6d5', 'e2c3', 'd5e3', 'f1f2', 'd6d5', 'c3d1', 'e3f5', 'a4c3', 'e8d8', 'f2d2']).fails).toBe('Black’s queen takes the pawn on d5, White takes back, and Black takes again. White loses a pawn.');
});

it('calls no pawn lost that comes back, or that the score does not miss', () => {
  // 6. exd6 Bxd6 7. Bxd6 O-O-O, and Black wins the bishop back.
  expect(explain('r2qkbnr/ppp2ppp/2np4/4P3/4PBb1/5N2/PPP2PPP/RN1QKB1R b KQkq - 4 5', 'd8d7', { cp: -122 }, ['d6e5', 'd1d8', 'a8d8', 'f4e3', 'g4f3', 'g2f3', 'c6d4', 'e3d4', 'd8d4'], { cp: 26 },
    ['e5d6', 'f8d6', 'f4d6', 'e8c8', 'b1c3', 'g4f3', 'g2f3', 'd7d6', 'd1d6', 'd8d6', 'h1g1', 'g7g6']).fails).toBe('');
  // 24. fxg5 Bg4, and Black has enough for it.
  expect(explain('r1b3k1/pp2r1p1/1q3p1p/3p2P1/2pP1P2/P1P1P3/1P1B1Q2/2KR3R b - - 0 23', 'f6g5', { cp: 56 }, ['c8f5', 'e3e4', 'e7e4', 'f2g2', 'b6e6', 'g5h6', 'g7g6', 'h6h7', 'g8h8'], { cp: 194 },
    ['f4g5', 'h6h5', 'h1h5', 'c8g4', 'd1h1', 'g4h5', 'h1h5', 'b6g6', 'f2h4', 'g8f7', 'h4f4', 'f7g8']).fails).toBe('White’s pawn takes the pawn on g5.');
});

it('does not take a trade for a reason, also where the taking back comes later', () => {
  // 2… d5 3. cxd5 Nf6 4. Nf3 Bf5 5. g3 Nxd5. Both readers found that four of four such sentences missed the point.
  expect(explain('rnbqkbnr/ppp1pppp/3p4/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 2', 'd6d5', { cp: -103 }, ['e7e5', 'e2e3', 'c7c6', 'b1c3', 'g8f6', 'h2h3'], { cp: -31 },
    ['c4d5', 'g8f6', 'g1f3', 'c8f5', 'g2g3', 'f6d5']).fails).toBe('');
});

it('says that nothing can take back only where the piece stays won', () => {
  // 14… Qxd6 15. Rfd1 Qe7 16. Qxh8: the rook goes for the knight.
  expect(explain('r1bk2nr/3pqpQp/1p1Np3/p1n5/8/1P2PN2/P1P2PPP/R4RK1 b - - 0 14', 'e7f6', { cp: -600 }, ['e7d6', 'f1d1', 'd6e7', 'g7h8', 'e7f8', 'f3g5', 'h7h6', 'g5h7', 'f8e8', 'f2f3', 'f7f5', 'h8g7', 'c8a6', 'c2c4'], { cp: -20 }, ['g7f8', 'd8c7', 'd6e8', 'c7b7', 'e8f6', 'b7a7', 'f6e8', 'e6e5']).works).toBe('Qxd6 takes White’s knight on d6.');
});

it('says that a pawn promotes, and not what goes the other way', () => {
  expect(explain('8/2R4p/8/8/8/2rpK2P/2k3P1/8 w - - 3 36', 'c7h7', { cp: -652 }, ['c7d7', 'h7h5', 'g2g4', 'h5h4', 'd7d8', 'c3c6', 'g4g5', 'c6e6', 'e3f3'], { cp: -135 },
    ['d3d2', 'e3f4', 'd2d1q', 'h7h4', 'd1d2', 'f4f5', 'd2g2', 'f5e6', 'g2g8', 'e6d7']).fails).toBe('Black promotes a pawn to a queen (36… d2+ 37. Kf4 d1=Q).');
  expect(explain('7R/6k1/P5p1/5p2/5P1p/4PK1P/7r/8 w - - 3 48', 'h8h4', { cp: 0 }, ['a6a7', 'h2h3', 'f3g2', 'h3g3', 'g2h2', 'g7h8', 'a7a8q', 'h8g7', 'a8b8'], { cp: 298 },
    ['h2a2', 'e3e4', 'f5e4', 'f3e4', 'a2a6', 'h4g4', 'a6a4', 'e4f3', 'a4a3', 'f3g2', 'a3a2', 'g2f3']).fails).toBe('Rxh4 misses a7, which promotes a pawn to a queen.');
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

it('names what the better move takes at once in a second chance too, and not what the reply prepares', () => {
  // 18… Nxd3+ takes the queen. After 18… Qxa2 the reply, 19. Qc3, attacks a knight.
  const replies = ['d3c3', 'a8b8', 'c3c5', 'e8g8', 'f1d3', 'b8b2', 'c5e7', 'c7c5'];
  const [m] = mistake('r3k2r/p1p1np1p/6p1/2np4/3N4/3Q1P1P/Pq1B3P/3RKB1R b Kkq - 0 18', 'b2a2', { cp: -448 }, ['c5d3', 'f1d3', 'b2d4', 'd2c1', 'e8g8', 'e1f1', 'd4f6', 'h1g1'], { cp: 558 }, replies);
  const said = (answer: 'hidden' | 'named' | 'shown') => whyItFails(m!, replies, 'material', {}, answer).why.join(' ');
  expect(said('named')).toBe('Qxa2 misses Nxd3+, which wins a queen.');
  expect(said('shown')).toBe('Qxa2 misses that chance.');
});

it('says why the best move is better where the piece goes after it as well, and not that it keeps the piece', () => {
  // 22. Qf2 Qxc3 and 22. Bc5 Qxc3: somebody rated 870 read that the knight is lost either way, and that Bc5 kept it.
  const m = mistake('3r1rk1/B1p2ppp/2p5/1p2PQ2/8/1PN4P/P1Pq2P1/5RK1 w - - 2 22', 'f5f2', { cp: -344 }, ['a7c5', 'd2c3', 'e5e6', 'g7g6', 'f5f2', 'f7f5', 'e6e7', 'f8e8'], { cp: 408 },
    ['d2c3', 'a2a4', 'b5a4', 'b3a4', 'd8d2', 'f2c5', 'c3c2', 'c5c2']);
  const threat = { at: 0, pv: ['c5f8', 'd8f8'], score: { cp: 600 } };
  const { fails, works } = explainMove(m, 1, { replies: ['d2c3', 'a2a4', 'b5a4', 'b3a4', 'd8d2', 'f2c5', 'c3c2', 'c5c2'], game: {}, best: { stops: { pv: ['d2c3', 'a2a4'], score: { cp: 344 } }, threat } })!;
  expect(fails).toContain('The knight is lost after Bc5 too, but White is still winning there.');
  expect(works).toMatch(/^Bc5 costs Black a move to save the rook on f8/);
});

it('says what the move stopped guarding once the answer is out, and not before', () => {
  const replies = ['g3d6', 'c5d4', 'f3d4', 'a5b6', 'd6f8', 'b6b2', 'f8b4', 'b2b4'];
  const [m] = mistake('rnbq1rk1/pp3ppp/3bpn2/2pp4/2PP4/2N1PNB1/PP3PPP/R2QKB1R b KQ - 1 7', 'd8a5', { cp: -500 }, ['b8c6'], { cp: 0 }, replies);
  const bare = { ...m!, candidates: [] };
  expect(whyItFails(bare, replies, null, {}, 'shown').why[0]).toBe('Qa5 stops guarding the bishop on d6, so White’s bishop can take it.');
  expect(whyItFails(bare, replies, null, {}, 'hidden').why[0]).toBe('White plays Bxd6, which takes Black’s bishop on d6 and attacks Black’s rook on f8.');
});

// 17. Bb2 Qxb2 18. Qxb2 Bxc4 19. a3 and 20. axb4: the queen goes at once, and a knight after it.
it('names what the better move wins at once, and not only what goes after it', () => {
  const [move] = mistake('r3kb1r/1p2pppp/2p1b3/p1P5/1nB5/8/P3QPPP/qNBR2K1 w kq - 0 17', 'c4e6', { cp: -380 },
    ['c1b2', 'a1b2', 'e2b2', 'e6c4', 'a2a3', 'e7e6', 'a3b4', 'a5b4', 'b2b4', 'b7b5', 'b4d2', 'c4d5', 'd2d4', 'f7f6', 'b1c3', 'e8f7'], { cp: 15 }, []);
  expect(whyItFails(move!, ['f7e6', 'e2e6', 'a1a2'], chanceMissed(move!), {}, 'named').why.join(' ')).toBe('Bxe6 misses Bb2, which wins a queen for two bishops.');
});

it('says nothing of the usual mistake where nothing shows why it fails', () => {
  const [move] = mistake('8/8/8/1P5Q/K3rb2/3k4/8/8 w - - 1 54', 'a4a3', { cp: -20 }, ['a4b3'], { cp: 272 }, []);
  expect(whyItFails(move!, ['f4d6'], chanceMissed(move!), {}, 'named').why.join(' ')).toBe('');
});

it('says why a piece is not taken back where that is mate', () => {
  // The last mistake of the sample game: 24… Qxd1 25. Rxd1 Rxd1#.
  const said = explain('3r2k1/ppp2rpp/4b3/2nq4/4p3/1P2B3/5PPP/3Q1RK1 w - - 0 24', 'e3c5', { cp: -880 }, ['d1d5', 'd8d5', 'e3c5', 'd5c5', 'h2h3', 'c5c3'], { cp: -594 }, ['d5d1', 'c5a7', 'd1b3', 'h2h3', 'd8d1']);
  expect(said.fails).toBe('Black plays Qxd1, which takes White’s queen on d1. Taking back allows checkmate with Rxd1.');
});

it('calls nothing missed where the move wins as much itself', () => {
  // 18. bxc3 takes a bishop and Bxc4 a knight: what goes wrong is 18… Qxa3+.
  expect(explain('2kr3r/Qpp1qp2/4b2p/3p2p1/2n5/P1b3BP/1PP1BPP1/2KR3R w - - 0 18', 'b2c3', { cp: -32 }, ['e2c4', 'c3f6', 'h1e1', 'd5d4', 'a7a8', 'c8d7', 'a8b7', 'd8c8'], { cp: 442 },
    ['e7a3', 'a7a3', 'c4a3', 'g3e5', 'h8e8', 'e2d3', 'e6h3', 'h1h3', 'e8e5', 'h3h6']).fails).not.toMatch(/ misses /);
  // 11… Bxe3 and 11… Qxe7 both win a piece.
  expect(explain('r2qk2r/2p1Nppp/p1pp4/2b5/4P3/4B3/PPP2PPP/R2QK2R b KQkq - 0 11', 'c5e3', { cp: -159 }, ['d8e7', 'e3c5', 'd6c5', 'e1g1', 'e8g8', 'd1e2', 'e7e6', 'b2b3'], { cp: -63 },
    ['e7c6', 'd8h4', 'e1g1', 'e3b6', 'g2g3', 'h4h3', 'd1f3', 'e8g8']).works).toBe('Qxe7 takes White’s knight on e7.');
});

it('says where the piece that goes after the mistake goes after the best move too', () => {
  // 45… Kh3 46. Kxd4+ and 45… Kf5 46. Kxd4: the check is all the difference (issue 763).
  const fen = 'r7/6R1/8/8/p2r2k1/R3K3/5p2/8 b - - 1 45';
  expect(explain(fen, 'g4h3', { cp: -445 }, ['g4f5', 'e3d4', 'f5f6', 'g7g3', 'f2f1q', 'g3f3', 'f1f3', 'a3f3'], { cp: 0 }, ['e3d4', 'h3h2', 'a3f3', 'f2f1q', 'f3f1']).fails)
    .toBe('The rook on d4 was already under attack, and White’s king can take it. Black loses a rook. The rook is lost after Kf5 too, but not with check.');
  // Where the best move keeps it, that it goes is the reason.
  expect(explain(fen, 'g4h3', { cp: -445 }, ['g4f5', 'a3f3', 'a8e8'], { cp: 0 }, ['e3d4', 'h3h2', 'a3f3', 'f2f1q', 'f3f1']).fails).not.toContain('too');
  // Nor where the best move only trades it: 9… Bd7 10. Nxc6 b5 11. Qd4 Bxc6.
  expect(explain('r1b1kb1r/1pq2ppp/p1nppn2/8/2QNP3/2N1B3/PPP2PPP/2KR1B1R b kq - 0 9', 'b7b5', { cp: -400 }, ['c8d7', 'd4c6', 'b7b5', 'c4d4', 'd7c6', 'f1d3', 'f8e7', 'f2f3'], { cp: 0 },
    ['c4c6', 'c7c6', 'd4c6', 'c8d7', 'c6b4', 'd6d5', 'a2a3']).fails).toMatch(/loses a knight(?!.*too)/);
});

// The screen threw here and stayed at "Checking your move…" for good, after a right answer.
it('says what fails in a Second chance, whose moves come without the better ones, where a chance was missed', () => {
  const fen = 'rn2kb1r/ppp2pp1/5q1p/4p2b/3pP3/3P1PN1/PPP3PP/R2QKBNR w KQkq - 0 9';
  const m: GradedMove = { ...playUci(fen, 'g3f5')!, ply: 17, side: 'white', grade: 'Blunder', winLoss: 0.69, playedScore: { cp: -185 }, candidates: [] };
  const replies = ['h5g6', 'a2a3', 'b8d7', 'g2g3', 'g6f5', 'e4f5'];
  expect(whyItFails(m, replies, 'material', {}, 'named').why).toEqual(['Nf5 misses a chance to win something.']);
});

it('says what a move comes to only where nothing else shows why it fails, and never names the best move early', () => {
  const [m, reply] = mistake('r3k2r/2p1bpp1/pp1p1n1p/8/4P3/1b2NN1P/1P2BPP1/R1B1K2R w KQkq - 0 18', 'e3d5', { cp: 127 }, ['e2b5', 'f6d7', 'e1g1', 'c7c5', 'a1a3', 'b3e6', 'b5c6', 'a8a7', 'c6d5'], { cp: 366 },
    ['f6d5', 'e4d5', 'b3d5', 'e1g1', 'e7f6', 'f3h2', 'e8d7', 'h2g4', 'f6d4', 'g4e3', 'd5e6', 'f1d1', 'd4f6', 'a1a6']);
  const replies = reply!.candidates[0]!.pv;
  const why = (comes: string, answer: 'hidden' | 'named') => whyItFails(m!, replies, null, { comes }, answer).why;
  expect(explainMove([m!, reply!], 1)!.fails).toBe('');
  expect(explainMove([m!, reply!], 1, { game: { comes: 'White loses a pawn.' }, best: {} })!.fails).toBe('White loses a pawn.');
  expect(why('Nd5 misses Bb5+, which wins a pawn.', 'named')).toEqual(['Nd5 misses Bb5+, which wins a pawn.']);
  expect(why('Nd5 misses Bb5+, which wins a pawn.', 'hidden')).toEqual([]);
  const [queen, takes] = mistake('1k1r4/pp3ppp/8/4RB2/8/5P2/2q1K1nP/1R6 w - - 1 37', 'e2f1', { cp: -700 }, ['f5c2', 'g2f4', 'e2f2'], { cp: 780 }, ['c2d2', 'f5d3', 'g2e3']);
  expect(explainMove([queen!, takes!], 1, { game: { comes: 'White loses a pawn.' }, best: {} })!.fails).toBe('Kf1 misses Bxc2, which wins a queen.');
});

it('shows how a piece is won where the first capture is only a trade', () => {
  // 18. Bxh6 Nxh6 19. Qxh6: "wins a knight" alone was read as false, as Black takes back at once.
  const { fails } = explain('rn2k1nr/p1p1p2p/1p2R1pb/5pB1/8/2NP4/PPPQ1Pq1/2KR4 w kq - 2 18', 'g5f4', { cp: 60 }, ['g5h6', 'g8h6', 'd2h6', 'b8a6', 'h6f4', 'e8c8', 'e6e7'], { cp: 480 }, ['h6g7', 'd3d4', 'e8f8', 'd2e2', 'b8c6', 'c3b5']);
  expect(fails).toBe('Bf4 misses Bxh6, which wins a knight (Bxh6 Nxh6 Qxh6).');
});
