import { AppError } from '../errors.ts';
import { stopLooking } from '../imports/new-games.ts';
import { fetchRating } from '@chess-coach/shared/sites';
import { getProfile, updateProfile, type ProfilePatch } from '../profile.ts';
import type { HandlerMap } from './index.ts';

export const profileHandlers: HandlerMap<'profile.get' | 'profile.update'> = {
  'profile.get': async (_req, { app }) => getProfile(app.db),

  'profile.update': async (req, { app, signal, connected }) => {
    const patch: ProfilePatch = {};
    if (req.level !== undefined) patch.level = req.level;
    if (req.onboarded !== undefined) patch.onboarded = Boolean(req.onboarded);
    if (req.rating === null) patch.rating = null;
    else if (req.rating) {
      if (req.rating.site !== 'lichess' && req.rating.site !== 'chesscom') throw new AppError('bad-request', 'Pick Lichess or chess.com.');
      // What the Player asks for goes before the automatic look for new games.
      await stopLooking(app);
      const { site, username, later } = req.rating;
      const found = await fetchRating(app.fetch, site, username, signal).catch((err: unknown) => {
        // The Player goes on without waiting: the rating comes with their games (`lookForNewGames`).
        if (later && err instanceof AppError && (err.code === 'rate-limited' || err.code === 'site-unreachable')) return { rating: null };
        throw err;
      });
      patch.rating = { site, username: username.trim(), ...found };
    }
    // The app tells the Player a change wasn't saved when its connection is lost, so a closed one
    // saves nothing. Wait a turn first: a desktop waking from sleep reads a message and the close
    // that followed it together.
    await Promise.resolve();
    if (!connected()) throw new AppError('cancelled', 'Not saved: the connection closed first.');
    return updateProfile(app.db, patch);
  },
};
