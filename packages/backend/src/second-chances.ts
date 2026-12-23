// Second chances (ADR 0016): the desktop looks through the Player's recent games for their Mistakes
// and Blunders with the Engine alone, and offers those positions again until the Player finds a
// sound move at the first try on several days. No Coach call, no upload, no diagnosis.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { legalMoves, playLine, positionKey } from '@chess-coach/shared/chess';
import { lineOutcome, readLine, worthSaying } from '@chess-coach/shared/coach/explain';
import { isBadGrade, isSoundGrade, negateScore } from '@chess-coach/shared/grader';
import { betterOptions, isDecided } from '@chess-coach/shared/key-moments';
import type { GameDetail, GameSummary, PlayerProfile, RequestMap, SecondChance, SecondChanceAnswer, SecondChances } from '@chess-coach/shared/protocol';
import { daysUntil, isOpen, MIN_REACH, mistakeTrend, NEW_PER_DAY, practiceDay, schedule, suspects, worth, type Answered, type GameCount, type Schedule, type Try } from '@chess-coach/shared/second-chance';
import { whyFails, whyWorks, winsLater } from '@chess-coach/shared/second-chance-why';
import { iso } from './clock.ts';
import { all, one, transaction, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { gamePitch, gameRatings, ownersGame } from './game-pitch.ts';
import { getGame, listGames } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { getProfile } from './profile.ts';
import { getReview } from './reviews.ts';
import { DEFAULT_RATING } from './tempting-moves/port.ts';

/** How many of the Player's newest games are looked through: two halves to compare (mistakeTrend). */
export const SCAN_GAMES = 40;
/** How far down the game list to look for the Player's own games. */
const LIST_LIMIT = 200;
/** How long a game the Engine couldn't look through is left alone before the next attempt. */
const RETRY_AFTER = 10 * 60_000;

interface Row {
  game_id: number;
  ply: number;
  position: string;
  win_loss: number;
  reach: number | null;
  data: string;
  /** The game itself: one imported from two places is still one game. */
  same: string;
}

/** The rows of a position, or all of them, newest game first. */
const ROWS = (where = '') => `SELECT c.*, g.start_fen || g.moves || g.date_known || substr(g.played_at, 1, 10) AS same
  FROM second_chances c JOIN games g ON g.id = c.game_id ${where} ORDER BY g.played_at DESC, g.id DESC`;

/** A position with every game the Player went wrong in it, newest game first. */
interface Entry {
  position: string;
  rows: Row[];
  tries: Try[];
  plan: Schedule;
}

/** The sample game and a friend's games aren't the Player's to fix. */
const isOwn = (profile: PlayerProfile, g: GameSummary) => g.source !== 'sample' && ownersGame(profile, g);

/** The Player's own newest games. */
function ownGames(db: Db) {
  const profile = getProfile(db);
  const copies = copiesOf(db);
  return listGames(db, 0, LIST_LIMIT).filter((g) => isOwn(profile, g) && !copies.has(g.id)).slice(0, SCAN_GAMES);
}

/** Games that are in the list twice, from two sources: all but the first copy, so none counts double. */
function copiesOf(db: Db): Set<number> {
  const copies = all<{ id: number }>(db, `SELECT g.id FROM games g JOIN (
      SELECT MIN(id) AS first, start_fen, moves, player_side, substr(played_at, 1, 10) AS day FROM games
      WHERE date_known = 1 AND source <> 'sample' GROUP BY start_fen, moves, player_side, day HAVING COUNT(DISTINCT source) > 1
    ) k ON k.moves = g.moves AND k.start_fen = g.start_fen AND k.player_side = g.player_side AND k.day = substr(g.played_at, 1, 10)
    WHERE g.id <> k.first AND g.date_known = 1 AND g.source <> 'sample'`);
  return new Set(copies.map((r) => r.id));
}

function triesOf(db: Db): Map<string, Try[]> {
  const out = new Map<string, Try[]>();
  for (const t of all<{ position: string; at: string; grade: string | null; first: number }>(db, 'SELECT position, at, grade, first FROM chance_tries ORDER BY id')) {
    const tries = out.get(t.position) ?? [];
    tries.push({ at: Date.parse(t.at), first: t.first === 1, sound: t.grade === 'Best' || t.grade === 'Good', shown: t.grade === null });
    out.set(t.position, tries);
  }
  return out;
}

function entries(db: Db, games: ReadonlySet<number>): Entry[] {
  const tries = triesOf(db);
  const byPosition = new Map<string, Entry>();
  for (const row of all<Row>(db, ROWS())) {
    const known = byPosition.get(row.position);
    const mine = tries.get(row.position) ?? [];
    // An older game still brings back what the Player already started on, but nothing new.
    if (!games.has(row.game_id) && !mine.length) continue;
    if (known) known.rows.push(row);
    else byPosition.set(row.position, { position: row.position, rows: [row], tries: mine, plan: schedule(mine) });
  }
  return [...byPosition.values()];
}

const value = (e: Entry) => Math.max(...e.rows.map((r) => worth(r.win_loss, r.reach)));
const times = (e: Entry) => new Set(e.rows.map((r) => r.same)).size;

/** Too hard for nearly every player of the Player's strength: the Review can explain it instead. */
const inReach = (e: Entry) => e.rows.some((r) => (r.reach ?? 1) >= MIN_REACH);

/** The positions of one game worth trying before its Review: at most a day's share, in the order of the game. */
function fromGame(db: Db, gameId: number): Entry[] {
  return entries(db, new Set([gameId]))
    .flatMap((e) => {
      const row = e.rows.find((r) => r.game_id === gameId);
      // Shown as this game's position, however often the Player went wrong there.
      return row && inReach(e) ? [{ ...e, rows: [row, ...e.rows.filter((r) => r !== row)] }] : [];
    })
    .sort((a, b) => value(b) - value(a))
    .slice(0, NEW_PER_DAY)
    .sort((a, b) => a.rows[0]!.ply - b.rows[0]!.ply);
}

export function nextChance(app: AppContext, { more = false, gameId, position }: RequestMap['chances.next']['req']): SecondChances {
  const { db, clock } = app;
  const only = gameId === undefined ? null : getGame(db, gameId);
  const games = !only ? ownGames(db) : isOwn(getProfile(db), only) ? [only] : [];
  const scan = scanSoon(app, games.map((g) => g.id), !!only);
  const now = clock.now().getTime();
  const known = !only ? entries(db, new Set(games.map((g) => g.id))) : games.length ? fromGame(db, only.id) : [];
  const due = known.filter((e) => e.plan.due !== null && e.plan.due <= now).sort((a, b) => a.plan.due! - b.plan.due! || value(b) - value(a));
  // Going wrong twice in one position is rare and certain, so it comes first (ADR 0016).
  const fresh = known
    .filter((e) => !e.tries.length && inReach(e))
    .sort((a, b) => (only ? 0 : times(b) - times(a) || value(b) - value(a)));
  const newToday = known.filter((e) => e.tries[0]?.first && e.tries[0].at >= practiceDay(now)).length;
  // Left after a wrong move: still the Player's to put right, today.
  const open = known.find((e) => isOpen(e.tries, now));
  const asked = position === undefined ? undefined : [...due, ...fresh].find((e) => e.position === position);
  const next = asked ?? open ?? (only ? fresh[0] : due[0] ?? (more || newToday < NEW_PER_DAY ? fresh[0] : undefined));
  const today = known.flatMap((e) => e.tries.filter((t) => t.first && t.at >= practiceDay(now)));
  const waiting = known.flatMap((e) => (e.plan.due !== null && e.plan.due > now ? [e.plan.due] : []));
  const counts = new Map(all<{ game_id: number } & GameCount>(db, 'SELECT game_id, decisions, mistakes FROM game_scans').map((r) => [r.game_id, r]));
  return {
    chance: next ? chanceOf(db, next) : null,
    due: due.length + (open ? 1 : 0),
    fresh: fresh.length,
    newToday,
    today: { tried: today.length, found: today.filter((t) => t.sound).length },
    fixed: known.filter((e) => e.plan.fixed).length,
    backIn: waiting.length ? daysUntil(Math.min(...waiting), now) : null,
    scan,
    rate: mistakeTrend(games.flatMap((g) => counts.get(g.id) ?? [])),
    answered: answered(known, new Set(games.map((g) => g.id))),
  };
}

/** How many of these games' mistakes the Engine answers with a check, or with a capture that isn't only taking back. */
function answered(known: readonly Entry[], games: ReadonlySet<number>): Answered {
  const rows = known.flatMap((e) => e.rows.filter((r) => games.has(r.game_id)));
  return { mistakes: rows.length, forcing: rows.filter((r) => isForcing(JSON.parse(r.data) as GradedMove & { replies: string[] })).length };
}

function isForcing({ san, uci, fenAfter, replies }: GradedMove & { replies: string[] }): boolean {
  const reply = replies[0] && playLine(fenAfter, [replies[0]])[0];
  if (!reply) return false;
  const takesBack = san.includes('x') && reply.uci.slice(2, 4) === uci.slice(2, 4);
  return /[+#]/.test(reply.san) || (reply.san.includes('x') && !takesBack);
}

/**
 * The Player read in a game's Review what they should have played: finding it today would prove
 * nothing, so the position waits until tomorrow, like one they asked to be shown here.
 */
export function chanceSeen({ db, clock }: AppContext, gameId: number, ply: number): void {
  const game = getGame(db, gameId);
  const move = getReview(db, gameId)?.moves[ply - 1];
  if (!move || move.side !== game.playerSide || !isBadGrade(move.grade) || !isOwn(getProfile(db), game)) return;
  const position = positionKey(move.fenBefore);
  const tries = triesOf(db).get(position) ?? [];
  const plan = schedule(tries);
  const now = clock.now().getTime();
  // Already waiting for another day, or no longer coming back: reading it again changes nothing.
  if (plan.fixed || (plan.due !== null && plan.due > now && !isOpen(tries, now))) return;
  db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated) VALUES (?, ?, NULL, NULL, 0, 0)').run(position, iso(clock));
}

function chanceOf(db: Db, e: Entry): SecondChance {
  const { game_id, ply } = e.rows[0]!;
  const game = getGame(db, game_id);
  return {
    position: e.position,
    gameId: game.id,
    ply,
    playerSide: game.playerSide,
    startFen: game.startFen,
    moves: game.moves.slice(0, ply - 1),
    opponent: game.opponent,
    opening: game.opening,
    date: game.date,
    games: times(e),
    tried: e.tries.filter((t) => t.first).length,
  };
}

/** The saved move and the Engine's line after it, without the candidates, which would give the answer away. */
function saved(m: GradedMove): { move: GradedMove; replies: string[] } {
  return { move: { ...m, candidates: [] }, replies: m.candidates.find((c) => c.uci === m.uci)?.pv.slice(1) ?? [] };
}

/** The Coach has already explained this move in the game's Review: that says more than the facts alone. */
function explained(db: Db, gameId: number, ply: number): { explained?: string } {
  const text = getReview(db, gameId)?.moments.find((m) => m.ply === ply)?.explanation;
  return text ? { explained: text } : {};
}

/** What the best move in the position wins, by the Engine's line. */
function chanceIn(m: GradedMove): SecondChanceAnswer['chance'] {
  const best = m.candidates[0]!;
  const outcome = lineOutcome(m.side, readLine(m.fenBefore, best.pv), best.score);
  if (outcome.gain <= 0 || !worthSaying(outcome, m.fenBefore, best.score)) return winsLater(m.fenBefore, best) ? 'material' : null;
  return outcome.mate ? 'mate' : 'material';
}

export async function answerChance(app: AppContext, { position, uci }: { position: string; uci: string | null }, signal: AbortSignal): Promise<SecondChanceAnswer> {
  const { db, clock, desktopEngine } = app;
  if (typeof position !== 'string' || (uci !== null && typeof uci !== 'string')) throw new AppError('bad-request', 'That is not a move.');
  const rows = all<Row>(db, ROWS('WHERE c.position = ?'), position);
  const row = rows[0];
  if (!row) throw new AppError('not-found', 'That position is no longer in your second chances.');
  const mistakes = rows.map((r) => JSON.parse(r.data) as GradedMove & { replies: string[] });
  // The same position can hold two different mistakes, from two games.
  const mistake = mistakes.find((m) => m.uci === uci) ?? mistakes[0]!;
  const from = rows[mistakes.indexOf(mistake)]!;
  let answer: { move: GradedMove; replies: string[] } | null = null;
  if (uci !== null) {
    const { move, replies } = uci === mistake.uci
      ? { move: mistake, replies: mistake.replies }
      : await desktopEngine.grade(mistake.fenBefore, uci, row.ply, signal).then((g) => ({ move: g.move, replies: g.replies[0]?.pv ?? [] }));
    answer = { move: { ...move, candidates: [] }, replies };
  }
  const sound = !!answer && isSoundGrade(answer.move.grade);
  // The reasons beyond the first moves take a few one-line searches, a fraction of what grading the move took.
  const analyse = (fen: string, multiPv?: number) => desktopEngine.analyse(fen, multiPv, signal);
  const best = mistake.candidates[0]!;
  const fails = (m: GradedMove, replies: string[]) => whyFails(analyse, mistake.fenBefore, m.uci, { pv: replies, score: negateScore(m.playedScore) }, best);
  const works = (m: GradedMove, replies: string[]) => whyWorks(analyse, mistake.fenBefore, { pv: [m.uci, ...replies], score: m.playedScore });
  const further = !answer ? {} : await (sound ? works : fails)(answer.move, answer.replies);
  const over = sound || uci === null ? { game: await fails(mistake, mistake.replies), best: await whyWorks(analyse, mistake.fenBefore, best) } : null;
  const repeated = answer?.move.uci === mistake.uci;
  const before = triesOf(db).get(position) ?? [];
  const plan = schedule(before);
  const now = clock.now().getTime();
  // Tried again before it came back: the Player has just seen how it goes, so it proves nothing.
  const first = !before.length || (plan.due !== null && plan.due <= now);
  db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated) VALUES (?, ?, ?, ?, ?, ?)')
    .run(position, iso(clock), answer?.move.uci ?? null, answer?.move.grade ?? null, first ? 1 : 0, repeated ? 1 : 0);
  const after = schedule([...before, { at: now, first, sound }]);
  return {
    move: answer?.move ?? null,
    replies: answer?.replies ?? [],
    sound,
    repeated,
    chance: chanceIn(mistake),
    further,
    solution: over
      ? {
          game: { ...saved(mistake), replies: mistake.replies, further: over.game },
          ...explained(db, from.game_id, from.ply),
          best: best.pv,
          bestScore: best.score,
          bestFurther: over.best,
          alsoSound: betterOptions(mistake).slice(1).map((o) => o.uci),
          fixed: after.fixed,
          backIn: after.due === null ? null : daysUntil(after.due, now),
        }
      : null,
  };
}

