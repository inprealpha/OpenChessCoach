// Which of the course's openings the Player really gets, counted from their own games (played-openings.ts).
import { INITIAL_FEN, playSan, type Side } from '@chess-coach/shared/chess';
import { expect, it } from 'vitest';
import { openingName } from '../src/openings.ts';
import { client, instance } from './helpers.ts';

function uci(line: string): string {
  let fen = INITIAL_FEN;
  return line.split(' ').map((san) => {
    const m = playSan(fen, san)!;
    fen = m.fenAfter;
    return m.uci;
  }).join(' ');
}

const SICILIAN = 'e4 c5 Nf3 d6 d4 cxd4';
const ITALIAN = 'e4 e5 Nf3 Nc6 Bc4 Bc5';

async function openingsOf(games: [times: number, side: Side, line: string, control?: string][]) {
  const app = await instance({ seed: 'empty' });
  let n = 0;
  for (const [times, side, line, control = '600'] of games) {
    const moves = uci(line);
    for (let i = 0; i < times; i++) {
      app.app.db.prepare("INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at) VALUES ('imported', 'chesscom', ?, ?, ?, ?, 'a', 'b', ?, '1-0', ?, ?, '2026-01-01')")
        .run(`g${++n}`, `[TimeControl "${control}"]\n[Date "2026.01.01"]\n[UTCTime "${n}"]\n\n${line} 1-0`, INITIAL_FEN, moves, side, openingName(moves.split(' ')), new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString());
    }
  }
  return (await (await client(app)).request('lessons.progress', {})).openings;
}

it('counts the openings they play with each colour, the most played first, and the move they leave the Lesson with', async () => {
  expect(await openingsOf([[15, 'black', SICILIAN], [10, 'black', 'd4 Nf6'], [6, 'white', ITALIAN], [20, 'white', SICILIAN]])).toEqual([
    { lessonId: 'sicilian-defence', games: 15, of: 25, instead: { move: '2… d6', games: 15 } },
    { lessonId: 'italian-game', games: 6, of: 26 },
  ]);
});

it('counts whatever White plays after 1.d4 d5, and every answer to the Italian Game, for the Lessons that meet them as Black', async () => {
  expect(await openingsOf([[12, 'black', 'd4 d5 Bf4 Nc6'], [8, 'black', 'd4 d5 c4 dxc4'], [6, 'black', 'd4 d6 c4'], [10, 'black', 'e4 e5 Nf3 Nc6 Bc4 h6'], [30, 'white', 'g3 d5']])).toEqual([
    { lessonId: 'queens-gambit-declined', games: 20, of: 36, instead: { move: '2… dxc4', games: 8 } },
    { lessonId: 'two-knights-defence', games: 10, of: 36, instead: { move: '3… h6', games: 10 } },
  ]);
});

it('leaves out bullet games, and openings from fewer than one game in ten', async () => {
  expect(await openingsOf([[30, 'white', ITALIAN, '60'], [1, 'white', ITALIAN], [24, 'white', 'd4 Nf6'], [25, 'black', 'd4 Nf6']])).toEqual([]);
});

it('says nothing with too few games', async () => {
  expect(await openingsOf([[19, 'white', ITALIAN], [30, 'black', SICILIAN]])).toBeUndefined();
});
