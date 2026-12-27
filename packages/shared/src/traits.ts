// What the Player is good and weak at, counted from their own games: whether they win won games, keep
// their pieces, see a quick mate. Each count is held against what is typical at their rating and starts
// from how far players really differ, so a gap that luck explains is never told as a trait. No Coach
// call, and nothing is kept: it is counted again each time, so it can't outlive the games it came from.
import { GRADE_THRESHOLDS } from './grader.ts';
import type { Idea, IdeaSeen } from './ideas.ts';

/** One finished game against a rated opponent, as its record gives it. */
export interface PlayedGame {
  white: boolean;
  /** 1 for a win, 0.5 for a draw, 0 for a loss. */
  score: number;
  rating: number;
  opponent: number;
  /** Full moves played. */
  moves: number;
}

/** One of the Player's own decisions while the game was still open, from the Engine's quick look. */
export interface Turn {
  ply: number;
  /** The Player's winning chance before the move, from -1 to 1. */
  before: number;
  /** What the move gave up. */
  loss: number;
  /** It was a mistake, and the opponent could take something of the Player's and come out ahead. */
  left: boolean;
}

export interface LookedGame {
  score: number;
  turns: readonly Turn[];
  ideas: readonly IdeaSeen[];
}

export interface PlayRecord {
  games: readonly PlayedGame[];
  looked: readonly LookedGame[];
  /** The Player's rating on the Lichess scale, which the typical numbers are measured on. */
  rating: number;
}

/** `more` goes wrong there more than others do and `less` less; `no`: like other players. */
export type Verdict = 'more' | 'less' | 'no' | 'unsure' | 'few';

export interface PlayAnswer {
  verdict: Verdict;
  /** The Player's own numbers and how sure they are. No rule for the next game: rules of thumb teach next to nothing, a position from their own games does. */
  because: string[];
}

/** What is counted, by the name it has when the Player is good at it or weak at it. Each differs between players: what is the same for everybody isn't here. */
export const TRAITS = {
  'won-games': 'Winning won games',
  taken: 'Keeping your pieces safe',
  free: 'Taking what is left for you',
  mates: 'Seeing a quick mate',
  'opening-moves': 'The first ten moves',
  'long-games': 'Long games',
} as const;
export type PlayTopic = keyof typeof TRAITS;
export const PLAY_TOPICS = Object.keys(TRAITS) as PlayTopic[];

// ---------- What is typical, and how far players really differ ----------
// Results: 7.1 million Lichess games of 10,788 players. Moves: what is typical at a rating from 2,000
// games looked through by this app's own Engine at its quick depth, and how far players differ from it
// from 9.2 million moves of 925 players (docs/research/play-questions.md says how to measure again).

/** Results in long games: one standard deviation of players' true differences, in points a game. */
const LONG_GAMES = 0.092;
/** How far one game's score is from what the ratings predict, one standard deviation. */
const GAME_NOISE = 0.453;

/** Mistakes in the first ten moves: how many times as often they happen there as later at 1500 (log), how that changes per 100 points, players' true spread, and how much noisier it is than a coin toss per mistake, because mistakes come together in games. */
const EARLY = { at1500: -0.926, per100: -0.103, spread: 0.31, clumps: 1.27 };

/** Beyond this a game is decided, and mistakes in it are rare: rates count the moves before that. */
const OPEN = 0.7;
/** Every answer says so: a Player who counts their own won games or moves gets a higher number. */
const open = (t: Turn) => Math.abs(t.before) <= OPEN;
/**
 * Mistakes that leave something to be taken, as a share of a player's moves: at 1500 (log), how it changes
 * per 100 points above 1000 and below, players' true spread. Measured from 400 to 2200 (docs/research/low-ratings.md).
 */
const TAKEN = { at1500: -3.29, per100: -0.094, per100Below1000: -0.173, spread: 0.235, clumps: 1.24 };
const typicallyTaken = (rating: number) => {
  const r = Math.min(2200, Math.max(400, rating));
  return Math.exp(TAKEN.at1500 + (TAKEN.per100 * (Math.max(1000, r) - 1500) + TAKEN.per100Below1000 * Math.min(0, r - 1000)) / 100);
};

/** Games in which the Player's winning chance reached this were won, as good as. */
const WON = 0.7;
/** What players of a rating score from such games, and their spread; measured from 1000 to 2200. */
const WON_GAMES = { at1500: 0.803, per100: 0.0202, spread: 0.081, noise: 0.369 };

/** The share of chances for an idea that players of a rating miss, as the log of the odds: measured from 600 to 2100 on 28 people's games (docs/research/play-questions.md). */
const MISSED: Record<Idea, { at1500: number; per100: number }> = {
  'free-piece': { at1500: -2.5, per100: -0.133 },
  mate: { at1500: -1.6, per100: -0.056 },
  'knight-fork': { at1500: -0.94, per100: -0.029 },
  fork: { at1500: -0.85, per100: -0.088 },
  skewer: { at1500: -0.67, per100: -0.043 },
  'discovered-attack': { at1500: -0.67, per100: -0.043 },
};
/** `times`: how many times the odds of players of that rating. */
const typicallyMissed = (idea: Idea, rating: number, times = 1) =>
  1 / (1 + Math.exp(-(MISSED[idea].at1500 + (MISSED[idea].per100 * (Math.min(2100, Math.max(600, rating)) - 1500)) / 100)) / times);
