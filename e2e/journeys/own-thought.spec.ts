// On the Player's own Mistake the Ask box invites the one thing only they know: why they chose the move,
// in a Review and once a second chance is over.
// What they say is an ordinary Why Question about that move.
import type { Page } from '@playwright/test';
import { INITIAL_FEN, moveLabel, moveNumberOf, playLine } from '../../packages/shared/src/chess.ts';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { board, coachIdle, expect, fenOf, reviewMade, test } from '../fixtures/app.ts';
import { everyFrame } from '../fixtures/frames.ts';
import { answerTo, tryMove } from '../fixtures/second-chances.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const box = (page: Page) => page.getByRole('textbox', { name: 'Your Why Question' });
const THOUGHT = 'i wanted to attack the queen';

test('the Ask box starts the Player’s sentence on their own Mistake, and their words reach the Coach', async ({ paired: page, app }) => {
  const whyCalls = async () =>
    (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why').map((c) => JSON.parse(c.brief));
  const listed = (name: RegExp) => page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name });
  await page.goto(`${app.url}/#/review/1?view=score`);
  await button(page, 'Start the Review').click();
  // It opens on the costliest key moment, and says so there.
  await expect(page.getByRole('heading', { name: 'Worst moment' })).toBeVisible({ timeout: 90_000 });
  await expect(box(page)).toHaveAttribute('placeholder', 'I played 12. Bg5 because…', { timeout: 90_000 });
  expect(await whyCalls()).toHaveLength(0);

  await box(page).fill(THOUGHT);
  await box(page).press('Enter');
  await coachIdle(page);
  await expect(page.getByLabel('Coach conversation')).toContainText(THOUGHT);
  expect(await whyCalls()).toMatchObject([{ question: THOUGHT, move: { san: 'Bg5', grade: 'Mistake' } }]);

  // Said once is enough: the box goes back to the plain question for whatever comes next.
  await expect(box(page)).toHaveAttribute('placeholder', 'Ask why about 12. Bg5');
  // It is only an invitation: sent empty, the box asks why, as on any move.
  await box(page).press('Enter');
  await coachIdle(page);
  const calls = await whyCalls();
  expect(calls).toHaveLength(2);
  expect(calls[1]).toMatchObject({ move: { san: 'Bg5' } });
  expect(calls[1].question).toBeUndefined();

  // The opponent's moves, and the Player's own that weren't Mistakes, keep the plain question.
  await listed(/^11… Rxf7,/).click();
  await expect(box(page)).toHaveAttribute('placeholder', 'Ask why about 11… Rxf7');
  await listed(/^18\. d5,/).click();
  await expect(box(page)).toHaveAttribute('placeholder', 'Ask why about 18. d5');
  // Another Mistake of theirs is a new invitation.
  await listed(/^11\. Bxf7\+,/).click();
  await expect(box(page)).toHaveAttribute('placeholder', 'I played 11. Bxf7+ because…');
});

