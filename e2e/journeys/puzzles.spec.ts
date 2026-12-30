// Feature map: Puzzles. Solve one, fail another and retry it, and read the attempts back. A Hint
// before Show the solution, the Ask box naming the move, and the phone's one row above the board.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { legalMoves, moveLabel, outcomeOf, piecesOf, playLine, playUci, turnOf, type PlayedMove } from '../../packages/shared/src/chess.ts';
import type { Brief } from '../../packages/shared/src/coach/brief.ts';
import type { CatalogueItem } from '../../packages/shared/src/content/course.ts';
import { decisions, TRACKS, type LessonData } from '../../packages/shared/src/content/lessons.ts';
import { ideaShown, whyItFails } from '../../packages/shared/src/content/idea-puzzles.ts';
import { LEVEL_PUZZLE_RATING, pickPuzzles, type PuzzleFile } from '../../packages/shared/src/content/puzzles.ts';
import { toYou } from '../../packages/web/src/lib/to-you.ts';
import { boxOf, coachIdle, connection, expect, fenOf, openQuestion, play, settled, storedOnDevice, test } from '../fixtures/app.ts';

const load = (file: string) => (JSON.parse(readFileSync(new URL(`../../data/${file}`, import.meta.url), 'utf8')) as PuzzleFile).puzzles;
const puzzles = [...load('puzzles.json'), ...load('theme-puzzles.json')];
const lessons = JSON.parse(readFileSync(new URL('../../data/lessons/index.json', import.meta.url), 'utf8')) as CatalogueItem[];
const readLesson = (id: string) => JSON.parse(readFileSync(new URL(`../../data/lessons/${id}.json`, import.meta.url), 'utf8')) as LessonData;
/** The first Lesson offered after Mixed: the sets come by track, in the Lessons' order. */
const firstSet = TRACKS.flatMap((t) => lessons.filter((l) => l.track === t)).find((l) => puzzles.some((p) => p.lessonId === l.id))!;
const BOARD = 'Puzzle board';

async function current(page: Page, previous?: string) {
  // Exact: the region `No more Puzzles` also has "Puzzle" in its name, and shows until the next Puzzle replaces it.
  const region = page.getByRole('region', { name: 'Puzzle', exact: true });
  await settled(page);
  // Wait for a Puzzle (a new one, after `previous`) before reading its id.
  await expect(region).toHaveAttribute('data-puzzle-id', /.+/);
  if (previous) await expect(region).not.toHaveAttribute('data-puzzle-id', previous);
  const id = await region.getAttribute('data-puzzle-id');
  const puzzle = puzzles.find((p) => p.id === id);
  if (!puzzle) throw new Error(`Puzzle ${id} is not in the data file`);
  // The opponent's set-up move is played for the Player.
  await expect(page.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', (playUci(puzzle.fen, puzzle.moves[0] as string))?.fenAfter ?? '');
  return puzzle;
}

test('solve one Puzzle, then fail a second and retry it', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles/italian-game`);
  await expect(paired.getByRole('heading', { name: 'Italian Game Puzzles' })).toBeVisible();

  const first = await current(paired);
  const region = paired.getByRole('region', { name: 'Puzzle' });
  await expect(region).toContainText(/Find the best move for (White|Black)\./);
  await paired.setViewportSize({ width: 812, height: 320 });
  await expect(paired.getByRole('group', { name: BOARD })).toBeInViewport({ ratio: 1 });
  await expect(paired.getByRole('button', { name: 'Hint' })).toBeInViewport({ ratio: 1 });
  // No Winning Chances bar in a Puzzle: it would give the answer away.
  await expect(paired.getByRole('meter', { name: /^Winning Chances bar/ })).toHaveCount(0);
  await solveStepwise(paired, first.moves);
  await expect(paired.getByText('Solved without a wrong move.')).toBeVisible();
  // A solved Puzzle no longer asks for the move.
  await expect(region).not.toContainText('Find the best move');
  // Why is it the answer? The Coach is told no Winning Chances, as the Puzzle shows none.
  await openQuestion(paired);
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const why = (await app.rows<{ job: string; brief: string }>('coach_calls')).find((c) => c.job === 'why');
  expect(why).toBeDefined();
  expect(JSON.parse(why?.brief ?? '{}')).not.toHaveProperty('winningChances');
  await paired.getByRole('button', { name: 'Close question' }).click();

  await paired.getByRole('button', { name: 'Next Puzzle' }).click();
  const second = await current(paired, first.id);
  expect(second.id).not.toBe(first.id);
  const fen = await fenOf(paired, BOARD);
  const wrong = legalMoves(fen).find((m) => m !== second.moves[1] && !(second.moves.length === 2 && outcomeOf(playUci(fen, m)?.fenAfter ?? fen)?.reason === 'checkmate'));
  await play(paired, wrong as string, BOARD);
  await expect(paired.getByText(/is not the move\. Try again\./)).toBeVisible();
  await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', fen);
  await solveStepwise(paired, second.moves);
  await expect(paired.getByText('Solved after 1 wrong try.')).toBeVisible();

  // The result shows before the desktop has saved it, so wait for the row.
  const attempts = () =>
    app
      .rows<{ puzzle_id: string; opening: string; solved: number; mistakes: number }>('puzzle_attempts')
      .then((rows) => rows.map(({ puzzle_id, opening, solved, mistakes }) => ({ puzzle_id, opening, solved, mistakes })));
  await expect.poll(attempts).toEqual([
    { puzzle_id: first.id, opening: 'italian-game', solved: 1, mistakes: 0 },
    { puzzle_id: second.id, opening: 'italian-game', solved: 0, mistakes: 1 },
  ]);

  // A shown solution says so instead of still asking for the move.
  await paired.getByRole('button', { name: 'Next Puzzle' }).click();
  await current(paired, second.id);
  await showSolution(paired);
  await expect(paired.getByText('The solution is on the board.')).toBeVisible();
  await expect(region).not.toContainText('Find the best move');
});

for (const [width, height] of [[390, 664], [320, 568]] as const) {
  test(`at ${width}x${height}, a wrong move says why it fails, in view and without the Puzzle’s move, until the next one`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/puzzles/italian-game`);
    const puzzle = await current(paired);
    const fen = await fenOf(paired, BOARD);
    const answer = playUci(fen, puzzle.moves[1] as string)!;
    const isMate = (m: string) => outcomeOf(playUci(fen, m)!.fenAfter)?.reason === 'checkmate';
    await play(paired, legalMoves(fen).find((m) => m !== answer.uci && !isMate(m)) as string, BOARD);
    await expect(paired.getByText(/is not the move\. Try again\./)).toBeInViewport({ ratio: 1 });
    const reason = paired.getByText(/best reply is|can take it|plays |can give checkmate|mates in|sound move|In the Engine/);
    await expect(reason).toBeInViewport({ ratio: 1 });
    await expect(paired.getByRole('button', { name: 'Hint' })).toBeInViewport({ ratio: 1 });
    expect((await reason.innerText()).replace(/[+#]/g, '').split(/[\s,.…]+/)).not.toContain(answer.san.replace(/[+#]/g, ''));
    // It stays while the Player looks for a better one, and goes with the next move.
    await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', fen);
    await expect(reason).toBeVisible();
    await solveStepwise(paired, puzzle.moves);
    await expect(paired.getByText('Solved after 1 wrong try.')).toBeVisible();
    await expect(reason).toHaveCount(0);
  });
}

for (const { width, height } of [{ width: 375, height: 553 }, { width: 390, height: 664 }, { width: 1280, height: 800 }]) {
  test(`at ${width}x${height}, the fifth Puzzle says once that it is enough, beside the verdict and before the reason, and Next goes on`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/puzzles/knight-forks`);
    const enough = paired.getByRole('status').getByText(/enough for today/);
    let last: string | undefined;
    for (let i = 1; i <= 6; i++) {
      const puzzle = await current(paired, last);
      last = puzzle.id;
      await expect(enough).toHaveCount(0);
      await solveStepwise(paired, puzzle.moves);
      await expect(paired.getByText('Solved without a wrong move.')).toBeInViewport({ ratio: 1 });
      await expect(enough).toHaveCount(i === 5 ? 1 : 0);
      if (i === 5) {
        await expect(enough).toBeInViewport({ ratio: 1 });
        await expect(paired.getByText(/^A knight fork: /)).toBeInViewport({ ratio: 1 });
      }
      await paired.getByRole('button', { name: 'Next Puzzle' }).click();
    }
  });
}

test('a Theme Lesson has its own Puzzles', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles/forks`);
  await expect(paired.getByRole('heading', { name: 'Forks Puzzles' })).toBeVisible();
  const puzzle = await current(paired);
  expect(puzzle.lessonId).toBe('forks');
  expect(puzzle.themes).toContain('fork');
  await solveStepwise(paired, puzzle.moves);
  await expect(paired.getByText('Solved without a wrong move.')).toBeVisible();
  await expect
    .poll(async () => (await app.rows<{ puzzle_id: string; opening: string }>('puzzle_attempts')).map((r) => [r.puzzle_id, r.opening]))
    .toEqual([[puzzle.id, 'forks']]);
});

