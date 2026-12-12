<script lang="ts">
  // The main menu: a Continue card that follows the Player (an Engine Game in progress, or their
  // next Lesson), then three equal choices, Learn, Play and Review your games, and a prompt to
  // import games while the Player has none (with a sample Review to try first). The Board, Settings
  // and the Player Profile are in the header. On a desktop without a phone paired, it asks the
  // Player to pair one (PhoneReminder).
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import { suggestNext } from '@chess-coach/shared/content/course';
  import type { GameSummary } from '@chess-coach/shared/protocol';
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

  function whichGames(list: { games: GameSummary[]; total: number }): 'none' | 'sample' | 'own' {
    if (list.total === 0) return 'none';
    // There is only ever one sample game, so a second game is the Player's own.
    return list.total === 1 && list.games[0]?.source === 'sample' ? 'sample' : 'own';
  }

  async function checkForGames(): Promise<void> {
    if (api.state === 'online') {
      try {
        games = whichGames(await api.request('games.list', { limit: 1 }));
        return;
      } catch {
        // fall back to the list this device kept
      }
    }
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

  const choices = [
    { href: '#/learn', title: 'Learn', text: 'Lessons and Puzzles',
      icon: 'M3 5Q7 3 12 6Q17 3 21 5V20Q17 18 12 21Q7 18 3 20ZM12 6V21', offline: true },
    { href: '#/engine-game', title: 'Play a game', text: 'Play the Engine with Live Coaching',
      icon: 'M5 4H19V8Q19 14 12 16Q5 14 5 8ZM5 6H2Q2 12 7 12M19 6H22Q22 12 17 12M12 16V20M7 21H17', offline: true },
    { href: '#/games', title: 'Review your games', text: 'Explore key moments with the Coach',
      icon: 'M3 3V21H21M7 16V12M12 16V6M17 16V9', offline: false },
  ];

  const progress = lessonProgress();
  /** The Player's next Lesson: the one they left unfinished, else the next one for their level. */
  const nextLesson = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
</script>

{#snippet knight()}
  <div class="knight" aria-hidden="true">
    <svg viewBox="0 0 120 120" fill="currentColor" aria-hidden="true"><path d="M24 101h81l5 10H18zM31 95c1-22 30-27 28-50L35 67l-12-1-8-12 23-32 1-16 14 11C89 12 110 40 104 95h-9Q99 40 60 26Q92 44 85 95Z" fill-rule="evenodd"/><circle cx="43" cy="34" r="3.5" fill="#12493d"/></svg>
  </div>
{/snippet}

<section class="screen menu">
  <h1 class="visually-hidden">Main menu</h1>
  {#if offline}
    <p class="card muted" role="note">Your desktop can’t be reached. The board, the Engine, Engine Games and bundled Lessons still work; Coach features are greyed out.</p>
  {/if}
  <nav aria-label="Main menu">
    <!-- One card that follows the Player: the game they left, or their next Lesson. -->
    {#if inProgress}
      <section class="card continue-card" aria-labelledby="continue-heading">
        {@render knight()}
        <div>
          <h2 id="continue-heading">Continue</h2>
          <p class="muted">Your Engine Game: move {inProgress.moveNumber}, you play {SIDE_NAMES[inProgress.playerSide]}.</p>
        </div>
        <a class="button" href="#/engine-game">Continue your game</a>
      </section>
    {:else if nextLesson}
      <section class="card continue-card" aria-labelledby="continue-heading">
        {@render knight()}
        <div>
          <h2 id="continue-heading">{nextLesson.why === 'unfinished' ? 'Continue' : 'Your next Lesson'}</h2>
          <p class="muted">{nextLesson.lesson.name}</p>
        </div>
        <a class="button" href={`#/lesson/${nextLesson.lesson.id}`}>{nextLesson.why === 'unfinished' ? 'Continue the Lesson' : 'Start the Lesson'}</a>
      </section>
    {/if}

    <ul class="choices">
      {#each choices as c (c.href)}
        <li class="choice">
          <a class="main" href={c.href}>
            <h2>{c.title}</h2>
            <span class="muted">{c.text}</span>
            <svg width="25" height="25" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true"><path d={c.icon} /></svg>
          </a>
          {#if offline}
            <p class="small {c.offline ? 'works' : 'needs'}">{c.offline ? 'Works without your desktop' : 'Needs your desktop'}</p>
          {/if}
          {#if c.href === '#/games' && games === 'own'}
            <a class="button more" class:disabled={offline} {...importLink}>Import more</a>
          {/if}
        </li>
      {/each}
    </ul>

    {#if games === 'none' || games === 'sample'}
      <section class="card import" aria-labelledby="import-heading">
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
  <PhoneReminder />
</section>

<style>
  .menu { display: flex; flex-direction: column; gap: 1rem; padding-top: 1.5rem; }
  nav { display: flex; flex-direction: column; gap: 1rem; }
  h2 { margin: 0 0 0.3rem; }
  .import {
    display: flex; flex-wrap: wrap; gap: 0.8rem 1.5rem; align-items: center; justify-content: space-between;
    border: 2px solid var(--accent); padding: 1.1rem 1.25rem;
  }
  .import h2 { font-size: 1.3rem; }
  .import p { margin: 0; }
  .import > div { flex: 1 1 20rem; }
  .button {
    display: inline-block; background: var(--accent); color: var(--accent-text); border-radius: 8px;
    padding: 0.6rem 1.1rem; text-decoration: none; font-weight: 600; text-align: center;
  }
  .button:hover { filter: brightness(0.94); }
  .button.disabled { opacity: 0.5; cursor: not-allowed; filter: none; }
  .choices {
    list-style: none; padding: 0; margin: 0; display: grid; gap: 2rem;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .choice { border-bottom: 1px solid var(--line); padding-bottom: 1rem; }
  .main {
    display: grid; grid-template-columns: 1.6rem 1fr 1rem; gap: 0.2rem 0.8rem;
    padding: 1rem 0 0.5rem; text-decoration: none; color: var(--text);
  }
  .main svg { grid-area: 1 / 1 / 3 / 2; color: var(--accent); margin-top: 0.15rem; }
  .main h2 { font-size: 1.35rem; margin: 0; }
  .main:hover h2 { color: var(--accent); text-decoration: underline; }
  .main .muted { grid-area: 2 / 2 / 3 / 4; }
  .main::after {
    content: ''; grid-area: 1 / 3; align-self: center; width: 0.4rem; height: 0.4rem;
    border: solid currentColor; border-width: 2px 2px 0 0; transform: rotate(45deg);
  }
  .choice > p, .more { margin: 0 0 0 2.4rem; }
  .more { display: inline-flex; align-items: center; color: var(--accent); background: none; padding: 0; }
  .more:hover { text-decoration: underline; }
  .small { font-size: 0.85rem; }
  .works::before { content: '● '; color: #2e9b47; }
  .needs::before { content: '● '; color: #c27c00; }
  .continue-card {
    position: relative; overflow: hidden; background: #12493d; color: white;
    border: none; border-radius: 1rem; padding: clamp(1.25rem, 4vw, 2.75rem);
  }
  .knight {
    position: absolute; inset: 0 0 0 auto; width: 32%; display: grid; place-items: center;
    background: repeating-conic-gradient(#ffffff0d 0 25%, transparent 0 50%) right bottom / clamp(4rem, 9vw, 7rem) clamp(4rem, 9vw, 7rem);
    color: #ffe5b8; pointer-events: none;
  }
  .knight svg { width: min(100%, 15rem); max-height: 96%; }
  .continue-card h2 {
    color: #c1e5d4; text-transform: uppercase; font-size: 0.75rem; letter-spacing: 0.1em;
  }
  .continue-card p {
    color: inherit; font: bold clamp(1.75rem, 4vw, 3rem)/1.08 Georgia, serif;
    max-width: 68%; margin: 0.6rem 0 1.25rem; text-wrap: balance; overflow-wrap: anywhere;
  }
  .continue-card .button {
    position: relative; background: white; color: #12493d; min-height: var(--tap); border-radius: 10px;
  }
  .continue-card .button:focus-visible { outline: 3px solid #ffe5b8; outline-offset: 3px; }
  .import > .sample { flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; }
  .sample .error { flex-basis: 100%; margin: 0; }
  @media (min-width: 761px) {
    .menu { max-width: 66rem; padding-top: clamp(1.5rem, 6vh, 3.5rem); }
  }
  @media (max-width: 760px) {
    .menu { padding: 1rem; }
    nav { gap: 0.75rem; }
    .choices { grid-template-columns: 1fr; gap: 0; }
    .choice { padding-bottom: 0; }
    .main { padding-block: 1.2rem; }
    .choice:has(.more) .main { padding-bottom: 0; }
    .more { margin-bottom: 0.5rem; }
    .main h2 { font-size: 1.125rem; }
    .main .muted { font-size: 0.85rem; }
    .import { padding: 0.9rem; gap: 0.65rem; }
  }
  @media (max-width: 760px) and (max-height: 680px), (max-width: 359px) {
    .menu { padding: 0.75rem; }
    .continue-card { padding: 1rem; }
    .continue-card p { font-size: 1.5rem; margin-block: 0.35rem 0.8rem; }
    .main { padding-block: 0.75rem; }
    .main .muted { font-size: 0.8125rem; }
  }
</style>
