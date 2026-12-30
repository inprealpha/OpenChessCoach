// What the Player is good and weak at, counted from their own games: whether they win won games, keep
// their pieces, see a quick mate, have enough time. Each count is held against what is typical at their rating and starts
// from how far players really differ, so a gap that luck explains is never told as a trait. No Coach
// call, and nothing is kept: it is counted again each time, so it can't outlive the games it came from.
import { GRADE_THRESHOLDS } from './grader.ts';
import type { Idea, IdeaSeen } from './ideas.ts';
import { STILL_SAVED } from './resigning.ts';

/** One finished game against a rated opponent, as its record gives it. */
export interface PlayedGame {
  white: boolean;
  /** 1 for a win, 0.5 for a draw, 0 for a loss. */
  score: number;
  rating: number;
  opponent: number;
  /** Whose time ran out; undefined for a game without a clock. */
  ranOut?: 'own' | 'theirs' | 'nobody';
  /** The time control, in seconds. */
  control?: { base: number; increment: number };
}

/** One of the Player's own decisions while the game was still open, from the Engine's quick look. */
export interface Turn {
  ply: number;
  /** The Player's winning chance before the move, from -1 to 1. */
  before: number;
  /** What the move gave up. */
  loss: number;
  /** It was a mistake, and the opponent could take something of the Player's and come out ahead: how that came about. */
  left?: Left | undefined;
  /** What the Engine would have played, as UCI. */
  best?: string | undefined;
  /** What it answers to a mistake. */
  reply?: string | undefined;
}

/** What was left to be taken: could be taken before the move too, is the piece that moved, or was safe until another one moved. */
export const LEFT = ['already', 'moved', 'uncovered'] as const;
export type Left = (typeof LEFT)[number];

export interface LookedGame {
  /** When it was played. */
  at: number;
  score: number;
  /** The Player's time ran out. */
  onTime?: boolean;
  /** Who resigned while the game could still be saved. */
  gaveUp?: 'own' | 'theirs';
  turns: readonly Turn[];
  ideas: readonly IdeaSeen[];
}

export interface PlayRecord {
  /** Newest first, as is `looked`. */
  games: readonly PlayedGame[];
  looked: readonly LookedGame[];
  /** Looked through too, but never beside what is typical, which was measured on slower games. */
  bullet?: readonly LookedGame[];
  /** What the Player was rated in these games, on the Lichess scale, which the typical numbers are measured on. */
  rating: number;
  /** The same for players so many points higher on the Player's own site, the nearest first. */
  above?: readonly { points: number; rating: number }[];
}

/** `more` goes wrong there more than others do and `less` less; `no`: like other players. */
export type Verdict = 'more' | 'less' | 'no' | 'unsure' | 'few';

export interface PlayAnswer {
  verdict: Verdict;
  /** The Player's own numbers. No rule for the next game: rules of thumb teach next to nothing, a position from their own games does. What was measured to help such players may be said (`EXTRA_SECONDS`). */
  because: string[];
  /** What it costs in 100 games, in points: only of the two that can cost the most, to tell which does. */
  points?: number;
  /** What it is of all that goes wrong, where that says why it is worth working on. */
  costs?: string;
  /** The Player's number beside that of players some points higher: what to get to. No promise that the rating follows. */
  goal?: { own: string; above?: string };
  /** For pieces left to be taken: the kind that is more of theirs than of other players'. */
  mostly?: 'already' | 'moved';
}

/** What is counted, by the name it has when the Player is good at it or weak at it. Each differs between players: what is the same for everybody isn't here. */
export const TRAITS = {
  'won-games': 'Winning won games',
  taken: 'Keeping your pieces safe',
  free: 'Taking pieces when you can',
  mates: 'Seeing a quick mate',
  'opening-moves': 'The first ten moves',
  time: 'Keeping enough time',
  resigning: 'Resigning only when it’s lost',
} as const;
export type PlayTopic = keyof typeof TRAITS;
export const PLAY_TOPICS = Object.keys(TRAITS) as PlayTopic[];

// ---------- What is typical, and how far players really differ ----------
// Results: 7.1 million Lichess games of 10,788 players. Moves: what is typical at a rating from 2,000
// games looked through by this app's own Engine at its quick depth, and how far players differ from it
// from 9.2 million moves of 925 players (docs/research/play-questions.md says how to measure again).

/**
 * How much more often a player's time runs out than their opponents', as a share of their games: one standard deviation
 * of the true differences. The opponents' clocks in the same games are the measure, so no time control needs its own number.
 * It stands where long games stood: those mostly showed who doesn't resign, as players "weak" at them were lost before move 40
 * (docs/research/play-questions.md).
 */
const ON_TIME = 0.06;
/**
 * How much more often a player resigns too early than their opponents do, as a share of their games. The true spread is
 * 0.026, but most players hardly do it and a few do it all the time: a little wider finds those few after 100 games,
 * and in their later games they still did it four times as often. Two in 100 games cost half a point.
 */
