import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine, positionKey } from '@chess-coach/shared/chess';
import type { Somebody } from '@chess-coach/shared/own-openings';
import { howTheyOpen } from '../src/lib/how-they-open.ts';

/** A move stays whole at the end of a line, which a no-break space sees to. */
const said: typeof howTheyOpen = (...args) => howTheyOpen(...args).replaceAll('\u00a0', ' ');
const at = (...moves: string[]) => positionKey(playLine(INITIAL_FEN, moves).at(-1)?.fenAfter ?? INITIAL_FEN);

it('says how somebody opens against the Player’s colour, once enough games show it', () => {
  const plays: Somebody['plays'] = {
    white: { [at()]: { d2d4: 3, e2e4: 9 } },
    black: { [at('e2e4')]: { e7e5: 4, c7c5: 6 }, [at('d2d4')]: { d7d5: 3 } },
  };
  expect(said({ plays }, 'black')).toBe('With White they open 1. e4 in 9 of 12 games.');
  // Three games against 1. d4 are too few.
  expect(said({ plays }, 'white')).toBe('With Black they answer 1. e4 with 1… c5 in 6 of 10 games.');
  expect(howTheyOpen({ plays: { ...plays, white: {} } }, 'black')).toBe('');
});
