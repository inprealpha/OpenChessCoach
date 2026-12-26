// Whether the app's own words about the Player's move in a Second chance say it all, so the Coach
// needn't be asked: a mate, or a piece that is simply taken and not taken back, nor the end of a trade.
// After a wrong move they also have to name it: the board alone kept the Coach out where the app spoke of something else.
import { outcomeOf } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import type { SecondChanceAnswer } from '@chess-coach/shared/protocol';
import { LONGEST_MATE } from '../score/reasons.ts';

/** A longer one the app's words leave out. */
const isMate = (score: Score | undefined): boolean => score?.mate !== undefined && Math.abs(score.mate) <= LONGEST_MATE;

/** `words` are the app's about a wrong move, as the screen would show them. */
export function isPlain({ move, sound, replies, chance, further }: Pick<SecondChanceAnswer, 'move' | 'sound' | 'replies' | 'chance' | 'further'>, words: string): boolean {
  if (!move || outcomeOf(move.fenAfter) || isMate(move.playedScore)) return true;
  if (sound ? isMate(further.stops?.score) : chance === 'mate' && words.includes(' misses a forced mate')) return true;
  const [played, ...line] = readLine(move.fenBefore, [move.uci, ...replies]);
  const [taken, next] = sound ? [played, ...line] : line;
  // The other half of a trade that the move began: what is wrong with it is something else.
  const trade = !sound && !!played?.captured && played.captured !== 'pawn' && taken?.to === played.to;
  return !!taken?.captured && taken.captured !== 'pawn' && next?.to !== taken.to && !trade && (sound || words.includes(taken.captured));
}
