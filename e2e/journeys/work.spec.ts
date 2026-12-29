// Feature map: the piece of work the Player agreed to, on the main menu and in the Review of each game; and how far the desktop is with their games.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, play, test, type AppFixture } from '../fixtures/app.ts';

/** 60 rated games of the linked Player. As White they give their queen away on move 3 every time. */
async function playedGames(app: AppFixture): Promise<void> {
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const c = await CoachClient.connect(app.url, app.token);
  const pgn = Array.from({ length: 60 }, (_, i) => {
    const [white, black] = i % 2 ? ['Them', 'Us'] : ['Us', 'Them'];
    const day = new Date(Date.UTC(2025, 6, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '.');
    return `[White "${white}"]\n[Black "${black}"]\n[Result "0-1"]\n[UTCDate "${day}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Site "https://lichess.org/abcdef${String(i).padStart(2, '0')}"]\n\n${i % 2 ? '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6' : '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4'} 0-1`;
  }).join('\n\n');
  expect(await c.request('games.importPgns', { pgn, names: ['Us'] })).toMatchObject({ imported: 60 });
  await c.close();
}
/** The newest games, as if they were played from now on. */
const playedSince = (app: AppFixture, count: number) => app.app.db.prepare('UPDATE games SET played_at = ? WHERE id IN (SELECT id FROM games ORDER BY played_at DESC, id DESC LIMIT ?)').run(new Date(app.app.context.clock.now().getTime() + 1000).toISOString(), count);
/** The newest game that they lost as White. */
async function openReview(page: Page, app: AppFixture): Promise<void> {
  const { id } = app.app.db.prepare("SELECT id FROM games WHERE player_side = 'white' AND white = 'Us' ORDER BY played_at DESC, id DESC").get() as { id: number };
  await page.goto(`${app.url}/#/review/${id}?view=score&start=1&ply=0`);
}
const progress = (page: Page) => page.getByRole('link', { name: 'Progress: How you play' });
const line = (page: Page) => page.getByRole('link', { name: /^You are working on:/ });

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, what the Player agrees to work on stays on the menu until they drop it`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(app.url);
    await expect(line(page)).toHaveCount(0);

    // The Review of a lost game asks, with what they lost the same way in other games. The desktop is still at those when it opens.
    await openReview(page, app);
    const summary = page.getByRole('region', { name: 'Game summary' });
    await expect(summary.getByRole('heading', { name: 'Not only in this game' })).toBeVisible({ timeout: 60_000 });
    await expect(summary).toContainText('3. Qg4 left your queen to be taken. In your last 20 games you also lost a queen to Them (3. Qg4), a queen to Them (3. Qg4) and a queen to Them (3. Qg4).');
    await expect(summary).toContainText('Before each move: what can be taken?');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await summary.getByRole('button', { name: 'Yes, work on it' }).click();
    await expect(summary.getByRole('button', { name: 'Take it off the menu' })).toBeFocused();

    // The next evening, after three games.
    playedSince(app, 3);
    await page.goto(app.url);
    await openReview(page, app);
    await expect(summary).toContainText('Before each move: what can be taken? In this game you left something: 3. Qg4.');
    await page.goto(app.url);
    await expect(line(page)).toHaveText('Before each move: what can be taken?');
    await expect(line(page)).toBeInViewport({ ratio: 1 });
    // The smallest phone has room for the first three rows.
    await expect(page.getByRole('link', { name: width === 320 ? /^Puzzles/ : /^Your games/ })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // The line itself opens the practice, and beside it stands how it goes.
    await line(page).click();
    await expect(page.getByRole('heading', { name: 'Safe moves' })).toBeVisible();
    expect(page.url()).toMatch(/#\/puzzles\/safe-moves$/);
    await page.goBack();
    await expect(progress(page)).toBeInViewport({ ratio: 1 });
    await progress(page).click();
    const region = page.getByRole('region', { name: 'How you play' });
    await expect(region.getByRole('heading', { name: 'You are working on' })).toBeInViewport();
    await expect(region.getByText(/^3 games since: left something in 1\. Before that, in \d+ of 100 games\.$/)).toBeVisible();
   
    await expect(region.getByRole('link', { name: 'Practise Safe moves' })).toBeVisible();
    // It is also what the app would have them do, and is said once.
    await expect(region.getByRole('heading', { name: 'What to work on' })).toHaveCount(0);
    await expect(region.getByText(/^What you leave to be taken is/)).toBeVisible();
    await region.getByRole('button', { name: 'Take it off the menu' }).click();
    await expect(region.getByRole('heading', { name: 'You are working on' })).toHaveCount(0);
    await page.goto(app.url);
    await expect(page.getByRole('link', { name: /^Your games/ })).toBeVisible();
    await expect(line(page)).toHaveCount(0);
  });
}

test('a second chance asks too, once they have found a better move than the one that left something', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.goto(app.url);
  await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBeGreaterThan(40);
  await page.goto(`${app.url}/#/second-chances`);
  await expect(page.getByText('What would you play for White?')).toBeVisible();
  const keep = page.getByRole('button', { name: 'Yes, work on it' });
  await expect(keep).toHaveCount(0);
  await play(page, 'b1c3');
  await expect(page.getByText('Nc3 works.')).toBeVisible();
  await keep.click();
  await expect(page.getByText('On your main menu: “Before each move: what can be taken?”')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take it off the menu' })).toBeFocused();
});

