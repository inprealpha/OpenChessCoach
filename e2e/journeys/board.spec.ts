// Feature map: Board and Engine, Why Question. The Engine judges and the Coach explains.
// In verify mode the Engine is deterministic, and the browser and the desktop run the same build.
import type { Locator, Page } from '@playwright/test';
import type { GradedMove } from '../../packages/shared/src/analysis.ts';
import { INITIAL_FEN, playUci } from '../../packages/shared/src/chess.ts';
import type { Analysis } from '../../packages/shared/src/engine.ts';
import { parseSinglePgn } from '../../packages/shared/src/pgn.ts';
import { engineLineView } from '../../packages/shared/src/engine-lines.ts';
import { RATING_FOR_LEVEL } from '../../packages/shared/src/opponent.ts';
import { game, PGN_FIXTURES } from '../../packages/shared/test/golden.ts';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { startVerifyInstance, VERIFY_ENGINE } from '../../packages/backend/src/verify/instance.ts';
import { board, coachIdle, coachPanel, connection, expect, fenOf, play, resign, setUpBoard, square, test } from '../fixtures/app.ts';

const MOVES = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'b2b4'];

/** New board, which asks first when the board has moves (`asks`): the Player says yes. */
async function newBoard(page: Page, asks = true): Promise<void> {
  // On a phone it is in the menu.
  const phone = page.viewportSize()!.width <= 820;
  if (phone) await page.getByRole('button', { name: 'Board options' }).click();
  await page.getByRole(phone ? 'menuitem' : 'button', { name: 'New board' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Clear this board?' });
  if (asks) await dialog.getByRole('button', { name: 'Yes, a new board' }).click();
  else await expect(dialog).toHaveCount(0);
}

/** The threat arrows on the board, by accessible name. */
function threatArrows(page: Page) {
  return page.getByRole('img', { name: /^Threat: / });
}

/** Plays the moves on the free board with Threat on and returns each Move Grade, the threat, the final Engine lines and the Winning Chances bar. */
async function playAndRead(page: Page, url: string): Promise<{ grades: string[]; threat: string; lines: string[]; bar: string }> {
  await page.goto(`${url}/#/board`);
  await page.getByRole('button', { name: 'Threat' }).click();
  for (const uci of MOVES) await play(page, uci);
  // After 4.b4 the pawn attacks the bishop on c5: the threat White would carry out if it were White's move.
  await expect(threatArrows(page)).toHaveCount(1);
  const threat = (await threatArrows(page).getAttribute('aria-label')) ?? '';
  const moves = page.getByRole('list', { name: 'Moves' }).getByRole('button');
  await expect(moves).toHaveCount(MOVES.length);
  for (let i = 0; i < MOVES.length; i++) await expect(moves.nth(i)).toHaveAccessibleName(/, (Best|Good|Inaccuracy|Mistake|Blunder)$/);
  const grades = await moves.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
  await page.getByRole('tab', { name: 'Lines' }).click();
  // Lines 2 to 5 are behind More lines.
  await page.getByRole('button', { name: /^More lines/ }).click();
  const section = page.getByRole('region', { name: 'Engine lines' });
  await expect(section.getByText('Depth 10')).toBeVisible();
  const lines = await section.getByRole('listitem').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
  // Black is to move: the lines and the bar both give White's Winning Chances, the same as line 1's (#52).
  const white = Number(/White’s winning chances: (\d+)%/.exec(lines[0] ?? '')?.[1]);
  const bar = chancesBar(page);
  await expect(bar).toHaveAccessibleName(`Winning Chances bar: White’s winning chances: ${white}%`);
  return { grades, threat, lines, bar: (await bar.getAttribute('aria-label')) ?? '' };
}

test('the Engine grades every move, and finds the threat, the same way on every run', async ({ paired, app, browser }) => {
  const first = await playAndRead(paired, app.url);
  expect(first.lines).toHaveLength(5);
  expect(first.threat).toBe('Threat: White threatens bxc5 (b4 to c5)');
  expect(first.bar).toBe('Winning Chances bar: White’s winning chances: 48%');

  const second = await startVerifyInstance();
  try {
    const page = await browser.newPage();
    await page.goto(`${second.url}/#pair=${second.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    const again = await playAndRead(page, second.url);
    expect(again).toEqual(first);
    await page.close();
  } finally {
    await second.stop();
  }
});

/** The Engine lines the board shows for its position: the depth, and each line's move, evaluation and continuation. */
async function shownLines(page: Page): Promise<{ depth: string; lines: string[] }> {
  const section = page.getByRole('region', { name: 'Engine lines' });
  const depth = (await section.getByText(/^Depth \d+$/).allTextContents()).join();
  const lines = await section.getByRole('listitem').evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label') ?? ''} | ${(e as HTMLElement).innerText.replace(/\s+/g, ' ').trim()}`));
  return { depth, lines };
}

/** The same lines as the board would show them, from the desktop Engine's analysis. */
function asShown(analysis: Analysis): { depth: string; lines: string[] } {
  return {
    depth: `Depth ${analysis.depth}`,
    lines: analysis.lines.map((line, i) => {
      const { moves, chances } = engineLineView(analysis.fen, line, RATING_FOR_LEVEL.casual);
      return `Engine line ${i + 1}: ${moves[0]?.label ?? ''}, ${chances.text}, ${chances.evaluation} | ${[chances.short, chances.evaluation, ...moves.map((m) => m.label)].join(' ')}`;
    }),
  };
}

test('the browser Engine shows the same lines as the desktop Engine for golden positions', async ({ paired, app }) => {
  // A real Lichess game from the golden fixtures, checked at the start, mid-opening with Black to
  // move, after castling, and after a pawn break (one Engine build in both places).
  const golden = game('iinnkv77');
  const checkpoints = [0, 7, 16, 23];
  const desktop = await CoachClient.connect(app.url, app.token);
  try {
    await paired.goto(`${app.url}/#/board`);
    await paired.getByRole('tab', { name: 'Lines' }).click();
    // Lines 2 to 5 are behind More lines.
    await paired.getByRole('button', { name: /^More lines/ }).click();
    let played = 0;
    for (const ply of checkpoints) {
      for (; played < ply; played++) await play(paired, (golden.moves[played] as GradedMove).uci);
      const fen = (golden.moves[ply] as GradedMove).fenBefore;
      expect(await fenOf(paired)).toBe(fen);
      const expected = asShown(await desktop.request('engine.analyse', { fen }));
      // Compare final analyses only: the board also shows shallower lines while the Engine thinks.
      expect(expected.depth).toBe(`Depth ${VERIFY_ENGINE.depth}`);
      expect(expected.lines).toHaveLength(VERIFY_ENGINE.multiPv);
      await expect.poll(() => shownLines(paired), { message: `Engine lines after ply ${ply}` }).toEqual(expected);
    }
  } finally {
    await desktop.close();
  }
});

test('the Threat button shows the opponent’s threat, follows each move and is remembered on the device', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const button = paired.getByRole('button', { name: 'Threat' });
  // Off by default: no arrow, even with Scholar's Mate threatened after 1.e4 e5 2.Qh5 Nc6 3.Bc4.
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  for (const uci of ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4']) await play(paired, uci);
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(5);
  await expect(threatArrows(paired)).toHaveCount(0);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(threatArrows(paired)).toHaveAccessibleName('Threat: White threatens Qxf7# (h5 to f7)');

  // 3...g6 stops the mate and attacks the queen: now Black threatens gxh5.
  await play(paired, 'g7g6');
  await expect(threatArrows(paired)).toHaveAccessibleName('Threat: Black threatens gxh5 (g6 to h5)');
  // Stepping back shows the threat in that position again.
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(threatArrows(paired)).toHaveAccessibleName('Threat: White threatens Qxf7# (h5 to f7)');

  // The choice survives a reload.
  await paired.reload();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(threatArrows(paired)).toHaveAccessibleName('Threat: White threatens Qxf7# (h5 to f7)');
  await newBoard(paired);
  // The start position has none, and the board says so rather than look broken.
  const none = paired.getByRole('status').filter({ hasText: 'No threat' });
  await expect(none).toBeVisible();
  await play(paired, 'e2e4');
  await play(paired, 'e7e5');
  await play(paired, 'g1f3');
  await expect(threatArrows(paired)).toHaveAccessibleName('Threat: White threatens Nxe5 (f3 to e5)');
  await expect(none).toHaveCount(0);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(threatArrows(paired)).toHaveCount(0);
  await paired.reload();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

test('the Engine lines lead with White’s Winning Chances whoever is to move, the evaluation beside them', async ({ paired, app }) => {
  // The start position and 1. e4 in verify mode: the same Engine facts as the golden Italian Game.
  await paired.goto(`${app.url}/#/board`);
  await paired.getByRole('tab', { name: 'Lines' }).click();
  // Lines 2 to 5 are behind More lines.
  await paired.getByRole('button', { name: /^More lines/ }).click();
  const section = paired.getByRole('region', { name: 'Engine lines' });
  const first = section.getByRole('listitem').first();
  await expect(section.getByText('Depth 10')).toBeVisible();
  await expect(first).toHaveAccessibleName('Engine line 1: 1. e4, White’s winning chances: 53%, +0.38');
  await expect(first.getByTestId('winning-chances')).toHaveText('53%');
  await expect(first.getByTestId('evaluation')).toHaveText('+0.38');
  // The evaluation is kept, smaller, beside the percentage.
  const size = (testId: string) => first.getByTestId(testId).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await size('evaluation')).toBeLessThan(await size('winning-chances'));
  await expect(section).toContainText('White’s winning chances');

  await play(paired, 'e2e4');
  await expect(section.getByText('Depth 10')).toBeVisible();
  // With Black to move the percentage stays White's, as on the bar and the Review's graph (#52), and
  // the evaluation from White's point of view, as most chess sites show it (#32).
  await expect(section.getByRole('listitem').first()).toHaveAccessibleName('Engine line 1: 1… e6, White’s winning chances: 53%, +0.37');
  await expect(section.getByRole('listitem').first().getByTestId('winning-chances')).toHaveText('53%');
  await expect(section.getByRole('listitem').first().getByTestId('evaluation')).toHaveText('+0.37');
  await expect(section).toContainText('White’s winning chances');
  await expect(section).not.toContainText('Black’s winning chances');
});

/** The Winning Chances bar beside the board, read by its accessible name. */
function chancesBar(page: Page) {
  return page.getByRole('meter', { name: /^Winning Chances bar/ });
}

test('the Winning Chances bar beside the board matches the Engine lines, follows the moves and fills from the bottom side when flipped', async ({ paired, app }) => {
  // The start position and 1. e4 in verify mode: the same seeded Engine facts as the Engine lines journey.
  await paired.goto(`${app.url}/#/board`);
  const bar = chancesBar(paired);
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  await expect(bar).toHaveAttribute('aria-valuenow', '53');
  await expect(bar.getByTestId('bar-percent')).toHaveText(['47%', '53%']);

  // The same value as the Engine's first candidate move for the same position.
  await paired.getByRole('tab', { name: 'Lines' }).click();
  // Lines 2 to 5 are behind More lines.
  await paired.getByRole('button', { name: /^More lines/ }).click();
  const section = paired.getByRole('region', { name: 'Engine lines' });
  await expect(section.getByRole('listitem').first()).toHaveAccessibleName('Engine line 1: 1. e4, White’s winning chances: 53%, +0.38');

  await play(paired, 'e2e4');
  await expect(section.getByRole('listitem').first()).toHaveAccessibleName('Engine line 1: 1… e6, White’s winning chances: 53%, +0.37');
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');

  // It follows the board as the Player steps through moves, with no Coach call.
  await play(paired, 'g7g5');
  await expect(section.getByText('Depth 10')).toBeVisible();
  const afterG5 = (await section.getByRole('listitem').first().getAttribute('aria-label')) ?? '';
  const white = Number(/White’s winning chances: (\d+)%/.exec(afterG5)?.[1]);
  expect(white).toBeGreaterThan(53);
  await expect(bar).toHaveAccessibleName(`Winning Chances bar: White’s winning chances: ${white}%`);
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  await paired.getByRole('button', { name: 'First position' }).click();
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  await paired.getByRole('button', { name: 'Last position' }).click();
  await expect(bar).toHaveAccessibleName(`Winning Chances bar: White’s winning chances: ${white}%`);
  expect(await app.rows('coach_calls')).toHaveLength(0);

  // It flips with the board: the side at the bottom of the board fills the bar from the bottom, and
  // what it says stays White's, as on the Engine lines (#52).
  const fill = () =>
    bar.getByTestId('bar-fill').evaluate((el) => {
      const own = el.getBoundingClientRect();
      const whole = (el.parentElement as HTMLElement).getBoundingClientRect();
      return { side: el.getAttribute('data-side'), fromBottom: Math.abs(own.bottom - whole.bottom) < 1.5, share: Math.round((own.height / whole.height) * 100) };
    });
  await expect.poll(fill).toEqual({ side: 'white', fromBottom: true, share: white });
  await paired.getByRole('button', { name: 'Flip board' }).click();
  await expect(bar).toHaveAccessibleName(`Winning Chances bar: White’s winning chances: ${white}%`);
  await expect.poll(fill).toEqual({ side: 'black', fromBottom: true, share: 100 - white });
});

test('the Winning Chances bar stands beside the board, and above it on a phone', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const bar = chancesBar(paired);
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  const boxes = async () => {
    const b = await board(paired, 'Chess board').boundingBox();
    const c = await bar.boundingBox();
    if (!b || !c) throw new Error('The board or the bar is not shown');
    return { board: b, bar: c };
  };
  const wide = await boxes();
  expect(wide.bar.x + wide.bar.width).toBeLessThanOrEqual(wide.board.x);
  expect(Math.abs(wide.bar.height - wide.board.height)).toBeLessThan(2);

  // A phone: the board keeps the full width and the bar lies above it, as wide as the board.
  await paired.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const { board: b, bar: c } = await boxes();
      return c.y + c.height <= b.y;
    })
    .toBe(true);
  const narrow = await boxes();
  expect(Math.abs(narrow.bar.width - narrow.board.width)).toBeLessThan(2);
  expect(narrow.board.width).toBeGreaterThan(340);
  expect(narrow.bar.height).toBeLessThan(30);
});

/** The sizes the Board's panel is checked at (#52): a desktop, and phones from the iPhone 13 in Safari up. */
const PANEL_SIZES = [
  { width: 375, height: 635 },
  { width: 375, height: 812 },
  { width: 792, height: 745 },
  { width: 1280, height: 800 },
  { width: 812, height: 320 },
  { width: 390, height: 844 },
  { width: 402, height: 714 },
  { width: 440, height: 790 },
  { width: 390, height: 664 },
];

/** Whether the element is wholly on the screen. */
async function onScreen(page: Page, el: Locator): Promise<boolean> {
  const box = await el.boundingBox();
  const view = page.viewportSize();
  return Boolean(box && view && box.y >= -1 && box.x >= -1 && box.y + box.height <= view.height + 1 && box.x + box.width <= view.width + 1);
}

test('the Board’s panel has Lines, Moves and Coach tabs at desktop and phone sizes, and remembers the one picked', async ({ paired, app }) => {
  for (const size of PANEL_SIZES) {
    await paired.setViewportSize(size);
    await paired.goto(`${app.url}/#/board`);
    const tabs = paired.getByRole('tablist', { name: 'Board' }).getByRole('tab');
    await expect(tabs).toHaveText(['Lines', 'Moves', 'Coach']);
    for (let i = 0; i < 3; i++) expect(await onScreen(paired, tabs.nth(i)), `tab ${i} at ${size.width}×${size.height}`).toBe(true);
    await play(paired, 'e2e4');

    // Moves: the move list.
    await paired.getByRole('tab', { name: 'Moves' }).click();
    await expect(paired.getByRole('tab', { name: 'Moves' })).toHaveAttribute('aria-selected', 'true');
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(1);
    await expect(paired.getByRole('region', { name: 'Engine lines' })).toHaveCount(0);

    // Lines: the top Engine line on the first screen, then More lines.
    await paired.getByRole('tab', { name: 'Lines' }).click();
    const lines = paired.getByRole('region', { name: 'Engine lines' });
    await expect(lines.getByText('Depth 10')).toBeAttached();
    await expect(lines.getByRole('listitem')).toHaveCount(1);
    await expect(lines.getByRole('button', { name: /^More lines/ })).toBeInViewport({ ratio: 1 });
    await expect(paired.getByRole('list', { name: 'Moves' })).toHaveCount(0);
    expect(await onScreen(paired, lines.getByRole('listitem').first()), `top line at ${size.width}×${size.height}`).toBe(true);

    if (size.width <= 820) {
      const targets = await lines.getByRole('listitem').getByRole('button').evaluateAll((buttons) =>
        buttons.map((button) => Math.min(button.clientWidth, button.clientHeight)),
      );
      expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);
    }

    // Coach: the conversation, with the Ask box docked under every tab.
    await paired.getByRole('tab', { name: 'Coach' }).click();
    await expect(paired.getByRole('tabpanel', { name: 'Coach' })).toContainText('Ask the Coach why');
    const ask = paired.getByRole('textbox', { name: 'Your Why Question' });
    expect(await onScreen(paired, ask), `Ask box at ${size.width}×${size.height}`).toBe(true);
    expect(await onScreen(paired, board(paired, 'Chess board')), `board at ${size.width}×${size.height}`).toBe(true);
    // One screen: the page itself never scrolls.
    expect(await paired.evaluate(() => document.scrollingElement!.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(1);

    // The tab picked is the one the Board opens on next time.
    await paired.reload();
    await expect(paired.getByRole('tab', { name: 'Coach' })).toHaveAttribute('aria-selected', 'true');
    await paired.getByRole('tab', { name: 'Moves' }).click();
    await newBoard(paired);
  }
});

test('on the Coach tab of a phone, the set-up form and the New board question keep their buttons in view', async ({ paired, app }) => {
  // A break-it probe: the conversation fills the Coach tab, so check the form and the question still have room.
  for (const size of [{ width: 440, height: 790 }, { width: 375, height: 635 }]) {
    await paired.setViewportSize(size);
    await paired.goto(`${app.url}/#/board`);
    await play(paired, 'e2e4');
    await paired.getByRole('tab', { name: 'Coach' }).click();
    const more = async (name: string) => {
      await paired.getByRole('button', { name: 'Board options' }).click();
      await paired.getByRole('menuitem', { name }).click();
    };
    await more('Set up a position');
    // The form scrolls inside the panel, as on the other tabs: its Set up button is reachable, never under the Ask box.
    const submit = paired.getByRole('button', { name: 'Set up', exact: true });
    await submit.scrollIntoViewIfNeeded();
    expect(await onScreen(paired, submit)).toBe(true);
    const ask = (await paired.getByRole('textbox', { name: 'Your Why Question' }).boundingBox())!;
    expect((await submit.boundingBox())!.y + 44).toBeLessThanOrEqual(ask.y);
    expect(await onScreen(paired, paired.getByRole('textbox', { name: 'Your Why Question' }))).toBe(true);
    await paired.getByRole('button', { name: 'Cancel' }).click();
    await more('New board');
    await expect(paired.getByRole('button', { name: 'Yes, a new board' })).toBeInViewport({ ratio: 1 });
    await expect(paired.getByRole('button', { name: 'Keep this board' })).toBeInViewport({ ratio: 1 });
    await paired.getByRole('button', { name: 'Yes, a new board' }).click();
  }
});

test('a slow Coach can be cancelled without exposing drafts or resending the question', async ({ paired, app }) => {
  const normal = app.coach.ask.bind(app.coach);
  let calls = 0;
  let aborted = false;
  app.coach.ask = async (call, show) => {
    if (++calls > 1) return normal(call, show);
    show('Brief: draft');
    await new Promise<void>((resolve) => call.signal?.addEventListener('abort', () => { aborted = true; resolve(); }));
    return { text: 'Late answer.', arrows: [], highlights: [] };
  };
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  const question = paired.getByRole('textbox', { name: 'Your Why Question' });
  const ask = paired.getByRole('button', { name: 'Ask the Coach why' });
  const log = paired.getByRole('log', { name: 'Coach conversation' });
  await question.fill('Why e4?');
  await ask.click();
  await expect.poll(() => calls).toBe(1);
  // Something true to read meanwhile, and only to read: a tap would put the answer away.
  await expect(log).toContainText('Lines the Engine checked: 1. e4');
  await expect(log.getByRole('button')).toHaveCount(0);
  await expect(log).toContainText('Still waiting for the Coach');
  await expect(log).not.toContainText('Brief:');
  await paired.getByRole('button', { name: 'Cancel Coach request' }).click();
  await expect(question).toHaveValue('Why e4?');
  await expect.poll(() => aborted).toBe(true);
  await expect(log).toContainText('Coach request cancelled.');
  await ask.click();
  await expect(log).toContainText('e4 is graded');
  await expect(log).not.toContainText('Late answer.');
  expect(calls).toBe(2);
});

test('an answer shows sentence by sentence, and what was shown stays when the rest never comes', async ({ paired, app }) => {
  const normal = app.coach.ask.bind(app.coach);
  let goOn = () => {};
  let breakOff = () => {};
  let looks = 0;
  const { coach } = app.app.context;
  const look = coach.prepare.bind(coach);
  coach.prepare = (...args) => (looks++, look(...args));
  app.coach.ask = async (_call, show) => {
    show('It takes the centre. And th');
    await new Promise<void>((resolve) => (goOn = resolve));
    show('en your bishop is free. So');
    await new Promise<void>((_, reject) => (breakOff = () => reject(new Error('gone'))));
    return { text: '', arrows: [], highlights: [] };
  };
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  const question = paired.getByRole('textbox', { name: 'Your Why Question' });
  const log = paired.getByRole('log', { name: 'Coach conversation' });
  // The desktop looks as soon as the Player types, and asks the Coach only when they are done.
  await question.pressSequentially('Why e4?');
  await expect.poll(() => looks).toBe(1);
  await question.press('Enter');
  const answer = log.locator('.from-coach').last();
  await expect(answer).toHaveText('It takes the centre.');
  await expect(answer.locator('.cursor')).toBeVisible();
  await expect(coachPanel(paired).getByRole('status').first()).toHaveText('Answering…');
  goOn();
  await expect(answer).toHaveText('It takes the centre. And then your bishop is free.');
  breakOff();
  await expect(log).toContainText('The Coach couldn’t answer.');
  await expect(answer).toHaveText('It takes the centre. And then your bishop is free.');
  await expect(log).toContainText('You: Why e4?');
  // The question is back in the box, to ask again.
  await expect(question).toHaveValue('Why e4?');
  app.coach.ask = normal;
  await question.press('Enter');
  await expect(log).toContainText('e4 is graded');
});

test('a Player who leaves while the Coach answers finds the answer when they come back', async ({ paired, app }) => {
  const normal = app.coach.ask.bind(app.coach);
  let calls = 0;
  let answer = () => {};
  app.coach.ask = async (call, show) => {
    calls++;
    await new Promise<void>((resolve) => (answer = resolve));
    return normal(call, show);
  };
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  await paired.getByRole('textbox', { name: 'Your Why Question' }).fill('Why e4?');
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await expect.poll(() => calls).toBe(1);
  await paired.goto(`${app.url}/#/games`);
  await expect(paired.getByRole('heading', { name: 'Your games', exact: true })).toBeVisible();
  answer();
  await paired.goto(`${app.url}/#/board`);
  const log = paired.getByRole('log', { name: 'Coach conversation' });
  await expect(log).toContainText('You: Why e4?');
  await expect(log).toContainText('e4 is graded');
  expect(calls).toBe(1);
  // A new board begins a new conversation, also after leaving.
  await newBoard(paired);
  await expect(log).not.toContainText('e4 is graded');
  await paired.goto(`${app.url}/#/games`);
  await paired.goto(`${app.url}/#/board`);
  await expect(paired.getByRole('textbox', { name: 'Your Why Question' })).toBeVisible();
  await expect(log).not.toContainText('e4 is graded');
});

test('asking the Coach opens the Coach tab, where the answer takes the panel’s room', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 900, height: 800 });
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  await paired.getByRole('tab', { name: 'Lines' }).click();
  const draft = paired.getByRole('textbox', { name: 'Your Why Question' });
  await draft.fill('Why e4?');
  // Padding and the step buttons used to leave zero room for the actual text.
  expect(await draft.evaluate(input => input.scrollWidth <= input.clientWidth)).toBe(true);
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await expect(paired.getByRole('tab', { name: 'Coach' })).toHaveAttribute('aria-selected', 'true');
  await expect(paired.getByRole('log', { name: 'Coach conversation' })).toContainText('e4 is graded');
  // The panel's body is its tabs; the conversation fills the rest, down to the Ask box.
  const panel = (await paired.locator('.side.panel').boundingBox())!;
  const coach = (await coachPanel(paired).boundingBox())!;
  expect(coach.height).toBeGreaterThan(panel.height * 0.6);
  // A long answer scrolls inside the conversation when the window gets shorter.
  await draft.blur();
  await paired.setViewportSize({ width: 375, height: 635 });
  await expect(draft).not.toHaveClass(/typing/);
  await expect(paired.getByRole('tab', { name: 'Coach' })).toBeInViewport({ ratio: 1 });
  await expect(draft).toBeInViewport({ ratio: 1 });
  // Picked by the question, not by the Player: the Board opens on the tab the Player last picked.
  await paired.reload();
  await expect(paired.getByRole('tab', { name: 'Lines' })).toHaveAttribute('aria-selected', 'true');
});

