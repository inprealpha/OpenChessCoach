import { expect, it } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import type { SecondChanceAnswer } from '@chess-coach/shared/protocol';
import { pawnIn } from '@chess-coach/shared/second-chance-why';
import { whatIsLeft, whyTryFails } from '../src/lib/wrong-try.ts';

// Second chances of real games, tried by Maia-3, with the desktop's answers: the better moves never come with them.
function said(fen: string, uci: string, cp: number, winLoss: number, line: string, rest: Partial<SecondChanceAnswer> = {}) {
  const move: GradedMove = { ...playUci(fen, uci)!, ply: 1, side: turnOf(fen), grade: 'Mistake', winLoss, playedScore: { cp }, candidates: [] };
  return whyTryFails(move, { replies: line.split(' '), chance: null, further: {}, ...rest });
}

it('says what the reply takes, and whether it is taken back', () => {
  const fen = 'rn1qkb1r/pp3ppp/5n2/2pp4/3P4/2NQPN2/PP3PPP/R1B1K2R b KQkq - 0 8';
  const line = 'd4c5 d6c5 e1g1 e8g8 f1d1 d8b6 c3d5 f6d5 d3d5 b8a6';
  expect(said(fen, 'f8d6', -99, 0.21, line).why).toEqual(['White’s pawn takes the pawn on c5, and Black takes back.']);
  // Taking back is what the Player still has to find.
  expect(said(fen, 'f8d6', -99, 0.21, line, { open: 1 }).why).toEqual(['White’s pawn takes the pawn on c5.']);
  // Whoever took it themselves needn't hear it.
  expect(said(fen, 'f8d6', -99, 0.21, line).cost).toBe('');
});

it('says how far behind the Player is where the move is what put them there', () => {
  const pawn = said('rnb1kb1r/ppppqppp/7n/4p2Q/2B1P3/5N2/PPPP1PPP/RNB1K2R b KQkq - 5 4', 'g7g6', -184, 0.27, 'h5e5 e7e5 f3e5 d7d6 e5f3 f8g7 d2d4 b8c6 c2c3');
  expect(pawn.now).toBe('Black went from level to worse, a pawn down.');
  const trade = said('4r1k1/ppp3pp/8/8/3P2n1/2PKN1PP/PP6/4R3 b - - 0 26', 'g4e3', -263, 0.43, 'e1e3 e8e3 d3e3 g8f7 b2b4 f7e6 e3e4 a7a6 c3c4 c7c6');
  expect(trade).toMatchObject({ why: ['After the trade, Black is a pawn down.'], cost: 'After the trade, Black is a pawn down.', now: 'Black went from level to worse.' });
});

it('names what goes a few moves on only where the Player can see it', () => {
  const stands = said('3k1b1r/1B2ppp1/p6p/1p6/1P6/P3B1P1/2P1nP1P/5R1K b - - 2 21', 'g7g5', -529, 0.21, 'e3b6 d8d7 f1d1 d7e6 d1e1 e6f6 e1e2 e7e5 b7a6 f8d6', { further: { wins: { from: 6, to: 7 } }, open: 7 });
  expect(stands.why).toEqual(['Black loses the knight on e2 a few moves on.']);
  const chased = said('r3k1nr/pp5p/4b1p1/q2p1p2/8/2PPP1Q1/P2B2PP/R4RK1 b kq - 0 17', 'e8c8', -58, 0.54, 'g3e5 g8f6 e5f6 h8e8 f1b1 e6d7 f6d4 d7c6 a2a4 d8d6', { further: { wins: { from: 2, to: 3 } }, open: 1 });
  expect(chased.why).toEqual(['White plays Qe5, and Black loses a knight.']);
  const queens = said('8/8/2P5/4pk2/8/8/2n2K2/8 b - - 0 44', 'c2d4', -393, 1.55, 'c6c7 f5g5 c7c8q g5f4 c8d7 f4e4 d7f7 d4f5 f7g6 e4f4', { further: { wins: { from: 2, to: 3 } } });
  expect(queens.why).toEqual(['White’s c-pawn becomes a queen a few moves on.']);
  const later = said('rn1qkbnr/p4ppp/4p3/1p1p1b2/P1pP1B2/1PP1PN2/5PPP/RN1QKB1R b KQkq - 0 7', 'b5a4', -273, 0.26, 'b3c4 g8f6 c4c5 f8e7 d1a4 f6d7 c5c6 b8c6 a4c6 e8g8 c6a6 d8b6', { further: { wins: { from: 6, to: 9 } } });
  expect(later.why.join(' ')).not.toMatch(/knight/);
});

