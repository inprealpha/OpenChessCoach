// The visible area inside a phone browser. The browser itself supplies the address and tab bars.
import { CoachClient } from '../../packages/backend/src/client.ts';
import { playUci } from '../../packages/shared/src/chess.ts';
import { board, coachIdle, expect, fenOf, play, square, test } from '../fixtures/app.ts';

const REVIEW = 'Review board';

test.describe('Review on an upright phone', () => {
  test.use({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true });

  test('the moment arrows follow a score cell between key moments', async ({ paired: page, app }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const previous = button('Previous key moment');
    const next = button('Next key moment');
    const nd3 = button('See position after 19… Nd3');
    await page.goto(`${app.url}/#/review/1`);
    await button('Start the Review').tap();
    await next.tap({ timeout: 90_000 });
    await next.tap();
    await expect(button('Open notes for moment 3 of 4')).toBeInViewport();
    const d5 = await fenOf(page);
    await nd3.tap();
    await expect(page.getByLabel('Your Why Question')).toHaveAttribute('placeholder', 'Why 19… Nd3?');
    await expect(previous).toBeEnabled();
    await expect(next).toBeEnabled();
    await previous.tap();
    await expect(board(page)).toHaveAttribute('data-fen', d5);
    await nd3.tap();
    await next.tap();
    await expect(button('Open notes for moment 4 of 4')).toBeInViewport();
    await expect(page.getByRole('button', { name: /^Try Qxd5/ })).toBeInViewport();
    await expect(next).toBeDisabled();
  });

  test('question drafts return only on the matching game or branch position', async ({ paired: page, app }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const draft = page.getByRole('textbox', { name: 'Your Why Question' });
    const next = button('Next key moment');
    const tryLine = async () => {
      await page.getByRole('button', { name: /^Try Qxd5/ }).tap();
      for (const san of ['…Rxd5', 'Bxc5', '…Rd3', 'Be3']) await button('Play ' + san).tap();
      await button('Ask why').tap();
    };
    await page.goto(`${app.url}/#/review/1`);
    await button('Start the Review').tap();
    for (let i = 0; i < 3; i++) await next.tap({ timeout: 90_000 });
    await tryLine();
    await draft.fill('Why Be3 here?');
    await button('Show the board full size').tap();
    await button('Back to the game').tap();
    await button('Previous key moment').tap();
    await button('Ask why').tap();
    await expect(draft).toHaveAttribute('placeholder', 'Why 18. d5?');
    await expect(draft).toHaveValue('');
    await draft.fill('Why push now?');
    await button('Show the board full size').tap();
    await next.tap();
    await tryLine();
    await expect(draft).toHaveValue('Why Be3 here?');
    await button('Show the board full size').tap();
    await button('Previous key moment').tap();
    await button('Ask why').tap();
    await expect(draft).toHaveValue('Why push now?');
    await button('Ask the Coach why').tap();
    await coachIdle(page);
    const calls = (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why');
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]!.brief)).toMatchObject({ question: 'Why push now?', move: { san: 'd5' } });
  });

  test('a move made by hand keeps both branch controls through rotation', async ({ paired: page, app }) => {
    await page.goto(`${app.url}/#/review/1`);
    await page.getByRole('button', { name: 'Start the Review' }).tap();
    await expect(page.getByRole('table', { name: 'Moves around this moment' })).toBeVisible({ timeout: 90_000 });
    await play(page, 'a3b4', REVIEW);
    for (const [width, height] of [[393, 659], [659, 393], [375, 548], [393, 659], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      for (const name of ['Next key moment', 'Back to the game', 'Play …exf3']) {
        await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
      }
      if (height === 548) expect((await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(306);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  });

  test('the game and a saved alternative share the same position, with space for the next step', async ({ paired: page, app }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await page.goto(`${app.url}/#/review/1`);
    await button('Start the Review').tap();
    const score = page.getByRole('table', { name: 'Moves around this moment' });
    await expect(score).toBeInViewport({ ratio: 1, timeout: 90_000 });
    const moment = button('Open notes for moment 1 of 4');
    await expect(moment).toHaveAccessibleDescription('Before 11. Bxf7+ · White to play');
    await expect(moment.getByText('Before 11. Bxf7+')).toBeInViewport({ ratio: 1 });
    await expect(moment.getByText('White to play', { exact: false })).toBeInViewport({ ratio: 1 });
    await expect(board(page).getByRole('button', { name: 'c4, white bishop' })).toBeVisible();
    await expect(board(page).locator('line[data-kind]')).toHaveCount(2);
    await expect(board(page).locator('circle[aria-hidden=true]')).toHaveCount(1);
    await expect(score.getByRole('row').nth(1)).toHaveText('Whitea3Bxf7+Bg5');
    await expect(score.getByRole('row').nth(2)).toHaveText('Blackdxe4Rxf7Qd5');
    const start = await fenOf(page);
    const saved = await app.rows('reviews');
    const calls = await app.rows('coach_calls');
    for (const size of [
      { width: 320, height: 568 }, { width: 375, height: 548 }, { width: 390, height: 844 },
      { width: 430, height: 760 }, { width: 393, height: 659 },
    ]) {
      await page.setViewportSize(size);
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      await expect(score).toBeInViewport({ ratio: 1 });
      await expect(button('Ask why')).toBeInViewport({ ratio: 1 });
      await expect(button('Try axb4 48%')).toBeInViewport({ ratio: 1 });
      const box = (await board(page).boundingBox())!;
      const offsets = await board(page).locator('.coord').evaluateAll(labels => labels.map(label => {
        const cell = label.parentElement!.getBoundingClientRect();
        const mark = label.getBoundingClientRect();
        return label.classList.contains('rank')
          ? Math.abs(mark.y + mark.height / 2 - cell.y - cell.height / 2)
          : Math.abs(mark.x + mark.width / 2 - cell.x - cell.width / 2);
      }));
      expect(offsets).toHaveLength(16);
      expect(Math.max(...offsets)).toBeLessThan(1);
      if (size.height === 548) {
        expect(box.width).toBeGreaterThanOrEqual(306);
        await expect(score.getByRole('row')).toHaveCount(1);
        const played = score.getByRole('button', { name: 'See position after 11. Bxf7+' });
        await expect(played).toContainText('White 11.');
        expect((await played.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await played.press('ArrowRight');
        await expect(score.getByRole('button', { name: 'See position after 11… Rxf7' })).toBeFocused();
        await page.keyboard.press('ArrowLeft');
        await expect(played).toBeFocused();
      }
      const bar = (await page.getByRole('meter', { name: /^Winning Chances bar/ }).boundingBox())!;
      expect(Math.abs(box.x + box.width / 2 - size.width / 2)).toBeLessThan(1);
      expect(bar.x).toBeGreaterThan(box.x + box.width);
      expect(Math.abs(bar.height - box.height)).toBeLessThan(1);
      const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
      expect(dimensions).toEqual([size.width, size.height]);
    }
    expect((await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(352);

    // The full sheet pins the tabs above the selected moment again.
    await button('Open notes for moment 1 of 4').tap();
    const tabs = (await page.getByRole('tab', { name: 'Moments' }).boundingBox())!;
    const move = page.getByRole('button', { name: /^Show moment: move 11/ });
    await expect.poll(async () => (await move.boundingBox())!.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
    await button('Show the board full size').tap();
    await expect(score).toBeInViewport({ ratio: 1 });
    const game = await board(page).boundingBox();
    const action = (await button('Try axb4 48%').boundingBox())!;
    const after = playUci(start, 'a3b4')!.fenAfter;
    await button('Try axb4 48%').tap();
    await expect(board(page)).toHaveAttribute('data-fen', after);
    await expect(moment).not.toHaveAttribute('aria-describedby');
    for (const sq of ['a3', 'b4']) {
      const edge = await square(page, sq).evaluate(el => getComputedStyle(el, '::before').backgroundImage);
      expect(edge).toContain('linear-gradient');
    }
    const fork = page.getByRole('region', { name: 'Compare your line with the game' });
    await expect(fork).toContainText('Black to move');
    await expect(fork).toContainText('Bxf7+');
    await expect(button('Back to the game')).toBeInViewport({ ratio: 1 });
    await expect(button('Play …exf3')).toBeInViewport({ ratio: 1 });
    expect(await board(page).boundingBox()).toEqual(game);
    expect(Math.abs((await button('Play …exf3').boundingBox())!.y - action.y)).toBeLessThan(2);
    await button('Play …exf3').tap();
    const reply = playUci(after, 'e4f3')!.fenAfter;
    await expect(board(page)).toHaveAttribute('data-fen', reply);
    await expect(fork).toContainText('White to move');
    await button('Play Qxf3').tap();
    await expect(board(page)).toHaveAttribute('data-fen', playUci(reply, 'd1f3')!.fenAfter);
    await button('Back to the game').tap();
    await expect(board(page)).toHaveAttribute('data-fen', start);
    await expect(moment).toHaveAccessibleDescription('Before 11. Bxf7+ · White to play');
    await expect(score).toBeInViewport({ ratio: 1 });
    expect(await app.rows('reviews')).toEqual(saved);
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('a tap anywhere on the description reveals the note beside a playable board', async ({ paired: page, app }) => {
    const button = (name: RegExp) => page.getByRole('button', { name });
    const explanation = page.getByRole('region', { name: 'Explanation for 11. Bxf7+' });
    const caption = button(/^Take the bishop\. If …exf3, play Qxf3\./);
    await page.goto(`${app.url}/#/review/1`);
    await button(/^Start the Review$/).tap();
    await expect(caption).toBeInViewport({ ratio: 1, timeout: 90_000 });
    const start = await fenOf(page);
    const calls = await app.rows('coach_calls');
    const chances = page.getByRole('region', { name: 'White’s winning chances after each move' });
    await expect(chances.getByText('White’s winning chances', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(chances).toContainText('White 35%');
    await expect(chances).toContainText('White 48%');
    for (const [width, height, minimum] of [[393, 659, 304], [375, 548, 241], [375, 635, 280], [390, 844, 346]] as const) {
      await page.setViewportSize({ width, height });
      const full = (await board(page).boundingBox())!.width;
      for (const point of [0.03, 0.5, 0.96]) {
        const bounds = (await caption.boundingBox())!;
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        await page.touchscreen.tap(bounds.x + bounds.width * point, bounds.y + bounds.height - 12);
        await expect(explanation).toBeInViewport({ ratio: 1 });
        await expect(explanation).toContainText('Bxf7+');
        await expect(explanation).toContainText('axb4');
        if (width >= 390) await expect(explanation.getByText('White’s winning chances after each move')).toBeInViewport({ ratio: 1 });
        await expect(board(page)).toHaveAttribute('data-fen', start);
        await expect(board(page)).toBeInViewport({ ratio: 1 });
        expect((await board(page).boundingBox())!.width).toBeGreaterThanOrEqual(minimum);
        await expect(button(/^Ask why$/)).toBeInViewport({ ratio: 1 });
        await expect(button(/^Try axb4/)).toBeInViewport({ ratio: 1 });
        await button(/Bxf7\+.*Less$/).tap();
        await expect(explanation).toHaveCount(0);
        await expect(caption).toBeInViewport({ ratio: 1 });
        expect((await board(page).boundingBox())!.width).toBe(full);
      }
    }
    // Touching the comparison also opens the explanation. Leave it by playing directly.
    const area = (await chances.boundingBox())!;
    await page.touchscreen.tap(area.x + area.width / 2, area.y + area.height / 2);
    await expect(explanation).toBeInViewport({ ratio: 1 });
    await square(page, 'a3').tap();
    await square(page, 'b4').tap();
    await expect(explanation).toHaveCount(0);
    await button(/^Black can take the knight on f3/).tap();
    const line = page.getByRole('region', { name: 'Explanation for 11. axb4' });
    await expect(line).toContainText('White can take back with Qxf3.');
    await expect(line).toContainText('Engine line');
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(button(/^Play …exf3$/)).toBeInViewport({ ratio: 1 });
    await button(/^Play …exf3$/).tap();
    await expect(line).toHaveCount(0);
    await button(/^Back to the game$/).tap();
    await expect(board(page)).toHaveAttribute('data-fen', start);
    await expect(caption).toBeInViewport({ ratio: 1 });
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('the consequences and a long saved Coach response can be read separately without leaving the board', async ({ paired: page, app }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const caption = page.getByRole('button', { name: /^Take the bishop/ });
    const note = page.getByRole('region', { name: 'Explanation for 11. Bxf7+' });
    const raw = 'Look at the attacked knight first. ' + 'Which of your pieces could take back? '.repeat(14) + 'Now compare the captures.';
    const consequence = 'If Black takes the knight with …exf3, Qxf3 takes back.';
    await app.script({ kind: 'reply', reply: {} }); // The overview comes first.
    await app.script({ kind: 'reply', reply: { text: raw } });
    await page.goto(`${app.url}/#/review/1`);
    await button('Start the Review').tap();
    await expect(caption).toBeVisible({ timeout: 90_000 });
    const start = await fenOf(page);
    const calls = await app.rows('coach_calls');
    await caption.press('Enter');
    await expect(note).toBeFocused();
    await expect(note).toContainText('The e4 pawn still attacks your knight on f3.');
    await expect(note).toContainText(consequence);
    await expect(note).toContainText('Mistake');
    await expect(note).not.toContainText(raw);
    await button('Coach’s notes').press('Enter');
    await expect(note).toBeFocused();
    await expect(note).toContainText(raw);
    await expect(note).not.toContainText(consequence);
    await note.press('End');
    await expect.poll(() => note.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(button('Compare moves')).toBeInViewport({ ratio: 1 });
    await expect(button('Try axb4 48%')).toBeInViewport({ ratio: 1 });
    await button('Compare moves').tap();
    // The End key can still be scrolling when the comparison replaces the long note.
    await expect(note.getByText('White’s winning chances after each move')).toBeInViewport({ ratio: 1 });
    await expect.poll(() => note.evaluate((el) => el.scrollTop)).toBe(0);
    await button('Coach’s notes').tap();
    await button('11. Bxf7+ Mistake Less').tap();
    await caption.tap();
    await expect(note).toContainText(consequence);
    await button('Coach’s notes').tap();
    await page.keyboard.press('Escape');
    await expect(caption).toBeFocused();
    await button('Next key moment').tap();
    await button('Previous key moment').tap();
    await caption.tap();
    await expect(note).toContainText('The e4 pawn still attacks your knight on f3.');
    await expect(board(page)).toHaveAttribute('data-fen', start);

    // Widening the screen offers the same full response by the board.
    await page.setViewportSize({ width: 1280, height: 800 });
    await button('Coach’s notes').click();
    const saved = page.getByRole('region', { name: 'Coach’s notes for 11. Bxf7+' });
    await expect(saved).toContainText(raw);
    await saved.press('End');
    await expect(button('Compare moves')).toBeInViewport({ ratio: 1 });
    await button('Compare moves').click();
    await expect(page.getByRole('table', { name: 'Moves around this moment' })).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toHaveAttribute('data-fen', start);
    expect(await app.rows('coach_calls')).toEqual(calls);
  });

  test('large text and safe insets leave the moment, its reply and both arrows in reach', async ({ paired: page, app }) => {
    const button = (name: RegExp) => page.getByRole('button', { name });
    await page.goto(`${app.url}/#/review/1`);
    await button(/^Start the Review$/).tap();
    const tryMove = button(/^Try axb4/);
    await expect(tryMove).toBeVisible({ timeout: 90_000 });
    const fits = async (width: number, height: number) => {
      await expect.poll(() => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
      for (const control of [board(page), button(/^Previous key moment$/), button(/^Next key moment$/)]) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
    };
    for (const [width, height, css] of [
      [390, 844, '--inset-t:59px;--inset-b:34px'],
      [320, 568, 'font-size:100%'],
      [393, 659, 'font-size:150%'],
      [375, 548, 'font-size:200%'],
      [320, 568, 'font-size:200%'],
    ] as const) {
      await page.setViewportSize({ width, height });
      const style = await page.addStyleTag({ content: `:root { ${css} }` });
      await fits(width, height);
      if (css !== 'font-size:200%') await expect(button(/^Open notes for moment 1/).getByText('White to play', { exact: false })).toBeInViewport({ ratio: 1 });
      await expect(tryMove).toBeInViewport({ ratio: 1 });
      await button(/^Take the bishop/).tap();
      const notes = page.getByRole('region', { name: 'Explanation for 11. Bxf7+' });
      await expect(notes).toBeInViewport({ ratio: 1 });
      expect((await notes.boundingBox())!.height).toBeGreaterThan(60);
      await tryMove.tap();
      await fits(width, height);
      const reply = button(/^Play …exf3$/);
      await expect(reply).toBeInViewport({ ratio: 1 });
      await button(/^Black can take the knight/).tap();
      await expect(page.getByRole('region', { name: 'Explanation for 11. axb4' })).toBeInViewport({ ratio: 1 });
      await expect(reply).toBeInViewport({ ratio: 1 });
      await button(/^Back to the game$/).tap();
      if (width === 320 && css === 'font-size:200%') {
        await button(/^Open notes for moment 1/).tap();
        await expect(button(/^Flip board$/)).toBeInViewport({ ratio: 1 });
        await expect(tryMove).toBeInViewport({ ratio: 1 });
        await button(/^Let the panel down$/).tap();
        await page.setViewportSize({ width: 568, height: 320 });
        await expect(tryMove).toBeInViewport({ ratio: 1 });
        await button(/^Take the bishop/).tap();
        await expect(tryMove).toBeInViewport({ ratio: 1 });
        await expect(button(/^Ask the Coach why$/)).toBeInViewport({ ratio: 1 });
      }
      await style.evaluate((element) => { element.parentNode?.removeChild(element); });
    }
  });

  test('the move, notes and next action stay beside the board on a sideways phone', async ({ paired: page, app }) => {
    const button = (name: RegExp) => page.getByRole('button', { name });
    await page.goto(`${app.url}/#/review/1`);
    await button(/^Start the Review$/).tap();
    const tryMove = button(/^Try axb4/);
    await expect(tryMove).toBeVisible({ timeout: 90_000 });
    const start = await fenOf(page);
    for (const [width, height] of [[844, 390], [812, 375], [667, 375], [568, 320]] as const) {
      await page.setViewportSize({ width, height });
      await expect(board(page)).toBeInViewport({ ratio: 1 });
      await expect(tryMove).toBeInViewport({ ratio: 1 });
      await expect(button(/^Ask the Coach why$/)).toBeInViewport({ ratio: 1 });
      await expect(button(/^Ask why$/)).toHaveCount(0);
      if (height > 320) await expect(page.getByRole('table', { name: 'Moves around this moment' })).toBeInViewport({ ratio: 1 });
      await tryMove.tap();
      await expect(board(page)).toHaveAttribute('data-fen', playUci(start, 'a3b4')!.fenAfter);
      await expect(button(/^Play …exf3$/)).toBeInViewport({ ratio: 1 });
      await button(/^Back to the game$/).tap();
      await expect(board(page)).toHaveAttribute('data-fen', start);
    }
    const caption = button(/^Take the bishop\./);
    await caption.tap();
    const text = page.getByRole('region', { name: 'Explanation for 11. Bxf7+' });
    await text.press('End');
    await expect.poll(() => text.evaluate((p) => p.scrollTop)).toBeGreaterThan(0);
    await expect(tryMove).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toHaveAttribute('data-fen', start);
    await page.keyboard.press('Escape');
    await expect(caption).toBeFocused();
  });

  test('the question and board fit above the software keyboard, and closing it preserves the draft', async ({ paired: page, app }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await page.goto(`${app.url}/#/review/1`);
    await button('Start the Review').tap();
    await expect(button('Ask why')).toBeInViewport({ timeout: 90_000 });
    await button('Ask why').tap();
    const ask = page.getByRole('textbox', { name: 'Your Why Question' });
    await expect(ask).toBeFocused();
    await ask.fill('Could the king take instead?');
    // Touch emulation has no software keyboard. Give the app the visible height supplied by
    // visualViewport on a real phone, leaving the layout viewport unchanged.
    await page.evaluate(() => document.documentElement.style.setProperty('--visible-height', '350px'));
    await expect(button('Close question')).toBeVisible();
    const position = await fenOf(page);
    // Turning sideways with Safari's keyboard up must never step the game
    // or replace the focused field. The keyboard is shallower on its side.
    const visibleHeight = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--visible-height'));
    await page.setViewportSize({ width: 844, height: 390 });
    // Let the real resize event finish before emulating the keyboard height.
    await expect.poll(visibleHeight).toBe('390px');
    await page.evaluate(() => document.documentElement.style.setProperty('--visible-height', '182px'));
    for (const key of ['Home', 'ArrowRight', 'ArrowLeft', 'End']) await ask.press(key);
    await expect(board(page)).toHaveAttribute('data-fen', position);
    await expect(ask).toBeFocused();
    for (const control of [board(page), ask, button('Ask the Coach why')]) {
      const box = (await control.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(182);
    }
    await page.setViewportSize({ width: 393, height: 659 });
    await expect.poll(visibleHeight).toBe('659px');
    await page.evaluate(() => document.documentElement.style.setProperty('--visible-height', '350px'));
    await expect(ask).toBeFocused();
    await expect(ask).toHaveValue('Could the king take instead?');
    for (const control of [board(page), ask, button('Ask the Coach why')]) {
      const box = (await control.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(350);
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    await button('Close question').tap();
    await page.evaluate(() => document.documentElement.style.removeProperty('--visible-height'));
    await button('Ask why').tap();
    await expect(ask).toHaveValue('Could the king take instead?');
  });
});

test('a desktop comparison keeps the saved Coach response, grade, turn and question field', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const played = button('Show moment: move 11. Bxf7+, Mistake');
  const notes = page.getByRole('region', { name: 'Coach’s notes for 11. Bxf7+' });
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  await page.goto(`${app.url}/#/review/1`);
  await button('Start the Review').click();
  await expect(button('Coach’s notes')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('.turn')).toHaveText('Before 11. Bxf7+ · White to play');
  await expect(played).toContainText('48% → 35%');
  await expect(button('Ask why')).toHaveCount(0);
  const start = await fenOf(page);
  const calls = await app.rows('coach_calls');
  await draft.fill('What does the rook defend?');
  await button('Coach’s notes').press('Enter');
  await expect(notes).toBeFocused();
  await expect(notes).toContainText('Here you played Bxf7+, graded Mistake.');
  await expect(button('Compare moves')).toBeInViewport({ ratio: 1 });
  await button('Compare moves').press('Enter');
  await expect(played).toBeFocused();
  await expect(notes).toHaveCount(0);
  await expect(page.getByText(/The e4 pawn still attacks/)).toBeVisible();
  await expect(draft).toHaveValue('What does the rook defend?');
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await button('Coach’s notes').click();
  await button('Next key moment').click();
  await expect(button('Compare moves')).toHaveCount(0);
  await button('Previous key moment').click();
  await expect(button('Coach’s notes')).toBeVisible();
  expect(await app.rows('coach_calls')).toEqual(calls);
});

test('a move on the board can leave the saved line without changing the game', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${app.url}/#/review/1`);
  await page.getByRole('button', { name: 'Start the Review' }).click();
  await expect(page.getByRole('table', { name: 'Moves around this moment' })).toBeVisible({ timeout: 90_000 });
  const start = await fenOf(page, REVIEW);
  await play(page, 'a3b4');
  const reply = page.getByRole('button', { name: 'Play …exf3' });
  await expect(reply).toBeInViewport({ ratio: 1 });
  const branch = page.getByRole('region', { name: 'Compare your line with the game' });
  const question = branch.getByText('Which piece could White use to take back?');
  await expect(question).toBeInViewport({ ratio: 1 });
  const line = branch.getByText('12. Qxf3');
  await expect(line).toBeHidden();
  await branch.getByText('Saved Engine line').click();
  await expect(line).toBeInViewport({ ratio: 1 });
  await expect(board(page)).toHaveAttribute('data-fen', playUci(start, 'a3b4')!.fenAfter);
  await play(page, 'a7a6');
  await expect(question).toHaveCount(0);
  await expect(line).toHaveCount(0);
  await expect(reply).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play Qxf3' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to the game' }).press('Enter');
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await expect(square(page, 'a3')).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Moments' })).toHaveAttribute('aria-selected', 'true');
});

test('the keyboard can enter and leave a line or a long move list in one step', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${app.url}/#/review/1`);
  await page.getByRole('button', { name: 'Start the Review' }).click();
  const score = page.getByRole('table', { name: 'Moves around this moment' });
  await expect(score).toBeVisible({ timeout: 90_000 });
  const start = await fenOf(page);
  await page.getByRole('button', { name: /^Try axb4/ }).press('Enter');
  await expect(page.getByRole('button', { name: 'Back to the game' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(square(page, 'a3')).toBeFocused();
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await expect(score.locator('button[tabindex="0"]')).toHaveCount(1);
  await score.getByRole('button', { name: 'See position after 11. Bxf7+' }).press('ArrowRight');
  await expect(score.getByRole('button', { name: 'See position after 12. Bg5' })).toBeFocused();
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await page.keyboard.press('Enter');
  await expect(square(page, 'g5')).toBeFocused();
  await expect(page.getByRole('button', { name: /^Try / })).toHaveCount(0);
  await expect(page.getByLabel('Your Why Question')).toHaveAttribute('placeholder', 'Ask why about 12. Bg5');
  await page.getByRole('tab', { name: 'Moves' }).click();
  const moves = page.getByRole('list', { name: 'Moves' });
  await expect(moves.locator('button[tabindex="0"]')).toHaveCount(1);
  await moves.getByRole('button', { name: /^Move 12\. Bg5/ }).press('ArrowLeft');
  await expect(moves.getByRole('button', { name: /^Move 11… Rxf7/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(moves.locator(':focus')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800);
});

test('a late failure restores a question only at its original position', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const draft = page.getByRole('textbox', { name: 'Your Why Question' });
  await page.goto(`${app.url}/#/review/1`);
  await button('Start the Review').click();
  await button('Try axb4 48%').click({ timeout: 90_000 });
  await draft.fill('Why take the bishop?');
  const answer = app.coach.ask.bind(app.coach);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  app.coach.ask = async (call, onText) => {
    await held;
    return answer(call, onText);
  };
  await app.script({ kind: 'limit' });
  const log = page.getByLabel('Coach conversation');
  try {
    await button('Ask the Coach why').click();
    await expect(log.locator('[aria-busy="true"]')).toHaveCount(1);
    await button('Play …exf3').click();
    await expect(log.locator('details [aria-busy="true"]')).toHaveCount(1);
  } finally {
    release();
  }
  await coachIdle(page);
  await expect(log.locator(':scope > .entry')).toHaveCount(0);
  await expect(draft).toHaveValue('');
  await button('Previous move').click();
  await expect(draft).toHaveValue('Why take the bishop?');
});

test('playing the recorded move and opening notes preserves the correct position and move row', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  await page.goto(`${app.url}/#/review/1`);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Start the Review').click();
  await expect(button('Try axb4 48%')).toBeVisible({ timeout: 90_000 });
  const start = await fenOf(page);
  await play(page, 'c4f7');
  await expect(button('Back to the game')).toHaveCount(0);
  await expect(board(page)).toHaveAttribute('data-fen', playUci(start, 'c4f7')!.fenAfter);
  await button('Pull the panel up').click();
  await page.getByRole('tab', { name: 'Moves' }).click();
  await button('Let the panel down').click();
  const moves = page.getByRole('list', { name: 'Moves' });
  await expect(moves.getByRole('button', { name: /^Move 11\. Bxf7\+/ })).toBeInViewport({ ratio: 0.98 });
  await button('Previous move').click();
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await button('Pull the panel up').click();
  await button('Show the board full size').click();
  await expect(moves.getByRole('button', { name: /^Move 10… dxe4/ })).toBeInViewport({ ratio: 0.98 });
  await expect(board(page)).toHaveAttribute('data-fen', start);
  await page.keyboard.press('Home');
  const initial = await fenOf(page);
  await expect(square(page, 'e2')).toHaveAccessibleName('e2, white pawn');
  await button('Pull the panel up').click();
  await button('Show the board full size').click();
  await expect(board(page)).toHaveAttribute('data-fen', initial);
  await expect(moves.getByRole('button', { name: /^Move 1\. e4/ })).toBeInViewport({ ratio: 0.98 });
});

test('a question stays with its position and the connector leaves all moves usable', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto(`${app.url}/#/review/1`);
  await button('Start the Review').click();
  await button('Try axb4 48%').click({ timeout: 90_000 });
  await button('Play …exf3').click();
  await button('Play Qxf3').click();
  const conversation = page.getByLabel('Coach conversation');
  await page.getByRole('textbox', { name: 'Your Why Question' }).fill('Why not gxf3?');
  await button('Ask the Coach why').click();
  await coachIdle(page);
  await expect(conversation.locator(':scope > .entry').last()).toBeVisible();
  await expect(button('Back to the game')).toBeInViewport({ ratio: 1 });
  await expect(button('Play …Qxd4')).toBeInViewport({ ratio: 1 });

  const notes = page.locator('.side > .panel-body');
  await notes.evaluate((panel) => { panel.scrollTop = 116; });
  // Visible paint and hit testing agree even when the score passes behind the tabs.
  const testPlan = button('Test a plan from here');
  await testPlan.click({ trial: true, timeout: 2500 });
  const previous = page.getByRole('button', { name: /^See your line after .*exf3$/ });
  await previous.click({ timeout: 2500 });
  await expect(previous).toHaveAttribute('aria-current', 'step');
  await expect(conversation.locator(':scope > .entry')).toHaveCount(0);
  await expect(conversation.getByText(/^Earlier \(/)).toBeVisible();
  await button('Next key moment').click();
  await button('Next key moment').click();
  await page.getByRole('button', { name: /^Try Qe2/ }).click();
  await button('Ask the Coach why').click();
  await coachIdle(page);
  await expect(conversation.locator(':scope > .entry').last()).toBeVisible();
  await button('Next key moment').click();
  await expect(button('Back to the game')).toHaveCount(0);
  await expect(conversation.locator(':scope > .entry')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Try Qxd5/ })).toBeInViewport();
});

// Play the same finish after two different Black moves. The knight's
// final move gives mate on one board and only check on the other.
test('a saved mate takes priority over a material note on a phone', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  const client = await CoachClient.connect(app.url, app.token);
  try {
    const pgn = '[White "Legal"]\n[Black "Black"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0';
    const { game } = await client.request('games.importPgn', { pgn, playerSide: 'black' });
    await page.goto(app.url + '/#/review/' + game.id);
    await page.getByRole('button', { name: 'Start the Review' }).click();
    await page.getByText('After Bxd1, White has mate in 2.', { exact: true }).click({ timeout: 60_000 });
    await expect(page.getByText(/One line is 6\.\s*Bxf7\+ Ke7 7\.\s*Nd5#/)).toBeVisible();
    await expect(page.getByText(/Nd5\+, Black has 4 legal replies/)).toBeVisible();
    await expect(board(page)).toBeInViewport({ ratio: 1 });
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  } finally {
    await client.close();
  }
});
