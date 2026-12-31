// Feature map: How you play, in the Player Profile.
import type { Locator, Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { SCAN_GAMES } from '../../packages/backend/src/second-chances.ts';
import { expect, fenOf, play, test, type AppFixture } from '../fixtures/app.ts';

/** Twelve rated games of the linked Player: as White they give their queen away on move 3 every time, as Black they lost a pawn three times on move 2 and have known better since. */
async function playedGames(app: AppFixture): Promise<void> {
  app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const c = await CoachClient.connect(app.url, app.token);
  const pgn = Array.from({ length: 12 }, (_, i) => {
    const [white, black] = i % 2 ? ['Them', 'Us'] : ['Us', 'Them'];
    const moves = i % 2 === 0 ? '1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4' : i < 6 ? '1. e4 e5 2. Qh5 g6 3. Qxe5+ Qe7' : '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6';
    return `[White "${white}"]\n[Black "${black}"]\n[Result "0-1"]\n[UTCDate "2026.01.${String(i + 1).padStart(2, '0')}"]\n[UTCTime "18:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Site "https://lichess.org/abcdef${String(i).padStart(2, '0')}"]\n[TimeControl "300+0"]\n[Termination "${i === 4 ? 'Time forfeit' : 'Normal'}"]\n\n${moves} 0-1`;
  }).join('\n\n');
  expect(await c.request('games.importPgns', { pgn, names: ['Us'] })).toMatchObject({ imported: 12 });
  await c.close();
}
const section = (page: Page) => page.getByRole('region', { name: 'How you play' });

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the Player Profile shows what repeats, what is over, and answers a question about it`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    const region = section(page);
    await expect(region.getByText('You had this position 6 times and went wrong every time, with 3. Qg4.')).toBeVisible({ timeout: 60_000 });
    // To try it, not a list of the games.
    await expect(region.getByRole('listitem').filter({ hasText: 'had this position 6 times' }).getByRole('link')).toHaveText(['Find the better move']);
    await expect(region.getByText('You went wrong in this position 3 times, each time with 2… g6. You haven’t in the 3 times since.')).toBeVisible();
    await expect(region.getByRole('heading', { level: 3, name: /^What/ })).toHaveText(['What to work on', 'What goes wrong', 'What goes well']);
    // What to do comes first, and why second.
    await expect(region.getByText('They moved: what can they take, now and after your move?', { exact: true })).toBeVisible();
    // The pieces themselves, each at its move, and no percentage.
    await expect(region.getByText(/left and lost/)).toHaveText(/^The biggest pieces you left and lost in your newest \d+ games: a queen with 3\. Qg4 against /);
    await expect(region.getByText(/% of all that/)).toHaveCount(0);
    await expect(region.getByText(/Your desktop has looked through/)).toHaveCount(0);
    // What is like other players, or can't be said yet, only the Coach is told.
    await expect(region.getByText(/Keeping enough time|Winning won games/)).toHaveCount(0);
    expect(await app.rows('coach_calls')).toEqual([]);

    const ideas = region.getByText('What do you think costs you most games?');
    await expect(ideas).toBeVisible();
    await region.getByRole('textbox', { name: 'Your question' }).fill('Am I repeating any mistakes?');
    await region.getByRole('button', { name: 'Ask the Coach' }).click();
    const answer = region.getByText(/Counted in your games/);
    await expect(answer).toBeVisible();
    await expect(ideas).toHaveCount(0);
    // It comes in below what they were reading, so the page goes there.
    // Not all of it: on CI a seventh of a pixel is cut off, which nobody sees.
    await expect(region.getByText('Am I repeating any mistakes?')).toBeInViewport({ ratio: 0.95 });
    await expect(answer).toBeInViewport();
    const brief = app.coach.briefs.at(-1)!.player!.join('\n');
    expect(brief).toContain('Lichess blitz: 1 of your last 6 losses was on time (other players: about 1 in 5). You weren’t winning then.');
    expect(brief).toMatch(/could be taken before your move too, \d+ you moved to where they could be taken/);
    // The page scrolls, so the answer stands there whole.
    expect(await answer.evaluate((e) => e.parentElement!.scrollHeight - e.parentElement!.clientHeight)).toBeLessThanOrEqual(1);
    expect(await app.rows<{ job: string }>('coach_calls')).toMatchObject([{ job: 'about-player' }]);
    // Another evening is another conversation, and the Coach still knows what it said.
    await page.reload();
    await region.getByRole('textbox', { name: 'Your question' }).fill('Did I do better at that?');
    await region.getByRole('button', { name: 'Ask the Coach' }).click();
    await expect(answer).toBeVisible();
    expect(app.coach.briefs.at(-1)?.told).toEqual([expect.stringMatching(/^Today, they asked: “Am I repeating any mistakes\?” You said: “Counted in your games: .*” (They have played|Games since)/)]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, a Player who leaves less to be taken than before reads it, and so does the Coach`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    const { db } = app.app;
    db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
    // The game that is there from the start would count as well, once the desktop has looked through it.
    db.prepare('DELETE FROM games').run();
    // 300 games already looked through, a day apart, in every second of the older half they left something, and since then in every sixth.
    const game = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, '[WhiteElo "1500"]\n[BlackElo "1500"]\n\n1. f4 *', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'f2f4', 'Us', 'Them', 'white', '1-0', '', ?, '2026-12-27')`);
    const looked = db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')");
    for (let i = 0; i < 300; i++) {
      const { lastInsertRowid } = game.run(`g${i}`, new Date(Date.UTC(2026, 0, 1 + i)).toISOString());
      const left = i % (i < 150 ? 2 : 6) === 0;
      looked.run(lastInsertRowid, JSON.stringify(Array.from({ length: 20 }, (_, t) => [21 + 2 * t, 0, left && !t ? 0.3 : 0, Number(left && !t)])));
    }
    await page.goto(`${app.url}/#/profile`);
    const region = section(page);
    const says = 'In your last 150 games slower than bullet you left something to be taken 2 times per 10 games while the game was open. In the 150 up to May 2026 it was 5 times.';
    await expect(region.getByText(says)).toBeVisible();
    await region.getByRole('textbox', { name: 'Your question' }).fill('Am I getting better at anything?');
    await region.getByRole('button', { name: 'Ask the Coach' }).click();
    await expect(region.getByText(/Counted in your games/)).toBeVisible();
    expect(JSON.stringify(app.coach.briefs.at(-1))).toContain(`Keeping your pieces safe: better than before. ${says}`);

    // The main menu leads to that box, and past what stands above it.
    await page.goto(`${app.url}/#/`);
    await page.reload();
    await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Ask about your play' }).click();
    await expect(region.getByText('What do you think costs you most games?')).toBeInViewport({ ratio: 1 });
    await expect(region.getByRole('textbox', { name: 'Your question' })).toBeInViewport({ ratio: 1 });
    await expect(region.getByRole('textbox', { name: 'Your question' })).toBeFocused();

    // Twice in every game is far more than others leave, and leads to positions that practise it.
    db.prepare('UPDATE game_turns SET turns = ?').run(JSON.stringify(Array.from({ length: 20 }, (_, t) => [21 + 2 * t, 0, t < 2 ? 0.3 : 0, Number(t < 2)])));
    await page.reload();
    await expect(region.getByRole('link', { name: 'Practise Safe moves' })).toHaveAttribute('href', '#/puzzles/safe-moves');
  });
  test(`at ${width}px, a Player who learned to see knight forks, or keeps missing them, reads it, and so does the Coach`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    const { db } = app.app;
    db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
    const game = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, '[WhiteElo "1500"]\n[BlackElo "1500"]\n\n1. e4 *', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', 'Us', 'Them', 'white', '1-0', '', ?, '2026-12-27')`);
    const looked = db.prepare('INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, ?)');
    const turns = JSON.stringify(Array.from({ length: 20 }, (_, t) => [21 + 2 * t, 0, 0, 0]));
    // The newest ones hold no chance: the desktop looks through those again for Second chances, and counts what it finds.
    const chances = 12;
    for (let i = 0; i < chances + SCAN_GAMES; i++) {
      const { lastInsertRowid } = game.run(`g${i}`, new Date(Date.UTC(2026, 0, 1 + i)).toISOString());
      looked.run(lastInsertRowid, turns, JSON.stringify(i < chances ? [[1, 'knight-fork', i < chances / 2 ? 'missed' : 'took']] : []));
    }
    await page.goto(`${app.url}/#/profile`);
    const forks = section(page).getByRole('listitem').filter({ hasText: 'Knight forks' });
    await expect(forks).toContainText('Knight forks better than before');
    const says = 'You found 6 of the last 6, and 0 of the 6 before. Players of your strength find 7 in 10.';
    await expect(forks).toContainText(says);
    await expect(section(page).getByRole('heading', { name: 'What goes well' })).toBeVisible();
    await section(page).getByRole('textbox', { name: 'Your question' }).fill('Am I better at knight forks?');
    await section(page).getByRole('button', { name: 'Ask the Coach' }).click();
    await expect(section(page).getByText(/Counted in your games/)).toBeVisible();
    expect(JSON.stringify(app.coach.briefs.at(-1))).toContain(`Knight forks: better than before. ${says}`);

    db.prepare(`UPDATE game_turns SET ideas = replace(ideas, 'took', 'missed')`).run();
    await page.reload();
    await expect(section(page).getByRole('heading', { name: 'What goes wrong' })).toBeVisible();
    await expect(forks).toContainText('You found 0 of 12. Players of your strength find 7 in 10.');
    await expect(forks.getByRole('link')).toHaveText(['12 Jan, 1. e4', '11 Jan, 1. e4', '10 Jan, 1. e4', 'Knight forks Puzzles']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // From there to Puzzles that are knight forks and nothing else, where the choice says what their games showed.
    await forks.getByRole('link', { name: 'Knight forks Puzzles' }).click();
    await expect(page.getByRole('heading', { name: 'Knight forks Puzzles' })).toBeVisible();
    await page.getByText('Choose what to practise').click();
    const missed = page.getByRole('list', { name: 'From your games' }).getByRole('link');
    await expect(missed).toHaveText(['Knight forks you missed 12 of 12']);
    await expect(missed).toHaveAttribute('href', '#/puzzles/knight-forks');

    // Pieces they could simply have taken lead to Puzzles of their own too.
    db.prepare(`UPDATE game_turns SET ideas = ? WHERE ideas != '[]'`).run(JSON.stringify(Array.from({ length: 10 }, () => [1, 'free-piece', 'missed'])));
    await page.goto(`${app.url}/#/profile`);
    await page.reload();
    const practise = section(page).getByRole('link', { name: 'Free pieces Puzzles' });
    await expect(practise).toBeVisible();
    await practise.click();
    await expect(page.getByRole('heading', { name: 'Free pieces Puzzles' })).toBeVisible();
  });
  test(`at ${width}px, a Puzzle for one idea leads to a position of their own where they missed it`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    const solve = async () => {
      await page.goto(`${app.url}/#/puzzles/free-pieces`);
      await page.getByRole('button', { name: 'Hint' }).click();
      await page.getByRole('button', { name: 'Show the solution' }).click();
      await expect(page.getByRole('button', { name: 'Next Puzzle' })).toBeVisible();
    };
    const own = page.getByRole('link', { name: 'Find one you missed in your own game' });
    // Once the desktop has looked through the games, and nothing of the kind is in them.
    await page.goto(`${app.url}/#/profile`);
    await expect(section(page).getByRole('link', { name: 'Find the better move' }).first()).toBeVisible({ timeout: 60_000 });
    await solve();
    await expect(page.getByRole('link', { name: 'Read the Lesson' })).toBeVisible();
    await expect(own).toHaveCount(0);

    app.app.db.prepare("UPDATE game_turns SET ideas = ? WHERE game_id IN (SELECT id FROM games WHERE player_side = 'white')").run(JSON.stringify([[5, 'free-piece', 'missed']]));
    await page.goto(`${app.url}/#/`);
    await solve();
    await expect(own).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Next Puzzle' })).toBeInViewport({ ratio: 1 });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/own-${width}.png` });
    await own.click();
    await expect(page).toHaveURL(/#\/second-chances/);
    await expect(page.getByRole('group', { name: 'Second chance board' })).toHaveAttribute('data-fen', /^rnb1kbnr\/ppp1pppp\/8\/3q4\//);
  });
  test(`at ${width}px, pressing Ask twice doesn’t cancel the question`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await playedGames(app);
    const answer = app.coach.ask.bind(app.coach);
    app.coach.ask = async (...call) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return answer(...call);
    };
    await page.clock.install();
    await page.goto(`${app.url}/#/profile`);
    const ask = section(page).getByRole('button', { name: 'Ask the Coach' });
    await expect(ask).toBeVisible({ timeout: 60_000 });
    await ask.scrollIntoViewIfNeeded();
    const { x, y, width: w, height: h } = (await ask.boundingBox())!;
    // On a busy machine the second press came too late to count as one, so the page's clock stands still between them.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));
    await page.mouse.click(x + w / 2, y + h / 2);
    await expect(section(page).getByRole('button', { name: 'Cancel Coach request' })).toBeVisible();
    await page.mouse.click(x + w / 2, y + h / 2);
    await page.clock.resume();
    await expect(section(page).getByText(/Counted in your games/)).toBeVisible();
    await expect(section(page).getByText('Coach request cancelled.')).toHaveCount(0);
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, what to work on waits until enough games are looked through, so that it doesn't change while it is read`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
    let looking = JSON.stringify({ done: 27, total: 300 });
    await page.routeWebSocket(/\/ws\b/, (ws) => {
      ws.connectToServer().onMessage((message) => ws.send(String(message).replace(/"looking":(null|\{[^}]*\})/, `"looking":${looking}`).replace(/"topic":"taken","verdict":"\w+"/, '"topic":"taken","verdict":"less"')));
    });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    await page.reload();
    await expect(section(page).getByText('You had this position 6 times and went wrong every time, with 3. Qg4.', { exact: false })).toBeVisible({ timeout: 60_000 });
    await expect(section(page).getByRole('status').filter({ hasText: 'Your desktop has looked through 27 of your newest 300 games. This follows along, and what to work on stands here after 30.' })).toBeVisible();
    await expect(section(page).getByRole('heading', { name: 'What to work on' })).toHaveCount(0);
    // It may be their pieces, so those aren't called a strength yet.
    await expect(section(page).getByText('keeping your pieces safe')).toHaveCount(0);
    looking = JSON.stringify({ done: 30, total: 300 });
    await page.reload();
    await expect(section(page).getByRole('heading', { name: 'What to work on' })).toBeVisible();
  });
}

