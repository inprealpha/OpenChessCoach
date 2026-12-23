// Feature map: Imported Game (PGN and by username) and Review.
import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { INITIAL_FEN } from '../../packages/shared/src/chess.ts';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { type AppFixture, coachIdle, connection, engineGate, expect, fenOf, square, storedOnDevice, openReviewNotes, test } from '../fixtures/app.ts';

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

  // Same line, different players. The paste stays editable while the Player decides.
  const other = '[White "Chris"]\n[Black "Alex"]\n\n1. d4 d5 2. c4 e6 3. Nc3 Nf6 1/2-1/2';
  await paired.getByLabel('PGN', { exact: true }).fill(other);
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByLabel('PGN', { exact: true })).toHaveValue(other);
  await paired.getByRole('button', { name: 'Import as a separate game' }).click();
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
  expect(await app.rows('grade_counts')).toHaveLength(0);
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
  expect(await app.rows('grade_counts')).toHaveLength(0);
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

test('a game another device deleted leaves the list when the Player deletes it too', async ({ paired, app }) => {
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
    // The game's Review is being made, from another device.
    let grading!: () => void;
    const started = new Promise<void>((resolve) => (grading = resolve));
    const reviewing = other.request('review.start', { gameId: 1 }, undefined, () => grading());
    await started;
    await table.getByRole('button', { name: /^More: / }).click();
    await table.getByRole('button', { name: 'Delete game' }).click();
    await paired.getByRole('alertdialog').getByRole('button', { name: 'Yes, delete it' }).click();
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
  await expect(paired.getByRole('status').filter({ hasText: 'Imported 0 finished games' })).toContainText('3 already in your list');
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

/** The seeded Italian Game's first key moment, 11. Bxf7+, as the Player sees its Winning Chances. */
async function expectBxf7Chances(moment: Locator): Promise<void> {
  await expect(moment.getByRole('button', { name: /^Show moment/ })).toHaveAccessibleName('Show moment: move 11. Bxf7+, Mistake');
  // One line: what changed, once. Before is the position after 10… dxe4, scored as the bar and the
  // graph score it. A casual Player (the seed's level) sees no evaluation beside the percentages.
  await expect(moment.getByTestId('chances-change')).toHaveText('48% → 35%');
  await expect(moment.getByTestId('chances-before')).toHaveText('Before: White’s winning chances: 48%');
  await expect(moment.getByTestId('chances-after')).toHaveText('After 11. Bxf7+: White’s winning chances: 35%');
  // The best better move, as a button that tries it on the board; the others are behind More moves.
  // The button says what it does, and its name is what it shows.
  await expect(moment.getByRole('button', { name: 'Try axb4 48%' })).toHaveText('Try axb4 48%');
  await moment.getByText('More moves').click();
  await expect(moment.getByRole('button', { name: /^Try / })).toHaveText(['Try axb4 48%', 'Try Ng5 44%', 'Try Ne5 44%']);
}

/** Shows a Review panel's tab: Moments (the key moments), Moves or Overview. */
async function showTab(page: Page, name: 'Moments' | 'Moves' | 'Overview'): Promise<void> {
  await page.getByRole('tab', { name }).click();
}

/** Picks a move from the Review's move list, on its Moves tab. */
async function pickMove(page: Page, name: string): Promise<void> {
  await showTab(page, 'Moves');
  await page.getByRole('list', { name: 'Moves' }).getByRole('button', { name, exact: true }).click();
}

/** The seeded game's Winning Chances graph: the Player's two Mistakes (11. Bxf7+, 12. Bg5) and nothing else. */
async function expectGraphMarks(page: Page): Promise<void> {
  const graph = page.getByRole('figure', { name: 'Winning Chances graph' });
  await expect(graph).toBeVisible();
  const marks = graph.getByRole('button', { name: /^(Inaccuracy|Mistake|Blunder) by (White|Black), move \d+$/ });
  await expect(marks).toHaveCount(2);
  await expect(marks.nth(0)).toHaveAccessibleName('Mistake by White, move 11');
  await expect(marks.nth(1)).toHaveAccessibleName('Mistake by White, move 12');
  for (const mark of await marks.all()) await expect(mark).toHaveAttribute('data-grade', 'Mistake');
}

test('a Player can tell the Coach what they were thinking at the open Review moment', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const prompt = paired.getByText('Ask about this move', { exact: true });
  await expect(prompt).toBeVisible({ timeout: 90_000 });
  const whyCalls = async () => (await app.rows<{ job: string; brief: string }>('coach_calls')).filter((c) => c.job === 'why');
  const draft = paired.getByRole('textbox', { name: 'Your Why Question' });
  await draft.fill('Could I have waited?');
  await prompt.click();
  expect(await whyCalls()).toHaveLength(0);
  const questions = [
    'Did I attack too soon?',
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
  await paired.getByRole('button', { name: 'Try axb4 48%' }).click();
  await expect(prompt).toHaveCount(0);
  await paired.getByRole('button', { name: 'Back to the game' }).click();
  await expect(prompt).toBeVisible();
  await paired.getByRole('button', { name: 'Next move' }).click();
  await expect(prompt).toHaveCount(0);
  await paired.getByRole('button', { name: /^Show moment: move 12\. Bg5/ }).click();
  await prompt.click();
  await paired.getByRole('button', { name: questions[0] }).click();
  await coachIdle(paired);
  expect(JSON.parse((await whyCalls()).at(-1)!.brief)).toMatchObject({ question: questions[0], move: { san: 'Bg5' } });
});

for (const height of [635, 812]) test(`opening Review questions reveals a tappable choice below the tabs at 375×${height}`, async ({ paired, app }) => {
  await paired.setViewportSize({ width: 375, height });
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const prompt = paired.getByText('Ask about this move', { exact: true });
  await expect(prompt).toBeVisible({ timeout: 90_000 });
  const ask = paired.getByRole('textbox', { name: 'Your Why Question' });
  await ask.fill('My draft');
  await prompt.click();
  // Wait for the board to settle after the Ask box loses focus.
  await expect(ask).not.toHaveClass(/\btyping\b/);
  const first = paired.getByRole('button', { name: 'Did I attack too soon?' });
  const fullyTappable = () => first.evaluate((button) => {
    const r = button.getBoundingClientRect();
    return [r.top + 2, r.bottom - 2].every((y) => document.elementFromPoint(r.left + r.width / 2, y) === button);
  });
  await expect.poll(fullyTappable).toBe(true);
  await first.click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Did I attack too soon?');
  await expect(ask).toBeInViewport({ ratio: 1 });
  const read = paired.getByRole('button', { name: 'Read all' });
  if (await read.isVisible()) await read.click();
  await paired.getByRole('button', { name: /^(Put the answer away|Done)$/ }).click();
  await expect(ask).toHaveValue('My draft');
  await expect.poll(fullyTappable).toBe(true);
});

test('a phone can reopen the grades and finish only the missing explanations after a limit', async ({ paired: page, app }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await app.script({ kind: 'limit' });
  await page.goto(`${app.url}/#/review/1?view=score`);
  const start = page.getByRole('button', { name: 'Start the Review' });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.click();
  const saved = page.getByRole('button', { name: /Grades saved .*Coach options/ });
  await expect(saved).toBeVisible({ timeout: 90_000 });
  expect(await app.rows('graded_moves')).toHaveLength(48);
  const counts = await app.rows('grade_counts');
  await page.reload();
  await saved.click();
  const retry = page.getByRole('button', { name: 'Finish explanations' });
  await expect(page.getByText(/Explanations pending/)).toBeVisible();
  app.clock.advance(16 * 60_000);
  await retry.click();
  await expect(retry).toBeHidden();
  await expect.poll(async () => (await app.rows('reviews'))[0]?.overview).toBeTruthy();
  expect(await app.rows('grade_counts')).toEqual(counts);
});

test('a Review lists key moments with Move Grades, and reopening it makes no Coach call', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  await paired.getByRole('link', { name: /^Review: ikatsca/ }).click();
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await openReviewNotes(paired);
  const moments = paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem');
  await expect(moments.first()).toBeVisible({ timeout: 90_000 });
  const count = await moments.count();
  expect(count).toBeGreaterThanOrEqual(3);
  expect(count).toBeLessThanOrEqual(5);
  for (let i = 0; i < count; i++) await expect(moments.nth(i).getByRole('button', { name: /, (Inaccuracy|Mistake|Blunder)$/ })).toBeVisible();

  const calls = await app.rows<{ job: string; brief: string }>('coach_calls');
  expect(calls.filter((c) => c.job === 'review-moment')).toHaveLength(count);
  const [review] = await app.rows<{ moments: string }>('reviews');
  expect(JSON.parse(review?.moments ?? '[]')).toHaveLength(count);
  expect((await app.rows('graded_moves')).length).toBe(48);
  expect((await app.rows('grade_counts')).length).toBeGreaterThan(0);

  // Each moment shows the Player's Winning Chances before and after their move, with the
  // evaluation beside them: 11. Bxf7+ (Mistake) took White from 48% to 35%.
  await expectBxf7Chances(moments.first());
  // The Coach is told the same numbers, without the screen's label (#32), and the fake Coach repeats them.
  const bxf7 = calls.find((c) => c.job === 'review-moment');
  expect(JSON.parse(bxf7?.brief ?? '{}').winningChances).toEqual({ side: 'white', before: '48%', after: '35%' });
  // The two percentages are already above the explanation. The words add the reason.
  await expect(moments.first()).toContainText('Bxf7+ was a mistake. The rook can take the bishop, and the pawn on e4 still attacks the knight.');
  await expect(moments.first()).not.toContainText('Before it, White’s winning chances');

  // Jump to a moment: the board shows the position before the move.
  await moments.nth(1).getByRole('button', { name: /^Show moment/ }).click();
  await expect(moments.nth(1)).toHaveClass(/active/);
  // At 12. Bg5 even the second and third Engine lines are Mistakes.
  await expect(moments.nth(1).getByRole('button', { name: /^Try / })).toHaveAccessibleName('Try Ng5 34%');
  await expect(moments.nth(1).getByText('More moves')).toHaveCount(0);

  // Move Grade symbols sit on the square each graded move landed on, and follow the steps.
  const board = paired.getByRole('group', { name: 'Review board' });
  const symbols = board.getByRole('img', { name: /^(Best|Inaccuracy|Mistake|Blunder) on [a-h][1-8]$/ });
  await pickMove(paired, 'Move 11. Bxf7+, Mistake');
  await expect(symbols).toHaveCount(1);
  await expect(board.getByRole('img', { name: 'Mistake on f7' })).toBeVisible();
  await paired.getByRole('button', { name: 'Next move' }).click(); // 11… Rxf7, Best: a star
  await expect(board.getByRole('img', { name: 'Best on f7' })).toBeVisible();
  await expect(symbols).toHaveCount(1);
  await paired.getByRole('button', { name: 'Next move' }).click(); // 12. Bg5, Mistake
  await expect(board.getByRole('img', { name: 'Mistake on g5' })).toBeVisible();
  await expect(symbols).toHaveCount(1);
  await paired.getByRole('button', { name: 'Move 10. a3, Good', exact: true }).click(); // Good: nothing drawn
  await expect(symbols).toHaveCount(0);
  await paired.getByRole('button', { name: 'Move 16… Nc6, Inaccuracy', exact: true }).click();
  await expect(board.getByRole('img', { name: 'Inaccuracy on c6' })).toBeVisible();
  await paired.getByRole('button', { name: 'First position' }).click();
  await expect(symbols).toHaveCount(0);

  // The Winning Chances graph under the board marks the Player's two Mistakes, and jumps the board.
  await expectGraphMarks(paired);
  const graph = paired.getByRole('figure', { name: 'Winning Chances graph' });
  const current = graph.getByRole('img', { name: /^Current position: / });
  await expect(current).toHaveAccessibleName('Current position: Start: White’s winning chances: 53%');
  await graph.getByRole('button', { name: 'Mistake by White, move 12' }).click();
  await expect(board.getByRole('img', { name: 'Mistake on g5' })).toBeVisible();
  await showTab(paired, 'Moves');
  await expect(paired.getByRole('listitem').filter({ has: paired.getByRole('button', { name: 'Move 12. Bg5, Mistake', exact: true }) })).toHaveClass(/current/);
  await expect(current).toHaveAccessibleName('Current position: 12. Bg5: White’s winning chances: 19%');
  // The current move follows the steps.
  await paired.getByRole('button', { name: 'Next move' }).click();
  await expect(current).toHaveAccessibleName('Current position: 12… Qd5: White’s winning chances: 16%');
  // A click anywhere on the graph jumps there: its left edge is the start.
  const slider = graph.getByRole('slider', { name: 'Move on the Winning Chances graph' });
  await slider.click({ position: { x: 2, y: 20 } });
  await expect(current).toHaveAccessibleName('Current position: Start: White’s winning chances: 53%');
  await expect(symbols).toHaveCount(0);
  // On the graph, its own keys step once: ↑ is a step forward there, not the page's jump to the start.
  await slider.press('ArrowRight');
  await expect(current).toHaveAccessibleName(/^Current position: 1\. e4: /);
  await slider.press('ArrowUp');
  await expect(current).toHaveAccessibleName(/^Current position: 1… e5: /);

  // Reopen: the saved Review comes back with no Coach call and no Engine run, graph included.
  await paired.reload();
  await expect(paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem')).toHaveCount(count);
  expect(await app.rows('coach_calls')).toHaveLength(calls.length);
  // The moments open folded, the board at the start; opening one shows it in full.
  const reopened = paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem').first();
  await expect(reopened.getByRole('button', { name: /^Show moment/ })).toHaveAttribute('aria-expanded', 'false');
  await reopened.getByRole('button', { name: /^Show moment/ }).click();
  await expectBxf7Chances(reopened);
  await paired.getByRole('button', { name: 'First position' }).click();
  await expectGraphMarks(paired);
  expect((await app.rows('graded_moves')).length).toBe(48);

  // The Winning Chances bar beside the board follows the moves, from the Review's own facts: no
  // Coach call and no Engine run. The Player is White, at the bottom of the board and of the bar.
  const bar = paired.getByRole('meter', { name: /^Winning Chances bar/ });
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 53%');
  await paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem').first().getByRole('button', { name: /^Show moment/ }).click();
  // A key moment shows the position before the move: the bar agrees with the moment's "Before".
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 48%');
  await paired.getByRole('button', { name: 'Next move' }).click();
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 35%');
  await paired.getByRole('button', { name: 'Last position' }).click();
  await expect(bar).toHaveAccessibleName('Winning Chances bar: White’s winning chances: 4%');
  expect(await app.rows('coach_calls')).toHaveLength(calls.length);

  // A Why Question works on any move of the game.
  await showTab(paired, 'Moves');
  await paired.getByRole('button', { name: /^Move 3\. Nf3/ }).click();
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Nf3 is graded');
  expect((await app.rows<{ job: string }>('coach_calls')).filter((c) => c.job === 'why')).toHaveLength(1);
});

test.describe('a Review’s overview', () => {
  // Slow enough to see the overview stream before the key moments.
  test.use({ appOptions: { chunkDelayMs: 40 } });

  test('is streamed before the key moments, then waits on its own tab, marked unread; each move it names jumps the board there; it reopens with no Coach call', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/review/1`);
    // Every change to the card of the Review being made, as it happens: what its first line says,
    // and what the Coach has written so far, the overview first. Read after the Review, so a slow
    // or fast machine sees the same order.
    await paired.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { madeSeen: string[] }).madeSeen = seen;
      new MutationObserver(() => {
        const card = document.querySelector('.card[role="status"][aria-live="polite"]');
        if (!card) return;
        const parts = [...card.querySelectorAll('p.stream')].map((p) => (p.getAttribute('data-testid') === 'overview-stream' ? 'overview' : 'moment'));
        const entry = `${card.querySelector('p')?.textContent ?? ''} | ${[...new Set(parts)].join(', ')}`;
        if (seen.at(-1) !== entry) seen.push(entry);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await paired.getByRole('button', { name: 'Start the Review' }).click();
    const keyMoments = paired.getByRole('region', { name: 'Key moments' });
    await expect(keyMoments).toBeVisible({ timeout: 90_000 });
    // The overview streamed first, with the card saying so; then the key moments, under it.
    const seen = await paired.evaluate(() => (window as unknown as { madeSeen: string[] }).madeSeen);
    const writing = 'The Coach is writing an overview of the game…';
    const explaining = 'The Coach is explaining the key moments…';
    expect(seen[0]).toMatch(new RegExp(`^${writing} \\| `));
    expect(seen).toContain(`${writing} | overview`);
    expect(seen).toContain(`${explaining} | overview, moment`);
    expect(seen.findIndex((e) => e.startsWith(explaining))).toBeGreaterThan(seen.indexOf(`${writing} | overview`));
    expect(seen.filter((e) => e.includes('moment')).every((e) => e.startsWith(explaining))).toBe(true);
    // The recorded reply for game 1 (verify/recordings/coach.json) on its own tab, one tap away,
    // marked unread on this first visit.
    const overviewTab = paired.getByRole('tab', { name: /^Overview/ });
    await expect(overviewTab).toHaveAccessibleName('Overview, not read yet');
    await overviewTab.click();
    await expect(overviewTab).toHaveAttribute('aria-selected', 'true');
    await expect(overviewTab).toHaveAccessibleName('Overview');
    const overview = paired.getByRole('region', { name: 'Overview' });
    await expect(overview).toContainText('Black had little room for error at 9… d5');
    const calls = await app.rows<{ job: string }>('coach_calls');
    expect(calls.map((c) => c.job)).toEqual(['review-overview', 'review-moment', 'review-moment', 'review-moment', 'review-moment']);

    // Every move the overview names is a link to its place in the game, the opponent's too.
    const links = overview.getByRole('button');
    await expect(links).toHaveText(['9… d5', '11. Bxf7+', '12. Bg5', '18. d5', '24. Bxc5']);
    const board = paired.getByRole('group', { name: 'Review board' });
    const current = paired.getByRole('figure', { name: 'Winning Chances graph' }).getByRole('img', { name: /^Current position: / });
    await overview.getByRole('button', { name: 'Go to move 9… d5, Best' }).click();
    await expect(board.getByRole('img', { name: 'Best on d5' })).toBeVisible();
    await expect(current).toHaveAccessibleName(/^Current position: 9… d5: /);
    await showTab(paired, 'Moves');
    await expect(paired.getByRole('listitem').filter({ has: paired.getByRole('button', { name: 'Move 9… d5, Best', exact: true }) })).toHaveClass(/current/);
    await showTab(paired, 'Overview');
    await overview.getByRole('button', { name: 'Go to move 12. Bg5, Mistake' }).click();
    await expect(board.getByRole('img', { name: 'Mistake on g5' })).toBeVisible();
    await expect(current).toHaveAccessibleName('Current position: 12. Bg5: White’s winning chances: 19%');

    // Reopened, the key moments open alone, the overview having been read once; its tab has it all,
    // links and all, with no Coach call.
    const text = await overview.textContent();
    await paired.reload();
    await expect(keyMoments).toBeVisible();
    await expect(overviewTab).toHaveAccessibleName('Overview');
    await showTab(paired, 'Overview');
    await expect(paired.getByRole('region', { name: 'Overview' })).toHaveText(text ?? '');
    await expect(paired.getByRole('region', { name: 'Overview' }).getByRole('button')).toHaveCount(5);
    expect(await app.rows('coach_calls')).toHaveLength(calls.length);
  });

  test('turned off in Settings, a Review is its key moments only, with no overview call, and stays so when turned on again', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/settings`);
    const toggle = paired.getByRole('checkbox', { name: 'Open each Review with the Coach’s overview of the whole game' });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(paired.getByRole('region', { name: 'Reviews' }).getByRole('status')).toHaveText('Saved.');
    expect(await app.rows<{ key: string; value: string }>('settings')).toContainEqual({ key: 'reviewOverview', value: 'false' });

    await paired.goto(`${app.url}/#/review/1`);
    await paired.getByRole('button', { name: 'Start the Review' }).click();
    await expect(paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem')).toHaveCount(4, { timeout: 90_000 });
    await expect(paired.getByRole('region', { name: 'Overview' })).toHaveCount(0);
    // The Coach call log: the four key moments, and no overview.
    expect((await app.rows<{ job: string }>('coach_calls')).map((c) => c.job)).toEqual(['review-moment', 'review-moment', 'review-moment', 'review-moment']);

    // Turned on again, the Review saved without one keeps no overview.
    await paired.goto(`${app.url}/#/settings`);
    await toggle.check();
    await expect(paired.getByRole('region', { name: 'Reviews' }).getByRole('status')).toHaveText('Saved.');
    await paired.goto(`${app.url}/#/review/1`);
    await expect(paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem')).toHaveCount(4);
    await expect(paired.getByRole('region', { name: 'Overview' })).toHaveCount(0);
    expect(await app.rows('coach_calls')).toHaveLength(4);
  });
});

test('in a Review, the arrow keys step through the game as on Lichess', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  const board = paired.getByRole('group', { name: 'Review board' });
  const list = paired.getByRole('list', { name: 'Moves' });
  const current = list.locator('li.current').getByRole('button');
  const last = list.getByRole('listitem').last();
  // The move list scrolls with the panel around it, as in Doop's panel: one scroll box, not two.
  const panel = paired.locator('.panel-body').filter({ has: list });
  /** Whether the last move shows inside the panel's scroll box. */
  const lastInView = async () => {
    const box = await panel.boundingBox();
    const item = await last.boundingBox();
    return Boolean(box && item && item.y >= box.y - 1 && item.y + item.height <= box.y + box.height + 1);
  };
  await expect(board).toHaveAttribute('data-fen', INITIAL_FEN);
  await expect(current).toHaveCount(0);
  expect(await lastInView()).toBe(false);
  for (let i = 0; i < 3; i++) await paired.keyboard.press('ArrowRight');
  await expect(current).toHaveAccessibleName(/^Move 2\. Bc4/);
  await paired.keyboard.press('ArrowLeft');
  await expect(current).toHaveAccessibleName(/^Move 1… e5/);
  await paired.keyboard.press('End');
  await expect(last).toHaveClass(/current/);
  // The list scrolls itself to keep the current move in view: the game's last move shows.
  await expect.poll(lastInView).toBe(true);
  await paired.keyboard.press('ArrowUp');
  await expect(board).toHaveAttribute('data-fen', INITIAL_FEN);
  await paired.keyboard.press('ArrowDown');
  await expect(last).toHaveClass(/current/);
  await paired.keyboard.press('Home');
  await expect(current).toHaveCount(0);
  await expect(board).toHaveAttribute('data-fen', INITIAL_FEN);
});

test('in a Review, the Threat button shows the desktop Engine’s threat for the position on the board', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Threat' }).click();
  // After 9...d5 the pawn attacks White's bishop on c4 and knight on e4.
  await paired.getByRole('button', { name: /^Move 9… d5/ }).click();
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
    await paired.getByRole('button', { name: /^Move 2\. g4/ }).click();
    const button = paired.getByRole('button', { name: 'Show threat' });
    await button.click();
    const arrow = paired.getByRole('img', { name: 'Threat: Black can mate now with Qh4# (d8 to h4)' });
    await expect(arrow).toBeVisible();
    await expect(button).toHaveText(/Black now\s*Qh4#/);
    await paired.setViewportSize({ width: 375, height: 635 });
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect.poll(() => paired.locator('.frame-head').evaluate((header) => {
      const stamp = header.querySelector('.head-line')!.getBoundingClientRect();
      const button = header.querySelector('.threat-button')!.getBoundingClientRect();
      return stamp.bottom <= button.top || button.bottom <= stamp.top || stamp.right <= button.left;
    })).toBe(true);
    await paired.getByRole('button', { name: 'Flip board' }).click();
    await expect(arrow).toBeVisible();
    await paired.getByRole('button', { name: 'Previous move' }).click();
    await expect(button).toHaveText(/Black next/);
    await expect(arrow).toHaveCount(0);
    const next = paired.getByRole('button', { name: 'Next move' });
    await next.click();
    await expect(arrow).toBeVisible();
    await next.click();
    await expect(button).toHaveText('Checkmate');
    await expect(arrow).toHaveCount(0);
  } finally {
    await desktop.close();
  }
});

