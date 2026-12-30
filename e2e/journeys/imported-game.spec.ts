// Feature map: Imported Game (PGN and by username) and Review.
import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { INITIAL_FEN } from '../../packages/shared/src/chess.ts';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { coachIdle, connection, engineGate, expect, fenOf, finishedReview, openSummary, reviewMade, storedOnDevice, test, type AppFixture } from '../fixtures/app.ts';

const PGNS = readFileSync(new URL('../../packages/shared/test/fixtures/lichess-games.pgn', import.meta.url), 'utf8')
  .trim()
  .split(/\n\n(?=\[Event )/);

test('a pasted PGN is imported once, and a broken one shows an error', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  const before = (await app.rows('games')).length;

  await paired.getByLabel('PGN', { exact: true }).fill('1. e4 e5 2. Ke3 Nf6 1-0');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('alert')).toContainText(/not legal|isn’t legal|illegal/i);
  expect(await app.rows('games')).toHaveLength(before);

  await paired.getByLabel('PGN', { exact: true }).fill(PGNS[1] as string);
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  // Neither player is known to the app, so the Player picks a side.
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible();
  const table = paired.getByRole('table', { name: 'Game list' });
  await expect(table.getByRole('row')).toHaveCount(before + 2);
  await expect(table).toContainText('Scandinavian Defense');

  await paired.getByLabel('PGN', { exact: true }).fill(PGNS[1] as string);
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByText('You already imported that game.')).toBeVisible();
  expect(await app.rows('games')).toHaveLength(before + 1);

  // A PGN that doesn't say when it was played shows no made-up date.
  await paired.getByLabel('PGN', { exact: true }).fill('[White "Alex"]\n[Black "Sam"]\n\n1. d4 d5 2. c4 e6 3. Nc3 Nf6 1/2-1/2');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported: Alex vs Sam' })).toBeVisible();
  const dateless = table.getByRole('row').filter({ hasText: 'Sam (PGN)' });
  await expect(dateless.getByRole('cell').first()).toHaveText('Unknown');
  await expect(dateless.getByRole('link', { name: 'Review: Sam, date unknown' })).toBeVisible();

  // The same moves against somebody else are another game.
  const other = '[White "Chris"]\n[Black "Alex"]\n\n1. d4 d5 2. c4 e6 3. Nc3 Nf6 1/2-1/2';
  await paired.getByLabel('PGN', { exact: true }).fill(other);
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await paired.getByRole('radio', { name: 'Black' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(table.getByRole('row').filter({ hasText: 'Chris (PGN)' })).toContainText('Drew with Black');
  await expect(dateless).toContainText('Drew with White');
});

test('moves pasted without a result import when they end in checkmate, and an unfinished game says how to fix it', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  const before = (await app.rows('games')).length;

  await paired.getByLabel('PGN', { exact: true }).fill('1. e4 e5 2. Nf3');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('alert')).toHaveText(
    'That game has no result. Add it after the last move (1-0, 0-1 or 1/2-1/2), then import it again. Only finished games can be imported.',
  );
  expect(await app.rows('games')).toHaveLength(before);

  // Moves copied from a book or a chat, with no result: the checkmate on the board decides it.
  await paired.getByLabel('PGN', { exact: true }).fill('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible();
  const games = await app.rows<{ result: string; moves: string }>('games');
  expect(games).toHaveLength(before + 1);
  expect(games.find((g) => g.moves.endsWith('h5f7'))?.result).toBe('1-0');
  const row = paired.getByRole('table', { name: 'Game list' }).getByRole('row').filter({ hasText: 'Wayward Queen Attack' });
  await expect(row).toContainText('Won with White');
});

test('the Player picks their side for a pasted PGN, none is picked for them, and the list shows it', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  await paired.getByLabel('PGN', { exact: true }).fill(PGNS[1] as string);
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  // Asked once, as a question rather than an error, with neither side picked.
  const question = paired.getByRole('group', { name: 'Which side did you play?' });
  await expect(question).toBeVisible();
  await expect(paired.getByRole('alert')).toHaveCount(0);
  await expect(question.getByRole('radio', { name: 'White' })).not.toBeChecked();
  await expect(question.getByRole('radio', { name: 'Black' })).not.toBeChecked();
  await expect(paired.getByRole('button', { name: 'Import PGN' })).toBeDisabled();
  await question.getByRole('radio', { name: 'Black' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported: Sig vs Desmond_Wilson' })).toBeVisible();
  expect((await app.rows<{ white: string; player_side: string }>('games')).find((g) => g.white === 'Sig')?.player_side).toBe('black');
  // White won, and the Player was Black.
  await expect(paired.getByRole('table', { name: 'Game list' }).getByRole('row').filter({ hasText: 'Sig (PGN)' })).toContainText('Lost with Black');
});

test('a PGN with several games imports them all once the Player picks their names, and keeps the broken ones in the box', async ({ paired, app }) => {
  const game = (white: string, black: string, moves: string) => `[White "${white}"]\n[Black "${black}"]\n\n${moves}`;
  const broken = game('Robin', 'Alex', '1. e4 e5 2. Ke3 1-0');
  await paired.goto(`${app.url}/#/games`);
  const box = paired.getByLabel('PGN', { exact: true });
  await box.fill([game('Alex', 'Sam', '1. d4 d5 2. c4 e6 1-0'), game('Robin', 'alex', '1. e4 c5 2. Nf3 d6 1-0'), game('Robin', 'Sam', '1. c4 e5 0-1'), broken].join('\n\n'));
  await paired.getByRole('button', { name: 'Import 4 games' }).click();

  const names = paired.getByRole('group', { name: 'Which names are yours?' });
  await expect(names.getByRole('checkbox')).toHaveCount(3);
  await expect(names.getByRole('checkbox', { name: 'Alex' })).toBeFocused();
  await expect(paired.getByRole('button', { name: 'Import 4 games' })).toBeDisabled();
  expect(await app.rows('games')).toHaveLength(1);
  await names.getByRole('checkbox', { name: 'Alex' }).check();
  await paired.getByRole('button', { name: 'Import 4 games' }).click();

  await expect(paired.getByRole('status').filter({ hasText: 'Imported' })).toHaveText('Imported 2 games, 1 without your name. 1 game needs a look and stays in the PGN box:');
  await expect(paired.getByRole('list', { name: 'Games not imported' })).toContainText('Robin vs Alex: Move 2. Ke3 is not legal in that position.');
  await expect(box).toHaveValue(broken);
  const table = paired.getByRole('table', { name: 'Game list' });
  await expect(table.getByRole('row').filter({ hasText: 'Sam (PGN)' })).toContainText('Won with White');
  await expect(table.getByRole('row').filter({ hasText: 'Robin (PGN)' })).toContainText('Lost with Black');

  // Fixed in the box, the last one imports like any single game.
  await box.fill(broken.replace('Ke3', 'Nf3'));
  await expect(paired.getByRole('list', { name: 'Games not imported' })).toHaveCount(0);
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await paired.getByRole('radio', { name: 'Black' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported' })).toContainText('Imported: Robin vs Alex.');
  await expect(box).toHaveValue('');
});

test('a paste far too long for one message says so, and the desktop stays connected', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  const game = `[White "Alex"]\n[Black "Sam"]\n\n1. e4 {${'long '.repeat(500_000)}} e5 1-0\n\n`;
  await paired.getByLabel('PGN', { exact: true }).fill(game.repeat(2));
  await paired.getByRole('button', { name: 'Import 2 games' }).click();
  await expect(paired.getByRole('alert')).toHaveText('That is too much at once. Paste about 500 games at a time.');
});

test('a side picked for one pasted game is asked again for another', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  await paired.getByLabel('PGN', { exact: true }).fill(PGNS[1] as string);
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  const question = paired.getByRole('group', { name: 'Which side did you play?' });
  await question.getByRole('radio', { name: 'Black' }).check();
  // The Player pastes another game instead: Black was their side in the first one.
  await paired.getByLabel('PGN', { exact: true }).fill('[White "Carol"]\n[Black "Dan"]\n\n1. d4 d5 2. c4 e6 1-0');
  await expect(question).toHaveCount(0);
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(question.getByRole('radio', { name: 'Black' })).not.toBeChecked();
  await expect(question.getByRole('radio', { name: 'White' })).not.toBeChecked();
  expect(await app.rows('games')).toHaveLength(1);
});

/** How a result looks in the game list, where a win, a loss and a draw differ at a glance. */
const styleOf = (cell: Locator) => cell.evaluate((el) => ({ color: getComputedStyle(el).color, weight: Number(getComputedStyle(el).fontWeight) }));

test('a game imported with the wrong side gets the right one, and a game can be deleted', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  const table = paired.getByRole('table', { name: 'Game list' });
  // The seeded game: the Player as White, and Black won.
  const row = table.getByRole('row').filter({ hasText: 'ikatsca (PGN)' });
  await expect(row).toContainText('Lost with White');
  const lost = await styleOf(row.getByText('Lost with White'));

  await row.getByRole('button', { name: /^More: / }).click();
  await row.getByRole('button', { name: 'I played Black' }).click();
  // The game had no Review, so nothing is lost and nothing is asked.
  await expect(table.getByRole('row').filter({ hasText: 'bijean (PGN)' })).toContainText('Won with Black');
  const won = await styleOf(table.getByText('Won with Black'));
  expect(won.color).not.toBe(lost.color);
  expect(won.weight).toBeGreaterThan(lost.weight);
  expect((await app.rows<{ player_side: string }>('games')).map((g) => g.player_side)).toEqual(['black']);

  const moved = table.getByRole('row').filter({ hasText: 'bijean (PGN)' });
  await moved.getByRole('button', { name: /^More: / }).click();
  await moved.getByRole('button', { name: 'Delete game' }).click();
  const confirm = paired.getByRole('alertdialog', { name: 'Delete the game against bijean?' });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByRole('button', { name: 'Keep the game' })).toBeFocused();
  await paired.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  expect(await app.rows('games')).toHaveLength(1);

  await moved.getByRole('button', { name: /^More: / }).click();
  await moved.getByRole('button', { name: 'Delete game' }).click();
  await paired.getByRole('alertdialog').getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(paired.getByText('No games yet.', { exact: false })).toBeVisible();
  expect(await app.rows('games')).toHaveLength(0);
});

