import type { Page } from '@playwright/test';
import { board, connection, expect, fenOf, launchAfterRefusal, play, square, storedOnDevice, test } from '../fixtures/app.ts';
import { exercise, firstPosition, openings, witness } from '../../packages/web/src/reply/positions.ts';
import { readRecord, returns } from '../../packages/web/src/reply/practice.ts';

const route = '/#/read-the-reply';
const key = 'reply-practice';
const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
const first = exercise(firstPosition);
const day = 86_400_000;

async function saved(page: Page) {
  const data = await storedOnDevice(page, key) as { data?: unknown } | null;
  return readRecord(data?.data);
}

async function begin(page: Page, url: string) {
  await page.goto(url + route);
  await expect(button(page, 'Yes')).toBeVisible();
}

async function occupied(page: Page) {
  await button(page, 'No').click();
  await expect(button(page, 'I see mate')).toBeVisible();
  await play(page, 'b1b2');
  await expect(button(page, /Your pawn is still on b2/)).toBeVisible();
  await button(page, 'Try bxc3').click();
  await expect(button(page, 'No escape')).toBeVisible();
  await play(page, 'b1b2');
  await expect(button(page, /Now b2 is free/)).toBeVisible();
}

async function keep(page: Page) {
  await button(page, 'Keep a record').click();
  await expect(page.getByRole('dialog')).toContainText('Anyone using it can see them');
  await button(page, 'Save here').click();
  await expect(button(page, 'Next position')).toBeVisible();
}

test('try a blocked escape by keyboard, solve the contrast and play another line without saving', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(app.url + '/#/learn');
  await page.getByRole('link', { name: /^Read the reply/ }).click();
  await expect(page).toHaveTitle('Read the reply · OpenChessCoach');
  await expect(board(page)).toHaveAttribute('data-fen', first.start.fenAfter);
  // A horizontal SVG line has zero DOM height even with a painted stroke.
  await expect(page.getByRole('img', { name: 'Consider 22. Rxc3' })).toBeAttached();
  await button(page, 'No').press('Enter');
  if (first.first.result !== 'mate' || first.second.result !== 'escape') throw Error('unexpected example');
  const checked = first.first.check.fenAfter;
  await expect(board(page)).toHaveAttribute('data-fen', checked);
  await expect(page.locator('.rr-study')).not.toContainText('Rd1#');
  await button(page, 'Record').click();
  await expect(page.getByText('0 answers')).toBeVisible();
  await expect(page.getByText('First answers', { exact: true })).toHaveCount(0);
  await button(page, 'Back').click();
  await square(page, 'b1').press('Enter');
  await expect(board(page).locator('.dest')).toHaveCount(0);
  await page.keyboard.press('ArrowUp');
  await expect(square(page, 'b2')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(button(page, /Your pawn is still on b2/)).toBeVisible();
  expect(await fenOf(page)).toBe(checked);
  await expect(square(page, 'b2')).toHaveAccessibleName('b2, white pawn');
  await button(page, 'Try bxc3').press('Enter');
  await expect(board(page)).toHaveAttribute('data-fen', first.second.check.fenAfter);
  await square(page, 'b1').press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(board(page)).toHaveAttribute('data-fen', first.second.answer.fenAfter);
  await button(page, 'Just practise').click();
  await button(page, 'Start').click();
  await play(page, 'b2c3');
  await expect(board(page)).toHaveAttribute('data-fen', first.second.take.fenAfter);
  await button(page, 'Back to study').click();
  await expect(board(page)).toHaveAttribute('data-fen', first.start.fenAfter);
  await button(page, 'Record').click();
  await expect(page.getByRole('heading', { name: /You found Kb2 after bxc3/ })).toBeVisible();
  expect(await storedOnDevice(page, key)).toBeNull();
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('an early tap leaves Show after readable, and a second miss explains that move too', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await begin(page, app.url);
  await square(page, 'b1').click();
  await expect(page.locator('.rr-notice')).toHaveText('Choose an answer below.');
  const after = button(page, 'Show after');
  await expect(after).toBeInViewport({ ratio: 1 });
  const visible = await after.evaluate(node => {
    const p = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(p.x + p.width / 2, p.y + p.height / 2));
  });
  expect(visible).toBe(true);
  await after.click();
  await expect(page.locator('.rr-notice')).toHaveCount(0);
  await button(page, 'No').click();
  await play(page, 'b1b2');
  await button(page, 'Try bxc3').click();
  await play(page, 'b1a1');
  await expect(button(page, /rook on d1 covers a1/)).toBeVisible();
  await expect(page.locator('#rr-help')).toContainText('only Kb2');
  await keep(page);
  const answer = (await saved(page))!.entries[0]!.answer;
  expect(answer).toMatchObject({ after: true, attempt: 'b1b2', practice: 'missed' });
  expect(JSON.stringify(answer)).not.toContain('b1a1');
});

