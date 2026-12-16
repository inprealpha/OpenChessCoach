import { positionAt, type PlanStart } from '@chess-coach/shared/test-plan';
import { Line } from './game.svelte.ts';
import { Visit } from './visit.svelte.ts';

export interface PlanPage {
  kind: 'plan';
  start: PlanStart;
  draft: Line;
}

/** Both Board and Review keep the plan draft in memory for Forward. */
export function planAction(start: PlanStart | undefined, open: (plan: PlanPage) => void) {
  return start && {
    label: 'Test a plan from here',
    text: 'Test a plan',
    run: () => open({ kind: 'plan', start, draft: new Line(positionAt(start)) }),
  };
}

export class PlanVisit extends Visit<PlanPage> {
  constructor() { super('plan'); }

  action(start: PlanStart | undefined) {
    return planAction(start, (plan) => this.open(plan));
  }
}
