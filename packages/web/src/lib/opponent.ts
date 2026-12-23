// The opponent's moves in an Engine Game. A rated opponent plays like a person of that rating: by the
// model on this device, or the desktop's while this device has none. When neither can, the browser's
// Engine plays that move, so the game never stops.
import { legalMoves } from '@chess-coach/shared/chess';
import { drawMove, isRatedOpponent, stockfishLevel, temperature } from '@chess-coach/shared/opponent';
import { api } from './api.svelte.ts';
import { bestMove } from './engine/engine.svelte.ts';
import { maiaOnDevice } from './maia/on-device.svelte.ts';
import type { PlayedBefore } from './play-on.ts';

/** Longer than a first move takes, which loads the model; the game doesn't wait on one that has gone quiet. */
const PATIENCE_MS = 5_000;

async function inTime<T>(answer: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), PATIENCE_MS);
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
    const chances = await inTime(maiaOnDevice.chances({ ...game, rating }));
    // Verify mode plays the likeliest move, so a game is the same each time.
    const move = chances && drawMove(chances, temperature(rating), api.engine.singleThread ? 0 : Math.random());
    if (move) return move;
  }
  if (api.state !== 'online') return undefined;
  return (await inTime(api.request('opponent.move', { ...game, rating })))?.move ?? undefined;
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