export const typicallyFound = (idea: Idea, rating: number): number => 1 - typicallyMissed(idea, rating);
/** Where chances come often enough to tell players apart: their spread, and how much noisier it is than a coin toss a chance. */
const CHANCE_SPREAD = { free: { spread: 0.25, clumps: 1.12 }, mates: { spread: 0.35, clumps: 1.38 } };

/** Differences smaller than this change nothing a Player would do: 5 points in 100 games, or a fifth more mistakes. */
const MATTERS = { points: 0.05, times: Math.log(1.2) };
/** How sure an answer has to be. */
const SURE = 0.7;
/** Fewer than this on either side says nothing yet. */
const MIN_GAMES = 5;
const MIN_TURNS = 20;
const MIN_MISTAKES = 10;
const MIN_CHANCES = 20;
/** A count over the Player's games says nothing about fewer. */
const LOOKED_GAMES = 10;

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
 * positive difference is the trouble the question asks about.
 */
export function judge(evidence: Evidence, spread: number, matters: number, sure = SURE): 'more' | 'less' | 'no' | 'unsure' {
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
  if (more >= sure * all) return 'more';
  if (less >= sure * all) return 'less';
  return all - more - less >= sure * all ? 'no' : 'unsure';
}

/** The score ratings predict, White's first move included; fitted on the same 7.1 million games. */
export function expectedScore(g: Pick<PlayedGame, 'rating' | 'opponent' | 'white'>): number {
  return 1 / (1 + 10 ** (-(0.845 * (g.rating - g.opponent) + (g.white ? 10.7 : -10.7)) / 400));
}

// ---------- The answers ----------

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const percent = (x: number) => `${Math.round(100 * Math.min(1, Math.max(0, x)))}%`;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const few = (what: string): PlayAnswer => ({ verdict: 'few', because: [what] });

/** How often luck alone gives a gap at least this big. */
function luck(gap: number, noise: number): string {
  const p = 2 * below(-Math.abs(gap) / noise);
  const inTen = Math.round(p * 10);
  return inTen >= 1 ? `Luck alone gives a gap that size ${inTen >= 10 ? 'nearly every time' : `about ${inTen} ${inTen === 1 ? 'time' : 'times'} in 10`}.` : 'Luck alone seldom gives a gap that size.';
}

function longGames(games: readonly PlayedGame[]): PlayAnswer {
  const long = games.filter((g) => g.moves > 40);
  const short = games.filter((g) => g.moves <= 40);
  if (long.length < MIN_GAMES || short.length < MIN_GAMES) return few('It takes at least 5 rated games on each side of move 40.');
  const over = (gs: readonly PlayedGame[]) => mean(gs.map((g) => g.score - expectedScore(g)));
  const gap = over(long) - over(short);
  const noise = GAME_NOISE * Math.sqrt(1 / long.length + 1 / short.length);
  const verdict = judge(seenGap(-gap, noise), LONG_GAMES, MATTERS.points);
  const numbers = `You scored ${percent(mean(long.map((g) => g.score)))} in games past move 40 (${count(long.length, 'game')}). Going by the ratings and your other games, it would be ${percent(mean(long.map(expectedScore)) + over(short))}.`;
  return { verdict, because: [numbers, luck(gap, noise)] };
}

const FIRST_MOVES = 20;

/** The Player's decisions that what is counted from the moves is about. */
export const ABOUT = {
  'won-games': (t: Turn) => t.before >= WON,
  'opening-moves': (t: Turn) => t.ply <= FIRST_MOVES,
  taken: (t: Turn) => t.left,
};
/** The chances that what is counted from the named ideas is about. */
export const CHANCES = { free: 'free-piece', mates: 'mate' } as const satisfies Partial<Record<PlayTopic, Idea>>;

