// Concept knowledge persistence and aggregation on the desktop.
// Lazily indexes counted Reviews into `game_concept_observations` and combines them with
// first-attempt Puzzles and Lesson progress into `ConceptKnowledge` at no Coach cost.
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Side } from '@chess-coach/shared/chess';
import {
  buildConceptKnowledge,
  extractGameConceptObservations,
  type ConceptKnowledge,
  type ConceptObservationOutcome,
  type GameConceptObservation,
  type PuzzleObservation,
} from '@chess-coach/shared/concepts';
import type { CatalogueItem } from '@chess-coach/shared/content/course';
import type { LessonProgress } from '@chess-coach/shared/protocol';
import catalogueJson from '../../../data/lessons/index.json' with { type: 'json' };
import { type Clock, iso } from './clock.ts';
import { all, one, transaction, type Db } from './db.ts';

const CATALOGUE = catalogueJson as readonly CatalogueItem[];

interface UnindexedReviewRow {
  game_id: number;
  player_side: Side;
  opening: string;
  played_at: string;
}

/**
 * Extracts and stores concept observations for any counted Review that hasn't been indexed yet.
 * Dropped Reviews and deleted games clean themselves up via `ON DELETE CASCADE`.
 */
export function syncConceptObservations(db: Db, clock: Clock, catalogue: readonly CatalogueItem[] = CATALOGUE): number {
  const unindexed = all<UnindexedReviewRow>(
    db,
    `SELECT r.game_id, g.player_side, g.opening, g.played_at
       FROM reviews r
       JOIN games g ON g.id = r.game_id
      WHERE r.counted = 1
        AND NOT EXISTS (SELECT 1 FROM concept_indexed_reviews c WHERE c.game_id = r.game_id)
      ORDER BY r.game_id`,
  );
  if (unindexed.length === 0) return 0;

  const loadMoves = db.prepare('SELECT data FROM graded_moves WHERE game_id = ? ORDER BY ply');
  const insertObs = db.prepare(
    `INSERT INTO game_concept_observations (game_id, ply, concept_id, outcome, summary, observed_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const markIndexed = db.prepare('INSERT OR REPLACE INTO concept_indexed_reviews (game_id, indexed_at) VALUES (?, ?)');
  const now = iso(clock);

  transaction(db, () => {
    for (const row of unindexed) {
      const moves = (loadMoves.all(row.game_id) as { data: string }[]).map((m) => JSON.parse(m.data) as GradedMove);
      const observations = extractGameConceptObservations({
        gameId: row.game_id,
        playerSide: row.player_side,
        opening: row.opening,
        playedAt: row.played_at,
        moves,
        catalogue,
      });
      for (const obs of observations) {
        insertObs.run(obs.gameId, obs.ply, obs.conceptId, obs.outcome, obs.summary, obs.at);
      }
      markIndexed.run(row.game_id, now);
    }
  });

  return unindexed.length;
}

/** Returns the Player's ConceptKnowledge across all Course concepts. */
export function getConceptKnowledge(db: Db, clock: Clock, catalogue: readonly CatalogueItem[] = CATALOGUE): ConceptKnowledge {
  syncConceptObservations(db, clock, catalogue);

  const lessons: LessonProgress[] = all<{ lesson_id: string; step: number; completed: number; updated_at: string }>(
    db,
    'SELECT lesson_id, step, completed, updated_at FROM lesson_progress ORDER BY updated_at',
  ).map((r) => ({ lessonId: r.lesson_id, step: r.step, completed: r.completed === 1, updatedAt: r.updated_at }));

  // Match `getPuzzleStats`: each Puzzle counted once by its first attempt.
  const puzzles: PuzzleObservation[] = all<{ puzzle_id: string; opening: string; solved: number; mistakes: number; attempted_at: string }>(
    db,
    `SELECT puzzle_id, opening, solved, mistakes, attempted_at
       FROM puzzle_attempts
      WHERE id IN (SELECT MIN(id) FROM puzzle_attempts GROUP BY puzzle_id)
      ORDER BY id`,
  ).map((r) => ({
    puzzleId: r.puzzle_id,
    lessonId: r.opening,
    solved: r.solved === 1,
    mistakes: r.mistakes,
    attemptedAt: r.attempted_at,
  }));

  const gameObservations: GameConceptObservation[] = all<{
    game_id: number;
    ply: number;
    concept_id: string;
    outcome: ConceptObservationOutcome;
    summary: string;
    observed_at: string;
  }>(
    db,
    `SELECT o.game_id, o.ply, o.concept_id, o.outcome, o.summary, o.observed_at
       FROM game_concept_observations o
       JOIN reviews r ON r.game_id = o.game_id
      WHERE r.counted = 1
      ORDER BY o.observed_at DESC, o.id DESC`,
  ).map((r) => ({
    gameId: r.game_id,
    ply: r.ply,
    conceptId: r.concept_id,
    outcome: r.outcome,
    summary: r.summary,
    at: r.observed_at,
  }));

  const reviewedGames = Number(one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM reviews WHERE counted = 1')?.n ?? 0);

  return buildConceptKnowledge({
    catalogue,
    lessons,
    puzzles,
    gameObservations,
    reviewedGames,
  });
}
