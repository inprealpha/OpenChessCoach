import type { Page } from '@playwright/test';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { playLine } from '@chess-coach/shared/chess';
import { SAMPLE_GAME_PGN } from '@chess-coach/shared/sample-game';
import type { PracticeQuestion } from '@chess-coach/shared/coach/types';
import { importPgn, importSample, importSiteGame } from '../../packages/backend/src/games.ts';
import { updateProfile } from '../../packages/backend/src/profile.ts';
import { board, coachIdle, connection, expect, fenOf, launchAfterRefusal, play, square, storedOnDevice, test, type AppFixture } from '../fixtures/app.ts';
import { card, idsFor } from '../../packages/web/src/reasoning/positions.ts';
import { readRecord, today } from '../../packages/web/src/reasoning/practice.ts';

const key = 'reasoning-practice';
const path = '/#/test-my-reasoning';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const why = (page: Page) => page.getByRole('textbox', { name: 'Your Why Question' });
const other = 'Could another piece take?';
const questions = ['Only the king could take.', 'The king had to take.', 'The king had to move.', 'I could take back at once.'];
const sample = parseSinglePgn(SAMPLE_GAME_PGN);
const line = playLine(sample.startFen, sample.moves);

async function review(page: Page, app: AppFixture, gameId = 1) {
  await page.goto(app.url + '/#/review/' + gameId);
  await button(page, 'Start the Review').click();
  await expect(page.getByRole('region', { name: 'Key moments' })).toBeVisible({ timeout: 90_000 });
  await expect(button(page, 'Test my reasoning')).toBeVisible();
}

async function ask(page: Page, words: string) {
  await why(page).fill(words);
  await button(page, 'Ask the Coach why').click();
  await coachIdle(page);
}

async function record(page: Page) {
  const row = await storedOnDevice(page, key) as { data?: unknown } | null;
  return readRecord(row?.data);
}

async function keep(page: Page) {
  await button(page, 'For another day').click();
  await expect(page.getByText(/Anyone using this browser/)).toBeVisible();
  await button(page, 'Save here').click();
  await expect(button(page, 'Forget this record')).toBeVisible();
}

async function forget(page: Page) {
  await button(page, 'Forget this record').click();
  await button(page, 'Yes, forget').click();
  await expect(page.getByText('Question and answers forgotten.')).toBeVisible();
}

async function currentBoard(page: Page, q: PracticeQuestion = 'other') {
  await expect(button(page, 'Show me')).toBeVisible();
  const fen = await fenOf(page, 'Practice board');
  const ids = [...idsFor(q, 'practice'), ...idsFor(q, 'bank'), ...idsFor(q, 'reserve')];
  const position = ids.map(card).find(c => c.fen === fen);
  if (!position) throw Error('The board does not belong to this question');
  return position;
}

