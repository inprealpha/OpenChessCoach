// Second chances: the desktop looks through the Player's recent games for their Mistakes
// and Blunders with the Engine alone, and offers those positions again until the Player finds a
// sound move at the first try on several days. No Coach call, no upload, no diagnosis.
import { randomInt } from 'node:crypto';
import { candidatesFrom, gradeFromAnalyses, type GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, isValidFen, legalMoves, playLine, playUci, positionKey, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import { isPlain as appSaysItAll } from '@chess-coach/shared/own-move';
import { chanceIn, repliesTo, type SoundPoint } from '@chess-coach/shared/second-chance-why';
import { lineOutcome, readLine } from '@chess-coach/shared/coach/explain';
import { answerTo, expecting, mistakeFor, NO_REASONS, reasonsFor, type Held, type KnownMistake, type TriedMove } from '@chess-coach/shared/chance-answer';
import type { Score, Waiting as Whose } from '@chess-coach/shared/engine';
import { isBadGrade, isSoundGrade, negateScore, winningChances } from '@chess-coach/shared/grader';
import { isDecided, soundOptions } from '@chess-coach/shared/key-moments';
import { RARE_MOVE } from '@chess-coach/shared/how-common';
import { gameTimes } from '@chess-coach/shared/move-times';
import { inLanes } from '@chess-coach/shared/lanes';
import { RATING_FOR_LEVEL } from '@chess-coach/shared/opponent';
import type { AnsweredMove, GameDetail, GameSummary, KeptChances, LoggedTry, Look, PlayerProfile, RequestMap, SecondChance, SecondChanceAnswer, SecondChances } from '@chess-coach/shared/protocol';
import { asksReply, CHANCE_RULES, chooseToday, COMPARES_BELOW, DANGER, freshFor, isFirst, isSameTry, judgedTry, judgedWrong, losesSomething, MIN_REACH, misjudgedBefore, NEXT_GOES_WRONG, PER_DAY, practiceDay, planOf, schedule, settle, readingCounts, suspects, tookAsMuch, worth, type Waiting } from '@chess-coach/shared/second-chance';
import { iso } from './clock.ts';
import { all, getMeta, one, setMeta, transaction, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { ownersGame } from './game-record.ts';
import { getGame, listGames } from './games.ts';
import type { AppContext, RequestContext } from './handlers/index.ts';
import { guessAt, shareWrong } from './how-common.ts';
import { answerSeen, goodAnswers } from './looks.ts';
import type { OtherPosition } from './new-positions.ts';
import { getProfile } from './profile.ts';
import { LATELY_GAMES } from './lately.ts';
import { getReview } from './reviews.ts';
import { knownPlayerMaiaRating } from './tempting-moves/rating.ts';
import { endFor } from '@chess-coach/shared/resigning';
import type { Left } from '@chess-coach/shared/traits';
import { endKept, keepTurns, leftBehind } from './turns.ts';
import { leftAgain } from './work.ts';

/** How many of the Player's newest games are looked through. */
export const SCAN_GAMES = 40;
/** How far down the game list to look for the Player's own games. */
const LIST_LIMIT = 200;
/** How long a game the Engine couldn't look through is left alone before the next attempt. */
const RETRY_AFTER = 10 * 60_000;
/** The most positions one game gives that the Player held. */
const HELD_PER_GAME = 2;
/** Moves played from memory say little about how a Player decides. */
const HELD_FROM_PLY = 11;
/** How many days of new positions a device keeps for when it can't reach this desktop. */
const KEPT_DAYS = 7;
/** Other people's positions beside them. */
const KEPT_OTHERS = 3 * KEPT_DAYS;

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

/**
 * The rows of a position, or all of them, newest game first. A position that came up more than once in a game counts as the
 * first time: later, a move that loses can be the best one because it repeats the position a third time.
 */
const ROWS = (where = '1') => `SELECT c.*, g.start_fen || g.moves || g.date_known || substr(g.played_at, 1, 10) AS same
  FROM second_chances c JOIN games g ON g.id = c.game_id
  WHERE ${where} AND NOT EXISTS (SELECT 1 FROM second_chances e WHERE e.game_id = c.game_id AND e.ply < c.ply AND e.position = c.position)
  ORDER BY g.played_at DESC, g.id DESC`;

/** A position with every game the Player went wrong in it, newest game first. */
interface Entry extends Waiting {
  rows: Row[];
  tries: LoggedTry[];
}

const mistakeIn = (row: Row) => JSON.parse(row.data) as KnownMistake;
/** What `kindOf` said, by a row's data: it plays the Engine's line through, and every request asks about every position. */
const kinds = new Map<string, Kind>();
function kindIn({ data }: Row): Kind {
  const known = kinds.get(data) ?? kindOf(JSON.parse(data) as KnownMistake);
  kinds.set(data, known);
  return known;
}
const heldIn = (row: Row) => mistakeIn(row).held;
/** Held once and gone wrong in another time: it is a mistake to put right. */
const isHeld = (rows: readonly Row[]) => rows.length > 0 && rows.every(heldIn);

/** The sample game and a friend's games aren't the Player's to fix. */
export const isOwn = (profile: PlayerProfile, g: GameSummary) => g.source !== 'sample' && ownersGame(profile, g);

/** The Player's own newest games. */
function ownGames(db: Db, most = SCAN_GAMES) {
  const profile = getProfile(db);
  const copies = copiesOf(db);
  return listGames(db, 0, LIST_LIMIT).filter((g) => isOwn(profile, g) && !copies.has(g.id)).slice(0, most);
}

/** Games that are in the list twice, from two sources: all but the first copy, so none counts double. */
export function copiesOf(db: Db): Set<number> {
  const copies = all<{ id: number }>(db, `SELECT g.id FROM games g JOIN (
      SELECT MIN(id) AS first, start_fen, moves, player_side, substr(played_at, 1, 10) AS day FROM games
      WHERE date_known = 1 AND source <> 'sample' GROUP BY start_fen, moves, player_side, day HAVING COUNT(DISTINCT source) > 1
    ) k ON k.moves = g.moves AND k.start_fen = g.start_fen AND k.player_side = g.player_side AND k.day = substr(g.played_at, 1, 10)
    WHERE g.id <> k.first AND g.date_known = 1 AND g.source <> 'sample'`);
  return new Set(copies.map((r) => r.id));
}

/** Every try by position, in the order they were made: one made away from the desktop arrives later. */
function triesOf(db: Db, which = 'level IS NULL'): Map<string, LoggedTry[]> {
  const out = new Map<string, LoggedTry[]>();
  for (const t of all<{ position: string; at: string; uci: string | null; grade: string | null; first: number }>(db, `SELECT position, at, uci, grade, first FROM chance_tries WHERE ${which} ORDER BY id`)) {
    const tries = out.get(t.position) ?? [];
    tries.push({ at: Date.parse(t.at), uci: t.uci, first: t.first === 1, sound: t.grade === 'Best' || t.grade === 'Good', shown: t.grade === null });
    out.set(t.position, tries);
  }
  return new Map([...out].map(([position, tries]) => [position, settle(tries)]));
}

/** The first try of each day at the Player's own positions, oldest first: the ones that say whether they knew it. `before`: they had tried it on an earlier day. `found`: the move that worked when they tried again after a wrong one, before anything was shown. */
export function firstTries(db: Db): Map<string, { at: number; sound: boolean; before: boolean; found?: string }[]> {
  return new Map([...triesOf(db)].map(([position, tries]) => {
    const first = tries.filter((t) => t.first && !t.shown);
    return [position, first.map((t, i) => {
      const again = tries.slice(tries.indexOf(t) + 1, i + 1 < first.length ? tries.indexOf(first[i + 1]!) : undefined);
      const end = again.findIndex((a) => a.sound || a.shown);
      const found = t.sound || !again[end]?.sound ? null : again[end].uci;
      return { at: t.at, sound: t.sound, before: i > 0, ...(found ? { found } : {}) };
    })];
  }));
}

/** Every position from `games`, and of older ones those the Player has begun with and `also`. */
function entries(db: Db, games: ReadonlySet<number>, also: ReadonlySet<string> = new Set()): Entry[] {
  const tries = triesOf(db);
  const byPosition = new Map<string, Row[]>();
  const newestFirst = all<Row>(db, ROWS());
  const played = [...new Set(newestFirst.map((r) => r.game_id))];
  for (const row of newestFirst) {
    const known = byPosition.get(row.position);
    // An older game still brings back what the Player already started on, but nothing new.
    if (!games.has(row.game_id) && !tries.has(row.position) && !also.has(row.position)) continue;
    if (known) known.push(row);
    else byPosition.set(row.position, [row]);
  }
  return [...byPosition].map(([position, all]) => {
    const held = isHeld(all);
    return { position, rows: held ? all : all.filter((r) => !heldIn(r)), held };
  }).map(({ position, rows, held }) => ({
    position,
    game: rows[0]!.game_id,
    ply: rows[0]!.ply,
    gamesSince: played.indexOf(rows[0]!.game_id),
    rows,
    held,
    mistake: () => mistakeIn(rows[0]!),
    tries: tries.get(position) ?? [],
    times: held ? 0 : new Set(rows.map((r) => r.same)).size,
    worth: Math.max(...rows.map((r) => worth(r.win_loss, r.reach, !held && kindIn(r) !== 'quiet'))),
    punished: !held && kindIn(rows[0]!) === 'punished',
    // Too hard for nearly every player of the Player's strength: the Review can explain it instead.
    inReach: rows.some((r) => (r.reach ?? 1) >= MIN_REACH),
  }));
}

/** One of other people's positions, or one the Player missed in a Lesson. */
interface Other extends Waiting {
  from: Pick<OtherPosition, 'moves' | 'known'> & { level?: number; startFen?: string };
  standsFor?: SecondChance['standsFor'];
  /** What a Player below COMPARES_BELOW is asked there, and once wrong about them, later too. */
  three?: AnsweredMove[] | undefined;
  tries: LoggedTry[];
}

/** Where this Player begins in each level of other people's positions, drawn by lot once. */
function othersStart(db: Db): number {
  const drawn = getMeta(db, 'others_start');
  if (drawn !== undefined) return Number(drawn);
  const start = randomInt(1_000_000);
  setMeta(db, 'others_start', String(start));
  return start;
}

/** Other people's positions: those tried today or coming back, and the next `count` near the Player's rating. */
function others(app: AppContext, count: number): Other[] {
  const { db, clock, newPositions } = app;
  const start = practiceDay(clock.now().getTime());
  const tries = triesOf(db, 'level IS NOT NULL');
  // One the Player had in a game of their own is theirs.
  const own = new Set(all<{ position: string }>(db, 'SELECT position FROM second_chances UNION SELECT position FROM stand_ins').map((r) => r.position));
  const rating = ratingOf(db);
  // One they were wrong about stays three moves to judge, and comes back, when their rating has risen past the line since.
  const threeOf = (p: OtherPosition, t: readonly LoggedTry[] = []) => (rating < COMPARES_BELOW || t.some(judgedWrong) ? p.three : undefined);
  const started = [...tries].flatMap(([position, t]) => (t.at(-1)!.at >= start || !schedule(t, true).done ? newPositions.get(position) ?? [] : []));
  const next = newPositions.near(rating, count, (p) => tries.has(p) || own.has(p), othersStart(db));
  return [...started, ...next].map((from) => ({
    position: from.position, from, three: threeOf(from, tries.get(from.position)), level: from.level, tries: tries.get(from.position) ?? [], game: from.game, ply: from.moves.length + 1, gamesSince: 0, times: 0, worth: 0, inReach: true,
  }));
}

/** The rating other people's positions are chosen for. */
const ratingOf = (db: Db) => knownPlayerMaiaRating(db) ?? RATING_FOR_LEVEL[getProfile(db).level];

/** So often in a row at the first try, on as many days, and the Player remembers the position: a third time says nothing about the next game. */
const KNOWN_BY_HEART = 2;

/**
 * The Player's own positions, with somebody else's in place of each that they know by heart and in which they had left
 * something to be taken. It leaves something the same way, and in three of ten the best move does so too, for something
 * bigger: whoever learnt only the rule goes wrong there. Which stands for which is settled once and kept.
 */
function withStandIns(app: AppContext, known: readonly Entry[], asked?: string): (Entry | Other)[] {
  const { db, newPositions } = app;
  const kept = new Map(all<{ position: string; stands_for: string }>(db, 'SELECT position, stands_for FROM stand_ins').map((r) => [r.stands_for, r.position]));
  let taken: Set<string> | undefined;
  const today = practiceDay(app.clock.now().getTime());
  const pick = (e: Entry): OtherPosition | undefined => {
    const how = leavesHow({ move: e.mistake!(), replies: e.mistake!().replies });
    if (!how) return undefined;
    // Not one they met in a game of their own or among the Safe moves.
    taken ??= new Set(all<{ position: string }>(db, 'SELECT position FROM second_chances UNION SELECT position FROM chance_tries UNION SELECT position FROM stand_ins').map((r) => r.position));
    const found = newPositions.trapNear(ratingOf(db), othersStart(db), (position, trap) => !taken!.has(position) && leavesHow(trap) === how);
    if (!found) return undefined;
    taken.add(found.position);
    db.prepare('INSERT INTO stand_ins (position, stands_for) VALUES (?, ?)').run(found.position, e.position);
    return found;
  };
  return known.map((e) => {
    const firsts = e.tries.filter((t) => t.first);
    const { due } = schedule(e.tries, e.held);
    // On the day itself it stays: with the other in its place, the day's five lost one that was tried, and a sixth was asked.
    if (e.held || e.position === asked || due === null || firsts.some((t) => t.at >= today) || firsts.length !== KNOWN_BY_HEART || !firsts.every((t) => t.sound)) return e;
    const position = kept.get(e.position);
    const from = position === undefined ? pick(e) : newPositions.get(position);
    if (!from) return e;
    return { position: from.position, from, standsFor: { level: from.level, due }, tries: triesOf(db).get(from.position) ?? [], game: from.game, ply: from.moves.length + 1, gamesSince: 0, times: 0, worth: 0, inReach: true };
  });
}

interface Miss {
  id: number;
  position: string;
  lesson: string;
  start_fen: string;
  moves: string;
  data: string;
}

/** What the Player missed in Lessons and has still to find. A position they also had in a game is asked from there. */
function missedInLessons({ db, clock }: AppContext): Other[] {
  const tries = triesOf(db);
  const start = practiceDay(clock.now().getTime());
  const rows = all<Miss>(db, 'SELECT * FROM lesson_misses WHERE position NOT IN (SELECT position FROM second_chances) ORDER BY id');
  return rows.map((row): Other => {
    const from = { moves: row.moves.split(' ').filter(Boolean), startFen: row.start_fen, known: JSON.parse(row.data) as KnownMistake };
    // A Lesson counts as one game: its next question often stands in the line shown after this one.
    const game = -rows.find((r) => r.lesson === row.lesson)!.id;
    return { position: row.position, from, lesson: row.lesson, mistake: () => from.known, tries: tries.get(row.position) ?? [], game, ply: from.moves.length + 1, gamesSince: 0, times: 0, worth: 0, inReach: true };
  }).filter((e) => !schedule(e.tries, true).done || e.tries.at(-1)!.at >= start);
}

/**
 * The Player's first move at a question of a Lesson. A Mistake or a Blunder there comes back on another
 * day. Any move leads on to the answer, so a question that is waiting to come back waits until tomorrow.
 */
export async function playedInLesson({ db, clock, desktopEngine, broadcast }: AppContext, { lessonId, startFen, moves, uci }: RequestMap['lessons.played']['req'], signal?: AbortSignal): Promise<void> {
  const before = isValidFen(startFen) && Array.isArray(moves) && /^[a-z0-9-]{2,64}$/.test(String(lessonId)) ? playLine(startFen, moves) : [];
  const fen = before.at(-1)?.fenAfter ?? startFen;
  if (before.length !== moves?.length || !playLine(fen, [uci]).length) throw new AppError('bad-request', 'That is not a move of a Lesson.');
  const position = positionKey(fen);
  const { move, replies } = await desktopEngine.grade(fen, uci, moves.length + 1, signal);
  if (isBadGrade(move.grade)) {
    const known: KnownMistake = { ...move, replies: replies[0]?.pv ?? [], lesson: lessonId };
    db.prepare('INSERT OR IGNORE INTO lesson_misses (position, lesson, start_fen, moves, data) VALUES (?, ?, ?, ?, ?)').run(position, lessonId, startFen, moves.join(' '), JSON.stringify(known));
  }
  const inGames = all<Row>(db, ROWS('c.position = ?'), position);
  if (!inGames.length && !one(db, 'SELECT 1 FROM lesson_misses WHERE position = ?', position)) return;
  const now = clock.now().getTime();
  if (!readingCounts(triesOf(db).get(position) ?? [], !inGames.length || isHeld(inGames), now)) return;
  answerSeen(db, fen, now);
  broadcast({ kind: 'chances' });
}

/**
 * The positions of one game worth trying before its Review: at most a day's share, the costliest first. Where the costliest of
 * all is too hard for nearly every player of the Player's strength, it comes last, once it is `sure` which that is: Players miss
 * the move that decided the game when nobody asks for it, but a first try there would almost always fail.
 */
function fromGame(db: Db, gameId: number, sure = true): Entry[] {
  // The Player saw the answer without a try, so these leave their places to others. They stay in the list: one may give away another.
  const onlySeen = (e: Entry) => e.tries.length > 0 && !e.tries.some((t) => t.first);
  const all = entries(db, new Set([gameId]))
    .filter((e) => !e.held)
    .flatMap((e) => {
      const row = e.rows.find((r) => r.game_id === gameId);
      // Shown as this game's position, however often the Player went wrong there.
      return row ? [{ ...e, rows: [row, ...e.rows.filter((r) => r !== row)] }] : [];
    })
    .sort((a, b) => b.worth - a.worth);
  const costliest = (of: readonly Entry[]) => of.toSorted((a, b) => b.rows[0]!.win_loss - a.rows[0]!.win_loss);
  const [decided] = costliest(all);
  const last = sure && decided && !decided.inReach ? [{ ...decided, inReach: true }] : [];
  const of = all.filter((e) => e.inReach);
  return [...costliest([...of.filter(onlySeen), ...of.filter((e) => !onlySeen(e)).slice(0, PER_DAY - last.length)]), ...last];
}

export function nextChance(app: AppContext, { more = false, gameId, position, others: fromOthers = false }: RequestMap['chances.next']['req']): SecondChances {
  const { db, clock } = app;
  const only = gameId === undefined ? null : getGame(db, gameId);
  const games = fromOthers ? [] : !only ? ownGames(db) : isOwn(getProfile(db), only) ? [only] : [];
  const scan = scanSoon(app, games.map((g) => g.id), !!only);
  const now = clock.now().getTime();
  const known = !only ? entries(db, new Set(games.map((g) => g.id)), new Set(position === undefined ? [] : [position])) : games.length ? fromGame(db, only.id, !scan.running) : [];
  const { next, fresh, ...today } = chooseToday<Entry | Other>(fromOthers ? others(app, 1) : only ? known : [...withStandIns(app, known, position), ...missedInLessons(app)], now, { more: more || fromOthers, asked: position, inOrder: !!only });
  return {
    chance: next ? chanceOf(db, next, asking(db)(), now) : null,
    ...today,
    fresh: fresh.length,
    scan,
    everTried: everTried(db),
  };
}

/** Everything a device needs to go on without this desktop for a week: see `KeptChances`. */
export function keepChances(app: AppContext): KeptChances {
  const { db, clock } = app;
  const games = new Set(ownGames(db).map((g) => g.id));
  const known = entries(db, games);
  const now = clock.now().getTime();
  // Done today still counts in what today came to.
  const done = (e: Entry | Other) => planOf(e, now).done && e.tries.at(-1)!.at < practiceDay(now);
  const kept: (Entry | Other)[] = [...withStandIns(app, known).filter((e) => (e.tries.length || e.standsFor) && !done(e)), ...freshFor(known, now, KEPT_DAYS), ...missedInLessons(app), ...others(app, KEPT_OTHERS)];
  const asks = asking(db);
  return {
    now,
    positions: kept.map((e, i) => ({
      chance: chanceOf(db, e, asks(i), now),
      mistakes: 'from' in e ? [e.from.known] : e.rows.map((r) => ({ ...mistakeIn(r), ...explained(db, r.game_id, r.ply) })),
      tries: e.tries,
      worth: e.worth,
      gamesSince: e.gamesSince,
    })),
    games: games.size,
    everTried: everTried(db),
  };
}

const everTried = (db: Db) => one<{ n: number }>(db, 'SELECT count(DISTINCT position) AS n FROM chance_tries WHERE first = 1')!.n;

/** Positions the Player could try now, `also` those of older games, from their newest game back. */
export function toTry({ db, clock }: AppContext, also?: ReadonlySet<string>): { gameId: number; ply: number; position: string }[] {
  const known = entries(db, new Set(ownGames(db).map((g) => g.id)), also);
  const now = clock.now().getTime();
  const due = known.filter((e) => (e.tries.length ? (schedule(e.tries).due ?? Infinity) <= now : e.inReach));
  const newest = new Map(all<{ id: number }>(db, 'SELECT id FROM games ORDER BY played_at DESC, id DESC').map(({ id }, i) => [id, i]));
  return due.flatMap((e) => e.rows.map((r) => ({ gameId: r.game_id, ply: r.ply, position: e.position })))
    .sort((a, b) => newest.get(a.gameId)! - newest.get(b.gameId)! || a.ply - b.ply);
}

/** Whether a move of a game may still be asked about, today or on a later day. In a game not looked through yet, any may. */
export function stillToTry({ db, clock }: AppContext): (gameId: number, ply: number) => boolean {
  const now = clock.now().getTime();
  const games = new Set(ownGames(db).map((g) => g.id));
  const scanned = new Set(all<{ id: number }>(db, 'SELECT game_id AS id FROM game_scans').map(({ id }) => id));
  const waits = new Map(entries(db, games).flatMap((e) => e.rows.map((r) => [`${r.game_id} ${r.ply}`, !e.tries.length || (schedule(e.tries).due ?? Infinity) <= now] as const)));
  return (gameId, ply) => waits.get(`${gameId} ${ply}`) ?? (games.has(gameId) && !scanned.has(gameId));
}

/**
 * Which position of one decision to try now, of those that are `due`: one they were never asked before one that comes back.
 * None while another one waits to come back: its answer is still fresh, and it is the same here.
 */
export function oneToTry({ db, clock }: AppContext, positions: readonly string[], due: readonly string[]): string | null {
  const tries = triesOf(db);
  const now = clock.now().getTime();
  if (positions.some((p) => (schedule(tries.get(p) ?? []).due ?? 0) > now)) return null;
  const open = positions.filter((p) => due.includes(p));
  return open.find((p) => !tries.has(p)) ?? open[0] ?? null;
}

/**
 * The two kinds of mistake players grow out of first (see `worth`): `punished` leaves the opponent mate, or a
 * capture or check that wins something, and `missed` passes up a move that would have won something.
 */
type Kind = 'punished' | 'missed' | 'quiet';
function kindOf(m: KnownMistake): Kind {
  const opponent = turnOf(m.fenAfter);
  const { mate, gain } = lineOutcome(opponent, readLine(m.fenAfter, m.replies), negateScore(m.playedScore));
  if (mate?.by === opponent || (gain >= 1 && isForcing(m))) return 'punished';
  const best = m.candidates[0];
  return best !== undefined && lineOutcome(m.side, readLine(m.fenBefore, best.pv), best.score).gain >= 1 ? 'missed' : 'quiet';
}

function isForcing({ san, uci, fenAfter, replies }: KnownMistake): boolean {
  const reply = replies[0] && playLine(fenAfter, [replies[0]])[0];
  if (!reply) return false;
  const takesBack = san.includes('x') && reply.uci.slice(2, 4) === uci.slice(2, 4);
  return /[+#]/.test(reply.san) || (reply.san.includes('x') && !takesBack);
}

/** Only for counting what was opened and left (counts.ts): nothing about the practice follows from it. */
export function chanceOpened({ db, clock }: AppContext, position: string): void {
  if (typeof position !== 'string') throw new AppError('bad-request', 'That is not a position.');
  const now = clock.now();
  db.prepare(`INSERT INTO chance_opens (position, at) SELECT ?, ?
    WHERE EXISTS (SELECT 1 FROM second_chances WHERE position = ?) AND NOT EXISTS (SELECT 1 FROM chance_opens WHERE position = ? AND at >= ?)`)
    .run(position, now.toISOString(), position, position, new Date(practiceDay(now.getTime())).toISOString());
}

/**
 * The Player read in a game's Review what they should have played: finding it today would prove nothing,
 * so the position waits until tomorrow, like one they asked to be shown here.
 */
export function chanceSeen({ db, clock, broadcast }: AppContext, { gameId, ply, at }: RequestMap['chances.seen']['req']): void {
  checkTime(at);
  const game = getGame(db, gameId);
  const move = getReview(db, gameId)?.moves[ply - 1];
  if (!move || move.side !== game.playerSide || !isBadGrade(move.grade) || !isOwn(getProfile(db), game)) return;
  readAnswer({ db, clock, broadcast }, move.fenBefore, all<Row>(db, ROWS('c.position = ?'), positionKey(move.fenBefore)), at);
}

/** The Coach explained a move of the game that they asked about beside another second chance: where that one waits to be tried too, its answer is out. */
export function chanceTold(app: AppContext, fen: string): void {
  const rows = all<Row>(app.db, ROWS('c.position = ?'), positionKey(fen));
  if (rows.length) readAnswer(app, fen, rows);
}

function readAnswer({ db, clock, broadcast }: Pick<AppContext, 'db' | 'clock' | 'broadcast'>, fen: string, rows: readonly Row[], at?: number): void {
  const held = isHeld(rows);
  const when = Math.min(at ?? Infinity, clock.now().getTime());
  const tries = (triesOf(db).get(positionKey(fen)) ?? []).filter((t) => t.at <= when);
  if (!readingCounts(tries, held, when)) return;
  answerSeen(db, fen, when, held);
  broadcast({ kind: 'chances' });
}

/** Whether the Player is asked for the opponent's best answer to a move that fails, in the position after the next `ahead` ones. */
function asking(db: Db): (ahead?: number) => boolean {
  const good = goodAnswers(db);
  const turn = one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM chance_tries WHERE first = 1')!.n;
  return (ahead = 0) => asksReply(good, turn + ahead);
}

function chanceOf(db: Db, e: Entry | Other, asks: boolean, now: number): SecondChance {
  if ('from' in e) return {
    position: e.position, gameId: e.game, ply: e.ply, playerSide: e.from.known.side, startFen: e.from.startFen ?? INITIAL_FEN, moves: e.from.moves,
    opponent: '', opening: '', games: 1, tried: e.tries.filter((t) => t.first).length, asksReply: asks, ...(e.lesson ? { lesson: e.lesson } : e.standsFor ? { standsFor: e.standsFor } : { level: e.level! }), ...(e.three ? { three: e.three, misjudged: misjudgedBefore(e.three, e.tries, now) } : {}),
    ...(e.three?.every(losesSomething) ? { works: { move: e.from.known, replies: e.from.known.replies } } : {}),
  };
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
    ...(game.source === 'engine' && game.date ? { playedHere: game.date } : {}),
    // The same for a held position, so the question gives nothing away.
    games: Math.max(1, e.times),
    tried: e.tries.filter((t) => t.first).length,
    asksReply: asks,
  };
}

/** The Coach has already explained this move in the game's Review: that says more than the facts alone. */
function explained(db: Db, gameId: number, ply: number): { explained?: string } {
  const text = getReview(db, gameId)?.moments.find((m) => m.ply === ply)?.explanation;
  return text ? { explained: text } : {};
}

/** The mistake a second chance is about, and where it comes from. */
function askedAbout(app: AppContext, position: string, uci: string | null) {
  if (typeof position !== 'string' || (uci !== null && typeof uci !== 'string')) throw new AppError('bad-request', 'That is not a move.');
  const rows = all<Row>(app.db, ROWS('c.position = ?'), position);
  const other: Other['from'] | undefined = rows.length ? undefined : app.newPositions.get(position) ?? missedInLessons(app).find((e) => e.position === position)?.from;
  // Asked among the Player's own, so its tries are kept with theirs.
  const own = !other || other.level === undefined || !!one(app.db, 'SELECT 1 FROM stand_ins WHERE position = ?', position);
  if (!rows.length && !other) throw new AppError('not-found', 'That position is no longer in your second chances.');
  const mistakes = other ? [other.known] : rows.map(mistakeIn);
  const mistake = mistakeFor(mistakes, uci);
  return { mistake, from: rows[mistakes.indexOf(mistake)], level: own ? undefined : other.level };
}

/** Everything about a move in a second chance that takes the Engine; a null move is the answer itself. */
async function lookInto(app: AppContext, { mistake, from }: ReturnType<typeof askedAbout>, { uci, at, look }: Omit<RequestMap['chances.answer']['req'], 'position'>, signal: AbortSignal, whose?: Whose) {
  const { db, desktopEngine } = app;
  const game = from && getGame(db, from.game_id);
  // Graded here, even when the device has done it already: the desktop's Engine is the one that counts.
  const analyse = (fen: string, multiPv?: number) => desktopEngine.analyse(fen, multiPv, signal, whose);
  const tried: TriedMove | null = uci === null ? null
    : uci === mistake.uci ? { move: mistake, replies: mistake.replies }
    : await desktopEngine.grade(mistake.fenBefore, uci, mistake.ply, signal, whose, game && { startFen: game.startFen, moves: playLine(game.startFen, game.moves.slice(0, mistake.ply - 1)) })
      .then((g) => ({ move: g.move, replies: g.move.repeats ? repliesTo([g.move], 1) : g.replies[0]?.pv ?? [] }));
  // A try made away has been explained there already.
  const [why, expected] = await Promise.all([
    at === undefined ? reasonsFor(analyse, mistake, tried) : NO_REASONS,
    tried && look ? expecting(analyse, tried, look.reply) : undefined,
  ]);
  if (tried && expected) tried.expected = expected;
  return { tried, why };
}

/** Ends what `lookAhead` has running. */
const aheadOf = new WeakMap<AppContext, AbortController>();

/**
 * Runs the searches behind an answer while the Player still thinks: the position's own once it is on the
 * board, then those of the move they have in mind. The answer finds them in the Engine's memory.
 */
export async function lookAhead(app: AppContext, req: RequestMap['chances.ahead']['req'], ended: AbortSignal): Promise<void> {
  let ahead = aheadOf.get(app);
  if (req.uci === null || !ahead) {
    // What runs for the position before ends: it goes on for longer than somebody stays at one, and the next verdict waited behind it.
    ahead?.abort();
    aheadOf.set(app, (ahead = new AbortController()));
  }
  const { signal } = ahead;
  await searchAhead(app, req, AbortSignal.any([ended, signal])).catch((err: unknown) => {
    if (!signal.aborted) throw err;
  });
}

async function searchAhead(app: AppContext, { position, uci }: RequestMap['chances.ahead']['req'], signal: AbortSignal): Promise<void> {
  const asked = askedAbout(app, position, uci);
  if (uci !== null) {
    // The game's own move has its grade already, but not what every answer to it is worth.
    const after = playLine(asked.mistake.fenBefore, [uci])[0]?.fenAfter;
    const [{ tried }] = await Promise.all([lookInto(app, asked, { uci }, signal), after && app.desktopEngine.analyse(after, undefined, signal)]);
    // They look for the answer to it next, which takes them longer than the Coach.
    if (!tried) return;
    await Promise.all([
      nextGoesWrong(app, asked, tried, signal),
      writeWhy(app, asked.mistake, { move: tried.move, sound: isSoundGrade(tried.move.grade), replies: tried.replies, chance: chanceIn(asked.mistake), further: {} }, signal),
    ]);
    return;
  }
  // With one Engine, what nobody has asked for yet would be in the way.
  if (await app.desktopEngine.lanes() < 2) return;
  // Beside the game's grading, which starts now too. After it, "Show me the answer" would wait up to a minute on a slow computer.
  const [, { why }] = await Promise.all([app.desktopEngine.analyse(asked.mistake.fenBefore, undefined, signal, 'review'), lookInto(app, asked, { uci }, signal, 'review')]);
  // Both are read whichever way it ends: found, or shown.
  const words = Promise.all([writeBest(app, asked, why.best, signal), writeGames(app, asked, signal)]);
  // The Player is told whether a move works once it has been searched, which takes most of a second.
  const tried: TriedMove[] = [];
  for (const likely of await likelyTries(app, asked, signal)) {
    if (signal.aborted) return;
    const { move, replies } = await app.desktopEngine.grade(asked.mistake.fenBefore, likely, asked.mistake.ply, signal, 'review');
    tried.push({ move, replies: replies[0]?.pv ?? [] });
  }
  // Only then what comes after them: in between, a verdict waited for it.
  for (const t of tried) await nextGoesWrong(app, asked, t, signal, 'review');
  await words;
}

/** The Coach's sentence on the best move, unless a Review of the game explains it already. */
async function writeBest(app: AppContext, { mistake, from }: ReturnType<typeof askedAbout>, further: SoundPoint, signal: AbortSignal): Promise<void> {
  const best = mistake.candidates[0]!;
  const played = playUci(mistake.fenBefore, best.uci);
  if (!played || (from && explained(app.db, from.game_id, from.ply).explained)) return;
  await writeWhy(app, mistake, { move: { uci: best.uci, fenBefore: mistake.fenBefore, fenAfter: played.fenAfter, playedScore: best.score }, sound: true, replies: best.pv.slice(1), chance: null, further }, signal);
}

/** The Coach's sentence on the game's own mistake: the app's words missed its point in nearly half, the Coach's in about 1 in 10. */
async function writeGames(app: AppContext, { mistake, from }: ReturnType<typeof askedAbout>, signal: AbortSignal): Promise<void> {
  if (!isBadGrade(mistake.grade) || (from && explained(app.db, from.game_id, from.ply).explained)) return;
  await writeWhy(app, mistake, { move: mistake, sound: false, replies: mistake.replies, chance: chanceIn(mistake), further: {} }, signal);
}

/**
 * Has the Coach write why a move works or fails before the screen asks for it: Claude takes 3 to 8 seconds, and
 * Players go on rather than wait. Nothing where the app's own words say it all. What goes wrong here,
 * such as a Coach at its limit, the screen meets again when it asks.
 */
async function writeWhy(app: AppContext, { side }: KnownMistake, about: Parameters<typeof appSaysItAll>[0], signal: AbortSignal): Promise<void> {
  if (!about.move || !app.coach.speaksInPlay || appSaysItAll(about)) return;
  const { fenBefore: fen, uci: moveUci } = about.move;
  try {
    await app.coach.assertAvailable();
    const ask = await app.desktopEngine.factsFor({ job: 'try', fen, recentMoves: [], playerSide: side, moveUci }, signal);
    await app.coach.ask(ask, () => undefined, { signal });
  } catch (err) {
    signal.throwIfAborted();
    if (!(err instanceof AppError)) throw err;
  }
}

/** Players of the Player's rating make one of so many moves four times in five. One after another they take the Engine three seconds. */
const LIKELY_TRIES = 5;

/** The moves the Player is most likely to try, by Maia-3; none without it. */
async function likelyTries(app: AppContext, { mistake, from }: ReturnType<typeof askedAbout>, signal: AbortSignal): Promise<string[]> {
  const likely = from && (await guessAt(app, getGame(app.db, from.game_id), mistake.ply, undefined, signal));
  return [...(likely ?? [])].sort((a, b) => b[1] - a[1]).slice(0, LIKELY_TRIES).map(([uci]) => uci);
}

/** How long the verdict waits at most for whether to ask for the next move. With two seconds, whoever answered soon waited them at nearly every move that works, and one in six is asked. */
const NEXT_WAIT_MS = 300;

/**
 * Whether players of the Player's rating often go wrong at the move after a sound one, once the opponent has answered
 * it as well as they can, and some don't. Only from COMPARES_BELOW up: below it the first move is hard enough, and nobody counted.
 * Judged as deep as their move will be: by a quick look, 8 of 42 questions were asked where hardly anybody goes wrong.
 */
async function nextGoesWrong(app: AppContext, { from }: ReturnType<typeof askedAbout>, { move, replies }: TriedMove, signal: AbortSignal, whose: Whose = 'player'): Promise<boolean> {
  const [reply, next] = replies;
  // To take back is no question.
  if (!from || !reply || !next || next.slice(2, 4) === reply.slice(2, 4) || !isSoundGrade(move.grade) || move.repeats || ratingOf(app.db) < COMPARES_BELOW || !undecided(move.playedScore)) return false;
  const game = getGame(app.db, from.game_id);
  const ply = from.ply + 2;
  const likely = await guessAt(app, { ...game, moves: [...game.moves.slice(0, from.ply - 1), move.uci, reply] }, ply, undefined, signal);
  if (!likely) return false;
  const before = await app.desktopEngine.analyse(playUci(move.fenAfter, reply)!.fenAfter, undefined, signal, whose);
  const listed = new Map(candidatesFrom(before).map(({ uci }) => [uci, gradeFromAnalyses(ply, uci, before, undefined).grade]));
  // What the Engine doesn't list is worse than the last move it does.
  const restIsBad = [...listed.values()].some(isBadGrade);
  let found = 0;
  const often = await shareWrong(likely, () => undefined, async (uci) => {
    const grade = listed.get(uci) ?? (restIsBad ? 'Mistake' : (await app.desktopEngine.grade(before.fen, uci, ply, signal, whose)).move.grade);
    if (isSoundGrade(grade)) found += likely.get(uci)!;
    return isBadGrade(grade);
  }, NEXT_GOES_WRONG);
  return !!often && found >= MIN_REACH;
}

/** Neither side has won yet, so the next move still decides something. */
const undecided = (score: Score): boolean => Math.abs(winningChances(score)) < 0.85;

export async function answerChance(app: AppContext, req: RequestMap['chances.answer']['req'], { signal, connected }: Pick<RequestContext, 'signal' | 'connected'>): Promise<SecondChanceAnswer> {
  const { db, clock } = app;
  const { position, at, look } = req;
  checkTime(at);
  if (look !== undefined && !isLook(look)) throw new AppError('bad-request', 'That is not an answer.');
  const asked = askedAbout(app, position, req.uci);
  const { mistake, from, level } = asked;
  const { tried, why } = await lookInto(app, asked, req, signal);
  // A desktop waking from sleep reads what a device asked hours ago. Its Player has long had an answer
  // there, and the device sends that try with its own time.
  if (!connected()) throw new AppError('cancelled', 'The connection closed before that move was checked.');
  const when = Math.min(at ?? Infinity, clock.now().getTime());
  const known = triesOf(db, level === undefined ? undefined : 'level IS NOT NULL').get(position) ?? [];
  const { answer, logged } = answerTo(mistake, tried, known.filter((t) => t.at <= when), when, why, from && explained(db, from.game_id, from.ply).explained);
  // As the Engine names it, so the same move is the same try (castling has two spellings).
  const played = tried?.move.uci ?? null;
  const said = (uci: string | null | undefined) => (uci ? app.coach.saidOf({ job: 'try', fen: mistake.fenBefore, playerSide: mistake.side }, uci) : undefined);
  const ofTry = said(played);
  if (ofTry) answer.said = ofTry;
  const { solution } = answer;
  if (solution && !solution.explained) {
    const [ofBest, ofGame] = [said(solution.best[0]), solution.held ? undefined : said(solution.game.move.uci)];
    if (ofBest) solution.said = ofBest;
    if (ofGame) solution.game.said = ofGame;
  }
  const left = !!tried && !answer.sound && takesWhatWasLeft(tried, from && lastBefore(getGame(db, from.game_id), from.ply));
  if (at === undefined || !known.some((t) => isSameTry(t, { uci: played, at: when }))) {
    db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated, held, rules, reply, reply_good, move_ms, reply_ms, level, left_taken) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(position, new Date(when).toISOString(), played, tried?.move.grade ?? null, logged.first ? 1 : 0, answer.repeated ? 1 : 0, mistake.held ? 1 : 0, CHANCE_RULES,
        ...(tried?.expected && look ? [tried.expected.uci, isBadGrade(tried.expected.grade) ? 0 : 1, Math.round(look.moveMs), Math.round(look.replyMs)] : [null, null, null, null]), level ?? null, left ? 1 : 0);
    app.broadcast({ kind: 'chances' });
  }
  if (at === undefined && tried && answer.sound) {
    const ready = await nextGoesWrong(app, asked, tried, AbortSignal.any([signal, AbortSignal.timeout(NEXT_WAIT_MS)])).catch(() => false);
    if (ready) return { ...answer, andNow: true };
  }
  const again = left && logged.first && at === undefined && !answer.before ? leftAgain(app, when) : undefined;
  if (again) return { ...answer, leftAgain: again };
  return answer;
}

/** The best answer takes what the move left to be taken. Where it mates, the piece is beside the point. */
const takesWhatWasLeft = (tried: TriedMove, last?: PlayedMove): boolean => leavesHow(tried) !== undefined && !tookAsMuch(tried.move, tried.replies[0]!.slice(2, 4), last);

const lastBefore = ({ startFen, moves }: GameDetail, ply: number): PlayedMove | undefined => playLine(startFen, moves.slice(0, ply - 1)).at(-1);

/** How that came to be left. */
function leavesHow({ move, replies: [reply] }: TriedMove): Left | undefined {
  if (!reply || move.playedScore.mate !== undefined) return undefined;
  const left = leftBehind(move, reply);
  return left?.piece.square === reply.slice(2, 4) ? left.how : undefined;
}

/** The Player said which of three moves are mistakes. */
export function chanceJudged(app: AppContext, { position, losing, at }: RequestMap['chances.judged']['req']): void {
  const { db, clock } = app;
  checkTime(at);
  const other = typeof position === 'string' ? app.newPositions.get(position) : undefined;
  if (!other?.three) throw new AppError('not-found', 'That position is no longer in your second chances.');
  if (!Array.isArray(losing) || losing.some((uci) => !other.three!.some((m) => m.move.uci === uci))) throw new AppError('bad-request', 'Those are not the moves to judge.');
  const when = Math.min(at ?? Infinity, clock.now().getTime());
  const { uci, sound } = judgedTry(other.three, losing);
  // Sent again, or tried on another device in the meantime: nobody was asked twice.
  if (!isFirst((triesOf(db, 'level IS NOT NULL').get(position) ?? []).filter((t) => t.at <= when), when)) return;
  // Without a grade the answer was read: see `judgedTry`.
  db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated, held, rules, level) VALUES (?, ?, ?, ?, 1, 0, 0, ?, ?)')
    .run(position, new Date(when).toISOString(), uci, sound ? 'Good' : null, CHANCE_RULES, other.level);
  app.broadcast({ kind: 'chances' });
}