test('switching the side of a reviewed game asks first, as its Review goes', async ({ paired, app }) => {
  const c = await CoachClient.connect(app.url, app.token);
  try {
    await c.request('review.start', { gameId: 1 });
  } finally {
    await c.close();
  }
  await paired.goto(`${app.url}/#/games`);
  const row = paired.getByRole('table', { name: 'Game list' }).getByRole('row').filter({ hasText: 'ikatsca (PGN)' });
  await expect(row.getByRole('link', { name: /^Open Review/ })).toBeVisible();
  await row.getByRole('button', { name: /^More: / }).click();
  await row.getByRole('button', { name: 'I played Black' }).click();
  const confirm = paired.getByRole('alertdialog', { name: 'Did you play Black against bijean?' });
  await expect(confirm).toContainText('Review');
  await confirm.getByRole('button', { name: 'Yes, I played Black' }).click();
  await expect(paired.getByRole('table', { name: 'Game list' }).getByRole('row').filter({ hasText: 'bijean (PGN)' }).getByRole('link', { name: /^Review: bijean/ })).toBeVisible();
  expect(await app.rows('reviews')).toHaveLength(0);
});

test('a side change asks first when another device made the game’s Review after the list loaded', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  const table = paired.getByRole('table', { name: 'Game list' });
  const row = table.getByRole('row').filter({ hasText: 'ikatsca (PGN)' });
  await expect(row.getByRole('link', { name: /^Review: / })).toBeVisible();
  const other = await CoachClient.connect(app.url, app.token);
  try {
    await other.request('review.start', { gameId: 1 });
  } finally {
    await other.close();
  }
  // This list still shows no Review, but the desktop knows better.
  await row.getByRole('button', { name: /^More: / }).click();
  await row.getByRole('button', { name: 'I played Black' }).click();
  const confirm = paired.getByRole('alertdialog', { name: 'Did you play Black against bijean?' });
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(row.getByRole('link', { name: /^Open Review/ })).toBeVisible();
  expect(await app.rows('reviews')).toHaveLength(1);
  expect((await app.rows<{ player_side: string }>('games')).map((g) => g.player_side)).toEqual(['white']);
  await confirm.getByRole('button', { name: 'Yes, I played Black' }).click();
  await expect(table.getByRole('row').filter({ hasText: 'bijean (PGN)' })).toContainText('Won with Black');
  expect(await app.rows('reviews')).toHaveLength(0);
});

async function deleteOnAnotherDevice(app: AppFixture): Promise<void> {
  const other = await CoachClient.connect(app.url, app.token);
  try {
    await other.request('games.delete', { gameId: 1 });
  } finally {
    await other.close();
  }
}

test('a side change waits for the list and leaves no saved message if another device deleted the game', async ({ page, app }) => {
  // Hold the refresh between the side change and the desktop reading the list.
  let refresh: (() => void) | undefined;
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    let changing = false;
    ws.onMessage((m) => {
      const { type } = JSON.parse(String(m)) as { type: string };
      if (type === 'games.setSide') changing = true;
      if (changing && type === 'games.list' && !refresh) refresh = () => server.send(m);
      else server.send(m);
    });
  });
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(page)).toHaveText(/Desktop connected/);
  await page.goto(`${app.url}/#/games`);
  const table = page.getByRole('table', { name: 'Game list' });
  await table.getByRole('button', { name: /^More: / }).click();
  await table.getByRole('button', { name: 'I played Black' }).click();
  await expect.poll(() => !!refresh).toBe(true);
  await expect(table).toContainText('Lost with White');
  const saved = page.getByRole('status').filter({ hasText: 'Saved: you played' });
  await expect(saved).toHaveCount(0);
  await deleteOnAnotherDevice(app);
  refresh!();
  await expect(page.getByText('No games yet.', { exact: false })).toBeVisible();
  await expect.poll(() => storedOnDevice(page, 'games')).toEqual({ games: [], total: 0 });
  await expect(saved).toHaveCount(0);
});

test('a game another device deleted leaves the list when the Player deletes it too', async ({ page: paired, app }) => {
  // This device doesn't hear of the deletion, as in the second before it reads the list again.
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    ws.connectToServer().onMessage((m) => {
      if ((JSON.parse(String(m)) as { event?: { kind: string } }).event?.kind !== 'changed') ws.send(m);
    });
  });
  await paired.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(paired)).toHaveText(/Desktop connected/);
  await paired.goto(`${app.url}/#/games`);
  const table = paired.getByRole('table', { name: 'Game list' });
  await table.getByRole('button', { name: /^More: / }).click();
  await table.getByRole('button', { name: 'I played Black' }).click();
  const saved = paired.getByRole('status').filter({ hasText: 'Saved: you played Black against bijean.' });
  await expect(saved).toBeVisible();
  // Delete only after this device has the new list, so it still offers the stale row.
  await expect(table).toContainText('Won with Black');
  await deleteOnAnotherDevice(app);
  await table.getByRole('button', { name: /^More: / }).click();
  await table.getByRole('button', { name: 'Delete game' }).click();
  await expect(paired.getByRole('alert').filter({ hasText: 'That game is not in your game list.' })).toBeVisible();
  await expect(paired.getByRole('alertdialog')).toHaveCount(0);
  // Gone either way: the row goes, and so does the message about the side change.
  await expect(paired.getByText('No games yet.', { exact: false })).toBeVisible();
  await expect(saved).toHaveCount(0);
});

test('a refused change says why by the game’s row', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  const table = paired.getByRole('table', { name: 'Game list' });
  const other = await CoachClient.connect(app.url, app.token);
  try {
    await table.getByRole('button', { name: /^More: / }).click();
    await table.getByRole('button', { name: 'Delete game' }).click();
    // Another device starts the game's Review while the Player is being asked.
    await expect(paired.getByRole('alertdialog')).toBeVisible();
    let grading!: () => void;
    const started = new Promise<void>((resolve) => (grading = resolve));
    const reviewing = other.request('review.start', { gameId: 1 }, undefined, () => grading());
    await started;
    // By key, as a click here waits its turn, and the Review may be done by then.
    await paired.getByRole('alertdialog').getByRole('button', { name: 'Yes, delete it' }).press('Enter');
    await expect(table.getByRole('alert')).toContainText('being made right now');
    await reviewing;
  } finally {
    await other.close();
  }
  expect(await app.rows('games')).toHaveLength(1);
});

