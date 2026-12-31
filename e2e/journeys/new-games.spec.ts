// Feature map: New games by themselves. A Player who linked an account finds the games they finished
// there on the main menu, without a tap (#192).
import { setTimeout as wait } from 'node:timers/promises';
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { updateProfile } from '../../packages/backend/src/profile.ts';
import { engineGate, expect, fenOf, putOnDevice, resign, test, type AppFixture } from '../fixtures/app.ts';
import { answerTo, tryMove } from '../fixtures/second-chances.ts';

const NOW = Date.parse('2026-01-01T12:00:00Z');
const HOUR = 3_600_000;

interface Played {
  id: string;
  at: number;
  opponent: string;
  black?: boolean;
  moves: string;
  result: string;
}

const GAMES: Played[] = [
  // The queen goes where a pawn, then a queen, takes it: two moves worth another try.
  { id: 'queen001', at: NOW - 5 * HOUR, opponent: 'marta_k', moves: '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qg5 Qxg5', result: '0-1' },
  { id: 'quiet001', at: NOW - 4 * HOUR, opponent: 'an_opponent_with_a_long_name', black: true, moves: '1. c4 c5 2. Nc3 Nc6 3. Nf3 Nf6', result: '1/2-1/2' },
];
const LATER: Played = { id: 'later001', at: NOW - HOUR, opponent: 'newest_rival', moves: '1. d4 d5 2. c4 e6', result: '1-0' };

/** A Lichess that takes two seconds to answer, unless told otherwise, as a slow evening does. */
class Site {
  games = [...GAMES];
  asked = 0;
  status = 200;
  takes = 2000;
  /** The Player is in a game at this moment. */
  playing = false;
  fetch: typeof fetch = async (input, init) => {
    this.asked++;
    // Stops when told to, as a real request does: one left running by a desktop that has closed
    // would hold up the next test, whose desktop shares this process.
    await wait(this.takes, undefined, init?.signal ? { signal: init.signal } : {});
    if (this.status !== 200) return new Response('', { status: this.status });
    if (String(input).includes('/api/user/')) return new Response(JSON.stringify({ id: 'owner', username: 'Owner', perfs: { rapid: { games: 40, rating: 1500 } } }));
    const since = Number(new URL(String(input)).searchParams.get('since') ?? 0);
    const now = { ...line({ ...LATER, id: 'playing1', at: NOW }), status: 'started' };
    now.pgn = now.pgn.replace(/1-0/g, '*').replace('[Termination', '[TimeControl "600+0"]\n[Termination');
    return new Response([...this.games.filter((g) => g.at >= since).map(line), ...(this.playing ? [now] : [])].map((g) => JSON.stringify(g)).join('\n'));
  };
}

function line({ id, at, opponent, black, moves, result }: Played) {
  const [date, time] = new Date(at).toISOString().split('T') as [string, string];
  const [white, dark] = black ? [opponent, 'Owner'] : ['Owner', opponent];
  const pgn = `[Site "https://lichess.org/${id}"]\n[White "${white}"]\n[Black "${dark}"]\n[Result "${result}"]\n[UTCDate "${date.replaceAll('-', '.')}"]\n[UTCTime "${time.slice(0, 8)}"]\n[Termination "Normal"]\n\n${moves} ${result}\n`;
  return { id, status: 'resign', variant: 'standard', createdAt: at, pgn };
}

let site: Site;
test.beforeEach(() => void (site = new Site()));
// The fixture reads its options before the hook above, so the site is looked up when asked.
test.use({ appOptions: { fetch: ((input, init) => site.fetch(input, init)) as typeof fetch } });

function link(app: AppFixture): void {
  updateProfile(app.app.db, { rating: { site: 'lichess', username: 'Owner', rating: 1500, pool: 'rapid' } });
}

async function open(page: Page, app: AppFixture): Promise<void> {
  await page.goto(`${app.url}/#pair=${app.code}`);
}

