// The two views are projections of one saved Review. All percentages follow the
// player named in its heading, including after a flip or a move by the other side.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { moveNumberOf, otherSide, outcomeOf, outcomeOfLine, piecesOf, SIDE_NAMES, turnOf, type BoardPiece, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import { materialBalance, VALUE } from '@chess-coach/shared/coach/explain';
import { numberedMoves, type LineMove } from '@chess-coach/shared/engine-lines';
import type { MoveGrade } from '@chess-coach/shared/grader';
import { openingFamily } from '@chess-coach/shared/openings';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { afterMove, scoreAfterCandidate, scoreAfterPly } from '@chess-coach/shared/position-score';
import type { GameDetail, KeyMoment, Review } from '@chess-coach/shared/protocol';
import { clockText, gameTimes, ranOut, terminationOf } from '@chess-coach/shared/move-times';
import { wonButNotWon } from '@chess-coach/shared/overview';
import { couldBeSaved, endFor, resignation } from '@chess-coach/shared/resigning';
import { winningChancesFor, type WinningChances } from '@chess-coach/shared/winning-chances';
import { cost, openingMoment } from '../lib/coach-parts.ts';
import { dayInWords } from '../lib/day-played.ts';
import { GRADE_LOOK } from '../lib/grades.ts';
import { profile } from '../lib/profile.svelte.ts';

export function notation(grade?: MoveGrade): string {
  return grade && grade !== 'Good' && grade !== 'Best' ? GRADE_LOOK[grade].symbol : '';
}

/** What a move comes to. A mate has no count: the words beside it count from before the move ("misses mate in 3"), so a count from after it, one less, reads like a contradiction. */
export function value(c: WinningChances): string {
  return c.mate ? `${SIDE_NAMES[c.mate.winner]} mates` : c.short;
}

/** The same, for a screen reader. */
export function valueSpoken(c: WinningChances): string {
  return c.mate ? value(c) : c.text;
}

/** What one of the Engine's lines comes to: the count tells one mate from another. */
export function valueOfLine(c: WinningChances, pawns = false): string {
  if (pawns) return c.evaluation;
  return c.mate?.moves ? `${SIDE_NAMES[c.mate.winner]} M${c.mate.moves}` : value(c);
}

export function chances(review: Review, ply: number, side: Side): WinningChances | undefined {
  const at = scoreAfterPly(review.moves, ply);
  return at ? winningChancesFor(at.score, at.pov, side, { rating: profile.lichessRating, before: at.before }) : undefined;
}

/** Under this share of Winning Chances a game is called lost. Above it, some still save such a game. */
const LOST = 15;

/** What to say of a game the Player resigned: whether it was lost by then, which they ask themselves. */
export function resignedWith(game: GameDetail, review: Review): string | undefined {
  const how = resignation(game, review);
  const left = how && chances(review, review.moves.length, game.playerSide);
  if (!left) return undefined;
  if (how === 'early') return `You resigned, but your winning chances were still ${left.short}.`;
  if (left.mate) return `The game was lost when you resigned: ${left.short}.`;
  return `${left.percent < LOST ? 'The game was lost' : 'You were losing'} when you resigned: your winning chances were ${left.short}.`;
}

/**
 * What to say of a game the Player lost on time: how they stood, which tells the clock's share from the board's, and the
 * opponent's clock. Three such losses in four aren't from a winning position, and the Review said nothing of the clock then.
 */
export function ranOutWith(game: GameDetail, review: Review): string | undefined {
  const { playerSide: side, moves } = review;
  const times = gameTimes(game.pgn);
  const score = endFor(moves, side);
  const left = chances(review, moves.length, side);
  if (score === undefined || !left || review.result !== (side === 'white' ? '0-1' : '1-0') || !ranOut(terminationOf(game.pgn), times, side)) return undefined;
  const stood = wonButNotWon(game, review)?.text
    ?? (couldBeSaved(score) ? `Your time ran out, but your winning chances were still ${left.short}.` : 'You were already losing when your time ran out.');
  const theirs = times?.end[otherSide(side)];
  return theirs === undefined ? stood : `${stood} Your opponent had ${clockText(theirs)} left.`;
}

/** The mover's Winning Chances with the best move and after the one played: a mistake never raises them. */
export function change(review: Review, ply: number): [WinningChances | undefined, WinningChances | undefined] {
  const m = review.moves[ply - 1];
  const best = m?.candidates[0];
  if (!best) return [undefined, undefined];
  return [winningChancesFor(best.score, m.side, m.side, { rating: profile.lichessRating }), chances(review, ply, m.side)];
}

/**
 * The opening moment, where it may be called the worst of several. The desktop chooses by what a move costs against people,
 * and the grade by best play. So no other may have lost more, by the grade or by the numbers the Player reads beside it.
 */
export function worstMoment(review: Review): KeyMoment | undefined {
  const opening = openingMoment(review);
  if (!opening || review.moments.length < 2) return undefined;
  const lost = ({ ply }: KeyMoment) => {
    const [before, after] = change(review, ply);
    return before && after ? Math.round(before.percent) - Math.round(after.percent) : 0;
  };
  return review.moments.every((m) => cost(review, m) <= cost(review, opening) && lost(m) <= lost(opening)) ? opening : undefined;
}

/** A move of the game, with its grade once the Review has one. */
export interface ScoreMove extends PlayedMove {
  ply: number;
  grade?: MoveGrade;
}

export interface ScoreRow {
  number: number;
  white?: ScoreMove;
  black?: ScoreMove;
}