test('on a phone, the More menu of the last game opens where the Player can see it', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/games`);
  const row = paired.getByRole('table', { name: 'Game list' }).getByRole('row').filter({ hasText: 'ikatsca (PGN)' });
  await row.getByRole('button', { name: /^More: / }).click();
  await expect(row.getByRole('button', { name: 'I played Black' })).toBeInViewport({ ratio: 1 });
  await expect(row.getByRole('button', { name: 'Delete game' })).toBeInViewport({ ratio: 1 });
});

test('games are imported by username, finished ones only', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  await paired.getByLabel('Site').selectOption('lichess');
  await paired.getByRole('textbox', { name: 'Username' }).fill('CoachVerify');
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported 3 finished games' })).toContainText('1 still in progress and skipped');
  const games = await app.rows<{ source: string; source_id: string }>('games');
  expect(games.filter((g) => g.source === 'lichess').map((g) => g.source_id).sort()).toEqual(['iinnkv77', 'wab4h6cl', 'wvkkfh56']);
  // The next import carries on from the newest game, and asks again for the one still being played.
  expect(await app.rows('site_imports')).toEqual([{ site: 'lichess', username: 'coachverify', imported_through: Date.parse('2013-01-01T01:35:46Z') }]);
  expect(await app.rows('site_import_playing')).toEqual([{ site: 'lichess', username: 'coachverify', game_id: 'livegame1' }]);

  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'There were no more finished games to fetch' })).toContainText('3 already in your list');
  expect(await app.rows('games')).toHaveLength(games.length);

  await paired.getByLabel('Site').selectOption('chesscom');
  await paired.getByRole('textbox', { name: 'Username' }).fill('coachverify');
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported 3 finished games' })).toBeVisible();

  await paired.getByLabel('Site').selectOption('lichess');
  await paired.getByRole('textbox', { name: 'Username' }).fill('BusyPlayer');
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('alert')).toHaveText('Lichess is limiting requests right now. Wait a minute and try again.');
  await paired.getByRole('textbox', { name: 'Username' }).fill('NoSuchPlayer');
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('alert')).toHaveText('Lichess has no player called "NoSuchPlayer". Check the spelling.');
});

test('clearing an import box clears the message from the last import', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  const pgnBox = paired.getByLabel('PGN', { exact: true });
  await pgnBox.fill('1. e4 e5 2. Ke3 Nf6 1-0');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('alert')).toBeVisible();
  await pgnBox.fill('');
  await expect(paired.getByRole('button', { name: 'Import PGN' })).toBeDisabled();
  await expect(paired.getByRole('alert')).toHaveCount(0);

  const username = paired.getByRole('textbox', { name: 'Username' });
  await paired.getByLabel('Site').selectOption('lichess');
  await username.fill('NoSuchPlayer');
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('alert')).toHaveText('Lichess has no player called "NoSuchPlayer". Check the spelling.');
  await username.fill('');
  await expect(paired.getByRole('button', { name: 'Fetch finished games' })).toBeDisabled();
  await expect(paired.getByRole('alert')).toHaveCount(0);

  await username.fill('CoachVerify');
  await paired.getByRole('button', { name: 'Fetch finished games' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported 3 finished games' })).toBeVisible();
  await username.fill('');
  await expect(paired.getByRole('status').filter({ hasText: 'Imported' })).toHaveCount(0);
});

test('on a phone, the import forms wait for the list above them instead of jumping under it', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 664 });
  let release = (): void => {};
  const answered = new Promise<void>((resolve) => (release = resolve));
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    const lists = new Set<string>();
    ws.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id: string; type: string };
      if (msg.type === 'games.list') lists.add(msg.id);
      server.send(m);
    });
    server.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id?: string };
      if (msg.id && lists.has(msg.id)) void answered.then(() => ws.send(m));
      else ws.send(m);
    });
  });
  // A new page load, so the connection goes through the route. This device has no list of its own yet.
  await paired.reload();
  // Connected first: a desktop that is slow to connect counts as away for a moment, and then the forms show at once.
  await expect(paired.getByRole('status', { name: 'Connection' })).toHaveText('Desktop connected');
  await paired.goto(`${app.url}/#/games`);
  await expect(paired.getByRole('heading', { name: 'Your games', level: 1 })).toBeVisible();
  const username = paired.getByPlaceholder('Username');
  await expect(username).toBeAttached();
  await expect(username).toBeHidden();
  release();
  await expect(paired.getByRole('table', { name: 'Game list' })).toBeVisible();
  await expect(username).toBeVisible();
});

test('typing the next username while the list still loads keeps the cursor in the box', async ({ paired, app }) => {
  // The import has answered, but the list it refreshes is slow.
  let holding = false;
  const held: (() => void)[] = [];
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    const lists = new Set<string>();
    ws.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id: string; type: string };
      if (msg.type === 'games.list') lists.add(msg.id);
      server.send(m);
    });
    server.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id?: string };
      if (holding && msg.id && lists.has(msg.id)) held.push(() => ws.send(m));
      else ws.send(m);
    });
  });
  await paired.goto(`${app.url}/#/games`);
  // A new page load, so the connection goes through the route.
  await paired.reload();
  await expect(paired.getByRole('table', { name: 'Game list' })).toBeVisible();
  const username = paired.getByRole('textbox', { name: 'Username' });
  const fetchGames = paired.getByRole('button', { name: 'Fetch finished games' });
  await username.fill('NoSuchPlayer');
  await expect(fetchGames).toBeEnabled();
  holding = true;
  await fetchGames.click();
  await expect(paired.getByRole('alert')).toHaveText('Lichess has no player called "NoSuchPlayer". Check the spelling.');
  await expect.poll(() => held.length).toBeGreaterThan(0);

  await username.click();
  holding = false;
  for (const send of held) send();
  // The button is ready again once the list is in.
  await expect(fetchGames).toBeEnabled();
  await expect(username).toBeFocused();
  await paired.keyboard.press('ControlOrMeta+a');
  await paired.keyboard.press('Delete');
  await expect(username).toHaveValue('');
  await expect(paired.getByRole('alert')).toHaveCount(0);
});

/** The Review's own controls, once it is made: the first key moment is open. */
async function reviewReady(page: Page): Promise<void> {
  await reviewMade(page);
  await expect(page.getByRole('region', { name: 'Move comparison' })).toBeVisible();
}

/** A move in the list beside the board: its name says its Move Grade and the Player's Winning Chances after it. */
function listed(page: Page, name: RegExp): Locator {
  return page.getByRole('region', { name: 'Game moves' }).getByRole('button', { name });
}

test('a Player can tell the Coach what they were thinking at the open Review moment', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1?ply=21`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await reviewReady(paired);
  const prompt = paired.getByText('Questions to ask about this move', { exact: true });
  const whyCalls = async () => (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why');
  const draft = paired.getByRole('textbox', { name: 'Your Why Question' });
  await draft.fill('Could I have waited?');
  await prompt.click();
  expect(await whyCalls()).toHaveLength(0);
  const questions = [
    'How could I spot their reply?',
    'I rushed. What did I miss?',
  ] as const;
  for (const [index, question] of questions.entries()) {
    await paired.getByRole('button', { name: question }).click();
    await coachIdle(paired);
    const calls = await whyCalls();
    expect(calls).toHaveLength(index + 1);
    expect(JSON.parse(calls[index]!.brief)).toMatchObject({ question, move: { san: 'Bxf7+', grade: 'Mistake' } });
    await expect(paired.getByLabel('Coach conversation')).toContainText(question);
  }
  await expect(draft).toHaveValue('Could I have waited?');
  // Only a key moment of the Player's own has them.
  await listed(paired, /^11… Rxf7,/).click();
  await expect(prompt).toHaveCount(0);
  await listed(paired, /^12\. Bg5,/).click();
  await prompt.click();
  await paired.getByRole('button', { name: questions[0] }).click();
  await coachIdle(paired);
  expect(JSON.parse((await whyCalls()).at(-1)!.brief)).toMatchObject({ question: questions[0], move: { san: 'Bg5' } });

  // On a phone the answer opens with its board, and closing it returns to the questions.
  await paired.setViewportSize({ width: 375, height: 635 });
  await paired.getByRole('region', { name: 'Move comparison' }).or(paired.locator('.caption')).last().click();
  await prompt.scrollIntoViewIfNeeded();
  await paired.getByRole('button', { name: questions[1] }).or(prompt).first().click();
  const second = paired.getByRole('button', { name: questions[1] });
  if (await second.isVisible()) await second.click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText(questions[1]);
  await expect(paired.getByRole('group', { name: 'Review board' })).toBeInViewport({ ratio: 1 });
  await paired.getByRole('button', { name: 'Close question' }).click();
  await expect(paired.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
});

test('a Review lists key moments with Move Grades, and reopening it makes no Coach call', async ({ paired, app }) => {
  await finishedReview(app);
  await paired.goto(`${app.url}/#/games`);
  await paired.getByRole('link', { name: /^Open Review: ikatsca/ }).click();
  await reviewReady(paired);
  const summary = await openSummary(paired);
  const moments = summary.getByRole('listitem');
  const count = await moments.count();
  // Its two Mistakes; its two Inaccuracies are marked in the moves alone.
  expect(count).toBe(2);
  for (let i = 0; i < count; i++) await expect(moments.nth(i)).toContainText('Mistake');
  await expect(listed(paired, /^18\. d5, Inaccuracy/)).toHaveCount(1);

  const calls = await app.rows<{ job: string; brief: string }>('coach_calls');
  expect(calls.filter((c) => c.job === 'review-moment')).toHaveLength(count);
  const [review] = await app.rows<{ moments: string }>('reviews');
  expect(JSON.parse(review?.moments ?? '[]')).toHaveLength(count);
  expect((await app.rows('graded_moves')).length).toBe(48);

  // Each moment shows the Player's Winning Chances before and after their move: 11. Bxf7+ (Mistake)
  // took White from 49% to 42%.
  // It stands second: 12. Bg5 cost more.
  await expect(moments.first()).toContainText('12. Bg5');
  await expect(moments.last()).toContainText(/11\. Bxf7\+.*Mistake.*49% to 42%/);
  // The Coach is told the same numbers, without the screen's label (#32), and the fake Coach repeats them.
  const bxf7 = calls.find((c) => c.job === 'review-moment');
  expect(JSON.parse(bxf7?.brief ?? '{}').winningChances).toEqual({ side: 'white', before: '49%', after: '42%' });

  // Jump to a moment: the board shows the position before the move, and the text says why.
  const board = paired.getByRole('group', { name: 'Review board' });
  const comparison = paired.getByRole('region', { name: 'Move comparison' });
  const compared = paired.getByRole('region', { name: 'Compare moves' }).getByRole('button', { name: /^Try / });
  await moments.last().getByRole('button').click();
  await expect(summary).toHaveCount(0);
  await expect(paired.getByRole('heading', { name: 'Earlier in the game' })).toBeVisible();
  // One number for the move played and one for the best: the table has the rest.
  await expect(comparison).toContainText(/Mistake\s*42%/);
  await expect(comparison).not.toContainText('% to ');
  await paired.getByRole('button', { name: 'Compare moves', exact: true }).click();
  await expect(comparison.getByRole('button', { name: 'Try axb4, best move' })).toBeVisible();
  await expect(compared.first()).toHaveAccessibleName(/^Try 11\. axb4, best\./);
  await expect(compared.filter({ hasText: 'Ng5' })).toContainText('47%');
  await expect(paired.getByRole('region', { name: 'Move details' })).toContainText('Bxf7+ was a mistake. The rook can take the bishop, and the pawn on e4 still attacks the knight.');

  // Move Grade symbols sit on the square each graded move landed on, and follow the steps.
  const symbols = board.getByRole('img', { name: /^(Best|Inaccuracy|Mistake|Blunder) on [a-h][1-8]$/ });
  const next = paired.getByRole('button', { name: 'Next move', exact: true });
  await expect(symbols).toHaveCount(0);
  await next.click();
  await expect(board.getByRole('img', { name: 'Mistake on f7' })).toBeVisible();
  await expect(symbols).toHaveCount(1);
  await next.click(); // 11… Rxf7, Best: a star
  await expect(board.getByRole('img', { name: 'Best on f7' })).toBeVisible();
  await expect(symbols).toHaveCount(1);
  await listed(paired, /^10\. a3, Good,/).click();
  await paired.getByRole('button', { name: 'After', exact: true }).click(); // Good: nothing drawn
  await expect(symbols).toHaveCount(0);

  // One number per position: the list, the comparison and the Coach's brief all read the score that
  // graded 12. Bg5 (-3.88), not the next search's, one ply deeper.
  await expect(listed(paired, /^12\. Bg5,/)).toHaveAccessibleName('12. Bg5, Mistake, White’s winning chances: 30%');
  await listed(paired, /^12\. Bg5,/).click();
  await expect(comparison).toContainText(/12\. Bg5\?\s*Mistake\s*30%/);
  await paired.getByLabel('Your Why Question').fill('How much did it cost?');
  await paired.getByLabel('Your Why Question').press('Enter');
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Before it, White’s winning chances: 38%. After it, White’s winning chances: 30%.');

  // Reopen: the saved Review comes back on its costliest key moment with no Coach call and no Engine run.
  const asked = (await app.rows('coach_calls')).length;
  await paired.reload();
  await expect(comparison).toContainText(/12\. Bg5\?\s*Mistake\s*30%/);
  await expect((await openSummary(paired)).getByRole('listitem')).toHaveCount(count);
  expect(await app.rows('coach_calls')).toHaveLength(asked);
  expect((await app.rows('graded_moves')).length).toBe(48);

  // A Why Question works on any move of the game.
  await listed(paired, /^3\. Nf3,/).click();
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Nf3 is graded');
});

