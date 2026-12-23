<script lang="ts">
  // Learn: the Player's own mistakes first, then the course, then Puzzles (ADR 0016). Three things to
  // choose from, each saying what is waiting there.
  import { suggestNext } from '@chess-coach/shared/content/course';
  import type { SecondChances } from '@chess-coach/shared/protocol';
  import { NEW_PER_DAY } from '@chess-coach/shared/second-chance';
  import Piece from '../components/Piece.svelte';
  import Icon from '../score/Icon.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { nextChance, sync } from '../lib/kept-chances.svelte.ts';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';

  const progress = lessonProgress();
  const suggestion = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));

  let chances = $state.raw<SecondChances>();
  $effect(() => {
    void api.reconnects;
    void sync.count;
    if (api.state === 'online' || api.state === 'offline') void nextChance({}).then((r) => (chances = r), () => undefined);
  });
  /** How many positions today holds: the ones that came back, and what is left of the day's new ones. */
  const today = $derived(chances ? chances.due + Math.min(chances.fresh, Math.max(0, NEW_PER_DAY - chances.newToday)) : 0);
  const waiting = $derived.by(() => {
    if (!chances) return api.state === 'offline' ? 'Needs your desktop.' : 'Positions from your own games to play again.';
    if (today) return `${today} ${today === 1 ? 'position' : 'positions'} from your own games to try today.`;
    if (!chances.scan.total) return 'Import or play a game, and positions from it come back here.';
    if (chances.scan.running) return 'Your desktop is looking through your games.';
    if (chances.fresh) return 'Done for today. There are more if you want to keep going.';
    return 'Nothing left for today. Your next mistakes come back here.';
  });
</script>

<section class="screen learn">
  <h1>Learn</h1>
  <nav aria-label="Learn">
  <ul>
    <li>
      <a class="entry" href="#/second-chances">
        <span class="piece"><Piece role="king" /></span>
        <div>
          <h2>Second chances</h2>
          <span>{waiting}</span>
          {#if chances?.fixed}<span class="fixed">{chances.fixed} fixed so far.</span>{/if}
        </div>
        <Icon name="right" size={19} />
      </a>
    </li>
    <li>
      <a class="entry" href="#/lessons">
        <span class="piece"><Piece role="rook" /></span>
        <div><h2>Lessons</h2><span>Study a theme, an opening or an endgame.</span></div>
        <Icon name="right" size={19} />
      </a>
      {#if suggestion}
        <a class="next" aria-labelledby="next-lesson" href={`#/lesson/${suggestion.lesson.id}`}>{suggestion.why === 'unfinished' ? 'Continue your Lesson' : 'Your next Lesson'}: <b id="next-lesson">{suggestion.lesson.name}</b></a>
      {/if}
    </li>
    <li>
      <a class="entry" href="#/puzzles">
        <span class="piece"><Piece role="knight" /></span>
        <div><h2>Puzzles</h2><span>Find a move in a real game, near your level.</span></div>
        <Icon name="right" size={19} />
      </a>
    </li>
  </ul>
  </nav>
</section>

<style>
  .learn { max-width: 680px; padding-top: clamp(10px, 4vh, 42px); }
  h1, h2, ul { margin: 0; }
  h1, h2, b { font-weight: 725; line-height: 1.16; letter-spacing: -.04em; }
  h1 { font-size: 27px; padding-bottom: 10px; border-bottom: 2px solid var(--text); }
  h2 { font-size: 20px; margin-bottom: 3px; }
  ul { list-style: none; padding: 0; }
  li { border-bottom: 1px solid var(--line); }
  a { display: flex; align-items: center; gap: 14px; min-height: 88px; padding: 12px 0; color: var(--text); text-decoration: none; }
  @media (hover: hover) { a:not(.button):hover { color: var(--accent); } }
  .piece { width: 42px; flex: none; aspect-ratio: 1; }
  div { flex: 1; }
  div span { display: block; color: var(--muted); font-size: 15px; line-height: 1.3; }
  .next { display: block; min-height: var(--tap); margin-left: 56px; padding: 0 0 12px; font-size: 15px; line-height: 1.35; }
  .next b { color: var(--accent); }
</style>