test('a Review of a game the Player had as Black names Black’s Winning Chances on the bar, the key moments and the Coach', async ({ paired, app }) => {
  // In a Review the numbers are the Player's own (guidelines, Numbers and words); only the Board's are White's (#52).
  app.app.db.prepare(`UPDATE games SET player_side = 'black'`).run();
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const moments = paired.getByRole('region', { name: 'Key moments' });
  await expect(moments.getByRole('listitem').first()).toBeVisible({ timeout: 90_000 });
  await expect(moments.getByTestId('chances-before').first()).toHaveText(/^Before: Black’s winning chances: \d+%$/);
  const bar = paired.getByRole('meter', { name: /^Winning Chances bar/ });
  await expect(bar).toHaveAccessibleName(/^Winning Chances bar: Black’s winning chances: \d+%$/);
  await moments.getByRole('listitem').first().getByRole('button').first().click();
  await expect(bar).toHaveAccessibleName(/^Winning Chances bar: Black’s winning chances: \d+%$/);
  await paired.getByRole('button', { name: 'Last position' }).click();
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Black’s winning chances');
  await expect(paired.getByLabel('Coach conversation')).not.toContainText('White’s winning chances');
});

test('a Review shows one number per position, and an open key moment shows its position everywhere', async ({ paired, app }) => {
  const bar = paired.getByRole('meter', { name: /^Winning Chances bar/ });
  const current = paired.getByRole('figure', { name: 'Winning Chances graph' }).getByRole('img', { name: /^Current position: / });
  const board = paired.getByRole('group', { name: 'Review board' });
  const symbols = board.getByRole('img', { name: /^(Best|Inaccuracy|Mistake|Blunder) on [a-h][1-8]$/ });
  const threat = paired.getByRole('img', { name: /^Threat: / });
  const coachArrows = paired.getByRole('img', { name: /^Arrow / });
  const moment = (san: string) => paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem').filter({ hasText: san });
  /** The bar and the graph's current point name the same Winning Chances. */
  const expectShown = async (graphLabel: string, percent: string) => {
    await expect(current).toHaveAccessibleName(`Current position: ${graphLabel}: White’s winning chances: ${percent}`);
    await expect(bar).toHaveAccessibleName(`Winning Chances bar: White’s winning chances: ${percent}`);
  };

  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Threat' }).click();
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await expect(paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem').first()).toBeVisible({ timeout: 90_000 });

  // 12. Bg5 was the Engine's fourth line: the bar, the graph and its card all read the score
  // that graded it (-3.88), not the next search's, one ply deeper.
  await expect(moment('12. Bg5').getByTestId('chances-after')).toHaveText('After 12. Bg5: White’s winning chances: 19%');
  // Its "Before" is the position after 11… Rxf7, as the bar and the graph show it there.
  await expect(moment('12. Bg5').getByTestId('chances-before')).toHaveText('Before: White’s winning chances: 35%');
  await expect(moment('12. Bg5').getByTestId('chances-change')).toHaveText('35% → 19%');
  await pickMove(paired, 'Move 12. Bg5, Mistake');
  await expectShown('12. Bg5', '19%');
  // A Why Question about it quotes those same numbers: the fake Coach repeats its brief's.
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  await coachIdle(paired);
  await expect(paired.getByLabel('Coach conversation')).toContainText('Before it, White’s winning chances: 35%. After it, White’s winning chances: 19%.');
  await pickMove(paired, 'Move 11… Rxf7, Best');
  await expectShown('11… Rxf7', '35%');

  // The position after 10… dxe4: its symbol, and Black's threat with Threat on.
  await pickMove(paired, 'Move 10… dxe4, Best');
  await expectShown('10… dxe4', '48%');
  await expect(symbols).toHaveCount(1);
  await expect(board.getByRole('img', { name: 'Best on e4' })).toBeVisible();
  await expect(threat).toHaveCount(1);

  // Opening 11. Bxf7+ shows that same position, and everything follows it: the bar, the graph's
  // cursor and the symbol. Only the Coach's arrows are drawn, not the threat.
  await showTab(paired, 'Moments');
  await expect(moment('11. Bxf7+').getByTestId('chances-before')).toHaveText('Before: White’s winning chances: 48%');
  const show = paired.getByRole('button', { name: 'Show moment: move 11. Bxf7+, Mistake' });
  await show.click();
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await expect(coachArrows.first()).toBeVisible();
  await expectShown('10… dxe4', '48%');
  await expect(symbols).toHaveCount(1);
  await expect(board.getByRole('img', { name: 'Best on e4' })).toBeVisible();
  await expect(threat).toHaveCount(0);

  // Closing it shows the position after the move again.
  await show.click();
  await expect(show).toHaveAttribute('aria-pressed', 'false');
  await expectShown('11. Bxf7+', '35%');
  await expect(board.getByRole('img', { name: 'Mistake on f7' })).toBeVisible();
  await expect(coachArrows).toHaveCount(0);
});

test('a Review draws the move played and the Engine’s best as arrows, and the Coach’s arrows replace them', async ({ paired, app }) => {
  // The seeded game, graded at verify mode's fixed depth: 11. Bxf7+ is a Mistake where the
  // Engine's best was axb4, and 5. d4 is the Engine's best move.
  const played = (name: string) => paired.getByRole('img', { name: `Move played: ${name}`, exact: true });
  const best = paired.getByRole('img', { name: /^Engine’s best: / });
  const coachArrows = paired.getByRole('img', { name: /^Arrow / });

  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await expect(paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem').first()).toBeVisible({ timeout: 90_000 });

  // A Mistake: the move played in ink (its Move Grade is the badge on its square), the Engine's
  // best in green, with a legend of the two, the move played drawn last so nothing hides it.
  await pickMove(paired, 'Move 11. Bxf7+, Mistake');
  await expect(played('Bxf7+, Mistake')).toHaveAttribute('data-kind', 'played');
  await expect(paired.getByRole('img', { name: 'Engine’s best: axb4' })).toHaveAttribute('data-kind', 'best');
  await expect(paired.getByRole('list', { name: 'Arrow colours' }).getByRole('listitem')).toHaveText(['played', 'best']);
  const lines = paired.getByRole('group', { name: 'Review board' }).locator('line[data-kind]');
  await expect(lines.last()).toHaveAttribute('data-kind', 'played');
  await expect(coachArrows).toHaveCount(0);

  // The Engine's best move itself: one green arrow.
  await pickMove(paired, 'Move 5. d4, Best');
  await expect(played('d4, Best, the Engine’s best')).toHaveAttribute('data-kind', 'best');
  await expect(best).toHaveCount(0);
  await expect(paired.getByRole('img', { name: /^Move played: / })).toHaveCount(1);

  // Every move, not only key moments: the opponent's Inaccuracy 16… Nc6.
  await pickMove(paired, 'Move 16… Nc6, Inaccuracy');
  await expect(played('Nc6, Inaccuracy')).toHaveAttribute('data-kind', 'played');
  await expect(paired.getByRole('img', { name: 'Engine’s best: Be6' })).toBeVisible();

  // Opening a key moment's explanation shows only the Coach's arrows; closing it brings these back.
  const show = paired.getByRole('button', { name: 'Show moment: move 11. Bxf7+, Mistake' });
  await showTab(paired, 'Moments');
  await show.click();
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await expect(coachArrows.first()).toBeVisible();
  await expect(paired.getByRole('img', { name: /^Move played: / })).toHaveCount(0);
  await expect(best).toHaveCount(0);
  await show.click();
  await expect(show).toHaveAttribute('aria-pressed', 'false');
  await expect(coachArrows).toHaveCount(0);
  await expect(played('Bxf7+, Mistake')).toBeVisible();
  await expect(paired.getByRole('img', { name: 'Engine’s best: axb4' })).toBeVisible();

  // A saved Review shows the arrows on reopening, with no new Engine run.
  const asked: string[] = [];
  paired.on('websocket', (ws) =>
    ws.on('framesent', (f) => {
      if (typeof f.payload === 'string' && /"(engine\.\w+|review\.start)"/.test(f.payload)) asked.push(f.payload);
    }),
  );
  await paired.reload();
  await pickMove(paired, 'Move 12. Bg5, Mistake');
  await expect(played('Bg5, Mistake')).toBeVisible();
  await expect(paired.getByRole('img', { name: 'Engine’s best: Ng5' })).toBeVisible();
  expect(asked).toEqual([]);
});

test('from an open key moment, Next shows its move played and Previous the move before', async ({ paired, app }) => {
  const board = paired.getByRole('group', { name: 'Review board' });
  const current = paired.getByRole('figure', { name: 'Winning Chances graph' }).getByRole('img', { name: /^Current position: / });
  const show = paired.getByRole('button', { name: 'Show moment: move 11. Bxf7+, Mistake' });
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await expect(show).toBeVisible({ timeout: 90_000 });

  // A finished Review opens its first moment: the position before 11. Bxf7+. Next plays the
  // move, with its Move Grade.
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await expect(current).toHaveAccessibleName(/^Current position: 10… dxe4: /);
  await expect(paired.getByText('Before 11. Bxf7+ · White to play')).toBeInViewport({ ratio: 1 });
  await paired.getByRole('button', { name: 'Next move' }).click();
  await expect(paired.getByText('After 11. Bxf7+ · Black to play')).toBeInViewport({ ratio: 1 });
  await expect(current).toHaveAccessibleName('Current position: 11. Bxf7+: White’s winning chances: 35%');
  await expect(board.getByRole('img', { name: 'Mistake on f7' })).toBeVisible();

  // Previous from the open moment goes one move back from the position it shows.
  await show.click();
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await paired.getByRole('button', { name: 'Previous move' }).click();
  await expect(current).toHaveAccessibleName(/^Current position: 10\. a3: /);
});

test('the board never scrolls away: on a phone it stays at the top while the panel scrolls, on a desktop the page does not scroll', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const moments = paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem');
  await expect(moments.first()).toBeVisible({ timeout: 90_000 });
  const board = paired.getByRole('group', { name: 'Review board' });
  /** The whole board is on screen. */
  const boardOnScreen = async (height: number) => {
    const box = await board.boundingBox();
    return Boolean(box && box.y >= -1 && box.y + box.height <= height + 1);
  };

  // The key moments and the moves scroll under the board on a phone; the Ask box stays docked.
  await paired.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await moments.nth(2).getByRole('button', { name: /^Show moment/ }).click();
  await expect(moments.nth(2).getByRole('button', { name: /^Show moment/ })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => boardOnScreen(844)).toBe(true);
  await expect(paired.getByRole('textbox', { name: 'Your Why Question' })).toBeInViewport();

  await pickMove(paired, 'Move 16… Nc6, Inaccuracy');
  await expect(board.getByRole('img', { name: 'Inaccuracy on c6' })).toBeVisible();
  await expect.poll(() => boardOnScreen(844)).toBe(true);

  // On a desktop the frame is one screen tall: the page doesn't scroll, and the panel scrolls inside itself.
  await paired.setViewportSize({ width: 1280, height: 800 });
  await showTab(paired, 'Moments');
  await moments.nth(3).getByRole('button', { name: /^Show moment/ }).click();
  await expect(moments.nth(3).getByRole('button', { name: /^Show moment/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await paired.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(800);
  await expect.poll(() => boardOnScreen(800)).toBe(true);
  await expect(paired.getByRole('textbox', { name: 'Your Why Question' })).toBeInViewport();
});

/** A phone variation: no page wider than the screen, Back to the game and the header line's tools whole. */
async function expectVariationFits(page: Page, width: number): Promise<void> {
  await expect.poll(() => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])).toEqual([width, width]);
  const back = page.getByRole('button', { name: 'Back to the game' });
  expect((await back.boundingBox())!.width).toBeGreaterThan(80);
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Show threat' })).toBeInViewport({ ratio: 1 });
}

test.describe('touch Review', () => {
  test.use({ viewport: { width: 375, height: 635 }, hasTouch: true, isMobile: true });

  test('Read all returns to the same place in the moment with the draft intact', async ({ paired, app }) => {
    // Get a docked answer on a wide screen, then turn the phone upright to read it.
    await paired.setViewportSize({ width: 844, height: 390 });
    await paired.goto(`${app.url}/#/review/1`);
    await paired.getByRole('button', { name: 'Start the Review' }).tap();
    await expect(paired.getByRole('button', { name: /^Show moment/ }).first()).toBeVisible({ timeout: 90_000 });
    await paired.getByRole('button', { name: 'Ask the Coach why' }).tap();
    await coachIdle(paired);
    await paired.setViewportSize({ width: 375, height: 635 });
    const draft = paired.getByLabel('Your Why Question');
    await draft.fill('My draft');
    const panel = paired.locator('.panel-body');
    const position = await panel.evaluate((el) => {
      el.scrollTop = el.clientHeight;
      return el.scrollTop;
    });
    expect(position).toBeGreaterThan(0);
    await paired.getByRole('button', { name: 'Read all' }).tap();
    await expect(panel).toBeHidden();
    const sections = paired.getByRole('button', { name: 'Review sections' });
    await expect(sections).toBeHidden();
    await paired.getByRole('button', { name: 'Done', exact: true }).tap();
    await expect(sections).toBeVisible();
    await expect(draft).toHaveValue('My draft');
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((el) => el.scrollTop)).toBe(position);
    // A heading and its first action both fit above Earlier.
    expect(await panel.evaluate((el) => el.clientHeight)).toBeGreaterThanOrEqual(88);
  });

  test('the board still takes a variation while reading a Coach answer on a short phone', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/review/1`);
    await paired.getByRole('button', { name: 'Start the Review' }).tap();
    await expect(paired.getByRole('button', { name: /^Show moment/ }).first()).toBeVisible({ timeout: 90_000 });
    const original = await fenOf(paired);
    await paired.getByLabel('Your Why Question').fill('Why this move?');
    await paired.getByRole('button', { name: 'Ask the Coach why' }).tap();
    await expect(paired.getByLabel('Coach conversation')).toContainText('Bxf7+ is graded');
    await square(paired, 'a3').tap();
    await square(paired, 'b4').tap();
    await expectVariationFits(paired, 375);
    expect(await fenOf(paired)).not.toBe(original);
    await paired.getByRole('button', { name: 'Back to the game' }).tap();
    await expect.poll(() => fenOf(paired)).toBe(original);
  });
});

test('on an iPhone, trying a move keeps the page the screen’s width', async ({ paired, app }) => {
  for (const [width, height] of [[402, 714], [440, 790]] as const) {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/review/1`);
    if (width === 402) await paired.getByRole('button', { name: 'Start the Review' }).click();
    const first = paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem').first();
    const show = first.getByRole('button', { name: /^Show moment/ });
    await expect(show).toBeVisible({ timeout: 90_000 });
    if ((await show.getAttribute('aria-expanded')) !== 'true') await show.click();
    await first.getByRole('button', { name: 'Try axb4 48%' }).click();
    await expectVariationFits(paired, width);
    await paired.getByRole('button', { name: 'Back to the game' }).click();
  }
});