test('after a loss only the game’s summary asks, one step after the second chance', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.goto(app.url);
  await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBeGreaterThan(40);
  const { id } = app.app.db.prepare("SELECT id FROM games WHERE player_side = 'white' AND white = 'Us' ORDER BY played_at DESC, id DESC").get() as { id: number };
  await page.goto(`${app.url}/#/second-chances?game=${id}`);
  const keep = page.getByRole('button', { name: 'Yes, work on it' });
  await play(page, 'b1c3');
  await expect(page.getByText('Nc3 works.')).toBeVisible();
  await expect(page.getByText('This one will be back')).toBeVisible();
  await expect(keep).toHaveCount(0);
  await page.getByRole('link', { name: /^The (whole )?game$/ }).click();
  await expect(keep).toBeVisible({ timeout: 60_000 });
});

test('an answer of the Coach’s can be kept on the menu too', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.goto(`${app.url}/#/profile`);
  const region = page.getByRole('region', { name: 'How you play' });
  await expect(region.getByText('What do you think costs you most games?')).toBeVisible({ timeout: 60_000 });
  app.coach.script({ kind: 'reply', reply: { text: 'Keep an eye on your clock.', start: 'Keep in mind: Don’t run out of time' } });
  await region.getByRole('textbox', { name: 'Your question' }).fill('What should I work on?');
  await region.getByRole('button', { name: 'Ask the Coach' }).click();
  await expect(region.getByText('Keep an eye on your clock.')).toBeVisible();
  // Asked once on the page, although the app would have asked it above.
  await expect(region.getByRole('button', { name: 'Yes, work on it' })).toHaveCount(1);
  await region.getByRole('button', { name: 'Yes, work on it' }).click();
  // It takes the place of what the app would have them do: one thing at a time.
  await expect(region.getByRole('heading', { name: 'You are working on' })).toBeVisible();
  await expect(region.getByRole('heading', { name: 'What to work on' })).toHaveCount(0);
  await expect(region.locator('.work .says')).toHaveText('Don’t run out of time');
  await page.goto(app.url);
  await expect(line(page)).toHaveText('Don’t run out of time');
  // Nothing in the app practises it, so the line leads to how it goes.
  await expect(progress(page)).toHaveCount(0);
  await line(page).click();
  await expect(region.getByRole('heading', { name: 'You are working on' })).toBeVisible();
});

test('after twenty games without a clear change the box asks what else to do, and the menu speaks up only once it has changed', async ({ paired: page, app }) => {
  await playedGames(app);
  const c = await CoachClient.connect(app.url, app.token);
  await c.request('play.keepWork', { topic: 'taken' });
  await c.close();
  await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBe(61);
  playedSince(app, 24);
  await page.goto(`${app.url}/#/profile`);
  const region = page.getByRole('region', { name: 'How you play' });
  await expect(region.getByText(/^24 games since: you left something \d+ times in 10 games, before that \d+\. No clear change yet\.$/)).toBeVisible();
  await expect(region.getByRole('textbox', { name: 'Your question' })).toHaveAttribute('placeholder', 'Nothing changes. What else?');
  await page.goto(app.url);
  await expect(line(page)).toHaveText('Before each move: what can be taken?');

  // The same games, had nothing been left in them.
  app.app.db.prepare("UPDATE game_turns SET turns = replace(replace(replace(turns, ',1,\"', ',0,\"'), ',2,\"', ',0,\"'), ',3,\"', ',0,\"') WHERE game_id IN (SELECT id FROM games ORDER BY played_at DESC, id DESC LIMIT 24)").run();
  await page.reload();
  await expect(line(page)).toHaveText('Before each move: what can be taken? Clearly less often than before.');
  await progress(page).click();
  await expect(region.getByRole('textbox', { name: 'Your question' })).toHaveAttribute('placeholder', 'How do I work on that?');
});

