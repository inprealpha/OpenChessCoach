import { fetchPastYear } from '../imports/new-games.ts';
import { meetingNews, readMeeting } from '../meeting.ts';
import { pictureOf } from '../player-picture.ts';
import { ratingStories } from '../rating.ts';
import type { HandlerMap } from './index.ts';

export const playHandlers: HandlerMap<'play.picture' | 'play.rating' | 'play.meeting' | 'play.readMeeting'> = {
  'play.picture': async (_req, { app }) => pictureOf(app),
  'play.meeting': async (_req, { app }) => meetingNews(app),
  'play.readMeeting': async (_req, { app }) => readMeeting(app),
  'play.rating': async (_req, { app }) => ({ fetching: fetchPastYear(app), stories: ratingStories(app.db) }),
};