test('a position the Player keeps going wrong in is one press from trying it again', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.goto(`${app.url}/#/profile`);
  const again = section(page).getByRole('link', { name: 'Find the better move' });
  await expect(again).toHaveCount(1, { timeout: 60_000 });
  const position = decodeURIComponent((await again.getAttribute('href'))!.split('position=')[1]!);
  await again.click();
  await expect(page.getByRole('group', { name: 'Second chance board' }).or(page.getByLabel('Second chance board')).first()).toBeVisible();
  expect((await app.rows<{ position: string }>('second_chances')).map((r) => r.position)).toContain(position);
});

for (const width of [1280, 390]) {
  test(`at ${width}px, somebody whose time runs out at 3+0 reads what extra seconds did for others, and so does the Coach`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    const { db } = app.app;
    db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
    const game = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, ?, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', 'Us', 'Them', 'white', ?, '', ?, '2026-12-27')`);
    for (let i = 0; i < 100; i++) {
      const [result, ended] = i % 4 ? ['1-0', 'Normal'] : ['0-1', 'Time forfeit'];
      game.run(`g${i}`, `[Site "https://lichess.org/x"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[TimeControl "180+0"]\n[Termination "${ended}"]\n\n1. e4 *`, result, new Date(Date.UTC(2026, 0, 1 + i)).toISOString());
    }
    await page.goto(`${app.url}/#/profile`);
    const region = section(page);
    await expect(region.getByText('Don’t run out of time', { exact: true })).toBeVisible();
    const says = 'Players whose time runs out as often scored about 6 points more in 100 games with two extra seconds a move (3+2).';
    await expect(region.getByText(says)).toBeVisible();
    await expect(region.getByText('moved faster, but more on the board, and scored no better.')).toBeVisible();
    await region.getByRole('textbox', { name: 'Your question' }).fill('What can I do about my clock?');
    await region.getByRole('button', { name: 'Ask the Coach' }).click();
    await expect.poll(() => JSON.stringify(app.coach.briefs.at(-1) ?? '')).toContain(says);
    expect(app.coach.briefs.at(-1)?.player?.[0]).toMatch(/^What to work on: Don’t run out of time\. In your last \d+ rated games/);
    await region.getByRole('heading', { name: 'What to work on' }).scrollIntoViewIfNeeded();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clock-${width}.png` });
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, each piece they lost leads to its game, at the move that lost it`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    // The position that came back has links to the same games, once the desktop has checked it.
    await expect(section(page).getByText('You had this position 6 times and went wrong every time, with 3. Qg4.')).toBeVisible({ timeout: 60_000 });
    const last = section(page).locator('.work').getByRole('link', { name: '3. Qg4' });
    await expect(last).toHaveCount(3, { timeout: 60_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // On a phone the page scrolls.
    await last.nth(1).evaluate((a) => scrollTo(0, scrollY + a.getBoundingClientRect().top - 100));
    if (width === 390) expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    const { y } = (await last.nth(1).boundingBox())!;
    await last.nth(1).click();
    await expect(page).toHaveURL(/#\/review\/10\?.*ply=5/);
    await expect(page.getByText(/Qg4 was a blunder/i).first()).toBeVisible({ timeout: 60_000 });
    // Back at the same place, for the next one.
    await page.goBack();
    await expect(section(page).getByRole('heading', { name: 'What to work on' })).toBeVisible();
    await expect.poll(async () => Math.abs((await last.nth(1).boundingBox())!.y - y)).toBeLessThan(40);
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, a game that the Coach names opens at its move, and the answer is still there afterwards`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    await expect(section(page).getByText(/^You had this position 6 times/)).toBeVisible({ timeout: 60_000 });
    // One game had the first move, and several the second.
    app.app.db.prepare("UPDATE games SET moves = 'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5' WHERE played_at LIKE '2026-01-11%'").run();
    app.coach.script({ kind: 'reply', reply: { text: 'You did better with 3. Nc3 on 11 January than with 3. Qg4 before.', arrows: [], highlights: [] } });
    await section(page).getByRole('textbox', { name: 'Your question' }).fill('Was 3. Nc3 better?');
    await section(page).getByRole('button', { name: 'Ask the Coach' }).click();
    const answer = section(page).getByText('You did better with');
    await expect(answer.getByRole('link')).toHaveText(['3. Nc3']);
    await answer.getByRole('link').click();
    await expect(page).toHaveURL(/#\/review\/\d+\?.*ply=5/);
    await page.goBack();
    await expect(answer).toBeInViewport();
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, one mistake in two positions that hardly differ is one entry, and the last time it came up is told`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
    const c = await CoachClient.connect(app.url, app.token);
    // The queen goes to g4, where the bishop takes it, whatever the pawns on the edge do. The last time she isn't given away.
    const pgn = ['1. e4 d5 2. exd5 Qxd5 3. Qg4 Bxg4', '1. a4 d5 2. e4 a6 3. exd5 Qxd5 4. Qg4 Bxg4', '1. a3 d5 2. e4 a5 3. exd5 Qxd5 4. Qg4 Bxg4', '1. h3 d5 2. e4 h6 3. exd5 Qxd5 4. Nc3 Qa5']
      .map((moves, i) => `[White "Us"]\n[Black "Them"]\n[Result "0-1"]\n[UTCDate "2026.01.0${i + 1}"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Site "https://lichess.org/abcdef0${i}"]\n\n${moves} 0-1`).join('\n\n');
    await c.request('games.importPgns', { pgn, names: ['Us'] });
    await c.close();
    await page.goto(`${app.url}/#/profile`);
    const says = 'You had this position after Qxd5, or one almost the same, 4 times and went wrong 3 times, each time with Qg4. The last time you got it right.';
    const entry = section(page).getByRole('listitem').filter({ hasText: says });
    await expect(entry).toBeVisible({ timeout: 60_000 });
    await expect(section(page).getByText('What to work on stands here after 10 games slower than bullet.')).toBeVisible();
    await expect(entry.getByRole('link')).toHaveText(['Find the better move']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await entry.scrollIntoViewIfNeeded();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/decision-${width}.png` });

    await section(page).getByRole('textbox', { name: 'Your question' }).fill('Am I repeating any mistakes?');
    await section(page).getByRole('button', { name: 'Ask the Coach' }).click();
    await expect.poll(() => app.coach.briefs.at(-1)?.player?.find((l) => l.startsWith('Keeps happening'))).toContain(`${says} Wrong there most recently on 3 January 2026 (4. Qg4), 2 January 2026 (4. Qg4), 1 January 2026 (3. Qg4). Right there on 4 January 2026 (4. Nc3).`);
    await entry.getByRole('link', { name: 'Find the better move' }).click();
    await expect(page.getByLabel('Second chance board').first()).toBeVisible();
  });
}

async function askCoach(region: Locator, question: string): Promise<void> {
  await region.getByRole('textbox', { name: 'Your question' }).fill(question);
  await region.getByRole('button', { name: 'Ask the Coach' }).click();
}

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the Coach shows a move of a game on a board, and asks for one that is played there`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    const region = section(page);
    const coachs = page.getByRole('region', { name: 'The Coach’s board' });
    await expect(region.getByText('You had this position 6 times and went wrong every time, with 3. Qg4.')).toBeVisible({ timeout: 60_000 });
    await expect(coachs).toHaveCount(0);
    const ask = (question: string) => askCoach(region, question);
    const afterQxd5 = 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3';

    // Shown: the position before the move, an arrow, and the line to step through.
    const show = { day: '11 January 2026', move: '3. Qg4' };
    app.coach.script({ kind: 'reply', show, reply: { text: 'Your queen could be taken there.', arrows: [{ uci: 'd1g4', brush: 'red' }], line: ['Qg4', 'Bxg4'] } });
    await ask('Show me where I lose my queen');
    await expect(coachs).toBeInViewport({ ratio: 0.9 });
    await expect.poll(() => fenOf(page)).toBe(afterQxd5);
    await expect(coachs.getByRole('heading')).toHaveText('11 January, before 3. Qg4');
    await coachs.getByRole('button', { name: /Next/ }).click();
    await coachs.getByRole('button', { name: /Next/ }).click();
    await expect.poll(() => fenOf(page)).toContain('/6b1/');
    // The page scrolls, so ↑ and ↓ stay its own.
    await coachs.getByRole('button', { name: /Previous/ }).click();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => fenOf(page)).toContain('/6b1/');
    await expect(coachs.getByRole('link', { name: 'Open game' })).toHaveAttribute('href', /#\/.*\d/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // Asked for: a wrong move is answered and may be taken back, a right one ends it.
    app.coach.script({ kind: 'reply', show: { ...show, find: true }, reply: { text: 'What would you play here?' } });
    await ask('Quiz me on it');
    await expect(coachs.locator('.says')).toHaveText('Find White’s move.');
    await expect(coachs.getByRole('link', { name: 'Open game' })).toHaveCount(0);
    await play(page, 'd1g4');
    await expect(coachs.locator('.says')).toContainText('Qg4 is a blunder.');
    // "Show the move" comes where "Try again" was: a double click there doesn't give the move away. On the narrowest screen "Earlier" comes there.
    await coachs.getByRole('button', { name: 'Try again' })[width === 320 ? 'click' : 'dblclick']();
    await expect.poll(() => fenOf(page)).toBe(afterQxd5);
    await expect(coachs.locator('.says')).toHaveText('Find White’s move.');
    await play(page, 'd1g4');
    await coachs.getByRole('button', { name: 'Try again' }).click();
    await expect(coachs.locator('.board')).toBeFocused();
    await play(page, 'b1c3');
    await expect(coachs.locator('.says')).toContainText(/^Yes, Nc3 is .* In the game you played 3\. Qg4\.$/);
    await expect(coachs.getByRole('button', { name: 'Try again' })).toHaveCount(0);

    // A question about it knows the board and the move tried.
    app.coach.script({ kind: 'reply', reply: { text: 'It hits the queen.' } });
    await ask('Why is that good?');
    await expect(region.getByText('It hits the queen.')).toBeVisible();
    expect(app.coach.onBoard).toMatch(/Nc3/);

    // An earlier answer comes back, and the board can be put away.
    await region.getByText(/^Earlier/).click();
    await region.getByRole('button', { name: 'Show it on the board' }).first().click();
    await expect(coachs.locator('.says')).toHaveText(/^Step through the 2 moves/);
    await coachs.getByRole('button', { name: 'Close the board' }).click();
    await expect(coachs).toHaveCount(0);
    await expect(region.getByRole('heading', { name: 'How you play' })).toBeFocused();

    // Who gives up is shown the move.
    app.coach.script({ kind: 'reply', show: { ...show, find: true }, reply: { text: 'What would you play here?' } });
    await ask('Again');
    await coachs.getByRole('button', { name: 'Show the move' }).click();
    await expect(coachs.locator('.says')).toContainText('3. Nc3 is the best move.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test(`at ${width}px, one thing is practised on the Player's own games, one position after another`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    const region = section(page);
    const coachs = page.getByRole('region', { name: 'The Coach’s board' });
    const another = coachs.getByRole('button', { name: 'Another one' });

    app.coach.script({ kind: 'reply', show: { day: '11 January 2026', move: '3. Qg4', find: true }, reply: { text: 'What would you play here?' } });
    await askCoach(region, 'Teach me forks from my own games');
    await expect(coachs.locator('.says')).toHaveText('Find White’s move.');
    // What to work on comes in later, and the board stays where it is under the Player's hand.
    const place = () => coachs.evaluate((e) => e.getBoundingClientRect().top);
    const top = await place();
    await expect(page.locator('.work')).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
    expect(Math.abs(await place() - top)).toBeLessThanOrEqual(1);
    // Not while the move is still to be found, nor after one that fails.
    await expect(another).toHaveCount(0);
    await play(page, 'd1g4');
    await expect(coachs.getByRole('button', { name: 'Try again' })).toBeEnabled();
    await expect(another).toHaveCount(0);
    await coachs.getByRole('button', { name: 'Try again' }).click();
    await play(page, 'b1c3');
    await expect(another).toBeInViewport();

    app.coach.script({ kind: 'reply', show: { day: '9 January 2026', move: '3. Qg4', find: true }, reply: { text: 'And here?' } });
    await another.click();
    await expect(coachs.getByRole('heading')).toHaveText('Your game of 9 January');
    await expect(coachs.locator('.says')).toHaveText('Find White’s move.');
    await expect(another).toHaveCount(0);
    expect(app.coach.lastBrief?.question).toBe('Another one');
    // Nor is the keyboard sent to the top of the page.
    await expect(page.locator('main :focus')).toHaveCount(1);
    // What they talked about is the topic, not each press.
    await expect(page.getByText('“Another one”')).toHaveCount(0);

    // Forgotten, it takes its positions along: “Another one” would go on from nothing.
    await page.getByText(/^See or forget/).click();
    await page.getByRole('button', { name: 'Forget “Teach me forks from my own games”' }).click();
    await expect(coachs).toHaveCount(0);
    await expect(region.getByText('And here?')).toHaveCount(0);
    await expect(region.getByText('Another one')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('a move that still wins isn’t taken for the checkmate that was missed', async ({ paired: page, app }) => {
  await playedGames(app);
  const c = await CoachClient.connect(app.url, app.token);
  await c.request('games.importPgns', { names: ['Us'], pgn: '[White "Us"]\n[Black "Them"]\n[Result "1-0"]\n[UTCDate "2026.01.13"]\n[UTCTime "18:00:00"]\n[Site "https://lichess.org/abcdef13"]\n[TimeControl "300+0"]\n[SetUp "1"]\n[FEN "7k/8/6K1/8/8/8/Q7/8 w - - 0 1"]\n\n1. Qa3 Kg8 1-0' });
  await c.close();
  await page.goto(`${app.url}/#/profile`);
  const coachs = page.getByRole('region', { name: 'The Coach’s board' });
  app.coach.script({ kind: 'reply', show: { day: '13 January 2026', move: '1. Qa3', find: true }, reply: { text: 'What would you play here?' } });
  await askCoach(section(page), 'Show me the checkmates I missed');
  await play(page, 'a2a1');
  await expect(coachs.locator('.says')).toHaveText('Qa1+ still wins, but there is a quicker checkmate.');
  await expect(coachs.getByRole('button', { name: 'Another one' })).toHaveCount(0);
  await coachs.getByRole('button', { name: 'Try again' }).click();
  await play(page, 'a2a8');
  await expect(coachs.locator('.says')).toContainText('Yes, Qa8# is the best move.');
  await expect(coachs.getByRole('button', { name: 'Another one' })).toBeVisible();
});

test('a device slow to draw shows the move at the first press', async ({ paired: page, app }) => {
  await playedGames(app);
  await page.addInitScript(() => {
    const draw = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (then) => draw(() => setTimeout(() => then(performance.now()), 150));
  });
  await page.goto(`${app.url}/#/profile`);
  await page.reload();
  const coachs = page.getByRole('region', { name: 'The Coach’s board' });
  app.coach.script({ kind: 'reply', show: { day: '11 January 2026', move: '3. Qg4', find: true }, reply: { text: 'What would you play here?' } });
  await askCoach(section(page), 'Teach me forks from my own games');
  await play(page, 'd1g4');
  await coachs.getByRole('button', { name: 'Try again' }).click();
  await coachs.getByRole('button', { name: 'Show the move' }).click();
  await expect(coachs.getByRole('button', { name: 'Another one' })).toBeVisible();
});

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, what the Coach advises starts with one press`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    const region = section(page);
    await expect(region.getByText('You had this position 6 times and went wrong every time, with 3. Qg4.')).toBeVisible({ timeout: 60_000 });
    const answer = async (start: string, name: string, show?: { opening: string[] } | { day: string; move: string }) => {
      app.coach.script({ kind: 'reply', reply: { text: 'Do this next.', start }, ...(show ? { show } : {}) });
      await region.getByRole('textbox', { name: 'Your question' }).fill('What should I do?');
      await region.getByRole('button', { name: 'Ask the Coach' }).click();
      const button = region.getByRole('log').getByRole('link', { name });
      await expect(button).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await button.click();
    };

    // The position they keep getting wrong opens as a second chance. Back leads to the answer.
    await answer('Again: this position', 'Play this position again', { day: '11 January 2026', move: '3. Qg4' });
    await expect.poll(() => fenOf(page)).toBe('rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3');
    await expect(page.getByLabel('Second chance board').first()).toBeVisible();
    await page.goBack();
    await expect(region.getByText('Do this next.')).toBeVisible();

    await answer('Puzzles: Knight forks', 'Knight forks Puzzles');
    await expect(page.getByRole('heading', { name: 'Knight forks Puzzles' })).toBeVisible();
    await page.goBack();

    // An Engine Game with an opening of their own, or from what the Coach put on the board.
    await answer('Game: Scandinavian Defense as White', 'Play the Scandinavian Defense with White');
    await expect(page.getByRole('combobox', { name: 'Opening' })).toHaveValue('Scandinavian Defense');
    await page.goBack();
    await answer('Game: like somebody they know', 'Play somebody you know');
    await expect(page.getByRole('textbox', { name: 'Their username' })).toBeInViewport();
    await page.goBack();
    await answer('Game: from this position as White', 'Play on from here as White', { opening: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] });
    await expect(page.getByText('The game starts from this position.')).toBeVisible();
    await page.getByRole('button', { name: 'Start the game' }).click();
    await expect.poll(() => fenOf(page)).toContain('/2B1P3/');
  });
}

for (const [width, height] of [[1280, 800], [390, 664]] as const) {
  test(`at ${width}px, whoever asks about somebody they have to play gets to the box for the name`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height });
    await playedGames(app);
    await page.goto(`${app.url}/#/profile`);
    app.coach.script({ kind: 'reply', reply: { text: 'Try a game against an opponent that opens as he does.', start: 'Game: like somebody they know' } });
    await section(page).getByRole('textbox', { name: 'Your question' }).fill('I play Sam on Friday. How do I beat him?');
    await section(page).getByRole('button', { name: 'Ask the Coach' }).click();
    await section(page).getByRole('link', { name: 'Play somebody you know' }).click();
    const name = page.getByRole('textbox', { name: 'Their username' });
    await expect(page.getByRole('combobox', { name: 'Opening' })).toBeVisible();
    // In view with room to type in, and not behind the button at the foot of a phone.
    await expect(name).toBeInViewport({ ratio: 1 });
    expect((await name.boundingBox())!.width).toBeGreaterThan(120);
    expect(await name.evaluate((e) => { const { x, y, width: w, height: h } = e.getBoundingClientRect(); return document.elementFromPoint(x + w / 2, y + h / 2) === e; })).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/somebody-${width}.png` });
  });
}

test.describe('with a Coach that takes a moment', () => {
  test.use({ appOptions: { chunkDelayMs: 700 } });
  for (const width of [1280, 390]) {
    test(`at ${width}px, the board is there before the Coach’s words, and nothing the Player does on it is undone by them`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
      await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
      await playedGames(app);
      await page.goto(`${app.url}/#/profile`);
      const region = section(page);
      const coachs = page.getByRole('region', { name: 'The Coach’s board' });
      await expect(region.getByText('You had this position 6 times and went wrong every time, with 3. Qg4.')).toBeVisible({ timeout: 60_000 });
      const show = { day: '11 January 2026', move: '3. Qg4' };
      const reply = { text: 'Your queen could be taken there. The bishop on c8 sees it all the way. Look along the lines first.', line: ['Qg4', 'Bxg4'] };
      const answering = region.getByText('Answering…');
      const place = () => coachs.evaluate((e) => Math.round(e.getBoundingClientRect().top));

      // The words come in under a board that stays where it is, a sentence at a time, and then its line.
      app.coach.script({ kind: 'reply', show, reply });
      await askCoach(region, 'Show me where I lose my queen');
      await expect(coachs.locator('.says')).toHaveText('You can try moves here.');
      await expect(region.getByText('Your queen')).toHaveCount(0);
      const top = await place();
      await expect(region.locator('.entry.from-coach').last()).toHaveText('Your queen could be taken there.');
      await expect(answering).toBeVisible();
      await expect(coachs.locator('.says')).toHaveText(/^Step through the 2 moves/);
      expect(await place()).toBe(top);
      await expect(region.getByText(reply.text)).toBeVisible();

      // A move tried while it writes stays, and the answer's line is a press away.
      app.coach.script({ kind: 'reply', show, reply });
      await askCoach(region, 'And again?');
      await expect(coachs.locator('.says')).toHaveText('You can try moves here.');
      await play(page, 'b1c3');
      const tried = await fenOf(page);
      await expect(answering).toBeVisible();
      await expect(answering).toHaveCount(0);
      expect(await fenOf(page)).toBe(tried);
      await region.getByRole('button', { name: 'Show it on the board' }).last().click();
      await expect(coachs.locator('.says')).toHaveText(/^Step through the 2 moves/);

      // Closed while it writes, it stays closed.
      app.coach.script({ kind: 'reply', show, reply });
      await askCoach(region, 'Once more');
      await expect(coachs.locator('.says')).toHaveText('You can try moves here.');
      await coachs.getByRole('button', { name: 'Close the board' }).click();
      await expect(answering).toBeVisible();
      await expect(answering).toHaveCount(0);
      await expect(coachs).toHaveCount(0);
    });
  }
});

