// The opponent's moves in an Engine Game. A rated opponent's come from the desktop, which plays like a
// person of that rating; when it can't, the browser's Engine plays that move, so the game never stops.
import { legalMoves } from '@chess-coach/shared/chess';
import { isRatedOpponent, stockfishLevel } from '@chess-coach/shared/opponent';
import { api } from './api.svelte.ts';
import { bestMove } from './engine/engine.svelte.ts';
import type { PlayedBefore } from './play-on.ts';

/** Longer than a first move takes, which loads the model; the game doesn't wait on a desktop that has gone quiet. */
const PATIENCE_MS = 5_000;

async function personLikeMove(strength: number, game: PlayedBefore): Promise<string | undefined> {
  if (api.state !== 'online' || !isRatedOpponent(strength)) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), PATIENCE_MS);
  });
  try {
    return (await Promise.race([api.request('opponent.move', { ...game, rating: strength }), late]))?.move ?? undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** The opponent's move in `fen`, the position `game` leads to. */
export async function opponentMove(strength: number, fen: string, game: PlayedBefore): Promise<string> {
  const person = await personLikeMove(strength, game);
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
