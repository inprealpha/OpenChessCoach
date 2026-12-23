// Play questions: what a Player wonders about themselves across their games, such as "Am I worse with
// Black?" (ADR 0020). The answer is counted from their own games and started from how far players
// really differ, so a gap that luck explains is never told as a trait. No Coach call, and no answer is
// kept: it is counted again each time, so it can't outlive the games it came from.
import { GRADE_THRESHOLDS } from './grader.ts';

/** One finished game against a rated opponent, as its record gives it. */
export interface PlayedGame {
  /** When it started, in milliseconds; null when the record doesn't give a time of day. */
  at: number | null;
  white: boolean;
  /** 1 for a win, 0.5 for a draw, 0 for a loss. */
  score: number;
  rating: number;
  opponent: number;
  /** Full moves played. */
  moves: number;
  opening: string;
  /** The site and time control its ratings belong to. */
  pool: string;
}


/** One of the Player's own decisions while the game was still open, from the Engine's quick look. */
export interface Turn {
  ply: number;
  /** The Player's winning chance before the move, from -1 to 1. */
  before: number;
  /** What the move gave up. */
  loss: number;
  /** What the opponent's last move gave up. */
  theirs: number;
  /** What the Player's own last move gave up. */
  mine: number;
  /** Points of material on the board, both sides together. */
  material: number;
  /** It was a mistake, and the opponent could take something of the Player's and come out ahead. */
  left: boolean;
}

export interface LookedGame {
  score: number;
  turns: readonly Turn[];
}

export interface PlayRecord {
  /** Oldest first. */
  games: readonly PlayedGame[];
  looked: readonly LookedGame[];
  /** The Player's rating on the Lichess scale, which the typical numbers are measured on. */
  rating: number;
  /** The hour of the day at that time, where the Player is. */
  hour: (at: number) => number;
  /** Of the Player's mistakes, how many were answered best by a check or a capture. */
  answered: { mistakes: number; forcing: number };
}

/** `more` is the trouble the question asks about; `less` is the opposite; `no`: like other players. */
export type Verdict = 'more' | 'less' | 'no' | 'unsure' | 'few' | 'told';

export interface PlayAnswer {
  verdict: Verdict;
  /** The answer in a few words. */
  answer: string;
  /** The Player's own numbers, then what they mean. */
  because: string[];
}

/** The questions, in the order they are offered: first the ones players differ on, or worry about, most. */
export const QUESTIONS = {
  'won-games': 'Do I throw away won games?',
  taken: 'Do I leave pieces to be taken?',
  'after-loss': 'Do I play worse after a loss?',
  'opening-moves': 'Do I go wrong early in the game?',
  black: 'Am I worse with Black?',
  'long-games': 'Do I do worse in long games?',
  'one-thing': 'What mistake do I keep making?',
  improving: 'Am I getting better?',
  when: 'When do my mistakes happen?',
  openings: 'Which openings suit me?',
  endgames: 'Am I bad at endgames?',
  stronger: 'Do I play worse against stronger players?',
  chances: 'Do I miss my opponent’s mistakes?',
  'after-mistake': 'Do I fall apart after a mistake?',
  behind: 'Do I give up when I’m worse?',
  sitting: 'Do I get worse the longer I play?',
  'time-of-day': 'Is there a time of day I play badly?',
} as const;
export type PlayTopic = keyof typeof QUESTIONS;
export const PLAY_TOPICS = Object.keys(QUESTIONS) as PlayTopic[];

// ---------- What is typical, and how far players really differ ----------
// Results: 7.1 million Lichess games of 10,788 players. Moves: what is typical at a rating from 2,000
// games looked through by this app's own Engine at its quick depth, and how far players differ from it
// from 9.2 million moves of 925 players (docs/research/play-questions.md says how to measure again).

/** A result: how much better or worse everyone scores there, and one standard deviation of players' true differences, in points a game. */
interface ResultPrior { mean: number; spread: number }
const RESULTS = {
  black: { mean: 0, spread: 0.021 },
  'after-loss': { mean: 0, spread: 0.016 },
  sitting: { mean: 0, spread: 0.018 },
  'time-of-day': { mean: 0, spread: 0.02 },
  stronger: { mean: 0.018, spread: 0.031 },
  'long-games': { mean: 0, spread: 0.092 },
  openings: { mean: 0, spread: 0.021 },
} as const satisfies Partial<Record<PlayTopic, ResultPrior>>;
/** How far one game's score is from what the ratings predict, one standard deviation. */
const GAME_NOISE = 0.453;

