// Second chances: positions from the Player's own games where they played a Mistake or Blunder,
// offered again on later days until they find a sound move on their own (ADR 0016). Everything
// here is worked out from the Engine's grades and a log of tries: no Coach call, no diagnosis.
import type { GradedMove } from './analysis.ts';
import type { Side } from './chess.ts';
import { GRADE_THRESHOLDS, isBadGrade } from './grader.ts';
import { isDecided } from './key-moments.ts';

/** A day of practice starts at 4 in the morning, so a late evening is still the same day. */
const DAY_STARTS = 4;
/** Days until a position comes back, by how many times in a row it was solved at the first try. */
export const RETURN_DAYS = [1, 3, 10] as const;
/** Solved at the first try this many times in a row, on different days: it stops coming back. */
export const FIXED_AFTER = RETURN_DAYS.length;
/** New positions offered a day before the Player asks for more. */
export const NEW_PER_DAY = 5;
/** Players at this rating almost never find a sound move here: a lesson for a stronger player. */
export const MIN_REACH = 0.1;
/** The first, quick look keeps anything this close to a Mistake for a proper search. */
export const SWEEP_LOSS = 0.75 * GRADE_THRESHOLDS.Mistake;

/**
 * Goes up whenever second chances teach differently, so answers from before and after are never
 * compared as if they were alike. 2: held positions among the mistakes, Show me after a try (ADR 0019).
 * 3: the Player plays the opponent's best answer before the verdict (ADR 0022).
 */
export const CHANCE_RULES = 3;

/** The latest answers for the opponent that say whether a Player still needs asking, and how many of them must be good. */
const ANSWERS = 20;
const GOOD_ANSWERS = 18;
/** A Player who nearly always finds them is asked in one position out of this many. */
const THEN_EVERY = 4;

/**
 * Whether the Player is asked for the opponent's best answer in the position after `turn` others.
 * `good` is about their latest answers, newest first. It never depends on the position: being asked
 * says nothing about the move (ADR 0022).
 */