test('only a fresh position after a delay supplies a follow-up, removing the original answer breaks the link', async ({ paired: page, app }) => {
  const start = Date.UTC(2026, 4, 1);
  await page.clock.setFixedTime(start);
  await begin(page, app.url);
  await occupied(page);
  await button(page, 'Keep a record').click();
  await button(page, 'Cancel').click();
  expect(await storedOnDevice(page, key)).toBeNull();
  await keep(page);
  const entry = (await saved(page))?.entries[0];
  expect(entry).toMatchObject({ id: firstPosition, opened: start, answer: {
    at: start, predicted: 'no', after: false, attempt: 'b1b2', hint: 'point', hintedAt: start, practice: 'found',
  } });
  await page.clock.setFixedTime(start + 3 * day);
  await page.goto(app.url + '/#/learn');
  const link = page.getByRole('link', { name: /^Read the reply/ });
  await expect(link).toContainText('a fresh board');
  await link.click();
  await expect(button(page, 'Yes')).toBeVisible();
  const id = (await saved(page))!.entries[1]!.id;
  expect(id).not.toEqual(firstPosition);
  expect(openings.get(id)!.task).toBe(openings.get(firstPosition)!.task);
  const q = exercise(id);
  await expect(board(page)).toHaveAttribute('data-fen', q.start.fenAfter);
  await button(page, q.first.result === 'mate' ? 'Yes' : 'No').click();
  await expect(button(page, 'Show me')).toBeVisible();
  const target = q.first.result === 'mate' ? q.attack : witness(q.first);
  if (target.length === 2) await square(page, target).click();
  else await play(page, target);
  await expect(button(page, 'Compare')).toBeVisible();
  expect(returns((await saved(page))!, start + 3 * day).point).toEqual({ offered: 1, tried: 1, shown: 1 });
  await button(page, 'Record').click();
  const original = page.locator('details').filter({ hasText: '22. Rxc3' }).last();
  await original.locator('summary').click();
  await button(page, 'Remove this answer').click();
  await button(page, 'Remove').click();
  await expect(page.getByText('1 answer', { exact: true })).toBeVisible();
  const result = (await saved(page))!;
  expect(result.entries[0]).toEqual({ id: firstPosition });
  expect(returns(result, start + 3 * day).point.offered).toBe(0);
  await button(page, 'Back').click();
  await expect(button(page, 'Compare')).toBeVisible();
  await expect(board(page)).toHaveCount(1);
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('seeing mate after the check keeps the original prediction', async ({ paired: page, app }) => {
  await begin(page, app.url);
  await button(page, 'No').click();
  await button(page, 'I see mate').click();
  await expect(page.getByText('You saw mate after the check')).toBeVisible();
  await expect(button(page, /The pawn on b2 leaves no room/)).toBeVisible();
  await expect(page.locator('.rr-study')).not.toContainText('Kb2');
  await button(page, 'Record').click();
  await page.locator('details').filter({ hasText: '22. Rxc3' }).last().locator('summary').click();
  await expect(page.getByText(/You saw mate after the check\./)).toBeVisible();
  await expect(page.getByText(/Your prediction and your reason both worked/)).toHaveCount(0);
  await button(page, 'Keep a record').click();
  await expect.poll(async () => (await saved(page))?.entries[0]?.answer)
    .toMatchObject({ predicted: 'no', attempt: 'mate', after: false });
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('a later unaided miss changes the next hint, and removing its source undoes the suggestion', async ({ paired: page, app }) => {
  const start = Date.UTC(2026, 4, 1, 12);
  await page.clock.setFixedTime(start);
  await begin(page, app.url);
  await occupied(page);
  await keep(page);

  const miss = async (d: number) => {
    await page.clock.setFixedTime(start + d * day);
    await page.goto(app.url + '/#/learn');
    await page.getByRole('link', { name: /^Read the reply/ }).waitFor();
    await begin(page, app.url);
    const entry = (await saved(page))!.entries.at(-1)!;
    expect(openings.get(entry.id)!.task).toBe('defence');
    const q = exercise(entry.id);
    if (q.first.result === 'mate') {
      await button(page, 'No').click();
      await button(page, 'I see mate').click();
    } else {
      await button(page, 'Yes').click();
      await play(page, q.attack);
    }
    await expect(button(page, 'Compare')).toBeVisible();
    return entry;
  };
  expect((await miss(3)).followUp).toBe(true);
  expect(returns((await saved(page))!, start + 3 * day).point).toEqual({ offered: 1, tried: 1, shown: 0 });
  await page.clock.setFixedTime(start + 6 * day);
  await page.goto(app.url + '/#/learn');
  await page.getByRole('link', { name: /^Read the reply/ }).waitFor();
  await begin(page, app.url);
  await button(page, 'Not sure').click();
  await expect(button(page, 'Compare')).toBeVisible();
  expect((await miss(7)).followUp).toBeUndefined();
  await expect(button(page, /Hint · Change sides/)).toBeVisible();
  await button(page, 'Record').click();
  await page.getByText('Which hint should I offer?', { exact: false }).first().click();
  await expect(page.getByText(/latest unaided test/)).toBeVisible();
  await page.locator('details').filter({ hasText: '22. Rxc3' }).last().locator('summary').click();
  await button(page, 'Remove this answer').click();
  await button(page, 'Remove').click();
  await expect(page.getByText(/latest unaided test/)).toHaveCount(0);
  await button(page, 'Back').click();
  await expect(button(page, /Hint · Mark the square/)).toBeVisible();
  expect((await saved(page))!.preference).toBe('auto');
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('daily visits keep a delayed check tied to the hint for that idea', async ({ paired: page, app }) => {
  const start = Date.UTC(2026, 4, 1, 20);
  await page.clock.setFixedTime(start);
  await begin(page, app.url);
  await button(page, 'No').click();
  await play(page, 'b1b2');
  await page.clock.setFixedTime(start + 2000);
  await button(page, 'Try bxc3').click();
  await play(page, 'b1b2');
  await keep(page);

  const link = page.getByRole('link', { name: /^Read the reply/ });
  for (const night of [1, 2, 3]) {
    await page.clock.setFixedTime(start + night * day);
    await page.goto(app.url + '/#/learn');
    if (night === 3) await expect(link).toContainText('Try an earlier idea on a fresh board');
    await link.click();
    await expect(button(page, 'Yes')).toBeVisible();
    const entry = (await saved(page))!.entries[night]!;
    expect(openings.get(entry.id)!.task).toBe(night === 3 ? 'defence' : 'line');
    // On the second night it is still two seconds too early. Leave that board unfinished.
    if (night === 2) continue;
    await button(page, 'Not sure').click();
    if (night === 1) {
      await button(page, 'Try ' + exercise(entry.id).second.take.san).click();
      await button(page, 'Show the attack').click();
      await button(page, 'Show me').click();
      await expect(button(page, 'Next position')).toBeVisible();
    }
  }
  await expect(page.getByText(/We marked a square/)).toBeVisible();
  await expect(button(page, /Hint · Change sides/)).toBeVisible();
  const record = (await saved(page))!;
  expect(record.entries.map(e => e.answer?.hint)).toEqual(['point', 'turn', undefined, undefined]);
  expect(returns(record, start + 3 * day)).toEqual({
    point: { offered: 1, tried: 0, shown: 0 }, turn: { offered: 0, tried: 0, shown: 0 },
  });
  await button(page, 'Record').click();
  await page.getByText('Which hint should I offer?', { exact: false }).first().click();
  await expect(page.getByText(/1 offered · 0 tried without help · 0 correct with a reason/)).toBeVisible();
  expect(await app.rows('coach_calls')).toEqual([]);
});

test('removing the source of an open check also clears the reminder', async ({ paired: page, app }) => {
  const start = Date.UTC(2026, 4, 1);
  await page.clock.setFixedTime(start);
  await begin(page, app.url);
  await occupied(page);
  await keep(page);
  await page.clock.setFixedTime(start + day);
  await button(page, 'Next position').click();
  await expect(button(page, 'Yes')).toBeVisible();
  await page.clock.setFixedTime(start + 3 * day);
  await page.reload();
  await button(page, /^After this capture/).click();
  await expect(page.locator('#rr-help')).toContainText('an idea you tried earlier');
  const before = await fenOf(page);
  await button(page, 'Record').click();
  await page.locator('summary').filter({ hasText: '22. Rxc3' }).click();
  await button(page, 'Remove this answer').click();
  await button(page, 'Remove').click();
  await expect(page.getByText('0 answers', { exact: true })).toBeVisible();
  await button(page, 'Back').click();
  await expect(button(page, 'Yes')).toBeVisible();
  expect(await fenOf(page)).toBe(before);
  await expect(page.locator('.rr-study')).not.toContainText('an idea you tried earlier');
  expect(returns((await saved(page))!, start + 3 * day).point.offered).toBe(0);
});

test('removing the open answer keeps the position for study without the attempt', async ({ paired: page, app }) => {
  await begin(page, app.url);
  await button(page, 'No').click();
  await play(page, 'b1b2');
  await expect(button(page, /Your pawn is still on b2/)).toBeVisible();
  await button(page, 'Record').click();
  await button(page, 'Keep a record').click();
  await expect(page.getByText('This browser', { exact: true })).toBeVisible();
  await page.locator('summary').filter({ hasText: '22. Rxc3' }).click();
  await button(page, 'Remove this answer').click();
  await button(page, 'Remove').click();
  await expect(page.getByText('0 answers')).toBeVisible();
  await button(page, 'Back').click();
  await expect(board(page)).toHaveAttribute('data-fen', first.start.fenAfter);
  await expect(page.locator('.rr-study')).not.toContainText(/b1–b2|Your pawn is still on b2/);
  await play(page, 'b2c3');
  await button(page, 'Back to study').click();
  expect((await saved(page))?.entries).toEqual([{ id: firstPosition }]);
  await button(page, 'Next position').click();
  await expect(button(page, 'Yes')).toBeVisible();
  await expect(board(page)).not.toHaveAttribute('data-fen', first.start.fenAfter);
});

test('a stale tab cannot read back or resurrect forgotten answers', async ({ paired: page, app }) => {
  await begin(page, app.url);
  const other = await page.context().newPage();
  await begin(other, app.url);
  await occupied(page);
  await keep(page);
  await button(page, /Rxc3 → Mate/).click();
  await expect(button(page, /Your pawn is still on b2/)).toBeVisible();
  await button(page, 'Read the reply').click();
  const menu = page.getByRole('dialog', { name: 'Main menu' });
  await expect(menu).toBeVisible();
  // Other predates the first opt-in. Its compare-and-swap must also fail after deletion.
  const later = await page.context().newPage();
  await begin(later, app.url);
  await button(later, 'Record').click();
  await button(later, 'Forget this record').click();
  await button(later, 'Forget everything').click();
  await expect(button(later, 'Yes')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('alert')).toContainText('record or pairing may have changed');
  await expect(menu).toBeHidden();
  await expect(page.locator('.rr-study')).toHaveCount(0);
  await expect(page.getByText('First answers', { exact: true })).toHaveCount(0);
  await occupied(other);
  await button(other, 'Keep a record').click();
  await button(other, 'Save here').click();
  await expect(other.getByRole('alert')).toContainText('can’t save');
  expect(await storedOnDevice(page, key)).toEqual({ revision: expect.any(String) });
  await button(other, 'Continue without saving').click();
  await expect(button(other, 'Yes')).toBeVisible();
  await later.close();
  await other.close();
});

test('a late launch cannot replace the pairing or answers saved while it was waiting', async ({ paired: page, app }) => {
  const late = await page.context().newPage();
  let release = () => {}, received = () => {};
  const held = new Promise<void>(resolve => release = resolve);
  const ready = new Promise<void>(resolve => received = resolve);
  await launchAfterRefusal(late, app, async () => {
    received();
    await held;
  });
  await ready;
  const fresh = await page.context().newPage();
  await launchAfterRefusal(fresh, app);
  await expect(connection(fresh)).toHaveText(/Desktop connected/);
  await begin(fresh, app.url);
  await occupied(fresh);
  await keep(fresh);
  const before = await storedOnDevice(fresh, key);
  release();
  await expect(connection(late)).toHaveText(/Not paired/);
  expect(await storedOnDevice(fresh, key)).toEqual(before);
  await fresh.reload();
  await button(fresh, 'Record').click();
  await expect(fresh.getByText('1 answer', { exact: true })).toBeVisible();
  await late.close();
  await fresh.close();
});

test('the desktop launch link in a new or existing tab keeps the same device and its record', async ({ paired: page, app }) => {
  await begin(page, app.url);
  await occupied(page);
  await keep(page);
  const prior = await storedOnDevice(page, key);
  const devices = await app.rows('devices');
  for (const tab of [page, await page.context().newPage()]) {
    await tab.goto(app.url + '/#pair=' + app.code);
    await expect(tab.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    await expect(connection(tab)).toHaveText(/Desktop connected/);
    expect(tab.url().includes(app.code)).toBe(false);
    expect((await app.rows('devices')).length).toBe(devices.length);
    expect(await storedOnDevice(tab, key)).toEqual(prior);
    if (page !== tab) await tab.close();
  }
});

test('an unanswered position is visible in Record without showing a solution', async ({ paired: page, app }) => {
  await begin(page, app.url);
  await occupied(page);
  await button(page, 'Keep a record').click();
  const prompt = page.getByRole('dialog');
  await expect(prompt).toContainText('future visits');
  await expect(prompt).toContainText('even without an answer');
  await button(page, 'Save here').click();
  await expect(prompt).toBeHidden();
  await page.reload();
  await expect(button(page, 'Yes')).toBeVisible();
  const before = await storedOnDevice(page, key);
  const id = (await saved(page))!.entries.at(-1)!.id;
  const question = exercise(id);
  await button(page, 'Record').click();
  await expect(page.getByText('1 answer', { exact: true })).toBeVisible();
  const seen = page.locator('details').filter({ hasText: 'Opened without an answer' });
  await seen.locator('summary').click();
  await expect(seen).toContainText(question.start.san);
  await expect(seen).not.toContainText(/mate|escape/i);
  expect(await storedOnDevice(page, key)).toEqual(before);
  await button(page, 'Back').click();
  await expect(button(page, 'Yes')).toBeVisible();
});

test('the app menu preserves the open board, a new pairing clears the record', async ({ paired: page, app }) => {
  await begin(page, app.url);
  await occupied(page);
  await keep(page);
  const before = await fenOf(page);
  await button(page, 'Record').click();
  const title = button(page, 'Practice record');
  await title.press('Enter');
  const menu = page.getByRole('dialog', { name: 'Main menu' });
  await expect(menu.getByRole('status')).toHaveText('Desktop connected');
  await expect(menu.getByRole('link', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(title).toBeFocused();
  await button(page, 'Back').click();
  expect(await fenOf(page)).toBe(before);
  const other = await page.context().newPage();
  await launchAfterRefusal(other, app);
  await expect(other.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  expect(await storedOnDevice(other, key)).toBeNull();
  await button(page, 'Record').click();
  await expect(page.getByRole('alert')).toContainText('pairing may have changed');
  await begin(other, app.url);
  await other.getByRole('button', { name: 'Record' }).click();
  await expect(other.getByText('0 answers')).toBeVisible();
  await other.close();
});

for (const delayed of [false, true]) {
  test('an old tab refused after a reset cannot erase the new pairing or its answers' +
    (delayed ? ' with delayed local storage' : ''), async ({ paired: page, app }) => {
    const old = await page.context().newPage();
    if (delayed) await old.addInitScript(() => {
      // A suspended WebKit tab can still see the previous mirror when it
      // wakes. The transaction in IndexedDB already has the new pairing.
      const get = Storage.prototype.getItem;
      const snapshot = get.call(localStorage, 'chess-coach.token');
      Storage.prototype.getItem = function (key) {
        return this === localStorage && key === 'chess-coach.token' ? snapshot : get.call(this, key);
      };
    });
    // Keep the browser's connection timeout from running while the old tab sleeps.
    await old.clock.install();
    await old.clock.pauseAt(new Date(Date.now() + 1000));
    let wake = () => {};
    const asleep = new Promise<void>(resolve => wake = resolve);
    await old.route('**/api/session', async route => {
      await asleep;
      await route.continue();
    });
    const checking = old.waitForRequest('**/api/session');
    await old.goto(app.url);
    await checking;

    await page.goto(app.url + '/#/settings');
    const pairing = page.getByRole('region', { name: 'Pairing' });
    await pairing.getByRole('button', { name: 'Reset pairing' }).click();
    await pairing.getByRole('button', { name: 'Yes, reset pairing' }).click();
    await expect(pairing.getByRole('status')).toContainText('Pairing reset.');
    await begin(page, app.url);
    await occupied(page);
    await keep(page);
    const before = await saved(page);
    expect(before?.entries[0]?.answer?.attempt).toBe('b1b2');

    wake();
    await expect(connection(old)).toHaveText(/Not paired/);
    expect(await saved(page)).toEqual(before);
    expect(await page.evaluate(() => !!localStorage.getItem('chess-coach.token'))).toBe(true);
    await page.reload();
    await button(page, 'Record').click();
    await expect(page.getByText('1 answer', { exact: true })).toBeVisible();
    await old.close();
  });
}

test('a pairing commit abort still connects and keeps old answers out of both tabs', async ({ paired: page, app }) => {
  await begin(page, app.url);
  await occupied(page);
  await keep(page);
  const other = await page.context().newPage();
  await other.addInitScript(() => {
    // Abort after all individual requests succeeded. No request error fires.
    const remove = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (key) {
      const request = remove.call(this, key);
      if (key === 'reply-practice') request.onsuccess = () => this.transaction.abort();
      return request;
    };
  });
  await launchAfterRefusal(other, app);
  await expect(connection(other)).toHaveText(/Desktop connected/);
  await begin(other, app.url);
  await button(other, 'Record').click();
  await expect(other.getByText(/Saving is unavailable/)).toBeVisible();
  await expect(other.getByText('0 answers')).toBeVisible();
  await button(page, 'Record').click();
  await expect(page.getByRole('alert')).toContainText('pairing may have changed');
  await expect(page.getByText('First answers', { exact: true })).toHaveCount(0);
  await other.close();
});

test('an unreadable record needs explicit permission to erase it', async ({ paired: page, app }) => {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('ai-chess-coach', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ revision: {}, data: { invalid: true } }, 'reply-practice');
      tx.oncomplete = () => resolve();
    };
  }));
  await page.goto(app.url + route);
  await expect(page.getByRole('alert')).toContainText('couldn’t read');
  await button(page, 'Forget this record').click();
  await button(page, 'Cancel').click();
  expect(await storedOnDevice(page, key)).toMatchObject({ data: { invalid: true } });
  await button(page, 'Forget this record').click();
  await button(page, 'Forget everything').click();
  await expect(button(page, 'Yes')).toBeVisible();
  expect(await storedOnDevice(page, key)).toEqual({ revision: expect.any(String) });
});

test('disabled storage still permits a whole visit and does not imply a save', async ({ paired: page, app }) => {
  await page.addInitScript(() => Object.defineProperty(globalThis, 'indexedDB', { get: () => { throw Error('denied'); } }));
  await page.goto(app.url + '/');
  await begin(page, app.url);
  await occupied(page);
  await expect(button(page, 'Next position')).toBeVisible();
  await button(page, 'Record').click();
  await expect(page.getByText(/Saving is unavailable/)).toBeVisible();
  await expect(button(page, 'Keep a record')).toHaveCount(0);
  await expect(page.getByText('1 answer', { exact: true })).toBeVisible();
});

test.describe('a small paired browser', () => {
  test.use({ hasTouch: true, viewport: { width: 393, height: 659 } });

  test('tap the question, change the way to practise and try the other side, offline', async ({ paired: page, app }) => {
    await begin(page, app.url);
    await page.context().setOffline(true);
    try {
      for (const [width, height] of [[390, 844], [320, 568], [375, 548], [568, 320], [844, 390], [393, 659]] as const) {
        await page.setViewportSize({ width, height });
        await expect(board(page)).toBeInViewport({ ratio: 1 });
        await expect(button(page, 'Not sure')).toBeInViewport({ ratio: 1 });
        const question = button(page, /^After this capture, can/);
        await question.tap();
        await expect(question).toHaveAttribute('aria-expanded', 'true');
        await page.locator('.rr-reading').evaluate(n => n.scrollTo(0, n.scrollHeight));
        await expect(board(page)).toBeInViewport({ ratio: 1 });
        await expect(button(page, 'No')).toBeInViewport({ ratio: 1 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        await question.tap();
      }
      await button(page, 'Show after').tap();
      await button(page, 'Show before').tap();
      await button(page, 'No').tap();
      await square(page, 'b1').tap();
      await square(page, 'b2').tap();
      await expect(button(page, /Your pawn is still/)).toBeVisible();
      await button(page, 'Record').tap();
      await expect(page.getByText('No unaided predictions yet.')).toBeVisible();
      await page.getByText('Which hint should I offer?', { exact: false }).first().tap();
      await page.getByRole('radio', { name: /Let me try the other side/ }).check();
      await button(page, 'Back').tap();
      await button(page, 'Try bxc3').tap();
      await expect(board(page)).toHaveAttribute('data-orientation', 'black');
      await square(page, 'd8').tap();
      await square(page, 'd1').tap();
      await expect(button(page, 'No escape')).toBeInViewport({ ratio: 1 });
      await square(page, 'b1').tap();
      await square(page, 'b2').tap();
      await expect(button(page, 'Keep a record')).toBeInViewport({ ratio: 1 });
      await keep(page);
      expect((await saved(page))?.entries[0]?.answer).toMatchObject({ after: true, hint: 'turn', practice: 'found' });
    } finally {
      await page.context().setOffline(false);
    }
  });
});
