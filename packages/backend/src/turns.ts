// What the Engine's quick look at a game says about each of the Player's own decisions, kept so a
// play question can count over many games without searching them again (ADR 0020).
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Side } from '@chess-coach/shared/chess';
import { loosePieces } from '@chess-coach/shared/coach/explain';
import { isBadGrade, winningChances } from '@chess-coach/shared/grader';
import { isDecided } from '@chess-coach/shared/key-moments';
import type { Turn } from '@chess-coach/shared/play-questions';
import type { Db } from './db.ts';

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const materialIn = (fen: string) => [...fen.split(' ')[0]!.toLowerCase()].reduce((sum, c) => sum + (VALUE[c] ?? 0), 0);
const short = (n: number) => Math.round(n * 1000) / 1000;

/** The Player's decisions while the game was still open, from a sweep of every move. */
export function turnsIn(swept: readonly GradedMove[], side: Side): Turn[] {
  return swept.flatMap((m, i) => {
    if (m.side !== side || isDecided(m)) return [];
    return [{
      ply: m.ply,
      before: short(winningChances(m.candidates[0]!.score)),
      loss: short(m.winLoss),
      theirs: short(swept[i - 1]?.winLoss ?? 0),
      mine: short(swept[i - 2]?.winLoss ?? 0),
      material: materialIn(m.fenBefore),
      left: isBadGrade(m.grade) && loosePieces(m.fenAfter).some((l) => l.piece.side === side),
    }];
  });
}

export function keepTurns(db: Db, gameId: number, turns: readonly Turn[]): void {
  db.prepare('INSERT OR REPLACE INTO game_turns (game_id, turns) VALUES (?, ?)')
    .run(gameId, JSON.stringify(turns.map((t) => [t.ply, t.before, t.loss, t.theirs, t.mine, t.material, Number(t.left)])));
}

export function readTurns(json: string): Turn[] {
  return (JSON.parse(json) as number[][])
    .map(([ply = 0, before = 0, loss = 0, theirs = 0, mine = 0, material = 0, left]) => ({ ply, before, loss, theirs, mine, material, left: left === 1 }));
}