it('says that the piece the reply attacks is lost, where it is', () => {
  const bishop = said('r1b1k1nr/pp3ppp/3b1q2/3BP3/8/2N5/PPP1QPPP/R1B1K2R b KQkq - 0 10', 'd6e5', -472, 0.33, 'f2f4 g8e7 f4e5 f6h4 g2g3 h4b4 a2a3 b4b6 d5b3', { further: { wins: { from: 2, to: 3 } } });
  expect(bishop.why).toEqual(['White plays f4, which attacks Black’s bishop on e5.', 'Black loses the bishop.']);
});

it('tells a move that only lets something better go from one that loses, and else says nothing', () => {
  const quiet = said('rnbqkbnr/pp1p3p/5pp1/2p2N2/8/2P5/PP2PPPP/RNBQKB1R w KQkq - 0 6', 'f5h4', 8, 0.25, 'd7d5 g2g3 c8e6 f1g2 b8c6 e1g1 g6g5 h4f3 d8d7 b2b4');
  expect(quiet).toMatchObject({ why: ['Nh4 loses nothing, but there is something better.'], now: 'White went from better to level.' });
  const wins = said('r3kb1r/1bqnppp1/p2p1n1p/1p1P4/1P6/P1N1BNP1/2PQ1P1P/R3KB1R b KQkq - 0 12', 'd7b6', -14, 0.45, 'e3b6 c7b6 a3a4 b5a4 f1e2 e7e6 c3a4 b6c7 d5e6 f7e6');
  expect(wins.cost).toBe('Nb6 loses nothing, but there is something better.');
  // Still better, only by less: that is what "something better" says already.
  expect(said('rnbqkbnr/pp1p3p/5pp1/2p2N2/8/2P5/PP2PPPP/RNBQKB1R w KQkq - 0 6', 'f5h4', 150, 0.12, 'd7d5 g2g3 c8e6 f1g2 b8c6 e1g1 g6g5 h4f3 d8d7 b2b4')).toMatchObject({ why: ['Nh4 loses nothing, but there is something better.'], now: '' });
  const worse = said('r2qkbnr/ppp2ppp/3p4/3Ppb2/8/P4N2/1PPP1PPP/RNBQK2R w KQkq - 1 7', 'c2c3', -190, 0.24, 'f5d3 c3c4 f8e7 d1a4 e8f8 a4b3 e5e4 f3d4 e7f6');
  expect(worse).toMatchObject({ why: [], now: 'White was worse already, and this makes it worse.' });
});

it('says that a pawn was there to win, or to win back, and not that it is a pawn’s worth of anything else', () => {
  const fen = 'rnbqkb1r/ppp2ppp/4pn2/3P4/2B5/3P1Q2/PPP2PPP/RNB1K1NR b KQkq - 0 5';
  const line = 'g1e2 c8g4 f3g3 b8d7 b1c3 f8e7 f2f3 g4f5 c1e3';
  expect(said(fen, 'e6e5', -104, 0.26, line, { pawn: true })).toMatchObject({ why: ['e5 misses a chance to win a pawn.'], now: 'Black went from level to worse.' });
  expect(said(fen, 'e6e5', -104, 0.26, line).why).toEqual([]);
  // The Player who found the reply hears what it costs.
  const taken = said('4rb1r/5n2/2k5/2pp2p1/p3P3/P3NPBP/1PP5/R3K2R w KQ - 0 31', 'e1c1', 80, 0.27, 'd5e4 d1f1 f7d6 f3f4 g5f4 g3f4 f8e7 f4d6 e7d6', { pawn: true });
  expect(taken).toMatchObject({ why: ['Black’s pawn takes the pawn on e4.'], cost: 'White loses a pawn.' });
});

