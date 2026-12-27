// A Review's overview of the whole game: the facts its brief is built from, and where
// its text names the game's moves, so the screen can link each one to its place in the game and
// the desktop can tell which moves the overview named.
import type { GradedMove } from './analysis.ts';
import { moveLabel, type Side } from './chess.ts';
import type { GameFacts, GameMoveFact } from './coach/types.ts';
import type { Score } from './engine.ts';
import { GRADE_THRESHOLDS, isSoundGrade, standing, winningChances, type Standing } from './grader.ts';
import { pickStandouts } from './key-moments.ts';
import { finishedScore, scoreAfterPly, type PositionScore } from './position-score.ts';
import type { GameDetail, OverviewMove, Review } from './protocol.ts';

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

/**
 * How the Player stands as the game goes on. A line between two standings is thin: where the Engine's
 * number crosses it by less than an Inaccuracy, nothing happened that a story should tell.
 */
function teller(playerSide: Side): (at: PositionScore, settled?: Standing) => Standing {
  let told: { standing: Standing; chances: number } | undefined;
  return (at, settled) => {
    const chances = chancesOf(at, playerSide);
    if (settled) told = { standing: settled, chances };
    else if (!told || Math.abs(chances - told.chances) >= GRADE_THRESHOLDS.Inaccuracy) told = { standing: standing(chances), chances };
    return told.standing;
  };
}

function moveFact(m: GradedMove, stands: ReturnType<typeof teller>, settled?: Standing): GameMoveFact {
  const fact = { ply: m.ply, side: m.side, uci: m.uci, san: m.san, label: moveLabel(m.fenBefore, m.san), grade: m.grade };
  const best = m.candidates[0];
  if (!best) return fact;
  const at = (score: Score) => ({ score, pov: m.side });
  return { ...fact, stood: { before: stands(at(best.score)), after: stands(at(m.playedScore), settled) } };
}

/** How a game's record says that somebody ran out of time or left, and what the summary of such a game opens with. */
const STOPPED: readonly [RegExp, string][] = [
  [/^\[Termination "(?:Time forfeit|.* won on time)"\]/im, 'You were winning when your time ran out.'],
  [/^\[Termination ".* won - game abandoned"\]/im, 'You were winning when you left the game or lost the connection.'],
];

/**
 * What to say of a game the Player lost on time, or by leaving it, in a position the Engine calls winning for
 * them, about three pawns up or more: before the last move as well as after it, since one blunder by an opponent
 * who is ahead doesn't make it a won game. Undefined for any other game.
 */
export function lostWhileWinning(game: Pick<GameDetail, 'pgn'>, review: Pick<Review, 'result' | 'playerSide' | 'moves'>): string | undefined {
  if (review.result !== (review.playerSide === 'white' ? '0-1' : '1-0')) return undefined;
  const winning = [1, 0].every((back) => {
    const at = scoreAfterPly(review.moves, review.moves.length - back);
    return !!at && standingOf(at, review.playerSide) === 'winning';
  });
  return winning ? STOPPED.find(([how]) => how.test(game.pgn))?.[1] : undefined;
}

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

/** The whole game for the overview's brief, from the Review's own graded moves. No move's full analysis. */
export function gameFacts(game: Pick<GameDetail, 'opening' | 'result' | 'playerSide'>, graded: readonly GradedMove[], moments: readonly GradedMove[]): GameFacts {
  const last = graded.at(-1);
  const at = last && !finishedScore(last.fenAfter) ? scoreAfterPly(graded, graded.length) : null;
  const moves = [...moments.map((move) => ({ move, only: false })), ...pickStandouts(graded, new Set(moments.map((m) => m.ply)))];
  const settling = settlingMove(graded);
  if (settling && !moves.some(({ move }) => move === settling)) moves.push({ move: settling, only: false });
  const final = scoreAfterPly(graded, graded.length);
  const stands = teller(game.playerSide);
  const told = moves.sort((a, b) => a.move.ply - b.move.ply)
    .map(({ move, only }) => ({ ...moveFact(move, stands, move === settling && final ? standingOf(final, game.playerSide) : undefined), only }));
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
