// A Review's overview of the whole game: the facts its brief is built from, and where
// its text names the game's moves, so the screen can link each one to its place in the game and
// the desktop can tell which moves the overview named.
import type { GradedMove } from './analysis.ts';
import { moveLabel, outcomeOfLine, type Outcome, type Side } from './chess.ts';
import type { GameFacts, GameMoveFact } from './coach/types.ts';
import { GRADE_THRESHOLDS, isBadGrade, isSoundGrade, standing, winningChances, type Standing } from './grader.ts';
import { DECIDED, pickStandouts } from './key-moments.ts';
import { finishedScore, scoreAfterPly, type PositionScore } from './position-score.ts';
import type { GameDetail, OverviewMove, Review } from './protocol.ts';
import { standingShown, winningChancesFor } from './winning-chances.ts';

/** A piece of an overview's text: words, or a move of the game it names. */
export type OverviewSegment = { text: string; move?: OverviewMove };

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The move's SAN as a word of its own, its check or mate sign optional: the Coach may leave it off.
 * Nothing may follow that would make it a longer move: O-O is not the start of O-O-O.
 */
function sanPattern(san: string): string {
  return `${escaped(san.replace(/[+#]$/, ''))}[+#]?(?![\\w+#=-])`;
}

/** The move with its number, as a scoresheet writes it, with or without the space: "11. Bxf7+", "24… Nxf2", "24...Nxf2". */
function numberedPattern(move: OverviewMove): RegExp {
  // From the label, not the ply: a game set up from a position starts at its own move number.
  const number = /^\d+/.exec(move.label)?.[0] ?? '';
  const dots = move.side === 'white' ? '\\.' : '(?:…|\\.\\.\\.|\\. ?\\.\\.\\.)';
  return new RegExp(`(?<![\\w.])${number}${dots} ?${sanPattern(move.san)}`, 'g');
}

/**
 * Splits an overview's text at the moves of the game it names, each found by its number and SAN
 * ("24… Nxf2", also "24...Nxf2"). A SAN alone is never linked: it may be a key moment's better
 * move, which the game didn't play, or the same SAN played at another point of the game.
 */
