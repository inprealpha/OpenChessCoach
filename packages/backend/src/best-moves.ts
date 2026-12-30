// The best moves the Player ever played: each clearly the best move there, and one that few players at their level find.
// The Engine says the first and Maia-3 the second, while the desktop is idle. No Coach call.
import { legalMoves, playLine } from '@chess-coach/shared/chess';
import { winningChances } from '@chess-coach/shared/grader';
import { one } from './db.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { guessAt } from './how-common.ts';
import { turnsOf, type HardFind } from './turns.ts';

/** Maia-3 expects the move of fewer than this share of players. In 900 real games, 38 of the 227 who reached such a position played it. */
const FEW = 0.22;
/** How far behind the next best move is: 15 points in 100. */
const CLEARLY = 0.3;
/** The moves before this one are known by heart. */
const FROM_PLY = 7;
/** With fewer legal moves than this there was little to find. */
const A_CHOICE = 6;

/** The newest of these games, already looked through, whose moves nobody has held against Maia-3; undefined without Maia-3. */
export function nextToRate({ db, temptingMoves }: AppContext, gameIds: readonly number[]): number | undefined {
  if (temptingMoves.status().source !== 'maia') return undefined;
  return gameIds.find((id) => one(db, 'SELECT 1 FROM game_turns WHERE game_id = ? AND ideas IS NOT NULL AND hard_finds IS NULL', id));
}

/** Keeps the hard moves the Player found in one game. */
export async function keepHardFinds(app: AppContext, gameId: number): Promise<void> {
  const { db, desktopEngine, stopping } = app;
  const game = getGame(db, gameId);
  const line = playLine(game.startFen, game.moves);
  const found: HardFind[] = [];
  for (const { ply, best } of turnsOf(db, gameId)) {
    const [before, move] = [line[ply - 2], line[ply - 1]];
    if (!move || ply < FROM_PLY || move.uci !== best) continue;
    if (before?.san.includes('x') && before.uci.slice(2, 4) === move.uci.slice(2, 4)) continue;
    if (legalMoves(move.fenBefore).length < A_CHOICE) continue;
    const share = (await guessAt(app, game, ply))?.get(move.uci);
    // A move that Maia-3 doesn't name has no share to go by.
    if (share === undefined || share >= FEW) continue;
    const [first, second] = (await desktopEngine.analyse(move.fenBefore, undefined, stopping, 'nobody')).lines;
    if (first && second && first.pv[0] === move.uci && winningChances(first.score) - winningChances(second.score) >= CLEARLY) found.push({ ply, share });
  }
  // Turned round meanwhile, they are the opponent's.
  db.prepare('UPDATE game_turns SET hard_finds = ? WHERE game_id = (SELECT id FROM games WHERE id = ? AND player_side = ?)')
    .run(JSON.stringify(found.map((f) => [f.ply, f.share])), gameId, game.playerSide);
}
