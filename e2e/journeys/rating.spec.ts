// Feature map: Your rating, in the Player Profile.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, test, type AppFixture } from '../fixtures/app.ts';
import { updateProfile } from '../../packages/backend/src/profile.ts';

const NOW = Date.parse('2026-01-01T12:00:00Z');
const DAY = 24 * 60 * 60_000;
/** What Lichess has of the linked Player, up to today: the rating after each game, and how many a day. */
let ratings: number[] = [];
let perDay = 1 / 1.5;

function lichess(url: URL): Response {
  if (!url.pathname.startsWith('/api/games/user/')) return new Response('', { status: 404 });
  const since = Number(url.searchParams.get('since') ?? 0);
  const until = Number(url.searchParams.get('until') ?? Infinity);
  const lines = ratings.flatMap((after, i) => {
    const at = NOW - ((ratings.length - i) / perDay) * DAY;
    if (at < since || at >= until) return [];
    const moved = after - (ratings[i - 1] ?? after);
    const [date, time] = new Date(at).toISOString().split('T') as [string, string];
    const pgn = `[Event "Rated rapid game"]\n[Site "https://lichess.org/g${String(i).padStart(7, '0')}"]\n[White "Us"]\n[Black "Them${i}"]\n[Result "1-0"]\n[UTCDate "${date.replaceAll('-', '.')}"]\n[UTCTime "${time.slice(0, 8)}"]\n`
      + `[WhiteElo "${after - moved}"]\n[BlackElo "1500"]\n[WhiteRatingDiff "${moved}"]\n[TimeControl "600+0"]\n\n1. e4 e5 1-0\n`;
    return [JSON.stringify({ id: `g${String(i).padStart(7, '0')}`, status: 'resign', variant: 'standard', createdAt: at, pgn })];
  });
  return new Response(lines.join('\n'));
}
/** Lichess keeps the past year back until this is over. */
let pastYear: Promise<unknown> = Promise.resolve();
test.use({ appOptions: { fetch: (async (input) => {
  const url = new URL(String(input));
  if (Number(url.searchParams.get('since')) < NOW - 40 * DAY) await pastYear;
  return lichess(url);
}) as typeof fetch } });

/** Up and down by 6 around 1500, then the changes given. */
const level = (n: number) => Array.from({ length: n }, (_, i) => 1500 + 6 * (i % 2));
test.beforeEach(() => { perDay = 1 / 1.5; pastYear = Promise.resolve(); });
const region = (page: Page) => page.getByRole('region', { name: 'Your rating' });
function link(app: AppFixture): void {
  app.clock.advance(NOW - app.clock.now().getTime());
  updateProfile(app.app.db, { rating: { site: 'lichess', username: 'Us', rating: 1500, pool: 'rapid' } });
}