const RESIGNS = { spread: 0.035, matters: 0.02 };
/** How far one game's score is from what the ratings predict, one standard deviation. */
const GAME_NOISE = 0.453;

/** Mistakes in the first ten moves: how many times as often they happen there as later at 1500 (log), how that changes per 100 points, players' true spread, and how much noisier it is than a coin toss per mistake, because mistakes come together in games. */
const EARLY = { at1500: -0.97, per100: -0.11, spread: 0.31, clumps: 1.27 };

/** Beyond this a game is decided, and mistakes in it are rare: rates count the moves before that. */
const OPEN = 0.7;
/** Every answer says so: a Player who counts their own won games or moves gets a higher number. */
const open = (t: Turn) => Math.abs(t.before) <= OPEN;
/**
 * Mistakes that leave something to be taken, as a share of a player's moves: at 1500 (log), how it changes
 * per 100 points above 1000 and below, players' true spread. Measured from 400 to 2200 (docs/research/low-ratings.md),
 * less the 1 in 19 that let the opponent mate at once, counted later on 20 players: those aren't counted as left (turns.ts).
 */
const TAKEN = { at1500: -3.345, per100: -0.094, per100Below1000: -0.173, spread: 0.235, clumps: 1.24 };
/** In how many games players leave something at least once, at 1500 and per 100 points, from 400 to 2200: in all their games, and in those they lose. */
const GAMES_WITH_TAKEN = { all: { at1500: 0.61, per100: -0.025 }, lost: { at1500: 0.76, per100: -0.02 } };
export const gamesWithTaken = (of: keyof typeof GAMES_WITH_TAKEN, rating: number): number =>
  GAMES_WITH_TAKEN[of].at1500 + (GAMES_WITH_TAKEN[of].per100 * (Math.min(2200, Math.max(400, rating)) - 1500)) / 100;
const typicallyTaken = (rating: number) => {
  const r = Math.min(2200, Math.max(400, rating));
  return Math.exp(TAKEN.at1500 + (TAKEN.per100 * (Math.max(1000, r) - 1500) + TAKEN.per100Below1000 * Math.min(0, r - 1000)) / 100);
};

/**
 * How many of the pieces left to be taken could be taken already, beside those moved there (log of the odds): the same
 * from 300 to 2200. Players differ in it, and the two halves of their games agree (docs/research/play-questions.md).
 */
const ALREADY = { typical: 0.26, spread: 0.22, clumps: 1.09 };

/** Games in which the Player's winning chance reached this were won, as good as. */
export const WON = 0.7;
/** What players of a rating score from such games, and their spread; measured from 1000 to 2200. */
const WON_GAMES = { at1500: 0.803, per100: 0.0202, spread: 0.081, noise: 0.369 };
const typicallyWon = (rating: number) => Math.min(0.95, WON_GAMES.at1500 + (WON_GAMES.per100 * (clampRating(rating) - 1500)) / 100);

/** The share of chances for an idea that players of a rating miss, as the log of the odds: measured from 600 to 2100, free pieces on 3,518 people's games, mates on those and 28 people's, the others on the 28 (docs/research/play-questions.md). `upTo`: from this rating on it stays the same. */
const MISSED: Record<Idea, { at1500: number; per100: number; upTo?: number }> = {
  'free-piece': { at1500: -1.6, per100: -0.1 },
  mate: { at1500: -1.171, per100: -0.146, upTo: 1400 },
  'knight-fork': { at1500: -0.94, per100: -0.029 },
  fork: { at1500: -0.85, per100: -0.088 },
  skewer: { at1500: -0.75, per100: -0.043 },
  'discovered-attack': { at1500: -0.1, per100: -0.043 },
};
/** `times`: how many times the odds of players of that rating. */
const typicallyMissed = (idea: Idea, rating: number, times = 1) =>
  1 / (1 + Math.exp(-(MISSED[idea].at1500 + (MISSED[idea].per100 * (Math.min(MISSED[idea].upTo ?? 2100, Math.max(600, rating)) - 1500)) / 100)) / times);
export const typicallyFound = (idea: Idea, rating: number): number => 1 - typicallyMissed(idea, rating);
/** Where chances come often enough to tell players apart: their spread, and how much noisier it is than a coin toss a chance. */
const CHANCE_SPREAD = { free: { spread: 0.25, clumps: 1.12 }, mates: { spread: 0.24, clumps: 1.36 } };

