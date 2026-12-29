// The Player Profile: structured facts the app records itself at no Claude cost. Nothing the
// Coach concludes about the Player is kept.
import { PLAYER_LEVELS, type PlayerProfile, type PuzzleStats, type RatingSite } from '@chess-coach/shared/protocol';
import { bandFor } from '@chess-coach/shared/content/lessons';
import { RATING_FOR_LEVEL } from '@chess-coach/shared/opponent';
import { all, one, setMeta, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { lichessRating } from './tempting-moves/rating.ts';

/** The meta key: the last game there was when the Player picked their level. They know better than the games before it. */
export const LEVEL_PICKED_AFTER = 'level_picked_after';

interface ProfileRow {
  onboarded: number;
  level: string;
  rating: number | null;
  rating_site: string | null;
  rating_username: string | null;
}

export function getProfile(db: Db): PlayerProfile {
  const row = one<ProfileRow>(db, 'SELECT * FROM profile WHERE id = 1') as ProfileRow;
  const chosen = (PLAYER_LEVELS as readonly string[]).includes(row.level) ? (row.level as PlayerProfile['level']) : 'beginner';
  const level = bandFor(chosen, row.rating);
  const pool = one<{ pool: string | null }>(db, 'SELECT pool FROM rating_pools WHERE id = 1')?.pool;
  const ratingSource = row.rating_site && row.rating_username ? { site: row.rating_site as RatingSite, username: row.rating_username, ...(pool ? { pool } : {}) } : null;
  return {
    onboarded: row.onboarded === 1,
    level,
    rating: row.rating,
    lichessRating: lichessRating(db, { level, rating: row.rating, ratingSource }) ?? row.rating ?? RATING_FOR_LEVEL[level],
    ratingSource,
    lessons: all<{ lesson_id: string; step: number; completed: number; updated_at: string }>(
      db,
      'SELECT * FROM lesson_progress ORDER BY updated_at',
    ).map((r) => ({ lessonId: r.lesson_id, step: r.step, completed: r.completed === 1, updatedAt: r.updated_at })),
    puzzles: getPuzzleStats(db),
  };
}

/** The first attempt made at each Puzzle, the one that counts. */
export const FIRST_ATTEMPTS = `puzzle_attempts a
  WHERE NOT EXISTS (SELECT 1 FROM puzzle_attempts b WHERE b.puzzle_id = a.puzzle_id AND (b.attempted_at, b.id) < (a.attempted_at, a.id))`;

/** Puzzles tried and solved first time, each Puzzle counted once by its first attempt. */
export function getPuzzleStats(db: Db): PuzzleStats {
  const stats = one<{ attempted: number; solved: number }>(
    db,
    `SELECT COUNT(*) AS attempted, COALESCE(SUM(solved), 0) AS solved FROM ${FIRST_ATTEMPTS}`,
  ) ?? { attempted: 0, solved: 0 };
  return { attempted: Number(stats.attempted), solved: Number(stats.solved) };
}

export interface ProfilePatch {
  level?: string;
  onboarded?: boolean;
  /** `blitz` is for Maia-3 only. */
  rating?: { site: RatingSite; username: string; rating: number | null; pool?: string; blitz?: number } | null;
}

export function updateProfile(db: Db, patch: ProfilePatch): PlayerProfile {
  if (patch.level !== undefined) {
    if (!(PLAYER_LEVELS as readonly string[]).includes(patch.level)) throw new AppError('bad-request', 'Pick Beginner, Casual or Club.');
    const changed = db.prepare('UPDATE profile SET level = ? WHERE id = 1 AND level <> ?').run(patch.level, patch.level).changes;
    if (changed) setMeta(db, LEVEL_PICKED_AFTER, String(one<{ id: number | null }>(db, 'SELECT MAX(id) AS id FROM games')?.id ?? 0));
  }
  if (patch.onboarded !== undefined) db.prepare('UPDATE profile SET onboarded = ? WHERE id = 1').run(patch.onboarded ? 1 : 0);
  if (patch.rating !== undefined) {
    const r = patch.rating;
    db.prepare('UPDATE profile SET rating = ?, rating_site = ?, rating_username = ? WHERE id = 1').run(
      r?.rating ?? null,
      r?.site ?? null,
      r?.username ?? null,
    );
    db.prepare('INSERT INTO rating_pools (id, pool, blitz) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET pool = excluded.pool, blitz = excluded.blitz').run(
      r?.pool ?? null,
      r?.blitz ?? null,
    );
  }
  return getProfile(db);
}
