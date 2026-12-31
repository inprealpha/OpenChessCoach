import { fetchPastYear } from '../imports/new-games.ts';
import { letGo } from '../let-go.ts';
import { ownOpenings } from '../own-openings.ts';
import { LOOK_GAMES, ownRows, pictureOf, readGames, startLooking } from '../player-picture.ts';
import { keepPlan, planNow, skipStep } from '../plan.ts';
import { ratingStories } from '../rating.ts';
import { keepWork, workAt, workIn, workSoFar } from '../work.ts';
import { pupilNow, tellPupil } from '../pupil.ts';
import { AppError } from '../errors.ts';
import { somebody } from '../somebody.ts';
import type { AppContext, HandlerMap } from './index.ts';

/** The menu asks, so that nobody has to open How you play first. */
async function looking(app: AppContext): Promise<null> {
  // The month that comes first is too little for most.
  if (ownRows(app.db, LOOK_GAMES).length < LOOK_GAMES) fetchPastYear(app);
  await startLooking(app);
  return null;
}

export const playHandlers: HandlerMap<'play.looking' | 'play.openings' | 'play.letGo' | 'play.somebody' | 'play.picture' | 'play.work' | 'play.workAt' | 'play.workIn' | 'play.keepWork' | 'play.plan' | 'play.keepPlan' | 'play.skipStep' | 'play.rating' | 'pupil.now' | 'pupil.tell'> = {
  'play.openings': async (_req, { app }) => ({ openings: ownOpenings(app.db) }),
  'play.letGo': async ({ gameId }, { app }) => letGo(app.db, gameId),
  'play.somebody': async ({ site, username }, { app, signal, progress }) => {
    if (site !== 'lichess' && site !== 'chesscom') throw new AppError('bad-request', 'Pick Lichess or chess.com.');
    return somebody(app, site, username, signal, progress);
  },
  'play.picture': async (_req, { app }) => {
    await readGames(app);
    return pictureOf(app);
  },
  'play.looking': async (_req, { app }) => looking(app),
  'play.work': async (_req, { app }) => workSoFar(app),
  'play.workAt': async ({ position }, { app }) => ({ topic: workAt(app, position) }),
  'play.workIn': async ({ gameId }, { app }) => {
    await readGames(app);
    return workIn(app, gameId);
  },
  'play.keepWork': async ({ topic }, { app }) => keepWork(app, topic),
  'play.plan': async (_req, { app }) => planNow(app),
  'play.keepPlan': async ({ names }, { app }) => {
    if (names !== null && !(Array.isArray(names) && names.every((n) => typeof n === 'string'))) throw new AppError('bad-request', 'That is no plan.');
    return keepPlan(app, names);
  },
  'play.skipStep': async ({ past }, { app }) => skipStep(app, past),
  'pupil.now': async (_req, { app }) => pupilNow(app),
  'pupil.tell': async ({ text, said }, { app, signal }) => tellPupil(app, String(text ?? ''), Array.isArray(said) ? said.map(String) : [], signal),
  'play.rating': async (_req, { app }) => ({ fetching: fetchPastYear(app), stories: ratingStories(app.db) }),
};
