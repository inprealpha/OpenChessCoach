// Whether the app's own words about the Player's move in a Second chance say it all, so the Coach
// needn't be asked (ADR 0009): a mate, or a piece that is simply taken and not taken back.
import { outcomeOf } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import type { SecondChanceAnswer } from '@chess-coach/shared/protocol';

/** A mate far down the line is one that the app's words may leave out. */
const NEAR = 5;
const isMate = (score: Score | undefined): boolean => score?.mate !== undefined && Math.abs(score.mate) <= NEAR;

export function isPlain({ move, sound, replies, chance, further }: Pick<SecondChanceAnswer, 'move' | 'sound' | 'replies' | 'chance' | 'further'>): boolean {
  if (!move || outcomeOf(move.fenAfter) || isMate(move.playedScore)) return true;
  if (sound ? isMate(further.stops?.score) : chance === 'mate') return true;
  const [taken, next] = sound ? readLine(move.fenBefore, [move.uci, ...replies]) : readLine(move.fenAfter, replies);
  return !!taken?.captured && taken.captured !== 'pawn' && next?.to !== taken.to;
}