/** Mistakes: how many times as often they happen there as elsewhere at 1500 (log), how that changes per 100 points, players' true spread, and how much noisier it is than a coin toss per mistake, because mistakes come together in games. */
interface MovePrior { at1500: number; per100: number; spread: number; clumps: number }
const MOVES = {
  'opening-moves': { at1500: -0.926, per100: -0.103, spread: 0.31, clumps: 1.27 },
  middlegame: { at1500: 0.757, per100: 0.036, spread: 0.16, clumps: 1.62 },
  endgames: { at1500: -0.116, per100: 0.028, spread: 0.1, clumps: 1.53 },
  behind: { at1500: -0.425, per100: 0.044, spread: 0.2, clumps: 1.2 },
  'after-mistake': { at1500: 0.871, per100: 0.028, spread: 0.12, clumps: 1 },
  chances: { at1500: 1.506, per100: 0.06, spread: 0.15, clumps: 1 },
} as const satisfies Record<string, MovePrior>;

/** Beyond this a game is decided, and mistakes in it are rare: rates count the moves before that. */
const OPEN = 0.7;
const open = (t: Turn) => Math.abs(t.before) <= OPEN;
/** Clearly worse. */
const BEHIND = -0.35;
/** Mistakes that leave something to be taken, as a share of a player's moves: at 1500 (log), how it changes per 100 points, players' true spread. */
const TAKEN: MovePrior = { at1500: -3.28, per100: -0.155, spread: 0.235, clumps: 1.24 };

/** Games in which the Player's winning chance reached this were won, as good as. */
const WON = 0.7;
/** What players of a rating score from such games, and their spread; measured from 1000 to 2200. */
const WON_GAMES = { at1500: 0.803, per100: 0.0202, spread: 0.081, noise: 0.369 };

/** Differences smaller than this change nothing a Player would do: 5 points in 100 games, or a fifth more mistakes. */
const MATTERS = { points: 0.05, times: Math.log(1.2) };
/** How sure an answer has to be. */
const SURE = 0.7;
/** Three parts of the game are looked at at once, so one that stands out has to be surer. */
const SURE_OF_THREE = 0.85;
/** Fewer than this on either side says nothing yet. */
const MIN_GAMES = 5;
const MIN_TURNS = 20;
const MIN_MISTAKES = 10;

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
const few = (what: string): PlayAnswer => ({ verdict: 'few', answer: 'Not enough games yet.', because: [what] });

/** What each verdict comes to for a question, when it isn't the usual sentence. */
type Words = Record<'more' | 'less' | 'no', [answer: string, soWhat: string]>;
const UNSURE = 'Too early to say.';

/** How often luck alone gives a gap at least this big. */
function luck(gap: number, noise: number): string {
  const p = 2 * below(-Math.abs(gap) / noise);
  const inTen = Math.round(p * 10);
  return inTen >= 1 ? `Luck alone gives a gap that size ${inTen >= 10 ? 'nearly every time' : `about ${inTen} ${inTen === 1 ? 'time' : 'times'} in 10`}.` : 'Luck alone seldom gives a gap that size.';
}

interface ResultQuestion extends ResultPrior {
  games: readonly PlayedGame[];
  is: (g: PlayedGame, i: number) => boolean;
  /** "as Black", "in games that started within an hour of a loss". */
  there: string;
  words: Words;
  few: string;
}

