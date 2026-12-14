<script lang="ts">
  // Continue the activity on this device, then offer the same three routes online or off.
  import { MediaQuery } from 'svelte/reactivity';
  import { suggestNext } from '@chess-coach/shared/content/course';
  import type { GameSummary } from '@chess-coach/shared/protocol';
  import MenuPreview from '../components/MenuPreview.svelte';
  import NextActivity from '../components/NextActivity.svelte';
  import ActivityLink from '../components/ActivityLink.svelte';
  import StudyIcon from '../components/StudyIcon.svelte';
  import PhoneReminder from '../components/PhoneReminder.svelte';
  import { ApiError, api } from '../lib/api.svelte.ts';
  import { gameInProgress, type GameInProgress } from '../lib/game-in-progress.ts';
  import { keptGames } from '../lib/kept-games.ts';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { router } from '../lib/router.svelte.ts';

  /**
   * Which games the Player has: none, only the sample game (which isn't theirs), or games of their
   * own; from the desktop, else from the list this device kept; null while unknown.
   */
  let games = $state<'none' | 'sample' | 'own' | null>(null);

  const wide = new MediaQuery('(min-width: 58em)');
  let latest = $state<GameSummary>();

  function whichGames(list: { games: GameSummary[]; total: number }): 'none' | 'sample' | 'own' {
    if (list.total === 0) return 'none';
    // There is only ever one sample game, so a second game is the Player's own.
    return list.total === 1 && list.games[0]?.source === 'sample' ? 'sample' : 'own';
  }

  async function checkForGames(): Promise<void> {
    if (api.state === 'online') {
      try {
        const list = await api.request('games.list', { limit: 1 });
        games = whichGames(list);
        latest = games === 'own' ? list.games[0] : undefined;
        return;
      } catch {
        // fall back to the list this device kept
      }
    }
    latest = undefined;
    const kept = await keptGames();
    games = kept ? whichGames(kept) : null;
  }

  $effect(() => {
    void api.reconnects;
    void api.state;
    void checkForGames();
  });

  const offline = $derived(api.state === 'offline');
  /** Importing needs the desktop: offline, the import links are greyed out instead of leading to a screen where nothing works. */
  const importLink = $derived(
    offline ? { role: 'link', 'aria-disabled': 'true' as const } : { href: '#/games/import' },
  );

  /** The Engine Game this device has in progress, if any. */
  let inProgress = $state<GameInProgress | null>(null);
  $effect(() => {
    void gameInProgress().then((g) => (inProgress = g));
  });

  let trying = $state(false);
  let sampleError = $state('');

  /** Imports the sample game (once: a second try finds it) and opens its Review. */
  async function trySample(): Promise<void> {
    trying = true;
    sampleError = '';
    try {
      const { game } = await api.request('games.importSample', {});
      router.go(`review/${game.id}`);
    } catch (err) {
      sampleError = err instanceof ApiError ? err.message : 'The sample game could not be imported.';
    } finally {
      trying = false;
    }
  }

  const choices = $derived([
    { href: '#/learn', title: 'Learn', text: 'Lessons, Puzzles and practice', icon: 'book', offline: true },
    { href: '#/engine-game', title: 'Play a game', text: offline ? 'Play the Engine on this device' : 'Play the Engine with Live Coaching', icon: 'play', offline: true },
    { href: '#/games', title: 'Review your games', text: 'Explore key moments with the Coach', icon: 'review', offline: false },
  ] as const);

  const progress = lessonProgress();
  /** The Player's next Lesson: the one they left unfinished, else the next one for their level. */
  const nextLesson = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
</script>

