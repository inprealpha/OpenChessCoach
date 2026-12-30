import { expect, it } from 'vitest';
import { acceptsDraw } from '../src/lib/draw-offer.ts';

const LEVEL = '6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 30';
/** Black is a bishop and a knight ahead, and the Player has checks that never end. */
const TWO_PIECES_UP = '6k1/1b2nppp/8/8/8/8/5PPP/6K1 w - - 0 30';

it('takes a draw in a level game from move 20, and before that only when it is losing', () => {
  expect(acceptsDraw({ cp: 0 }, LEVEL, 'white', 60)).toBe(true);
  expect(acceptsDraw({ cp: 0 }, LEVEL, 'white', 20)).toBe(false);
  expect(acceptsDraw({ cp: -400 }, LEVEL, 'white', 20)).toBe(true);
});

it('takes no draw while it is a piece ahead on the board, unless it is losing all the same', () => {
  expect(acceptsDraw({ cp: 0 }, TWO_PIECES_UP, 'white', 60)).toBe(false);
  expect(acceptsDraw({ mate: -3 }, TWO_PIECES_UP, 'white', 60)).toBe(true);
  // The pieces are the Player's: it is glad of one.
  expect(acceptsDraw({ cp: 0 }, TWO_PIECES_UP, 'black', 60)).toBe(true);
});
