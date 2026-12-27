// Who the Player is, counted from their own games on the desktop (shared/player-picture.ts). It is
// worked out each time it is asked for and never kept, so new games change it and nothing here can go
// stale. No Coach call, no upload.
import { INITIAL_FEN, legalMoves, moveLabel, otherSide, playLine, playUci, positionKey, turnOf, type Side } from '@chess-coach/shared/chess';
import type { CoachAsk } from '@chess-coach/shared/coach/types';
import { GRADE_THRESHOLDS, isBadGrade, standing } from '@chess-coach/shared/grader';
import { ideaOf } from '@chess-coach/shared/ideas';
import { isDecided } from '@chess-coach/shared/key-moments';
import { CHANCES, CLOCK_AT, gamesBehind, missedIn, wentWrong, type LookedGame, type PlayedGame, type PlayRecord, type Turn } from '@chess-coach/shared/traits';
import { ideaLine, ideaRecords, pictureLines, repeatSays, repeatState, traitsOf, type PlayerPicture, type Repeat, type Seen, type Trait, type Visit } from '@chess-coach/shared/player-picture';
import type { GameSource } from '@chess-coach/shared/protocol';
import { gameTimes, isQuick, PLENTY, ranOut, timeControl, type ClockRecord, type PlayerClock } from '@chess-coach/shared/move-times';
import { couldBeSaved, resignedOrMated } from '@chess-coach/shared/resigning';
import { ratingName } from '@chess-coach/shared/rating';
import { all, one, type Db } from './db.ts';
import { gameRatings, ownersGame, pgnHeaders, speedOf } from './game-record.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { openingName } from './openings.ts';
import { getProfile } from './profile.ts';
import { ratingStories } from './rating.ts';
import { chancesFirst, copiesOf, reachOf, save, toTry } from './second-chances.ts';
import { DEFAULT_RATING } from './tempting-moves/port.ts';
import { knownPlayerMaiaRating, maiaRating } from './tempting-moves/rating.ts';
import { keepTurns, keptTurns } from './turns.ts';

/** The Player's newest games whose results count: older ones say less about today. */
const RESULT_GAMES = 1000;
/** How many of those the Engine looks through, in about ten minutes of its spare time: with 100, few positions come up often enough to repeat a mistake in. */
const LOOK_GAMES = 300;
/** A position is one the Player knows only early in the game: this many plies in, hardly any comes back. */
const REPEAT_PLIES = 40;

interface Row {
  id: number;
  start_fen: string;
  opening: string;
  source: GameSource;
  pgn: string;
  moves: string;
  white: string;
  black: string;
  player_side: Side;
  result: string;
  played_at: string;
}

export type OwnGame = Row;

const SCORE: Record<string, number> = { '1-0': 1, '0-1': 0, '1/2-1/2': 0.5 };
export const scoreOf = (g: Pick<Row, 'result' | 'player_side'>) => {
  const white = SCORE[g.result] ?? 0.5;
  return g.player_side === 'white' ? white : 1 - white;
};

/** The Player's own finished games against people, newest first. */
export function ownRows(db: Db, most = RESULT_GAMES): Row[] {
  const profile = getProfile(db);
  const copies = copiesOf(db);
  return all<Row>(db, `SELECT id, start_fen, opening, source, pgn, moves, white, black, player_side, result, played_at FROM games
    WHERE source NOT IN ('sample', 'engine') ORDER BY played_at DESC, id DESC LIMIT ?`, most)
    .filter((g) => !copies.has(g.id) && ownersGame(profile, g));
}

/** How the clock did in a game, for both sides. */
export function clocksIn(g: Row): Pick<PlayedGame, 'ranOut' | 'left' | 'control'> {
  const headers = pgnHeaders(g.pgn);
  const control = timeControl({ get: (name) => headers[name] });
  if (!control) return {};
  const times = timesOf(g);
  const [white, black] = [0, 1].map((side) => times?.moves[2 * CLOCK_AT + side]?.left);
  return {
    control,
    ranOut: !timeRanOut(g) ? 'nobody' : scoreOf(g) ? 'theirs' : 'own',
    ...(times && white !== undefined && black !== undefined ? { left: g.player_side === 'white' ? { own: white / times.base, theirs: black / times.base } : { own: black / times.base, theirs: white / times.base } } : {}),
  };
}