for (const [width, height] of [[1280, 800], [390, 664], [320, 568]] as const) {
  test(`at ${width}px, the Player Profile says whether a year of rated games shows progress`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    ratings = [...level(120), ...Array.from({ length: 100 }, (_, i) => 1500 + Math.round(1.5 * i) + 6 * (i % 2))];
    link(app);
    await page.setViewportSize({ width, height });
    await page.reload();
    await expect.poll(async () => (await app.rows('games')).length).toBeGreaterThan(10);
    await page.goto(`${app.url}/#/profile`);
    // The first look brought 30 days; opening the Player Profile brings in the rest of the year.
    await expect(region(page).getByTestId('rating-verdict')).toHaveText('You’re better than in February 2025.');
    await expect(region(page).getByText(/^Up 155 in 219 rated games, from 1500 in February 2025\. That is more than luck\.$/)).toBeVisible();
    await expect(region(page).getByText('1655', { exact: true })).toBeVisible();
    await expect(region(page).getByRole('img', { name: 'On Lichess rapid, your rating went from 1500 in February 2025 to 1655.' })).toBeVisible();
    await expect(region(page).getByRole('status')).toHaveCount(0);
    expect(await app.rows('coach_calls')).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('names the day where the rating began within a month', async ({ paired: page, app }) => {
  ratings = [...level(120), ...Array.from({ length: 100 }, (_, i) => 1500 + Math.round(1.5 * i) + 6 * (i % 2))];
  perDay = 10;
  link(app);
  await page.reload();
  await expect.poll(async () => (await app.rows('games')).length).toBeGreaterThan(10);
  await page.goto(`${app.url}/#/profile`);
  await expect(region(page).getByTestId('rating-verdict')).toHaveText(/^You’re better than on \d+ December\.$/);
  await expect(region(page).getByText(/ from 1500 on \d+ December\. That is/)).toBeVisible();
});

test('a bad week is set beside the bad weeks everyone has', async ({ paired: page, app }) => {
  ratings = [...level(200), ...Array.from({ length: 10 }, (_, i) => 1506 - 6 * (i + 1))];
  link(app);
  await page.reload();
  await expect.poll(async () => (await app.rows('games')).length).toBeGreaterThan(10);
  await page.goto(`${app.url}/#/profile`);
  await expect(region(page).getByTestId('rating-verdict')).toHaveText('No clear change.');
  await expect(region(page).getByText(/^You’re 60 below your recent high, 1506 on \d+ \w+\. That is ordinary: in any 100 games half of all players fall about as far\.$/)).toBeVisible();
});

test('says nothing about progress while the past year is still coming in', async ({ paired: page, app }) => {
  // The last month alone, two games a day, is up far past luck; the year is back where it began.
  ratings = [...level(140), ...Array.from({ length: 80 }, (_, i) => 1380 + Math.floor(1.5 * i) + 6 * (i % 2))];
  perDay = 2.5;
  let send = () => {};
  pastYear = new Promise<void>((done) => { send = done; });
  link(app);
  await page.reload();
  await expect.poll(async () => (await app.rows('games')).length).toBeGreaterThan(60);
  await page.goto(`${app.url}/#/profile`);
  await expect(region(page).getByRole('status')).toHaveText('Your desktop is fetching your games of the past year. This follows along.');
  await expect(region(page).getByText('1504', { exact: true })).toBeVisible();
  await expect(region(page).getByTestId('rating-verdict')).toHaveCount(0);
  send();
  await expect(region(page).getByTestId('rating-verdict')).toHaveText('No clear change.');
});

test('without an account, and with too few games, it says what is missing', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/profile`);
  await expect(region(page).getByText('Link your Lichess or chess.com account above', { exact: false })).toBeVisible();
  ratings = level(20);
  link(app);
  await page.goto(`${app.url}/#/`);
  await page.reload();
  await expect.poll(async () => (await app.rows('games')).length).toBeGreaterThan(10);
  await page.goto(`${app.url}/#/profile`);
  await expect(region(page).getByTestId('rating-verdict')).toHaveText('Too early to say.');
  await expect(region(page).getByText('It takes at least 51 rated games at one time control to tell progress from luck. You have 20 here.')).toBeVisible();
});

test('games of two other people on one site don’t take the Player’s own rating away', async ({ paired: page, app }) => {
  ratings = level(20);
  link(app);
  const theirs = ['Friend', 'Stranger'].map((name, i) => `[Site "Chess.com"]\n[White "${name}"]\n[Black "Them"]\n[Result "1-0"]\n[UTCDate "2025.12.2${i}"]\n[UTCTime "18:00:00"]\n[WhiteElo "2100"]\n[BlackElo "1500"]\n[TimeControl "600"]\n\n1. e4 e5 2. ${['Nf3', 'Nc3'][i]} 1-0`);
  await (await CoachClient.connect(app.url, app.token)).request('games.importPgns', { names: ['Friend', 'Stranger'], pgn: theirs.join('\n\n') });
  await page.goto(`${app.url}/#/`);
  await page.reload();
  await expect.poll(async () => (await app.rows('games')).length).toBeGreaterThan(12);
  await page.goto(`${app.url}/#/profile`);
  await expect(region(page).getByTestId('rating-verdict')).toHaveText('Too early to say.');
  await expect(region(page).getByRole('button')).toHaveCount(1);
});