test('an Engine line’s moves are numbered buttons: pointing at one shows it on the board, and a click tries the line', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  let view: ReturnType<typeof engineLineView>;
  try {
    view = engineLineView(INITIAL_FEN, (await desktop.request('engine.analyse', { fen: INITIAL_FEN })).lines[0]!, RATING_FOR_LEVEL.casual);
  } finally {
    await desktop.close();
  }
  await paired.goto(`${app.url}/#/board`);
  await paired.getByRole('tab', { name: 'Lines' }).click();
  const line = paired.getByRole('region', { name: 'Engine lines' }).getByRole('listitem').first();
  const moves = line.getByRole('button');
  // The moves with their numbers, as a scoresheet writes them: "1. e4 e5 2. Nf3".
  await expect(moves).toHaveText(view.moves.map((m) => m.label));
  expect(view.moves[0]!.label).toMatch(/^1\. /);
  expect(view.moves[2]!.label).toMatch(/^2\. /);
  const third = moves.nth(2);
  const upTo = view.moves.slice(0, 3);
  const text = upTo.map((m) => m.label).join(' ');
  await expect(third).toHaveAccessibleName(`Try ${text} on the board`);

  // Pointing at a move shows the position after it, and the header line says it is the Engine's line.
  const head = paired.locator('.frame-head .head-line');
  await third.hover();
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', upTo[2]!.fenAfter);
  await expect(head).toHaveText(`Engine line: ${text}`);
  // Nothing that belongs to the position itself is drawn over the preview.
  await expect(paired.getByRole('img', { name: /^Engine’s best: / })).toHaveCount(0);
  await paired.mouse.move(0, 0);
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', INITIAL_FEN);
  await expect(head).toHaveText('White to move');

  // Keyboard focus previews too; Enter tries the line.
  await third.focus();
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', upTo[2]!.fenAfter);
  await paired.keyboard.press('Enter');
  await expect(paired.getByRole('group', { name: 'Your own line' })).toBeVisible();
  // Tried, the line stays on the board when the pointer and the focus move on.
  await paired.mouse.move(0, 0);
  await paired.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', upTo[2]!.fenAfter);
  await paired.getByRole('button', { name: 'Back to the main line' }).click();
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', INITIAL_FEN);

  // A click on a move tries the line up to it as a variation.
  await moves.nth(1).click();
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', view.moves[1]!.fenAfter);
  await paired.getByRole('tab', { name: 'Moves' }).click();
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
});

