// Which Lessons on bringing a won game home the Player's own games ask for: mates against a lone king, and stalemate. Read from the moves alone, with no Engine.
import type { KnownPlayer } from '@chess-coach/shared/content/course';
import { hardToBringHome, type HardToBringHome } from '@chess-coach/shared/lone-king';
import type { Db } from './db.ts';
import { takenBackIn } from './games.ts';
import { newestRows } from './player-picture.ts';

/** Two in three players rated 250 to 650 have one in a hundred games, and what was hard long ago may have been learned since. */
const LAST_GAMES = 50;

/**
 * A later game that went well takes nothing away: of 196 chess.com players rated under 900, those who had trouble and then
 * brought one home had trouble again in 36% of the next such ends, and everybody after a good one in 35%.
 */
export function matesToLearn(db: Db): NonNullable<KnownPlayer['mates']> {
  const newest = new Map<string, HardToBringHome>();
  for (const g of newestRows(db, LAST_GAMES)) {
    const met = hardToBringHome({ startFen: g.start_fen, moves: g.moves.split(' '), playerSide: g.player_side, result: g.result, retracted: g.source === 'engine' ? takenBackIn(db, g.id) : [] });
    if (met && !newest.has(met.lessonId)) newest.set(met.lessonId, met);
  }
  return [...newest.values()];
}