/** Leaves the page for another app and comes back to it. */
async function comeBack(page: Page): Promise<void> {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

/** The page is hidden for 20 minutes, long enough to play a game; `show('visible')` comes back to it. */
async function leaveFor20Minutes(page: Page, app: AppFixture): Promise<(state: string) => Promise<void>> {
  app.clock.advance(20 * 60_000);
  const show = (state: string) => page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { get: () => s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await show('hidden');
  await page.evaluate(() => {
    const { now } = Date;
    Date.now = () => now() + 20 * 60_000;
  });
  return show;
}

for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`finished games are on the main menu without a tap (${size})`, async ({ page, app }) => {
    await page.setViewportSize(viewport);
    link(app);
    // The menu gives the site three seconds: with two of them gone here, a busy machine offers an older position instead.
    site.takes = 500;
    const started = Date.now();
    await open(page, app);
    // The loss is on the card, and the other one below. Neither stands there twice.
    const fresh = page.getByRole('region', { name: 'Also new' });
    await expect(fresh).toBeVisible({ timeout: 10_000 });
    expect(Date.now() - started).toBeLessThan(10_000);
    await expect(fresh.getByRole('link')).toHaveCount(1);
    await expect(fresh).toBeInViewport();
    const card = page.getByRole('region', { name: 'Second chance' });
    await expect(card).toContainText('marta_k');
    await expect(fresh.getByRole('link', { name: /long_name/ })).toContainText('Drew with Black');
    // The desktop looks through them meanwhile, and the menu says what it found.
    await expect(card.getByRole('link', { name: 'Choose your move' })).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // One more is finished on the site, and the Player comes back to the app.
    site.games.push(LATER);
    app.clock.advance(60_000);
    await comeBack(page);
    await expect(fresh.getByRole('link').first()).toContainText('newest_rival', { timeout: 10_000 });
    await expect(page.getByRole('status').filter({ hasText: '3 new games' })).toHaveCount(1);

    // Once each, also after the app opens again.
    app.clock.advance(60_000);
    await page.reload();
    await expect(fresh).toBeVisible();
    // With so few games, the first look also asked for the past year.
    await expect.poll(() => site.asked).toBe(4);
    expect((await app.rows<{ source_id: string }>('games')).map((g) => g.source_id).filter((id) => /001$/.test(id)).sort()).toEqual(['later001', 'queen001', 'quiet001']);
    await fresh.getByRole('link', { name: /long_name/ }).click();
    await expect(page).toHaveURL(/#\/review\/\d+\?view=score$/);
  });
}

test('a game just lost leads the menu, one tap from the move that cost most, also for a Player who comes back from the site', async ({ page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  site.games = [GAMES[1]!];
  site.takes = 500;
  link(app);
  await open(page, app);
  const next = page.getByRole('navigation', { name: 'Main menu' }).getByRole('region').first();
  await expect(next.getByRole('link')).toBeVisible({ timeout: 10_000 });
  await expect(next).not.toContainText('You lost');

  // They play on the site, win, then lose, and the page is still open when they come back.
  site.games.push({ ...LATER, at: NOW - 3 * HOUR }, { ...GAMES[0]!, at: NOW - HOUR });
  const show = await leaveFor20Minutes(page, app);
  // Every card there is to press from here on. The wait itself can be over before a look at the page.
  await page.evaluate(() => {
    const offered = ((window as unknown as { offered: string[] }).offered = [] as string[]);
    new MutationObserver(() => {
      const card = document.querySelector('nav .next:has(a) .name')?.textContent;
      if (card && card !== offered.at(-1)) offered.push(card);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await show('visible');
  await expect(page.getByRole('region', { name: 'Second chance' })).toContainText('You lost to marta_k');
  await expect(page.getByRole('link', { name: 'Choose your move' })).toBeVisible();
  // Nothing to press until it was known what to offer.
  expect(await page.evaluate(() => (window as unknown as { offered: string[] }).offered)).toEqual(['You lost to marta_k']);
  // The lost game stands there once, and the older mistakes come after it.
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await expect(menu.getByText('marta_k')).toHaveCount(1);
  await expect(menu.getByRole('link', { name: /^Second chances/ })).toContainText(/This one( and [1-4] more)?, then done for today\./);
  // The row counts it, so the day begins with it there too.
  await menu.getByRole('link', { name: /^Second chances/ }).click();
  await expect(page.getByText('marta_k · move 4')).toBeVisible();
  await page.goBack();
  await page.getByRole('link', { name: 'Choose your move' }).click();
  await expect(page).toHaveURL(/#\/second-chances\?(game=\d+&)?position=/);
  await expect(page.getByText('marta_k · move 4')).toBeVisible();
});

test('a desktop that stops answering while it looks through a lost game leaves the menu something to press', async ({ page, app }) => {
  site.takes = 0;
  site.games = [GAMES[0]!];
  link(app);
  let silent = false;
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    let looks: number | undefined;
    ws.onMessage((message) => {
      const { id, type, look } = JSON.parse(String(message)) as { id: number; type: string; look?: boolean };
      if (type === 'games.new' && look) looks ??= id;
      if (!silent || type === 'settings.get') desktop.send(message);
    });
    desktop.onMessage((message) => {
      if ((JSON.parse(String(message)) as { id?: number }).id === looks && looks !== undefined) silent = true;
      ws.send(message);
    });
  });
  await open(page, app);
  await expect(page.getByText('Looking through the game')).toBeVisible();
  expect(silent).toBe(true);
  await expect(page.getByRole('navigation', { name: 'Main menu' }).locator('.next a')).toBeVisible({ timeout: 30_000 });
});

test('from a game just lost, the way on is the day’s next position where the menu promised more, and the game’s story is there too', async ({ page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  site.games = [GAMES[1]!];
  // Quicker than the menu waits for it, or the card keeps what it offered first.
  site.takes = 500;
  link(app);
  await open(page, app);
  await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('region').first().getByRole('link')).toBeVisible({ timeout: 10_000 });
  site.games.push({ ...LATER, at: NOW - 3 * HOUR }, { ...GAMES[0]!, at: NOW - HOUR });
  await (await leaveFor20Minutes(page, app))('visible');
  const row = page.getByRole('link', { name: /^Second chances/ });
  await expect(page.getByRole('region', { name: 'Second chance' })).toContainText('You lost to marta_k');
  await expect(row).toContainText(/This one and [1-4] more, then done for today\./);
  await page.getByRole('link', { name: 'Choose your move' }).click();
  await expect(page.getByText('marta_k · move 4')).toBeVisible();
  const lost = await fenOf(page);
  await tryMove(page, (await answerTo(app, lost)).candidates[0]!.uci);
  await expect(page.getByRole('button', { name: 'Next position' })).toBeInViewport({ ratio: 1 });

  // The story of the game, and Back from there leads on, not to the same position.
  const story = page.getByRole('link', { name: 'Open the whole game' });
  await expect(story).toHaveAttribute('href', /start=1&ply=0&tried=\d+$/);
  await story.click();
  await expect(page.getByRole('heading', { name: 'Game summary' })).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect.poll(() => fenOf(page)).not.toBe(lost);
  await expect(page.getByText('marta_k · move 4')).toHaveCount(0);
});

test('a game that chess.com doesn’t show yet: the menu says so, and pasting it is one tap away', async ({ page, app }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Both of its answers were made when the app first looked, and it hands them out for half an hour.
  const month = 'https://api.chess.com/pub/player/owner/games/2026/01';
  const [day, month3, year, time] = new Date(NOW).toUTCString().split(' ').slice(1) as [string, string, string, string];
  const { pgn } = line({ ...LATER, at: NOW - HOUR });
  site.fetch = async (input) => (String(input).endsWith('/archives') ? Response.json({ archives: [month] })
    : new Response(String(input).endsWith('/pgn') ? '' : JSON.stringify({ games: [{ url: 'https://www.chess.com/game/live/1', uuid: 'one', rules: 'chess', rated: true, end_time: (NOW - HOUR) / 1000, pgn }] }),
      { headers: { 'last-modified': `Thursday, ${day}-${month3}-${year} ${time} GMT+0000` } }));
  updateProfile(app.app.db, { rating: { site: 'chesscom', username: 'Owner', rating: 1500, pool: 'chess_rapid' } });
  await open(page, app);
  await expect(page.getByRole('region', { name: '1 new game' })).toContainText('newest_rival', { timeout: 10_000 });
  const notYet = page.getByText('chess.com can take half an hour to show a game you just finished.');
  await expect(notYet).toHaveCount(0);

  await (await leaveFor20Minutes(page, app))('visible');
  await expect(notYet).toBeVisible();
  await page.getByRole('link', { name: 'paste it' }).click();
  await expect(page.getByRole('textbox', { name: 'PGN' })).toBeFocused();
  await expect(notYet).toBeVisible();
  await page.getByRole('textbox', { name: 'PGN' }).fill('[White "Owner"]\n[Black "just_now"]\n[Result "0-1"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qg5 Qxg5 0-1');
  await page.getByRole('button', { name: 'Import PGN' }).click();
  await expect(page.getByText('Imported: Owner vs just_now.')).toBeVisible();
  await expect(notYet).toHaveCount(0);
});

test('a game resigned while winning comes before its mistakes, until it is played on', async ({ page, app }) => {
  // White has just won the queen, and resigns.
  const moves = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. d3 O-O 6. Nc3 d6 7. h3 h6 8. a3 a6 9. Be3 Bxe3 10. fxe3 Be6 11. Bxe6 fxe6 12. Qe1 Qd7 13. Qg3 Qf7 14. Nh4 Qg6 15. Nxg6';
  site.games = [GAMES[1]!];
  site.takes = 500;
  link(app);
  await open(page, app);
  await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('region').first().getByRole('link')).toBeVisible({ timeout: 10_000 });
  site.games.push({ id: 'gaveup01', at: NOW - HOUR, opponent: 'marta_k', moves, result: '0-1' });
  await (await leaveFor20Minutes(page, app))('visible');
  const card = page.getByRole('region', { name: 'You were winning' });
  await expect(card).toContainText('You resigned against marta_k', { timeout: 20_000 });
  await card.getByRole('link', { name: 'Play on from there' }).click();
  await expect(page.getByRole('heading', { name: 'You have White, and it isn’t lost' })).toBeVisible();
  await page.getByRole('button', { name: 'Play on', exact: true }).click();
  await expect(page.getByRole('button', { name: 'g6, white knight' })).toBeVisible();
  await resign(page);
  await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible();
  await page.goto(`${app.url}/#/`);
  await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('region').first()).not.toContainText('You resigned');
});

test('a game with nothing to try opens its Review by itself', async ({ page, app }) => {
  link(app);
  await open(page, app);
  // On a busy computer the menu doesn't wait for the lost game, and that one stands in the list too.
  await page.getByRole('region', { name: /^(Also new|2 new games)$/ }).getByRole('link', { name: /long_name/ }).click();
  await expect(page.getByRole('region', { name: 'Game summary' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);
});

test.describe('a fresh install', () => {
  test.use({ seed: 'empty' });

  test('while the desktop looks through a game just lost, no old game takes its place on the menu', async ({ page, app }) => {
    site.takes = 500;
    site.games = [];
    link(app);
    updateProfile(app.app.db, { onboarded: true });
    await open(page, app);
    const next = page.getByRole('navigation', { name: 'Main menu' }).getByRole('region').first();
    await expect(next.getByRole('link')).toBeVisible({ timeout: 10_000 });
    await putOnDevice(page, 'engineGame', { clientId: 'old', playerSide: 'white', strength: 1, moves: ['e2e4', 'e7e5'], grades: [], startedAt: new Date(Date.now() - 48 * HOUR).toISOString() });
    await page.reload();
    await expect(next).toContainText('Your Engine Game: move 2');

    const engine = engineGate(app);
    engine.hold();
    site.games.push({ ...GAMES[0]!, at: NOW });
    const show = await leaveFor20Minutes(page, app);
    const cards = await page.evaluateHandle(() => {
      const seen: string[] = [];
      new MutationObserver(() => {
        const card = document.querySelector('nav .next .name')?.textContent;
        if (card && card !== seen.at(-1)) seen.push(card);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
      return seen;
    });
    await show('visible');
    await expect(next).toContainText('You lost to marta_k', { timeout: 10_000 });
    // As long as the menu's next few looks at what was found.
    await page.waitForTimeout(3000);
    engine.release();
    await expect(next.getByRole('link', { name: 'Choose your move' })).toBeVisible({ timeout: 10_000 });
    const shown = await cards.jsonValue();
    expect(shown.slice(shown.indexOf('You lost to marta_k'))).toEqual(['You lost to marta_k']);
  });

  for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 664 }]] as const) {
    test(`first run brings the Player's own games in, and the main menu says how far that is (${size})`, async ({ page, app }) => {
      if (size === 'phone') await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }));
      const top = async (page: Page) => (await page.getByRole('link', { name: /^Lessons/ }).last().boundingBox())!.y;
      await page.setViewportSize(viewport);
      await open(page, app);
      await page.getByRole('radio', { name: 'Lichess' }).check();
      await page.getByLabel('Your username there').fill('Owner');
      await page.getByRole('button', { name: 'Find my games' }).click();
      const card = page.getByRole('region', { name: 'Second chance' });
      await expect(card).toContainText('Bringing in your games');
      await expect(card.getByRole('link')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Import your games' })).toHaveCount(0);
      const lessons = await top(page);
      await expect(page.getByRole('region', { name: 'Also new' }).getByRole('link')).toHaveCount(1);
      // Then a position of their own, without another tap.
      await expect(page.getByRole('region', { name: 'Second chance' })).toContainText('marta_k', { timeout: 30_000 });
      // It took the place kept for it: nothing under the Player's finger moved.
      expect(Math.abs(await top(page) - lessons)).toBeLessThanOrEqual(2);
    });
  }

  test('once the menu’s card shows a Lesson it stays, and a position found later waits in its row', async ({ page, app }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    link(app);
    updateProfile(app.app.db, { onboarded: true });
    const lesson = page.getByRole('link', { name: 'Start the Lesson' });
    await page.clock.install();
    site.takes = 6000;
    await open(page, app);
    const card = page.getByRole('region', { name: 'Second chance' });
    await expect(card).toContainText('Bringing in your games');
    await expect(lesson).toHaveCount(0);
    // Too long to keep the card empty.
    await page.clock.fastForward('00:21');
    await expect(lesson).toBeVisible();
    // A position found after that is on its row. The card stays under the Player's finger.
    await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: /^Second chances/ })).toContainText(/[1-5] from your games, then done for today/, { timeout: 30_000 });
    await expect(lesson).toBeVisible();
    // It leads the next time the menu opens.
    await page.goto(`${app.url}/#/settings`);
    await page.goto(`${app.url}/#/`);
    await expect(card).toContainText('marta_k');
  });

  test('first run goes on while the site is limiting requests, and the games and the rating come later', async ({ page, app }) => {
    site.status = 429;
    await open(page, app);
    await page.getByRole('radio', { name: 'Lichess' }).check();
    await page.getByLabel('Your username there').fill('Owner');
    await page.getByRole('button', { name: 'Find my games' }).click();
    await expect(page.getByRole('alert')).toHaveText('Lichess can’t answer right now. Carry on: your games come in by themselves once it can.');
    await page.getByRole('button', { name: 'Carry on' }).click();
    await page.getByRole('radio', { name: /Club/ }).check();
    await page.getByRole('button', { name: 'Skip to the main menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    // The first look, which the site refuses too, is over before the site answers again.
    await expect.poll(() => site.asked, { timeout: 15_000 }).toBe(3);
    await expect(page.getByRole('link', { name: 'Import your games' })).toBeVisible({ timeout: 10_000 });

    site.status = 200;
    app.clock.advance(5 * 60_000);
    await comeBack(page);
    await expect(page.getByRole('region', { name: '2 new games' })).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => (await app.rows('profile'))[0]).toMatchObject({ level: 'club', rating: 1500, rating_username: 'Owner' });
  });
});

