import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { choosePractice, practiceEvidence, type Decision, type PracticePlan } from '@chess-coach/shared/practice';
import { all, type Db } from './db.ts';

/** Read through the Review's own inclusion decision. No derived state to invalidate on
 * deletion or side changes. Never load lines, PGNs or Coach notes into the planner. */
export function practicePlan(db: Db): PracticePlan | null {
  const rows = all<Omit<Decision, 'standardStart'> & { standardStart: number }>(db, `
    WITH recent AS (
      SELECT game_id, created_at FROM reviews WHERE counted = 1
      ORDER BY created_at DESC, game_id DESC LIMIT 8
    )
    SELECT m.game_id AS gameId, m.ply, m.san, m.grade, prev.san AS previous,
           g.start_fen = ? AS standardStart
    FROM recent r JOIN games g ON g.id = r.game_id
    JOIN graded_moves m ON m.game_id = g.id AND m.side = g.player_side
    LEFT JOIN graded_moves prev ON prev.game_id = g.id AND prev.ply = m.ply - 1
    WHERE json_type(m.data, '$.candidates[1]') IS NOT NULL
    ORDER BY r.created_at DESC, r.game_id DESC, m.ply
  `, INITIAL_FEN);
  return choosePractice(practiceEvidence(rows.map((r) => ({ ...r, standardStart: Boolean(r.standardStart) }))));
}
