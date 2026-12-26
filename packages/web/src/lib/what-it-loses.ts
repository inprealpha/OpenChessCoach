// What one of three moves to judge loses, with no search. Why it fails comes from `whyTryFails`. A piece
// that looks guarded, or a move that looks like a trade, needs more: what is gone once both sides have
// taken, and what goes wrong when the Player takes back.
import { otherSide, SIDE_NAMES } from '@chess-coach/shared/chess';
import { guardsOf, pieces, pinnedGuard, readLine, VALUE, type LinePly } from '@chess-coach/shared/coach/explain';
import { numberedMoves } from '@chess-coach/shared/engine-lines';
import { behind, goneSince } from '@chess-coach/shared/material-down';
import type { AnsweredMove } from '@chess-coach/shared/protocol';
import { whyTryFails } from './wrong-try.ts';

const NO_BETTER = ' Taking back is no better.';
/** A taker worth this much less than what it takes is no trade: nobody asks why it isn't taken back. */
const NO_TRADE = 3;
/** A mate further off than this is no reason on the board. */
const LONGEST_MATE = 5;

export function whatItLoses(answered: AnsweredMove): string {
  const { move, replies } = answered;
  const { why, now } = whyTryFails(move, { replies, chance: null, further: {} });
  const said = [...why, ...(!why.length || / down\b/.test(now) ? [now] : [])].join(' ');
  const plies = readLine(move.fenAfter, replies);
  const back = takingBack(answered, plies, said);
  return [back ? said.replace(NO_BETTER, '') : said, / loses | down\b| checkmate/.test(said) ? undefined : whatIsGone(answered, plies), back].filter(Boolean).join(' ');
}

/** "When the captures are over, White has lost a bishop for a pawn.": where the reason only says that something can be taken. */
function whatIsGone({ move: { side, fenBefore } }: AnsweredMove, plies: readonly LinePly[]): string | undefined {
  const quiet = plies.filter((p, i) => !p.captured && !plies[i + 1]?.captured);
  const rest = quiet.find((p) => !p.san.endsWith('+'));
  // Won back further on: then this isn't what the move costs.
  if (!rest || quiet.slice(quiet.indexOf(rest)).some((p) => behind(side, p.fenAfter) < behind(side, rest.fenAfter))) return undefined;
  const { short, over, by } = goneSince(side, fenBefore, rest.fenAfter);
  return by > 0 ? `When the captures are over, ${SIDE_NAMES[side]} has lost ${pieces(short)}${over.length ? ` for ${pieces(over)}` : ''}.` : undefined;
}

/** What goes wrong when the Player takes back what the reply took, where the Engine's line doesn't. */
function takingBack({ move, back }: AnsweredMove, plies: readonly LinePly[], said: string): string | undefined {
  const [reply] = plies;
  if (!reply?.captured) return undefined;
  const [own] = readLine(move.fenBefore, [move.uci]);
  const trade = VALUE[reply.captured] - VALUE[reply.role] - (own?.captured ? VALUE[own.captured] : 0) < NO_TRADE;
  // The reason is about a piece on another square, or says already what the line takes back.
  const about = / on ([a-h][1-8])\b[^.]* can take it\./.exec(said)?.[1] ?? reply.to;
  if (about !== reply.to || !(trade || said.includes(NO_BETTER))) return undefined;
  if (!back) {
    const pinned = reply.san.endsWith('+') || guardsOf(reply.fenAfter, reply.to, move.side).length ? undefined : pinnedGuard(reply.fenAfter, reply.to);
    return pinned && `The ${pinned.role} on ${pinned.square} is pinned, so it can’t take back.`;
  }
  if (/ loses a queen| takes back/.test(said)) return undefined;

  const [take, ...rest] = readLine(reply.fenAfter, back);
  const them = SIDE_NAMES[otherSide(move.side)];
  const theirs = rest.filter((p) => p.side === reply.side);
  if (rest.at(-1)?.san.endsWith('#') && theirs.length <= LONGEST_MATE && rest.at(-1)!.side === reply.side) return `Taking back allows ${theirs.length > 1 ? `mate in ${theirs.length}` : 'checkmate'}.`;
  const at = lostAt(rest, reply.to);
  const hit = at === undefined ? undefined : rest[at];
  if (!take || !hit) return undefined;
  const moves = `(${numberedMoves(reply.fenAfter, back.slice(0, at! + 2)).map((m) => m.label).join(' ')})`;
  const before = rest[at! - 1];
  // The line shown above takes back too, only later.
  const taking = plies.some((p, i) => i > 1 && p.side === move.side && p.capturedAt === reply.to && said.includes(` ${p.san}`)) ? 'Taking back at once' : 'Taking back';
  if (hit.promotion) return `${taking} lets ${them}’s ${hit.from[0]}-pawn become a ${hit.promotion} ${moves}.`;
  if (hit.capturedAt === reply.to) {
    return VALUE[take.role] > VALUE[reply.role] ? `${taking} gives the ${take.role} for ${pieces([reply.role])} ${moves}.` : `${SIDE_NAMES[move.side]} can take back, but then so can ${them} ${moves}.`;
  }
  if (before && before.to === hit.capturedAt) return before.captured ? `${taking} gives the ${hit.captured} for ${pieces([before.captured])} ${moves}.` : undefined;
  return `${taking} loses the ${hit.captured} on ${hit.capturedAt} ${moves}.`;
}

/** Where in `line`, which the other side starts, something goes for good: only as long as it takes or gives check. */
function lostAt(line: readonly LinePly[], square: string): number | undefined {
  for (let i = 0; i < line.length; i += 2) {
    const p = line[i]!;
    if (p.promotion) return i;
    if (!p.captured && !p.san.endsWith('+')) return undefined;
    if (!p.captured || (VALUE[p.captured] < VALUE.knight && p.capturedAt !== square)) continue;
    const [before, after] = [line[i - 1], line[i + 1]];
    // An even trade, and the loss comes after it.
    if (after?.capturedAt === p.to && VALUE[p.role] >= VALUE[p.captured]) continue;
    // Paid for by what the Player took just before.
    if (before?.captured && VALUE[before.captured] >= VALUE[p.captured] && line[i - 2]?.to !== before.capturedAt) return undefined;
    return i;
  }
  return undefined;
}
