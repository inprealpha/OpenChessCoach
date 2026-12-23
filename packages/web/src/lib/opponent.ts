// The opponent's moves in an Engine Game. A rated opponent plays like a person of that rating: by the
// model on this device, or the desktop's while this device has none. When neither can, the browser's
// Engine plays that move, so the game never stops.
import { legalMoves } from '@chess-coach/shared/chess';
import { drawMove, isRatedOpponent, opponentFor, stockfishLevel, temperature } from '@chess-coach/shared/opponent';
import { api } from './api.svelte.ts';
import { bestMove } from './engine/engine.svelte.ts';
import { maiaOnDevice } from './maia/on-device.svelte.ts';
import { nextOpponentAway } from './offline.ts';
import type { PlayedBefore } from './play-on.ts';
import { profile } from './profile.svelte.ts';
import { store } from './storage.ts';

/** Longer than a desktop's first move takes, which loads its model; the game doesn't wait on one that has gone quiet. */
const DESKTOP_MS = 5_000;
/** As long as the browser's Engine gets to start: a slow phone may still be loading the model, and says at once when it fails. */
const DEVICE_MS = 20_000;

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

async function personLikeMove(rating: number, game: PlayedBefore): Promise<string | undefined> {
  if (maiaOnDevice.ready) {
    const chances = await inTime(maiaOnDevice.chances({ ...game, rating }), DEVICE_MS);
    // Verify mode plays the likeliest move, so a game is the same each time.
    const move = chances && drawMove(chances, temperature(rating), api.engine.singleThread ? 0 : Math.random());
    if (move) return move;
  }
  if (api.state !== 'online') return undefined;
  return (await inTime(api.request('opponent.move', { ...game, rating }), DESKTOP_MS))?.move ?? undefined;
}

/** The opponent's move in `fen`, the position `game` leads to. */
export async function opponentMove(strength: number, fen: string, game: PlayedBefore): Promise<string> {
  const person = isRatedOpponent(strength) ? await personLikeMove(strength, game) : undefined;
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
  const next = info ? (info.next ?? null) : await nextOpponentAway();
  const rating = info ? info.rating : ((await store.get<number>('opponentScaleRating')) ?? null);
  return opponentFor(next, rating, profile.player.level);
}
