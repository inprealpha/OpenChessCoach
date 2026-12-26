// What was done with the app in the last weeks, in numbers: `npm start -- --counts`. For a Player who
// wants to tell someone how much they use it. It holds no names, games, positions, moves or words,
// and only this terminal shows it. A day of the same numbers is what usage.ts sends for a Player who
// agreed to that.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { practiceDay } from '@chess-coach/shared/second-chance';
import { COUNT_NAMES, COUNTS, type CountName } from '@chess-coach/shared/usage';
import { systemClock, type Clock } from './clock.ts';
import { MAX_LOGGED_CALLS } from './coach/service.ts';
import { all, DB_FILE, MIGRATIONS, one, type Db } from './db.ts';
import { FIRST_ATTEMPTS } from './profile.ts';
import { appVersion } from './runtime.ts';
import { copiesOf } from './second-chances.ts';

const WEEKS = 4;

/**
 * Games are counted on the day they were played, or brought in where the game doesn't say; a second
 * chance once a day, and only the Player's own; a Lesson on the day it was last worked on; `aboutMistakes` are Why Questions
 * about the Player's own.
 */
export type WeekCounts = { days: number } & Record<CountName, number>;

/** In `day_counts`: the Player went on in a Lesson before the Coach's words about their move had arrived. */
export const LEFT_LESSON = 'left:lesson-turn';

const pad = (n: number) => String(n).padStart(2, '0');
/** The Player's date at a day's start, which is 4 in the morning. */
export const dateOf = (start: number) => {
  const d = new Date(start);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const between = (at: string) => `${at} >= ? AND ${at} < ?`;

export function countsBetween(db: Db, from: string, to: string): WeekCounts {
  const n = (sql: string) => one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${sql}`, from, to)!.n;
  const day = (at: string) => practiceDay(Date.parse(at));
  const chanceDays = (sql: string) => all<{ position: string; at: string }>(db, sql, from, to).map((r) => `${day(r.at)} ${r.position}`);
  const tried = new Set(chanceDays(`SELECT position, at FROM chance_tries WHERE uci IS NOT NULL AND level IS NULL AND ${between('at')}`));
  // A try made away from the desktop comes without its opening.
  const opened = new Set([...chanceDays(`SELECT position, at FROM chance_opens WHERE ${between('at')}`), ...tried]);
  const done = [
    ['chance_opens', 'at'], ['chance_tries', 'at'], ['reviews', 'created_at'], ['lesson_progress', 'updated_at'],
    ['puzzle_attempts', 'attempted_at'], ['coach_calls', 'at'], ["games WHERE kind = 'engine' AND", 'imported_at'],
  ].flatMap(([table, at]) => all<{ at: string }>(db, `SELECT ${at} AS at FROM ${table}${table!.endsWith('AND') ? '' : ' WHERE'} ${between(at!)}`, from, to));
  const copies = copiesOf(db);
  const lessonWordsLeft = one<{ n: number }>(
    db, 'SELECT COALESCE(SUM(times), 0) AS n FROM day_counts WHERE name = ? AND day >= ? AND day < ?', LEFT_LESSON, dateOf(Date.parse(from)), dateOf(Date.parse(to)),
  )!.n;
  const why = `coach_calls WHERE job = 'why' AND ${between('at')}`;
  return {
    days: new Set(done.map((r) => day(r.at))).size,
    games: all<{ id: number }>(db, `SELECT id FROM games WHERE kind = 'imported' AND source <> 'sample' AND ${between('played_at')}`, from, to).filter((g) => !copies.has(g.id)).length,
    reviews: n(`reviews r JOIN games g ON g.id = r.game_id WHERE g.source <> 'sample' AND ${between('r.created_at')}`),
    engineGames: n(`games WHERE kind = 'engine' AND ${between('imported_at')}`),
    chances: opened.size,
    left: opened.size - tried.size,
    firstTries: n(`chance_tries WHERE first = 1 AND uci IS NOT NULL AND level IS NULL AND ${between('at')}`),
    found: n(`chance_tries WHERE first = 1 AND grade IN ('Best', 'Good') AND level IS NULL AND ${between('at')}`),
    lessonsFinished: n(`lesson_progress WHERE completed = 1 AND ${between('updated_at')}`),
    lessonsPartWay: n(`lesson_progress WHERE completed = 0 AND ${between('updated_at')}`),
    // A call the Player left isn't in the log.
    lessonWords: n(`coach_calls WHERE job = 'lesson-turn' AND raw_reply IS NOT NULL AND ${between('at')}`) + lessonWordsLeft,
    lessonWordsLeft,
    puzzles: n(`${FIRST_ATTEMPTS} AND ${between('attempted_at')}`),
    questions: n(why),
    aboutMistakes: n(`${why} AND json_extract(brief, '$.move.grade') IN ('Mistake', 'Blunder')
      AND json_extract(brief, '$.playerSide') = json_extract(brief, '$.sideToMove') AND json_extract(brief, '$.ownGame') IS NULL`),
  };
}

/** The last seven days with today, then the weeks before, newest first. */
export function weekCounts(db: Db, clock: Clock): WeekCounts[] {
  const now = clock.now().getTime();
  const start = (weeks: number) => new Date(practiceDay(now, 1 - 7 * weeks)).toISOString();
  return Array.from({ length: WEEKS }, (_, i) => countsBetween(db, start(i + 1), start(i)));
}

export function countsText(db: Db, clock: Clock): string {
  const weeks = weekCounts(db, clock);
  const line = (name: string, of: (w: WeekCounts) => number) => {
    const [now, ...before] = weeks.map(of);
    return `${name}: ${now}  (before: ${before.join(', ')})`;
  };
  // Only the newest Coach calls are kept, so with a full log older weeks may miss some.
  const full = one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM coach_calls')!.n >= MAX_LOGGED_CALLS;
  return [
    `OpenChessCoach ${appVersion()}: the last 7 days on this desktop, and the ${WEEKS - 1} weeks before, newest first`,
    line('Days with something saved', (w) => w.days),
    ...COUNT_NAMES.map((name) => line(COUNTS[name], (w) => w[name])),
    ...(full ? ['Older questions to the Coach may be missing: only the newest Coach calls are kept.'] : []),
    '',
  ].join('\n');
}

/** Reads the desktop's data without changing it, also while the app is running. */
export function countsReport(dataDir: string, clock: Clock = systemClock): { text: string } | { problem: string } {
  const file = join(dataDir, DB_FILE);
  if (!existsSync(file)) return { problem: `There is nothing to count yet in ${dataDir}.` };
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 3000');
    const { version } = one<{ version: number }>(db, 'SELECT version FROM schema_version') ?? { version: 0 };
    if (version < MIGRATIONS.length) return { problem: 'Start the app once after an update, then ask for the counts again.' };
    return { text: countsText(db, clock) };
  } finally {
    db.close();
  }
}
