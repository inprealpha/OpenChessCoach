import { fetchPastYear } from '../imports/new-games.ts';
import { answerPlay } from '../play-questions.ts';
import { ratingStories } from '../rating.ts';
import type { HandlerMap } from './index.ts';

export const playHandlers: HandlerMap<'play.answer' | 'play.rating'> = {
  'play.answer': async (req, { app }) => answerPlay(app, req.topic),
  'play.rating': async (_req, { app }) => ({ fetching: fetchPastYear(app), stories: ratingStories(app.db) }),
};