for (const [width, height] of [[1280, 800], [390, 664]] as const) {
  test(`at ${width}x${height}, knight forks can be practised alone, and a solved one says and shows what the knight attacked`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/puzzles`);
    await current(paired);
    await paired.getByText('Choose what to practise').click();
    await paired.getByRole('list', { name: 'Themes' }).getByRole('link', { name: /^Knight forks/ }).click();
    await expect(paired.getByRole('heading', { name: 'Knight forks Puzzles' })).toBeVisible();
    await expect(paired).toHaveTitle('Puzzles: Knight forks · OpenChessCoach');
    const region = paired.getByRole('region', { name: 'Puzzle', exact: true });
    let last: string | undefined;
    for (let i = 0; i < 2; i++) {
      const puzzle = await current(paired, last);
      last = puzzle.id;
      expect(puzzle.idea).toBe('knight-fork');
      await expect(region).not.toContainText('A knight fork');
      const { says, attacks } = ideaShown(puzzle)!;
      await solveStepwise(paired, puzzle.moves);
      const words = region.getByText(says, { exact: true });
      await expect(words).toBeInViewport({ ratio: 1 });
      await expect(region.getByRole('link', { name: 'Read the Lesson' })).toBeInViewport({ ratio: 1 });
      await expect(paired.getByRole('button', { name: 'Next Puzzle' })).toBeInViewport({ ratio: 1 });
      // Back at the fork itself, the arrows go from the knight to what it attacks.
      const drawn = paired.locator('line[data-kind="attacks"]');
      await expect(drawn).toHaveCount(0);
      const [, fork] = playLine(puzzle.fen, puzzle.moves);
      await region.getByRole('button', { name: moveLabel(fork!.fenBefore, fork!.san) }).click();
      await expect(drawn).toHaveCount(attacks.length);
      await expect(words).toBeInViewport({ ratio: 1 });
      if (!i) await paired.getByRole('button', { name: 'Next Puzzle' }).click();
    }
    await region.getByRole('link', { name: 'Read the Lesson' }).click();
    await expect(paired).toHaveURL(/#\/lesson\/forks$/);
  });

  test(`at ${width}x${height}, free pieces can be practised alone, and a solved one says what was free`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/puzzles`);
    await current(paired);
    await paired.getByText('Choose what to practise').click();
    await paired.getByRole('list', { name: 'Themes' }).getByRole('link', { name: /^Free pieces/ }).click();
    await expect(paired).toHaveTitle('Puzzles: Free pieces · OpenChessCoach');
    const puzzle = await current(paired);
    const region = paired.getByRole('region', { name: 'Puzzle', exact: true });
    await expect(region).not.toContainText('A free piece');
    await solveStepwise(paired, puzzle.moves);
    await expect(region.getByText(ideaShown(puzzle)!.says, { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(paired.getByRole('button', { name: 'Next Puzzle' })).toBeInViewport({ ratio: 1 });
    await region.getByRole('link', { name: 'Read the Lesson' }).click();
    await expect(paired).toHaveURL(/#\/lesson\/attack-and-defend$/);
  });
}

const FAILING = [
  { set: 'knight-forks', name: 'knight forks', idea: 'knight-fork', someFail: 'Some of these forks fail, so check before you play one.' },
  { set: 'free-pieces', name: 'free pieces', idea: 'free-piece', someFail: 'Some of these pieces aren’t free, so check before you take one.' },
];
for (const { set, name, idea, someFail } of FAILING) for (const [width, height] of [[1280, 800], [390, 664]] as const) {
  test(`at ${width}x${height}, after eight ${name} some fail, and one that does says why`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/puzzles/${set}`);
    const region = paired.getByRole('region', { name: 'Puzzle', exact: true });
    // The way back is to the menu they came from: the Lesson is named once a Puzzle is over.
    await expect(paired.locator('a.back')).toHaveText('Menu');
    const right = pickPuzzles(puzzles.filter((p) => p.idea === idea), LEVEL_PUZZLE_RATING.beginner, { count: 9 }).map((p) => p.id);
    await doneOnDevice(paired, right.slice(0, 7));
    const eighth = await current(paired);
    expect([eighth.idea, eighth.fails]).toEqual([idea, undefined]);
    await expect(region).not.toContainText(someFail);
    await doneOnDevice(paired, right);
    const puzzle = await current(paired);
    await expect(region.getByText(someFail)).toBeInViewport({ ratio: 1 });
    // The same one after a reload.
    await paired.reload();
    expect((await current(paired)).id).toBe(puzzle.id);
    const start = playUci(puzzle.fen, puzzle.moves[0]!)!.fenAfter;
    const says = toYou(whyItFails(puzzle)!, turnOf(start));
    await expect(region).not.toContainText(/A knight fork that fails|Not a free piece/);
    await play(paired, puzzle.fails![0], BOARD);
    await expect(region.getByText(says, { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(region).not.toContainText(playUci(start, puzzle.moves[1]!)!.san);
    await expect(paired.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', start);
    await solveStepwise(paired, puzzle.moves);
    await expect(paired.getByText('Solved after 1 wrong try.')).toBeVisible();
    await expect(region.getByText(says, { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(paired.getByRole('button', { name: 'Next Puzzle' })).toBeInViewport({ ratio: 1 });
    await paired.getByRole('button', { name: 'Next Puzzle' }).click();
    await current(paired, puzzle.id);
    await expect(region.getByText(someFail)).toBeVisible();
  });
}

test('on an iPhone, Next Puzzle shows under the board once the solution is shown', { tag: '@browsers' }, async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles/italian-game`);
  for (const [width, height] of [[402, 714], [440, 790]] as const) {
    await paired.setViewportSize({ width, height });
    await showSolution(paired);
    await expect(paired.getByText('The solution is on the board.')).toBeAttached();
    const next = paired.getByRole('button', { name: 'Next Puzzle' });
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await paired.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
    await next.click();
  }
});

test('a shown Puzzle writes out its solution, and the Player can step through it', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles/italian-game`);
  const puzzle = await current(paired);
  await showSolution(paired);
  await expect(paired.getByText('The solution is on the board.')).toBeVisible();
  const line = playLine(puzzle.fen, puzzle.moves);
  const region = paired.getByRole('region', { name: 'Puzzle' });
  // Numbered as on a scoresheet, from the Puzzle's own move number, one move per button.
  await expect(region.getByRole('group', { name: 'Solution' })).toHaveText(scoresheet(line.slice(1)), { useInnerText: true });
  const boardEl = paired.getByRole('group', { name: BOARD });
  await expect(boardEl).toHaveAttribute('data-fen', line.at(-1)!.fenAfter);
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(boardEl).toHaveAttribute('data-fen', line.at(-1)!.fenBefore);
  // The first position is the Puzzle as it was set, after the opponent's move.
  await paired.getByRole('button', { name: 'First position' }).click();
  await expect(boardEl).toHaveAttribute('data-fen', line[0]!.fenAfter);
  await region.getByRole('button', { name: moveLabel(line[1]!.fenBefore, line[1]!.san) }).click();
  await expect(boardEl).toHaveAttribute('data-fen', line[1]!.fenAfter);
});

test('where the app has no words for a finished Puzzle, the Coach says why its first move works, and nothing before the end', async ({ paired, app }) => {
  // Puzzle JFz6V: 7... Ne3 8. Qe2 Nxc2+, which turns on no idea that the app names.
  // As long as the longest of 70 the real Coach wrote. In Safari on a phone it still fits above the buttons.
  const WORKS = 'Your knight attacks the queen, and she cannot guard everything: it takes on c2 with check next, and then the rook.';
  await paired.setViewportSize({ width: 390, height: 664 });
  await app.script({ kind: 'reply', reply: { text: WORKS } });
  await onlyPuzzle(paired, app.url, 'JFz6V');
  const { fen, moves } = await current(paired);
  const region = paired.getByRole('region', { name: 'Puzzle' });
  const jobs = async () => (await app.rows<{ job: string }>('coach_calls')).map((c) => c.job);
  await play(paired, moves[1]!, BOARD);
  // It is written while they look for the next move, which it would give away.
  await expect.poll(jobs).toEqual(['try']);
  await expect(paired.getByText('Correct! Keep going.')).toBeVisible();
  await expect(region).not.toContainText(WORKS);
  await play(paired, moves[3]!, BOARD);
  await expect(region.getByText(WORKS)).toBeInViewport({ ratio: 1 });
  await expect(paired.locator('.panel-body[data-goes-on]')).toHaveCount(0);
  const [call] = await app.rows<{ brief: string }>('coach_calls');
  expect((JSON.parse(call!.brief) as Brief).move).toMatchObject({ uci: moves[1], grade: 'Best' });
  expect((JSON.parse(call!.brief) as Brief).fen).toBe(playUci(fen, moves[0]!)!.fenAfter);
  // Asked again, the Coach knows what they have read.
  await paired.setViewportSize({ width: 1280, height: 800 });
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const why = (await app.rows<{ job: string; brief: string }>('coach_calls')).find((c) => c.job === 'why');
  expect((JSON.parse(why!.brief) as Brief).shown).toBe(WORKS);
});

test('the solution shown says why it works too, and a mate or an idea the app names needs no Coach', async ({ paired, app }) => {
  const WORKS = 'Your knight attacks the queen, and takes on c2 next.';
  await app.script({ kind: 'reply', reply: { text: WORKS } });
  await onlyPuzzle(paired, app.url, 'JFz6V');
  await current(paired);
  await showSolution(paired);
  await expect(paired.getByRole('region', { name: 'Puzzle' }).getByText(WORKS)).toBeVisible();
  for (const [id, words] of [['3MGM8', null], [puzzles.find((p) => p.idea === 'knight-fork' && !p.fails)!.id, /^A knight fork: /]] as const) {
    await onlyPuzzle(paired, app.url, id);
    await current(paired);
    await showSolution(paired);
    const reason = paired.getByRole('region', { name: 'Puzzle' }).locator('.reason');
    if (words) await expect(reason).toHaveText(words);
    else await expect(reason).toBeEmpty();
  }
  expect(await app.rows('coach_calls')).toHaveLength(1);
});

test('a Why Question after a Puzzle shows the position it explains, with its arrows', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles/italian-game`);
  const puzzle = await current(paired);
  await showSolution(paired);
  await expect(paired.getByText('The solution is on the board.')).toBeVisible();
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const explained = playUci(puzzle.fen, puzzle.moves[0] as string)?.fenAfter ?? '';
  const boardEl = paired.getByRole('group', { name: BOARD });
  await expect(boardEl).toHaveAttribute('data-fen', explained);
  // Every arrow starts on a piece of the position shown.
  const arrows = boardEl.getByRole('img', { name: /^Arrow / });
  await expect(arrows.first()).toBeVisible();
  const occupied = new Set(piecesOf(explained).map((p) => p.square));
  const starts = await arrows.evaluateAll((els) => els.map((e) => /^Arrow (\w\d)/.exec(e.getAttribute('aria-label') ?? '')?.[1] ?? ''));
  for (const from of starts) expect(occupied.has(from)).toBe(true);
});