for (const phone of [false, true]) {
  test(`a question about another move of the game is answered about that move, which the board then shows${phone ? ', on a phone too' : ''}`, async ({ paired: page, app }) => {
    if (phone) await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app.url}/#/review/1?view=score`);
    await button(page, 'Start the Review').click();
    await reviewMade(page);
    if (phone) await button(page, 'Ask why').click();
    const question = 'Later I played 18. d5. What was wrong with it?';
    await box(page).fill(question);
    await box(page).press('Enter');
    await coachIdle(page);
    const calls = await app.rows<{ job: string; brief: string }>('coach_calls');
    const brief = JSON.parse(calls.filter((c) => c.job === 'why').at(-1)!.brief);
    expect(brief).toMatchObject({ question, move: { san: 'd5' } });
    expect(await fenOf(page)).toBe(brief.fen);
    await expect(page.getByLabel('Coach conversation')).toContainText(question);
    if (phone) await expect(page.getByText('Ask about 18. d5')).toBeVisible();
    else await expect(box(page)).toHaveAttribute('placeholder', 'Ask why about 18. d5');
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

  test('Ask why opens the started sentence, whole, under the move it is about', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/review/1?view=score`);
    await button(page, 'Start the Review').tap();
    await reviewMade(page);
    await expect(page.getByRole('group', { name: 'Key moments' })).toContainText('Moment');
    await button(page, 'Ask why').tap();
    await expect(page.getByText('Ask about 12. Bg5')).toBeVisible();
    await expect(box(page)).toBeFocused();
    await expect(box(page)).toHaveAttribute('placeholder', 'I played it because…');
    // The whole invitation fits the box on the smallest phone.
    const room = await box(page).evaluate((input: HTMLInputElement) => {
      const style = getComputedStyle(input);
      const pen = document.createElement('canvas').getContext('2d')!;
      pen.font = style.font;
      return input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - pen.measureText(input.placeholder).width;
    });
    expect(room).toBeGreaterThanOrEqual(0);
  });
});

for (const width of [1280, 390, 320]) {
  test(`at ${width}px, a second chance that is over asks what the Player's idea was, and the Coach answers it about that move`, async ({ paired: page, app }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : width === 390 ? 844 : 568 });
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const mistake = await answerTo(app, await fenOf(page));
    const asks = page.getByRole('region', { name: 'Second chance' }).getByText(`What was your idea with ${mistake.san}?`);
    const label = moveLabel(mistake.fenBefore, mistake.san);

    // Asked only once the position is over: before that it would give the game's move away.
    await expect(asks).toHaveCount(0);
    await tryMove(page, mistake.candidates[0]!.uci);
    await expect(page.getByText(`${mistake.candidates[0]!.san} works.`)).toBeVisible();
    await expect(asks).toBeVisible();
    if (width === 1280) await expect(box(page)).toHaveAttribute('placeholder', `I played ${label} because…`);
    else {
      await button(page, 'Say why').click();
      await expect(page.getByRole('heading', { name: `What was your idea with ${mistake.san}?` })).toBeVisible();
      await expect(box(page)).toHaveAttribute('placeholder', 'I played it because…');
    }

    // A line the Player steps through is what they would ask about, so the plain question is back.
    if (width === 1280) {
      await button(page, 'Next move').click();
      await expect(asks).toHaveCount(0);
      await expect(box(page)).toHaveAttribute('placeholder', /^Ask why about/);
      await button(page, 'Previous move').click();
    }

    await box(page).fill(THOUGHT);
    await box(page).press('Enter');
    await coachIdle(page);
    const calls = await app.rows<{ job: string; brief: string }>('coach_calls');
    expect(calls.map((c) => [c.job, JSON.parse(c.brief)])).toMatchObject([['why', { question: THOUGHT, move: { san: mistake.san, grade: mistake.grade } }]]);
    // The move they explained is on the board with the answer, and they aren't asked twice.
    expect(await fenOf(page)).toBe(mistake.fenAfter);
    if (width !== 1280) await expect(page.getByRole('heading', { name: `Ask about ${label}` })).toBeVisible();
    await expect(asks).toHaveCount(0);
  });
}

test('a question about the move that works in a second chance keeps that move on the board', async ({ paired: page, app }) => {
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toHaveAccessibleName('Second chance board');
  const mistake = await answerTo(app, await fenOf(page));
  const best = mistake.candidates[0]!;
  await tryMove(page, best.uci);
  await expect(page.getByText(`${best.san} works.`)).toBeVisible();
  const shown = await fenOf(page);
  const question = `What if they take my pawn after ${best.san}?`;
  await box(page).fill(question);
  await box(page).press('Enter');
  await coachIdle(page);
  const calls = await app.rows<{ job: string; brief: string }>('coach_calls');
  expect(JSON.parse(calls.filter((c) => c.job === 'why').at(-1)!.brief)).toMatchObject({
    question, move: { san: best.san },
    // And of the game that the position is from: what was played there came up in what they asked.
    wholeGame: { moves: expect.stringContaining(mistake.san) },
  });
  expect(await fenOf(page)).toBe(shown);
});

