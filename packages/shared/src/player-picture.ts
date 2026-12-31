// Who the Player is as a chess player, as far as their own games show it: what they are good and weak
// at, the positions where they go wrong time after time and the ones they have got over, and the
// ideas they find or miss, such as knight forks. The app counts all of it, for the Player Profile and
// for the Coach, who only puts it into words. It is counted again each time and never stored.
import type { Did, Idea, IdeaSeen } from './ideas.ts';
import { answerTopic, changeIn, luckApart, PLAY_TOPICS, TRAITS, typicallyFound, type Change, type LookedGame, type PlayAnswer, type PlayRecord, type PlayTopic } from './traits.ts';
import { clockSays, leavingSays, type PlayerClock } from './move-times.ts';
import { lostSays, WORK, type LostPieces } from './work.ts';
import { comesBack, fallSays, RATING, RATING_GAMES, ratingName, usualFall, type RatingStory } from './rating.ts';

/** One time the Player had a position in a game, with their move there. */
export interface Visit {
  gameId: number;
  ply: number;
  uci: string;
  /** A Mistake or a Blunder, by the search that counts. */
  wrong: boolean;
}

/** `again`: still going wrong there, even if the last time or two were right. `over`: went wrong there before, and right every time since. */
export type RepeatState = 'again' | 'over';

/** After so many right moves in a row a mistake no longer keeps happening. */
const RIGHT_SINCE = 3;
/** To have got over it takes more: were their right and wrong moves there in any order, all the wrong ones would come first this seldom. */
const LUCK = 0.05;

/**
 * Whether the Player keeps going wrong in a position, by their moves there, oldest first. In real
 * players' games, somebody who went wrong two of the last three times is right the next time in 4 of 10,
 * after one right move in 5 of 10, and after three in a row in 8 of 10 (docs/research/play-questions.md).
 * But three in a row is mostly luck: of 47 positions of 123 players that ended so, 35 would by
 * chance alone. With LUCK as well 20 are left, 7 of them by chance.
 */
export function repeatState(visits: readonly Pick<Visit, 'wrong'>[]): RepeatState | null {
  const lastWrong = visits.findLastIndex((v) => v.wrong);
  const until = visits.slice(0, lastWrong + 1);
  const wrong = until.filter((v) => v.wrong).length;
  if (wrong < 2) return null;
  const since = visits.length - until.length;
  if (since >= RIGHT_SINCE) return wrong * 2 >= until.length && wrongFirst(wrong, until.length, visits.length) <= LUCK ? 'over' : null;
  return until.slice(-3).filter((v) => v.wrong).length >= 2 ? 'again' : null;
}

/** How likely all the wrong ones of so many visits fall within the first `until` of them, were it only luck when. */
const wrongFirst = (wrong: number, until: number, visits: number): number =>
  Array.from({ length: wrong }, (_, i) => (until - i) / (visits - i)).reduce((a, b) => a * b, 1);

/** A decision the Player went wrong in more than once. */
export interface Repeat {
  /** Where they had it: one position, or several where it is the same decision (same-decision.ts). The newest mistake's first. */
  positions: string[];
  state: RepeatState;
  opening: string;
  /** The opponent's move before it, where there are several positions and it was the same each time: "h3". */
  asked?: string | undefined;
  /** The wrong moves they played there, as a scoresheet writes them, and how often: "6. Nc3", or "Nc3" where there are several positions. The most played first. */
  moves: { move: string; times: number }[];
  times: number;
  wrong: number;
  /** Right moves since the last wrong one. */
  since: number;
  /** The newest games in which they went wrong there. */
  last: Seen[];
  /** The newest games since, in which they got it right. */
  right: Seen[];
  /** The one of `positions` that Second chances can ask now. */
  tryIt: string | null;
}

/** Twice is chance: of 20 real players, none who had gone wrong only twice did it again in their next hundred games. */
export const keeps = ({ state, wrong }: Pick<Repeat, 'state' | 'wrong'>): boolean => state === 'again' && wrong > 2;

