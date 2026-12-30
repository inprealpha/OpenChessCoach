// How far behind a side is once the captures and checks of a line are over, in words.
import type { GradedMove } from './analysis.ts';
import { piecesOf, SIDE_NAMES, type Side } from './chess.ts';
import { pieces, readLine, VALUE, worth, type LinePly } from './coach/explain.ts';
import { isSoundGrade, standing, winningChances } from './grader.ts';

type Role = keyof typeof VALUE;
/** From the biggest down. */
export const ROLES: readonly Role[] = ['queen', 'rook', 'bishop', 'knight', 'pawn'];

/** The moves of a line after which nothing is still to be taken back. */
export const quiet = (line: readonly LinePly[]): LinePly[] => line.filter((p, i) => !p.captured && !line[i + 1]?.captured);

/** The position once no piece is still to be taken back and no check to be answered. */
export const atRest = (fen: string, replies: readonly string[]): string | undefined => quiet(readLine(fen, replies)).find((p) => !p.san.endsWith('+'))?.fenAfter;

/** What `side` has less of than the other side, and more; since `before`, when it is given. */
function counted(side: Side, fen: string, before?: string): { short: Role[]; over: Role[]; by: number } {
  const short: Role[] = [];
  const over: Role[] = [];
  const lessOf = (role: Role, at: string) => piecesOf(at).filter((p) => p.role === role).reduce((n, p) => n + (p.color === side ? -1 : 1), 0);
  for (const role of ROLES) {
    const less = lessOf(role, fen) - (before ? lessOf(role, before) : 0);
    (less > 0 ? short : over).push(...Array<Role>(Math.abs(less)).fill(role));
  }
  // A bishop against a knight is an even trade.
  for (const [a, b] of [['bishop', 'knight'], ['knight', 'bishop']] as const) {
    while (short.includes(a) && over.includes(b)) {
      short.splice(short.indexOf(a), 1);
      over.splice(over.indexOf(b), 1);
    }
  }
  return { short, over, by: worth(short) - worth(over) };
}

/** By how many pawns' worth `side` is behind in a position; below 0 when it is ahead. */
export const behind = (side: Side, fen: string): number => counted(side, fen).by;

/** What `side` has less of than in `before`, and more, set against the other side; `by` how many pawns' worth. */
export const goneSince = (side: Side, before: string, after: string): ReturnType<typeof counted> => counted(side, after, before);

/** "a rook for a bishop". */
export const named = ({ short, over }: Pick<ReturnType<typeof counted>, 'short' | 'over'>): string => `${pieces(short)}${over.length ? ` for ${pieces(over)}` : ''}`;

/**
 * What a move costs, in words, once the captures and checks of the line after it are over. What was missing
 * before the move is not what it cost. Undefined where nothing goes, or where more than a pawn of it is won back.
 */
export function materialLost(side: Side, before: string, after: string, replies: readonly string[]): string | undefined {
  const still = quiet(readLine(after, replies));
  const rest = still.findIndex((p) => !p.san.endsWith('+'));
  const later = (rest < 0 ? [] : still.slice(rest)).map((p) => goneSince(side, before, p.fenAfter));
  const [gone] = later;
  return gone && Math.min(...later.map((l) => l.by)) >= Math.max(1, gone.by - 1) ? named(gone) : undefined;
}

/** How many half-moves of each line `goesAnyway` reads: a piece that goes later is another story. */
const GOES_BY = 6;

/** A piece that goes both after a move and after the best one. `check`: only after the first is it taken with check. */
export interface GoesAnyway {
  role: Role;
  check: boolean;
}

/** Whether what takes a piece at `i` is taken there itself, and is worth as much: that piece is traded, not lost. */
function wonBack(line: readonly LinePly[], i: number): boolean {
  const { captured, to } = line[i]!;
  const next = line.slice(i + 1).find((p) => p.from === to || p.capturedAt === to);
  return !!captured && !!next?.captured && next.capturedAt === to && VALUE[next.captured] >= VALUE[captured];
}

/**
 * The biggest piece that goes in `own`, the move played and the line after it, when the very same one goes in the
 * `best` line too, for nothing as good, and as much is lost there: that it goes is then not why the move fails.
 */
export function goesAnyway(side: Side, before: string, own: readonly string[], best: readonly string[]): GoesAnyway | undefined {
  const [mine, other] = [own, best].map((uci) => {
    const line = readLine(before, uci);
    const still = quiet(line);
    const rest = still.find((p) => !p.san.endsWith('+')) ?? still[0];
    const taken = line.slice(0, GOES_BY).flatMap((p, i) => (p.side === side || !p.captured ? [] : [{
      role: p.captured,
      // Where it stood before the line, should it have moved on the way.
      from: line.slice(0, i).reduceRight((at, q) => (q.side === side && q.to === at ? q.from : at), p.capturedAt!),
      check: p.san.endsWith('+'),
      traded: wonBack(line, i),
    }]));
    return { taken, gone: rest && goneSince(side, before, rest.fenAfter) };
  });
  const goes = mine?.taken.find((t) => t.role === mine.gone?.short[0]);
  const too = goes && other?.taken.find((t) => t.from === goes.from && !t.traded);
  return too && mine?.gone && other?.gone && mine.gone.by >= 1 && mine.gone.by - other.gone.by < 1 ? { role: goes.role, check: goes.check && !too.check } : undefined;
}

