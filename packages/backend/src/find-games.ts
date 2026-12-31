// The Player's games as the Coach can look through them: a few plain filters, and for the games that
// fit, how the Player scored and whether that is more than luck. That verdict is worked out here and never by the
// model: somebody who may ask many things always finds a pattern, and in most players it is chance.
import { SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
import { openingFamily } from '@chess-coach/shared/openings';
import { practiceDay } from '@chess-coach/shared/second-chance';
import { traitSays } from '@chess-coach/shared/player-picture';
import { expectedScore, fairlyJudged, gamesWithTaken, luckApart, SELDOM, type PlayedGame } from '@chess-coach/shared/traits';
import { gameRatings, speedOf, type Speed } from './game-record.ts';
import type { AppContext } from './handlers/index.ts';
import { dayOf, drawnBy, EVERY, gameLines, mistakesIn, moveCount, outcome } from './lately.ts';
import { endingBegan, type EndingKind } from './endings.ts';
import { ownRows, pictureOf, played, ratingIn, scoreOf, timeRanOut, type OwnGame } from './player-picture.ts';
import { hasOf, quickLooks, quickLookSays, type KeptBack, type MistakeKind, type QuickLook } from './quick-look.ts';
import { controlsOf, WENT_WRONG } from './since.ts';

export interface GameFilters {
  /** Only these games, and what they are held against: each speed has a rating of its own. */
  speed?: Speed | undefined;
  opening?: string | undefined;
  color?: Side | undefined;
  result?: 'won' | 'lost' | 'drew' | undefined;
  opponent?: 'stronger' | 'weaker' | undefined;
  /** Days, as "2026-12-01", the first and the last included. */
  from?: string | undefined;
  to?: string | undefined;
  /** Of those that fit the rest, so many of the newest. */
  newest?: number | undefined;
  minMoves?: number | undefined;
  maxMoves?: number | undefined;
  /** They were winning, and didn't win. */
  gotAway?: boolean | undefined;
  mistake?: MistakeKind | undefined;
  /** They came to an ending of this kind. */
  ending?: EndingKind | undefined;
}

/** How far players’ true scores differ, one standard deviation in points a game: measured on 10,788 players, but for dates and endings, a guess. Next to nobody is much worse in one opening. Games of some length have no such number: see `LENGTH`. */
const SPREAD = { opening: 0.022, color: 0.021, opponent: 0.031, dates: 0.03, ending: 0.03 };
/**
 * Said in place of a verdict on games of some length. Of 37 players who scored badly past move 40, 31 stood badly before it
 * and played on (docs/research/play-questions.md).
 */
const LENGTH = 'How good that score is says nothing about how they play long or short games: whoever seldom resigns loses more long ones.';
/** Rating points that make an opponent stronger or weaker: closer ones are as strong. */
const STRONGER_BY = 30;
/** What chess.com moves a rating by after one game, where the game before it doesn't tell. */
const USUAL_STEP = 8;
/**
 * Said in place of a verdict on stronger or weaker chess.com opponents that goes the way the sorting leans. The opponent's rating
 * before the game is a guess (`strongerBy`): one whose rating moves far with each game, as a new account's does, looks weak
 * whenever the Player won and strong whenever they lost. Of 401 such games of five players 88 were here only because of that, and
 * 85 of them had ended that way: "75% where 56% would be expected, more than luck".
 */
const LEANS = 'That says nothing: chess.com keeps only the ratings after a game, so some opponents the Player lost to pass for stronger ones, and some they beat for weaker.';
/** How many games are told one by one. */
const SHOWN = 5;
/** Fewer rated games than this say nothing. */
const ENOUGH = 10;
const OPENINGS_SHOWN = 8;

/**
 * How many points stronger the opponent was before the game. chess.com writes down the ratings after it, so the loser
 * of a game between equals looks weaker: taken as they stand, a player loses 127 of 132 games to "stronger" ones.
 */
function strongerBy(mine: readonly OwnGame[]): Map<number, number> {
  const last = new Map<string, number>();
  return new Map(mine.toReversed().flatMap((g) => {
    const p = played(g);
    if (!p) return [];
    const { site, pool } = gameRatings(g);
    if (site !== 'chesscom') return [[g.id, p.opponent - p.rating] as const];
    const before = last.get(pool ?? '');
    last.set(pool ?? '', p.rating);
    const step = before !== undefined && Math.abs(p.rating - before) <= 4 * USUAL_STEP ? p.rating - before : USUAL_STEP * (2 * p.score - 1);
    return [[g.id, p.opponent - p.rating + 2 * step] as const];
  }));
}

const plain = (s: string) => s.toLowerCase().replace(/defence/g, 'defense').replace(/[^a-z0-9]+/g, ' ').trim();
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const localDay = (at: string | Date) => new Date(at).toLocaleDateString('sv-SE');
/** The day whose evening it was, as "today" is on the main menu and in every line about a game (`dayOf`). */
export const playingDay = (at: string | Date) => localDay(new Date(practiceDay(new Date(at).getTime())));

const percent = (x: number) => `${Math.round(100 * x)}%`;
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

interface Compared {
  rated: number;
  score: number;
  /** What the ratings and the Player's other games lead to expect. */
  expected: number;
  /** `hint`: luck seldom does this, but somebody with many openings always has one such. */
  verdict: 'worse' | 'better' | 'hint' | 'luck';
  luckInTen: number;
}

/** The score in some games against the others; undefined where there are too few. */
function compare(some: readonly OwnGame[], others: readonly OwnGame[], spread: number): Compared | undefined {
  const here = some.flatMap((g) => played(g) ?? []);
  const rest = others.flatMap((g) => played(g) ?? []);
  if (here.length < ENOUGH || rest.length < ENOUGH) return undefined;
  const over = (of: readonly PlayedGame[]) => mean(of.map((g) => g.score - expectedScore(g)));
  const { verdict, luckInTen } = fairlyJudged(over(here) - over(rest), here.length, rest.length, spread);
  return {
    rated: here.length, score: mean(here.map((g) => g.score)), expected: mean(here.map(expectedScore)) + over(rest),
    // Never "more than luck" where luck alone does it one time in ten: 8 of 24 short games won passed for a weakness.
    verdict: luckInTen ? 'luck' : verdict === 'more' ? 'worse' : verdict === 'less' ? 'better' : 'hint', luckInTen,
  };
}

/** `leans`: the way these games were sure to look better or worse by how they were picked. */
function scoreLine(c: Compared | undefined, leans?: 'better' | 'worse'): string {
  if (!c) return 'Too few rated games to say whether the score means anything.';
  const says = {
    worse: 'That is worse than in the other games, and more than luck.',
    better: 'That is better than in the other games, and more than luck.',
    hint: 'Luck seldom gives a gap that size, but over many openings and kinds of games it always gives one somewhere: a hint, and no more.',
    luck: `That is not more than luck, which alone gives a gap that size about ${c.luckInTen} ${c.luckInTen === 1 ? 'time' : 'times'} in 10.`,
  }[c.verdict];
  return `In the ${c.rated} rated ones a score of ${percent(c.score)}, where ${percent(c.expected)} would be expected from the ratings and the other games. ${c.verdict !== 'luck' && leans === (c.score > c.expected ? 'better' : 'worse') ? LEANS : says}`;
}

/** How the games went in which they did something early in the game, beside their others. */
export function earlyScore(these: readonly OwnGame[], others: readonly OwnGame[]): string {
  return `They ${tally(these)} of those games. ${scoreLine(compare(these, others, SPREAD.opening))}`;
}

/** Of the long games they lost, how many were as good as lost before they became long. */
function standingAt(lost: readonly OwnGame[], move: number | undefined, looks: ReadonlyMap<number, QuickLook>): string[] {
  const looked = lost.flatMap((g) => looks.get(g.id) ?? []);
  if (!move || !looked.length) return [];
  return [`Of the ${looked.length} they lost that were looked through, they were already losing at move ${move} in ${looked.filter((l) => l.losingAt(move)).length}.`];
}

const IN_ENDINGS = { worse: 'worse, and more than luck', better: 'better, and more than luck', luck: 'a difference that may well be luck' };

/**
 * The score in the endings they came to, against how they stood as each began: "you keep losing endgames" is mostly said of
 * games that were lost before. The Winning Chances are those of the Player's level.
 */
function endingScore(reached: readonly { g: OwnGame; from: number }[], looks: ReadonlyMap<number, QuickLook>): string[] {
  const open: { score: number; stood: number }[] = [];
  let [lost, won] = [0, 0];
  for (const { g, from } of reached) {
    const stood = looks.get(g.id)!.stoodAfter(from);
    if (stood === 'lost') lost++;
    else if (stood === 'won') won++;
    else open.push({ score: scoreOf(g), stood });
  }
  const before = `As the ending began, ${lost} were as good as lost already and ${won} as good as won.`;
  if (open.length < ENOUGH) return [`${before} That leaves ${open.length}, too few to say how they play such endings.`];
  const [score, stood] = [mean(open.map((o) => o.score)), mean(open.map((o) => o.stood))];
  const { verdict, luckInTen } = fairlyJudged(score - stood, open.length, Infinity, SPREAD.ending);
  const said = luckInTen || verdict === 'no' || verdict === 'unsure' ? 'luck' : verdict === 'more' ? 'worse' : 'better';
  return [`${before} In the other ${open.length} they scored ${percent(score)}, where ${percent(stood)} would be expected from how they stood as it began: ${IN_ENDINGS[said]}. That is how well they play such endings; how many they lost isn't.`];
}

const tally = (of: readonly OwnGame[]) => (['won', 'lost', 'drew'] as const).map((o) => `${o} ${of.filter((g) => outcome(g) === o).length}`).join(', ');

/** How many of the wins and of the losses were on time; nothing without one. */
function onTime(of: readonly OwnGame[]): string[] {
  return (['won', 'lost'] as const).flatMap((how) => {
    const these = of.filter((g) => outcome(g) === how);
    return these.length ? [`${how === 'won' ? 'Won' : 'Lost'} on time: ${these.filter(timeRanOut).length} of the ${these.length}.`] : [];
  });
}

/** What made the drawn ones a draw, the most frequent first. */
function howDrawn(of: readonly OwnGame[]): string[] {
  const n = new Map<string, number>();
  for (const g of of) if (outcome(g) === 'drew') { const by = drawnBy(g) ?? 'something its record doesn’t say'; n.set(by, (n.get(by) ?? 0) + 1); }
  return n.size ? [`Drawn by: ${[...n].sort((a, b) => b[1] - a[1]).map(([by, times]) => `${by} ${times}`).join(', ')}.`] : [];
}

/** Whether a kind of mistake comes in more or fewer of some games than of the others; '' where there are too few. */
function shareLine(here: readonly [number, number], others: readonly [number, number]): string {
  if (Math.min(here[1], others[1]) < ENOUGH) return ' Too few games to say whether that is more than luck.';
  const luck = luckApart(here, others);
  const inTen = Math.round(10 * luck);
  if (inTen) return ` That difference is not more than luck, which alone gives one that size about ${inTen} ${inTen === 1 ? 'time' : 'times'} in 10.`;
  return luck < SELDOM ? ' That difference is more than luck.' : ' Luck seldom gives a difference that size, but over many kinds of games it always gives one somewhere: a hint, and no more.';
}

/** "What do my losses have in common?" was answered with a mistake in 87 of 158 losses. It was in 64 of the 134 other games too. */
const besideResults = ({ result, gotAway }: GameFilters, here: readonly [number, number], otherwise: readonly [number, number]): string =>
  (!result || gotAway || !otherwise[1] ? '' : ` In the games that ended otherwise: ${otherwise.join(' of ')}.${shareLine(here, otherwise)}`);

/**
 * What "How you play" says of a kind of mistake beside other players, where no share of games was measured. Told only that it
 * isn't counted here, the Coach said that nobody has counted it, with the numbers in front of it.
 */
function besideOthers(app: AppContext, mistake: MistakeKind | undefined): string {
  const trait = mistake && pictureOf(app).traits.find((t) => WENT_WRONG[t.topic] === mistake);
  if (!trait) return ' How often other players do that isn’t counted.';
  return ` Beside other players, in all their games slower than bullet: ${traitSays(trait) ?? 'too few chances so far to say.'}`;
}

/**
 * How often other players do it, as far as that was measured. Told only "12 of 22", the Coach called it the mistake the
 * Player keeps making, and it is what everybody of their rating does.
 */
function usualLine(app: AppContext, f: GameFilters, [n, of]: readonly [number, number], looked: readonly OwnGame[], otherwise: readonly [number, number]): string {
  const rating = ratingIn(looked);
  const measured = f.mistake === 'left a piece' && !f.gotAway && (!f.result || f.result === 'lost') && f.minMoves === undefined && f.maxMoves === undefined;
  if (!measured || rating === undefined || looked.some((g) => speedOf(g) === 'bullet')) return `${besideResults(f, [n, of], otherwise)}${besideOthers(app, f.mistake)}`;
  const usual = gamesWithTaken(f.result === 'lost' ? 'lost' : 'all', rating);
  // Players of a strength are so many that their share is as good as exact.
  const luck = luckApart([n, of], [Math.round(10_000 * usual), 10_000]);
  const more = n > usual * of ? 'more' : 'less';
  const verdict = Math.round(10 * luck) ? 'so this is usual, and no habit of their own' : luck < SELDOM ? `so they do it ${more} often than others` : `so they may do it ${more} often than others: a hint, and no more`;
  return ` Players of their strength do it in about ${Math.round(usual * of)} of ${of} such games, ${verdict}.`;
}

/** The games that fit, for the Coach to read, without the moves of `keptBack`. */
export function findGames(app: AppContext, f: GameFilters, keptBack?: KeptBack): string {
  for (const day of [f.from, f.to]) if (day && !DAY.test(day)) return `Write a day as 2026-12-31, not "${day}".`;
  const all = ownRows(app.db, EVERY);
  if (!all.length) return 'There are no games of theirs yet.';
  const mine = f.speed ? all.filter((g) => speedOf(g) === f.speed) : all;
  if (!mine.length) return `None of their ${all.length} games is ${f.speed}.`;
  const games = f.speed ? `${f.speed} games` : 'games';
  const now = app.clock.now();
  const stronger = f.opponent ? strongerBy(mine) : new Map<number, number>();
  const wanted = f.opening ? plain(f.opening).split(' ') : [];
  const looks = quickLooks(app);
  const began = new Map<number, number>();
  const fit = mine.filter((g) => {
    if (f.ending) {
      const from = looks.has(g.id) ? endingBegan(g.start_fen, g.moves.split(' '), f.ending) : undefined;
      if (from === undefined) return false;
      began.set(g.id, from);
    }
    const day = playingDay(g.played_at);
    const moves = moveCount(g);
    const opening = plain(g.opening).split(' ');
    return wanted.every((w) => opening.some((o) => o.startsWith(w)))
      && (!f.color || g.player_side === f.color)
      && (!f.opponent || (f.opponent === 'stronger' ? 1 : -1) * (stronger.get(g.id) ?? 0) >= STRONGER_BY)
      && (!f.from || day >= f.from) && (!f.to || day <= f.to)
      && moves >= (f.minMoves ?? 0) && moves <= (f.maxMoves ?? Infinity);
  });
  const some = fit.slice(0, f.newest);
  if (!some.length) return `None of the ${mine.length} ${games} since ${dayOf(mine.at(-1)!.played_at, now)} fits.${wanted.length ? ` The openings they play most: ${families(mine).slice(0, 12).join(', ')}.` : ''}`;
  const others = mine.filter((g) => !some.includes(g));
  const spread = Math.max(
    wanted.length ? SPREAD.opening : 0, f.color ? SPREAD.color : 0, f.opponent ? SPREAD.opponent : 0,
    f.from ?? f.to ?? f.newest ? SPREAD.dates : 0,
  );

  // What is only asked for in the games they lost is held against their other losses: most losses have a mistake in them.
  const wrong = (g: OwnGame) => {
    const look = looks.get(g.id);
    return !!look && (!f.gotAway || (look.hadWon && outcome(g) !== 'won')) && (!f.mistake || hasOf(f.mistake, look));
  };
  const ended = (of: readonly OwnGame[]) => (f.result ? of.filter((g) => outcome(g) === f.result) : of);
  const byLength = f.minMoves !== undefined || f.maxMoves !== undefined;
  const leans = f.opponent && some.some((g) => gameRatings(g).site === 'chesscom') ? ({ stronger: 'worse', weaker: 'better' } as const)[f.opponent] : undefined;
  const picky = f.gotAway || f.mistake !== undefined;
  const share = (of: readonly OwnGame[]) => {
    // A win that got away is counted among the games they were winning: told "32 of 300", the Coach took the share it lacked
    // from the slower games alone, and said that 3 got away.
    const looked = (f.gotAway ? of.filter((g) => looks.get(g.id)?.hadWon) : ended(of)).filter((g) => looks.has(g.id));
    return [ended(looked).filter(wrong).length, looked.length] as const;
  };
  const [here, there] = [share(some), share(others)];
  const rest = some.filter((g) => looks.has(g.id) && outcome(g) !== f.result);
  const otherwise = [rest.filter(wrong).length, rest.length] as const;
  // "Slower games, 5 or 10 minutes": told only that few were bullet, the Coach called it kept, with half of them at 3+0.
  const controls = controlsOf(some);
  const line = gameLines(app);
  const listed = ended(some).filter((g) => !picky || wrong(g));
  return [
    `${some.length} of their ${f.ending ? `${mine.filter((g) => looks.has(g.id)).length} ${games} that were looked through move by move,` : `${mine.length} ${games}`} since ${dayOf(mine.at(-1)!.played_at, now)}: ${tally(some)}.`,
    ...(f.opponent ? [`${f.opponent === 'stronger' ? 'Stronger' : 'Weaker'} is by ${STRONGER_BY} points or more before the game: closer ones are left out. The ratings chess.com gives are those after it.`] : []),
    ...(f.ending ? endingScore(some.map((g) => ({ g, from: began.get(g.id)! })), looks) : byLength ? [LENGTH, ...standingAt(some.filter((g) => outcome(g) === 'lost'), f.minMoves, looks)] : others.length && spread ? [scoreLine(compare(some, others, spread), leans)] : []),
    ...onTime(some),
    ...howDrawn(some),
    ...(controls ? [`Minutes and added seconds: ${controls}.`] : []),
    ...(!picky ? [] : !here[1] ? [f.gotAway ? 'In none of those looked through move by move so far were they winning.' : 'None of them was looked through move by move yet, so nobody knows.'] : [`Counted in the games${f.gotAway ? ' they were winning at some point' : f.result ? ` they ${f.result}` : ''} that were looked through move by move: ${here.join(' of ')} fit "${[f.gotAway && (f.result ?? 'didn’t win'), f.mistake].filter(Boolean).join('", "')}".${others.length ? ` Of the others: ${there.join(' of ')}.${shareLine(here, there)}` : ''}${usualLine(app, f, here, ended(some).filter((g) => looks.has(g.id)), otherwise)}`]),
    ...listed.slice(0, SHOWN).map((g) => {
      const p = played(g);
      const look = looks.get(g.id);
      const says = (!f.mistake || f.mistake === 'any') && mistakesIn(app, g, 1, keptBack) || (look ? quickLookSays(g, look, f.mistake, 1, keptBack) : 'Not looked through yet.');
      return `${line(g)}${p ? ` (${p.rating} against ${p.opponent})` : ''}. ${says}`;
    }),
    ...(listed.length > SHOWN ? [`Those are the newest ${SHOWN} of ${listed.length}.`] : []),
    ...(wanted.length || f.result || picky || byLength || f.opponent || f.ending ? [] : byOpening(some, mine)),
  ].join('\n');
}

/** The openings in some games, most played first. */
function families(of: readonly OwnGame[]): string[] {
  const n = new Map<string, number>();
  for (const g of of) n.set(openingFamily(g.opening), (n.get(openingFamily(g.opening)) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

const TOLD: Record<Compared['verdict'], string> = { worse: 'worse, more than luck', better: 'better, more than luck', hint: 'only a hint', luck: 'no more than luck' };

/** The score in each opening of these games, each against all the Player's others. The colours apart: a name says nothing about who chose it. */
function byOpening(some: readonly OwnGame[], mine: readonly OwnGame[]): string[] {
  const lines = (['white', 'black'] as const).flatMap((side) => {
    // The rated ones, as the score is theirs: with others among them the two didn't agree.
    const of = some.filter((g) => g.player_side === side && played(g));
    return families(of).slice(0, OPENINGS_SHOWN).flatMap((name) => {
      const these = of.filter((g) => openingFamily(g.opening) === name);
      const c = compare(these, mine.filter((g) => !these.includes(g)), SPREAD.opening);
      return c ? [`${name} as ${SIDE_NAMES[side]}: ${tally(these)}, ${percent(c.score)} where ${percent(c.expected)} is expected, ${TOLD[c.verdict]}`] : [];
    });
  });
  return lines.length ? [`By opening, in rated games, most played first: ${lines.join('; ')}.`] : [];
}
