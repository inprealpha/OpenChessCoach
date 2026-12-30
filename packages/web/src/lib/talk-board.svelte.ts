// The board beside a conversation about the Player's own chess. The Coach's answer puts a position there; the Player
// steps through its line, tries moves of their own, or finds the one they were asked for. Kept while the app is open,
// like the conversation.
import { moveLabel, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Arrow, BoardOnScreen, ShownBoard } from '@chess-coach/shared/coach/types';
import { GRADE_WORDS, isSoundGrade, standing, winningChances } from '@chess-coach/shared/grader';
import { withoutLines } from '@chess-coach/shared/kept-back';
import { whatItAllows, whyRight, winsMore } from '../score/reasons.ts';
import { analyseForCoach, gradeForCoach } from './engine/engine.svelte.ts';
import { Line } from './game.svelte.ts';
import { askInPlay } from './in-play.ts';
import { slowerThanMate } from './quicker-mate.ts';
import { whatFollows } from './other-move.ts';
import { toYou } from './to-you.ts';
import { whatIsLeft } from './wrong-try.ts';

/** What the app says of a move the Player tried to find, naming no better one while they may try again. */
async function saysOf(g: GradedMove): Promise<string> {
  const { pv, further } = await whatFollows(g);
  if (isSoundGrade(g.grade)) return whyRight(g.fenBefore, g.uci, pv, g.playedScore).why.join(' ');
  return withoutLines(whatItAllows(g, pv, further) ?? '') || whatIsLeft(g, pv, further);
}

/** A board as it was put there: `run` tells whether anything was done on it since. */
export interface PutBoard {
  board: ShownBoard;
  run: number;
}

export class TalkBoard {
  shown = $state.raw<ShownBoard>();
  readonly line = new Line();
  private drawn = $state.raw<Arrow[]>([]);
  /** Whether the move the Player was asked for is still to be found. */
  looking = $state(false);
  /** Whether the Player was asked for a move here, found by now or not. */
  asked = $state(false);
  /** What came of the last try, or of asking for the move. */
  says = $state('');
  busy = $state(false);
  tried = $state.raw<GradedMove>();
  /** Counts the positions and tries, so that what is still worked out for an earlier one is dropped. */
  private run = 0;

  /** Where the Coach's position stands in the line. */
  get base(): number {
    return this.shown?.moves.length ?? 0;
  }

  get atBase(): boolean {
    return this.line.cursor === this.base;
  }

  /** Arrows belong to the position they were drawn for. */
  get arrows(): Arrow[] {
    return this.atBase ? this.drawn : [];
  }

  /** Gives what `complete` asks for. */
  put(board: ShownBoard, arrows: Arrow[] = []): PutBoard {
    this.run++;
    this.shown = board;
    this.line.reset(board.startFen, [...board.moves, ...(board.line ?? [])]);
    this.line.goTo(board.moves.length);
    this.drawn = arrows;
    this.looking = this.asked = !!board.find;
    this.says = '';
    this.busy = false;
    this.tried = undefined;
    return { board, run: this.run };
  }

  /**
   * The Coach's whole answer, whose position may be up already, from before its words (`early`). Then its arrows and line
   * are added in place, unless the Player has begun to play there or closed it: that stays as they have it.
   * Gives whether the board is another one than before.
   */
  complete(board: ShownBoard, arrows: Arrow[], early?: PutBoard): boolean {
    const { line: _, ...position } = board;
    if (!early || JSON.stringify(early.board) !== JSON.stringify(position)) {
      this.put(board, arrows);
      return true;
    }
    if (early.run === this.run && this.atBase && this.line.moves.length === this.base) this.put(board, arrows);
    else if (arrows.length && this.shown === early.board) this.drawn = arrows;
    return false;
  }

  close(): void {
    this.run++;
    this.shown = undefined;
  }

  /** Draws what an answer about the position on the board points at. */
  draw(arrows: Arrow[], fen: string | undefined): void {
    if (arrows.length && this.atBase && fen === this.line.fen) this.drawn = arrows;
  }