test('when a Lesson’s Puzzles run out, an offline miss still counts after a successful retry', async ({ paired, app }) => {
  const lessonId = 'two-knights-defence';
  const count = puzzles.filter((p) => p.lessonId === lessonId).length;
  let offline = true;
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    if (offline) void ws.close();
    else ws.connectToServer();
  });
  await paired.goto(`${app.url}/#/puzzles/${lessonId}`);
  await paired.reload(); // The hash change alone would keep the existing socket.
  await expect(connection(paired)).toHaveText(/Desktop offline/);
  const missed: string[] = [];
  for (let i = 0; i < count; i++) {
    const p = await current(paired, missed.at(-1));
    missed.push(p.id);
    await showSolution(paired);
    await expect(paired.getByText('The solution is on the board.')).toBeVisible();
    await paired.getByRole('button', { name: 'Next Puzzle' }).click();
  }
  const done = paired.getByRole('region', { name: 'No more Puzzles' });
  await expect(done).toContainText('You have done every Two Knights Defence Puzzle.');
  await expect(done.getByRole('link', { name: 'Mixed Puzzles' })).toHaveAttribute('href', '#/puzzles');
  await expect.poll(() => storedOnDevice(paired, 'puzzlesUnsent')).toHaveLength(count);
  expect(await app.rows('puzzle_attempts')).toHaveLength(0);
  offline = false;
  await paired.reload();
  await expect.poll(() => storedOnDevice(paired, 'puzzlesUnsent')).toEqual([]);
  await expect.poll(() => storedOnDevice(paired, 'profile')).toMatchObject({ puzzles: { attempted: count, solved: 0 } });
  await done.getByRole('button', { name: `Try ${count} of them again` }).click();
  const again = await current(paired);
  expect(missed).toContain(again.id);
  // Tried again, they are no longer done, so not counted as missed either: the progress line and the choice agree.
  await expect(paired.getByText(`Two Knights Defence: ${count} Puzzles.`)).toBeVisible();
  const { choice, sets } = picker(paired);
  await choice.click();
  await expect(sets.locator('[aria-current="page"]')).toHaveText('Two Knights Defence');
  await choice.click();

  // Solved on its second go, it still counts as missed first time, and as one Puzzle.
  await solveStepwise(paired, again.moves);
  await expect(paired.getByText('Solved without a wrong move.')).toBeVisible();
  // On this device it is done and no longer missed.
  await expect(paired.getByText(`Two Knights Defence: 1 of ${count} done.`)).toBeVisible();
  // Off the missed list on this device, so the desktop has been told.
  await expect.poll(() => storedOnDevice(paired, 'puzzlesMissed')).not.toContain(again.id);
});

