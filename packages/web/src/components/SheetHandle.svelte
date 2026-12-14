<script lang="ts">
  // The grab handle at the top of a phone's panel sheet (lib/sheet.svelte.ts): a tap or a swipe on
  // it pulls the sheet up or lets it down; a swipe in the panel does too. A screen opens with it
  // down. Not shown where the frame has no sheet.
  import { untrack } from 'svelte';
  import { sheet } from '../lib/sheet.svelte.ts';
  import { afterSwipe, SWIPE } from '../lib/swipe.ts';

  let startY: number | null = null;
  /** The pointer moved far enough to be a swipe: the click that ends it is not a tap. */
  let swiped = false;

  $effect(() => {
    untrack(() => (sheet.full = false));
  });

  function down(e: PointerEvent): void {
    startY = e.clientY;
    swiped = false;
  }
  function move(e: PointerEvent): void {
    if (startY === null) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) < SWIPE) return;
    // A swipe, whether or not it moves the sheet (up when it is already up): never a tap as well.
    swiped = true;
    sheet.full = afterSwipe(sheet.full, dy, 0);
    startY = null;
  }
  function click(e: MouseEvent): void {
    // A keyboard's Enter or Space (no pointer, detail 0) always toggles, whatever a swipe left behind.
    if (e.detail === 0 || !swiped) sheet.toggle();
    swiped = false;
  }
</script>

{#if sheet.on}
  <button
    type="button"
    class="sheet-handle"
    aria-expanded={sheet.full}
    aria-label={sheet.full ? 'Let the panel down' : 'Pull the panel up'}
    title={sheet.full ? 'Let the panel down: the board full size' : 'Pull the panel up: more room to read'}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={() => (startY = null)}
    onpointercancel={() => (startY = null)}
    onclick={click}
  >
    <span aria-hidden="true"></span>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 15l7-7 7 7" /></svg>
  </button>
{/if}

<style>
  /* The sheet's whole top edge, so the thumb finds it, drawn as the usual short grabber bar. */
  .sheet-handle {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    /* The hit area reaches into the gaps on either side of the handle. */
    position: relative;
    height: var(--tap);
    padding: 0;
    margin: calc((0.9rem - var(--tap)) / 2) 0;
    outline-offset: -4px;
    z-index: 1;
    background: none;
    border: 0;
    border-radius: 14px 14px 0 0;
    touch-action: none;
    cursor: grab;
  }
  .sheet-handle span { display: block; width: 2.75rem; height: 0.3rem; border-radius: 99px; background: var(--field-line); }
  .sheet-handle:hover span, .sheet-handle:focus-visible span { background: var(--muted); }
  svg { display: none; stroke: currentColor; stroke-width: 2; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  /* Where there is a tab row, give the handle a full-height target alongside it. */
  :global(.panel:has(.tabs)) .sheet-handle {
    position: absolute;
    top: 0;
    right: 0;
    width: var(--tap);
    margin: 0;
    background: var(--bg);
    border-bottom: 1px solid var(--text);
    border-radius: 0;
    outline-offset: -3px;
    color: var(--text);
    z-index: 2;
  }
  :global(.panel:has(.tabs)) .sheet-handle span { display: none; }
  :global(.panel:has(.tabs)) svg { display: block; }
  .sheet-handle[aria-expanded="true"] svg { transform: rotate(180deg); }
</style>
