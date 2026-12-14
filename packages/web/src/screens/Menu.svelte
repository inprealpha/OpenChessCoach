<script lang="ts">
  // A playable cover with an index that leads back to the rest of the app.
  import { MediaQuery } from 'svelte/reactivity';
  import { suggestNext } from '@chess-coach/shared/content/course';
  import type { GameSummary } from '@chess-coach/shared/protocol';
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import { counterplayExample } from '@chess-coach/shared/counterplay';
  import { preparedExample } from '../book/prepared.ts';
  import { examples } from '../book/decision.ts';
  import Decision from '../book/Decision.svelte';
  import Pages from '../book/Pages.svelte';
  import Saved from '../book/Saved.svelte';
  import { engine } from '../lib/engine/engine.svelte.ts';
  import { choiceOf } from '../lib/folds.ts';
  import Icon from '../components/StudyIcon.svelte';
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
    { href: '#/learn', title: 'Learn', icon: 'book', offline: true },
    { href: '#/engine-game', title: 'Play a game', icon: 'play', offline: true },
    { href: '#/games', title: 'Review your games', icon: 'review', offline: false },
  ] as const;

  const progress = lessonProgress();
  /** The Player's next Lesson: the one they left unfinished, else the next one for their level. */
  const nextLesson = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));

  const wide = new MediaQuery('(min-width: 65.001em) and (min-height: 35.001em)');
  const requested = $derived(router.route.name === 'book' ? router.route.params[0] : undefined);
  const gameId = $derived(requested && /^[1-9]\d*$/.test(requested) && Number.isSafeInteger(Number(requested)) ? Number(requested) : undefined);
  const index = $derived(gameId ? -1 : Math.max(0, examples.findIndex(e => e.name === requested)));
  const example = $derived(examples[index]?.name ?? 'castle');
  const current = $derived.by(() => ({
    card: counterplayExample(example),
    session: preparedExample(example, async (fen, options) => (await engine()).analyse(fen, options)),
  }));
  const recent = $derived(latest && choiceOf(`review-first-${latest.id}`, ['practice', 'review'], 'review') === 'review' ? latest : undefined);
  const continuing = $derived(!!inProgress || nextLesson?.why === 'unfinished');
  let flipped = $state(false);
  let drawer = $state<HTMLDialogElement>();
  let openButton = $state<HTMLButtonElement>();

  $effect(() => {
    void router.route;
    flipped = false;
    drawer?.close();
  });
  $effect(() => {
    if (wide.current) drawer?.close();
  });
  function close() {
    drawer?.close();
  }
</script>