/** Differences smaller than this change nothing a Player would do: 5 points in 100 games, or a fifth more mistakes. */
const MATTERS = { points: 0.05, times: Math.log(1.2) };
/** How sure an answer has to be, and how sure it is still said once it was: on one line for both, a strength came and went every few weeks. */
const SURE = 0.75;
const STILL_SURE = 0.5;
/** Whether it was said already is worked out from the games up to then, this many ago. */
const GAMES_AGO = [100, 75, 50, 25, 0];
/** Fewer than this on either side says nothing yet. */
const MIN_GAMES = 5;
const MIN_TURNS = 20;
const MIN_MISTAKES = 10;
const MIN_CHANCES = 20;
const CLOCK_GAMES = 20;
/** From so many games slower than bullet on, there is something to work on. */
export const LOOKED_GAMES = 10;

/** The normal distribution's share below `z` (Abramowitz and Stegun 26.2.17, right to 7 decimals). */
function below(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}

/** How well a true difference explains what was seen, as the log of a likelihood. */
type Evidence = (difference: number) => number;
/** A difference seen in results, with this much luck in it. */
export const seenGap = (gap: number, noise: number): Evidence => (d) => -(((gap - d) / noise) ** 2) / 2;

/**
 * What to believe about a difference: start from how far players really differ (`spread`), weigh each
 * size by how well it explains what was seen, then ask how likely it is to be big enough to matter. A
 * positive difference is the trouble the question asks about. `said`: the answer up to then.
 */
export function judge(evidence: Evidence, spread: number, matters: number, said?: Verdict): 'more' | 'less' | 'no' | 'unsure' {
  const sizes = Array.from({ length: 401 }, (_, i) => (i / 200 - 1) * 4 * spread);
  const logs = sizes.map((d) => evidence(d) - (d / spread) ** 2 / 2);
  const top = Math.max(...logs);
  let [more, less, all] = [0, 0, 0];
  sizes.forEach((d, i) => {
    const weight = Math.exp(logs[i]! - top);
    all += weight;
    if (d >= matters) more += weight;
    if (d <= -matters) less += weight;
  });
  const sure = (side: Verdict) => (said === side ? STILL_SURE : SURE) * all;
  if (more >= sure('more')) return 'more';
  if (less >= sure('less')) return 'less';
  return all - more - less >= sure('no') ? 'no' : 'unsure';
}

/**
 * Whether a gap in score between some of the Player's games and their others is more than luck, where players' true
 * scores differ by `spread`. `less`: less trouble, so a better score there.
 */
export function fairlyJudged(gap: number, some: number, others: number, spread: number): { verdict: 'more' | 'less' | 'no' | 'unsure'; luckInTen: number } {
  const noise = GAME_NOISE * Math.sqrt(1 / some + 1 / others);
  return { verdict: judge(seenGap(-gap, noise), spread, MATTERS.points / 2), luckInTen: luckInTen(gap, noise) };
}

/** The score ratings predict, White's first move included; fitted on the same 7.1 million games. */
export function expectedScore(g: Pick<PlayedGame, 'rating' | 'opponent' | 'white'>): number {
  return 1 / (1 + 10 ** (-(0.845 * (g.rating - g.opponent) + (g.white ? 10.7 : -10.7)) / 400));
}

// ---------- The answers ----------

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const inForty = (share: number) => (40 * share).toFixed(1);
const percent = (x: number) => `${Math.round(100 * Math.min(1, Math.max(0, x)))}%`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const FEW: PlayAnswer = { verdict: 'few', because: [] };

/** How many times in ten luck alone gives a gap at least this big. */
export const luckInTen = (gap: number, noise: number) => Math.round(20 * below(-Math.abs(gap) / noise));

/**
 * How often luck alone puts something that happened in `a` of `n` games and in `b` of `m` others so far apart, or
 * further, either way (Fisher's exact test, with half the chance of what was seen, as without that a few games hide a real difference).
 */
export function luckApart([a, n]: readonly [number, number], [b, m]: readonly [number, number]): number {
  const logs = [0];
  for (let i = 1; i <= n + m; i++) logs.push(logs[i - 1]! + Math.log(i));
  const ways = (of: number, pick: number) => logs[of]! - logs[pick]! - logs[of - pick]!;
  const all = a + b;
  let [fewer, more] = [0, 0];
  for (let x = Math.max(0, all - m); x <= Math.min(n, all); x++) {
    const chance = Math.exp(ways(n, x) + ways(m, all - x) - ways(n + m, all));
    if (x <= a) fewer += x === a ? chance / 2 : chance;
    if (x >= a) more += x === a ? chance / 2 : chance;
  }
  return Math.min(1, 2 * Math.min(fewer, more));
}
/**
 * A difference is said flatly only where luck gives it less often than this. The Coach can ask about every kind of mistake in
 * every kind of game, and people ask how they are doing every evening: at one in a hundred, 4 in 100 stretches of shuffled games had a change.
 */
export const SELDOM = 0.001;

/**
 * For somebody short of time who mostly plays without extra seconds. It stands where the time left after 20 moves stood:
 * from that the Coach set them a target, and players like them who kept more time gained nothing (docs/research/play-questions.md).
 */