function fromResults({ games, is, there, words, mean: usual, spread, few: tooFew }: ResultQuestion): PlayAnswer {
  const inside = games.filter(is);
  const outside = games.filter((g, i) => !is(g, i));
  if (inside.length < MIN_GAMES || outside.length < MIN_GAMES) return few(tooFew);
  const over = (gs: readonly PlayedGame[]) => mean(gs.map((g) => g.score - expectedScore(g)));
  const gap = over(inside) - over(outside) - usual;
  const noise = GAME_NOISE * Math.sqrt(1 / inside.length + 1 / outside.length);
  const verdict = judge(seenGap(-gap, noise), spread, MATTERS.points);
  const seen = mean(inside.map((g) => g.score));
  const expected = mean(inside.map(expectedScore)) + over(outside) + usual;
  const numbers = `You scored ${percent(seen)} ${there} (${count(inside.length, 'game')}). Going by the ratings and your other games, it would be ${percent(expected)}.`;
  // Twice the spread: 19 players in 20 are within it.
  const real = `Over 7 million games, 19 players in 20 were within ${Math.round(200 * spread)} points in 100 games of each other there.`;
  if (verdict === 'unsure') return { verdict, answer: UNSURE, because: [numbers, luck(gap, noise)] };
  // More than luck, and far more than players really differ: say what it looks like, and what to expect.
  if (verdict === 'no' && -gap > 2 * noise) return { verdict, answer: 'It looks that way so far, but it probably isn’t so.', because: [numbers, `${luck(gap, noise)} ${real} Expect most of this gap to go with more games.`] };
  const [answer, soWhat] = words[verdict];
  const meaning = verdict === 'no' ? `${Math.abs(gap) >= 0.03 ? `${luck(gap, noise)} ` : ''}${real}` : luck(gap, noise);
  return { verdict, answer, because: [numbers, `${meaning} ${soWhat}`.trim()] };
}

/** Points of material at which an endgame starts: about a rook and two pieces each, or less. */
const ENDGAME = 30;
const FIRST_MOVES = 20;
const phaseOf = (t: Turn) => (t.material <= ENDGAME ? 'endgames' : t.ply <= FIRST_MOVES ? 'opening-moves' : 'middlegame');

/** The Player's decisions each question from the moves is about. */
export const ABOUT = {
  'won-games': (t) => t.before >= WON,
  'opening-moves': (t) => t.ply <= FIRST_MOVES,
  endgames: (t) => t.material <= ENDGAME,
  behind: (t) => t.before < BEHIND,
  'after-mistake': (t) => t.mine >= GRADE_THRESHOLDS.Mistake,
  chances: (t) => t.theirs >= GRADE_THRESHOLDS.Mistake,
  when: () => true,
  taken: (t) => t.left,
} satisfies Partial<Record<PlayTopic, (t: Turn) => boolean>> as Partial<Record<PlayTopic, (t: Turn) => boolean>>;

interface MoveQuestion extends MovePrior {
  record: PlayRecord;
  is: (t: Turn) => boolean;
  than?: (t: Turn) => boolean;
  /** "in endgames (four or five pieces each at most)". */
  there: string;
  words: Words;
}

/** The typical numbers were measured from 1000 to 2200. */
const clampRating = (rating: number) => Math.min(2200, Math.max(1000, rating));
const isMistake = (t: Turn) => t.loss >= GRADE_THRESHOLDS.Mistake;
/** What is missing before a question about the moves can be answered. */
const waitingFor = ({ looked }: PlayRecord) => {
  const mistakes = looked.flatMap((g) => g.turns).filter((t) => open(t) && isMistake(t)).length;
  return `It takes about ${2 * MIN_GAMES} games with ${MIN_MISTAKES} mistakes in them. Yours come to ${count(looked.length, 'game')} and ${count(mistakes, 'mistake')} so far.`;
};

/** How far the Player is from typical in one kind of position, on a log scale, and what they'd be expected to do there. */
function compare(record: PlayRecord, is: (t: Turn) => boolean, than: (t: Turn) => boolean, prior: MovePrior, sure = SURE) {
  const turns = record.looked.flatMap((g) => g.turns).filter(open);
  const inside = turns.filter(is);
  const outside = turns.filter((t) => !is(t) && than(t));
  const wrong = [inside, outside].map((ts) => ts.filter(isMistake).length) as [number, number];
  if (inside.length < MIN_TURNS || outside.length < MIN_TURNS || wrong[0] + wrong[1] < MIN_MISTAKES) return null;
  const typical = prior.at1500 + (prior.per100 * (clampRating(record.rating) - 1500)) / 100;
  // Of all the mistakes, how many fall inside depends only on how often they happen there and elsewhere.
  const odds = (inside.length / outside.length) * Math.exp(typical);
  const evidence: Evidence = (d) => {
    const share = 1 / (1 + 1 / (odds * Math.exp(d)));
    return (wrong[0] * Math.log(share) + wrong[1] * Math.log(1 - share)) / prior.clumps;
  };
  return { inside: inside.length, wrong: wrong[0], expected: (wrong[1] / outside.length) * Math.exp(typical), verdict: judge(evidence, prior.spread, MATTERS.times, sure) };
}

