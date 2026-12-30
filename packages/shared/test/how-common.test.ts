import { expect, it } from 'vitest';
import { COMMON, goWrongElsewhere, goWrongWhereHeld, sourced, wentWrongToo } from '../src/how-common.ts';

it('says a mistake is common only from about half the players on, in words that were checked', () => {
  expect(wentWrongToo(0)).toBeUndefined();
  expect(wentWrongToo(COMMON - 0.01)).toBeUndefined();
  expect(wentWrongToo(COMMON)).toBe('About half the players at your level go wrong here too.');
  expect(wentWrongToo(0.63)).toBe('About 6 in 10 players at your level go wrong here too.');
  expect(wentWrongToo(0.75)).toBe('About 7 in 10 players at your level go wrong here too.');
  expect(sourced(undefined)).toBe('');
  expect(sourced(wentWrongToo(0.75))).toBe('About 7 in 10 players at your level go wrong here too, as estimated from Lichess games.');
  // Measured at 84% and 98% there: no exact number is claimed.
  for (const estimate of [0.85, 0.95, 1]) expect(wentWrongToo(estimate)).toBe('At least 8 in 10 players at your level go wrong here too.');
});

it('says less where the Player held: such positions are easier than the estimate', () => {
  expect(goWrongWhereHeld(0.4)).toBe('About a third of the players at your level go wrong here');
  expect(goWrongWhereHeld(0.55)).toBe('About half the players at your level go wrong here');
  // However sure the estimate is, somebody held: about half of the others did not.
  expect(goWrongWhereHeld(0.95)).toBe('About half the players at your level go wrong here');
});

it('says more of somebody else’s position, where nobody is known to have held', () => {
  const said = (estimate: number) => goWrongElsewhere(estimate, 1200);
  expect(said(0.4)).toBe('Some players rated about 1200 go wrong here');
  expect(said(0.5)).toBe('Many players rated about 1200 go wrong here');
  expect(said(0.65)).toBe('More than half the players rated about 1200 go wrong here');
  expect(said(0.95)).toBe('More than half the players rated about 1200 go wrong here');
});
