import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Side } from '@chess-coach/shared/chess';
import { MAX_LOGGED_CALLS } from '../src/coach/service.ts';
import { afterLosses, countsReport, countsText, weekCounts } from '../src/counts.ts';
import { scanIdle } from '../src/second-chances.ts';
import { client, instance, rows } from './helpers.ts';

const DAY = 86_400_000;

/** A Player with the seeded game as their own, looked through, and a week of use behind them. */
async function used() {
  const app = await instance();
  const c = await client(app);
  const { db } = app.app;
  db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  return { app, c, db };
}

it('counts a second chance as opened when it is on the board, once a day, and as left when no move came', async () => {
  const { app, c, db } = await used();
  // The menu and Learn ask for the next one too: that isn't opening it.
  const first = (await c.request('chances.next', {})).chance!.position;
  expect(rows(app, 'SELECT * FROM chance_opens')).toEqual([]);
  await c.request('chances.opened', { position: first });
  await c.request('chances.opened', { position: first });
  await c.request('chances.opened', { position: 'not one of theirs' });
  expect(rows(app, 'SELECT position FROM chance_opens')).toEqual([{ position: first }]);
  expect(weekCounts(db, app.clock)[0]).toMatchObject({ days: 1, chances: 1, left: 1, firstTries: 0 });
  // Asked for the answer: still no move of theirs.
  await c.request('chances.answer', { position: first, uci: null });
  expect(weekCounts(db, app.clock)[0]).toMatchObject({ chances: 1, left: 1, firstTries: 0 });

  // Another one, tried away from the desktop, comes without its opening.
  const second = rows<{ position: string; data: string }>(app, 'SELECT position, data FROM second_chances WHERE position <> ?', first)[0]!;
  await c.request('chances.answer', { position: second.position, uci: JSON.parse(second.data).candidates[0].uci, at: app.clock.now().getTime() });
  expect(weekCounts(db, app.clock)[0]).toMatchObject({ days: 1, chances: 2, left: 1, firstTries: 1, found: 1 });

  // The next day counts again, and a week later all of it is in the week before.
  app.clock.advance(DAY);
  await c.request('chances.opened', { position: first });
  expect(weekCounts(db, app.clock)[0]).toMatchObject({ days: 2, chances: 3, left: 2 });
  app.clock.advance(7 * DAY);
  expect(weekCounts(db, app.clock)).toMatchObject([{ days: 0, chances: 0 }, { days: 2, chances: 3, left: 2, found: 1 }, { days: 0 }, { days: 0 }]);
});

it('counts Reviews, Lessons, Puzzles and questions, and tells those about the Player’s own mistakes apart', async () => {
  const { app, c, db } = await used();
  const { moves } = await c.request('review.start', { gameId: 1 });
  await c.request('lessons.update', { lessonId: 'fork', step: 2, completed: false });
  await c.request('lessons.update', { lessonId: 'pin', step: 5, completed: true });
  await c.request('puzzles.record', { puzzleId: 'abc12', opening: 'italian', solved: true, mistakes: 0 });
  const mistake = moves.find((m) => m.side === 'white' && (m.grade === 'Mistake' || m.grade === 'Blunder'))!;
  const why = ({ fenBefore: fen, uci: moveUci }: GradedMove, playerSide: Side) =>
    c.request('coach.ask', { job: 'why', threadId: 't', fen, moveUci, recentMoves: [], playerSide, question: 'I wanted the king' });
  await why(mistake, 'white');
  // The same move by the opponent, and a sound move.
  await why(mistake, 'black');
  await why(moves[0]!, 'white');
  expect(weekCounts(db, app.clock)[0]).toMatchObject({ days: 1, reviews: 1, lessonsFinished: 1, lessonsPartWay: 1, puzzles: 1, questions: 3, aboutMistakes: 1 });

  // Whatever is stored, what the Player reads and passes on is a list of numbers.
  const [title, ...lines] = countsText(db, app.clock).split('\n\n')[0]!.split('\n');
  expect(title).toMatch(/^OpenChessCoach [\w.-]+: the last 7 days on this desktop, and the 3 weeks before, newest first$/);
  for (const line of lines) expect(line).toMatch(/^ *[A-Z a-z]+: \d+ {2}\(before: \d+, \d+, \d+\)$/);
});

it('says so when the oldest questions are gone', async () => {
  const { app, db } = await used();
  expect(countsText(db, app.clock)).not.toContain('questions to the Coach may be missing');
  const add = db.prepare("INSERT INTO coach_calls (coach, job, model, brief, at) VALUES ('fake', 'why', 'fake', '{}', ?)");
  for (let i = 0; i < MAX_LOGGED_CALLS; i++) add.run(app.clock.now().toISOString());
  expect(countsText(db, app.clock)).toContain('Older questions to the Coach may be missing');
});