test('a question that names the move of the game is about that move, wherever the Player has stepped to', async ({ paired: page, app }) => {
  await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
  await page.goto(`${app.url}/#/second-chances`);
  await expect(board(page)).toHaveAccessibleName('Second chance board');
  const mistake = await answerTo(app, await fenOf(page));
  await tryMove(page, mistake.candidates[0]!.uci);
  await button(page, 'Next move').click();
  const question = `Why is ${mistake.san} bad?`;
  await box(page).fill(question);
  await box(page).press('Enter');
  await coachIdle(page);
  const calls = await app.rows<{ job: string; brief: string }>('coach_calls');
  expect(JSON.parse(calls.filter((c) => c.job === 'why').at(-1)!.brief)).toMatchObject({ question, move: { san: mistake.san } });
  expect(await fenOf(page)).toBe(mistake.fenAfter);
});

for (const [where, by] of [['before', -2], ['after', 2]] as const) {
  test(`in a second chance, a question about a move of the game ${where} it is about that move, which the board then shows`, async ({ paired: page, app }) => {
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const mistake = await answerTo(app, await fenOf(page));
    await tryMove(page, mistake.candidates[0]!.uci);
    await expect(page.getByText(`${mistake.candidates[0]!.san} works.`)).toBeVisible();
    const [game] = await app.rows<{ moves: string }>('games');
    const other = playLine(INITIAL_FEN, game!.moves.split(' '))[mistake.ply - 1 + by]!;
    const ask = async (question: string) => {
      await box(page).fill(question);
      await box(page).press('Enter');
      const last = async () => (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why').at(-1);
      await expect.poll(async () => JSON.parse((await last())?.brief ?? '{}')).toMatchObject({ question, move: { san: other.san } });
      await coachIdle(page);
      expect(await fenOf(page)).toBe(other.fenAfter);
    };
    await ask(`What should I play instead at move ${moveNumberOf(other.fenBefore)}?`);
    // What they ask next is about the same move.
    await ask('And why is that better?');
  });
}

test.describe('with a Coach that writes slowly', () => {
  test.use({ appOptions: { chunkDelayMs: 100 } });
  test('while the Coach looks at another move, the arrows of its last answer are gone, and the question stays where it is', async ({ paired: page, app }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const mistake = await answerTo(app, await fenOf(page));
    await tryMove(page, mistake.candidates[0]!.uci);
    await expect(page.getByText(`${mistake.candidates[0]!.san} works.`)).toBeVisible();
    await page.getByRole('button', { name: /^(Ask|Say) why$/ }).click();
    const n = moveNumberOf(mistake.fenBefore);
    await box(page).fill(`What should I play instead at move ${n - 1}?`);
    await box(page).press('Enter');
    await expect(page.locator('.overlay line').first()).toBeAttached();
    await coachIdle(page);
    await box(page).fill(`And at move ${n + 1}?`);
    const now = () => {
      const said = [...document.querySelectorAll('.log > .entry.from-player')].at(-1);
      const waits = [...document.querySelectorAll('.log > .streaming')].at(-1);
      return said?.textContent?.includes('And at') && waits ? { arrows: document.querySelectorAll('.overlay line').length, top: waits.querySelector('.note') || waits.querySelector('.cursor') && waits.textContent === '' ? Math.round(said.getBoundingClientRect().top) : null } : null;
    };
    const seen = await everyFrame(page, now, async () => {
      await box(page).press('Enter');
      await expect(page.getByText('And at move')).toBeVisible();
      await coachIdle(page);
    });
    const waiting = seen.filter((s) => s !== null);
    expect(waiting.length).toBeGreaterThan(0);
    expect(waiting.map((s) => s.arrows)).toEqual(waiting.map(() => 0));
    expect(new Set(waiting.flatMap((s) => s.top ?? [])).size).toBe(1);
  });

  test('on a small phone, a second question stays whole in view as the keyboard goes', async ({ paired: page, app }) => {
    const small = { width: 375, height: 553 };
    await page.setViewportSize(small);
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    const mistake = await answerTo(app, await fenOf(page));
    await tryMove(page, mistake.candidates[0]!.uci);
    await page.getByRole('button', { name: /^(Ask|Say) why$/ }).click();
    await box(page).fill('Why does it work?');
    await box(page).press('Enter');
    await coachIdle(page);
    const text = 'You could have castled first. That keeps your king safe, and the knight on c3 stays guarded by the pawn on b2. '.repeat(3);
    app.coach.script({ kind: 'reply', reply: { text } });
    await box(page).fill('And what comes next?');
    await box(page).press('Enter');
    await expect(page.locator('.log > .streaming')).toContainText('pawn on b2');
    // The keyboard gives its room back before the board takes it.
    await page.setViewportSize({ ...small, height: 1000 });
    await page.waitForTimeout(100);
    await page.setViewportSize(small);
    /** How far the question begins below the top of the conversation. */
    const below = () => page.locator('.log').evaluate((log) => Math.round([...log.querySelectorAll(':scope > .from-player')].at(-1)!.getBoundingClientRect().top - log.getBoundingClientRect().top));
    await expect.poll(below).toBe(0);
    await coachIdle(page);
    expect(await below()).toBe(0);
    // Read further, it stays there.
    await page.locator('.log').hover();
    await page.mouse.wheel(0, 60);
    await expect.poll(below).toBeLessThan(-10);
    const read = await page.locator('.log').evaluate((log) => log.scrollTop);
    await page.setViewportSize({ ...small, height: 560 });
    await page.waitForTimeout(100);
    expect(await page.locator('.log').evaluate((log) => log.scrollTop)).toBe(read);
  });
});

test.describe('with a game where the Player was winning', () => {
  test.use({ seed: 'empty' });
  test('after Show me, a second chance doesn’t ask what the Player’s idea was', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/games`);
    await page.getByLabel('PGN', { exact: true }).fill('[White "Alex"]\n[Black "Sam"]\n\n1. e4 e5 2. Qh5 Qg5 3. Nf3 Qxh5 0-1');
    await button(page, 'Import PGN').click();
    await page.getByRole('radio', { name: 'White' }).check();
    await button(page, 'Import PGN').click();
    await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible();
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    await tryMove(page, 'h5h7', 'h8h7');
    await button(page, 'Show me').click();
    await expect(page.getByText('Qxg5 was the move.')).toBeVisible();
    // The try was a guess, and the words beside it are about the game's move.
    await expect(page.getByText('What was your idea')).toHaveCount(0);
  });

  test('once the right move is found after a wrong one, the Ask box is about the right one', async ({ paired: page, app }) => {
    const client = await CoachClient.connect(app.url, app.token);
    await client.request('games.importPgn', { pgn: '1. e4 e5 2. Qh5 Qg5 3. Nf3 Qxh5 0-1', playerSide: 'white' });
    client.close();
    await page.goto(`${app.url}/#/second-chances`);
    await expect(board(page)).toHaveAccessibleName('Second chance board');
    await tryMove(page, 'h5h7', 'h8h7');
    await button(page, 'Try again').click();
    // One move has failed, so the answer stays one press away.
    await expect(page.getByText('Play your move first.', { exact: false })).toHaveCount(0);
    await expect(button(page, 'Show me')).toBeInViewport({ ratio: 1 });
    await tryMove(page, 'h5g5');
    await expect(page.getByText('Qxg5 works.')).toBeVisible();
    await expect(page.getByText('What was your idea')).toHaveCount(0);
    await expect(box(page)).toHaveAttribute('placeholder', 'Ask why about 3. Qxg5');
  });

  test('beside the Player’s own way, the best move is named once', async ({ paired: page, app }) => {
    const client = await CoachClient.connect(app.url, app.token);
    await client.request('games.importPgn', { pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. d4 Nxd4 6. Nxe5 d5 7. exd5 Nxd5 8. Nc3 c6 9. Re1 O-O 10. Nxd5 cxd5 11. Bd3 Qf6 12. Ng4 Bxg4 0-1', playerSide: 'white' });
    client.close();
    await page.goto(`${app.url}/#/second-chances`);
    const at = 'r1b2rk1/pp3ppp/5q2/2bpN3/3n4/3B4/PPP2PPP/R1BQR1K1 w - -';
    await expect.poll(async () => (await app.rows<{ position: string }>('second_chances')).map((r) => r.position), { timeout: 30_000 }).toContain(at);
    await page.goto(`${app.url}/#/second-chances?position=${encodeURIComponent(at)}`);
    // Without a reload, a position already on the board stays there.
    await page.reload();
    await tryMove(page, 'c1e3');
    await expect(page.getByText('Be3 works.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Second chance' }).locator('.words')).toContainText(/(?<!c3 )c3 costs Black a move/);
  });
});
