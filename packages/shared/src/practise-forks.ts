// An Engine Game in which the Player practises forks: of the moves people of the opponent's level play, the
// opponent prefers one after which there is a fork on the board, for the Player to find or to stop. Without it
// 26 in 100 simulated games had a fork, with it 58, against an opponent as strong as before. What is
// here was set by that and by games read blind (PR description): moves fewer than one in 20 would play, or a piece that
// steps to the very square where it is forked, are what gave the opponent away.
import { attacks } from 'chessops/attacks';
import { makeSquare, parseSquare } from 'chessops/util';
import { isCheck, legalMoves, outcomeOf, playUci, positionFromFen } from './chess.ts';
import { loosePieces, VALUE } from './coach/explain.ts';
import type { EngineLine } from './engine.ts';
import { GRADE_THRESHOLDS, isBadGrade, isSoundGrade, winningChances, type MoveGrade } from './grader.ts';
import { ideaOf } from './ideas.ts';
import { DECIDED } from './key-moments.ts';
import { nullMoveFen } from './threat.ts';

/** How likely a move must be for somebody of the opponent's rating. */
const NATURAL = 0.05;
/** After so many forks the opponent plays on as always. */
export const ENOUGH_FORKS = 3;
/** Looking one move further ahead: from which move on, how many of the opponent's moves, and how many answers to each. */
const AHEAD = { fromPly: 6, moves: 6, answers: 2 };
/** The weight of a move that leads to no fork, beside 1 for one that surely does: the opponent stays free. */
const OTHERWISE = 0.02;
/** Once the Player stands this badly, a fork saves nothing. */
const LOST = -0.7;

/** A fork on the board when it is the Player's turn. */
export interface Fork {
  whose: 'yours' | 'theirs';
  /** The forking move: the Player's to play, or the opponent's to stop. */
  uci: string;
}

/** The Engine's best line in a position, from a quick search. */
export type QuickLine = (fen: string) => Promise<EngineLine | undefined>;

const isFork = (fen: string, { pv, score }: EngineLine): boolean => ['fork', 'knight-fork'].includes(ideaOf(fen, pv, score) ?? '');

/** The fork the side to move can play or has to stop. */
export async function forkIn(fen: string, line: QuickLine): Promise<Fork | undefined> {
  const now = outcomeOf(fen) ? undefined : await line(fen);
  if (!now?.pv[0]) return undefined;
  const chances = winningChances(now.score);
  if (chances <= LOST || chances >= DECIDED) return undefined;
  if (isFork(fen, now)) return { whose: 'yours', uci: now.pv[0] };
  const passed = isCheck(fen) ? undefined : nullMoveFen(fen);
  const then = passed && !outcomeOf(passed) ? await line(passed) : undefined;
  if (!passed || !then?.pv[0] || !isFork(passed, then)) return undefined;
  return chances + winningChances(then.score) >= GRADE_THRESHOLDS.Mistake ? { whose: 'theirs', uci: then.pv[0] } : undefined;
}

type Board = ReturnType<typeof positionFromFen>['board'];

/** What the piece on `from` attacks from `to`, pawns left out. */
function attackedFrom(board: Board, from: string, to: string): string[] {
  const by = board.get(parseSquare(from) as number)!;
  return [...attacks(by, parseSquare(to) as number, board.occupied)].filter((s) => {
    const piece = board.get(s);
    return piece && piece.color !== by.color && piece.role !== 'pawn';
  }).map((s) => makeSquare(s));
}

/** Whether a piece of the side to move could safely attack two worthwhile pieces at once. By the board alone, so it is quick, and only a guess. */
export function forkNear(fen: string): boolean {
  const { board } = positionFromFen(fen);
  const role = (square: string) => board.get(parseSquare(square) as number)!.role;
  return legalMoves(fen).some((uci) => {
    const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
    if (role(from) === 'king') return false;
    const hit = attackedFrom(board, from, to);
    if (hit.length < 2) return false;
    const loose = new Set(loosePieces(playUci(fen, uci)!.fenAfter).map((l) => l.piece.square));
    return !loose.has(to) && hit.filter((s) => role(s) === 'king' || VALUE[role(s)] > VALUE[role(from)] || loose.has(s)).length >= 2;
  });
}

export interface OpponentsTurn {
  fen: string;
  /** How many moves have been played. */
  ply: number;
  /** How likely each move is, the likeliest first. */
  chances: ReadonlyMap<string, number>;
  /** The same after more moves. */
  chancesAfter: (moves: readonly string[]) => Promise<ReadonlyMap<string, number> | undefined>;
  line: QuickLine;
}

/** The moves to draw from to bring a fork about, with their chances. Undefined where no likely move does: then the opponent plays as always. */
export async function towardsAFork({ fen, ply, chances, chancesAfter, line }: OpponentsTurn): Promise<ReadonlyMap<string, number> | undefined> {
  const natural = [...chances].filter(([, p]) => p >= NATURAL).map(([uci, p]) => ({ uci, p, after: playUci(fen, uci)!.fenAfter })).filter((m) => !outcomeOf(m.after));
  const now = new Map<string, number>();
  for (const { uci, p, after } of natural) {
    const fork = await forkIn(after, line);
    if (!fork) continue;
    const walksInto = fork.whose === 'yours' && attackedFrom(positionFromFen(after).board, fork.uci.slice(0, 2), fork.uci.slice(2, 4)).includes(uci.slice(2, 4));
    if (!walksInto) now.set(uci, p);
  }
  if (now.size) return now;
  if (ply < AHEAD.fromPly || natural.length < 2) return undefined;
  const later = new Map<string, number>();
  for (const { uci, p, after } of natural.slice(0, AHEAD.moves)) {
    let near = 0;
    for (const [answer, likely] of [...(await chancesAfter([uci])) ?? []].slice(0, AHEAD.answers)) {
      const next = playUci(after, answer)!.fenAfter;
      if (outcomeOf(next)) continue;
      const theirs = [...(await chancesAfter([uci, answer])) ?? []].filter(([, q]) => q >= NATURAL);
      if (theirs.some(([then]) => nearAfter(playUci(next, then)!.fenAfter))) near += likely;
    }
    later.set(uci, p * (OTHERWISE + near));
  }
  return later;
}

function nearAfter(fen: string): boolean {
  const passed = isCheck(fen) ? undefined : nullMoveFen(fen);
  return forkNear(fen) || (passed !== undefined && forkNear(passed));
}

/**
 * What became of a fork, by the Player's move and its Move Grade. `other`: they passed it up for something as good.
 * A move that is a mistake allowed the opponent's fork only where that is their best `reply` to it. `unrelated`: it was one for another reason.
 * Undefined where the deeper look says that there was none: the Engine's grade is the one that counts.
 */
export function whatBecameOf({ whose, uci }: Fork, played: string, grade: MoveGrade | undefined, reply: string | undefined): 'played' | 'missed' | 'other' | 'stopped' | 'allowed' | 'unrelated' | undefined {
  if (!grade) return undefined;
  if (whose === 'theirs') {
    if (!isBadGrade(grade)) return 'stopped';
    return reply === undefined ? undefined : reply === uci ? 'allowed' : 'unrelated';
  }
  if (played === uci) return isBadGrade(grade) ? undefined : 'played';
  return isSoundGrade(grade) ? 'other' : 'missed';
}
