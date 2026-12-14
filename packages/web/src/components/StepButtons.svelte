<script lang="ts">
  // The step buttons, in the thumb bar at the panel's foot, and Lichess's keys for them anywhere on
  // the page: ← and → step one move, Home or ↑ jump to the start, End or ↓ to the end. A key does just what its button
  // does, so each screen decides what a step means. A key is left alone while the Player types,
  // while a dialog or a menu is open (the board behind it stays put), with a modifier held (Alt+← is the browser's Back), or when a control
  // has used it already (the Winning Chances graph has arrow keys of its own).
  interface Props {
    onfirst: () => void;
    onprevious: () => void;
    onnext: () => void;
    onlast: () => void;
    /** One half, either side of the Ask box: back (⏮ ◀, which also keeps the keys) or on (▶ ⏭). */
    only?: 'back' | 'on';
  }
  let { onfirst, onprevious, onnext, onlast, only }: Props = $props();

  const KEYS: Partial<Record<string, () => void>> = {
    ArrowLeft: () => onprevious(),
    ArrowRight: () => onnext(),
    Home: () => onfirst(),
    ArrowUp: () => onfirst(),
    End: () => onlast(),
    ArrowDown: () => onlast(),
  };

  function onkeydown(e: KeyboardEvent): void {
    const step = KEYS[e.key];
    if (!step || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target && (target.isContentEditable || target.closest('input, textarea, select, [popover]'))) return;
    // Allow native scrolling within a focused explanation.
    if (target?.closest('[data-scroll-keys]') && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open], [role="menu"]')) return;
    e.preventDefault();
    step();
  }
</script>

<svelte:window onkeydown={only === 'on' ? undefined : onkeydown} />

<!-- Drawn, not typed: ⏮ and ⏭ are emoji on iOS and some Android phones, coloured and out of step with the rest. -->
{#snippet icon(d: string)}<svg class="step-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path {d} /></svg>{/snippet}
{#if only !== 'on'}
  <button type="button" class="secondary step edge first" onclick={onfirst} aria-label="First position" aria-keyshortcuts="Home ArrowUp" title="First position (Home or ↑)">{@render icon('M5 5v14M17 5l-7 7 7 7')}</button>
  <button type="button" class="secondary step previous" onclick={onprevious} aria-label="Previous move" aria-keyshortcuts="ArrowLeft" title="Previous move (←)">{@render icon('M15.5 5l-7 7 7 7')}</button>
{/if}
{#if only !== 'back'}
  <button type="button" class="secondary step next" onclick={onnext} aria-label="Next move" aria-keyshortcuts="ArrowRight" title="Next move (→)">{@render icon('M8.5 5l7 7-7 7')}</button>
  <button type="button" class="secondary step edge last" onclick={onlast} aria-label="Last position" aria-keyshortcuts="End ArrowDown" title="Last position (End or ↓)">{@render icon('M19 5v14M7 5l7 7-7 7')}</button>
{/if}

<style>
  .step { display: inline-flex; align-items: center; justify-content: center; }
  .step-icon { display: block; }
</style>
