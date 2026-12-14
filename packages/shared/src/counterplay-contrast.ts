// Board-only fallback for a scored comparison. A legal recapture need not
// be a good move. Never put a move found here on the "Play" button.
import { isCheck, legalMoves, piecesOf, SIDE_NAMES } from './chess.ts';
import { readLine, type LinePly } from './coach/explain.ts';
import type { CounterplayFeedback } from './counterplay-feedback.ts';
import { captures, gain } from './counterplay-review.ts';
import { advance, type Position } from './counterplay-search.ts';

function show(caption: string, planSquare: string, repairSquare = planSquare): CounterplayFeedback {
  return { caption, planSquare, repairSquare, continuation: [] };
}

function play(at: Position, uci: string) {
  const next = advance(at, uci);
  if (next && !next.end) return next;
}

/** A legal recapture is only evidence of its availability. */
export function allowsRecapture(at: Position, take: LinePly): boolean {
  const next = play(at, take.uci);
  return !!next && !take.promotion && captures(next.fen, take.to).some(m => !m.promotion && play(next, m.uci));
}

// Enumerate all immediate recaptures, or decline the whole exchange.
// An answer giving check can change the next capture for a different reason.
function trade(after: Position, hit: LinePly) {
  const replies = captures(after.fen, hit.to);
  if (!replies.length || replies.length > 2) return;
  const boards: Position[] = [];
  for (const reply of replies) {
    if (reply.promotion || gain(reply) !== gain(hit)) return;
    const board = play(after, reply.uci);
    if (!board || isCheck(board.fen)) return;
    boards.push(board);
  }
  return boards;
}

// Compare the exact same capture before and after the exchange. Count legal
// recaptures, not geometrical attacks. Pinned pieces may be unable to move.
function recapturesFrom(at: Position, probe: LinePly, ...squares: string[]) {
  const after = play(at, probe.uci);
  if (!after || after.moves.at(-1)!.san !== probe.san) return false;
  const answers = captures(after.fen, probe.to);
  return answers.length === squares.length && answers.every(m =>
    squares.includes(m.from) && !m.promotion && !!play(after, m.uci));
}

// The traded piece was the only legal defender before. The repair adds
// one more defender, and that piece can still recapture after every trade.
function extraGuard(plan: Position, fixed: Position, before: Position[], after: Position[], hit: LinePly, repair: LinePly) {
  const pawns = new Set(piecesOf(plan.fen).filter(p => p.color === repair.side && p.role === 'pawn').map(p => p.square));
  // The pawn, its attacker, and the captured defender must keep their
  // identities. Neither initial choice may have moved the target pawn.
  pawns.delete(plan.moves.at(-1)!.uci.slice(2, 4));
  pawns.delete(repair.from);
  const tries = legalMoves(plan.fen).filter(u => pawns.has(u.slice(2, 4)) && !u.startsWith(hit.from));
  if (tries.length > 4) return;
  const matches = [];
  for (const uci of tries) {
    const probe = readLine(plan.fen, [uci])[0]!;
    if (probe.promotion || probe.san.endsWith('+') || probe.san.endsWith('#')) continue;
    if (!recapturesFrom(plan, probe, hit.to) || !recapturesFrom(fixed, probe, hit.to, repair.to)) continue;
    if (before.every(b => recapturesFrom(b, probe)) && after.every(b => recapturesFrom(b, probe, repair.to))) matches.push(probe);
  }
  if (matches.length !== 1) return;
  const probe = matches[0]!;
  const original = plan.moves.at(-1)!.san;
  const question = `After the trade on ${hit.to}, who can recapture if ${SIDE_NAMES[hit.side]} plays ${probe.san}?`;
  return show(`${question} With ${original}, no one. With ${repair.san}, the ${repair.role}.`, probe.to);
}

// The piece that made the setup can still take a *different* piece, even
// after the submitted exchange. The repair moves that second piece away.
function escape(plan: Position, fixed: Position, before: Position[], hit: LinePly, repair: LinePly) {
  if (before.length !== 1 || repair.role === 'pawn' || repair.role === 'king') return;
  const first = plan.moves.at(-2)!;
  const uci = first.uci.slice(2, 4) + repair.from;
  const [move] = readLine(plan.fen, [uci]);
  if (move?.captured !== repair.role || move.promotion || !play(plan, uci)) return;
  const original = before[0]!;
  // If the marked piece makes the recapture itself, a slider could now
  // move to its old square without capturing anything.
  if (original.moves.at(-1)!.uci.startsWith(repair.from)) return;
  const take = play(original, uci);
  if (!take || captures(take.fen, repair.from).length || captures(fixed.fen, repair.to).length) return;
  const line = original.moves.slice(-3).map(m => m.san).join(' ');
  const start = `After ${line}, ${take.moves.at(-1)!.san} takes the ${repair.role}.`;
  const same = advance(fixed, hit.uci);
  if (!same && isCheck(fixed.fen) && !captures(fixed.fen, hit.to).length) {
    return show(`${start} ${repair.san} moves it with check. ${hit.san} is then illegal.`, repair.from, repair.to);
  }
  if (!same || same.end) return;
  const other = trade(same, hit);
  if (other?.length !== 1) return;
  const changed = other[0]!;
  const answer = changed.moves.at(-1)!.uci;
  if (answer !== original.moves.at(-1)!.uci || answer.startsWith(repair.to) || captures(changed.fen, repair.to).length) return;
  const parallel = changed.moves.slice(-3).map(m => m.san).join(' ');
  return show(`${start} After ${parallel}, no move takes it.`, repair.from, repair.to);
}

/** Called only for a quiet plan and a stationary target after both grades
 * passed. Compare the exchange with every immediate recapture on each board. */
export function tradeContrast(plan: Position, result: Position, fixed: Position, hit: LinePly, repair: LinePly): CounterplayFeedback | undefined {
  const first = plan.moves.at(-2)!;
  if (first.uci.length !== 4 || isCheck(first.fenAfter) || isCheck(plan.fen) || isCheck(result.fen)) return;
  const before = trade(result, hit);
  if (!before) return;
  if (hit.from !== first.uci.slice(2, 4)) {
    if (!repair.captured) return escape(plan, fixed, before, hit, repair);
    return;
  }
  if (repair.capturedAt === hit.from && !captures(fixed.fen, hit.to).length) {
    const start = `${repair.san} takes the ${hit.role} that could play ${hit.san} after ${plan.moves.at(-1)!.san}.`;
    return show(`${start} The ${hit.captured} on ${hit.to} cannot be taken this turn.`, hit.to);
  }
  if (repair.captured || isCheck(fixed.fen)) return;
  const same = play(fixed, hit.uci);
  if (!same || isCheck(same.fen)) return;
  const after = trade(same, hit);
  if (after) return extraGuard(plan, fixed, before, after, hit, repair);
}