/** The whole game: before its Review is made, and after the last move an older Review graded, moves have no grade. */
export function scoreMoves(moves: readonly PlayedMove[], review: Review): ScoreMove[] {
  return moves.map((move, i) => ({ ...move, ply: i + 1, grade: review.moves[i]?.grade }));
}

export function scoreRows(moves: readonly ScoreMove[]): ScoreRow[] {
  const rows: ScoreRow[] = [];
  for (const move of moves) {
    const number = moveNumberOf(move.fenBefore);
    const last = rows.at(-1);
    if (last && last.number === number) last[turnOf(move.fenBefore)] = move;
    else rows.push({ number, [turnOf(move.fenBefore)]: move });
  }
  return rows;
}

export interface Option {
  moves: LineMove[];
  chances: WinningChances;
  played: boolean;
  best: boolean;
}

/** Every line starts at the same position. The played move can be outside
 * the five candidates. Then the next saved position supplies the reply.
 * Never pass off the next move in the actual game as an Engine move. */
export function options(review: Review, move: GradedMove, side: Side): Option[] {
  // A saved principal variation can run past a repeat in the actual game.
  // Keep the final move, never a continuation after it.
  const prefix = review.moves.slice(0, move.ply - 1);
  const start = prefix[0]?.fenBefore ?? move.fenBefore;
  function line(pv: string[]): LineMove[] {
    const branch = numberedMoves(move.fenBefore, pv);
    const history: PlayedMove[] = [...prefix];
    for (const [i, item] of branch.entries()) {
      history.push(item);
      if (outcomeOfLine(start, history)) return branch.slice(0, i + 1);
    }
    return branch;
  }
  const { lichessRating: rating } = profile;
  const had = move.candidates[0]?.score;
  /** Nothing is better than a mate already on the board, whatever other mate the Engine names first. */
  const mates = outcomeOf(move.fenAfter)?.reason === 'checkmate';
  const options = move.candidates.flatMap((c, i): Option[] => {
    const moves = line(c.pv);
    const first = moves[0]?.fenAfter;
    if (!first) return [];
    const { score, pov, before } = afterMove(c.score.mate ? scoreAfterCandidate(move.side, first, c.score) : { score: c.score, pov: move.side }, first, move.side, had);
    return [{ moves, chances: winningChancesFor(score, pov, side, { rating, before }), played: c.uci === move.uci, best: mates ? c.uci === move.uci : i === 0 }];
  });
  if (!options.some((o) => o.played)) {
    const next = review.moves[move.ply];
    const rest = next?.fenBefore === move.fenAfter ? next.candidates[0]?.pv : undefined;
    options.push({
      moves: line([move.uci, ...rest ?? []]),
      chances: chances(review, move.ply, side) ?? winningChancesFor(move.playedScore, move.side, side, { rating, before: had }),
      played: true,
      best: mates,
    });
  }
  return options.filter((o) => o.moves.length);
}

/** A suggestion is valid only on its exact branch. Matching a final
 * square alone could continue a completely different variation. */
export function continuation(options: Option[], moves: PlayedMove[]): LineMove | undefined {
  if (!moves.length) return;
  return options.find((o) => moves.every((m, i) => m.fenBefore === o.moves[i]?.fenBefore && m.uci === o.moves[i]?.uci))?.moves[moves.length];
}

/** `openings`: whether the Player knows openings by name. Their game is then headed by its opening, else by who it was against. */
export function gameInfo(game: GameDetail, openings: boolean) {
  let h: Record<string, string> = {};
  try {
    h = parseSinglePgn(game.pgn).headers;
  } catch {
    // Older records may have no PGN. Their saved moves are still playable.
  }
  const time = /^(\d+)(?:\+(\d+))?$/.exec(h.TimeControl ?? '');
  const seconds = Number(time?.[1]);
  const clock = time ? `${Math.floor(seconds / 60)}${seconds % 60 ? ':' + String(seconds % 60).padStart(2, '0') : ''}${time[2] ? '+' + time[2] : ''}` : '';
  const opening = game.opening || h.Opening;
  const result = game.result === '1/2-1/2' ? '½–½' : game.result.replace('-', '–');
  const day = game.date ? dayInWords(game.date) : '';
  const rating = (s?: string) => /^\d{1,5}$/.test(s ?? '') ? s : undefined;
  return {
    title: openings && opening && opening !== '?' ? openingFamily(opening) : `Against ${game.source === 'engine' ? 'the Engine' : game.opponent}`,
    /** The title is no opening: beside the players' names it says nothing new. */
    onlyNames: !(openings && opening && opening !== '?'),
    opening, clock, date: day, result, event: h.Event === '?' ? '' : h.Event,
    code: openings && /^[A-E][0-9]{2}$/.test(h.ECO ?? '') ? h.ECO : '',
    white: rating(h.WhiteElo), black: rating(h.BlackElo),
  };
}

/** List actual captures, not gaps in a normal starting army. Promotions
 * and a setup that began with unequal material make those different. */
export function material(history: PlayedMove[], fen: string) {
  const white: BoardPiece['role'][] = [];
  const black: BoardPiece['role'][] = [];
  for (const m of history) {
    if (!m.san.includes('x')) continue;
    const captured = piecesOf(m.fenBefore).find((p) => p.square === m.uci.slice(2, 4));
    (turnOf(m.fenBefore) === 'white' ? white : black).push(captured?.role ?? 'pawn'); // en passant
  }
  const balance = materialBalance(fen, 'white');
  const sorted = (list: typeof white) => list.sort((a, b) => VALUE[a] - VALUE[b]);
  return { white: sorted(white), black: sorted(black), balance };
}
