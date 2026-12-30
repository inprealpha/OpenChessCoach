import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { playLine } from '@chess-coach/shared/chess';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { SAMPLE_GAME_PGN } from '@chess-coach/shared/sample-game';
import { DESKTOP_ENGINE } from '../src/engine/service.ts';
import { sampleGrades } from '../src/sample-review.ts';
import { client, DROPPED_TABLES, instance, reviewed, rows } from './helpers.ts';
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
  it('resumes after a limit without regrading or replaying', async () => {
    const { app, c, grade } = await seededGame();
    const graded = await c.request('review.start', { gameId: 1 });
    expect(graded.moves).toHaveLength(48);
    expect(rows(app, 'SELECT * FROM graded_moves')).toHaveLength(48);
    app.coach.script({ kind: 'reply', reply: {} });
    app.coach.script({ kind: 'reply', reply: {} });
    app.coach.script({ kind: 'limit' });
    await expect(reviewed(c, 1)).rejects.toMatchObject({ code: 'coach-limit' });
    const other = await client(app);
    const partial = (await other.request('review.get', { gameId: 1 })).review!;
    expect(partial.commentaryPending).toBe(true);
    expect(partial.moments.filter(m => m.explanation)).toHaveLength(1);
    expect(partial.overview).toBeTruthy();
    // While the limit lasts nothing more is asked, and the saved parts still open.
    const ply = partial.moments[1]!.ply;
    await expect(other.request('review.explain', { gameId: 1, ply })).rejects.toMatchObject({ code: 'coach-limit' });
    expect((await other.request('review.explain', { gameId: 1 })).overview).toEqual(partial.overview);
    expect(app.coach.briefs).toHaveLength(3);
    app.clock.advance(16 * 60_000);
    expect(await c.request('review.start', { gameId: 1 })).toEqual(partial);
    const [a, b] = await Promise.all([reviewed(c, 1), reviewed(other, 1)]);
    expect(a).toEqual(b);
    expect(a.commentaryPending).toBeUndefined();
    expect(a.moves).toEqual(graded.moves);
    expect(a.moments.every(m => m.explanation)).toBe(true);
    expect(app.coach.briefs).toHaveLength(a.moments.length + 2);
    expect(grade).toHaveBeenCalledOnce();
    expect(rows(app, 'SELECT * FROM review_pending')).toHaveLength(0);
  });

  it('leaves out words that call the wrong move best, and asks for them only once', async () => {
    const { app, c } = await seededGame();
    const review = await c.request('review.start', { gameId: 1 });
    const { ply } = review.moments[0]!;
    app.coach.script({ kind: 'reply', reply: { text: '**Best move:** Kh1.' } });
    await expect(c.request('review.explain', { gameId: 1, ply })).rejects.toMatchObject({ code: 'coach-error' });
    const after = (await c.request('review.get', { gameId: 1 })).review!;
    expect(after.moments[0]!.explanation).toBe('');
    expect(app.coach.briefs).toHaveLength(1);
  });

  it('commits a full Review at once or not at all, including a failed database write', async () => {
    const { app, c } = await seededGame();
    app.app.db.exec("CREATE TRIGGER interrupted BEFORE INSERT ON review_pending BEGIN SELECT RAISE(ABORT, 'full'); END;");
    await expect(c.request('review.start', { gameId: 1 })).rejects.toThrow();
    for (const table of ['reviews', 'graded_moves', 'review_pending', 'coach_calls']) {
      expect(rows(app, 'SELECT * FROM ' + table)).toHaveLength(0);
    }
    expect(getGame(app.app.db, 1).moves).toHaveLength(48);
  });

  it('retires an old, truncated Review on upgrade, and keeps nothing the Coach or the counts said about the Player', async () => {
    const { app, c, game } = await seededGame();
    const id = MIGRATIONS.findIndex(sql => sql.includes('TEMP TABLE incomplete_reviews'));
    const db = app.app.db;
    db.prepare('UPDATE schema_version SET version = ?').run(id);
    db.exec('ALTER TABLE game_scans DROP COLUMN held; ALTER TABLE chance_tries DROP COLUMN held; ALTER TABLE chance_tries DROP COLUMN rules; ALTER TABLE game_turns DROP COLUMN ideas; ALTER TABLE game_turns DROP COLUMN ended; ALTER TABLE game_turns DROP COLUMN hard_finds;');
    for (const column of ['reply', 'reply_good', 'taken_back', 'move_ms', 'reply_ms', 'level', 'left_taken']) db.exec(`ALTER TABLE chance_tries DROP COLUMN ${column}`);
    db.exec("INSERT INTO reviews (game_id, created_at, moments, counted) VALUES(1, '2025-01-01', '[]', 1)");
    db.exec("INSERT INTO graded_moves VALUES(1,1,'white','e2e4','e4','Best',0,'{}')");
    db.exec(DROPPED_TABLES);
    db.prepare("INSERT INTO grade_counts VALUES(?, 'Best', 3)").run(game.opening);
    db.exec("INSERT INTO coach_notes (text, created_at) VALUES ('Leaves pieces loose.', '2025-01-01')");
    const reopened = openDb(app.dataDir);
    reopened.close();
    expect(rows(app, "SELECT name FROM sqlite_master WHERE name IN ('grade_counts', 'coach_notes', 'review_notes')")).toEqual([]);
    expect(getGame(db, 1).hasReview).toBe(false);
    expect((await c.request('review.start', { gameId: 1 })).moves).toHaveLength(game.moves.length);
  });
});

it('replays every line of the fixed sample at production depth and never uses it for other games', async () => {
  const app = await instance({seed: 'empty'});
  const c = await client(app);
  const { game } = await c.request('games.importSample', {});
  const detail = getGame(app.app.db, game.id);
  expect(sample.version).toBe(createRequire(import.meta.url)('stockfish/package.json').version);
  expect(detail.moves).toEqual(parseSinglePgn(SAMPLE_GAME_PGN).moves);
  const options = DESKTOP_ENGINE;
  const grades = sampleGrades(detail, options)!;
  expect(grades).toHaveLength(48);
  expect(grades[20]?.san).toBe('Bxf7+');
  for (const position of sample.positions) {
    expect(position.depth).toBe(DESKTOP_ENGINE.depth);
    for (const line of position.lines) {
      expect(playLine(position.fen, line.pv)).toHaveLength(line.pv.length);
    }
  }
  expect(sampleGrades({ ...detail, source: 'pgn' }, options)).toBeUndefined();
  expect(sampleGrades({ ...detail, moves: detail.moves.slice(1) }, options)).toBeUndefined();
  expect(sampleGrades(detail, { ...options, depth: 10 })).toBeUndefined();
});