const FASTER = 'Players whose time runs out as often lost less on time when they moved faster, but more on the board, and scored no better.';

/**
 * What players who are weak at keeping enough time score more with extra seconds than the same players without, in
 * points in 100 games, by the minutes they start with. Others gain nothing, and at ten minutes nor do these
 * (docs/research/play-questions.md).
 */
const EXTRA_SECONDS = [
  { minutes: 3, seconds: 2, spelled: 'two', points: 6 },
  { minutes: 5, seconds: 3, spelled: 'three', points: 5 },
];

/** For somebody short of time: the games they mostly play, with extra seconds. Undefined where that wasn't measured to help. */
function extraSeconds(timed: readonly PlayedGame[]): string | undefined {
  const most = EXTRA_SECONDS.find(({ minutes }) => 2 * timed.filter(({ control }) => control?.base === 60 * minutes && !control.increment).length > timed.length);
  return most && `Players whose time runs out as often scored about ${most.points} points more in 100 games with ${most.spelled} extra seconds a move (${most.minutes}+${most.seconds}).`;
}

/** What such a game was still worth: in rapid and blitz about 1 in 4 was being won when the time ran out, and 1 in 5 was open (docs/research/play-questions.md). */
const LOST_ON_TIME = 0.37;

function time({ games }: PlayRecord, said?: Verdict): PlayAnswer {
  const timed = games.filter((g) => g.ranOut !== undefined);
  if (timed.length < CLOCK_GAMES) return FEW;
  const [own, theirs] = (['own', 'theirs'] as const).map((who) => timed.filter((g) => g.ranOut === who).length) as [number, number];
  // One more on the clock than there were, so that a few games without any don't look certain.
  const verdict = judge(seenGap((own - theirs) / timed.length, Math.sqrt(own + theirs + 1) / timed.length), ON_TIME, MATTERS.points, said);
  const extra = verdict === 'more' ? extraSeconds(timed) : undefined;
  return {
    verdict,
    points: (100 * LOST_ON_TIME * own) / timed.length,
    because: [
      `In your last ${timed.length} rated games slower than bullet your time ran out ${count(own, 'time')}, and your opponents’ ${count(theirs, 'time')}.`,
      ...(verdict === 'more' && 2 * timed.filter(({ control }) => !control?.increment).length > timed.length ? [FASTER] : []),
      ...(extra ? [extra] : []),
    ],
  };
}

/** So many losses are looked at: from 20, a third or more on time went on in 4 to 6 of the next 10, where 2 or 3 are usual (docs/research/play-questions.md). */
export const LAST_LOSSES = 20;
const MANY_ON_TIME = 1 / 3;

/**
 * What to say beside a game lost on time, for somebody who loses many that way. Of all that a Player's last losses can
 * share, only this is theirs: anything else came as often in losses mixed from other people's games.
 * `losses`: the newest first, slower than bullet, whether each was on time. Undefined for everybody else.
 */
export function onTimeSays(losses: readonly boolean[], record: PlayRecord, control: PlayedGame['control']): string | undefined {
  const last = losses.slice(0, LAST_LOSSES);
  const onTime = last.filter(Boolean).length;
  if (last.length < LAST_LOSSES || onTime < MANY_ON_TIME * LAST_LOSSES) return undefined;
  const timed = record.games.filter((g) => g.ranOut !== undefined);
  // Only for whom it was measured, and beside a game they could have played with extra seconds.
  const extra = answerTopic('time', record).verdict === 'more' && EXTRA_SECONDS.some(({ minutes }) => control?.base === 60 * minutes && !control.increment) ? extraSeconds(timed) : undefined;
  return [`Your time ran out in ${onTime} of your last ${LAST_LOSSES} losses.`, ...(extra ? [extra] : [])].join(' ');
}

function resigning({ looked }: PlayRecord, said?: Verdict): PlayAnswer {
  if (looked.length < CLOCK_GAMES) return FEW;
  const [own, theirs] = (['own', 'theirs'] as const).map((who) => looked.filter((g) => g.gaveUp === who).length) as [number, number];
  const verdict = judge(seenGap((own - theirs) / looked.length, Math.sqrt(own + theirs + 1) / looked.length), RESIGNS.spread, RESIGNS.matters, said);
  return { verdict, because: [`In your last ${looked.length} games slower than bullet you resigned ${count(own, 'time')} when the game wasn’t lost yet, and your opponents ${count(theirs, 'time')}.${own ? ` From such positions ${STILL_SAVED}.` : ''}`] };
}

const FIRST_MOVES = 20;

/** The Player's decisions that what is counted from the moves is about. */
export const ABOUT = {
  'won-games': (t: Turn) => t.before >= WON,
  'opening-moves': (t: Pick<Turn, 'ply'>) => t.ply <= FIRST_MOVES,
  taken: (t: Turn) => !!t.left,
};
/** The chances that what is counted from the named ideas is about. */
export const CHANCES = { free: 'free-piece', mates: 'mate' } as const satisfies Partial<Record<PlayTopic, Idea>>;