function checkTime(at: number | undefined): void {
  if (at !== undefined && !(Number.isFinite(at) && at > 0)) throw new AppError('bad-request', 'That is not a time.');
}

function isLook({ reply, moveMs, replyMs }: Look): boolean {
  return typeof reply === 'string' && /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(reply) && [moveMs, replyMs].every((ms) => Number.isFinite(ms) && ms >= 0);
}

// ---------- Looking through games ----------

/** What this desktop is looking through, and what waits. */
interface Looking {
  /** The games waiting, in their order. */
  queue: number[];
  /** Those being looked through now. */
  now: Map<number, Promise<void>>;
  /** Those of them that the Player waits for: the Engine takes them before what nobody waits for. */
  waitedFor: Set<number>;
  /** Of those: whether the mistake that cost most is known by now, or all of them. What is left then is only what the Player got right. */
  known: Map<number, 'costliest' | 'all'>;
  /** Of those: how the Player stood when the game ended (resigning.ts), once the quick pass has seen it. */
  ended: Map<number, number | undefined>;
  /** When looking through a game last failed, by game. */
  failed: Map<number, number>;
  /** The queue is being worked through, one game after another. */
  busy: boolean;
  /** The newest games have been graded ahead since the desktop started, or are being graded now. */
  graded: boolean;
}

