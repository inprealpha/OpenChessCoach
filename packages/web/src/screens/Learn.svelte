<script lang="ts">
  // Learn: the Lessons and the Puzzles that practise them, one choice on the main menu, with the
  // Player's next Lesson a click away.
  import { onMount } from 'svelte';
  import { api } from '../lib/api.svelte.ts';
  import { offer, readRecord } from '../reply/practice.ts';
  import { due, onDayChange, readRecord as savedQuestion, today } from '../reasoning/practice.ts';
  import { suggestNext, TRACK_NAMES } from '@chess-coach/shared/content/course';
  import { TRACKS } from '@chess-coach/shared/content/lessons';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { clueDue } from '../lib/clue-practice.ts';

  let revisit = $state(false);
  let question = $state('');
  async function checkQuestion() {
    try {
      const { data } = await api.openPractice('reasoning');
      const saved = savedQuestion(data);
      question = !saved ? '' : due(saved, today()).length
        ? 'You saved a question for another day. Try it now on a fresh board.'
        : 'Open the question you saved here and see your first answers.';
    } catch {
      question = '';
    }
  }
  onMount(() => {
    void checkQuestion();
    void api.openPractice().then(({ data }) => {
      const record = readRecord(data);
      revisit = !!record && !!offer(record, Date.now(), () => 0)?.followUp;
    }).catch(() => { /* No saved answers are needed to practise. */ });
    return onDayChange(checkQuestion);
  });

  /** The tracks as the Lessons screen names them: "Themes, Endgames, Openings and How to think during a game". */
  const trackNames = TRACKS.map((t) => TRACK_NAMES[t].name);
  const tracks = `${trackNames.slice(0, -1).join(', ')} and ${trackNames.at(-1)}`;
  const entries = $derived([
    {
      href: '#/lessons',
      title: 'Lessons',
      text: `From your first moves to the end of intermediate level, in four tracks: ${tracks}. Choose moves and the Coach explains each choice.`,
    },
    {
      href: '#/read-the-reply',
      title: 'Read the reply',
      text: revisit ? 'Try an earlier idea on a fresh board. The answer can be different.'
        : 'Predict what happens after a capture. Try the reply you see, even if you think it might be impossible.',
    },
    {
      href: '#/test-my-reasoning',
      title: 'Test my reasoning',
      text: question || 'Could another piece take? Did the king have to take? Try a move or say there’s none.',
    },
    { href: '#/puzzles', title: 'Puzzles', text: 'Find the strongest move in positions from real games, picked near your level.' },
    {
      href: '#/change-one-clue',
      title: 'Change one clue',
      text: clueDue() ? 'Time to try a new pair. Can you spot when the same move works?' : 'Two boards, one move. Decide when it works, then replay the difference.',
    },
  ]);

  const progress = lessonProgress();
  const suggestion = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
</script>

<svelte:window onfocus={checkQuestion} onpageshow={e => { if (e.persisted) void checkQuestion(); }} />
<svelte:document onvisibilitychange={() => { if (!document.hidden) void checkQuestion(); }} />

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