export function played(g: Row): PlayedGame | undefined {
  const { white, black, casual } = gameRatings(g);
  if (!white || !black || casual) return undefined;
  const isWhite = g.player_side === 'white';
  return {
    white: isWhite, score: scoreOf(g), rating: isWhite ? white : black, opponent: isWhite ? black : white,
  };
}

type Looked = LookedGame & { row: Row };
interface OwnRecord extends PlayRecord {
  games: (PlayedGame & { row: Row })[];
  looked: Looked[];
}

/** Who resigned while the game could still be saved, from how the Player stood at the end of it. */
export function gaveUp(g: Row, ended: number | undefined): Pick<LookedGame, 'gaveUp'> {
  if (ended === undefined || !resignedOrMated(g)) return {};
  const own = scoreOf(g) === 0;
  return couldBeSaved(own ? ended : -ended) ? { gaveUp: own ? 'own' : 'theirs' } : {};
}

/** Which of the newest `most` games the Engine has looked through, newest first. */
function lookedGames(db: Db, rows: readonly Row[], most = LOOK_GAMES): Looked[] {
  const kept = keptTurns(db);
  return rows.slice(0, most).flatMap((row) => {
    const t = kept.get(row.id);
    return t ? [{ row, at: Date.parse(row.played_at), score: scoreOf(row), onTime: lostOnTime(row), ...gaveUp(row, t.ended), turns: t.turns, ideas: t.ideas }] : [];
  });
}

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

/**
 * The games whose moves can be held against other players': what is typical was measured on games slower than bullet.
 * Somebody normal in rapid leaves twice as many pieces in a night of bullet, and was told that this is their weakness.
 */
const comparable = (looked: readonly Looked[]): Looked[] => looked.filter(({ row }) => speedOf(row) !== 'bullet');

/**
 * The rating is the one the Player had in the games that are counted, not the one they have now: after
 * climbing from 900 to 1500, their older games would look weak beside 1500, and somebody who plays rapid
 * isn't as strong as their old blitz rating.
 */
function recordOf(db: Db, rows: readonly Row[], all: readonly Looked[]): OwnRecord {
  const looked = comparable(all);
  const games = rows.filter((g) => speedOf(g) !== 'bullet').slice(0, LOOK_GAMES).flatMap((g) => { const p = played(g); return p ? [{ ...p, ...clocksIn(g), row: g }] : []; });
  const then = looked.flatMap(({ row }) => {
    const { site, pool, [row.player_side]: rating } = gameRatings(row);
    return (rating && maiaRating({ rating, site, pool })) || [];
  });
  return { games, looked, rating: mean(then) ?? knownPlayerMaiaRating(db) ?? mean(games.slice(0, 20).map((g) => g.rating)) ?? DEFAULT_RATING };
}

/** A game's clock never changes, and reading hundreds of them takes a while. */
const times = new Map<string, ReturnType<typeof gameTimes>>();
export function timesOf({ pgn }: Pick<Row, 'pgn'>): ReturnType<typeof gameTimes> {
  if (!times.has(pgn)) times.set(pgn, gameTimes(pgn));
  return times.get(pgn);
}

/** Whether one side lost because they had too little time, not by leaving the game while they still had plenty. */
function timeRanOut(g: Row): boolean {
  const score = scoreOf(g);
  return score !== 0.5 && ranOut(pgnHeaders(g.pgn).Termination, timesOf(g), score ? otherSide(g.player_side) : g.player_side);
}

/** Whether the Player lost because their time ran out. */
export const lostOnTime = (g: Row): boolean => scoreOf(g) === 0 && timeRanOut(g);

/** Whether the Player stood winning around their last move. Moves in a decided game aren't kept, so where the last one is missing, the one before it says which way it was decided. */
function endedWinning({ row, turns }: Looked): boolean {
  const last = turns.at(-1);
  if (!last) return false;
  const after = last.before - last.loss;
  const plies = row.moves.split(' ').length;
  return last.ply < plies - 1 ? after > 0 : [last.before, after].every((chances) => standing(chances) === 'winning');
}