test('a move kept in focus stays on the board when the pointer passes over another and leaves (#52 review)', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await paired.getByRole('tab', { name: 'Lines' }).click();
  const moves = paired.getByRole('region', { name: 'Engine lines' }).getByRole('listitem').first().getByRole('button');
  await expect(paired.getByRole('region', { name: 'Engine lines' }).getByText('Depth 10')).toBeAttached();
  await expect(moves).toHaveCount(6);
  await moves.nth(2).focus();
  await expect(paired.locator('.frame-head .head-line')).toHaveText(/^Engine line: /);
  const focused = await fenOf(paired, 'Chess board');
  expect(focused).not.toBe(INITIAL_FEN);
  await moves.nth(4).hover();
  await expect(board(paired, 'Chess board')).not.toHaveAttribute('data-fen', focused);
  await paired.mouse.move(0, 0);
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', focused);
  await expect(paired.locator('.frame-head .head-line')).toHaveText(/^Engine line: 1\. \S+ \S+ 2\. \S+$/);
});

test('a preview ends when the position or the tab changes under the pointer: the board shows the position on it', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  await play(paired, 'e7e5');
  await paired.getByRole('tab', { name: 'Lines' }).click();
  const moves = paired.getByRole('region', { name: 'Engine lines' }).getByRole('listitem').first().getByRole('button');
  await expect(paired.getByRole('region', { name: 'Engine lines' }).getByText('Depth 10')).toBeAttached();
  const stepped = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  // The pointer previews the line; ← steps the game back under it. Its button goes with the old
  // position's lines without the pointer ever leaving it, so only the new position ends the preview.
  await moves.nth(3).hover();
  await expect(paired.locator('.frame-head .head-line')).toHaveText(/^Engine line: 2\. /);
  const previewed = await fenOf(paired, 'Chess board');
  await paired.keyboard.press('ArrowLeft');
  // The old line's preview is gone with its position (the new position's lines may preview one of
  // their own under the pointer, as hovering does).
  await expect(board(paired, 'Chess board')).not.toHaveAttribute('data-fen', previewed);
  await expect(paired.locator('.frame-head .head-line')).not.toHaveText(/^Engine line: 2\. /);
  // The new position's lines may come up under the pointer and preview one of theirs; leaving them puts the position back.
  await paired.mouse.move(0, 0);
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', stepped);
  await expect(paired.locator('.frame-head .head-line')).toHaveText('Black to move');

  // The lines leaving the screen under the pointer: another tab picked with the keyboard.
  await expect(paired.getByRole('region', { name: 'Engine lines' }).getByText('Depth 10')).toBeAttached();
  await paired.getByRole('textbox', { name: 'Your Why Question' }).focus();
  await paired.getByRole('tab', { name: 'Lines' }).focus();
  await moves.nth(2).hover();
  await expect(paired.locator('.frame-head .head-line')).toHaveText(/^Engine line: /);
  await paired.keyboard.press('ArrowRight');
  await expect(paired.getByRole('tab', { name: 'Moves' })).toHaveAttribute('aria-selected', 'true');
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', stepped);
  await expect(paired.locator('.frame-head .head-line')).toHaveText('Black to move');
});

test('after a Why Question, each tab shows at most one green arrow: the Engine’s best on Lines, the Coach’s on the others (#52 review)', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  for (const uci of MOVES.slice(0, 5)) await play(paired, uci);
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const green = board(paired, 'Chess board').locator('[data-kind="best"]');
  const engineBest = paired.getByRole('img', { name: /^Engine’s best: / });
  const coachArrows = paired.getByRole('img', { name: /^Arrow / });
  // The Coach tab, which the question opened: the Coach's arrows, among them its green one.
  await expect(paired.getByRole('tab', { name: 'Coach' })).toHaveAttribute('aria-selected', 'true');
  await expect(coachArrows.first()).toBeVisible();
  await expect(green).toHaveCount(1);
  await expect(engineBest).toHaveCount(0);
  // Lines: the Engine's best only.
  await paired.getByRole('tab', { name: 'Lines' }).click();
  await expect(engineBest).toHaveCount(1);
  await expect(coachArrows).toHaveCount(0);
  await expect(green).toHaveCount(1);
  // Moves: the Coach's again.
  await paired.getByRole('tab', { name: 'Moves' }).click();
  await expect(engineBest).toHaveCount(0);
  await expect(coachArrows.first()).toBeVisible();
  await expect(green).toHaveCount(1);
});

test('the Coach tab’s panel is the Coach itself, with the conversation in it (#52 review)', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  const tab = paired.getByRole('tab', { name: 'Coach' });
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  const controls = await tab.getAttribute('aria-controls');
  const panel = paired.locator(`#${controls}`);
  await expect(panel).toHaveAttribute('role', 'tabpanel');
  await expect(paired.getByRole('tabpanel', { name: 'Coach' }).getByLabel('Coach conversation')).toContainText('e4 is graded');
  // On another tab the Coach is docked under it as its own region, not a tab panel.
  await paired.getByRole('tab', { name: 'Moves' }).click();
  await expect(paired.getByRole('tabpanel', { name: 'Coach' })).toHaveCount(0);
  await expect(paired.getByRole('region', { name: 'Coach' }).getByLabel('Coach conversation')).toContainText('e4 is graded');
});

test('the arrow keys move between the Board’s tabs while one has the focus, and step the board otherwise (#52 review)', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  const after = await fenOf(paired, 'Chess board');
  const tabs = paired.getByRole('tablist', { name: 'Board' }).getByRole('tab');
  // Tab reaches the picked tab only.
  await expect(tabs).toHaveCount(3);
  expect(await tabs.evaluateAll((els) => els.map((e) => e.getAttribute('tabindex')))).toEqual(['-1', '0', '-1']);
  // A tab clicked with the mouse keeps the focus, but ← → still step the board there.
  await paired.getByRole('tab', { name: 'Moves' }).click();
  await paired.keyboard.press('ArrowLeft');
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', INITIAL_FEN);
  await expect(paired.getByRole('tab', { name: 'Moves' })).toHaveAttribute('aria-selected', 'true');
  await paired.keyboard.press('ArrowRight');
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', after);
  // Reached with the keyboard, the tablist takes the keys.
  await paired.getByRole('textbox', { name: 'Your Why Question' }).focus();
  await paired.keyboard.press('Shift+Tab');
  await paired.keyboard.press('Shift+Tab');
  await paired.getByRole('tab', { name: 'Moves' }).focus();
  await paired.keyboard.press('ArrowRight');
  await expect(paired.getByRole('tab', { name: 'Coach' })).toBeFocused();
  await expect(paired.getByRole('tab', { name: 'Coach' })).toHaveAttribute('aria-selected', 'true');
  await paired.keyboard.press('ArrowRight');
  await expect(paired.getByRole('tab', { name: 'Lines' })).toBeFocused();
  await paired.keyboard.press('End');
  await expect(paired.getByRole('tab', { name: 'Coach' })).toBeFocused();
  await paired.keyboard.press('Home');
  await expect(paired.getByRole('tab', { name: 'Lines' })).toHaveAttribute('aria-selected', 'true');
  await paired.keyboard.press('ArrowLeft');
  await expect(paired.getByRole('tab', { name: 'Coach' })).toBeFocused();
  // The board never stepped while the tablist had the keys.
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', after);
  expect(await tabs.evaluateAll((els) => els.map((e) => e.getAttribute('tabindex')))).toEqual(['-1', '-1', '0']);
  // Out of the tablist, ← steps the board again.
  await paired.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await paired.keyboard.press('ArrowLeft');
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', INITIAL_FEN);
});

