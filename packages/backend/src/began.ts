// What has happened since the Player began with the app. Asked "have I got better since we started?", the Coach gave a rating's
// rise since the spring, bullet's from June among them, which had fallen since; and of a month's Second chances it knew a week.
import { dayInFull } from '@chess-coach/shared/player-picture';
import { RATING, ratingName } from '@chess-coach/shared/rating';
import { one } from './db.ts';
import type { AppContext } from './handlers/index.ts';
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
  const games = ownRows(db).filter((g) => Date.parse(g.played_at) > at).length;
  const ratings = ratingsSince(db, at).slice(0, POOLS).map(({ from, games: n, story }) =>
    `${ratingName(story)} rating ${from} then, ${story.now} now, ${n} rated ${n === 1 ? 'game' : 'games'} later: ${story.verdict === 'early' ? 'too few to say whether that is more than luck' : `${RATING[story.verdict].toLowerCase()}${story.sure || story.verdict === 'same' ? '' : ', probably'}`}.`);
  const tries = [...firstTries(db).values()].flat();
  const back = tries.filter((t) => t.before);
  const right = (of: typeof tries) => of.filter((t) => t.sound).length;
  return [[
    `Since they began with this app, on ${dayInFull(first)}, ${days} days ago: ${games} ${games === 1 ? 'game' : 'games'}.`,
    ...ratings,
    ...(tries.length ? [`In Second chances they tried ${tries.length} of their own positions, ${right(tries)} right at once${back.length ? `; ${back.length} of these had come back from an earlier day, ${right(back)} right` : ''}.`] : []),
  ].join(' ')];
}
