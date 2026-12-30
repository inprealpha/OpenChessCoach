// The device keeps one game to continue. A second tab can open that game,
// but if both tabs edit it, the later edit becomes a separate game in that
// tab. Either finished game goes to the same durable sync queue.
import type { Side } from '@chess-coach/shared/chess';
import type { MoveGrade } from '@chess-coach/shared/grader';
import type { Replies } from '@chess-coach/shared/own-openings';
import type { Fork } from '@chess-coach/shared/practise-forks';
import type { BlunderLook, EngineGameRecord } from '@chess-coach/shared/protocol';
import { positionAfter, type PlayedBefore } from './play-on.ts';
import { randomId } from './random-id.ts';
import { editStore, store } from './storage.ts';

/** The browser Engine's best move where the Player went wrong, and why it works when that is confirmed. */
export interface BetterMove {
  uci: string;
  san: string;
  why: string;
}

export interface Saved {
  clientId: string;
  playerSide: Side;
  strength: number;
  /** The game up to the position this one started from, when it isn't the usual start. */
  from?: PlayedBefore & { /** That game was as good as won there and got away. */ letGo?: true };
  moves: string[];
  grades: (MoveGrade | undefined)[];
  /** Whether each move left the game as won or lost as it was (`isDecided`): such a Mistake is no second chance. */
  decided?: boolean[];
  live: boolean;
  /** The Player practises an opening of their own: its name, and what their opponents answered in it. */
  opening?: { name: string; replies: Replies; /** Its plan was told. */ planSaid?: true };
  /** The opponent begins as somebody the Player knows does. */
  like?: { name: string; replies: Replies };
  /** The Player practises forks: those that came up, by how many moves had been played. Absent in every other game. */
  forks?: (Fork & { ply: number })[];
  /**
   * Live Coaching's takeback offer on the last move, while the Player has not yet answered it.
   * `better` is the move they missed, kept back until they press Show me (`shown`) or carry on.
   * `asks` holds the comment back while the Player looks for the opponent's best answer:
   * `found` is what is said instead of `comment` when they find it. `takes`: they work on “what can they take?”, and it takes what they left.
   */
  offer?: { san: string; grade: MoveGrade; reply?: string; comment?: string; better?: BetterMove; shown?: true; asks?: { found: string; takes?: true } };
  /** The Blunders after which the Player was asked for the opponent's best answer, each with why it fails: the same move again gets the same reason. And every move taken back. */
  looks?: (BlunderLook & { grade?: MoveGrade; reason?: string })[];
  /** The Player's clock, in seconds, and the milliseconds `left` on it. As it stood after their last move, so leaving the game costs no time. */
  clock?: { base: number; increment: number; left: number };
  startedAt: string;
  /** When the game was last changed; games kept before this was added don't say. */
  playedAt?: string;
  result?: EngineGameRecord['result'];
  termination?: string;
  finishedAt?: string;
  saved?: { id: number } | 'queued';
  revision?: string;
}

export function recordOf(g: Saved): EngineGameRecord {
  if (!g.result || !g.termination || !g.finishedAt) throw new Error('The game is still being played.');
  return {
    clientId: g.clientId, playerSide: g.playerSide, strength: g.strength, moves: [...g.moves],
    ...(g.from ? { startFen: positionAfter(g.from)! } : {}),
    result: g.result, termination: g.termination, startedAt: g.startedAt,
    finishedAt: g.finishedAt,
    ...(g.clock ? { clock: { base: g.clock.base, increment: g.clock.increment } } : {}),
    ...(g.looks?.length ? { looks: g.looks.map(({ reason: _, grade: __, ...look }) => look) } : {}),
  };
}

const ACTIVE = 'engineGame';
const QUEUE = 'offlineQueue';
const BRANCH = 'engineGameInThisTab';

function branch(): Saved | undefined {
  try {
    const raw = sessionStorage.getItem(BRANCH);
    return raw ? JSON.parse(raw) as Saved : undefined;
  } catch {
    return undefined;
  }
}

// Retain a failed write through internal navigation until a retry commits.
// Don't let a refresh silently discard the only copy of a result.
let unsaved: { slot: GameSlot; game: Saved } | undefined;
function warn(event: BeforeUnloadEvent): void {
  event.preventDefault();
  event.returnValue = true;
}

