// What the desktop says a moment later moves nothing that is already under the Player's finger (everyFrame).
import type { Locator, Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { boxOf, connection, expect, play, test } from '../fixtures/app.ts';
import { everyFrame } from '../fixtures/frames.ts';
import { late } from '../fixtures/late.ts';
import { twoToTry } from '../fixtures/second-chances.ts';
import { gotAway, lostReview, playedGames } from '../fixtures/played-games.ts';

/**
 * The desktop's first word comes this soon, whatever the test machine has to do: it can leave the desktop silent for
 * seconds, and then the app rightly goes on without it.
 */
const answersWithin = (page: Page, ms: number) => page.addInitScript((wait) => {
  const { fetch } = window;
  window.fetch = async (...asked) => {
    if (asked[0] !== '/api/session') return fetch(...asked);
    await new Promise((later) => setTimeout(later, wait));
    return Response.json({});
  };
}, ms);

test('what stands under the words of a Review stays there while the Coach begins to write', async ({ paired: page, app }) => {
  await late(page, 2000, 'review.explain');
  await page.goto(`${app.url}/#/review/1?ply=21`);
  await page.reload();
  await page.getByRole('button', { name: 'Start the Review' }).click();
  const writing = page.getByText('The Coach is writing about this move…');
  const questions = () => { const at = document.querySelector('details.reflection')?.getBoundingClientRect().top; return at === undefined ? null : Math.round(at); };
  const seen = await everyFrame(page, questions, async () => {
    await expect(writing).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1000);
    await expect(writing).toBeVisible();
  });
  expect(seen.filter((at) => at !== null)).toHaveLength(1);
});

