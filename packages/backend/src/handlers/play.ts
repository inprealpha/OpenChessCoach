import { apartIn } from '../find-moves.ts';
import { fetchPastYear } from '../imports/new-games.ts';
import { ownOpenings } from '../own-openings.ts';
import { howFar, LOOK_GAMES, minutesLeft, ownRows, pictureOf, readGames } from '../player-picture.ts';
import { ratingStories } from '../rating.ts';
import { keepWork, workAt, workIn, workSoFar } from '../work.ts';
import { AppError } from '../errors.ts';
import { somebody } from '../somebody.ts';
import type { AppContext, HandlerMap } from './index.ts';

/** Fewer games than this are done before anybody has read that they are waited for. */
const WORTH_SAYING = 10;

/** Starts it too: nobody has to open How you play first. */
async function looking(app: AppContext) {
  // The month that comes first is too little for most.
  const fetching = ownRows(app.db, LOOK_GAMES).length < LOOK_GAMES && fetchPastYear(app);
  const { looking: now, games } = await howFar(app);
  if (!fetching && (!now || now.total - now.done <= WORTH_SAYING)) return null;
  return { ...(now ?? { done: games, total: games }), minutes: fetching ? null : minutesLeft(app, now) };
}

export const playHandlers: HandlerMap<'play.apart' | 'play.looking' | 'play.openings' | 'play.somebody' | 'play.picture' | 'play.work' | 'play.workAt' | 'play.workIn' | 'play.keepWork' | 'play.rating'> = {
  'play.openings': async (_req, { app }) => ({ openings: ownOpenings(app.db) }),
  'play.somebody': async ({ site, username }, { app, signal, progress }) => {
    if (site !== 'lichess' && site !== 'chesscom') throw new AppError('bad-request', 'Pick Lichess or chess.com.');
    return somebody(app, site, username, signal, progress);
  },
  'play.picture': async (_req, { app }) => {
    await readGames(app);
    return pictureOf(app);
  },
  'play.apart': async (_req, { app }) => ({ says: await apartIn(app) }),
  'play.looking': async (_req, { app }) => looking(app),
  'play.work': async (_req, { app }) => workSoFar(app),
  'play.workAt': async ({ position }, { app }) => ({ topic: workAt(app, position) }),
  'play.workIn': async ({ gameId }, { app }) => {
    await readGames(app);
    return workIn(app, gameId);
  },
  'play.keepWork': async ({ topic }, { app }) => keepWork(app, topic),
  'play.rating': async (_req, { app }) => ({ fetching: fetchPastYear(app), stories: ratingStories(app.db) }),
};
