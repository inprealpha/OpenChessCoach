import type { Side } from '@chess-coach/shared/chess';
import { notation } from './comparison.ts';
import type { Suggestion, Visit } from './history.ts';

/** Held by OpeningSwitch only until the Player leaves personal practice. */
export interface Practice {
  game?: { id: number; side: Side };
  dismissed: string[];
}

export const previous = (v: Visit) => v.path.at(-1)!;

// Set a pair aside only for this evidence. New games (or a different account's games)
// can bring it back. Never store the moves, names or game list between visits.
export function evidenceKey(pick: Suggestion) {
  return [pick.decision.key, ...pick.usual.map(v => v.game.id), '/', ...pick.changed.map(v => v.game.id)].join('.');
}

export function evidence(pick: Suggestion) {
  const { decision, latest, reason, uses } = pick;
  const { usual, changed } = decision;
  const rows = [...pick.usual, ...pick.changed].sort((a, b) =>
    (b.game.date ?? '').localeCompare(a.game.date ?? '') || b.game.id - a.game.id || b.path.length - a.path.length);
  const count = new Set(rows.map(v => v.game.id)).size;
  const matched = (v: Visit) => v.move.uci === usual.habit.uci;
  const different = pick.changed.find(v => !matched(v));
  // In a long history, keep a game from each position and a contrary choice in view.
  const shown = new Set<Visit>();
  for (const visit of [pick.usual.find(matched), pick.changed.find(matched), different, ...rows]) {
    if (visit) shown.add(visit);
    if (shown.size === 4) break;
  }
  const example = rows.find(matched)!;
  const habit = example.move.san;
  const question = `What changes between ${notation(usual.reply)} and ${notation(changed.reply)}?`;
  let headline = `You played ${habit} after ${notation(previous(example))}.`;
  let detail = question;

  if (reason === 'repeat') {
    // A game can reach the same board by another route, with a different last move.
    const direct = pick.usual.some(v => matched(v) && previous(v).uci === usual.reply.uci)
      && pick.changed.some(v => matched(v) && previous(v).uci === changed.reply.uci);
    headline = `You played ${habit} ${direct ? 'after both replies' : 'in both positions'}.`;
    detail = !direct ? `The move order differs. ${question}`
      : decision.id === 'italian-f6-f3g5' ? 'What changed when Black put the bishop on c5 instead of the knight on f6?'
      : decision.question;
  } else if (reason === 'test') {
    const total = uses === pick.usual.length ? uses : `${uses} of ${pick.usual.length}`;
    headline = `You played ${habit} in ${total} games checked here.`;
  } else if (reason === 'played' && (!pick.uses || !pick.repeats)) {
    detail = `Try ${habit} after ${notation(changed.reply)} first, then switch to ${notation(usual.reply)}.`;
  } else if (latest && !matched(latest)) {
    headline = `In the games checked, your latest move here was ${latest.move.san}.`;
    detail = reason === 'answered'
      ? `That’s a plan the Engine checked after ${notation(changed.reply)}. Compare it with ${habit}.`
      : `This pair doesn’t cover that move. Try ${habit} after ${notation(usual.reply)} and ${notation(changed.reply)}.`;
  } else if (different && (reason === 'answered' || reason === 'other')) {
    headline = `You played ${habit} and ${different.move.san}.`;
    if (!latest && pick.changed.length > 1) detail = `The dates leave the order unclear. ${question}`;
  }

  return { rows, preview: rows.filter(v => shown.has(v)), count, headline, detail };
}
