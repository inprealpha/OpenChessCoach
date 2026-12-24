// Engine Games are queued in the same transaction that finishes them
// (game-slot.ts). Only an acknowledgement or deletion can remove a record.
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { nextOpponent, scoreFor, type NextOpponent } from '@chess-coach/shared/opponent';
import type { EngineGameRecord } from '@chess-coach/shared/protocol';
import { api, ApiError } from './api.svelte.ts';
import { pendingGames, settleGame } from './game-slot.ts';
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
  let saved = false;
  for (const game of await pendingGames()) saved = typeof (await saveFinishedEngineGame(game)) === 'object' || saved;
  // A screen open here read the desktop's games before these were among them.
  if (saved) api.changes++;
}

/** Away from the desktop: the opponent it last named, moved on by the games finished since. */
export async function nextOpponentAway(): Promise<NextOpponent | null> {
  const known = (await store.get<NextOpponent | null>('nextOpponent')) ?? null;
  return (await pendingGames())
    .filter((g) => (g.startFen ?? INITIAL_FEN) === INITIAL_FEN)
    .reduce((now, g) => nextOpponent(now, { strength: g.strength, score: scoreFor(g.playerSide, g.result) }), known);
}
