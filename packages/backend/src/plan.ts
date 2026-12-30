// The plan the Player keeps (shared/plan.ts): its steps by name, and how far they are.
import { PLAN_STEPS, type Plan } from '@chess-coach/shared/plan';
import { getMeta, setMeta } from './db.ts';
import { AppError } from './errors.ts';
import type { AppContext } from './handlers/index.ts';
import { dayOf } from './lately.ts';
import { Starts } from './starts.ts';

const KEY = 'plan';
interface Kept { at: string; names: string[]; begun: number }

const keptIn = ({ db }: Pick<AppContext, 'db'>) => JSON.parse(getMeta(db, KEY) ?? 'null') as Kept | null;
const keep = ({ db }: Pick<AppContext, 'db'>, plan: Kept | null): void => setMeta(db, KEY, JSON.stringify(plan));

export function planNow(app: AppContext): Plan | null {
  const kept = keptIn(app);
  if (!kept) return null;
  const { names, begun } = kept;
  const next = new Starts(app).steps(names.slice(begun));
  const at = next[0] ? names.indexOf(next[0].name, begun) : names.length;
  return { done: names.slice(0, at), next };
}

/** In place of the one before it; null drops it. */
export function keepPlan(app: AppContext, names: readonly string[] | null): Plan | null {
  if (names && (names.length < PLAN_STEPS.from || names.length > PLAN_STEPS.to || new Starts(app).steps(names).length < names.length)) throw new AppError('bad-request', 'That is no plan.');
  keep(app, names && { at: app.clock.now().toISOString(), names: [...names], begun: 0 });
  return planNow(app);
}

/** They have begun the step after `done` others. Said twice, or by a screen that is behind, it changes nothing. */
export function beginStep(app: AppContext, done: number): Plan | null {
  const [kept, plan] = [keptIn(app), planNow(app)];
  if (!kept || !plan?.next.length || plan.done.length !== done) return plan;
  keep(app, { ...kept, begun: done + 1 });
  return planNow(app);
}

/** For the Coach, which made it. */
export function planLine(app: AppContext): string[] {
  const [kept, plan] = [keptIn(app), planNow(app)];
  if (!kept || !plan) return [];
  const { done, next } = plan;
  return [`${dayOf(kept.at, app.clock.now())}, they kept a plan of yours: ${kept.names.join('; ')}. ${next[0] ? `Begun so far: ${done.length} of ${done.length + next.length}. Next: ${next[0].name}.` : 'They have begun every step of it.'}`];
}