test.describe('on a phone', { tag: '@browsers' }, () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright’s Firefox can’t act as a phone');

  test('the key moments stay where they are while the rest of the summary comes in', async ({ paired: page, app }) => {
    await playedGames(app);
    await late(page, 2500, 'play.workIn', 'coach.overview');
    await page.goto(app.url);
    await page.reload();
    await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBeGreaterThan(40);
    const heading = page.getByRole('heading', { name: 'Key moments' });
    const goal = page.getByRole('button', { name: 'Yes, work on it' });
    const top = () => [...document.querySelectorAll('.part')].find((h) => h.textContent === 'Key moments')?.getBoundingClientRect().top ?? null;
    const tops = await everyFrame(page, top, async () => {
      await page.evaluate((to) => { location.href = to; }, lostReview(app));
      await expect(heading).toBeVisible({ timeout: 30_000 });
      await expect(goal).toBeAttached({ timeout: 10_000 });
      await expect(page.locator('.overview')).toBeAttached({ timeout: 10_000 });
    });
    expect(tops.filter((at) => at !== null)).toHaveLength(1);

    // Back from a question, all of it is there at once, at the place they left.
    await goal.scrollIntoViewIfNeeded();
    const place = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Yes, work on it')?.getBoundingClientRect().top ?? null;
    const [left] = await everyFrame(page, place, async () => undefined);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(goal).toHaveCount(0);
    const seen = await everyFrame(page, place, async () => {
      await page.goBack();
      await expect(goal).toBeVisible();
      await page.waitForTimeout(500);
    });
    expect(seen.filter((at) => at !== null)).toEqual([left]);
  });

  test('with large text, a move picked in the summary opens at the top of its screen', async ({ paired: page, app }) => {
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '150%'; }));
    await page.goto(`${app.url}/#/review/1?view=score&start=1&ply=0`);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/page-scrolls/);
    const summary = page.getByRole('region', { name: 'Game summary' });
    const opensAtTheTop = async () => {
      await summary.getByRole('button', { name: /^12\. Bg5/ }).first().click({ timeout: 60_000 });
      await expect(summary).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => scrollY)).toBe(0);
    };
    await opensAtTheTop();
    // The same from the summary as a step of its own.
    await page.getByRole('button', { name: 'Review options' }).click();
    await page.getByRole('menuitem', { name: 'Summary and all moves' }).click();
    await opensAtTheTop();
  });

  test('the main menu opens with all its rows, and a slow desktop is not called gone', async ({ paired: page, app }) => {
    await playedGames(app);
    const c = await CoachClient.connect(app.url, app.token);
    await c.request('play.keepWork', { topic: 'taken' });
    await c.close();
    const menu = page.getByRole('navigation', { name: 'Main menu' });
    const asks = menu.getByRole('link', { name: /^Ask about your play/ });
    await page.goto(app.url);
    await expect(asks).toBeVisible({ timeout: 60_000 });
    await expect(menu.getByRole('link', { name: /^You are working on:/ })).toBeVisible();
    // A Wi-Fi that has just woken: the first word of the desktop takes a second.
    await answersWithin(page, 300);
    await late(page, 400, 'play.work', 'games.list');
    await page.addInitScript(() => {
      const seen = Object.assign(window, { places: [] as string[], states: [] as string[] });
      const look = () => {
        const rows = [...document.querySelectorAll('nav[aria-label="Main menu"] a')].filter((a) => /^\s*(Puzzles|Lessons|Ask about)/.test(a.textContent!));
        if (rows.length) {
          const now = rows.map((a) => `${a.textContent!.trim().split(/\s/)[0]} ${Math.round(a.getBoundingClientRect().top)}`).join();
          if (now !== seen.places.at(-1)) seen.places.push(now);
        }
        const state = document.querySelector('.conn')?.className.split(' ')[1] ?? '';
        if (state !== seen.states.at(-1)) seen.states.push(state);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.reload();
    await page.waitForTimeout(3000);
    const { places, states } = await page.evaluate(() => { const { places, states } = window as unknown as { places: string[]; states: string[] }; return { places, states }; });
    expect(states).not.toContain('offline');
    expect(places).toHaveLength(1);
  });

  test('a desktop that has answered, but takes long to be ready, is not called gone', async ({ paired: page, app }) => {
    await answersWithin(page, 0);
    await late(page, 3500, 'hello');
    await page.goto(app.url);
    await page.addInitScript(() => {
      const states: string[] = Object.assign(window, { states: [] as string[] }).states;
      const look = () => {
        const state = document.querySelector('.conn')?.className.split(' ')[1];
        if (state && state !== states.at(-1)) states.push(state);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop connected/);
    expect(await page.evaluate(() => (window as unknown as { states: string[] }).states)).not.toContain('offline');
  });

  test('what opens under “First moves like somebody you know” stands clear of the button at the foot', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/engine-game`);
    await page.getByText('First moves like somebody you know').click();
    const name = page.getByRole('textbox', { name: 'Their username' });
    const start = page.getByRole('button', { name: 'Start the Engine Game' });
    const under = async (el: Locator) => (await boxOf(start)).y - (await boxOf(el)).y - (await boxOf(el)).height;
    await expect.poll(() => under(name)).toBeGreaterThan(0);
    await expect(name).toBeInViewport({ ratio: 1 });
  });

  test('the button to forget everything doesn’t come back for a moment once it is confirmed', async ({ paired: page, app }) => {
    const c = await CoachClient.connect(app.url, app.token);
    for (const question of ['Why do I lose?', 'And now?']) await c.request('coach.ask', { job: 'about-player', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', recentMoves: [], question });
    await c.close();
    await late(page, 300, 'coach.forget');
    await page.goto(`${app.url}/#/profile`);
    await page.reload();
    await page.getByText('See or forget all 2 things').click();
    await page.getByRole('button', { name: 'Forget all 2' }).click();
    const seen = await everyFrame(page, () => [...document.querySelectorAll('button')].some((b) => /^Forget all \d/.test(b.textContent!.trim())), async () => {
      await page.getByRole('alertdialog').getByRole('button', { name: 'Forget all' }).click();
      await expect(page.getByRole('button', { name: /^Forget/ })).toHaveCount(0);
    });
    expect(seen).toEqual([false]);
  });

  test('a finished Puzzle keeps the link it offers', async ({ paired: page, app }) => {
    await playedGames(app);
    await page.goto(app.url);
    await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBeGreaterThan(40);
    app.app.db.prepare("UPDATE game_turns SET ideas = ? WHERE game_id IN (SELECT id FROM games WHERE player_side = 'white')").run(JSON.stringify([[5, 'free-piece', 'missed']]));
    await late(page, 700, 'play.picture');
    await page.goto(`${app.url}/#/puzzles/free-pieces`);
    await page.reload();
    await page.getByRole('button', { name: 'Hint' }).click();
    await page.waitForTimeout(1000);
    const seen = await everyFrame(page, () => document.querySelector('.verdict a')?.textContent ?? '', async () => {
      await page.getByRole('button', { name: 'Show the solution' }).click();
      await expect(page.locator('.verdict a')).toBeVisible();
      await page.waitForTimeout(1200);
    });
    expect(seen).toEqual(['', 'Find one you missed in your own game']);
  });

  for (const doing of ['typing', 'reading further down']) test(`the box about your play stays under the finger of a Player who is ${doing} while the desktop finds what to work on`, async ({ paired: page, app }) => {
    await playedGames(app);
    await page.goto(app.url);
    await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBeGreaterThan(40);
    // As on a first evening: at first there is nothing to work on yet.
    let known = false;
    await page.routeWebSocket(/\/ws\b/, (ws) => {
      const desktop = ws.connectToServer();
      const asked = new Set<number>();
      ws.onMessage((message) => {
        const { id, type } = JSON.parse(String(message)) as { id: number; type: string };
        if (type === 'play.picture') asked.add(id);
        desktop.send(message);
      });
      desktop.onMessage((message) => {
        const m = JSON.parse(String(message)) as { id?: number; data?: Record<string, unknown> };
        if (!known && m.id !== undefined && asked.has(m.id)) Object.assign(m.data!, { traits: [], repeats: [] });
        ws.send(JSON.stringify(m));
      });
      Object.assign(app, { tell: () => { known = true; ws.send(JSON.stringify({ v: 1, type: 'event', event: { kind: 'player-picture' } })); } });
    });
    await page.goto(`${app.url}/#/profile`);
    await page.reload();
    const box = page.getByRole('region', { name: 'How you play' }).getByRole('textbox', { name: 'Your question' });
    if (doing === 'typing') await box.fill('Why do I');
    else {
      // Low enough that the page can be scrolled before there is anything to work on.
      await page.setViewportSize({ width: 390, height: 450 });
      await box.evaluate((e) => { e.scrollIntoView({ block: 'start' }); });
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
    }
    await page.waitForTimeout(500);
    const seen = await everyFrame(page, () => Math.round(document.querySelector('.coach input')!.getBoundingClientRect().top), async () => {
      (app as unknown as { tell(): void }).tell();
      await expect(page.getByRole('heading', { name: 'What to work on' })).toBeAttached();
      await page.waitForTimeout(300);
    });
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThanOrEqual(1);
  });

  test('the form for an Engine Game opens with who beat the Player last, and says above its button what came of a name', async ({ paired: page, app }) => {
    app.app.db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at, date_known)
      SELECT kind, 'chesscom', 'g2', pgn, start_fen, moves, 'Sam', 'Me', 'black', '1-0', opening, played_at, imported_at, 1 FROM games WHERE id = 1`).run();
    const start = page.getByRole('button', { name: 'Start the Engine Game' });
    const sam = page.getByRole('button', { name: 'Sam', exact: true });
    const places = () => (document.body.ariaBusy ? null : ['button[type=submit]', '.winners button'].map((which) => Math.round(document.querySelector(`.setup ${which}`)?.getBoundingClientRect().top ?? 0)));
    // From the second time on it is there before the desktop says so again.
    await page.goto(`${app.url}/#/engine-game`);
    await expect(sam).toBeVisible();
    await late(page, 1500, 'games.list', 'play.openings');
    await page.goto(app.url);
    await page.reload();
    const seen = await everyFrame(page, places, async () => {
      await page.evaluate(() => { location.hash = '#/engine-game'; });
      await expect(sam).toBeVisible();
      await page.waitForTimeout(2000);
    });
    expect(seen.filter((at) => at?.[0])).toHaveLength(1);
    expect(seen.at(-1)![1]).toBeGreaterThan(0);
    // Tests can’t reach chess.com, which it says in two lines.
    // On a small phone the names begin behind the button: the Player scrolls to them first.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const before = (await boxOf(sam)).y;
    await sam.click();
    const says = page.locator('.said');
    await expect(says).toHaveText(/chess\.com/);
    expect((await boxOf(says)).y + (await boxOf(says)).height).toBeLessThanOrEqual((await boxOf(start)).y);
    expect(Math.abs((await boxOf(sam)).y - before)).toBeLessThanOrEqual(20);
    // Nor does a phone's keyboard stay over it, once a typed name is looked up.
    const name = page.getByRole('textbox', { name: 'Their username' });
    await page.getByText('First moves like somebody you know').click();
    await name.fill('nobody');
    await name.press('Enter');
    await expect(name).not.toBeFocused();
  });

  test('the next position comes on the board that is there, and its buttons stay under the finger', async ({ paired: page, app }) => {
    await playedGames(app);
    await page.goto(app.url);
    await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBeGreaterThan(40);
    await late(page, 700, 'coach.ask');
    await page.goto(`${app.url}/#/profile`);
    await page.reload();
    const coachs = page.getByRole('region', { name: 'The Coach’s board' });
    const another = coachs.getByRole('button', { name: 'Another one' });
    const position = (day: string) => app.coach.script({ kind: 'reply', show: { day, move: '3. Qg4', find: true }, reply: { text: 'What would you play here?' } });
    const buttons = () => Math.round(document.querySelector('.talk-board .steps')!.getBoundingClientRect().top);
    position('28 August 2025');
    await page.getByRole('textbox', { name: 'Your question' }).fill('Teach me forks from my own games');
    await page.getByRole('button', { name: 'Ask the Coach' }).click();
    await expect(coachs.locator('.says')).toHaveText('Find White’s move.');
    // Neither a wrong move, whose answer takes two lines, nor the way back from it moves them.
    await page.waitForTimeout(500);
    const tried = await everyFrame(page, buttons, async () => {
      await play(page, 'd1g4');
      // Pressed too soon, Playwright scrolls the page to have it at another place.
      await expect(coachs.getByRole('button', { name: 'Try again' })).toBeEnabled();
      await coachs.getByRole('button', { name: 'Try again' }).click();
      await expect(coachs.locator('.says')).toHaveText('Find White’s move.');
    });
    // Held in place while the page above changes, it can come to stand a part of a pixel off.
    expect(Math.max(...tried) - Math.min(...tried)).toBeLessThanOrEqual(1);
    // Nor does the line that names the arrow's colour, as it goes with the first step.
    await coachs.getByRole('button', { name: 'Show the move' }).click();
    await expect(another).toBeVisible();
    await expect(coachs.locator('.legend')).toBeAttached();
    const next = coachs.getByRole('button', { name: /^Next/ });
    // With the board where the app puts it, every button is in sight. To press one that isn't, Playwright scrolls the page.
    await coachs.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect(another).toBeInViewport({ ratio: 1 });
    const stepped = await everyFrame(page, buttons, async () => {
      await next.click();
      await expect(coachs.locator('.legend')).toHaveCount(0);
    });
    expect(stepped).toHaveLength(1);

    position('26 August 2025');
    // It says so for under a second, which only every frame is sure to see.
    const waiting = () => {
      const pressed = document.querySelector<HTMLButtonElement>('.talk-board .another button');
      return { top: Math.round(document.querySelector('.talk-board .board')?.getBoundingClientRect().top ?? -1), moment: !!pressed?.disabled && pressed.innerText === 'One moment…' };
    };
    const seen = await everyFrame(page, waiting, async () => {
      await another.click();
      await expect(coachs.getByRole('heading')).toHaveText('Your game of 26 August 2025');
      await page.waitForTimeout(300);
    });
    expect(seen.map(({ moment }) => moment)).toContain(true);
    const stood = seen.map(({ top }) => top);
    expect(Math.max(...stood) - Math.min(...stood)).toBeLessThanOrEqual(1);
    // An answer without a position stands below, so the page goes there.
    app.coach.script({ kind: 'reply', reply: { text: 'There are no more of these.' } });
    await coachs.getByRole('button', { name: 'Show the move' }).click();
    await another.click();
    await expect(page.getByText('There are no more of these.')).toBeInViewport({ ratio: 1 });
  });

  test('with large text the app’s name is not cut off', async ({ paired: page, app }) => {
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '150%'; }));
    await page.goto(app.url);
    await page.reload();
    const brand = page.getByRole('link', { name: 'OpenChessCoach' });
    await expect(brand).toBeVisible();
    expect(await brand.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('the way to win a lost game after all comes below what is being read in its summary', async ({ paired: page, app }) => {
    const [game] = await gotAway(app);
    await late(page, 4000, 'play.letGo');
    await page.goto(app.url);
    await page.reload();
    const again = page.getByRole('link', { name: 'Win it this time' });
    const top = () => [...document.querySelectorAll('.part')].find((h) => h.textContent === 'Key moments')?.getBoundingClientRect().top ?? null;
    const seen = await everyFrame(page, top, async () => {
      await page.evaluate((id) => { location.hash = `#/review/${id}?view=score&start=1&ply=0`; }, game);
      await expect(page.getByRole('heading', { name: 'Key moments' })).toBeAttached({ timeout: 30_000 });
      await expect(again).toHaveCount(0);
      await expect(again).toBeAttached({ timeout: 10_000 });
    });
    expect(seen.filter((at) => at !== null)).toHaveLength(1);

    // At no width does a line begin with the comma or full stop after a move.
    for (let width = 320; width <= 440; width += 4) {
      await page.setViewportSize({ width, height: 664 });
      expect(await page.evaluate(() => [...document.querySelectorAll('main button.link')].filter((button) => {
        const after = button.nextSibling ?? button.parentElement!.nextSibling;
        if (!(after instanceof Text) || !/^[,.;:]/.test(after.data)) return false;
        const stop = document.createRange();
        stop.setStart(after, 0);
        stop.setEnd(after, 1);
        return stop.getBoundingClientRect().left < [...button.getClientRects()].at(-1)!.left;
      }).map((button) => button.textContent))).toEqual([]);
    }
  });

  test('the form for a game has the way to win one that got away from its first visit, and that game’s own form shows no other first', async ({ paired: page, app }) => {
    await gotAway(app);
    await late(page, 1500, 'play.letGo');
    await page.goto(app.url);
    await page.reload();
    await expect(page.getByRole('link', { name: /Play a game Or win one that got away/ })).toBeVisible();
    const start = () => (document.body.ariaBusy ? null : Math.round(document.querySelector('.setup button[type=submit]')?.getBoundingClientRect().top ?? 0) || null);
    const seen = await everyFrame(page, start, async () => {
      await page.evaluate(() => { location.hash = '#/engine-game'; });
      await expect(page.getByRole('link', { name: /^Win a game that got away/ })).toBeVisible();
      await page.waitForTimeout(2000);
    });
    expect(seen.filter((at) => at !== null)).toHaveLength(1);

    await page.goto(app.url);
    await page.reload();
    await expect(page.getByRole('link', { name: /^Play a game/ })).toBeVisible();
    const forms = await everyFrame(page, () => (document.body.ariaBusy ? '' : document.querySelector('.setup button[type=submit]')?.textContent?.trim() ?? ''), async () => {
      await page.evaluate(() => { location.hash = '#/engine-game?got-away=1'; });
      await expect(page.getByRole('button', { name: 'Play on' })).toBeVisible({ timeout: 10_000 });
    });
    expect(forms.filter(Boolean)).toEqual(['Play on']);
  });

  test('a finished game’s moves stay where they are while it is saved', async ({ paired: page, app }) => {
    const [game] = await gotAway(app, 2);
    await late(page, 1500, 'games.saveEngineGame', 'play.letGo');
    await page.goto(app.url);
    await page.reload();
    await page.goto(`${app.url}/#/engine-game?${new URLSearchParams({ side: 'white', moves: 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6', against: 'Sam', game: String(game) }).toString()}`);
    await page.getByRole('button', { name: 'Play on' }).click();
    // Nor do they while the way to the next one comes.
    const list = () => (document.querySelector('.game-status.ended') ? Math.round(document.querySelector('.moves')!.getBoundingClientRect().top) : null);
    const seen = await everyFrame(page, list, async () => {
      await play(page, 'h5f7');
      await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('link', { name: 'Win another that got away' })).toBeVisible({ timeout: 10_000 });
    });
    expect(seen.filter((at) => at !== null)).toHaveLength(1);
  });

  test('a yes to a piece of work isn’t taken back by an older answer', async ({ paired: page, app }) => {
    await playedGames(app);
    await page.goto(app.url);
    await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBeGreaterThan(40);
    const came = await late(page, 2500, 'play.work');
    await page.goto(`${app.url}/#/profile`);
    await page.reload();
    const region = page.getByRole('region', { name: 'How you play' });
    await region.getByRole('button', { name: 'Yes, work on it' }).click();
    const off = region.getByRole('button', { name: 'Take it off the main menu' });
    await expect(off).toBeVisible();
    const seen = await everyFrame(page, () => [...document.querySelectorAll('main button')].some((b) => b.textContent === 'Take it off the main menu'), async () => {
      await expect.poll(came, { timeout: 10_000 }).toBeGreaterThan(0);
      await page.waitForTimeout(1500);
    });
    expect(seen).toEqual([true]);
  });

  test('the day’s number of Second chances stands on the menu while new games are looked through', async ({ paired: page, app }) => {
    await twoToTry(app);
    let looking = false;
    let told = 0;
    let tell = () => {};
    await page.routeWebSocket(/\/ws\b/, (ws) => {
      const desktop = ws.connectToServer();
      const asked = new Set<number>();
      ws.onMessage((message) => {
        const { id, type } = JSON.parse(String(message)) as { id: number; type: string };
        if (type === 'chances.next') asked.add(id);
        desktop.send(message);
      });
      desktop.onMessage((message) => {
        const m = JSON.parse(String(message)) as { id?: number; data?: { scan: { running: boolean } } };
        if (looking && m.id !== undefined && asked.has(m.id)) {
          m.data!.scan.running = true;
          told++;
        }
        ws.send(JSON.stringify(m));
      });
      tell = () => ws.send(JSON.stringify({ v: 1, type: 'event', event: { kind: 'changed' } }));
    });
    await page.goto(app.url);
    await page.reload();
    const row = page.getByRole('link', { name: /^Second chances/ });
    await expect(row).toContainText('then done for today.');
    const seen = await everyFrame(page, () => [...document.querySelectorAll('nav[aria-label="Main menu"] a')].find((a) => /^\s*Second chances/.test(a.textContent!))?.textContent, async () => {
      looking = true;
      tell();
      await expect.poll(() => told, { timeout: 10_000 }).toBeGreaterThan(0);
      await page.waitForTimeout(300);
    });
    expect(seen).toHaveLength(1);
  });
});
