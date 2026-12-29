// Whether the app's own words about the Player's move in a Second chance say it all, so the Coach
// needn't be asked: a mate, a draw by repetition, or a piece that is simply taken and not taken back, nor the end of a trade.
// After a wrong move they also have to name it: the board alone kept the Coach out where the app spoke of something else.
import { outcomeOf } from './chess.ts';
import { readLine } from './coach/explain.ts';
import type { GradedMove } from './analysis.ts';
import type { Score } from './engine.ts';
import type { SecondChanceAnswer } from './protocol.ts';

/**
 * The longest mate given as a reason. A longer one says nothing to a Player who can't follow it: what
 * is won on the way does (docs/research/mates-players-find.md).
 */
export const LONGEST_MATE = 3;

const isMate = (score: Score | undefined): boolean => score?.mate !== undefined && Math.abs(score.mate) <= LONGEST_MATE;

/**
 * `words` are the app's about a wrong move, as the screen would show them. The desktop, which asks the Coach
 * while the Player still looks for the answer, leaves them out: they are then taken to name it.
 */
export function isPlain({ move, sound, replies, chance, further }: Pick<SecondChanceAnswer, 'sound' | 'replies' | 'chance' | 'further'> & { move: Pick<GradedMove, 'uci' | 'fenBefore' | 'fenAfter' | 'playedScore' | 'repeats'> | null }, words?: string): boolean {
  const name = (what: string) => words === undefined || words.includes(what);
  if (!move || move.repeats || outcomeOf(move.fenAfter) || isMate(move.playedScore)) return true;
  if (sound ? isMate(further.stops?.score) : chance === 'mate' && name(' misses a forced mate')) return true;
  const [played, ...line] = readLine(move.fenBefore, [move.uci, ...replies]);
  const [taken, next] = sound ? [played, ...line] : line;
  // The other half of a trade that the move began: what is wrong with it is something else.
  const trade = !sound && !!played?.captured && played.captured !== 'pawn' && taken?.to === played.to;
  return !!taken?.captured && taken.captured !== 'pawn' && next?.to !== taken.to && !trade && (sound || name(taken.captured));
}
