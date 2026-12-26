// The known state every verify-mode run starts from. `empty` is a fresh install, so the
// first-run screen shows; `default` is a Player who finished first run, paired a phone and
// imported one game; `many-games` is `default` with 60 newer games, more than one page of the game
// list.
import { SAMPLE_GAME_PGN } from '@chess-coach/shared/sample-game';
import { type FakeClock } from '../clock.ts';
import { one, type Db } from '../db.ts';
import { importPgn } from '../games.ts';
import { Pairing } from '../pairing.ts';
import { updateProfile } from '../profile.ts';

export { SEEDS, type Seed } from './runs.ts';
import type { Seed } from './runs.ts';

/** A real game from the Lichess database (CC0), the Player as White: the app's sample game. */
export const SEED_GAME_PGN = SAMPLE_GAME_PGN;

/** How many games `many-games` adds to `default`: more than one page of the game list. */
export const MANY_GAMES_EXTRA = 60;

/**
 * Short finished games for `many-games`, one a day from 2014-01-01, all newer than the seed game.
 * Each opens with its own pair of first moves, so no two are the same game.
 */
export function manyGamesPgns(count = MANY_GAMES_EXTRA): string[] {
  const firstMoves = ['e4', 'd4', 'c4', 'Nf3', 'g3', 'b3', 'f4', 'Nc3'];
  const replies = ['e5', 'd5', 'c5', 'Nf6', 'e6', 'c6', 'g6', 'd6'];
  const results = ['1-0', '0-1', '1/2-1/2'];
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(Date.UTC(2014, 0, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '.');
    const opponent = `sparring${String(i + 1).padStart(2, '0')}`;
    const [white, black] = i % 2 ? [opponent, 'bijean'] : ['bijean', opponent];
    const result = results[i % 3] as string;
    return `[Event "Casual game"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n[UTCDate "${day}"]\n\n1. ${firstMoves[i % 8]} ${replies[Math.floor(i / 8) % 8]} ${result}\n`;
  });
}

/** A copy of the seed game that the desktop has looked through already, without its positions. */
export function copyGame(db: Db): number {
  const id = one<{ id: number }>(db, 'SELECT max(id) + 1 AS id FROM games')!.id;
  db.prepare(`INSERT INTO games SELECT ?, kind, source, 'copy ' || ?, pgn, start_fen, moves, white, black, player_side, result, opening, '2001-01-01T00:00:00.000Z', imported_at, date_known
    FROM games WHERE id = 1`).run(id, id);
  db.prepare('INSERT INTO game_scans SELECT ?, scanned_at, decisions, mistakes, held FROM game_scans WHERE game_id = 1').run(id);
  return id;
}

/**
 * The seed game's two mistakes have the same answer, so Second chances asks for one of them a day. For
 * a day with two, the earlier one goes to a game of its own.
 */
export function mistakesApart(db: Db): void {
  db.prepare('UPDATE second_chances SET game_id = ? WHERE ply = 21').run(copyGame(db));
}

export function seed(db: Db, clock: FakeClock, which: Seed): void {
  if (which === 'empty') return;
  updateProfile(db, { level: 'casual', onboarded: true });
  importPgn(db, clock, SEED_GAME_PGN, 'white');
  // Nobody holds this phone's token: it only marks a phone as paired.
  const pairing = new Pairing(db, clock);
  pairing.pair(pairing.code, 'iPhone or iPad browser');
  if (which === 'many-games') {
    manyGamesPgns().forEach((pgn, i) => importPgn(db, clock, pgn, i % 2 ? 'black' : 'white'));
  }
}
