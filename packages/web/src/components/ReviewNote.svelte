<script lang="ts">
  // Keep the toggle in the same place in the focus order. The board remains playable,
  // and long text scrolls between this button and the two actions below it.
  import type { Snippet } from 'svelte';
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import StudyIcon from './StudyIcon.svelte';

  let { caption, title, grade, open, ontoggle, children, comparison }: {
    caption: string;
    title: string;
    grade?: MoveGrade;
    open: boolean;
    ontoggle: () => void;
    children: Snippet;
    comparison?: Snippet;
  } = $props();
</script>

<div class="tap-area">
  {@render comparison?.()}
  <button type="button" class="caption" class:open class:belowComparison={comparison !== undefined} aria-expanded={open} onclick={ontoggle}>
    {#if open}
      <strong>{title}</strong>
      {#if grade}<span class="grade" class:best={grade === 'Best'}>{grade}</span>{/if}
      <span class="less">Less</span>
    {:else}
      <span class="short">{caption}</span>
    {/if}
    <span class="arrow"><StudyIcon name="right" size={17} /></span>
  </button>
</div>
{#if open}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need to scroll long explanations) -->
  <div class="explanation" role="region" aria-label={'Explanation for ' + title} tabindex="0" data-scroll-keys>
    {@render children()}
  </div>
{/if}

<style>
  .tap-area { position: relative; flex: none; }
  button {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex: none; width: 100%;
    padding: 0; min-height: var(--tap); background: none; text-align: left; border: 0; color: var(--text);
    outline-offset: -3px; font-size: 1rem; font-weight: 500; line-height: 1.3; letter-spacing: -0.025em;
  }
  /* The comparison and summary form one touch target. Let the button's top padding
     cover the gap between the short caption and the minimum target height. */
  .belowComparison:not(.open) {
    margin-top: calc(1.75rem - var(--tap)); padding: calc(var(--tap) - 1.75rem) 0.2rem 0;
  }
  .belowComparison:not(.open)::before { content: ''; position: absolute; inset: 0; }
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
  .grade.best { color: var(--accent); }
  .explanation {
    flex: 1 1 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; outline-offset: -3px;
    font-size: 1rem; line-height: 1.4; padding-bottom: 0.7rem; margin-bottom: 0.35rem;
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
    strong { font-size: 1rem; }
    button { gap: 0.2rem; }
  }
</style>
