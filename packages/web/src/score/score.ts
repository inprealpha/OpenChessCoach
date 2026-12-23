// The two views are projections of one saved Review. All percentages follow the
// player named in its heading, including after a flip or a move by the other side.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { moveNumberOf, outcomeOfLine, piecesOf, SIDE_NAMES, turnOf, type BoardPiece, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import { numberedMoves, type LineMove } from '@chess-coach/shared/engine-lines';
import type { MoveGrade } from '@chess-coach/shared/grader';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { scoreAfterCandidate, scoreAfterPly } from '@chess-coach/shared/position-score';
import type { GameDetail, KeyMoment, Review } from '@chess-coach/shared/protocol';
import { winningChancesFor, type WinningChances } from '@chess-coach/shared/winning-chances';
import type { BoardArrow } from '../lib/arrows.ts';
import { GRADE_LOOK } from '../lib/grades.ts';

export function notation(grade?: MoveGrade): string {
  return grade && grade !== 'Good' && grade !== 'Best' ? GRADE_LOOK[grade].symbol : '';
}

export function value(c: WinningChances, pawns = false): string {
  if (pawns) return c.evaluation;
  if (!c.mate) return c.short;
  return `${SIDE_NAMES[c.mate.winner]} ${c.mate.moves === 0 ? 'mates' : 'M' + c.mate.moves}`;
}

export function chances(review: Review, ply: number, side: Side): WinningChances | undefined {
  const at = scoreAfterPly(review.moves, ply);
  return at ? winningChancesFor(at.score, at.pov, side) : undefined;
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
  const options = move.candidates.map((c, i) => {
    const moves = line(c.pv);
    const { score, pov } = moves[0] && c.score.mate
      ? scoreAfterCandidate(move.side, moves[0].fenAfter, c.score)
      : { score: c.score, pov: move.side };
    return { moves, chances: winningChancesFor(score, pov, side), played: c.uci === move.uci, best: i === 0 };
  });
  if (!options.some((o) => o.played)) {
    const next = review.moves[move.ply];
    const rest = next?.fenBefore === move.fenAfter ? next.candidates[0]?.pv : undefined;
    options.push({
      moves: line([move.uci, ...rest ?? []]),
      chances: chances(review, move.ply, side) ?? winningChancesFor(move.playedScore, move.side, side),
      played: true,
      best: false,
    });
  }
  return options.filter((o) => o.moves.length);
}

/** A top reply in a fresh search can differ from the continuation
 * recorded during the Review. Only offer a comparison on the exact
 * branch that was checked, and only with two legal, different replies. */
export function checkedPair(moment: KeyMoment | undefined, move: PlayedMove | undefined, choices: Option[]) {
  if (!moment?.checkedReplies?.length || !move || move.fenBefore !== moment.fenBefore) return;
  const pv = choices.find((o) => o.moves[0]?.uci === move.uci)?.moves[1];
  if (pv?.fenBefore !== move.fenAfter) return;
  const different = moment.checkedReplies.find((pair) => pair.move === move.uci && pair.reply !== pv.uci);
  if (!different) return;
  const moves = [pv.uci, different.reply].map((uci) => numberedMoves(move.fenAfter, [uci])[0]);
  if (!moves[0] || !moves[1]) return;
  return [moves[0], moves[1]].map(({ uci, label }, i) => {
    const source = i === 0 ? 'Review line' : 'Coach’s check';
    const arrow: BoardArrow = {
      kind: i === 0 ? 'reply' : 'alt', from: uci.slice(0, 2), to: uci.slice(2, 4),
      label: `${source}, ${label}`,
    };
    const weaker = i === 0 && different.weaker?.uci === uci ? different.weaker.grade : undefined;
    return { uci, label, source, arrow, weaker };
  });
}

/** A suggestion is valid only on its exact branch. Matching a final
 * square alone could continue a completely different variation. */
export function continuation(options: Option[], moves: PlayedMove[]): LineMove | undefined {
  if (!moves.length) return;
  return options.find((o) => moves.every((m, i) => m.fenBefore === o.moves[i]?.fenBefore && m.uci === o.moves[i]?.uci))?.moves[moves.length];
}

export function gameInfo(game: GameDetail) {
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
  const date = new Date(game.date ?? '');
  const day = Number.isNaN(date.valueOf()) ? '' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const rating = (s?: string) => /^\d{1,5}$/.test(s ?? '') ? s : undefined;
  return {
    title: opening && opening !== '?' ? opening.split(':')[0] : 'Game review',
    opening, clock, date: day, result, event: h.Event === '?' ? '' : h.Event,
    code: /^[A-E][0-9]{2}$/.test(h.ECO ?? '') ? h.ECO : '',
    white: rating(h.WhiteElo), black: rating(h.BlackElo),
  };
}

const points = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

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
  const balance = piecesOf(fen).reduce((n, p) => n + (p.color === 'white' ? 1 : -1) * points[p.role], 0);
  const sorted = (list: typeof white) => list.sort((a, b) => points[a] - points[b]);
  return { white: sorted(white), black: sorted(black), balance };
}