test.describe('a Review’s overview', () => {
  test('without a Coach, a lost game’s summary says that it was given back and lost again', async ({ paired, app }) => {
    await fetch(`${app.url}/__verify/coach/status`, { method: 'POST', headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ unavailable: 'The Coach is off for this test.' }) });
    const desktop = await CoachClient.connect(app.url, app.token);
    // Black doesn't take the queen the first time.
    const { game } = await desktop.request('games.importPgn', { pgn: '1. e4 d5 2. Qg4 h6 3. Qg5 hxg5 4. d4 dxe4 0-1', playerSide: 'white' });
    await paired.goto(`${app.url}/#/review/${game.id}`);
    await paired.reload();
    await paired.getByRole('button', { name: 'Start the Review' }).click();
    await reviewReady(paired);
    const summary = await openSummary(paired);
    await expect(summary.getByText('lost it again')).toHaveText('2. Qg4 lost it, 2… h6 let you back in, and 3. Qg5 lost it again.');
    await summary.getByRole('button', { name: 'Go to move 2… h6' }).click();
    await expect(paired.getByRole('button', { name: 'h6, black pawn' })).toBeVisible();
  });

  test('opens in the summary; each move it names takes the board there; it reopens with no Coach call', async ({ paired, app }) => {
    await finishedReview(app);
    await paired.goto(`${app.url}/#/review/1`);
    await reviewReady(paired);
    // The recorded reply for game 1 (verify/recordings/coach.json), over the move being read.
    const before = await fenOf(paired);
    let summary = await openSummary(paired);
    await expect(summary).toContainText('Black had little room for error at 9… d5');
    expect(await fenOf(paired)).toBe(before);
    const calls = await app.rows<{ job: string }>('coach_calls');

    // Every move the overview names is a link to its place in the game, the opponent's too.
    const links = summary.getByRole('button', { name: /^Go to move / });
    await expect(links).toHaveText(['9… d5', '11. Bxf7+', '12. Bg5']);
    const board = paired.getByRole('group', { name: 'Review board' });
    await summary.getByRole('button', { name: 'Go to move 9… d5, Best' }).click();
    await expect(board.getByRole('img', { name: 'Best on d5' })).toBeVisible();
    await expect(listed(paired, /^9… d5,/)).toHaveAttribute('aria-current', 'step');
    // A key moment opens on the decision, before the move.
    summary = await openSummary(paired);
    await summary.getByRole('button', { name: 'Go to move 12. Bg5, Mistake' }).click();
    await expect(paired.getByRole('button', { name: 'Before', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(listed(paired, /^12\. Bg5,/)).toHaveAttribute('aria-current', 'step');

    // The start of the game shows the summary by itself, on a reopened Review too, with no Coach call.
    const text = await (await openSummary(paired)).textContent();
    await paired.reload();
    await reviewReady(paired);
    await paired.getByRole('button', { name: 'First position' }).click();
    await expect(paired.getByRole('region', { name: 'Game summary' })).toHaveText(text ?? '');
    await expect(paired.getByRole('region', { name: 'Game summary' }).getByRole('button', { name: /^Go to move / })).toHaveCount(3);
    expect(await app.rows('coach_calls')).toHaveLength(calls.length);
  });
});

test('before its Review, the arrow keys step through the game as on Lichess', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  const board = paired.getByRole('group', { name: 'Review board' });
  const list = paired.getByRole('region', { name: 'Game moves' });
  const current = list.locator('button[aria-current="step"]');
  // The first page shows how the game ended.
  await expect(current).toHaveAttribute('data-ply', '48');
  await expect(current).toBeInViewport({ ratio: 1 });
  await paired.keyboard.press('Home');
  await expect(board).toHaveAttribute('data-fen', INITIAL_FEN);
  await expect(current).toHaveCount(0);
  for (let i = 0; i < 3; i++) await paired.keyboard.press('ArrowRight');
  await expect(current).toHaveAccessibleName(/^2\. Bc4/);
  await paired.keyboard.press('ArrowLeft');
  await expect(current).toHaveAccessibleName(/^1… e5/);
  // The last move comes into the list's view, and the first position leaves none chosen.
  await paired.keyboard.press('End');
  await expect(current).toHaveAttribute('data-ply', '48');
  await expect(current).toBeInViewport({ ratio: 1 });
  await paired.keyboard.press('ArrowUp');
  await expect(board).toHaveAttribute('data-fen', INITIAL_FEN);
  await paired.keyboard.press('ArrowDown');
  await expect(current).toHaveAttribute('data-ply', '48');
  await paired.keyboard.press('Home');
  await expect(current).toHaveCount(0);
  await expect(board).toHaveAttribute('data-fen', INITIAL_FEN);
});

test('in a Review, Show threat shows the desktop Engine’s threat for the position on the board', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Show threat' }).click();
  // After 9...d5 the pawn attacks White's bishop on c4 and knight on e4.
  await listed(paired, /^9… d5/).click();
  await paired.getByRole('button', { name: 'After', exact: true }).click();
  const fen = await fenOf(paired, 'Review board');
  expect(fen).toMatch(/ w /);
  const desktop = await CoachClient.connect(app.url, app.token);
  try {
    const { threat } = await desktop.request('engine.threat', { fen });
    expect(threat).toMatchObject({ side: 'black', san: expect.stringMatching(/^dx[ce]4$/) });
    const t = threat as { san: string; uci: string };
    await expect(paired.getByRole('img', { name: /^Threat: / })).toHaveAccessibleName(`Threat: Black threatens ${t.san} (${t.uci.slice(0, 2)} to ${t.uci.slice(2, 4)})`);
  } finally {
    await desktop.close();
  }
});