test('phone score sheet follows the game and leaves room for the comparison', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const sheet = paired.getByRole('table', { name: 'Game around this move' });
  await expect(sheet).toBeInViewport({ ratio: 1, timeout: 90_000 });
  await expect(sheet.locator('[aria-current]')).toHaveText('Bxf7+');
  await paired.getByRole('button', { name: 'Review sections' }).click();
  await expect(paired.getByRole('tab', { name: 'Lines' })).toBeInViewport({ ratio: 1 });
  await showTab(paired, 'Moments');
  await paired.getByRole('button', { name: 'Try axb4 →', exact: true }).click();
  await expect(paired.getByRole('group', { name: 'Your moves' })).toContainText('11. axb4');
  await paired.getByRole('button', { name: 'Back to the game' }).click();
  await paired.setViewportSize({ width: 375, height: 635 });
  await expect(sheet).toBeHidden();
  await expect(paired.getByRole('button', { name: 'Try axb4 48%' })).toBeInViewport({ ratio: 1 });
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.setViewportSize({ width: 1024, height: 768 });
  await expect(sheet).toHaveCount(0);
  await paired.setViewportSize({ width: 375, height: 812 });
  await expect(paired.getByRole('button', { name: 'Try axb4 48%' })).toBeInViewport({ ratio: 1 });
  await sheet.getByRole('button', { name: 'View Black move 11, Rxf7' }).click();
  await expect(paired.locator('.position-label')).toContainText('After 11… Rxf7');
  await expect(paired.locator('.moves .current')).toContainText('Rxf7');
});

