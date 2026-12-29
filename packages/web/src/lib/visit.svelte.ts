// One temporary screen over a live board. Only the marker goes into
// the address. A copied link, a reload or a different game has no such
// visit so it can't navigate someone back out of the app.
import { SvelteURLSearchParams } from 'svelte/reactivity';
import { router } from './router.svelte.ts';

let next = 0;

export class Visit<T> {
  private entry = $state.raw<{ step: string; value: T }>();
  private leaving = false;

  private readonly field: string;
  private readonly nested: boolean;

  constructor(field: string, nested = false) {
    this.field = field;
    this.nested = nested;
  }

  private get distance(): number | undefined {
    if (!this.entry) return;
    const steps = router.distanceFrom(this.entry.step);
    if (steps === 0 || this.nested) return steps;
  }

  get shown(): T | undefined {
    return this.distance !== undefined ? this.entry?.value : undefined;
  }

  forget(): void { this.entry = undefined; }

  open(value: T, destination?: string): void {
    // Another tool reached through the notes is still one trip from
    // the game. Back always takes one step, even after changing tabs.
    if (this.entry && this.distance !== undefined) {
      this.entry = { ...this.entry, value };
      return;
    }
    const [path, search] = (destination ?? location.hash).split('?');
    const query = new SvelteURLSearchParams(search);
    query.set(this.field, `${Date.now().toString(36)}-${++next}`);
    // Another screen; without a destination it is a part of this one, and may take the focus.
    this.entry = { step: router.push(`${path}?${query}`, !destination), value };
  }

  /** Continue on the same history step when a comparison becomes a line.
   * The original Review is still one browser gesture away. */
  takeOver<U>(from: Visit<U>, value: T): void {
    if (from.distance !== 0) return;
    from.forget();
    this.entry = { step: router.step, value };
  }

  close(): void {
    // A double tap before the hash changes must not also close the game.
    const depth = this.distance;
    if (depth === undefined || this.leaving) return;
    this.leaving = true;
    window.addEventListener('hashchange', () => { this.leaving = false; }, { once: true });
    history.go(-1 - depth);
  }
}
