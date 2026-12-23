// Finds the Player's own mistakes in their games, in this browser: the desktop's steps (look-through.ts)
// with the one-thread Engine, which is all a page on a plain host can have. A second one was tried: the
// first position came no sooner, and it took 90 MB more memory (docs/research/page-without-install.md).
import { candidatesFrom, gradeFromAnalyses } from '@chess-coach/shared/analysis';
import type { KnownMistake } from '@chess-coach/shared/chance-answer';
import { playUci, positionKey, type Side } from '@chess-coach/shared/chess';
import type { Analysis, AnalyseOptions } from '@chess-coach/shared/engine';
import { isBadGrade } from '@chess-coach/shared/grader';
import { confirmMistakes, sweepGame, type GradeMove } from '@chess-coach/shared/look-through';
import type { ParsedGame } from '@chess-coach/shared/pgn';
import type { SecondChance } from '@chess-coach/shared/protocol';
import { api } from '../lib/api.svelte.ts';
import { engine } from '../lib/engine/engine.svelte.ts';

export interface OwnGame {
  id: number;
  game: ParsedGame;
  side: Side;
  speed?: string | undefined;
}

export interface Found {
  chance: SecondChance;
  mistake: KnownMistake;
}

/** Downloads and starts the Engine while the Player types their name. */
export function warmUp(): void {
  void engine();
}

/** Lost games first, the newest before the others, and fast ones last: that is where a mistake says most. */
const order = (g: OwnGame) => (/bullet/i.test(g.speed ?? '') ? 2 : 0) + (g.game.result === (g.side === 'white' ? '0-1' : '1-0') ? 0 : 1);

export class Finder {
  /** Games that have arrived, and those looked through to the end. */
  games = $state(0);
  looked = $state(0);
  /** More games may still arrive. */
  arriving = $state(true);
  /** Found and not yet tried. The Engine rests while there is one, and goes on while the Player thinks. */
  ready = $state.raw<Found>();
  /** Nothing is left to look through. */
  readonly over = $derived(!this.arriving && !this.ready && this.looked === this.games);

  private queue: OwnGame[] = [];
  /** Games with a mistake shown already: their others come once every game had its turn. */
  private again: OwnGame[] = [];
  // Plain ones, not state: nothing renders from them.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  private readonly seen = new Set<string>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  private readonly searches = new Map<string, Analysis>();
  private readonly stopped = new AbortController();
  private wake: (() => void) | undefined;
  private waiting: Promise<unknown> | undefined;

  constructor() {
    void this.work();
  }

  add(game: OwnGame): void {
    this.games++;
    this.queue.push(game);
    this.queue.sort((a, b) => order(a) - order(b));
    this.wake?.();
  }

  /** The last game has arrived. */
  complete(): void {
    this.arriving = false;
  }

  /** The position found, which is then the Player's. */
  take(): Found | undefined {
    const found = this.ready;
    this.ready = undefined;
    this.wake?.();
    return found;
  }

  /** The Player waits for this: its searches go before the ones for the next position. */
  async first<T>(answer: Promise<T>): Promise<T> {
    this.waiting = answer.catch(() => undefined);
    try {
      return await answer;
    } finally {
      this.waiting = undefined;
    }
  }

  stop(): void {
    this.stopped.abort();
    this.wake?.();
  }

  private async work(): Promise<void> {
    while (!this.stopped.signal.aborted) {
      const game = this.ready ? undefined : this.queue.shift() ?? this.again.shift();
      if (!game) {
        await new Promise<void>((go) => (this.wake = go));
        continue;
      }
      // One game the Engine can't get through doesn't hold up the others.
      this.ready = await this.look(game).catch(() => undefined);
      if (this.ready) this.again.push(game);
      else this.looked++;
    }
  }

  /** The game's biggest mistake that wasn't shown yet. The searches are kept, so coming back to a game costs nothing twice. */
  private async look({ id, game, side }: OwnGame): Promise<Found | undefined> {
    const { signal } = this.stopped;
    const analyse = async (fen: string, options: AnalyseOptions): Promise<Analysis> => {
      const key = `${fen}|${options.depth}|${options.multiPv}`;
      await this.waiting;
      const known = this.searches.get(key) ?? (await (await engine()).analyse(fen, { ...options, signal }));
      this.searches.set(key, known);
      return known;
    };
    const { depth, multiPv } = api.engine;
    const grade: GradeMove = async (fen, uci, ply) => {
      const before = await analyse(fen, { depth, multiPv });
      // A move among the Engine's lines has its grade from them. Only a mistake needs the answer to it.
      if (before.lines.some((l) => l.pv[0] === uci)) {
        const move = gradeFromAnalyses(ply, uci, before, undefined);
        if (!isBadGrade(move.grade)) return { move, replies: [] };
      }
      const after = await analyse(playUci(fen, uci)!.fenAfter, { depth, multiPv });
      return { move: gradeFromAnalyses(ply, uci, before, after), replies: candidatesFrom(after) };
    };
    const swept = await sweepGame({ analyse }, game.moves, game.startFen, { depth, signal });
    for await (const mistake of confirmMistakes(grade, swept, side)) {
      const position = positionKey(mistake.fenBefore);
      // One mistake made in two games is one position to try.
      if (this.seen.has(position)) continue;
      this.seen.add(position);
      const { White = '?', Black = '?', Opening = '' } = game.headers;
      return {
        mistake,
        chance: {
          position, gameId: id, ply: mistake.ply, playerSide: side, startFen: game.startFen, moves: game.moves.slice(0, mistake.ply - 1),
          opponent: side === 'white' ? Black : White, opening: Opening === '?' ? '' : Opening, date: null, games: 1, tried: 0, asksReply: true,
        },
      };
    }
    return undefined;
  }
}