test('phone Review keeps the position, move list and saved lines in sync', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 375, height: 635 });
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const choose = paired.getByRole('button', { name: 'Choose a key moment' });
  await expect(choose).toBeVisible({ timeout: 90_000 });
  await choose.click();
  await paired.getByRole('button', { name: /12\. Bg5.*35% → 19%/ }).click();
  const caption = paired.locator('.position-label');
  await expect(caption).toContainText('Before 12. Bg5');
  await paired.getByRole('button', { name: 'Next move', exact: true }).click();
  await expect(caption).toContainText('After 12. Bg5');
  const nextMoment = paired.getByRole('button', { name: 'Next key moment' });
  const previousMoment = paired.getByRole('button', { name: 'Previous key moment' });
  await expect(previousMoment).toBeEnabled();
  await nextMoment.click();
  await expect(caption).toContainText('Before 18. d5');
  await paired.getByRole('button', { name: 'Previous move', exact: true }).click();
  await previousMoment.click();
  await expect(caption).toContainText('Before 12. Bg5');
  await paired.getByRole('button', { name: 'Previous key moment' }).click();
  await expect(caption).toContainText('White to move · Before 11. Bxf7+');
  await showTab(paired, 'Moves');
  await expect(paired.locator('.moves .current')).toContainText('dxe4');
  const lines = paired.getByRole('tab', { name: 'Lines' });
  await lines.click();
  const best = paired.getByRole('button', { name: 'Play axb4 from Engine lines, 48%' });
  await expect(best).toBeInViewport({ ratio: 1 });
  expect((await best.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const board = paired.getByRole('group', { name: 'Review board' });
  expect((await board.boundingBox())!.width).toBeGreaterThanOrEqual(352);
  const fen = await board.getAttribute('data-fen');
  await best.click();
  await expect(best).toHaveCount(0);
  await expect(caption).toContainText('Black to move · Your line · 11. axb4');
  const reply = paired.getByRole('button', { name: 'Engine line Play 11… exf3' });
  await expect(reply).toBeInViewport({ ratio: 1 });
  await reply.click();
  await expect(caption).toContainText('White to move · Your line · 11… exf3');
  await paired.getByRole('button', { name: 'Previous move', exact: true }).click();
  await expect(reply).toBeVisible();
  await showTab(paired, 'Moves');
  await expect(paired.locator('.moves .variation')).toContainText('axb4');
  await paired.getByRole('button', { name: 'Back to the game' }).click();
  await expect(board).toHaveAttribute('data-fen', fen!);
  await expect(best).toBeInViewport({ ratio: 1 });
  await paired.getByRole('button', { name: 'Next move', exact: true }).click();
  await expect(caption).toContainText('After 11. Bxf7+');
  await expect(best).toHaveCount(0);
  await paired.setViewportSize({ width: 1024, height: 768 });
  await expect(lines).toHaveCount(0);
  await expect(paired.getByRole('tab', { name: 'Moves' })).toHaveAttribute('aria-selected', 'true');
});

