// Second chances: positions from the Player's own games where they played a Mistake or Blunder,
// offered again on later days until they find a sound move on their own. Everything
// here is worked out from the Engine's grades and a log of tries: no Coach call, no diagnosis.
import type { Candidate, GradedMove } from './analysis.ts';
import type { KnownMistake } from './chance-answer.ts';
import { playLine, uciToSan, type PlayedMove, type Side } from './chess.ts';
import { loosePieces, priceOf, readLine, VALUE } from './coach/explain.ts';
import { GRADE_THRESHOLDS, gradeMove, isBadGrade, isSoundGrade } from './grader.ts';
import { tells } from './kept-back.ts';
import { isDecided, soundOptions } from './key-moments.ts';
import type { AnsweredMove } from './protocol.ts';

/** A day of practice starts at 4 in the morning, so a late evening is still the same day. */
const DAY_STARTS = 4;
/** Days until a position comes back, by how many times in a row it was solved at the first try. */
export const RETURN_DAYS = [1, 3, 10] as const;
/** Asked on this many days, a position makes room for one the Player hasn't seen, found or not. */
export const ASKED_AT_MOST = 3;
/** A day's practice, new positions and returned ones together: about eight minutes. What returns piles up, so a day that ended only when none was left never ended. */
export const PER_DAY = 5;
/** Players at this rating almost never find a sound move here: a lesson for a stronger player. */
export const MIN_REACH = 0.1;
/** The first, quick look keeps any move that gives up this much for a proper search: it kept 368 of 412 Mistakes and Blunders. */
export const SWEEP_LOSS = GRADE_THRESHOLDS.Inaccuracy;

/**
 * Goes up whenever second chances teach differently, so answers from before and after are never
 * compared as if they were alike. 2: held positions among the mistakes, Show me after a try.
 * 3: a day's new positions come from different games.
 * 4: the Player plays the opponent's best answer before the verdict.
 * 5: plainly punished mistakes count double.
 * 6: so do missed chances to win something.
 * 7: what came back and what is new take turns.
 * 8: a better move the Player was told, or left to find, during the game waits until the next day.
 * 9: so do other people's positions, and nothing is asked on a fourth day.
 * 10: below COMPARES_BELOW those ask which of three moves are mistakes.
 * 11: other people's that came back take turns with new ones too.
 * 12: a position whose answer another one of its game has just shown waits until the next day.
 * 13: what the Player missed in a Lesson takes turns with other people's new ones.
 * 14: from COMPARES_BELOW up four of five of other people's positions have a trap, not half.
 * 15: the day starts with a mistake from the newest game, and fewer held positions are among the new ones.
 * 16: a wrong move that also failed on an earlier day is named as the same one, and its reason asked for.
 * 17: other people's positions come after all of the Player's own, and only a move shown near a position gives it away.
 * 18: right after a game only a move that is refuted asks for the opponent's answer, and one that five or more moves put right isn't taken for too hard.
 * 19: so it is on every other day: a move that works gets its verdict at once. The move that decided a game is asked last where it is too hard, instead of never.
 * 20: only the Player's own. Other people's positions are a set among the Puzzles, where one gone wrong comes back at every rating.
 * 21: a move judged wrong there on an earlier day too is named, and its reason asked for.
 * 22: a piece left to be taken, found on two days, comes back the third time as a position the Player never saw.
 * 23: the very first is one where the opponent takes something or mates.
 * 24: after a move that works, the Player is asked for the next one too, where players of their rating often go wrong there.
 */
export const CHANCE_RULES = 24;

/** At least so many of them do. It is so in about one position in four between 1500 and 1900. */
export const NEXT_GOES_WRONG = 0.25;

/**
 * Below this rating a short look at every likely move gets over half of what the Engine's choice gets,
 * and more than a look at the one move the Player likes. Above it the mistakes that count lie deeper.
 */
export const COMPARES_BELOW = 1400;

/** One of three moves to judge: a Mistake or a Blunder. The Player is asked for mistakes, not for what loses something: a move that costs a pawn can be fine. */
export const losesSomething = ({ move }: AnsweredMove): boolean => isBadGrade(move.grade);

