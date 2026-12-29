// Who the Player is as a chess player, as far as their own games show it: what they are good and weak
// at, the positions where they go wrong time after time and the ones they have got over, and the
// ideas they find or miss, such as knight forks. The app counts all of it, for the Player Profile and
// for the Coach, who only puts it into words. It is counted again each time and never stored.
import type { Did, Idea, IdeaSeen } from './ideas.ts';
import { answerTopic, changeIn, luckApart, PLAY_TOPICS, TRAITS, typicallyFound, type Change, type LookedGame, type PlayAnswer, type PlayRecord, type PlayTopic } from './traits.ts';
import { clockSays, type PlayerClock } from './move-times.ts';
import { ratingName, type RatingStory } from './rating.ts';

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

/** How many right moves in a row it takes to have got over a mistake. */
const RIGHT_SINCE = 3;

/**
 * Whether the Player keeps going wrong in a position, by their moves there, oldest first. In real
 * players' games, somebody who went wrong two of the last three times is right the next time in 4 of 10,
 * after one right move in 5 of 10, and after three in a row in 8 of 10 (docs/research/play-questions.md).
 */
export function repeatState(visits: readonly Pick<Visit, 'wrong'>[]): RepeatState | null {
  const lastWrong = visits.findLastIndex((v) => v.wrong);
  const until = visits.slice(0, lastWrong + 1);
  const wrong = until.filter((v) => v.wrong).length;
  if (wrong < 2) return null;
  const since = visits.length - until.length;
  if (since >= RIGHT_SINCE) return wrong * 2 >= until.length ? 'over' : null;
  return until.slice(-3).filter((v) => v.wrong).length >= 2 ? 'again' : null;
}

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
  clock: PlayerClock;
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

/** Told only of the last wrong move, the Coach said that it was the one they repeat, or that it couldn't tell. */
export function repeatSays({ state, positions, asked, times, wrong, since, moves }: Omit<Repeat, 'tryIt' | 'last' | 'right'>): string {
  const played = moves.length === 1 ? `each time with ${moves[0]!.move}` : `with ${moves.map((m) => `${m.move} (${m.times})`).join(', ').replace(/, (?!.*, )/, ' and ')}`;
  const where = positions.length === 1 ? 'You went wrong in the same position' : `In ${positions.length} nearly identical positions${asked ? ` after ${asked}` : ''} you went wrong`;
  if (state === 'over') return `${where} ${count(wrong, 'time')}, ${played}. You haven’t in the ${since} times since.`;
  return `${where} ${wrong} of ${times} times, ${played}.${since ? ` The last ${since === 1 ? 'time' : `${since} times`} you got it right.` : ''}`;
}

// ---------- The one thing to work on ----------

const LOOK = 'Before each move, look at what could be taken after it.';
/** What to do about each weakness, the one worth the most first: most of what separates players 300 points apart is pieces left to be taken (docs/research/play-questions.md). */
const WORK: [PlayTopic, string][] = [
  ['taken', LOOK],
  ['time', 'Your time runs out too often.'],
  ['won-games', 'Finish the games you are winning.'],
  ['mates', 'Look for a quick mate.'],
  ['free', 'Take what is left for you to take.'],
  ['opening-moves', 'Take care over the first ten moves.'],
];
const PIECES = {
  already: 'Before each move, look at which of your pieces can be taken already.',
  moved: 'Before you move a piece, look at what can take it where it lands.',
};

/** Somebody who got better at what others got better at too has no strength in it, and should hear of it all the same. */
export const standsOut = ({ verdict, change }: Pick<Trait, 'verdict' | 'change'>): Trait['verdict'] =>
  (change && verdict !== 'more' && verdict !== 'less' ? (change.better ? 'less' : 'more') : verdict);

/** So few games left to look through hardly change the advice. */
const NEARLY_ALL = 10;

/** Whether what to work on may still change as the desktop looks through more games: a test player read three different ones within a minute, and believed none. */
export const stillOpen = (looking: PlayerPicture['looking']): boolean => !!looking && looking.total - looking.done > NEARLY_ALL;

/**
 * What the Player should work on, for the Player Profile and the Coach alike, with the trait whose numbers belong to it.
 * Most people have no weakness that luck doesn't explain. They are told so, but under the thing to do: strangers who read
 * "No weakness stands out so far." in its place took it for "nothing to say", and found what to do in the small print.
 * Null while too few games say anything.
 *
 * Resigning too early costs about 1 point in 100 games (docs/research/play-questions.md), far less than pieces cost
 * somebody who leaves no more of them than others do. For a test player it headed the page four evenings in a row, while
 * the Coach told them to work on their pieces.
 */
