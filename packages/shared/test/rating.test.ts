import { describe, expect, it } from 'vitest';
import { comesBack, fallSays, inRatingOrder, luckIn, ratingStory, type RatedGame, type RatingStory } from '../src/rating.ts';

const DAY = 24 * 60 * 60_000;
const NOW = Date.parse('2026-12-01T18:00:00Z');
const RAPID = { site: 'lichess', pool: 'rapid' } as const;

/** A small random generator with a seed, so every run plays the same games. */
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A settled player's year: games against equals, a rating that moves about `k / 2` a game, and a strength that moves by `gain` in all. */
function year(games: number, { gain = 0, k = 11, seed = 1 } = {}): RatedGame[] {
  const roll = dice(seed);
  const win = (gap: number) => 1 / (1 + 10 ** (-gap / 400));
  let rating = 1500;
  const out: RatedGame[] = [];
  for (let i = -200; i < games; i++) {
    const opponent = rating + 120 * (roll() - 0.5);
    const strength = 1500 + (gain * Math.max(0, i)) / games;
    rating += k * (Number(roll() < win(strength - opponent)) - win(rating - opponent));
    if (i >= 0) out.push({ at: NOW - ((games - 1 - i) * 360 * DAY) / games, rating: Math.round(rating) });
  }
  return out;
}
const share = (of: (seed: number) => boolean) => Array.from({ length: 400 }, (_, seed) => of(seed + 1)).filter(Boolean).length / 400;
const verdict = (games: RatedGame[]) => ratingStory(RAPID, games)!.verdict;

describe('a rating over a year', () => {
  it('calls luck progress no more often than it says, whatever the site moves a rating by', () => {
    for (const k of [11, 16, 24]) {
      expect(share((seed) => verdict(year(200, { k, seed })) === 'up'), `${k}`).toBeLessThan(0.1);
      expect(share((seed) => verdict(year(200, { k, seed })) === 'down'), `${k}`).toBeLessThan(0.1);
    }
  });
  it('sees a real gain of 150 most of the time', () => {
    expect(share((seed) => verdict(year(200, { gain: 150, seed })) === 'up')).toBeGreaterThan(0.75);
    expect(share((seed) => verdict(year(200, { gain: -150, seed })) === 'down')).toBeGreaterThan(0.75);
  });
  it('is sure only of a change well past what luck does', () => {
    const to = (by: number) => ratingStory(RAPID, Array.from({ length: 201 }, (_, i) => ({ at: NOW - (200 - i) * DAY, rating: 1500 + (i % 2 ? 6 : 0) + Math.round((by * i) / 200) })));
    expect(to(50)).toMatchObject({ verdict: 'same', sure: false });
    expect(to(80)).toMatchObject({ verdict: 'up', sure: false });
    expect(to(130)).toMatchObject({ verdict: 'up', sure: true });
    expect(to(-130)).toMatchObject({ verdict: 'down', sure: true });
  });
  it('waits for enough games, and says how many', () => {
    expect(ratingStory(RAPID, year(50))).toMatchObject({ verdict: 'early', games: 50, needs: 51, young: false, fall: null });
    expect(verdict(year(51))).not.toBe('early');
    expect(ratingStory(RAPID, [])).toBeNull();
  });
  it('promises no more games than it may take, before it knows', () => {
    // 1500, 1506, 1500: too few to tell whether the account is new.
    for (const n of [2, 12, 31]) expect(ratingStory(RAPID, Array.from({ length: n }, (_, i) => ({ at: NOW + i * DAY, rating: 1500 + 6 * (i % 2) })))).toMatchObject({ verdict: 'early', needs: 51 });
  });
  it('draws the rating the comparison starts from, also with more games that day', () => {
    // Two hours apart: up by 88 on the first day, then 1572 or 1580.
    const games = Array.from({ length: 54 }, (_, i) => ({ at: Date.parse('2025-12-28T00:00:00Z') + (i * DAY) / 12, rating: i < 12 ? 1500 + 8 * i : i % 2 ? 1572 : 1580 }));
    const { line, then, now } = ratingStory(RAPID, games)!;
    expect([then, now]).toEqual([1500, 1572]);
    expect(line.map(([, rating]) => rating)).toEqual([1500, 1588, 1572, 1572, 1572, 1572]);
  });
  it('takes the first games of a new account for finding a level, not for progress', () => {
    // From 1500 down to 1000 in a dozen games, then level.
    const finding = Array.from({ length: 12 }, (_, i) => ({ at: NOW - 361 * DAY + i, rating: 1500 - 45 * i }));
    const after = year(150).map((g) => ({ ...g, rating: g.rating - 500 }));
    expect(ratingStory(RAPID, [...finding, ...after])!.then).toBeLessThan(1150);
    expect(ratingStory(RAPID, [...finding, ...after.slice(0, 90)])).toMatchObject({ verdict: 'early', games: 102, needs: 111, young: true });
  });
  it('never takes a verdict back, or asks for more games, as each game moves the rating less', () => {
    // 24 points a game at first, 12 in the end.
    const slowing = Array.from({ length: 200 }, (_, i) => Math.max(12, 24 - Math.floor(i / 8))).reduce<RatedGame[]>((games, step, i) => [...games, { at: NOW - (200 - i) * DAY, rating: (games.at(-1)?.rating ?? 600) + (i % 2 ? step : -step) }], []);
    const stories = slowing.slice(20).map((_, i) => ratingStory(RAPID, slowing.slice(0, i + 21))!);
    expect(new Set(stories.map((s) => s.needs))).toEqual(new Set([51]));
    expect(stories.slice(30).filter((s) => s.verdict === 'early')).toEqual([]);
  });
  it('compares with a year ago, not with the start of an old account', () => {
    const old = year(300, { seed: 3 }).map((g) => ({ at: g.at - 400 * DAY, rating: g.rating - 600 }));
    expect(ratingStory(RAPID, [...old, ...year(200, { seed: 4 })])!.then).toBeGreaterThan(1350);
  });
  it('keeps one point a day for the line, the last of each', () => {
    const { line } = ratingStory(RAPID, year(400))!;
    expect(line.length).toBeLessThanOrEqual(361);
    expect(line.at(-1)).toEqual([NOW, year(400).at(-1)!.rating]);
  });
});

