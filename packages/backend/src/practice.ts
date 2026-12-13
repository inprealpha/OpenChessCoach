import { choosePractice, practiceEvidence, type Decision, type PracticePlan } from '@chess-coach/shared/practice';
import { all, type Db } from './db.ts';

/** Read through the Review's own inclusion decision. No derived state to invalidate on
 * deletion or side changes. Use the games list's order (import time if undated).
 * When reviewing an older game, do not use decisions from later games as prior evidence. */
export function practicePlan(db: Db, beforeGameId: number | null = null): PracticePlan | null {
  const rows = all<Decision>(db, `
    WITH recent AS (
      SELECT g.id AS game_id, g.played_at, g.start_fen, g.player_side
      FROM reviews r JOIN games g ON g.id = r.game_id
      WHERE r.counted = 1 AND (? IS NULL OR (g.played_at, g.id) <
        (SELECT played_at, id FROM games WHERE id = ?))
      ORDER BY g.played_at DESC, g.id DESC LIMIT 8
    )
    SELECT m.game_id AS gameId, m.ply, m.san, m.grade, prev.san AS previous,
           r.start_fen AS startFen
    FROM recent r
    JOIN graded_moves m ON m.game_id = r.game_id AND m.side = r.player_side
    LEFT JOIN graded_moves prev ON prev.game_id = r.game_id AND prev.ply = m.ply - 1
    WHERE json_type(m.data, '$.candidates[1]') IS NOT NULL
    ORDER BY r.played_at DESC, r.game_id DESC, m.ply
  `, beforeGameId, beforeGameId);
  return choosePractice(practiceEvidence(rows));
}
