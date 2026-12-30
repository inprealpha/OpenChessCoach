<script lang="ts">
  // Offers a notice after a game lost on Lichess: once on the main menu, to somebody who has come back
  // from a loss by themselves, and as a setting from then on.
  import { lossNotice } from '../lib/loss-notice.svelte.ts';
  import { newGames } from '../lib/new-games.svelte.ts';

  let { settings = false }: { settings?: boolean } = $props();
  /** Yes was pressed here: it is confirmed where it was given, once the browser agrees. */
  let pressed = $state(false);
  const said = $derived(pressed && lossNotice.answer !== 'not asked');
  const ASKING = 'Your browser has to allow it first. If it shows no question, press the bell in its address bar.';

  function answer(yes: boolean): void {
    pressed = yes;
    void lossNotice.choose(yes);
  }
</script>

{#if lossNotice.possible && settings}
  <section aria-label="After a loss on Lichess">
    <h2>After a loss on Lichess</h2>
    <label>
      <input type="checkbox" checked={lossNotice.on} disabled={lossNotice.blocked} onchange={async (e) => {
        const box = e.currentTarget;
        await lossNotice.choose(box.checked);
        box.checked = lossNotice.on;
      }} />
      Tell me when there is a move to try again
    </label>
    <p class="muted">Once a day at most, a few minutes after the game, and not while you play. Keep a tab of the app open.</p>
    {#if lossNotice.blocked}<p role="status">Your browser blocks notices from this app. Allow them in its settings for this page first.</p>{/if}
    {#if lossNotice.asking}<p role="status">{ASKING}</p>{/if}
  </section>
{:else if lossNotice.possible && (said || (lossNotice.answer === 'not asked' && !lossNotice.blocked && newGames.now.lost))}
  <section class="ask" aria-labelledby="loss-title">
    {#if said}
      <p role="status">{lossNotice.blocked ? 'Your browser blocks notices from this app.' : 'You’ll hear from it. Keep a tab of the app open. You can change this in Settings.'}</p>
    {:else}
      <h2 id="loss-title">Hear from the app after a loss?</h2>
      <p>When you have lost on Lichess and stopped playing, your browser can show a notice that takes you to the move that cost most. Once a day at most.</p>
      <div class="answers">
        <button type="button" class="secondary" onclick={() => answer(false)}>No thanks</button>
        <button type="button" class="secondary" onclick={() => answer(true)}>Yes, tell me</button>
      </div>
      {#if lossNotice.asking}<p class="asking" role="status">{ASKING}</p>{/if}
    {/if}
  </section>
{/if}

<style>
  label { display: flex; align-items: center; gap: 10px; min-height: var(--tap); cursor: pointer; }
  input { flex: none; width: 22px; height: 22px; margin: 0; }
  p { margin: 0; font-size: var(--type-14); line-height: 1.35; }
  .ask { border-top: 1px solid var(--line); padding-top: 14px; max-width: 45rem; }
  .ask h2 { font-size: var(--type-16); font-weight: var(--weight-bold); letter-spacing: var(--space-tight); margin: 0 0 4px; }
  .answers { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }
  .asking { margin-top: 10px; }
  .answers button { flex: 1 1 9rem; max-width: 16rem; min-height: var(--tap); }
</style>
