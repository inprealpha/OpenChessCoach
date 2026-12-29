import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { theirReply } from '@chess-coach/shared/own-openings';
import { importPgn } from '../src/games.ts';
import { ownOpenings } from '../src/own-openings.ts';
import { instance } from './helpers.ts';

type App = Awaited<ReturnType<typeof instance>>;
let n = 0;
function games({ app: { context } }: App, count: number, moves: string, side: 'white' | 'black'): void {
  for (let i = 0; i < count; i++) {
    n++;
    const day = new Date(Date.UTC(2020, 0, n)).toISOString().slice(0, 10).replaceAll('-', '.');
    importPgn(context.db, context.clock, `[White "${side === 'white' ? 'me' : `them${n}`}"]\n[Black "${side === 'black' ? 'me' : `them${n}`}"]\n[Result "1-0"]\n[UTCDate "${day}"]\n\n${moves} 1-0`, side);
  }
}
const after = (...moves: string[]) => playLine(INITIAL_FEN, moves).at(-1)?.fenAfter ?? INITIAL_FEN;

it('finds the openings a Player gets with each colour, and answers in them as their opponents did', async () => {
  const app = await instance({ seed: 'empty' });
  games(app, 6, '1. e4 c5 2. Nf3 e6 3. d4', 'black');
  games(app, 2, '1. e4 c5 2. Nc3 Nc6 3. f4', 'black');
  games(app, 1, '1. e4 c5 2. b4 cxb4 3. a3', 'black');
  games(app, 5, '1. d4 d5 2. c4 e6', 'white');
  games(app, 4, '1. d4 f5 2. g3', 'white');

  const [white, black, ...more] = ownOpenings(app.app.db);
  expect(more).toEqual([]);
  // Four games of the Dutch are too few to call it an opening they get.
  expect(white).toMatchObject({ side: 'white', games: 5, moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6'] });
  expect(black).toMatchObject({ name: 'Sicilian Defense', side: 'black', games: 9, moves: ['e2e4', 'c7c5', 'g1f3', 'e7e6', 'd2d4'] });

  const reply = (random: number, ...moves: string[]) => theirReply(black!.replies, after(...moves), random);
  expect(reply(0)).toBe('e2e4');
  // 6 of 9 played Nf3, 2 Nc3 and 1 b4.
  expect([0, 0.66, 0.67, 0.88, 0.9].map((r) => reply(r, 'e2e4', 'c7c5'))).toEqual(['g1f3', 'g1f3', 'b1c3', 'b1c3', 'b2b4']);
  // One game alone is no answer they get, and a move the Player never made leaves the opponent to itself.
  expect(reply(0, 'e2e4', 'c7c5', 'b2b4', 'c5b4')).toBeUndefined();
  expect(reply(0, 'e2e4', 'e7e5')).toBeUndefined();
  expect(theirReply(undefined, INITIAL_FEN, 0)).toBeUndefined();
});