const looking = new WeakMap<AppContext, Looking>();
function lookingAt(app: AppContext): Looking {
  const known = looking.get(app) ?? { queue: [], now: new Map(), waitedFor: new Set(), known: new Map(), ended: new Map(), failed: new Map(), busy: false, graded: false };
  looking.set(app, known);
  return known;
}

/**
 * Looks through the games not seen yet, the ones given now before what waits already, and says how far that is. A game the
 * Player is waiting for goes `first`, beside the one being looked through: the others may take minutes.
 */
function scanSoon(app: AppContext, ids: readonly number[], first = false): SecondChances['scan'] {
  // A game looked through before Maia-3 was here is looked through again for the positions held in it.
  const maia = app.temptingMoves.status().source === 'maia';
  const seen = new Set(all<{ game_id: number }>(app.db, `SELECT game_id FROM game_scans ${maia ? 'WHERE held IS NOT NULL' : ''}`).map((r) => r.game_id));
  const now = app.clock.now().getTime();
  const at = lookingAt(app);
  const unseen = ids.filter((id) => !seen.has(id));
  const left = unseen.filter((id) => !(now - (at.failed.get(id) ?? -Infinity) < RETRY_AFTER));
  const others = at.queue.filter((id) => !left.includes(id));
  if (first) {
    at.queue = others;
    for (const id of left) {
      at.waitedFor.add(id);
      void lookAt(app, id);
    }
  } else at.queue = [...left.filter((id) => !at.now.has(id)), ...others];
  void workThrough(app);
  // The Engine's memory went with the last start: a Review of yesterday's game took 25 seconds although it had been graded.
  if (!first && !at.graded && !at.now.size) void gradeAhead(app);
  return { done: ids.length - unseen.length, total: ids.length, running: first ? left.some((id) => at.known.get(id) !== 'all') : at.now.size > 0, failed: unseen.length - left.length };
}