/** Losses are counted in `timed`, the games that the numbers beside them are from, looked through or not: counted in others, they didn't add up. */
function clockIn(timed: readonly Row[], looked: readonly Looked[]): PlayerClock {
  const kinds = new Map<string, ClockRecord>();
  const kindOf = (row: Row): ClockRecord | undefined => {
    const { site, pool } = gameRatings(row);
    if (!site || !pool) return undefined;
    const name = ratingName({ site, pool });
    const of = kinds.get(name) ?? { name, looked: 0, lost: 0, onTime: 0, winning: 0 };
    kinds.set(name, of);
    return of;
  };
  const seen = new Map(looked.map((g) => [g.row.id, g]));
  const moves = { of: 0, quick: 0 };
  const mistakes = { of: 0, quick: 0 };
  for (const { row, turns } of looked) {
    const kind = kindOf(row);
    if (kind) kind.looked++;
    const clock = timesOf(row);
    for (const { ply, loss } of turns) {
      const time = clock?.moves[ply - 1];
      if (!time || time.left < PLENTY) continue;
      for (const count of loss >= GRADE_THRESHOLDS.Mistake ? [moves, mistakes] : [moves]) {
        count.of++;
        count.quick += Number(isQuick(time));
      }
    }
  }
  for (const row of timed.filter((g) => scoreOf(g) === 0)) {
    const of = kindOf(row);
    if (!of) continue;
    of.lost++;
    if (!lostOnTime(row)) continue;
    of.onTime++;
    const game = seen.get(row.id);
    of.winning = game && of.winning !== undefined ? of.winning + Number(endedWinning(game)) : undefined;
  }
  return { kinds: [...kinds.values()].sort((a, b) => b.looked - a.looked), moves, mistakes };
}

/** How many of the games behind a number are linked. */
const LAST = 3;

/** The last move of such a start of a game, as a scoresheet writes it. Playing dozens of games through takes a while, and their moves never change. */
const labels = new Map<string, string>();
function labelOf(startFen: string, moves: readonly string[]): string {
  const key = `${startFen} ${moves.join(' ')}`;
  if (!labels.has(key)) {
    const { fenBefore, san } = playLine(startFen, moves).at(-1)!;
    labels.set(key, moveLabel(fenBefore, san));
  }
  return labels.get(key)!;
}

/** The newest of the games behind a number, each with the move to look at: the game's last one where none is named. */
const lastSeen = (behind: readonly { game: { row: Row }; ply?: number }[]): Seen[] => behind.filter(({ game }) => game.row.moves).slice(0, LAST).map(({ game: { row }, ply }) => {
  const moves = row.moves.split(' ').slice(0, ply);
  return { gameId: row.id, ply: moves.length, playedAt: row.played_at, move: labelOf(row.start_fen, moves) };
});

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
    clock: clockIn([...record.games.map((g) => g.row), ...rows.slice(0, LOOK_GAMES).filter((g) => speedOf(g) === 'bullet' && played(g))], looked),
    looking: looking ? { done: looked.length, total: Math.min(rows.length, LOOK_GAMES) } : null,
    traits: traitsOf(record, comparable(lookedGames(db, rows, RESULT_GAMES))).map((t) => ({ ...t, again: againFor(t), last: lastSeen(gamesBehind(t.topic, record, t.mostly)) })),
    repeats: known.map((r) => ({ ...r, tryIt: due.some((d) => d.position === r.position) })),
    ideas: ideaRecords(record.looked.toReversed().flatMap((g) => g.ideas), record.rating).map((i) => ({ ...i, again: missed(i.idea), last: lastSeen(record.looked.flatMap((game) => { const ply = missedIn(i.idea, game); return ply ? [{ game, ply }] : []; })) })),
  };

  function againFor({ topic, mostly }: Pick<Trait, 'topic' | 'mostly'>): string | null {
    if (topic === 'time' || topic === 'resigning') return null;
    if (topic === 'free' || topic === 'mates') return missed(CHANCES[topic]);
    const wrong = (of: (t: Turn) => boolean) => again((g, ply) => g.turns.some((t) => t.ply === ply && wentWrong(topic, t) && of(t)));
    return (mostly ? wrong((t) => t.left === mostly) : null) ?? wrong(() => true);
  }
}

