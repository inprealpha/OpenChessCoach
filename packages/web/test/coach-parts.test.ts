// The way through a Review's key moments, and which parts the Coach is asked for along it.
import { expect, it } from 'vitest';
import type { KeyMoment, Review } from '@chess-coach/shared/protocol';
import { openingMoment, nextMoment, OVERVIEW, partsAhead, partsToAsk, wayThrough } from '../src/lib/coach-parts.ts';

const moments = (written: number[] = []) => [21, 23, 35].map((ply) => ({ ply, explanation: written.includes(ply) ? 'Because.' : '' }) as KeyMoment);

const none = new Set<number>();

it('opens on the key moment the desktop chose, else on the one that lost the most, the first when some are level', () => {
  const moves = Array.from({ length: 40 }, (_, i) => ({ winLoss: { 21: 0.3, 23: 0.6, 35: 0.6 }[i + 1] ?? 0 })) as Review['moves'];
  expect(openingMoment({ moments: moments(), moves })?.ply).toBe(23);
  expect(openingMoment({ moments: [], moves })).toBeUndefined();
  expect(openingMoment({ moments: moments().map((m) => (m.ply === 35 ? { ...m, first: true } : m)), moves })?.ply).toBe(35);
});

it('leads through the two costliest, the costliest first, and through all others in game order', () => {
  const lost: Record<number, number> = { 3: 0.1, 9: 0.2, 21: 0.4, 35: 0.3, 41: 0.6 };
  const moves = Array.from({ length: 50 }, (_, i) => ({ winLoss: lost[i + 1] ?? 0 })) as Review['moves'];
  const way = (all: boolean, ...plies: number[]) => wayThrough({ moments: plies.map((ply) => ({ ply }) as KeyMoment), moves }, all).map((m) => m.ply);
  expect(way(false, 3, 9, 21, 35, 41)).toEqual([41, 21]);
  expect(way(true, 3, 9, 21, 35, 41)).toEqual([41, 21, 3, 9, 35]);
  expect(way(false, 3, 9, 21, 35)).toEqual([21, 35]);
  // A line that offers one more is as long as the one it hides.
  expect(way(false, 3, 9, 21)).toEqual([21, 3, 9]);
  expect(way(false, 9)).toEqual([9]);
  expect(way(false)).toEqual([]);
  // The desktop chose another to open on.
  expect(wayThrough({ moments: [{ ply: 3, first: true }, { ply: 9 }, { ply: 21 }, { ply: 41 }] as KeyMoment[], moves }, false).map((m) => m.ply)).toEqual([3, 41]);
});

it('counts on from the one just tried, where it is one the Review leads with', () => {
  const moves = Array.from({ length: 50 }, (_, i) => ({ winLoss: { 3: 0.1, 9: 0.2, 21: 0.4, 35: 0.3 }[i + 1] ?? 0 })) as Review['moves'];
  const way = (all: boolean, tried: number, ...plies: number[]) => wayThrough({ moments: plies.map((ply) => ({ ply }) as KeyMoment), moves }, all, new Set([tried])).map((m) => m.ply);
  expect(way(false, 35, 3, 9, 21, 35)).toEqual([35, 21]);
  expect(way(false, 3, 3, 9, 21, 35)).toEqual([21, 35]);
  expect(way(true, 3, 3, 9, 21, 35)).toEqual([21, 35, 3, 9]);
  expect(way(false, 9, 3, 9, 21)).toEqual([9, 21, 3]);
});

it('never reads ahead to a key moment the Review doesn’t lead through, and still asks for it when it is open', () => {
  const review = { moments: moments(), overviewPending: true };
  const way = review.moments.slice(0, 2);
  expect(partsToAsk(review, way, 23, false, new Set([21, 23]))).toEqual({ open: 23, ahead: OVERVIEW });
  expect(partsToAsk(review, way, 35, false, new Set([21, 23, 35]))).toEqual({ open: 35, ahead: OVERVIEW });
});

it('goes to the first key moment on the way that is not opened', () => {
  const next = (cursor: number, ...opened: number[]) => nextMoment(moments(), cursor, new Set(opened))?.ply;
  expect(next(0)).toBe(21);
  expect(next(23, 23)).toBe(21);
  expect(next(35, 23, 35)).toBe(21);
  expect(next(21, 21, 23, 35)).toBeUndefined();
});

const ask = (review: Parameters<typeof partsToAsk>[0], ...rest: [number, boolean, ReadonlySet<number>]) => partsToAsk(review, review.moments, ...rest);

it('reads ahead to where Next goes, back past the costliest when that opened first', () => {
  const review = { moments: moments([23, 35]), overviewPending: true };
  expect(ask(review, 35, false, new Set([23, 35]))).toEqual({ ahead: 21 });
});

it('asks for the open key moment and reads the next one ahead, the overview after the last', () => {
  const review = { moments: moments(), overviewPending: true };
  expect(ask(review, 21, false, none)).toEqual({ open: 21, ahead: 23 });
  expect(ask(review, 35, false, new Set([21, 23, 35]))).toEqual({ open: 35, ahead: OVERVIEW });
  // Opened as it was, with only the next one missing.
  expect(ask({ ...review, moments: moments([21]) }, 21, false, none)).toEqual({ ahead: 23 });
  expect(ask({ ...review, moments: moments([21, 23]) }, 21, false, none)).toEqual({ ahead: 35 });
});

it('asks for the overview when the summary is open, over a move or at the start', () => {
  const review = { moments: moments(), overviewPending: true };
  expect(ask(review, 23, true, none)).toEqual({ open: OVERVIEW, ahead: 21 });
  expect(ask(review, 0, false, none)).toEqual({ open: OVERVIEW, ahead: 21 });
  expect(ask({ ...review, moments: [] }, 0, false, none)).toEqual({ open: OVERVIEW });
});

it('asks for nothing about any other move but what comes next, and for nothing twice', () => {
  expect(ask({ moments: moments(), overviewPending: true }, 22, false, none)).toEqual({ ahead: 21 });
  expect(ask({ moments: moments([21, 23, 35]), overviewPending: true }, 48, false, none)).toEqual({ ahead: OVERVIEW });
  expect(ask({ moments: moments([21, 23, 35]) }, 21, false, none)).toEqual({});
  // The overview is off in Settings.
  expect(ask({ moments: moments() }, 0, false, none)).toEqual({ ahead: 21 });
  expect(ask({ moments: moments() }, 35, false, new Set([21, 23, 35]))).toEqual({ open: 35 });
});

it('writes ahead what is read first: the summary, then where the Review leads', () => {
  const moves = Array.from({ length: 40 }, (_, i) => ({ winLoss: { 21: 0.3, 23: 0.4, 35: 0.6 }[i + 1] ?? 0 })) as Review['moves'];
  expect(partsAhead({ moments: moments(), moves, overviewPending: true })).toEqual([{}, { ply: 35 }, { ply: 21 }, { ply: 23 }]);
  expect(partsAhead({ moments: moments(), moves })).toEqual([{ ply: 35 }, { ply: 21 }, { ply: 23 }]);
});
