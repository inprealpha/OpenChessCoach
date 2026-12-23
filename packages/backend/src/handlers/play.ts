import { answerPlay, playQuestions } from '../play-questions.ts';
import type { HandlerMap } from './index.ts';

export const playHandlers: HandlerMap<'play.questions' | 'play.answer'> = {
  'play.questions': async (_req, { app }) => ({ topics: playQuestions(app) }),
  'play.answer': async (req, { app }) => answerPlay(app, req.topic),
};