test('once the menu’s card offers a game it stays, also when one played today arrives', async ({ page, app }) => {
  await open(page, app);
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  link(app);
  site.games = [{ ...LATER, at: Date.now() }];
  // As if the day's five positions had been tried.
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    desktop.onMessage((message) => {
      const m = JSON.parse(String(message));
      if (m.data?.today && 'newToday' in m.data) Object.assign(m.data, { chance: null, left: 0, today: { tried: 5, found: 4, again: { tried: 0, found: 0 } } });
      ws.send(JSON.stringify(m));
    });
  });
  await page.reload();
  const card = page.getByRole('region', { name: 'Your next game' });
  await expect(card).toContainText('Done for today');
  await expect(page.getByRole('region', { name: '1 new game' })).toContainText('newest_rival', { timeout: 10_000 });
  await expect(card).toContainText('Done for today');
  // The next time the menu opens, the day has its game.
  await page.goto(`${app.url}/#/settings`);
  await page.goto(`${app.url}/#/`);
  await expect(page.getByRole('region', { name: 'Your next Lesson' })).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('the menu gives the day’s number once enough games were looked through for it to stay', async ({ page, app }) => {
  await open(page, app);
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  let left = 4;
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    desktop.onMessage((message) => {
      const m = JSON.parse(String(message));
      if (m.data?.today && 'newToday' in m.data) Object.assign(m.data, { left, scan: { done: 2, total: 40, running: true, failed: 0 } });
      ws.send(JSON.stringify(m));
    });
  });
  await page.reload();
  const card = page.getByRole('region', { name: 'Second chance' });
  await expect(card).toContainText('to play');
  const row = page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: /^Second chances/ });
  await expect(row).toContainText('Your mistakes come back here.');
  left = 5;
  await expect(row).toContainText('This one and 4 more, then done for today.', { timeout: 10_000 });
});

