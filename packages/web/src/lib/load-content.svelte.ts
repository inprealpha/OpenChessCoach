import { onMount, untrack } from 'svelte';
import { api } from './api.svelte.ts';

/** Load a screen once. Only retry a failed load on reconnect, never restart
 * a Lesson or Puzzle the Player already has open. */
export function loadContent(open: () => Promise<void>) {
  let failedOn = $state<number>();
  function retry(): void {
    const started = api.reconnects;
    failedOn = undefined;
    void open().catch(() => { failedOn = started; });
  }
  onMount(retry);
  $effect(() => {
    if (failedOn !== undefined && api.reconnects !== failedOn && api.state === 'online') untrack(retry);
  });
  return { retry, get failed() { return failedOn !== undefined; } };
}