it('reads the data of a running desktop without changing it, and makes none where there is none', async () => {
  const { app, db } = await used();
  expect(countsReport(app.dataDir, app.clock)).toEqual({ text: countsText(db, app.clock) });
  const empty = mkdtempSync(join(tmpdir(), 'counts-'));
  expect(countsReport(empty)).toEqual({ problem: `There is nothing to count yet in ${empty}.` });
  expect(readdirSync(empty)).toEqual([]);
  db.exec('UPDATE schema_version SET version = version - 1');
  expect(countsReport(app.dataDir)).toEqual({ problem: 'Start the app once after an update, then ask for the counts again.' });
});

it('tells what followed each day with a loss, and going back to old positions apart from a Review and the Coach', async () => {
  const { app, c, db } = await used();
  const noon = app.clock.now().getTime();
  db.prepare('DELETE FROM games WHERE id <> 1').run();
  // The game with their positions is an old win; every loss is a copy of it on a later day.
  db.prepare("UPDATE games SET result = '1-0', player_side = 'white', played_at = ? WHERE id = 1").run(new Date(noon - 3 * DAY).toISOString());
  const columns = rows<{ name: string }>(app, "SELECT name FROM pragma_table_info('games')").map((r) => r.name).filter((n) => !['id', 'played_at', 'result', 'source_id', 'moves'].includes(n)).join(', ');
  const lose = (day: number, hours = 0) => Number(db.prepare(`INSERT INTO games (played_at, result, source_id, moves, ${columns}) SELECT ?, '0-1', ?, moves || ' ', ${columns} FROM games WHERE id = 1`)
    .run(new Date(noon + day * DAY + hours * 3_600_000).toISOString(), `loss ${day} ${hours}`).lastInsertRowid);
  const [a, b] = rows<{ position: string; data: string }>(app, 'SELECT position, data FROM second_chances');
  const attempt = (p: typeof a) => c.request('chances.answer', { position: p!.position, uci: JSON.parse(p!.data).candidates[0].uci });

  // The first day, with a loss: everything is new, so it isn't one of them.
  lose(0, -1);
  await c.request('usage.opened', { screen: 'menu' });
  await attempt(a);
  // Day 2: a loss and nothing after it, though the app was opened before it.
  app.clock.advance(2 * DAY);
  await c.request('usage.opened', { screen: 'menu' });
  lose(2, 1);
  // Day 4: a loss, then the Review and a position that came back.
  app.clock.advance(2 * DAY);
  lose(4, -1);
  await c.request('usage.opened', { screen: 'review' });
  await attempt(a);
  // Day 6: a loss with a position of its own, tried the next day.
  app.clock.advance(3 * DAY);
  db.prepare('UPDATE second_chances SET game_id = ? WHERE position = ?').run(lose(6), b!.position);
  await attempt(b);
  // Days 8 and 9: opened on the second only, which has a loss of its own.
  app.clock.advance(2 * DAY);
  lose(8);
  lose(9, -1);
  await c.request('usage.opened', { screen: 'menu' });

  const nothing = { opened: false, fromThese: 0, older: 0, cameBack: 0, review: false, questions: 0 };
  const until8 = [nothing, { ...nothing, opened: true, cameBack: 1, review: true }, { ...nothing, opened: true, fromThese: 1 }];
  // Not over yet: today's opening would count for yesterday.
  expect(afterLosses(db, app.clock)).toEqual({ days: until8, behind: false });
  app.clock.advance(2 * DAY);
  expect(afterLosses(db, app.clock)).toEqual({ days: [...until8, nothing, { ...nothing, opened: true }], behind: true });
  const text = countsText(db, app.clock);
  expect(text).toContain('Days with a lost game: 5. The app was opened after the loss or the next day: 3\n  1: not opened\n');
  expect(text).toContain('Newer losses may be missing');
});

it('compares two parts of the new Safe moves once both are done, by the first try at each', async () => {
  const { app, db } = await used();
  const start = app.clock.now().getTime();
  const add = (i: number, right: boolean, level: number | null = 1000) => db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated, level) VALUES (?, ?, ?, ?, 1, 0, ?)')
    .run(`p${i}`, new Date(start + i * 60_000).toISOString(), 'e2e4', right ? 'Good' : null, level);
  // All of the first eight are right and don't count; then 6 of 26, and 13 of 26.
  for (let i = 0; i < 59; i++) add(i, i < 14 || (i >= 34 && i < 47));
  // Back on another day, and one of the Player's own.
  db.exec("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, level) VALUES ('p20', '2099-01-01T00:00:00.000Z', 'e2e4', 'Good', 1, 0, 1000)");
  add(200, true, null);
  expect(countsText(db, app.clock)).toContain('New Safe moves tried since the start: 59\n');
  add(59, false);
  expect(countsText(db, app.clock)).toContain('New Safe moves tried since the start: 60. Right at the first try: 6 of 26 (9 to 34), then 13 of 26 (35 to 60)\n');
});
