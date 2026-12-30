import type { LessonProgress } from '@chess-coach/shared/protocol';
import { iso, madeAt } from '../clock.ts';
import { all, one } from '../db.ts';
import { AppError } from '../errors.ts';
import { matesToLearn } from '../mates-to-learn.ts';
import { playedOpenings } from '../played-openings.ts';
import { getPuzzleStats } from '../profile.ts';
import { playedInLesson } from '../second-chances.ts';
import type { HandlerMap } from './index.ts';

export const lessonHandlers: HandlerMap<'lessons.progress' | 'lessons.update' | 'lessons.played' | 'puzzles.record' | 'puzzles.progress'> = {
  'lessons.progress': async (_req, { app }) => ({
    ...playedOpenings(app.db),
    mates: matesToLearn(app.db),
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

  'lessons.played': async (req, { app, signal }) => {
    await playedInLesson(app, req, signal);
    return {};
  },

  'puzzles.record': async (req, { app }) => {
    if (!/^[A-Za-z0-9]{3,12}$/.test(String(req.puzzleId))) throw new AppError('bad-request', 'Unknown Puzzle.');
    // One made away from the desktop can arrive after a later one, so its own time is what is stored.
    const at = Number.isFinite(req.at) && Number.isFinite(req.now) ? madeAt(app.clock, req.at!, req.now!).toISOString() : iso(app.clock);
    app.db
      .prepare('INSERT INTO puzzle_attempts (puzzle_id, opening, solved, mistakes, attempted_at) VALUES (?, ?, ?, ?, ?)')
      .run(req.puzzleId, String(req.opening).slice(0, 64), req.solved ? 1 : 0, Math.max(0, Number(req.mistakes) || 0), at);
    return getPuzzleStats(app.db);
  },

  'puzzles.progress': async (_req, { app }) => {
    // The last attempt at each Puzzle is the one the Map keeps.
    const last = new Map(all<{ puzzle_id: string; solved: number }>(app.db, 'SELECT puzzle_id, solved FROM puzzle_attempts ORDER BY attempted_at, id').map((r) => [r.puzzle_id, r.solved]));
    return { done: [...last.keys()], missed: [...last.keys()].filter((id) => !last.get(id)) };
  },
};

function toProgress(r: { lesson_id: string; step: number; completed: number; updated_at: string }): LessonProgress {
  return { lessonId: r.lesson_id, step: r.step, completed: r.completed === 1, updatedAt: r.updated_at };
}