test('Show threat distinguishes a mate now from a threat after a pass, independent of board orientation', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  try {
    const { game } = await desktop.request('games.importPgn', { pgn: '1. f3 e5 2. g4 Qh4# 0-1', playerSide: 'white' });
    await paired.goto(`${app.url}/#/review/${game.id}`);
    await listed(paired, /^2\. g4/).click();
    await paired.getByRole('button', { name: 'After', exact: true }).click();
    const button = paired.getByRole('button', { name: 'Show threat' });
    await button.click();
    const arrow = paired.getByRole('img', { name: 'Threat: Black can mate now with Qh4# (d8 to h4)' });
    await expect(arrow).toBeVisible();
    await expect(button).toHaveText(/Black now\s*Qh4#/);
    await paired.getByRole('button', { name: 'Flip board' }).click();
    await expect(arrow).toBeVisible();
    await paired.getByRole('button', { name: 'Previous move', exact: true }).click();
    await expect(button).toHaveText(/Black next/);
    await expect(arrow).toHaveCount(0);
    const next = paired.getByRole('button', { name: 'Next move', exact: true });
    await next.click();
    await expect(arrow).toBeVisible();
    await next.click();
    await expect(button).toHaveText('Checkmate');
    await expect(arrow).toHaveCount(0);

    // On a phone it is one of the Review options, and the choice stays on.
    await paired.setViewportSize({ width: 375, height: 635 });
    await paired.getByRole('button', { name: 'Previous move', exact: true }).click();
    await expect(arrow).toBeVisible();
    await paired.getByRole('button', { name: 'Review options' }).click();
    await paired.getByRole('menuitem', { name: 'Show threat · On' }).click();
    await expect(arrow).toHaveCount(0);
  } finally {
    await desktop.close();
  }
});

test('a Review of a game the Player had as Black names Black’s Winning Chances everywhere', async ({ paired, app }) => {
  // In a Review the numbers are the Player's own (guidelines, Numbers and words); only the Board's are White's (#52).
  app.app.db.prepare(`UPDATE games SET player_side = 'black'`).run();
  await paired.goto(`${app.url}/#/review/1`);
  // Black made no Mistake or Blunder: with nothing to try first the Review starts by itself, and opens on its summary, at the start of the game.
  // The Coach's overview says how the game went, so the app's own line isn't there too.
  const summary = paired.getByRole('region', { name: 'Game summary' });
  await expect(summary).toContainText('Your moves that stood out:', { timeout: 90_000 });
  await expect(summary).not.toContainText('A clean game');
  await listed(paired, /^16… Nc6,/).click();
  await expect(paired.locator('main')).toContainText('Black chances');
  await expect(paired.locator('main')).not.toContainText('White chances');
  await expect(listed(paired, /^11\. Bxf7\+,/)).toHaveAccessibleName('11. Bxf7+, Mistake, Black’s winning chances: 58%');
  // On the opponent's move the better one leaves Black less, so the number says whose it is.
  await listed(paired, /^11\. Bxf7\+,/).click();
  const comparison = paired.getByRole('region', { name: 'Move comparison' });
  await expect(comparison).toContainText('Black 58%');
  await expect(comparison).toContainText('Black 51%');
  await paired.getByRole('button', { name: 'Last position' }).click();
  await paired.getByLabel('Your Why Question').fill('What are my winning chances now?');
  await paired.getByLabel('Your Why Question').press('Enter');
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Black’s winning chances');
  await expect(paired.getByLabel('Coach conversation')).not.toContainText('White’s winning chances');
});

test('a Review draws the move played and the Engine’s best on a decision, and the Coach’s arrows replace them', async ({ paired, app }) => {
  // The seeded game, graded at verify mode's fixed depth: 11. Bxf7+ is a Mistake where the
  // Engine's best was axb4, and 5. d4 is the Engine's best move.
  const played = (name: string) => paired.getByRole('img', { name: `Move played: ${name}`, exact: true });
  const best = paired.getByRole('img', { name: /^Engine’s best: / });
  const coachArrows = paired.getByRole('img', { name: /^Arrow / });
  const asked: string[] = [];
  paired.on('websocket', (ws) =>
    ws.on('framesent', (f) => {
      if (typeof f.payload === 'string' && /"(engine\.\w+|review\.start)"/.test(f.payload)) asked.push(f.payload);
    }),
  );
  await paired.goto(`${app.url}/#/review/1?ply=21`);
  await paired.reload(); // A new connection, heard from its start.
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await reviewReady(paired);
  expect(asked).toHaveLength(1);

  // A Mistake: the move played in ink, the Engine's best beside it, with a legend of the two. The
  // move played is drawn last so nothing hides it.
  await expect(played('Bxf7+, Mistake')).toHaveAttribute('data-kind', 'played');
  await expect(paired.getByRole('img', { name: 'Engine’s best: axb4' })).toHaveAttribute('data-kind', 'best');
  await expect(paired.getByRole('list', { name: 'Arrow colours' }).getByRole('listitem')).toHaveText(['played', 'best']);
  const lines = paired.getByRole('group', { name: 'Review board' }).locator('line[data-kind]');
  await expect(lines.last()).toHaveAttribute('data-kind', 'played');

  // The Coach's answer draws its own, and stepping on puts them away.
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(coachArrows.first()).toBeVisible();
  await expect(paired.getByRole('img', { name: /^Move played: / })).toHaveCount(0);
  await paired.getByRole('button', { name: 'Next move', exact: true }).click();
  await expect(lines).toHaveCount(0);

  // The Engine's best move itself: one arrow. The opponent's moves have theirs too.
  await listed(paired, /^5\. d4,/).click();
  await expect(played('d4, Best, the Engine’s best')).toHaveAttribute('data-kind', 'best');
  await expect(best).toHaveCount(0);
  await expect(paired.getByRole('img', { name: /^Move played: / })).toHaveCount(1);
  await listed(paired, /^16… Nc6,/).click();
  await expect(played('Nc6, Inaccuracy')).toHaveAttribute('data-kind', 'played');
  await expect(paired.getByRole('img', { name: 'Engine’s best: Be6' })).toBeVisible();
  // None of it runs an Engine.
  expect(asked).toHaveLength(1);
});

