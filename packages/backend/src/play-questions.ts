// Play questions (ADR 0020): what a Player wonders about themselves, counted from their own games on the
// desktop. The answer is worked out each time it is asked for and never kept, so new games change it
// and nothing here can go stale. No Coach call, no upload.
import { ABOUT, answerTopic, inOrder, PLAY_TOPICS, type LookedGame, type PlayedGame, type PlayRecord, type PlayTopic } from '@chess-coach/shared/play-questions';
import type { GameSource, PlayQuestionAnswer } from '@chess-coach/shared/protocol';
import type { Side } from '@chess-coach/shared/chess';
import { all, one, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { gameRatings, ownersGame, pgnHeaders } from './game-pitch.ts';
import { getGame, headerDate } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { getProfile } from './profile.ts';
import { answeredIn, copiesOf, toTry } from './second-chances.ts';
import { DEFAULT_RATING } from './tempting-moves/port.ts';
import { knownPlayerMaiaRating } from './tempting-moves/rating.ts';
import { keepTurns, readTurns, turnsIn } from './turns.ts';

/** The Player's newest games whose results count: older ones say less about today. */
const RESULT_GAMES = 1000;
/** How many of those the Engine looks through once a question needs it. */
const LOOK_GAMES = 100;


interface Row {
  id: number;
  source: GameSource;
  pgn: string;
  moves: string;
  white: string;
  black: string;
  player_side: Side;
  result: string;
  opening: string;
}

const SCORE: Record<string, number> = { '1-0': 1, '0-1': 0, '1/2-1/2': 0.5 };
const scoreOf = (g: Pick<Row, 'result' | 'player_side'>) => {
  const white = SCORE[g.result] ?? 0.5;
  return g.player_side === 'white' ? white : 1 - white;
};

/** The Player's own finished games against people, newest first. */
function ownRows(db: Db): Row[] {
  const profile = getProfile(db);
  const copies = copiesOf(db);
  return all<Row>(db, `SELECT id, source, pgn, moves, white, black, player_side, result, opening FROM games
    WHERE source NOT IN ('sample', 'engine') ORDER BY played_at DESC, id DESC LIMIT ?`, RESULT_GAMES)
    .filter((g) => !copies.has(g.id) && ownersGame(profile, g));
}

function played(g: Row): PlayedGame | undefined {
  const { white, black, site, pool } = gameRatings(g);
  if (!white || !black) return undefined;
  const headers = pgnHeaders(g.pgn);
  const date = headerDate(headers);
  const isWhite = g.player_side === 'white';
  return {
    at: date && headers.UTCTime ? Date.parse(date) : null,
    white: isWhite, score: scoreOf(g), rating: isWhite ? white : black, opponent: isWhite ? black : white,
    moves: Math.ceil(g.moves.split(' ').length / 2), opening: g.opening, pool: `${site ?? ''} ${pool ?? ''}`,
  };
}

function recordOf(db: Db, rows: readonly Row[]): PlayRecord {
  const games = rows.flatMap((g) => played(g) ?? []).reverse();
  const turns = new Map(all<{ game_id: number; turns: string }>(db, 'SELECT game_id, turns FROM game_turns').map((t) => [t.game_id, t.turns]));
  const looked: LookedGame[] = rows.slice(0, LOOK_GAMES).flatMap((g) => (turns.has(g.id) ? [{ score: scoreOf(g), turns: readTurns(turns.get(g.id)!) }] : []));
  const ratings = games.slice(-20).map((g) => g.rating).sort((a, b) => a - b);
  return {
    games, looked,
    rating: knownPlayerMaiaRating(db) ?? ratings[ratings.length >> 1] ?? DEFAULT_RATING,
    hour: (at) => new Date(at).getHours(),
    answered: answeredIn(db),
  };
}

export function playQuestions({ db }: AppContext): PlayTopic[] {
  return inOrder(recordOf(db, ownRows(db)));
}

export function answerPlay(app: AppContext, topic: PlayTopic): PlayQuestionAnswer {
  if (!PLAY_TOPICS.includes(topic)) throw new AppError('bad-request', 'Pick a question from the list.');
  const { db } = app;
  const rows = ownRows(db);
  const looking = topic in ABOUT && lookSoon(app, rows);
  const record = recordOf(db, rows);
  const answer = answerTopic(topic, record);
  return {
    answer,
    looking: looking ? { done: record.looked.length, total: Math.min(rows.length, LOOK_GAMES) } : null,
    again: againFor(app, topic),
  };
}

/** The newest of the Player's mistakes the question is about that Second chances can offer now. */
function againFor(app: AppContext, topic: PlayTopic): string | null {
  const about = topic === 'one-thing' ? () => true : ABOUT[topic];
  if (!about) return null;
  const found = toTry(app).find(({ gameId, ply }) => {
    const kept = one<{ turns: string }>(app.db, 'SELECT turns FROM game_turns WHERE game_id = ?', gameId);
    const turn = kept && readTurns(kept.turns).find((t) => t.ply === ply);
    return turn && about(turn);
  });
  return found?.position ?? null;
}

// ---------- Looking through more games ----------

const running = new WeakMap<AppContext, Promise<void>>();
/** Games the Engine couldn't get through: not tried again until the app starts again. */
const failed = new WeakMap<AppContext, Set<number>>();

/** Whether the Engine is looking through games the answers still miss; starts it when it isn't. */
function lookSoon(app: AppContext, rows: readonly Row[]): boolean {
  if (running.has(app)) return true;
  const known = new Set(all<{ game_id: number }>(app.db, 'SELECT game_id FROM game_turns').map((r) => r.game_id));
  const left = rows.slice(0, LOOK_GAMES).map((g) => g.id).filter((id) => !known.has(id) && !failed.get(app)?.has(id));
  if (!left.length || app.stopping.aborted) return false;
  running.set(app, look(app, left).finally(() => {
    running.delete(app);
    if (!app.stopping.aborted) app.broadcast({ kind: 'play-answers' });
  }));
  return true;
}

/** How many games are looked through before a screen showing the answers hears of it. */
const TELL_EVERY = 5;

async function look(app: AppContext, ids: readonly number[]): Promise<void> {
  for (const [i, id] of ids.entries()) {
    if (app.stopping.aborted) return;
    // Deleted, or looked through for Second chances meanwhile.
    if (!one(app.db, 'SELECT 1 FROM games WHERE id = ? AND id NOT IN (SELECT game_id FROM game_turns)', id)) continue;
    try {
      const game = getGame(app.db, id);
      const swept = await app.desktopEngine.sweep(game.moves, game.startFen, app.stopping);
      // The Player turned out to be the other side, or deleted the game, while the Engine worked.
      if (one<{ player_side: Side }>(app.db, 'SELECT player_side FROM games WHERE id = ?', id)?.player_side === game.playerSide) keepTurns(app.db, id, turnsIn(swept, game.playerSide));
    } catch (err) {
      if (app.stopping.aborted) return;
      failed.set(app, (failed.get(app) ?? new Set()).add(id));
      app.log(`Play questions, game ${id}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (i % TELL_EVERY === TELL_EVERY - 1) app.broadcast({ kind: 'play-answers' });
  }
}

/** Resolves when no game is being looked through, for tests and coachctl. */
export function lookIdle(app: AppContext): Promise<void> {
  return running.get(app) ?? Promise.resolve();
}