it('sets a fall beside the falls everyone has, and leaves it out when small', () => {
  const level = Array.from({ length: 200 }, (_, i) => ({ at: NOW - (200 - i) * (DAY / 2), rating: 1500 + 6 * (i % 2) }));
  const drop = (by: number) => [...level, ...Array.from({ length: by / 6 }, (_, i) => ({ at: NOW + i, rating: level.at(-1)!.rating - 6 * (i + 1) }))];
  expect(ratingStory(RAPID, drop(30))).toMatchObject({ verdict: 'same', fall: null });
  // Half of players fall 10 steps in 100 games, and one in ten 17: 60 and 100 where a game moves a rating by 6.
  expect(ratingStory(RAPID, drop(60))).toMatchObject({ verdict: 'same', now: 1446, fall: { by: 60, best: 1506, half: 60, tenth: 100 } });
  const far = ratingStory(RAPID, drop(300))!;
  expect(far).toMatchObject({ verdict: 'down', fall: { by: 300 } });
  expect(fallSays(far.fall!)).toContain('one in ten players falls as far');
  // Nobody is told that the old best comes back: few are there again soon.
  expect(comesBack(far.fall!)).toContain('don’t promise it');
  expect(comesBack({ ...far.fall!, by: 60 })).toBe('');
});

it('lets luck reach further with more games and bigger steps, up to a point', () => {
  expect(luckIn(50, 6)).toBeLessThan(luckIn(200, 6));
  expect(luckIn(1000, 6) - luckIn(500, 6)).toBeLessThan(1);
  expect(Math.round(luckIn(500, 6))).toBe(73);
  expect(luckIn(200, 9)).toBeGreaterThan(luckIn(200, 6));
});

it('shows a rating that says something first, then the one played most lately', () => {
  const at = (pool: string, games: RatedGame[]): RatingStory => ratingStory({ site: 'lichess', pool }, games)!;
  const early = at('classical', year(20));
  const longAgo = at('blitz', year(300).map((g) => ({ ...g, at: g.at - 200 * DAY })));
  const lately = at('rapid', year(100));
  expect(inRatingOrder([early, longAgo, lately]).map((s) => s.pool)).toEqual(['rapid', 'blitz', 'classical']);
  // With too few of each, too: a new account's first games, left out of the verdict, are still what they play.
  const settling = at('blitz', Array.from({ length: 40 }, (_, i) => ({ at: NOW + i * DAY, rating: 1500 - 40 * Math.min(i, 10) - (i % 2) * 6 })));
  const few = at('rapid', Array.from({ length: 6 }, (_, i) => ({ at: NOW + (34 + i) * DAY, rating: 800 + 30 * (i % 2) })));
  expect(inRatingOrder([few, settling]).map((s) => s.pool)).toEqual(['blitz', 'rapid']);
});
