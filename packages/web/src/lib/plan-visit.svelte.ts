// A plan is a step in the history of its Board or Review. Leave the source
// screen mounted. Only the marker goes into the address. Even a Forward
// gesture can recover the draft while the source screen is still open.
import { SvelteURLSearchParams } from 'svelte/reactivity';
import { positionAt, type PlanStart } from '@chess-coach/shared/test-plan';
import { Line } from './game.svelte.ts';
import { router } from './router.svelte.ts';

export class PlanVisit {
  private current = $state.raw<{ key: string; start: PlanStart; draft: Line }>();

  get shown() {
    return router.route.query.plan === this.current?.key ? this.current : undefined;
  }

  action(start: PlanStart | undefined) {
    return start && { label: 'Test a plan from here', text: 'Test a plan', run: () => this.open(start) };
  }

  private open(start: PlanStart): void {
    const key = Date.now().toString(36);
    this.current = { key, start, draft: new Line(positionAt(start)) };
    const [path, search] = location.hash.split('?');
    const query = new SvelteURLSearchParams(search);
    query.set('plan', key);
    location.hash = `${path}?${query}`;
  }

  close(): void {
    // A fresh link with no source in memory never opens the subview.
    history.back();
  }
}
