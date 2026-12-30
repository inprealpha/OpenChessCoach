<script lang="ts">
  // The top line of every screen with a board, as the Review has it: the way back, what this is, and
  // one menu. On a phone the menu holds the board's other tools and the app's screens, so the line
  // has room for its name. On a desktop the app's own header is above it, and the board's tools are under the board (BoardBar.svelte).
  import type { Snippet } from 'svelte';
  import Icon from '../score/Icon.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { away } from '../lib/away.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { wayBack, type WayBack } from '../lib/way-back.ts';
  import FlipButton from './FlipButton.svelte';
  import MenuButton from './MenuButton.svelte';
  import ReviewReturn from './ReviewReturn.svelte';

  interface Props {
    title: string;
    /** The heading's accessible name, where the words are cut short on a phone. */
    name?: string;
    /** Where the way back leads when the screen was opened directly. Otherwise it is where the Player came from. */
    back: WayBack;
    /** Under the title on a phone, beside it on a desktop. */
    line?: Snippet;
    /** The board's tools: on a phone only the one or two that must be in sight. */
    tools?: Snippet;
    /** What the menu offers besides the app's screens: buttons with role="menuitem". */
    items?: Snippet;
    /** The menu's name, and its word on a desktop, where it shows only when there are items. */
    menu?: { label: string; text?: string };
    onflip?: () => void;
  }
  let { title, name, back, line, tools, items, menu, onflip }: Props = $props();

  const way = $derived(wayBack(router.route, router.trail, back));
  /** A long name, such as a Lesson's, takes the room of the way back's word on a phone. */
  const long = $derived(narrow.on && title.length > 22);

  let button = $state<ReturnType<typeof MenuButton>>();
  /** Puts the focus back on the menu, as after a question one of its items asked. */
  export function focus(): void {
    button?.focus();
  }
</script>

<header class="frame-head" class:long>
  {#if narrow.on && away.back}
    <ReviewReturn onback={away.back} />
  {:else}
    <a class="back" href={way.href} aria-label={way.label ?? (long ? way.text : undefined)} onclick={(e) => router.goBack(e, way.steps)}><Icon name="left" size={19} />{#if !long}{way.text}{/if}</a>
  {/if}
  <div class="title">
    <h1 aria-label={name}>{title}</h1>
    {@render line?.()}
  </div>
  <div class="frame-tools">
    {@render tools?.()}
    {#if onflip && narrow.on}<FlipButton {onflip} keysOnly />{/if}
    {#if narrow.on}
      <MenuButton bind:this={button} label={menu?.label ?? 'More'}>
        {@render items?.()}
        {#if onflip}<button type="button" role="menuitem" onclick={() => { onflip(); focus(); }}>Flip board</button>{/if}
        <hr />
        <a role="menuitem" href="#/">Main menu</a>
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
  .frame-head { display: flex; align-items: center; gap: 0.9rem; height: 2.5rem; margin: 0 0 0.5rem; }
  h1 { font-size: var(--type-18); }
  .back { display: inline-flex; align-items: center; gap: 3px; min-height: var(--tap); flex: none; color: var(--text); font-size: var(--type-15); font-weight: var(--weight-medium); text-decoration: none; white-space: nowrap; }
  .back:hover { text-decoration: underline; text-underline-offset: 3px; }
  .title { display: flex; align-items: baseline; gap: 0.75rem; min-width: 0; }
  hr { width: 100%; margin: 0.2rem 0; border: 0; border-top: 1px solid var(--line); }
  .state { padding: 0.5rem 0.9rem; border-top: 1px solid var(--line); color: var(--muted); font-size: var(--type-13); }
  @media (min-width: 821px) {
    .back { padding-right: 0.9rem; border-right: 1px solid var(--line); }
  }
  @media (max-width: 820px) {
    /* The way back, the name over its context, the menu. */
    .frame-head {
      display: grid; grid-template-columns: minmax(max-content, 1fr) minmax(0, auto) minmax(max-content, 1fr); gap: 0 8px;
      height: var(--app-head); margin: 0 -0.75rem; padding: 0 0 0 6px; box-shadow: inset 0 calc(-1 * var(--hair)) var(--line);
    }
    /* In large text the clock leaves the name no room beside the way back's word. */
    :global(html.page-scrolls) .frame-head:has(:global(.clock)) .back { min-width: var(--tap); font-size: 0; }
    :global(html.page-scrolls) .frame-head { height: auto; min-height: var(--app-head); }
    .frame-head > :global(:first-child) { justify-self: start; }
    /* The padding keeps the tail of a "g" clear of the clipping; the margin takes its room back. */
    h1 { max-width: 100%; padding-block: 0.15em; margin-block: -0.15em; font-size: var(--type-16); line-height: 1.1; font-weight: var(--weight-heavy); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .title { flex-direction: column; align-items: center; gap: 1px; text-align: center; }
    .long .back { min-width: var(--tap); }
    .long h1 { font-size: clamp(12px, 3.8vw, 16px); line-height: 1.05; white-space: normal; text-wrap: balance; }
    .frame-tools { justify-self: end; margin: 0; gap: 0; }
    .frame-tools > :global(.menu-button > button) { width: var(--tap); height: var(--tap); padding: 0; border: 0; }
    .frame-tools > :global(.menu-button .menu) { min-width: 13rem; max-height: calc(var(--usable-height) - 4rem); overflow-y: auto; }
  }
  /* A phone on its side has room beside the items, not under them. */
  @media (max-width: 950px) and (max-height: 480px) {
    .frame-tools > :global(.menu-button .menu) { display: grid; grid-template-columns: repeat(2, minmax(10rem, 1fr)); }
    hr, .state { grid-column: 1 / -1; }
  }
</style>
