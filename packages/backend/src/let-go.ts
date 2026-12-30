// The Player's games that were as good as won and weren't: where the win was last there, to win it from there after all.
// Read from the saved games each time it is asked for. A game against the computer that began in such a position says
// whether they have taken it back since, so nothing is kept for it.
import { moveLabel, otherSide, playLine, positionKey, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import { standing, winningChances } from '@chess-coach/shared/grader';
import { behind } from '@chess-coach/shared/material-down';
import { outOfTime } from '@chess-coach/shared/overview';
import type { LetGoGames } from '@chess-coach/shared/protocol';
import { WON, type Turn } from '@chess-coach/shared/traits';
import { all, type Db } from './db.ts';
import { LOOK_GAMES, lostOnTime, ownRows, scoreOf, type OwnGame } from './player-picture.ts';
import { keptTurns } from './turns.ts';

/** By how many pawns' worth the Player is ahead on the board there. With less, the win was mostly one move that they never saw, and "you were winning" is news to them. */
const AHEAD = 2;

/** The game up to the Player's last move that they made with the win in hand, and that move. */
function lastWon(g: OwnGame, turns: readonly Turn[], ended: number | undefined): PlayedMove[] | undefined {
  const score = scoreOf(g);
  const stillWon = ended !== undefined && standing(winningChances({ cp: ended })) === 'winning';
  // On time, or by leaving or resigning a game that still stood won: no move let it go.
  if (score === 1 || lostOnTime(g) || (stillWon && (score === 0 || outOfTime(g.pgn)))) return undefined;
  const won = turns.filter((t) => t.before >= WON);
  const played = won.length ? playLine(g.start_fen, g.moves.split(' ')) : [];
  const last = won.findLast((t) => behind(g.player_side, played[t.ply - 1]!.fenBefore) <= -AHEAD);
  return last && played.slice(0, last.ply);
}

const startOf = (fen: string, side: Side): string => `${side} ${positionKey(fen)}`;

/** `gameId`: only this game. */
export function letGo(db: Db, gameId?: number): LetGoGames {
  const kept = keptTurns(db);
  const looked = ownRows(db, LOOK_GAMES).filter((g) => kept.has(g.id) && (gameId === undefined || g.id === gameId));
  /** Every position a game against the computer began in, with which side, and whether the Player won from it. With the other side it is another task. */
  const since = new Map<string, boolean>();
  for (const g of all<{ start_fen: string; result: string; player_side: Side }>(db, "SELECT start_fen, result, player_side FROM games WHERE source = 'engine'")) {
    const key = startOf(g.start_fen, g.player_side);
    since.set(key, since.get(key) === true || scoreOf(g) === 1);
  }
  const found = looked.flatMap((g) => {
    const { turns, ended } = kept.get(g.id)!;
    const played = lastWon(g, turns, ended);
    if (!played) return [];
    const { fenBefore, san } = played.at(-1)!;
    return [{ since: since.get(startOf(fenBefore, g.player_side)), game: { gameId: g.id, opponent: g[otherSide(g.player_side)], at: g.played_at, side: g.player_side, ply: played.length, move: moveLabel(fenBefore, san), startFen: g.start_fen, moves: played.slice(0, -1).map((m) => m.uci) } }];
  });
  const left = found.filter((f) => !f.since);
  return {
    games: [...left.filter((f) => f.since === undefined), ...left.filter((f) => f.since === false)].map((f) => f.game),
    all: found.length, of: looked.length, won: found.length - left.length,
  };
}
