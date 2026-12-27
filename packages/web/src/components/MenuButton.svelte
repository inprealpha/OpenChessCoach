<script lang="ts">
  // A small menu for actions that end or clear something (Offer a draw, Resign, New game), kept
  // away from the board tools the Player uses on every move. Escape or a click elsewhere closes it.
  import type { Snippet } from 'svelte';
  import Icon from '../score/Icon.svelte';

  interface Props {
    /** A word beside the three dots, such as "Game". */
    text?: string | undefined;
    /** Its accessible name, such as "Game options". */
    label: string;
    /** The menu's items: buttons with role="menuitem". A click on any of them closes the menu. */
    children: Snippet;
  }
  let { text, label, children }: Props = $props();

  let open = $state(false);
  let root = $state<HTMLElement>();
  let toggle = $state<HTMLButtonElement>();

  function onwindowclick(e: MouseEvent): void {
    if (open && root && !root.contains(e.target as Node)) open = false;
  }

  function onkeydown(e: KeyboardEvent): void {
    if (open && e.key === 'Escape') {
      e.preventDefault();
      open = false;
      toggle?.focus();
    }
  }

  /** The menu's keys: ↑ ↓ Home End move between its items; Tab leaves it closed. */
  function onmenukeydown(e: KeyboardEvent): void {
    const items = [...(root?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to =
      e.key === 'ArrowDown' ? (at + 1) % items.length
      : e.key === 'ArrowUp' ? (at - 1 + items.length) % items.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? items.length - 1
      : -1;
    if (e.key === 'Tab') open = false;
    if (to < 0 || !items.length) return;
    e.preventDefault();
    items[to]?.focus();
  }

  function onmenuclick(e: MouseEvent): void {
    const item = (e.target as HTMLElement).closest('[role="menuitem"]');
    if (!item) return;
    // The item goes with the menu. Unless it led somewhere, the keyboard goes back to the menu's button.
    if (item instanceof HTMLButtonElement && root?.contains(document.activeElement)) toggle?.focus();
    open = false;
  }

  /** Puts focus back on the menu's button, as after a question its item asked is answered. */
  export function focus(): void {
    toggle?.focus();
  }

  $effect(() => {
    if (open) root?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  });
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<div class="menu-button" bind:this={root}>
  <button type="button" class="secondary" aria-haspopup="menu" aria-expanded={open} aria-label={label} bind:this={toggle} onclick={() => (open = !open)}
    ><Icon name="more" size={text ? 16 : 24} />{#if text}<span class="words">{text}</span>{/if}</button
  >
  {#if open}
    <div class="menu" role="menu" aria-label={label} tabindex="-1" onclick={onmenuclick} onkeydown={onmenukeydown}>
      {@render children()}
    </div>
  {/if}
</div>

<style>
  .menu-button { position: relative; display: inline-block; }
  .menu-button > button { display: inline-flex; align-items: center; justify-content: center; gap: 0.3rem; }
  .menu {
    position: absolute;
    bottom: calc(100% + 0.3rem);
    right: 0;
    z-index: 20;
    min-width: 11rem;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.3rem;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--round);
    box-shadow: 0 1px 2px rgb(0 0 0 / 8%), 0 12px 32px rgb(0 0 0 / 20%);
  }
  .menu :global([role='menuitem']) {
    display: flex; align-items: center;
    padding: 0 0.8rem;
    background: none;
    color: var(--text);
    font-size: var(--type-15);
    font-weight: var(--weight-medium);
    letter-spacing: var(--space-tight);
    text-align: left;
    text-decoration: none;
    border-radius: var(--round-field);
    min-height: var(--tap);
  }
  .menu :global([role='menuitem']:hover:not(:disabled)) { background: var(--bg); }
  .menu :global([role='menuitem'].danger) { color: var(--danger); }
</style>