test('on a short phone the top Engine line sits whole above the Ask box, and every move of every line can be reached (#52 review)', async ({ browser, app }) => {
  for (const viewport of [{ width: 390, height: 664 }, { width: 402, height: 714 }]) {
    const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    try {
      await page.goto(`${app.url}/#pair=${app.code}`);
      await expect(connection(page)).toHaveText(/Desktop connected/);
      await page.goto(`${app.url}/#/board`);
      await page.getByRole('tab', { name: 'Lines' }).tap();
      const lines = page.getByRole('region', { name: 'Engine lines' }).getByRole('listitem');
      await expect(lines.first().getByRole('button').first()).toBeVisible();
      const first = (await lines.first().boundingBox())!;
      const body = (await page.locator('.panel-body').boundingBox())!;
      const ask = (await page.getByRole('textbox', { name: 'Your Why Question' }).boundingBox())!;
      expect(first.y + first.height, `${viewport.width}×${viewport.height}`).toBeLessThanOrEqual(body.y + body.height + 0.5);
      expect(first.y + first.height).toBeLessThanOrEqual(ask.y);
      // More lines open: each line's last move scrolls into reach, whole, and plays.
      await page.getByRole('button', { name: /^More lines/ }).tap();
      await expect(lines).toHaveCount(5);
      // The lines are redrawn until the Engine is done.
      await expect(page.getByRole('region', { name: 'Engine lines' }).getByText('Depth 10')).toBeAttached();
      for (let i = 0; i < 5; i++) {
        const last = lines.nth(i).getByRole('button').last();
        await last.scrollIntoViewIfNeeded();
        const b = (await last.boundingBox())!;
        const row = (await lines.nth(i).locator('.continuation').boundingBox())!;
        // Scroll offsets round to pixels, while move and row widths can be fractional.
        expect(b.x, `line ${i + 1}`).toBeGreaterThanOrEqual(row.x - 1);
        expect(b.x + b.width, `line ${i + 1}`).toBeLessThanOrEqual(row.x + row.width + 1);
      }
      const label = (await lines.nth(4).getByRole('button').last().getAttribute('aria-label')) ?? '';
      await lines.nth(4).getByRole('button').last().tap();
      await expect(page.getByRole('button', { name: 'Back to the main line' })).toBeVisible();
      expect(label).toMatch(/^Try 1\. /);
    } finally {
      await ctx.close();
    }
  }
});

test('on a touch phone, tapping an Engine line’s move tries the line on the board', async ({ browser, app }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/board`);
    await page.getByRole('tab', { name: 'Lines' }).tap();
    const moves = page.getByRole('region', { name: 'Engine lines' }).getByRole('listitem').first().getByRole('button');
    await expect(moves.first()).toHaveText(/^1\. /);
    // Every move is a full thumb's height and width, and the page doesn't scroll sideways.
    const sizes = await moves.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => Math.min(r.width, r.height)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(moves.nth(2)).toHaveAccessibleName(/^Try 1\. \S+ \S+ 2\. \S+ on the board$/);
    await moves.nth(2).tap();
    await expect(page.getByRole('button', { name: 'Back to the main line' })).toBeVisible();
    await expect(board(page, 'Chess board')).not.toHaveAttribute('data-fen', INITIAL_FEN);
  } finally {
    await ctx.close();
  }
});

test('the best line’s first move is drawn as the Engine’s-best arrow while the Lines tab is open', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const best = paired.getByRole('img', { name: /^Engine’s best: / });
  // Not on the Moves tab: the Engine's choice shows once the Player opens its lines.
  await expect(paired.getByRole('tab', { name: 'Moves' })).toHaveAttribute('aria-selected', 'true');
  await expect(chancesBar(paired)).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  await expect(best).toHaveCount(0);
  await paired.getByRole('tab', { name: 'Lines' }).click();
  const first = paired.getByRole('region', { name: 'Engine lines' }).getByRole('listitem').first();
  await expect(first).toHaveAccessibleName('Engine line 1: 1. e4, White’s winning chances: 53%, +0.38');
  await expect(best).toHaveAccessibleName('Engine’s best: 1. e4');
  await expect(best).toHaveAttribute('data-kind', 'best');
  await expect(paired.getByRole('list', { name: 'Arrow colours' })).toContainText('best');
  // It follows the position: after 1. e4, Black's best.
  await play(paired, 'e2e4');
  await expect(first).toHaveAccessibleName(/^Engine line 1: 1… e6,/);
  await expect(best).toHaveAccessibleName('Engine’s best: 1… e6');
  await paired.getByRole('tab', { name: 'Coach' }).click();
  await expect(best).toHaveCount(0);
});

test('with Black to move, the bar and the Engine lines both give White’s Winning Chances (#52)', async ({ paired, app }) => {
  // The Two Knights after 4. Ng5: Black to move, and the Board turns to Black's side.
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4';
  await paired.goto(`${app.url}/#/board`);
  await setUpBoard(paired, fen);
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-orientation', 'black');
  await paired.getByRole('tab', { name: 'Lines' }).click();
  const section = paired.getByRole('region', { name: 'Engine lines' });
  await expect(section.getByText('Depth 10')).toBeAttached();
  const name = (await section.getByRole('listitem').first().getAttribute('aria-label')) ?? '';
  expect(name).toMatch(/^Engine line 1: 4… \S+, White’s winning chances: \d+%, [+-]\d/);
  const white = /White’s winning chances: (\d+)%/.exec(name)![1];
  await expect(section.getByRole('listitem').first().getByTestId('winning-chances')).toHaveText(`${white}%`);
  await expect(chancesBar(paired)).toHaveAccessibleName(`Winning Chances bar: White’s winning chances: ${white}%`);
  await expect(section).toContainText('White’s winning chances');
  await expect(paired.locator('#app')).not.toContainText('Black’s winning chances');
});

test('the squares meet edge to edge, like a real board', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const squares = board(paired, 'Chess board').getByRole('button');
  await expect(squares).toHaveCount(64);
  // Squares are buttons: none may pick up the app's rounded button corners, which leave gaps.
  const corners = await squares.evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).borderRadius))]);
  expect(corners).toEqual(['0px']);
});

test('a pawn reaching the last rank offers four full-size pieces and a readable Cancel', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  for (const uci of ['a2a4', 'h7h6', 'a4a5', 'h6h5', 'a5a6', 'h5h4', 'a6b7', 'h4h3']) await play(paired, uci);
  await square(paired, 'b7').click();
  await square(paired, 'a8').click();
  const dialog = paired.getByRole('dialog', { name: 'Choose a piece to promote to' });
  // The dialog's buttons must not pick up the app's button padding and white text, and on a
  // phone, where four pieces and Cancel don't fit on one row, they must wrap rather than shrink.
  for (const size of [{ width: 1200, height: 900 }, { width: 390, height: 844 }]) {
    await paired.setViewportSize(size);
    for (const name of ['queen', 'rook', 'bishop', 'knight']) {
      const piece = await dialog.getByRole('button', { name: `Promote to ${name}` }).locator('.piece').boundingBox();
      expect(piece?.width, `${name} at ${size.width}px`).toBeGreaterThanOrEqual(48);
      // Firefox gives sizes in its own fractions of a pixel.
      expect(piece!.height, `${name} is square at ${size.width}px`).toBeCloseTo(piece!.width, 1);
    }
  }
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  const [text, background] = await cancel.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  expect(text).not.toBe(background);
  expect(text).not.toBe('rgb(255, 255, 255)');
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await play(paired, 'b7a8n');
  await expect(square(paired, 'a8')).toHaveAccessibleName('a8, white knight');
});

test('a mate shows on the Winning Chances bar as a mate, not a percentage', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  for (const uci of ['f2f3', 'e7e5', 'g2g4']) await play(paired, uci);
  const bar = chancesBar(paired);
  await expect(bar).toHaveAccessibleName('Winning Chances bar: Black mates in 1');
  await expect(bar.getByTestId('bar-percent')).toHaveText(['M1']);
  await play(paired, 'd8h4');
  await expect(bar).toHaveAccessibleName('Winning Chances bar: Black has checkmated');
});

test('a graded move on the Board shows its Move Grade symbol, and the symbol follows the steps', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const symbols = board(paired).getByRole('img', { name: /^(Best|Inaccuracy|Mistake|Blunder) on [a-h][1-8]$/ });
  // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? lets White mate with Qxf7#.
  for (const uci of ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6']) await play(paired, uci);
  await expect(paired.getByRole('button', { name: 'Move 3… Nf6, Blunder', exact: true })).toBeVisible();
  await expect(symbols).toHaveCount(1);
  await expect(board(paired).getByRole('img', { name: 'Blunder on f6' })).toBeVisible();
  // In the list a grade stands with its move, never under the row's number.
  const row = paired.getByRole('button', { name: 'Move 2. Qh5, Inaccuracy' });
  const left = async (words: string) => (await row.getByText(words).last().boundingBox())?.x ?? 0;
  await paired.getByRole('tab', { name: 'Moves' }).click();
  expect(await left('Inaccuracy')).toBeGreaterThanOrEqual(await left('Qh5'));
  // Each step shows the symbol of the move that reached the position, none at the start.
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(board(paired).getByRole('img', { name: 'Blunder on f6' })).toHaveCount(0);
  await paired.getByRole('button', { name: 'Next move' }).click();
  await expect(board(paired).getByRole('img', { name: 'Blunder on f6' })).toBeVisible();
  await paired.getByRole('button', { name: 'First position' }).click();
  await expect(symbols).toHaveCount(0);
});

/** Records every piece slide on the board as "from-to", read from where the piece's image starts out. */
async function recordSlides(page: Page): Promise<void> {
  await page.evaluate(() => {
    const slides: string[] = [];
    (window as unknown as { slides: string[] }).slides = slides;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
      const animation = animate.apply(this, args);
      const to = this.closest('[data-square]')?.getAttribute('data-square');
      const grid = this.closest('[data-orientation]');
      if (to && grid) {
        const b = grid.getBoundingClientRect();
        const p = this.getBoundingClientRect();
        const col = Math.floor(((p.x + p.width / 2 - b.x) / b.width) * 8);
        const row = Math.floor(((p.y + p.height / 2 - b.y) / b.height) * 8);
        const white = grid.getAttribute('data-orientation') === 'white';
        slides.push(`${'abcdefgh'[white ? col : 7 - col]}${white ? 8 - row : row + 1}-${to}`);
      }
      return animation;
    };
  });
}

/** The slides recorded since the last call, sorted. */
async function slides(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { slides: string[] }).slides.splice(0).sort());
}

test('a move slides its piece; a dropped piece, a new board, a jump and a device asking for less motion show at once', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await recordSlides(paired);
  await play(paired, 'e2e4');
  await expect.poll(() => slides(paired)).toEqual(['e2-e4']);
  for (const uci of ['e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']) await play(paired, uci);
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(6);
  await slides(paired);
  // Castling moves the king and the rook.
  await play(paired, 'e1g1');
  await expect.poll(() => slides(paired)).toEqual(['e1-g1', 'h1-f1']);
  // A piece dragged to its square is already there: it doesn't slide again.
  await square(paired, 'd7').dragTo(square(paired, 'd6'));
  await expect(square(paired, 'd6')).toHaveAccessibleName('d6, black pawn');
  // Stepping back slides the piece home; the flipped board slides it the other way up.
  await paired.getByRole('button', { name: 'Flip board' }).click();
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(square(paired, 'd7')).toHaveAccessibleName('d7, black pawn');
  expect(await slides(paired)).toEqual(['d6-d7']);
  // A jump through the moves shows its position at once.
  await paired.getByRole('button', { name: 'First position' }).click();
  await expect(square(paired, 'e2')).toHaveAccessibleName('e2, white pawn');
  expect(await slides(paired)).toEqual([]);
  // A promotion slides the pawn in as its new piece; a new board after it is not a move.
  await paired.getByRole('button', { name: 'Flip board' }).click();
  for (const uci of ['a2a4', 'h7h6', 'a4a5', 'h6h5', 'a5a6', 'h5h4', 'a6b7', 'h4h3']) await play(paired, uci);
  await expect(square(paired, 'h3')).toHaveAccessibleName('h3, black pawn');
  await slides(paired);
  await play(paired, 'b7a8q');
  await expect.poll(() => slides(paired)).toEqual(['b7-a8']);
  await newBoard(paired);
  await expect(square(paired, 'b7')).toHaveAccessibleName('b7, black pawn');
  expect(await slides(paired)).toEqual([]);
  // Nor is a new board after a single move: it shows the start at once, not that move taken back.
  await play(paired, 'e2e4');
  await expect.poll(() => slides(paired)).toEqual(['e2-e4']);
  await newBoard(paired);
  await expect(square(paired, 'e2')).toHaveAccessibleName('e2, white pawn');
  expect(await slides(paired)).toEqual([]);
  // Nothing slides when the device asks for less motion.
  await paired.emulateMedia({ reducedMotion: 'reduce' });
  await play(paired, 'e2e4');
  await expect(square(paired, 'e4')).toHaveAccessibleName('e4, white pawn');
  expect(await slides(paired)).toEqual([]);
});

