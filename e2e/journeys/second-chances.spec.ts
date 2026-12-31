// Feature map: Second chances, the Player's own mistakes again on later days.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Page } from '@playwright/test';
import { EnginePool } from '../../packages/backend/src/engine/pool.ts';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { getGame, importPgn } from '../../packages/backend/src/games.ts';
import { nextChance } from '../../packages/backend/src/second-chances.ts';
import { startVerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { copyGame } from '../../packages/backend/src/verify/seed.ts';
import type { KnownMistake } from '../../packages/shared/src/chance-answer.ts';
import { CHANCE_RULES, losesSomething, practiceDay } from '../../packages/shared/src/second-chance.ts';
import { goWrongElsewhere } from '../../packages/shared/src/how-common.ts';
import type { KeptChances } from '../../packages/shared/src/protocol.ts';
import { INITIAL_FEN, isLegalUci, legalMoves, moveNumberOf, playLine, playUci, positionKey } from '../../packages/shared/src/chess.ts';
import { board, coachIdle, coachPanel, connection, expect, fenOf, openQuestion, play, resign, setUp, settled, storedOnDevice, test, type AppFixture } from '../fixtures/app.ts';
import { NewPositions, type NewPosition } from '../../packages/backend/src/new-positions.ts';
import { leftBehind } from '../../packages/backend/src/turns.ts';
import { gotAway } from '../fixtures/played-games.ts';
import { answerTo, tryMove, twoToTry, type ChanceRow } from '../fixtures/second-chances.ts';
import type { GradedMove } from '../../packages/shared/src/analysis.ts';
import { toYou } from '../../packages/web/src/lib/to-you.ts';
import { markedForNothing, whyNothingGoes } from '../../packages/web/src/lib/wrong-try.ts';

const DAY = 86_400_000;

/** Gives up: the answer is there only after a move of the Player's own. */
async function giveUp(page: Page, app: AppFixture, uci?: string) {
  await expect(page.getByRole('button', { name: 'Show me' })).toHaveCount(0);
  await tryMove(page, uci ?? (await answerTo(app, await fenOf(page))).uci);
  await page.getByRole('button', { name: 'Show me' }).click();
}

/** The first position of the seeded game, as on any later day: after every move the Player is asked for the opponent's answer. */
async function openLater(page: Page, app: AppFixture): Promise<void> {
  await page.goto(`${app.url}/#/second-chances?game=1`);
  const position = (await fenOf(page)).split(' ').slice(0, 4).join(' ');
  await page.goto(`${app.url}/#/second-chances?position=${encodeURIComponent(position)}`);
  await expect(page.getByText(/^(What would you play for|Find a better move for) White/)).toBeVisible();
  await expect.poll(() => fenOf(page)).toContain(position);
}

test('while an answer takes a moment, the page says whether a move is checked or the answer is on its way', async ({ paired: page, app }) => {
  // The desktop hears of a try when it is let through.
  const held: (() => void)[] = [];
  const letThrough = async () => {
    await expect.poll(() => held.length).toBe(1);
    held.shift()!();
  };
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    ws.onMessage((message) => {
      if (String(message).includes('chances.answer')) held.push(() => desktop.send(message));
      else desktop.send(message);
    });
  });
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  await page.goto(`${app.url}/#/second-chances`);
  await page.reload();
  await tryMove(page, (await answerTo(app, await fenOf(page))).uci);
  await expect(page.getByText('Checking your move…')).toBeVisible();
  await letThrough();
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByText('Getting the answer…')).toBeVisible();
  await expect(page.getByText('Checking your move…')).toHaveCount(0);
  await letThrough();
  await expect(page.getByText('Getting the answer…')).toHaveCount(0);
});

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the main menu offers a position from the Player's own game, and it comes back until it is found`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 844 : 568 });
    // The first visit starts the desktop on the Player's games; a position is there once it has one.
    await twoToTry(app);
    await page.goto(`${app.url}/#/settings`);
    await page.goto(`${app.url}/#/`);
    const shown = (await page.getByRole('link', { name: 'Choose your move' }).getAttribute('href'))!;
    await page.getByRole('link', { name: 'Choose your move' }).click();
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const start = await fenOf(page);
    // The position the menu showed, not another the desktop has found since.
    expect(start.startsWith(decodeURIComponent(shown.split('position=')[1]!))).toBe(true);
    const mistake = await answerTo(app, start);

    // Nothing gives the answer, or the game's move, away.
    await expect(page.getByText(mistake.san, { exact: false })).toHaveCount(0);
    await expect(coachPanel(page)).toHaveCount(0);

    await tryMove(page, mistake.uci);
    await expect(page.getByText('You played this in the game too.')).toBeInViewport();
    await expect(page.getByText(mistake.candidates[0]!.san)).toHaveCount(0);
    await expect(page.getByText(/You (went from|are still|were) /)).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 });
    // What the reply leads to is there to step through, and naming it doesn't name a better move.
    const next = page.getByRole('group', { name: 'What happens next' });
    const failed = await fenOf(page);
    await next.getByRole('button').nth(1).click();
    await expect.poll(() => fenOf(page)).not.toBe(failed);
    await next.getByRole('button').first().click();
    await expect.poll(() => fenOf(page)).toBe(failed);
    await next.getByRole('button').nth(1).click();
    await page.getByRole('button', { name: 'Try again' }).click();
    expect(await fenOf(page)).toBe(start);
    // Leaving after a wrong move doesn't lose the position.
    await page.reload();
    await expect.poll(() => fenOf(page)).toBe(start);
    // Opened twice, counted once.
    const opened = await app.rows<{ position: string }>('chance_opens');
    expect(opened.map((r) => start.startsWith(r.position))).toEqual([true]);

    await tryMove(page, mistake.candidates[0]!.uci);
    await expect(page.getByText(`${mistake.candidates[0]!.san} works.`)).toBeInViewport();
    // The reason is read without scrolling, on the smallest phone too.
    await expect(page.locator('.words p').nth(1)).toBeInViewport({ ratio: 1 });
    // No day is named: with many waiting, what is due tomorrow is asked weeks later.
    await expect(page.getByText('This one will be back another day, to see if you still find it.')).toBeVisible();
    expect(await app.rows('chance_tries')).toMatchObject([{ first: 1, repeated: 1 }, { first: 0, repeated: 0, uci: mistake.candidates[0]!.uci }]);

    // Black is still better there, so there is no win to play on for.
    await expect(page.getByRole('link', { name: 'Play on from here' })).toHaveCount(0);

    // The line goes on from the move that solved it, one step at a time.
    const solved = await fenOf(page);
    await page.getByRole('button', { name: 'Next move' }).click();
    await expect.poll(() => fenOf(page)).not.toBe(solved);
    await page.getByRole('button', { name: 'Previous move' }).click();
    await expect.poll(() => fenOf(page)).toBe(solved);

    // The board is free now, and the Coach answers for the move on it.
    if (width < 820) await openQuestion(page);
    const could = mistake.candidates[1]!.uci;
    await app.script({ kind: 'reply', reply: { text: 'Look at the king.', arrows: [{ uci: could, brush: 'red' }], highlights: [] } });
    await page.getByRole('button', { name: 'Ask the Coach why' }).click();
    await coachIdle(page);
    const drawn = page.getByRole('img', { name: new RegExp(`^Arrow ${could.slice(0, 2)} to ${could.slice(2, 4)}`) });
    await expect(drawn).toBeVisible();
    expect((await app.rows<{ job: string }>('coach_calls')).filter((c) => c.job === 'why')).toHaveLength(1);
    // Its arrows go with it.
    if (width < 820) {
      await page.getByRole('button', { name: 'Close question' }).click();
      await expect(drawn).toHaveCount(0);
    }

    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await expect.poll(() => fenOf(page)).not.toBe(start);
    // The menu's position is behind the Player, in the address too.
    await expect(page).toHaveURL(/#\/second-chances$/);
    const asked = await answerTo(app, await fenOf(page));
    await giveUp(page, app);
    await expect(page.getByText(/was the move\./)).toBeVisible();
    // The better move is on the board, so its reason stands right under its name, and the game's move after it.
    const reasons = await page.locator('.words p').allTextContents();
    const about = (san: string) => reasons.findIndex((words) => words.trim().startsWith(`${san} `) && !words.includes('was the move.'));
    expect(about(asked.candidates[0]!.san)).toBe(1);
    expect(about(asked.san)).toBeGreaterThan(1);
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await expect(page.getByText('You tried 2 positions today. Nothing left for today. The next one comes back tomorrow.')).toBeVisible();

    app.clock.advance(DAY);
    await page.reload();
    await expect(board(page)).toBeVisible();
    const back = await answerTo(app, await fenOf(page));
    await expect(page.getByText('You have tried this one before.')).toBeVisible();
    await tryMove(page, back.candidates[0]!.uci);
    // What ties the two evenings together is in view, in place of when it comes back.
    await expect(page.getByText(/^(Yesterday you didn’t find this one\. Now you did|You found this one yesterday too)\.$/)).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/^This one will be back/)).toHaveCount(0);
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, a move that works gets its verdict at once, and one that fails asks for the opponent’s answer first`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
    await twoToTry(app);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const start = await fenOf(page);
    const mistake = await answerTo(app, start);
    const best = mistake.candidates[0]!;
    await play(page, mistake.uci);
    await expect(page.getByText('Black has a good answer to that. Play it.')).toBeInViewport({ ratio: 1 });
    // They know by now that it fails, so it can't be taken back unseen.
    await expect(page.getByRole('button', { name: /Take it back|Try again/ })).toHaveCount(0);
    const { replies } = JSON.parse((await app.rows<ChanceRow>('second_chances')).find((r) => start.startsWith(r.position))!.data) as KnownMistake;
    await play(page, replies[0]!);
    await expect(page.getByText('You found Black’s best answer.')).toBeInViewport();
    // The Player's move is on the board again, with the answer drawn.
    await expect.poll(() => fenOf(page)).toBe(mistake.fenAfter);
    await expect(page.getByLabel(/^Arrow .* \(reply\)$/)).toHaveCount(1);
    await page.getByRole('button', { name: 'Try again' }).click();
    await play(page, best.uci);
    await expect(page.getByText(`${best.san} works.`)).toBeInViewport();

    // Or the answer is shown.
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await expect.poll(() => fenOf(page)).not.toBe(start);
    const second = await answerTo(app, await fenOf(page));
    await play(page, second.uci);
    await page.getByRole('button', { name: /^Show (White|Black)’s move$/ }).click();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    expect(await app.rows('chance_tries')).toMatchObject([
      { uci: mistake.uci, first: 1, reply: replies[0], reply_good: 1, rules: CHANCE_RULES },
      { uci: best.uci, first: 0, reply: null },
      { uci: second.uci, first: 1, reply: null },
    ]);
    expect((await app.rows<{ job: string }>('coach_calls')).filter((c) => c.job !== 'try')).toEqual([]);
  });
}

test('a move is never called bad before it is checked, and nobody looks for an answer where any will do', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/second-chances?game=1`);
  await expect(board(page)).toHaveAccessibleName('Second chance board');
  const mistake = await answerTo(app, await fenOf(page));
  const best = mistake.candidates[0]!;
  const { desktopEngine } = app.app.context;
  const grade = desktopEngine.grade.bind(desktopEngine);
  const asked = page.getByText(/has a good answer to that/);
  const seen: string[] = [];
  await page.exposeFunction('sawQuestion', () => seen.push('asked'));
  await page.evaluate(() => new MutationObserver(() => {
    if (document.body.innerText.includes('has a good answer to that')) void (window as unknown as { sawQuestion: () => void }).sawQuestion();
  }).observe(document.body, { subtree: true, childList: true, characterData: true }));

  // It only missed something: every answer is as good as the next.
  desktopEngine.grade = async (...args) => {
    const got = await grade(...args);
    return { ...got, replies: got.replies.map((r) => ({ ...r, score: got.replies[0]!.score })) };
  };
  await play(page, mistake.uci);
  await page.getByRole('button', { name: 'Try again' }).click();

  // The connection drops while the move is on its way.
  desktopEngine.grade = async (fen, uci, ply, ...rest) => {
    if (ply === 1 || ply === undefined) throw new Error('gone');
    return grade(fen, uci, ply, ...rest);
  };
  await play(page, best.uci);
  await expect(page.getByText(`${best.san} works.`)).toBeVisible();
  await expect(asked).toHaveCount(0);
  expect(seen).toEqual([]);
});

