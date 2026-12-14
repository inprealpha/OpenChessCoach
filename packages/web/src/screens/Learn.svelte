<script lang="ts">
  // Learn: the Lessons and the Puzzles that practise them, one choice on the main menu, with the
  // Player's next Lesson a click away.
  import { suggestNext, TRACK_NAMES } from '@chess-coach/shared/content/course';
  import { TRACKS } from '@chess-coach/shared/content/lessons';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { clueDue } from '../lib/clue-practice.ts';

  /** The tracks as the Lessons screen names them: "Themes, Endgames, Openings and How to think during a game". */
  const trackNames = TRACKS.map((t) => TRACK_NAMES[t].name);
  const tracks = `${trackNames.slice(0, -1).join(', ')} and ${trackNames.at(-1)}`;
  const entries = [
    {
      href: '#/lessons',
      title: 'Lessons',
      text: `From your first moves to the end of intermediate level, in four tracks: ${tracks}. Choose moves and the Coach explains each choice.`,
    },
    { href: '#/puzzles', title: 'Puzzles', text: 'Find the strongest move in positions from real games, picked near your level.' },
    {
      href: '#/same-move',
      title: 'Would you still play it?',
      text: 'Would you give up a bishop for a check? Choose on two boards, then turn the board and play the defence.',
    },
    {
      href: '#/change-one-clue',
      title: 'Change one clue',
      text: clueDue() ? 'Time to try a new pair. Can you spot when the same move works?' : 'Two boards, one move. Decide when it works, then replay the difference.',
    },
    { href: '#/plan', title: 'Test a plan', text: 'Play both sides of an idea. Can you find the reply that changes it?' },
    {
      href: '#/move-order',
      title: 'Move order',
      text: 'Two ways to reach the same position. Take the other side and see which plan you can interrupt.',
    },
  ];

  const progress = lessonProgress();
  const suggestion = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
</script>

<section class="screen learn">
  <h1>Learn</h1>
  <nav aria-label="Learn">
    <ul>
      {#each entries as e (e.href)}
        <li>
          <a class="card entry" href={e.href}>
            <h2>{e.title}</h2>
            <span class="muted">{e.text}</span>
          </a>
        </li>
      {/each}
    </ul>
  </nav>
  {#if suggestion}
    <p class="next">
      Your next Lesson: <a href={`#/lesson/${suggestion.lesson.id}`}>{suggestion.lesson.name}</a>
    </p>
  {/if}
</section>

<style>
  ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.8rem; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 760px) { ul { grid-template-columns: 1fr; } }
  .entry { display: flex; flex-direction: column; gap: 0.2rem; text-decoration: none; color: var(--text); height: 100%; padding: 1.1rem 1.25rem; }
  .entry:hover { border-color: var(--accent); }
  h2 { font-size: 1.25rem; margin: 0 0 0.3rem; }
  .next { margin: 1rem 0 0; }
</style>
