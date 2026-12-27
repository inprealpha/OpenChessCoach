import { fetchPastYear } from '../imports/new-games.ts';
import { pictureOf } from '../player-picture.ts';
import { ratingStories } from '../rating.ts';
import type { HandlerMap } from './index.ts';

export const playHandlers: HandlerMap<'play.picture' | 'play.rating'> = {
  'play.picture': async (_req, { app }) => pictureOf(app),
  'play.rating': async (_req, { app }) => ({ fetching: fetchPastYear(app), stories: ratingStories(app.db) }),
};
