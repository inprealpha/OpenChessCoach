// What the Engine's quick look at a game says about each of the Player's own decisions, kept so that
// what the app knows of the Player (player-picture.ts) is counted over many games without searching them again.
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { Side } from '@chess-coach/shared/chess';
import { loosePieces, VALUE, type PieceAt } from '@chess-coach/shared/coach/explain';
import { isBadGrade, winningChances } from '@chess-coach/shared/grader';
import { isDecided } from '@chess-coach/shared/key-moments';
import { endFor } from '@chess-coach/shared/resigning';
import { ideasIn, type IdeaSeen } from '@chess-coach/shared/ideas';
import { LEFT, type Left, type Turn } from '@chess-coach/shared/traits';
import { all, one, type Db } from './db.ts';

const short = (n: number) => Math.round(n * 1000) / 1000;

/**
 * What a move left to be taken, and how that came about: the piece the best reply takes, else the most valuable one.
 * Undefined where nothing of the mover's can be taken at a gain.
 */
export function leftBehind({ side, uci, fenBefore, fenAfter }: Pick<GradedMove, 'side' | 'uci' | 'fenBefore' | 'fenAfter'>, reply?: string): { piece: PieceAt; how: Left } | undefined {
  const loose = (fen: string) => loosePieces(fen).map((l) => l.piece).filter((p) => p.side === side);
  const left = loose(fenAfter).sort((a, b) => VALUE[b.role] - VALUE[a.role]);
  const piece = left.find((p) => p.square === reply?.slice(2, 4)) ?? left[0];
  if (!piece) return undefined;
  const how = piece.square === uci.slice(2, 4) ? 'moved' : loose(fenBefore).some((p) => p.square === piece.square) ? 'already' : 'uncovered';
  return { piece, how };
}

/** The Player's decisions while the game was still open, from a sweep of every move. */
function turnsIn(swept: readonly GradedMove[], side: Side): Turn[] {
  return swept.flatMap((m, i) => {
    if (m.side !== side || isDecided(m)) return [];
    return [{
      ply: m.ply,
      before: short(winningChances(m.candidates[0]!.score)),
      loss: short(m.winLoss),
      left: isBadGrade(m.grade) ? leftBehind(m, swept[i + 1]?.candidates[0]?.uci)?.how : undefined,
      best: m.candidates[0]!.uci,
      reply: isBadGrade(m.grade) ? swept[i + 1]?.candidates[0]?.uci : undefined,
    }];
  });
}

export function keepTurns(db: Db, gameId: number, swept: readonly GradedMove[], side: Side): void {
  // Second chances may sweep it again. The hard moves found stay.
  db.prepare('INSERT INTO game_turns (game_id, turns, ideas, ended) VALUES (?, ?, ?, ?) ON CONFLICT(game_id) DO UPDATE SET turns = excluded.turns, ideas = excluded.ideas, ended = excluded.ended')
    .run(gameId, JSON.stringify(turnsIn(swept, side).map((t) => [t.ply, t.before, t.loss, t.left ? 1 + LEFT.indexOf(t.left) : 0, t.best, ...(t.reply ? [t.reply] : [])])), JSON.stringify(ideasIn(swept, side).map((s) => [s.ply, s.idea, s.did])), endFor(swept, side) ?? null);
}

/** A hard move the Player found (best-moves.ts). `share`: how many at their level Maia-3 expects to play it, from 0 to 1. */
export interface HardFind {
  ply: number;
  share: number;
}

/** What was kept of every game looked through. */
export const keptTurns = (db: Db): Map<number, { turns: Turn[]; ideas: IdeaSeen[]; hard: HardFind[]; ended?: number }> =>
  new Map(all<{ game_id: number; turns: string; ideas: string; ended: number | null; hard_finds: string | null }>(db, 'SELECT game_id, turns, ideas, ended, hard_finds FROM game_turns WHERE ideas IS NOT NULL')
    .map((row) => {
      const ideas = readIdeas(row.ideas);
      return [row.game_id, { turns: readTurns(row.turns, ideas), ideas, hard: readHard(row.hard_finds), ...(row.ended === null ? {} : { ended: row.ended }) }];
    }));

const readHard = (json: string | null): HardFind[] => (JSON.parse(json ?? '[]') as [number, number][]).map(([ply, share]) => ({ ply, share }));

/** The Player's decisions in one game looked through. */
export const turnsOf = (db: Db, gameId: number): Turn[] => readTurns(one<{ turns: string }>(db, 'SELECT turns FROM game_turns WHERE game_id = ?', gameId)?.turns ?? '[]', []);

/** How the Player stood at the end of a game looked through. */
export const endKept = (db: Db, gameId: number): number | undefined => one<{ ended: number | null }>(db, 'SELECT ended FROM game_turns WHERE game_id = ?', gameId)?.ended ?? undefined;

const readIdeas = (json: string): IdeaSeen[] =>
  (JSON.parse(json) as [IdeaSeen['ply'], IdeaSeen['idea'], IdeaSeen['did']][]).map(([ply, idea, did]) => ({ ply, idea, did }));

/** A move that let the opponent mate at once lost to that, whatever else of the mover's could be taken: 1 in 19 of those that left something. */
function readTurns(json: string, ideas: readonly IdeaSeen[]): Turn[] {
  const mated = new Set(ideas.filter((i) => i.idea === 'mate' && i.did === 'allowed').map((i) => i.ply));
  return (JSON.parse(json) as [number, number, number, number, string?, string?][]).map(([ply, before, loss, left, best, reply]) => ({ ply, before, loss, left: mated.has(ply) ? undefined : LEFT[left - 1], best, reply }));
}
