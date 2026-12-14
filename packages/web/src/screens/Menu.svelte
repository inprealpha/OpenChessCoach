<script lang="ts">
  // The main menu: a Continue card that follows the Player (an Engine Game in progress, or their
  // next Lesson), then three equal choices, Learn, Play and Review your games, and a prompt to
  // import games while the Player has none (with a sample Review to try first). The Board, Settings
  // and the Player Profile are in the header. On a desktop without a phone paired, it asks the
  // Player to pair one (PhoneReminder).
  import { MediaQuery } from 'svelte/reactivity';
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import { suggestNext } from '@chess-coach/shared/content/course';
  import type { GameSummary } from '@chess-coach/shared/protocol';
  import MenuPreview from '../components/MenuPreview.svelte';
  import StudyKnight from '../components/StudyKnight.svelte';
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

  const choices = [
    { href: '#/learn', title: 'Learn', text: 'Lessons, Puzzles and practice', icon: 'book', offline: true },
    { href: '#/engine-game', title: 'Play a game', text: 'Play the Engine with Live Coaching', icon: 'play', offline: true },
    { href: '#/games', title: 'Review your games', text: 'Explore key moments with the Coach', icon: 'review', offline: false },
  ] as const;

  const progress = lessonProgress();
  /** The Player's next Lesson: the one they left unfinished, else the next one for their level. */
  const nextLesson = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
</script>

