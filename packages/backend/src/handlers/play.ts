import { fetchPastYear } from '../imports/new-games.ts';
import { meetingNews, readMeeting } from '../meeting.ts';
import { ownOpenings } from '../own-openings.ts';
import { pictureOf } from '../player-picture.ts';
import { ratingStories } from '../rating.ts';
import type { HandlerMap } from './index.ts';

export const playHandlers: HandlerMap<'play.meeting' | 'play.readMeeting' | 'play.openings' | 'play.picture' | 'play.rating'> = {
  'play.openings': async (_req, { app }) => ({ openings: ownOpenings(app.db) }),
  'play.picture': async (_req, { app }) => pictureOf(app),
  'play.meeting': async (_req, { app }) => meetingNews(app),
  'play.readMeeting': async (_req, { app }) => readMeeting(app),
  'play.rating': async (_req, { app }) => ({ fetching: fetchPastYear(app), stories: ratingStories(app.db) }),
};