test('an open game list takes in the games that arrive', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  const list = paired.getByRole('table', { name: 'Game list' }).getByRole('row');
  await expect(list).toHaveCount(2);
  link(app);
  await paired.reload();
  await expect(list).toHaveCount(4);
  await expect(paired.getByRole('form', { name: 'Import by username' })).toContainText('New games by Owner on Lichess arrive when you open the app.');
});

test('a site that limits requests or is down goes unmentioned, and what the Player fetches still says so', async ({ paired, app }) => {
  site.status = 429;
  link(app);
  await paired.reload();
  await expect.poll(() => site.asked).toBe(1);
  await expect(paired.getByRole('heading', { name: 'Latest game' })).toBeVisible();
  await paired.waitForTimeout(2500);
  await expect(paired.getByRole('alert')).toHaveCount(0);
  await expect(paired.getByText(/limiting|new game/)).toHaveCount(0);
  // Coming back doesn't ask it again so soon.
  await comeBack(paired);
  await paired.waitForTimeout(500);
  expect(site.asked).toBe(1);
  await paired.goto(`${app.url}/#/games`);
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('alert')).toContainText('Lichess is limiting requests right now.');
});

test('with no linked account no site is asked, and linking one brings its games in', async ({ paired, app }) => {
  await expect(paired.getByRole('heading', { name: 'Latest game' })).toBeVisible();
  await comeBack(paired);
  await paired.waitForTimeout(500);
  expect(site.asked).toBe(0);
  link(app);
  await paired.reload();
  await expect(paired.getByRole('region', { name: '2 new games' })).toBeVisible();
});

