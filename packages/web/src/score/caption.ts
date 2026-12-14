// Use the same evidence as the Coach. A caption should give the Player a
// concrete thing to look at on the board, even before opening the full note.
import { moveFacts, readLine, type LinePly } from '@chess-coach/shared/coach/explain';
import { SIDE_NAMES } from '@chess-coach/shared/chess';
import type { Option } from './score.ts';

export interface Note {
  short: string;
  played: string;
  better: string;
  branch?: string;
}

function exchange(actual: LinePly[], best: LinePly[], personal: boolean): Note | undefined {
  const [take, lose] = actual;
  const [first, recapture, again] = best;
  if (!take?.captured || !lose?.captured || !first?.captured || !recapture || !again) return;
  if ([take, lose, first, recapture, again].some((m) => m.promotion || m.capturedAt !== m.to)) return;
  // Instead of taking our piece, theirs can be exchanged first, followed
  // by exactly the capture the Player made. Nothing switched its square.
  if (first.role === 'king' || first.captured !== first.role || first.from !== lose.to || first.to !== lose.from ||
    first.to !== recapture.to || again.uci !== take.uci || again.captured !== take.captured) return;
  const role = first.role;
  const reply = SIDE_NAMES[lose.side];
  const side = SIDE_NAMES[take.side];
  return {
    short: `Trade ${role}s first. After ${first.san} ${recapture.san}, you can still take the ${take.captured}.`,
    played: `${personal ? 'You take' : side + ' takes'} the ${take.captured} on ${take.to}. ${reply} can take ${personal ? 'your' : side + '’s'} ${role} on ${lose.to} with ${lose.san}.`,
    better: `Offer the ${role} trade. If ${reply} takes back with ${recapture.san}, the same ${take.captured} on ${take.to} is still there for ${again.san}.`,
    branch: `If ${reply} takes back, what can you still take?`,
  };
}

/** Only short lines corroborated by saved analysis. Don't sum material
 * beyond the named exchange or predict what another player would do. */
export function contrast(choices: Option[], personal = true): Note | undefined {
  const played = choices.find((c) => c.played);
  const better = choices.find((c) => c.best);
  if (!played || !better || played === better) return;
  const [a, reply] = played.moves;
  const [b, next] = better.moves;
  if (!a || !b || a.fenBefore !== b.fenBefore || !reply) return;
  const playedLine = readLine(a.fenBefore, played.moves.slice(0, 2).map((m) => m.uci));
  const topLine = readLine(b.fenBefore, better.moves.slice(0, 3).map((m) => m.uci));
  const trade = exchange(playedLine, topLine, personal);
  if (trade) return trade;
  // A double attack has to be used in the saved line. In particular an
  // attacked king alone would not give us a second target.
  const fork = moveFacts(b.fenBefore, b.uci, better.moves.slice(1).map((m) => m.uci))
    .find((f) => f.kind === 'double-attack');
  if (!fork || !next) return;
  const [first, second] = fork.targets;
  if (!first || !second) return;
  const detail = `${b.san} attacks the ${first.role} on ${first.square} and the ${second.role} on ${second.square}.`;
  return {
    short: detail,
    played: `After ${a.san} the Engine answers with ${reply.san}.`,
    better: detail,
    branch: `What happens to those two pieces after ${next.san}?`,
  };
}