export function workOn({ traits, forks }: Pick<PlayerPicture, 'traits' | 'forks'>): { says: string; why?: string; trait?: Trait } | null {
  for (const [topic, says] of WORK) {
    const trait = traits.find((t) => t.topic === topic && standsOut(t) === 'more');
    if (trait) return { says: topic === 'taken' ? piecesSay(trait) : says, trait };
  }
  const early = traits.find((t) => t.topic === 'resigning' && standsOut(t) === 'more');
  const resigning = early ? { says: 'Don’t resign before the game is lost.', trait: early } : null;
  const pieces = traits.find((t) => t.topic === 'taken');
  if (!pieces || pieces.verdict === 'few') return resigning;
  const none = early ? 'You resign too early, but that costs you few games.' : forks?.verdict === 'more' ? 'Only knight forks stand out as a weakness so far.' : 'No weakness stands out so far.';
  // Told to work on it, somebody who does it half as often as others found it under "What goes well" four days later.
  if (standsOut(pieces) === 'less' || pieces.leansGood) return resigning ?? { says: none };
  return { says: piecesSay(pieces), why: `${none} ${early ? 'What' : 'But what'} stronger players do better, most of all, is to leave less to be taken.`, trait: pieces };
}

function piecesSay({ mostly }: Pick<Trait, 'mostly'>): string {
  return mostly ? PIECES[mostly] : LOOK;
}

// ---------- For the Coach ----------

export const ideaLine = (i: IdeaRecord): string => `${LISTED_IDEAS[i.idea as ListedIdea]}: ${ideaSays(i)}`;

const VERDICT = { more: 'weak at', less: 'good at', no: 'like other players', unsure: 'not settled' } as const;
const RATING = { up: 'Getting better', down: 'Slipped', same: 'No clear change' } as const;
/** What the counts beside other players leave out, for somebody who plays it: next to the number of games it would look like a mistake. */
export const withoutBullet = ({ kinds }: PlayerClock): string => (kinds.some((k) => k.looked && /bullet$/.test(k.name)) ? 'Your bullet games aren’t compared with other players’.' : '');

/** How many repeated positions the Coach hears of, of each kind. */
const TOLD_REPEATS = 3;

/** When they last had a repeated decision, for the Coach to name the games by. */
function lastDays({ last, right, moves, positions }: Repeat): string {
  const days = (of: Seen[], named: boolean) => of.map((g) => `${new Date(g.playedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}${named ? ` (${g.move})` : ''}`).join(', ');
  return `Wrong there most recently on ${days(last, moves.length > 1 || positions.length > 1)}.${right.length ? ` Right there on ${days(right, true)}.` : ''}`;
}

/** One of the Player's ratings: where it is, how far it has come in how many games, and whether that is more than luck. */
function ratingLine(s: RatingStory): string {
  const name = `Rating, ${ratingName(s)}: ${s.now} now`;
  if (s.verdict === 'early') return `${name}, after ${count(s.games, 'rated game')} in the past year. Too early to say whether it is getting better.`;
  const moved = s.now === s.then ? 'the same as' : `${s.now > s.then ? 'up' : 'down'} ${Math.abs(s.now - s.then)} from ${s.then} in`;
  const since = new Date(s.since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return `${name}, ${moved} ${since}, ${s.games} rated games ago. ${RATING[s.verdict]}${s.sure || s.verdict === 'same' ? '' : ', probably'}.`;
}

/** Everything the app has counted about the Player, a sentence or two each, for a question about themselves. What matters most comes first: a brief that is too long loses its end. */
export function pictureLines(picture: PlayerPicture, ratings: readonly RatingStory[] = []): string[] {
  const { traits, repeats, ideas, forks, games, clock } = picture;
  const work = workOn(picture);
  const kinds = clock.kinds.filter((k) => k.looked);
  const told = (state: RepeatState) => repeats.filter((r) => r.state === state).slice(0, TOLD_REPEATS);
  const traitLines = (...verdicts: (keyof typeof VERDICT)[]) => verdicts.flatMap((v) => traits.filter((t) => t.verdict === v).map((t) => `${TRAITS[t.topic]}: ${VERDICT[v]}. ${t.because.join(' ')}`));
  return [
    ...(work ? [`What to work on: ${[work.says, work.why].filter(Boolean).join(' ')}`] : []),
    ...ratings.map(ratingLine),
    `Counted in the Player's last ${count(games, 'game')}${kinds.length ? ` (${kinds.map((k) => `${k.looked} ${k.name}`).join(', ')})` : ''}. ${withoutBullet(clock)}`.trim(),
    ...traits.flatMap(({ topic, change }) => (change ? [`${TRAITS[topic]}: ${change.better ? 'better' : 'worse'} than before. ${change.says}`] : [])),
    ...traitLines('more', 'less'),
    ...(forks ? [`${LISTED_IDEAS['knight-fork']}: ${forks.change ? (forks.change.better ? 'better than before' : 'worse than before') : VERDICT[forks.verdict]}. ${forks.says}`] : []),
    ...told('again').map((r) => `Keeps happening (${r.opening}): ${repeatSays(r)} ${lastDays(r)}`),
    ...told('over').map((r) => `Got over (${r.opening}): ${repeatSays(r)} ${lastDays(r)}`),
    ...clockSays(clock).map((says) => `The clock: ${says}`),
    ...traitLines('no', 'unsure'),
    ...ideas.filter((i) => !forks || i.idea !== 'knight-fork').map(ideaLine),
  ];
}
