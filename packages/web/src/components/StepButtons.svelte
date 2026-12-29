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
    only?: 'back' | 'on' | 'keys';
    /** The page is longer than the screen: only ← and → step, and the other keys scroll it. */
    scrolls?: boolean;
  }
  let { onfirst, onprevious, onnext, onlast, only, scrolls = false }: Props = $props();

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
    if (!step || (scrolls && !/^Arrow(Left|Right)$/.test(e.key)) || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target && (target.isContentEditable || target.closest('input, textarea, select'))) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open], [role="menu"]')) return;
    e.preventDefault();
    step();
  }
</script>

<svelte:window onkeydown={only === 'on' ? undefined : onkeydown} />

<!-- Drawn, not typed: ⏮ and ⏭ are emoji on iOS and some Android phones, coloured and out of step with the rest. -->
{#snippet icon(d: string)}<svg class="step-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path {d} /></svg>{/snippet}
{#if only !== 'on' && only !== 'keys'}
  <button type="button" class="secondary step edge first" onclick={onfirst} aria-label="First position" aria-keyshortcuts="Home ArrowUp" title="First position (Home or ↑)">{@render icon('M6 5h2.4v14H6zM19 5v14L9.5 12z')}</button>
  <button type="button" class="secondary step previous" onclick={onprevious} aria-label="Previous move" aria-keyshortcuts="ArrowLeft" title="Previous move (←)">{@render icon('M17 5v14L6.5 12z')}</button>
{/if}
{#if only !== 'back' && only !== 'keys'}
  <button type="button" class="secondary step next" onclick={onnext} aria-label="Next move" aria-keyshortcuts="ArrowRight" title="Next move (→)">{@render icon('M7 5v14l10.5-7z')}</button>
  <button type="button" class="secondary step edge last" onclick={onlast} aria-label="Last position" aria-keyshortcuts="End ArrowDown" title="Last position (End or ↓)">{@render icon('M15.6 5H18v14h-2.4zM5 5v14l9.5-7z')}</button>
{/if}

<style>
  .step { display: inline-flex; align-items: center; justify-content: center; }
  .step-icon { display: block; }
</style>
