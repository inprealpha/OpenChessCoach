import { expect, it } from 'vitest';
import type { AnsweredMove } from '@chess-coach/shared/protocol';
import { misjudgedBefore } from '@chess-coach/shared/second-chance';
import { misjudgedAgain } from '../src/lib/misjudged.ts';

// A Sunday evening.
const now = new Date(2026, 11, 27, 20).getTime();
const DAY = 86_400_000;
const move = (uci: string, san: string, grade: string) => ({ move: { uci, san, grade }, replies: [] }) as unknown as AnsweredMove;
const three = [move('a2a3', 'a3', 'Mistake'), move('g1f3', 'Nf3', 'Good'), move('b2b4', 'b4', 'Blunder')];
/** What they said were mistakes, so many days ago. */
const on = (days: number, ...losing: string[]) => {
  const right = losing.length === 2 && losing.includes('a2a3') && losing.includes('b2b4');
  return { at: now - days * DAY, first: true, sound: right, shown: !right, uci: losing.join(' ') };
};
const said = (marked: string[], ...tries: { at: number; first: boolean; sound: boolean; shown: boolean; uci: string | null }[]) =>
  misjudgedAgain({ three, misjudged: misjudgedBefore(three, tries, now) }, marked, now);

it('names the move they were wrong about again, the last day it was, and asks about it', () => {
  expect(said(['b2b4'], on(6), on(3, 'b2b4'))).toEqual({ uci: 'a2a3', says: 'You took a3 for fine on Thursday too.', asks: 'What makes it look safe?' });
  expect(said(['a2a3', 'g1f3', 'b2b4'], on(1, 'a2a3', 'g1f3', 'b2b4'))).toEqual({ uci: 'g1f3', says: 'You marked Nf3 yesterday too.', asks: 'What worried you about it?' });
});

it('says that they have it right now, only where all three are', () => {
  expect(said(['a2a3', 'b2b4'], on(3, 'b2b4'))).toEqual({ uci: 'a2a3', says: 'On Thursday you took a3 for fine.' });
  expect(said(['a2a3'], on(3, 'b2b4'))).toBeUndefined();
});

it('says nothing of a day on which they had it right, of today, or of a move they played there', () => {
  expect(said(['b2b4'], on(3, 'a2a3', 'b2b4'))).toBeUndefined();
  expect(said(['b2b4'], on(0, 'b2b4'))).toBeUndefined();
  expect(said(['b2b4'], { at: now - 3 * DAY, first: true, sound: false, shown: false, uci: 'b2b4' }, { at: now - 3 * DAY, first: false, sound: false, shown: true, uci: null })).toBeUndefined();
});