test('a desktop that is slow to wake still brings the games in: the copy of the Profile kept here doesn’t replace the fresh one', async ({ paired, app }) => {
  // This device keeps a Profile with no account, then the account is linked from another one.
  await expect(paired.getByRole('heading', { name: 'Latest game' })).toBeVisible();
  link(app);
  await paired.addInitScript(() => {
    // Past the moment the app gives up waiting and opens what this device kept, which comes last of all.
    const { fetch } = window;
    window.fetch = async (...args) => {
      if (args[0] === '/api/session') await new Promise((r) => setTimeout(r, 1000));
      return fetch(...args);
    };
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      const { transaction } = this;
      if (key === 'profile') {
        queueMicrotask(() => {
          const done = transaction.oncomplete;
          transaction.oncomplete = (e) => setTimeout(() => done?.call(transaction, e), 1500);
        });
      }
      return get.call(this, key);
    };
  });
  await paired.reload();
  await expect(paired.getByRole('region', { name: '2 new games' })).toBeVisible();
  await paired.waitForTimeout(2000);
  await paired.getByRole('link', { name: /^Your games/ }).click();
  await expect(paired.getByRole('form', { name: 'Import by username' })).toContainText('New games by Owner on Lichess');
});

test('games fetched by username offer to bring in the new ones too, and one press links the account', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  await paired.getByLabel('Site').selectOption('lichess');
  await paired.getByRole('textbox', { name: 'Username' }).fill('Owner');
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported 2 finished games' })).toBeVisible();
  // Fetching alone links nothing: the games could be a friend's.
  expect((await app.rows<{ rating_username: string | null }>('profile'))[0]!.rating_username).toBeNull();
  const offer = paired.getByRole('button', { name: 'Bring in new games by Owner from now on' });
  await offer.click();
  await expect(paired.getByRole('status').filter({ hasText: 'New games by Owner will arrive when you open the app.' })).toBeVisible();
  await expect(offer).toHaveCount(0);
  await expect(paired.getByRole('form', { name: 'Import by username' })).toContainText('New games by Owner on Lichess arrive when you open the app.');
  expect((await app.rows<{ rating_username: string | null }>('profile'))[0]!.rating_username).toBe('Owner');
  site.games = [...GAMES, LATER];
  await paired.goto(`${app.url}/#/`);
  await paired.reload();
  await expect(paired.getByRole('link', { name: /newest_rival/ })).toBeVisible();
  // With an account linked, another fetch offers nothing.
  await paired.goto(`${app.url}/#/games`);
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'already in your list' })).toBeVisible();
  await expect(offer).toHaveCount(0);
});

