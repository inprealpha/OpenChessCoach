// Feature map: the piece of work the Player agreed to, on the main menu and in the Review of each game; and how far the desktop is with their games.
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, play, test, type AppFixture } from '../fixtures/app.ts';
import { lostReview, playedGames } from '../fixtures/played-games.ts';

/** The newest games, as if they were played from now on. */
const playedSince = (app: AppFixture, count: number) => app.app.db.prepare('UPDATE games SET played_at = ? WHERE id IN (SELECT id FROM games ORDER BY played_at DESC, id DESC LIMIT ?)').run(new Date(app.app.context.clock.now().getTime() + 1000).toISOString(), count);
const progress = (page: Page) => page.getByRole('link', { name: 'Progress: How you play' });
const line = (page: Page) => page.getByRole('link', { name: /^You are working on:/ });

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, what the Player agrees to work on stays on the menu until they drop it`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(app.url);
    await expect(line(page)).toHaveCount(0);

    // The Review of a lost game asks, with what they lost the same way in other games. The desktop is still at those when it opens.
    await page.goto(lostReview(app));
    const summary = page.getByRole('region', { name: 'Game summary' });
    await expect(summary.getByRole('heading', { name: 'Not only in this game' })).toBeVisible({ timeout: 60_000 });
    await expect(summary).toContainText('3. Qg4 left your queen to be taken. You also left and lost a queen with 3. Qg4 against Them.');
    await expect(summary).toContainText('They moved: what can they take, now and after your move?');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await summary.getByRole('button', { name: 'Yes, work on it' }).click();
    await expect(summary.getByRole('button', { name: 'Take it off the main menu' })).toBeFocused();

    // The next evening, after three games.
    playedSince(app, 3);
    await page.goto(app.url);
    await page.goto(lostReview(app));
    await expect(summary).toContainText('They moved: what can they take, now and after your move? In this game you left your queen to be taken with 3. Qg4.');
    await page.goto(app.url);
    await expect(line(page)).toHaveText('They moved: what can they take, now and after your move?');
    await expect(line(page)).toBeInViewport({ ratio: 1 });
    // How the evening went for just that, with the piece that went. The rows below stay where they were while it is looked through.
    const evening = page.getByText('In 1 of today’s 3 games you lost a piece you left hanging: a queen. In your 58 games before today, you lost such a piece in 30.');
    await expect(evening).toBeInViewport({ ratio: 1 });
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
    await expect(region.getByText(/^3 games since: you lost a piece you left hanging in 1\. In your \d+ games before you began, you lost such a piece in \d+\.$/)).toBeVisible();
   
    await expect(region.getByRole('link', { name: 'Practise Safe moves' })).toBeVisible();
    // It is also what the app would have them do, and is said once.
    await expect(region.getByRole('heading', { name: 'What to work on' })).toHaveCount(0);
    await expect(region.getByText(/^The biggest pieces you left and lost/)).toBeVisible();
    await region.getByRole('button', { name: 'Take it off the main menu' }).click();
    await expect(region.getByRole('heading', { name: 'You are working on' })).toHaveCount(0);
    await page.goto(app.url);
    await expect(page.getByRole('link', { name: /^Your games/ })).toBeVisible();
    await expect(line(page)).toHaveCount(0);
  });
}

test('the menu says from the first evening what it will say, then how the games went, in the same place', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await playedGames(app);
  await expect.poll(async () => (await app.rows('game_turns')).length, { timeout: 60_000 }).toBe(61);
  const c = await CoachClient.connect(app.url, app.token);
  await c.request('play.keepWork', { topic: 'taken' });
  await page.goto(app.url);
  await expect(page.getByText('You are working on this. After your next games against other people it says here how it went.')).toBeVisible();
  const games = page.getByRole('link', { name: /^Your games/ });
  const { y } = (await games.boundingBox())!;
  playedSince(app, 3);
  await page.reload();
  const piece = page.getByRole('link', { name: 'a queen', exact: true });
  await expect(piece).toBeVisible();
  expect((await games.boundingBox())!.y).toBeCloseTo(y, 0);
  await piece.click();
  expect(page.url()).toContain('ply=5');
  await expect(page.getByText('3. Qg4').first()).toBeVisible();

  // Had nothing gone in them.
  app.app.db.prepare("UPDATE game_turns SET turns = '[]' WHERE game_id IN (SELECT id FROM games ORDER BY played_at DESC, id DESC LIMIT 3)").run();
  await page.goto(app.url);
  await expect(page.getByText('In today’s 3 games they took nothing you left hanging while the game was still open. In your 58 games before today, you lost such a piece in 30.')).toBeVisible();

  // One of them was bullet, which isn't counted: the menu says so, and nothing moves.
  app.app.db.prepare("UPDATE games SET pgn = '[Site \"https://lichess.org/x\"]\n[TimeControl \"60+0\"]\n\n1. e4 *' WHERE id = (SELECT id FROM games ORDER BY played_at DESC, id LIMIT 1)").run();
  await page.reload();
  await expect(page.getByText('In today’s 2 non-bullet games they took nothing you left hanging while the game was still open.')).toBeVisible();
  expect((await games.boundingBox())!.y).toBeCloseTo(y, 0);

  // Nor anything left, but a lost game with another mistake in it: the menu leads there.
  const { id } = app.app.db.prepare("SELECT id FROM games WHERE player_side = 'white' ORDER BY played_at DESC, id DESC").get() as { id: number };
  app.app.db.prepare("UPDATE game_turns SET turns = '[[5,0,0.6,0,\"b1c3\",\"c8g4\"]]' WHERE game_id = ?").run(id);
  await page.reload();
  await expect(page.getByText('In today’s 2 non-bullet games what cost you most was 3. Qg4 against Them: you lost a queen.')).toBeVisible();
  expect((await games.boundingBox())!.y).toBeCloseTo(y, 0);
  await page.getByRole('link', { name: '3. Qg4', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/review/${id}\\?.*ply=5`));
  await c.close();
});