/** Those worth showing, each opening once: three positions of one opening read as the same thing three times, and one under "What goes well" beside them as a contradiction. */
export function oneEach(repeats: readonly Repeat[]): Repeat[] {
  const named = new Set<string>();
  return [...repeats.filter(keeps), ...repeats.filter((r) => r.state === 'over')].filter(({ opening }) => {
    const first = !named.has(opening);
    if (opening) named.add(opening);
    return first;
  });
}

/** A move in one of the Player's games, to look at. */
export interface Seen {
  gameId: number;
  ply: number;
  playedAt: string;
  /** As a scoresheet writes it: "12. Qxg8". */
  move: string;
}

export interface Trait extends PlayAnswer {
  topic: PlayTopic;
  /** One of the Player's own mistakes of this kind, to play again as a second chance. */
  again: string | null;
  /** The newest games in which what it counts went wrong. */
  last: Seen[];
  /** How they got better or worse at it themselves, whatever others do. */
  change: Change | null;
}

/**
 * An idea in the Player's games, for the Coach. It is no verdict: chances are too few to tell players apart, and luck gives
 * anybody a run of them. So these are counts, beside what is typical. Of five strangers who read them on the Player Profile,
 * none could do anything with "You found 9 of 9", so it shows only what `forksIn` finds.
 */
export interface IdeaRecord {
  idea: Idea;
  /** Each chance to play it, oldest first. */
  chances: Exclude<Did, 'allowed'>[];
  /** The share of them that players of their rating find. */
  typical: number;
  /** How often a mistake of theirs gave it to the opponent. */
  allowed: number;
}

export interface PlayerPicture {
  /** Games the Engine has looked through. */
  games: number;
  /** While it is still looking through more of them. */
  looking: { done: number; total: number } | null;
  traits: Trait[];
  repeats: Repeat[];
  ideas: IdeaRecord[];
  /** For each idea that has Puzzles of its own, the newest position where the Player missed it, to play again as a second chance. */
  ideasAgain: Partial<Record<Idea, string>>;
  clock: PlayerClock;
  /** What players a little higher do, for the Coach. */
  nextLevel?: string | undefined;
  /** How they do after a loss and late in a sitting, for the Coach. */
  playingOn?: string | undefined;
  /** What the Player said they work on. */
  agreed: PlayTopic | null;
  /** Pieces they lost lately because they left them to be taken. */
  lost: LostPieces | null;
  /** The hardest moves they found, the hardest first: each clearly the best one there, and few players at their level play it. */
  best: Seen[];
  /** Null unless the Player is clearly weak or good at them, or has clearly changed. */
  forks: (Forks & Pick<Trait, 'again' | 'last'>) | null;
}

/** What stands out about the Player's knight forks. */
export interface Forks {
  verdict: 'more' | 'less';
  /** Against their own older chances. */
  change: Pick<Change, 'better'> | null;
  says: string;
}

/** The ideas that are listed by name. Free pieces and mates come up often enough to be a trait. */
export const LISTED_IDEAS = {
  'knight-fork': 'Knight forks',
  fork: 'Other forks',
  skewer: 'Skewers',
  'discovered-attack': 'Discovered attacks',
} as const satisfies Partial<Record<Idea, string>>;
export type ListedIdea = keyof typeof LISTED_IDEAS;
const LISTED = Object.keys(LISTED_IDEAS) as ListedIdea[];
/** Fewer chances than this aren't worth a line. */
const MIN_IDEA_CHANCES = 3;

/** `ever`: every game the Engine has looked through, newest first, however far back. */
export const traitsOf = (record: PlayRecord, ever: readonly LookedGame[]): Omit<Trait, 'again' | 'last'>[] => PLAY_TOPICS.map((topic) => ({ topic, ...answerTopic(topic, record), change: changeIn(topic, ever) }));