test('the Player chooses what to practise: every Lesson mixed, or one Theme, opening or endgame', async ({ paired, app }) => {
  const count = (lessonId: string) => puzzles.filter((p) => p.lessonId === lessonId).length;
  await paired.goto(`${app.url}/#/puzzles`);
  const { choice, sets } = picker(paired);
  // Closed, so the Puzzle comes first; the progress line says how far the Player got.
  await expect(paired.getByText(`Mixed: ${puzzles.length} Puzzles.`)).toBeVisible();
  await expect(sets).toBeHidden();
  await choice.click();
  // Mixed is the default: every Lesson's Puzzles, near the Player's level.
  await expect(sets.locator('[aria-current="page"]')).toHaveText('Mixed');
  // Each Theme, opening and endgame with Puzzles is offered; a Lesson without Puzzles isn't.
  await expect(sets.getByRole('list', { name: 'Themes' }).getByRole('link', { name: /^Pins/ })).toHaveText('Pins');
  await expect(sets.getByRole('list', { name: 'Openings' }).getByRole('link', { name: /^Italian Game/ })).toHaveCount(1);
  await expect(sets.getByRole('list', { name: 'Endgames' }).getByRole('link', { name: /^Rook endgames/ })).toHaveCount(1);
  await expect(sets.getByRole('link', { name: /Mate with king and queen/ })).toHaveCount(0);

  // Choosing Pins serves only Pins Puzzles; the choice closes and keeps focus.
  await sets.getByRole('link', { name: /^Pins/ }).click();
  await expect(paired).toHaveURL(/#\/puzzles\/pins$/);
  await expect(paired.getByRole('heading', { name: 'Pins Puzzles' })).toBeVisible();
  const puzzle = await current(paired);
  expect(puzzle.lessonId).toBe('pins');
  await expect(choice).toBeFocused();
  await expect(sets).toBeHidden();

  // Progress follows the Player: one solved, one shown.
  await solveStepwise(paired, puzzle.moves);
  await expect(paired.getByText('Solved without a wrong move.')).toBeVisible();
  await expect(paired.getByText(`Pins: 1 of ${count('pins')} done.`)).toBeVisible();
  await paired.getByRole('button', { name: 'Next Puzzle' }).click();
  const second = await current(paired, puzzle.id);
  expect(second.lessonId).toBe('pins');
  await showSolution(paired);
  await expect(paired.getByText(`Pins: 2 of ${count('pins')} done (1 to try again).`)).toBeVisible();
  await choice.click();
  await expect(sets.locator('[aria-current="page"]')).toHaveText(`Pins 2 of ${count('pins')} done (1 to try again)`);

  // And back to the mix.
  await sets.getByRole('link', { name: /^Mixed/ }).click();
  await expect(paired).toHaveURL(/#\/puzzles$/);
  await expect(paired.getByRole('heading', { name: 'Puzzles', exact: true })).toBeVisible();
  await current(paired);
  await expect(paired.getByText(`Mixed: 2 done (1 to try again).`)).toBeVisible();

  // On a phone every set's name and progress wraps inside the screen, and the page never scrolls sideways.
  await paired.setViewportSize({ width: 390, height: 844 });
  await choice.click();
  await expect(sets).toBeVisible();
  await expect.poll(() => paired.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const cut = await sets.getByRole('link').evaluateAll((links) =>
    links.filter((a) => a.getBoundingClientRect().right > innerWidth || a.scrollWidth > a.clientWidth).map((a) => a.textContent),
  );
  expect(cut).toEqual([]);
});

test('arrow keys never change the set; following one gives focus back to the choice', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles`);
  const { choice, sets } = picker(paired);
  const first = await current(paired);
  // Open the choice from the keyboard and arrow down from a set: that only scrolls.
  await choice.focus();
  await paired.keyboard.press('ArrowDown');
  await paired.keyboard.press('Enter');
  await expect(sets).toBeVisible();
  await paired.keyboard.press('Tab');
  await expect(sets.getByRole('link', { name: /^Mixed/ })).toBeFocused();
  await paired.keyboard.press('Tab');
  await expect(sets.getByRole('link', { name: /^Safe moves/ })).toBeFocused();
  await paired.keyboard.press('Tab');
  const set = sets.getByRole('link', { name: new RegExp(`^${firstSet.name}`) });
  await expect(set).toBeFocused();
  await paired.keyboard.press('ArrowDown');
  // Nothing to wait for if it holds: give a wrong change of set the time to happen.
  await paired.waitForTimeout(500);
  await expect(paired).toHaveURL(/#\/puzzles$/);
  await expect(paired.getByRole('region', { name: 'Puzzle', exact: true })).toHaveAttribute('data-puzzle-id', first.id);
  await expect(set).toBeFocused();

  // Enter follows the set; its screen gives focus back to the choice, so the next key works.
  await paired.keyboard.press('Enter');
  await expect(paired).toHaveURL(new RegExp(`#/puzzles/${firstSet.id}$`));
  await expect(paired.getByRole('heading', { name: `${firstSet.name} Puzzles` })).toBeVisible();
  expect((await current(paired)).lessonId).toBe(firstSet.id);
  await expect(choice).toBeFocused();
  await paired.keyboard.press('Enter');
  await paired.keyboard.press('Tab');
  await expect(sets.getByRole('link', { name: /^Mixed/ })).toBeFocused();
  await paired.keyboard.press('Enter');
  await expect(paired).toHaveURL(/#\/puzzles$/);
  await expect(paired.getByRole('heading', { name: 'Puzzles', exact: true })).toBeVisible();
  await expect(choice).toBeFocused();
});

test('the Mixed choice counts only the Puzzles in the data', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles`);
  await current(paired);
  // Ids this device kept from an older Puzzle file, which no longer has them.
  await paired.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('ai-chess-coach', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(['retired-1', 'retired-2'], 'puzzlesDone');
          tx.objectStore('kv').put(['retired-2'], 'puzzlesMissed');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await paired.reload();
  await current(paired);
  await expect(paired.getByText(`Mixed: ${puzzles.length} Puzzles.`)).toBeVisible();
  const { choice, sets } = picker(paired);
  await choice.click();
  await expect(sets.getByRole('link', { name: /^Mixed/ })).toHaveText('Mixed');
});

test('a link to a Lesson without Puzzles, or to none, serves every Lesson’s Puzzles and says so', async ({ paired, app }) => {
  for (const [link, name] of [
    ['queen-mate', 'Mate with king and queen'],
    ['no-such-lesson', 'that link'],
  ]) {
    await paired.goto(`${app.url}/#/puzzles/${link}`);
    await expect(paired.getByRole('note')).toHaveText(`There are no Puzzles for ${name}, so these are mixed.`);
    await expect(paired.getByRole('heading', { name: 'Puzzles', exact: true })).toBeVisible();
    await expect(paired).toHaveTitle('Puzzles · OpenChessCoach');
    await current(paired);
    await expect(paired.getByText(`Mixed: ${puzzles.length} Puzzles.`)).toBeVisible();
    const { choice, sets } = picker(paired);
    await choice.click();
    await expect(sets.locator('[aria-current="page"]')).toHaveText('Mixed');
  }
});

test('a Puzzle offers a Hint before Show the solution, naming no move and without a Coach call', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles/italian-game`);
  const puzzle = await current(paired);
  const line = playLine(puzzle.fen, puzzle.moves);
  const set = line[0]!.fenAfter;
  const answer = line[1]!;
  const boardEl = paired.getByRole('group', { name: BOARD });
  const ask = paired.getByLabel('Your Why Question');
  // A Hint first: Show the solution comes only after it, and no Ask box while the answer is still to find.
  const hint = paired.getByRole('button', { name: 'Hint', exact: true });
  await expect(hint).toBeVisible();
  await expect(paired.getByRole('button', { name: 'Show the solution' })).toHaveCount(0);
  await expect(ask).toHaveCount(0);
  await hint.click();
  // The Hint names and draws no move: not the answer's, nor any other.
  const text = await paired.getByText(/^Hint · /).innerText();
  for (const m of legalMoves(set)) expect(text).not.toContain(playUci(set, m)!.san);
  await expect(boardEl.getByRole('img', { name: /^Arrow / })).toHaveCount(0);
  expect(await app.rows('coach_calls')).toEqual([]);
  await expect(ask).toHaveCount(0);

  // The same button now shows the solution.
  const show = paired.getByRole('button', { name: 'Show the solution' });
  await expect(show).toBeFocused();
  await show.click();
  await expect(paired.getByText('The solution is on the board.')).toBeVisible();
  await expect.poll(async () => (await app.rows<{ solved: number }>('puzzle_attempts')).map((r) => r.solved)).toEqual([0]);

  // The Ask box names the move a Why Question asks about: the solution's first move.
  await expect(ask).toHaveAttribute('placeholder', `Ask why about ${moveLabel(answer.fenBefore, answer.san)}`);
  await paired.setViewportSize({ width: 1280, height: 800 });
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const why = (await app.rows<{ job: string; brief: string }>('coach_calls')).find((c) => c.job === 'why');
  expect((JSON.parse(why!.brief) as Brief).move?.uci).toBe(answer.uci);
  // In the Player's own variation, the move on the board.
  await paired.getByRole('button', { name: 'First position' }).click();
  const other = legalMoves(set).find((m) => m !== answer.uci)!;
  await play(paired, other, BOARD);
  const tried = playUci(set, other)!;
  await expect(ask).toHaveAttribute('placeholder', `Ask why about ${moveLabel(tried.fenBefore, tried.san)}`);
});

test('a Puzzle of several moves offers a Hint again for each move to find', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles/italian-game`);
  let puzzle = await current(paired);
  // The first Italian Game Puzzle with more than one move to find.
  while (puzzle.moves.length < 4) {
    await showSolution(paired);
    await paired.getByRole('button', { name: 'Next Puzzle' }).click();
    puzzle = await current(paired, puzzle.id);
  }
  await paired.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(paired.getByRole('button', { name: 'Show the solution' })).toBeEnabled();
  await solveStepwise(paired, puzzle.moves.slice(0, 3));
  await expect(paired.getByRole('button', { name: 'Hint', exact: true })).toBeEnabled();
  await expect(paired.getByRole('button', { name: 'Show the solution' })).toHaveCount(0);
});

