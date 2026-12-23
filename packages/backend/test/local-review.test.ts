import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { playLine } from '@chess-coach/shared/chess';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { SAMPLE_GAME_PGN } from '@chess-coach/shared/sample-game';
import { sampleGrades } from '../src/sample-review.ts';
import { client, instance, rows } from './helpers.ts';
import sample from '../../../data/sample-review.json' with { type: 'json' };
import { getGame } from '../src/games.ts';
import { MIGRATIONS, openDb } from '../src/db.ts';

// The seed is the same game, imported as the Player's own. Reuse its real lines
// here to exercise recovery without running Stockfish again for every failure.
async function seededGame() {
  const app = await instance();
  const engine = app.app.context.desktopEngine;
  const game = getGame(app.app.db, 1);
  const grades = sampleGrades({ ...game, source: 'sample' }, sample)!;
  const grade = vi.spyOn(engine, 'gradeGame').mockResolvedValue(grades);
  vi.spyOn(engine, 'threat').mockResolvedValue(undefined);
  return { app, c: await client(app), grade, game };
}

describe('Engine results survive missing commentary', () => {
  it('resumes after a limit without regrading, replaying or double counting', async () => {
    const { app, c, grade } = await seededGame();
    app.coach.script({ kind: 'reply', reply: {} });
    app.coach.script({ kind: 'reply', reply: {} });
    app.coach.script({ kind: 'limit' });
    const partial = await c.request('review.start', { gameId: 1 });
    expect(partial.commentaryPending).toBe(true);
    expect(partial.moves).toHaveLength(48);
    expect(partial.moments.filter(m => m.explanation)).toHaveLength(1);
    expect(partial.overview).toBeTruthy();
    expect(rows(app, 'SELECT * FROM graded_moves')).toHaveLength(48);
    expect(rows(app, 'SELECT * FROM coach_notes')).toHaveLength(0);
    const saved = rows(app, 'SELECT * FROM grade_counts');
    const other = await client(app);
    expect(await other.request('review.get', { gameId: 1 })).toEqual({ review: partial, beingMade: false });
    expect(await other.request('review.start', { gameId: 1, retryCommentary: true })).toEqual(partial);
    app.clock.advance(16 * 60_000);
    expect(await c.request('review.start', { gameId: 1 })).toEqual(partial);
    expect(app.coach.briefs).toHaveLength(3);
    const retry = { gameId: 1, retryCommentary: true };
    const [a, b] = await Promise.all([c.request('review.start', retry), other.request('review.start', retry)]);
    expect(a).toEqual(b);
    expect(a.commentaryPending).toBeUndefined();
    expect(a.moves).toEqual(partial.moves);
    expect(a.moments.every(m => m.explanation)).toBe(true);
    expect(app.coach.briefs).toHaveLength(a.moments.length + 2);
    expect(grade).toHaveBeenCalledOnce();
    expect(rows(app, 'SELECT * FROM grade_counts')).toEqual(saved);
    expect(rows(app, 'SELECT * FROM review_pending')).toHaveLength(0);
  });

  it('commits a full Review and counts atomically, including a failed database write', async () => {
    const { app, c } = await seededGame();
    app.app.db.exec("CREATE TRIGGER interrupted BEFORE INSERT ON grade_counts BEGIN SELECT RAISE(ABORT, 'full'); END;");
    await expect(c.request('review.start', { gameId: 1 })).rejects.toThrow();
    for (const table of ['reviews', 'graded_moves', 'grade_counts', 'review_pending', 'coach_calls']) {
      expect(rows(app, 'SELECT * FROM ' + table)).toHaveLength(0);
    }
    expect(getGame(app.app.db, 1).moves).toHaveLength(48);
  });

  it('retires an old, truncated Review on upgrade, undoing only its counted grades', async () => {
    const { app, c, game } = await seededGame();
    const id = MIGRATIONS.findIndex(sql => sql.includes('TEMP TABLE incomplete_reviews'));
    const db = app.app.db;
    db.prepare('UPDATE schema_version SET version = ?').run(id);
    db.exec('ALTER TABLE game_scans DROP COLUMN held; ALTER TABLE chance_tries DROP COLUMN held; ALTER TABLE chance_tries DROP COLUMN rules;');
    for (const column of ['reply', 'reply_good', 'taken_back', 'move_ms', 'reply_ms']) db.exec(`ALTER TABLE chance_tries DROP COLUMN ${column}`);
    db.exec("INSERT INTO reviews (game_id, created_at, moments, counted) VALUES(1, '2025-01-01', '[]', 1)");
    db.exec("INSERT INTO graded_moves VALUES(1,1,'white','e2e4','e4','Best',0,'{}')");
    db.prepare("INSERT INTO grade_counts VALUES(?, 'Best', 3)").run(game.opening);
    const reopened = openDb(app.dataDir);
    reopened.close();
    expect(rows(app, 'SELECT count FROM grade_counts')).toEqual([{ count: 2 }]);
    expect(getGame(db, 1).hasReview).toBe(false);
    expect((await c.request('review.start', { gameId: 1 })).moves).toHaveLength(game.moves.length);
    expect(rows(app, 'SELECT sum(count) AS total FROM grade_counts')).toEqual([{ total: 26 }]);
  });
});

it('replays every line of the fixed sample at production depth and never uses it for other games', async () => {
  const app = await instance({seed: 'empty'});
  const c = await client(app);
  const { game } = await c.request('games.importSample', {});
  const detail = getGame(app.app.db, game.id);
  expect(sample.version).toBe(createRequire(import.meta.url)('stockfish/package.json').version);
  expect(detail.moves).toEqual(parseSinglePgn(SAMPLE_GAME_PGN).moves);
  const options = { depth: 14, multiPv: 5 };
  const grades = sampleGrades(detail, options)!;
  expect(grades).toHaveLength(48);
  expect(grades[20]?.san).toBe('Bxf7+');
  for (const position of sample.positions) {
    expect(position.depth).toBe(14);
    for (const line of position.lines) {
      expect(playLine(position.fen, line.pv)).toHaveLength(line.pv.length);
    }
  }
  expect(sampleGrades({ ...detail, source: 'pgn' }, options)).toBeUndefined();
  expect(sampleGrades({ ...detail, moves: detail.moves.slice(1) }, options)).toBeUndefined();
  expect(sampleGrades(detail, { ...options, depth: 10 })).toBeUndefined();
});
