<script lang="ts">
  // Before a Review explains a game's mistakes, the Player can look for better moves themselves;
  // the button that takes them there is in the bar below. Shows once the desktop has found some, and nothing when there are none to try.
  import { onDestroy } from 'svelte';
  import type { SecondChances } from '@chess-coach/shared/protocol';
  import { api } from '../lib/api.svelte.ts';

  let { gameId, making, found = $bindable(), onfound, onnothing }: {
    gameId: number;
    /** The Review is being made already. */
    making: boolean;
    /** What the desktop said last: kept by the Review, so the line stays when it goes on from one state to the next. */
    found: SecondChances | undefined;
    onfound: (moves: number) => void;
    /** The desktop has looked at every move, and there is none to try. */
    onnothing: () => void;
  } = $props();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  onDestroy(() => {
    gone = true;
    clearTimeout(timer);
  });

  // One left after a wrong move is asked again, and isn't new.
  const moves = $derived(found?.chance ? found.fresh + (found.chance.tried ? 1 : 0) : 0);
  /** Some of this game's were tried today: without "more", the ones left read as those again. */
  const more = $derived(found?.newToday && !found.chance?.tried ? ' more' : '');
  const looking = $derived(!!found?.scan.running && !moves);

  $effect(() => {
    void api.reconnects;
    if (api.state === 'online') void look();
  });

  async function look(): Promise<void> {
    clearTimeout(timer);
    try {
      const got = await api.request('chances.next', { gameId });
      if (gone) return;
      found = got;
      onfound(moves);
      // Offered from the first one on; how many there are is said once the desktop has looked at every move.
      if (got.scan.running) timer = setTimeout(look, 700);
      else if (!moves) onnothing();
    } catch {
      // The Review doesn't depend on this: without an answer there is only nothing to offer.
    }
  }
</script>

{#if moves}
  <p><strong>{moves === 1 ? `One${more} of your moves is` : `${found?.scan.running ? 'Some' : moves}${more} of your moves are`} worth another try.</strong>
    {making ? 'Look for something better meanwhile.' : 'The Review is made meanwhile.'}</p>
{:else if looking && !making}
  <p class="muted small looking" role="status">Looking for moves of yours worth another try…</p>
{/if}

<style>
  p { margin: 0; }
</style>