/** One game after another, until none waits. */
async function workThrough(app: AppContext): Promise<void> {
  const at = lookingAt(app);
  if (at.busy) return;
  at.busy = true;
  for (let id = at.queue.shift(); id !== undefined && !app.stopping.aborted; id = at.queue.shift()) await lookAt(app, id);
  at.busy = false;
}

/** Looks through one game, or joins that. It never rejects: a game the Engine can't get through doesn't hold up the others. */
function lookAt(app: AppContext, id: number): Promise<void> {
  const at = lookingAt(app);
  const already = at.now.get(id);
  if (already || app.stopping.aborted) return already ?? Promise.resolve();
  const work = (async () => {
    // Deleted since the list was read, or its side changed while the Engine worked: see `scanGame`.
    if (one(app.db, 'SELECT 1 FROM games WHERE id = ?', id)) await scanGame(app, getGame(app.db, id), () => (at.waitedFor.has(id) ? 'review' : 'nobody'));
  })().catch((err: unknown) => {
    if (app.stopping.aborted) return;
    at.failed.set(id, app.clock.now().getTime());
    app.log(`Second chances, game ${id}: ${err instanceof Error ? err.message : String(err)}`);
  }).finally(() => {
    at.now.delete(id);
    at.known.delete(id);
    at.ended.delete(id);
    // Whoever waited for it opens its Review next.
    if (at.waitedFor.delete(id)) void gradeSoon(app, id);
    if (app.stopping.aborted || at.now.size || at.queue.length) return;
    app.broadcast({ kind: 'chances' });
    void gradeAhead(app);
  });
  at.now.set(id, work);
  return work;
}

