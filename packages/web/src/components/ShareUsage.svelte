<script lang="ts">
  // Asks the Player, once, whether the people who make the app may see how much they use it. The two
  // answers look alike, and leaving it unanswered shares nothing.
  import { ApiError } from '../lib/api.svelte.ts';
  import { usage } from '../lib/usage.svelte.ts';
  import UsageShared from './UsageShared.svelte';

  /** Answered here: a yes is thanked where it was given. */
  let thanked = $state(false);
  let busy = $state(false);
  let error = $state('');

  async function answer(yes: boolean): Promise<void> {
    busy = true;
    error = '';
    try {
      await usage.share(yes);
      thanked = yes;
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Your answer wasn’t saved. Try again.';
    } finally {
      busy = false;
    }
  }
</script>

{#if usage.sharing?.available && (usage.sharing.share === null || thanked)}
  <section class="share" aria-labelledby="share-title">
    {#if thanked}
      <p role="status">Thank you. You can stop at any time in Settings.</p>
    {:else}
      <h2 id="share-title">Help make the app better?</h2>
      <p>Tell the people who make it how much you use each part, in numbers. Your games, your username and what you write are never sent.</p>
      <UsageShared />
      <div class="answers">
        <button type="button" class="secondary" disabled={busy} onclick={() => answer(false)}>No thanks</button>
        <button type="button" class="secondary" disabled={busy} onclick={() => answer(true)}>Share the numbers</button>
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    {/if}
  </section>
{/if}

<style>
  .share { border-top: 1px solid var(--line); padding-top: 14px; font-size: var(--type-14); line-height: 1.35; max-width: 45rem; }
  h2 { font-size: var(--type-16); font-weight: var(--weight-bold); letter-spacing: var(--space-tight); margin: 0 0 4px; }
  p { margin: 0; }
  .answers { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }
  .answers button { flex: 1 1 9rem; max-width: 16rem; min-height: var(--tap); }
</style>