test('from an open key moment, Next shows its move played and Previous the move before', async ({ paired, app }) => {
  const board = paired.getByRole('group', { name: 'Review board' });
  const current = paired.getByRole('region', { name: 'Game moves' }).locator('button[aria-current="step"]');
  await paired.goto(`${app.url}/#/review/1?ply=21`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await reviewReady(paired);
  const decision = await fenOf(paired);
  expect(decision).toMatch(/ w .* 11$/);
  await expect(current).toHaveAccessibleName(/^11\. Bxf7\+, Mistake/);
  await paired.getByRole('button', { name: 'Next move', exact: true }).click();
  await expect(board.getByRole('img', { name: 'Mistake on f7' })).toBeVisible();
  await expect(current).toHaveAccessibleName(/^11\. Bxf7\+, Mistake/);
  await paired.getByRole('button', { name: 'Before', exact: true }).click();
  await expect(board).toHaveAttribute('data-fen', decision);
  await paired.getByRole('button', { name: 'Previous move', exact: true }).click();
  await expect(current).toHaveAccessibleName(/^10\. a3/);
});

test.describe('the summary on a phone', () => {
  test.use({ viewport: { width: 375, height: 635 }, hasTouch: true, isMobile: true });

  test('scrolls under the board, holds every move and takes the board to the one tapped', { tag: '@browsers' }, async ({ paired, app, browserName }) => {
    test.skip(browserName === 'firefox', 'Playwright’s Firefox stops reporting a touch pointer once the app has loaded');
    await paired.goto(`${app.url}/#/review/1`);
    await expect(paired.getByRole('button', { name: 'Start the Review' })).toBeInViewport({ ratio: 1 });
    await paired.getByRole('button', { name: 'Start the Review' }).tap();
    await expect(paired.getByRole('button', { name: 'Next key moment' })).toBeVisible({ timeout: 90_000 });
    const summary = await openSummary(paired);
    const board = paired.getByRole('group', { name: 'Review board' });
    const position = await board.boundingBox();
    await expect(board).toBeInViewport({ ratio: 1 });
    const move = summary.getByRole('region', { name: 'Game moves' }).getByRole('button', { name: /^16… Nc6, Inaccuracy/ });
    await move.scrollIntoViewIfNeeded();
    expect((await move.boundingBox())!.height).toBeGreaterThanOrEqual(43.9);
    expect(await board.boundingBox()).toEqual(position);
    expect(await paired.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([375, 635]);
    await move.tap();
    await expect(summary).toHaveCount(0);
    await expect(board.getByRole('img', { name: 'Inaccuracy on c6' })).toBeVisible();
    // Closed, it leaves the board where it was.
    const chosen = await fenOf(paired);
    await openSummary(paired);
    await paired.getByRole('button', { name: 'Close', exact: true }).tap();
    await expect(summary).toHaveCount(0);
    expect(await fenOf(paired)).toBe(chosen);
    // One browser Back leaves the Review: the summary adds no page behind it.
    await expect(paired.getByRole('button', { name: 'Review options' })).toBeVisible();
  });
});

for (const [width, height] of [[320, 568], [393, 659], [430, 739]] as const) {
  test(`before the Review the board and the way to start it fit a ${width}×${height} phone`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/review/1`);
    const board = paired.getByRole('group', { name: 'Review board' });
    const start = paired.getByRole('button', { name: 'Start the Review' });
    await expect(start).toBeInViewport({ ratio: 1 });
    await expect(board).toBeInViewport({ ratio: 1 });
    expect((await board.boundingBox())!.width).toBeGreaterThanOrEqual(width === 320 ? 280 : 340);
    expect(await paired.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
    for (const name of ['Previous move', 'Next move']) {
      const b = (await paired.getByRole('button', { name, exact: true }).boundingBox())!;
      // Firefox gives sizes in its own fractions of a pixel.
      expect(b.width).toBeGreaterThanOrEqual(43.9);
      expect(b.height).toBeGreaterThanOrEqual(43.9);
    }
    // The game's last position, with the way back through its moves.
    const last = (await board.getAttribute('data-fen'))!;
    expect(last).not.toBe(INITIAL_FEN);
    await paired.getByRole('button', { name: 'Previous move', exact: true }).click();
    await expect(board).not.toHaveAttribute('data-fen', last);
    await expect(start).toBeInViewport({ ratio: 1 });
  });
}

test('a game set up from a position numbers its moves from that position', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  await paired
    .getByLabel('PGN', { exact: true })
    .fill('[White "Alex"]\n[Black "Endgame"]\n[Date "2020.01.01"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/4k3/8/R3K3 b - - 0 40"]\n\n40... Kd3 41. Ra3+ Kc4 42. Kd2 1/2-1/2');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported: Alex vs Endgame' })).toBeVisible();
  await paired.getByRole('link', { name: 'Review: Endgame, 1 Jan 2020' }).click();

  const moves = paired.getByRole('region', { name: 'Game moves' }).getByRole('button');
  await expect(moves).toHaveCount(4);
  expect(await moves.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['40… Kd3', '41. Ra3+', '41… Kc4', '42. Kd2']);
});

test('without a Coach, a Review with no key moments says so in a way that fits how the game ended', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  await desktop.request('settings.update', { coachProvider: 'off' });
  await desktop.close();
  // The Player was White, played the Engine's moves and resigned early: no Mistake or Blunder.
  await paired.goto(`${app.url}/#/games`);
  await paired.getByLabel('PGN', { exact: true }).fill('[White "Alex"]\n[Black "Sam"]\n[Date "2021.02.03"]\n\n1. e4 e5 2. Nf3 Nc6 0-1');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported: Alex vs Sam' })).toBeVisible();
  await paired.getByRole('link', { name: 'Review: Sam, 3 Feb 2021' }).click();
  // With no moment to open, the Review starts on its summary.
  const region = paired.getByRole('region', { name: 'Game summary' });
  await expect(region).toBeVisible({ timeout: 90_000 });
  await expect(region.getByRole('listitem')).toHaveCount(0);
  // Resigned at move 2, in an equal position: a short game, never "decided".
  await expect(region).toContainText('A short game, with no key moment to walk through.');
  await expect(region).not.toContainText('decided');
});

for (const width of [1280, 390]) {
  test(`at ${width}px, a Review says of a mistake played at once, with time in hand, how long it took`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    const desktop = await CoachClient.connect(app.url, app.token);
    // White gives a knight away at move 4 in two seconds, and the queen at move 6 after a minute and a half.
    const clocks = ['10:00', '10:00', '9:55', '9:50', '9:40', '9:41', '9:38', '9:35', '9:20', '9:12', '7:50', '9:10', '7:45', '9:01'];
    const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'd6', 'Nxe5', 'dxe5', 'd3', 'Nf6', 'Qg4', 'Bxg4', 'h3', 'Be6'];
    const pgn = `[White "Alex"]\n[Black "Sam"]\n[Date "2021.02.03"]\n[TimeControl "600"]\n\n${sans.map((san, i) => `${i % 2 ? '' : `${i / 2 + 1}. `}${san} {[%clk 0:${clocks[i]!.padStart(5, '0')}]}`).join(' ')} 0-1`;
    const { game } = await desktop.request('games.importPgn', { pgn, playerSide: 'white' });
    await desktop.request('review.start', { gameId: game.id });
    const said = paired.getByText('You played Nxe5 in 2 seconds, with 9 minutes left.');
    const at = async (ply: number, move: RegExp) => {
      await paired.goto(`${app.url}/#/review/${game.id}?ply=${ply}`);
      await paired.reload();
      await expect(paired.getByRole('img', { name: `Move played: ${sans[ply - 1]}, Blunder` })).toBeVisible({ timeout: 90_000 });
      if (width === 390) await paired.getByRole('button', { name: move }).click();
    };
    await at(7, /^Nxe5/);
    await expect(said).toBeInViewport({ ratio: 1 });
    await at(11, /^Qg4/);
    await expect(paired.getByRole('region', { name: 'Move comparison' })).toBeVisible();
    await expect(paired.getByText(/You played \S+ in|seconds left/)).toHaveCount(0);
  });
}

test('a game lost on time while winning opens on its summary, which says so', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  // White gives a knight away at move 4, then wins Black's queen, and loses on time.
  const pgn = '[White "Alex"]\n[Black "Sam"]\n[Date "2021.02.03"]\n[Termination "Time forfeit"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. Nxe5 dxe5 5. d3 Qg5 6. Bxg5 h6 0-1';
  const { game } = await desktop.request('games.importPgn', { pgn, playerSide: 'white' });
  await desktop.request('review.start', { gameId: game.id });
  await paired.goto(`${app.url}/#/review/${game.id}`);
  const summary = paired.getByRole('region', { name: 'Game summary' });
  await expect(summary).toBeVisible({ timeout: 90_000 });
  await expect(summary.getByText('You were winning when your time ran out.')).toBeVisible();
  // The key moments are all still there, from the first.
  await summary.getByRole('listitem').first().getByRole('button').click();
  await expect(summary).toHaveCount(0);
  await expect(paired.getByText('You were winning when your time ran out.')).toHaveCount(0);
  // On a phone the line under the board says it, and leads to the summary.
  await paired.setViewportSize({ width: 390, height: 664 });
  await paired.reload();
  await paired.getByRole('button', { name: 'You were winning when your time ran out.' }).click();
  await expect(summary.getByText('You were winning when your time ran out.')).toBeVisible();
});

test('a game lost on time from a level position says what chances were left, and what the opponent’s clock showed', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  const pgn = '[White "Alex"]\n[Black "Sam"]\n[Date "2021.02.03"]\n[TimeControl "600"]\n[Termination "Time forfeit"]\n\n1. e4 {[%clk 0:10:00]} e5 {[%clk 0:10:00]} 2. Nf3 {[%clk 0:05:00]} Nc6 {[%clk 0:09:00]} 3. Bc4 {[%clk 0:00:03]} Bc5 {[%clk 0:05:36]} 0-1';
  const { game } = await desktop.request('games.importPgn', { pgn, playerSide: 'white' });
  await desktop.request('review.start', { gameId: game.id });
  await paired.goto(`${app.url}/#/review/${game.id}`);
  const summary = paired.getByRole('region', { name: 'Game summary' });
  const said = /^Your time ran out, but your winning chances were still \d\d%\. Your opponent had 5:36 left\.$/;
  await expect(summary.getByText(said)).toBeVisible({ timeout: 90_000 });
  if (process.env.SHOTS) await paired.screenshot({ path: `${process.env.SHOTS}/ran-out-1280.png` });
  // On a phone the line under the board says it, and leads to the summary.
  await paired.setViewportSize({ width: 390, height: 664 });
  await expect(paired.getByRole('heading', { name: 'Lost on time' })).toBeVisible();
  if (process.env.SHOTS) await paired.screenshot({ path: `${process.env.SHOTS}/ran-out-390.png` });
  await paired.getByRole('button', { name: said }).click();
  await expect(summary.getByText(said)).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`at ${width}px, a game lost on time says how often to somebody who loses many that way, and a resigned one doesn’t`, async ({ paired, app }) => {
    await paired.setViewportSize({ width, height: width === 1280 ? 800 : 664 });
    const { db } = app.app;
    db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
    const add = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, ?, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4 e7e5 g1f3', 'Us', 'Them', 'white', ?, '', ?, '2026-12-27')`);
    const ids = Array.from({ length: 100 }, (_, i) => {
      // Every fourth is lost: the older ones by resigning, the last fifteen on time.
      const [result, ended] = i % 4 ? ['1-0', 'Normal'] : ['0-1', i < 40 ? 'Normal' : 'Time forfeit'];
      return Number(add.run(`g${i}`, `[Site "https://lichess.org/x"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[TimeControl "180+0"]\n[Termination "${ended}"]\n\n1. e4 e5 2. Nf3 *`, result, new Date(Date.UTC(2026, 0, 1 + i)).toISOString()).lastInsertRowid);
    });
    const desktop = await CoachClient.connect(app.url, app.token);
    const says = paired.getByText('Your time ran out in 15 of your last 20 losses. Players whose time runs out as often scored about 6 points more in 100 games with two extra seconds a move (3+2).');
    const open = async (id: number) => {
      await desktop.request('review.start', { gameId: id });
      await paired.goto(`${app.url}/#/review/${id}?ply=0`);
      await expect(paired.getByRole('region', { name: 'Game summary' })).toBeVisible();
    };
    await open(ids[96]!);
    await expect(says).toBeVisible();
    if (process.env.SHOTS) await paired.screenshot({ path: `${process.env.SHOTS}/on-time-${width}.png` });
    await open(ids[36]!);
    await expect(says).toHaveCount(0);
  });
}