for (const width of [1280, 390]) {
  test(`at ${width}px, a Player sees the best move they played, opens it, and the Coach knows it`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    app.app.db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
    // Verify mode has no Maia-3: here, it expects hardly anybody to play 10. Nxe4 and everybody the other moves of the game.
    const c = await CoachClient.connect(app.url, app.token);
    await c.request('games.importPgns', { names: ['Us'], pgn: '[White "Us"]\n[Black "Them"]\n[Result "1-0"]\n[UTCDate "2026.01.12"]\n[UTCTime "18:00:00"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5 6. Bb5+ Bd7 7. Bxd7+ Qxd7 8. Nf5 Nxe4 9. Nxg7+ Bxg7 10. Nxe4 d5 11. O-O 1-0' });
    const { games } = await c.request('games.list', {});
    const { id } = games.find((g) => g.opponent === 'Them')!;
    const { moves: game } = await c.request('games.get', { gameId: id });
    await c.close();
    const { temptingMoves } = app.app.context;
    temptingMoves.status = () => ({ source: 'maia', model: 'ready', detail: '' });
    temptingMoves.suggestMaia = async ({ moves }) => ({ moves: [], probabilities: new Map(game[moves.length] ? [[game[moves.length]!, moves.length === 18 ? 0.1 : 0.9]] : []) });

    await page.goto(`${app.url}/#/profile`);
    const region = section(page);
    await expect(region.getByRole('heading', { name: 'Your best moves' })).toBeVisible({ timeout: 60_000 });
    await expect(region.getByText('Each was clearly the best move, and few players at your level find it:')).toBeVisible();
    await expect(region.getByRole('link', { name: '12 Jan, 10. Nxe4', exact: true })).toBeVisible();
    expect(await app.rows('coach_calls')).toEqual([]);
    await region.getByRole('textbox', { name: 'Your question' }).fill('What is the best move I ever played?');
    await region.getByRole('button', { name: 'Ask the Coach' }).click();
    await expect(region.getByText(/Counted in your games/)).toBeVisible();
    expect(app.coach.briefs.at(-1)!.player!.join('\n')).toContain('10. Nxe4 on 12 January 2026.');
    await region.getByRole('link', { name: '10. Nxe4' }).first().click();
    await expect(page).toHaveURL(new RegExp(`#/review/${id}\\?`));
    // As every Review, on the position before the move.
    await expect.poll(() => fenOf(page)).toBe('rn2k2r/pp1q1pbp/3p4/4p3/4n3/2N5/PPP2PPP/R1BQK2R w KQkq - 0 10');
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, a screenshot given to the Coach is read on the Board, and the question typed with it is asked there`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    const pieces = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R';
    await playedGames(app);
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(`${app.url}/#/board`);
    await page.getByRole('button', { name: 'Set up a position' }).click();
    await page.getByRole('textbox', { name: /^Paste a screenshot/ }).fill(`${pieces} w KQkq - 4 4`);
    await page.getByRole('button', { name: 'Set up', exact: true }).click();
    await expect.poll(() => fenOf(page, 'Chess board')).toContain(pieces);
    await page.waitForTimeout(400);
    const picture = { name: 'IMG_0001.PNG', mimeType: 'image/png', buffer: await page.screenshot() };

    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    await page.goto(`${app.url}/#/profile`);
    await page.getByRole('textbox', { name: 'Your question' }).fill('What is White’s plan here?');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Ask about a picture of a board' }).click();
    await (await chooser).setFiles(picture);
    const form = page.getByRole('form', { name: 'Set up a position' });
    await expect(form.getByRole('status')).toHaveText(/^Does the board match your picture\?/);
    await form.getByRole('radio', { name: 'Black' }).first().check();
    await page.getByRole('button', { name: 'Ask the Coach why' }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole('log').getByText('What is White’s plan here?')).toBeVisible();
    await expect.poll(() => app.coach.briefs.at(-1)).toMatchObject({ question: 'What is White’s plan here?', fen: `${pieces} b KQkq - 0 1` });
    // Coming back doesn't read it again.
    await page.goBack();
    await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveValue('');
    await page.goForward();
    await expect(page.getByRole('log').getByText('What is White’s plan here?')).toBeVisible();
    await expect(form).toHaveCount(0);
  });
}
