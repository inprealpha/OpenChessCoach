// The Ask box names the move a Why Question asks about, as a scoresheet writes it.
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { askAbout, askThought, namesMove } from '../src/lib/ask.ts';

describe('askAbout', () => {
  const [e4, e5] = playLine(INITIAL_FEN, ['e2e4', 'e7e5']);
  it('numbers a move by its side', () => {
    expect(askAbout(e4)).toBe('Ask why about 1. e4');
    expect(askAbout(e5)).toBe('Ask why about 1… e5');
  });
  it('asks about the position when there is no move', () => {
    expect(askAbout(undefined)).toBe('Ask about this position');
  });
  it('is shorter on a phone', () => {
    expect(askAbout(undefined, true)).toBe('Your question');
    expect(askAbout(e5, true)).toBe('Why 1… e5?');
  });
});

describe('askThought', () => {
  const [, e5] = playLine(INITIAL_FEN, ['e2e4', 'e7e5']);
  it('starts the sentence that says why the Player chose the move', () => {
    expect(askThought(e5!)).toBe('I played 1… e5 because…');
  });
  it('leaves the move to the heading above it on a phone', () => {
    expect(askThought(e5!, true)).toBe('I played it because…');
  });
});

describe('namesMove', () => {
  it.each([
    ['After a2 where is the mate?', 'a2', true],
    ['why not Qc1', 'Qc1+', true],
    ["Why can't White take my knight after Be6?", 'Be6', true],
    ['I wanted to attack the queen', 'Qe7', false],
    ['the rook on b1', 'Rb1', false],
    ['is Rab8 any good?', 'Rb8', false],
  ])('%s: %s is %s', (words, san, named) => {
    expect(namesMove(words, san)).toBe(named);
  });
});