test('the arrow keys step through the moves as on Lichess, but not while the Player types', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const fens = [INITIAL_FEN];
  for (const uci of ['e2e4', 'e7e5', 'g1f3']) {
    await play(paired, uci);
    fens.push(playUci(fens.at(-1) as string, uci)?.fenAfter as string);
  }
  const shows = (i: number) => expect(board(paired)).toHaveAttribute('data-fen', fens[i] as string);
  await shows(3);
  // Focus is still on the square just clicked: the keys work from there.
  for (const [key, i] of [['ArrowLeft', 2], ['ArrowLeft', 1], ['ArrowRight', 2], ['Home', 0], ['End', 3], ['ArrowUp', 0], ['ArrowDown', 3]] as const) {
    await paired.keyboard.press(key);
    await shows(i);
  }
  await expect(paired.getByRole('button', { name: 'Previous move' })).toHaveAttribute('aria-keyshortcuts', 'ArrowLeft');

  // In the Why Question box the arrows move the text cursor, not the board.
  const box = paired.getByLabel('Your Why Question');
  await box.fill('why');
  for (const key of ['ArrowLeft', 'Home', 'ArrowUp']) await box.press(key);
  await shows(3);
  // A modified arrow is left to the browser: Alt+← is its Back.
  await paired.getByRole('button', { name: 'Flip board' }).focus();
  await paired.evaluate(() =>
    addEventListener('keydown', (e) => setTimeout(() => Object.assign(window, { leftAlone: !e.defaultPrevented })), { once: true }),
  );
  await paired.keyboard.press('Alt+ArrowLeft');
  await expect.poll(() => paired.evaluate(() => (window as { leftAlone?: boolean }).leftAlone)).toBe(true);
  await shows(3);
});

test('en passant slides only the capturing pawn, and a promotion made by dragging slides its pawn in', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  for (const uci of ['e2e4', 'a7a6', 'e4e5', 'd7d5']) await play(paired, uci);
  await expect(square(paired, 'd5')).toHaveAccessibleName('d5, black pawn');
  await recordSlides(paired);
  // The pawn taken en passant just goes.
  await play(paired, 'e5d6');
  await expect.poll(() => slides(paired)).toEqual(['e5-d6']);
  for (const uci of ['h7h6', 'd6c7', 'h6h5']) await play(paired, uci);
  await expect(square(paired, 'h5')).toHaveAccessibleName('h5, black pawn');
  await slides(paired);
  const dialog = paired.getByRole('dialog', { name: 'Choose a piece to promote to' });
  // A drag to the last rank that the Player cancels leaves the same promotion, by clicks, its slide.
  await square(paired, 'c7').dragTo(square(paired, 'b8'));
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await play(paired, 'c7b8q');
  await expect(square(paired, 'b8')).toHaveAccessibleName('b8, white queen');
  expect(await slides(paired)).toEqual(['c7-b8']);
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect.poll(() => slides(paired)).toEqual(['b8-c7']);
  // A pawn dragged to the last rank goes back while the Player chooses, so its new piece slides in.
  await square(paired, 'c7').dragTo(square(paired, 'b8'));
  await dialog.getByRole('button', { name: 'Promote to queen' }).click();
  await expect(square(paired, 'b8')).toHaveAccessibleName('b8, white queen');
  expect(await slides(paired)).toEqual(['c7-b8']);
});

/** How far from its square, in squares, a square's piece is drawn. */
async function drawnAway(page: Page, sq: string): Promise<number> {
  return square(page, sq).evaluate((el) => {
    const s = el.getBoundingClientRect();
    const p = el.querySelector('.piece')?.getBoundingClientRect() ?? s;
    return Math.round(Math.hypot(p.x - s.x, p.y - s.y) / s.width);
  });
}

test('a step taken back before its slide ends draws the captured piece back on its square', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  for (const uci of ['e2e4', 'd7d5']) await play(paired, uci);
  await expect(square(paired, 'd5')).toHaveAccessibleName('d5, black pawn');
  // Slides that last a minute, so the step back comes while exd5 is still sliding.
  await paired.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes, options) {
      return animate.call(this, keyframes, { ...(options as KeyframeAnimationOptions), duration: 60_000 });
    };
  });
  await play(paired, 'e4d5');
  await expect(square(paired, 'd5')).toHaveAccessibleName('d5, white pawn');
  expect(await drawnAway(paired, 'd5')).toBe(1);
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(square(paired, 'd5')).toHaveAccessibleName('d5, black pawn');
  // White's pawn slides back to e4; Black's is on d5 at once, not sliding in from e4.
  expect(await drawnAway(paired, 'e4')).toBe(1);
  expect(await drawnAway(paired, 'd5')).toBe(0);
});

test('the Engine’s reply in an Engine Game slides its piece', async ({ paired, app }) => {
  const BOARD = 'Engine Game board';
  await paired.goto(`${app.url}/#/engine-game`);
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Start the game' }).click();
  await expect(square(paired, 'e2', BOARD)).toHaveAccessibleName('e2, white pawn');
  await recordSlides(paired);
  await play(paired, 'e2e4', BOARD);
  // In verify mode the Engine answers 1...d5.
  await expect(square(paired, 'd5', BOARD)).toHaveAccessibleName('d5, black pawn');
  expect(await slides(paired)).toEqual(['d7-d5', 'e2-e4']);
});

test('in a Review, a step slides its piece; a jump through the moves or to a key moment shows at once', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  await expect(paired.getByRole('button', { name: 'Start the Review' })).toBeVisible();
  await paired.keyboard.press('Home');
  await expect(square(paired, 'e2', 'Review board')).toHaveAccessibleName('e2, white pawn');
  await recordSlides(paired);
  // From the start to 2. Bc4 is three moves: a jump.
  const moves = paired.getByRole('region', { name: 'Game moves' });
  await moves.getByRole('button', { name: /^2\. Bc4/ }).click();
  await paired.getByRole('button', { name: 'After', exact: true }).click();
  await expect(square(paired, 'c4', 'Review board')).toHaveAccessibleName('c4, white bishop');
  await slides(paired);
  await paired.getByRole('button', { name: 'Next move' }).click();
  await expect.poll(() => slides(paired)).toEqual(['b8-c6']);
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect.poll(() => slides(paired)).toEqual(['c6-b8']);
  await moves.getByRole('button', { name: /^11\. Bxf7\+/ }).click();
  await expect(square(paired, 'c4', 'Review board')).toHaveAccessibleName('c4, white bishop');
  await expect(square(paired, 'f7', 'Review board')).toHaveAccessibleName('f7, black pawn');
  expect(await slides(paired)).toEqual([]);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await expect(paired.getByRole('region', { name: 'Move comparison' })).toBeVisible({ timeout: 90_000 });
  await slides(paired);
  // It opened on 12. Bg5, so the key moment still to see is a whole move back: a jump, not a slide.
  await expect(square(paired, 'f7', 'Review board')).toHaveAccessibleName('f7, black rook');
  await paired.getByRole('button', { name: 'Next moment' }).click();
  await expect(square(paired, 'f7', 'Review board')).toHaveAccessibleName('f7, black pawn');
  expect(await slides(paired)).toEqual([]);
});

test('the arrow keys do nothing while the promotion dialog is open, and step again once it closes', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const line = ['a2a4', 'h7h6', 'a4a5', 'h6h5', 'a5a6', 'h5h4', 'a6b7', 'h4h3'];
  for (const uci of line) await play(paired, uci);
  const shows = (plies: number) =>
    expect(board(paired)).toHaveAttribute('data-fen', line.slice(0, plies).reduce((fen, uci) => playUci(fen, uci)?.fenAfter as string, INITIAL_FEN));
  await square(paired, 'b7').click();
  await square(paired, 'a8').click();
  const dialog = paired.getByRole('dialog', { name: 'Choose a piece to promote to' });
  await expect(dialog).toBeVisible();
  for (const key of ['ArrowLeft', 'Home', 'ArrowUp']) await paired.keyboard.press(key);
  await expect(dialog).toBeVisible();
  await shows(8);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await paired.keyboard.press('ArrowLeft');
  await shows(7);
});

test('on a phone, the move list keeps the move just played in view once its Move Grade arrives', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/board`);
  const list = paired.getByRole('list', { name: 'Moves' });
  const current = list.locator('li.current');
  /** Whether the current move shows whole inside the move list's own scroll box. */
  const currentInView = async () => {
    const box = await list.boundingBox();
    const item = await current.boundingBox();
    return Boolean(box && item && item.y >= box.y - 1 && item.y + item.height <= box.y + box.height + 1);
  };
  const hidden: string[] = [];
  for (const [i, m] of (game('iinnkv77').moves.slice(0, 40) as GradedMove[]).entries()) {
    await play(paired, m.uci);
    await expect(list.getByRole('listitem')).toHaveCount(i + 1);
    // Its Move Grade badge arrives a moment later and widens the item, often onto a new row.
    await expect(current.getByRole('button')).toHaveAccessibleName(/, (Best|Good|Inaccuracy|Mistake|Blunder)$/);
    if (!(await currentInView())) hidden.push(`ply ${i + 1}, ${m.san}`);
  }
  expect(hidden).toEqual([]);
});

test('an illegal move is refused on the board', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e5');
  await expect(paired.getByText('That move isn’t legal.')).toBeVisible();
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(0);
});

test('an illegal move says why when the reason is the Player’s own king: in check, moving into check, or pinned', async ({ paired, app }) => {
  const at = async (fen: string) => {
    await paired.goto(`${app.url}/#/puzzles`);
    await paired.goto(`${app.url}/#/board`);
    await setUpBoard(paired, fen);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', fen);
  };
  const status = paired.getByRole('status').filter({ hasText: /king|legal/ });
  // Black's rook on e8 checks the white king: a pawn move doesn't get it out, and e2 is still in check.
  await at('4r1k1/8/8/8/8/8/P7/4K3 w - - 0 1');
  await play(paired, 'a2a3');
  await expect(status).toHaveText('White’s king is in check, and that move doesn’t get it out of check.');
  await play(paired, 'e1e2');
  await expect(status).toHaveText('White’s king can’t go to e2: it would be in check there.');
  // The knight on e2 shields its king from the rook, so it can't move off the file.
  await at('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1');
  await play(paired, 'e2c3');
  await expect(status).toHaveText('White’s knight on e2 is pinned to its king by the rook on e8: moving it would put that king in check.');
  // Any other reason is about how the piece moves: the plain line.
  await play(paired, 'e2e4');
  await expect(status).toHaveText('That move isn’t legal.');
  await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(0);
});

test('the king castles when the Player clicks it and then its own rook, as on Lichess', async ({ paired, app }) => {
  const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
  await paired.goto(`${app.url}/#/board`);
  await setUpBoard(paired, fen);
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', fen);
  await play(paired, 'e1h1');
  const moves = paired.getByRole('list', { name: 'Moves' }).getByRole('button');
  await expect(moves).toHaveCount(1);
  await expect(moves.nth(0)).toHaveAccessibleName(/ O-O(, \w+)?$/);
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', playUci(fen, 'e1g1')!.fenAfter);
  // Black's king to its rook on a8: castles queenside.
  await play(paired, 'e8a8');
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', playUci(playUci(fen, 'e1g1')!.fenAfter, 'e8c8')!.fenAfter);
  await expect(moves.nth(1)).toHaveAccessibleName(/ O-O-O(, \w+)?$/);
  // A king off its starting square doesn't castle: a click on its rook picks the rook up instead.
  const offHome = '4k3/8/8/8/8/8/8/5K1R w - - 0 1';
  await paired.goto(`${app.url}/#/puzzles`);
  await paired.goto(`${app.url}/#/board`);
  await setUpBoard(paired, offHome);
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', offHome);
  await square(paired, 'f1').click();
  await square(paired, 'h1').click();
  await square(paired, 'h5').click();
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', playUci(offHome, 'h1h5')!.fenAfter);
});