/**
 * Grades the newest games before anybody asks for their Review, which then opens at once. Only the
 * Engine remembers it (engine/service.ts): no Review is saved that the Player didn't ask for. About 15 seconds
 * each. They are the games the Coach is told of: a position it shows from one then waits for no search.
 */
async function gradeAhead(app: AppContext): Promise<void> {
  lookingAt(app).graded = true;
  for (const { id } of ownGames(app.db).filter((g) => !g.hasReview).slice(0, LATELY_GAMES)) {
    if (lookingAt(app).now.size || app.stopping.aborted) return;
    await gradeSoon(app, id, 'nobody');
  }
}

/** Grades a game whose Review the Player may open next. */
export async function gradeSoon(app: AppContext, gameId: number, whose: Whose = 'review'): Promise<void> {
  try {
    // A single Engine, as in verify mode, takes work in the order it comes, so this would be in the Player's way.
    if (await app.desktopEngine.lanes() < 2) return;
    const { moves, startFen, hasReview } = getGame(app.db, gameId);
    if (!hasReview) await app.desktopEngine.gradeGame(moves, startFen, undefined, app.stopping, whose);
  } catch (err) {
    if (!app.stopping.aborted) app.log(`Grading ahead: ${String(err)}`);
  }
}

/** Looks through one game before the others, unless that is done already, and resolves once it is or can't be. */
export async function lookThrough(app: AppContext, gameId: number): Promise<void> {
  scanSoon(app, [gameId], true);
  await lookingAt(app).now.get(gameId);
}

