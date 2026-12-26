<script lang="ts">
  import Icon from '../score/Icon.svelte';
  // A single-letter shortcut belongs to the board. Leave F for typing,
  // browser navigation and speech commands everywhere else.
  let { onflip, keysOnly = false }: { onflip: () => void; keysOnly?: boolean } = $props();

  function onkeydown(e: KeyboardEvent): void {
    if ((e.key !== 'f' && e.key !== 'F') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (!target?.closest('.board, .flip') || target.isContentEditable || target.closest('input, textarea, select')) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open], [role="menu"]')) return;
    e.preventDefault();
    onflip();
  }
</script>

<svelte:window {onkeydown} />

<!-- On a phone the arrows alone, so the header line keeps to one row; the name stays "Flip board". -->
{#if !keysOnly}
<button type="button" class="secondary flip" onclick={onflip} aria-label="Flip board" aria-keyshortcuts="F" title="Flip board (F)"
  ><Icon name="flip" size={16} /><span aria-hidden="true" class="words">Flip board</span></button
>
{/if}

<style>
  .flip { display: inline-flex; align-items: center; justify-content: center; }
  .words { margin-left: 0.3rem; }
  @media (max-width: 820px) {
    .words { display: none; }
  }
</style>
