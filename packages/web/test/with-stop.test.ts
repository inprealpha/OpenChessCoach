import { expect, test } from 'vitest';
import { withStops } from '../src/lib/with-stop.ts';

const read = (...pieces: [text: string, isButton?: boolean][]) => withStops(pieces.map(([text, button = false]) => ({ text, button })), (p) => p.button).map(({ text, stop }) => [text, stop]);

test('a button takes the comma or full stop after it, and the words after lose it', () => {
  expect(read(['You played '], ['4. Qxg7', true], [', and then '], ['Bxg7', true], ['.'])).toEqual([['You played ', ''], ['4. Qxg7', ','], [' and then ', ''], ['Bxg7', '.'], ['', '']]);
  expect(read(['(see '], ['4. Qxg7', true], ['). Then more'])).toEqual([['(see ', ''], ['4. Qxg7', ').'], [' Then more', '']]);
});

test('what is no stop stays where it is', () => {
  expect(read(['4. Qxg7', true], [' was next'], ['Bxg7', true], ['Nf6', true], ['’s knight'], ['h5'])).toEqual([['4. Qxg7', ''], [' was next', ''], ['Bxg7', ''], ['Nf6', ''], ['’s knight', ''], ['h5', '']]);
});
