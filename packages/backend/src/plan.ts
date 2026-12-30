// The plan the Player keeps (shared/plan.ts): its steps by name, and how far they are. The app sees for itself that a step
// is done, from wherever they did it: when opening it counted, a Lesson they left at once had its tick, and second chances
// they took from the menu's row were asked for again.
import { ALONE } from '@chess-coach/shared/content/idea-puzzles';
import type { Start } from '@chess-coach/shared/coach/types';
import { PLAN_STEPS, type Plan } from '@chess-coach/shared/plan';
import { practiceDay } from '@chess-coach/shared/second-chance';
import { getMeta, one, setMeta, type Db } from './db.ts';
import { AppError } from './errors.ts';
import type { AppContext } from './handlers/index.ts';
import { dayOf } from './lately.ts';
import { ownRows } from './player-picture.ts';
import { Starts } from './starts.ts';

/** Not `plan`: that holds one as the first build kept it, with how many steps were begun. */
const KEY = 'plan-steps';
/** A step behind them. Without `did` they skipped it, or there is nothing left that it could open. `away`: not in the app. */
interface Past { did: boolean; at?: string; away?: true }
interface Kept { at: string; names: string[]; past: Past[] }

const keptIn = ({ db }: Pick<AppContext, 'db'>) => JSON.parse(getMeta(db, KEY) ?? 'null') as Kept | null;
const keep = ({ db }: Pick<AppContext, 'db'>, plan: Kept | null): void => setMeta(db, KEY, JSON.stringify(plan));

const firstAfter = (db: Db, column: string, from: string, after: string, ...params: string[]) =>
  one<{ at: string | null }>(db, `SELECT MIN(${column}) AS at FROM ${from} AND ${column} > ?`, ...params, after)?.at ?? undefined;

/** When they first did it after that moment. */
function doneAfter({ db }: AppContext, start: Start, after: string): string | undefined {
  switch (start.kind) {
    case 'chances': return firstAfter(db, 'at', 'chance_tries WHERE first = 1 AND level IS NULL', after);
    case 'safe-moves': return firstAfter(db, 'at', 'chance_tries WHERE first = 1 AND level IS NOT NULL', after);
    case 'again': return firstAfter(db, 'at', 'chance_tries WHERE first = 1 AND position = ?', after, start.position);
    case 'puzzles': return firstAfter(db, 'attempted_at', 'puzzle_attempts WHERE opening = ?', after, Object.values(ALONE).find((a) => a.id === start.id)?.lessonId ?? start.id);
    case 'review': return firstAfter(db, 'created_at', 'reviews WHERE counted = 1', after);
    case 'lesson': return firstAfter(db, 'updated_at', 'lesson_progress WHERE completed = 1 AND lesson_id = ?', after, start.id);
    case 'game': case 'somebody': case 'opening': case 'got-away': case 'from-here': return firstAfter(db, 'imported_at', "games WHERE source = 'engine'", after);
  }
}

/** What the step asks for is there already: a game against somebody, on another site, or a Review they have read. */
function doneElsewhere({ db }: AppContext, start: Start, after: string): Past | undefined {
  if (start.kind === 'game') {
    const [game] = ownRows(db, 1, after);
    return game && { did: true, at: game.played_at, away: true };
  }
  if (start.kind === 'review') return one(db, 'SELECT 1 FROM reviews WHERE game_id = ?', start.gameId) ? { did: true } : undefined;
  if (start.kind === 'lesson') return one(db, 'SELECT 1 FROM lesson_progress WHERE completed = 1 AND lesson_id = ?', start.id) ? { did: true } : undefined;
  return undefined;
}

const lastDone = (past: readonly Past[], here = false) => past.findLast((p) => p.at && !(here && p.away))?.at;

/** The plan as it stands now, with the steps they have done since anybody asked. */
function current(app: AppContext): (Kept & { next: Plan['next'] }) | null {
  const kept = keptIn(app);
  if (!kept) return null;
  const { at, names, past } = kept;
  const starts = new Starts(app);
  const before = past.length;
  while (past.length < names.length) {
    const name = names[past.length]!;
    const start = starts.step(name)?.start ?? starts.finished(name);
    // What they did in the moment they kept it counts.
    const last = lastDone(past) ?? new Date(Date.parse(at) - 1).toISOString();
    // The same thing twice is meant for two days: five second chances in one evening are one step.
    const same = past[names.slice(0, past.length).lastIndexOf(name)]?.at;
    const nextDay = same ? new Date(practiceDay(Date.parse(same), 1)).toISOString() : '';
    const after = nextDay > last ? nextDay : last;
    const here = start && doneAfter(app, start, after);
    const done = here ? { did: true, at: here } : start && doneElsewhere(app, start, after);
    if (start && !done) break;
    past.push(done ?? { did: false });
  }
  if (past.length > before) keep(app, kept);
  return { ...kept, next: names.slice(past.length).flatMap((name) => starts.step(name) ?? []) };
}

export function planNow(app: AppContext): Plan | null {
  const plan = current(app);
  if (!plan) return null;
  const last = lastDone(plan.past, true);
  return {
    past: plan.past.map(({ did }, i) => ({ name: plan.names[i]!, did })),
    next: plan.next,
    today: !!last && Date.parse(last) >= practiceDay(app.clock.now().getTime()),
  };
}

/** In place of the one before it; null drops it. */
export function keepPlan(app: AppContext, names: readonly string[] | null): Plan | null {
  const starts = new Starts(app);
  if (names && (names.length < PLAN_STEPS.from || names.length > PLAN_STEPS.to || !names.every((name) => starts.step(name)))) throw new AppError('bad-request', 'That is no plan.');
  keep(app, names && { at: app.clock.now().toISOString(), names: [...names], past: [] });
  return planNow(app);
}

/** They don't want the step after `past` others. Said twice, or by a screen that is behind, it changes nothing. */
export function skipStep(app: AppContext, past: number): Plan | null {
  const plan = current(app);
  if (!plan?.next.length || plan.past.length !== past) return planNow(app);
  keep(app, { at: plan.at, names: plan.names, past: [...plan.past, { did: false }] });
  return planNow(app);
}

/** For the Coach, which made it. */
export function planLine(app: AppContext): string[] {
  const [kept, plan] = [keptIn(app), planNow(app)];
  if (!kept || !plan) return [];
  const { past, next } = plan;
  const [did, not] = [true, false].map((d) => past.filter((s) => s.did === d).map((s) => s.name).join('; '));
  return [`${dayOf(kept.at, app.clock.now())}, they kept a plan of yours: ${kept.names.join('; ')}. ${did ? `Done so far: ${did}.` : 'Nothing done of it yet.'}${not ? ` Skipped: ${not}.` : ''} ${next[0] ? `Next: ${next[0].name}.` : 'They are through it.'}`];
}