test('a click on the other side’s piece names the side to move, capitalised', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await square(paired, 'e7').click();
  await expect(paired.getByText('It’s White’s move.', { exact: true })).toBeVisible();
});

test('the Board says when the game is over, and stepping back takes it away', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  const result = paired.getByRole('status', { name: 'Result' });
  await expect(result).toHaveText('');
  for (const uci of ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']) await play(paired, uci);
  await expect(result).toHaveText('Checkmate. White wins.');
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(result).toHaveText('');
});

test('on a phone the Why Question box is wide enough for its placeholder', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/board`);
  const input = paired.getByRole('textbox', { name: 'Your Why Question' });
  await expect(input).toBeVisible();
  const room = await input.evaluate((el: HTMLInputElement) => {
    const style = getComputedStyle(el);
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) throw new Error('No canvas');
    ctx.font = style.font;
    return el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - ctx.measureText(el.placeholder).width;
  });
  expect(room).toBeGreaterThanOrEqual(0);
});

test('with reduced motion the Winning Chances bar jumps instead of sliding', async ({ paired, app }) => {
  await paired.emulateMedia({ reducedMotion: 'reduce' });
  await paired.goto(`${app.url}/#/board`);
  const durations = await paired.getByTestId('bar-fill').evaluate((el) => getComputedStyle(el).transitionDuration.split(',').map((d) => parseFloat(d)));
  expect(Math.max(...durations)).toBeLessThan(0.01);
});

test('a Why Question is answered with Engine moves only, and the brief is recorded', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  await play(paired, 'e7e5');
  await play(paired, 'd1h5');
  await expect(paired.getByRole('button', { name: /Move 2\. Qh5, / })).toBeVisible();
  await paired.getByLabel('Your Why Question').fill('Why not develop a knight?');
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Qh5 is graded');

  const calls = await app.rows<{ job: string; brief: string; model: string }>('coach_calls');
  expect(calls).toHaveLength(1);
  const call = calls[0] as { job: string; brief: string; model: string };
  expect(call.job).toBe('why');
  expect(call.model).toBe('opus');
  const brief = JSON.parse(call.brief) as Record<string, unknown> & { move: { san: string }; question: string };
  expect(brief.move.san).toBe('Qh5');
  expect(brief.question).toBe('Why not develop a knight?');
  // Every arrow on the board comes from the Engine's candidates or the move itself.
  const arrows = paired.getByRole('img', { name: /^Arrow / });
  await expect(arrows.first()).toBeVisible();
});

test('a Why Question about en passant distinguishes the checker from the landing square', async ({ paired, app }) => {
  const fen = '5rk1/pR4pp/2p5/3pP3/4KP2/2P5/P5PP/8 w - d6 0 32';
  await paired.goto(`${app.url}/#/board`);
  await setUpBoard(paired, fen);
  await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', fen);
  await paired.getByLabel('Your Why Question').fill('Does exd6 get me out of check?');
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  const conversation = paired.getByLabel('Coach conversation');
  await expect(conversation).toContainText("takes Black's pawn on d5 en passant, landing on d6");
  await coachIdle(paired);
  await expect(conversation).not.toContainText('pawn on d6');
  const [question] = await app.rows<{ answer: string }>('coach_questions');
  expect(JSON.parse(question?.answer ?? '{}')).toMatchObject({
    after: 'exd6', sideToMove: 'black', legal: { total: 17, king: 1, takeLast: 0, kingTakeLast: 0 },
  });
});

test('a Why Question still on its way when the Player starts a New board is dropped, and the next one is answered', async ({ paired, app }) => {
  // Hold the Coach's answer back, as the real Coach, which is slow, would.
  let holding = true;
  const held: (() => void)[] = [];
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    const asks = new Set<string>();
    ws.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id: string; type: string };
      if (msg.type === 'coach.ask') asks.add(msg.id);
      server.send(m);
    });
    server.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id?: string };
      if (holding && msg.id && asks.has(msg.id)) held.push(() => ws.send(m));
      else ws.send(m);
    });
  });
  await paired.goto(`${app.url}/#/board`);
  // A fresh connection, through the route.
  await paired.reload();
  await expect(connection(paired)).toHaveText(/Desktop connected/);
  // From here on: WebKit also reports the loads the reload cut short.
  const errors: Error[] = [];
  paired.on('pageerror', (err) => errors.push(err));
  await play(paired, 'e2e4');
  await paired.getByLabel('Your Why Question').fill('Why the centre pawn?');
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await newBoard(paired);
  holding = false;
  for (const send of held.splice(0)) send();
  // The late answer was about the board before: it never shows in the new conversation.
  await play(paired, 'd2d4');
  await paired.getByLabel('Your Why Question').fill('Why this pawn?');
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const log = paired.getByLabel('Coach conversation');
  await expect(log.locator('.entry')).toHaveCount(2);
  await expect(log.locator('.entry.from-player')).toHaveText('You: Why this pawn?');
  await expect(log).not.toContainText('Why the centre pawn?');
  expect(errors).toEqual([]);
});

test('a Why Question about a move the Engine didn’t list gets that move graded, explained and drawn', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. O-O, and the Player asks about 4. Nxe5, which isn't among the Engine's lines.
  for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'c6d4', 'e1g1']) await play(paired, uci);
  await expect(paired.getByRole('button', { name: /Move 4\. O-O, / })).toBeVisible();
  await paired.getByLabel('Your Why Question').fill('Why not Nxe5?');
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  // The fake Coach answers about it from the brief's facts, and the guard lets its arrow through.
  await expect(paired.getByLabel('Coach conversation')).toContainText("You asked about Nxe5: it is graded Inaccuracy. It takes Black's pawn on e5");
  await expect(paired.getByRole('img', { name: 'Arrow f3 to e5 (went wrong)' })).toBeVisible();
  const [call] = await app.rows<{ brief: string; stripped: string }>('coach_calls');
  const brief = JSON.parse(call?.brief ?? '{}') as { candidates: { san: string; asked?: true }[] };
  expect(brief.candidates.filter((c) => c.asked)).toEqual([expect.objectContaining({ san: 'Nxe5', uci: 'f3e5', grade: 'Inaccuracy' })]);
  expect(JSON.parse(call?.stripped ?? '[]')).toEqual([]);
});

test('the Engine looks at a Why Question before the Coach answers, on Thrifty too', async ({ paired, app }) => {
  const ask = async (): Promise<void> => {
    await paired.goto(`${app.url}/#/board`);
    // The second time in a new conversation: the Board keeps the one before.
    await paired.reload();
    for (const uci of ['e2e4', 'e7e5', 'd1h5']) await play(paired, uci);
    await expect(paired.getByRole('button', { name: /Move 2\. Qh5, / })).toBeVisible();
    await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
    await coachIdle(paired);
  };
  const model = async () => (await app.rows<{ model: string }>('coach_calls')).at(-1)?.model;
  await ask();
  // The app looks at the reply to Qh5 and at the better move, and the fake Coach names what it found.
  const conversation = paired.getByLabel('Coach conversation');
  await expect(conversation).toContainText('I checked with the Engine: after');
  await expect(conversation).toContainText('Lines the Engine checked:');
  const questions = await app.rows<{ question: string; answer: string }>('coach_questions');
  expect(questions.map((q) => JSON.parse(q.question))).toEqual([{ line: ['Qh5'], move: 'd6' }, { line: ['Nf3'] }]);
  expect(JSON.parse(questions[0]?.answer ?? '{}')).toMatchObject({ sideToMove: 'black', questionsLeft: 2 });
  expect(await model()).toBe('opus');

  // On Thrifty as well, where Sonnet answers what the Player asks.
  await paired.goto(`${app.url}/#/settings`);
  await paired.getByRole('radio', { name: /^Thrifty/ }).check();
  await expect(paired.getByRole('group', { name: 'Coach quality' }).getByRole('status')).toHaveText('Saved.');
  await ask();
  await expect.poll(model).toBe('sonnet');
  expect(await app.rows('coach_questions')).toHaveLength(4);
});

test('a line the Player asks about is checked first, and a tap plays it out on the board', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  for (const uci of ['e2e4', 'e7e5', 'd1h5']) await play(paired, uci);
  await paired.getByLabel('Your Why Question').fill('What if I play Nf3, they answer Nc6 and I go Bb5?');
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const [asked] = await app.rows<{ question: string }>('coach_questions');
  expect(JSON.parse(asked?.question ?? '{}')).toEqual({ line: ['Nf3', 'Nc6'], move: 'Bb5' });
  // The line starts where the question was asked, before Qh5, and ends where the answer does, which names no reply.
  await paired.getByRole('button', { name: '2. Nf3 Nc6 3. Bb5', exact: true }).click();
  await expect(square(paired, 'b5')).toHaveAccessibleName(/white bishop/);
  await expect(square(paired, 'c6')).toHaveAccessibleName(/black/);
  await expect(square(paired, 'h5')).toHaveAccessibleName(/empty/);
  // The answer stays to read beside it, and the game keeps Qh5.
  await expect(paired.getByLabel('Coach conversation')).toContainText('I checked Bb5 with the Engine after Nf3 Nc6');
  await paired.getByRole('tab', { name: 'Moves' }).click();
  await expect(paired.getByRole('button', { name: /Move 2\. Qh5, / })).toBeVisible();
});

test('asked for the numbers, the Coach quotes the Winning Chances the bar shows either side of the move', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  for (const uci of MOVES.slice(0, 5)) await play(paired, uci);
  await expect(paired.getByRole('button', { name: /Move 3\. Bc4, / })).toBeVisible();
  // The bar shows the Engine's best line in the position on the board: 53% after 3. Bc4, and 53% before it.
  const bar = chancesBar(paired);
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  await paired.getByRole('button', { name: 'Last position' }).click();

  // Asked only why, it isn't given them: the bar already shows them.
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Bc4 is graded Good.');
  await expect(paired.getByLabel('Coach conversation')).not.toContainText('winning chances');

  const box = paired.getByLabel('Your Why Question');
  await box.fill('How did the winning chances change?');
  await box.press('Enter');
  await coachIdle(paired);
  // The fake Coach repeats the brief's Winning Chances word for word, as the real Coach is told to.
  await expect(paired.getByLabel('Coach conversation')).toContainText('Bc4 is graded Good. Before it, White’s winning chances: 53%. After it, White’s winning chances: 53%.');

  // A Black move: the Coach still quotes White's, as the bar and the Engine lines name them (#52).
  await play(paired, MOVES[5]!);
  await paired.getByRole('tab', { name: 'Moves' }).click();
  await expect(paired.getByRole('button', { name: /Move 3… Bc5, / })).toBeVisible();
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  await paired.getByRole('button', { name: 'Last position' }).click();
  await box.fill('How did the winning chances change?');
  await box.press('Enter');
  await coachIdle(paired);
  const said = /Bc5 is graded \w+\. Before it, White’s winning chances: 53%\. After it, White’s winning chances: (\d+)%\./;
  await expect(paired.getByLabel('Coach conversation')).toContainText(said);
  const after = said.exec(await paired.getByLabel('Coach conversation').innerText())?.[1];
  // The bar moves while the Engine still searches, and settles on the number the Coach was given.
  await expect(bar).toHaveAccessibleName(`Winning Chances bar: White’s winning chances: ${after}%`);
  await expect(paired.getByLabel('Coach conversation')).not.toContainText('Black’s winning chances');
});

test('a Why Question stops at 300 characters, and the Player sees how many are left', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  const input = paired.getByLabel('Your Why Question');
  const left = paired.getByTestId('why-chars-left');
  await input.fill('Why e4?');
  await expect(left).toBeHidden();
  await input.fill('Why '.repeat(70));
  await expect(left).toHaveText('20 characters left');
  await input.fill('Why not d4 instead? '.repeat(250));
  await expect(input).toHaveValue('Why not d4 instead? '.repeat(250).slice(0, 300));
  await expect(left).toHaveText('0 characters left');
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const calls = await app.rows<{ brief: string }>('coach_calls');
  expect((JSON.parse((calls[0] as { brief: string }).brief) as { question: string }).question).toHaveLength(299);
});