/** Whether the Player said of each move what it does. */
export const judgedRight = (three: readonly AnsweredMove[], losing: readonly string[]): boolean =>
  three.every((m) => losesSomething(m) === losing.includes(m.move.uci));

/**
 * The try to log. All three answers are on the screen after it, so one that isn't right counts as shown:
 * the position is over either way.
 */
export function judgedTry(three: readonly AnsweredMove[], losing: readonly string[]): { uci: string; sound: boolean; shown: boolean } {
  const sound = judgedRight(three, losing);
  return { uci: losing.join(' '), sound, shown: !sound };
}

/** Whether a try was three moves judged wrong: a move played has a grade, and an answer asked for has no move. */
export const judgedWrong = ({ uci, shown }: { uci: string | null; shown?: boolean | undefined }): boolean => !!shown && uci !== null;

/** The latest answers for the opponent that say whether a Player still needs asking, and how many of them must be good. */
const ANSWERS = 20;
const GOOD_ANSWERS = 18;
/** A Player who nearly always finds them is asked in one position out of this many. */
const THEN_EVERY = 4;

/**
 * Whether the Player is asked for the opponent's best answer to a move that fails, in the position after
 * `turn` others. `good` is about their latest answers, newest first.
 */
export function asksReply(good: readonly boolean[], turn: number): boolean {
  const last = good.slice(0, ANSWERS);
  return last.length < ANSWERS || last.filter(Boolean).length < GOOD_ANSWERS || turn % THEN_EVERY === 0;
}

/**
 * The same during an Engine Game, after a Blunder: a Player who nearly always finds the answer isn't
 * stopped for it at all, and Second chances go on checking that they still do.
 */
export const asksReplyInPlay = (good: readonly boolean[]): boolean => asksReply(good, 1);

/** The opponent's answer and their next move after it. */
const ANSWER_AND_NEXT = 3;

/**
 * Whether the opponent has an answer worth looking for: one that is better than others, and that takes something or gives
 * check, at once or with the move after it. After a move that only misses a chance, any calm move will do. And where the best
 * answer is a quiet one, as after a third of real mistakes, "a good answer to that" sent the Player looking for a tactic that
 * wasn't there: in two simulated weeks it was where they came nearest to closing the app. `fen` is the position after the move.
 */
