// The game list this device keeps for when the desktop can't be reached: only the games the Player
// has been shown, with how many the desktop had.
import type { GameSummary } from '@chess-coach/shared/protocol';
import { store } from './storage.ts';
import { keptReviews, reconcileReviews } from './kept-review.ts';

export interface KeptList {
  games: GameSummary[];
  total: number;
}

const KEY = 'games';

/** Keeps a list from the desktop. Pass plain arrays: IndexedDB can't store a reactive proxy. */
export async function keepGames(games: GameSummary[], total: number): Promise<void> {
  await store.set(KEY, { games, total } satisfies KeptList);
  await reconcileReviews(games, total);
}

/** The list this device kept, or null when it kept none. */
export async function keptGames(): Promise<(KeptList & { readable: number[] }) | null> {
  // Before the list came a page at a time, this device kept the whole list as a plain array.
  const kept = await store.get<KeptList | GameSummary[]>(KEY);
  // A Review can be opened directly from the main menu before the first
  // visit to the game list. Put the playable copies first when offline.
  const recent = (await keptReviews()).map(item => item.game);
  if (!kept && !recent.length) return null;
  const list = Array.isArray(kept) ? { games: kept, total: kept.length } : kept;
  const readable = recent.map(game => game.id);
  const games = [...recent, ...(list?.games ?? []).filter(game => !readable.includes(game.id))];
  return { games, total: Math.max(games.length, list?.total ?? 0), readable };
}
