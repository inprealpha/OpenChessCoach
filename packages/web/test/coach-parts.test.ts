// The way through a Review's key moments, and which parts the Coach is asked for along it.
import { expect, it } from 'vitest';
import type { KeyMoment, Review } from '@chess-coach/shared/protocol';
import { openingMoment, nextMoment, OVERVIEW, partsToAsk, worstMoment } from '../src/lib/coach-parts.ts';

const moments = (written: number[] = []) => [21, 23, 35].map((ply) => ({ ply, explanation: written.includes(ply) ? 'Because.' : '' }) as KeyMoment);

const none = new Set<number>();

it('opens on the key moment the desktop chose, else on the one that lost the most, the first when some are level', () => {
  const moves = Array.from({ length: 40 }, (_, i) => ({ winLoss: { 21: 0.3, 23: 0.6, 35: 0.6 }[i + 1] ?? 0 })) as Review['moves'];
  expect(openingMoment({ moments: moments(), moves })?.ply).toBe(23);
  expect(openingMoment({ moments: [], moves })).toBeUndefined();
  expect(openingMoment({ moments: moments().map((m) => (m.ply === 35 ? { ...m, first: true } : m)), moves })?.ply).toBe(35);
  // It opens there, but another one lost more on the screen, so it isn't called the worst.
  expect(worstMoment({ moments: moments().map((m) => (m.ply === 21 ? { ...m, first: true } : m)), moves })).toBeUndefined();
  expect(worstMoment({ moments: moments(), moves })?.ply).toBe(23);
});

it('goes on through the game to the key moments not opened, then back to those before', () => {
  const next = (cursor: number, ...opened: number[]) => nextMoment(moments(), cursor, new Set(opened))?.ply;
  expect(next(0)).toBe(21);
  expect(next(23, 23)).toBe(35);
  expect(next(35, 23, 35)).toBe(21);
  expect(next(21, 21, 23, 35)).toBeUndefined();
});

it('reads ahead to where Next goes, back past the costliest when that opened first', () => {
  const review = { moments: moments([23, 35]), overviewPending: true };
  expect(partsToAsk(review, 35, false, new Set([23, 35]))).toEqual({ ahead: 21 });
});

it('asks for the open key moment and reads the next one ahead, the overview after the last', () => {
  const review = { moments: moments(), overviewPending: true };
  expect(partsToAsk(review, 21, false, none)).toEqual({ open: 21, ahead: 23 });
  expect(partsToAsk(review, 35, false, new Set([21, 23, 35]))).toEqual({ open: 35, ahead: OVERVIEW });
  // Opened as it was, with only the next one missing.
  expect(partsToAsk({ ...review, moments: moments([21]) }, 21, false, none)).toEqual({ ahead: 23 });
  expect(partsToAsk({ ...review, moments: moments([21, 23]) }, 21, false, none)).toEqual({ ahead: 35 });
});

it('asks for the overview when the summary is open, over a move or at the start', () => {
  const review = { moments: moments(), overviewPending: true };
  expect(partsToAsk(review, 23, true, none)).toEqual({ open: OVERVIEW, ahead: 35 });
  expect(partsToAsk(review, 0, false, none)).toEqual({ open: OVERVIEW, ahead: 21 });
  expect(partsToAsk({ ...review, moments: [] }, 0, false, none)).toEqual({ open: OVERVIEW });
});

it('asks for nothing about any other move but what comes next, and for nothing twice', () => {
  expect(partsToAsk({ moments: moments(), overviewPending: true }, 22, false, none)).toEqual({ ahead: 23 });
  expect(partsToAsk({ moments: moments([21, 23, 35]), overviewPending: true }, 48, false, none)).toEqual({ ahead: OVERVIEW });
  expect(partsToAsk({ moments: moments([21, 23, 35]) }, 21, false, none)).toEqual({});
  // The overview is off in Settings.
  expect(partsToAsk({ moments: moments() }, 0, false, none)).toEqual({ ahead: 21 });
  expect(partsToAsk({ moments: moments() }, 35, false, new Set([21, 23, 35]))).toEqual({ open: 35 });
});
