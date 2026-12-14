<script lang="ts">
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import type { Suggestion } from '@chess-coach/shared/content/course';
  import type { GameInProgress } from '../lib/game-in-progress.ts';
  import LessonDiagram from './LessonDiagram.svelte';
  import StudyIcon from './StudyIcon.svelte';

  let { suggestion, inProgress = null, learn = false, preview = false }: {
    suggestion?: Suggestion | undefined;
    inProgress?: GameInProgress | null;
    learn?: boolean;
    preview?: boolean;
  } = $props();
  const lesson = $derived(suggestion?.lesson);
  const continuing = $derived(inProgress || suggestion?.why === 'unfinished');
</script>

{#if inProgress || lesson}
  <section aria-labelledby="continue-heading" class:learn>
    <header>
      <h2 id="continue-heading">{continuing ? 'Continue' : 'Your next Lesson'}</h2>
      {#if !inProgress && lesson}
        <span>{lesson.decisions} {lesson.decisions === 1 ? 'decision' : 'decisions'}</span>
      {/if}
    </header>
    {#if inProgress}
      <p class="lead">Your Engine Game: move {inProgress.moveNumber}, you play {SIDE_NAMES[inProgress.playerSide]}.</p>
      <a class="button" href="#/engine-game">Continue your game <StudyIcon name="arrow" size={19} /></a>
    {:else if lesson}
      <p class="lead">{lesson.name}</p>
      {#if preview}
        <LessonDiagram {lesson} />
      {:else if !learn}
        <p class="goal">{lesson.goal}</p>
      {/if}
      <a class="button" href={`#/lesson/${lesson.id}`}>
        {continuing ? 'Continue the Lesson' : 'Start the Lesson'}
        <StudyIcon name="arrow" size={19} />
      </a>
    {/if}
  </section>
{/if}

<style>
  section { min-width: 0; padding-bottom: 1.25rem; }
  header {
    display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap;
    gap: 0.35rem; min-height: 1.52rem; color: var(--muted); font-size: 0.875rem;
  }
  h2 { margin: 0; font-size: 1rem; font-weight: 700; color: var(--text); letter-spacing: -0.025em; }
  .lead {
    font-size: clamp(1.55rem, 7.1vw, 1.75rem); font-weight: 740;
    line-height: 1.08; text-wrap: balance; margin: 0.43rem 0 0.875rem; letter-spacing: -0.042em;
  }
  .goal { display: none; }
  .button {
    justify-content: center; width: 100%; gap: 0.5rem; padding: 0.5rem 1rem;
    color: var(--accent-text); background: var(--accent); border-radius: var(--control);
    text-decoration: none; font-weight: 700;
  }
  .button:hover { filter: brightness(1.1); }
  .learn { padding-block: 0.7rem 0.8rem; }
  @media (min-width: 58em) {
    section { padding-bottom: clamp(1.65rem, 4.75vh, 3rem); }
    header { min-height: 2.125rem; border-bottom: 1px solid var(--text); font-size: 0.94rem; }
    h2 { font-size: 1.125rem; }
    .lead { font-size: clamp(2rem, 3.125vw, 2.5rem); margin-block: 0.625rem 1rem; }
    .goal { display: block; color: var(--muted); max-width: 34rem; margin: 0 0 1.125rem; }
    .button { width: fit-content; }
    .learn { padding: 0; }
    .learn header { border: 0; }
    .learn .lead { font-size: 1.875rem; margin-block: 0.5rem 0.75rem; }
    .learn .button { width: 100%; }
  }
</style>
