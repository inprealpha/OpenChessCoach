// The first meeting (shared/meeting.ts): the desktop goes through the Player's games by itself from the first
// time the menu opens, and the menu leads with what it found until the Player has read it.
import { playLine, turnOf } from '@chess-coach/shared/chess';
import { meetingFrom, MEETING_GAMES, type Meeting, type MeetingNews, type Said } from '@chess-coach/shared/meeting';
import { stillOpen, type PlayerPicture, type Seen } from '@chess-coach/shared/player-picture';
import { getMeta, setMeta } from './db.ts';
import { habitsOf } from './find-moves.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { fetchPastYear } from './imports/new-games.ts';
import { LOOK_GAMES, minutesLeft, ownRows, pictureOf } from './player-picture.ts';
import { ratingStories } from './rating.ts';

/** When the Player read it. */
const READ = 'meeting:read';
/** The games were all looked through once: those that arrive later don't take the meeting back. */
const LOOKED = 'meeting:looked';

/** What the menu says of it. */
export async function meetingNews(app: AppContext): Promise<MeetingNews> {
  const { db } = app;
  if (getMeta(db, READ)) return null;
  // The month that comes first is too little for most: a position comes back in a hundred games or more.
  const fetching = ownRows(db, LOOK_GAMES).length < LOOK_GAMES && fetchPastYear(app);
  const picture = pictureOf(app);
  if (!getMeta(db, LOOKED)) {
    if (fetching || picture.looking) return { looking: { ...(picture.looking ?? { done: picture.games, total: picture.games }), minutes: fetching ? null : minutesLeft(app, picture.looking) } };
    if (picture.games < MEETING_GAMES) return null;
    setMeta(db, LOOKED, app.clock.now().toISOString());
  } else if (stillOpen(picture.looking)) return null;
  // To read hundreds of games for it takes seconds the first time: done before the Player opens it.
  void habitsOf(app).catch(() => undefined);
  const { games, wrong } = meetingFrom(picture, [], []);
  return { ready: { games, title: wrong?.title ?? 'What they show', board: wrong ? whereToLook(app, wrong).board : null } };
}

/** All of it, for the screen that reads it out. From then on the menu is the usual one. */
export async function readMeeting(app: AppContext): Promise<Meeting> {
  const meeting = await meetingOf(app, pictureOf(app));
  if (getMeta(app.db, LOOKED)) setMeta(app.db, READ, app.clock.now().toISOString());
  return meeting;
}

async function meetingOf(app: AppContext, picture: PlayerPicture): Promise<Meeting> {
  const said = meetingFrom(picture, await habitsOf(app), ratingStories(app.db));
  return { ...said, wrong: said.wrong && whereToLook(app, said.wrong) };
}

function whereToLook(app: AppContext, { title, says, from }: NonNullable<Said['wrong']>): NonNullable<Meeting['wrong']> {
  const repeat = 'positions' in from;
  const again = repeat ? from.tryIt : from.again;
  const game = from.last[0] ?? null;
  // A repeated mistake is named in the words, so its arrow tells nothing new. Another position is a question: what was played there isn't told.
  const board = repeat && game ? boardOf(app, game) : again ? { fen: `${again} 0 1`, side: turnOf(again) } : null;
  return { title, says, board, again, game };
}

function boardOf(app: AppContext, { gameId, ply }: Seen): NonNullable<Meeting['wrong']>['board'] {
  const { startFen, moves } = getGame(app.db, gameId);
  const { fenBefore, uci, san } = playLine(startFen, moves.slice(0, ply)).at(-1)!;
  return { fen: fenBefore, side: turnOf(fenBefore), played: { uci, san } };
}
