// What the Coach remembers from one evening to the next: the Player's newest games with what went wrong
// in each, whether they have found the better move since, and the whole of the game a question is about.
// Without it every question met a Coach that had never seen another game of theirs. All of it is read
// from the saved games, Reviews and tries at each question, so there is no memory to go stale.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { moveLabel, otherSide, outcomeOf, outcomeOfLine, playLine, playUci, positionKey, SIDE_NAMES, turnOf, uciToSan, type Side } from '@chess-coach/shared/chess';
import { clip, explained } from '@chess-coach/shared/coach/brief';
import { describeFacts, moveFacts, type MoveFact } from '@chess-coach/shared/coach/explain';
import type { CoachAsk } from '@chess-coach/shared/coach/types';
import { isBadGrade, type MoveGrade } from '@chess-coach/shared/grader';
import { resignedOrMated } from '@chess-coach/shared/resigning';
import { clockText, ranOut, type GameTimes } from '@chess-coach/shared/move-times';
import { wonButNotWon } from '@chess-coach/shared/overview';
import { scoreAfterPly } from '@chess-coach/shared/position-score';
import type { Review } from '@chess-coach/shared/protocol';
import { winningChancesFor, type WinningChances } from '@chess-coach/shared/winning-chances';
import { ratingName } from '@chess-coach/shared/rating';
import { practiceDay } from '@chess-coach/shared/second-chance';
import type { KnownMistake } from '@chess-coach/shared/chance-answer';
import { all, one, type Db } from './db.ts';
import { gameRatings, pgnHeaders } from './game-record.ts';
import { onlyTakenBack } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { againstApp, lostOnTime, ownRow, ownRows, scoreOf, timesOf, type OwnGame } from './player-picture.ts';
import { KEPT_BACK, letOff, quickLooks, quickLookSays, type KeptBack } from './quick-look.ts';
import { getProfile } from './profile.ts';
import { getReview } from './reviews.ts';
import { firstTries } from './second-chances.ts';

/** Every saved game, to SQLite. */
export const EVERY = -1;
/** How many games back the Coach hears of, and how many mistakes in each: a week for most Players. */
export const LATELY_GAMES = 8;
const MISTAKES = 2;
const WEEK = 7;
const MAX_REASON = 170;

/** What a reply can do that makes the move before it a mistake. A piece it brings out, say, doesn't. */
const HARM: ReadonlySet<MoveFact['kind']> = new Set(['takes', 'promotes', 'check', 'checkmate', 'double-attack', 'attacks', 'skewer', 'pinned-attackers']);

const SIGNS: Partial<Record<MoveGrade, string>> = { Inaccuracy: '?!', Mistake: '?', Blunder: '??' };
const signed = ({ san, grade }: Pick<GradedMove, 'san' | 'grade'>) => `${san}${SIGNS[grade] ?? ''}`;

