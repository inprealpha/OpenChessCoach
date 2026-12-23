<script lang="ts">
  // The top line of every screen with a board, as the Review has it: the way back, what this is, and
  // one menu. On a phone the menu holds the board's other tools and the app's screens, so the line
  // has room for its name. On a desktop the app's own header is above it, and the tools stand here.
  import type { Snippet } from 'svelte';
  import Icon from '../score/Icon.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { away } from '../lib/away.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import FlipButton from './FlipButton.svelte';
  import MenuButton from './MenuButton.svelte';
  import ReviewReturn from './ReviewReturn.svelte';

  interface Props {
    title: string;
    /** The heading's accessible name, where the words are cut short on a phone. */
    name?: string;
    /** Where the board was reached from. */
    back: { href: string; text: string; label?: string };
    /** Under the title on a phone, beside it on a desktop. */
    line?: Snippet;
    /** The board's tools: on a phone only the one or two that must be in sight. */
    tools?: Snippet;
    /** What the menu offers besides the app's screens: buttons with role="menuitem". */
    items?: Snippet;
    /** The menu's name, and its words on a desktop, where it shows only when there are items. */
    menu?: { label: string; text: string };
    onflip?: () => void;
    /** There is no app around this board: no menu, so the board's own tool stands on the line. */
    alone?: boolean;
  }
  let { title, name, back, line, tools, items, menu, onflip, alone = false }: Props = $props();

  /** A long name, such as a Lesson's, takes the room of the way back's word on a phone. */
  const long = $derived(narrow.on && title.length > 22);

  let button = $state<ReturnType<typeof MenuButton>>();
  /** Puts the focus back on the menu, as after a question one of its items asked. */
  export function focus(): void {
    button?.focus();
  }
</script>

<header class="frame-head mast" class:long>
  {#if narrow.on && away.back}
    <ReviewReturn onback={away.back} />
  {:else}
    <a class="back" href={back.href} aria-label={back.label ?? (long ? back.text : undefined)}><Icon name="left" size={19} />{#if !long}{back.text}{/if}</a>
  {/if}
  <div class="title">
    <h1 aria-label={name}>{title}</h1>
    {@render line?.()}
  </div>
  <div class="frame-tools">
    {@render tools?.()}
    {#if onflip}<FlipButton {onflip} keysOnly={narrow.on && !alone} />{/if}
    {#if alone}
      <!-- Nothing to choose from. -->
    {:else if narrow.on}
      <MenuButton bind:this={button} text="⋯" label={menu?.label ?? 'More'}>
        {@render items?.()}
        {#if onflip}<button type="button" role="menuitem" onclick={onflip}>Flip board</button>{/if}
        <hr />
        <a role="menuitem" href="#/">Main menu</a>
        <a role="menuitem" href="#/board">Board</a>
        <a role="menuitem" href="#/profile">Player Profile</a>
        <a role="menuitem" href="#/settings">Settings</a>
        <span class="state">{api.state === 'online' ? 'Desktop connected' : 'Desktop offline'}</span>
      </MenuButton>
    {:else if items && menu}
      <MenuButton bind:this={button} text={menu.text} label={menu.label}>{@render items()}</MenuButton>
    {/if}
  </div>
</header>

<style>
  .back { display: inline-flex; align-items: center; gap: 3px; min-height: var(--tap); flex: none; color: var(--text); font-size: 15px; font-weight: 560; text-decoration: none; white-space: nowrap; }
  .back:hover { text-decoration: underline; text-underline-offset: 3px; }
  .title { display: flex; align-items: baseline; gap: 0.75rem; min-width: 0; }
  hr { width: 100%; margin: 0.2rem 0; border: 0; border-top: 1px solid var(--line); }
  hr:first-child { display: none; }
  .state { padding: 0.5rem 0.9rem; border-top: 1px solid var(--line); color: var(--muted); font-size: 0.8rem; }
  @media (min-width: 821px) {
    .back { padding-right: 0.9rem; border-right: 1px solid var(--line); }
    .mast { gap: 0.9rem; }
  }
  @media (max-width: 820px) {
    .mast > :global(:first-child) { justify-self: start; }
    .title { flex-direction: column; align-items: center; gap: 1px; text-align: center; }
    .long .back { min-width: var(--tap); }
    .long h1 { font-size: clamp(12px, 3.8vw, 16px); line-height: 1.05; letter-spacing: -.045em; white-space: normal; text-wrap: balance; }
    .frame-tools { justify-self: end; margin: 0; gap: 0; }
    /* Three dots drawn to match the Review's, whose size doesn't depend on the font. */
    .frame-tools > :global(.menu-button > button) { display: flex; align-items: center; justify-content: center; width: var(--tap); height: var(--tap); padding: 0; border: 0; font-size: 0; }
    .frame-tools > :global(.menu-button > button::before) { content: ''; width: 3.5px; height: 3.5px; border-radius: 50%; background: currentColor; box-shadow: -7px 0, 7px 0; }
    .frame-tools > :global(.menu-button .menu) { min-width: 13rem; max-height: calc(var(--usable-height) - 4rem); overflow-y: auto; }
  }
  /* A phone on its side has room beside the items, not under them. */
  @media (max-width: 950px) and (max-height: 480px) {
    .frame-tools > :global(.menu-button .menu) { display: grid; grid-template-columns: repeat(2, minmax(10rem, 1fr)); }
    hr, .state { grid-column: 1 / -1; }
  }
</style>
