<script lang="ts">
  // Keep the toggle in the same place in the focus order. The board remains playable,
  // and long text scrolls between this button and the two actions below it.
  import { tick, type Snippet } from 'svelte';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import StudyIcon from './StudyIcon.svelte';

  let { caption, title, grade, open, ontoggle, children, comparison, hasDetail = false, turn }: {
    caption: string;
    title: string;
    grade?: MoveGrade;
    open: boolean;
    ontoggle: () => void;
    children: Snippet;
    comparison?: Snippet<[expanded: boolean]>;
    hasDetail?: boolean;
    turn?: string;
  } = $props();

  const paired = $derived(open && hasDetail);
  const id = $props.id();
  let coach = $state(false);
  let explanation = $state<HTMLDivElement>();
  $effect(() => {
    if (!paired) coach = false;
  });

  async function read(event: MouseEvent, swap = false): Promise<void> {
    if (swap) coach = !coach;
    else ontoggle();
    await tick();
    if (!paired || !explanation) return;
    explanation.scrollTop = 0;
    if (!event.detail) explanation.focus({ preventScroll: true });
  }
</script>

{#snippet heading()}
  <strong>{title}</strong>
  {#if grade}<span class="grade" class:best={grade === 'Best'}>{grade}</span>{/if}
{/snippet}

{#if paired}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (scroll long text without moving the board) -->
  <div {id} class="explanation paired" role="region" aria-label={'Explanation for ' + title}
    bind:this={explanation} tabindex="0" data-scroll-keys>
    {#if turn}
      <div class="position"><span>Before <b>{title}</b></span><span>{turn} to play</span></div>
    {/if}
    {#if coach}
      <div class="saved">
        <h3>Coach’s notes {@render heading()}</h3>
        {@render children()}
      </div>
    {:else}
      {@render comparison?.(true)}
    {/if}
  </div>
{/if}
<div class="tap-area" class:paired>
  {#if paired}
    <button type="button" class="swap" aria-controls={id} aria-expanded={coach} onclick={(event) => read(event, true)}>
      {#if coach}
        <span class="back"><StudyIcon name="arrow" size={17} /></span> Compare moves
      {:else}
        Coach’s notes <span class="arrow"><StudyIcon name="right" size={17} /></span>
      {/if}
    </button>
  {:else}
    {@render comparison?.(false)}
  {/if}
  <button type="button" class="caption" class:open class:belowComparison={comparison !== undefined}
    aria-label={paired ? [title, grade, 'Less'].filter(Boolean).join(' ') : undefined}
    aria-expanded={open} onclick={(event) => read(event)}>
    {#if open}
      {#if !paired}{@render heading()}{/if}
      <span class="less">Less</span>
    {:else}
      <span class="short">{caption}</span>
    {/if}
    <span class="arrow"><StudyIcon name="right" size={17} /></span>
  </button>
</div>
{#if open && !paired}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll long explanations) -->
  <div class="explanation" role="region" aria-label={'Explanation for ' + title} tabindex="0" data-scroll-keys>
    {@render children()}
  </div>
{/if}

<style>
  .tap-area { position: relative; flex: none; }
  .tap-area.paired { display: flex; justify-content: space-between; box-shadow: inset 0 var(--hair) var(--line); }
  .paired button { width: auto; font-size: 0.875rem; font-weight: 650; }
  .paired .swap { justify-content: flex-start; gap: 0.35rem; flex: 1 1 0; }
  .back { transform: rotate(180deg); }
  .explanation.paired { padding: 0; margin: 0; border-top: 1px solid var(--text); }
  .saved { padding: 0 0.375rem 0.375rem; font-size: 1rem; line-height: 1.35; }
  .saved h3 {
    display: flex; flex-wrap: wrap; align-items: center; column-gap: 0.55rem; margin: 0;
    min-height: 2.125rem; font-size: 1.0625rem; letter-spacing: -0.025em;
  }
  .saved strong { font-size: 0.95rem; margin-left: auto; }
  .saved .grade { display: inline; }
  .position { display: none; }
  @container notes (min-height: 22rem) {
    .position {
      display: flex; align-items: center; justify-content: space-between; min-height: 2.5rem;
      padding-inline: 0.375rem; font-size: 0.9rem; font-weight: 520; border-bottom: var(--hair) solid var(--line);
    }
    .saved h3 { min-height: 2.75rem; }
    .saved { font-size: 1.0625rem; line-height: 1.45; }
  }
  @container notes (max-height: 16.5rem) and (min-width: 20rem) {
    .saved { font-size: 0.9rem; line-height: 1.28; }
    .saved h3 { min-height: 1.75rem; font-size: 1rem; }
  }
  button {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex: none; width: 100%;
    padding: 0 0.375rem; min-height: var(--tap); background: none; text-align: left; border: 0; color: var(--text);
    outline-offset: -3px; font-size: 0.9375rem; font-weight: 500; line-height: 1.3; letter-spacing: -0.02em;
  }
  /* The comparison and summary form one touch target. Let the button's top padding
     cover the gap between the short caption and the minimum target height. */
  .belowComparison:not(.open) {
    margin-top: calc(1.875rem - var(--tap)); padding-top: max(0px, var(--tap) - 1.875rem);
  }
  .belowComparison:not(.open)::before { content: ''; position: absolute; inset: 0; }
  @container score-sheet (min-height: 20rem) {
    .belowComparison:not(.open) { margin-top: 0; padding-top: 0; }
  }
  @container notes (min-height: 15.5rem) {
    .belowComparison:not(.open) { margin-top: -0.2rem; padding-top: 0.2rem; }
  }
  .short { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .arrow { transform: rotate(90deg); }
  .open .arrow { transform: rotate(-90deg); color: var(--muted); }
  strong { font-size: 1.15rem; font-weight: 750; }
  .less, .grade { font-size: 0.875rem; font-weight: 650; letter-spacing: -0.01em; }
  .less { margin-left: auto; color: var(--muted); }
  .grade { color: var(--branch); }
  .grade.best { color: var(--review-best); }
  .explanation {
    flex: 1 1 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; outline-offset: -3px;
    font-size: 1rem; line-height: 1.4; padding: 0 0.375rem 0.7rem; margin-bottom: 0.35rem;
  }
  @container notes (max-height: 19rem) {
    .explanation { font-size: 0.9375rem; line-height: 1.4; }
  }
  @container (max-width: 22rem) {
    button { font-size: 0.925rem; }
    strong { font-size: 1.05rem; }
  }
  @container (max-width: 16rem) {
    .belowComparison .short { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; white-space: normal; }
  }
  @container (max-width: 13rem) {
    .grade { display: none; }
    .paired button, .paired .less { font-size: 0.625rem; }
    .saved { font-size: 0.8125rem; }
    .saved h3, .saved strong { font-size: 0.75rem; }
    strong { font-size: 1rem; }
    button { gap: 0.2rem; padding-inline: 0; }
    button:not(.open) { font-size: 0.7rem; line-height: 1.1; }
    .short { white-space: normal; }
  }
  @container notes (max-height: 9rem) {
    .belowComparison:not(.open) { margin-top: 0; padding-top: 0; }
    .belowComparison .short { display: block; white-space: nowrap; }
    button { font-size: 0.75rem; line-height: 1.15; }
    strong { font-size: 0.85rem; }
    .less { font-size: 0.7rem; }
    .explanation { padding-inline: 0; margin-bottom: 4px; font-size: 0.8rem; line-height: 1.3; }
  }
</style>