export function hasAnswerToFind(fen: string, replies: readonly Pick<Candidate, 'score' | 'pv'>[]): boolean {
  const [best] = replies;
  if (!best || !replies.some((r, i) => !isSoundGrade(gradeMove({ best: best.score, played: r.score, isTopMove: !i, givesMate: false, ending: undefined }).grade))) return false;
  return playLine(fen, best.pv.slice(0, ANSWER_AND_NEXT)).some(({ san }, i) => i !== 1 && /[x+#=]/.test(san));
}

/**
 * Whether `reply` takes a piece that was left, for more than the move itself had taken. "What can they take?" before an even
 * trade sounded as if something had been lost, and where the answer leads to mate the pawn it takes on the way isn't the point.
 */
export function takesWhatIsLeft({ fenBefore, uci, fenAfter, playedScore: { mate = 0 } }: Pick<GradedMove, 'fenBefore' | 'uci' | 'fenAfter' | 'playedScore'>, reply: string): boolean {
  const square = reply.slice(2, 4);
  return mate >= 0 && loosePieces(fenAfter).some(({ piece }) => piece.square === square) && !tookAsMuch({ fenBefore, uci, fenAfter }, square);
}

/**
 * Whether a move took at least what the piece it left on `square` costs: a trade, and nothing "left to be taken". `last` is the
 * opponent's move before: 7. bxc3 took back a knight for a knight, so the other one, left on g5, was lost for nothing.
 */
export function tookAsMuch({ fenBefore, uci, fenAfter }: Pick<GradedMove, 'fenBefore' | 'uci' | 'fenAfter'>, square: string, last?: Pick<PlayedMove, 'uci' | 'fenBefore'>): boolean {
  const left = loosePieces(fenAfter).find(({ piece }) => piece.square === square);
  const worth = (fen: string, move: string) => { const took = readLine(fen, [move])[0]?.captured; return took ? VALUE[took] : 0; };
  const took = worth(fenBefore, uci);
  const paid = last?.uci.slice(2, 4) === uci.slice(2, 4) && worth(last.fenBefore, last.uci) >= took;
  return left !== undefined && took > 0 && !paid && priceOf(left) <= took;
}

/** One answer to a position. Only the first of a sitting says whether the Player knew it. */
export interface Try {
  at: number;
  first: boolean;
  sound: boolean;
  /** The Player asked to see the answer. */
  shown?: boolean;
}

export interface Schedule {
  /** It won't come back: it has nothing left to teach, or was asked often enough. */
  done: boolean;
  /** When it is offered again: null for a position never tried, or one that is done. */
  due: number | null;
}

/** The start of the day of practice `days` after the one `at` falls in, on this computer's clock. */
export function practiceDay(at: number, days = 0): number {
  const d = new Date(at);
  d.setHours(d.getHours() - DAY_STARTS);
  d.setHours(DAY_STARTS, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** A wrong move today that the Player neither put right nor gave up on: the position is still open. */
export function isOpen(tries: readonly Try[], now: number): boolean {
  const last = tries.at(-1);
  return !!last && !last.sound && !last.shown && last.at >= practiceDay(now);
}

/** The last earlier day on which this move failed here: see `SecondChanceAnswer.before`. */
export function failedBefore(tries: readonly (Try & { uci: string | null })[], uci: string, now: number): { days: number; found: boolean } | undefined {
  const at = tries.findLastIndex((t) => t.uci === uci && !t.sound && t.at < practiceDay(now));
  if (at < 0) return undefined;
  const end = tries.slice(at + 1).find((t) => t.sound || t.shown);
  return { days: daysUntil(now, tries[at]!.at), found: !!end?.sound && practiceDay(end.at) === practiceDay(tries[at]!.at) };
}

/** The last earlier day on which the Player tried a position that is over now: see `SecondChanceAnswer.solution`. To read about it was no try. */
export function lastHere(tries: readonly Try[], now: number): { days: number; found: boolean } | undefined {
  const start = practiceDay(now);
  const last = tries.findLast((t) => t.first && t.at < start);
  // Over before this try: nothing about today is news.
  if (!last || tries.some((t) => t.at >= start && (t.sound || t.shown))) return undefined;
  const end = tries.find((t) => (t.sound || t.shown) && practiceDay(t.at) === practiceDay(last.at));
  return { days: daysUntil(now, last.at), found: !!end?.sound };
}

/**
 * The last earlier day on which the Player was wrong about each of three moves, by the move: see `SecondChance.misjudged`.
 */
export function misjudgedBefore(three: readonly AnsweredMove[], tries: readonly (Try & { uci: string | null })[], now: number): { uci: string; days: number }[] {
  const earlier = tries.filter((t) => judgedWrong(t) && t.at < practiceDay(now));
  return three.flatMap((m) => {
    const last = earlier.findLast((t) => t.uci!.split(' ').includes(m.move.uci) !== losesSomething(m));
    return last ? [{ uci: m.move.uci, days: daysUntil(now, last.at) }] : [];
  });
}

/** Whole days from now until `due`: 0 today, 1 tomorrow. */
export function daysUntil(due: number, now: number): number {
  return Math.max(0, Math.round((practiceDay(due) - practiceDay(now)) / 86_400_000));
}

/** Tried when it was due, or never before: earlier than that, the Player has just seen how it goes. */
export function isFirst(before: readonly Try[], at: number): boolean {
  const { due } = schedule(before);
  return !before.length || (due !== null && due <= at);
}

/**
 * Whether reading the answer changes when a position comes back. It doesn't when it is waiting for
 * another day already, or no longer comes back.
 */
export function readingCounts(tries: readonly Try[], held: boolean, now: number): boolean {
  const { due, done } = schedule(tries, held);
  return !done && (due === null || due <= now || isOpen(tries, now));
}

/** The same move within this time is one try, sent or counted again because an answer got lost on the way. */
const SAME_TRY = 60_000;
export function isSameTry(a: { uci: string | null; at: number }, b: { uci: string | null; at: number }): boolean {
  return a.uci === b.uci && Math.abs(a.at - b.at) < SAME_TRY;
}

/**
 * Tries from more than one device in the order they were made. One that arrives late can come before
 * another that was the first of its day until then.
 */
export function settle<T extends Try>(tries: readonly T[]): T[] {
  const out: T[] = [];
  for (const t of [...tries].sort((a, b) => a.at - b.at)) out.push(t.first && !isFirst(out, t.at) ? { ...t, first: false } : t);
  return out;
}

/**
 * Works out when a position comes back from its tries, oldest first. One the Player `held` in their
 * game and holds again has nothing left to teach; missed, it comes back like a mistake.
 */
export function schedule(tries: readonly Try[], held = false): Schedule {
  const firsts = tries.filter((t) => t.first);
  const last = firsts.at(-1);
  /** First tries in a row, up to the last one, that were sound. */
  const streak = firsts.length - 1 - firsts.findLastIndex((t) => !t.sound);
  if (firsts.length >= ASKED_AT_MOST || (held && streak > 0 && streak === firsts.length)) return { done: true, due: null };
  // A Player who has just read the answer, here or in the game's Review, can't show they know it today.
  const seen = tries.findLast((t) => t.shown || !t.first);
  const due = Math.max(last ? practiceDay(last.at, RETURN_DAYS[streak]) : 0, seen ? practiceDay(seen.at, 1) : 0);
  return { done: false, due: due || null };
}

/**
 * How much a new position is worth the Player's time: the winning chance the move cost, times how
 * often players at their rating find a sound move there (Maia-3; a half when it isn't on this
 * desktop). The size of a mistake says nothing about whether it is within reach. Two `plain`
 * kinds count double: what the opponent punishes with a capture or a check that wins something, and a
 * missed chance to win something. Players 300 points stronger make those a quarter to a third less
 * often, and quiet mistakes a tenth.
 */
export function worth(winLoss: number, reach: number | null, plain = false): number {
  return winLoss * (reach ?? 0.5) * (plain ? 2 : 1);
}

/** Whether a move, there or a few moves later, tells one that works in the mistake's position. */
export function worksIn(mistake: KnownMistake): (move: PlayedMove) => boolean {
  const ucis = [mistake.candidates[0]?.uci, ...soundOptions(mistake).map((o) => o.uci), ...(mistake.held ? [mistake.uci] : [])];
  const works = ucis.flatMap((uci) => (uci && uciToSan(mistake.fenBefore, uci)) || []);
  return ({ san }) => works.some((w) => tells(san, w));
}

/** How many plies of a line the Player may read, and how far off in the game such a move still says something. */
const NEARBY = 10;

/**
 * Whether what the screen shows once `shown` is over plays a move that works in `other`, from the same game: the
 * line after the game's move, after the usual mistake, or the best one. A chance missed is often still there a move
 * later. Fourteen moves on, a pawn that goes to the same square is another question.
 */
export function showsAnswer(shown: KnownMistake, other: KnownMistake): boolean {
  if (Math.abs(shown.ply - other.ply) > NEARBY) return false;
  const works = worksIn(other);
  const trap = shown.held?.trap;
  const lines = [[shown.uci, ...shown.replies], trap ? [trap.move.uci, ...trap.replies] : [], shown.candidates[0]?.pv ?? []];
  return lines.some((line) => playLine(shown.fenBefore, line.slice(0, NEARBY)).some((move, i) => i % 2 === 0 && works(move)));
}

/** A position as the day's choice sees it. */
export interface Waiting {
  position: string;
  /** The game it is asked from, and the move there. */
  game: number;
  ply: number;
  /** How many games with positions here the Player has played since that one: 0 is the newest. */
  gamesSince: number;
  /** Oldest first. */
  tries: readonly Try[];
  /** In how many of the Player's games they went wrong here. */
  times: number;
  /** See `worth`. */
  worth: number;
  /** The opponent's best answer takes something or mates, which is the kind the app can nearly always say in words. */
  punished?: boolean;
  /** What went wrong there, to tell whether one position gives another's answer away; other people's are each from a game of their own. */
  mistake?: (() => KnownMistake) | undefined;
  /** Not too hard for nearly every player of the Player's strength (MIN_REACH). */
  inReach: boolean;
  /** The Player played a sound move here, where many at their rating don't. */
  held?: boolean;
  /** From other people's games, for players of about this rating. Found at once it is over. */
  level?: number | undefined;
  /** The Lesson in which the Player's first move here went wrong. It counts as one that came back, and found at once it is over. */
  lesson?: string | undefined;
  /** Somebody else's position in place of the Player's own mistake, which would have been asked again at `due`. Found at once it is over. */
  standsFor?: { due: number } | undefined;
}

/** Players at the Player's rating go wrong here at least this often: a position worth holding. */
export const DANGER = 0.35;
/**
 * After the day's first, one new position in this many is one the Player held, so none says there is a
 * mistake to find. With a day's share this long, some days have none: four mistakes don't give the fifth away.
 */
const HELD_EVERY = PER_DAY;

/**
 * New positions: the best one from the newest game that has a mistake, which is what a Player who has just
 * lost comes for (for a `newcomer` the newest with one that is `punished`, so that the first one they ever try comes with a reason), then best first, with held ones among them in places that change from day to day. With no
 * mistake left at a mistake's turn the list ends: held positions alone would no longer be a question.
 * Each comes from the game asked about least so far, so a day isn't one game over and over. Where a
 * day's share does ask about a game twice, its earlier move comes first: the later position shows it.
 */
function mix<T extends Waiting>(best: readonly T[], now: number, newcomer: boolean): T[] {
  const left = { mistakes: best.filter((e) => !e.held), held: best.filter((e) => e.held) };
  const asked = new Map<number, number>();
  const times = (e: T) => asked.get(e.game) ?? 0;
  const out: T[] = [];
  const day = Math.floor(practiceDay(now) / 86_400_000);
  for (let i = 0; ; i++) {
    const turn = i > 0 && (2 * day + Math.floor((i - 1) / HELD_EVERY)) % HELD_EVERY === (i - 1) % HELD_EVERY;
    const from = turn && left.held.length ? left.held : left.mistakes;
    if (!from.length) break;
    const plain = newcomer && !i ? from.filter((e) => e.punished) : [];
    const next = i ? from.reduce((a, b) => (times(b) < times(a) ? b : a)) : (plain.length ? plain : from).reduce((a, b) => (b.gamesSince < a.gamesSince ? b : a));
    from.splice(from.indexOf(next), 1);
    asked.set(next.game, times(next) + 1);
    out.push(next);
  }
  const share = out.slice(0, PER_DAY);
  const inGame = new Map(share.map((e) => [e.game, share.filter((x) => x.game === e.game).sort((a, b) => a.ply - b.ply)]));
  return [...share.map((e) => inGame.get(e.game)!.shift()!), ...out.slice(PER_DAY)];
}

/** First tries, and how many of them were sound. */
export interface Tally {
  tried: number;
  found: number;
}
const tally = (tries: readonly Try[]): Tally => ({ tried: tries.length, found: tries.filter((t) => t.sound).length });

/** What waits today, and which position is next: the same on the desktop and on a device away from it. */
export interface Today<T> {
  next: T | undefined;
  due: number;
  /** New positions still to try. With `inOrder` exactly those that will be asked, in that order. */
  fresh: T[];
  /** How many of all these are for today. */
  left: number;
  newToday: number;
  today: Tally & { again: Tally };
  backIn: number | null;
}

/** Asked before its first try here: in the Lesson, or as the Player's own mistake that it stands for. So it is never one of the day's new ones. */
const cameBack = (e: Waiting): boolean => !!e.lesson || !!e.standsFor;

/** When a position comes back. Only the Player's own mistakes need finding more than once. */
export function planOf(e: Waiting, now: number): Schedule {
  if (cameBack(e) && !e.tries.length) return { done: false, due: e.standsFor?.due ?? now };
  return schedule(e.tries, e.held || cameBack(e) || e.level !== undefined);
}

/**
 * The next position: the one left after a wrong move, then in turns a new one and one that has come back, until
 * the day's practice is done (or on, with `more`). With all that came back first, a Player who stops after
 * ten minutes met nothing new from the second week on.
 * `asked` comes first while it is still to be tried, also where another position of its game would give it away: it was on the menu's board.
 * With `inOrder`, new ones have no daily share and keep their order: most Players try one or two of a lost game, so what decided it can't wait behind a lesser one that its lines give away.
 * What another position of its game has shown today waits until tomorrow: finding it would prove nothing.
 */
export function chooseToday<T extends Waiting>(all: readonly T[], now: number, { more = false, asked, inOrder = false }: { more?: boolean; asked?: string | undefined; inOrder?: boolean } = {}): Today<T> {
  const plans = new Map(all.map((e) => [e, planOf(e, now)]));
  const dueAt = (e: T) => plans.get(e)!.due;
  const last = (e: T) => e.tries.at(-1)?.at ?? 0;
  const start = practiceDay(now);
  const shows = (a: T, b: T) => a !== b && a.game === b.game && !!a.mistake && !!b.mistake && showsAnswer(a.mistake(), b.mistake());
  const shownToday = all.filter((e) => e.tries.some((t) => t.at >= start));
  const isTold = (e: T) => shownToday.some((s) => shows(s, e));
  // Back in the order they were tried, which keeps two of one game in the game's order.
  const due = all.filter((e) => dueAt(e) !== null && dueAt(e)! <= now && !isTold(e)).sort((a, b) => dueAt(a)! - dueAt(b)! || last(a) - last(b) || b.worth - a.worth);
  const triedToday = (e: Waiting) => !cameBack(e) && !!e.tries[0]?.first && e.tries[0].at >= start;
  const newToday = all.filter(triedToday).length;
  const today = all.flatMap((e) => e.tries.filter((t) => t.first).map((t, i) => ({ ...t, again: i > 0 || !!e.lesson }))).filter((t) => t.at >= start);
  const untried = all.filter((e) => !e.tries.length && !cameBack(e) && e.inReach);
  // Planned with the new ones tried today still in it, so the order stays the same as the day goes on.
  // Going wrong twice in one position is rare and certain, so it comes first.
  const planned = inOrder ? untried : mix(all.filter((e) => untried.includes(e) || triedToday(e))
    .sort((a, b) => b.times - a.times || b.worth - a.worth), now, !all.some((e) => e.tries.some((t) => t.at < start)));
  const waits = planned.filter((e) => !e.tries.length && !isTold(e));
  const fresh = inOrder ? waits.reduce<T[]>((asked, e) => (asked.some((a) => shows(a, e)) ? asked : [...asked, e]), []) : waits;
  // Left after a wrong move: still the Player's to put right, today.
  const open = all.find((e) => isOpen(e.tries, now));
  const back = inOrder ? undefined : due[0];
  const unseen = fresh[0];
  const left = Math.max(0, PER_DAY - today.length);
  const next = (asked === undefined ? undefined : [...due, ...waits].find((e) => e.position === asked)) ?? open
    // The Player's new ones start, for the newest game.
    ?? (!left && !more && !inOrder ? undefined : unseen && (!back || newToday <= today.length - newToday) ? unseen : back);
  const waiting = all.flatMap((e) => (dueAt(e) !== null && dueAt(e)! > now ? [dueAt(e)!] : []));
  return {
    next,
    due: due.length + (open ? 1 : 0),
    fresh,
    left: Math.min(left, due.length + (open ? 1 : 0) + fresh.length),
    newToday,
    today: { ...tally(today), again: tally(today.filter((t) => t.again)) },
    backIn: waiting.length ? daysUntil(Math.min(...waiting), now) : null,
  };
}

/** The new positions of the coming days, a day's share each, as each of those days would choose them. */
export function freshFor<T extends Waiting>(known: readonly T[], now: number, days: number): T[] {
  const out: T[] = [];
  for (let day = 0; day < days; day++) {
    const left = known.filter((e) => !out.includes(e));
    const { fresh, newToday } = chooseToday(day ? left.filter((e) => !e.tries.length) : left, now + day * 86_400_000);
    out.push(...fresh.slice(0, Math.max(0, PER_DAY - newToday)));
  }
  return out;
}

/** The Player's own moves a proper search should look at, from a quick pass over the game. */
export function suspects(moves: readonly GradedMove[], side: Side): GradedMove[] {
  return moves.filter((m) => m.side === side && (m.winLoss >= SWEEP_LOSS || isBadGrade(m.grade)) && !isDecided(m));
}