  /** The board as it stands, for a question about it. */
  get onScreen(): BoardOnScreen | undefined {
    if (!this.shown) return undefined;
    const { startFen, side, title, gameId } = this.shown;
    const about = this.looking ? this.base : this.line.cursor;
    return {
      startFen, side, title, moves: this.line.moves.slice(0, about).map((m) => m.uci),
      ...(gameId !== undefined && about <= this.base ? { gameId } : {}),
      ...(this.looking ? { find: true as const } : {}),
      ...(this.tried && about === this.base ? { tried: this.tried.uci } : {}),
    };
  }

  play(uci: string): void {
    const finding = this.looking && this.atBase;
    if (this.line.moves[this.line.cursor]?.uci === uci && !finding) return this.line.forward();
    const move = this.line.play(uci);
    if (move && finding) void this.judge(move);
  }

  private async judge(move: PlayedMove): Promise<void> {
    const run = ++this.run;
    const now = () => run === this.run;
    this.says = 'Looking at your move…';
    this.busy = true;
    this.tried = undefined;
    try {
      const g = await gradeForCoach(this.base + 1, move.fenBefore, move.uci, move.fenAfter);
      if (!now()) return;
      const sound = isSoundGrade(g.grade);
      this.tried = g;
      if (sound && slowerThanMate(g)) {
        this.says = `${move.san} still wins, but there is a quicker checkmate.`;
        return;
      }
      const verdict = sound ? `Yes, ${move.san} ${g.grade === 'Best' ? 'is the best move' : 'is a good move'}.` : `${move.san} is ${GRADE_WORDS[g.grade]}.`;
      this.says = verdict;
      const coachs = askInPlay({ job: 'try', fen: move.fenBefore, recentMoves: [], playerSide: turnOf(move.fenBefore), moveUci: move.uci });
      const said = (await coachs.inTime()) ?? toYou(await saysOf(g), g.side);
      const more = sound && g.grade !== 'Best' && winsMore(g, (await whatFollows(g)).pv);
      if (!now()) return;
      if (sound) this.looking = false;
      this.says = [verdict, said, more ? `There was also ${more}.` : '', sound ? this.inTheGame(move.uci) : ''].filter(Boolean).join(' ');
    } catch {
      if (now()) this.says = 'The Engine couldn’t look at that move. Try it again.';
    } finally {
      if (now()) this.busy = false;
    }
  }

  tryAgain(): void {
    this.run++;
    this.line.goTo(this.base);
    this.says = '';
    this.busy = false;
  }

  /** The best move, with an arrow, and its line to step through. */
  async tell(): Promise<void> {
    const run = ++this.run;
    this.line.goTo(this.base);
    this.busy = true;
    this.says = 'Looking for the best move…';
    const { fen } = this.line;
    try {
      const best = (await analyseForCoach(fen)).lines[0];
      if (run !== this.run || !best?.pv[0]) return;
      const { startFen, moves } = this.shown!;
      this.line.reset(startFen, [...moves, ...best.pv]);
      this.line.goTo(this.base);
      const [uci, ...then] = best.pv as [string, ...string[]];
      this.drawn = [{ from: uci.slice(0, 2), to: uci.slice(2, 4), brush: 'green' }];
      this.looking = false;
      // The next question is about this move, not the one that failed.
      this.tried = undefined;
      const move = this.line.moves[this.base]!;
      const { why } = whyRight(fen, uci, then, best.score);
      const stands = standing(winningChances(best.score));
      this.says = [`${moveLabel(fen, move.san)} is the best move.`, toYou(why.join(' '), turnOf(fen)) || `${SIDE_NAMES[turnOf(fen)]} is ${stands} after it.`, this.inTheGame(uci)].join(' ').trim();
    } catch {
      if (run === this.run) this.says = 'The Engine couldn’t look at this. Try again.';
    } finally {
      if (run === this.run) this.busy = false;
    }
  }

  private inTheGame(uci: string): string {
    const played = this.shown?.played;
    const move = played && played !== uci && new Line(this.line.moves[this.base]?.fenBefore, [played]).lastMove;
    return move ? `In the game you played ${moveLabel(move.fenBefore, move.san)}.` : '';
  }
}

export const talkBoard = new TalkBoard();