<section class="screen menu">
  <h1 class="visually-hidden">Main menu</h1>
  {#if offline}
    <p class="card muted" role="note">Your desktop can’t be reached. The board, the Engine, Engine Games and bundled Lessons still work; Coach features are greyed out.</p>
  {/if}
  <div class="layout" class:solo={!latest && !nextLesson}>
    <nav aria-label="Main menu">
      <!-- One card that follows the Player: the game they left, or their next Lesson. -->
      {#if inProgress || nextLesson}
        <section class="card continue-card" aria-labelledby="continue-heading">
          <div class="cover" aria-hidden="true"><StudyKnight /></div>
          <h2 id="continue-heading" class="eyebrow">{inProgress || nextLesson?.why === 'unfinished' ? 'Continue' : 'Your next Lesson'}</h2>
          {#if inProgress}
            <p class="lead">Your Engine Game: move {inProgress.moveNumber}, you play {SIDE_NAMES[inProgress.playerSide]}.</p>
            <a class="button" href="#/engine-game">Continue your game <StudyIcon name="arrow" size={18} /></a>
          {:else if nextLesson}
            <p class="lead">{nextLesson.lesson.name}</p>
            <a class="button" href={`#/lesson/${nextLesson.lesson.id}`}>
              {nextLesson.why === 'unfinished' ? 'Continue the Lesson' : 'Start the Lesson'}
              <StudyIcon name="arrow" size={18} />
            </a>
          {/if}
        </section>
      {/if}

      <ul class="choices">
        {#each choices as c (c.href)}
          <li class="choice">
            <a class="main" href={c.href}>
              <span class="illustration"><StudyIcon name={c.icon} size={27} /></span>
              <h2>{c.title}</h2>
              <span class="muted">{c.text}</span>
              <span class="chevron"><StudyIcon name="right" size={20} /></span>
            </a>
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
  .screen.menu { padding-top: clamp(1rem, 4vw, 3.5rem); }
  .menu, nav { display: flex; flex-direction: column; gap: 1rem; }
  h2, p { margin: 0; }
  .continue-card {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    min-height: clamp(14rem, 30vw, 20rem);
    padding: clamp(1.25rem, 4.5vw, 3rem);
    background: var(--felt);
    color: white;
    border: 0;
    --focus: var(--cream);
  }
  .cover {
    position: absolute;
    right: 5%;
    top: 50%;
    transform: translateY(-50%);
    width: 26%;
    z-index: -1;
    color: var(--cream);
  }
  .continue-card::before {
    content: '';
    position: absolute;
    inset: 0 0 0 40%;
    background: repeating-conic-gradient(rgb(255 255 255 / 7%) 0 25%, transparent 0 50%) top right / clamp(4rem, 9vw, 7rem) clamp(4rem, 9vw, 7rem);
    mask-image: linear-gradient(to right, transparent, black 56%);
    z-index: -1;
  }
  .continue-card .eyebrow { color: #c1e5d4; }
  .lead {
    max-width: 60%;
    margin: 0.8rem 0 1.75rem;
    font: bold clamp(1.75rem, 4.4vw, 3rem)/1.08 var(--title);
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  .button, .more {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    min-height: var(--tap);
    text-decoration: none;
    font-weight: 700;
    font-size: 0.95rem;
  }
  .button {
    max-width: 100%;
    background: white;
    color: var(--felt);
    border-radius: var(--control);
    padding: 0.75rem 1.1rem;
  }
  .continue-card .button:hover { background: var(--cream); }
  .choices {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 2rem;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .choice {
    --indent: 2.65rem;
    display: flex;
    flex-direction: column;
    padding-bottom: 1.25rem;
    border-bottom: var(--hair) solid var(--line);
  }
  .main {
    display: grid;
    grid-template-columns: var(--indent) minmax(0, 1fr) 1.25rem;
    align-items: start;
    text-decoration: none;
    color: var(--text);
    padding-top: 1.7rem;
    flex: 1;
    align-content: start;
  }
  .main h2 { font-size: 1.25rem; letter-spacing: -0.035em; line-height: 1.3; }
  .illustration { color: var(--accent); }
  .main .muted { grid-row: 2; grid-column: 2; font-size: 0.92rem; margin-top: 0.25rem; line-height: 1.5; }
  .chevron { margin-top: 0.2rem; transition: transform 150ms; }
  .main:hover { color: var(--accent); }
  .main:hover .chevron { transform: translateX(3px); }
  .choice > p, .extras { margin-left: var(--indent); }
  .extras { display: flex; flex-wrap: wrap; gap: 0 1rem; }
  .more { align-self: flex-start; gap: 0.45rem; padding-top: 0.4rem; font-size: 0.9rem; }
  .more:hover { text-decoration: underline; }
  .import {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem 1.5rem;
    align-items: center;
    justify-content: space-between;
    margin-top: 0.5rem;
  }
  .import h2 { font-size: 1.2rem; margin-bottom: 0.25rem; }
  .import p { color: var(--muted); }
  .import > div { flex: 1 1 20rem; }
  .import .button { background: var(--soft); color: var(--accent); }
  .disabled { opacity: 0.6; cursor: not-allowed; }
  .small { font-size: 0.85rem; }
  .works, .needs { margin-top: 0.5rem; color: var(--accent); }
  .needs { color: var(--danger); }
  .import > .sample { flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; }
  .sample .error { flex-basis: 100%; color: var(--danger); }
  @media (min-width: 58em) {
    .screen.menu { --page: 69rem; padding-top: 1.5rem; }
    .layout {
      display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
      grid-template-rows: auto 1fr; align-items: start;
      gap: 1rem clamp(1.25rem, 2.5vw, 2rem);
    }
    .layout.solo { display: block; max-width: 44rem; margin: 0 auto; }
    .layout.solo .practice { margin-top: 1.5rem; }
    .preview { grid-area: 1 / 2 / 3 / 3; }
    .continue-card { min-height: 13rem; padding: 1.6rem 2rem; }
    .cover { width: 27%; }
    .lead { font-size: clamp(1.75rem, 2.8vw, 2.35rem); margin: 0.55rem 0 1.2rem; }
    .button { font-size: 0.875rem; padding-block: 0.6rem; }
    .choices { grid-template-columns: 1fr; gap: 0; }
    .choice { padding-bottom: 1rem; }
    .choice:has(.more) { padding-bottom: 0.5rem; }
    .main { padding-top: 1rem; }
    .main h2 { font-size: 1.125rem; }
    .main .muted { grid-row: 2; margin: 0.1rem 0 0; font-size: 0.875rem; }
    .illustration { align-self: center; grid-row: 1 / span 2; display: inline-flex; }
    .chevron { align-self: center; grid-column: 3; grid-row: 1 / span 2; }
    .import { padding: 1rem; margin-top: 0; gap: 0.75rem; font-size: 0.875rem; }
    .import h2 { font-size: 1rem; }
    .import > div { flex-basis: 15rem; }
    .sample button { font-size: 0.825rem; }
    .practice { gap: 0.6rem; margin-top: 0.35rem; }
    .practice h2 { font: bold 1.4rem/1.2 var(--title); }
    .practice div { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .practice a {
      display: inline-flex; align-items: center; justify-content: center;
      gap: 0.4rem; min-height: var(--tap); padding: 0.45rem 0.65rem;
      font-size: 0.825rem; font-weight: 600; text-decoration: none;
      background: var(--panel); border: var(--hair) solid var(--line); border-radius: var(--control);
    }
    .practice a:hover { border-color: var(--accent); }
  }
  @media (max-width: 900px) {
    .choices { grid-template-columns: 1fr; gap: 0; }
    .choice { padding-bottom: 1.1rem; }
    .choice:has(.more) { padding-bottom: 0.6rem; }
    .main { padding-top: 1.1rem; }
    .main h2 { font-size: 1.15rem; }
    .main .muted { margin: 0; font-size: 0.875rem; }
    .chevron { align-self: center; grid-column: 3; grid-row: 1 / span 2; }
  }
  @media (max-width: 560px) {
    .screen.menu { padding-top: 1rem; }
    nav { gap: 0.65rem; }
    .cover { width: 32%; right: 1%; }
    .lead { max-width: 70%; margin: 0.65rem 0 1.25rem; }
    .button { font-size: 0.9rem; gap: 0.5rem; padding: 0.65rem 0.85rem; }
  }
  @media (max-width: 370px) {
    .continue-card { padding: 1rem; }
    .cover { width: 29%; top: 43%; }
    .lead { font-size: 1.6rem; }
  }
</style>