it('takes two pieces for a rook for no pawn', () => {
  const fen = 'r4rk1/pp1nb1p1/2p1pn1p/6B1/2P5/2N5/PP2BPPP/R2R2K1 w - - 0 14';
  const best = { uci: 'd1d7', san: 'Rxd7', score: { cp: 378 }, pv: 'd1d7 f6d7 g5e7 f8f7 e7d6 a8d8 c4c5 f7f5 g2g4 f5f7 c3e4 d7f6 e4f6 g7f6'.split(' ') };
  expect(pawnIn({ ...playUci(fen, 'g5f6')!, ply: 1, side: 'white', grade: 'Blunder', winLoss: 0.3, playedScore: { cp: -1 }, candidates: [best] })).toBe(false);
});

it('calls it a pawn only where the score shows one too', () => {
  // 6. dxe5 takes a pawn that comes back: White is as good as level.
  const fen = 'r2qkb1r/ppp2ppp/2n2n2/3ppb2/3P4/N1P2N2/PP1BPPPP/R2QKB1R w KQkq - 0 6';
  const pv = 'd4e5 f6g4 a3b5 f8c5 b5d4 f5e4 d2f4 e4f3 e2f3 g4e5 d4c6 e5c6 d1e2 c5e7 e1c1 d8d7 h2h4 e8c8'.split(' ');
  const m = (cp: number): GradedMove => ({ ...playUci(fen, 'e2e3')!, ply: 1, side: 'white', grade: 'Mistake', winLoss: 0.13, playedScore: { cp: -112 }, candidates: [{ uci: 'd4e5', san: 'dxe5', score: { cp }, pv }] });
  expect(pawnIn(m(38))).toBe(false);
});

it('leaves out a count that is far worse than the score', () => {
  // The count stops in the middle of the exchanges on f7 and g7: Black is two pawns behind by the score, not eight.
  const { now } = said('r4rk1/pq3pp1/2pbpn2/1p4Np/3P4/2PB2P1/PPQ2P1P/R4RK1 b - - 2 16', 'g7g6', -186, 0.25, 'd3g6 f7g6 c2g6 b7g7 g6g7 g8g7 g5e6 g7f7 e6f8 a7a5 a2a4 d6f8 f1e1 f8d6 e1e2');
  expect(now).toBe('Black went from level to worse.');
});

it('says "loses nothing" only when nothing goes in the whole line', () => {
  // Level for eight plies, and then the rook on h7 has cost White the exchange.
  const fen = '2kr2r1/1pp1bp1p/p1q2n1R/3p4/6PQ/2P1P3/PP3PP1/RNB1K1N1 w Q - 3 17';
  const line = 'd5d4 g1f3 c6e4 b1d2 f6h7 d2e4 e7h4 f3h4 g8g4 h4f3 g4e4 c3d4 f7f5 c1d2 h7f6 g2g3 f6g4';
  expect(said(fen, 'h6h7', 44, 0.3, line).why).toEqual([]);
});

it('gives Live Coaching the reply where nothing shows a reason, and never a question', () => {
  // From Maia-3's games: 4... f5 5. d4 wins nothing at once, and 8. b3 only leaves a pawn.
  const left = (fen: string, uci: string, cp: number, winLoss: number, line: string, best: { uci: string; san: string; cp: number; line: string }) =>
    whatIsLeft({ ...playUci(fen, uci)!, ply: 1, side: turnOf(fen), grade: 'Mistake', winLoss, playedScore: { cp }, candidates: [{ uci: best.uci, san: best.san, score: { cp: best.cp }, pv: best.line.split(' ') }] }, line.split(' '), {});
  expect(left('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 5 4', 'f7f5', -177, 0.17, 'd2d4 e5d4 c3d5 f5e4', { uci: 'g8f6', san: 'Nf6', cp: -19, line: 'g8f6 d2d3 h7h6 c3d5' }))
    .toBe('White’s best reply is 5. d4. Black was worse already, and this makes it worse.');
  expect(left('r1bqkb1r/2p2ppp/2p2n2/pp2p3/4P3/2NP1N2/PPP2PPP/R1BQ1RK1 w kq - 0 8', 'b2b3', 43, 0.11, 'f6d7 a2a4 b5b4 c3e2 c8a6 f1e1 c6c5 c1b2', { uci: 'f3e5', san: 'Nxe5', cp: 162, line: 'f3e5 f6d7 c1f4 d7e5 f4e5 f7f6 e5g3 b5b4' }))
    .toBe('b3 misses a chance to win a pawn. White went from better to level.');
});