test('on a phone, scrolling a moment and asking the Coach leave the board playable', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const board = paired.getByRole('group', { name: 'Review board' });
  const panel = paired.locator('.panel-body');
  const moment = paired.getByRole('button', { name: /^Show moment/ }).first();
  await expect(moment).toBeVisible({ timeout: 90_000 });
  if ((await moment.getAttribute('aria-expanded')) !== 'true') await moment.click();

  // Browser bars changing height must leave the move and grade clear of the sticky tabs.
  for (const height of [812, 635]) {
    await paired.setViewportSize({ width: 375, height });
    await expect(moment).toBeInViewport({ ratio: 1 });
    const tabs = (await panel.getByRole('tablist').boundingBox())!;
    expect((await moment.boundingBox())!.y).toBeGreaterThanOrEqual(tabs.y + tabs.height - 1);
  }

  const pager = paired.getByRole('group', { name: 'Key moment navigation' });
  await expect(pager).toContainText('1 / 4');
  await pager.getByRole('button', { name: 'Next key moment' }).click();
  await expect(pager).toContainText('2 / 4');
  await expect(paired.getByRole('button', { name: /^Show moment: move 12/ })).toHaveAttribute('aria-expanded', 'true');
  await pager.getByRole('button', { name: 'Previous key moment' }).click();
  await expect(moment).toHaveAttribute('aria-expanded', 'true');
  await expect(paired.getByRole('button', { name: 'Try axb4 48%' })).toBeInViewport({ ratio: 1 });

  const info = paired.getByRole('button', { name: /Game details/ });
  await info.click();
  const details = paired.locator('#game-details');
  await expect(details).toContainText('Italian Game');
  await expect(details).toBeInViewport({ ratio: 1 });
  await paired.keyboard.press('Escape');
  await expect(details).toBeHidden();

  for (const [width, height] of [[320, 568], [375, 635], [375, 812], [390, 844], [402, 714], [430, 760], [440, 790]] as const) {
    await paired.setViewportSize({ width, height });
    const position = await board.boundingBox();
    expect(position!.width).toBeGreaterThanOrEqual(Math.min(width - 12, 352));
    await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    expect(await panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
    await expect(paired.getByLabel('Coach conversation')).toContainText('Bxf7+ is graded');
    await expect(board).toBeInViewport({ ratio: 1 });
    expect(await board.boundingBox()).toEqual(position);
    await expect(paired.getByLabel('Your Why Question')).toBeInViewport({ ratio: 1 });
    for (const name of ['Previous move', 'Next move', 'Done']) {
      await expect(paired.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    expect(await paired.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
    await paired.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((el) => el.clientHeight)).toBeGreaterThanOrEqual(88);
    // A folded conversation must still leave a full target clear of the tabs.
    await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const available = await panel.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const tabs = el.querySelector('[role="tablist"]')!.getBoundingClientRect();
      return box.bottom - Math.max(box.top, tabs.bottom);
    });
    expect(available).toBeGreaterThanOrEqual(44);
    await expect(paired.getByRole('button', { name: 'Back to Review' })).toBeInViewport({ ratio: 1 });
  }

  const wide = (await board.boundingBox())!.width;
  const first = paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem').first();
  const show = first.getByRole('button', { name: /^Show moment/ });
  if ((await show.getAttribute('aria-expanded')) !== 'true') await show.click();
  await expect(show).toHaveAttribute('aria-expanded', 'true');
  await first.getByRole('button', { name: 'Try axb4 48%' }).click();
  await expect(paired.getByRole('button', { name: 'Back to the game' })).toBeVisible();
  await expect.poll(async () => (await board.boundingBox())!.width).toBe(wide);
  // The moment stays open on its tab and says what the board shows; the way back sits on the header line's row.
  await expect(paired.getByRole('tab', { name: 'Moments' })).toHaveAttribute('aria-selected', 'true');
  await expect(first.getByRole('status')).toContainText(/^Trying 11\. axb4.*instead of Bxf7\+ · 48%/);
  await expect(first.getByRole('status')).toBeInViewport();
  const back = (await paired.getByRole('button', { name: 'Back to the game' }).boundingBox())!;
  const heading = (await paired.getByRole('heading', { name: 'Review', level: 1 }).boundingBox())!;
  expect(Math.abs(back.y + back.height / 2 - (heading.y + heading.height / 2))).toBeLessThan(8);

  // The answer replaces the moment, not the board or the way back.
  await paired.getByRole('button', { name: 'Ask the Coach why' }).click();
  const conversation = paired.getByLabel('Coach conversation');
  await expect(conversation).not.toBeEmpty();
  await expect(paired.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
  await expectVariationFits(paired, 440);
  // Back to the game: the moment is back, and the answer about the variation is put away.
  await paired.getByRole('button', { name: 'Back to the game' }).click();
  await expect(paired.getByRole('tab', { name: 'Moments' })).toHaveAttribute('aria-selected', 'true');
  await expect(first.getByRole('status')).toHaveCount(0);
  await expect(conversation.locator(':scope > .entry')).toHaveCount(0);
  await expect(conversation.getByText(/^Earlier \(\d+\)$/)).toBeVisible();
  await expect(show).toBeInViewport();
});

test('on a phone, an opened key moment and the current move show clear of the tabs', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  const moments = paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem');
  await expect(moments.first()).toBeVisible({ timeout: 90_000 });
  /** The element's top edge and its middle are on top where they are drawn: nothing, such as the sticky tabs, covers them. */
  const uncovered = (el: Locator) =>
    el.evaluate((node) => {
      const r = node.getBoundingClientRect();
      const x = r.left + r.width / 2;
      return [r.top + 2, r.top + r.height / 2].every((y) => {
        const hit = document.elementFromPoint(x, y);
        return Boolean(hit && (node === hit || node.contains(hit)));
      });
    });

  // The first moment opens by itself; each next one opens with the one above it closing.
  for (const i of [1, 2, 3]) {
    const show = moments.nth(i).getByRole('button', { name: /^Show moment/ });
    await show.click();
    await expect(show).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => uncovered(show)).toBe(true);
  }

  // Stepping back through the moves, the current one stays in sight, under the tabs as well.
  await pickMove(paired, 'Move 24. Bxc5, Inaccuracy');
  const current = paired.getByRole('list', { name: 'Moves' }).locator('li.current');
  for (let step = 0; step < 24; step++) {
    await paired.getByRole('button', { name: 'Previous move' }).click();
    await expect.poll(() => uncovered(current), { message: `after ${step + 1} steps back` }).toBe(true);
  }
});