test.describe('a notice after a loss on Lichess', () => {
  /** What the browser would show, and the Player's answer to its question. */
  const browser = (page: Page) => page.addInitScript(() => {
    const shown: { title: string; click: () => void }[] = [];
    class Notice {
      static permission = 'default';
      /** As in Edge: no question, only a bell, and no answer until somebody presses that. */
      static requestPermission = () => Promise.resolve(Notice.permission);
      onclick = () => {};
      constructor(title: string) { shown.push({ title, click: () => this.onclick() }); }
      close() {}
    }
    const bell = { onchange: () => {} };
    navigator.permissions.query = () => Promise.resolve(bell as unknown as PermissionStatus);
    Object.assign(window, { Notification: Notice, shown, allow: () => {
      Notice.permission = 'granted';
      bell.onchange();
    } });
  });
  const shown = (page: Page) => page.evaluate(() => (window as unknown as { shown: { title: string }[] }).shown.map((n) => n.title));
  const lossAt = (id: string, at: number): Played => ({ ...GAMES[0]!, id, at });

  test('can be asked for while the menu still fills in: nothing moves from under the finger', async ({ page, app }) => {
    site.takes = 0;
    site.games = [GAMES[0]!];
    link(app);
    // The game isn't looked through until the finger is down.
    const engine = engineGate(app);
    engine.hold();
    await browser(page);
    await open(page, app);
    const yes = page.getByRole('button', { name: 'Yes, tell me' });
    await yes.scrollIntoViewIfNeeded();
    const at = (await yes.boundingBox())!;
    const found = page.getByRole('link', { name: 'Choose your move' });
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    engine.release();
    await expect(found).toBeVisible({ timeout: 15_000 });
    await page.mouse.up();
    await expect(page.getByText('press the bell in its address bar')).toBeVisible();
  });

  test('comes once they have stopped, not while they play, once a day, and leads to the move', async ({ page, app }) => {
    site.takes = 0;
    site.games = [GAMES[0]!];
    link(app);
    await page.clock.install();
    await browser(page);
    await open(page, app);
    const ask = page.getByRole('region', { name: 'Hear from the app after a loss?' });
    await ask.getByRole('button', { name: 'Yes, tell me' }).click();
    await expect(ask.getByRole('status')).toContainText('press the bell in its address bar');
    await page.evaluate(() => (window as unknown as { allow: () => void }).allow());
    await expect(page.getByText('Keep a tab of the app open.')).toBeVisible();

    const show = await leaveFor20Minutes(page, app);
    /** Two minutes pass, and the look they bring is over. */
    const look = async () => {
      app.clock.advance(2 * 60_000);
      const before = site.asked;
      await page.clock.runFor(2 * 60_000);
      await expect.poll(() => site.asked).toBeGreaterThan(before);
      await page.waitForTimeout(300);
    };
    await look();
    await look();
    // The loss from before they left is no news.
    expect(await shown(page)).toEqual([]);

    site.games.push(lossAt('second01', NOW - HOUR));
    await look();
    expect(await shown(page)).toEqual([]);
    site.playing = true;
    await look();
    await look();
    expect(await shown(page)).toEqual([]);
    site.playing = false;
    await expect(async () => {
      await look();
      expect(await shown(page)).toEqual(['You lost to marta_k']);
    }).toPass({ timeout: 20_000 });

    await page.evaluate(() => (window as unknown as { shown: { click: () => void }[] }).shown[0]!.click());
    await expect(page).toHaveURL(/#\/second-chances\?game=\d+&position=/);
    // Enough for today, and the site isn't asked again meanwhile.
    const asked = site.asked;
    site.games.push(lossAt('third001', NOW - HOUR / 2));
    await page.clock.runFor(10 * 60_000);
    expect(site.asked).toBe(asked);
    expect(await shown(page)).toHaveLength(1);
    await show('visible');
    await page.goto(`${app.url}/#/settings`);
    await expect(page.getByRole('checkbox', { name: 'Tell me when there is a move to try again' })).toBeChecked();
  });

  test('isn’t offered again after a no, nor at all for chess.com', async ({ page, app }) => {
    site.takes = 0;
    link(app);
    await browser(page);
    await open(page, app);
    const ask = page.getByRole('region', { name: 'Hear from the app after a loss?' });
    await expect(ask).toHaveCount(0); // They drew after it.
    site.games = [GAMES[0]!, lossAt('second01', NOW - HOUR)];
    app.clock.advance(60_000);
    await page.reload();
    await ask.getByRole('button', { name: 'No thanks' }).click();
    await page.reload();
    await expect(page.getByRole('region', { name: 'Second chance' })).toContainText('You lost to marta_k', { timeout: 15_000 });
    await expect(ask).toHaveCount(0);
    await page.goto(`${app.url}/#/settings`);
    const setting = page.getByRole('checkbox', { name: 'Tell me when there is a move to try again' });
    await expect(setting).not.toBeChecked();
    updateProfile(app.app.db, { rating: { site: 'chesscom', username: 'Owner', rating: 1500, pool: 'rapid' } });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Pair another device' })).toBeVisible();
    await expect(setting).toHaveCount(0);
  });
});

test('after an evening with a loss and then a win, the win leads the menu, and once it was looked at the loss does', async ({ page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  site.games = [GAMES[1]!];
  site.takes = 500;
  link(app);
  await open(page, app);
  await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('region').first().getByRole('link')).toBeVisible({ timeout: 10_000 });
  // Three wins since: once the newest is looked at, the list below still has the other two before the loss.
  site.games.push({ ...GAMES[0]!, at: NOW - 2 * HOUR }, ...[1, 2, 3].map((i) => ({ id: `won0000${i}`, at: NOW - HOUR + i * 60_000, opponent: `rival_${i}`, moves: '1. e4 e5 2. Nf3 d6 3. d4 Qg5 4. Nxg5 h6 5. Nf3 Nc6 6. d5', result: '1-0' })));
  await (await leaveFor20Minutes(page, app))('visible');
  await expect(page.getByRole('region', { name: 'Your newest game' })).toContainText('You beat rival_3');
  await page.getByRole('link', { name: 'See how you won' }).click();
  await expect(page).toHaveURL(/#\/review\/\d+/);
  await expect.poll(async () => (await app.rows('reviews')).length).toBe(1);
  await page.goto(`${app.url}/#/`);
  const card = page.getByRole('region', { name: 'Second chance' });
  await expect(card).toContainText('You lost to marta_k');
  await expect(card).toContainText('White to play · move 4');
  await expect(page.getByRole('link', { name: /rival_2/ })).toBeVisible();
  await card.getByRole('link', { name: 'Choose your move' }).click();
  await expect(page.getByText('marta_k · move 4')).toBeVisible();
});

test('one game a day comes before the plan they keep: once a position is tried, the plan’s step leads', async ({ page, app }) => {
  site.games = [GAMES[1]!];
  site.takes = 500;
  link(app);
  const c = await CoachClient.connect(app.url, app.token);
  await c.request('play.keepPlan', { names: ['Lesson: Pins', 'Lesson: Skewers'] });
  await c.close();
  await open(page, app);
  const plan = page.getByRole('region', { name: 'Your plan' });
  await expect(plan).toContainText('Lesson: Pins');
  site.games.push({ ...GAMES[0]!, at: NOW - HOUR });
  await (await leaveFor20Minutes(page, app))('visible');
  await expect(page.getByText('You lost to marta_k')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'Lesson: Pins Next in your plan: step 1 of 2' })).toBeVisible();
  await page.getByRole('link', { name: 'Choose your move' }).click();
  await expect(page.getByText(/^(What would you play|Find a better move) for White/)).toBeVisible();
  await tryMove(page, 'g1f3');
  await expect.poll(() => app.app.db.prepare('SELECT COUNT(*) AS n FROM chance_tries').get()).toEqual({ n: 1 });
  await page.goto(app.url);
  await expect(plan).toContainText('Lesson: Pins');
  await expect(plan.getByRole('link', { name: 'Begin' })).toBeVisible();
});