test('a capture that only looks like a trade: the Hint asks where taking back allows mate, and the solved Puzzle names it', async ({ paired, app }) => {
  const only = puzzles.find((p) => p.id === '71emT')!;
  await onlyPuzzle(paired, app.url, only.id);
  expect((await current(paired)).id).toBe(only.id);
  await solveStepwise(paired, only.moves.slice(0, -1));
  await paired.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(paired.getByText('Hint · You can take one of White’s pieces, and to take back would allow checkmate. Which one?')).toBeVisible();
  await solveStepwise(paired, only.moves.slice(-2));
  await expect(paired.getByText('Solved with a Hint.')).toBeVisible();
  await expect(paired.getByText('If White takes back, Qh2 is checkmate.')).toBeVisible();
});

test('a Puzzle solved with a Hint isn’t counted as solved alone, and can be tried again', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles/italian-game`);
  const puzzle = await current(paired);
  await paired.getByRole('button', { name: 'Hint', exact: true }).click();
  // The Hint still counts after a reload.
  await paired.reload();
  expect((await current(paired)).id).toBe(puzzle.id);
  await solveStepwise(paired, puzzle.moves);
  await expect(paired.getByText('Solved with a Hint.')).toBeVisible();
  await expect.poll(() => app.rows('puzzle_attempts')).toMatchObject([{ puzzle_id: puzzle.id, solved: 0, mistakes: 0 }]);
  await expect(picker(paired).choice.locator('xpath=ancestor::*[contains(@class, "picker")]')).toContainText('(1 to try again)');
  // The next one, found without help, counts as before.
  await paired.getByRole('button', { name: 'Next Puzzle' }).click();
  await solveStepwise(paired, (await current(paired, puzzle.id)).moves);
  await expect(paired.getByText('Solved without a wrong move.')).toBeVisible();
  await expect.poll(async () => (await app.rows<{ solved: number }>('puzzle_attempts')).map((r) => r.solved)).toEqual([0, 1]);
});

test('on a phone the progress line shares the choice’s row, so the board starts right under it', { tag: '@browsers' }, async ({ paired, app }) => {
  const board = paired.getByRole('group', { name: BOARD });
  const { choice } = picker(paired);
  const progress = paired.locator('#puzzle-progress');
  // Every Lesson's Puzzles, the default, the Lesson with the longest name, and the Italian Game once a
  // Puzzle is missed ("Italian Game: 1 of 28 done (1 to try again).", which took a row of its own on main).
  for (const route of ['#/puzzles', '#/puzzles/rook-endgames', '#/puzzles/italian-game']) {
    await paired.goto(`${app.url}/${route}`);
    const first = await current(paired);
    if (route.endsWith('italian-game')) {
      await showSolution(paired);
      await paired.getByRole('button', { name: 'Next Puzzle' }).click();
      await current(paired, first.id);
      await expect(progress).toHaveText(/1 of \d+ done \(1 to try again\)\./);
    }
    // In the app's font and in a wider one, as on GitHub's runner, where the count once overflowed.
    for (const font of [null, WIDE_FONT]) {
      await useFont(paired, font);
      for (const [width, height] of [[402, 714], [440, 790], [390, 844], [390, 664]] as const) {
        const where = `${route} at ${width}×${height}${font ? ' in a wide font' : ''}`;
        await paired.setViewportSize({ width, height });
        await expect(progress).toBeVisible();
        const [c, p, b] = [await boxOf(choice), await boxOf(progress), await boxOf(board)];
        // One row: the progress line's middle is inside the choice's box, and the board starts under that row.
        expect(p.y + p.height / 2, where).toBeGreaterThan(c.y);
        expect(p.y + p.height / 2, where).toBeLessThan(c.y + c.height);
        expect(b.y - (c.y + c.height), where).toBeLessThan(12);
        expect(b.y, where).toBeLessThanOrEqual(144);
        // The choice keeps its tap target.
        expect(c.height, where).toBeGreaterThanOrEqual(44);
        // The count shows whole, and the page never scrolls sideways.
        await expect(progress).toHaveText(/\d+ (of \d+ done|Puzzles)/);
        expect(await progress.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), where).toBe(true);
        // With headroom: each of its phrases leaves a fifth of the slot, so a longer count or a wider font still fits.
        const { slot, phrases } = await progress.evaluate((el) => ({ slot: el.clientWidth, phrases: [...el.querySelectorAll('.phrase')].map((s) => s.getBoundingClientRect().width) }));
        expect(phrases.length, where).toBeGreaterThan(0);
        expect(Math.max(...phrases) / slot, where).toBeLessThanOrEqual(0.8);
        expect(await paired.evaluate(() => document.documentElement.scrollWidth), where).toBe(width);
        // The set's name, which the progress line leaves out, shows whole in the heading, within the header line's row.
        const heading = paired.getByRole('heading', { level: 1 });
        expect(await heading.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1), where).toBe(true);
        expect((await paired.locator('header.frame-head').boundingBox())!.height, where).toBeLessThanOrEqual(44);
      }
    }
    await useFont(paired, null);
  }
});

test('a Hint makes room for the solution on a phone', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 375, height: 667 });
  await paired.goto(`${app.url}/#/puzzles/italian-game`);
  await current(paired);
  await paired.getByRole('button', { name: 'Hint', exact: true }).click();
  const clue = paired.getByText(/^Hint · /);
  await expect(clue).toBeInViewport();
  await paired.getByRole('button', { name: 'Show the solution' }).click();
  await expect(paired.getByText('The solution is on the board.')).toBeVisible();
  await expect(clue).toHaveCount(0);
  // The row scrolls to the move on the board, which is the solution's last.
  await expect(paired.getByRole('group', { name: 'Solution' }).locator('[aria-current="step"]')).toBeInViewport({ ratio: 1 });
});

