// Whether something tells the move that is kept back. How the Coach's own words fare: given-away.test.ts.
import { describe, expect, it } from 'vitest';
import { namedIn, tells, withoutLines } from '../src/kept-back.ts';

describe('a move of the Player’s in a line', () => {
  it.each([
    ['Nxd2+', 'Nbd2', 'the same piece to the same square, whatever else changed by then'],
    ['O-O', 'O-O', 'castling'],
    ['e8=Q+', 'e8=Q', 'a promotion'],
    ['Nxd5', 'exd5', 'another capture where the kept move captures'],
  ])('%s tells %s: %s', (san, kept) => expect(tells(san, kept)).toBe(true));

  it.each([
    ['Kd8', 'Qd8', 'another piece'],
    ['Nxd5', 'd5', 'a capture where the kept move only goes'],
    ['O-O-O', 'O-O', 'the other side'],
    ['Nd4', 'Nd5', 'another square'],
  ])('%s doesn’t tell %s: %s', (san, kept) => expect(tells(san, kept)).toBe(false));
});

describe('words', () => {
  it.each([
    ['Black’s knight takes on d5 (1… Nxd5 2. Bxd5+ Kh8).', 'Bxd5'],
    ['11… O-O was there too.', 'O-O'],
    ['Better was 0-0.', 'O-O'],
    ['Castling keeps your king safe.', 'O-O'],
    ['Лучше было Кf3.', 'Nf3'],
    ['Lepiej Hd5.', 'Qd5'],
    ['e8Q wins.', 'e8=Q+'],
    ['Sd2 war besser.', 'Nd2'],
    ['Try ♘d2, and nothing hangs.', 'Nd2'],
    ['Try ♙e4.', 'e4'],
    ['Look at b1-d2.', 'Nbd2'],
    ['Look at e8-c8.', 'O-O-O'],
    ['Nd2 was better.', 'Nbd2'],
    ['White has e4.', 'e4'],
    ['Your pawn could go to e4.', 'e4'],
  ])('“%s” names %s', (words, kept) => expect(namedIn(words, ['Ra1', kept])).toBe(kept));

  it.each([
    ['The knight on f3 is lost, and nothing can come from f3 or go from g1 to f3.', 'f3'],
    ['Black plays Nf3+ next.', 'f3'],
    ['Black takes with exf3.', 'f3'],
    ['Black has Bd2.', 'Nd2'],
  ])('“%s” doesn’t name %s', (words, kept) => expect(namedIn(words, [kept])).toBeUndefined());
});

it('takes the moves in brackets out of the app’s words, and leaves the rest', () => {
  expect(withoutLines('White’s bishop takes the knight (2. Bxd5 exd5). It is lost (3. O-O).')).toBe('White’s bishop takes the knight. It is lost.');
});