test('a question the desktop refuses shows its error and stays in the box, not as sent', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  const input = paired.getByLabel('Your Why Question');
  // Past the box's limit, as a modified page could send.
  await input.evaluate((el: HTMLInputElement) => el.removeAttribute('maxlength'));
  const long = 'Why not d4 instead? '.repeat(20).trim();
  await input.fill(long);
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  const log = paired.getByLabel('Coach conversation');
  await expect(log).toContainText('A question can be at most 300 characters.');
  await expect(log).not.toContainText('You:');
  await expect(input).toHaveValue(long);
  expect(await app.rows('coach_calls')).toHaveLength(0);
});

test('a Coach move the Engine never suggested is stripped before it reaches the board', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  await app.script({ kind: 'reply', reply: { text: 'Push the h-pawn.', arrows: [{ uci: 'h7h5', brush: 'red' }], highlights: [] } });
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Push the h-pawn.');
  await expect(paired.getByRole('img', { name: /^Arrow / })).toHaveCount(0);
  const calls = await app.rows<{ stripped: string }>('coach_calls');
  expect(JSON.parse((calls[0] as { stripped: string }).stripped)).not.toEqual([]);
});

test.describe('when the Engine can’t start', () => {
  // The offline app shell's service worker caches the Engine's files with requests the route below
  // never sees, and once it controls the page it would serve the Engine whatever the route says.
  test.use({ serviceWorkers: 'block' });

  test('the Player is told instead of left waiting', async ({ page, app }) => {
    // The Engine's files fail to load, as when a browser refuses the Engine's memory.
    await page.context().route('**/engine/**', (route) => route.abort());
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/board`);
    await play(page, 'e2e4');
    await expect(page.getByRole('alert')).toContainText('The Engine couldn’t start');
    // The board itself keeps working.
    await play(page, 'e7e5');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
    await page.context().unroute('**/engine/**');
    await page.getByRole('button', { name: 'Retry Engine' }).click();
    await expect(page.getByRole('button', { name: /^Move 1… e5, / })).toBeVisible();
  });

  test('the app tries again by itself', async ({ page, app }) => {
    let failing = true;
    await page.context().route('**/engine/**', (route) => (failing ? route.abort() : route.continue()));
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/board`);
    await play(page, 'e2e4');
    await expect(page.getByRole('alert')).toContainText('The Engine couldn’t start');
    failing = false;
    await expect(page.getByRole('button', { name: /^Move 1\. e4, / })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  /** The first `times` Engines crash in their first search, the way Stockfish now and then does in Safari's engine: a promise fails inside the Worker. */
  async function crashing(page: Page, times: number): Promise<() => number> {
    let started = 0;
    await page.context().route('**/engine-worker.js', async (route) => {
      const response = await route.fetch();
      const crash = `const run = self.onmessage; self.onmessage = (e) => String(e.data).startsWith('go') ? void Promise.reject(new Error('Out of bounds memory access')) : run(e);`;
      await route.fulfill({ response, body: `${await response.text()}\n${started++ < times ? crash : ''}` });
    });
    return () => started;
  }

  test('an Engine that crashes in a search is started again, and the opponent answers', { tag: '@browsers' }, async ({ page, app }) => {
    const started = await crashing(page, 1);
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/engine-game`);
    await page.getByRole('button', { name: 'Start the game' }).click();
    await play(page, 'e2e4', 'Engine Game board');
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
    // The move is graded too, which shows once the game is over.
    await resign(page);
    await expect(page.getByRole('button', { name: /^Move 1\. e4, / })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    // Safari's engine now and then crashes one more of its own (#323).
    expect(started()).toBeGreaterThan(1);
  });

  test('an Engine that keeps crashing says so and waits, and Retry goes on', async ({ page, app }) => {
    const started = await crashing(page, 3);
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/board`);
    await play(page, 'e2e4');
    await expect(page.getByRole('alert')).toContainText('The Engine keeps stopping.');
    expect(started()).toBe(3);
    await page.getByRole('button', { name: 'Retry Engine' }).click();
    await expect(page.getByRole('button', { name: /^Move 1\. e4, / })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('a download that stops is noticed, and starting again works', async ({ page, app }) => {
    // A phone that loses its connection halfway: the request stays open and nothing more arrives.
    let asked = 0;
    await page.context().route('**/engine/*.wasm', (route) => (asked++ === 0 ? undefined : route.continue()));
    await page.clock.install();
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/engine-game`);
    await page.getByRole('button', { name: 'Start the game' }).click();
    await play(page, 'e2e4', 'Engine Game board');
    await expect(page.getByRole('status', { name: 'Game status' })).toContainText('Loading the Engine');
    await expect.poll(() => asked).toBe(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
    // Second by second, so the desktop's answers keep up: a connection that comes back retries the Engine by itself.
    for (let second = 0; second < 21; second++) {
      await page.clock.runFor(1000);
      await page.waitForTimeout(50);
    }
    await expect(page.getByRole('alert')).toContainText('The Engine couldn’t start');
    await page.getByRole('button', { name: 'Retry Engine' }).click();
    await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
  });
});

test.describe('setting up a position', () => {
  // White mates with Rd8.
  const MATE_IN_ONE = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';

  test('a pasted FEN becomes the Board’s position, and the Engine reads it', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await setUpBoard(paired, MATE_IN_ONE);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', MATE_IN_ONE);
    await expect(paired.getByRole('form', { name: 'Set up a position' })).toHaveCount(0);
    await expect(chancesBar(paired)).toHaveAccessibleName('Winning Chances bar: White mates in 1');
    await paired.getByRole('tab', { name: 'Lines' }).click();
    // Lines 2 to 5 are behind More lines.
    await paired.getByRole('button', { name: /^More lines/ }).click();
    await expect(paired.getByRole('region', { name: 'Engine lines' }).getByRole('listitem').first()).toHaveAccessibleName(/^Engine line 1: 1\. Rd8#/);
    // The Player plays on from it as from any position.
    await play(paired, 'd1d8');
    await expect(paired.getByRole('status', { name: 'Result' })).toHaveText('Checkmate. White wins.');
  });

  test('a pasted PGN fills the move list from its first position, and the keys step through it', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await setUpBoard(paired, '[Event "Casual"]\n[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *');
    const moves = paired.getByRole('list', { name: 'Moves' }).getByRole('button');
    await expect(moves).toHaveCount(6);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', INITIAL_FEN);
    const ucis = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'];
    const fenAfter = (n: number): string => ucis.slice(0, n).reduce((fen, uci) => playUci(fen, uci)?.fenAfter ?? fen, INITIAL_FEN);
    await paired.keyboard.press('ArrowRight');
    await paired.keyboard.press('ArrowRight');
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', fenAfter(2));
    // Each move is graded as the Player steps to it.
    await expect(moves.nth(1)).toHaveAccessibleName(/^Move 1… e5, (Best|Good|Inaccuracy|Mistake|Blunder)$/);
    await paired.keyboard.press('End');
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', fenAfter(6));
  });

  test('a FEN that isn’t a legal position is refused, and the board stays as it was', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await play(paired, 'e2e4');
    const before = await fenOf(paired, 'Chess board');
    await setUpBoard(paired, '8/8/8/8 w - - 0 1');
    await expect(paired.getByRole('form', { name: 'Set up a position' }).getByRole('alert')).toHaveText(/^That FEN isn’t a legal position/);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', before);
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(1);
  });

  // After 3… Bc5 of the Italian Game.
  const ITALIAN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';

  /** A screenshot of the whole screen with this position on the Board, as a Player would take it. */
  async function screenshotOf(page: Page, url: string, fen: string): Promise<Buffer> {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(`${url}/#/board`);
    await setUpBoard(page, fen);
    await expect(board(page, 'Chess board')).toHaveAttribute('data-fen', fen);
    await page.waitForTimeout(400);
    const shot = await page.screenshot();
    await newBoard(page, false);
    return shot;
  }

  async function paste(page: Page, picture: Buffer, text = ''): Promise<void> {
    await page.evaluate(([bytes, words]) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(bytes!), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
      if (words) data.setData('text/plain', words);
      document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, [picture.toString('base64'), text]);
  }

  test('a pasted screenshot becomes the Board’s position, once the Player says who is to move', async ({ paired, app }) => {
    const picture = await screenshotOf(paired, app.url, ITALIAN);
    await paste(paired, picture);
    const form = paired.getByRole('form', { name: 'Set up a position' });
    await expect(form.getByRole('status')).toHaveText(/^Does the board match your picture\?/);
    const pieces = ITALIAN.split(' ')[0];
    const shown = board(paired, 'Chess board');
    // How many moves were played, a picture doesn't say.
    await expect(shown).toHaveAttribute('data-fen', `${pieces} w KQkq - 0 1`);
    await form.getByRole('radio', { name: 'Black' }).first().check();
    await expect(shown).toHaveAttribute('data-fen', `${pieces} b KQkq - 0 1`);
    await expect(shown).toHaveAttribute('data-orientation', 'white');
    // A square that was read wrong can be put right.
    await form.getByRole('combobox', { name: 'Change a square:' }).selectOption('f3');
    await form.getByRole('combobox', { name: 'f3' }).selectOption('Empty');
    await expect(shown).toHaveAttribute('data-fen', 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 0 1');
    await form.getByRole('button', { name: 'Done' }).click();
    await expect(form).toHaveCount(0);
    await expect(paired.getByRole('button', { name: 'Set up a position' })).toBeFocused();
    await play(paired, 'd7d6');
  });

  test('a screenshot from Black’s side is read from Black’s side, and only the side in check can be to move', async ({ paired, app }) => {
    const CHECK = 'rnbqkbnr/ppp2ppp/8/1B1pp3/4P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 3';
    const picture = await screenshotOf(paired, app.url, CHECK);
    await paste(paired, picture);
    const shown = board(paired, 'Chess board');
    await expect(shown).toHaveAttribute('data-fen', 'rnbqkbnr/ppp2ppp/8/1B1pp3/4P3/8/PPPP1PPP/RNBQK1NR b KQkq - 0 1');
    await expect(shown).toHaveAttribute('data-orientation', 'black');
    const form = paired.getByRole('form', { name: 'Set up a position' });
    await expect(form.getByText('Black is in check.')).toBeVisible();
    await expect(form.getByRole('radio', { name: 'White' }).first()).toBeDisabled();
    // Turned round, the same picture is another position.
    await form.getByRole('radio', { name: 'White' }).last().check();
    await expect(shown).toHaveAttribute('data-orientation', 'white');
  });

  test('an endgame whose pawns have nearly arrived is seen from the side the board’s numbers say', async ({ paired, app }) => {
    const pieces = '8/PP6/8/3k4/8/8/5ppK/8';
    for (const [toMove, side] of [['w', 'white'], ['b', 'black']]) {
      await paste(paired, await screenshotOf(paired, app.url, `${pieces} ${toMove} - - 0 1`));
      const shown = board(paired, 'Chess board');
      await expect(shown).toHaveAttribute('data-orientation', side!);
      await expect(shown).toHaveAttribute('data-fen', new RegExp(`^${pieces} `));
      await paired.getByRole('form', { name: 'Set up a position' }).getByRole('button', { name: 'Done' }).click();
    }
  });

  test('a question typed before its picture is pasted is kept, and can’t be asked about the position the picture replaces', async ({ paired, app }) => {
    const picture = await screenshotOf(paired, app.url, ITALIAN);
    const box = paired.getByRole('textbox', { name: 'Your Why Question' });
    await box.fill('Is my king safe?');
    await paste(paired, picture);
    await expect(box).toBeDisabled();
    await expect(paired.getByRole('form', { name: 'Set up a position' }).getByRole('status')).toHaveText(/^Does the board match/);
    await expect(box).toHaveValue('Is my king safe?');
    await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
    await expect.poll(() => app.coach.briefs.at(-1)).toMatchObject({ question: 'Is my king safe?', fen: `${ITALIAN.split(' ')[0]} w KQkq - 0 1` });
  });

  test('a picture without a board says so and leaves the Board alone, and pasted words stay words', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/settings`);
    const picture = await paired.screenshot();
    await paired.goto(`${app.url}/#/board`);
    await play(paired, 'e2e4');
    const before = await fenOf(paired, 'Chess board');
    await paste(paired, picture, 'words copied with a picture');
    const form = paired.getByRole('form', { name: 'Set up a position' });
    await expect(form).toHaveCount(0);
    await paste(paired, picture);
    await expect(form.getByRole('status')).toHaveText(/^No board could be read in this picture/);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', before);
    await form.getByRole('button', { name: 'Cancel' }).click();
    await expect(form).toHaveCount(0);
  });

  test('on a phone a picture is chosen from the form', { tag: '@browsers' }, async ({ paired, app }) => {
    const picture = await screenshotOf(paired, app.url, ITALIAN);
    await paired.setViewportSize({ width: 390, height: 664 });
    await paired.getByRole('button', { name: 'Board options' }).click();
    await paired.getByRole('menuitem', { name: 'Set up a position' }).click();
    await expect(paired.getByRole('button', { name: 'Choose a picture' })).toBeInViewport({ ratio: 1 });
    const chooser = paired.waitForEvent('filechooser');
    await paired.getByRole('button', { name: 'Choose a picture' }).click();
    await (await chooser).setFiles({ name: 'IMG_0001.PNG', mimeType: 'image/png', buffer: picture });
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', `${ITALIAN.split(' ')[0]} w KQkq - 0 1`);
  });

  test('closing the form, with Set up or Cancel, puts focus back on Set up a position', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    const toggle = paired.getByRole('button', { name: 'Set up a position' });
    await toggle.click();
    await expect(paired.getByRole('textbox', { name: /a FEN .* or a PGN/ })).toBeFocused();
    await paired.getByRole('button', { name: 'Cancel' }).click();
    await expect(toggle).toBeFocused();
    await setUpBoard(paired, MATE_IN_ONE);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', MATE_IN_ONE);
    await expect(toggle).toBeFocused();
    // A screen reader hears what was set up, since the board changed out of sight.
    await expect(paired.getByRole('status').filter({ hasText: /set up/ })).toHaveText('Position set up: White to move.');
    await setUpBoard(paired, '1. e4 e5 *');
    await expect(paired.getByRole('status').filter({ hasText: /set up/ })).toHaveText('Game set up at its first position. Step through its 2 moves with Next move, or the right arrow key.');
  });

  test('New board after a set-up shows the start position from White’s side', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await setUpBoard(paired, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-orientation', 'black');
    // The message about an illegal move goes with the position it was about.
    await play(paired, 'e7e4');
    await expect(paired.getByText('That move isn’t legal.')).toBeVisible();
    // A position with no moves played has nothing to lose: no question.
    await newBoard(paired, false);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', INITIAL_FEN);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-orientation', 'white');
    await expect(paired.getByText('That move isn’t legal.')).toHaveCount(0);
  });

  test('a move played on from a dead position gets no Move Grade, and the Board says why', async ({ paired, app }) => {
    const errors: string[] = [];
    paired.on('pageerror', (e) => errors.push(e.message));
    // A king and knight against a king: nobody can mate.
    await paired.goto(`${app.url}/#/board`);
    await setUpBoard(paired, '8/8/8/4k3/8/8/4K3/5N2 w - - 0 1');
    const result = paired.getByRole('status', { name: 'Result' });
    await expect(result).toHaveText('A draw: neither side has enough pieces left to mate. Moves played from here get no Move Grade.');
    await play(paired, 'e2e3');
    await play(paired, 'e5d5');
    const moves = paired.getByRole('list', { name: 'Moves' }).getByRole('button');
    await expect(moves).toHaveCount(2);
    await expect(moves.first()).toHaveAccessibleName('Move 1. Ke3');
    await expect(result).toHaveText(/^A draw: neither side has enough pieces left to mate/);
    expect(errors).toEqual([]);
  });

  test('playing the pasted game’s own next move steps to it and keeps the rest of the game', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await setUpBoard(paired, '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *');
    const moves = paired.getByRole('list', { name: 'Moves' }).getByRole('button');
    await expect(moves).toHaveCount(6);
    await play(paired, 'e2e4');
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', playUci(INITIAL_FEN, 'e2e4')?.fenAfter ?? '');
    await expect(moves).toHaveCount(6);
    await expect(moves.first()).toHaveAccessibleName(GRADED);
    // Any other move starts a variation from there, and the rest of the game stays (explore.spec.ts).
    await play(paired, 'd7d5');
    await expect(paired.getByRole('list', { name: 'Moves' }).getByRole('button', { name: /^Move / })).toHaveCount(6);
    await expect(paired.getByRole('list', { name: 'Variation from move 1. e4' }).getByRole('button')).toHaveCount(1);
  });

  test('holding → through a pasted game, the Engine searches only where the Player stops, and each position once', async ({ paired, app }) => {
    // A 49-move Lichess game (a Giuoco Piano).
    const game = (PGN_FIXTURES.split(/\n\n(?=\[Event)/)[0] as string).trim();
    await paired.goto(`${app.url}/#/board`);
    await expect(chancesBar(paired)).toHaveAttribute('aria-valuenow', /\d/);
    await recordSearches(paired);
    await setUpBoard(paired, game);
    const moves = paired.getByRole('list', { name: 'Moves' }).getByRole('button');
    await expect(moves).toHaveCount(49);
    await holdKey(paired, 'ArrowRight', 40);
    await expect(board(paired, 'Chess board')).toHaveAttribute('data-fen', fenOfPly(game, 40));
    await expect(moves.nth(39)).toHaveAccessibleName(GRADED);
    await expect(chancesBar(paired)).toHaveAttribute('aria-valuenow', /\d/);
    // Back one and on again: the move before gets its Move Grade.
    await paired.keyboard.press('ArrowLeft');
    await expect(moves.nth(38)).toHaveAccessibleName(GRADED);
    await paired.keyboard.press('ArrowRight');
    await expect(chancesBar(paired)).toHaveAttribute('aria-valuenow', /\d/);
    const searched = await searches(paired);
    // About three positions (40, 39 and 38), not one for each of the 40 stepped through.
    expect(searched.length).toBeLessThan(10);
    // Each position is searched once: going back to a graded move asks the Engine nothing again.
    expect(new Set(searched).size).toBe(searched.length);
  });
});

const GRADED = /, (Best|Good|Inaccuracy|Mistake|Blunder)$/;

/** Holds a key down as a keyboard repeats it, about 30 times a second, from inside the page so the test's own speed doesn't count. */
async function holdKey(page: Page, key: string, repeats: number): Promise<void> {
  await page.evaluate(
    ([key, repeats]) =>
      new Promise<void>((done) => {
        let n = 0;
        const timer = setInterval(() => {
          (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
          if (++n === repeats) {
            clearInterval(timer);
            done();
          }
        }, 30);
      }),
    [key, repeats] as const,
  );
}

/** The position after `ply` moves of a PGN. */
function fenOfPly(pgn: string, ply: number): string {
  const { startFen, moves } = parseSinglePgn(pgn);
  return moves.slice(0, ply).reduce((fen, uci) => playUci(fen, uci)?.fenAfter ?? fen, startFen);
}

/** Records each position the browser Engine is asked to search, from the commands sent to its Worker. */
async function recordSearches(page: Page): Promise<void> {
  await page.evaluate(() => {
    const searched: string[] = [];
    (window as unknown as { searched: string[] }).searched = searched;
    const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const [command] = args;
      if (typeof command === 'string' && command.startsWith('position fen ')) searched.push(command.slice('position fen '.length));
      post.apply(this, args);
    } as Worker['postMessage'];
  });
}

/** The positions searched since recording began, in order. */
async function searches(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window as unknown as { searched: string[] }).searched]);
}

