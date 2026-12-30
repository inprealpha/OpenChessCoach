// Who the Player is, counted from their own games on the desktop (shared/player-picture.ts). It is
// worked out each time it is asked for and never kept, so new games change it and nothing here can go
// stale. No Coach call, no upload.
import { setImmediate } from 'node:timers/promises';
import { INITIAL_FEN, legalMoves, moveLabel, otherSide, playLine, playUci, positionKey, turnOf, type Side } from '@chess-coach/shared/chess';
import type { CoachAsk } from '@chess-coach/shared/coach/types';
import { GRADE_THRESHOLDS, isBadGrade, standing } from '@chess-coach/shared/grader';
import { IDEA_PUZZLES } from '@chess-coach/shared/content/idea-puzzles';
import { ideaOf } from '@chess-coach/shared/ideas';
import { alikeFor, sameAnswer, type Faced } from '@chess-coach/shared/same-decision';
import { isDecided } from '@chess-coach/shared/key-moments';
import { CHANCES, gamesBehind, missedIn, missedToo, LAST_LOSSES, nextLevel, onTimeSays, playingOn, wentWrong, type LookedGame, type PlayedGame, type PlayRecord, type PlayTopic } from '@chess-coach/shared/traits';
import { forksIn, ideaLine, ideaRecords, pictureLines, repeatSays, repeatState, traitsOf, type PlayerPicture, type Repeat, type Seen, type Visit } from '@chess-coach/shared/player-picture';
import type { GameDetail, GameSource } from '@chess-coach/shared/protocol';
import { gameTimes, hurry, isQuick, PLENTY, ranOut, timeControl, type ClockRecord, type PlayerClock } from '@chess-coach/shared/move-times';
import { couldBeSaved, resignedOrMated } from '@chess-coach/shared/resigning';
import { ratingName } from '@chess-coach/shared/rating';
import { all, one, type Db } from './db.ts';
import { gameRatings, ownersGame, pgnHeaders, speedOf } from './game-record.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { openingByMoves, openingName } from './openings.ts';
import { getProfile } from './profile.ts';
import { sinceTheyBegan } from './began.ts';
import { ratingStories } from './rating.ts';
import { chancesFirst, copiesOf, oneToTry, reachOf, save, toTry } from './second-chances.ts';
import { keptIn, lostLately } from './work.ts';
import { DEFAULT_RATING } from './tempting-moves/port.ts';
import { knownPlayerMaiaRating, maiaRating } from './tempting-moves/rating.ts';
import { keepHardFinds, nextToRate } from './best-moves.ts';
import { keepTurns, keptTurns, type HardFind } from './turns.ts';

/** The Player's newest games whose results count: older ones say less about today. */
const RESULT_GAMES = 1000;
/** How many of those the Engine looks through, in about ten minutes of its spare time: with 100, few positions come up often enough to repeat a mistake in. */
export const LOOK_GAMES = 300;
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

const COLUMNS = 'id, start_fen, opening, source, pgn, moves, white, black, player_side, result, played_at';

/** One game of the Player's own, against the computer too; undefined for the sample game and for one of somebody else's. */
export function ownRow(db: Db, id: number): Row | undefined {
  const row = one<Row>(db, `SELECT ${COLUMNS} FROM games WHERE id = ? AND source <> 'sample'`, id);
  return row && ownersGame(getProfile(db), row) ? row : undefined;
}

/** The Player's newest games, against people and against the computer. */
export function newestRows(db: Db, most: number): Row[] {
  const profile = getProfile(db);
  return all<Row>(db, `SELECT ${COLUMNS} FROM games WHERE source <> 'sample' ORDER BY played_at DESC, id DESC LIMIT ?`, most).filter((g) => ownersGame(profile, g));
}

/** The Player's finished games against the app since then, newest first. No count of how they play has them: the app can stop them at a mistake there. */
export const againstApp = (db: Db, after: string): Row[] =>
  all<Row>(db, `SELECT ${COLUMNS} FROM games WHERE source = 'engine' AND played_at > ? ORDER BY played_at DESC, id DESC`, after);

/** The Player's games with the one they ask about, which can be a game against the computer. */
export const withGame = (rows: Row[], game: Row | undefined): Row[] => (!game || rows.some((g) => g.id === game.id) ? rows : [game, ...rows]);

