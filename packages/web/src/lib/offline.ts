// Engine Games are queued in the same transaction that finishes them
// (game-slot.ts). Only an acknowledgement or deletion can remove a record.
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { isRatedOpponent, RATING_FOR_LEVEL, scoreFor } from '@chess-coach/shared/opponent';
import type { LevelRecord } from '@chess-coach/shared/player-level';
import type { EngineGameRecord } from '@chess-coach/shared/protocol';
import { api, ApiError } from './api.svelte.ts';
import { pendingGames, settleGame } from './game-slot.ts';
import { profile } from './profile.svelte.ts';
import { store } from './storage.ts';

export { pendingGames };

type Receipt = { id: number } | 'queued' | 'deleted' | 'conflict';
const sending = new Map<string, Promise<Receipt>>();

export async function forgetEngineGame(clientId: string): Promise<void> {
  // The desktop also keeps the deletion, in case this device is read-only.
  await settleGame(clientId).catch(() => undefined);
}

async function send(game: EngineGameRecord): Promise<Receipt> {
  try {
    const result = await api.request('games.saveEngineGame', { game, now: Date.now() });
    const saved = { id: result.game.id };
    // If even this write fails, the next delivery gets the same receipt.
    await settleGame(game.clientId, saved).catch(() => undefined);
    return saved;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not-found') {
      await forgetEngineGame(game.clientId);
      return 'deleted';
    }
    if (error instanceof ApiError && error.code === 'game-conflict') return 'conflict';
    return 'queued';
  }
}

/** A screen showing the result and the background sync can join the same save. */
export function saveFinishedEngineGame(game: EngineGameRecord): Promise<Receipt> {
  if (api.state !== 'online') return Promise.resolve('queued');
  const saving = sending.get(game.clientId) ?? send(game).finally(() => sending.delete(game.clientId));
  sending.set(game.clientId, saving);
  return saving;
}

export async function syncOfflineGames(): Promise<void> {
  if (api.state !== 'online') return;
  // One acknowledgement at a time. An old, deleted or unreadable record
  // must never keep other games from reaching the desktop.
  for (const game of await pendingGames()) await saveFinishedEngineGame(game);
}

/** Away from the desktop: what it last knew about the Player's level, and the results of the games finished since. */
export async function levelAway(): Promise<LevelRecord> {
  const known = (await store.get<LevelRecord>('levelRecord')) ?? { start: RATING_FOR_LEVEL[profile.level], linked: false, games: [] };
  const since = (await pendingGames())
    .filter((g) => isRatedOpponent(g.strength) && (g.startFen ?? INITIAL_FEN) === INITIAL_FEN)
    .map((g) => ({ strength: g.strength, score: scoreFor(g.playerSide, g.result) }));
  return { ...known, games: [...known.games, ...since] };
}
