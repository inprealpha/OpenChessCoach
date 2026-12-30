// The Lessons on mating a lone king that the Player's own games ask for (mates-to-learn.ts).
import { expect, it } from 'vitest';
import { client, instance } from './helpers.ts';

const START = '7k/8/7K/8/8/8/8/1Q6 w - - 0 1';
const STALEMATE = ['b1b7 h8g8 b7a7 g8h8 a7f7', '1/2-1/2'] as const;
const MATE = ['b1b7 h8g8 b7g7', '1-0'] as const;

async function matesOf(...games: (readonly [moves: string, result: string])[]) {
  const app = await instance({ seed: 'empty' });
  games.forEach(([moves, result], i) => {
    const day = `2026-01-0${i + 1}`;
    app.app.db.prepare("INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at) VALUES ('imported', 'chesscom', ?, '', ?, ?, 'a', 'b', 'white', ?, '', ?, ?)").run(`g${i}`, START, moves, result, day, day);
  });
  return (await (await client(app)).request('lessons.progress', {})).mates;
}

it('asks for the Lesson after a stalemate, also when a later game went well', async () => {
  const wanted = [{ lessonId: 'queen-mate', trouble: 'You had a queen against a lone king, and it ended in stalemate, a draw.' }];
  expect(await matesOf(STALEMATE)).toEqual(wanted);
  expect(await matesOf(MATE, STALEMATE)).toEqual(wanted);
  expect(await matesOf(STALEMATE, MATE)).toEqual(wanted);
  expect(await matesOf(MATE)).toEqual([]);
  expect(await matesOf()).toEqual([]);
});
