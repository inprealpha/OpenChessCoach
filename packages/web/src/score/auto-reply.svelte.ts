// One reply is requested by a move. Rendering, stepping and restoring a position
// never request one. A saved continuation is valid only on its exact branch.
import { outcomeOfLine, playUci, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import type { Review } from '@chess-coach/shared/protocol';
import { analyse } from '../lib/engine/engine.svelte.ts';
import { choiceOf, rememberChoice } from '../lib/folds.ts';
import type { Variation } from '../lib/variation.svelte.ts';
import { checkedPair, continuation, options } from './score.ts';

const preference = 'review-replies';

export function savedReply(review: Review, from: number, moves: PlayedMove[]): string | undefined {
  const source = review.moves[from];
  const first = moves[0];
  if (!source || !first || source.fenBefore !== first.fenBefore) return;
  const choices = options(review, source, source.side);
  if (moves.length === 1) {
    const pair = checkedPair(review.moments.find(m => m.ply === source.ply), first, choices);
    if (pair?.[0]?.weaker) return pair[1]?.uci;
  }
  const next = continuation(choices, moves);
  if (next && next.fenBefore === moves.at(-1)?.fenAfter) return next.uci;
}

async function localReply(fen: string): Promise<string | undefined> {
  // Reuse the very same position search that grades the move. Queue it
  // before grading the prior position so a cold worker can answer sooner.
  const result = await analyse(fen);
  if (result.fen === fen) return result.lines[0]?.pv[0];
}

export class AutoReply {
  enabled = $state(choiceOf(preference, ['auto', 'manual'], 'auto') === 'auto');
  waiting = $state(false);
  failed = $state(false);
  private cancel?: () => void;
  private readonly replies = new WeakSet<PlayedMove>();

  toggle(): void {
    this.stop();
    this.enabled = !this.enabled;
    rememberChoice(preference, this.enabled ? 'auto' : 'manual');
  }

  isReply(move?: PlayedMove): boolean {
    return !!move && this.replies.has(move);
  }

  /** A reply the Player chose for the other side: context for their next move, not their decision. */
  played(move?: PlayedMove): void {
    if (move) this.replies.add(move);
  }

  stop(): void {
    this.cancel?.();
    this.cancel = undefined;
    this.waiting = this.failed = false;
  }

  /** Before inserting a move, or at the current tip when the Player asks for a reply. */
  prepare(branch: Variation, review: Review, game: readonly PlayedMove[], move?: PlayedMove): Promise<string | undefined> | undefined {
    this.stop();
    const { from, line } = branch;
    // A step back over an automatic move lets the Player replace that reply.
    // Never take over their own colour in response.
    if (!this.enabled || from === null || (!move && !line.atEnd)) return;
    const last = move ?? line.lastMove;
    if (!last || turnOf(last.fenBefore) !== branch.side) return;
    const moves = line.moves.slice(0, line.cursor);
    if (move) moves.push(move);
    if (outcomeOfLine(game[0]?.fenBefore ?? line.startFen, [...game.slice(0, from), ...moves])) return;
    const saved = savedReply(review, from, moves);
    return saved ? Promise.resolve(saved) : localReply(last.fenAfter).catch(() => undefined);
  }

  /** A short pause separates the two moves even when the reply is already known. */
  respond(branch: Variation, search: Promise<string | undefined>, play: (uci: string) => void): void {
    const { line } = branch;
    const { cursor, lastMove, fen } = line;
    this.waiting = true;
    let settled = false;
    const finish = (uci?: string) => {
      if (settled) return;
      this.stop();
      if (!branch.active || line.cursor !== cursor || line.lastMove !== lastMove || line.fen !== fen) return;
      if (!uci || !playUci(fen, uci)) { this.failed = true; return; }
      play(uci);
      if (line.cursor === cursor + 1 && line.lastMove) this.replies.add(line.lastMove);
    };
    const timeout = setTimeout(finish, 12_000);
    const beat = setTimeout(() => void search.then(finish, () => finish()), 600);
    this.cancel = () => {
      settled = true;
      clearTimeout(beat);
      clearTimeout(timeout);
    };
  }
}
