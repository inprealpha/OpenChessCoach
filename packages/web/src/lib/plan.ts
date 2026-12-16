// The first visit from Learn offers the Elephant Trap in the Queen’s Gambit
// Declined. It goes through exactly the same test as a plan from a game.
import { INITIAL_FEN, illegalReason, legalMoves, outcomeOfLine, playLine, playUci, SIDE_NAMES, otherSide, type Outcome, type PlayedMove } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';
import type { PlanStart, PlanTest } from '@chess-coach/shared/test-plan';
import type { Line } from './game.svelte.ts';
import type { Variation } from './variation.svelte.ts';

/** The path to the position in view, even inside a variation. */
export function planStart(line: Line, variation: Variation, at: number): PlanStart | undefined {
  const moves = line.moves.slice(0, variation.from ?? at);
  if (variation.active) moves.push(...variation.line.moves.slice(0, variation.line.cursor));
  return outcomeOfLine(line.startFen, moves) ? undefined : { startFen: line.startFen, moves };
}

export const example: PlanStart = {
  startFen: INITIAL_FEN,
  moves: playLine(INITIAL_FEN, ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c1g5', 'b8d7', 'c4d5', 'e6d5']),
};
export const queenRaid = ['c3d5', 'f6d5', 'g5d8', 'e8d8'];

// Suppose the players inserted Nf3 and ...a6, then tried exactly the same
// capture, recapture and check. The second block is now legal. This is a
// counterfactual, not a claim Black would choose to repeat the exchange.
export const rematch: PlanStart = {
  startFen: INITIAL_FEN,
  moves: playLine(INITIAL_FEN, [
    ...example.moves.slice(0, 8).map((m) => m.uci), 'g1f3', 'a7a6', 'c4d5', 'e6d5', ...queenRaid.slice(0, 3), 'f8b4',
  ]),
};

export function ending(outcome: Outcome): string {
  if (!outcome) return '';
  if (outcome.winner) return `Checkmate. ${SIDE_NAMES[outcome.winner]} wins.`;
  switch (outcome.reason) {
    case 'stalemate': return 'Stalemate. It’s a draw.';
    case 'insufficient': return 'Neither side has enough left to mate. It’s a draw.';
    case 'repetition': return 'The same position came up three times. It’s a draw.';
    default: return 'A draw by the fifty-move rule.';
  }
}

/** Describe what is on this board. The only claim about necessity is checked by the rules. */
export function boardNote(start: PlanStart, moves: readonly PlayedMove[]): string {
  const last = moves.at(-1);
  if (!last) return '';
  const result = ending(outcomeOfLine(start.startFen, [...start.moves, ...moves]));
  if (result) return result;
  const m = readLine(last.fenBefore, [last.uci])[0]!;
  const side = SIDE_NAMES[m.side];
  let note = m.san.startsWith('O-O') ? `${side} castles` : m.captured
    ? `${side} takes the ${m.captured} on ${m.capturedAt}${m.capturedAt !== m.to ? ' en passant' : ''}`
    : `${side} moves the ${m.role} to ${m.to}`;
  if (m.promotion) note += ` and promotes to a ${m.promotion}`;
  if (m.san.endsWith('+')) note += ' with check';
  if (legalMoves(m.fenAfter).length === 1) return `${note}. ${SIDE_NAMES[otherSide(m.side)]} has only one legal reply.`;
  return `${note}.`;
}

/**
 * Does the Engine line take the same piece after inserting a check? Follow the
 * piece on its square. A replacement on the same square does not count. Keep
 * the words conditional even when the first reply is the only legal one.
 */
export function delayedCapture(fen: string, immediate: string | undefined, line: readonly PlayedMove[]): string {
  if (!immediate || !line[0]?.san.endsWith('+')) return '';
  const [taken] = readLine(fen, [immediate]);
  if (!taken?.captured || !taken.capturedAt) return '';
  const side = SIDE_NAMES[taken.side];
  const collect = readLine(fen, line.map((m) => m.uci));
  const target = taken.capturedAt;
  const index = collect.findIndex((p) => p.from === target || p.capturedAt === target || p.to === target);
  const later = collect[index];
  if (index < 2 || later?.side !== taken.side || later.capturedAt !== target) return '';
  const extra = collect.slice(0, index).find((m) => m.side === taken.side && m.captured);
  const also = extra ? `take the ${extra.captured} on ${extra.capturedAt} and ` : '';
  return `In this line ${side} checks first and can ${also}still take the ${taken.captured} on ${target}.`;
}

/** Stop after a forcing sequence. Preserve one reply to quiet first moves. */
export function demonstration(line: PlayedMove[]): PlayedMove[] {
  const stop = line.findIndex((m, i) => i >= 2 && !/[x+#=]/.test(m.san) && !line[i - 1]?.san.endsWith('+'));
  return stop === -1 ? line : line.slice(0, stop);
}

/** Reapply the very same idea after a different defence. A newly legal
 * capture makes the difference visible, without calling it a good move. */
export function sameIdea(original: PlayedMove, fen: string) {
  const { uci, san } = original;
  const now = playUci(fen, uci);
  if (!now) {
    const reason = illegalReason(fen, uci.slice(0, 2), uci.slice(2, 4));
    return { blocked: [`${san} from the plan is no longer legal.`, reason].filter(Boolean).join(' ') };
  }
  const before = legalMoves(original.fenAfter);
  const replies = legalMoves(now.fenAfter);
  const take = replies.find((m) => m.slice(2, 4) === uci.slice(2, 4) && !before.includes(m));
  const change = san.endsWith('#') && !now.san.endsWith('#') ? `In the plan ${san} was checkmate. `
    : san.endsWith('+') && !/[+#]$/.test(now.san) ? 'The same move no longer gives check. ' : '';
  const only = change && replies.length === 1;
  const defence = take ?? (only ? replies[0] : undefined);
  const reply = defence ? readLine(now.fenAfter, [defence])[0] : undefined;
  let note = change.trim();
  if (reply) {
    const capture = reply.captured ? ` and take the ${reply.captured} on ${reply.capturedAt}` : '';
    note = `${change}${SIDE_NAMES[reply.side]} can now play ${reply.san}${capture}.`;
    if (only) note += ' That’s the only legal reply.';
  }
  return { now, note, reply };
}

/** Keep a shallow grade from sounding like praise when the very next
 * search found a forced mate that the previous search missed. */
export function missedMate({ checked, challenge }: PlanTest): string {
  for (const [i, m] of checked.entries()) {
    const reply = checked[i + 1]?.candidates[0] ?? (challenge?.index === i + 1 ? challenge.best : undefined);
    if (reply && (reply.score.mate ?? 0) > 0 && (m.playedScore.mate ?? 0) >= 0) {
      return `After ${m.san} the Engine spotted a forced mate for ${SIDE_NAMES[otherSide(m.side)]} starting with ${reply.san}. Its grade for ${m.san} missed that.`;
    }
  }
  return '';
}