/** Nobody stronger was measured. */
const MEASURED_TO = 2200;
/** What is typical, but for pieces left to be taken, was fitted from 1000 to 2200; from 400 on it is as at 1000 (docs/research/low-ratings.md). */
const clampRating = (rating: number) => Math.min(MEASURED_TO, Math.max(1000, rating));
const isMistake = (t: Turn) => t.loss >= GRADE_THRESHOLDS.Mistake;
/** Whether the Player went wrong with a move of the kind `about`: many of those it counts were good. */
export const wentWrong = (about: keyof typeof ABOUT, t: Turn): boolean => ABOUT[about](t) && isMistake(t);

function openingMoves(record: PlayRecord, said?: Verdict): PlayAnswer {
  const turns = record.looked.flatMap((g) => g.turns).filter(open);
  const [early, later] = [turns.filter(ABOUT['opening-moves']), turns.filter((t) => t.ply > FIRST_MOVES)];
  const [wrong, wrongLater] = [early.filter(isMistake).length, later.filter(isMistake).length];
  if (early.length < MIN_TURNS || later.length < MIN_TURNS || wrong + wrongLater < MIN_MISTAKES) return FEW;
  const typical = EARLY.at1500 + (EARLY.per100 * (clampRating(record.rating) - 1500)) / 100;
  // Of all the mistakes, how many come early depends only on how often they happen there and later.
  const odds = (early.length / later.length) * Math.exp(typical);
  const verdict = judge((d) => {
    const share = 1 / (1 + 1 / (odds * Math.exp(d)));
    return (wrong * Math.log(share) + wrongLater * Math.log(1 - share)) / EARLY.clumps;
  }, EARLY.spread, MATTERS.times, said);
  return { verdict, because: [`Up to move 10 you went wrong on ${percent(wrong / early.length)} of your moves (${wrong} of ${early.length}, while the game was open). Going by the rest of your moves, ${percent((wrongLater / later.length) * Math.exp(typical))} would be usual.`] };
}

function wonGames({ looked, bullet = [], rating }: PlayRecord, said?: Verdict): PlayAnswer {
  const [won, fast] = [looked, bullet].map((of) => of.filter((g) => g.turns.some(ABOUT['won-games']))) as [LookedGame[], LookedGame[]];
  if (won.length < MIN_GAMES) return FEW;
  const typical = typicallyWon(rating);
  const seen = mean(won.map((g) => g.score));
  const noise = WON_GAMES.noise / Math.sqrt(won.length);
  const onTime = won.filter((g) => g.onTime).length;
  const verdict = judge(seenGap(typical - seen, noise), WON_GAMES.spread, MATTERS.points, said);
  return { verdict, because: [`In ${count(won.length, 'game')} slower than bullet you were winning but it wasn’t over yet, and you scored ${percent(seen)} in them. Players of your strength score ${percent(typical)} from there.${onTime ? ` Of the ${won.filter((g) => g.score < 1).length} you didn’t win, ${onTime} ${onTime === 1 ? 'was' : 'were'} lost on time.` : ''}`, ...(fast.length ? [`In bullet you won ${fast.filter((g) => g.score === 1).length} of the ${fast.length} you were winning.`] : [])] };
}

/** Whether more of what they leave could be taken already, or was moved there, than for others. */
function mostlyLeft(looked: readonly LookedGame[]): PlayAnswer['mostly'] {
  const verdict = GAMES_AGO.reduce<Verdict | undefined>((said, ago) => {
    const left = looked.slice(ago).flatMap((g) => g.turns).filter(open);
    const [already, moved] = (['already', 'moved'] as const).map((kind) => left.filter((t) => t.left === kind).length) as [number, number];
    return judge((d) => {
      const share = 1 / (1 + Math.exp(-(ALREADY.typical + d)));
      return (already * Math.log(share) + moved * Math.log(1 - share)) / ALREADY.clumps;
    }, ALREADY.spread, MATTERS.times, said);
  }, undefined);
  return verdict === 'more' ? 'already' : verdict === 'less' ? 'moved' : undefined;
}

/** How the pieces came to be left. */
function leftHow(turns: readonly Turn[]): string {
  const [already, moved, uncovered] = LEFT.map((kind) => turns.filter((t) => t.left === kind).length) as [number, number, number];
  return `${already} could be taken before your move too, ${moved} you moved to where they could be taken, and ${uncovered} your move left without cover.`;
}
/** Which way is more theirs than other players'. */
const MOSTLY = {
  already: ' More often than with other players, it could be taken before your move too.',
  moved: ' More often than other players, you move it there yourself.',
};