/** The named ideas seen in the Player's games, oldest game first. */
export function ideaRecords(seen: readonly IdeaSeen[], rating: number): IdeaRecord[] {
  return LISTED.flatMap((idea) => {
    const of = seen.filter((s) => s.idea === idea);
    const chances = of.flatMap((s) => (s.did === 'allowed' ? [] : [s.did]));
    return chances.length >= MIN_IDEA_CHANCES ? [{ idea, chances, typical: typicallyFound(idea, rating), allowed: of.length - chances.length }] : [];
  });
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What the count of an idea says, the run at its end included. */
export function ideaSays({ chances, typical, allowed }: Omit<IdeaRecord, 'idea'>): string {
  const found = chances.filter((c) => c === 'took').length;
  const run = chances.length - 1 - chances.findLastIndex((c) => c !== chances.at(-1));
  const last = run < 3 || run === chances.length ? '' : chances.at(-1) === 'took' ? `, the last ${run} in a row` : `, but none of the last ${run}`;
  return `You found ${found} of ${chances.length}${last}. Players of your strength find ${Math.round(10 * typical)} in 10.${allowed ? ` Your mistakes gave opponents ${allowed}.` : ''}`;
}

/** Luck alone gives this less often. In 300 games there are about 12 knight forks: at 1 in 100, half of those who find only 3 in 10 would hear nothing. */
const FORKS_CLEAR = 0.02;

/** Whether the Player is clearly better or worse at knight forks than they were, or else than players of their strength. */
export function forksIn(ideas: readonly IdeaRecord[]): Forks | null {
  const forks = ideas.find((i) => i.idea === 'knight-fork');
  if (!forks) return null;
  const { chances, typical } = forks;
  const found = (of: readonly Did[]): [number, number] => [of.filter((c) => c === 'took').length, of.length];
  const half = chances.length >> 1;
  const [then, now, all] = [found(chances.slice(0, half)), found(chances.slice(half)), found(chances)];
  const share = ([took, of]: [number, number]) => took / of;
  if (luckApart(then, now) < FORKS_CLEAR) {
    const better = share(now) > share(then);
    return { verdict: better ? 'less' : 'more', change: { better }, says: `You found ${now[0]} of the last ${now[1]}, and ${then[0]} of the ${then[1]} before. Players of your strength find ${Math.round(10 * typical)} in 10.` };
  }
  // Players of a strength are so many that their share is as good as exact.
  if (luckApart(all, [Math.round(10_000 * typical), 10_000]) < FORKS_CLEAR) return { verdict: share(all) > typical ? 'less' : 'more', change: null, says: ideaSays(forks) };
  return null;
}

const often = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/**
 * Told only of the last wrong move, the Coach said that it was the one they repeat, or that it couldn't tell. It begins with
 * how often they had the position: "In 3 nearly identical positions you went wrong 3 of 3 times" was clear to none of four readers.
 */
export function repeatSays({ state, positions, asked, times, wrong, since, moves }: Omit<Repeat, 'tryIt' | 'last' | 'right'>): string {
  const alone = moves.length === 1 ? moves[0]!.move : undefined;
  const played = alone ? `each time with ${alone}` : moves.map((m) => `${often(m.times)} with ${m.move}`).join(', ').replace(/, (?!.*, )/, ' and ');
  const position = `this position${asked ? ` after ${asked}` : ''}${positions.length > 1 ? ', or one almost the same,' : ''}`;
  if (state === 'over') return `You went wrong in ${position} ${count(wrong, 'time')}, ${played}. You haven’t in the ${since} times since.`;
  const went = wrong === times ? `went wrong every time, ${alone ? `with ${alone}` : played}` : `went wrong ${count(wrong, 'time')}, ${played}`;
  return `You had ${position} ${often(times)} and ${went}.${since ? ` The last ${since === 1 ? 'time' : `${since} times`} you got it right.` : ''}`;
}

// ---------- The one thing to work on ----------

/** Somebody who got better at what others got better at too has no strength in it, and should hear of it all the same. */
export const standsOut = ({ verdict, change }: Pick<Trait, 'verdict' | 'change'>): Trait['verdict'] =>
  (change && verdict !== 'more' && verdict !== 'less' ? (change.better ? 'less' : 'more') : verdict);

/**
 * After so many games the advice hardly changes any more. A first evening ends after about a hundred of the 300: kept back until
 * the end, it reached nobody then. Shown from the first game on, a test player read three different ones within a minute.
 */
export const SETTLED = 30;

/**
 * The one thing the Player works on, for every screen and the Coach alike, with the trait whose numbers belong to it: what
 * they said yes to, else what costs them the most. That is pieces left to be taken, or games lost on time for a few, and
 * also for somebody who leaves fewer than others: led by what stands out beside other players, the page named something else
 * within a month to 6 of 19 people, and to 10 of them not the costliest (docs/research/play-questions.md). Null while too
 * few games say anything.
 */
export function workOn({ traits, agreed, looking }: Pick<PlayerPicture, 'traits' | 'agreed' | 'looking'>): { says: string; trait: Trait } | null {
  const of = (topic: PlayTopic | null) => traits.find((t) => t.topic === topic);
  const [pieces, time] = [of('taken'), of('time')];
  // Who leaves fewer pieces than others has less to win there: the Coach sent somebody who lost 102 of 300 games on time to their clock, past a page about pieces.
  const toWin = (pieces?.points ?? 0) * (pieces?.verdict === 'less' ? 0.5 : 1);
  const late = time && standsOut(time) === 'more' && (time.points ?? 0) > toWin;
  const early = looking && looking.done < SETTLED;
  const trait = of(agreed) ?? (early ? undefined : late ? time : pieces?.verdict === 'few' ? undefined : pieces);
  return trait ? { says: WORK[trait.topic], trait } : null;
}

// ---------- For the Coach ----------

export const ideaLine = (i: IdeaRecord): string => `${LISTED_IDEAS[i.idea as ListedIdea]}: ${ideaSays(i)}`;

const VERDICT = { more: 'weak at', less: 'good at', no: 'like other players', unsure: 'not settled' } as const;
/** What the counts beside other players leave out, for somebody who plays it: next to the number of games it would look like a mistake. */
export const withoutBullet = ({ kinds }: PlayerClock): string => (kinds.some((k) => k.looked && /bullet$/.test(k.name)) ? 'Your bullet games aren’t compared with other players’.' : '');

/** How many repeated positions the Coach hears of, of each kind. */
const TOLD_REPEATS = 3;

export const dayInFull = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** When they last had a repeated decision, for the Coach to name the games by. */
function lastDays({ last, right, moves, positions }: Repeat): string {
  const days = (of: Seen[], named: boolean) => of.map((g) => `${dayInFull(g.playedAt)}${named ? ` (${g.move})` : ''}`).join(', ');
  return `Wrong there most recently on ${days(last, moves.length > 1 || positions.length > 1)}.${right.length ? ` Right there on ${days(right, true)}.` : ''}`;
}

/** One of the Player's ratings: where it is, how far it has come in how many games, and whether that is more than luck. */
function ratingLine(s: RatingStory, i: number): string {
  const name = `Rating, ${ratingName(s)}: ${s.now} now`;
  // Said once, of the rating that matters most. A new account's first games move it too far to go by.
  const falls = s.fall ? ` ${fallSays(s.fall)} ${comesBack(s.fall)}`.trimEnd() : i === 0 && s.step && s.games >= RATING_GAMES ? ` ${usualFall(s.step)}` : '';
  // Told only where it is now, the Coach doubted a fall of 200 that the player had seen: it was their first week's.
  if (s.verdict === 'early') return `${name}, after ${count(s.games, 'rated game')} in the past year${s.range[0] < s.range[1] ? `, in which it was between ${s.range.join(' and ')}` : ''}. Too early to say whether it is getting better.${s.young ? ' At first each game moved it far, as on a new account, so a fall from then isn’t worse play.' : ''}${falls}`;
  const moved = s.now === s.then ? 'the same as' : `${s.now > s.then ? 'up' : 'down'} ${Math.abs(s.now - s.then)} from ${s.then} in`;
  const since = new Date(s.since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return `${name}, ${moved} ${since}, ${s.games} rated games ago. ${RATING[s.verdict]}${s.sure || s.verdict === 'same' ? '' : ', probably'}.${falls}`;
}

/** What a trait costs, its numbers and what to get to. */
const reasons = (t: Trait) => [t.costs, ...t.because].filter(Boolean).join(' ');
/** A trait with its verdict and its numbers; undefined where too few games say anything. */
export const traitSays = (t: Trait): string | undefined => (t.verdict === 'few' ? undefined : `${TRAITS[t.topic]}: ${VERDICT[t.verdict]}. ${reasons(t)}`);

/** Everything the app has counted about the Player, a sentence or two each, for a question about themselves. What matters most comes first: a brief that is too long loses its end. */
export function pictureLines(picture: PlayerPicture, ratings: readonly RatingStory[] = [], began: readonly string[] = []): string[] {
  const { traits, repeats, ideas, forks, games, clock } = picture;
  const work = workOn(picture);
  const kinds = clock.kinds.filter((k) => k.looked);
  const told = (state: RepeatState) => repeats.filter((r) => r.state === state && (state === 'over' || keeps(r))).slice(0, TOLD_REPEATS);
  const leaving = leavingSays(clock);
  const traitLines = (...verdicts: (keyof typeof VERDICT)[]) => verdicts.flatMap((v) => traits.filter((t) => t.verdict === v).map((t) => `${TRAITS[t.topic]}: ${VERDICT[v]}.${t === work?.trait ? '' : ` ${reasons(t)}`}`));
  return [
    ...(work ? [`What to work on: ${work.says}${work.says.endsWith('?') ? '' : '.'} ${reasons(work.trait)}${work.trait.topic === 'taken' && picture.lost ? ` ${lostSays(picture.lost)}` : ''}`.trim()] : []),
    ...began,
    ...ratings.map(ratingLine),
    `Counted in the Player's last ${count(games, 'game')}${kinds.length ? ` (${kinds.map((k) => `${k.looked} ${k.name}`).join(', ')})` : ''}. ${withoutBullet(clock)}`.trim(),
    ...traits.flatMap(({ topic, change }) => (change ? [`${TRAITS[topic]}: ${change.better ? 'better' : 'worse'} than before. ${change.says}`] : [])),
    ...traitLines('more', 'less'),
    ...(picture.nextLevel ? [picture.nextLevel] : []),
    ...(picture.playingOn ? [picture.playingOn] : []),
    ...(forks ? [`${LISTED_IDEAS['knight-fork']}: ${forks.change ? (forks.change.better ? 'better than before' : 'worse than before') : VERDICT[forks.verdict]}. ${forks.says}`] : []),
    ...told('again').map((r) => `Keeps happening (${r.opening}): ${repeatSays(r)} ${lastDays(r)}`),
    ...told('over').map((r) => `Got over (${r.opening}): ${repeatSays(r)} ${lastDays(r)}`),
    // Before the clock: what comes last is cut from a full brief, and the Coach then told a Player that the app doesn't rank their moves.
    ...(picture.best.length ? [`The best moves they played, the hardest first (each clearly the best there, and few players at their level find it): ${picture.best.map((b) => `${b.move} on ${dayInFull(b.playedAt)}`).join(', ')}.`] : []),
    ...[...clockSays(clock), ...(leaving ? [leaving] : [])].map((says) => `The clock: ${says}`),
    ...traitLines('no', 'unsure'),
    ...ideas.filter((i) => !forks || i.idea !== 'knight-fork').map(ideaLine),
  ];
}