/** Positions that wait for the Player before other work goes first: a try takes them about as long as the desktop needs to find one. */
const IN_HAND = 3;
/** Games looked through for them at most: somebody who hardly goes wrong still gets their Player Profile. */
const FIRST_GAMES = 10;

/**
 * Resolves once Second chances has enough to ask and the Player waits for no game, so that other work can go before the
 * rest of it. Two games counted as enough, and a first evening ended after two positions.
 */
export async function chancesFirst(app: AppContext): Promise<void> {
  const enough = () => one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM game_scans')!.n >= FIRST_GAMES || new Set(toTry(app).map((t) => t.position)).size >= IN_HAND;
  const at = lookingAt(app);
  while (!app.stopping.aborted && at.now.size && (!enough() || at.waitedFor.size)) await Promise.race(at.now.values());
}

/** Whether the mistake that cost most in a game is certain, though other moves may still be looked at. */
export const knowsCostliest = (app: AppContext, gameId: number): boolean => !lookingAt(app).now.has(gameId) || lookingAt(app).known.has(gameId);

/** How the Player stood when a game ended (resigning.ts), as soon as the desktop has seen that. */
export const stoodAtEnd = (app: AppContext, gameId: number): number | undefined => lookingAt(app).ended.get(gameId) ?? endKept(app.db, gameId);

