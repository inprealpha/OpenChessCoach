import { expect, it } from 'vitest';
import { movesFromNowhere } from '../src/coach/moves-named.ts';

const GIVEN = 'Today, Lichess blitz, White, Italian Game, lost in 31 moves. 21. Bf4?? Nd5 was better. | Monday, White, Pirc Defense, won in 40 moves. 16. Bg5? Then h6 attacks the bishop. | 9… cxd4+ | 12. O-O';
const nowhere = (answer: string) => movesFromNowhere(answer, GIVEN).map((m) => m.text);

it('finds a move that no game has with that number', () => {
  expect(nowhere('You keep making the same mistake in the Italian Game by playing 21. Bg5, which loses a knight.')).toEqual(['21. Bg5']);
  expect(nowhere('Then 16… Bg5 and 9. cxd4.')).toEqual(['16… Bg5', '9. cxd4']);
});

it('takes the moves it was given for real, however they are written, and the better ones with the number of the move they are better than', () => {
  expect(nowhere('You played 21.Bf4?? and should have played 21. Nd5. Before that came 16. Bg5, 9...cxd4 and 12. 0-0, 3.5 points apart.')).toEqual([]);
});