export function currentSlot(): GameSlot {
  return unsaved?.slot ?? new GameSlot();
}

export async function currentGame(): Promise<Saved | undefined> {
  return unsaved?.game ?? branch() ?? store.get<Saved>(ACTIVE);
}

export class GameSlot {
  separate = false;
  private previous: Saved | undefined;
  private writes = Promise.resolve();

  get failed(): boolean { return unsaved?.slot === this; }

  async load(): Promise<Saved | undefined> {
    if (this.failed) return structuredClone(unsaved!.game);
    const local = branch();
    this.separate = Boolean(local);
    this.previous = local ?? await store.get<Saved>(ACTIVE);
    return this.previous;
  }

  /** The desktop has the game that this device couldn't keep. An older state of it here would only come back unfinished. */
  async given(): Promise<void> {
    this.keptOrGiven();
    await this.write(undefined).catch(() => undefined);
  }

  private keptOrGiven(): void {
    if (!this.failed) return;
    unsaved = undefined;
    window.removeEventListener('beforeunload', warn);
  }

  // Serialize this tab's edits so each can compare against its predecessor.
  write(game: Saved | undefined): Promise<Saved | undefined> {
    const task = this.writes.then(() => this.commit(game));
    this.writes = task.then(() => undefined, () => undefined);
    return task;
  }

  private async commit(game: Saved | undefined): Promise<Saved | undefined> {
    try {
      const { next, separate } = await editStore(game?.result ? [ACTIVE, QUEUE] : [ACTIVE], (get, set) => {
        const current = get<Saved>(ACTIVE);
        const stale = current?.clientId !== this.previous?.clientId || current?.revision !== this.previous?.revision;
        if (!game) {
          // New game must not remove another tab's work.
          if (!stale && !this.separate) set(ACTIVE, undefined);
          return { next: undefined, separate: false };
        }
        const separate = stale || this.separate;
        const next: Saved = {
          ...game, revision: randomId(), playedAt: new Date().toISOString(),
          clientId: this.separate ? this.previous!.clientId : stale ? randomId() : game.clientId,
        };
        // Commit the result and the pending record together, before a send or
        // a New game. Late acknowledgements never replace a newer active game.
        if (next.result) {
          const queue = get<EngineGameRecord[]>(QUEUE) ?? [];
          if (!queue.some((g) => g.clientId === next.clientId)) set(QUEUE, [...queue, recordOf(next)]);
          next.saved = 'queued';
        }
        if (!separate) set(ACTIVE, next);
        return { next, separate };
      });
      // An IDB commit has already succeeded. Keep its id even if the tab
      // can't store its private copy and the Player needs to retry.
      const hadBranch = this.separate;
      this.previous = next;
      this.separate = separate;
      if (next && separate) sessionStorage.setItem(BRANCH, JSON.stringify(next));
      else if (hadBranch) sessionStorage.removeItem(BRANCH);
      this.keptOrGiven();
      return next;
    } catch (error) {
      if (game) {
        unsaved = { slot: this, game };
        window.addEventListener('beforeunload', warn);
      }
      throw error;
    }
  }
}

export async function pendingGames(): Promise<EngineGameRecord[]> {
  return (await store.get<EngineGameRecord[]>(QUEUE)) ?? [];
}

/** Reconcile every copy that still belongs to this id. A deletion and an
 * acknowledgement both settle a queued record, but only one has a Review. */
export async function settleGame(clientId: string, saved?: { id: number }): Promise<void> {
  await editStore([ACTIVE, QUEUE], (get, set) => {
    const current = get<Saved>(ACTIVE);
    if (current?.clientId === clientId) set(ACTIVE, saved ? { ...current, saved } : undefined);
    const queue = get<EngineGameRecord[]>(QUEUE) ?? [];
    set(QUEUE, queue.filter((g) => g.clientId !== clientId));
  });
  const local = branch();
  if (local?.clientId === clientId) {
    if (saved) sessionStorage.setItem(BRANCH, JSON.stringify({ ...local, saved }));
    else sessionStorage.removeItem(BRANCH);
  }
}
