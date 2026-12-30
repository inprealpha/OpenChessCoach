// Which Lessons on bringing a won game home the Player's own games ask for: mates against a lone king, and stalemate. Read from the moves alone, with no Engine.
import type { KnownPlayer } from '@chess-coach/shared/content/course';
import { broughtHome, type HowItWasBroughtHome } from '@chess-coach/shared/lone-king';
import type { Db } from './db.ts';
import { takenBackIn } from './games.ts';
import { newestRows } from './player-picture.ts';

/** Two in three players rated 250 to 650 have one in a hundred games, and what was hard long ago may have been learned since. */
const LAST_GAMES = 50;

/** One game says enough: whoever then mates a lone king in good time has learned it, and isn't sent there any more. */
export function matesToLearn(db: Db): NonNullable<KnownPlayer['mates']> {
  const last = new Map<string, HowItWasBroughtHome>();
  for (const g of newestRows(db, LAST_GAMES)) {
    const met = broughtHome({ startFen: g.start_fen, moves: g.moves.split(' '), playerSide: g.player_side, result: g.result, retracted: g.source === 'engine' ? takenBackIn(db, g.id) : [] });
    if (met && !last.has(met.lessonId)) last.set(met.lessonId, met);
  }
  return [...last.values()].flatMap(({ lessonId, trouble }) => (trouble ? [{ lessonId, trouble }] : []));
}