export function asksReply(good: readonly boolean[], turn: number): boolean {
  const last = good.slice(0, ANSWERS);
  return last.length < ANSWERS || last.filter(Boolean).length < GOOD_ANSWERS || turn % THEN_EVERY === 0;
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
  /** First tries in a row, latest last, that were sound. */
  streak: number;
  fixed: boolean;
  /** When it is offered again: null for a position never tried, or one that is fixed. */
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

/** Whole days from now until `due`: 0 today, 1 tomorrow. */
export function daysUntil(due: number, now: number): number {
  return Math.max(0, Math.round((practiceDay(due) - practiceDay(now)) / 86_400_000));
}

/** Tried when it was due, or never before: earlier than that, the Player has just seen how it goes. */
export function isFirst(before: readonly Try[], at: number): boolean {
  const { due } = schedule(before);
  return !before.length || (due !== null && due <= at);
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
  let streak = 0;
  for (let i = firsts.length - 1; i >= 0 && firsts[i]!.sound; i--) streak++;
  if (streak >= FIXED_AFTER || (held && streak > 0 && streak === firsts.length)) return { streak, fixed: true, due: null };
  // A Player who has just read the answer, here or in the game's Review, can't show they know it today.
  const seen = tries.findLast((t) => t.shown || !t.first);
  const due = Math.max(last ? practiceDay(last.at, RETURN_DAYS[streak]) : 0, seen ? practiceDay(seen.at, 1) : 0);
  return { streak, fixed: false, due: due || null };
}

/**
 * How much a new position is worth the Player's time: the winning chance the move cost, times how
 * often players at their rating find a sound move there (Maia-3; a half when it isn't on this
 * desktop). The size of a mistake says nothing about whether it is within reach (ADR 0016).
 */
export function worth(winLoss: number, reach: number | null): number {
  return winLoss * (reach ?? 0.5);
}

/** A position as the day's choice sees it. */
export interface Waiting {
  position: string;
  /** Oldest first. */
  tries: readonly Try[];
  /** In how many of the Player's games they went wrong here. */
  times: number;
  /** See `worth`. */
  worth: number;
  /** Not too hard for nearly every player of the Player's strength (MIN_REACH). */
  inReach: boolean;
  /** The Player played a sound move here, where many at their rating don't (ADR 0019). */
  held?: boolean;
}

/** Players at the Player's rating go wrong here at least this often: a position worth holding (ADR 0019). */
export const DANGER = 0.35;
/** One new position in this many is one the Player held, so none says there is a mistake to find. */
const HELD_EVERY = 3;

/**
 * New positions with held ones among them, in places that change from day to day. `done` new ones
 * were tried today already, so the order stays the same as the day goes on. With no mistake left at
 * a mistake's turn the list ends: held positions alone would no longer be a question.
 */
function mix<T extends Waiting>(mistakes: readonly T[], held: readonly T[], now: number, done: number): T[] {
  const out: T[] = [];
  const day = Math.floor(practiceDay(now) / 86_400_000);
  for (let m = 0, h = 0; ;) {
    const i = done + out.length;
    const turn = (2 * day + Math.floor(i / HELD_EVERY)) % HELD_EVERY === i % HELD_EVERY;
    const next = turn && h < held.length ? held[h++] : mistakes[m++];
    if (!next) return out;
    out.push(next);
  }
}

/** What waits today, and which position is next: the same on the desktop and on a device away from it. */
export interface Today<T> {
  next: T | undefined;
  due: number;
  fresh: T[];
  newToday: number;
  today: { tried: number; found: number };
  fixed: number;
  backIn: number | null;
}

/**
 * The next position: the one left after a wrong move, then one that has come back, then a new one
 * within the day's share (or any, with `more`). `asked` comes first while it is still to be tried.
 * With `inOrder`, new ones keep the order they are in and have no daily share.
 */
export function chooseToday<T extends Waiting>(known: readonly T[], now: number, { more = false, asked, inOrder = false }: { more?: boolean; asked?: string; inOrder?: boolean } = {}): Today<T> {
  const plans = new Map(known.map((e) => [e, schedule(e.tries, e.held)]));
  const dueAt = (e: T) => plans.get(e)!.due;
  const due = known.filter((e) => dueAt(e) !== null && dueAt(e)! <= now).sort((a, b) => dueAt(a)! - dueAt(b)! || b.worth - a.worth);
  // Going wrong twice in one position is rare and certain, so it comes first (ADR 0016).
  const untried = known.filter((e) => !e.tries.length && e.inReach).sort((a, b) => (inOrder ? 0 : b.times - a.times || b.worth - a.worth));
  const start = practiceDay(now);
  const newToday = known.filter((e) => e.tries[0]?.first && e.tries[0].at >= start).length;
  const fresh = inOrder ? untried : mix(untried.filter((e) => !e.held), untried.filter((e) => e.held), now, newToday);
  // Left after a wrong move: still the Player's to put right, today.
  const open = known.find((e) => isOpen(e.tries, now));
  const next = (asked === undefined ? undefined : [...due, ...fresh].find((e) => e.position === asked))
    ?? open ?? (inOrder ? fresh[0] : due[0] ?? (more || newToday < NEW_PER_DAY ? fresh[0] : undefined));
  const today = known.flatMap((e) => e.tries.filter((t) => t.first && t.at >= start));
  const waiting = known.flatMap((e) => (dueAt(e) !== null && dueAt(e)! > now ? [dueAt(e)!] : []));
  return {
    next,
    due: due.length + (open ? 1 : 0),
    fresh,
    newToday,
    today: { tried: today.length, found: today.filter((t) => t.sound).length },
    fixed: known.filter((e) => plans.get(e)!.fixed).length,
    backIn: waiting.length ? daysUntil(Math.min(...waiting), now) : null,
  };
}

/** The Player's own moves a proper search should look at, from a quick pass over the game. */
export function suspects(moves: readonly GradedMove[], side: Side): GradedMove[] {
  return moves.filter((m) => m.side === side && (m.winLoss >= SWEEP_LOSS || isBadGrade(m.grade)) && !isDecided(m));
}

/** Mistakes looked at before a habit is worth a sentence. */
const HABIT_MISTAKES = 10;

/** Of the Player's mistakes, how many the Engine answers with a check or a capture. */
export interface Answered {
  mistakes: number;
  forcing: number;
}

/**
 * What to look for before the next move, in the Player's own numbers. Not a diagnosis: about half
 * of everyone's mistakes are answered by a check or a capture, against one in six of their sound
 * moves (ADR 0017). Null while there are too few mistakes, or when theirs mostly aren't.
 */
export function habit({ mistakes, forcing }: Answered): string | null {
  if (mistakes < HABIT_MISTAKES || forcing * 3 < mistakes) return null;
  return `In ${forcing} of your last ${mistakes} mistakes, your opponent’s best answer was a check or a capture. Look for those before you move.`;
}

/** One game's count: decisions made while it was still open, and how many were Mistakes or Blunders. */
export interface GameCount {
  decisions: number;
  mistakes: number;
}

export interface MistakeRate {
  games: number;
  /** Mistakes and Blunders in every 40 of the Player's moves while the game was open. */
  per40: number;
}

export interface MistakeTrend {
  recent: MistakeRate;
  /** The games before those; null until there are enough. */
  before: MistakeRate | null;
  /** Unclear unless the two differ by more than chance would explain. */
  change: 'fewer' | 'more' | 'unclear' | null;
}

/** Fewer games than this say too little to show a rate. */
export const RATE_GAMES = 5;
/** Games on each side of a comparison. Even at 20, players who haven't changed often differ by a quarter. */
export const TREND_GAMES = 20;

function rate(games: readonly GameCount[]): { value: number; variance: number } {
  const decisions = games.reduce((n, g) => n + g.decisions, 0);
  const value = games.reduce((n, g) => n + g.mistakes, 0) / decisions;
  // Mistakes cluster in games, so the spread is measured between games, not between moves.
  const spread = games.reduce((n, g) => n + (g.mistakes - value * g.decisions) ** 2, 0);
  return { value, variance: (spread * games.length) / (games.length - 1) / decisions ** 2 };
}

/** The Player's mistake rate from their games, newest first; null while there are too few. */
export function mistakeTrend(all: readonly GameCount[]): MistakeTrend | null {
  const games = all.filter((g) => g.decisions > 0);
  if (games.length < RATE_GAMES) return null;
  const now = games.slice(0, TREND_GAMES);
  const then = games.slice(TREND_GAMES, 2 * TREND_GAMES);
  const a = rate(now);
  const recent = { games: now.length, per40: a.value * 40 };
  if (then.length < TREND_GAMES) return { recent, before: null, change: null };
  const b = rate(then);
  const z = (a.value - b.value) / Math.sqrt(a.variance + b.variance || 1);
  return { recent, before: { games: then.length, per40: b.value * 40 }, change: Math.abs(z) < 1.96 ? 'unclear' : z < 0 ? 'fewer' : 'more' };
}
