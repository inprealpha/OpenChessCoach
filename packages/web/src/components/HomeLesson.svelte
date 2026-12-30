<script lang="ts">
  // Under a finished game that the Player should have won, or won only after a long search for the mate: the Lesson
  // that shows how. Three of three simulated beginners who played here couldn't finish, and none looked for a Lesson.
  // Two who read "from your games" beside it on the menu went past it to play, so the mate can be played at once too.
  import { broughtHome, type FinishedGame } from '@chess-coach/shared/lone-king';
  import { lessonCatalogue } from '../lib/content.ts';

  let { game }: { game: FinishedGame } = $props();

  const home = $derived(broughtHome(game));
  const lesson = $derived(home?.trouble && lessonCatalogue.find((l) => l.id === home.lessonId));
</script>

{#if home && lesson}
  <!-- That it was a draw, and why, stands above it already. -->
  <p>{#if game.result !== '1/2-1/2'}{home.trouble}{/if} <a href={`#/lesson/${lesson.id}`}>Lesson: {lesson.name}</a>
    {#if lesson.playOut}<a href={`#/play-out/${lesson.id}`}>Try it now</a>{/if}</p>
{/if}

<style>
  p { margin: 0; }
  a { display: inline-flex; align-items: center; min-height: 44px; margin-right: 12px; }
</style>