test('a game set up from a position numbers its moves from that position', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/games`);
  await paired
    .getByLabel('PGN', { exact: true })
    .fill('[White "Alex"]\n[Black "Endgame"]\n[Date "2020.01.01"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/4k3/8/R3K3 b - - 0 40"]\n\n40... Kd3 41. Ra3+ Kc4 42. Kd2 1/2-1/2');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported: Alex vs Endgame' })).toBeVisible();
  await paired.getByRole('link', { name: 'Review: Endgame, 2020-01-01' }).click();

  const moves = paired.getByRole('list', { name: 'Moves' }).getByRole('button');
  await expect(moves).toHaveCount(4);
  expect(await moves.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual([
    'Move 40… Kd3',
    'Move 41. Ra3+',
    'Move 41… Kc4',
    'Move 42. Kd2',
  ]);
});

test('a Review with no key moments says so in a way that fits how the game ended', async ({ paired, app }) => {
  // The Player was White, played the Engine's moves and resigned early: no Inaccuracy or worse.
  await paired.goto(`${app.url}/#/games`);
  await paired.getByLabel('PGN', { exact: true }).fill('[White "Alex"]\n[Black "Sam"]\n[Date "2021.02.03"]\n\n1. e4 e5 2. Nf3 Nc6 0-1');
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await paired.getByRole('radio', { name: 'White' }).check();
  await paired.getByRole('button', { name: 'Import PGN' }).click();
  await expect(paired.getByRole('status').filter({ hasText: 'Imported: Alex vs Sam' })).toBeVisible();
  await paired.getByRole('link', { name: 'Review: Sam, 2021-02-03' }).click();
  await paired.getByLabel(/Switch sides first/).check();
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await openReviewNotes(paired);
  const region = paired.getByRole('region', { name: 'Key moments' });
  await expect(region).toBeVisible({ timeout: 90_000 });
  await expect(region).toContainText('No key moment has two replies to compare.');
  await expect(region.getByRole('button', { name: 'Switch sides' })).toHaveCount(0);
  await expect(region.getByRole('listitem')).toHaveCount(0);
  // Resigned at move 2, in an equal position: a short game, never "decided".
  await expect(region).toContainText(
    'A short game, with no key moment to walk through: step through the moves and ask the Coach why about any of them.',
  );
  await expect(region).not.toContainText('decided');
});