test.describe('why the Player’s own move works or fails', () => {
  async function openFirst(page: Page, app: AppFixture) {
    await openLater(page, app);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const mistake = await answerTo(app, await fenOf(page));
    return { mistake, best: mistake.candidates[0]!, words: page.getByRole('region', { name: 'Second chance' }).locator('.words') };
  }
  const jobs = async (app: AppFixture) => (await app.rows<{ job: string }>('coach_calls')).map((c) => c.job);

  test('the Coach says it in place of the app, after a wrong try and after a right one', async ({ paired: page, app }) => {
    const { mistake, best, words } = await openFirst(page, app);
    const FAILS = 'Your pieces stay asleep while theirs wake up.';
    const WORKS = 'Your pieces wake up at last.';
    await app.script({ kind: 'reply', reply: { text: FAILS } });
    await tryMove(page, mistake.uci);
    await expect(words).toContainText(FAILS);
    await expect(words).not.toContainText(/went from|(is|are) still|threatening/);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(words).not.toContainText(FAILS);
    await app.script({ kind: 'reply', reply: { text: WORKS } });
    await tryMove(page, best.uci);
    await expect(words).toContainText(`${best.san} works.`);
    await expect(words).toContainText(WORKS);
    // The game's move is still explained.
    await expect(words).toContainText(`${mistake.san}`);
    expect(await jobs(app)).toEqual(['try', 'try']);
    // "I don't get the last part" is about that sentence, so the Coach has to know it.
    const question = page.getByRole('textbox', { name: 'Your Why Question' });
    await question.fill('I don’t get the last part.');
    await question.press('Enter');
    await expect.poll(() => app.coach.lastBrief).toMatchObject({ job: 'why', shown: WORKS });
    await coachIdle(page);
    // It is about that move only.
    await page.getByRole('button', { name: 'Previous move' }).first().click();
    await question.fill('And here?');
    await question.press('Enter');
    await expect.poll(() => app.coach.lastBrief?.question).toBe('And here?');
    expect(app.coach.lastBrief).not.toHaveProperty('shown');
  });

  test.describe('on a desktop with more than one Engine, as they all are', () => {
    test.use({ appOptions: { engineStarter: () => EnginePool.start(2) } });
    test('the Coach writes while the Player thinks, so its words are there with the verdict', async ({ paired: page, app }) => {
      app.coach.ask = async ({ brief }) => ({ text: brief.move!.grade === 'Best' ? 'Your pieces wake up at last.' : 'Your pieces stay asleep.', arrows: [], highlights: [] });
      const { mistake, best, words } = await openFirst(page, app);
      const written = async () => (await app.rows<{ brief: string }>('coach_calls')).map((c) => (JSON.parse(c.brief) as { move: { uci: string } }).move.uci);
      const both = [best.uci, mistake.uci].sort();
      await expect.poll(async () => (await written()).sort()).toEqual(both);
      // Nothing of it is on the screen before the Player has moved.
      await expect(words).not.toContainText('Your pieces');
      await play(page, mistake.uci);
      await expect(page.getByText(/has a good answer to that/)).toBeVisible();
      await expect(page.getByRole('main')).not.toContainText('Your pieces');
      await page.evaluate(() => {
        const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
        new MutationObserver(() => seen.push(document.querySelector('.words')?.textContent ?? '')).observe(document.body, { subtree: true, childList: true, characterData: true });
      });
      await play(page, legalMoves(await fenOf(page))[0]!);
      await expect(words).toContainText('Your pieces stay asleep.');
      await page.getByRole('button', { name: 'Show me' }).click();
      await expect(words).toContainText(`${best.san} was the move.`);
      await expect(words).toContainText(`After ${best.san}, your pieces wake up at last.`);
      expect((await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).filter((text) => text.includes('Looking at why'))).toEqual([]);
      // The game's own move has its reason from the Coach too, and none of the app's beside it.
      await expect(words.locator('.point + p')).toHaveText('Your pieces stay asleep.');
      expect((await written()).sort()).toEqual(both);
    });
  });

  test('a sentence that gives the better move away is never shown: the app says its own', async ({ paired: page, app }) => {
    const { mistake, best, words } = await openFirst(page, app);
    await app.script({ kind: 'reply', reply: { text: `Playing ${best.san} was better.` } });
    await tryMove(page, mistake.uci);
    await expect(words).toContainText(/went from|(is|are) still/);
    // And it isn't asked once more for what was held back.
    expect(await jobs(app)).toEqual(['try']);
    await expect(words).not.toContainText(best.san);
  });

  test('a Coach that takes long: the grade is there at once, the app speaks after six seconds and is not replaced', async ({ paired: page, app }) => {
    const { mistake, words } = await openFirst(page, app);
    let writing = 0;
    app.coach.ask = (call) => new Promise((_done, fail) => {
      writing++;
      call.signal!.addEventListener('abort', () => {
        writing--;
        fail(new Error('stopped'));
      });
    });
    await tryMove(page, mistake.uci);
    await expect(words).toContainText(`${mistake.san}`);
    await expect(words).toContainText('Looking at why…');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
    await expect(words).toContainText(/went from|(is|are) still/, { timeout: 20_000 });
    // Nobody reads it any more, so it doesn't go on writing.
    await expect.poll(() => writing).toBe(0);
    // A try before the sentence for the last one is there: only the new one is written about.
    await page.getByRole('button', { name: 'Try again' }).click();
    await tryMove(page, mistake.uci);
    await expect.poll(() => writing).toBe(1);
    await page.getByRole('button', { name: 'Try again' }).click();
    await tryMove(page, mistake.uci);
    await expect(words).toContainText('Looking at why…');
    await expect.poll(() => writing).toBe(1);
  });

  for (const { name, position, uci, coachs } of [
    // The app says it before the threat that comes after it.
    { name: 'says itself that a mate was let go', position: '4Qrk1/p1N2ppp/1p6/5b2/2P5/P7/1q3rPP/R3R1K1 w - - 0 20', uci: 'e8c6', coachs: false },
    // The app's words are about a threat further on.
    { name: 'leaves it to the Coach where its own words don’t name the rook that is taken', position: '5rk1/p1N2ppp/1p6/5b2/2P5/P7/1q1rQPPP/R3R1K1 w - - 3 19', uci: 'e2e8', coachs: true },
  ]) test(`the app ${name}`, async ({ paired: page, app }) => {
    const client = await CoachClient.connect(app.url, app.token);
    const pgn = '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qd8 4. d4 Nf6 5. Nf3 Nc6 6. Bf4 Bf5 7. Bc4 e6 8. O-O Bd6 9. Bxd6 Qxd6 10. d5 exd5 11. Bxd5 Nxd5 12. Nxd5 O-O 13. c4 b6 14. a3 Ne5 15. Nxe5 Qxe5 16. Re1 Qxb2 17. Nxc7 Rad8 18. Qe2 Rd2 19. Qe8 Rxf2 20. Qc6 h6 0-1';
    const { game } = await client.request('games.importPgn', { pgn, playerSide: 'white' });
    client.close();
    await page.goto(`${app.url}/#/second-chances?game=${game.id}`);
    await expect.poll(async () => (await app.rows<ChanceRow>('second_chances')).some((r) => position.startsWith(r.position)), { timeout: 60_000 }).toBe(true);
    await page.goto('about:blank');
    await page.goto(`${app.url}/#/second-chances?position=${encodeURIComponent(position.split(' ').slice(0, 4).join(' '))}`);
    await expect.poll(() => fenOf(page)).toBe(position);
    const words = page.getByRole('region', { name: 'Second chance' }).locator('.words');
    await app.script({ kind: 'reply', reply: { text: 'Your rook is gone.' } });
    await tryMove(page, uci);
    await expect(words).toContainText(coachs ? 'Your rook is gone.' : 'Qc6 misses a forced mate.');
    expect(await jobs(app)).toEqual(coachs ? ['try'] : []);
  });

  for (const works of [true, false]) test(`what stands below stays where it is when the Coach’s words about a move that ${works ? 'works' : 'fails'} arrive`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { mistake, best, words } = await openFirst(page, app);
    let answer: () => void = () => undefined;
    app.coach.ask = () => new Promise((done) => {
      answer = () => done({ text: 'Your bishop now looks straight at the king, and your rook can join it on the next move, so Black has to give something up.', arrows: [], highlights: [] });
    });
    await tryMove(page, works ? best.uci : mistake.uci);
    await expect(words).toContainText('Looking at why…');
    // On a phone the moves stand under the words.
    const below = works ? words.locator('.point') : page.locator('.words + .rows');
    const top = async () => Math.round((await below.boundingBox())!.y);
    const before = await top();
    answer();
    await expect(words).toContainText('Your bishop now looks');
    expect(await top()).toBe(before);
  });

  test('without a Coach the app says it, and nothing seems to be missing', async ({ paired: page, app }) => {
    await page.request.post(`${app.url}/__verify/coach/status`, { headers: { authorization: `Bearer ${app.token}` }, data: { unavailable: 'The Coach is off for this test.' } });
    await page.reload();
    const { mistake, words } = await openFirst(page, app);
    await tryMove(page, mistake.uci);
    await expect(words).toContainText(/went from|(is|are) still/);
    await expect(page.getByRole('main')).not.toContainText(/Looking at why|The Coach is off/);
    expect(await jobs(app)).toEqual([]);
  });

  test('the Coach knows the app’s own words too, when the Player asks about them', async ({ paired: page, app }) => {
    const { mistake, best, words } = await openFirst(page, app);
    // Found after a wrong try, so the question is about the move that works.
    await tryMove(page, mistake.uci);
    await page.getByRole('button', { name: 'Try again' }).click();
    await app.script({ kind: 'reply', reply: { text: '' } });
    await tryMove(page, best.uci);
    await expect(words).toContainText(`${best.san} works.`);
    await expect(words).not.toContainText('Looking at why…');
    const question = page.getByRole('textbox', { name: 'Your Why Question' });
    await question.fill('I don’t get the last part.');
    await question.press('Enter');
    await expect.poll(() => app.coach.lastBrief?.job).toBe('why');
    const { shown } = app.coach.lastBrief!;
    expect(shown).toBeTruthy();
    await expect(words).toContainText(shown!);
  });
});

test('the line after a wrong try stops before it plays the answer, until the position is over', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/second-chances?game=1`);
  const start = await fenOf(page);
  const mistake = await answerTo(app, start);
  const best = mistake.candidates[0]!;
  // The desktop saves the game's positions once more when it has looked through all of it.
  await expect.poll(async () => (await app.rows('game_scans')).length).toBeGreaterThan(0);
  // Often the opponent lets the chance stand for a move, and the Engine's line then takes it.
  const reply = legalMoves(mistake.fenAfter).find((uci) => legalMoves(playUci(mistake.fenAfter, uci)!.fenAfter).includes(best.uci))!;
  const [there, taken] = playLine(mistake.fenAfter, [reply, best.uci]).map((m) => m.san);
  const row = (await app.rows<ChanceRow>('second_chances')).find((r) => start.startsWith(r.position))!;
  app.app.db.prepare('UPDATE second_chances SET data = ? WHERE position = ?').run(JSON.stringify({ ...JSON.parse(row.data), replies: [reply, best.uci] }), row.position);

  await tryMove(page, mistake.uci, reply);
  const next = page.getByRole('group', { name: 'What happens next' });
  await expect(next.getByRole('button')).toHaveText([mistake.san, there!].map((san) => new RegExp(san.replace(/\W/g, '\\$&'))));
  await expect(page.getByText(taken!, { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByText(`${best.san} was the move.`)).toBeVisible();
});

// Two games of the public Lichess database. In the first the cost names its line, in the second a threat comes late in it.
for (const [white, position, uci, reply, says, best] of [
  ['metrolog', '1r3rk1/p1p3pp/2p5/2Pp4/1P1Pq3/P3p1bP/2BKQ1P1/R1B4R w - -', 'e2e3', 'e4g2', 'You lose a rook for a pawn', 'Kc3'],
  ['bijean', 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - -', 'c1e3', 'e4f3', 'The knight on f3 was already under attack', 'axb4'],
] as const) {
  test(`after a wrong try in the game of ${white}, the words don’t name ${best}, which works`, async ({ paired: page, app }) => {
    const games = readFileSync('packages/shared/test/fixtures/lichess-games.pgn', 'utf8').split(/\n+(?=\[Event )/);
    const desktop = await CoachClient.connect(app.url, app.token);
    await desktop.request('games.importPgns', { pgn: games.find((game) => game.includes(`[White "${white}"]`))!, names: [white] });
    await expect.poll(async () => (await app.rows<ChanceRow>('second_chances')).some((row) => row.position === position)).toBe(true);
    await desktop.close();
    await page.goto(`${app.url}/#/second-chances?position=${encodeURIComponent(position)}`);
    await expect.poll(async () => (await fenOf(page)).startsWith(position)).toBe(true);
    await tryMove(page, uci, reply);
    const words = page.getByRole('region', { name: 'Second chance' });
    await expect(words).toContainText(says);
    await expect(words).not.toContainText(best);
    await page.getByRole('button', { name: 'Show me' }).click();
    await expect(words).toContainText(`${best} was the move.`);
  });
}

