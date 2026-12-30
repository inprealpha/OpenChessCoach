// The move that upset the Player most is often no key moment: a mate let through or missed in a game that was
// already decided. In 200 lost games the last thing to go wrong was a key moment in two of three.
import type { GradedMove } from './analysis.ts';
import { SIDE_NAMES, moveLabel, otherSide } from './chess.ts';
import { LONGEST_MATE } from './own-move.ts';
import type { Review } from './protocol.ts';

/** A move the Review's summary names, with what follows its name: "let White mate in 2." */
export interface EndingMove {
  ply: number;
  label: string;
  did: string;
}

const near = (mate = 0): boolean => mate > 0 && mate <= LONGEST_MATE;
/** The short mate that a move let go, or let the other side have, in moves. */
const missed = ({ candidates: [best], playedScore }: GradedMove): number | undefined => near(best?.score.mate) && !((playedScore.mate ?? 0) > 0) ? best!.score.mate : undefined;
const allowed = ({ candidates: [best], playedScore }: GradedMove): number | undefined => near(-(playedScore.mate ?? 0)) && !((best?.score.mate ?? 0) < 0) ? -playedScore.mate! : undefined;

/**
 * The Player's move that a game they didn't win turned on or ended with, where no key moment shows it: the mate
 * they had and let go, or else the one they let through at the very end. An earlier one that the opponent
 * overlooked didn't end the game.
 */
export function endingMove({ moves, moments, playerSide, result }: Pick<Review, 'moves' | 'moments' | 'playerSide' | 'result'>): EndingMove | undefined {
  if (!/^(1-0|0-1|1\/2-1\/2)$/.test(result) || result === (playerSide === 'white' ? '1-0' : '0-1')) return undefined;
  const own = moves.filter((m) => m.side === playerSide);
  const named = (m: GradedMove | undefined, did: (m: GradedMove) => string) =>
    m && !moments.some((k) => k.ply === m.ply) ? { ply: m.ply, label: moveLabel(m.fenBefore, m.san), did: did(m) } : undefined;
  const through = result === '1/2-1/2' ? undefined : own.slice(-LONGEST_MATE).findLast(allowed);
  return named(own.findLast(missed), (m) => `missed mate in ${missed(m)}.`)
    ?? named(through, (m) => `let ${SIDE_NAMES[otherSide(playerSide)]} mate in ${allowed(m)}.`);
}