test('a Review says nothing more of what they have stopped working on since', async ({ paired: page, app }) => {
  await playedGames(app);
  const c = await CoachClient.connect(app.url, app.token);
  await c.request('play.keepWork', { topic: 'taken' });
  playedSince(app, 3);
  const review = lostReview(app);
  await page.goto(review);
  const summary = page.getByRole('region', { name: 'Game summary' });
  await expect(summary).toContainText('In this game you left your queen to be taken with 3. Qg4.', { timeout: 60_000 });
  // In the app, without loading it again.
  const to = (hash: string) => page.evaluate((h) => { location.hash = h; }, hash);
  await to('#/');
  await expect(line(page)).toBeVisible();
  await c.request('play.keepWork', { topic: null });
  await to('#/profile');
  await expect(page.getByRole('region', { name: 'How you play' }).getByRole('heading', { name: 'What to work on' })).toBeVisible();
  await to(new URL(review).hash);
  await expect(summary).toBeVisible();
  await expect(summary.getByText('In this game you left your queen')).toHaveCount(0);
  await c.close();
});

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
  // What the move does comes first: the question stood between the two, and hid the reason on a phone.
  const reason = page.locator('.words p', { hasText: 'Nc3' }).filter({ hasNotText: 'works.' }).first();
  await expect(reason).toBeVisible();
  expect((await reason.boundingBox())!.y).toBeLessThan((await keep.boundingBox())!.y);
  await keep.click();
  await expect(page.getByText('On your main menu: “They moved: what can they take, now and after your move?”')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take it off the main menu' })).toBeFocused();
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
  // An answer about something else doesn't take the app's own question away.
  await region.getByRole('textbox', { name: 'Your question' }).fill('Do I castle often?');
  await region.getByRole('button', { name: 'Ask the Coach' }).click();
  await expect(region.locator('.from-coach:not(.streaming)')).toHaveCount(1);
  await expect(region.locator('.work').getByRole('button', { name: 'Yes, work on it' })).toBeVisible();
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
  // One question later it isn't asked to work on something else.
  app.coach.script({ kind: 'reply', reply: { text: 'You leave pieces to be taken.', start: 'Safe moves' } });
  await region.getByRole('textbox', { name: 'Your question' }).fill('What else goes wrong?');
  await region.getByRole('button', { name: 'Ask the Coach' }).click();
  await expect(region.locator('.start').getByRole('link', { name: /safe moves/i })).toBeVisible();
  await expect(region.getByRole('button', { name: 'Yes, work on it' })).toHaveCount(0);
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
  await expect(region.getByText(/^24 games since: you lost a piece you left hanging in \d+\. In your \d+ games before you began, you lost such a piece in \d+\. No clear change yet\.$/)).toBeVisible();
  await expect(region.getByRole('textbox', { name: 'Your question' })).toHaveAttribute('placeholder', 'What else could I work on?');
  await page.goto(app.url);
  await expect(line(page)).toHaveText('They moved: what can they take, now and after your move?');

  // The same games, had nothing been left in them.
  app.app.db.prepare("UPDATE game_turns SET turns = replace(replace(replace(turns, ',1,\"', ',0,\"'), ',2,\"', ',0,\"'), ',3,\"', ',0,\"') WHERE game_id IN (SELECT id FROM games ORDER BY played_at DESC, id DESC LIMIT 24)").run();
  await page.reload();
  await expect(line(page)).toHaveText('They moved: what can they take, now and after your move? Clearly less often than before.');
  await progress(page).click();
  await expect(region.getByRole('textbox', { name: 'Your question' })).toHaveAttribute('placeholder', 'How do I stop leaving pieces?');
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
    await expect(page.getByText('What can Black take now? Play it.')).toBeVisible();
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

test('while the games are looked through, the menu counts them on its card alone', async ({ paired: page, app }) => {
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
  await expect(counts).toHaveCount(0);
});
