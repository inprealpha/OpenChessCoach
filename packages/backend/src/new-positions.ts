// Other people's positions, a set to choose among the Puzzles: new boards to look for danger on, near the
// Player's level, with a trap or without one. A Player below COMPARES_BELOW gets
// those with three moves to judge, and nothing else. They come graded by the desktop's Engine
// (data-prep/new-positions.ts, data-prep/three-moves.ts), and never count as the Player's mistakes.
import { gradeFromAnalyses } from '@chess-coach/shared/analysis';
import type { KnownMistake } from '@chess-coach/shared/chance-answer';
import { INITIAL_FEN, playLine, playUci, positionKey } from '@chess-coach/shared/chess';
import type { Analysis, Score } from '@chess-coach/shared/engine';
import { isBadGrade } from '@chess-coach/shared/grader';
import type { AnsweredMove } from '@chess-coach/shared/protocol';
import { COMPARES_BELOW } from '@chess-coach/shared/second-chance';

/** An Engine line as the file keeps it: its moves, and centipawns or "#3". One marked was looked at deeper (data-prep/amounts.ts), as the usual depth names too much. */
type Line = [pv: string, score: number | string, deeper?: 'deeper'];

export interface NewPosition {
  /** Players of about this rating played the game, on Lichess's scale. */
  level: number;
  position: string;
  /** The game up to the position, in UCI. */
  game: string;
  /** The Engine's lines there, best first. */
  best: Line[];
  /** The Mistake or Blunder those players make there most often, how many of them go wrong at all, and the Engine's line after it. */
  trap?: { uci: string; danger: number; after: Line };
  /** Three moves those players think of, each with the Engine's line after it, and after taking back where that line doesn't. None, two or all of them may lose something. */
  three?: { uci: string; after: Line; back?: string }[];
}

export interface OtherPosition {
  position: string;
  /** Each is from a game of its own; the Player's have numbers above 0. */
  game: number;
  level: number;
  moves: string[];
  /** The best move stands for the game's: nobody in particular went wrong here. */
  known: KnownMistake;
  three?: AnsweredMove[];
}

const isDeeper = (line: Line) => line[2] !== undefined;
const scoreOf = (kept: number | string): Score => (typeof kept === 'number' ? { cp: kept } : { mate: Number(kept.slice(1)) });
const analysis = (fen: string, lines: readonly Line[]): Analysis => ({ fen, depth: 0, lines: lines.flatMap(([pv, score]) => (pv ? [{ pv: pv.split(' '), score: scoreOf(score), depth: 0 }] : [])) });

/** Undefined when the app's grades have changed since and the trap is none any more. */
function read({ level, position, game, best, trap, three }: NewPosition, index: number): OtherPosition | undefined {
  const moves = game.split(' ');
  const fen = playLine(INITIAL_FEN, moves).at(-1)!.fenAfter;
  const before = analysis(fen, best);
  const ply = moves.length + 1;
  const [first] = before.lines;
  const known: KnownMistake = { ...gradeFromAnalyses(ply, first!.pv[0]!, before, undefined), replies: first!.pv.slice(1), level };
  const graded = ({ uci, after, back }: { uci: string; after: Line; back?: string }): AnsweredMove =>
    ({ move: { ...gradeFromAnalyses(ply, uci, before, analysis(playLine(fen, [uci])[0]!.fenAfter, [after])), candidates: [] }, replies: after[0].split(' ').filter(Boolean), ...(back ? { back: back.split(' ') } : {}) });
  const other = { position, game: -1 - index, level, moves, known, ...(three ? { three: three.map(graded) } : {}) };
  if (!trap) return other;
  const wrong = graded(trap);
  if (!isBadGrade(wrong.move.grade)) return undefined;
  return { ...other, known: { ...known, held: { danger: trap.danger, trap: wrong } } };
}

/** The nearest level first, each from its `start`th on and round. */
function nearest(list: readonly NewPosition[], rating: number, start: number): NewPosition[] {
  const far = (level: number) => Math.abs(level - rating);
  const levels = [...new Set(list.map((p) => p.level))].sort((a, b) => far(a) - far(b) || a - b);
  return levels.flatMap((level) => {
    const of = list.filter((p) => p.level === level);
    return of.map((_, i) => of[(i + start) % of.length]!);
  });
}

/** All there are. Each is read when it is first asked for: a Player meets a few a day. */
export class NewPositions {
  private readonly list: readonly NewPosition[];
  private readonly opened = new Map<string, OtherPosition | undefined>();
  private deeper: Map<string, readonly Line[]> | undefined;

  constructor(list: readonly NewPosition[]) {
    this.list = list;
  }

  /**
   * The first `count` for a rating, the nearest level first, without those that `skip` says yes to. Each level
   * begins at its `start`th and goes round: in one order for everybody, how hard the later ones happen to be
   * would look like Players getting better or worse.
   */
  near(rating: number, count: number, skip: (position: string) => boolean, start = 0): OtherPosition[] {
    const out: OtherPosition[] = [];
    for (const p of nearest(this.list.filter((p) => rating >= COMPARES_BELOW || p.three), rating, start)) {
      if (out.length >= count) break;
      const other = skip(p.position) ? undefined : this.open(p);
      if (other) out.push(other);
    }
    return out;
  }

  /** The first in the same order with a trap that `fits`. */
  trapNear(rating: number, start: number, fits: (position: string, trap: AnsweredMove) => boolean): OtherPosition | undefined {
    for (const p of nearest(this.list.filter((p) => p.trap), rating, start)) {
      const other = this.open(p);
      if (other?.known.held && fits(p.position, other.known.held.trap)) return other;
    }
    return undefined;
  }

  get(position: string): OtherPosition | undefined {
    const p = this.list.find((one) => one.position === position);
    return p && this.open(p);
  }

  private open(p: NewPosition): OtherPosition | undefined {
    if (!this.opened.has(p.position)) this.opened.set(p.position, read(p, this.list.indexOf(p)));
    return this.opened.get(p.position);
  }

  /** The lines at `fen` that were looked at deeper: there the desktop's Engine says these, not what it finds itself, and so does the Coach. */
  deeperLines(fen: string): Analysis['lines'] {
    this.deeper ??= new Map(this.list.flatMap(({ position, best, trap, three = [] }): [string, readonly Line[]][] => [
      ...(best.some(isDeeper) ? [[position, best] as [string, readonly Line[]]] : []),
      ...[...(trap ? [trap] : []), ...three].filter((m) => isDeeper(m.after)).map(({ uci, after }): [string, readonly Line[]] => [positionKey(playUci(`${position} 0 1`, uci)!.fenAfter), [after]]),
    ]));
    return analysis(fen, this.deeper.get(positionKey(fen)) ?? []).lines;
  }
}
