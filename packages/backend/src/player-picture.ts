// Who the Player is, counted from their own games on the desktop (shared/player-picture.ts). It is
// worked out each time it is asked for and never kept, so new games change it and nothing here can go
// stale. No Coach call, no upload.
import { INITIAL_FEN, legalMoves, moveLabel, playLine, playUci, positionKey, turnOf, type Side } from '@chess-coach/shared/chess';
import type { CoachAsk } from '@chess-coach/shared/coach/types';
import { GRADE_THRESHOLDS, isBadGrade } from '@chess-coach/shared/grader';
import { ideaOf } from '@chess-coach/shared/ideas';
import { isDecided } from '@chess-coach/shared/key-moments';
import { ABOUT, CHANCES, type LookedGame, type PlayedGame, type PlayRecord, type PlayTopic } from '@chess-coach/shared/traits';
import { ideaLine, ideaRecords, pictureLines, repeatSays, repeatState, traitsOf, type PlayerPicture, type Repeat, type Visit } from '@chess-coach/shared/player-picture';
import type { GameSource } from '@chess-coach/shared/protocol';
import { all, one, type Db } from './db.ts';
import { gameRatings, ownersGame } from './game-record.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { openingName } from './openings.ts';
import { getProfile } from './profile.ts';
import { ratingStories } from './rating.ts';
import { copiesOf, reachOf, save, toTry } from './second-chances.ts';
import { DEFAULT_RATING } from './tempting-moves/port.ts';
import { knownPlayerMaiaRating } from './tempting-moves/rating.ts';
import { keepTurns, readIdeas, readTurns } from './turns.ts';

/** The Player's newest games whose results count: older ones say less about today. */
const RESULT_GAMES = 1000;
/** How many of those the Engine looks through, in about ten minutes of its spare time: with 100, few positions come up often enough to repeat a mistake in. */
const LOOK_GAMES = 300;
/** A position is one the Player knows only early in the game: this many plies in, hardly any comes back. */
const REPEAT_PLIES = 40;

interface Row {
  id: number;
  start_fen: string;
  source: GameSource;
  pgn: string;
  moves: string;
  white: string;
  black: string;
  player_side: Side;
  result: string;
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
  return all<Row>(db, `SELECT id, start_fen, source, pgn, moves, white, black, player_side, result FROM games
    WHERE source NOT IN ('sample', 'engine') ORDER BY played_at DESC, id DESC LIMIT ?`, RESULT_GAMES)
    .filter((g) => !copies.has(g.id) && ownersGame(profile, g));
}

function played(g: Row): PlayedGame | undefined {
  const { white, black } = gameRatings(g);
  if (!white || !black) return undefined;
  const isWhite = g.player_side === 'white';
  return {
    white: isWhite, score: scoreOf(g), rating: isWhite ? white : black, opponent: isWhite ? black : white,
    moves: Math.ceil(g.moves.split(' ').length / 2),
  };
}

type Looked = LookedGame & { row: Row };

/** The games the Engine has looked through, newest first. */
function lookedGames(db: Db, rows: readonly Row[]): Looked[] {
  const kept = new Map(all<{ game_id: number; turns: string; ideas: string }>(db, 'SELECT game_id, turns, ideas FROM game_turns WHERE ideas IS NOT NULL').map((t) => [t.game_id, t]));
  return rows.slice(0, LOOK_GAMES).flatMap((row) => {
    const t = kept.get(row.id);
    return t ? [{ row, score: scoreOf(row), turns: readTurns(t.turns), ideas: readIdeas(t.ideas) }] : [];
  });
}

function recordOf(db: Db, rows: readonly Row[], looked: readonly LookedGame[]): PlayRecord {
  const games = rows.flatMap((g) => played(g) ?? []);
  const ratings = games.slice(0, 20).map((g) => g.rating).sort((a, b) => a - b);
  return { games, looked, rating: knownPlayerMaiaRating(db) ?? ratings[ratings.length >> 1] ?? DEFAULT_RATING };
}

export function pictureOf(app: AppContext): PlayerPicture {
  const { db } = app;
  const rows = ownRows(db);
  const looking = lookSoon(app, rows);
  const looked = lookedGames(db, rows);
  const known = repeats(db, looked);
  const due = toTry(app, new Set(known.map((r) => r.position)));
  const turns = new Map(looked.map((g) => [g.row.id, g]));
  /** The newest position Second chances can ask where the Player went wrong in this way. */
  const again = (about: (g: Looked, ply: number) => boolean) => due.find(({ gameId, ply }) => {
    const g = turns.get(gameId);
    return g && about(g, ply);
  })?.position ?? null;
  const missed = (idea: string) => again((g, ply) => g.ideas.some((s) => s.ply === ply && s.idea === idea && s.did === 'missed'));
  const record = recordOf(db, rows, looked);
  return {
    games: looked.length,
    looking: looking ? { done: looked.length, total: Math.min(rows.length, LOOK_GAMES) } : null,
    traits: traitsOf(record).map((t) => ({ ...t, again: againFor(t.topic) })),
    repeats: known.map((r) => ({ ...r, tryIt: due.some((d) => d.position === r.position) })),
    ideas: ideaRecords(looked.toReversed().flatMap((g) => g.ideas), record.rating).map((i) => ({ ...i, again: missed(i.idea) })),
  };

  function againFor(topic: PlayTopic): string | null {
    if (topic === 'long-games') return null;
    if (topic === 'free' || topic === 'mates') return missed(CHANCES[topic]);
    return again((g, ply) => g.turns.some((t) => t.ply === ply && ABOUT[topic](t)));
  }
}

