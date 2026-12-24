// What the app offers to keep of a Player's message, and how a kept line joins the others (ADR 0031).
import { describe, expect, it } from 'vitest';
import { REVIEW_REFLECTIONS } from '../src/coach/types.ts';
import { MAX_WISH_LENGTH, offeredWish, oftenWished, typedByPlayer, whyNotQuestion, withWish } from '../src/coach/wishes.ts';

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

describe('what the Player keeps asking for', () => {
  const plan = (...questions: number[]) => ({ wish: ' Say what the  plan is ', questions });

  it('is offered when three of the last questions ask for it, the one being answered too', () => {
    expect(oftenWished(plan(2, 5, 7), 7, [])).toBe('Say what the plan is');
    expect(oftenWished(plan(2, 5, 7), 8, [])).toBeUndefined();
    expect(oftenWished(plan(5, 7), 7, [])).toBeUndefined();
    // The same question twice, or one that isn't there, counts for nothing.
    expect(oftenWished(plan(5, 5, 7), 7, [])).toBeUndefined();
    expect(oftenWished(plan(0, 7, 12), 7, [])).toBeUndefined();
  });

  it('is not offered when it is kept already, or nothing was found', () => {
    expect(oftenWished(plan(1, 2, 3), 3, ['say what the plan is'])).toBeUndefined();
    expect(oftenWished(undefined, 3, [])).toBeUndefined();
    expect(oftenWished({ wish: ' ', questions: [1, 2, 3] }, 3, [])).toBeUndefined();
  });

  it('comes from what they typed, not from the app’s buttons', () => {
    expect(typedByPlayer(REVIEW_REFLECTIONS[1]!)).toBe(false);
    expect(typedByPlayer(whyNotQuestion('Nf3', 'e4'))).toBe(false);
    expect(typedByPlayer('Why not Nf3?')).toBe(true);
  });
});
