// The opponent's moves in an Engine Game. A rated opponent plays like a person of that rating: by the
// model on this device, or the desktop's while this device has none. When neither can, the browser's
// Engine plays that move, so the game never stops.
import { legalMoves } from '@chess-coach/shared/chess';
import { drawMove, isRatedOpponent, stockfishLevel, temperature } from '@chess-coach/shared/opponent';
import { theirReply, type Replies } from '@chess-coach/shared/own-openings';
import { offeredOpponent } from '@chess-coach/shared/player-level';
import { towardsAFork } from '@chess-coach/shared/practise-forks';
import { api } from './api.svelte.ts';
import { bestMove, quickLine } from './engine/engine.svelte.ts';
import { maiaOnDevice } from './maia/on-device.svelte.ts';
import { levelAway } from './offline.ts';
import type { PlayedBefore } from './play-on.ts';

/** Longer than a desktop's first move takes, which loads its model; the game doesn't wait on one that has gone quiet. */
const DESKTOP_MS = 5_000;
/** As long as the browser's Engine gets to start: a slow phone may still be loading the model, and says at once when it fails. */
const DEVICE_MS = 20_000;
/** How long the opponent looks for a fork to bring about. After that it plays as always. */
const FORK_MS = 3_000;

async function inTime<T>(answer: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  try {
    return await Promise.race([answer, late]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** The moves that bring a fork about, unless there is none, the time is up or a search fails. */
async function forForks(rating: number, fen: string, game: PlayedBefore, chances: ReadonlyMap<string, number>): Promise<ReadonlyMap<string, number> | undefined> {
  const late = new AbortController();
  const known = new Map<string, ReturnType<typeof quickLine>>();
  const found = towardsAFork({
    fen,
    ply: game.moves.length,
    chances,
    chancesAfter: (moves) => (late.signal.aborted ? Promise.resolve(undefined) : maiaOnDevice.chances({ ...game, moves: [...game.moves, ...moves], rating })),
    line: (f) => {
      const line = known.get(f) ?? quickLine(f, late.signal);
      known.set(f, line);
      return line;
    },
  });
  const moves = await inTime(found, FORK_MS);
  // What is still queued goes, so the next search doesn't wait for it.
  late.abort();
  return moves;
}

async function personLikeMove(rating: number, fen: string, game: PlayedBefore, forks: boolean): Promise<string | undefined> {
  if (maiaOnDevice.ready) {
    const chances = await inTime(maiaOnDevice.chances({ ...game, rating }), DEVICE_MS);
    // Verify mode plays the likeliest move, so a game is the same each time.
    const from = chances && ((forks ? await forForks(rating, fen, game, chances) : undefined) ?? chances);
    const move = from && drawMove(from, temperature(rating), api.engine.singleThread ? 0 : Math.random());
    if (move) return move;
  }
  if (api.state !== 'online') return undefined;
  return (await inTime(api.request('opponent.move', { startFen: game.startFen, moves: game.moves, rating }), DESKTOP_MS))?.move ?? undefined;
}

/** The opponent's move in `fen`, the position `game` leads to. `forks`: it brings one about where it can, which only the model on this device can do.
 * `replies`: it answers as the Player's own opponents did, as long as they have been here. */
export async function opponentMove(strength: number, fen: string, game: PlayedBefore, { forks = false, replies }: { forks?: boolean; replies?: Replies | undefined } = {}): Promise<string> {
  const theirs = theirReply(replies, fen, api.engine.singleThread ? 0 : Math.random());
  if (theirs) return theirs;
  const person = isRatedOpponent(strength) ? await personLikeMove(strength, fen, game, forks) : undefined;
  if (person) return person;
  const { skill, depth, slip } = stockfishLevel(strength);
  // Skill Level and slips are random, so verify mode plays full strength at the level's depth.
  const fixed = api.engine.singleThread;
  if (!fixed && Math.random() < slip) {
    const legal = legalMoves(fen);
    return legal[Math.floor(Math.random() * legal.length)]!;
  }
  // The game's moves let the Engine see repetitions, so it never draws by one when it is better.
  return bestMove(fen, { skill: fixed ? 20 : skill, depth, history: game });
}

/** The strength the Engine Game's form will have chosen. */
export async function opponentToOffer(): Promise<number> {
  const info = api.state === 'online' ? await api.request('opponent.info', {}).catch(() => undefined) : undefined;
  return offeredOpponent(info?.level ?? await levelAway()).strength;
}