<section class="screen menu">
  <h1 class="visually-hidden">Main menu</h1>
  {#if offline}
    <p class="card muted" role="note">Your desktop can’t be reached. The Coach and Reviews need a connection. You can still play, study Lessons and solve Puzzles.</p>
  {/if}
  <div class="layout" class:solo={!latest && !nextLesson}>
    <nav aria-label="Main menu">
      <NextActivity {inProgress} suggestion={nextLesson} />
      {#if !wide.current && latest}<MenuPreview {latest} compact />{/if}

      <ul class="choices">
        {#each choices as c (c.href)}
          <li class="choice">
            <ActivityLink {...c} />
            {#if offline}
              <p class="small {c.offline ? 'works' : 'needs'}">{c.offline ? 'Works without your desktop' : 'Needs your desktop'}</p>
            {/if}
            {#if c.href === '#/games' && games === 'own'}
              <div class="extras">
                <a class="more" class:disabled={offline} {...importLink}>
                  <StudyIcon name="import" size={18} /> Import more
                </a>
                {#if api.state === 'online'}
                  <a class="more" href="#/second-look"><StudyIcon name="again" size={18} /> Second look</a>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ul>

      {#if games === 'none' || games === 'sample'}
        <section class="import" aria-labelledby="import-heading">
          <div>
            <h2 id="import-heading">Import your games</h2>
            <p>Bring in the games you played on Lichess or chess.com, or paste a PGN, and get a Review of their key moments.</p>
            {#if offline}<p class="needs small">Needs your desktop</p>{/if}
          </div>
          <a class="button" class:disabled={offline} {...importLink}>Import your games</a>
          {#if games === 'none'}
            <div class="sample">
              <button type="button" class="secondary" onclick={trySample} disabled={offline || trying}>{trying ? 'Opening the sample…' : 'Try a sample Review'}</button>
              <span class="muted small">No games at hand? See a Review of a real game first.</span>
              {#if sampleError}<p class="error small" role="alert">{sampleError}</p>{/if}
            </div>
          {/if}
        </section>
      {/if}
    </nav>
    {#if wide.current}
      {#if games === 'own'}
        <nav class="practice" aria-label="Practice">
          <h2>Practice</h2>
          <div>
            <a href="#/puzzles"><StudyIcon name="puzzle" size={18} /> Puzzles</a>
            <a href="#/plan"><StudyIcon name="plan" size={18} /> Test a plan</a>
            <a href="#/move-order"><StudyIcon name="order" size={18} /> Move order</a>
            <a href="#/change-one-clue"><StudyIcon name="compare" size={18} /> Change one clue</a>
          </div>
        </nav>
      {/if}
      <div class="preview">
        <MenuPreview {latest} lesson={nextLesson?.lesson} />
      </div>
    {/if}
  </div>
  <PhoneReminder />
</section>

<style>
  .screen.menu { --page: 70rem; padding-block: 1rem calc(0.5rem + var(--inset-b)); }
  .layout { margin-inline: auto; }
  h2, p { margin: 0; }
  .menu > [role=note] { margin-bottom: 1rem; padding: 1rem; }
  .choices { list-style: none; margin: 0; padding: 0; border-block: 1px solid var(--text); }
  .choice + .choice { border-top: var(--hair) solid var(--line); }
  .choice > p { margin: 0 0 0.75rem 2.2rem; }
  .extras {
    display: flex; align-items: center; justify-content: space-evenly; gap: 1rem;
    padding-block: 0.35rem; border-top: var(--hair) solid var(--line);
  }
  .extras:has(> a + a)::after { content: ''; width: 1px; height: 1.5rem; background: var(--line); }
  .extras a + a { order: 1; }
  .button, .more, .practice a {
    display: inline-flex; gap: 0.45rem; min-height: var(--tap); align-items: center;
    text-decoration: none; font-size: 0.94rem; font-weight: 650;
  }
  .more:hover, .practice a:hover { text-decoration: underline; }
  .import { display: flex; flex-wrap: wrap; gap: 0.8rem 1rem; align-items: center; padding-block: 1.1rem; }
  .import h2 { font-size: 1.2rem; margin-bottom: 0.25rem; }
  .import p { color: var(--muted); font-size: 0.925rem; }
  .import > div { flex: 1 1 20rem; }
  .import .button { background: var(--soft); color: var(--accent); padding: 0.5rem 1rem; border-radius: var(--control); }
  .disabled { opacity: 0.6; cursor: not-allowed; }
  .small { font-size: 0.85rem; }
  .works, .needs { margin-top: 0.5rem; color: var(--accent); }
  .needs { color: var(--danger); }
  .import > .sample { flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; }
  .sample .error { flex-basis: 100%; color: var(--danger); }
  .practice, .practice div { display: flex; align-items: center; flex-wrap: wrap; gap: 0 0.9rem; }
  .practice { padding-block: 0.5rem; }
  .practice div { flex: 1 0 auto; max-width: 100%; justify-content: space-between; }
  .practice h2 { font-size: 1.06rem; }
  .practice a { font-size: 0.875rem; white-space: nowrap; }
  @media (min-width: 58em) {
    .screen.menu { padding-top: 1.5rem; }
    .layout {
      display: grid; grid-template-columns: minmax(0, 1.415fr) minmax(0, 1fr);
      grid-template-rows: auto 1fr; align-items: start; column-gap: clamp(1.5rem, 3.75vw, 3rem);
    }
    .layout.solo { display: block; max-width: 44rem; }
    .preview { grid-area: 1 / 2 / 3 / 3; }
    .extras { justify-content: flex-start; }
  }
  @media (max-width: 360px) {
    .extras { gap: 0.5rem; }
    .more { font-size: 0.875rem; }
  }
</style>