/**
 * How often players a little higher leave something, in games as long as the Player's. Each 200 points it is a sixth to a
 * third less often, and luck moves 300 games by 4 to 8 in 100. Somebody who does nearly as well as those is told of the next,
 * and of nobody where nothing is far enough: "12 times. Players 200 points higher: 11" made two of three simulated players doubt the advice.
 */
function lessTaken(left: number, turns: number, { looked, above = [] }: PlayRecord): PlayAnswer['goal'] {
  const inTen = (share: number) => Math.round((10 * share * turns) / looked.length);
  const own = inTen(left / turns);
  const next = above.map(({ points, rating }) => ({ points, times: inTen(typicallyTaken(rating)) })).find(({ times }) => own / times >= Math.exp(MATTERS.times));
  const furthest = above.at(-1);
  if (!furthest) return undefined;
  const beside = next ? `Players ${next.points} points higher: ${count(next.times, 'time')} in 10 games.` : own <= inTen(typicallyTaken(furthest.rating)) ? `You leave as few as players ${furthest.points} points higher.` : undefined;
  return { own: `In 10 games you leave something to be taken ${count(own, 'time')}.`, ...(beside ? { above: beside } : {}) };
}

const cost = (of: readonly Turn[]) => of.reduce((sum, t) => sum + t.loss, 0);

function taken(record: PlayRecord, said?: Verdict): PlayAnswer {
  const turns = record.looked.flatMap((g) => g.turns).filter(open);
  const left = turns.filter(ABOUT.taken).length;
  if (record.looked.length < LOOKED_GAMES) return FEW;
  const { clumps, spread } = TAKEN;
  const typical = typicallyTaken(record.rating);
  const verdict = judge((d) => (left * d - turns.length * typical * Math.exp(d)) / clumps, spread, MATTERS.times, said);
  const mostly = mostlyLeft(record.looked);
  const goal = left ? lessTaken(left, turns.length, record) : undefined;
  const numbers = `In ${count(record.looked.length, 'game')} you left a piece or pawn to be taken ${count(left, 'time')}, taken or not: ${inForty(left / turns.length)} in every 40 moves while the game was open. Players of your strength do it ${inForty(typical)} times.`;
  return {
    verdict,
    // Winning chances go from -1 to 1, a point from 0 to 1.
    points: (100 * cost(turns.filter(ABOUT.taken))) / 2 / record.looked.length,
    // Not that they leave less than most players, where they do: beside "What to work on", eight of eight readers called it a contradiction, with "even so" and with "still what costs you most".
    // Nor "more often than other players" of the way it happens: that is a share of theirs, and read alone it says that they do it more.
    ...(left ? { costs: `What you leave to be taken is ${percent(cost(turns.filter(ABOUT.taken)) / cost(turns.filter(isMistake)))} of all that your mistakes cost you.${mostly && verdict !== 'less' ? MOSTLY[mostly] : ''}` } : {}),
    ...(goal ? { goal } : {}),
    because: [numbers, ...(left ? [leftHow(turns)] : [])],
    ...(mostly ? { mostly } : {}),
  };
}

/**
 * What players of the next level do, for "What does somebody 200 points higher do that I don't?". Without it the Coach
 * answered that the app hasn't counted them, whenever the goal named somebody else. Only what is worth points there: given their
 * share of quick mates too, it called those the main thing, and missing them costs next to nothing (docs/research/play-questions.md).
 */
export function nextLevel({ looked, rating, above = [] }: Pick<PlayRecord, 'looked' | 'rating' | 'above'>): string | undefined {
  const next = above[0];
  if (!next || next.rating > MEASURED_TO || looked.length < LOOKED_GAMES) return undefined;
  const turns = looked.flatMap((g) => g.turns).filter(open).length;
  const taken = (of: number) => Math.round((10 * typicallyTaken(of) * turns) / looked.length);
  return `Players ${next.points} points higher leave something to be taken ${count(taken(next.rating), 'time')} in 10 games, and players of the Player's strength ${taken(rating)} (it can happen several times in one game). Once they are winning they score ${percent(typicallyWon(next.rating))}, and players of the Player's strength ${percent(typicallyWon(rating))}. Of what separates players of 900 from players of 1800, two thirds is what they leave to be taken and a quarter is what they miss when the opponent leaves something.`;
}

/** A game begun this long after the one before it still belongs to the same sitting. */
const SAME_SITTING = 60 * 60_000;
const LATE_IN_SITTING = 6;

/**
 * Whether they do worse right after a loss or late in a sitting, which players ask after a bad evening. Without it the Coach
 * said that the app hasn't counted it, and then made up a rule, "stop after two losses", that they still quoted days later.
 * One player's games can't show a difference this small, so what 38,849 players show stands beside their own count.
 */
