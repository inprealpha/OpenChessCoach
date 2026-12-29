// The one piece of work the Player agreed to (shared/work.ts): kept here, with what their games since show.
import type { Start } from '@chess-coach/shared/coach/types';
import { ALONE } from '@chess-coach/shared/content/idea-puzzles';
import { workOn } from '@chess-coach/shared/player-picture';
import type { PlayTopic } from '@chess-coach/shared/traits';
import { WORK, type WorkSoFar } from '@chess-coach/shared/work';
import { all, getMeta, one, setMeta } from './db.ts';
import { practiceDay } from '@chess-coach/shared/second-chance';
import { AppError } from './errors.ts';
import type { AppContext } from './handlers/index.ts';
import { dayOf } from './lately.ts';
import { pictureOf } from './player-picture.ts';
import { hasOf, quickLooks } from './quick-look.ts';
import { sinceThen, WENT_WRONG, type Since } from './since.ts';

const KEY = 'work';
export interface Kept { topic: PlayTopic; at: string }

/** How a game went, after "3 games since:": where it went wrong, and where it never did. */
const WENT: Record<PlayTopic, { wrong: string; right: string }> = {
  taken: { wrong: 'left something', right: 'left nothing' },
  'opening-moves': { wrong: 'went wrong', right: 'never went wrong there' },
  free: { wrong: 'missed something', right: 'missed nothing' },
  mates: { wrong: 'missed one', right: 'missed none' },
  time: { wrong: 'lost on time', right: 'never lost on time' },
  resigning: { wrong: 'gave up early', right: 'never gave up early' },
  'won-games': { wrong: 'let one slip', right: 'let none slip' },
};
const PRACTISE: Partial<Record<PlayTopic, Start>> = {
  taken: { kind: 'safe-moves' },
  mates: { kind: 'puzzles', id: 'mate-in-two', name: 'Mate in two' },
  free: { kind: 'puzzles', id: ALONE['free-piece'].id, name: ALONE['free-piece'].name },
};

/** The piece of work that such a start is practice for. */
export const workBehind = (start: Start): PlayTopic | undefined =>
  (Object.keys(PRACTISE) as PlayTopic[]).find((topic) => JSON.stringify(PRACTISE[topic]) === JSON.stringify(start));

/** What the app would have them work on, where their mistake in this second chance is one of that kind. Nothing once they agreed to something: they aren't asked again. */
export function workAt(app: AppContext, position: string): PlayTopic | null {
  if (keptIn(app)) return null;
  const topic = workOn(pictureOf(app))?.trait?.topic;
  const kind = topic && WENT_WRONG[topic];
  const chance = one<{ game_id: number; ply: number }>(app.db, 'SELECT game_id, ply FROM second_chances WHERE position = ? ORDER BY game_id DESC', position);
  const look = chance && quickLooks(app).get(chance.game_id);
  return kind && look && hasOf(kind, { ...look, seen: look.seen.filter((s) => s.ply === chance.ply) }) ? topic : null;
}

export function keepWork(app: AppContext, topic: PlayTopic | null): WorkSoFar | null {
  if (topic !== null && !Object.hasOwn(WORK, topic)) throw new AppError('bad-request', 'That is no piece of work.');
  setMeta(app.db, KEY, JSON.stringify(topic && { topic, at: app.clock.now().toISOString() }));
  return workSoFar(app);
}

/** What the Player agreed to work on. */
export const keptIn = ({ db }: Pick<AppContext, 'db'>) => JSON.parse(getMeta(db, KEY) ?? 'null') as Kept | null;

export function workSoFar(app: AppContext): WorkSoFar | null {
  const kept = keptIn(app);
  if (!kept) return null;
  const { topic, at } = kept;
  const since = sinceThen(app, at);
  const { of, before } = since.count(topic);
  return { topic, since: sinceSays(topic, since), ...(of && before !== null ? { before: `Before that, in ${before} of 100 games.` } : {}) };
}

/** How far back a mistake counts as one that came back. */
const DAYS_BACK = 7;

/**
 * How many times this week the first try at a position left something to be taken, for a Player who works on just that: once a
 * day, at the first of the day, and only where another day this week had one. Said at each of them, somebody who practises
 * every day would hear it up to 10 times a week. Never of a kind they didn't agree to: four counts said unasked were luck.
 */
export function leftAgain({ db }: Pick<AppContext, 'db'>, now: number): number | undefined {
  if (keptIn({ db })?.topic !== 'taken') return undefined;
  const week = all<{ at: string }>(db, 'SELECT at FROM chance_tries WHERE first = 1 AND left_taken = 1 AND at >= ? AND at <= ?', new Date(practiceDay(now, 1 - DAYS_BACK)).toISOString(), new Date(now).toISOString());
  const today = week.filter(({ at }) => Date.parse(at) >= practiceDay(now)).length;
  return today === 1 && week.length > 1 ? week.length : undefined;
}

/** For the Coach, which hears of it before its own advice. */
export function workLine(app: AppContext): string[] {
  const kept = keptIn(app);
  return kept ? [`${dayOf(kept.at, app.clock.now())}, they said they would work on this: “${WORK[kept.topic]}” ${sinceSays(kept.topic, sinceThen(app, kept.at))}`] : [];
}

function sinceSays(topic: PlayTopic, since: Since): string {
  if (!since.games) return 'Your next game counts.';
  const games = `${since.games} ${since.games === 1 ? 'game' : 'games'} since`;
  const { wrong, of, clearly } = since.count(topic);
  if (!of) return topic === 'won-games' && since.looked ? `${games}, none that you were winning.` : `${games}, not looked through yet.`;
  const some = topic === 'won-games' ? 'where you were winning' : since.withoutBullet ? 'counted (bullet isn’t)' : 'looked through';
  const went = WENT[topic];
  return `${games}${of < since.games ? `, ${of} ${some}` : ''}: ${wrong ? `${went.wrong}${of > 1 ? ` in ${wrong}` : ''}` : went.right}.${clearly ? ` Clearly ${clearly} than before.` : ''}`;
}