export function overviewSegments(text: string, moves: readonly OverviewMove[]): OverviewSegment[] {
  const found: { start: number; end: number; move: OverviewMove }[] = [];
  const overlaps = (start: number, end: number) => found.some((f) => start < f.end && f.start < end);
  for (const move of moves) {
    for (const m of text.matchAll(numberedPattern(move))) {
      if (!overlaps(m.index, m.index + m[0].length)) found.push({ start: m.index, end: m.index + m[0].length, move });
    }
  }
  found.sort((a, b) => a.start - b.start);
  const out: OverviewSegment[] = [];
  let at = 0;
  for (const f of found) {
    if (f.start > at) out.push({ text: text.slice(at, f.start) });
    out.push({ text: text.slice(f.start, f.end), move: f.move });
    at = f.end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

const chancesOf = ({ score, pov }: PositionScore, side: Side): number => (pov === side ? 1 : -1) * winningChances(score);
const standingOf = (at: PositionScore, side: Side): Standing => standing(chancesOf(at, side));

/** By how many of 100 the number has to move before a story tells of it. */
const TELLS = 100 * GRADE_THRESHOLDS.Inaccuracy / 2;

/**
 * How the Player stands as the game goes on, by the numbers they read beside its moves. A line between two standings is
 * thin: where the number crosses it by less than `TELLS`, nothing happened that a story should tell.
 */
function teller(playerSide: Side, rating: number): (at: PositionScore) => Standing {
  let told: { standing: Standing; percent: number } | undefined;
  return ({ score, pov, before }) => {
    const chances = winningChancesFor(score, pov, playerSide, { rating, before });
    if (!told || Math.abs(chances.percent - told.percent) >= TELLS) told = { standing: standingShown(chances), percent: chances.percent };
    return told.standing;
  };
}

function moveFact(m: GradedMove, stands: ReturnType<typeof teller>): GameMoveFact {
  const fact = { ply: m.ply, side: m.side, uci: m.uci, san: m.san, label: moveLabel(m.fenBefore, m.san), grade: m.grade };
  const [best] = m.candidates;
  const after = scoreAfterPly([m], 1);
  return best && after ? { ...fact, stood: { before: stands({ score: best.score, pov: m.side }), after: stands(after) } } : fact;
}

/** How a game's record says that somebody ran out of time or left, and what the summary of such a game opens with. */
const OUT_OF_TIME = /^\[Termination "(?:Time forfeit|.* won on time|Game drawn by timeout vs insufficient material)"\]/im;
/** Whether a game ended because somebody's time ran out, in a draw too. */
export const outOfTime = (pgn: string): boolean => OUT_OF_TIME.test(pgn);
const LEFT = /^\[Termination ".* won - game abandoned"\]/im;

/** How a winning game came to nothing: `text` for the Player, and whether a move did it, which the Review then shows. */
export interface WinLost {
  text: string;
  byMove: boolean;
}

/**
 * What to say of a game the Player didn't win from a position the Engine calls winning for them, about three
 * pawns up or more: lost on time or by leaving it, or drawn. Where no move did it, they stood so before the
 * last move as well as after it, since one blunder by an opponent who is ahead doesn't make it a won game.
 * Undefined for any other game.
 */
export function wonButNotWon(game: Pick<GameDetail, 'pgn'>, review: Pick<Review, 'result' | 'playerSide' | 'moves'>): WinLost | undefined {
  const { moves, playerSide, result } = review;
  const drawn = result === '1/2-1/2';
  if (!drawn && result !== (playerSide === 'white' ? '0-1' : '1-0')) return undefined;
  const end = drawn && moves[0] ? outcomeOfLine(moves[0].fenBefore, moves) : undefined;
  if (end && end.reason !== 'checkmate') {
    // Often the last move only finishes what the one before it threw away.
    const winning = moves.filter((m) => m.side === playerSide).slice(-2).some(({ candidates: [best] }) => best && standing(winningChances(best.score)) === 'winning');
    return winning ? { text: DRAWN[end.reason], byMove: true } : undefined;
  }
  const winning = [1, 0].every((back) => {
    const at = scoreAfterPly(moves, moves.length - back);
    return !!at && standingOf(at, playerSide) === 'winning';
  });
  if (!winning) return undefined;
  const timeOut = outOfTime(game.pgn);
  if (drawn) return { text: timeOut ? 'You were winning when your time ran out. It’s a draw because your opponent had too little left to checkmate you.' : 'You were winning when the game ended in a draw.', byMove: false };
  if (timeOut) return { text: 'You were winning when your time ran out.', byMove: false };
  return LEFT.test(game.pgn) ? { text: 'You were winning when you left the game or lost the connection.', byMove: false } : undefined;
}

const DRAWN: Record<Exclude<NonNullable<Outcome>['reason'], 'checkmate'>, string> = {
  repetition: 'You were winning, but the same position came up three times, which is a draw.',
  stalemate: 'You were winning, but the game ended in stalemate, which is a draw.',
  insufficient: 'You were winning, but then neither side had enough left to checkmate, which is a draw.',
  draw: 'You were winning, but fifty moves passed with no capture and no pawn move, which is a draw.',
};

/**
 * The move after which one side stood winning to the end. It may be only an Inaccuracy, the last of several. A sound
 * move wins nothing, though the Engine's number may cross the line on it: then it is the other side's last slip before it.
 */
function settlingMove(graded: readonly GradedMove[]): GradedMove | undefined {
  const at = (ply: number) => {
    const score = scoreAfterPly(graded, ply);
    return score && standingOf(score, 'white');
  };
  let ply = graded.length;
  const end = at(ply);
  if (end !== 'winning' && end !== 'losing') return undefined;
  while (at(ply) === end) ply--;
  const crossed = graded[ply];
  if (!crossed || !isSoundGrade(crossed.grade)) return crossed;
  const loser = end === 'winning' ? 'black' : 'white';
  const slip = graded.slice(0, ply).findLast((m) => m.side === loser && !isSoundGrade(m.grade));
  const near = slip && Math.abs(winningChances(slip.playedScore) + 0.5) < GRADE_THRESHOLDS.Inaccuracy;
  return near ? slip : crossed;
}

/**
 * What won the Player the game: the opponent's costliest Mistake or Blunder from where the Player stood winning to the
 * end, and the sound move that took the chance. The first is often a small one, and the piece is lost just after.
 * Undefined where the lead came bit by bit, the Player wasn't ahead at the end, or the clock won it.
 */
export function whatWonIt({ pgn }: Pick<GameDetail, 'pgn'>, { moves, playerSide, result }: Pick<Review, 'moves' | 'playerSide' | 'result'>): { slip: GradedMove; answer: GradedMove } | undefined {
  const settling = outOfTime(pgn) ? undefined : settlingMove(moves);
  const end = scoreAfterPly(moves, moves.length);
  if (!settling || settling.side === playerSide || result !== (playerSide === 'white' ? '1-0' : '0-1') || !end || standingOf(end, playerSide) !== 'winning') return undefined;
  const slip = moves.slice(moves.indexOf(settling)).filter((m) => m.side !== playerSide).reduce((a, b) => (b.winLoss > a.winLoss ? b : a));
  const before = scoreAfterPly(moves, moves.indexOf(slip));
  // Won already by then: no one move did it.
  if (!before || chancesOf(before, playerSide) >= DECIDED) return undefined;
  const answer = moves[moves.indexOf(slip) + 1];
  return answer && isBadGrade(slip.grade) && isSoundGrade(answer.grade) ? { slip, answer } : undefined;
}

/** From this many winning chances on, somebody who was losing is back in the game: a little worse at most. */
const BACK_IN = -0.2;

/**
 * How the Player lost a game twice: the move that lost it, the opponent's that let them back in, and the one that lost
 * it again, for good. The last time, where it went to and fro. Undefined for any other game, and where one of the three
 * came bit by bit: then no move did it.
 */
export function lostTwice({ moves, playerSide, result }: Pick<Review, 'moves' | 'playerSide' | 'result'>): { lost: GradedMove; back: GradedMove; again: GradedMove } | undefined {
  if (result !== (playerSide === 'white' ? '0-1' : '1-0')) return undefined;
  const stood = (ply: number) => {
    const at = scoreAfterPly(moves, ply);
    return at && chancesOf(at, playerSide);
  };
  const lostAfter = (ply: number) => standing(stood(ply) ?? 0) === 'losing';
  /** The last move before `end` of one side that did `what`, if it was a bad one. */
  const last = (end: number, mine: boolean, what: (m: GradedMove) => boolean): GradedMove | undefined => {
    const m = moves.slice(0, end).findLast((x) => (x.side === playerSide) === mine && what(x));
    return m && isBadGrade(m.grade) ? m : undefined;
  };
  const loses = (m: GradedMove) => lostAfter(m.ply) && !lostAfter(m.ply - 1);
  const again = lostAfter(moves.length) ? last(moves.length, true, loses) : undefined;
  if (!again || moves.slice(again.ply).some((m) => !lostAfter(m.ply)) || (stood(again.ply - 1) ?? -1) < BACK_IN) return undefined;
  const back = last(again.ply, false, (m) => lostAfter(m.ply - 1) && !lostAfter(m.ply));
  if (!back || (stood(back.ply) ?? -1) < BACK_IN) return undefined;
  const lost = last(back.ply, true, loses);
  return lost && { lost, back, again };
}

/** The whole game for the overview's brief, from the Review's own graded moves. No move's full analysis. `rating`: the Player's, on Lichess's scale. */
export function gameFacts(game: Pick<GameDetail, 'opening' | 'result' | 'playerSide'>, graded: readonly GradedMove[], moments: readonly GradedMove[], rating: number): GameFacts {
  const last = graded.at(-1);
  const at = last && !finishedScore(last.fenAfter) ? scoreAfterPly(graded, graded.length) : null;
  const moves = [...moments.map((move) => ({ move, only: false })), ...pickStandouts(graded, new Set(moments.map((m) => m.ply)))];
  const settling = settlingMove(graded);
  if (settling && !moves.some(({ move }) => move === settling)) moves.push({ move: settling, only: false });
  const stands = teller(game.playerSide, rating);
  const told = moves.sort((a, b) => a.move.ply - b.move.ply)
    .map(({ move, only }) => ({ ...moveFact(move, stands), only, ...(move === settling && isBadGrade(move.grade) ? { decided: true as const } : {}) }));
  return { opening: game.opening, result: game.result, ...(at ? { end: stands(at) } : {}), moves: told };
}

/**
 * The game's moves an overview names with their number, in game order: key moments and standout
 * moves. Any other move stays plain words.
 */
export function namedMoves(facts: GameFacts, text: string): OverviewMove[] {
  const all: OverviewMove[] = facts.moves.map((m) => ({ ply: m.ply, side: m.side, san: m.san, grade: m.grade, label: m.label }));
  const inText = new Set(overviewSegments(text, all).flatMap((s) => (s.move ? [s.move.ply] : [])));
  return all.filter((m) => inText.has(m.ply));
}
