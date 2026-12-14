<script lang="ts">
  // The suggested Lesson is one click away, and every activity stays open.
  import { suggestNext, TRACK_NAMES } from '@chess-coach/shared/content/course';
  import StudyBook from '../components/StudyBook.svelte';
  import StudyIcon from '../components/StudyIcon.svelte';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { clueDue } from '../lib/clue-practice.ts';

  const entries = [
    { href: '#/lessons', title: 'Lessons', icon: 'book', text: 'Explore all four tracks with the Coach.' },
    { href: '#/puzzles', title: 'Puzzles', icon: 'puzzle', text: 'Find the best move in a real game.' },
    {
      href: '#/same-move',
      title: 'Would you still play it?',
      icon: 'decision',
      text: 'Give up a bishop for check? Choose twice, then play the defence.',
    },
    {
      href: '#/change-one-clue',
      title: 'Change one clue',
      icon: 'compare',
      text: clueDue() ? 'Time to try a new pair. Can you spot when the same move works?' : 'One move, two positions. When does it work?',
    },
    { href: '#/plan', title: 'Test a plan', icon: 'plan', text: 'Play both sides and find the reply that changes your plan.' },
    {
      href: '#/move-order',
      title: 'Move order',
      icon: 'order',
      text: 'Two ways to get there. Which one can you interrupt?',
    },
  ] as const;

  const progress = lessonProgress();
  const suggestion = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
</script>

<section class="screen learn">
  <h1>Learn</h1>
  <div class="layout">
    {#if suggestion}
      <div class="next">
        <div class="art"><StudyBook /></div>
        <p>Your next Lesson: <a href={`#/lesson/${suggestion.lesson.id}`}><span>{suggestion.lesson.name}</span><StudyIcon name="arrow" size={26} /></a></p>
        <span>{TRACK_NAMES[suggestion.lesson.track].name} · <span class="decisions">{suggestion.lesson.decisions} decisions</span></span>
      </div>
    {/if}
    <nav aria-label="Learn" class="card">
      <ul>
        {#each entries as e (e.href)}
          <li>
            <a href={e.href}>
              <span class="picture"><StudyIcon name={e.icon} size={26} /></span>
              <span class="copy">
                <strong>{e.title}</strong>
                <span class="muted">{e.text}</span>
              </span>
              <StudyIcon name="right" size={20} />
            </a>
          </li>
        {/each}
      </ul>
    </nav>
  </div>
</section>

<style>
  h1 { margin-bottom: 1.35rem; }
  .layout { display: grid; gap: 1.5rem; }
  .layout:has(.next) { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
  .next {
    position: relative;
    display: flex; flex-direction: column; align-items: stretch; justify-content: center; gap: 0.75rem;
    padding: clamp(1.5rem, 3vw, 2.25rem);
    background: var(--felt); color: white;
    border-radius: var(--radius);
  }
  .art { width: min(75%, 13rem); margin: 0 auto 1rem; }
  p { margin: 0; color: var(--cream); font-weight: 600; font-size: 0.95rem; }
  .next a {
    display: flex; align-items: center; justify-content: space-between; gap: 0.35rem;
    margin-top: 0.4rem;
    font: bold clamp(1.85rem, 3vw, 2.35rem)/1.08 var(--title); letter-spacing: -0.02em; text-decoration: none; color: white;
  }
  .next a span { text-wrap: balance; }
  .decisions { white-space: nowrap; }
  .next a::after { content: ''; position: absolute; inset: 0; border-radius: var(--radius); }
  .next a:focus-visible { outline: none; }
  .next a:focus-visible::after { outline: 3px solid var(--focus); outline-offset: 3px; }
  .next a :global(svg) { color: var(--cream); }
  .next a:hover { text-decoration: underline; text-decoration-thickness: 2px; }
  .next > span { color: #cfe4d9; font-size: 0.875rem; }
  nav { display: flex; padding-block: 0.4rem; }
  ul { width: 100%; list-style: none; padding: 0; margin: 0; }
  li + li { border-top: var(--hair) solid var(--line); }
  li a { display: flex; align-items: center; gap: 1.25rem; text-decoration: none; padding-block: 1.1rem; border-radius: var(--control); }
  li a:hover strong { color: var(--accent); text-decoration: underline; text-decoration-thickness: 1px; }
  .picture { display: grid; place-items: center; flex: none; width: 3.25rem; height: 3.25rem; background: var(--soft); border-radius: 50%; }
  .copy { display: grid; gap: 0.2rem; margin-right: auto; }
  strong { font: bold 1.5rem/1.1 var(--title); color: var(--text); letter-spacing: -0.015em; }
  .muted { font-size: 0.925rem; }
  @media (max-width: 760px) {
    h1 { margin-bottom: 1rem; }
    .layout:has(.next) { grid-template-columns: 1fr; gap: 1rem; }
    .next { padding: 1rem 1.15rem; display: grid; grid-template-columns: 1fr 26%; gap: 0.4rem 0.5rem; }
    .art { width: 100%; grid-column: 2; grid-row: 1 / 3; margin: auto; }
    .next a { justify-content: flex-start; gap: 0.5rem; font-size: 1.6rem; }
    .next a :global(svg) { width: 20px; }
    .next p, .next > span { font-size: 0.825rem; }
    nav { padding: 0.15rem 1rem; }
    li a { padding-block: 0.55rem; gap: 0.7rem; }
    .picture { width: 2.75rem; height: 2.75rem; }
    strong { font-size: 1.35rem; }
    .muted { font-size: 0.875rem; }
  }
</style>
