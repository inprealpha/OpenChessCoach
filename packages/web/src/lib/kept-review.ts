// Keep a small, pairing-scoped window of recently opened Reviews. A failed
// cache write never changes the desktop's record, and a late tab cannot
// overwrite a newer revision after another device's correction or a reset.
import type { GameDetail, GameSummary, Review } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';
import { randomId } from './random-id.ts';

interface SavedReview {
  game: GameDetail;
  review: Review;
}

function entries(data: unknown): SavedReview[] {
  return Array.isArray(data) ? data.filter(({ game, review }) =>
    game?.id === review?.gameId && game?.playerSide === review?.playerSide &&
    game?.moves?.length === review?.moves?.length && Array.isArray(review?.moments)) : [];
}

export async function keptReviews(): Promise<SavedReview[]> {
  try {
    return entries((await api.openPractice('reviews')).data);
  } catch {
    return [];
  }
}

export async function keepReview(game: GameDetail, review: Review): Promise<void> {
  try {
    const cache = await api.openPractice('reviews');
    const rest = entries(cache.data).filter(item => item.game.id !== game.id);
    // The full PGN, including any private comments, isn't needed offline.
    const recent = [{ game: { ...game, pgn: '', reviewNotes: undefined }, review }, ...rest].slice(0, 5);
    await cache.save(randomId(), recent);
  } catch {
    // Offline reading is optional. The desktop remains the source of truth.
  }
}

export function forgetReview(gameId: number): Promise<void> {
  return forgetWhere(game => game.id === gameId);
}

/** A deletion or correction on another device retires the old copy. Absence
 * from a partial page, on its own, says nothing about older games. */
export function reconcileReviews(games: GameSummary[], total: number): Promise<void> {
  return forgetWhere(game => {
    const current = games.find(g => g.id === game.id);
    return current ? !current.hasReview || current.playerSide !== game.playerSide || current.result !== game.result
      : games.length === total;
  });
}

async function forgetWhere(remove: (game: GameDetail) => boolean): Promise<void> {
  try {
    const cache = await api.openPractice('reviews');
    const previous = entries(cache.data);
    const rest = previous.filter(item => !remove(item.game));
    if (rest.length !== previous.length) await cache.save(randomId(), rest);
  } catch {
    // Already unavailable on this device.
  }
}
