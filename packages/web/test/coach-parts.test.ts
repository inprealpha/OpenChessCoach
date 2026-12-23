// Which parts of a Review the Coach is asked for (ADR 0021).
import { expect, it } from 'vitest';
import type { KeyMoment } from '@chess-coach/shared/protocol';
import { OVERVIEW, partsToAsk } from '../src/lib/coach-parts.ts';

const moments = (written: number[] = []) => [21, 23, 35].map((ply) => ({ ply, explanation: written.includes(ply) ? 'Because.' : '' }) as KeyMoment);

it('asks for the open key moment and reads the next one ahead, the overview after the last', () => {
  const review = { moments: moments(), overviewPending: true };
  expect(partsToAsk(review, 21, false)).toEqual({ open: 21, ahead: 23 });
  expect(partsToAsk(review, 35, false)).toEqual({ open: 35, ahead: OVERVIEW });
  // Opened as it was, with only the next one missing.
  expect(partsToAsk({ ...review, moments: moments([21]) }, 21, false)).toEqual({ ahead: 23 });
  expect(partsToAsk({ ...review, moments: moments([21, 23]) }, 21, false)).toEqual({ ahead: 35 });
});

it('asks for the overview when the summary is open, over a move or at the start', () => {
  const review = { moments: moments(), overviewPending: true };
  expect(partsToAsk(review, 23, true)).toEqual({ open: OVERVIEW, ahead: 35 });
  expect(partsToAsk(review, 0, false)).toEqual({ open: OVERVIEW, ahead: 21 });
  expect(partsToAsk({ ...review, moments: [] }, 0, false)).toEqual({ open: OVERVIEW });
});

it('asks for nothing about any other move but what comes next, and for nothing twice', () => {
  expect(partsToAsk({ moments: moments(), overviewPending: true }, 22, false)).toEqual({ ahead: 23 });
  expect(partsToAsk({ moments: moments([21, 23, 35]), overviewPending: true }, 48, false)).toEqual({ ahead: OVERVIEW });
  expect(partsToAsk({ moments: moments([21, 23, 35]) }, 21, false)).toEqual({});
  // The overview is off in Settings.
  expect(partsToAsk({ moments: moments() }, 0, false)).toEqual({ ahead: 21 });
  expect(partsToAsk({ moments: moments() }, 35, false)).toEqual({ open: 35 });
});
