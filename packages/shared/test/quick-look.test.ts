import { expect, it } from 'vitest';
import { INITIAL_FEN, playUci } from '../src/chess.ts';
import type { Analysis } from '../src/engine.ts';
import { analysisAfter, noMistake } from '../src/quick-look.ts';

const line = (cp: number, pv: string[]) => ({ depth: 14, score: { cp }, pv });
const before: Analysis = { fen: INITIAL_FEN, depth: 14, lines: [line(35, ['e2e4', 'e7e5', 'g1f3']), line(30, ['d2d4', 'd7d5'])] };
const after = (uci: string, depth: number, cp: number): Analysis => ({ fen: playUci(INITIAL_FEN, uci)!.fenAfter, depth, lines: [{ depth, score: { cp }, pv: ['d7d5'] }] });

it('knows the position after a move the search before it listed, from the other side', () => {
  expect(analysisAfter(before, 'd2d4')).toEqual({
    fen: playUci(INITIAL_FEN, 'd2d4')!.fenAfter,
    depth: 14,
    lines: [{ depth: 14, score: { cp: -30 }, pv: ['d7d5'] }],
  });
  expect(analysisAfter(before, 'g2g4')).toBeUndefined();
});

it('lets the game go on once the search is deep enough and the move is Good there', () => {
  expect(noMistake('a2a3', before, after('a2a3', 11, 0))).toBe(false);
  expect(noMistake('a2a3', before, after('a2a3', 12, 0))).toBe(true);
});

it('takes the word of the search before the move when that lists it, still going on or not', () => {
  expect(noMistake('d2d4', { ...before, depth: 12 })).toBe(true);
  expect(noMistake('d2d4', { ...before, depth: 11 })).toBe(false);
  expect(noMistake('a2a3', { ...before, depth: 12 })).toBe(false);
});

it('waits for the full search when the quick look finds an Inaccuracy or worse', () => {
  expect(noMistake('g2g4', before, after('g2g4', 12, 90))).toBe(false);
  expect(noMistake('g2g4', before, after('g2g4', 12, 400))).toBe(false);
  // Nothing found yet says nothing.
  expect(noMistake('g2g4', before, { ...after('g2g4', 12, 0), lines: [] })).toBe(false);
});
