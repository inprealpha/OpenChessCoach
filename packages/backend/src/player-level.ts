// What the desktop knows about the Player's level: the linked rating or the level they picked, and
// their last Engine Games. Maia-3 reads each game once, in the background: how likely every move of the
// Player's is at four ratings. It reads while the game is on, so the next opponent is known when it
// ends. No Coach call.
import { INITIAL_FEN, legalMoves, playLine, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import { OPPONENT_RATINGS, RATING_FOR_LEVEL, scoreFor } from '@chess-coach/shared/opponent';
import { LEVEL_GAMES, READ_AT, type LevelRecord } from '@chess-coach/shared/player-level';
import type { PlayerProfile } from '@chess-coach/shared/protocol';
import { all, getMeta, type Db } from './db.ts';
import { ENGINE_NAME } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { LEVEL_PICKED_AFTER } from './profile.ts';
import { linkedRating } from './tempting-moves/rating.ts';

/** The last game from before the Player said what level they are, where no rating says it. */
const pickedAfter = (db: Db, rating: number | null): number => (rating === null ? Number(getMeta(db, LEVEL_PICKED_AFTER) ?? 0) : 0);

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
  ORDER BY played_at DESC, id DESC LIMIT ${LEVEL_GAMES}`, INITIAL_FEN, ...OPPONENT_RATINGS.map((r) => ENGINE_NAME(r)));

export function levelRecord(db: Db, profile: Pick<PlayerProfile, 'level' | 'rating' | 'ratingSource'>): LevelRecord {
  const strengths = new Map(OPPONENT_RATINGS.map((r) => [ENGINE_NAME(r), r]));
  const linked = linkedRating(db, profile);
  return {
    // A rating from a time control that doesn't convert is still nearer than the middle of a level, and the Player sees it.
    start: linked ?? profile.rating ?? RATING_FOR_LEVEL[profile.level],
    linked: linked !== undefined,
    games: lastGames(db).filter((g) => g.id > pickedAfter(db, profile.rating)).reverse().map((g) => ({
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
  readings.delete(app);
}

/** What Maia-3 said about the moves of the game that is on, by the moves up to and with each. */
const readings = new WeakMap<AppContext, Map<string, Promise<number[] | undefined>>>();

/** How likely the last of these moves is at each of the four ratings, as logarithms; undefined without Maia-3. */
function moveReading(app: AppContext, moves: readonly string[]): Promise<number[] | undefined> {
  const known = readings.get(app) ?? new Map<string, Promise<number[] | undefined>>();
  readings.set(app, known);
  const key = moves.join(' ');
  const reading = known.get(key) ?? (async () => {
    const logs: number[] = [];
    for (const rating of READ_AT) {
      const guess = await app.temptingMoves.suggestMaia({ startFen: INITIAL_FEN, moves: moves.slice(0, -1), rating, signal: app.stopping });
      if (!guess?.probabilities) return undefined;
      logs.push(Math.log(Math.max(guess.probabilities.get(moves.at(-1)!) ?? 0, 1e-6)));
    }
    return logs;
  })();
  known.set(key, reading);
  // Without the model there is nothing to keep: it may arrive before the game ends.
  void reading.then((logs) => logs ?? known.delete(key), () => known.delete(key));
  return reading;
}

/** Reads the last of these moves, the Player's own, while their game is still on. */
export async function readAhead(app: AppContext, line: readonly PlayedMove[]): Promise<void> {
  const last = line.at(-1);
  if (last && app.temptingMoves.status().source === 'maia' && legalMoves(last.fenBefore).length > 1) await moveReading(app, line.map((m) => m.uci));
}

/** `LevelGame.moves` for a game; undefined without Maia-3. A move that was taken back counts, and the one played in its place doesn't. */
async function likelihood(app: AppContext, game: PlayedGame): Promise<number[] | undefined> {
  const first = new Map<string, string>();
  for (const { position, uci } of all<{ position: string; uci: string }>(app.db, 'SELECT position, uci FROM game_looks WHERE game_id = ? AND taken_back = 1 ORDER BY id', game.id)) {
    if (!first.has(position)) first.set(position, uci);
  }
  const line = playLine(INITIAL_FEN, game.moves ? game.moves.split(' ') : []);
  const sums = READ_AT.map(() => 0);
  for (const [ply, move] of line.entries()) {
    if (turnOf(move.fenBefore) !== game.player_side || legalMoves(move.fenBefore).length < 2) continue;
    const own = first.get(move.fenBefore) ?? move.uci;
    const logs = await moveReading(app, [...line.slice(0, ply).map((m) => m.uci), own]);
    if (!logs) return undefined;
    for (const [i, log] of logs.entries()) sums[i]! += log;
  }
  return sums.map((s) => Math.round(s * 1000) / 1000);
}
