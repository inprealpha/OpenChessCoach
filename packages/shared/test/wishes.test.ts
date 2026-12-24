// What the app offers to keep of a Player's message, and how a kept line joins the others (ADR 0031).
import { describe, expect, it } from 'vitest';
import { MAX_WISH_LENGTH, offeredWish, withWish } from '../src/coach/wishes.ts';

const SAID = 'why did i lose a pawn?  shorter answers please';

describe('a wish the Coach found in a message', () => {
  it('is offered in the Player’s own words, tidied', () => {
    expect(offeredWish(' shorter  answers please ', SAID, [])).toBe('shorter answers please');
  });

  it('is not offered when the words are the Coach’s and not the Player’s', () => {
    expect(offeredWish('The Player prefers concise explanations', SAID, [])).toBeUndefined();
  });

  it('is not offered again once kept, whatever its capitals and full stops', () => {
    expect(offeredWish('Shorter answers please.', 'Shorter answers please.', ['shorter answers please'])).toBeUndefined();
  });

  it('is not offered when there is none, nothing was typed, or it is too long to keep', () => {
    expect(offeredWish(undefined, SAID, [])).toBeUndefined();
    expect(offeredWish('…', SAID, [])).toBeUndefined();
    expect(offeredWish('shorter answers please', undefined, [])).toBeUndefined();
    const long = 'word '.repeat(40);
    expect(long.length).toBeGreaterThan(MAX_WISH_LENGTH);
    expect(offeredWish(long, long, [])).toBeUndefined();
  });
});

it('a line said again becomes the newest, which wins where two disagree', () => {
  expect(withWish(['short please', 'show me the plan'], 'Short  please')).toEqual(['show me the plan', 'Short please']);
});