for (const width of [1280, 390]) {
  test(`at ${width}px, somebody who works on it hears that it happened again, and is asked how they looked`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await playedGames(app);
    const { db, context } = app.app;
    const c = await CoachClient.connect(app.url, app.token);
    await c.request('play.keepWork', { topic: 'taken' });
    await c.close();
    const ago = (days: number) => new Date(context.clock.now().getTime() - days * 86_400_000).toISOString();
    db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, left_taken) VALUES ('another', ?, 'a2a3', 'Blunder', 1, 0, 1)").run(ago(3));
    // What they said that day.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    db.prepare("INSERT INTO coach_calls (coach, job, model, brief, raw_reply, stripped, at) VALUES ('fake', 'why', 'fake', ?, '{}', '[]', ?)").run(JSON.stringify({ fen, move: { san: 'Nxe5' }, question: 'I looked for checks.', weAsked: { asked: '', before: [] } }), ago(3));

    await expect.poll(async () => (await app.rows('second_chances')).length, { timeout: 60_000 }).toBeGreaterThan(0);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(page.getByText('What would you play for White?')).toBeVisible();
    await play(page, 'd1g4');
    await expect(page.getByText('Black has a good answer to that. Play it.')).toBeVisible();
    await play(page, 'c8g4');
    await expect(page.getByText('You’ve left something to be taken twice in practice this week.')).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Try again' }).click();
    await play(page, 'b1c3');
    await expect(page.getByText('What did you look at first when you played Qg4?')).toBeInViewport({ ratio: 1 });
    if (width === 390) await page.getByRole('button', { name: 'Say why' }).click();
    const box = page.getByRole('textbox', { name: 'Your Why Question' });
    await expect(box).toHaveAttribute('placeholder', 'I looked at…');
    await box.fill('My queen was attacked.');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await app.rows<{ brief: string }>('coach_calls')).map((r) => JSON.parse(r.brief)).filter((b) => b.question === 'My queen was attacked.')).toEqual([expect.objectContaining({
      move: expect.objectContaining({ san: 'Qg4' }),
      weAsked: { asked: 'You’ve left something to be taken twice in practice this week. What did you look at first when you played Qg4?', before: [expect.stringMatching(/about 3\. Nxe5: “I looked for checks\.”$/)] },
    })]);
  });
}

test('while the games are looked through, the menu counts them in one place', async ({ paired: page, app }) => {
  await playedGames(app);
  let found = false;
  const looking = { scan: { done: 4, total: 40, running: true, failed: 0 }, due: 0 };
  const c = await CoachClient.connect(app.url, app.token);
  const nothingYet = { ...(await c.request('chances.next', {})), ...looking, fresh: 0, chance: null };
  await c.close();
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    const asked = new Map<number, string>();
    ws.onMessage((message) => {
      const { v, id, type } = JSON.parse(String(message)) as { v: number; id: number; type: string };
      // At once: after 1.5 s without an answer the card offers a Lesson instead, and this desktop is busy with 61 games.
      if (type === 'chances.next' && !found) return ws.send(JSON.stringify({ v, id, type: 'result', ok: true, data: nothingYet }));
      asked.set(id, type);
      desktop.send(message);
    });
    desktop.onMessage((message) => {
      const m = JSON.parse(String(message)) as { id?: number; data?: Record<string, unknown> };
      const type = m.id === undefined ? undefined : asked.get(m.id);
      if (type === 'play.looking') m.data = { done: 7, total: 120, minutes: 2 };
      if (type === 'chances.next' && m.data) Object.assign(m.data, looking, { fresh: 1 });
      ws.send(JSON.stringify(m));
    });
  });
  await page.reload();
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  const counts = menu.getByText(/\d+ of \d+/);
  await expect(counts).toHaveText('4 of 40 games');
  await expect(menu.getByRole('link', { name: /^Your games/ })).toContainText('61 games so far.');

  found = true;
  await expect(menu.getByRole('link', { name: 'Choose your move' })).toBeVisible({ timeout: 30_000 });
  await expect(counts).toHaveText('Going through them: 7 of 120, about 2 minutes left.');
});
