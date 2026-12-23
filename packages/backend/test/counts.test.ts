import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Side } from '@chess-coach/shared/chess';
import { MAX_LOGGED_CALLS } from '../src/coach/service.ts';
import { countsReport, countsText, weekCounts } from '../src/counts.ts';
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
  const [title, ...lines] = countsText(db, app.clock).trimEnd().split('\n');
  expect(title).toMatch(/^OpenChessCoach [\w.-]+: the last 7 days on this desktop, and the 3 weeks before, newest first$/);
  for (const line of lines) expect(line).toMatch(/^ *[A-Z a-z]+: \d+ {2}\(before: \d+, \d+, \d+\)$/);
});

it('says so when the oldest questions are gone', async () => {
  const { app, db } = await used();
  expect(countsText(db, app.clock)).not.toContain('missing');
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