test('the Move Grade symbol sits in the middle of its circle on the board', { tag: '@browsers' }, async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/board`);
  await play(paired, 'e2e4');
  const symbol = paired.getByRole('img', { name: 'Best on e4' });
  await expect(symbol).toBeVisible();
  // Read from the pixels: WebKit once drew the star half out of its circle while its box said it was centred.
  const picture = `data:image/png;base64,${(await symbol.screenshot()).toString('base64')}`;
  const offset = await paired.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    // The star's pale green, on the circle's dark green: how far its middle is from the circle's.
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const middle = (matches: (r: number, g: number, b: number) => boolean) => {
      const rows: number[] = [];
      for (let at = 0; at < data.length; at += 4) {
        if (matches(data[at]!, data[at + 1]!, data[at + 2]!)) rows.push(Math.floor(at / 4 / canvas.width));
      }
      return rows.reduce((sum, y) => sum + y, 0) / rows.length;
    };
    const circle = middle((r, g, b) => g > r + 40 && g > b + 30 && g < 130);
    const star = middle((r, g, b) => g > 200 && g > r + 10 && g > b + 10);
    return Math.abs(star - circle) / canvas.height;
  }, picture);
  expect(offset).toBeLessThan(0.1);
});

test.describe('at the Engine settings Players get', () => {
  // Verify mode keeps the Engine to one thread. A release (start.ts) tries the multi-threaded build
  // first, which crashes in WebKit while it starts: the app must notice and go on with the
  // single-threaded one. No game to look through, so the desktop leaves the computer to the browser.
  test.use({ seed: 'empty', appOptions: { engine: { depth: 14, multiPv: 5, singleThread: false } } });

  test('every move is graded', { tag: '@browsers' }, async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    expect(await paired.evaluate(() => crossOriginIsolated)).toBe(true);
    const current = paired.getByRole('list', { name: 'Moves' }).locator('li.current').getByRole('button');
    for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']) {
      await play(paired, uci);
      await expect(current).toHaveAccessibleName(/, (Best|Good|Inaccuracy|Mistake|Blunder)$/, { timeout: 60_000 });
    }
    await paired.getByRole('tab', { name: 'Lines' }).click();
    await expect(paired.getByRole('region', { name: 'Engine lines' }).getByText('Depth 14')).toBeAttached({ timeout: 60_000 });
    await expect(paired.getByRole('alert')).toHaveCount(0);
  });
});

test('Board keeps the line, grades, cursor and unsent question across a visit, Back and reload', async ({ paired: page, app }) => {
  await page.goto(`${app.url}/#/board`);
  for (const uci of ['e2e4', 'e7e5', 'g1f3']) await play(page, uci);
  const moves = page.getByRole('list', { name: 'Moves' }).getByRole('button');
  await expect(moves.last()).toHaveAccessibleName(/Nf3, (Best|Good|Inaccuracy|Mistake|Blunder)/);
  const graded = await moves.last().getAttribute('aria-label');
  await page.getByRole('button', { name: 'Previous move' }).click();
  const before = await fenOf(page);
  const question = page.getByRole('textbox', { name: 'Your Why Question' });
  await question.fill('Is the other knight safer?');
  await page.getByRole('link', { name: 'Player Profile' }).click();
  await expect(page.getByRole('heading', { name: 'Player Profile' })).toBeVisible();
  await page.goBack();
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(board(page)).toHaveAttribute('data-fen', before);
    await expect(moves).toHaveCount(3);
    await expect(moves.last()).toHaveAttribute('aria-label', graded!);
    await expect(question).toHaveValue('Is the other knight safer?');
  }
  await play(page, 'b1c3');
  const variation = await fenOf(page);
  await page.reload();
  await expect(board(page)).toHaveAttribute('data-fen', variation);
  await page.getByRole('button', { name: 'Back to the main line' }).click();
  await expect(board(page)).toHaveAttribute('data-fen', before);
  await newBoard(page);
  await page.reload();
  await expect(question).toHaveValue('');
  await expect(moves).toHaveCount(0);
  expect(await app.rows('coach_calls')).toHaveLength(0);
});

test('on the smallest phone, no Move Grade covers the next move in the list', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 320, height: 568 });
  await paired.goto(`${app.url}/#/board`);
  for (const uci of ['e2e4', 'e7e5', 'd1h5', 'b8c6']) await play(paired, uci);
  const item = paired.getByRole('button', { name: 'Move 2. Qh5, Inaccuracy' });
  await expect(item).toBeVisible();
  expect(await item.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