test('a game just won leads the menu, and its Review says what won it', async ({ page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  site.games = [GAMES[1]!];
  site.takes = 500;
  link(app);
  await open(page, app);
  await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('region').first().getByRole('link')).toBeVisible({ timeout: 10_000 });
  // Black puts the queen where a knight takes her. The game they lost was in the morning.
  site.games.push({ ...GAMES[0]!, at: NOW - 6 * HOUR }, { id: 'won00001', at: NOW - HOUR, opponent: 'bishop_fan', moves: '1. e4 e5 2. Nf3 d6 3. d4 Qg5 4. Nxg5 h6 5. Nf3 Nc6 6. d5', result: '1-0' });
  await (await leaveFor20Minutes(page, app))('visible');
  const card = page.getByRole('region', { name: 'Your newest game' });
  await expect(card).toContainText('You beat bishop_fan');
  // The card's game isn't there a second time.
  await expect(page.getByRole('link', { name: /bishop_fan/ })).toHaveCount(0);
  // Their positions to try again are one tap away, as ever.
  await expect(page.getByRole('link', { name: /^Second chances/ })).toBeVisible();
  let write = () => {};
  const held = new Promise<void>((done) => { write = done; });
  const ask = app.coach.ask.bind(app.coach);
  app.coach.ask = async (...call) => (await held, ask(...call));
  await card.getByRole('link', { name: 'See how you won' }).click();
  const summary = page.getByRole('region', { name: 'Game summary' });
  await expect(summary.locator('p').first()).toHaveText('What won it: 4. Nxg5 after 3… Qg5.');
  // The Coach tells the game in its order. What won it stays first.
  write();
  await expect(summary.locator('.overview')).toContainText('3… Qg5');
  await expect(summary.locator('p').first()).toHaveText('What won it: 4. Nxg5 after 3… Qg5.');
  await summary.getByRole('button', { name: /^Go to move 3… Qg5/ }).first().click();
  await expect(page.getByRole('button', { name: 'g5, black queen' })).toBeVisible();
  // Seen, it makes room for what there is to try.
  await page.goto(`${app.url}/#/`);
  await expect(page.getByRole('region', { name: 'Second chance' })).toBeVisible();
});
