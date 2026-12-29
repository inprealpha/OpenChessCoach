<script lang="ts">
  // Under the board on a desktop, on every board screen as in the Review: the board's tools, the step
  // buttons in the middle, and the arrows' colours on the right (Board.svelte lays those there). It
  // keeps its height with nothing to step through, so the board has one size on every screen. It comes
  // before the board on the page: from the board, Tab leads straight to the panel. On a
  // phone the tools are in the menu and the steps in the bar at the foot.
  import { narrow } from '../lib/narrow.svelte.ts';
  import type { ThreatView } from '../lib/threat.svelte.ts';
  import type { Step } from '../lib/variation.svelte.ts';
  import FlipButton from './FlipButton.svelte';
  import StepButtons from './StepButtons.svelte';
  import ThreatButton from './ThreatButton.svelte';

  interface Props {
    onflip: () => void;
    /** Steps through the line, where there is one to step through now. */
    onstep?: ((to: Step) => void) | undefined;
    threats?: ThreatView;
  }
  let { onflip, onstep, threats }: Props = $props();
</script>

{#if !narrow.on}
  <div class="board-bar">
    <div class="tools">
      <FlipButton {onflip} />
      {#if threats}<ThreatButton view={threats} />{/if}
    </div>
    {#if onstep}
      <div class="steps"><StepButtons onfirst={() => onstep('first')} onprevious={() => onstep('previous')} onnext={() => onstep('next')} onlast={() => onstep('last')} /></div>
    {/if}
  </div>
{/if}

<style>
  .board-bar {
    display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
    height: var(--board-bar); width: 100%; max-width: var(--board-max); margin-inline: auto;
  }
  .tools, .steps { display: flex; align-items: center; }
  .board-bar :global(button:not([aria-pressed='true'])) { border-color: transparent; }
  .board-bar :global(button) { display: inline-flex; align-items: center; justify-content: center; min-width: var(--tap); min-height: var(--tap); padding: 0 0.4rem; }
  .board-bar :global(.threat-button .words) { display: none; }
  .board-bar :global(.threat-button .t-icon) { display: block; }
  .board-bar :global(button[aria-pressed='true']) { padding-inline: 0.6rem; }
  @media (hover: hover) { .board-bar :global(button:not([aria-pressed='true']):hover) { background: var(--inset); } }
  /* A small board: the colours need what is right of the steps. */
  @media (max-width: 1000px) { .board-bar { grid-template-columns: auto auto 1fr; } }
</style>