/** What is typical, but for pieces left to be taken, was fitted from 1000 to 2200; from 400 on it is as at 1000 (docs/research/low-ratings.md). */
const clampRating = (rating: number) => Math.min(2200, Math.max(1000, rating));
const isMistake = (t: Turn) => t.loss >= GRADE_THRESHOLDS.Mistake;
function openingMoves(record: PlayRecord): PlayAnswer {
  const turns = record.looked.flatMap((g) => g.turns).filter(open);
  const [early, later] = [turns.filter(ABOUT['opening-moves']), turns.filter((t) => t.ply > FIRST_MOVES)];
  const [wrong, wrongLater] = [early.filter(isMistake).length, later.filter(isMistake).length];
  const missing = [
    [MIN_TURNS - early.length, 'more move by move 10', 'more moves by move 10'],
    [MIN_TURNS - later.length, 'more move after move 10', 'more moves after move 10'],
    [MIN_MISTAKES - wrong - wrongLater, 'more mistake'],
  ] as const;
  const needs = missing.filter(([n]) => n > 0).map(([n, one, many]) => count(n, one, many));
  if (needs.length) return few(`Still needed, while the game is open: ${needs.join(', ')}.`);
  const typical = EARLY.at1500 + (EARLY.per100 * (clampRating(record.rating) - 1500)) / 100;
  // Of all the mistakes, how many come early depends only on how often they happen there and later.
  const odds = (early.length / later.length) * Math.exp(typical);
  const verdict = judge((d) => {
    const share = 1 / (1 + 1 / (odds * Math.exp(d)));
    return (wrong * Math.log(share) + wrongLater * Math.log(1 - share)) / EARLY.clumps;
  }, EARLY.spread, MATTERS.times);
  const seen = wrong / early.length;
  const expected = (wrongLater / later.length) * Math.exp(typical);
  const numbers = `While the game was open, you went wrong on ${wrong} of your ${early.length} moves up to move 10 (${percent(seen)}). For a player of your strength, going by the rest of your moves, it would be ${percent(expected)}.`;
  if (verdict === 'unsure') return { verdict, because: [numbers, `Players do differ here, and ${count(record.looked.length, 'game')} can’t settle it.`] };
  return { verdict, because: [numbers, ...(verdict === 'no' && seen >= expected * Math.exp(MATTERS.times) ? ['The gap looks like luck.'] : [])] };
}

function wonGames({ looked, rating }: PlayRecord): PlayAnswer {
  const won = looked.filter((g) => g.turns.some(ABOUT['won-games']));
  if (won.length < MIN_GAMES) return few(`It takes ${MIN_GAMES} games in which you were winning but it wasn’t over yet. You have had ${won.length} in ${count(looked.length, 'game')}.`);
  const typical = Math.min(0.95, WON_GAMES.at1500 + (WON_GAMES.per100 * (clampRating(rating) - 1500)) / 100);
  const seen = mean(won.map((g) => g.score));
  const noise = WON_GAMES.noise / Math.sqrt(won.length);
  const verdict = judge(seenGap(typical - seen, noise), WON_GAMES.spread, MATTERS.points);
  const numbers = `In ${count(won.length, 'game')} you were winning but it wasn’t over yet, and you scored ${percent(seen)} in them. Players of your strength score ${percent(typical)} from there.`;
  if (verdict === 'unsure') return { verdict, because: [numbers, 'Players do differ here. More games will settle it.'] };
  return { verdict, because: [numbers] };
}

function taken(record: PlayRecord): PlayAnswer {
  const turns = record.looked.flatMap((g) => g.turns).filter(open);
  const left = turns.filter(ABOUT.taken).length;
  if (record.looked.length < LOOKED_GAMES) return few(`It takes ${LOOKED_GAMES} games against other people. You have ${record.looked.length} so far.`);
  const { clumps, spread } = TAKEN;
  const typical = typicallyTaken(record.rating);
  const verdict = judge((d) => (left * d - turns.length * typical * Math.exp(d)) / clumps, spread, MATTERS.times);
  const inForty = (share: number) => (40 * share).toFixed(1);
  const numbers = `In ${count(record.looked.length, 'game')} you left something to be taken ${count(left, 'time')}: ${inForty(left / turns.length)} in every 40 moves while the game was open. Players of your strength do it ${inForty(typical)} times.`;
  if (verdict === 'unsure') return { verdict, because: [numbers, `Players do differ here, and ${count(record.looked.length, 'game')} can’t settle it.`] };
  return { verdict, because: [numbers] };
}

const FOUND = {
  free: (took: number, all: number, typical: string) => `Your opponents left ${all} pieces you could simply take, with nothing else as good, and you took ${took} (${percent(took / all)}). Players of your strength take ${typical}.`,
  mates: (took: number, all: number, typical: string) => `You had a mate in one or two moves ${count(all, 'time')} and went for mate ${took} times (${percent(took / all)}). Players of your strength do in ${typical}.`,
};

function chances(topic: keyof typeof CHANCES, { looked, rating }: PlayRecord): PlayAnswer {
  const seen = looked.flatMap((g) => g.ideas).filter((s) => s.idea === CHANCES[topic]);
  const [took, missed] = [seen.filter((s) => s.did === 'took').length, seen.filter((s) => s.did === 'missed').length];
  if (took + missed < MIN_CHANCES) return few(`It takes ${MIN_CHANCES} chances. You have had ${took + missed} in ${count(looked.length, 'game')}.`);
  const { spread, clumps } = CHANCE_SPREAD[topic];
  const share = (d: number) => typicallyMissed(CHANCES[topic], rating, Math.exp(d));
  const verdict = judge((d) => (missed * Math.log(share(d)) + took * Math.log(1 - share(d))) / clumps, spread, MATTERS.times);
  return { verdict, because: [FOUND[topic](took, took + missed, percent(1 - share(0)))] };
}

export function answerTopic(topic: PlayTopic, record: PlayRecord): PlayAnswer {
  switch (topic) {
    case 'won-games': return wonGames(record);
    case 'taken': return taken(record);
    case 'free':
    case 'mates': return chances(topic, record);
    case 'opening-moves': return openingMoves(record);
    case 'long-games': return longGames(record.games);
  }
}