test('a Player who nearly always finds the answer is asked only now and then', async ({ paired: page, app }) => {
  const add = app.app.db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, reply, reply_good) VALUES (?, '2025-12-01T10:00:00.000Z', 'e2e4', 'Best', 1, 0, 'e7e5', 1)");
  for (let i = 0; i < 21; i++) add.run(`made up ${i}`);
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toHaveAccessibleName('Second chance board');
  await play(page, (await answerTo(app, await fenOf(page))).uci);
  await expect(page.getByText('You played this in the game too.')).toBeVisible();
});

test.describe('with a mate missed', () => {
  test.use({ seed: 'empty' });
  test('nothing is asked where the opponent has one legal answer, or none', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/games`);
    await page.getByLabel('PGN', { exact: true }).fill('[White "Alex"]\n[Black "Sam"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. d3 Nxh5 0-1');
    await page.getByRole('button', { name: 'Import PGN' }).click();
    await page.getByRole('radio', { name: 'White' }).check();
    await page.getByRole('button', { name: 'Import PGN' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible();
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    // Only 4... Ke7 is legal after this check.
    await play(page, 'c4f7');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await play(page, 'h5f7');
    await expect(page.getByText('Qxf7# works.')).toBeVisible();
    expect(await app.rows('chance_tries')).toMatchObject([{ uci: 'c4f7', reply: null }, { uci: 'h5f7', reply: null }]);
  });
});

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the Player looks for better moves before the Review tells them`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 844 : 568 });
    await page.goto(`${app.url}/#/review/1?view=score`);
    // Two mistakes with one answer: only the one that will be asked is promised.
    await expect(page.getByText('One of your moves is worth another try.')).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Start the Review' })).toBeInViewport({ ratio: 0.99 });
    // How many are left to try is said only once the desktop has looked at the whole game.
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await page.getByRole('link', { name: 'Try it first' }).click();

    // The costliest first, with nothing given away and no way to the Review that would.
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const first = await answerTo(app, await fenOf(page));
    expect(first.ply).toBe(23);
    await expect(page.getByText(first.san, { exact: false })).toHaveCount(0);
    // It works, so there is no answer to look for.
    await play(page, first.candidates[0]!.uci);
    await expect(page.getByText('This one will be back another day, to see if you still find it.')).toBeVisible();
    // The one before it has the same answer, so it is no question any more: nothing but the story of the game is left.
    await expect(page.getByRole('button', { name: /of this game first/ })).toHaveCount(0);

    // The Review was made while the Player was trying, with all the Coach has to say about it.
    await expect.poll(async () => (await app.rows<{ job: string }>('coach_calls')).filter((c) => c.job.startsWith('review-')).length).toBe(3);
    await page.getByRole('link', { name: /^The (whole )?game$/ }).click();
    await expect(page.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);
    // With their mistakes tried, the Player reads the story of the game first, and goes on through its moments in order.
    await expect(page.getByRole('heading', { name: 'Game summary' })).toBeInViewport();
    await expect(page.getByRole('region', { name: 'Game summary' })).toContainText('The game turned on two choices');
    // The move they have just tried is told already, so the way on is the other one.
    await page.getByRole('button', { name: width === 1280 ? 'Next moment' : 'Next key moment', exact: true }).click();
    await expect.poll(() => fenOf(page)).toMatch(/ w .* 11$/);
    await expect(page.getByText('worth another try')).toHaveCount(0);
    await expect.poll(async () => (await app.rows('reviews')).length).toBe(1);
  });
}

/** The first of a game's two mistakes on the board, the other with an answer of its own: in the seeded game both have the same one. */
async function openFirstOfTwo(page: Page, app: AppFixture): Promise<GradedMove> {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app.url}/#/second-chances?game=1`);
  await expect(board(page)).toHaveAccessibleName('Second chance board');
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  const first = await answerTo(app, await fenOf(page));
  for (const row of (await app.rows<ChanceRow>('second_chances')).filter((r) => r.ply !== first.ply)) {
    const mistake = JSON.parse(row.data) as GradedMove;
    const h3 = { ...mistake.candidates[0]!, uci: 'h2h3', san: 'h3', pv: ['h2h3'] };
    app.app.db.prepare('UPDATE second_chances SET data = ? WHERE position = ?').run(JSON.stringify({ ...mistake, candidates: [h3] }), row.position);
  }
  await page.reload();
  return first;
}

test('back at a game after one try, the Player reads that there is one more', async ({ paired: page, app }) => {
  const first = await openFirstOfTwo(page, app);
  await play(page, first.candidates[0]!.uci);
  await expect(page.getByText(/^This one will be back/)).toBeVisible();
  await page.goto(`${app.url}/#/review/1?view=score`);
  await expect(page.getByText('One more of your moves is worth another try.')).toBeVisible();
});

test('another move of the game can be tried before its story, and after the last one the story opens by itself', async ({ paired: page, app }) => {
  const first = await openFirstOfTwo(page, app);
  await play(page, first.candidates[0]!.uci);
  await page.getByRole('button', { name: 'Try another move of this game first' }).click();
  await expect(page.getByText(/· move 11$/)).toBeVisible();
  await giveUp(page, app);
  await expect(page.getByRole('link', { name: /^The (whole )?game$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /of this game first/ })).toHaveCount(0);
  // Nothing left to try: no page in between that only says so.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Game summary' })).toBeVisible();
});

