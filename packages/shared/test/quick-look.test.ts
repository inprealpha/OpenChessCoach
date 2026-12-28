import { expect, it } from 'vitest';
import { INITIAL_FEN, playUci } from '../src/chess.ts';
import type { Analysis } from '../src/engine.ts';
import { noBlunder } from '../src/quick-look.ts';

const line = (cp: number, pv: string[]) => ({ depth: 14, score: { cp }, pv });
const before: Analysis = { fen: INITIAL_FEN, depth: 14, lines: [line(35, ['e2e4', 'e7e5', 'g1f3']), line(30, ['d2d4', 'd7d5'])] };
const after = (uci: string, depth: number, cp: number): Analysis => ({ fen: playUci(INITIAL_FEN, uci)!.fenAfter, depth, lines: [{ depth, score: { cp }, pv: ['d7d5'] }] });

it('lets the game go on once the search is deep enough and the move is an Inaccuracy or better there', () => {
  expect(noBlunder('a2a3', before, after('a2a3', 11, 0))).toBe(false);
  expect(noBlunder('a2a3', before, after('a2a3', 12, 0))).toBe(true);
});

it('takes the word of the search before the move when that lists it, still going on or not', () => {
  expect(noBlunder('d2d4', { ...before, depth: 12 })).toBe(true);
  expect(noBlunder('d2d4', { ...before, depth: 11 })).toBe(false);
  expect(noBlunder('a2a3', { ...before, depth: 12 })).toBe(false);
});

it('waits for the full search when the quick look finds a Mistake or worse', () => {
  expect(noBlunder('g2g4', before, after('g2g4', 12, 90))).toBe(false);
  expect(noBlunder('g2g4', before, after('g2g4', 12, 400))).toBe(false);
  // Nothing found yet says nothing.
  expect(noBlunder('g2g4', before, { ...after('g2g4', 12, 0), lines: [] })).toBe(false);
});

it('waits where the queen goes, however little that costs', () => {
  const fen = 'rnb1k1r1/1ppp1p1p/p4n1B/1Bb1p3/4P3/2NP2Q1/PPP2PPP/R3NRK1 w q - 0 11';
  const won: Analysis = { fen, depth: 14, lines: [line(1000, 'g3e5 e8d8 e5c5 d7d6 c5h5 f6h5'.split(' '))] };
  const taken = (pv: string): Analysis => ({ fen: playUci(fen, 'g3g8')!.fenAfter, depth: 12, lines: [line(-900, pv.split(' '))] });
  expect(noBlunder('g3g8', won, taken('f6g8 h6e3 a6b5 e3c5 d7d6 c5e3'))).toBe(false);
  expect(noBlunder('g3g8', won, taken('e8e7'))).toBe(true);
});
