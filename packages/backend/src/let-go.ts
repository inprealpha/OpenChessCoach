// The Player's games that were as good as won and weren't: where the win was last there, to win it from there after all.
// Read from the saved games each time it is asked for. A game against the computer that began in such a position says
// whether they have taken it back since, so nothing is kept for it.
import { moveLabel, otherSide, playLine, positionKey, type Side } from '@chess-coach/shared/chess';
import { standing, winningChances } from '@chess-coach/shared/grader';
import type { LetGoGames } from '@chess-coach/shared/protocol';
import { WON, type Turn } from '@chess-coach/shared/traits';
import { all, type Db } from './db.ts';
import { LOOK_GAMES, lostOnTime, ownRows, scoreOf, type OwnGame } from './player-picture.ts';
import { keptTurns } from './turns.ts';

/** Further ahead than this nothing is left to win: about a queen and a rook, or a mate in sight. */
const TOO_EASY = 0.97;

/** The Player's last move that was made with the game as good as won. */
function lastWon(g: OwnGame, turns: readonly Turn[], ended: number | undefined): Turn | undefined {
  const score = scoreOf(g);
  // On time, or by leaving or resigning a game that still stood won: no move let it go.
  if (score === 1 || lostOnTime(g) || (score === 0 && ended !== undefined && standing(winningChances({ cp: ended })) === 'winning')) return undefined;
  return turns.findLast((t) => t.before >= WON && t.before < TOO_EASY);
}

/** `gameId`: only this game. */
export function letGo(db: Db, gameId?: number): LetGoGames {
  const kept = keptTurns(db);
  const looked = ownRows(db, LOOK_GAMES).filter((g) => kept.has(g.id) && (gameId === undefined || g.id === gameId));
  /** Every position a game against the computer began in, and whether the Player won from it. */
  const since = new Map<string, boolean>();
  for (const g of all<{ start_fen: string; result: string; player_side: Side }>(db, "SELECT start_fen, result, player_side FROM games WHERE source = 'engine'")) {
    const key = positionKey(g.start_fen);
    since.set(key, since.get(key) === true || scoreOf(g) === 1);
  }
  const found = looked.flatMap((g) => {
    const { turns, ended } = kept.get(g.id)!;
    const turn = lastWon(g, turns, ended);
    if (!turn) return [];
    const moves = g.moves.split(' ').slice(0, turn.ply - 1);
    const played = playLine(g.start_fen, g.moves.split(' ').slice(0, turn.ply));
    const { fenBefore, san } = played.at(-1)!;
    return [{ since: since.get(positionKey(fenBefore)), game: { gameId: g.id, opponent: g[otherSide(g.player_side)], at: g.played_at, side: g.player_side, ply: turn.ply, move: moveLabel(fenBefore, san), startFen: g.start_fen, moves } }];
  });
  const left = found.filter((f) => !f.since);
  return {
    games: [...left.filter((f) => f.since === undefined), ...left.filter((f) => f.since === false)].map((f) => f.game),
    all: found.length, of: looked.length, won: found.length - left.length,
  };
}