test('a game resigned too early says what chances were left, and can be played on', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  // White resigns a level game.
  const { game } = await desktop.request('games.importPgn', { pgn: '[Site "https://lichess.org/abcdefgh"]\n[White "Alex"]\n[Black "Sam"]\n[Date "2021.02.03"]\n[Termination "Normal"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 0-1', playerSide: 'white' });
  await desktop.request('review.start', { gameId: game.id });
  await paired.goto(`${app.url}/#/review/${game.id}`);
  const summary = paired.getByRole('region', { name: 'Game summary' });
  await expect(summary.getByText(/^You resigned, but your winning chances were still \d\d%\.$/)).toBeVisible({ timeout: 90_000 });
  // On a phone the line under the board says it, and leads to the summary.
  await paired.setViewportSize({ width: 390, height: 844 });
  await expect(summary).toHaveCount(0);
  await expect(paired.getByRole('heading', { name: 'Resigned too early' })).toBeVisible();
  await expect(paired.getByText('No key moments')).toHaveCount(0);
  await paired.getByRole('button', { name: /^You resigned, but/ }).click();
  await summary.getByRole('link', { name: 'Play on from where you resigned' }).click();
  await expect(paired.getByRole('heading', { name: 'You have White, and it isn’t lost' })).toBeVisible();
  await paired.getByRole('button', { name: 'Play on', exact: true }).click();
  await expect(paired.getByRole('button', { name: 'c3, white pawn' })).toBeVisible();
});

test('a lost game’s summary starts with how it ended: the mate no key moment shows, or that it was lost when resigned', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  const lost = async (moves: string) => {
    const { game } = await desktop.request('games.importPgn', { pgn: `[Site "https://lichess.org/abcdefgh"]\n[White "Alex"]\n[Black "Sam"]\n[Termination "Normal"]\n\n${moves}`, playerSide: moves.endsWith('0-1') ? 'white' : 'black' });
    await desktop.request('review.start', { gameId: game.id });
    await paired.goto(`${app.url}/#/review/${game.id}?ply=0`);
  };
  const summary = paired.getByRole('region', { name: 'Game summary' });
  // White has lost the queen already when a capture lets Black mate.
  await lost('1. e4 e6 2. Nf3 d5 3. exd5 exd5 4. Bd3 c5 5. Bb5+ Nc6 6. Qe2+ Be6 7. Ne5 Ne7 8. Qf3 a6 9. Bxc6+ Nxc6 10. Nxc6 bxc6 11. O-O Bd6 12. Re1 O-O 13. d3 Qh4 14. g3 Qh3 15. Kh1 Rac8 16. Rg1 d4 17. Nd2 Bd5 18. Ne4 f5 19. c4 dxc3 20. bxc3 fxe4 21. dxe4 Rxf3 22. exd5 Rxf2 23. Ba3 Qxh2# 0-1');
  await expect(summary.getByText('22. exd5 let Black mate in 2.')).toBeVisible({ timeout: 90_000 });
  await summary.getByRole('button', { name: 'Go to move 22. exd5' }).click();
  // The board stands before the move, where another one was possible, and says why it failed.
  await expect.poll(() => fenOf(paired)).toMatch(/ w - - \d+ 22$/);
  await expect(paired.getByRole('region', { name: 'Move comparison' })).toContainText(/mate/);

  await paired.setViewportSize({ width: 390, height: 844 });
  await lost('1. e4 e5 2. Nf3 Nc6 3. d4 Bb4+ 4. Nc3 Bxc3+ 5. bxc3 d6 6. d5 Na5 7. Bb5+ c6 8. dxc6 bxc6 9. Ba4 Nf6 10. Bg5 O-O 11. Bxf6 Qxf6 12. O-O Nc4 13. Bxc6 Rb8 14. Rb1 Rxb1 15. Qxb1 Be6 16. Qb4 Rc8 17. Bd5 Bxd5 18. exd5 Nb6 19. h3 Nxd5 20. Qb7 Qe6 21. Ng5 Qe8 22. Qxd5 h6 23. Ne4 g6 24. Nf6+ 1-0');
  await expect(summary.getByText(/^You were losing when you resigned: your winning chances were \d\d%\.$/)).toBeVisible({ timeout: 90_000 });
  await expect(summary.getByRole('link', { name: 'Play on from where you resigned' })).toHaveCount(0);
});

test.describe('a Review being made', () => {
  test('keeps going while the Player looks elsewhere, and shows its progress when they come back', async ({ page: paired, app }) => {
    const starts: string[] = [];
    paired.on('websocket', (ws) =>
      ws.on('framesent', (f) => {
        if (typeof f.payload === 'string' && f.payload.includes('"review.start"')) starts.push(f.payload);
      }),
    );
    const engine = engineGate(app);
    await paired.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(paired)).toHaveText(/Desktop connected/);
    await paired.goto(`${app.url}/#/review/1?ply=21`);
    await paired.getByRole('button', { name: 'Start the Review' }).click();
    const grading = paired.getByRole('status').filter({ hasText: /Grading move/ });
    await expect(grading).toBeVisible();
    await expect(paired.getByText('You can leave this screen. The Review goes on without you.')).toBeInViewport({ ratio: 1 });
    // The Engine waits, so the Review is still being made when the Player comes back.
    engine.hold();

    // Away to the game list and back, inside the app: the page is not reloaded.
    await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
    await expect(paired.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    await paired.goBack();
    await expect(paired.getByRole('group', { name: 'Review board' })).toBeVisible();
    await expect(paired.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);
    await expect(grading).toBeVisible();
    engine.release();

    // It finishes on this screen with no reload and no second request, and opens its first key
    // moment as a Review finished on the spot does.
    await reviewReady(paired);
    await expect(listed(paired, /^11\. Bxf7\+/)).toHaveAttribute('aria-current', 'step');
    expect(starts).toHaveLength(1);
    expect(await app.rows('reviews')).toHaveLength(1);
  });

  test('leaves the board on the move the Player went to meanwhile', async ({ page: paired, app }) => {
    const engine = engineGate(app);
    await paired.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(paired)).toHaveText(/Desktop connected/);
    await paired.goto(`${app.url}/#/review/1`);
    engine.hold();
    await paired.getByRole('button', { name: 'Start the Review' }).click();
    await expect(paired.getByRole('status').filter({ hasText: /Grading move/ })).toBeVisible();
    await listed(paired, /^5\. /).click();
    engine.release();
    await reviewReady(paired);
    await expect(listed(paired, /^5\. /)).toHaveAttribute('aria-current', 'step');
  });

  test('goes on through a reload: the reopened screen shows how far it has got, and it finishes there', async ({ page, app }) => {
    const starts: string[] = [];
    page.on('websocket', (ws) =>
      ws.on('framesent', (f) => {
        if (typeof f.payload === 'string' && f.payload.includes('"review.start"')) starts.push(f.payload);
      }),
    );
    const engine = engineGate(app);
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/review/1?ply=21`);
    await page.getByRole('button', { name: 'Start the Review' }).click();
    const grading = page.getByRole('status').filter({ hasText: /Grading move [1-9]\d* of 48…/ });
    await expect(grading).toBeVisible();

    // The Engine waits while the page reloads, so the Review is still being graded when it reopens.
    engine.hold();
    await page.reload();
    await expect(page.getByRole('group', { name: 'Review board' })).toBeVisible();
    await expect(grading).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);
    engine.release();

    // The same Review finishes on the reopened screen: the desktop made one, and the screen's one
    // request joined it.
    await reviewReady(page);
    await expect(listed(page, /^11\. Bxf7\+/)).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(starts).toHaveLength(2);
    expect(await app.rows('reviews')).toHaveLength(1);
  });

  for (const asked of [true, false]) {
    test(`${asked ? 'a question asked' : 'words half typed'} meanwhile stays on its move when the Review is there`, async ({ paired: page, app }) => {
      const engine = engineGate(app);
      engine.hold();
      await page.goto(`${app.url}/#/review/1`);
      await page.getByRole('button', { name: 'Start the Review' }).click();
      const last = await fenOf(page);
      const box = page.getByLabel('Your Why Question');
      await box.fill('why did it end here?');
      if (asked) await box.press('Enter');
      const words = page.getByLabel('Coach conversation').getByText('why did it end here?');
      if (asked) await expect(words).toBeVisible();
      engine.release();
      await reviewReady(page);
      // The key moments are one press away.
      if (asked) await expect(words).toBeVisible();
      else await expect(box).toHaveValue('why did it end here?');
      expect(await fenOf(page)).toBe(last);
      await page.getByRole('button', { name: 'Next moment' }).click();
      await expect(page.getByRole('heading', { name: /moment$/ })).toBeVisible();
    });
  }
});

