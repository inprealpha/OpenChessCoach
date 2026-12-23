// The Player Profile: structured facts the app records itself at no Claude cost. Nothing the
// Coach concludes about the Player is kept (ADR 0004, ADR 0020).
import { PLAYER_LEVELS, type PlayerProfile, type PuzzleStats, type RatingSite } from '@chess-coach/shared/protocol';
import { all, one, type Db } from './db.ts';
import { AppError } from './errors.ts';

export const MAX_GOALS = 5;

interface ProfileRow {
  onboarded: number;
  level: string;
  level_from_games: number;
  rating: number | null;
  rating_site: string | null;
  rating_username: string | null;
  goals: string;
}

export function getProfile(db: Db): PlayerProfile {
  const row = one<ProfileRow>(db, 'SELECT * FROM profile WHERE id = 1') as ProfileRow;
  return {
    onboarded: row.onboarded === 1,
    level: (PLAYER_LEVELS as readonly string[]).includes(row.level) ? (row.level as PlayerProfile['level']) : 'beginner',
    levelFromGames: row.level_from_games === 1,
    rating: row.rating,
    ratingSource: row.rating_site && row.rating_username ? { site: row.rating_site as RatingSite, username: row.rating_username } : null,
    goals: JSON.parse(row.goals) as string[],
    lessons: all<{ lesson_id: string; step: number; completed: number; updated_at: string }>(
      db,
      'SELECT * FROM lesson_progress ORDER BY updated_at',
    ).map((r) => ({ lessonId: r.lesson_id, step: r.step, completed: r.completed === 1, updatedAt: r.updated_at })),
    puzzles: getPuzzleStats(db),
  };
}

/** Puzzles tried and solved first time, each Puzzle counted once by its first attempt. */
export function getPuzzleStats(db: Db): PuzzleStats {
  const stats = one<{ attempted: number; solved: number }>(
    db,
    `SELECT COUNT(*) AS attempted, COALESCE(SUM(solved), 0) AS solved FROM puzzle_attempts
     WHERE id IN (SELECT MIN(id) FROM puzzle_attempts GROUP BY puzzle_id)`,
  ) ?? { attempted: 0, solved: 0 };
  return { attempted: Number(stats.attempted), solved: Number(stats.solved) };
}

export interface ProfilePatch {
  level?: string;
  levelFromGames?: boolean;
  goals?: string[];
  onboarded?: boolean;
  /** `pool` and `blitz` are for Maia-3 (ADR 0011): the Player Profile shows only `rating`. */
  rating?: { site: RatingSite; username: string; rating: number | null; pool?: string; blitz?: number } | null;
}

export function updateProfile(db: Db, patch: ProfilePatch): PlayerProfile {
  if (patch.level !== undefined) {
    if (!(PLAYER_LEVELS as readonly string[]).includes(patch.level)) throw new AppError('bad-request', 'Pick Beginner, Casual or Club.');
    db.prepare('UPDATE profile SET level = ? WHERE id = 1').run(patch.level);
  }
  if (patch.levelFromGames !== undefined) db.prepare('UPDATE profile SET level_from_games = ? WHERE id = 1').run(patch.levelFromGames ? 1 : 0);
  if (patch.goals !== undefined) {
    const goals = patch.goals.map((g) => g.replace(/\s+/g, ' ').trim()).filter(Boolean).map((g) => g.slice(0, 100));
    if (goals.length > MAX_GOALS) throw new AppError('bad-request', `Keep it to ${MAX_GOALS} Goals or fewer.`);
    db.prepare('UPDATE profile SET goals = ? WHERE id = 1').run(JSON.stringify([...new Set(goals)]));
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