/** Resolves when no game is being looked through, for tests and coachctl. */
export async function scanIdle(app: AppContext): Promise<void> {
  const at = lookingAt(app);
  while (at.now.size) await Promise.all(at.now.values());
}

/**
 * One game: a quick pass finds where the Player may have gone wrong, then only those moves get the
 * search a Review would give them. `whose` says who waits for that, and what the Player asks for
 * goes before what nobody does (engine/pool.ts). The biggest loss comes first and each mistake is saved once it
 * is certain, so the Player can start on it while the rest of the game is looked through; only a
 * finished game counts as seen.
 */
async function scanGame(app: AppContext, game: GameDetail, whose: () => Whose): Promise<void> {
  const { db, clock, desktopEngine, stopping } = app;
  // An Engine Game was searched properly while it was played, so that costs nothing again. The quick pass overlooks
  // about one Mistake in ten, and a Blunder that didn't stop the game has to be found here.
  const swept = game.source === 'engine'
    ? await desktopEngine.gradeGame(game.moves, game.startFen, undefined, stopping, whose())
    : await desktopEngine.sweep(game.moves, game.startFen, stopping, undefined, whose());
  const found: Found[] = [];
  const toConfirm = suspects(swept, game.playerSide).sort((a, b) => b.winLoss - a.winLoss);
  const { known, ended } = lookingAt(app);
  ended.set(game.id, endFor(swept, game.playerSide));
  const left = new Set(toConfirm);
  await inLanes(toConfirm, await desktopEngine.lanes(), async (m) => {
    await confirm(m);
    left.delete(m);
    const most = Math.max(...found.filter((f) => (f.reach ?? 1) >= MIN_REACH).map((f) => f.move.winLoss));
    if ([...left].every((other) => other.winLoss < most)) known.set(game.id, 'costliest');
  });
  async function confirm(m: GradedMove): Promise<void> {
    if (legalMoves(m.fenBefore).length < 2) return;
    const { move, replies } = await desktopEngine.grade(m.fenBefore, m.uci, m.ply, stopping, whose(), { startFen: game.startFen, moves: swept.slice(0, m.ply - 1) });
    if (!isBadGrade(move.grade) || isDecided(move)) return;
    const mistake: Found = { move, replies: move.repeats ? repliesTo([move], 1) : replies[0]?.pv ?? [], reach: await reachOf(app, game, move, whose()) };
    found.push(mistake);
    if (sideUnchanged(db, game)) save(db, game.id, mistake);
  }
  // A Mistake taken back during the game isn't among its moves. Where the move kept went wrong too, that one stands for the position.
  for (const { position, uci } of all<{ position: string; uci: string }>(db, 'SELECT position, uci FROM game_looks WHERE game_id = ? AND taken_back = 1', game.id)) {
    const ply = [game.startFen, ...swept.map((m) => m.fenAfter)].indexOf(position) + 1;
    if (!ply || found.some((f) => f.move.ply === ply) || legalMoves(position).length < 2) continue;
    const { move, replies } = await desktopEngine.grade(position, uci, ply, stopping, whose());
    if (isBadGrade(move.grade) && !isDecided(move)) found.push({ move, replies: replies[0]?.pv ?? [], reach: await reachOf(app, game, move, whose()) });
  }
  known.set(game.id, 'all');
  const decisions = swept.filter((m) => m.side === game.playerSide && !isDecided(m)).length;
  const held = await heldPositions(app, game, swept, new Set(found.map((f) => f.move.ply)), whose);
  transaction(db, () => {
    if (!sideUnchanged(db, game)) return;
    // What an attempt cut short left behind goes, along with what this one saved on the way.
    db.prepare('DELETE FROM second_chances WHERE game_id = ?').run(game.id);
    db.prepare('INSERT OR REPLACE INTO game_scans (game_id, scanned_at, decisions, mistakes, held) VALUES (?, ?, ?, ?, ?)').run(game.id, iso(clock), decisions, found.length, held?.length ?? null);
    for (const position of [...found, ...(held ?? [])]) save(db, game.id, position);
    keepTurns(db, game.id, swept, game.playerSide);
  });
  // "How you play" counts this game from now on, long before the last one is looked through.
  app.broadcast({ kind: 'player-picture' });
}

