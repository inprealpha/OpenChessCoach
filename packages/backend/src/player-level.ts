// What the desktop knows about the Player's level: the linked rating or the level they picked, and
// their last Engine Games. Maia-3 reads each finished game once, in the background: how likely every
// move of the Player's is at four ratings. No Coach call.
import { INITIAL_FEN, legalMoves, playLine, turnOf, type Side } from '@chess-coach/shared/chess';
import { OPPONENT_RATINGS, RATING_FOR_LEVEL, scoreFor } from '@chess-coach/shared/opponent';
import { LEVEL_GAMES, READ_AT, type LevelRecord } from '@chess-coach/shared/player-level';
import type { PlayerProfile } from '@chess-coach/shared/protocol';
import { all, type Db } from './db.ts';
import { ENGINE_NAME } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { linkedRating } from './tempting-moves/rating.ts';

interface PlayedGame {
  id: number;
  player_side: Side;
  opponent: string;
  result: string;
  moves: string;
  level: string | null;
}

/** The last finished games against a rated opponent, newest first. Playing on from a position of their own game isn't one. */
const lastGames = (db: Db): PlayedGame[] => all<PlayedGame>(db, `
  SELECT id, player_side, opponent, result, g.moves, l.moves AS level
  FROM (SELECT *, CASE player_side WHEN 'white' THEN black ELSE white END AS opponent FROM games WHERE source = 'engine' AND start_fen = ?) g
  LEFT JOIN game_levels l ON l.game_id = g.id
  WHERE opponent IN (${OPPONENT_RATINGS.map(() => '?').join(', ')})
  ORDER BY played_at DESC, id DESC LIMIT ${LEVEL_GAMES}`, INITIAL_FEN, ...OPPONENT_RATINGS.map(ENGINE_NAME));

export function levelRecord(db: Db, profile: Pick<PlayerProfile, 'level' | 'rating' | 'ratingSource'>): LevelRecord {
  const strengths = new Map(OPPONENT_RATINGS.map((r) => [ENGINE_NAME(r), r]));
  const linked = linkedRating(db, profile);
  return {
    start: linked ?? RATING_FOR_LEVEL[profile.level],
    linked: linked !== undefined,
    games: lastGames(db).reverse().map((g) => ({
      strength: strengths.get(g.opponent)!,
      score: scoreFor(g.player_side, g.result),
      ...(g.level ? { moves: JSON.parse(g.level) as number[] } : {}),
    })),
  };
}

const reading = new WeakMap<AppContext, Promise<void>>();

/** Has Maia-3 read the games it hasn't yet. Without the model they wait, and the results speak alone. */
export function readMoves(app: AppContext): Promise<void> {
  const work = (reading.get(app) ?? Promise.resolve()).then(() => read(app)).catch((err: unknown) => {
    if (!app.stopping.aborted) app.log(`The Player's level: ${err instanceof Error ? err.message : String(err)}`);
  });
  reading.set(app, work);
  return work;
}

/** Waits for the game just played, a few seconds. Older games, as after an update, are read without anybody waiting. */
export async function lastGameRead(app: AppContext): Promise<void> {
  if (app.temptingMoves.status().source !== 'maia') return;
  const unread = lastGames(app.db).filter((g) => !g.level).length;
  if (!unread) return;
  const work = readMoves(app);
  if (unread === 1) await work;
}

async function read(app: AppContext): Promise<void> {
  for (const game of lastGames(app.db).filter((g) => !g.level)) {
    const sums = await likelihood(app, game);
    if (!sums) return;
    app.db.prepare('INSERT OR IGNORE INTO game_levels (game_id, moves) SELECT id, ? FROM games WHERE id = ?').run(JSON.stringify(sums), game.id);
  }
}

/** `LevelGame.moves` for a game; undefined without Maia-3. A move that was taken back counts, and the one played in its place doesn't. */
async function likelihood({ db, temptingMoves, stopping }: AppContext, game: PlayedGame): Promise<number[] | undefined> {
  const first = new Map<string, string>();
  for (const { position, uci } of all<{ position: string; uci: string }>(db, 'SELECT position, uci FROM game_looks WHERE game_id = ? AND taken_back = 1 ORDER BY id', game.id)) {
    if (!first.has(position)) first.set(position, uci);
  }
  const line = playLine(INITIAL_FEN, game.moves ? game.moves.split(' ') : []);
  const sums = READ_AT.map(() => 0);
  for (const [ply, move] of line.entries()) {
    if (turnOf(move.fenBefore) !== game.player_side || legalMoves(move.fenBefore).length < 2) continue;
    const own = first.get(move.fenBefore) ?? move.uci;
    for (const [i, rating] of READ_AT.entries()) {
      const guess = await temptingMoves.suggestMaia({ startFen: INITIAL_FEN, moves: line.slice(0, ply).map((m) => m.uci), rating, signal: stopping });
      if (!guess?.probabilities) return undefined;
      sums[i]! += Math.log(Math.max(guess.probabilities.get(own) ?? 0, 1e-6));
    }
  }
  return sums.map((s) => Math.round(s * 1000) / 1000);
}
