// What one of three moves to judge loses, with no search. Why it fails comes from `whyTryFails`. A piece
// that looks guarded, or a move that looks like a trade, needs more: what is gone once both sides have
// taken, and what goes wrong when the Player takes back.
import { otherSide, SIDE_NAMES } from '@chess-coach/shared/chess';
import { guardsOf, materialOver, pieces, pinnedGuard, readLine, VALUE, type LinePly } from '@chess-coach/shared/coach/explain';
import { numberedMoves } from '@chess-coach/shared/engine-lines';
import { atRest, materialLost } from '@chess-coach/shared/material-down';
import type { AnsweredMove } from '@chess-coach/shared/protocol';
import { whyTryFails } from './wrong-try.ts';

const COUNTED = 'When the captures are over';
const NO_BETTER = ' Taking back is no better.';
/** A taker worth this much less than what it takes is no trade: nobody asks why it isn't taken back. */
const NO_TRADE = 3;
/** A mate further off than this is no reason on the board. */
const LONGEST_MATE = 5;

export function whatItLoses(answered: AnsweredMove): string {
  const { move, replies } = answered;
  const { why, now } = whyTryFails(move, { replies, chance: null, further: {} });
  const said = why.join(' ') || now;
  const plies = readLine(move.fenAfter, replies);
  const back = takingBack(answered, plies, said);
  const gone = / loses | down\b| checkmate/.test(said) ? undefined : whatIsGone(answered);
  // "… and White takes back." alone sounds like an even trade.
  const stands = !gone && why.length > 0 && why.every((s) => / takes back( later)?\.$/.test(s)) ? now : undefined;
  return [back ? said.replace(NO_BETTER, '') : said, gone ?? stands, back].filter(Boolean).join(' ');
}

/**
 * What each of these moves loses, in the order they are read. Where one goes wrong for the same reason
 * as one above it, only that is said, and whatever the first didn't say.
 */
export function whatEachLoses(answered: readonly AnsweredMove[]): string[] {
  const above: { san: string; said: string[] }[] = [];
  return answered.map((a) => {
    const said = whatItLoses(a).split(/(?<=[^\d…]\.) (?=[A-Z])/);
    const same = above.find((x) => x.said[0] === said[0]);
    above.push({ san: a.move.san, said });
    return same ? [`The same thing goes wrong as after ${same.san}.`, ...said.filter((s) => !same.said.includes(s))].join(' ') : said.join(' ');
  });
}

/** "When the captures are over, White has lost a bishop for a pawn.": where the reason only says that something can be taken. */
function whatIsGone({ move: { side, fenBefore, fenAfter }, replies }: AnsweredMove): string | undefined {
  const gone = materialLost(side, fenBefore, fenAfter, replies);
  return gone && `${COUNTED}, ${SIDE_NAMES[side]} has lost ${gone}.`;
}

/** How many moves of the line, from the move itself, it takes to see what `words` of `whatItLoses` count: up to the last capture. 0 where they count nothing. */
export function movesCounted(words: string, { move, replies }: AnsweredMove): number {
  if (!words.includes(COUNTED)) return 0;
  const line = readLine(move.fenBefore, [move.uci, ...replies]);
  const over = atRest(move.fenAfter, replies);
  return line.slice(0, line.findIndex((p) => p.fenAfter === over) + 1).findLastIndex((p) => p.captured) + 1;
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
  const theirs = rest.filter((p) => p.side === reply.side);
  if (rest.at(-1)?.san.endsWith('#') && theirs.length <= LONGEST_MATE && rest.at(-1)!.side === reply.side) return `Taking back allows ${theirs.length > 1 ? `mate in ${theirs.length}` : 'checkmate'}.`;
  const at = lostAt(rest, reply.to);
  const hit = at === undefined ? undefined : rest[at];
  if (!take || !hit) return undefined;
  const moves = `(${numberedMoves(reply.fenAfter, back.slice(0, at! + 2)).map((m) => m.label).join(' ')})`;
  if (hit.capturedAt === reply.to) {
    // With all that goes on the way: a bishop that checks first is taken too.
    const { gains, losses } = materialOver(move.side, [take, ...rest.slice(0, at! + 1)]);
    return VALUE[take.role] > VALUE[reply.role] && gains.length ? `Taking back gives ${losses.length === 1 ? `the ${losses[0]}` : pieces(losses)} for ${pieces(gains)} ${moves}.` : `${SIDE_NAMES[move.side]} can take back, but then so can ${SIDE_NAMES[otherSide(move.side)]} ${moves}.`;
  }
  return `Taking back loses the ${hit.captured} on ${hit.capturedAt} ${moves}.`;
}

/** Where in `line`, which the other side starts, something goes for good: only as long as it takes or gives check. */
function lostAt(line: readonly LinePly[], square: string): number | undefined {
  for (let i = 0; i < line.length; i += 2) {
    const p = line[i]!;
    if (!p.captured && !p.san.endsWith('+')) return undefined;
    if (!p.captured || (VALUE[p.captured] < VALUE.knight && p.capturedAt !== square)) continue;
    // An even trade, and the loss comes after it.
    if (line[i + 1]?.capturedAt === p.to && VALUE[p.role] >= VALUE[p.captured]) continue;
    return i;
  }
  return undefined;
}