// ---------- For the Coach ----------

/** Everything counted about the Player, for a question about themselves. */
export const everythingAbout = (app: AppContext): string[] => pictureLines(pictureOf(app), ratingStories(app.db)[0]);

/** With fewer chances at an idea, how the Player does with it says too little to bring up beside a move. */
const CHANCES_BESIDE_A_MOVE = 10;

/** What was counted about this very move: how often the Player went wrong in its position, and how they do with the idea it missed or allowed. */
export function aboutMove({ db }: AppContext, ask: Pick<CoachAsk, 'fen' | 'move' | 'candidates' | 'replies'>): string[] {
  if (!ask.move || !isBadGrade(ask.move.grade)) return [];
  const rows = ownRows(db);
  const looked = lookedGames(db, rows);
  const position = positionKey(ask.fen);
  const here = repeats(db, looked).find((r) => r.position === position);
  const [best, reply] = [ask.candidates[0], ask.replies?.[0]];
  const after = playUci(ask.fen, ask.move.uci)?.fenAfter;
  const ideas = [best && ideaOf(ask.fen, best.pv, best.score), after && reply && ideaOf(after, reply.pv, reply.score)];
  const records = ideaRecords(looked.toReversed().flatMap((g) => g.ideas), recordOf(db, rows, looked).rating).filter((r) => ideas.includes(r.idea) && r.chances.length >= CHANCES_BESIDE_A_MOVE);
  return [...(here ? [repeatSays(here)] : []), ...records.map(ideaLine)];
}

// ---------- The same position again ----------

/** A game's early positions with the Player to move, by ply. Playing hundreds of games through takes a while, and a game's moves never change. */
const positions = new Map<string, Map<number, string>>();
function positionsIn({ start_fen, moves, player_side }: Row): Map<number, string> {
  const key = `${start_fen} ${moves} ${player_side}`;
  let of = positions.get(key);
  if (!of) {
    of = new Map(playLine(start_fen, moves.split(' ').slice(0, REPEAT_PLIES)).flatMap((m, i) => (turnOf(m.fenBefore) === player_side ? [[i + 1, positionKey(m.fenBefore)] as const] : [])));
    positions.set(key, of);
  }
  return of;
}

type QuickVisit = Visit & { row: Row; position: string; loss: number };

/** Each time the Player had the same position while the game was open, oldest first, where the quick look saw them go wrong more than once. */
function returning(looked: readonly Looked[]): QuickVisit[][] {
  const by = new Map<string, QuickVisit[]>();
  for (const { row, turns } of looked.toReversed()) {
    const at = positionsIn(row);
    const moves = row.moves.split(' ');
    for (const { ply, loss } of turns) {
      const position = at.get(ply);
      if (!position) continue;
      const visits = by.get(position) ?? [];
      by.set(position, visits);
      visits.push({ gameId: row.id, ply, uci: moves[ply - 1]!, wrong: loss >= GRADE_THRESHOLDS.Mistake, loss, row, position });
    }
  }
  return [...by.values()].filter((visits) => visits.filter((v) => v.wrong).length >= 2);
}

const checkedMoves = (db: Db) => new Map(all<{ position: string; uci: string; wrong: number }>(db, 'SELECT * FROM checked_moves').map((m) => [`${m.position} ${m.uci}`, m.wrong === 1]));

/** The positions the Player keeps going wrong in and those they got over, those that cost the most in all first. Only what the full search has confirmed. */
function repeats(db: Db, looked: readonly Looked[]): Omit<Repeat, 'tryIt'>[] {
  const checked = checkedMoves(db);
  return returning(looked).flatMap((quick) => {
    const visits = quick.flatMap((v) => {
      const wrong = checked.get(`${v.position} ${v.uci}`);
      return wrong === undefined ? [] : [{ ...v, wrong }];
    });
    const state = visits.length === quick.length && repeatState(visits);
    if (!state) return [];
    const last = visits.findLast((v) => v.wrong)!;
    const moves = last.row.moves.split(' ').slice(0, last.ply);
    const { fenBefore, san } = playLine(last.row.start_fen, moves).at(-1)!;
    return [{
      cost: visits.reduce((sum, v) => sum + (v.wrong ? v.loss : 0), 0),
      position: last.position, state, opening: openingName(moves, last.row.start_fen === INITIAL_FEN ? undefined : last.row.start_fen), move: moveLabel(fenBefore, san),
      times: visits.length, wrong: visits.filter((v) => v.wrong).length, since: visits.length - 1 - visits.indexOf(last),
    }];
  }).sort((a, b) => b.cost - a.cost).map(({ cost: _cost, ...repeat }) => repeat);
}