// Made once: every saved game's day is written for one answer, and `toLocaleDateString` makes one each time.
const DAY_AND_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const IN_FULL = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** "Today", "Yesterday", else "Monday 21 December". A night belongs to its evening, as on the main menu: after midnight the Coach said "you've played one game today" beside "today’s 8 games". */
export function dayOf(playedAt: string, now: Date): string {
  const days = Math.round((practiceDay(now.getTime()) - practiceDay(Date.parse(playedAt))) / 86_400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : dayInFull(playedAt, now);
}

/** "Monday 21 December", with the year where it isn't this one. */
function dayInFull(playedAt: string, now: Date): string {
  const at = new Date(playedAt);
  return `${IN_FULL.format(at).replace(',', '')}${at.getFullYear() === now.getFullYear() ? '' : ` ${at.getFullYear()}`}`;
}

/** A day without its weekday, as somebody may name it: "21 December 2026", and "21 December" within this year. */
export function calendarDays(playedAt: string, now: Date): string[] {
  const at = new Date(playedAt);
  const day = DAY_AND_MONTH.format(at);
  return [`${day} ${at.getFullYear()}`, ...(at.getFullYear() === now.getFullYear() ? [day] : [])];
}

/** What a game's line calls its day, with its date: what is played after midnight "today" is of the evening before, and so is the date the Coach is told. */
export function daysOnItsLine(playedAt: string, now: Date): string[] {
  const day = dayOf(playedAt, now);
  return [day, ...calendarDays(day === 'Today' || day === 'Yesterday' ? new Date(practiceDay(Date.parse(playedAt))).toISOString() : playedAt, now)];
}

export const outcome = (g: OwnGame) => ({ 1: 'won', 0: 'lost' })[scoreOf(g)] ?? 'drew';
const DRAWN: Partial<Record<string, string>> = { stalemate: 'stalemate', repetition: 'repetition', insufficient: 'insufficient material' };
/** What made a game a draw, where its moves or its record say: asked how often they stalemate, the Coach only knew "drew". */
export function drawnBy(g: OwnGame): string | undefined {
  const { Termination: how = '' } = pgnHeaders(g.pgn);
  return DRAWN[outcomeOfLine(g.start_fen, playLine(g.start_fen, g.moves.split(' ')))?.reason ?? '']
    ?? (/timeout/i.test(how) || ranOut(how) ? 'time running out' : /insufficient/i.test(how) ? DRAWN.insufficient : /agreement/i.test(how) ? 'agreement' : undefined);
}

/** With how it ended, as far as its record says: somebody who resigns level games loses for no reason their moves show. */
function ending(g: OwnGame): string {
  if (outcome(g) === 'won') return 'won';
  if (outcome(g) === 'drew') {
    const by = drawnBy(g);
    return by ? `drew by ${by}` : 'drew';
  }
  if (lostOnTime(g)) return 'lost on time';
  const last = playLine(g.start_fen, g.moves.split(' ')).at(-1);
  if (last && outcomeOf(last.fenAfter)) return 'lost by checkmate';
  const { Termination: how = '' } = pgnHeaders(g.pgn);
  // On time, but with plenty of it left.
  if (/abandoned/i.test(how) || ranOut(how)) return 'lost by leaving the game';
  return resignedOrMated(g) ? 'lost by resigning' : 'lost';
}

/** "Lichess rapid, " before the rest of a game's line; '' where its record doesn't say. */
function kindOf(g: OwnGame): string {
  const { site, pool } = gameRatings(g);
  return site && pool ? `${ratingName({ site, pool })}, ` : '';
}

export const moveCount = (g: OwnGame) => Math.ceil(g.moves.split(' ').length / 2);
/** "Today, Lichess rapid, White, Italian Game, lost by resigning in 31 moves". */
export const gameLine = (g: OwnGame, now: Date): string => `${dayOf(g.played_at, now)}, ${kindOf(g)}${SIDE_NAMES[g.player_side]}, ${g.opening}, ${ending(g)} in ${moveCount(g)} moves`;

/** Which game of its day each one was, the first being 1, for the days with several. `rows`: all the games of those days. */
export function numbersOfDay(rows: readonly OwnGame[], now: Date): Map<number, { nth: number; of: number }> {
  const days = new Map<string, OwnGame[]>();
  for (const g of rows) {
    const day = dayOf(g.played_at, now);
    days.set(day, [...(days.get(day) ?? []), g]);
  }
  return new Map([...days.values()].flatMap((games) => (games.length < 2 ? [] : games.map((g, i) => [g.id, { nth: games.length - i, of: games.length }] as const))));
}

/** `gameLine`, with its number where the day has several: told only the day, the board had to ask the Coach which game it meant, a turn more. */
export function gameLines(app: AppContext, rows: readonly OwnGame[] = askedAbout(app, EVERY)): (g: OwnGame) => string {
  const now = app.clock.now();
  const numbers = numbersOfDay(rows, now);
  return (g) => {
    const n = numbers.get(g.id);
    return `${gameLine(g, now)}${n ? `, game ${n.nth} of ${n.of} that day` : ''}`;
  };
}

/** After such a game's line. */
const AGAINST_APP = ', against the app, so in none of the counts of their games';

/** " (3 s, 8:12 left)": how long a move took and the clock when the turn began; '' where nobody knows. */
function timeOf(times: GameTimes | undefined, ply: number): string {
  const time = times?.moves[ply - 1];
  return time ? ` (${Math.floor(time.spent)} s, ${clockText(time.left)} left)` : '';
}

/** What the clocks showed at the end of a game; '' for one without move times. */
function clocksAtEnd(g: OwnGame): string {
  const times = timesOf(g);
  const [own, other] = [times?.end[g.player_side], times?.end[otherSide(g.player_side)]];
  return times && own !== undefined && other !== undefined ? ` Clocks at the end: the Player ${clockText(own)}, the opponent ${clockText(other)}, of ${clockText(times.base)}.` : '';
}

/** What went wrong with a move: what the Coach said of it, up to the better move, else what it loses or what the best reply does. */
function reasonOf(move: GradedMove, [reply, ...then]: readonly string[], said: string): string {
  if (said) {
    // Not after a move's number.
    const sentences = said.split(/(?<=(?<!(?:^|\s)\d+)[.!?])\s+/);
    const better = sentences.findIndex((s) => / was better\b/.test(s));
    return clip(sentences.slice(0, better > 0 ? better : 2).join(' '), MAX_REASON);
  }
  const { result } = explained(move.fenBefore, move.uci, reply ? [reply, ...then] : [], move.playedScore);
  if (result) return clip(result, MAX_REASON);
  const answer = reply && playUci(move.fenAfter, reply);
  const does = answer && describeFacts(moveFacts(move.fenAfter, answer.uci, then).filter((f) => HARM.has(f.kind))).join('; ');
  return answer ? clip(`Then ${answer.san}${does ? ` ${does}` : ''}`, MAX_REASON) : '';
}

interface Wrong {
  move: GradedMove;
  reason: string;
}

/** The mistakes of a game that the desktop saw while looking for second chances. */
const mistakesFound = (db: Db, gameId: number): KnownMistake[] => all<{ data: string }>(db, 'SELECT data FROM second_chances WHERE game_id = ?', gameId)
  .map((r) => JSON.parse(r.data) as KnownMistake).filter((k) => !k.held);

/** The mistakes that cost the most in a game: its Review's key moments, else what the desktop saw while looking for second chances. Undefined for a game nobody has looked through. */
function wrongIn({ db }: AppContext, game: OwnGame): Wrong[] | undefined {
  const { id } = game;
  const review = getReview(db, id);
  if (!review && !one(db, 'SELECT 1 FROM game_scans WHERE game_id = ?', id)) return undefined;
  const why = (move: GradedMove, replies: readonly string[], said: string): Wrong => ({ move, reason: `${reasonOf(move, replies, said)}${letOff(game, move.ply, replies[0])}`.trim() });
  const found = review
    ? review.moments.map((m) => why(review.moves[m.ply - 1]!, review.moves[m.ply]?.candidates[0]?.pv ?? [], m.explanation))
    : mistakesFound(db, id).map((k) => why(k, k.replies, ''));
  return found.sort((a, b) => b.move.winLoss - a.move.winLoss).slice(0, MISTAKES).sort((a, b) => a.move.ply - b.move.ply);
}

/** The `most` mistakes that cost the most in a game, with what went wrong. Empty for a game with none, or that nobody has looked through. */
export const mistakesIn = (app: AppContext, game: OwnGame, most: number, keptBack?: KeptBack): string => (wrongIn(app, game) ?? [])
  .toSorted((a, b) => b.move.winLoss - a.move.winLoss).slice(0, most).map(({ move, reason }) => (keptBack?.(game.id, move.ply) ? KEPT_BACK : `${moveLabel(move.fenBefore, signed(move))} ${reason}`.trim())).join(' | ');

/** The Player's last game against the app, for a week: right after it they ask about it. */
const lastAgainstApp = ({ db, clock }: AppContext): OwnGame | undefined => againstApp(db, new Date(practiceDay(clock.now().getTime(), 1 - WEEK)).toISOString())[0];

/** Every game the Coach may be asked about, newest first: those against people, and that one. */
export function askedAbout(app: AppContext, most?: number): OwnGame[] {
  const last = lastAgainstApp(app);
  return [...ownRows(app.db, most), ...(last ? [last] : [])].sort((a, b) => Date.parse(b.played_at) - Date.parse(a.played_at));
}

/** The Player's newest games, newest first, a line each, after one about the past week. `except` is the game the question is about, and `keptBack` the mistakes not to tell. */
export function latelyLines(app: AppContext, { except, keptBack }: { except?: number | undefined; keptBack?: KeptBack | undefined } = {}): string[] {
  const { db, clock } = app;
  const now = clock.now();
  const rows = askedAbout(app);
  if (!rows.length) return [];
  const since = practiceDay(now.getTime(), 1 - WEEK);
  const tries = firstTries(db);
  const tried = triesSay([...tries.values()].flat().filter((t) => t.at >= since));
  const looks = quickLooks(app);
  const line = gameLines(app, rows);
  const week = rows.filter((g) => g.source !== 'engine' && Date.parse(g.played_at) >= since);
  const lines = rows.filter((g) => g.id !== except).slice(0, LATELY_GAMES).map((g) => {
    const wrong = wrongIn(app, g);
    const look = looks.get(g.id);
    const mistakes = wrong?.map(({ move, reason }) => {
      if (keptBack?.(g.id, move.ply)) return KEPT_BACK;
      const later = tries.get(positionKey(move.fenBefore))?.findLast((t) => t.at > Date.parse(g.played_at));
      return `${moveLabel(move.fenBefore, signed(move))}${timeOf(timesOf(g), move.ply)} ${reason}${later ? ` (In Second chances since: ${triedSays(move.fenBefore, later)}.)` : ''}`.trim();
    });
    return `${line(g)}${g.source === 'engine' ? AGAINST_APP : ''}.${clocksAtEnd(g)} ${
      mistakes?.length ? mistakes.join(' | ') : wrong ? 'No mistake that mattered.' : look ? quickLookSays(g, look, 'any', MISTAKES, keptBack) : 'Not looked through yet.'}`;
  });
  return [...weekLine(week), ...(tried ? [`In Second chances in the last ${WEEK} days they ${tried}`] : []), ...lines];
}

/** How the Player's last go at one of their mistakes went. */
function triedSays(fen: string, { sound, found }: { sound: boolean; found?: string }): string {
  if (sound) return 'right once';
  const right = found && playUci(fen, found);
  return right ? `wrong at first, then found ${moveLabel(fen, right.san)}` : 'wrong again';
}

function weekLine(week: readonly OwnGame[]): string[] {
  if (!week.length) return [];
  const how = (what: string) => week.filter((g) => outcome(g) === what).length;
  const rated = week.flatMap((g) => {
    const { site, pool, casual, [g.player_side]: rating } = gameRatings(g);
    return site && pool && rating && !casual ? [{ name: ratingName({ site, pool }), rating }] : [];
  });
  const [newest] = rated;
  const same = rated.filter((r) => r.name === newest?.name);
  return [`The last ${WEEK} days: ${week.length} ${week.length === 1 ? 'game' : 'games'}, ${how('won')} won, ${how('lost')} lost, ${how('drew')} drawn.${
    newest && same.length > 1 ? ` ${newest.name} rating ${same.at(-1)!.rating} in the first of them, ${newest.rating} in the last.` : ''}`];
}

/**
 * "tried 23 positions for the first time, 12 right at once. 12 times one came back on a later day, 5 right." Not all together
 * as "35 of their own positions": it counted those that came back again, and other people's that stand in for some of theirs.
 */
export function triesSay(tries: readonly { sound: boolean; before: boolean }[]): string | undefined {
  const [fresh, back] = [tries.filter((t) => !t.before), tries.filter((t) => t.before)];
  const right = (of: typeof tries) => of.filter((t) => t.sound).length;
  const says = [
    ...(fresh.length ? [`tried ${fresh.length} ${fresh.length === 1 ? 'position' : 'positions'} for the first time, ${right(fresh)} right at once`] : []),
    ...(back.length ? [`tried one that came back on a later day ${back.length} ${back.length === 1 ? 'time' : 'times'}, ${right(back)} right at once`] : []),
  ];
  return says.length ? `${says.join(', and ')}.` : undefined;
}

/**
 * The game a question from its Review is about, as its scoresheet and summary tell it. Asked about another moment of the
 * game, the Coach couldn't name the better move that the Review shows there. Not of the mistakes `keptBack`: those it may only say went wrong.
 */
export function wholeGame({ db }: AppContext, gameId: number, keptBack?: KeptBack): CoachAsk['wholeGame'] {
  const review = getReview(db, gameId);
  const game = ownRow(db, gameId);
  if (!game) return undefined;
  // Without a Review the desktop knows the mistakes it found for Second chances. Without the moves, the Coach asked the Player to send them.
  const marked: GradedMove[] = review ? review.moves : mistakesFound(db, gameId);
  const known = new Map(marked.map((m) => [m.ply, m]));
  // Asked why a game was drawn when the Player's time ran out, it guessed: no move shows that.
  const winLost = review && wonButNotWon(game, review);
  const moves = playLine(game.start_fen, game.moves.split(' ')).map(({ fenBefore, san }, i) => {
    const move = known.get(i + 1);
    const [best] = move?.candidates ?? [];
    const played = move ? signed(move) : san;
    const about = move && move.side === game.player_side && isBadGrade(move.grade) ? `${timeOf(timesOf(game), move.ply)}${keptBack?.(gameId, move.ply) ? ' [waits in Second chances: say that it went wrong, not what was better]' : best ? ` [best: ${best.san}]` : ''}` : '';
    return `${turnOf(fenBefore) === 'white' || i === 0 ? moveLabel(fenBefore, played) : played}${about}`;
  }).join(' ');
  return {
    ended: `The Player had ${SIDE_NAMES[game.player_side]} and ${ending(game)}.${winLost ? ` The app told them: "${winLost.text}"` : ''}${clocksAtEnd(game)}${review ? '' : ' It has no Review yet: only their own Mistakes and Blunders that the app has found so far are marked.'}`,
    moves,
    ...(review?.overview ? { story: review.overview.text } : {}),
  };
}

const FALLS = 8;

/** The Mistakes and Blunders of one side, the costliest where there are many, each with what the Player's winning chances did, in the numbers its Review shows: "24. Qxc7 48→18". */
function falls({ playerSide, moves }: Review, side: Side, rating: number): string {
  const shown = ({ percent, mate }: WinningChances) => (mate ? `${SIDE_NAMES[mate.winner]} mates` : String(Math.round(percent)));
  const bad = moves.flatMap((m) => {
    const best = m.candidates[0];
    const at = m.side === side && isBadGrade(m.grade) && best && scoreAfterPly(moves, m.ply);
    if (!at) return [];
    const before = winningChancesFor(best.score, m.side, playerSide, { rating });
    const after = winningChancesFor(at.score, at.pov, playerSide, { rating, before: at.before });
    return [{ ply: m.ply, moved: Math.abs(before.percent - after.percent), text: `${moveLabel(m.fenBefore, m.san)} ${shown(before)}→${shown(after)}` }];
  });
  if (!bad.length) return 'none';
  const worst = bad.toSorted((a, b) => b.moved - a.moved).slice(0, FALLS).sort((a, b) => a.ply - b.ply).map((f) => f.text).join(', ');
  return `${bad.length}${bad.length > FALLS ? `, the worst ${FALLS} of them` : ''}: ${worst}`;
}

/** The game whose summary the Player asks under. Without its turning points the Coach looked for them move by move, and missed one; without the opponent's it said that their mistakes aren't counted. */
export function thisGame(app: AppContext, g: OwnGame): string {
  const { db } = app;
  const review = getReview(db, g.id);
  const { lichessRating } = getProfile(db);
  const back = onlyTakenBack(db, g).map(({ position, uci }) => moveLabel(position, uciToSan(position, uci) ?? uci));
  return [
    `${gameLines(app)(g)}${g.source === 'engine' ? AGAINST_APP : ''}. The Player asks from under its summary.`,
    review && `Mistakes and Blunders, each with the Player's winning chances before→after it. The Player's ${falls(review, g.player_side, lichessRating)}. The opponent's ${falls(review, otherSide(g.player_side), lichessRating)}.`,
    back.length && `When the game stopped for them, they took back ${back.join(', ')}: mistakes too, but not among its moves.`,
    review?.overview && `They have just read there: “${review.overview.text}”`,
  ].filter(Boolean).join(' ');
}