{#snippet indexPage()}
  <section class="examples">
    <h2>{wide.current ? 'Examples' : 'Decision Book'}{#if !wide.current}<small>Examples</small>{/if}</h2>
    <div>
      {#each examples as entry, i (entry.name)}
        <a href={'#/book/' + entry.name} aria-current={i === index ? 'page' : undefined} onclick={close}>
          <span class="number">0{i + 1}</span><span class="subject">{entry.title}</span>
          {#if i === index}<Icon name="arrow" size={19} />{/if}
        </a>
      {/each}
    </div>
  </section>
  {#if offline}<p role="note" class="notice">Your desktop can’t be reached. Examples, Lessons and Engine Games still work here.</p>{/if}
  {#if games === 'own'}
    <section class="games">
      <h2>{wide.current ? 'From your games' : 'Your games'}
        <a href="#/games" aria-label="All games">{#if wide.current}<Icon name="board" size={18} />{:else}All games <Icon name="arrow" size={16} />{/if}</a>
      </h2>
      {#if recent}
        <aside aria-label="Latest game">
          <a class="recent" href={`#/review/${recent.id}`} aria-label={recent.hasReview ? 'Reopen Review' : 'Review this game'}>
            <span>
              <strong>{recent.opening || 'Latest game'}</strong>
              <span class="opponent">You had {SIDE_NAMES[recent.playerSide]} · vs {recent.opponent} · {recent.result}</span>
            </span>
            <Icon name="right" size={16} />
          </a>
        </aside>
        {#if recent.hasReview}
          <a href={`#/book/${recent.id}`} class="find" onclick={close}>
            Find a decision <Icon name="arrow" size={18} />
          </a>
        {/if}
      {/if}
    </section>
  {/if}
  {#if inProgress || nextLesson}
    <section aria-labelledby="continue-heading" class="resume">
      <h2 id="continue-heading">{continuing ? 'Continue' : 'Your next Lesson'}</h2>
      {#if inProgress}
        <a href="#/engine-game" aria-label="Continue your game">
          <span>Engine Game · move {inProgress.moveNumber}, you play {SIDE_NAMES[inProgress.playerSide]}</span>
          <Icon name="right" size={16} />
        </a>
      {:else if nextLesson}
        <a href={`#/lesson/${nextLesson.lesson.id}`} aria-label={continuing ? 'Continue the Lesson' : 'Start the Lesson'}>
          <span>{nextLesson.lesson.name}</span><Icon name="right" size={16} />
        </a>
      {/if}
    </section>
  {/if}
  <ul>
    {#each choices as c (c.href)}
      <li>
        <a href={c.href} class="choice"><Icon name={c.icon} size={18} /><h2>{c.title}</h2><Icon name="right" size={16} /></a>
        {#if offline}<p class="availability">{c.offline ? 'Works without your desktop' : 'Needs your desktop'}</p>{/if}
        {#if c.href === '#/games' && games === 'own'}
          <div class="extras">
            {#if api.state === 'online'}<a href="#/second-look">Second look</a>{/if}
            <a class:disabled={offline} {...importLink}>Import more <Icon name="import" size={16} /></a>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
  {#if games === 'none' || games === 'sample'}
    <section class="import" aria-label="Import your games">
      <a class:disabled={offline} {...importLink}>Import your games <Icon name="import" size={17} /></a>
      {#if games === 'none'}
        <button type="button" disabled={offline || trying} onclick={trySample}>
          {trying ? 'Opening the sample…' : 'Try a sample Review'} <Icon name="arrow" size={18} />
        </button>
        {#if sampleError}<p class="error" role="alert">{sampleError}</p>{/if}
      {/if}
      {#if offline}<p class="availability">Needs your desktop</p>{/if}
    </section>
  {/if}
  {#if !wide.current}
    <div class="tools">
      <button type="button" onclick={() => { flipped = !flipped; close(); }} aria-label="Flip board"><Icon name="flip" size={18} /> Flip</button>
      <a href="#/board"><Icon name="board" size={18} /> Board</a>
      <a href="#/profile" aria-label="Player Profile"><Icon name="profile" size={18} /> Profile</a>
      <a href="#/settings"><Icon name="settings" size={18} /> Settings</a>
    </div>
  {/if}
{/snippet}

<section class="book" aria-label="Decision Book" class:compact={!wide.current}>
  <nav aria-label="Main menu">
    {#if wide.current}
      {@render indexPage()}
    {:else}
      <div class="mast">
        <button type="button" class="menu-toggle" aria-label="Navigation" aria-haspopup="dialog" bind:this={openButton}
          onclick={() => drawer?.showModal()}>
          <svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M2 5h20M2 12h20M2 19h20" /></svg>
          <span class="brand">OpenChessCoach</span>
        </button>
        <span role="status" aria-label="Connection" class="visually-hidden">{offline ? 'Desktop offline' : 'Desktop connected'}</span>
        {#if offline}<span class="lost" title="Desktop offline"></span>{/if}
        {#if !gameId && !offline}<a href="#/games" class="library">Games</a>{/if}
        <Pages {index} {gameId} compact />
      </div>
      <dialog bind:this={drawer} aria-label="Navigation" onclose={() => openButton?.focus({ preventScroll: true })}>
        <div class="mast">
          <button type="button" class="menu-toggle" aria-label="Close navigation" onclick={close}>
            <svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 5l14 14M5 19 19 5" /></svg>
            OpenChessCoach
          </button>
          <span class="status">{offline ? 'Desktop offline' : 'Desktop connected'}</span>
        </div>
        {@render indexPage()}
      </dialog>
    {/if}
  </nav>
  {#key requested}
    {#if gameId}
      <Saved {gameId} bind:flipped />
    {:else}
      <Decision {...current} {index} bind:flipped />
    {/if}
  {/key}
  <PhoneReminder />
</section>

<style>
  .book {
    --book-gutter: clamp(1rem, 1.72vw, 1.75rem);
    --book-gap: min(1.875vw, 2rem);
    --book-head: 3.375rem;
    margin: 0 auto; max-width: 98rem; height: calc(var(--visible-height, 100dvh) - var(--app-head)); min-height: 26rem;
    padding: 0 calc(var(--book-gutter) + var(--inset-r)) var(--inset-b) calc(var(--book-gutter) + var(--inset-l));
    display: grid; grid-template-columns: clamp(13rem, 17.5vw, 17rem) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr);
    gap: 0 var(--book-gap);
  }
  nav { overflow-y: auto; min-width: 0; padding-bottom: 1rem; }
  nav :is(a, button) {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; min-height: var(--tap); font-size: 0.965rem;
    padding: 0; margin: 0; background: none; text-decoration: none; color: var(--text); letter-spacing: -0.029em;
    text-align: start; font-weight: 560; line-height: 1.2; outline-offset: -3px;
  }
  nav :global(svg) { flex: none; }
  nav :is(a:hover, button:hover, [aria-current='page']) { color: var(--accent); }
  nav a[aria-current='page'] { font-weight: 745; }
  nav .disabled { cursor: not-allowed; color: var(--muted); }
  h2 {
    display: flex; align-items: center; min-height: var(--book-head);
    gap: 0.5rem; justify-content: space-between; margin: 0;
    font-size: 1.1rem; font-weight: 743; letter-spacing: -0.037em; line-height: 1.13;
  }
  .examples h2, .games h2, .resume h2 { border-bottom: 1px solid var(--accent); }
  .examples a { gap: 0.8rem; min-height: 2.88rem; }
  small { font: 500 0.725rem var(--mono); color: var(--muted); letter-spacing: 0.02em; text-transform: uppercase; }
  .number { color: var(--muted); font: 500 0.875rem var(--mono); }
  [aria-current='page'] .number { color: var(--accent); }
  .subject { flex: 1; }
  .examples a, aside, .games .find, .resume, li, .import a { border-bottom: var(--hair) solid var(--line); }
  .notice { margin: 0.75rem 0 0; color: var(--muted); line-height: 1.3; }
  .games, .resume { margin-top: 1.15rem; }
  nav .recent, .resume a { padding: 0.875rem 0; overflow-wrap: anywhere; }
  .recent strong { font-size: 1rem; font-weight: 670; }
  .opponent { display: block; margin-top: 0.3rem; font-size: 0.88rem; line-height: 1.3; font-weight: 465; color: var(--muted); }
  .games h2 a { justify-content: flex-end; min-width: var(--tap); }
  .games .find, .import :is(a, button), .extras a { font-size: 0.917rem; width: 100%; color: var(--accent); font-weight: 675; }
  .import .error { overflow-wrap: anywhere; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { padding-block: 0.07rem; }
  .choice { gap: 0.65rem; }
  .choice h2 { flex: 1; min-height: auto; font-size: 1rem; font-weight: 656; }
  .availability { color: var(--muted); font-size: 0.8125rem; margin: 0 0 0.7rem; }
  .extras { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; border-top: var(--hair) solid var(--line); }
  .extras a { width: auto; font-size: 0.85rem; gap: 0.25rem; }
  @media (max-height: 52rem) {
    .book:not(.compact) :is(.games, .resume) { margin-top: 0.5rem; }
    .book:not(.compact) :is(.games, .resume) h2 { min-height: 2.875rem; }
    .book:not(.compact) :is(.recent, .resume a) { padding-block: 0.625rem; }
  }
  .compact {
    --book-gutter: min(1rem, 4.1vw); --book-gap: 1rem; --book-head: max(2.875rem, 46px);
    height: var(--visible-height, 100dvh); min-height: calc(20rem + var(--inset-t) + var(--inset-b));
    max-width: 65rem; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr);
    padding-top: var(--inset-t);
  }
  .compact nav { overflow: visible; padding: 0; }
  .mast { display: flex; align-items: center; min-height: var(--book-head); border-bottom: 2px solid var(--accent); }
  .mast .menu-toggle {
    margin: 0 auto 0 -0.62rem; padding: 0 0.62rem; gap: 0.65rem; letter-spacing: -0.052em;
    font-weight: 822; font-size: min(1.25rem, 5.15vw); line-height: 1;
  }
  .mast .library {
    padding: 0 0.4rem; color: var(--accent); font-weight: 674; font-size: 0.9375rem;
    letter-spacing: -0.032em; justify-content: center; min-width: var(--tap);
  }
  .mast:has(.library) .menu-toggle {
    gap: 0.52rem; font-size: min(1.18rem, 4.65vw); font-weight: 805; padding-right: 0.2rem;
  }
  @media (max-width: 23.4em) {
    .mast:has(.library) .menu-toggle { min-width: var(--tap); }
    .mast:has(.library) .menu-toggle .brand { display: none; }
  }
  .status { color: var(--muted); font-weight: 530; font-size: 0.79rem; text-align: right; }
  .lost { background: var(--branch); height: 0.5rem; width: 0.5rem; border-radius: 50%; }
  dialog {
    position: fixed; inset: 0; width: 100%; max-width: 34rem; height: 100dvh; max-height: var(--visible-height, 100dvh);
    margin: 0 auto; padding: var(--inset-t) calc(var(--book-gutter) + var(--inset-r)) var(--inset-b) calc(var(--book-gutter) + var(--inset-l));
    color: var(--text); background: var(--bg); border: 0; overscroll-behavior: contain;
  }
  dialog::backdrop { background: rgb(7 16 34 / 42%); }
  dialog .mast { position: sticky; top: 0; background: var(--bg); z-index: 1; }
  .compact .examples > div { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .compact .examples a { padding-inline: 0.56rem; gap: 0.55rem; min-height: var(--tap); }
  .compact :is(.examples, .games, .resume, ul) { border-bottom: 1px solid var(--accent); }
  .compact :is(.examples h2, .games h2, .resume h2) { font-size: 1.14rem; border-bottom: var(--hair) solid var(--line); }
  .compact .games, .compact .resume { margin: 0; }
  .compact .games h2 a { color: var(--accent); font-weight: 652; font-size: 0.9rem; }
  .compact .recent, .compact .resume a { padding: 0.55rem 0; }
  .compact .recent > span { display: flex; flex-wrap: wrap; align-items: baseline; flex: 1; gap: 0.2rem 0.5rem; justify-content: space-between; }
  .compact .opponent { margin: 0; }
  .compact .extras a { font-size: 0.935rem; }
  .tools { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0 0.65rem; padding-block: 0.6rem; }
  .tools a, .tools button { gap: 0.37rem; font-weight: 643; font-size: 0.93rem; }
  @media (max-width: 22em) {
    .mast .menu-toggle { gap: 0.32rem; padding-right: 0.1rem; }
    .compact .examples a { padding-inline: 0.22rem; font-size: 0.92rem; }
    .compact .examples a :global(svg) { display: none; }
    .tools { display: grid; grid-template-columns: repeat(2, 1fr); }
    .tools a, .tools button { justify-content: start; }
  }
</style>
