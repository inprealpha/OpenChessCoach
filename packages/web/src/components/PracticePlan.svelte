<script lang="ts">
  import { CLEAN_GAMES, PRACTICE_TOPICS, type PracticePlan } from '@chess-coach/shared/practice';
  import type { LessonProgress } from '@chess-coach/shared/protocol';
  import { api } from '../lib/api.svelte.ts';
  import { lessonCatalogue } from '../lib/content.ts';

  let { progress, learn = false }: { progress: LessonProgress[]; learn?: boolean } = $props();
  let plan = $state<PracticePlan | null>(null);
  // Optional, read-only and independent of the profile form. Discard late replies on reconnect.
  $effect(() => {
    void api.reconnects;
    let current = true;
    plan = null;
    if (api.state === 'online') {
      void api.request('profile.practice', {}).then((p) => { if (current) plan = p; }).catch(() => {});
    }
    return () => { current = false; };
  });
</script>

{#if plan}
  {@const topic = PRACTICE_TOPICS[plan.topic]}
  {@const lesson = lessonCatalogue.find((l) => l.id === topic.lesson)}
  {@const previous = progress.find((l) => l.lessonId === topic.lesson)}
  {@const done = plan.cleanSince >= CLEAN_GAMES}
  {@const example = plan.example}
  <section class="card practice" class:learn aria-label="Your practice plan">
    <div class="label">{done ? 'Progress' : plan.gamesWithMisses > 1 ? 'Practice focus' : 'Try this next'}</div>
    <h2>{topic.title}</h2>
    {#if done}
      <p>You’ve handled this situation without a Mistake or Blunder in the last {plan.cleanSince} Reviews where it came up.</p>
    {:else}
      <p>{topic.cue}</p>
      <p class="muted evidence">
        {#if plan.decisions === 1}
          One move was graded {example.grade}
        {:else}
          {plan.misses} of {plan.decisions} moves {plan.misses === 1 ? 'was' : 'were'} graded Mistake or Blunder
        {/if}
        {#if plan.games === 1}in one Review.{:else}across {plan.games} Reviews.{/if}
        {#if plan.cleanSince === 1}None in the most recent one.{/if}
      </p>
    {/if}
    <div class="actions">
      {#if learn && !done}
        <a class="button start" href={`#/review/${example.gameId}?try=${example.ply}`}>Try this position</a>
      {:else if lesson && !done}
        <a class="button start" href={`#/lesson/${lesson.id}`}>{previous?.completed ? 'Revisit' : previous ? 'Resume' : 'Start'} {lesson.name}</a>
      {/if}
      {#if learn && !done && lesson}
        <a href={`#/lesson/${lesson.id}`}>{previous?.completed ? 'Revisit' : previous ? 'Resume' : 'Start'} {lesson.name}</a>
      {:else}
        <a href={`#/review/${example.gameId}?ply=${example.ply}`}>Review {example.san}</a>
      {/if}
    </div>
  </section>
{/if}

<style>
  .practice { border-inline-start: 4px solid var(--accent); padding-block: 1rem; }
  .learn { margin-bottom: 1rem; }
  .label { color: var(--accent); font-size: .85rem; font-weight: 650; }
  h2 { font-size: 1.2rem; margin: .2rem 0 .45rem; }
  p { margin: .45rem 0; max-width: 62ch; }
  .evidence { font-size: .9rem; }
  .actions { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem 1rem; margin-top: .85rem; }
  a { display: inline-flex; align-items: center; min-height: var(--tap); }
  .start { padding: .5rem .9rem; background: var(--accent); color: var(--accent-text); border-radius: 8px; text-decoration: none; }
  .start:hover { text-decoration: underline; }
</style>
