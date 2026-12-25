<script lang="ts">
  // The foot of a board screen once its position is answered: ask why, step through the line, go on.
  // On a phone the three share one bar, and Ask why opens the Coach over the words while the board
  // stays; with the Coach off there is nobody to ask, so it isn't there. On a desktop the Coach is
  // docked under the button that goes on.
  import { tick } from 'svelte';
  import type { CoachThread, WhyAsk } from '../lib/coach.svelte.ts';
  import { api } from '../lib/api.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import type { Step } from '../lib/variation.svelte.ts';
  import Icon from '../score/Icon.svelte';
  import CoachPanel from './CoachPanel.svelte';
  import StepButtons from './StepButtons.svelte';

  interface Props {
    thread: CoachThread;
    onwhy: (question: string) => void | Promise<void>;
    /** What a question asked now is about. */
    whyAbout: () => WhyAsk | undefined;
    /** The move a question is about, or "this position". */
    about: string;
    placeholder: string;
    /** Steps through the line, where there is one. */
    onstep?: (to: Step) => void;
    /** What the screen asks the Player, who answers in the Ask box: on a phone its button is Say why. */
    invite?: string;
    /** A question the screen asks for the Player, in place of Ask why on a phone. */
    ask?: { text: string; go: () => void; disabled?: boolean };
    /** The way on, a link where it leaves the screen; `short` is what the bar shows of a long name. */
    next: { text: string; short?: string; disabled?: boolean } & ({ go: () => void } | { href: string });
    /** The Coach has the panel: the screen hides its words. */
    asking?: boolean;
    /** On a desktop the screen shows the conversation itself, under what the Player played. */
    boxOnly?: boolean;
  }
  let { thread, onwhy, whyAbout, about, placeholder, onstep, invite, ask, next, asking = $bindable(false), boxOnly = false }: Props = $props();

  let root = $state<HTMLElement>();
  let askButton = $state<HTMLButtonElement>();
  let nextButton = $state<HTMLButtonElement>();

  /** Puts the keyboard on the way on. */
  export function focusNext(): void {
    nextButton?.focus();
  }

  async function open(): Promise<void> {
    asking = true;
    await tick();
    root?.querySelector('input')?.focus({ preventScroll: true });
  }

  async function close(): Promise<void> {
    asking = false;
    await tick();
    askButton?.focus({ preventScroll: true });
  }

  function escape(e: KeyboardEvent): void {
    if (e.key === 'Escape' && narrow.on && asking && !e.defaultPrevented && !thread.busy && !document.querySelector('[role="menu"], dialog[open]')) void close();
  }
</script>

<svelte:window onkeydown={escape} />

{#snippet steps(part: 'back' | 'on')}
  <StepButtons only={part} onfirst={() => onstep?.('first')} onprevious={() => onstep?.('previous')} onnext={() => onstep?.('next')} onlast={() => onstep?.('last')} />
{/snippet}

{#snippet wayOn(words: string)}
  {#if 'href' in next}
    <a class="button primary" href={next.href} aria-label={words === next.text ? undefined : next.text}>{words} <Icon name="arrow" /></a>
  {:else}
    <button type="button" class="primary" aria-label={words === next.text ? undefined : next.text} bind:this={nextButton} disabled={next.disabled} onclick={next.go}>{words} <Icon name="arrow" /></button>
  {/if}
{/snippet}

<div class="dock" class:open={narrow.on && asking} bind:this={root}>
  {#if !narrow.on}
    <div class="action-bar">{@render wayOn('href' in next ? next.short ?? next.text : next.text)}</div>
    <CoachPanel {thread} {onwhy} {whyAbout} {placeholder} {boxOnly} steps={onstep ? steps : undefined} />
  {:else if asking}
    <header>
      <h2>{invite ?? `Ask about ${about}`}</h2>
      <button type="button" aria-label="Close question" onclick={close}><Icon name="close" /></button>
    </header>
    <CoachPanel {thread} {onwhy} {whyAbout} {placeholder} fill />
  {:else}
    <div class="action-bar">
      {#if ask}
        <button type="button" class="ask" disabled={ask.disabled} onclick={ask.go}>{ask.text}</button>
      {:else if api.coach.provider !== 'off'}
        <button type="button" class="ask" bind:this={askButton} onclick={open}>{invite ? 'Say why' : 'Ask why'}</button>
      {/if}
      {#if onstep}{@render steps('back')}{@render steps('on')}{/if}
      {@render wayOn(next.short ?? next.text)}
    </div>
  {/if}
</div>

<style>
  .dock { flex: none; display: flex; flex-direction: column; min-height: 0; border-top: 1px solid var(--line); }
  .dock.open { flex: 1 1 auto; border-top-color: var(--text); }
  .dock > :global(.coach) { border: 0; border-radius: 0; background: var(--bg); padding: 0.25rem var(--panel-pad, 0.75rem) 0.6rem; }
  .dock > :global(.coach > header.idle) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  /* The way on above it is the one main button. */
  .action-bar + :global(.coach button[type=submit]) { background: var(--inset); color: var(--text); }
  .open > :global(.coach) { flex: 1 1 auto; min-height: 0; }
  header { flex: none; display: flex; align-items: center; justify-content: space-between; padding-left: 0.75rem; }
  h2 { margin: 0; font-size: 1.05rem; font-weight: 720; }
  header button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; background: none; color: var(--text); }
</style>
