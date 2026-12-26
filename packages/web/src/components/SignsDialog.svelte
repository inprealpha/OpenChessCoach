<script lang="ts">
  // The list of signs over a game or a Review. It is put away with a button, Escape or a press beside it.
  import { SIGNS, signs } from '../lib/signs.svelte.ts';
  import Signs from './Signs.svelte';

  let dialog = $state<HTMLDialogElement>();
  // eslint-disable-next-line no-restricted-properties -- The Player opened it to look something up, and it asks for nothing.
  $effect(() => dialog?.showModal());
</script>

<svelte:window onhashchange={() => (signs.open = false)} />

{#if signs.open}
  <dialog bind:this={dialog} aria-labelledby="signs-name" onclose={() => signs.closed()}
    onclick={(e) => { if (e.target === dialog) dialog?.close(); }}>
    <div>
      <header>
        <h2 id="signs-name">{SIGNS}</h2>
        <button type="button" class="secondary" onclick={() => dialog?.close()}>Close</button>
      </header>
      <Signs />
    </div>
  </dialog>
{/if}

<style>
  dialog { width: min(92vw, 34rem); max-height: 88dvh; padding: 0; border: 1px solid var(--line); border-radius: var(--round); background: var(--panel); color: var(--text); font-size: var(--type-15); line-height: 1.4; }
  dialog::backdrop { background: rgb(0 0 0 / 40%); }
  div { padding: 0 1rem 1rem; }
  header { position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.75rem 0; background: var(--panel); }
  h2 { margin: 0; font-size: var(--type-16); letter-spacing: var(--space-tight); }
</style>
