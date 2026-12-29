import { fetchPastYear } from '../imports/new-games.ts';
import { meetingNews, readMeeting } from '../meeting.ts';
import { ownOpenings } from '../own-openings.ts';
import { pictureOf } from '../player-picture.ts';
import { ratingStories } from '../rating.ts';
import { keepWork, workAt, workSoFar } from '../work.ts';
import type { HandlerMap } from './index.ts';

export const playHandlers: HandlerMap<'play.meeting' | 'play.readMeeting' | 'play.openings' | 'play.picture' | 'play.work' | 'play.workAt' | 'play.keepWork' | 'play.rating'> = {
  'play.openings': async (_req, { app }) => ({ openings: ownOpenings(app.db) }),
  'play.picture': async (_req, { app }) => pictureOf(app),
  'play.meeting': async (_req, { app }) => meetingNews(app),
  'play.readMeeting': async (_req, { app }) => readMeeting(app),
  'play.work': async (_req, { app }) => workSoFar(app),
  'play.workAt': async ({ position }, { app }) => ({ topic: workAt(app, position) }),
  'play.keepWork': async ({ topic }, { app }) => keepWork(app, topic),
  'play.rating': async (_req, { app }) => ({ fetching: fetchPastYear(app), stories: ratingStories(app.db) }),
};
