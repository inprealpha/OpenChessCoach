import { fetchPastYear } from '../imports/new-games.ts';
import { answerPlay, playQuestions } from '../play-questions.ts';
import { ratingStories } from '../rating.ts';
import type { HandlerMap } from './index.ts';

export const playHandlers: HandlerMap<'play.questions' | 'play.answer' | 'play.rating'> = {
  'play.questions': async (_req, { app }) => ({ topics: playQuestions(app) }),
  'play.answer': async (req, { app }) => answerPlay(app, req.topic),
  'play.rating': async (_req, { app }) => ({ fetching: fetchPastYear(app), stories: ratingStories(app.db) }),
};