test.describe('a Review being made', () => {
  // The fake Coach writes slowly, so the Review is still being made when the Player comes back.
  test.use({ appOptions: { chunkDelayMs: 150 } });

  test('keeps going while the Player looks elsewhere, and shows its progress when they come back', async ({ page: paired, app }) => {
    const starts: string[] = [];
    paired.on('websocket', (ws) =>
      ws.on('framesent', (f) => {
        if (typeof f.payload === 'string' && f.payload.includes('"review.start"')) starts.push(f.payload);
      }),
    );
    await paired.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(paired)).toHaveText(/Desktop connected/);
    await paired.goto(`${app.url}/#/review/1`);
    await paired.getByRole('button', { name: 'Start the Review' }).click();
    await expect(paired.getByRole('status').filter({ hasText: /Grading move|explaining the key moments/ })).toBeVisible();

    // Away to the game list and back, inside the app: the page is not reloaded.
    await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
    await expect(paired.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    await paired.goBack();
    await expect(paired.getByRole('heading', { name: 'Review', exact: true })).toBeVisible();
    await expect(paired.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);
    await expect(paired.getByRole('status').filter({ hasText: /Grading move|explaining the key moments/ })).toBeVisible();

    // It finishes on this screen with no reload and no second request, and opens its first key
    // moment as a Review finished on the spot does.
    const first = paired.getByRole('region', { name: 'Key moments' }).getByRole('listitem').first();
    await expect(first).toBeVisible({ timeout: 90_000 });
    await expect(first.getByRole('button', { name: /^Show moment/ })).toHaveAttribute('aria-pressed', 'true');
    expect(starts).toHaveLength(1);
    expect(await app.rows('reviews')).toHaveLength(1);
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
    await page.goto(`${app.url}/#/review/1`);
    await page.getByRole('button', { name: 'Start the Review' }).click();
    const grading = page.getByRole('status').filter({ hasText: /Grading move [1-9]\d* of 48…/ });
    await expect(grading).toBeVisible();

    // The Engine waits while the page reloads, so the Review is still being graded when it reopens.
    engine.hold();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Review', exact: true })).toBeVisible();
    await expect(grading).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);
    engine.release();

    // The same Review finishes on the reopened screen: the desktop made one, and the screen's one
    // request joined it.
    const first = page.getByRole('region', { name: 'Key moments' }).getByRole('listitem').first();
    await expect(first).toBeVisible({ timeout: 90_000 });
    await expect(first.getByRole('button', { name: /^Show moment/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(starts).toHaveLength(2);
    expect(await app.rows('reviews')).toHaveLength(1);
    expect(await app.rows<{ job: string }>('coach_calls').then((r) => r.filter((c) => c.job === 'review-moment'))).toHaveLength(4);
    // The overview was written once too, by the Review the reload joined.
    expect(await app.rows<{ job: string }>('coach_calls').then((r) => r.filter((c) => c.job === 'review-overview'))).toHaveLength(1);
  });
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
  await openReviewNotes(page);
  const moments = page.getByRole('region', { name: 'Key moments' }).getByRole('listitem');
  await expect(moments.first()).toBeVisible({ timeout: 90_000 });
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
    await expect(table.getByRole('row').nth(1).getByRole('cell').first()).toHaveText('2014-03-01');
    await expect(table.getByRole('link', { name: /^Review: ikatsca/ })).toHaveCount(0);
    // This device keeps only the games the Player has been shown.
    await expect.poll(keptOnDevice).toBe(50);

    await paired.getByRole('button', { name: 'Show more' }).click();
    await expect(table.getByRole('row')).toHaveCount(62);
    await expect(paired.getByText('Showing all 61 games.')).toBeVisible();
    // The seed's Italian Game of 2013 is the oldest, so it comes last.
    await expect(table.getByRole('row').last().getByRole('link', { name: 'Review: ikatsca, 2013-01-05' })).toBeVisible();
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
    const last = table.getByRole('link', { name: 'Review: ikatsca, 2013-01-05' });
    await last.scrollIntoViewIfNeeded();
    const scrolled = await paired.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(0);
    await last.click();
    await expect(paired.getByRole('heading', { name: 'Review' })).toBeVisible();
    await paired.goBack();
    await expect(table.getByRole('row')).toHaveCount(62);
    await expect.poll(() => paired.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('left another way than Back, a Review doesn’t take Import more to the old place in the list', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/games`);
    const table = paired.getByRole('table', { name: 'Game list' });
    await paired.getByRole('button', { name: 'Show more' }).click();
    const last = table.getByRole('link', { name: 'Review: ikatsca, 2013-01-05' });
    await last.scrollIntoViewIfNeeded();
    await last.click();
    await expect(paired.getByRole('heading', { name: 'Review' })).toBeVisible();
    await paired.getByRole('link', { name: 'OpenChessCoach' }).click();
    await paired.getByRole('link', { name: 'Import more' }).click();
    await expect(table.getByRole('row')).toHaveCount(62);
    const username = paired.getByRole('textbox', { name: 'Username' });
    await expect(username).toBeFocused();
    await expect(username).toBeInViewport();
  });
});

test('the thumb bar: the board edge to edge on a phone, its tools in the header line, and the step buttons either side of the Ask box', async ({ paired, app }) => {
  const board = paired.getByRole('group', { name: 'Review board' });
  const box = async (name: string) => (await paired.getByRole('button', { name, exact: true }).boundingBox())!;
  /** The step buttons sit left and right of the Ask box, on its row, under the board. */
  const stepsBesideAsk = async () => {
    const ask = (await paired.getByRole('textbox', { name: 'Your Why Question' }).boundingBox())!;
    const [previous, next, under] = [await box('Previous move'), await box('Next move'), (await board.boundingBox())!];
    expect(previous.x + previous.width).toBeLessThanOrEqual(ask.x);
    expect(next.x).toBeGreaterThanOrEqual(ask.x + ask.width);
    for (const b of [previous, next]) {
      expect(Math.abs(b.y + b.height / 2 - (ask.y + ask.height / 2))).toBeLessThan(6);
      expect(b.y).toBeGreaterThan(under.y + under.height);
    }
    return previous;
  };
  // Safari's page on an iPhone 15 or 16, and on a Pro Max.
  for (const [width, height] of [[393, 659], [430, 739]] as const) {
    await paired.setViewportSize({ width, height });
    await paired.goto(`${app.url}/#/review/1`);
    await expect(board).toBeVisible();
    // As wide as the screen; a short screen takes a little off so the panel keeps its first row.
    await expect.poll(async () => (await board.boundingBox())!.width).toBeGreaterThanOrEqual(width === 393 ? 360 : width - 1);
    expect(await paired.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
    // Show threat and Flip board on the header line's row, beside the screen's name.
    const heading = (await paired.getByRole('heading', { name: 'Review', level: 1 }).boundingBox())!;
    for (const name of ['Show threat', 'Flip board']) {
      const b = await box(name);
      expect(Math.abs(b.y + b.height / 2 - (heading.y + heading.height / 2))).toBeLessThan(8);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    expect((await stepsBesideAsk()).height).toBeGreaterThanOrEqual(44);
    // ⏮ and ⏭ step aside on a phone; Home and End still jump.
    await expect(paired.getByRole('button', { name: 'First position' })).toBeHidden();
  }
  // A desktop keeps them all, at the foot of the panel beside the board.
  await paired.setViewportSize({ width: 1280, height: 800 });
  await expect(paired.getByRole('button', { name: 'First position' })).toBeVisible();
  const previous = await stepsBesideAsk();
  expect((await box('First position')).x + (await box('First position')).width).toBeLessThanOrEqual(previous.x);
});
