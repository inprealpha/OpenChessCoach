<script lang="ts">
  // The suggested Lesson is one click away, and every activity stays open.
  import { MediaQuery } from 'svelte/reactivity';
  import { suggestNext } from '@chess-coach/shared/content/course';
  import NextActivity from '../components/NextActivity.svelte';
  import ActivityLink from '../components/ActivityLink.svelte';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { clueDue } from '../lib/clue-practice.ts';

  const wide = new MediaQuery('(min-width: 58em)');
  const entries = [
    { href: '#/lessons', title: 'Lessons', icon: 'book', text: 'Explore all four tracks with the Coach.' },
    { href: '#/puzzles', title: 'Puzzles', icon: 'puzzle', text: 'Find the best move in a real game.' },
    {
      href: '#/same-move',
      title: 'Would you still play it?',
      icon: 'decision',
      text: 'Choose twice, then play the defence.',
    },
    {
      href: '#/change-one-clue',
      title: 'Change one clue',
      icon: 'compare',
      text: clueDue() ? 'Time to try a new pair.' : 'When does the same move work?',
    },
    { href: '#/plan', title: 'Test a plan', icon: 'plan', text: 'Play both sides and test the reply.' },
    {
      href: '#/move-order',
      title: 'Move order',
      icon: 'order',
      text: 'Which move can you interrupt?',
    },
  ] as const;

  const progress = lessonProgress();
  const suggestion = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
</script>

<section class="screen learn">
  <h1>Learn</h1>
  <div class="layout" class:has-lesson={suggestion}>
    <NextActivity {suggestion} learn preview={wide.current} />
    <nav aria-label="Learn">
      <ul>
        {#each entries as entry (entry.href)}
          <li><ActivityLink {...entry} /></li>
        {/each}
      </ul>
    </nav>
  </div>
</section>

<style>
  .screen.learn { --page: 70rem; padding-block: 0 calc(0.5rem + var(--inset-b)); }
  h1 {
    font-size: 1.625rem; letter-spacing: -0.04em; min-height: 3.125rem; display: flex; align-items: center;
    border-bottom: 1px solid var(--text); margin: 0;
  }
  ul { margin: 0; list-style: none; padding: 0; border-bottom: 1px solid var(--text); --entry-height: 3.875rem; }
  li:first-child { border-top: 1px solid var(--text); }
  li + li { border-top: var(--hair) solid var(--line); }
  @media (min-width: 58em) {
    h1 { min-height: 4.75rem; font-size: 2rem; margin-bottom: 1.25rem; }
    .layout.has-lesson {
      display: grid; align-items: start; grid-template-columns: minmax(0, 0.61fr) minmax(0, 1fr);
      gap: clamp(2rem, 6vw, 4.8rem);
    }
    ul { --entry-height: clamp(4.875rem, 11.85vh, 6rem); margin-top: 0.5rem; }
  }
</style>