for (const [width, height] of [[1280, 800], [390, 844], [320, 568]] as const) {
  test.describe(`at ${width}px, with a game where the Player was winning`, () => {
    test.use({ seed: 'empty' });
    test('a position solved while winning can be played on from, against an opponent of the Player’s level', { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
      const asked: { startFen: string; moves: readonly string[]; rating?: number }[] = [];
      const service = app.app.context.temptingMoves;
      const status = service.status.bind(service);
      // Stands in for Maia-3, which verify mode never loads.
      service.status = () => ({ ...status(), source: 'maia' });
      service.suggestMaia = async (req) => {
        // Second chances ask it about the Player's own moves too.
        if (req.moves.length !== 5) return undefined;
        asked.push({ startFen: req.startFen, moves: req.moves, rating: req.rating });
        return { moves: ['b8a6'], probabilities: new Map([['b8a6', 1]]) };
      };
      // None of it needs a Coach.
      if (width === 320) {
        await page.goto(`${app.url}/#/settings`);
        await page.getByRole('group', { name: 'Choose a Coach' }).getByRole('radio', { name: /^Coach off/ }).check();
        await expect.poll(async () => (await app.rows<{ key: string; value: string }>('settings')).find((r) => r.key === 'coachProvider')?.value).toBe('"off"');
      }
      // 2... Qg5 leaves the queen to 3. Qxg5; the game went 3. Nf3 Qxh5.
      await page.goto(`${app.url}/#/games`);
      await page.getByLabel('PGN', { exact: true }).fill('[White "Alex"]\n[Black "Sam"]\n\n1. e4 e5 2. Qh5 Qg5 3. Nf3 Qxh5 0-1');
      await page.getByRole('button', { name: 'Import PGN' }).click();
      await page.getByRole('radio', { name: 'White' }).check();
      await page.getByRole('button', { name: 'Import PGN' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible();

      await page.setViewportSize({ width, height });
      await page.goto(`${app.url}/#/second-chances`);
      await expect(board(page)).toHaveAccessibleName('Second chance board');
      const playOn = page.getByRole('link', { name: 'Play on from here' });
      await expect(playOn).toHaveCount(0);
      await tryMove(page, 'h5g5');
      await expect(page.getByText('Qxg5 works.')).toBeInViewport();
      if (width === 1280) await expect(playOn).toBeInViewport({ ratio: 1 });
      // With the Coach off there is nobody to ask; otherwise a phone offers it.
      if (width < 400) await expect(page.getByRole('button', { name: 'Say why' })).toHaveCount(width === 320 ? 0 : 1);
      await playOn.click();

      // The form says where the game starts, and asks only for the opponent.
      await expect(page.getByRole('heading', { name: 'You have White, and you are winning' })).toBeInViewport();
      await expect(page.getByRole('group', { name: 'Your colour' })).toHaveCount(0);
      await expect(page.getByText('your game in progress')).toHaveCount(0);
      await expect(page.getByRole('radio', { name: 'About 800' })).toBeChecked();
      await expect(page.getByText('Your opponent moves first.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Play on' })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      await page.getByRole('button', { name: 'Play on' }).click();

      // The opponent answers from there, knowing the moves before it.
      const start = 'rnb1kbnr/pppp1ppp/8/4p1Q1/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 0 3';
      const replied = 'r1b1kbnr/pppp1ppp/n7/4p1Q1/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 1 4';
      await expect(board(page)).toHaveAccessibleName('Engine Game board');
      await expect.poll(() => fenOf(page)).toBe(replied);
      expect(asked).toEqual([{ startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5'], rating: 800 }]);

      // The game is on the device like any other: a reload carries on, and so does the main menu.
      await page.reload();
      await expect.poll(() => fenOf(page)).toBe(replied);
      await page.goto(`${app.url}/#/`);
      await setUp(page);
      // With the Coach off, first run offers the ones signed in on the desktop.
      if (width === 320) await page.getByRole('region', { name: 'Talk to a Coach' }).getByRole('button', { name: 'Not now' }).click();
      await page.getByRole('link', { name: /Continue your game/ }).click();
      await expect.poll(() => fenOf(page)).toBe(replied);

      await resign(page);
      await expect.poll(async () => (await app.rows<{ kind: string; start_fen: string; moves: string; result: string }>('games')).filter((g) => g.kind === 'engine')).toMatchObject([
        { start_fen: start, moves: 'b8a6', result: '0-1' },
      ]);
      // Its Review goes back to the position it started from.
      await page.getByRole('link', { name: 'Review this game' }).click();
      await expect(page.getByRole('button', { name: 'Try a move' }).or(page.getByRole('region', { name: 'Game summary' }))).toBeVisible();
      await page.keyboard.press('Home');
      await expect.poll(() => fenOf(page)).toBe(start);
    });
  });
}

for (const [width, height] of [[1280, 800], [390, 664]] as const) {
  test(`at ${width}px, a won game that got away can be won after all`, async ({ paired: page, app }) => {
    const desktop = await CoachClient.connect(app.url, app.token);
    // A queen up, and 4. Qxg7 gives it back.
    const { game } = await desktop.request('games.importPgn', { pgn: '[White "Alex"]\n[Black "Sam"]\n\n1. e4 e5 2. Qh5 Qg5 3. Qxg5 Nc6 4. Qxg7 Bxg7 0-1', playerSide: 'white' });
    await desktop.request('chances.next', { gameId: game.id });
    await expect.poll(async () => (await desktop.request('play.letGo', {})).all).toBe(1);
    await page.setViewportSize({ width, height });
    await page.goto(`${app.url}/#/menu`);
    await page.getByRole('link', { name: /Play a game Or win one that got away/ }).click();
    await page.getByRole('link', { name: /^Win a game that got away In 1 of your last \d+ games your moves gave away a clear lead\.$/ }).click();
    await expect(page.getByRole('heading', { name: 'You have White, and you are winning' })).toBeInViewport();
    await expect(page.getByText('Your game against Sam got away. Now win it.')).toBeInViewport();
    // What was missed there isn't said.
    await expect(page.locator('main')).not.toContainText('Qxg7');
    await page.getByRole('button', { name: 'Play on' }).click();
    await expect.poll(() => fenOf(page)).toBe('r1b1kbnr/pppp1ppp/2n5/4p1Q1/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 1 4');
    // Not won yet: once more, from the same position. The summary of the game offers it too.
    await resign(page);
    await page.getByRole('link', { name: 'Try to win it again' }).click();
    await expect(page.getByText('Your game against Sam got away. Now win it.')).toBeVisible();
    await desktop.request('review.start', { gameId: game.id });
    await page.goto(`${app.url}/#/review/${game.id}?view=score`);
    const summary = page.getByRole('region', { name: 'Game summary' });
    await summary.or(page.getByRole('button', { name: /summary/i })).first().waitFor();
    if (!(await summary.isVisible())) await page.getByRole('button', { name: /summary/i }).first().click();
    await expect(summary.getByText('You can play it again from before 4. Qxg7, when you were ahead and winning.')).toBeVisible();
    await expect(summary.getByRole('link', { name: 'Win it this time' })).toHaveAttribute('href', /against=Sam/);
    // Won since, by a game on the desktop: nobody has to win it twice.
    await desktop.request('games.saveEngineGame', { game: { clientId: 'won-it-since', playerSide: 'white', strength: 800, startFen: 'r1b1kbnr/pppp1ppp/2n5/4p1Q1/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 1 4', moves: ['g5g3'], result: '1-0', termination: 'resignation', startedAt: '2026-01-01T10:00:00Z', finishedAt: '2026-01-01T10:10:00Z' } });
    await page.goto(`${app.url}/#/menu`);
    await expect(page.getByText('At your level, or like somebody you know.')).toBeVisible();
    desktop.close();
  });
}

test('won after all, a game that got away leads on to the next', async ({ paired: page, app }) => {
  const games = await gotAway(app, 2);
  // The button under the goal and under the Coach's words leads to the game itself.
  await page.goto(`${app.url}/#/engine-game?got-away=1`);
  await expect(page.getByText(/^Your game against (Sam|Kim) got away\. Now win it\.$/)).toBeVisible();
  // Under an answer about one of them, to that one.
  for (const [i, who] of ['Sam', 'Kim'].entries()) {
    await page.goto(`${app.url}/#/menu`);
    await page.goto(`${app.url}/#/engine-game?got-away=1&game=${games[i]}`);
    await expect(page.getByText(`Your game against ${who} got away. Now win it.`)).toBeVisible();
  }
  // One move from mate, by a link like the app's own.
  await page.goto(`${app.url}/#/engine-game?${new URLSearchParams({ side: 'white', moves: 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6', against: 'Sam', game: String(games[0]) }).toString()}`);
  await page.getByRole('button', { name: 'Play on' }).click();
  await expect(board(page)).toHaveAccessibleName('Engine Game board');
  await play(page, 'h5f7');
  await expect(page.getByText('You won this time, by checkmate.')).toBeVisible();
  await page.getByRole('link', { name: 'Win another that got away' }).click();
  await expect(page.getByText('Your game against Kim got away. Now win it.')).toBeVisible();
});

for (const [side, pgn, better, mover] of [
  // Level until 3. Nxe5, which gives a knight for a pawn; the same for Black.
  ['White', '1. e4 e5 2. Nf3 Nc6 3. Nxe5 Nxe5 4. d4 Nc6 0-1', 'f1b5', 'You have White, and it isn’t lost'],
  ['Black', '1. e4 e5 2. Nf3 Nf6 3. d3 Nxe4 4. dxe4 d6 1-0', 'b8c6', 'You have Black, and it isn’t lost'],
] as const) {
  test(`a lost game goes on from where it went wrong, once ${side} finds a better move`, async ({ paired: page, app }) => {
    await page.setViewportSize(side === 'White' ? { width: 390, height: 664 } : { width: 1280, height: 800 });
    await page.goto(`${app.url}/#/games`);
    await page.getByLabel('PGN', { exact: true }).fill(`[White "Alex"]\n[Black "Sam"]\n\n${pgn}`);
    await page.getByRole('button', { name: 'Import PGN' }).click();
    await page.getByRole('radio', { name: side }).check();
    await page.getByRole('button', { name: 'Import PGN' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible();
    const game = Math.max(...(await app.rows<{ id: number }>('games')).map((g) => g.id));

    await page.goto(`${app.url}/#/second-chances?game=${game}`);
    const playOn = page.getByRole('link', { name: 'Play on from here' });
    await expect(page.getByText(`Find a better move for ${side}.`)).toBeVisible();
    await expect(playOn).toHaveCount(0);
    await tryMove(page, better);
    await expect(page.getByText(/ works\./)).toBeVisible();
    const found = await fenOf(page);
    await playOn.click();

    await expect(page.getByRole('heading', { name: mover })).toBeVisible();
    await expect(page.getByText('Your game went wrong here. This time it didn’t.')).toBeVisible();
    await page.getByRole('button', { name: 'Play on' }).click();
    await expect(board(page)).toHaveAccessibleName('Engine Game board');
    // The opponent has answered the better move.
    await expect.poll(() => fenOf(page)).not.toBe(found);
    expect((await fenOf(page)).split(' ')[1]).toBe(side === 'White' ? 'w' : 'b');

    // Once it is over the way leads back to the game they lost.
    await resign(page);
    await expect(page.getByRole('link', { name: 'Review this game' })).toBeVisible();
    const back = page.getByRole('link', { name: 'Back to your own game' });
    await expect(back).toBeInViewport();
    await back.click();
    // To its other key moments: this one they have just tried and played.
    await expect(page).toHaveURL(new RegExp(`#/review/${game}\\?.*&tried=${side === 'White' ? 5 : 6}$`));
    await expect(page.getByRole('region', { name: 'Game summary' })).toBeVisible();
  });
}

test('playing on says when it takes the place of a game in progress', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/engine-game`);
  await page.getByRole('button', { name: 'Start the Engine Game' }).click();
  await play(page, 'e2e4');
  await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
  const kept = await fenOf(page);
  await page.goto(`${app.url}/#/engine-game?side=white&moves=e2e4+e7e5+d1h5+d8g5+h5g5`);
  await expect(page.getByText('This takes the place of your game in progress.')).toBeVisible();
  // Leaving without playing on keeps the game.
  await page.goto(`${app.url}/#/engine-game`);
  await expect.poll(() => fenOf(page)).toBe(kept);
});

for (const [width, height] of [[1200, 900], [375, 635], [320, 568]] as const) {
  test(`at ${width}×${height}, Start the Review keeps its place when moves to try are found (#214)`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height });
    // Every place the button is drawn at, from its first frame on.
    await page.addInitScript(() => {
      const places = ((window as unknown as { places: string[] }).places = []) as string[];
      const look = () => {
        const button = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Start the Review');
        if (button) {
          const { left, top, width } = button.getBoundingClientRect();
          const place = [left, top, width].map(Math.round).join();
          if (places.at(-1) !== place) places.push(place);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goto(`${app.url}/#/review/1?view=score`);
    await page.reload();
    await expect(page.getByRole('link', { name: 'Try it first' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start the Review' })).toBeInViewport({ ratio: 0.99 });
    expect(await page.evaluate(() => (window as unknown as { places: string[] }).places)).toHaveLength(1);
  });
}

test('the first mistake can be tried while the desktop still looks through the rest of the game', async ({ paired: page, app }) => {
  // Nothing has been looked through yet, and the second mistake takes the Engine long.
  const { desktopEngine, db } = app.app.context;
  db.exec('DELETE FROM second_chances; DELETE FROM game_scans;');
  const grade = desktopEngine.grade.bind(desktopEngine);
  let release = (): void => undefined;
  const held = new Promise<void>((done) => (release = done));
  let graded = 0;
  desktopEngine.grade = async (...args) => {
    // Not for the Player's own move, which the desktop grades before anything else.
    if (args[4] !== 'player' && graded++) await held;
    return grade(...args);
  };
  await page.goto(`${app.url}/#/review/1?view=score`);
  await expect(page.getByText('One of your moves is worth another try.')).toBeVisible();
  await page.getByRole('link', { name: 'Try it first' }).click();
  await giveUp(page, app);
  // Whether there is another one isn't known yet, and the story of the game doesn't wait for it.
  await expect(page.getByRole('link', { name: /^The (whole )?game$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Your desktop is looking through this game for moves worth another try.')).toBeVisible();
  // On a slow desktop this can take a while: there is a way on.
  await expect(page.getByRole('link', { name: 'Open the Review' })).toBeVisible();
  release();
  // It finds the other one, whose answer the first has just shown: the story of the game opens.
  await expect(page.getByRole('heading', { name: 'Game summary' })).toBeVisible();
  expect((await app.rows<ChanceRow>('second_chances')).map((r) => r.ply).sort()).toEqual([21, 23]);
});

for (const width of [1280, 390]) {
  test(`at ${width}px, a position the Player held asks the same question as a mistake, then says what went right`, async ({ page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
    // Verify mode has no Maia-3: here, players of this rating like to put the queen where it can be taken.
    const { temptingMoves } = app.app.context;
    const game = (await app.rows<{ moves: string }>('games'))[0]!.moves.split(' ');
    temptingMoves.status = () => ({ source: 'maia', model: 'ready', detail: '' });
    temptingMoves.suggestMaia = async ({ startFen, moves }) => {
      // Nothing on the two mistakes of this game: how many would find those is another question.
      if (moves.length === 20 || moves.length === 22) return undefined;
      const fen = playLine(startFen, moves).at(-1)?.fenAfter ?? startFen;
      const usual = legalMoves(fen).find((uci) => playUci(fen, uci)!.san.startsWith('Q') && legalMoves(playUci(fen, uci)!.fenAfter).some((r) => r.slice(2, 4) === uci.slice(2, 4)));
      const own = game[moves.length]!;
      return { moves: [], probabilities: new Map(usual && usual !== own ? [[usual, 0.6], [own, 0.4]] : []) };
    };
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await expect.poll(async () => (await app.rows('game_scans')).length, { timeout: 30_000 }).toBe(1);
    const isHeld = (r: ChanceRow) => 'held' in (JSON.parse(r.data) as object);
    const held = (await app.rows<ChanceRow>('second_chances')).filter(isHeld);
    expect(held.length).toBeGreaterThan(0);

    // Its turn comes within five days. Whatever is on the board, the words are the same.
    const words = page.getByRole('region', { name: 'Second chance' });
    const asked: string[] = [];
    let row: ChanceRow | undefined;
    for (let day = 0; day < 5 && !row; day++) {
      await page.goto(`${app.url}/#/`);
      await page.goto(`${app.url}/#/second-chances?position=${encodeURIComponent(held[0]!.position)}`);
      await expect(page.getByText('What would you play for White?')).toBeInViewport();
      asked.push((await words.locator('.words').innerText()).trim());
      const fen = await fenOf(page);
      row = held.find((r) => fen.startsWith(r.position));
      if (!row) app.clock.advance(DAY);
    }
    expect(new Set(asked).size).toBe(1);
    expect(asked[0]).toContain('You may have played it well, or gone wrong.');

    const move = JSON.parse(row!.data) as KnownMistake;
    await tryMove(page, move.uci);
    await expect(page.getByText(`${move.san} works.`)).toBeInViewport();
    // Before any reason, or it looks as if a move that was fine came back as a mistake.
    await expect(words.getByRole('status')).toContainText(/ works\.\s*Best\s*You played it in the game too\./);
    await expect(page.getByText(/players at your level go wrong here, most often with /)).toBeInViewport();
    await expect(page.getByRole('group', { name: 'The usual mistake' })).toBeVisible();
    await expect(page.getByText('It won’t come back.')).toBeVisible();
    expect((await app.rows<{ job: string }>('coach_calls')).filter((c) => c.job !== 'try')).toEqual([]);
  });
}

test('done with what there is, the Player hears how it went, not how many games are left to look through', async ({ paired: page, app }) => {
  await twoToTry(app);
  await page.goto(`${app.url}/#/second-chances`);
  // Another game comes in, and the Engine takes long over it.
  const { desktopEngine, db, clock } = app.app.context;
  const grade = desktopEngine.grade.bind(desktopEngine);
  let release = (): void => undefined;
  const held = new Promise<void>((done) => (release = done));
  for (let i = 0; i < 2; i++) {
    await giveUp(page, app);
    if (i === 1) {
      desktopEngine.grade = async (...args) => (await held, grade(...args));
      importPgn(db, clock, '[White "Owner"]\n[Black "marta_k"]\n[Result "0-1"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qg5 Qxg5 0-1', 'white');
    }
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
  }
  await expect(page.getByText('You tried 2 positions today. Your desktop is looking through more of your games.')).toBeVisible();
  await expect(page.getByText(/ of 2 done/)).toHaveCount(0);
  release();
  await expect(board(page)).toHaveAccessibleName('Second chance board');
});

test('what one position has shown is not asked of the next, and only the game’s own moves stand under Game', async ({ paired: page, app }) => {
  await expect.poll(async () => (await app.rows('game_scans')).length, { timeout: 40_000 }).toBe(1);
  await page.goto(`${app.url}/#/second-chances`);
  await page.reload();
  const rows = page.getByRole('region', { name: 'Second chance' }).locator('.move-row');
  const played = playLine(INITIAL_FEN, getGame(app.app.db, 1).moves).map((m) => m.san);
  let shown = '';
  for (;;) {
    const known = await answerTo(app, await fenOf(page));
    // Both mistakes of the seeded game are answered by Ng5.
    expect(shown).not.toContain(known.candidates[0]!.san);
    await giveUp(page, app);
    await expect(rows.filter({ hasText: 'Best' })).toBeVisible();
    shown += (await rows.allInnerTexts()).join('\n');
    const game = (await rows.filter({ hasText: /^Game/ }).locator('button').allInnerTexts()).map((text) => text.replace(/^\d+\.+/, ''));
    expect(game).toEqual(played.slice(known.ply - 1, known.ply - 1 + game.length));
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await settled(page);
    await expect(page.getByText('Finding a position…')).toHaveCount(0);
    if (!(await board(page).count())) break;
  }
  await expect(page.getByText(/Nothing left for today/)).toBeVisible();
  // The other one is still there, on a day when nothing has given it away.
  expect(nextChance(app.app.context, {})).toMatchObject({ fresh: 0 });
  app.clock.advance(DAY);
  expect(nextChance(app.app.context, {})).toMatchObject({ due: 1, fresh: 1 });
});

test('how it works is said on the first five positions only', async ({ paired: page, app }) => {
  const how = [page.getByText('You may have played it well, or gone wrong.', { exact: false }), page.getByText('Play your move first. Then you can see the answer.')];
  await page.goto(`${app.url}/#/second-chances`);
  await expect(page.getByText('What would you play for White?')).toBeVisible();
  for (const line of how) await expect(line).toBeInViewport();
  // Five positions of earlier games, long done.
  const add = app.app.db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated) VALUES (?, ?, ?, ?, 1, 0)');
  for (let i = 1; i <= 5; i++) add.run(`8/8/8/8/8/k7/8/K6${'QRBNP'[i - 1]} w - -`, '2025-12-01T12:00:00.000Z', 'a1b1', 'Best');
  await page.reload();
  await expect(page.getByText('What would you play for White?')).toBeInViewport();
  for (const line of how) await expect(line).toHaveCount(0);
  // The game goes on as before.
  await tryMove(page, (await answerTo(app, await fenOf(page))).uci);
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByText(/was the move\./)).toBeVisible();
  await expect(page.getByText(/will be back another day/)).toHaveCount(0);
});

test('found on a later day, a position doesn’t ask again what the Player thought in the game', async ({ paired: page, app }) => {
  await twoToTry(app);
  await page.goto(`${app.url}/#/second-chances`);
  await page.reload();
  const start = await fenOf(page);
  const { uci, candidates } = await answerTo(app, start);
  await giveUp(page, app, uci);
  await expect(page.getByText(`${candidates[0]!.san} was the move.`)).toBeVisible();
  app.clock.advance(DAY);
  await page.goto(`${app.url}/#/second-chances?position=${encodeURIComponent(positionKey(start))}`);
  await page.reload();
  await expect.poll(() => fenOf(page)).toBe(start);
  await tryMove(page, candidates[0]!.uci);
  await expect(page.getByText(`${candidates[0]!.san} works.`)).toBeVisible();
  await expect(page.getByText('What was your idea', { exact: false })).toHaveCount(0);
});

test('missed on three days, a position is let go, and the screen says so', async ({ paired: page, app }) => {
  await twoToTry(app);
  await page.goto(`${app.url}/#/second-chances`);
  await page.reload();
  const start = await fenOf(page);
  for (const [day, said] of ['This one will be back another day.', 'You didn’t find this one yesterday either.', 'You didn’t find this one yesterday either. It won’t come back.'].entries()) {
    if (day) app.clock.advance(DAY);
    // The new one of the day would come first.
    await page.goto(`${app.url}/#/second-chances?position=${encodeURIComponent(positionKey(start))}`);
    await page.reload();
    await expect.poll(() => fenOf(page)).toBe(start);
    await giveUp(page, app);
    await expect(page.getByText(said, { exact: true })).toBeVisible();
  }
  app.clock.advance(30 * DAY);
  await page.goto(`${app.url}/#/second-chances`);
  await page.reload();
  await expect(board(page)).toBeVisible();
  expect(await fenOf(page)).not.toBe(start);
});

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, a wrong move that failed on an earlier day is named as the same one, and its reason asked for`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await twoToTry(app);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toBeVisible();
    const start = await fenOf(page);
    const mistake = await answerTo(app, start);
    let other = '';
    for (const uci of legalMoves(start)) {
      if (uci !== mistake.uci && (await app.app.context.desktopEngine.grade(start, uci, mistake.ply)).move.grade === 'Blunder') { other = uci; break; }
    }
    const { san } = playUci(start, other)!;
    const words = page.getByRole('region', { name: 'Second chance' }).locator('.words');
    const again = words.getByText(/You played this /);
    const tryIt = page.getByRole('button', { name: 'Try again' });
    const asks = words.getByText(`What draws you to ${san}?`);
    const find = async () => {
      await tryIt.click();
      await tryMove(page, mistake.candidates[0]!.uci);
      await expect(words.getByText(`${mistake.candidates[0]!.san} works.`)).toBeVisible();
    };

    // The first day, and the same move twice in one sitting: nothing to say yet.
    for (let i = 0; i < 2; i++) {
      await tryMove(page, other);
      await expect(tryIt).toBeVisible();
      await expect(again).toHaveCount(0);
      if (!i) await tryIt.click();
    }
    await find();
    await expect(asks).toHaveCount(0);

    app.clock.advance(DAY);
    // A new position starts the day, and this one comes back after it.
    app.app.db.prepare('DELETE FROM second_chances WHERE position <> ?').run(positionKey(start));
    await page.reload();
    await expect(page.getByText('You have tried this one before.')).toBeVisible();
    await tryMove(page, other);
    await expect(words.getByText('You played this yesterday, then found a better move.')).toBeInViewport();
    // Not which one.
    await expect(words).not.toContainText(mistake.candidates[0]!.san);
    await find();
    // The one thing nobody else knows is asked, where they see it.
    await expect(asks).toBeInViewport();
    if (width !== 1280) await openQuestion(page);
    const box = page.getByRole('textbox', { name: 'Your Why Question' });
    await box.fill('it looks active');
    await box.press('Enter');
    await coachIdle(page);
    const calls = (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why');
    expect(calls.map((c) => JSON.parse(c.brief))).toMatchObject([{ question: 'it looks active', move: { san } }]);
    expect(await fenOf(page)).toBe(playUci(start, other)!.fenAfter);
    await expect(asks).toHaveCount(0);
  });
}

test('a mistake the Review has just explained waits until tomorrow', async ({ paired: page, app }) => {
  await twoToTry(app);
  await page.goto(`${app.url}/#/review/1?view=score`);
  await page.getByRole('button', { name: 'Start the Review' }).click();
  // It opens on the costliest key moment, 12. Bg5, so the earlier mistake is the one to try today.
  await expect.poll(async () => await app.rows('chance_tries')).toMatchObject([{ grade: null, first: 0 }]);
  await page.goto(`${app.url}/#/second-chances`);
  await expect.poll(async () => (await answerTo(app, await fenOf(page))).ply).toBe(21);
});

test('after a move that works, the Player is asked for the next one too where it is easy to get wrong', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/second-chances?game=1`);
  const mistake = await answerTo(app, await fenOf(page));
  const [uci, reply, next] = mistake.candidates[0]!.pv as [string, string, string];
  const fen = playLine(mistake.fenBefore, [uci, reply]).at(-1)!.fenAfter;
  const [first, answer, right] = playLine(mistake.fenBefore, [uci, reply, next]).map((m) => m.san);
  const graded = await Promise.all(legalMoves(fen).map(async (m) => (await app.app.context.desktopEngine.sweep([m], fen, new AbortController().signal))[0]!));
  const wrong = graded.find((m) => m.grade === 'Blunder' && isLegalUci(mistake.fenBefore, m.uci))!;
  // As if they had played it in the game, one move too early.
  app.app.db.prepare('UPDATE second_chances SET data = ? WHERE position = ?').run(JSON.stringify({ ...mistake, uci: wrong.uci, ...playUci(mistake.fenBefore, wrong.uci) }), positionKey(mistake.fenBefore));
  // As if Maia-3 were here, and half of the players at their level played that one.
  Object.assign(app.app.context.temptingMoves, { suggestMaia: async ({ moves }: { moves: string[] }) => ({ moves: [], probabilities: new Map(moves.length === mistake.ply + 1 ? [[wrong.uci, 0.5], [next, 0.5]] : []) }) });
  app.app.db.prepare("UPDATE profile SET level = 'club'").run();
  const words = page.getByRole('region', { name: 'Second chance' }).locator('.words');

  await play(page, uci);
  await expect(words).toHaveText(new RegExp(`${first} works\\. Black plays ${answer!.replace('+', '\\+')}\\. And now\\?`));
  await expect.poll(() => fenOf(page)).toBe(fen);
  // What the first move leads to would name the next one.
  await expect(page.getByRole('region', { name: 'Second chance' })).not.toContainText(right!);
  await play(page, wrong.uci);
  await expect(words.locator('.lead')).toHaveText(`${first} works, but ${wrong.san} doesn’t.`);
  await expect(words).toContainText(`Your move after ${answer}. In the game you played it a move earlier.`);
  await expect(words).toContainText(right!);
  // Asked about it beside a later move of the game, the board stays with theirs.
  const here = await fenOf(page);
  const { startFen, moves } = getGame(app.app.db, 1);
  const later = playLine(startFen, moves)[mistake.ply + 1]!;
  await page.getByRole('textbox', { name: 'Your Why Question' }).fill(`Is ${wrong.san} worse than ${moveNumberOf(later.fenBefore)}. ${later.san}?`);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await app.rows<{ job: string }>('coach_calls')).filter((c) => c.job === 'why').length).toBe(1);
  expect(await fenOf(page)).toBe(here);
  // Only the first counts, and it was found.
  expect((await app.rows<{ uci: string }>('chance_tries')).map((r) => r.uci)).toEqual([uci]);
});

test('a mate in two that a good move lets go again is named beside it', async ({ paired: page, app }) => {
  const { game: { id } } = importPgn(app.app.db, app.app.context.clock, '1. e4 e5 2. d3 Nf6 3. Be3 Bb4+ 4. c3 Bd6 5. Bg5 O-O 6. Qf3 h6 7. Bxf6 Qxf6 8. Qxf6 gxf6 9. f4 exf4 10. g3 fxg3 11. Nf3 gxh2 12. Be2 Bg3+ 13. Kd2 Nc6 14. c4 Bf4+ 15. Kc3 Be5+ 16. Kb3 Na5+ 17. Kc2 d6 18. d4 Bf4 19. e5 dxe5 20. dxe5 fxe5 21. Nxh2 Bf5+ 22. Kc3 e4 23. Na3 Be5+ 24. Kb4 Nc6+ 25. Kb3 Nd4+ 26. Kb4 Nxe2 27. Rae1 Nd4 28. Rhg1+ Kh8 29. Nb5 Nc6+ 30. Ka4 a6 31. Nxc7 b5+ 32. cxb5 axb5+ 33. Kxb5 Nd4+ 34. Kb6 Rab8+ 35. Ka7 Rb7+ 36. Kxb7 1-0', 'black');
  await page.goto(`${app.url}/#/review/${id}?view=score`);
  await page.getByRole('button', { name: 'Start the Review' }).click();
  // The Coach's words about the game's move stand in place of the app's about the best one.
  await expect.poll(async () => (await app.rows<{ moments: string }>('reviews')).some((r) => (JSON.parse(r.moments) as { ply: number; explanation?: string }[]).some((m) => m.ply === 70 && m.explanation)), { timeout: 60_000 }).toBe(true);
  await page.goto('about:blank');
  await page.goto(`${app.url}/#/second-chances?position=${encodeURIComponent('1r3r1k/K1N2p2/7p/4bb2/3np3/8/PP5N/4R1R1 b - -')}`);
  await expect.poll(() => fenOf(page)).toContain('1r3r1k/K1N2p2');
  await tryMove(page, 'e5c7');
  const words = page.getByRole('region', { name: 'Second chance' }).locator('.words');
  await expect(words).toContainText('Bxc7 works.');
  await expect(words).toContainText('Nc6+ was mate in 2.');
});

test('a game that changes while its position is on the board makes way for the next one', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toBeVisible();
  const start = await fenOf(page);
  // The first position shows while the desktop still looks through the game, and its last step writes
  // the game's positions again: change the game only once it is done.
  await expect.poll(async () => (await app.rows('game_scans')).length, { timeout: 40_000 }).toBeGreaterThan(0);
  const { position, data } = (await app.rows<ChanceRow>('second_chances')).find((r) => start.startsWith(r.position))!;
  app.app.db.prepare('DELETE FROM second_chances WHERE position = ?').run(position);
  await tryMove(page, (JSON.parse(data) as GradedMove).uci);
  await expect(page.getByText('That game has changed, so here is another position.')).toBeVisible();
  await expect.poll(() => fenOf(page)).not.toBe(start);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** Waits until this device keeps the positions, two of the Player's own, and the app itself, for when the desktop is away. */
async function readyToLeave(page: Page, positions = 2): Promise<void> {
  // Until the desktop has looked through every game, the device may keep fewer.
  await page.reload();
  await expect.poll(async () => new Set(((await storedOnDevice(page, 'chances')) as KeptChances | null)?.positions.map((k) => k.chance.level === undefined ? k.chance.gameId : k.chance.position)).size, { timeout: 40_000 }).toBe(positions);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await expect(connection(page)).toHaveText(/Desktop connected/);
}

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, the Player goes on without the desktop, and it hears about it later`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 844 : 568 });
    await twoToTry(app);
    await readyToLeave(page);
    const known = await app.rows<ChanceRow>('second_chances');
    const answerAt = (fen: string) => JSON.parse(known.find((r) => fen.startsWith(r.position))!.data) as GradedMove;
    const { port } = app.app;
    await app.stop({ keepData: true });
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop offline/);

    await page.getByRole('link', { name: 'Choose your move' }).click();
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const start = await fenOf(page);
    const mistake = answerAt(start);
    await expect(page.getByText(mistake.san, { exact: false })).toHaveCount(0);
    await expect(page.getByText(mistake.candidates[0]!.san, { exact: false })).toHaveCount(0);

    // The game's own move, with the reason; then one the desktop's Engine never listed; then the best.
    await tryMove(page, mistake.uci);
    await expect(page.getByText('You played this in the game too.')).toBeInViewport();
    await expect(page.getByText(/You (went from|are still|were) /)).toBeInViewport();
    await page.getByRole('button', { name: 'Try again' }).click();
    const listed = [mistake.uci, ...mistake.candidates.map((c) => c.uci)];
    const other = legalMoves(start).find((m) => !listed.includes(m) && m.length === 4)!;
    await tryMove(page, other);
    await expect(page.getByRole('status').filter({ hasText: playUci(start, other)!.san })).toBeInViewport();
    await page.getByRole('button', { name: 'Try again' }).click();
    await tryMove(page, mistake.candidates[0]!.uci);
    await expect(page.getByText(`${mistake.candidates[0]!.san} works.`)).toBeInViewport();
    await expect(page.getByText('This one will be back another day, to see if you still find it. Saved on this device until your desktop is back.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the whole game' })).toHaveCount(0);

    // Closing the app doesn't bring back what was solved.
    await page.goto('about:blank');
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toBeVisible();
    const second = await fenOf(page);
    expect(second).not.toBe(start);
    await tryMove(page, answerAt(second).candidates[0]!.uci);
    await expect(page.getByText('This one will be back another day, to see if you still find it.')).toBeVisible();
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await expect(page.getByText('You found 1 of today’s 2 positions at the first try. Nothing left for today. The next one comes back tomorrow.')).toBeVisible();
    await expect(page.getByText('Saved on this device: 4 tries, for your desktop when it’s back.')).toBeVisible();

    const back = await startVerifyInstance({ dataDir: app.dataDir, port });
    try {
      await expect(connection(page)).toHaveText(/Desktop connected/, { timeout: 30_000 });
      await expect(page.getByText('Saved on this device')).toHaveCount(0);
      const tries = () => back.app.db.prepare('SELECT uci, grade, first, repeated, reply_good IS NOT NULL AS looked FROM chance_tries ORDER BY at, id').all();
      expect(tries()).toMatchObject([
        { uci: mistake.uci, first: 1, repeated: 1, looked: 1 },
        { uci: other, first: 0, looked: 1 },
        { uci: mistake.candidates[0]!.uci, first: 0, grade: 'Best' },
        { uci: answerAt(second).candidates[0]!.uci, first: 1, grade: 'Best' },
      ]);
      // The desktop, asked now, says the same as the device did.
      await page.reload();
      await expect(page.getByText('You found 1 of today’s 2 positions at the first try.')).toBeVisible();
      expect(tries()).toHaveLength(4);
    } finally {
      await back.stop({ keepData: true });
    }
  });
}

for (const width of [1280, 390]) {
  test(`at ${width}px, one that came back follows a new position, and after five the day is done, however many wait`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    // Once the game is looked through: until then its positions are written anew.
    await twoToTry(app);
    // Nine more positions, each of its own game, tried two days ago and due since yesterday.
    const { db } = app.app;
    const add = db.prepare('INSERT INTO second_chances SELECT ?, ?, ?, win_loss, reach, data FROM second_chances WHERE ply = 21');
    const tried = db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated) VALUES (?, ?, NULL, NULL, 1, 0)');
    const now = app.clock.now().getTime();
    for (let i = 0; i < 9; i++) {
      add.run(copyGame(db), 3 + 2 * i, `made up ${i}`);
      tried.run(`made up ${i}`, new Date(now - 2 * DAY + i * 60_000).toISOString());
    }
    await page.goto(`${app.url}/#/`);
    await page.reload();
    const card = page.getByRole('region', { name: 'Second chance' });
    await expect(card).toContainText('White to play');
    const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Second chances', exact: true }) });
    await expect(row).toContainText('This one and 4 more, then done for today.');
    await card.getByRole('link', { name: 'Choose your move' }).click();
    await expect(page.getByText(/^From your game against/)).toBeVisible();

    tried.run(positionKey(await fenOf(page)), new Date(now).toISOString());
    await page.goto(`${app.url}/#/`);
    await expect(row).toContainText('This one and 3 more, then done for today.');
    await card.getByRole('link', { name: 'Choose your move' }).click();
    await expect(page.getByText('You have tried this one before.')).toBeVisible();

    for (let i = 0; i < 3; i++) tried.run(`made up ${i}`, new Date(now + i).toISOString());
    await page.goto(`${app.url}/#/second-chances`);
    await page.reload();
    await giveUp(page, app);
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByText('You tried 5 positions today.')).toBeVisible();
    await expect(page.getByText('That’s enough for today.')).toBeVisible();
    await page.getByRole('link', { name: 'Main menu', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Choose your move' })).toHaveCount(0);
    await expect(row).toContainText('There are more, if you like.');
    await row.getByRole('link').click();
    await page.getByRole('button', { name: 'Keep going' }).click();
    await expect(board(page)).toHaveAccessibleName('Second chance board');
  });
}

test('away for days, a position still comes back when it is due', async ({ paired: page, app }) => {
  await twoToTry(app);
  await readyToLeave(page);
  const known = await app.rows<ChanceRow>('second_chances');
  const wrongAt = (fen: string) => (JSON.parse(known.find((r) => fen.startsWith(r.position))!.data) as GradedMove).uci;
  const { port } = app.app;
  await app.stop({ keepData: true });
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toBeVisible();
  const start = await fenOf(page);
  for (let i = 0; i < 2; i++) {
    await giveUp(page, app, wrongAt(await fenOf(page)));
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
  }
  await expect(page.getByText('Nothing left for today. The next one comes back tomorrow.')).toBeVisible();
  const tomorrow = Date.now() + DAY;
  await page.clock.setFixedTime(tomorrow);
  await page.reload();
  await expect(page.getByText('You have tried this one before.')).toBeVisible();
  expect(await fenOf(page)).toBe(start);
  await tryMove(page, wrongAt(await fenOf(page)));
  // Known here too: this device keeps the tries.
  await expect(page.getByText('You played this in the game and yesterday too.')).toBeVisible();
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByText('You didn’t find this one yesterday either.')).toBeVisible();
  await expect(page.getByText('Saved on this device until your desktop is back.')).toBeVisible();

  const back = await startVerifyInstance({ dataDir: app.dataDir, port });
  back.clock.advance(DAY + 3_600_000);
  try {
    await expect.poll(() => back.app.db.prepare('SELECT substr(at, 1, 10) AS day, first FROM chance_tries ORDER BY id').all(), { timeout: 30_000 })
      .toEqual(['2026-01-01', '2026-01-01', '2026-01-02'].flatMap((day) => [{ day, first: 1 }, { day, first: 0 }]));
  } finally {
    await back.stop({ keepData: true });
  }
});

test('a tunnel’s own error page doesn’t stand in for the app while the desktop is off', async ({ paired: page, app }) => {
  await twoToTry(app);
  await readyToLeave(page);
  const { port } = app.app;
  await app.stop({ keepData: true });
  // What Cloudflare answers for a tunnel whose desktop is off.
  const tunnel = createServer((_req, res) => res.writeHead(530, { 'content-type': 'text/html' }).end('error code: 1033'));
  await new Promise<void>((resolve) => tunnel.listen(port, '127.0.0.1', resolve));
  try {
    await page.goto('about:blank');
    await page.goto(`${app.url}/`);
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await expect(page.getByRole('link', { name: 'Choose your move' })).toBeVisible();
  } finally {
    tunnel.closeAllConnections();
    await new Promise((resolve) => tunnel.close(resolve));
  }
});

test('the desktop going away mid-position doesn’t stop the Player', async ({ paired: page, app }) => {
  await twoToTry(app);
  await readyToLeave(page);
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toBeVisible();
  const first = await answerTo(app, await fenOf(page));
  await tryMove(page, first.candidates[0]!.uci);
  await page.getByRole('button', { name: /^Next( position)?$/ }).click();
  await expect.poll(() => fenOf(page)).not.toBe(first.fenAfter);
  const { uci } = await answerTo(app, await fenOf(page));
  await app.stop();
  await tryMove(page, uci);
  await expect(page.getByText('You played this in the game too.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  // What was solved a moment before the desktop went away stays solved.
  await page.getByRole('button', { name: 'Show me' }).click();
  await page.getByRole('button', { name: /^Next( position)?$/ }).click();
  await expect(page.getByText('You found 1 of today’s 2 positions at the first try. Nothing left for today.')).toBeVisible();
});

test('a device that keeps nothing says how to change that, and a new pairing takes what it kept', async ({ paired: page, app }) => {
  await twoToTry(app);
  await readyToLeave(page);
  await page.goto(`${app.url}/#/settings`);
  await page.getByRole('button', { name: 'Reset pairing' }).click();
  await page.getByRole('button', { name: /^Yes, reset/ }).click();
  await expect.poll(() => storedOnDevice(page, 'chances')).toBeNull();
  await app.stop();
  await page.goto(`${app.url}/#/second-chances`);
  await expect(page.getByText('Open the app once while it’s on, and your next positions stay on this device')).toBeVisible();
});

test('a double tap on Show me shows the answer, not the Ask box over it', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto(`${app.url}/#/second-chances?game=1`);
  const mistake = await answerTo(app, await fenOf(page));
  await tryMove(page, mistake.uci);
  const box = (await page.getByRole('button', { name: 'Show me' }).boundingBox())!;
  const tap = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await tap();
  await expect(page.getByText(/ was the move\.$/)).toBeVisible();
  await tap();
  await expect(page.getByRole('button', { name: 'Close question' })).toHaveCount(0);
  await expect(page.getByText(/ was the move\.$/)).toBeVisible();
});

test('the answer the Player gives lands on the board before the verdict takes it off again', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/second-chances?game=1`);
  const mistake = await answerTo(app, await fenOf(page));
  await play(page, mistake.uci);
  await expect(page.getByText(/has a good answer to that/)).toBeVisible();
  const reply = legalMoves(await fenOf(page))[0]!;
  const there = playUci(await fenOf(page), reply)!.fenAfter;
  // The searches behind the verdict are done by now, so nothing else holds it back.
  await page.waitForTimeout(2_000);
  await page.evaluate((fen) => {
    const board = document.querySelector<HTMLElement>('[data-fen]')!;
    let from = 0;
    new MutationObserver(() => {
      if (board.dataset.fen === fen) from = performance.now();
      else if (from) document.body.dataset.stood = String(performance.now() - from);
    }).observe(board, { attributeFilter: ['data-fen'] });
  }, there);
  await play(page, reply);
  await expect(page.locator('body')).toHaveAttribute('data-stood', /./);
  expect(Number(await page.locator('body').getAttribute('data-stood'))).toBeGreaterThan(300);
});

test.describe('Safe moves: other people’s positions', () => {
  const newPositions = JSON.parse(readFileSync(new URL('../../data/new-positions.json', import.meta.url), 'utf8')).positions as NewPosition[];
  const list = new NewPositions(newPositions);
  const known = (fen: string) => list.get(fen.split(' ').slice(0, 4).join(' '))!.known;
  const next = (page: Page) => page.getByRole('button', { name: /^Next( position)?$/ }).click();
  const source = (page: Page) => page.getByText('From somebody else’s game on Lichess.');
  test.use({ seed: 'empty', appOptions: { newPositions } });
  // Each Player begins at a place drawn by lot. These begin at the first, so that a run meets the same positions as the last one.
  test.beforeEach(({ app }) => { app.app.db.exec("INSERT INTO meta (key, value) VALUES ('others_start', '0')"); });
  /** A Player of about 1600, who is asked for a move. */
  const stronger = (app: AppFixture) => app.app.db.prepare("UPDATE profile SET level = 'club'").run();

  test.describe('in place of a mistake that the Player found twice', () => {
    test.use({ seed: 'default' });
    /** Both mistakes of the seeded game leave a piece, were found on two days, and would come back today. */
    async function foundTwice(app: AppFixture): Promise<void> {
      await twoToTry(app);
      // The seeded game's mistakes leave nothing: theirs becomes one that leaves the piece it moved.
      const leaves = newPositions.map((p) => list.get(p.position)!.known.held?.trap).find((t) => t && t.move.playedScore.mate === undefined && t.replies[0]?.slice(2, 4) === t.move.uci.slice(2, 4) && leftBehind(t.move, t.replies[0])?.how === 'moved')!;
      const { db } = app.app;
      for (const row of await app.rows<ChanceRow>('second_chances')) {
        db.prepare('UPDATE second_chances SET data = ? WHERE position = ?').run(JSON.stringify({ ...(JSON.parse(row.data) as KnownMistake), ...leaves.move, ply: row.ply, replies: leaves.replies }), row.position);
        for (const days of [13, 10]) db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, held) VALUES (?, ?, 'a2a3', 'Best', 1, 0, 0)").run(row.position, new Date(app.clock.now().getTime() - days * DAY).toISOString());
      }
    }
    for (const width of [1280, 390]) {
      test(`at ${width}px, one they never saw stands in, and says whose it is`, async ({ paired: page, app }) => {
        await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
        await foundTwice(app);
        await page.goto(`${app.url}/#/`);
        await page.reload();
        await expect(page.getByRole('region', { name: 'Second chance' }).getByText('From somebody else’s game', { exact: true })).toBeVisible();
        await page.goto(`${app.url}/#/second-chances`);
        await expect(page.getByText('It takes the place of one of yours that you found twice.')).toBeInViewport({ ratio: 1 });
        const mistake = known(await fenOf(page));
        const { trap } = mistake.held!;
        await tryMove(page, trap.move.uci, trap.replies[0]);
        await expect(page.getByText(/You played this in the/)).toHaveCount(0);
        await page.getByRole('button', { name: 'Try again' }).click();
        await play(page, mistake.uci);
        await expect(page.getByText(`${mistake.san} works.`)).toBeVisible();
        await expect(page.getByText(/ go wrong here, most often with /)).toBeVisible();
        // It is nobody's game to open, and no move of the Player's to explain.
        await expect(page.getByRole('link', { name: 'Open the whole game' })).toHaveCount(0);
        await expect(page.getByText('What was your idea with')).toHaveCount(0);
        await expect.poll(async () => (await app.rows<{ level: number | null }>('chance_tries')).filter((t) => t.level !== null)).toEqual([]);
        const start = await fenOf(page);
        await next(page);
        await expect.poll(() => fenOf(page)).not.toBe(start);
      });
    }

    test('it stands in without the desktop too', async ({ paired: page, app }) => {
      await foundTwice(app);
      await readyToLeave(page, 23); // Two stand-ins, and three weeks of Safe moves.
      await app.stop({ keepData: true });
      await page.goto(`${app.url}/#/second-chances`);
      await page.reload();
      await expect(connection(page)).toHaveText(/Desktop offline/);
      await expect(page.getByText('It takes the place of one of yours that you found twice.')).toBeVisible();
      const { san, uci } = known(await fenOf(page));
      await play(page, uci);
      await expect(page.getByText(`${san} works.`)).toBeVisible();
      await expect(page.getByText('It won’t come back.')).toBeVisible();
    });
  });

  for (const width of [1280, 390, 320]) {
    test(`at ${width}px, a Player below 1400 says which of three moves are mistakes`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
      await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
      await setUp(page);
      await page.goto(`${app.url}/#/puzzles/safe-moves`);
      const moves = page.getByRole('group', { name: 'Moves that are mistakes' }).getByRole('button');
      const words = page.getByRole('status').filter({ has: page.getByText(/ right\.$/) });
      const seen = { loses: 0, safe: 0 };
      for (let i = 0; i < 8; i++) {
        await expect(moves).toHaveCount(3);
        const start = await fenOf(page);
        const three = list.get(start.split(' ').slice(0, 4).join(' '))!.three!;
        for (const [n, m] of three.entries()) {
          await expect(moves.nth(n)).toHaveText(m.move.san);
          await expect(moves.nth(n)).toBeInViewport({ ratio: 1 });
        }
        // No verdict before the answer, and no position asks for a move as well.
        await expect(page.getByText(/right\.$|You missed|What would you play/)).toHaveCount(0);
        const right = i > 0;
        const marks = three.filter((m) => losesSomething(m) === right).map((m) => m.move);
        if (!marks.length) await expect(page.getByRole('button', { name: 'None of them' })).toBeInViewport({ ratio: 1 });
        for (const [n, { uci, san }] of marks.entries()) {
          // On the board or below it: the same.
          if (n) await moves.filter({ hasText: san }).first().click();
          else await play(page, uci);
          await expect(moves.nth(three.findIndex((m) => m.move.uci === uci))).toHaveAttribute('aria-pressed', 'true');
          expect(await fenOf(page)).toBe(start);
        }
        await page.getByRole('button', { name: marks.length ? 'Check' : 'None of them', exact: true }).click();
        await expect(words.getByText(right ? 'All three right.' : 'None of 3 right.')).toBeInViewport({ ratio: 1 });
        // Once in a sitting, and it stops nobody.
        await expect(page.getByText(/enough for today/)).toHaveCount(i === 4 ? 1 : 0);
        if (i === 4) await expect(page.getByText(/enough for today/)).toBeInViewport({ ratio: 1 });
        for (const m of three) {
          const loses = losesSomething(m);
          await expect(words.getByRole('group', { name: `${m.move.san}, ${loses ? 'a mistake' : 'fine'}`, exact: true })).toHaveCount(1);
          seen[loses ? 'loses' : 'safe']++;
        }
        // Marked for nothing is said at each move. The missed ones are named together, once.
        const missed = right ? [] : three.filter(losesSomething).map((m) => m.move.san);
        await expect(words.getByText(/^You marked/)).toHaveCount(right ? 0 : 3 - missed.length);
        // With why nothing goes, where the board shows it.
        for (const m of right ? [] : three.filter((x) => !losesSomething(x))) await expect(words.getByText([markedForNothing(m), toYou(whyNothingGoes(m) ?? '', m.move.side)].join(' ').trim(), { exact: true }).first()).toBeVisible();
        await expect(words.getByText('You missed that ')).toHaveCount(missed.length ? 1 : 0);
        for (const san of missed) await expect(words.getByText('You missed that ')).toContainText(san);
        // The answer to the first one they got wrong is played on the board.
        if (!right) await expect.poll(async () => { const now = await fenOf(page); return three.some((m) => m.replies[0] && playUci(m.move.fenAfter, m.replies[0])!.fenAfter.split(' ')[0] === now.split(' ')[0]); }).toBe(true);
        await next(page);
        await expect.poll(() => fenOf(page)).not.toBe(start);
      }
      expect(Math.min(seen.loses, seen.safe)).toBeGreaterThan(4);
      // It goes on as long as they like, and back to the other Puzzles.
      await expect(moves).toHaveCount(3);
      await expect(page).toHaveTitle('Puzzles: Safe moves · OpenChessCoach');
      expect((await app.rows<{ level: number; first: number }>('chance_tries')).every((t) => t.level === 800 && t.first === 1)).toBe(true);
      // No Coach was asked for any of it.
      expect(await app.rows('coach_calls')).toHaveLength(0);
    });
  }

  test('are chosen among the Puzzles, first in the list, and lead back there', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/puzzles`);
    await page.getByText('Choose what to practise').click();
    const first = page.getByRole('navigation', { name: 'Puzzles to practise' }).getByRole('link').nth(1);
    await expect(first).toHaveText(/^Safe moves\s+Keep your pieces safe$/);
    await first.click();
    await expect(page.getByRole('group', { name: 'Moves that are mistakes' }).getByRole('button')).toHaveCount(3);
    await page.getByRole('link', { name: 'Puzzles', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Puzzles', exact: true })).toBeVisible();
  });

  for (const width of [1280, 390, 320]) for (const level of ['below 1400', 'about 1600']) {
    test(`at ${width}px, a Player ${level} hears once of the Lesson for them, which leads back here`, async ({ paired: page, app }) => {
      await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
      await setUp(page);
      if (level === 'about 1600') stronger(app);
      const lesson = page.getByRole('link', { name: 'Lesson: Blunder check' });
      const four = async (named: boolean) => {
        await page.goto(`${app.url}/#/`);
        await page.goto(`${app.url}/#/puzzles/safe-moves`);
        for (let i = 1; i <= 4; i++) {
          const start = await fenOf(page);
          // Nothing before the answer: it says what to look for.
          await expect(lesson).toHaveCount(0);
          if (level === 'about 1600') {
            await tryMove(page, known(start).uci);
            await expect(page.getByText(/ works\.$/).first()).toBeVisible();
          } else {
            await page.getByRole('button', { name: 'None of them' }).click();
            await expect(page.getByText(/ right\.$/)).toBeVisible();
          }
          if (named && i === 3) {
            // Its words whole: the target for a finger reaches a little over the edge.
            await expect(lesson).toBeInViewport({ ratio: 0.9 });
            // The reason stays in view with it.
            if (level === 'below 1400' && width > 320) await expect(page.locator('.judged p').first()).toBeInViewport({ ratio: 0.9 });
          }
          else await expect(lesson).toHaveCount(0);
          await next(page);
          await expect.poll(() => fenOf(page)).not.toBe(start);
        }
      };
      await four(true);
      app.app.db.prepare("INSERT INTO lesson_progress (lesson_id, step, completed, updated_at) VALUES ('blunder-check', 7, 1, ?)").run(app.clock.now().toISOString());
      await page.reload();
      await four(false);
    });
  }

  test('what went wrong comes back between new ones, and once all have been asked it says so', async ({ paired: page, app }) => {
    const missed = app.app.db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated, level) VALUES (?, ?, ?, NULL, 1, 0, 800)');
    const ago = (days: number) => new Date(app.clock.now().getTime() - days * DAY).toISOString();
    const three = newPositions.filter((p) => p.three);
    const judge = async () => {
      const start = await fenOf(page);
      await page.getByRole('button', { name: 'None of them' }).click();
      await next(page);
      await expect.poll(() => fenOf(page)).not.toBe(start);
    };
    await setUp(page);
    for (const p of three.slice(0, 8)) missed.run(p.position, ago(1), 'a1a1');
    await page.goto(`${app.url}/#/puzzles/safe-moves`);
    for (let i = 0; i < 4; i++) {
      await expect(page.getByRole('button', { name: 'None of them' })).toBeVisible();
      await expect(page.getByText('You have tried this one before.')).toHaveCount(i % 2);
      await judge();
    }
    // Every position asked three times, but for one that comes back tomorrow.
    app.app.db.exec('DELETE FROM chance_tries');
    for (const [i, p] of three.entries()) for (const days of i ? [30, 20, 10] : [0]) missed.run(p.position, ago(days), 'a1a1');
    await page.reload();
    await expect(page.getByText('You have tried them all. The next one comes back tomorrow.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Puzzles', exact: true }).last()).toBeInViewport({ ratio: 1 });
  });

  for (const width of [1280, 390, 320]) {
    test(`at ${width}px, a Player with no games has some to try, and hears where they are from`, { tag: width === 390 ? '@browsers' : [] }, async ({ paired: page, app }) => {
      await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
      const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Second chances', exact: true }) });
      await setUp(page);
      stronger(app);
      // Second chances has nothing yet, and leads to these in one tap.
      await expect(row).toContainText('Your mistakes come back here.');
      await row.getByRole('link').click();
      await expect(page.getByRole('link', { name: 'Import your games' })).toBeInViewport({ ratio: 1 });
      const ways = page.getByRole('link', { name: /^Safe moves/ });
      await expect(ways).toBeInViewport({ ratio: 1 });
      await ways.click();
      const seen = { trap: 0, none: 0 };
      for (let i = 0; i < 8; i++) {
        await expect(board(page)).toHaveAccessibleName('Second chance board');
        const start = await fenOf(page);
        const { uci, held } = known(start);
        const best = playUci(start, uci)!.san;
        await expect(page.getByText(best, { exact: false })).toHaveCount(0);
        await expect(source(page)).toBeInViewport({ ratio: 1 });
        await expect(page.getByText(/your game|the game/)).toHaveCount(0);
        if (held && !seen.trap) {
          await tryMove(page, held.trap.move.uci);
          await expect(page.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 });
          await page.getByRole('button', { name: 'Try again' }).click();
        }
        await tryMove(page, uci);
        await expect(page.getByText(`${best} works.`)).toBeInViewport();
        if (held) await expect(page.getByText(`${goWrongElsewhere(held.danger, 'about 1600')}, most often with ${playUci(start, held.trap.move.uci)!.san}.`)).toBeVisible();
        else await expect(page.getByText('No trap here: players rated about 1600 usually play a move that works.')).toBeVisible();
        // How it works, so on the first five only.
        if (seen.trap + seen.none < 5) await expect(page.getByText(held && !seen.trap ? 'This one will be back another day, to see if you still find it.' : 'It won’t come back.')).toBeVisible();
        await expect(page.getByText(/in the game/)).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'Open the whole game' })).toHaveCount(0);
        seen[held ? 'trap' : 'none']++;
        await next(page);
        await expect.poll(() => fenOf(page)).not.toBe(start);
      }
      expect(Math.min(seen.trap, seen.none)).toBeGreaterThan(0);
      // They change nothing about the Player's own.
      await page.goto(`${app.url}/#/`);
      await expect(row).toContainText('Your mistakes come back here.');
    });
  }

  test('are searched while the Player still thinks, so the verdict needn’t wait', async ({ paired: page, app }) => {
    const ahead: unknown[] = [];
    page.on('websocket', (ws) => ws.on('framesent', (f) => {
      const sent = JSON.parse(String(f.payload)) as { type?: string; position?: string; uci?: string | null };
      if (sent.type === 'chances.ahead') ahead.push([sent.position, sent.uci]);
    }));
    stronger(app);
    await page.goto(`${app.url}/#/puzzles/safe-moves`);
    await page.reload();
    const start = await fenOf(page);
    await expect.poll(() => ahead).toContainEqual([positionKey(start), null]);
    const { uci } = known(start);
    for (const square of [uci.slice(0, 2), uci.slice(2, 4)]) await page.locator(`[data-square="${square}"]`).click();
    await expect.poll(() => ahead).toContainEqual([positionKey(start), uci]);
  });

  test('are other people’s work for the Coach too: only what the Player tried is theirs', async ({ paired: page, app }) => {
    await setUp(page);
    stronger(app);
    await page.goto(`${app.url}/#/puzzles/safe-moves`);
    const { uci } = known(await fenOf(page));
    await tryMove(page, uci);
    await expect(page.getByText('It won’t come back.')).toBeVisible();
    await page.getByRole('textbox', { name: 'Your Why Question' }).fill('How did I end up in this position?');
    await page.keyboard.press('Enter');
    const asked = async () => (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why').map((c) => JSON.parse(c.brief));
    await expect.poll(async () => (await asked()).length).toBe(1);
    expect((await asked())[0]).toMatchObject({ othersMoves: expect.stringMatching(/^\d+\./), recentMoves: expect.not.stringMatching(/\S+ \S+ \S+ \S+/) });
  });

  for (const slow of [false, true]) {
    test(`a double tap on the answer doesn’t skip the verdict${slow ? ', on a slow device either' : ''}`, async ({ paired: page, app }) => {
      await page.setViewportSize({ width: 390, height: 664 });
      await setUp(page);
      await page.goto(`${app.url}/#/puzzles/safe-moves`);
      const box = (await page.getByRole('button', { name: 'None of them' }).boundingBox())!;
      // A device that takes most of a second to draw the verdict: the second tap comes right after it.
      if (slow) await page.evaluate(() => {
        new MutationObserver((_, seen) => {
          if (!document.querySelector('.judged')) return;
          seen.disconnect();
          for (const until = performance.now() + 800; performance.now() < until;);
        }).observe(document.body, { childList: true, subtree: true });
      });
      await page.mouse.dblclick(box.x + box.width * 0.8, box.y + box.height / 2, { delay: 40 });
      await expect(page.getByText(/ right\.$/)).toBeVisible();
      await next(page);
      await expect(page.getByRole('button', { name: 'None of them' })).toBeVisible();
    });
  }

  test.describe('where all three are mistakes', () => {
    const isLost = (p: NewPosition) => !!p.three && list.get(p.position)!.three!.every(losesSomething);
    test.use({ appOptions: { newPositions: newPositions.filter(isLost) } });
    test('the Player sees a move that works, once they have answered', async ({ paired: page, app }) => {
      await setUp(page);
      await page.goto(`${app.url}/#/puzzles/safe-moves`);
      const start = await fenOf(page);
      const { san, uci } = known(start);
      await expect(page.getByRole('button', { name: 'None of them' })).toBeVisible();
      await expect(page.getByText(san, { exact: false })).toHaveCount(0);
      // Tapped as soon as it is there: the board plays the answer to a mistake 0.9 seconds after the verdict,
      // and must not once the Player has chosen another move.
      const tapped = page.waitForFunction((name) => {
        const move = document.querySelector<HTMLElement>(`[aria-label="${name}"] button`);
        move?.click();
        return !!move;
      }, `${san}, a move that works`);
      await page.getByRole('button', { name: 'None of them' }).click();
      await tapped;
      await expect(page.getByText('None of 3 right.')).toBeVisible();
      // Its row is below the three mistakes, a scroll away on a phone.
      await expect(page.getByText(`${san} works here.`)).toBeInViewport({ ratio: 1 });
      await page.waitForTimeout(1_000);
      expect(await fenOf(page)).toBe(playUci(start, uci)!.fenAfter);
    });
  });

  test.describe('where a trap is', () => {
    const position = 'rnb1kb1Q/pp5p/3p2p1/2p5/2P5/3PB3/PP3PqP/RN2K2R w KQ -';
    test.use({ appOptions: { newPositions: newPositions.filter((p) => p.position === position) } });
    test('the answer comes with its own reason first, and the trap’s reason starts with its name', async ({ paired: page, app }) => {
      await setUp(page);
      stronger(app);
      await page.setViewportSize({ width: 390, height: 664 });
      await page.goto(`${app.url}/#/puzzles/safe-moves`);
      await tryMove(page, known(await fenOf(page)).held!.trap.move.uci);
      await page.getByRole('button', { name: 'Show me' }).click();
      await expect(page.getByText('Rf1 stops Black’s threat of Qxh1+')).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('status').filter({ hasText: 'was the move.' })).toContainText(/Rf1 was the move\.\s*Rf1 stops .* most often with Bh6\.\s*Bh6: The rook on h1 was already under attack/);
      // They never played it.
      await expect(page.getByText(/[Yy]ou (went from|were|are still)/)).toHaveCount(0);
    });
  });

  test('ask the Coach about the move that was judged, also with the answer to it on the board', async ({ paired: page, app }) => {
    await setUp(page);
    const prepared: string[] = [];
    const { coach } = app.app.context;
    const prepare = coach.prepare.bind(coach);
    coach.prepare = async (ask, options) => { prepared.push(ask.move!.san); return prepare(ask, options); };
    await page.goto(`${app.url}/#/puzzles/safe-moves`);
    const start = await fenOf(page);
    const three = list.get(start.split(' ').slice(0, 4).join(' '))!.three!;
    const [first] = three;
    // Wrong about the first one only.
    for (const m of three.filter((x) => losesSomething(x) !== (x === first))) await play(page, m.move.uci);
    await page.getByRole('button', { name: /^(Check|None of them)$/ }).click();
    await expect(page.getByText('2 of 3 right.')).toBeVisible();
    await expect.poll(async () => (await fenOf(page)).split(' ')[0]).toBe(playUci(first!.move.fenAfter, first!.replies[0]!)!.fenAfter.split(' ')[0]);
    // The Engine looks at it while the Player reads the verdict, so that the question doesn't wait for that.
    await expect.poll(() => prepared).toEqual([first!.move.san]);
    const box = page.getByRole('textbox', { name: 'Your Why Question' });
    await expect(box).toHaveAttribute('placeholder', new RegExp(`${first!.move.san.replace('+', '\\+')}$`));
    await box.fill('Why was I wrong?');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await app.rows<{ brief: string }>('coach_calls')).map((c) => JSON.parse(c.brief))).toEqual([expect.objectContaining({
      move: expect.objectContaining({ san: first!.move.san }), judged: losesSomething(first!) ? 'no mistake' : 'a mistake',
    })]);
  });

  for (const width of [1280, 390]) {
    test(`at ${width}px, a move they were wrong about on an earlier day too is named, and they are asked why`, async ({ paired: page, app }) => {
      await page.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
      await setUp(page);
      const [found] = newPositions.filter((p) => p.three && list.get(p.position)!.three!.filter(losesSomething).length === 1);
      const three = list.get(found!.position)!.three!;
      const missed = three.find(losesSomething)!.move.san;
      app.app.db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, held, rules, level) VALUES (?, ?, '', NULL, 1, 0, 0, 20, 800)").run(found!.position, new Date(app.clock.now().getTime() - 3 * 86_400_000).toISOString());
      await page.goto(`${app.url}/#/puzzles/safe-moves`);
      const here = async () => (await fenOf(page)).split(' ').slice(0, 4).join(' ');
      // New ones and what came back take turns.
      if ((await here()) !== found!.position) {
        await page.getByRole('button', { name: 'None of them' }).click();
        await next(page);
      }
      await expect.poll(here).toBe(found!.position);
      // Nothing of it before they answer.
      await expect(page.getByText(/ too\.|What makes/)).toHaveCount(0);
      await page.getByRole('button', { name: 'None of them' }).click();
      const says = `You took ${missed} for fine on ${new Date(practiceDay(Date.now(), -3)).toLocaleDateString('en-GB', { weekday: 'long' })} too.`;
      for (const words of [says, 'What makes it look safe?']) await expect(page.getByText(words)).toBeInViewport({ ratio: 1 });
      // The reason is still in view under them.
      await expect(page.locator('.judged p').first()).toBeInViewport({ ratio: 0.2 });
      if (width === 390) await page.getByRole('button', { name: 'Say why' }).click();
      const box = page.getByRole('textbox', { name: 'Your Why Question' });
      await expect(box).toHaveAttribute('placeholder', /looked fine because…$/);
      await box.fill('It looked protected.');
      await page.keyboard.press('Enter');
      await expect.poll(async () => (await app.rows<{ brief: string }>('coach_calls')).map((c) => JSON.parse(c.brief))).toEqual([expect.objectContaining({ judged: 'no mistake', question: 'It looked protected.' })]);
    });
  }

  test('go on without the desktop, which hears of them later', async ({ paired: page, app }) => {
    await setUp(page);
    await page.goto(`${app.url}/#/puzzles/safe-moves`);
    await readyToLeave(page, 21);
    await page.goto(`${app.url}/#/puzzles/safe-moves`);
    const { port } = app.app;
    await app.stop({ keepData: true });
    await page.goto(`${app.url}/#/`);
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await page.goto(`${app.url}/#/puzzles/safe-moves`);
    await expect(source(page)).toBeVisible();
    for (let i = 0; i < 21; i++) {
      await page.getByRole('button', { name: 'None of them' }).click();
      await expect(page.getByText('Saved on this device until your desktop is back.')).toBeVisible();
      await next(page);
    }
    await expect(page.getByText(/^You have tried all that this device keeps\./)).toBeVisible();
    const back = await startVerifyInstance({ dataDir: app.dataDir, port, newPositions });
    try {
      await expect.poll(() => back.app.db.prepare('SELECT level, uci, first, count(*) AS n FROM chance_tries GROUP BY level, uci, first').all(), { timeout: 30_000 }).toEqual([{ level: 800, uci: '', first: 1, n: 21 }]);
    } finally {
      await back.stop({ keepData: true });
    }
  });
});