test('a player who moved focus during loading can immediately return to Review', async ({ paired: page, app }) => {
  await review(page, app);
  // Tab can reach the header while the local practice record is still
  // opening. Take focus on insertion so this also covers fast devices.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const back = document.querySelector<HTMLButtonElement>('.tr-mast > button');
      if (!back) return;
      observer.disconnect();
      back.focus();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  const enter = button(page, 'Test my reasoning');
  await enter.press('Enter');
  await expect(button(page, questions[2]!)).toBeVisible();
  await expect(button(page, 'Review')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(enter).toBeFocused();

  await enter.press('Enter');
  await expect(page.getByRole('heading', { name: 'What did you count on?' })).toBeFocused();
});

test('four different claims about 11. Bxf7+, an unspoiled attempt, replay and a return to the same Review', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await review(page, app);
  const initial = await app.rows('reviews');
  const calls = await app.rows('coach_calls');
  const fen = await fenOf(page);
  await why(page).fill('My unsent follow-up');
  await button(page, 'Test my reasoning').press('Enter');
  await expect(page).toHaveTitle('Test my reasoning · OpenChessCoach');
  for (const claim of questions) await expect(button(page, claim)).toBeVisible();
  // A Player can have an idea we didn't list. Picking up a piece or
  // explicitly choosing to play both sides must not invent an answer.
  await play(page, 'f8f7');
  await expect(board(page)).toHaveAttribute('data-fen', line[21]!.fenAfter);
  await expect(page.getByText(/This line won’t go in your record/)).toBeVisible();
  await play(page, 'f3g5');
  await button(page, 'Take back').click();
  await expect(board(page)).toHaveAttribute('data-fen', line[21]!.fenAfter);
  await button(page, 'Back to questions').click();
  await button(page, /Something else.*Play both sides/).press('Enter');
  await expect(button(page, 'Take back')).toBeDisabled();
  await play(page, 'g8f7');
  await expect(square(page, 'f7')).toHaveAccessibleName(/black king/);
  await button(page, 'Back to questions').click();
  await expect(board(page)).toHaveAttribute('data-fen', line[20]!.fenAfter);
  expect(await record(page)).toBeUndefined();
  await expect(page.locator('.tr-study')).not.toContainText('Rxf7');
  await button(page, questions[0]!).press('Enter');
  await expect(board(page)).toHaveAttribute('data-fen', line[20]!.fenAfter);
  await expect(page.getByText('Black to play')).toBeVisible();
  await expect(page.getByRole('heading', { name: /besides the king/ })).toBeFocused();
  await square(page, 'f8').press('Enter');
  await expect(board(page).locator('.dest, [id^=dest-], .highlight')).toHaveCount(0);
  await expect(page.locator('.tr-study')).not.toContainText('Rxf7');
  await page.keyboard.press('ArrowUp');
  await expect(square(page, 'f7')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByText('You showed the move')).toBeVisible();
  await expect(board(page)).toHaveAttribute('data-fen', line[21]!.fenAfter);
  await expect(page.getByRole('heading', { name: 'Rxf7 takes the bishop on f7.' })).toBeVisible();
  await expect(page.getByText('The rook from f8 answered the check. The king stayed on g8.')).toBeVisible();
  await button(page, /^Start /).click();
  await expect(square(page, 'f8')).toHaveClass(/highlight/);
  await expect(square(page, 'f7')).toHaveClass(/highlight/);
  await button(page, /^Rxf7/).click();
  await expect(page.getByRole('heading', { name: 'Rxf7 takes the bishop on f7.' })).toBeVisible();
  await play(page, 'f3g5');
  await expect(page.getByRole('heading', { name: 'Your line' })).toBeVisible();
  const variation = await fenOf(page);
  await page.keyboard.press('f');
  await expect(board(page)).toHaveAttribute('data-orientation', 'white');
  await button(page, 'Record').click();
  await expect(page.getByRole('heading', { name: 'No question saved' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(board(page)).toHaveAttribute('data-fen', variation);
  await expect(board(page)).toHaveAttribute('data-orientation', 'white');
  await button(page, 'Back to answer').click();
  await expect(board(page)).toHaveAttribute('data-fen', line[21]!.fenAfter);
  await button(page, 'Change question').click();
  await button(page, questions[0]!).click();
  await play(page, 'g8h8');
  await expect(page.getByText(/Kh8 is legal and leaves the bishop/)).toBeVisible();
  await expect(board(page)).toHaveAttribute('data-fen', line[20]!.fenAfter);
  await button(page, 'Change question').click();
  await button(page, questions[1]!).click();
  await expect(page.getByRole('heading', { name: /besides Kxf7/ })).toBeVisible();
  await play(page, 'g8h8');
  await expect(page.getByText('You showed the move')).toBeVisible();
  await expect(page.getByText(/Kh8 gives another way/)).toBeVisible();
  await button(page, 'Change question').click();
  await button(page, questions[2]!).click();
  await play(page, 'g8h8');
  await expect(page.getByText(/Kh8 is legal, but the king moved/)).toBeVisible();
  await button(page, 'Change question').click();
  await button(page, questions[3]!).click();
  await expect(board(page)).toHaveAttribute('data-fen', line[21]!.fenAfter);
  await expect(page.getByText('White to play')).toBeVisible();
  await button(page, 'No such move').click();
  await expect(page.getByText('You ruled it out')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No immediate recapture.' })).toBeVisible();
  await button(page, 'For another day').click();
  await button(page, 'Cancel').click();
  await button(page, 'Review').click();
  await expect(button(page, 'Test my reasoning')).toBeFocused();
  await expect(why(page)).toHaveValue('My unsent follow-up');
  expect(await fenOf(page)).toBe(fen);
  expect(await storedOnDevice(page, key)).toBeNull();
  await page.getByRole('tab', { name: 'Moves' }).click();
  const moves = page.getByRole('list', { name: 'Moves' });
  await moves.getByRole('button', { name: 'Move 11… Rxf7, Best' }).click();
  await expect(button(page, 'Test my reasoning')).toHaveCount(0);
  await moves.getByRole('button', { name: 'Move 5. d4, Best' }).click();
  await button(page, 'Test my reasoning').click();
  await expect(page.locator('.tr-row')).toHaveText([questions[3]!, /Something else.*Play both sides/]);
  await button(page, questions[3]!).click();
  await play(page, 'd1d4');
  await expect(page.getByText('You showed the move')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Qxd4 takes the pawn on d4.' })).toBeVisible();
  await expect(page.getByText('After exd4, the queen could take straight back from d1.')).toBeVisible();
  await expect(page.locator('.tr-study')).not.toContainText('You can take back now');
  await page.goBack();
  await expect(moves).toBeVisible();
  await expect(board(page)).toHaveAttribute('data-fen', line[8]!.fenAfter);
  expect(await app.rows('reviews')).toEqual(initial);
  expect(await app.rows('coach_calls')).toEqual(calls);
});

test('a game capture and a different line can give opposite answers to the same question', async ({ paired: page, app }) => {
  const pgn = '[White "Pilot"]\n[Black "Cedar"]\n\n1. e4 e5 2. Bc4 Nc6 3. Nf3 Bc5 4. c3 Nf6 5. d4 Nxe4 6. dxc5 Nxc5 1/2-1/2';
  const { game } = importPgn(app.app.db, app.clock, pgn, 'white');
  await page.goto(app.url + '/#/review/' + game.id);
  await button(page, 'Start the Review').click();
  await page.getByRole('tab', { name: 'Moves' }).click({ timeout: 90_000 });
  await button(page, /^Move 5\. d4/).click();
  await button(page, 'Test my reasoning').press('Enter');
  await button(page, questions[3]!).click();
  await expect(button(page, /After 5… Nxe4, position source/)).toBeVisible();
  await expect(page.getByText('In this game', { exact: true })).toBeVisible();
  await button(page, 'No such move').click();
  await expect(page.getByText('You ruled it out')).toBeVisible();
  await button(page, 'Review').press('Enter');
  await expect(button(page, 'Test my reasoning')).toBeFocused();

  // The Why answer can intentionally ask about the other capture.
  await app.script({ kind: 'reply', reply: {
    text: 'What if the pawn had taken instead?', practiceQuestion: 'take',
  } });
  await ask(page, 'Could I take back if the pawn took instead?');
  await button(page, /Could I take back at once/).click();
  await expect(page.getByText('Another line', { exact: true })).toBeVisible();
  await button(page, /After 5… exd4, position source/).click();
  await expect(page.getByRole('dialog')).toContainText('A possible line from your Review.');
  await button(page, 'Back to the board').click();
  await play(page, 'd1d4');
  await expect(page.getByText('You showed the move')).toBeVisible();
  expect(await storedOnDevice(page, key)).toBeNull();
});

test('a friend’s saved Review stays outside personal practice after relinking or unlinking', async ({ paired: page, app }) => {
  const { db } = app.app;
  const link = async (username: string | null) => {
    const { ratingSource } = updateProfile(db, { rating: username ? { site: 'lichess', username, rating: 1150 } : null });
    await page.reload();
    await expect.poll(() => storedOnDevice(page, 'profile')).toMatchObject({ ratingSource });
  };
  const moment = button(page, 'Show moment: move 11. Bxf7+, Mistake');
  const reflection = page.getByText('Ask about this move', { exact: true });
  const checkFriend = async () => {
    await expect(moment).toHaveAttribute('aria-expanded', 'true', { timeout: 90_000 });
    await expect(button(page, 'Test my reasoning')).toHaveCount(0);
    await expect(reflection).toHaveCount(0);
    await expect(why(page)).toBeVisible();
  };
  await link('Eve');
  importSiteGame(db, app.clock, 'lichess', 'friend', sample, 'bijean', SAMPLE_GAME_PGN);
  await page.goto(app.url + '/#/review/2');
  await button(page, 'Start the Review').click();
  await checkFriend();
  const saved = await app.rows('reviews');
  expect(saved).toMatchObject([{ game_id: 2, counted: 0 }]);
  for (const username of ['bijean', null]) {
    await link(username);
    await moment.click();
    await checkFriend();
  }
  expect(await app.rows('reviews')).toEqual(saved);

  // The same moves in the Player's own Imported Game still offer both choices.
  await review(page, app);
  await expect(reflection).toBeVisible();
});

test('the sample Review teaches the position without personal prompts', async ({ paired: page, app }) => {
  const { game } = importSample(app.app.db, app.clock);
  await review(page, app, game.id);
  expect(await app.rows('reviews')).toMatchObject([{ game_id: game.id, counted: 0 }]);
  await expect(page.getByText('Ask about this move', { exact: true })).toHaveCount(0);
  await button(page, 'Test my reasoning').click();
  await expect(button(page, questions[0]!)).toBeVisible();
});

test('offer a guarded question only for typed words, allow declining or changing it and keep the words out of practice', async ({ paired: page, app }) => {
  await review(page, app);
  const count = async () => (await app.rows<{ job: string }>('coach_calls')).filter(c => c.job === 'why').length;
  const text = 'The rook on f8 can take the bishop.';
  const words = 'Private thought about f7. I thought only the king could take.';
  const suggestion = button(page, /Coach’s question/);
  const suggest = () => app.script({ kind: 'reply', reply: { text, practiceQuestion: 'other' } });
  await suggest();
  await page.getByText('Ask about this move', { exact: true }).click();
  await button(page, 'Did I attack too soon?').click();
  await coachIdle(page);
  expect(await count()).toBe(1);
  await expect(suggestion).toHaveCount(0);
  await suggest();
  await ask(page, words);
  expect(await count()).toBe(2);
  await expect(suggestion).toContainText(other);
  await button(page, 'Skip').click();
  await expect(suggestion).toHaveCount(0);
  await expect(button(page, 'Test my reasoning')).toBeFocused();
  expect(await storedOnDevice(page, key)).toBeNull();
  await suggest();
  await ask(page, words);
  await suggestion.click();
  await expect(page.getByRole('heading', { name: /besides the king/ })).toBeVisible();
  await button(page, 'Change question').click();
  await expect(button(page, /Only the king could take.*Coach’s pick/)).toBeVisible();
  await button(page, questions[1]!).click();
  await button(page, 'Show me').click();
  await keep(page);
  expect(await count()).toBe(3);
  const practice = await storedOnDevice(page, key);
  expect(practice).toEqual({ revision: expect.any(String), data: { question: 'exceptKing', since: expect.any(Number), visits: [] } });
  expect(JSON.stringify(practice)).not.toMatch(/Private thought|Bxf7|game|weakness|practiceQuestion/i);
  await button(page, 'Review').click();
  await expect(why(page)).toBeVisible();
  // A moment shows the position before its move. The first step plays that
  // same move. Only the second leaves the move the Coach answered about.
  await button(page, 'Next move').click();
  await expect(board(page)).toHaveAttribute('data-fen', line[20]!.fenAfter);
  await button(page, 'Next move').click();
  await expect(board(page)).toHaveAttribute('data-fen', line[21]!.fenAfter);
  await expect(suggestion).toHaveCount(0);
  await button(page, 'Previous move').click();
  await expect(suggestion).toHaveCount(0);
  expect(await count()).toBe(3);
});

test('missing or invalid model output and an unavailable Coach leave a direct choice', async ({ paired: page, app }) => {
  await review(page, app);
  for (const reply of [
    { text: 'Look again at f7.' },
    { text: 'Look at the check.', practiceQuestion: 'untrusted' as PracticeQuestion },
  ]) {
    await app.script({ kind: 'reply', reply });
    await ask(page, 'Could someone else capture?');
    await expect(page.getByLabel('Coach conversation')).toContainText(reply.text);
    await expect(button(page, /Coach’s question/)).toHaveCount(0);
    await expect(button(page, 'Test my reasoning')).toBeVisible();
  }
  await app.script({ kind: 'unavailable' });
  await ask(page, 'Could the king stay there?');
  await expect(button(page, /Coach’s question/)).toHaveCount(0);
  const before = await app.rows('coach_calls');
  await button(page, 'Test my reasoning').click();
  await button(page, questions[2]!).click();
  await play(page, 'f8f7');
  await expect(page.getByText('You showed the move')).toBeVisible();
  expect(await app.rows('coach_calls')).toEqual(before);
  expect(await storedOnDevice(page, key)).toBeNull();
});

test('the record needs consent, distinguishes first answers and reserves unseen boards for later days', async ({ paired: page, app }) => {
  const date = (day: number) => new Date(2027, 0, day, 12);
  await page.clock.setFixedTime(date(11));
  await page.goto(app.url + '/#/learn');
  const entry = page.getByRole('link', { name: /^Test my reasoning/ });
  await entry.click();
  await button(page, other).click();
  const visits: { id: string; day: number; answer: string }[] = [];
  for (let i = 0; i < 4; ++i) {
    const c = await currentBoard(page);
    expect(c.set).toBe(i < 2 ? 'practice' : 'bank');
    expect(visits.some(v => v.id === c.id)).toBe(false);
    const answer = i < 2 ? (c.witnesses[0]?.uci ?? 'none') : c.explains ?? 'help';
    visits.push({ id: c.id, day: today(date(11)), answer });
    if (answer === 'none') await button(page, 'No such move').click();
    else if (answer === 'help') await button(page, 'Show me').click();
    else await play(page, answer);
    await expect(page.getByRole('group', { name: 'Show on the board' })).toBeVisible();
    if (c.explains) {
      expect(await fenOf(page)).toBe(c.fen);
      await expect(page.getByText(/expose White’s king on e1 to Black’s queen on e7/)).toBeVisible();
      for (const sq of ['e4', 'e1', 'e7', 'f2']) await expect(square(page, sq)).toHaveClass(/highlight/);
      await expect(button(page, /^Nxf2/)).toHaveCount(0);
    }
    if (i === 1) {
      await button(page, 'For another day').click();
      await expect(page.getByText('Found Nxf7')).toBeVisible();
      await expect(page.getByText('Correctly ruled it out')).toBeVisible();
      await expect(page.getByText('Knight on e5', { exact: true })).toBeVisible();
      await expect(page.getByText('Pawn on e5', { exact: true })).toBeVisible();
      await button(page, 'Cancel').click();
      expect(await storedOnDevice(page, key)).toBeNull();
      await keep(page);
      await expect(button(page, 'Try a fresh board')).toHaveCount(0);
      await button(page, 'Back').click();
    }
    if (i < 3) await button(page, 'Another board').click();
  }
  await expect(button(page, 'Another board')).toHaveCount(0);
  await button(page, 'Record').click();
  await expect(page.getByText('Asked for help')).toBeVisible();
  await expect(page.getByText('Tried e4 to f2 · illegal')).toBeVisible();
  expect(await record(page)).toEqual({ question: 'other', since: today(date(11)), visits });
  await page.clock.setFixedTime(date(12));
  await page.getByRole('link', { name: 'Learn', exact: true }).click();
  await expect(entry).toContainText('You saved a question for another day');
  await entry.click();
  await expect(page.getByText(/You chose this question for another day/)).toBeVisible();
  await button(page, 'Try a fresh board').click();
  const fresh = await currentBoard(page);
  expect(fresh.set).toBe('reserve');
  expect(visits.some(v => v.id === fresh.id)).toBe(false);
  await button(page, 'Record').click();
  await expect(page.getByText('Still thinking')).toBeVisible();
  await expect(button(page, /Try a fresh board|Practise now/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Opened without an answer')).toBeVisible();
  await expect(button(page, 'Try a fresh board')).toHaveCount(0);
  expect((await record(page))?.visits.at(-1)).toEqual({ id: fresh.id, day: today(date(12)) });
  const beforeReplay = await storedOnDevice(page, key);
  await button(page, /Try again.*Opened without an answer/).press('Enter');
  expect((await currentBoard(page)).id).toBe(fresh.id);
  await expect(page.getByText(/You’ve opened this board before/)).toBeVisible();
  await button(page, 'Show me').click();
  await expect(page.getByText('Answer shown')).toBeVisible();
  await button(page, 'Record').click();
  await expect(page.getByText('Opened without an answer')).toBeVisible();
  await button(page, /Try again.*Asked for help/).first().click();
  await button(page, 'No such move').click();
  await expect(button(page, 'No such move')).toHaveCount(0);
  expect(await storedOnDevice(page, key)).toEqual(beforeReplay);
  await page.clock.setFixedTime(date(13));
  await page.reload();
  await button(page, 'Try a fresh board').click();
  const last = await currentBoard(page);
  expect(last.set).toBe('reserve');
  expect(last.id).not.toBe(fresh.id);
  await button(page, 'Show me').click();
  await expect(page.getByText('Answer shown')).toBeVisible();
  await button(page, 'Record').click();
  await expect(page.getByText(/both return positions/)).toBeVisible();
  expect((await record(page))?.visits).toHaveLength(6);
  await button(page, 'Forget this record').click();
  await button(page, 'Cancel').click();
  expect((await record(page))?.visits).toHaveLength(6);
  await forget(page);
  expect(await storedOnDevice(page, key)).toEqual({ revision: expect.any(String) });
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('a clock rollback preserves unopened returns and Learn and Record update across midnight', async ({ paired: page, app }) => {
  const date = (day: number) => new Date(2026, 10, day, 23, 59);
  const fresh = button(page, 'Try a fresh board');
  const entry = page.getByRole('link', { name: /^Test my reasoning/ });
  await page.clock.install({ time: date(9) });
  await page.goto(app.url + path);
  await button(page, other).click();
  await button(page, 'Show me').click();
  await keep(page);
  const saved = await storedOnDevice(page, key);
  await page.clock.setSystemTime(date(8));
  await page.reload();
  await expect(page.getByText(/Look in Learn on 10 Nov 2026/)).toBeVisible();
  await expect(fresh).toHaveCount(0);

  await page.clock.setSystemTime(date(9));
  await page.getByRole('link', { name: 'Learn', exact: true }).click();
  await expect(entry).toContainText('Open the question you saved here');
  await page.clock.fastForward('01:01');
  await expect(entry).toContainText('Try it now on a fresh board');
  await entry.click();
  await expect(fresh).toBeVisible();
  expect(await storedOnDevice(page, key)).toEqual(saved);
  await fresh.click();
  const first = await currentBoard(page);
  expect(first.set).toBe('reserve');
  const opened = await storedOnDevice(page, key);

  await page.clock.setSystemTime(date(9));
  await page.reload();
  await expect(page.getByText(/Look in Learn on 11 Nov 2026/)).toBeVisible();
  await expect(fresh).toHaveCount(0);
  await page.clock.setSystemTime(date(10));
  await page.reload();
  await expect(page.getByText(/Look in Learn tomorrow/)).toBeVisible();
  await page.clock.fastForward('01:01');
  await expect(fresh).toBeVisible();
  expect(await storedOnDevice(page, key)).toEqual(opened);
  await fresh.click();
  const last = await currentBoard(page);
  expect(last.set).toBe('reserve');
  expect(last.id).not.toBe(first.id);
});

test('replacement is explicit, and a stale tab cannot resurrect the forgotten record', async ({ paired: page, app }) => {
  await page.goto(app.url + path);
  await button(page, other).click();
  await button(page, 'Show me').click();
  await keep(page);
  const first = await record(page);
  await button(page, 'Back').click();
  await button(page, 'Change question').click();
  await button(page, 'Could the king stay put?').click();
  await button(page, 'No such move').click();
  await button(page, 'For another day').click();
  await expect(page.getByText(/This will delete “Could another piece take/)).toBeVisible();
  await button(page, 'Cancel').click();
  expect(await record(page)).toEqual(first);
  await button(page, 'For another day').click();
  await button(page, 'Replace here').click();
  await expect(button(page, 'Practise now')).toBeVisible();
  expect(await record(page)).toMatchObject({ question: 'stay', visits: [{ answer: 'none' }] });
  await button(page, 'Practise now').click();
  await currentBoard(page, 'stay');
  const otherTab = await page.context().newPage();
  await otherTab.goto(app.url + path);
  await forget(otherTab);
  // A suspended tab may not have had a focus or visibility event yet.
  if (await button(page, 'Show me').isVisible()) await button(page, 'Show me').click();
  await expect(page.getByRole('alert')).toContainText('This tab can’t save changes');
  await expect(page.getByText('First answers')).toHaveCount(0);
  await button(page, 'Continue without saving').click();
  await button(page, other).click();
  await button(page, 'Show me').click();
  await expect(button(page, 'Another board')).toBeVisible();
  await expect(button(page, 'For another day')).toHaveCount(0);
  expect(await storedOnDevice(otherTab, key)).toEqual({ revision: expect.any(String) });
  await otherTab.close();
});

test('denied local storage leaves every question playable without claiming to save', async ({ paired: page, app }) => {
  await page.addInitScript(() => Object.defineProperty(globalThis, 'indexedDB', { get: () => { throw Error('denied'); } }));
  await page.goto(app.url + path);
  await page.reload();
  await expect(page.getByText(/Practising without saving/)).toBeVisible();
  await button(page, other).click();
  await button(page, 'No such move').click();
  await expect(button(page, 'Another board')).toBeVisible();
  await expect(button(page, 'For another day')).toHaveCount(0);
  await button(page, 'Record').click();
  await expect(page.getByRole('heading', { name: 'Practising without saving' })).toBeVisible();
  await button(page, 'Back').click();
  await button(page, 'Another board').click();
  await currentBoard(page);
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('an unreadable record is never shown or replaced without confirmation', async ({ paired: page, app }) => {
  await page.evaluate(k => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('ai-chess-coach', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ revision: 'old', data: { question: 'other', since: 1, visits: [], text: 'private words' } }, k);
      tx.oncomplete = () => resolve();
    };
  }), key);
  await page.goto(app.url + path);
  await expect(page.getByRole('alert')).toContainText('couldn’t read');
  await expect(page.locator('body')).not.toContainText('private words');
  await button(page, 'Forget this record').click();
  await button(page, 'Cancel').click();
  expect(await storedOnDevice(page, key)).toMatchObject({ data: { text: 'private words' } });
  await forget(page);
  expect(await storedOnDevice(page, key)).toEqual({ revision: expect.any(String) });
});

async function checkPieces(page: Page) {
  const artwork = board(page).locator('.piece image').first();
  const loaded = await artwork.evaluate(async el => {
    const image = new Image();
    image.src = el.getAttribute('href')!;
    await image.decode();
    return image.naturalWidth;
  });
  expect(loaded).toBeGreaterThan(0);
}

test.describe('phone with visible browser controls', () => {
  test.use({ hasTouch: true, viewport: { width: 393, height: 659 } });

  test('the board, question, first attempt, reason and next action are usable while offline', async ({ paired: page, app }) => {
    await page.goto(app.url + '/#/learn');
    const entry = page.getByRole('link', { name: /^Test my reasoning/ });
    await expect(entry).toBeVisible();
    // Disconnect the desktop after the app has cached its shell. WebKit’s
    // emulated offline mode can block a service worker’s own cached images.
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null);
    expect(await app.rows('coach_calls')).toEqual([]);
    await app.stop({ keepData: true });
    await expect(connection(page)).toHaveText(/Desktop offline/);
    await entry.tap();
    await button(page, other).tap();
    const c = await currentBoard(page);
    await checkPieces(page);
    const sizes = [[393, 659], [390, 844], [320, 568], [375, 548], [568, 320], [844, 390]] as const;
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      // WebKit rounds the intersection of a fractional-width grid column
      // to device pixels. Measure the full text box within the note.
      const heading = page.getByRole('heading', { name: c.text });
      await expect(heading).toBeInViewport();
      expect(await heading.evaluate(el => {
        const box = el.getBoundingClientRect();
        const panel = el.parentElement!.getBoundingClientRect();
        return box.top >= panel.top && box.bottom <= panel.bottom && box.left >= panel.left && box.right <= panel.right;
      })).toBe(true);
      if (height > 500) await expect(page.getByText(/“Show me” counts as help/)).toBeInViewport({ ratio: 1 });
      await expect(button(page, 'No such move')).toBeInViewport({ ratio: 1 });
      await expect(button(page, 'Show me')).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await square(page, 'e5').tap();
    await expect(board(page).locator('.dest, .highlight')).toHaveCount(0);
    await square(page, 'f7').tap();
    if (c.witnesses.length) {
      await expect(page.getByText('The knight from e5 answered the check. The king stayed on e8.')).toBeVisible();
      await button(page, /Bxf7\+ Start/).tap();
    }
    await expect(page.getByText(c.why, { exact: false })).toBeVisible();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const note = page.locator('.tr-note');
      await note.evaluate(node => node.scrollTo(0, node.scrollHeight));
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      await expect(button(page, 'Another board')).toBeInViewport({ ratio: 1 });
      await expect(button(page, 'For another day')).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.setViewportSize({ width: 393, height: 659 });
    await button(page, 'Another board').tap();
    const next = await currentBoard(page);
    expect(next.id).not.toBe(c.id);
    await button(page, 'No such move').tap();
    await keep(page);
    expect((await record(page))?.visits.map(v => v.id)).toEqual([c.id, next.id]);
    await page.getByRole('link', { name: 'Learn', exact: true }).tap();
    await expect(entry).toContainText('Open the question you saved here');
    const reopened = await page.context().newPage();
    await reopened.goto(app.url + path);
    await button(reopened, 'Practise now').tap();
    await expect(button(reopened, 'Show me')).toBeVisible();
    await expect(board(reopened)).toBeInViewport({ ratio: 1 });
    await checkPieces(reopened);
    await reopened.close();
  });

  test('an offered question keeps the board visible, returns to the same moment and allows skipping', async ({ paired: page, app }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await review(page, app);
    const fen = await fenOf(page);
    await app.script({ kind: 'reply', reply: {
      text: 'Checking the king forces a reply. There might be a way to answer without moving the king.',
      practiceQuestion: 'stay',
    } });
    await ask(page, 'I thought check would force the king out. How can Black keep the king safe?');
    const offer = button(page, /Coach’s question/);
    await expect(offer).toBeInViewport({ ratio: 1 });
    await expect(why(page)).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Previous move')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Next move')).toBeInViewport({ ratio: 1 });
    await offer.tap();
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await button(page, 'Change question').tap();
    await expect(button(page, /Only the king could take/)).toBeInViewport({ ratio: 1 });
    await expect(button(page, questions[3]!)).toBeInViewport({ ratio: 1 });
    await button(page, questions[0]!).tap();
    await square(page, 'g8').tap();
    await square(page, 'h8').tap();
    await expect(page.getByText('You tried Kh8')).toBeVisible();
    const moves = page.getByRole('group', { name: 'Show on the board' });
    await expect(moves.getByRole('button')).toHaveCount(4);
    await expect(button(page, 'Bxf7+ Start')).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'Kh8 Yours').tap();
    await expect(square(page, 'h8')).toHaveAccessibleName(/Black king/i);
    await button(page, 'Rxf7 Game').tap();
    await expect(board(page)).toHaveAttribute('data-fen', line[21]!.fenAfter);
    await expect(button(page, 'Bg5 Game')).toBeVisible();
    await button(page, 'Bxf7+ Start').tap();
    await expect(board(page)).toHaveAttribute('data-fen', line[20]!.fenAfter);
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await button(page, 'Review').tap();
    await expect(board(page)).toHaveAttribute('data-fen', fen);
    await expect(button(page, 'Skip')).toBeInViewport({ ratio: 1 });
    await expect(why(page)).toBeInViewport({ ratio: 1 });
    await button(page, 'Skip').tap();
    await expect(offer).toHaveCount(0);
    await expect(button(page, 'Test my reasoning')).toBeVisible();
    expect(await storedOnDevice(page, key)).toBeNull();
  });
});

test('a delayed Why answer cannot attach its suggestion to a different move', async ({ paired: page, app }) => {
  await review(page, app);
  await app.script({ kind: 'reply', reply: { text: 'That was a check.', practiceQuestion: 'other' } });
  const original = app.coach.ask.bind(app.coach);
  let resume = () => {};
  const paused = new Promise<void>(resolve => resume = resolve);
  let waiting = false;
  app.coach.ask = async (...args) => {
    waiting = true;
    await paused;
    return original(...args);
  };
  try {
    await why(page).fill('I thought only the king could take the bishop.');
    await button(page, 'Ask the Coach why').click();
    await expect.poll(() => waiting).toBe(true);
    await page.getByRole('tab', { name: 'Moves' }).click();
    await button(page, 'Move 5. d4, Best').click();
    await expect(board(page)).toHaveAttribute('data-fen', line[8]!.fenAfter);
  } finally {
    resume();
  }
  await coachIdle(page);
  await expect(button(page, /Coach’s question/)).toHaveCount(0);
  await button(page, 'Move 11. Bxf7+, Mistake').click();
  await expect(button(page, /Coach’s question/)).toHaveCount(0);
  await button(page, 'Test my reasoning').click();
  await expect(page.getByText('Coach’s pick')).toHaveCount(0);
  expect(await storedOnDevice(page, key)).toBeNull();
});

test('a transaction aborted after a successful request is never described as saved', async ({ paired: page, app }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, k?: IDBValidKey) {
      const request = put.call(this, value, k);
      if (k === 'reasoning-practice') request.onsuccess = () => this.transaction.abort();
      return request;
    };
  });
  await page.goto(app.url + path);
  await page.reload();
  await button(page, other).click();
  await button(page, 'Show me').click();
  await button(page, 'For another day').click();
  await button(page, 'Save here').click();
  await expect(page.getByRole('alert')).toContainText('This tab can’t save changes');
  await expect(button(page, 'Forget this record')).toHaveCount(0);
  expect(await storedOnDevice(page, key)).toBeNull();
  await button(page, 'Continue without saving').click();
  await expect(page.getByText(/Practising without saving/)).toBeVisible();
});

test('a new pairing clears the question and prevents the old tab from showing it again', async ({ paired: page, app }) => {
  await page.goto(app.url + path);
  await button(page, other).click();
  await button(page, 'Show me').click();
  await keep(page);
  await button(page, 'Back').click();
  const saved = await storedOnDevice(page, key);
  const fresh = await page.context().newPage();
  await fresh.goto(app.url + '/#pair=' + app.code);
  await expect(fresh.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  expect(await storedOnDevice(fresh, key)).toEqual(saved);
  await fresh.goto('about:blank');
  await launchAfterRefusal(fresh, app);
  await expect(fresh.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  expect(await storedOnDevice(fresh, key)).toBeNull();
  if (await button(page, 'Record').isVisible()) await button(page, 'Record').click();
  await expect(page.getByRole('alert')).toContainText('pairing may have changed');
  const started = await page.evaluate(() => performance.timeOrigin);
  await button(page, 'Reload record').click();
  await expect(page.getByRole('heading', { name: 'Practising without saving' })).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(started);
  await fresh.goto(app.url + path);
  await button(fresh, 'Record').click();
  await expect(fresh.getByRole('heading', { name: 'No question saved' })).toBeVisible();
  await fresh.close();
});