// ---------- Looking through games ----------

const running = new WeakMap<AppContext, Promise<void>>();
/** When looking through a game last failed, by game. */
const failures = new WeakMap<AppContext, Map<number, number>>();

/** The games waiting to be looked through, the one being looked through among them. */
const queues = new WeakMap<AppContext, number[]>();

/**
 * Looks through the games not seen yet, and says how far that is. A game the Player is waiting for
 * goes `first`: the others may take minutes.
 */
function scanSoon(app: AppContext, ids: readonly number[], first = false): SecondChances['scan'] {
  const seen = new Set(all<{ game_id: number }>(app.db, 'SELECT game_id FROM game_scans').map((r) => r.game_id));
  const now = app.clock.now().getTime();
  const failed = new Set([...(failures.get(app) ?? [])].flatMap(([id, at]) => (now - at < RETRY_AFTER ? [id] : [])));
  const unseen = ids.filter((id) => !seen.has(id));
  const left = unseen.filter((id) => !failed.has(id));
  const queue = queues.get(app) ?? [];
  queues.set(app, first ? [...left, ...queue.filter((id) => !left.includes(id))] : [...queue, ...left.filter((id) => !queue.includes(id))]);
  if (left.length && !running.has(app) && !app.stopping.aborted) {
    const work = scanGames(app).finally(() => running.delete(app));
    running.set(app, work);
  }
  return { done: ids.length - unseen.length, total: ids.length, running: running.has(app) && (!first || left.length > 0), failed: unseen.length - left.length };
}