test('another mate on the last move: the Ask box and the Why Question both take the move on the board', async ({ paired, app }) => {
  // Puzzle zwIo0 (Discovered check): 30. fxe8=Q# is the solution, and fxe8=R# mates too.
  await onlyPuzzle(paired, app.url, 'zwIo0');
  const puzzle = await current(paired);
  const set = playUci(puzzle.fen, puzzle.moves[0] as string)!.fenAfter;
  await play(paired, 'f7e8r', BOARD);
  await expect(paired.getByText('Solved without a wrong move.')).toBeVisible();
  const mine = playUci(set, 'f7e8r')!;
  expect(mine.san).toBe('fxe8=R#');
  const ask = paired.getByLabel('Your Why Question');
  await expect(ask).toHaveAttribute('placeholder', `Ask why about ${moveLabel(set, mine.san)}`);
  await paired.setViewportSize({ width: 1280, height: 800 });
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const why = (await app.rows<{ job: string; brief: string }>('coach_calls')).find((c) => c.job === 'why');
  expect((JSON.parse(why!.brief) as Brief).move?.uci).toBe('f7e8r');
});

test('on a phone the Ask box fits the longest move it can name, in Puzzles and in Lessons', async ({ paired, app }) => {
  const short = (fenBefore: string, san: string) => `Why ${moveLabel(fenBefore, san)}?`;
  const puzzleLabels = puzzles.map((p) => playLine(p.fen, p.moves)[1]!).map((m) => short(m.fenBefore, m.san));
  const lessonLabels = lessons.flatMap((l) => decisions(readLesson(l.id)).map((d) => short(d.node.fen, d.node.mainSan)));
  const longest = (labels: string[]) => [...labels].sort((a, b) => b.length - a.length).slice(0, 12);
  const labels = [...longest(puzzleLabels), ...longest(lessonLabels)];
  expect(labels).toContain('Why 30. fxe8=Q#?');
  /** How much room the box leaves beside each label, in its own font. */
  const rooms = (texts: string[]) =>
    paired.getByRole('textbox', { name: 'Your Why Question' }).evaluate((el: HTMLInputElement, all: string[]) => {
      const style = getComputedStyle(el);
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) throw new Error('No canvas');
      ctx.font = style.font;
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { size: parseFloat(style.fontSize), cut: all.filter((t) => ctx.measureText(t).width > room) };
    }, texts);
  let last: string | undefined;
  for (const [width, height] of [[390, 664], [402, 714], [440, 790], [390, 844]] as const) {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/puzzles/italian-game`);
    // Next Puzzle leaves the solved one up for a moment: wait for the new one.
    const puzzle = await current(paired, last);
    last = puzzle.id;
    await showSolution(paired);
    const answer = playLine(puzzle.fen, puzzle.moves)[1]!;
    await openQuestion(paired);
    await expect(paired.getByLabel('Your Why Question')).toHaveAttribute('placeholder', short(answer.fenBefore, answer.san));
    // 16 px, so iOS doesn't zoom in, and every label whole.
    expect(await rooms(labels), `${width}×${height}`).toEqual({ size: 16, cut: [] });
    await paired.getByRole('button', { name: 'Close question' }).click();
    await paired.getByRole('button', { name: 'Next Puzzle' }).click();
  }
  // A Lesson's box, after the Player's move.
  await paired.setViewportSize({ width: 390, height: 664 });
  await paired.goto(`${app.url}/#/lesson/italian-game`);
  await paired.getByRole('button', { name: 'Start the Lesson' }).click();
  await play(paired, 'e2e4', 'Italian Game Lesson board');
  await coachIdle(paired);
  await openQuestion(paired);
  await expect(paired.getByLabel('Your Why Question')).toHaveAttribute('placeholder', 'Why 1. e4?');
  expect(await rooms(labels)).toEqual({ size: 16, cut: [] });
});

