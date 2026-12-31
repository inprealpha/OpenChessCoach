// Am I getting better? Answered by the rating of the Player's own account, and by how far luck alone
// moves such a rating. A cleverer reading of the same games follows later results no better
// than the site's own number, so that number is what is shown. docs/research/rating-progress.md has the
// measurements behind every constant here.
import type { RatingSite } from './protocol.ts';

const DAY = 24 * 60 * 60_000;
/** The stretch a rating is judged over: a shorter one is nearly all luck. */
export const RATING_DAYS = 365;

/** The Player's rating right after one rated game. */
export interface RatedGame {
  at: number;
  rating: number;
}

export const SITE_NAME: Record<RatingSite, string> = { lichess: 'Lichess', chesscom: 'chess.com' };
/** What a rating is called wherever the Player or the Coach reads of it, such as "chess.com rapid". */
export const ratingName = ({ site, pool }: { site: RatingSite; pool: string }): string => `${SITE_NAME[site]} ${pool.replace('chess_', '').toLowerCase()}`;

export type RatingVerdict = 'up' | 'down' | 'same' | 'early';
/** What the Coach hears of a verdict. */
export const RATING = { up: 'Getting better', down: 'Slipped', same: 'No clear change' } as const;

/** One rating of the Player's (a site and time control) over the year up to its last game. */
export interface RatingStory {
  site: RatingSite;
  /** The site's name for the time control, such as "rapid" or "chess_blitz". */
  pool: string;
  verdict: RatingVerdict;
  /** The rating moved so far past luck that the direction is hardly in doubt. */
  sure: boolean;
  now: number;
  /** Where the comparison starts; the same as `now` while it is too early. */
  then: number;
  since: number;
  /** Rated games since then; while it is too early, all there are, with how many it takes. */
  games: number;
  needs: number;
  /** How far luck alone moves this rating over so many games, nine times in ten. */
  luck: number;
  /** How far one game usually moves it; 0 where no game has. */
  step: number;
  /** The lowest and highest it was in the past year. */
  range: readonly [number, number];
  /** A new account, whose first games moved the rating far. */
  young: boolean;
  /**
   * How far the rating is below its recent best, when that is enough to feel like a bad
   * spell, beside how far half of all players, and one in ten, fall somewhere in any 100 games.
   * For the Coach also in a year that is down; the Player Profile then says only that.
   */
  fall: { by: number; best: number; at: number; half: number; tenth: number } | null;
  /** Where the comparison starts, then the last rating of each day played, oldest first: [when, rating]. */
  line: [number, number][];
}

/** How many times luck's reach a change is when it is said flatly: nearer to luck, one in six is back past its start 100 games later; from here, one in twelve. */
const SURE = 1.5;
/** Rated games it takes, after the start has settled, before anything is said. */
export const RATING_GAMES = 50;
/** A new account's rating is still finding its level: its first games are no progress. */
const SETTLES_IN = 60;
/** A recent best is one of the last 100 games, and of the last three months. */
const RECENT = 100;
const RECENT_DAYS = 90;

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

/** How far each game moved the rating; draws between equals move it by nothing and say nothing. */
const steps = (games: readonly RatedGame[]): number[] => games.slice(1).map((g, i) => Math.abs(g.rating - games[i]!.rating)).filter((s) => s > 0);

/**
 * How far luck alone moves a rating over `games` games, nine times in ten: a player whose strength
 * never changes stays inside, by simulation, 88 times in 100. `step` is how far one game usually moves it.
 */
export function luckIn(games: number, step: number): number {
  return 1.645 * 18 * Math.sqrt(step * (1 - Math.exp(-0.00268 * step * games)));
}