/** Resolves when no game is being looked through, for tests and coachctl. */
export function scanIdle(app: AppContext): Promise<void> {
  return running.get(app) ?? Promise.resolve();
}

async function scanGames(app: AppContext): Promise<void> {
  const done = (id: number) => queues.set(app, queues.get(app)!.filter((x) => x !== id));
  for (let id = queues.get(app)?.[0]; id !== undefined; done(id), id = queues.get(app)?.[0]) {
    if (app.stopping.aborted) return;
    // Deleted since the list was read, or its side changed while the Engine worked: see `scanGame`.
    if (!one(app.db, 'SELECT 1 FROM games WHERE id = ?', id)) continue;
    try {
      await scanGame(app, getGame(app.db, id));
    } catch (err) {
      if (app.stopping.aborted) return;
      // One game the Engine can't get through doesn't hold up the others.
      const failed = failures.get(app) ?? new Map<number, number>();
      failures.set(app, failed.set(id, app.clock.now().getTime()));
      app.log(`Second chances, game ${id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

/**
 * One game: a quick pass finds where the Player may have gone wrong, then only those moves get the
 * search a Review would give them. One search at a time, so what the Player
 * asks for takes turns with single positions, never with a whole game.
 */
async function scanGame(app: AppContext, game: GameDetail): Promise<void> {
  const { db, clock, desktopEngine, stopping } = app;
  const swept = await desktopEngine.sweep(game.moves, game.startFen, stopping);
  const found: { move: GradedMove; replies: string[]; reach: number | null }[] = [];
  for (const m of suspects(swept, game.playerSide)) {
    if (legalMoves(m.fenBefore).length < 2) continue;
    const { move, replies } = await desktopEngine.grade(m.fenBefore, m.uci, m.ply, stopping);
    if (!isBadGrade(move.grade) || isDecided(move)) continue;
    found.push({ move, replies: replies[0]?.pv ?? [], reach: await reachOf(app, game, move) });
  }
  const decisions = swept.filter((m) => m.side === game.playerSide && !isDecided(m)).length;
  transaction(db, () => {
    const now = one<{ player_side: string }>(db, 'SELECT player_side FROM games WHERE id = ?', game.id);
    if (now?.player_side !== game.playerSide) return;
    db.prepare('INSERT OR REPLACE INTO game_scans (game_id, scanned_at, decisions, mistakes) VALUES (?, ?, ?, ?)').run(game.id, iso(clock), decisions, found.length);
    const put = db.prepare('INSERT OR REPLACE INTO second_chances (game_id, ply, position, win_loss, reach, data) VALUES (?, ?, ?, ?, ?, ?)');
    for (const { move, replies, reach } of found) put.run(game.id, move.ply, positionKey(move.fenBefore), move.winLoss, reach, JSON.stringify({ ...move, replies }));
  });
}

/** How often players at the Player's rating find a sound move here, by Maia-3 on this desktop; null without it. */
async function reachOf(app: AppContext, game: GameDetail, move: GradedMove): Promise<number | null> {
  const { maia } = gamePitch(app.db, game);
  const rating = maia.rating ?? gameRatings(game)[game.playerSide] ?? DEFAULT_RATING;
  const guess = await app.temptingMoves.suggestMaia({
    startFen: game.startFen, moves: game.moves.slice(0, move.ply - 1), rating, opponentRating: maia.opponentRating ?? rating, signal: app.stopping,
  });
  if (!guess?.probabilities) return null;
  const sound = [move.candidates[0]!.uci, ...betterOptions(move).map((o) => o.uci)];
  return [...new Set(sound)].reduce((sum, uci) => sum + (guess.probabilities!.get(uci) ?? 0), 0);
}
