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

/** Works out when a position comes back from its tries, oldest first. */
export function schedule(tries: readonly Try[]): Schedule {
  const firsts = tries.filter((t) => t.first);
  const last = firsts.at(-1);
  let streak = 0;
  for (let i = firsts.length - 1; i >= 0 && firsts[i]!.sound; i--) streak++;
  if (streak >= FIXED_AFTER) return { streak, fixed: true, due: null };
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