/** Whether the end of a line still leaves `side` with less than it had before the move: a pawn that never comes back, say. */
export function costs(side: Side, before: string, after: string, replies: readonly string[]): boolean {
  const last = readLine(after, replies).slice(-2);
  return last.length > 0 && last.every((p) => behind(side, p.fenAfter) > behind(side, before));
}

/** What `side` is short of in a position, whenever it went: "a rook down for a bishop". Less than `least` pawns' worth goes unsaid. For what a move costs, see `materialLost`. */
export function down(side: Side, fen: string, least = 2): string | undefined {
  const { short, over, by } = counted(side, fen);
  return by < least ? undefined : `${pieces(short)} down${over.length ? ` for ${pieces(over)}` : ''}`;
}

/** A piece for nothing, or a rook for a bishop: what a Player sees go. */
const GIVEN = 2;
/** The half-moves of a line after which the other side has just moved: what is gone after each of them stays gone. */
const AFTER_REPLIES = [1, 3, 5];

/** What `side` has lost since `before` after each of the other side's first replies in a line, but not halfway through a trade, and after those further `on`. */
function lostAfter(side: Side, before: string, after: string, replies: readonly string[]): { first: ReturnType<typeof counted>[]; on: ReturnType<typeof counted>[] } {
  const plies = readLine(after, replies);
  // One reply shows a piece taken, not whether it is won back.
  if (plies.length < AFTER_REPLIES[1]!) return { first: [], on: [] };
  const lost = (n: number) => (plies[n - 1] && !plies[n]?.captured ? [goneSince(side, before, plies[n - 1]!.fenAfter)] : []);
  const last = AFTER_REPLIES.at(-1)!;
  return { first: AFTER_REPLIES.flatMap(lost), on: plies.flatMap((_, i) => (i >= last && i % 2 === 0 ? lost(i + 1) : [])) };
}

/**
 * What a move gives away that the Engine's best move keeps: "a knight", or "a rook for a bishop". A Move
 * Grade doesn't tell: where the game is as good as won or lost, a piece hardly moves the winning
 * chances. `replies` is the Engine's line after the move.
 */
export function givesAway({ side, fenBefore, uci, candidates: [best] }: Pick<GradedMove, 'side' | 'fenBefore' | 'uci' | 'candidates'>, replies: readonly string[]): string | undefined {
  if (!best || best.uci === uci) return undefined;
  const [own, better] = [[uci, ...replies], best.pv].map(([first, ...rest]) => {
    const [move] = readLine(fenBefore, [first!]);
    return move ? lostAfter(side, fenBefore, move.fenAfter, rest) : { first: [], on: [] };
  }) as [ReturnType<typeof lostAfter>, ReturnType<typeof lostAfter>];
  if (!own.first.length || !better.first.length) return undefined;
  const least = own.first.reduce((a, b) => (b.by <= a.by ? b : a));
  if (least.by < GIVEN || least.by - Math.min(...better.first.slice(-2).map((l) => l.by)) < GIVEN) return undefined;
  // A fork or a check further on wins it back: that is what the piece was given for.
  if (own.on.some((l) => l.by < least.by - 1)) return undefined;
  return named(least);
}

/** What is said of a sound move that gives a piece away: "Nc6+ loses a knight. White was already far behind." */
export function soundButLoses(m: GradedMove, replies: readonly string[]): string | undefined {
  const given = isSoundGrade(m.grade) ? givesAway(m, replies) : undefined;
  // On the way to a forced mate a piece doesn't matter. And a pawn that becomes a queen is counted as one that
  // the other side lost, who may have had none: "Ke2 loses a queen for a pawn", said of a lone king.
  const promotes = readLine(m.fenAfter, replies).slice(0, AFTER_REPLIES.at(-1)).some((p) => p.promotion);
  if (!given || promotes || (m.playedScore.mate ?? 0) > 0) return undefined;
  // Why it is a good move all the same: `givesAway` has seen the best one.
  const [before, now] = [m.candidates[0]!.score, m.playedScore].map((s) => standing(winningChances(s)));
  const name = SIDE_NAMES[m.side];
  const why = before === 'losing' ? `${name} was already far behind.` : before === 'worse' ? `${name} was already worse.`
    : now === 'winning' ? `${name} is still far ahead.` : now === 'better' ? `${name} is still better.` : 'The game stays level.';
  return `${m.san} loses ${given}. ${why}`;
}

/**
 * What the Player gets for a queen that a move loses, "a queen for a rook": undefined where it keeps her, or the game
 * was lost before. Far ahead it costs so little that no Move Grade shows it, and a beginner wants to be told all the same.
 */
export function losesQueen(m: GradedMove, replies: readonly string[]): string | undefined {
  if (standing(winningChances(m.candidates[0]!.score)) === 'losing' || (m.playedScore.mate ?? 0) > 0) return undefined;
  // Theirs, and taken: a pawn that promotes on the other side counts as a queen less, too.
  const goes = readLine(m.fenAfter, replies).slice(0, AFTER_REPLIES.at(-1)).some((p) => p.side !== m.side && p.captured === 'queen');
  const given = goes ? givesAway(m, replies) : undefined;
  return given?.startsWith('a queen') ? given : undefined;
}
