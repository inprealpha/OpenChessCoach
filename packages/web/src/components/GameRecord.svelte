<script lang="ts">
  // The move list is the scroll area of the desktop scoresheet. Its header
  // and the endpoints of the game remain within reach during a long score.
  import type { Snippet } from 'svelte';
  let { title = 'Moves', detail, children, foot, panel }: {
    title?: string;
    panel: string;
    detail?: string;
    children: Snippet;
    foot?: Snippet;
  } = $props();
</script>

<aside class="record" aria-label="Game record">
  <button class="skip" type="button" onclick={() => document.getElementById('tab-' + panel)?.focus()}>Skip to panel</button>
  <h2>{title} {#if detail}<span>{detail}</span>{/if}</h2>
  {@render children()}
  {@render foot?.()}
</aside>

<style>
  .record {
    position: relative;
    display: flex; flex-direction: column; min-width: 0; min-height: 0;
    border-radius: var(--radius); border: var(--hair) solid var(--line);
    overflow: hidden; background: var(--panel);
  }
  .skip {
    position: absolute; inset-inline: 0; top: 0; z-index: 1;
    min-height: var(--tap); transform: translateY(-110%);
    border-radius: 0; outline-offset: -3px; outline-color: var(--cream);
  }
  .skip:focus { transform: none; }
  h2 {
    display: flex; justify-content: space-between; align-items: center;
    margin: 0; padding: 0.6rem 0.8rem; font-size: 0.9rem; min-height: 2.85rem;
    background: var(--soft); color: var(--text); border-bottom: var(--hair) solid var(--line);
  }
  h2 span { color: var(--muted); font-size: 0.8rem; font-weight: 500; }
  .record :global(.moves) {
    max-height: none; min-height: 0; flex: 1 1 auto; align-content: start;
    grid-template-columns: minmax(0, 1.16fr) minmax(0, 1fr);
    gap: 0; scrollbar-width: thin; scrollbar-color: var(--field-line) transparent;
  }
  .record :global(.moves button) {
    min-height: 2.15rem; padding: 0.25rem 0.45rem; font-size: 0.825rem; border-radius: 0; gap: 0.3rem;
    outline-offset: -3px;
  }
  .record :global(.moves .no) { font-size: 0.775rem; }
  .record :global(.moves .grade) { margin-left: auto; padding: 0; font-size: 0; }
  .record :global(.moves .grade span) { min-width: 1.35rem; text-align: center; font-size: 0.75rem; line-height: 1.7; }
  .record :global(.moves .current button) { background: var(--soft); border-color: var(--accent); }
  .record :global(.graph) { flex: none; margin: 0; padding: 0.55rem; border-block: var(--hair) solid var(--line); }
  .record :global(.readout) { font-size: 0.775rem; line-height: 1.4; }
  @media (pointer: coarse) { .record :global(.moves button) { min-height: var(--tap); } }
</style>
