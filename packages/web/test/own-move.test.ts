import { expect, it } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import type { SecondChanceAnswer } from '@chess-coach/shared/protocol';
import { isPlain } from '@chess-coach/shared/own-move';

const AFTER_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

function plain(fen: string, uci: string, sound: boolean, line: string, rest: Partial<SecondChanceAnswer> = {}, playedScore: Score = { cp: 0 }, words = 'White loses a bishop or a knight. It misses a forced mate.'): boolean {
  const move: GradedMove = { ...playUci(fen, uci)!, ply: 1, side: turnOf(fen), grade: sound ? 'Good' : 'Blunder', winLoss: 0, playedScore, candidates: [] };
  return isPlain({ move, sound, replies: line.split(' '), chance: null, further: {}, ...rest }, words);
}

it('needs no Coach where a piece is simply taken, and one where it is taken back or only a pawn goes', () => {
  expect(plain(AFTER_D5, 'f1a6', false, 'b8a6 e4d5')).toBe(true);
  // The queen takes back on g4, so what was lost takes a sentence.
  expect(plain('rn1qkbnr/ppp1pppp/8/3p4/4P1b1/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'h2h3', false, 'g4f3 d1f3')).toBe(false);
  expect(plain(AFTER_D5, 'b1c3', false, 'd5e4 c3e4')).toBe(false);
  expect(plain('rn1qkbnr/ppp1pppp/8/3p4/4P1b1/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3', 'd1g4', true, 'g8f6 g4h3')).toBe(true);
  expect(plain(AFTER_D5, 'e4d5', true, 'd8d5 b1c3')).toBe(false);
  // 14. Bxc5 Qxc5 is a trade of bishops, and what is wrong with it comes later.
  expect(plain('2r2rk1/p4ppp/b1p2n2/q1bpN3/3B4/2P5/PP2NPPP/R2QK2R w KQ - 0 14', 'd4c5', false, 'a5c5 e1g1 f8e8', {}, { cp: -199 })).toBe(false);
});

it('needs no Coach for a mate: given, forced, missed or stopped', () => {
  expect(plain(AFTER_D5, 'b1c3', true, 'd5e4', {}, { mate: 3 })).toBe(true);
  // Too far off for the app to say so.
  expect(plain(AFTER_D5, 'b1c3', false, 'd5e4', {}, { mate: -4 })).toBe(false);
  expect(plain(AFTER_D5, 'b1c3', false, 'd5e4', { chance: 'mate' })).toBe(true);
  expect(plain(AFTER_D5, 'b1c3', false, 'd5e4', { chance: 'material' })).toBe(false);
  expect(plain(AFTER_D5, 'b1c3', true, 'd5e4', { further: { stops: { pv: ['d8d1'], score: { mate: 1 } } } })).toBe(true);
});

it('needs no Coach for a draw by repetition: on its own the position still looks won', () => {
  const move: GradedMove = { ...playUci(AFTER_D5, 'b1c3')!, ply: 1, side: 'white', grade: 'Blunder', winLoss: 0.9, playedScore: { cp: 0 }, candidates: [], repeats: 'b1c3' };
  expect(isPlain({ move, sound: false, replies: ['d5e4'], chance: null, further: {} })).toBe(true);
});

it('asks the Coach where the app speaks of something else than the piece or the mate', () => {
  const rook = ['5rk1/p1N2ppp/1p6/5b2/2P5/P7/1q1rQPPP/R3R1K1 w - - 3 19', 'e2e8', false, 'b2a1 e8f8 g8f8 e1a1 d2c2', {}, { cp: -189 }] as const;
  expect(plain(...rook, 'White loses a rook.')).toBe(true);
  expect(plain(...rook, 'After 19… Qxa1 20. Qxf8+, Black plays Kxf8, threatening checkmate with Qxe1.')).toBe(false);
  expect(plain(AFTER_D5, 'b1c3', false, 'd5e4', { chance: 'mate' }, { cp: 0 }, 'Black plays dxe4, threatening mate in 2.')).toBe(false);
});