/** Has the search that counts look at every move the Player made in a position they went wrong in more than once, and keeps their newest mistake there to be played again. */
async function checkReturning(app: AppContext): Promise<void> {
  const { db, desktopEngine, stopping } = app;
  const checked = checkedMoves(db);
  for (const visits of returning(lookedGames(db, ownRows(db)))) {
    for (const v of visits.toReversed()) {
      const key = `${v.position} ${v.uci}`;
      if (checked.has(key)) continue;
      const game = getGame(db, v.gameId);
      const { fenBefore } = playLine(game.startFen, game.moves.slice(0, v.ply)).at(-1)!;
      const { move, replies } = await desktopEngine.grade(fenBefore, v.uci, v.ply, stopping, 'nobody');
      const wrong = isBadGrade(move.grade) && !isDecided(move) && legalMoves(fenBefore).length > 1;
      const reach = wrong ? await reachOf(app, game, move) : null;
      checked.set(key, wrong);
      db.prepare('INSERT OR REPLACE INTO checked_moves (position, uci, wrong) VALUES (?, ?, ?)').run(v.position, v.uci, Number(wrong));
      if (wrong && sideOf(db, v.gameId) === game.playerSide && !one(db, 'SELECT 1 FROM second_chances WHERE game_id = ? AND ply = ?', v.gameId, v.ply)) save(db, v.gameId, { move, replies: replies[0]?.pv ?? [], reach });
    }
  }
}

/** Undefined once the game is deleted. The Player can also turn out to be the other side while the Engine works. */
const sideOf = (db: Db, id: number) => one<{ player_side: Side }>(db, 'SELECT player_side FROM games WHERE id = ?', id)?.player_side;

// ---------- Looking through more games ----------

const running = new WeakMap<AppContext, Promise<void>>();
/** Games the Engine couldn't get through: not tried again until the app starts again. */
const failed = new WeakMap<AppContext, Set<number>>();

/** Whether the Engine is looking through games the picture still misses; starts it when it isn't. */
function lookSoon(app: AppContext, rows: readonly Row[]): boolean {
  if (running.has(app)) return true;
  const known = new Set(all<{ game_id: number }>(app.db, 'SELECT game_id FROM game_turns WHERE ideas IS NOT NULL').map((r) => r.game_id));
  const left = rows.slice(0, LOOK_GAMES).map((g) => g.id).filter((id) => !known.has(id) && !failed.get(app)?.has(id));
  const checked = checkedMoves(app.db);
  const unchecked = !failed.get(app)?.has(CHECKING) && returning(lookedGames(app.db, rows)).some((visits) => visits.some((v) => !checked.has(`${v.position} ${v.uci}`)));
  if ((!left.length && !unchecked) || app.stopping.aborted) return false;
  running.set(app, look(app, left).finally(() => {
    running.delete(app);
    if (!app.stopping.aborted) app.broadcast({ kind: 'player-picture' });
  }));
  return true;
}

/** How many games are looked through before a screen showing the picture hears of it, and before the positions that came back are checked. */
const TELL_EVERY = 5;
const CHECK_EVERY = 50;
/** In `failed`: the positions that came back, which belong to no single game. */
const CHECKING = 0;

async function look(app: AppContext, ids: readonly number[]): Promise<void> {
  const attempt = async (id: number, what: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (err) {
      if (app.stopping.aborted) return;
      failed.set(app, (failed.get(app) ?? new Set()).add(id));
      app.log(`Player picture, ${what}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  for (const [i, id] of ids.entries()) {
    if (app.stopping.aborted) return;
    // Deleted, or looked through for Second chances meanwhile.
    if (one(app.db, 'SELECT 1 FROM games WHERE id = ? AND id NOT IN (SELECT game_id FROM game_turns WHERE ideas IS NOT NULL)', id)) await attempt(id, `game ${id}`, async () => {
      const game = getGame(app.db, id);
      const swept = await app.desktopEngine.sweep(game.moves, game.startFen, app.stopping);
      if (sideOf(app.db, id) === game.playerSide) keepTurns(app.db, id, swept, game.playerSide);
    });
    if (i % CHECK_EVERY === CHECK_EVERY - 1) await attempt(CHECKING, 'positions that came back', () => checkReturning(app));
    if (i % TELL_EVERY === TELL_EVERY - 1) app.broadcast({ kind: 'player-picture' });
  }
  if (!app.stopping.aborted) await attempt(CHECKING, 'positions that came back', () => checkReturning(app));
}

/** Resolves when no game is being looked through, for tests and coachctl. */
export function lookIdle(app: AppContext): Promise<void> {
  return running.get(app) ?? Promise.resolve();
}
