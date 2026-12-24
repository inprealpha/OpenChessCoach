import type { LessonProgress } from '@chess-coach/shared/protocol';
import { iso, madeAt } from '../clock.ts';
import { all, one } from '../db.ts';
import { AppError } from '../errors.ts';
import { getPuzzleStats } from '../profile.ts';
import type { HandlerMap } from './index.ts';

export const lessonHandlers: HandlerMap<'lessons.progress' | 'lessons.update' | 'puzzles.record' | 'puzzles.progress'> = {
  'lessons.progress': async (_req, { app }) => ({
    lessons: all<{ lesson_id: string; step: number; completed: number; updated_at: string }>(
      app.db,
      'SELECT * FROM lesson_progress ORDER BY lesson_id',
    ).map(toProgress),
  }),

  'lessons.update': async (req, { app }) => {
    if (!/^[a-z0-9-]{2,64}$/.test(String(req.lessonId))) throw new AppError('bad-request', 'Unknown Lesson.');
    const step = Math.max(0, Math.floor(Number(req.step) || 0));
    // A delayed sync or a replay on another device must not move the Player back.
    // Merge step and completion in the same statement, even across connections.
    app.db
      .prepare(
        `INSERT INTO lesson_progress (lesson_id, step, completed, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(lesson_id) DO UPDATE SET
           step = MAX(lesson_progress.step, excluded.step),
           completed = MAX(lesson_progress.completed, excluded.completed),
           updated_at = excluded.updated_at
         WHERE excluded.step > lesson_progress.step OR excluded.completed > lesson_progress.completed`,
      )
      .run(req.lessonId, step, req.completed ? 1 : 0, iso(app.clock));
    return toProgress(
      one<{ lesson_id: string; step: number; completed: number; updated_at: string }>(
        app.db,
        'SELECT * FROM lesson_progress WHERE lesson_id = ?',
        req.lessonId,
      ) as { lesson_id: string; step: number; completed: number; updated_at: string },
    );
  },

  'puzzles.record': async (req, { app }) => {
    if (!/^[A-Za-z0-9]{3,12}$/.test(String(req.puzzleId))) throw new AppError('bad-request', 'Unknown Puzzle.');
    // Only a Puzzle's first attempt counts; of one tried again, how it went is all that is stored. The
    // first made is the first, though one made away from the desktop can arrive after a later one.
    const at = Number.isFinite(req.at) && Number.isFinite(req.now) ? madeAt(app.clock, req.at!, req.now!).toISOString() : iso(app.clock);
    const attempt = [String(req.opening).slice(0, 64), req.solved ? 1 : 0, Math.max(0, Number(req.mistakes) || 0), at] as const;
    const first = one<{ id: number; solved: number; attempted_at: string }>(app.db, 'SELECT id, solved, attempted_at FROM puzzle_attempts WHERE puzzle_id = ? ORDER BY id', req.puzzleId);
    if (!first) app.db.prepare('INSERT INTO puzzle_attempts (opening, solved, mistakes, attempted_at, puzzle_id) VALUES (?, ?, ?, ?, ?)').run(...attempt, req.puzzleId);
    else {
      const earlier = at < first.attempted_at;
      if (earlier) app.db.prepare('UPDATE puzzle_attempts SET opening = ?, solved = ?, mistakes = ?, attempted_at = ? WHERE id = ?').run(...attempt, first.id);
      const retry = app.db.prepare(`INSERT INTO puzzle_retries (puzzle_id, solved) VALUES (?, ?) ON CONFLICT (puzzle_id) DO ${earlier ? 'NOTHING' : 'UPDATE SET solved = excluded.solved'}`);
      if (at !== first.attempted_at) retry.run(req.puzzleId, (earlier ? first.solved : req.solved) ? 1 : 0);
    }
    return getPuzzleStats(app.db);
  },

  'puzzles.progress': async (_req, { app }) => {
    const rows = all<{ puzzle_id: string; missed: number }>(app.db, `
      SELECT puzzle_id, NOT COALESCE(r.solved, a.solved) AS missed FROM puzzle_attempts a LEFT JOIN puzzle_retries r USING (puzzle_id)
      WHERE a.id IN (SELECT MIN(id) FROM puzzle_attempts GROUP BY puzzle_id)`);
    return { done: rows.map((r) => r.puzzle_id), missed: rows.flatMap((r) => (r.missed ? [r.puzzle_id] : [])) };
  },
};

function toProgress(r: { lesson_id: string; step: number; completed: number; updated_at: string }): LessonProgress {
  return { lessonId: r.lesson_id, step: r.step, completed: r.completed === 1, updatedAt: r.updated_at };
}
