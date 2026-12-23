// A variation: moves the Player tries on a board that shows a position to learn from (a Review, a
// finished Lesson, a solved Puzzle, a finished Engine Game, the Board after stepping back), on a
// line of its own that never changes the game's. It branches from one position of the game, and
// Back to the game drops it. The browser's Engine grades each of its moves on screen, as it does in
// play (ADR 0007); a Why Question about one sends only the moves, and the desktop's Engine works
// out the Coach's facts. A variation started during an Engine Game waits for Analyze before it is
// graded: until then the Engine's searches are the game's own.
import type { GameSoFar, GradedMove } from '@chess-coach/shared/analysis';
import { outcomeOf, outcomeOfLine, playUci, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import type { MoveGrade } from '@chess-coach/shared/grader';
import { analyseMove } from './engine/engine.svelte.ts';
import { Line } from './game.svelte.ts';
import { gradeMark, type GradeMark } from './grades.ts';

/** Where a step button goes. */
export type Step = 'first' | 'previous' | 'next' | 'last';

/** Steps a line: the start, one move back or on, or its end. */
export function stepLine(line: Line, where: Step, first = 0): void {
  line.goTo({ first, previous: Math.max(first, line.cursor - 1), next: line.cursor + 1, last: line.moves.length }[where]);
}

/** The step of a line that shows `fen`, to go back to the position a question was asked in. */
export function stepShowing(line: Line, fen: string): number | undefined {
  if (line.startFen === fen) return 0;
  const at = line.moves.findIndex((m) => m.fenAfter === fen);
  return at < 0 ? undefined : at + 1;
}

/** What a Why Question about the position shown in a variation asks: its last move, or the position itself at its start. */
export interface VariationQuestion {
  fen: string;
  recentMoves: string[];
  moveUci?: string;
  /** What the Coach panel shows the Player asked, when they typed nothing. */
  label: string;
}

interface BranchPoint {
  cursor: number;
  fen: string;
  analyzeLater?: boolean;
  history?: GameSoFar;
  /** The side the Player tries moves for, when it isn't the one to move first. */
  side?: Side;
}

type TrialMove = GradedMove & { replyUci?: string };

export class Variation {
  /** The game's cursor the variation branches from (its moves start in that position); null while the board shows the game. */
  from = $state<number | null>(null);
  readonly line = new Line();
  /** The side the Player tries moves for: the one to move where it branched, unless told otherwise. */
  side = $state<Side>('white');
  /** The browser Engine's Move Grade of each of the variation's moves: null where it can't have one (the Engine failed, or the game was over). */
  graded = $state<(TrialMove | null | undefined)[]>([]);
  /** Whether the browser's Engine grades the variation's moves: from its first move, or only once `analyze` is called. */
  analyzed = $state(true);
  /** Counts the variations started and dropped, so a Move Grade for one already gone is dropped too. */
  #runs = 0;
  /** History up to the branch, when supplied. A FEN alone can't show a repeated position. */
  #history: GameSoFar | undefined;

  get active(): boolean {
    return this.from !== null;
  }

  /** The position the variation shows. */
  get fen(): string {
    return this.line.fen;
  }

  get grades(): (MoveGrade | undefined)[] {
    return this.graded.map((g) => g?.grade);
  }

  /** The Move Grade of the variation's move that reached the position shown, on the square it landed on. */
  get mark(): GradeMark | undefined {
    return gradeMark(this.line.lastMove, this.grades[this.line.cursor - 1]);
  }

  /** The Move Grade of the move that reached the position shown: undefined while it is coming, null when none will. */
  get shownGrade(): TrialMove | null | undefined {
    return this.graded[this.line.cursor - 1];
  }

  /**
   * Where the game steps to when `uci` is the game's own next move from the position on the board,
   * as on Lichess: from the game's position `at`, or from the variation's first position, which is
   * the game's where it branched. Null when the move starts or carries on a variation instead.
   */
  gameStep(uci: string, game: readonly PlayedMove[], at: number): number | null {
    if (this.from !== null && this.line.cursor > 0) return null;
    const from = this.from ?? at;
    return game[from]?.uci === uci ? from + 1 : null;
  }

  /** Start with an unmarked position. No grading or reply until a piece moves. */
  begin(at: BranchPoint): void {
    this.#runs++;
    this.#history = at.history;
    this.from = at.cursor;
    this.side = at.side ?? turnOf(at.fen);
    this.line.reset(at.fen);
    this.graded = [];
    this.analyzed = !at.analyzeLater;
  }

  /**
   * Plays a move on the board. Away from a variation it starts one in the game's position `at`,
   * graded from its first move unless `at.analyzeLater` keeps the grades for `analyze`; in one, it
   * plays from the position shown, stepping forward where the variation already has that move, as
   * on Lichess, and otherwise replacing the variation's later moves (never the game's).
   */
  play(uci: string, at: BranchPoint): PlayedMove | undefined {
    if (this.from === null) {
      if (!playUci(at.fen, uci)) return undefined;
      this.begin(at);
    } else if (this.line.moves[this.line.cursor]?.uci === uci) {
      this.line.forward();
      return this.line.lastMove;
    }
    const index = this.line.cursor;
    const m = this.line.play(uci);
    if (!m) return undefined;
    this.graded = this.graded.slice(0, index);
    if (this.analyzed) this.#grade(index);
    return m;
  }

  /** Grades the variation's moves so far, and every move played on it from now on. */
  analyze(): void {
    if (this.from === null || this.analyzed) return;
    this.analyzed = true;
    this.line.moves.forEach((_, index) => this.#grade(index));
  }

  /** A Why Question about the position shown: the game's moves up to the branch, then the variation's, and the move that reached it. */
  question(game: readonly PlayedMove[]): VariationQuestion {
    const before = game.slice(0, this.from ?? 0).map((m) => m.san);
    const moves = this.line.moves.slice(0, this.line.cursor);
    const last = moves.at(-1);
    if (!last) return { fen: this.fen, recentMoves: before, label: 'What are the options in this position?' };
    return {
      fen: last.fenBefore,
      recentMoves: [...before, ...moves.slice(0, -1).map((m) => m.san)],
      moveUci: last.uci,
      label: `Why ${last.san}?`,
    };
  }

  /** Back to the game: drops the variation, so the board shows the game where the Player left it. */
  leave(): void {
    if (this.from === null) return;
    this.#runs++;
    this.#history = undefined;
    this.from = null;
    this.line.reset();
    this.graded = [];
    this.analyzed = true;
  }

  #grade(index: number): void {
    const run = this.#runs;
    const m = this.line.moves[index]!;
    const game = this.#history && {
      startFen: this.#history.startFen,
      moves: [...this.#history.moves, ...this.line.moves.slice(0, index)],
    };
    const settle = (g: TrialMove | null): void => {
      // Replaying the same move from the same FEN can still have a different history.
      if (run !== this.#runs || this.line.moves[index] !== m) return;
      const next = [...this.graded];
      next[index] = g;
      this.graded = next;
    };
    // A move from a finished position has nothing to be graded against.
    if (game ? outcomeOfLine(game.startFen, game.moves) : outcomeOf(m.fenBefore)) {
      settle(null);
      return;
    }
    // A move the Engine can't grade stays ungraded; an Engine that can't start says so itself.
    const ply = (game?.moves.length ?? (this.from ?? 0) + index) + 1;
    analyseMove(ply, m.fenBefore, m.uci, m.fenAfter, game).then(
      ({ move, reply }) => settle({ ...move, replyUci: reply }),
      () => settle(null),
    );
  }
}
