// Which key moment a Review opens on: the mistake that really cost the Player most (ADR 0021). A mistake
// most opponents wouldn't punish costs less than the Engine says.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { winningChances } from '@chess-coach/shared/grader';
import { RARE_MOVE } from '@chess-coach/shared/how-common';

/** How much of what the opponent is likely to give back counts, measured on 5,000 games (docs/research/opening-moment.md). */
const GIVEN_BACK = 0.85;
const REPLIES = 7;

/** What the opponent is likely to give back in the position `next` was played from, on the scale of `winLoss`. */
export function givenBack(next: Pick<GradedMove, 'candidates'>, chances: ReadonlyMap<string, number>): number {
  const usual = [...chances].sort((a, b) => b[1] - a[1]);
  const likely = usual.filter(([, chance], i) => !i || chance >= RARE_MOVE).slice(0, REPLIES);
  const after = new Map(next.candidates.map((c) => [c.uci, winningChances(c.score)]));
  const best = Math.max(...after.values());
  // The Engine didn't list it, so it loses at least what the last one listed does.
  const worst = Math.min(...after.values());
  const all = likely.reduce((sum, [, chance]) => sum + chance, 0);
  return all && after.size ? likely.reduce((sum, [uci, chance]) => sum + chance * (best - (after.get(uci) ?? worst)), 0) / all : 0;
}

/**
 * The key moment that cost most against people. `replyChances` says how likely each reply to a move is
 * (Maia-3), and is asked only about moments that could still come first. Undefined without it.
 */
export async function openingMoment(
  moments: readonly GradedMove[],
  graded: readonly GradedMove[],
  replyChances: (ply: number) => Promise<ReadonlyMap<string, number> | undefined>,
): Promise<number | undefined> {
  if (moments.length < 2) return undefined;
  let most: { ply: number; cost: number } | undefined;
  for (const m of [...moments].sort((a, b) => b.winLoss - a.winLoss || a.ply - b.ply)) {
    if (most && m.winLoss <= most.cost) break;
    // The game ended with this move, so nothing was given back.
    const next = graded[m.ply];
    const chances = next && await replyChances(m.ply);
    if (next && !chances) return undefined;
    const cost = m.winLoss - (next && chances ? GIVEN_BACK * givenBack(next, chances) : 0);
    if (!most || cost > most.cost) most = { ply: m.ply, cost };
  }
  return most?.ply;
}