// ---------- For the Coach ----------

/** Everything counted about the Player, for a question about themselves. */
export const everythingAbout = (app: AppContext): string[] => pictureLines(pictureOf(app), ratingStories(app.db));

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
  const record = recordOf(db, rows, looked);
  const records = ideaRecords(record.looked.toReversed().flatMap((g) => g.ideas), record.rating).filter((r) => ideas.includes(r.idea) && r.chances.length >= CHANCES_BESIDE_A_MOVE);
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
    const wrong = visits.filter((v) => v.wrong).toReversed();
    const [last] = wrong as [typeof wrong[number]];
    const to = (v: QuickVisit) => v.row.moves.split(' ').slice(0, v.ply);
    // By the move, as the same position can come up a move later.
    const times = new Map<string, QuickVisit[]>();
    for (const v of wrong) times.set(v.uci, [...(times.get(v.uci) ?? []), v]);
    return [{
      cost: wrong.reduce((sum, v) => sum + v.loss, 0),
      position: last.position, state, opening: openingName(to(last), last.row.start_fen === INITIAL_FEN ? undefined : last.row.start_fen),
      moves: [...times.values()].sort((a, b) => b.length - a.length).map((of) => ({ move: labelOf(of[0]!.row.start_fen, to(of[0]!)), times: of.length })),
      times: visits.length, wrong: wrong.length, since: visits.length - 1 - visits.indexOf(last),
      last: lastSeen(wrong.map((v) => ({ game: v, ply: v.ply }))),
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
  const checked = checkedMoves(app.db);
  const unchecked = !failed.get(app)?.has(CHECKING) && returning(lookedGames(app.db, rows)).some((visits) => visits.some((v) => !checked.has(`${v.position} ${v.uci}`)));
  if ((nextToLook(app, rows) === undefined && !unchecked) || app.stopping.aborted) return false;
  running.set(app, look(app).finally(() => {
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

/** The newest game that wasn't looked through yet. Asked again after each game: the past year comes in meanwhile, oldest first. */
function nextToLook(app: AppContext, rows: readonly Row[]): number | undefined {
  const known = new Set(all<{ game_id: number }>(app.db, 'SELECT game_id FROM game_turns WHERE ideas IS NOT NULL').map((r) => r.game_id));
  return rows.slice(0, LOOK_GAMES).find((g) => !known.has(g.id) && !failed.get(app)?.has(g.id))?.id;
}

async function look(app: AppContext): Promise<void> {
  const attempt = async (id: number, what: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (err) {
      if (app.stopping.aborted) return;
      failed.set(app, (failed.get(app) ?? new Set()).add(id));
      app.log(`Player picture, ${what}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  // Stopping closes the database, so nothing is read after it.
  for (let i = 1; !app.stopping.aborted; i++) {
    // Not until all of Second chances' games are done: they take twenty seconds each and these two, and on the first evening
    // and after an evening of new games neither the Player Profile nor the Coach could say anything for a quarter of an hour.
    await chancesFirst(app);
    if (app.stopping.aborted) return;
    const id = nextToLook(app, ownRows(app.db));
    if (id === undefined) break;
    await attempt(id, `game ${id}`, async () => {
      const game = getGame(app.db, id);
      const swept = await app.desktopEngine.sweep(game.moves, game.startFen, app.stopping, undefined, 'picture');
      if (sideOf(app.db, id) === game.playerSide) keepTurns(app.db, id, swept, game.playerSide);
    });
    if (i % CHECK_EVERY === 0) await attempt(CHECKING, 'positions that came back', () => checkReturning(app));
    if (i % TELL_EVERY === 0) app.broadcast({ kind: 'player-picture' });
  }
  if (!app.stopping.aborted) await attempt(CHECKING, 'positions that came back', () => checkReturning(app));
}

/** Resolves when no game is being looked through, for tests and coachctl. */
export function lookIdle(app: AppContext): Promise<void> {
  return running.get(app) ?? Promise.resolve();
}