test.describe('with no games', () => {
  test.use({ seed: 'empty' });
  test('it asks for a game first', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/second-chances`);
    await expect(page.getByRole('link', { name: 'Import your games' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Play a game' })).toBeVisible();
  });
});

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, once the day's positions are done the menu offers a game, until one is played today`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 664 : 568 });
    await twoToTry(app);
    const card = page.getByRole('navigation', { name: 'Main menu' }).getByRole('region', { name: 'Your next game' });
    const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });

    await page.goto(`${app.url}/#/second-chances`);
    await page.reload();
    const start = await fenOf(page);
    await giveUp(page, app);
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await expect.poll(() => fenOf(page)).not.toBe(start);
    await giveUp(page, app);
    await page.getByRole('button', { name: /^Next( position)?$/ }).click();
    await expect(page.getByText(/Nothing left for today/)).toBeVisible();
    await page.goto(`${app.url}/#/`);
    await expect(card).toContainText('Done for today');
    await expect(card).toContainText('About 1200');
    await expect(card.getByRole('link', { name: 'Play a game' })).toBeInViewport({ ratio: 1 });
    await expect(row('Play a game')).toHaveCount(0);
    await expect(row('Lessons')).toContainText('Next: ');
    await expect(row('Second chances')).toContainText('New ones come from the games you play.');

    await card.getByRole('link', { name: 'Play a game' }).click();
    await expect(page.getByRole('radio', { name: 'About 1200' })).toBeChecked();
    await page.getByRole('button', { name: 'Start the Engine Game' }).click();
    await play(page, 'e2e4', 'Engine Game board');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
    await resign(page);
    await page.goto(`${app.url}/#/`);
    await expect(page.getByRole('region', { name: 'Your next Lesson' })).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(row('Play a game')).toBeVisible();
  });
}