/** Opens a Puzzle's Lesson with every other Puzzle of it done on this device, so `id` comes next. */
async function onlyPuzzle(page: Page, url: string, id: string): Promise<void> {
  const lessonId = puzzles.find((p) => p.id === id)!.lessonId;
  const others = puzzles.filter((p) => p.lessonId === lessonId && p.id !== id).map((p) => p.id);
  await page.goto(`${url}/#/puzzles/${lessonId}`);
  await doneOnDevice(page, others);
}

/** Every Puzzle in `ids` is done on this device, each without a wrong move. */
async function doneOnDevice(page: Page, ids: readonly string[]): Promise<void> {
  await current(page);
  await page.evaluate(
    (done) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('ai-chess-coach', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(done, 'puzzlesDone');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    [...ids],
  );
  await page.reload();
}

/** Shows a Puzzle's solution: a Hint first, then the same button shows the solution. */
async function showSolution(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await page.getByRole('button', { name: 'Show the solution' }).click();
}

/** The choice of what to practise: a disclosure holding a link per set. */
function picker(page: Page) {
  return { choice: page.getByText('Choose what to practise', { exact: true }), sets: page.getByRole('navigation', { name: 'Puzzles to practise' }) };
}

test('a new device picks its first Puzzle for who plays, even if it loses the desktop as soon as it connects', async ({ page, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  await desktop.request('profile.update', { level: 'club' });
  await desktop.close();
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    // The desktop hears nothing after the first message, as when the connection drops there.
    ws.onMessage((m) => {
      if ((JSON.parse(String(m)) as { type: string }).type === 'hello') server.send(m);
    });
  });
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(page)).toHaveText(/Desktop connected/);
  await page.goto(`${app.url}/#/puzzles`);
  expect(Math.abs((await current(page)).rating - LEVEL_PUZZLE_RATING.club)).toBeLessThan(200);
});

