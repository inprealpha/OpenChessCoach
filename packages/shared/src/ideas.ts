// The named idea an Engine line wins by, such as a knight fork. With it the app can tell a Player that they
// missed three of them in May and have found every one since. Only what the line's first move does and
// the line then carries out gets a name, so most lines have none. Held against the labels of 15,000
// Lichess puzzles: 9 in 10 forks and discovered attacks are called that there too, and 8 in 10 skewers.
import type { GradedMove } from './analysis.ts';
import { turnOf, type Side } from './chess.ts';
import { lineOutcome, moveFacts, readLine, worthSaying } from './coach/explain.ts';
import type { Score } from './engine.ts';
import { isBadGrade, winningChances } from './grader.ts';
import { DECIDED } from './key-moments.ts';
import { repliesTo } from './second-chance-why.ts';

export const IDEAS = ['knight-fork', 'fork', 'skewer', 'discovered-attack', 'mate', 'free-piece'] as const;
export type Idea = (typeof IDEAS)[number];

/** The longest mate that counts as one the Player could have seen. */
const MATE_IN = 2;

/** The idea by which the side to move in `fen` wins, going by the Engine's best line there. */
export function ideaOf(fen: string, line: readonly string[], score: Score): Idea | null {
  const plies = readLine(fen, line);
  const [first] = plies;
  if (!first) return null;
  if (score.mate !== undefined) return score.mate > 0 && score.mate <= MATE_IN ? 'mate' : null;
  const outcome = lineOutcome(turnOf(fen), plies, score);
  if (outcome.gain <= 0 || !worthSaying(outcome, fen, score)) return null;
  const facts = moveFacts(fen, first.uci, line.slice(1));
  if (facts.some((f) => f.kind === 'double-attack')) return first.role === 'knight' ? 'knight-fork' : 'fork';
  if (facts.some((f) => f.kind === 'skewer')) return 'skewer';
  if (facts.some((f) => f.kind === 'attacks' && f.targets.some((t) => t.attacker.square !== first.to))) return 'discovered-attack';
  // The capture itself wins, and nothing after it is needed.
  return first.captured && first.captured !== 'pawn' && outcome.line.length <= 2 ? 'free-piece' : null;
}

/** Whether the move played still mates within `MATE_IN` moves, itself included. The Engine counts from this move where it is one of its candidates, and otherwise from the one after. */
function matesQuickly({ uci, san, playedScore: { mate = 0 }, candidates }: GradedMove): boolean {
  return san.endsWith('#') || (mate > 0 && mate <= (candidates.some((c) => c.uci === uci) ? MATE_IN : MATE_IN - 1));
}

/** What the Player did about an idea: played their own, went wrong instead of playing it, or made a mistake that gave it to the opponent. */
export type Did = 'took' | 'missed' | 'allowed';

export interface IdeaSeen {
  ply: number;
  idea: Idea;
  did: Did;
}

/** Whether `uci` takes back a piece for a piece: 1 in 25 of those are missed, 1 in 4 of the pieces simply left. */
function isTrade(previous: GradedMove | undefined, uci: string): boolean {
  if (previous?.uci.slice(2, 4) !== uci.slice(2, 4)) return false;
  const taken = readLine(previous.fenBefore, [previous.uci])[0]?.captured;
  return taken !== undefined && taken !== 'pawn';
}

/**
 * Each named idea in a game that was the Player's to play or to stop, while the game was open. A chance
 * passed up for something as good isn't missed, and says nothing; but a quick mate is there to be played, and only another quick one is as good.
 */
export function ideasIn(moves: readonly GradedMove[], side: Side): IdeaSeen[] {
  return moves.flatMap((m): IdeaSeen[] => {
    const best = m.candidates[0];
    if (m.side !== side || !best) return [];
    if (best.score.mate && ideaOf(m.fenBefore, best.pv, best.score) === 'mate') return [{ ply: m.ply, idea: 'mate', did: matesQuickly(m) ? 'took' : 'missed' }];
    if (Math.abs(winningChances(best.score)) >= DECIDED) return [];
    const bad = isBadGrade(m.grade);
    const took = best.uci === m.uci;
    const idea = took || bad ? ideaOf(m.fenBefore, best.pv, best.score) : null;
    const mine = idea === 'free-piece' && isTrade(moves[m.ply - 2], best.uci) ? null : idea;
    const replies = bad ? repliesTo(moves, m.ply) : [];
    const reply = moves[m.ply]?.candidates[0];
    const theirs = replies.length && reply ? ideaOf(m.fenAfter, replies, reply.score) : null;
    return [
      ...(mine ? [{ ply: m.ply, idea: mine, did: took ? 'took' as const : 'missed' as const }] : []),
      ...(theirs ? [{ ply: m.ply, idea: theirs, did: 'allowed' as const }] : []),
    ];
  });
}