function fromMoves({ record, is, than = () => true, there, words, ...prior }: MoveQuestion): PlayAnswer {
  const c = compare(record, is, than, prior);
  if (!c) return few(waitingFor(record));
  const numbers = `You went wrong on ${c.wrong} of ${count(c.inside, 'move')} ${there} (${percent(c.wrong / c.inside)}). For a player of your strength, going by the rest of your moves, it would be ${percent(c.expected)}.`;
  if (c.verdict === 'unsure') return { verdict: 'unsure', answer: UNSURE, because: [numbers, `Players do differ here, and ${count(record.looked.length, 'game')} can’t settle it.`] };
  const [answer, soWhat] = words[c.verdict];
  return { verdict: c.verdict, answer, because: [numbers, soWhat].filter(Boolean) };
}

/** Started within an hour of the start of the game before. */
const HOUR = 3_600_000;
const follows = (games: readonly PlayedGame[], i: number): boolean => {
  const [before, at] = [games[i - 1]?.at, games[i]?.at];
  return before != null && at != null && at - before < HOUR;
};

const DAY_PARTS = ['at night (midnight to 6)', 'in the morning (6 to noon)', 'in the afternoon (noon to 6)', 'in the evening (6 to midnight)'] as const;

const family = (opening: string) => opening.split(/[:,]/)[0]!.trim();

function openings(games: readonly PlayedGame[]): PlayAnswer {
  const groups = new Map<string, PlayedGame[]>();
  for (const g of games) {
    const name = family(g.opening);
    if (!name || /^(unknown|\?)/i.test(name)) continue;
    const key = `${name} as ${g.white ? 'White' : 'Black'}`;
    groups.set(key, [...(groups.get(key) ?? []), g]);
  }
  const most = [...groups].filter(([, gs]) => gs.length >= 2 * MIN_GAMES).sort((a, b) => b[1].length - a[1].length);
  if (!most.length) return few('No opening has come up in 10 of your rated games.');
  const over = (gs: readonly PlayedGame[]) => mean(gs.map((g) => g.score - expectedScore(g)));
  const judged = most.map(([name, gs]) => {
    const rest = games.filter((g) => !gs.includes(g));
    if (rest.length < MIN_GAMES) return { name, gs, verdict: 'no' as const };
    return { name, gs, verdict: judge(seenGap(over(gs) - over(rest), GAME_NOISE * Math.sqrt(1 / gs.length + 1 / rest.length)), RESULTS.openings.spread, MATTERS.points) };
  });
  const lines = judged.slice(0, 3).map(({ name, gs }) => `${name}: ${percent(mean(gs.map((g) => g.score)))} in ${count(gs.length, 'game')}, where the ratings say ${percent(mean(gs.map(expectedScore)))}.`);
  const best = judged.find((j) => j.verdict === 'more');
  const worst = judged.find((j) => j.verdict === 'less');
  if (best || worst) {
    return { verdict: worst ? 'more' : 'less', answer: worst ? `The ${worst.name} costs you points.` : `The ${best!.name} suits you.`, because: [...lines, 'That is more than luck explains.'] };
  }
  return {
    verdict: 'no',
    answer: 'None of them makes a real difference.',
    because: [...lines, 'Over 7 million games, 19 players in 20 were within 4 points in 100 games in any opening, once ratings were counted. Play the ones you like.'],
  };
}

/** How far ratings move over 80 to 150 games, up or down, one standard deviation (6,008 players). */
const RATING_DRIFT = 70;
/** How many games each end of a rating's story is averaged over. */
const RATING_GAMES = 10;
const YEAR = 365 * 24 * HOUR;

