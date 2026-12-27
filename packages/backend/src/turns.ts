// What the Engine's quick look at a game says about each of the Player's own decisions, kept so that
// what the app knows of the Player (player-picture.ts) is counted over many games without searching them again.
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Side } from '@chess-coach/shared/chess';
import { loosePieces } from '@chess-coach/shared/coach/explain';
import { isBadGrade, winningChances } from '@chess-coach/shared/grader';
import { isDecided } from '@chess-coach/shared/key-moments';
import { endFor } from '@chess-coach/shared/resigning';
import { ideasIn, type IdeaSeen } from '@chess-coach/shared/ideas';
import type { Turn } from '@chess-coach/shared/traits';
import { all, type Db } from './db.ts';

const short = (n: number) => Math.round(n * 1000) / 1000;

/** The Player's decisions while the game was still open, from a sweep of every move. */
function turnsIn(swept: readonly GradedMove[], side: Side): Turn[] {
  return swept.flatMap((m) => {
    if (m.side !== side || isDecided(m)) return [];
    return [{
      ply: m.ply,
      before: short(winningChances(m.candidates[0]!.score)),
      loss: short(m.winLoss),
      left: isBadGrade(m.grade) && loosePieces(m.fenAfter).some((l) => l.piece.side === side),
    }];
  });
}

export function keepTurns(db: Db, gameId: number, swept: readonly GradedMove[], side: Side): void {
  db.prepare('INSERT OR REPLACE INTO game_turns (game_id, turns, ideas, ended) VALUES (?, ?, ?, ?)')
    .run(gameId, JSON.stringify(turnsIn(swept, side).map((t) => [t.ply, t.before, t.loss, Number(t.left)])), JSON.stringify(ideasIn(swept, side).map((s) => [s.ply, s.idea, s.did])), endFor(swept, side) ?? null);
}

/** What was kept of every game looked through. */
export const keptTurns = (db: Db): Map<number, { turns: Turn[]; ideas: IdeaSeen[]; ended?: number }> =>
  new Map(all<{ game_id: number; turns: string; ideas: string; ended: number | null }>(db, 'SELECT game_id, turns, ideas, ended FROM game_turns WHERE ideas IS NOT NULL')
    .map(({ game_id, turns, ideas, ended }) => [game_id, { turns: readTurns(turns), ideas: readIdeas(ideas), ...(ended === null ? {} : { ended }) }]));

const readIdeas = (json: string): IdeaSeen[] =>
  (JSON.parse(json) as [IdeaSeen['ply'], IdeaSeen['idea'], IdeaSeen['did']][]).map(([ply, idea, did]) => ({ ply, idea, did }));

/** Older rows hold more numbers between the loss and the last one. */
function readTurns(json: string): Turn[] {
  return (JSON.parse(json) as number[][])
    .map(([ply = 0, before = 0, loss = 0, ...rest]) => ({ ply, before, loss, left: rest.at(-1) === 1 }));
}
