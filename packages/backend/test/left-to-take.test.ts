import { expect, it } from 'vitest';
import { leftToTake } from '@chess-coach/shared/second-chance-why';

// Moves from real games (Lichess, November 2026) with the Engine's reply at depth 14.
const reply = (pv: string, score: { cp: number } | { mate: number }) => ({ pv: pv.split(' '), score });

it('names a piece that can simply be taken, and a queen', () => {
  // 27. Ne7+ puts the knight where the rook takes it; 7… Nc6 leaves the bishop on c5 to the queen.
  expect(leftToTake('6k1/5p1p/2N5/1p3p2/4r2P/3r4/P4PP1/R5KR w - - 2 27', 'c6e7', reply('e4e7 h4h5 g8g7 h1h4', { cp: -1 }))).toBe(true);
  expect(leftToTake('rnbq1rk1/pppp1ppp/8/2bQp3/4P3/2P5/PP3PPP/RNB1KBNR b KQ - 2 7', 'b8c6', reply('d5c5 d7d6 c5d5 c8e6 d5d1 f7f5', { cp: 455 }))).toBe(true);
});

it('names a capture that mates', () => {
  // 17… Qb5 18. Qxe6+ takes only a pawn, and mates.
  expect(leftToTake('rn4k1/pp4pp/2qRp3/2p1P3/6Q1/8/PBPKNrPP/7R b - - 6 17', 'c6b5', reply('g4e6 g8h8 d6d8 b5e8 d8e8 f2f8 e8f8', { mate: 4 }))).toBe(true);
});

it('leaves out an even trade, a quiet reply and a line that is not known', () => {
  const start = 'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3';
  expect(leftToTake(start, 'e5d4', reply('f3d4 g8f6 d4c6 b7c6', { cp: 30 }))).toBe(false);
  // 27. Nf6 lets Bg2 mate: nothing is taken.
  expect(leftToTake('5r1k/6Rp/pp6/2b1p3/3pP1Nq/N2P3b/PPP2r2/R5QK w - - 3 27', 'g4f6', reply('h3g2', { mate: 1 }))).toBe(false);
  expect(leftToTake(start, 'e5d4', { pv: [], score: { cp: 0 } })).toBe(false);
});
