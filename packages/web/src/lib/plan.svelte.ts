// The plan of the Coach's that the Player keeps (shared/plan.ts), as the desktop has it, for every screen that shows it.
import type { Plan } from '@chess-coach/shared/plan';
import { api } from './api.svelte.ts';
import { rememberChoice, wordsOf } from './folds.ts';

class KeptPlan {
  /** Undefined until the desktop says. */
  now = $state.raw<Plan | null>();
  /** What stood here last, until then: a line that comes later moves the rows below it from under the finger. */
  readonly shown: Plan | null = $derived(this.now === undefined ? (JSON.parse(wordsOf('plan-steps') || 'null') as Plan | null) : this.now);
  /** Whether they could ask for one: with steps still to do they have one. */
  readonly wanted = $derived(api.coachReady && this.now !== undefined && !this.now?.next.length);
  /** The plan, where what the Player has just done was its next step. */
  justDone = $state.raw<Plan>();
  /** How often the Player has changed it. What was asked before that comes too late. */
  private said = 0;

  /** For a screen that shows it: asked again when a Lesson is finished or games come in. Whether the desktop has said, since this screen opened, how far they are. */
  follow(): () => boolean {
    let heard = $state(false);
    $effect(() => {
      void api.changes;
      if (api.state !== 'online') return;
      const { said } = this;
      void api.request('play.plan', {}).then((plan) => { if (said === this.said) this.set(plan); }, () => undefined).finally(() => (heard = true));
    });
    return () => heard;
  }

  /** For a screen where the Player has just done something: whether that was the next step. */
  async look(): Promise<void> {
    this.justDone = undefined;
    const before = this.shown;
    if (!before?.next.length || api.state !== 'online') return;
    const { said } = this;
    const plan = await api.request('play.plan', {}).catch(() => undefined);
    if (plan === undefined || said !== this.said) return;
    this.set(plan);
    if (plan?.past[before.past.length]?.did) this.justDone = plan;
  }

  /** In place of the one before it; null drops it. */
  keep = (names: string[] | null): Promise<void> => this.change(() => api.request('play.keepPlan', { names }));

  /** The Player doesn't want the step that is next. */
  skip = (): Promise<void> => this.change(() => api.request('play.skipStep', { past: this.shown?.past.length ?? 0 }));

  private async change(ask: () => Promise<Plan | null>): Promise<void> {
    const said = ++this.said;
    const plan = await ask();
    if (said === this.said) this.set(plan);
  }

  private set(plan: Plan | null): void {
    this.now = plan;
    rememberChoice('plan-steps', plan ? JSON.stringify(plan) : '');
  }
}

export const keptPlan = new KeptPlan();