export function playingOn(games: readonly (PlayedGame & { at: number })[]): string | undefined {
  if (games.length < LOOKED_GAMES) return undefined;
  const inOrder = games.toSorted((a, b) => a.at - b.at);
  const afterLoss: PlayedGame[] = [];
  const late: PlayedGame[] = [];
  let nth = 0;
  for (const [i, game] of inOrder.entries()) {
    const last = inOrder[i - 1];
    const playedOn = !!last && game.at - last.at <= SAME_SITTING;
    nth = playedOn ? nth + 1 : 1;
    if (playedOn && last.score === 0) afterLoss.push(game);
    if (nth >= LATE_IN_SITTING) late.push(game);
  }
  const says = (of: readonly PlayedGame[], which: string) =>
    of.length < LOOKED_GAMES ? [] : [`${which} they scored ${percent(mean(of.map((g) => g.score)))} (${of.length} games, ${percent(mean(of.map(expectedScore)))} expected against those opponents)`];
  const own = [...says(afterLoss, 'in games begun within an hour of a loss'), ...says(late, 'from the sixth game of a sitting on')];
  return `Playing on after a loss, and long sittings: ${own.length ? `${own.join(', and ')}. A few points either way are luck. ` : ''}Of 38,849 players, each compared with themselves, playing on after a loss costs 0.2 points in 100 games, after three losses in a row 1 point, and late in a long sitting nothing. So give no rule about when to stop.`;
}

const FOUND = {
  free: (took: number, all: number, typical: string) => `You could simply take a piece ${count(all, 'time')}, trades left out, and you did ${took} times (${percent(took / all)}). Players of your strength do in ${typical}.`,
  mates: (took: number, all: number, typical: string) => `You had a mate in one or two moves ${count(all, 'time')} and played one ${took} times (${percent(took / all)}). Players of your strength do in ${typical}.`,
};

function chances(topic: keyof typeof CHANCES, { looked, rating }: PlayRecord, said?: Verdict): PlayAnswer {
  const seen = looked.flatMap((g) => g.ideas).filter((s) => s.idea === CHANCES[topic]);
  const [took, missed] = [seen.filter((s) => s.did === 'took').length, seen.filter((s) => s.did === 'missed').length];
  if (took + missed < MIN_CHANCES) return FEW;
  const { spread, clumps } = CHANCE_SPREAD[topic];
  const share = (d: number) => typicallyMissed(CHANCES[topic], rating, Math.exp(d));
  const verdict = judge((d) => (missed * Math.log(share(d)) + took * Math.log(1 - share(d))) / clumps, spread, MATTERS.times, said);
  return { verdict, because: [FOUND[topic](took, took + missed, percent(1 - share(0)))] };
}

// ---------- Which games were those? ----------

/** What the last games behind a number are called, where they are only a part of what it counts. */
export const LAST_ONES: Partial<Record<PlayTopic, string>> = { 'won-games': 'Last not won', free: 'Last missed', mates: 'Last missed' };

/** The same where only one kind of lost piece is linked. */
export const LAST_OF: Record<NonNullable<PlayAnswer['mostly']>, string> = { already: 'Last left there', moved: 'Last moved there' };

/** The move that cost the most, of those that count. */
const worst = ({ turns }: LookedGame, counts: (t: Turn) => boolean) => turns.filter((t) => open(t) && counts(t)).sort((a, b) => b.loss - a.loss)[0]?.ply;
/** Whether a move that left something also missed a chance: then that is what its Review and Second chances talk about, and it shows nobody how they leave pieces. */
export const missedToo = ({ ideas }: Pick<LookedGame, 'ideas'>, { ply }: Pick<Turn, 'ply'>): boolean => ideas.some((s) => s.ply === ply && s.did === 'missed');
/** The Player's last missed chance for an idea in a game. */
export const missedIn = (idea: Idea, { ideas }: LookedGame): number | undefined => ideas.findLast((s) => s.idea === idea && s.did === 'missed')?.ply;

/**
 * The games in which what an answer counts went wrong, newest first, with the move where it did; without one, it was the
 * end of the game. From the record the answer counted, so nobody is sent to a game that isn't in the number.
 * `mostly`: where one kind of lost piece is the Player's weakness, the games are of that kind.
 */
export function gamesBehind<P extends PlayedGame, L extends LookedGame>(topic: PlayTopic, { games, looked }: { games: readonly P[]; looked: readonly L[] }, mostly?: PlayAnswer['mostly']): { game: P | L; ply?: number }[] {
  if (topic === 'time') return games.filter((g) => g.ranOut === 'own').map((game) => ({ game }));
  if (topic === 'resigning') return looked.filter((g) => g.gaveUp === 'own').map((game) => ({ game }));
  const at = (g: L): number | undefined => {
    switch (topic) {
      case 'won-games': return g.score < 1 ? (g.turns.findLast((t) => wentWrong('won-games', t)) ?? g.turns.findLast(ABOUT['won-games']))?.ply : undefined;
      case 'taken': return worst(g, (t) => (mostly ? t.left === mostly : ABOUT.taken(t)) && !missedToo(g, t));
      case 'opening-moves': return worst(g, (t) => wentWrong('opening-moves', t));
      case 'free': case 'mates': return missedIn(CHANCES[topic], g);
    }
  };
  return looked.flatMap((game) => { const ply = at(game); return ply === undefined ? [] : [{ game, ply }]; });
}