function improving(games: readonly PlayedGame[]): PlayAnswer {
  const pools = new Map<string, PlayedGame[]>();
  for (const g of games) pools.set(g.pool, [...(pools.get(g.pool) ?? []), g]);
  const played = [...pools.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  const last = played.at(-1)?.at;
  const recent = last == null ? played : played.filter((g) => g.at === null || last - g.at <= YEAR);
  if (recent.length < 4 * RATING_GAMES) return few(`It takes ${4 * RATING_GAMES} rated games at one time control. You have ${recent.length}.`);
  const then = Math.round(mean(recent.slice(0, RATING_GAMES).map((g) => g.rating)));
  const now = Math.round(mean(recent.slice(-RATING_GAMES).map((g) => g.rating)));
  const up = now - then;
  const first = recent[0]?.at;
  const since = first == null ? '' : ` since ${new Date(first).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`;
  const numbers = `Your rating went from about ${then} to about ${now} over ${count(recent.length, 'game')}${since}.`;
  const drift = `Over 100 games, one rating in three moves by more than ${RATING_DRIFT}, up or down.`;
  if (up >= 2 * RATING_DRIFT) return { verdict: 'less', answer: 'Yes, you are.', because: [numbers, 'Only one player in twenty moves that far in 100 games.'] };
  if (up <= -2 * RATING_DRIFT) return { verdict: 'more', answer: 'Not at the moment.', because: [numbers, 'Only one player in twenty moves that far in 100 games.'] };
  if (up >= RATING_DRIFT) return { verdict: 'unsure', answer: 'Perhaps.', because: [numbers, drift] };
  return { verdict: 'no', answer: up <= -RATING_DRIFT ? 'It doesn’t look like it yet.' : 'About the same so far.', because: [numbers, drift] };
}

function when(record: PlayRecord): PlayAnswer {
  const wrong = record.looked.flatMap((g) => g.turns).filter((t) => open(t) && isMistake(t));
  if (wrong.length < MIN_MISTAKES) return few(waitingFor(record));
  const n = (phase: string) => wrong.filter((t) => phaseOf(t) === phase).length;
  const numbers = `Of your ${wrong.length} mistakes, ${n('opening-moves')} came in the first 10 moves, ${n('middlegame')} in the middlegame and ${n('endgames')} in the endgame.`;
  const phases = [['opening-moves', 'in the first 10 moves'], ['middlegame', 'in the middlegame'], ['endgames', 'in the endgame']] as const;
  const odd = phases.find(([phase]) => compare(record, (t) => phaseOf(t) === phase, () => true, MOVES[phase], SURE_OF_THREE)?.verdict === 'more');
  return odd
    ? { verdict: 'more', answer: `More than usual ${odd[1]}.`, because: [numbers, 'That is more than for most players of your strength.'] }
    : { verdict: 'no', answer: 'Mostly in the middlegame, like everyone’s.', because: [numbers, 'About two in three mistakes come there at every level, because most of the hard moves do.'] };
}

function wonGames({ looked, rating }: PlayRecord): PlayAnswer {
  const won = looked.filter((g) => g.turns.some(ABOUT['won-games']!));
  if (won.length < MIN_GAMES) return few(`It takes ${MIN_GAMES} games in which you were winning. You have had ${won.length} in ${count(looked.length, 'game')}.`);
  const typical = Math.min(0.95, WON_GAMES.at1500 + (WON_GAMES.per100 * (clampRating(rating) - 1500)) / 100);
  const seen = mean(won.map((g) => g.score));
  const noise = WON_GAMES.noise / Math.sqrt(won.length);
  const verdict = judge(seenGap(typical - seen, noise), WON_GAMES.spread, MATTERS.points);
  const numbers = `You were winning at some point in ${count(won.length, 'game')} and scored ${percent(seen)} in them. Players of your strength score ${percent(typical)} from there.`;
  if (verdict === 'unsure') return { verdict, answer: UNSURE, because: [numbers, 'Players do differ here. More games will settle it.'] };
  return {
    verdict,
    answer: { more: 'Yes, more than most.', less: 'No, you finish better than most.', no: 'No more than others do.' }[verdict],
    because: [numbers, { more: 'When you are winning, look at every check and capture your opponent has before you move.', less: 'Getting the winning position is what is worth your time.', no: 'It stings more than it costs: everyone at your level lets some go.' }[verdict]],
  };
}

function taken(record: PlayRecord): PlayAnswer {
  const turns = record.looked.flatMap((g) => g.turns).filter(open);
  const left = turns.filter(ABOUT.taken!).length;
  if (record.looked.length < 2 * MIN_GAMES) return few(waitingFor(record));
  const { clumps, spread } = TAKEN;
  const typical = Math.exp(TAKEN.at1500 + (TAKEN.per100 * (clampRating(record.rating) - 1500)) / 100);
  const verdict = judge((d) => (left * d - turns.length * typical * Math.exp(d)) / clumps, spread, MATTERS.times);
  const inForty = (share: number) => (40 * share).toFixed(1);
  const numbers = `In ${count(record.looked.length, 'game')} you left something to be taken ${count(left, 'time')}: ${inForty(left / turns.length)} in every 40 moves. Players of your strength do it ${inForty(typical)} times.`;
  if (verdict === 'unsure') return { verdict, answer: UNSURE, because: [numbers, `Players do differ here, and ${count(record.looked.length, 'game')} can’t settle it.`] };
  const habit = 'Before each move, look at what it leaves, and at what they could take next.';
  return {
    verdict,
    answer: { more: 'Yes, more than most.', less: 'No, less than most.', no: 'As often as others at your level.' }[verdict],
    because: [numbers, { more: habit, less: 'Looking before you move is a strength: keep it.', no: `This is what changes most as players get better: at 1000 it happens more than three times as often as at 1800. ${habit}` }[verdict]],
  };
}

export function answerTopic(topic: PlayTopic, record: PlayRecord): PlayAnswer {
  const { games } = record;
  const timed = games.filter((g) => g.at !== null);
  switch (topic) {
    case 'black':
      return fromResults({
        games, is: (g) => !g.white, there: 'as Black', ...RESULTS.black, few: 'It takes at least 5 rated games with each colour.',
        words: { more: ['Yes, more than most.', ''], less: ['No, you do better with it than most.', ''], no: ['No more than others are.', 'So there is nothing to fix.'] },
      });
    case 'after-loss':
      return fromResults({
        games: timed, is: (g) => { const i = timed.indexOf(g); return follows(timed, i) && timed[i - 1]!.score === 0; }, there: 'in games you started within an hour of a loss', ...RESULTS['after-loss'],
        few: 'It takes at least 5 rated games that followed a loss within the hour.',
        words: { more: ['Yes. Take a break after a loss.', ''], less: ['No, you do better then.', ''], no: ['No more than others do.', 'Stop when you’ve had enough, not because the next game is lost already.'] },
      });
    case 'sitting': {
      const place = new Map<PlayedGame, number>();
      timed.forEach((g, i) => place.set(g, follows(timed, i) ? place.get(timed[i - 1]!)! + 1 : 1));
      return fromResults({
        games: timed, is: (g) => place.get(g)! >= 6, there: 'from the sixth game of a sitting on', ...RESULTS.sitting,
        few: 'It takes at least 5 rated games played sixth or later in a sitting.',
        words: { more: ['Yes. Stop after five games.', ''], less: ['No, you get better.', ''], no: ['No more than others do.', 'Your results hold up.'] },
      });
    }
    case 'time-of-day': {
      const part = (g: PlayedGame) => Math.floor(record.hour(g.at!) / 6);
      const over = (i: number) => mean(timed.filter((g) => part(g) === i).map((g) => g.score - expectedScore(g)));
      const worst = [0, 1, 2, 3].filter((i) => timed.filter((g) => part(g) === i).length >= MIN_GAMES).sort((a, b) => over(a) - over(b))[0];
      return fromResults({
        games: timed, is: (g) => part(g) === worst, there: `${DAY_PARTS[worst ?? 0]}, your lowest`, ...RESULTS['time-of-day'],
        few: 'It takes at least 5 rated games at two times of the day.',
        words: { more: ['Yes, there is.', ''], less: ['No.', ''], no: ['No, not one that matters.', 'Play when you like.'] },
      });
    }
    case 'stronger':
      return fromResults({
        games, is: (g) => g.opponent - g.rating >= 100, there: 'against players rated 100 or more above you', ...RESULTS.stronger, few: 'It takes at least 5 rated games against players rated 100 or more above you.',
        words: { more: ['Yes, worse than you should.', ''], less: ['No, you do better than you should.', ''], no: ['No. You lose more, but only as often as the ratings say.', 'There is no reason to avoid them.'] },
      });
    case 'long-games':
      return fromResults({
        games, is: (g) => g.moves > 40, there: 'in games past move 40', ...RESULTS['long-games'], few: 'It takes at least 5 rated games on each side of move 40.',
        words: { more: ['Yes, worse than in short ones.', ''], less: ['No, long games suit you.', ''], no: ['No, about the same.', ''] },
      });
    case 'openings': return openings(games);
    case 'improving': return improving(games);
    case 'won-games': return wonGames(record);
    case 'when': return when(record);
    case 'taken': return taken(record);
    case 'opening-moves':
      return fromMoves({
        record, is: ABOUT['opening-moves']!, there: 'in the first 10 moves', ...MOVES['opening-moves'],
        words: { more: ['Yes, more than most.', 'A few moves you know well in each opening would help here.'], less: ['No, less than most.', 'Your first moves hold up: spend your time elsewhere.'], no: ['No more than others do.', 'Learning more opening moves wouldn’t change much.'] },
      });
    case 'endgames':
      return fromMoves({
        record, is: ABOUT.endgames!, there: 'in endgames', ...MOVES.endgames,
        words: { more: ['Yes, more than most.', 'The endgame Lessons are the place to start.'], less: ['No, less than most.', 'They are a strength.'], no: ['No worse than at the rest of the game.', 'Most mistakes come earlier in the game, for everyone.'] },
      });
    case 'behind':
      return fromMoves({
        record, is: ABOUT.behind!, there: 'while you were clearly worse', ...MOVES.behind,
        words: { more: ['Your moves do get worse then.', 'Games turn around often at every level: look for the move that makes it hardest for them.'], less: ['No, you hold on well.', 'That saves games.'], no: ['No more than others do.', 'A worse position leaves less to lose, so everyone makes fewer mistakes in one.'] },
      });
    case 'after-mistake':
      return fromMoves({
        record, is: ABOUT['after-mistake']!, there: 'right after a mistake of your own', ...MOVES['after-mistake'],
        words: { more: ['Yes, more than most.', 'After a mistake, start again as if the position were new.'], less: ['No, you recover better than most.', ''], no: ['No more than others do.', 'One mistake makes the next move harder for everyone.'] },
      });
    case 'chances':
      return fromMoves({
        record, is: ABOUT.chances!, than: (t) => t.theirs < 0.05, there: 'right after a mistake by your opponent', ...MOVES.chances,
        words: { more: ['Yes, more than most.', 'After each move of theirs, ask what it stopped guarding.'], less: ['No, you take them better than most.', ''], no: ['No more than others do.', 'Nobody finds them all: they are the hardest moves in a game.'] },
      });
    case 'one-thing': {
      const { mistakes, forcing } = record.answered;
      if (mistakes < MIN_MISTAKES) return few('It takes at least 10 of your mistakes.');
      return {
        verdict: 'told',
        answer: 'No single kind stands out, and that is true of nearly everyone.',
        because: [`What they share most: after ${forcing} of your last ${mistakes} mistakes, your opponent’s best answer was a check or a capture.`, 'So one habit covers more than any weakness would: before you move, look at every check and capture they’d have.'],
      };
    }
  }
}

/** How many questions are offered before "More questions". */
export const FIRST_QUESTIONS = 4;

/**
 * The questions in the order this Player is offered them: first the ones their games answer with a
 * difference, then whether they are improving, then the rest as they stand in QUESTIONS, and last
 * the ones that wait for more games.
 */
export function inOrder(record: PlayRecord): PlayTopic[] {
  const rank = (topic: PlayTopic) => {
    const { verdict } = answerTopic(topic, record);
    if (verdict === 'few') return 3;
    return verdict === 'more' || verdict === 'less' ? 0 : topic === 'improving' ? 1 : 2;
  };
  const ranks = new Map(PLAY_TOPICS.map((t) => [t, rank(t)]));
  return [...PLAY_TOPICS].sort((a, b) => ranks.get(a)! - ranks.get(b)!);
}