/** A line as a scoresheet writes it: "13… Bxb2+ 14. Kxb2 Rxd1". */
function scoresheet(moves: PlayedMove[]): string {
  return moves.map((m, i) => (i === 0 || turnOf(m.fenBefore) === 'white' ? moveLabel(m.fenBefore, m.san) : m.san)).join(' ');
}

/** Plays the Player's moves, waiting for each opponent reply by watching the position change. */
async function solveStepwise(page: Page, moves: string[]): Promise<void> {
  for (let i = 1; i < moves.length; i += 2) {
    const before = await fenOf(page, BOARD);
    const mine = playUci(before, moves[i] as string);
    if (!mine) throw new Error(`Puzzle move ${moves[i]} is not legal in ${before}`);
    await play(page, moves[i] as string, BOARD);
    const reply = moves[i + 1];
    const expected = reply ? playUci(mine.fenAfter, reply)?.fenAfter : mine.fenAfter;
    await expect(page.getByRole('group', { name: BOARD })).toHaveAttribute('data-fen', expected ?? '');
  }
}

/** A wider fallback font, like the ones on GitHub's runner, where the app's font names none that is installed. */
const WIDE_FONT = '"DejaVu Sans", Verdana, sans-serif';

/** Shows the page in a font, or back in the app's own with null. */
async function useFont(page: Page, font: string | null): Promise<void> {
  await page.evaluate((f) => {
    document.getElementById('journey-font')?.remove();
    if (!f) return;
    const style = Object.assign(document.createElement('style'), { id: 'journey-font', textContent: `* { font-family: ${f} !important; }` });
    document.head.append(style);
  }, font);
}