/** The Player's own finished games against people, newest first. */
export function ownRows(db: Db, most = RESULT_GAMES, after = ''): Row[] {
  const profile = getProfile(db);
  const copies = copiesOf(db);
  return all<Row>(db, `SELECT ${COLUMNS} FROM games
    WHERE source NOT IN ('sample', 'engine') AND played_at > ? ORDER BY played_at DESC, id DESC LIMIT ?`, after, most)
    .filter((g) => !copies.has(g.id) && ownersGame(profile, g));
}

/** The time control of a game, and whose time ran out. */
export function clocksIn(g: Row): Pick<PlayedGame, 'ranOut' | 'control'> {
  const headers = pgnHeaders(g.pgn);
  const control = timeControl({ get: (name) => headers[name] });
  if (!control) return {};
  return { control, ranOut: !timeRanOut(g) ? 'nobody' : scoreOf(g) ? 'theirs' : 'own' };
}

export function played(g: Row): PlayedGame | undefined {
  const { white, black, casual } = gameRatings(g);
  if (!white || !black || casual) return undefined;
  const isWhite = g.player_side === 'white';
  return {
    white: isWhite, score: scoreOf(g), rating: isWhite ? white : black, opponent: isWhite ? black : white,
  };
}

type Looked = LookedGame & { row: Row; hard: HardFind[] };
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
    return t ? [{ row, at: Date.parse(row.played_at), score: scoreOf(row), onTime: lostOnTime(row), ...gaveUp(row, t.ended), turns: t.turns, ideas: t.ideas, hard: t.hard }] : [];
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
  const bullet = all.filter((g) => !looked.includes(g));
  const games = rows.filter((g) => speedOf(g) !== 'bullet').slice(0, LOOK_GAMES).flatMap((g) => { const p = played(g); return p ? [{ ...p, ...clocksIn(g), row: g }] : []; });
  return { games, looked, bullet, higher: ratingIn(looked.map((g) => g.row), 200), rating: ratingIn(looked.map((g) => g.row)) ?? knownPlayerMaiaRating(db) ?? mean(games.slice(0, 20).map((g) => g.rating)) ?? DEFAULT_RATING };
}

/** What the Player was rated in some of their games, on the Lichess scale, or somebody so many points higher on that site. */
export function ratingIn(rows: readonly Row[], higher = 0): number | undefined {
  return mean(rows.flatMap((row) => {
    const { site, pool, [row.player_side]: rating } = gameRatings(row);
    return (rating && maiaRating({ rating: rating + higher, site, pool })) || [];
  }));
}

/** What to say of a game the Player lost on time, where many of their last losses were: this one has to be among them. */
export function onTimeIn(db: Db, { id, pgn, result, playerSide }: Pick<GameDetail, 'id' | 'pgn' | 'result' | 'playerSide'>): string | undefined {
  if (!lostOnTime({ pgn, result, player_side: playerSide })) return undefined;
  const rows = ownRows(db);
  const losses = rows.filter((g) => speedOf(g) !== 'bullet' && scoreOf(g) === 0);
  const at = losses.findIndex((g) => g.id === id);
  return at < 0 || at >= LAST_LOSSES ? undefined : onTimeSays(losses.map(lostOnTime), recordOf(db, rows, []), clocksIn(losses[at]!).control);
}

/** A game's clock never changes, and reading hundreds of them takes a while. */
const times = new Map<string, ReturnType<typeof gameTimes>>();
export function timesOf({ pgn }: Pick<Row, 'pgn'>): ReturnType<typeof gameTimes> {
  if (!times.has(pgn)) times.set(pgn, gameTimes(pgn));
  return times.get(pgn);
}

const timesRead = ({ pgn }: Row): boolean => times.has(pgn);

/** Whether one side lost because they had too little time, not by leaving the game while they still had plenty. */
export function timeRanOut(g: Pick<Row, 'pgn' | 'result' | 'player_side'>): boolean {
  const score = scoreOf(g);
  return score !== 0.5 && ranOut(pgnHeaders(g.pgn).Termination, timesOf(g), score ? otherSide(g.player_side) : g.player_side);
}