/** The rating's story from its games, oldest first; null without any. */
export function ratingStory(of: Pick<RatingStory, 'site' | 'pool'>, all: readonly RatedGame[]): RatingStory | null {
  const last = all.at(-1);
  if (!last) return null;
  const year = all.filter((g) => last.at - g.at <= RATING_DAYS * DAY);
  const step = median(steps(year.slice(-RECENT)));
  // Set beside the twenty games after them, never the latest: those move the rating less and less, and would take a verdict back.
  // Until those are in, nobody knows: `needs` is then the least it takes.
  const unsettled = year.length > 30 && median(steps(year.slice(0, 11))) > 1.5 * median(steps(year.slice(10, 31)));
  const games = year.slice(unsettled ? SETTLES_IN : 0);
  const first = games[0] ?? last;
  const daysOf = (of: readonly RatedGame[]) => [...new Map(of.map((g): [number, [number, number]] => [Math.floor(g.at / DAY), [g.at, g.rating]])).values()];
  const days = daysOf(games);
  const line: RatingStory['line'] = days[0] && days[0][0] !== first.at ? [[first.at, first.rating], ...days] : days;
  const needs = RATING_GAMES + (unsettled ? SETTLES_IN : 0) + 1;
  const story = { ...of, now: last.rating, then: first.rating, since: first.at, games: games.length - 1, needs, luck: Math.round(luckIn(games.length - 1, step)), step, range: [Math.min(...year.map((g) => g.rating)), Math.max(...year.map((g) => g.rating))] as [number, number], young: unsettled, line };
  if (year.length < needs || !step) return { ...story, verdict: 'early', sure: false, then: last.rating, games: year.length, line: daysOf(year), fall: null };
  const change = last.rating - first.rating;
  const verdict = change >= story.luck ? 'up' : change <= -story.luck ? 'down' : 'same';
  return { ...story, verdict, sure: Math.abs(change) >= SURE * story.luck, fall: fallOf(games.slice(-RECENT - 1).filter((g) => last.at - g.at <= RECENT_DAYS * DAY), step) };
}

const dayOf = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/** A fall from the recent best and how many people have one like it, for the Player and the Coach alike. */
export const fallSays = ({ by, best, at, half, tenth }: NonNullable<RatingStory['fall']>): string =>
  `You’re ${by} below your recent high, ${best} on ${dayOf(at)}. ${by <= 1.2 * half ? 'That is ordinary: in any 100 games half of all players fall about as far.' : `In any 100 games, ${by < tenth ? 'fewer than half of all players fall' : 'one in ten players falls'} as far.`}`;

/**
 * Asked "Will I get my rating back?", the Coach found "good reason for hope" after a fall of 161. Of about 100 chess.com players who fell
 * 100 or more, 13 in 100 were at the old best again within 100 games and 28 within 200; on Lichess in 2014, 32 and 53.
 */
const FAR = 100;
export const comesBack = ({ by }: NonNullable<RatingStory['fall']>): string =>
  (by < FAR ? '' : `Most players who fall ${FAR} or more aren’t back at that high 100 games later: a high is partly luck, so don’t promise it.`);

/** For the Coach where there is no such fall: asked "Is it normal to lose 200 points?" by somebody with 80 games, it said that the app hadn't counted it. */
export const usualFall = (step: number): string => `In any 100 games half of all players fall about ${toTen(10 * step)} points from their high, and one in ten about ${toTen(17 * step)}.`;

const toTen = (points: number): number => Math.round(points / 10) * 10;

function fallOf(recent: readonly RatedGame[], step: number): RatingStory['fall'] {
  const best = recent.reduce((a, b) => (b.rating > a.rating ? b : a));
  const by = best.rating - recent.at(-1)!.rating;
  return by < 6 * step ? null : { by, best: best.rating, at: best.at, half: toTen(10 * step), tenth: toTen(17 * step) };
}

/** Which rating to show first: one that says something, then the one played most lately. */
export function inRatingOrder(stories: readonly RatingStory[]): RatingStory[] {
  const lately = (s: RatingStory) => s.line.filter(([at]) => at >= Math.max(...stories.map((o) => o.line.at(-1)?.[0] ?? 0)) - 90 * DAY).length;
  return [...stories].sort((a, b) => Number(a.verdict === 'early') - Number(b.verdict === 'early') || lately(b) - lately(a) || b.games - a.games);
}