interface Found {
  move: GradedMove;
  replies: string[];
  reach: number | null;
  held?: Held;
}

export function save(db: Db, gameId: number, { move, replies, reach, held }: Found): void {
  // A held position is worth what the usual mistake there costs, times how many get past it (`worth`).
  db.prepare('INSERT OR REPLACE INTO second_chances (game_id, ply, position, win_loss, reach, data) VALUES (?, ?, ?, ?, ?, ?)')
    .run(gameId, move.ply, positionKey(move.fenBefore), held?.trap.move.winLoss ?? move.winLoss, reach, JSON.stringify({ ...move, replies, ...(held ? { held } : {}) }));
}

/** False once the game was deleted or the Player turned out to be the other side: these mistakes aren't theirs. */
function sideUnchanged(db: Db, game: GameDetail): boolean {
  return one<{ player_side: string }>(db, 'SELECT player_side FROM games WHERE id = ?', game.id)?.player_side === game.playerSide;
}

/**
 * The Player's sound moves where players of their rating often go wrong: the moves Maia-3
 * expects of them, graded by the Engine. A quick search says where to look, as for mistakes, and only
 * the most dangerous get the search that counts. Null without Maia-3 on this desktop.
 */
async function heldPositions(app: AppContext, game: GameDetail, swept: readonly GradedMove[], wrong: ReadonlySet<number>, whose: () => Whose): Promise<Found[] | null> {
  const { desktopEngine, stopping } = app;
  const dangers: { move: GradedMove; danger: number; trap: string }[] = [];
  for (const m of swept) {
    if (m.side !== game.playerSide || m.ply < HELD_FROM_PLY || wrong.has(m.ply) || !isSoundGrade(m.grade) || isDecided(m)) continue;
    const likely = await guessAt(app, game, m.ply);
    if (!likely) return null;
    // The move played and the Engine's are sound. What is left may not be enough for danger.
    const often = await shareWrong(likely, (uci) => (uci === m.uci || uci === m.candidates[0]!.uci ? false : undefined), async (uci) => {
      const [tried] = await desktopEngine.sweep([uci], m.fenBefore, stopping, undefined, whose());
      return !!tried && isBadGrade(tried.grade);
    }, DANGER);
    if (often) dangers.push({ move: m, danger: often.share, trap: often.trap });
  }
  const out: Found[] = [];
  for (const { move: m, danger, trap } of dangers.sort((a, b) => b.danger - a.danger)) {
    if (out.length === HELD_PER_GAME) break;
    const { move, replies } = await desktopEngine.grade(m.fenBefore, m.uci, m.ply, stopping, whose());
    if (!isSoundGrade(move.grade) || isDecided(move)) continue;
    const wrongMove = await desktopEngine.grade(m.fenBefore, trap, m.ply, stopping, whose());
    if (!isBadGrade(wrongMove.move.grade)) continue;
    out.push({ move, replies: replies[0]?.pv ?? [], reach: 1 - danger, held: { danger, trap: { move: { ...wrongMove.move, candidates: [] }, replies: wrongMove.replies[0]?.pv ?? [] } } });
  }
  return out;
}

/** What chess.com takes off the clock for a premove. Lichess gives whole seconds, where a quick move looks the same. */
const PREMOVE = 0.1;

/**
 * How often players at the Player's rating find a sound move here; null without Maia-3. A premove was no decision, so there
 * is nothing to find: 4 of 33 positions of somebody who plays bullet were such.
 */
export async function reachOf(app: AppContext, game: GameDetail, move: GradedMove, whose: Whose = 'nobody'): Promise<number | null> {
  const { spent = 0 } = gameTimes(game.pgn)?.moves[move.ply - 1] ?? {};
  if (spent > 0 && spent < PREMOVE * 1.5) return 0;
  const likely = await guessAt(app, game, move.ply);
  if (!likely) return null;
  const listed = move.candidates.map((c) => c.uci);
  const sound = new Set([listed[0]!, ...soundOptions(move).map((o) => o.uci)]);
  // The Engine lists five moves. Where all five are sound others may be too, and the one that nearly everybody plays can be
  // among those: without it, a move that lost the game counted as too hard to ask about.
  if (listed.every((uci) => sound.has(uci))) {
    for (const [uci, chance] of likely) {
      if (chance < RARE_MOVE || uci === move.uci || sound.has(uci)) continue;
      const [tried] = await app.desktopEngine.sweep([uci], move.fenBefore, app.stopping, undefined, whose);
      if (tried && isSoundGrade(tried.grade)) sound.add(uci);
    }
  }
  return [...sound].reduce((sum, uci) => sum + (likely.get(uci) ?? 0), 0);
}