/** Whether the Player lost because their time ran out. */
export const lostOnTime = (g: Pick<Row, 'pgn' | 'result' | 'player_side'>): boolean => scoreOf(g) === 0 && timeRanOut(g);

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
  const leaving = { all: { of: 0, quick: 0, short: 0 }, left: { of: 0, quick: 0, short: 0 } };
  for (const { row, turns } of looked) {
    const kind = kindOf(row);
    if (kind) kind.looked++;
    const clock = timesOf(row);
    for (const turn of turns) {
      const { ply, loss } = turn;
      const time = clock?.moves[ply - 1];
      if (!clock || !time) continue;
      hurry(leaving.all, time, clock.base);
      if (wentWrong('taken', turn)) hurry(leaving.left, time, clock.base);
      if (time.left < PLENTY) continue;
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
  return { kinds: [...kinds.values()].sort((a, b) => b.looked - a.looked), moves, mistakes, leaving };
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

/** The newest of the games behind a number, each with the move to look at. Where none is named it is the end of the game, by its number: the last move is often the opponent's. */
const lastSeen = (behind: readonly { game: { row: Row }; ply?: number }[]): Seen[] => behind.filter(({ game }) => game.row.moves).slice(0, LAST).map(({ game: { row }, ply }) => {
  const moves = row.moves.split(' ').slice(0, ply);
  return { gameId: row.id, ply: moves.length, playedAt: row.played_at, move: ply ? labelOf(row.start_fen, moves) : `move ${Math.ceil(moves.length / 2)}` };
});

/** More than this is a list nobody reads. */
const BEST = 5;

/** The hardest moves the Player found, one of each game. In a position that came up before they may have known the move. */
function bestMoves(looked: readonly Looked[]): Seen[] {
  const met = (g: Looked, ply: number) => {
    const position = positionsIn(g.row).get(ply);
    return !!position && looked.some(({ row }) => row !== g.row && positionsIn(row).get(ply) === position);
  };
  return looked.flatMap((g) => g.hard.filter(({ ply }) => !met(g, ply)).sort((a, b) => a.share - b.share).slice(0, 1).map((h) => ({ ...h, g })))
    .sort((a, b) => a.share - b.share).slice(0, BEST)
    .flatMap(({ g, ply }) => lastSeen([{ game: g, ply }]));
}

/** Starts the Engine on the games it hasn't looked through. The main menu asks only this: the whole picture kept its card waiting. */
export async function startLooking(app: AppContext): Promise<void> {
  await readGames(app);
  const rows = ownRows(app.db);
  lookSoon(app, rows, () => decisions(app.db, rows, checkedMoves(app.db)));
}

export function pictureOf(app: AppContext): PlayerPicture {
  const { db } = app;
  const rows = ownRows(db);
  const looked = lookedGames(db, rows);
  const checked = checkedMoves(db);
  const again = decisions(db, rows, checked);
  const looking = lookSoon(app, rows, () => again);
  const known = repeats(again, checked, rows);
  const due = toTry(app, new Set(known.flatMap((r) => r.positions)));
  const turns = new Map(looked.map((g) => [g.row.id, g]));
  /** The newest position Second chances can ask where the Player went wrong in this way. */
  const askAgain = (about: (g: Looked, ply: number) => boolean) => due.find(({ gameId, ply }) => {
    const g = turns.get(gameId);
    return g && about(g, ply);
  })?.position ?? null;
  const missed = (idea: string) => askAgain((g, ply) => g.ideas.some((s) => s.ply === ply && s.idea === idea && s.did === 'missed'));
  const record = recordOf(db, rows, looked);
  const ideas = ideaRecords(record.looked.toReversed().flatMap((g) => g.ideas), record.rating);
  const forks = forksIn(ideas);
  const ideasAgain = Object.fromEntries(Object.keys(IDEA_PUZZLES).flatMap((idea) => { const position = missed(idea); return position ? [[idea, position]] : []; }));
  return {
    games: looked.length,
    looking: looking ? { done: looked.length, total: Math.min(rows.length, LOOK_GAMES) } : null,
    agreed: keptIn(app)?.topic ?? null,
    lost: lostLately(record.looked),
    clock: clockIn([...record.games.map((g) => g.row), ...rows.slice(0, LOOK_GAMES).filter((g) => speedOf(g) === 'bullet' && played(g))], looked),
    nextLevel: nextLevel(record),
    playingOn: playingOn(record.games.map((g) => ({ ...g, at: Date.parse(g.row.played_at) }))),
    traits: traitsOf(record, comparable(lookedGames(db, rows, RESULT_GAMES))).map((t) => ({ ...t, again: againFor(t.topic), last: lastSeen(gamesBehind(t.topic, record)) })),
    repeats: known.map((r) => ({ ...r, tryIt: oneToTry(app, r.positions, due.map((d) => d.position)) })),
    ideas,
    ideasAgain,
    best: bestMoves(looked),
    forks: forks && { ...forks, again: ideasAgain['knight-fork'] ?? null, last: lastSeen(record.looked.flatMap((game) => { const ply = missedIn('knight-fork', game); return ply ? [{ game, ply }] : []; })) },
  };

  function againFor(topic: PlayTopic): string | null {
    if (topic === 'time' || topic === 'resigning') return null;
    if (topic === 'free' || topic === 'mates') return missed(CHANCES[topic]);
    return askAgain((g, ply) => g.turns.some((t) => t.ply === ply && wentWrong(topic, t) && !(topic === 'taken' && missedToo(g, t))));
  }
}

/** What is read of a game only once: after a start that is all of it, a second on end. The app answers others meanwhile. */
export async function readGames({ db }: AppContext): Promise<void> {
  for (const row of ownRows(db, LOOK_GAMES)) {
    if (timesRead(row)) continue;
    await setImmediate();
    positionsIn(row);
    timesOf(row);
    gameRatings(row);
  }
  await setImmediate();
  openingByMoves([]);
}

// ---------- For the Coach ----------

/** Everything counted about the Player, for a question about themselves. */
export const everythingAbout = (app: AppContext): string[] => pictureLines(pictureOf(app), ratingStories(app.db), sinceTheyBegan(app));

/** With fewer chances at an idea, how the Player does with it says too little to bring up beside a move. */
const CHANCES_BESIDE_A_MOVE = 10;

/** What was counted about this very move: how often the Player went wrong in its position, and how they do with the idea it missed or allowed. */
export function aboutMove({ db }: AppContext, ask: Pick<CoachAsk, 'fen' | 'move' | 'candidates' | 'replies'>): string[] {
  if (!ask.move || !isBadGrade(ask.move.grade)) return [];
  const rows = ownRows(db);
  const looked = lookedGames(db, rows);
  const position = positionKey(ask.fen);
  const checked = checkedMoves(db);
  const here = repeats(decisions(db, rows, checked), checked, rows).find((r) => r.positions.includes(position));
  const [best, reply] = [ask.candidates[0], ask.replies?.[0]];
  const after = playUci(ask.fen, ask.move.uci)?.fenAfter;
  const ideas = [best && ideaOf(ask.fen, best.pv, best.score), after && reply && ideaOf(after, reply.pv, reply.score)];
  const record = recordOf(db, rows, looked);
  const records = ideaRecords(record.looked.toReversed().flatMap((g) => g.ideas), record.rating).filter((r) => ideas.includes(r.idea) && r.chances.length >= CHANCES_BESIDE_A_MOVE);
  return [...(here ? [repeatSays(here)] : []), ...records.map(ideaLine)];
}

// ---------- The same decision again ----------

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

/** One time the Player had a position while the game was open. Until the full search has looked at their move there, `wrong` is what the quick look says. */
interface Met extends Visit, Faced {
  row: Row;
  loss: number;
  /** What the Engine answers to their move, if it was wrong. */
  reply?: string | undefined;
}

/** What the search that counts says of moves in positions that came back. */
type Checked = ReadonlyMap<string, { wrong: boolean; reply?: string | undefined }>;
const at = (position: string, uci: string) => `${position} ${uci}`;
const checkedMoves = (db: Db): Checked => new Map(all<{ position: string; uci: string; wrong: number; reply: string | null }>(db, 'SELECT * FROM checked_moves').map((m) => [at(m.position, m.uci), { wrong: m.wrong === 1, reply: m.reply ?? undefined }]));

/** Every early position of these games with the Player to move, oldest first. */
function metIn(looked: readonly Looked[], checked: Checked): Met[] {
  return looked.toReversed().flatMap(({ row, turns }) => {
    const known = positionsIn(row);
    const moves = row.moves.split(' ');
    return turns.flatMap(({ ply, loss, best, reply }) => {
      const position = known.get(ply);
      if (!position) return [];
      const uci = moves[ply - 1]!;
      const check = checked.get(at(position, uci));
      return [{ gameId: row.id, ply, uci, wrong: check?.wrong ?? loss >= GRADE_THRESHOLDS.Mistake, loss, row, position, asked: moves[ply - 2], best, reply: check?.reply ?? reply }];
    });
  });
}

/** One decision the Player went wrong in more than once, in one position or in several where it is the same. */
interface Decision {
  /** Each time they had it, oldest first. */
  visits: Met[];
  /** Moves the full search has still to look at before anything can be said. */
  unchecked: { visit: Met; uci: string }[];
}

function returning(looked: readonly Looked[], checked: Checked): Decision[] {
  const met = metIn(looked, checked);
  const groups: Met[][] = [];
  for (const m of met.filter((v) => v.wrong)) {
    const mine = groups.filter((g) => g.some((w) => {
      if (w.position === m.position) return true;
      if (w.uci !== m.uci) return false;
      const alike = alikeFor(m.uci, w, m);
      return alike === 'yes' || (alike === 'answer' && sameAnswer(w, m));
    }));
    for (const g of mine) groups.splice(groups.indexOf(g), 1);
    groups.push([...mine.flat(), m]);
  }
  return groups.filter((g) => g.length >= 2).map((wrong) => {
    const positions = new Set(wrong.map((w) => w.position));
    const mistakes = [...new Map(wrong.map((w) => [at(w.position, w.uci), w])).values()];
    const unchecked: Decision['unchecked'] = [];
    const visits = met.filter((v) => {
      if (positions.has(v.position)) return true;
      // Another move, in another position: the same decision if their mistake would have been one here too.
      return mistakes.some((w) => {
        const alike = alikeFor(w.uci, w, v);
        const here = alike && checked.get(at(v.position, w.uci));
        if (alike && !here) unchecked.push({ visit: v, uci: w.uci });
        return !!here && here.wrong && (alike === 'yes' || sameAnswer(w, { position: v.position, reply: here.reply }));
      });
    });
    return { visits, unchecked: [...unchecked, ...visits.filter((v) => !checked.has(at(v.position, v.uci))).map((visit) => ({ visit, uci: visit.uci }))] };
  });
}

/**
 * From every game looked through, not only the newest: whoever plays 300 games in a month had got over a mistake by the tenth
 * day, and by the thirtieth the app no longer knew that they had ever made it.
 */
const decisions = (db: Db, rows: readonly Row[], checked: Checked): Decision[] => returning(lookedGames(db, rows, RESULT_GAMES), checked);

/** The decisions the Player keeps getting wrong and those they got over, those that cost the most in all first. Only what the full search has confirmed. */
function repeats(again: readonly Decision[], checked: Checked, rows: readonly Row[]): Omit<Repeat, 'tryIt'>[] {
  const newest = new Set(rows.slice(0, LOOK_GAMES).map((g) => g.id));
  return again.flatMap((decision) => {
    // Those still to be looked at are left out, not the whole entry: it came and went while new games were looked through.
    const visits = decision.visits.filter((v) => checked.has(at(v.position, v.uci)));
    const state = repeatState(visits);
    if (!state) return [];
    const wrong = visits.filter((v) => v.wrong).toReversed();
    const [last] = wrong as [Met];
    // An old mistake that never came up again doesn't keep happening.
    if (state === 'again' && !newest.has(last.gameId)) return [];
    const to = (v: Met, ply = v.ply) => v.row.moves.split(' ').slice(0, ply);
    const label = (v: Met, ply = v.ply) => labelOf(v.row.start_fen, to(v, ply));
    // The newest mistake's position first.
    const positions = [...new Set([...wrong, ...visits.toReversed()].map((v) => v.position))];
    /** In several positions the same move has several numbers. */
    const name = (moveLabel: string) => (positions.length > 1 ? moveLabel.replace(/^\S+ /, '') : moveLabel);
    // By the move, as the same position can come up a move later.
    const times = new Map<string, Met[]>();
    for (const v of wrong) times.set(v.uci, [...(times.get(v.uci) ?? []), v]);
    const since = visits.length - 1 - visits.indexOf(last);
    const asked = positions.length > 1 && last.ply > 1 && visits.every((v) => v.asked === last.asked) ? name(label(last, last.ply - 1)) : undefined;
    const seen = (of: readonly Met[]) => lastSeen(of.map((v) => ({ game: v, ply: v.ply })));
    return [{
      cost: wrong.reduce((sum, v) => sum + v.loss, 0),
      positions, state, opening: openingName(to(last), last.row.start_fen === INITIAL_FEN ? undefined : last.row.start_fen), asked,
      moves: [...times.values()].sort((a, b) => b.length - a.length).map((of) => ({ move: name(label(of[0]!)), times: of.length })),
      times: visits.length, wrong: wrong.length, since,
      last: seen(wrong), right: since ? seen(visits.slice(-since).toReversed()) : [],
    }];
  }).sort((a, b) => b.cost - a.cost).map(({ cost: _cost, ...repeat }) => repeat);
}

/** Has the search that counts look at every move that says whether the Player keeps getting a decision wrong, and keeps their newest mistake in each position to be played again. */
async function checkReturning(app: AppContext): Promise<void> {
  const { db, desktopEngine, stopping } = app;
  const rows = ownRows(db);
  // What it finds can bring two positions together or take them apart, and so ask for more.
  for (;;) {
    const checked = checkedMoves(db);
    const next = new Map(decisions(db, rows, checked).flatMap((d) => d.unchecked.toReversed()).map((u) => [at(u.visit.position, u.uci), u]));
    if (!next.size) return;
    for (const { visit, uci } of next.values()) {
      const game = getGame(db, visit.gameId);
      const { fenBefore } = playLine(game.startFen, game.moves.slice(0, visit.ply)).at(-1)!;
      const { move, replies } = await desktopEngine.grade(fenBefore, uci, visit.ply, stopping, 'nobody');
      const wrong = isBadGrade(move.grade) && !isDecided(move) && legalMoves(fenBefore).length > 1;
      const played = uci === visit.uci;
      const reach = wrong && played ? await reachOf(app, game, move) : null;
      const reply = replies[0]?.pv ?? [];
      db.prepare('INSERT OR REPLACE INTO checked_moves (position, uci, wrong, reply) VALUES (?, ?, ?, ?)').run(visit.position, uci, Number(wrong), reply[0] ?? null);
      if (wrong && played && sideOf(db, visit.gameId) === game.playerSide && !one(db, 'SELECT 1 FROM second_chances WHERE game_id = ? AND ply = ?', visit.gameId, visit.ply)) save(db, visit.gameId, { move, replies: reply, reach });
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
function lookSoon(app: AppContext, rows: readonly Row[], again: () => Decision[]): boolean {
  if (running.has(app)) return true;
  if (app.stopping.aborted) return false;
  const unchecked = () => !failed.get(app)?.has(CHECKING) && again().some((d) => d.unchecked.length);
  if (nextToLook(app, rows) === undefined && toRate(app, rows) === undefined && !unchecked()) return false;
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

/** After all of them were looked through: what goes wrong is waited for, and the best moves aren't. */
const toRate = (app: AppContext, rows: readonly Row[]) => nextToRate(app, rows.slice(0, LOOK_GAMES).map((g) => g.id).filter((id) => !failed.get(app)?.has(id)));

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
  // An evening is fewer games than that, and the menu says how it went.
  if (!app.stopping.aborted) app.broadcast({ kind: 'player-picture' });
  if (!app.stopping.aborted) await attempt(CHECKING, 'positions that came back', () => checkReturning(app));
  for (let i = 1; ; i++) {
    if (app.stopping.aborted) return;
    const rows = ownRows(app.db);
    // A game that has come in meanwhile is waited for: all 300 take a quarter of an hour, and until then nothing knew of it.
    if (nextToLook(app, rows) !== undefined) return look(app);
    const id = toRate(app, rows);
    if (id === undefined) return;
    await attempt(id, `the best moves of game ${id}`, () => keepHardFinds(app, id));
    if (i % CHECK_EVERY === 0) app.broadcast({ kind: 'player-picture' });
  }
}

/** Resolves when no game is being looked through, for tests and coachctl. */
export function lookIdle(app: AppContext): Promise<void> {
  return running.get(app) ?? Promise.resolve();
}
