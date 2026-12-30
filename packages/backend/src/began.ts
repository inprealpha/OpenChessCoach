// What has happened since the Player began with the app. Asked "have I got better since we started?", the Coach gave a rating's
// rise since the spring, bullet's from June among them, which had fallen since; and of a month's Second chances it knew a week.
import { dayInFull } from '@chess-coach/shared/player-picture';
import { RATING, ratingName } from '@chess-coach/shared/rating';
import { one } from './db.ts';
import type { AppContext } from './handlers/index.ts';
import { triesSay } from './lately.ts';
import { ownRows } from './player-picture.ts';
import { ratingsSince } from './rating.ts';
import { firstTries } from './second-chances.ts';

/** Within the first week "the last 7 days" says it. */
const AFTER_DAYS = 7;
const DAY = 86_400_000;
const POOLS = 3;

export function sinceTheyBegan({ db, clock }: AppContext): string[] {
  const first = one<{ at: string | null }>(db, "SELECT MIN(imported_at) AS at FROM games WHERE source <> 'sample'")?.at;
  const days = first ? Math.floor((clock.now().getTime() - Date.parse(first)) / DAY) : 0;
  if (!first || days < AFTER_DAYS) return [];
  const at = Date.parse(first);
  const games = ownRows(db, -1, first).length;
  const ratings = ratingsSince(db, at).slice(0, POOLS).map((r) =>
    // A new account is judged from where it had settled: "1161 then, 945 now, no clear change" was said of one that had fallen to 961 by then.
    `${ratingName(r)} rating ${r.then} ${r.since > at ? `on ${dayInFull(new Date(r.since).toISOString())}` : 'then'}, ${r.now} now, ${r.games} rated ${r.games === 1 ? 'game' : 'games'} later: ${r.verdict === 'early' ? 'too few to say whether that is more than luck' : `${RATING[r.verdict].toLowerCase()}${r.sure || r.verdict === 'same' ? '' : ', probably'}`}.`);
  const tries = triesSay([...firstTries(db).values()].flat());
  return [[
    `Since they began with this app, on ${dayInFull(first)}, ${days} days ago: ${games} ${games === 1 ? 'game' : 'games'}.`,
    ...ratings,
    ...(tries ? [`In Second chances they ${tries}`] : []),
  ].join(' ')];
}
