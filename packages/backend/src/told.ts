// What the Coach told the Player about their play before, so that it can follow its advice up: its own words from the
// log of its calls, with what was counted in the games since. The counting is done here and never by the model, which
// is told only of the worst mistakes of each game and took a mistake it wasn't told of for one that didn't happen.
import { clip } from '@chess-coach/shared/coach/brief';
import { CLOCK_AT, usually } from '@chess-coach/shared/traits';
import { all } from './db.ts';
import type { AppContext } from './handlers/index.ts';
import { speedOf } from './game-record.ts';
import { dayOf } from './lately.ts';
import { clocksIn, lostOnTime, ownRows, type OwnGame } from './player-picture.ts';
import { quickLooks, worstOf, type MistakeKind, type QuickLook } from './quick-look.ts';

/** How many earlier answers the Coach is reminded of. */
const TOLD = 3;

/** What the Coach may have told them to work on, as far as it can be counted game by game. */
const COUNTED: Partial<Record<MistakeKind, string>> = {
  'left a piece': 'left something to be taken',
  'in the first ten moves': 'went wrong in the first ten moves',
  'missed a free piece': 'missed a free piece',
  'missed a mate': 'missed a mate in one or two',
};
/** From fewer earlier games than this, how often something went wrong before says nothing. */
const ENOUGH_BEFORE = 20;
/** A change is said only where luck alone does it less than one time in a thousand. At one in a hundred, 4 in 100 stretches of shuffled games had one: there are five counts, and people ask every evening. */
const LUCK = 0.001;

/** The chance of `k` or fewer in `n` games where each has it with the chance `p`. */
function atMost(k: number, n: number, p: number): number {
  let sum = 0;
  let term = (1 - p) ** n;
  for (let i = 0; i <= k; i++) {
    sum += term;
    term *= ((n - i) / (i + 1)) * (p / (1 - p));
  }
  return sum;
}

/** "clearly fewer" or "clearly more" than before, else ''. */
function change(now: number, of: number, before: number): string {
  if (before <= 0 || before >= 1) return '';
  if (atMost(now, of, before) < LUCK) return ', clearly fewer';
  return 1 - atMost(now - 1, of, before) < LUCK ? ', clearly more' : '';
}

/** In how many games it happened since, and how often before: "3 (before: 40 in 100 games, clearly fewer)". */
function held<T>(since: readonly T[], before: readonly T[], did: (game: T) => boolean): string {
  const [now, then] = [since, before].map((of) => of.filter(did).length) as [number, number];
  return `${now}${before.length < ENOUGH_BEFORE ? '' : ` (before: ${Math.round((100 * then) / before.length)} in 100 games${change(now, since.length, then / before.length)})`}`;
}

/** What the Coach tells somebody short of time to look at: their clock after twenty moves. */
function clockThen(since: readonly OwnGame[], before: readonly OwnGame[]): string {
  const [now, then] = [since, before].map((of) => of.flatMap((g) => clocksIn(g).left?.own ?? [])) as [number[], number[]];
  return now.length ? ` After ${CLOCK_AT} moves they usually had ${usually(now)} of their time left${then.length < ENOUGH_BEFORE ? '' : ` (before: ${usually(then)})`}.` : '';
}

/** What the games since then show, held against those before. */
function sinceThen(since: readonly OwnGame[], before: readonly OwnGame[], looks: ReadonlyMap<number, QuickLook>): string {
  if (!since.length) return 'They have played no game since.';
  // Bullet has far more of every mistake, so an evening of it would look like a change.
  const bullet = since.every((g) => speedOf(g) === 'bullet');
  const like = (of: readonly OwnGame[]) => of.filter((g) => (speedOf(g) === 'bullet') === bullet);
  const seen = (of: readonly OwnGame[]) => like(of).flatMap((g) => looks.get(g.id) ?? []);
  const [now, then] = [seen(since), seen(before)];
  const counts = now.length ? Object.entries(COUNTED).map(([kind, says]) => `${says} in ${held(now, then, (l) => !!worstOf(kind as MistakeKind, l))}`) : [];
  const leftOut = like(since).length < since.length ? ', bullet left out' : '';
  return `Games since: ${since.length}. They lost on time in ${held(like(since), like(before), lostOnTime)}${leftOut}.${clockThen(like(since), like(before))}${counts.length ? ` In the ${now.length} looked through${leftOut}, they ${counts.join(', ')}.` : ''}`;
}

/** What the Coach told them, newest first. `except`: its answers in this conversation, which it hears of anyway. */
export function toldLines(app: AppContext, except: readonly string[]): string[] {
  const mine = ownRows(app.db);
  const looks = quickLooks(app);
  return all<{ at: string; question: string; text: string }>(app.db, `SELECT at, brief ->> '$.question' AS question, raw_reply ->> '$.text' AS text
    FROM coach_calls WHERE job = 'about-player' AND raw_reply IS NOT NULL ORDER BY id DESC`)
    .filter(({ text }) => text && !except.includes(text)).slice(0, TOLD).map(({ at, question, text }) => {
      const since = mine.filter((g) => Date.parse(g.played_at) > Date.parse(at));
      return `${dayOf(at, app.clock.now())}, they asked: “${clip(question, 120)}” You said: “${clip(text, 400)}” ${sinceThen(since, mine.slice(since.length), looks)}`;
    });
}
