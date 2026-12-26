// Feature map: Your rating, in the Player Profile.
import type { Page } from '@playwright/test';
import { expect, test, type AppFixture } from '../fixtures/app.ts';
import { updateProfile } from '../../packages/backend/src/profile.ts';

const NOW = Date.parse('2026-01-01T12:00:00Z');
const DAY = 24 * 60 * 60_000;
/** What Lichess has of the linked Player: a game each day and a half of the last year, the rating after each. */
let ratings: number[] = [];

function lichess(url: URL): Response {
  if (!url.pathname.startsWith('/api/games/user/')) return new Response('', { status: 404 });
  const since = Number(url.searchParams.get('since') ?? 0);
  const until = Number(url.searchParams.get('until') ?? Infinity);
  const lines = ratings.flatMap((after, i) => {
    const at = NOW - (ratings.length - i) * 1.5 * DAY;
    if (at < since || at >= until) return [];
    const moved = after - (ratings[i - 1] ?? after);
    const [date, time] = new Date(at).toISOString().split('T') as [string, string];
    const pgn = `[Event "Rated rapid game"]\n[Site "https://lichess.org/g${String(i).padStart(7, '0')}"]\n[White "Us"]\n[Black "Them${i}"]\n[Result "1-0"]\n[UTCDate "${date.replaceAll('-', '.')}"]\n[UTCTime "${time.slice(0, 8)}"]\n`
      + `[WhiteElo "${after - moved}"]\n[BlackElo "1500"]\n[WhiteRatingDiff "${moved}"]\n[TimeControl "600+0"]\n\n1. e4 e5 1-0\n`;
    return [JSON.stringify({ id: `g${String(i).padStart(7, '0')}`, status: 'resign', variant: 'standard', createdAt: at, pgn })];
  });
  return new Response(lines.join('\n'));
}
test.use({ appOptions: { fetch: (async (input) => lichess(new URL(String(input)))) as typeof fetch } });

/** Up and down by 6 around 1500, then the changes given. */
const level = (n: number) => Array.from({ length: n }, (_, i) => 1500 + 6 * (i % 2));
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
    await expect(region(page).getByTestId('rating-verdict')).toHaveText('You’re getting better.');
    await expect(region(page).getByText(/^Up 155 in 219 games since February 2025\. Nine times in ten, luck alone moves it \d\d or less\.$/)).toBeVisible();
    await expect(region(page).getByText('1655', { exact: true })).toBeVisible();
    await expect(region(page).getByRole('img', { name: /^On Lichess rapid, your rating went from 1500 in February 2025 to 1655\. Nine times in ten, luck alone would leave it between 14\d\d and 15\d\d\.$/ })).toBeVisible();
    await expect(region(page).getByRole('status')).toHaveCount(0);
    expect(await app.rows('coach_calls')).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('a bad week is set beside the bad weeks everyone has', async ({ paired: page, app }) => {
  ratings = [...level(200), ...Array.from({ length: 10 }, (_, i) => 1506 - 6 * (i + 1))];
  link(app);
  await page.reload();
  await expect.poll(async () => (await app.rows('games')).length).toBeGreaterThan(10);
  await page.goto(`${app.url}/#/profile`);
  await expect(region(page).getByTestId('rating-verdict')).toHaveText('No clear change.');
  await expect(region(page).getByText(/^You’re 60 below your recent high, 1506 on \d+ \w+\. That is ordinary: in any 100 games, half of all players fall 60 or more, and one in ten falls 100\.$/)).toBeVisible();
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
  await expect(region(page).getByText('It takes 51 rated games at one time control to tell progress from luck. You have 20 here.')).toBeVisible();
});
