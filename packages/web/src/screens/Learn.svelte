<script lang="ts">
  // Learn: the Lessons and the Puzzles that practise them, one choice on the main menu, with the
  // Player's next Lesson a click away.
  import { suggestNext } from '@chess-coach/shared/content/course';
  import Piece from '../components/Piece.svelte';
  import Icon from '../score/Icon.svelte';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { clueDue } from '../lib/clue-practice.ts';

  const entries = [
    { href: '#/lessons', role: 'rook', title: 'Lessons', text: 'Study a theme, opening or endgame.' },
    { href: '#/puzzles', role: 'knight', title: 'Puzzles', text: 'Find a move in a real game.' },
    { href: '#/same-move', role: 'bishop', title: 'Would you still play it?', text: 'Choose twice. Then try the defence.' },
    { href: '#/opening-switch', role: 'queen', title: 'Opening switch', text: 'Try the same opening move against two replies.' },
    {
      href: '#/change-one-clue',
      role: 'pawn',
      title: 'Change one clue',
      text: clueDue() ? 'Time to try a new pair. Can you spot when the same move works?' : 'Spot when the same move works.',
    },
    { href: '#/plan', role: 'queen', title: 'Test a plan', text: 'Play both sides of an idea.' },
    { href: '#/move-order', role: 'king', title: 'Move order', text: 'Which plan can you interrupt?' },
  ] as const;

  const progress = lessonProgress();
  const suggestion = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
</script>

<section class="screen learn">
  <h1>Learn</h1>
  <nav aria-label="Learn">
    <ul>
      {#each entries as e (e.href)}
        <li>
          <a class="entry" href={e.href}>
            <span class="piece"><Piece role={e.role} /></span>
            <div>
              <h2>{e.title}</h2>
              <span class="muted">{e.text}</span>
            </div>
            <Icon name="right" size={19} />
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
  .learn { max-width: 760px; padding: clamp(15px, 3.6vw, 36px) clamp(14px, 4vw, 32px); }
  h1 { font-size: clamp(24px, 4.5vw, 32px); font-weight: 740; letter-spacing: -.04em; margin: 0 0 12px; }
  ul { list-style: none; padding: 0; margin: 0; border-top: 2px solid var(--text); }
  li { border-bottom: 1px solid var(--line); }
  .entry { display: flex; align-items: center; text-decoration: none; gap: clamp(10px, 3vw, 20px); color: var(--text); min-height: clamp(69px, 11dvh, 92px); padding: 11px 0; }
  .entry:hover { color: var(--accent); }
  .piece { width: clamp(35px, 9vw, 48px); height: auto; aspect-ratio: 1; }
  div { flex: 1; line-height: 1.22; }
  h2 { font-size: clamp(19px, 4.8vw, 23px); font-weight: 695; letter-spacing: -.034em; margin: 0 0 4px; }
  .muted { display: block; font-size: clamp(14px, 3.55vw, 17px); }
  .next { margin: 18px 0; font-size: clamp(14px, 3.75vw, 18px); line-height: 1.5; }
  .next a { font-weight: 620; }
</style>
