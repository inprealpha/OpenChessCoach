// Feature map: Engine Game. An opponent that begins as somebody the Player knows does.
import { expect, play, square, storedOnDevice, test } from '../fixtures/app.ts';

const BOARD = 'Engine Game board';
/** Sam on chess.com, who answers 1. e4 with 1… h5: a move no Engine would pick. */
let month = '';
const games = Array.from({ length: 6 }, (_, i) => ({
  url: `https://www.chess.com/game/live/7000${i}`, uuid: `sam-${i}`, rules: 'chess', end_time: 0,
  pgn: `[White "x${i}"]\n[Black "Sam"]\n[Result "1-0"]\n\n1. e4 h5 2. d4 a5 1-0`,
}));
const site: typeof fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  // Somebody whose games take for ever.
  if (url.endsWith('/busy/stats')) return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error)));
  if (url.endsWith('/sam/stats')) return Response.json({ chess_rapid: { last: { rating: 815 } } });
  if (url.endsWith('/sam/games/archives')) return Response.json({ archives: [month] });
  if (url === month) return Response.json({ games });
  return Response.json({ message: 'not found' }, { status: 404 });
};
test.use({ appOptions: { fetch: site } });

test('the opponent opens as somebody the Player knows does, also after a reload', { tag: '@browsers' }, async ({ paired, app }) => {
  // Yesterday by the app's clock. chess.com files a game under the month it ended.
  const played = new Date(app.app.context.clock.now().getTime() - 86_400_000);
  for (const g of games) g.end_time = played.getTime() / 1000;
  month = `https://api.chess.com/pub/player/sam/games/${played.toISOString().slice(0, 7).replace('-', '/')}`;
  await paired.goto(`${app.url}/#/engine-game`);
  await paired.getByText('First moves like somebody you know').click();
  const name = paired.getByRole('textbox', { name: 'Their username' });
  await paired.getByRole('combobox', { name: 'Where they play' }).selectOption('chesscom');
  await name.fill('nobody');
  // Enter looks them up. It must not start a game without them.
  await name.press('Enter');
  await expect(paired.getByText(/nobody.*chess\.com|chess\.com.*nobody/)).toBeVisible();
  await expect(square(paired, 'e2', BOARD)).toHaveCount(0);

  // The wrong name doesn't hold up the right one, not even after leaving.
  await name.fill('busy');
  await name.press('Enter');
  await expect(paired.getByText('Reading their games…')).toBeVisible();
  await paired.goto(`${app.url}/#/`);
  await paired.goto(`${app.url}/#/engine-game?somebody=1`);
  await expect(name).toBeInViewport();
  await paired.getByRole('combobox', { name: 'Where they play' }).selectOption('chesscom');
  await name.fill('busy');
  await name.press('Enter');
  await expect(paired.getByText('Reading their games…')).toBeVisible();
  await name.fill('sam');
  await expect(paired.getByText('Reading their games…')).toHaveCount(0);
  await paired.getByRole('button', { name: 'Find', exact: true }).click();
  await expect(paired.getByText('Begins like Sam. With Black they answer 1. e4 with 1… h5 in 6 of 6 games.')).toBeVisible();
  // Rated 815 on chess.com is about 1090 on Lichess.
  await expect(paired.getByRole('radio', { name: 'About 1000' })).toBeChecked();
  await paired.getByRole('button', { name: 'Start the Engine Game' }).click();
  await expect(paired.getByText('Begins like Sam, about 1000')).toBeVisible();
  await play(paired, 'e2e4', BOARD);
  await expect(square(paired, 'h5', BOARD)).toHaveAccessibleName(/black pawn/);
  await paired.reload();
  await play(paired, 'd2d4', BOARD);
  await expect(square(paired, 'a5', BOARD)).toHaveAccessibleName(/black pawn/);
  expect(await storedOnDevice(paired, 'engineGame')).toMatchObject({ like: { name: 'Sam' } });
  // Their games are nobody's business in the Player's own list.
  expect(await app.rows('games')).toHaveLength(1);
});

test('whoever beat the Player lately is one press away, to play again', async ({ paired, app }) => {
  const played = new Date(app.app.context.clock.now().getTime() - 86_400_000);
  for (const g of games) g.end_time = played.getTime() / 1000;
  month = `https://api.chess.com/pub/player/sam/games/${played.toISOString().slice(0, 7).replace('-', '/')}`;
  // One lost to Sam, one won against Nora.
  const add = (id: number, white: string, black: string) => app.app.db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at, date_known)
    SELECT kind, 'chesscom', ?, pgn, start_fen, moves, ?, ?, ?, '1-0', opening, ?, imported_at, 1 FROM games WHERE id = 1`).run(`g${id}`, white, black, white === 'Me' ? 'white' : 'black', played.toISOString());
  add(2, 'Sam', 'Me');
  add(3, 'Me', 'Nora');
  await paired.goto(`${app.url}/#/engine-game`);
  const lately = paired.getByRole('group', { name: 'Or like the last to beat you:' });
  await expect(lately.getByRole('button')).toHaveText(['Sam']);
  await lately.getByRole('button', { name: 'Sam' }).click();
  await expect(paired.getByText('Begins like Sam.')).toBeVisible();
  // As strong as Sam, and with the pieces the Player had when they lost.
  await expect(paired.getByRole('radio', { name: 'Black' })).toBeChecked();
  await expect(paired.getByRole('radio', { name: 'About 1000' })).toBeChecked();
});