test('a double click on "Start the Review" starts one Review and shows no error', async ({ page, app }) => {
  const starts: string[] = [];
  page.on('websocket', (ws) =>
    ws.on('framesent', (f) => {
      if (typeof f.payload === 'string' && f.payload.includes('"review.start"')) starts.push(f.payload);
    }),
  );
  await page.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(page)).toHaveText(/Desktop connected/);
  await page.goto(`${app.url}/#/games`);
  await page.getByRole('link', { name: /^Review: ikatsca/ }).click();
  // Both clicks land before the screen updates, as on a slow device or with a fast double click.
  await page.getByRole('button', { name: 'Start the Review' }).evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await reviewReady(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);
  expect(starts).toHaveLength(1);
  expect(await app.rows('reviews')).toHaveLength(1);
});

test.describe('a Player with more games than one page', () => {
  test.use({ seed: 'many-games' });

  test('the game list shows a page of games, newest first, and Show more appends the next page', async ({ paired, app }) => {
    expect(await app.rows('games')).toHaveLength(61);
    const keptOnDevice = async () => ((await storedOnDevice(paired, 'games')) as { games?: unknown[] } | null)?.games?.length;
    await paired.goto(`${app.url}/#/games`);
    const table = paired.getByRole('table', { name: 'Game list' });
    // A header row and the first page of 50 games, newest first.
    await expect(table.getByRole('row')).toHaveCount(51);
    await expect(paired.getByText('Showing 50 of 61 games.')).toBeVisible();
    await expect(table.getByRole('row').nth(1).getByRole('cell').first()).toHaveText('1 Mar 2014');
    await expect(table.getByRole('link', { name: /^Review: ikatsca/ })).toHaveCount(0);
    // This device keeps only the games the Player has been shown.
    await expect.poll(keptOnDevice).toBe(50);

    await paired.getByRole('button', { name: 'Show more' }).click();
    await expect(table.getByRole('row')).toHaveCount(62);
    await expect(paired.getByText('Showing all 61 games.')).toBeVisible();
    // The seed's Italian Game of 2013 is the oldest, so it comes last.
    await expect(table.getByRole('row').last().getByRole('link', { name: 'Review: ikatsca, 5 Jan 2013' })).toBeVisible();
    await expect(paired.getByRole('button', { name: 'Show more' })).toHaveCount(0);
    await expect.poll(keptOnDevice).toBe(61);

    // A new game joins the top of the list, and every game shown stays shown.
    await paired.getByLabel('PGN', { exact: true }).fill('[White "bijean"]\n[Black "latecomer"]\n[Date "2015.06.01"]\n\n1. e4 e5 2. Nf3 Nc6 1-0');
    await paired.getByRole('button', { name: 'Import PGN' }).click();
    await paired.getByRole('radio', { name: 'White' }).check();
    await paired.getByRole('button', { name: 'Import PGN' }).click();
    await expect(paired.getByRole('status').filter({ hasText: 'Imported: bijean vs latecomer' })).toBeVisible();
    await expect(table.getByRole('row')).toHaveCount(63);
    await expect(table.getByRole('row').nth(1)).toContainText('latecomer');
    await expect(paired.getByText('Showing all 62 games.')).toBeVisible();
  });

  test('the game list fits a phone, with no sideways scrolling, a confirmation open or not', async ({ paired, app }) => {
    // The newest game, reviewed, so its confirmation has the longest text.
    const newest = (await app.rows<{ id: number; played_at: string }>('games')).sort((a, b) => b.played_at.localeCompare(a.played_at))[0];
    const c = await CoachClient.connect(app.url, app.token);
    try {
      await c.request('review.start', { gameId: Number(newest?.id) });
    } finally {
      await c.close();
    }
    const pageWidth = () => paired.evaluate(() => document.documentElement.scrollWidth);
    const table = paired.getByRole('table', { name: 'Game list' });
    for (const width of [390, 320]) {
      await paired.setViewportSize({ width, height: 844 });
      await paired.goto(`${app.url}/#/games`);
      await expect(table.getByRole('row')).toHaveCount(51);
      expect(await pageWidth()).toBeLessThanOrEqual(width);
      const row = table.getByRole('row').nth(1);
      await expect(row.getByRole('link', { name: /^Open Review/ })).toBeVisible();
      for (const choice of ['Delete game', 'I played White', 'I played Black']) {
        const more = row.getByRole('button', { name: /^More: / });
        await more.click();
        const button = row.getByRole('button', { name: choice });
        if (!(await button.count())) {
          await more.click();
          continue;
        }
        await button.click();
        await expect(paired.getByRole('alertdialog')).toBeVisible();
        expect(await pageWidth()).toBeLessThanOrEqual(width);
        await paired.keyboard.press('Escape');
        await expect(paired.getByRole('alertdialog')).toHaveCount(0);
      }
    }
  });

  test('back from a Review, the game list shows the same games, scrolled where it was', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/games`);
    const table = paired.getByRole('table', { name: 'Game list' });
    await paired.getByRole('button', { name: 'Show more' }).click();
    await expect(table.getByRole('row')).toHaveCount(62);
    const last = table.getByRole('link', { name: 'Review: ikatsca, 5 Jan 2013' });
    await last.scrollIntoViewIfNeeded();
    const scrolled = await paired.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(0);
    await last.click();
    await expect(paired.getByRole('heading', { name: 'Review' })).toBeVisible();
    await paired.goBack();
    await expect(table.getByRole('row')).toHaveCount(62);
    await expect.poll(() => paired.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  /** The desktop's answers with games wait here while `holding`, as from a slow computer. `read` counts those that arrived. */
  async function slowList(page: Page, url: string) {
    const list = { holding: false, held: [] as (() => void)[], read: 0, release: () => { list.holding = false; for (const send of list.held.splice(0)) send(); } };
    await page.routeWebSocket(/\/ws\b/, (ws) => {
      const server = ws.connectToServer();
      const asked = new Set<string>();
      ws.onMessage((m) => {
        const msg = JSON.parse(String(m)) as { id: string; type: string };
        if (msg.type === 'games.list') asked.add(msg.id);
        server.send(m);
      });
      server.onMessage((m) => {
        const id = (JSON.parse(String(m)) as { id?: string }).id;
        if (!id || !asked.has(id)) return ws.send(m);
        const send = () => { list.read++; ws.send(m); };
        if (list.holding) list.held.push(send);
        else send();
      });
    });
    await page.goto(`${url}/#/games`);
    await page.reload();
    return list;
  }

  test('Show more still shows more when another device changes a game at that moment', async ({ paired, app }) => {
    const list = await slowList(paired, app.url);
    // Only the desktop's own list has the button, not the one this device kept.
    const more = paired.getByRole('button', { name: 'Show more' });
    await expect(more).toBeVisible();
    list.holding = true;
    await more.click();
    await expect.poll(() => list.held.length).toBe(1);
    const c = await CoachClient.connect(app.url, app.token);
    try {
      await c.request('games.delete', { gameId: 61 });
    } finally {
      await c.close();
    }
    // The change has this screen read its list again before the page it asked for has come.
    await expect.poll(() => list.held.length).toBe(2);
    list.release();
    await expect(paired.getByText('Showing all 60 games.')).toBeVisible();
  });

  test('a game opened while the list still loads keeps the Player’s place for the way back', async ({ paired, app }) => {
    const list = await slowList(paired, app.url);
    const table = paired.getByRole('table', { name: 'Game list' });
    await paired.getByRole('button', { name: 'Show more' }).click();
    await expect(paired.getByText('Showing all 61 games.')).toBeVisible();
    await expect.poll(async () => ((await storedOnDevice(paired, 'games')) as { games: unknown[] }).games.length).toBe(61);
    list.holding = true;
    await paired.reload();
    // The list this device kept shows until the desktop's comes.
    const last = table.getByRole('link', { name: 'Review: ikatsca, 5 Jan 2013' });
    await last.scrollIntoViewIfNeeded();
    await expect.poll(() => list.held.length).toBeGreaterThan(0);
    await last.click();
    await expect(paired.getByRole('heading', { name: 'Review' })).toBeVisible();
    list.release();
    // The list the Player left reads the late answer, with nothing on the screen to tell.
    await paired.waitForTimeout(500);
    const before = list.read;
    await paired.goBack();
    await expect.poll(() => list.read).toBeGreaterThan(before);
    await expect(paired.getByText('Showing all 61 games.')).toBeVisible();
    await expect(last).toBeInViewport();
  });

  test('left another way than Back, a Review doesn’t take Import games to the old place in the list', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/games`);
    const table = paired.getByRole('table', { name: 'Game list' });
    await paired.getByRole('button', { name: 'Show more' }).click();
    const last = table.getByRole('link', { name: 'Review: ikatsca, 5 Jan 2013' });
    await last.scrollIntoViewIfNeeded();
    await last.click();
    await expect(paired.getByRole('heading', { name: 'Review' })).toBeVisible();
    await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
    await paired.getByRole('link', { name: 'Import games' }).click();
    await expect(table.getByRole('row')).toHaveCount(62);
    const username = paired.getByRole('textbox', { name: 'Username' });
    await expect(username).toBeFocused();
    await expect(username).toBeInViewport();
  });
});