// ---------- Has it changed? ----------
/** How often a Player left something, over some games: the times, and the moves while the game was open. */
export interface LeftOver { times: number; moves: number }
export const leftOver = (turns: readonly Turn[]): LeftOver => {
  const known = turns.filter(open);
  return { times: known.filter(ABOUT.taken).length, moves: known.length };
};

/**
 * How often luck alone puts what they left in some games so far from what they left in others. Counted by the move, as "in
 * how many games" is nearly always yes: when somebody leaves half as much, 40 games show it 59 times in 100 this way, and
 * showed it 19 times that way (docs/research/play-questions.md).
 */
export function luckInLeft(now: LeftOver, then: LeftOver): number {
  const [all, share] = [now.times + then.times, now.moves / (now.moves + then.moves)];
  return all && share > 0 && share < 1 ? 2 * below(-Math.abs(now.times - all * share) / Math.sqrt(TAKEN.clumps * all * share * (1 - share))) : 1;
}

// Others of the Player's rating get better with them, so somebody who climbs stays "like other players" in
// everything above. This holds the Player against themselves, in what changes enough for games to show it.

/** How many games are held against as many older ones: with 100, luck speaks as often and a real change less. */
const SIDE_GAMES = 150;
/** How many times luck's usual reach a change is before it is said, and while it still is. In a year without any, 1 in 10 players hears of one (docs/research/play-questions.md). */
const CHANGED = 2.5;
const STILL_CHANGED = 1.5;
const CHANGES: { [T in PlayTopic]?: { of: (t: Turn) => boolean; wrong: (t: Turn) => boolean; clumps: number; number: (share: number) => string; says: (number: string) => string } } = {
  taken: { of: () => true, wrong: ABOUT.taken, clumps: TAKEN.clumps, number: inForty, says: (n) => `left something to be taken ${n} times in every 40 moves` },
  'opening-moves': { of: ABOUT['opening-moves'], wrong: isMistake, clumps: EARLY.clumps, number: percent, says: (n) => `went wrong on ${n} of your moves up to move 10` },
};

export interface Change {
  better: boolean;
  /** The Player's own numbers, then and now. */
  says: string;
}

/** What the Player got better or worse at since their oldest games in `looked`, newest first; null where luck could be all of it. */
export function changeIn(topic: PlayTopic, looked: readonly LookedGame[]): Change | null {
  const change = CHANGES[topic];
  if (!change) return null;
  let said: Change | null = null;
  for (const ago of GAMES_AGO) {
    const games = looked.slice(ago);
    if (games.length < 2 * SIDE_GAMES) continue;
    const [now, then] = [games.slice(0, SIDE_GAMES), games.slice(-SIDE_GAMES)].map((side) => {
      const turns = side.flatMap((g) => g.turns).filter((t) => open(t) && change.of(t));
      const wrong = turns.filter(change.wrong).length;
      return { share: wrong / turns.length, wrong: wrong + 0.5, turns: turns.length };
    }) as [Side, Side];
    const size = Math.log(now.wrong / now.turns / (then.wrong / then.turns)) / Math.sqrt(change.clumps * (1 / now.wrong + 1 / then.wrong));
    const better = size < 0;
    if (!(Math.abs(size) >= (said?.better === better ? STILL_CHANGED : CHANGED))) {
      said = null;
      continue;
    }
    const until = new Date(games.at(-SIDE_GAMES)!.at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    said = { better, says: `In your last ${SIDE_GAMES} games slower than bullet you ${change.says(change.number(now.share))} while the game was open. In the ${SIDE_GAMES} up to ${until} it was ${change.number(then.share)}.` };
  }
  return said;
}
type Side = Record<'share' | 'wrong' | 'turns', number>;

const ANSWERS: Record<PlayTopic, (record: PlayRecord, said?: Verdict) => PlayAnswer> = {
  'won-games': wonGames,
  taken,
  free: (record, said) => chances('free', record, said),
  mates: (record, said) => chances('mates', record, said),
  'opening-moves': openingMoves,
  time,
  resigning,
};

export function answerTopic(topic: PlayTopic, { games, looked, ...rest }: PlayRecord): PlayAnswer {
  const [first, ...later] = GAMES_AGO.map((ago) => ({ games: games.slice(ago), looked: looked.slice(ago), ...rest }));
  return later.reduce((before, then) => ANSWERS[topic](then, before.verdict), ANSWERS[topic](first!));
}
