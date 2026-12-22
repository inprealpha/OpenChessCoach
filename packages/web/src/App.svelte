<script lang="ts">
  import { api } from './lib/api.svelte.ts';
  import { lessonCatalogue } from './lib/content.ts';
  import { pageTitle } from './lib/page-title.svelte.ts';
  import { phone } from './lib/phone.svelte.ts';
  import { onPhoneOrTablet } from './lib/this-device.ts';
  import { profile } from './lib/profile.svelte.ts';
  import { router } from './lib/router.svelte.ts';
  import SecondLook from './screens/SecondLook.svelte';
  import SecondChances from './screens/SecondChances.svelte';
  import Pair from './screens/Pair.svelte';
  import Piece from './components/Piece.svelte';
  import Menu from './screens/Menu.svelte';
  import BoardScreen from './screens/BoardScreen.svelte';
  import FirstRun from './screens/FirstRun.svelte';
  import Profile from './screens/Profile.svelte';
  import Settings from './screens/Settings.svelte';
  import ReadTheReply from './reply/ReadTheReply.svelte';
  import TestMyReasoning from './reasoning/TestMyReasoning.svelte';
  import Learn from './screens/Learn.svelte';
  import SameMove from './screens/SameMove.svelte';
  import ChangeOneClue from './screens/ChangeOneClue.svelte';
  import MoveOrder from './screens/MoveOrder.svelte';
  import Lessons from './screens/Lessons.svelte';
  import Lesson from './screens/Lesson.svelte';
  import Puzzles from './screens/Puzzles.svelte';
  import Games from './screens/Games.svelte';
  import TestPlan from './screens/TestPlan.svelte';
  import Review from './screens/Review.svelte';
  import ReviewReturn from './components/ReviewReturn.svelte';
  import { Visit } from './lib/visit.svelte.ts';
  import EngineGame from './screens/EngineGame.svelte';
  import PlayOut from './screens/PlayOut.svelte';
  import { syncOfflineGames } from './lib/offline.ts';
  import { syncLessonProgress } from './lib/lesson-progress.svelte.ts';
  import { engineStatus } from './lib/engine/engine.svelte.ts';

  $effect(() => {
    void api.reconnects;
    if (api.state === 'online') {
      void profile.load();
      void syncOfflineGames();
      void syncLessonProgress();
    } else if (api.state === 'offline' && !profile.loaded) void profile.load();
  });

  // A desktop browser asks the Player to pair their phone; a pairing reset unpairs it and makes a new
  // QR code. When a device pairs, the event says whether it was the phone (lib/phone.svelte.ts).
  $effect(() => {
    void api.reconnects;
    void api.pairingResets;
    if (api.state === 'online' && !onPhoneOrTablet) void phone.load();
  });

  let menuOpen = $state(false);
  let navigation: HTMLElement;
  let menuButton: HTMLButtonElement;
  function closeMenu(): void {
    menuOpen = false;
  }

  $effect(() => {
    void router.route;
    closeMenu();
  });

  function outside(event: Event): void {
    if (menuOpen && !navigation.contains(event.target as Node) && !menuButton.contains(event.target as Node)) menuOpen = false;
  }

  function escape(event: KeyboardEvent): void {
    if (menuOpen && event.key === 'Escape') {
      menuOpen = false;
      menuButton.focus();
    }
  }

  // Safari resizes the visual viewport, not dvh, when the keyboard opens.
  $effect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => {
      const root = document.documentElement;
      if (viewport.scale === 1 && viewport.height < root.clientHeight - 100) {
        root.style.setProperty('--visible-height', `${viewport.height}px`);
      } else root.style.removeProperty('--visible-height');
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => viewport.removeEventListener('resize', resize);
  });

  const route = $derived(router.route);
  // A utility opened directly from the game can take the Player back to it.
  // Keep the Review state, never a second live board with keyboard handlers.
  let activeReview = $state<ReturnType<typeof Review>>();
  const trip = new Visit<string>('away', true);
  const exit = $derived(route.name === '' || route.name === 'games' || route.name === 'review' || api.state === 'unpaired');
  const away = $derived(exit ? undefined : trip.shown);
  const reviewId = $derived(route.name === 'review' ? route.params[0] : away);
  $effect(() => {
    if (exit && trip.shown) trip.forget();
  });

  function utility(e: MouseEvent, from?: Visit<unknown>): void {
    if (e.defaultPrevented || e.button || e.metaKey || e.altKey || e.shiftKey || e.ctrlKey) return;
    const href = (e.currentTarget as HTMLAnchorElement).getAttribute('href');
    if (!reviewId || !href || !/^#\/(board|settings|profile|learn)$/.test(href)) return;
    e.preventDefault();
    if (from) {
      // A question already owns the step above the Review. Use that
      // step for the utility so both kinds of Back still reach the game.
      trip.takeOver(from, reviewId);
      router.replace(href.slice(2));
    } else trip.open(reviewId, href);
  }
  const needsFirstRun = $derived(profile.loaded && profile.profile !== null && !profile.profile.onboarded);

  /** Each screen's name in the page title, so tabs, history and screen readers tell them apart. */
  const TITLES: Record<string, string> = {
    'first-run': 'Welcome',
    board: 'Board',
    profile: 'Player Profile',
    settings: 'Settings',
    learn: 'Learn',
    'opening-switch': 'Opening switch',
    plan: 'Test a plan',
    'same-move': 'Would you still play it?',
    'read-the-reply': 'Read the reply',
    'test-my-reasoning': 'Test my reasoning',
    'change-one-clue': 'Change one clue',
    'move-order': 'Move order',
    lessons: 'Lessons',
    lesson: 'Lesson',
    'play-out': 'Play it out',
    puzzles: 'Puzzles',
    games: 'Your games',
    'second-look': 'Second look',
    'second-chances': 'Second chances',
    review: 'Review',
    'engine-game': 'Engine Game',
  };
  /** The screen's name, or what it shows: "Lesson: Italian Game", or a Review's game (`titleFrom`). */
  function screenTitle(): string | undefined {
    if (api.state === 'unpaired') return 'Pair this device';
    if (needsFirstRun && route.name === '') return TITLES['first-run'];
    if (pageTitle.text) return pageTitle.text;
    // Own names only: `#/constructor` must not find Object's.
    const name = Object.hasOwn(TITLES, route.name) ? TITLES[route.name] : undefined;
    const lesson = (route.name === 'lesson' || route.name === 'puzzles') && lessonCatalogue.find((l) => l.id === route.params[0]);
    return lesson ? `${name}: ${lesson.name}` : name;
  }
  $effect(() => {
    const name = screenTitle();
    document.title = name ? `${name} · OpenChessCoach` : 'OpenChessCoach';
  });
</script>

<svelte:window onpointerdown={outside} onfocusin={outside} onkeydown={escape} />
<button class="navigation" type="button" aria-label="Navigation" aria-expanded={menuOpen} aria-controls="navigation"
  bind:this={menuButton} onclick={() => (menuOpen = !menuOpen)}>
  <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
    <path d={menuOpen ? 'M5 5l14 14M19 5L5 19' : 'M3 5h18M3 12h18M3 19h18'} />
  </svg>
</button>
<header id="navigation" class="top" class:visiting={!!away} class:open={menuOpen} bind:this={navigation}>
  {#if away && api.state !== 'unpaired'}
    <ReviewReturn onback={() => trip.close()} />
  {:else}
    <a href="#/" class="brand" onclick={closeMenu}><span><Piece role="rook" /></span>OpenChessCoach</a>
  {/if}
  <div class="end">
    <span class="conn {api.state}" role="status" aria-label="Connection">
      <span class="conn-text">{#if api.state === 'online'}Desktop connected{:else if api.state === 'offline'}Desktop offline{:else if api.state === 'unpaired'}Not paired{:else}Connecting…{/if}</span>
    </span>
    {#if api.state !== 'unpaired'}
      <!-- The Board, Settings and the Player Profile, on every screen once the device is paired. -->
      <a href="#/board" class="icon" onclick={closeMenu} aria-label="Board" title="Board" aria-current={route.name === 'board' ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
          <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
          <path d="M3.5 12h17M12 3.5v17" />
          <path d="M3.5 3.5h8.5v8.5H3.5zM12 12h8.5v8.5H12z" fill="currentColor" stroke="none" opacity="0.35" />
        </svg>
        <span class="destination">Board</span>
      </a>
      <a href="#/profile" class="icon" onclick={closeMenu} aria-label="Player Profile" title="Player Profile" aria-current={route.name === 'profile' ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5" />
        </svg>
        <span class="destination">Player Profile</span>
      </a>
      <a href="#/settings" class="icon" onclick={closeMenu} aria-label="Settings" title="Settings" aria-current={route.name === 'settings' ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
        <span class="destination">Settings</span>
      </a>
    {/if}
  </div>
</header>

{#if engineStatus.error}<p class="engine-error error" role="alert">{engineStatus.error}</p>{/if}

<main>
  {#if reviewId && api.state !== 'unpaired' && api.state !== 'starting'}
    {#key reviewId}
      <Review bind:this={activeReview} gameId={Number(reviewId)} onutility={utility} paused={!!away} />
    {/key}
  {/if}
  {#if api.state === 'unpaired'}
    <Pair />
  {:else if api.state === 'starting'}
    <p class="screen muted">Connecting to your desktop…</p>
  {:else if route.name === 'first-run' || (needsFirstRun && route.name === '')}
    <FirstRun />
  {:else if route.name === 'board'}
    <BoardScreen fen={route.query.fen} />
  {:else if route.name === 'profile'}
    <Profile />
  {:else if route.name === 'settings'}
    <Settings />
  {:else if route.name === 'learn'}
    <Learn findInGame={away && activeReview ? activeReview.findInGame : undefined}
      currentDecision={away && activeReview ? activeReview.currentDecision : undefined} onreview={away ? () => trip.close() : undefined} />
  {:else if route.name === 'opening-switch'}
    {#await import('./switch/OpeningSwitch.svelte')}
      <p class="screen">Opening the positions…</p>
    {:then page}
      <page.default onreview={away ? () => trip.close() : undefined} />
    {:catch}
      <p class="screen">The positions couldn’t load. <a href="#/learn">Back to Learn</a></p>
    {/await}
  {:else if route.name === 'plan'}
    <TestPlan />
  {:else if route.name === 'same-move'}
    <SameMove />
  {:else if route.name === 'change-one-clue'}
    <ChangeOneClue />
  {:else if route.name === 'move-order'}
    <MoveOrder />
  {:else if route.name === 'read-the-reply'}
    <ReadTheReply onreview={away ? () => trip.close() : undefined} />
  {:else if route.name === 'test-my-reasoning'}
    <TestMyReasoning onback={away ? () => trip.close() : undefined} />
  {:else if route.name === 'lessons'}
    <Lessons />
  {:else if route.name === 'lesson'}
    {#key route.params[0]}<Lesson lessonId={route.params[0] ?? ''} />{/key}
  {:else if route.name === 'play-out'}
    {#key route.params[0]}<PlayOut lessonId={route.params[0] ?? ''} />{/key}
  {:else if route.name === 'puzzles'}
    {#key route.params.join('/')}<Puzzles opening={route.params[0]} />{/key}
  {:else if route.name === 'games'}
    {#key route.params[0]}<Games startImport={route.params[0] === 'import'} />{/key}
  {:else if route.name === 'second-chances'}
    <SecondChances />
  {:else if route.name === 'second-look'}
    <SecondLook />
  {:else if route.name === 'review'}
    <!-- The Review above stays mounted during a trip to a utility. -->
  {:else if route.name === 'engine-game'}
    <EngineGame />
  {:else}
    <Menu />
  {/if}
</main>

<style>
  /* Hide the app header only once the screen's own navigation is available. */
  :global(body:has(.folio, .timing, .os, .reasoning, .reply-root, .board-screen .review-return)) .top { display: none; }
  .top {
    height: var(--app-head);
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.5rem 0.9rem;
    gap: 0.5rem;
    border-bottom: 1px solid var(--text);
    background: var(--bg);
  }
  /* History can restore a list with its first rows already above the
     screen. Keep the way back visible without covering a focused row. */
  .top.visiting { position: sticky; top: var(--safe-top); z-index: 5; }
  .visiting::before {
    content: ''; position: absolute; inset: calc(-1 * var(--safe-top)) 0 100%;
    background: var(--bg); pointer-events: none;
  }
  :global(html:has(.top.visiting)) { scroll-padding-top: calc(var(--safe-top) + var(--app-head)); }
  .engine-error { margin: 0; padding: 0.5rem 0.9rem; border-bottom: 1px solid var(--line); }
  .brand { display: flex; align-items: center; gap: 5px; font-size: 19px; font-weight: 760; letter-spacing: -.055em; text-decoration: none; color: var(--text); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .brand span { width: 29px; height: 29px; flex: none; }
  .end { display: flex; flex-shrink: 0; align-items: center; gap: 0.35rem; }
  .conn { font-size: 0.8rem; color: var(--muted); margin-right: 0.4rem; white-space: nowrap; }
  /* On a phone the dot alone says it; the words stay for screen readers. With the words, the three
     icons no longer fit beside the name below about 440 px, and the page would pan sideways. */
  @media (max-width: 560px) {
    .conn-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  }
  .icon { display: inline-flex; padding: 0.45rem; border-radius: 7px; color: var(--text); }
  @media (max-width: 820px) { .icon { min-width: var(--tap); min-height: var(--tap); align-items: center; justify-content: center; } }
  /* Three 44 px icons still fit a 320 px phone beside the name. */
  @media (max-width: 360px) { .top { padding-inline: 0.5rem; } .end { gap: 0; } .conn { margin-right: 0; } .brand { font-size: 15px; gap: 2px; } .brand span { width: 20px; height: 20px; } }
  @media (min-width: 361px) and (max-width: 455px) {
    .top { padding-inline: 12px 6px; gap: 5px; }
    .brand { font-size: 18px; }
    .brand span { width: 25px; height: 25px; }
    .end { gap: 2px; }
  }
  .icon:hover, .icon[aria-current='page'] { color: var(--accent); background: var(--bg); }
  .conn.online::before { content: '● '; color: #2e9b47; }
  .conn.offline::before { content: '● '; color: #c27c00; }
  .conn.unpaired::before { content: '● '; color: #a12020; }
  .navigation, .destination { display: none; }
  @media (max-width: 820px) {
    .brand { display: flex; align-items: center; min-height: var(--tap); }
    :global(body:has(.board-screen > .board-layout):not(:has(.board-screen .review-return))) .navigation {
      display: grid; place-items: center; width: var(--tap); height: var(--app-head);
      position: absolute; inset: env(safe-area-inset-top) auto auto env(safe-area-inset-left); z-index: 10;
      background: transparent; color: var(--text); padding: 0;
    }
    :global(body:has(.board-screen > .board-layout)) .top {
      position: absolute; inset: calc(var(--app-head) + env(safe-area-inset-top)) env(safe-area-inset-right) auto env(safe-area-inset-left); z-index: 30;
      box-shadow: 0 6px 12px rgb(0 0 0 / 12%);
    }
    :global(body:has(.board-screen > .board-layout)) .top.open {
      height: auto; display: grid; grid-template-columns: 1fr auto; gap: 0.25rem;
      padding-block: 0.25rem 0.75rem; border-radius: 0 0 14px 14px;
    }
    .navigation:has(+ .top.visiting) { margin-left: var(--tap); }
    .top.visiting ~ :global(main .board-free .frame-head) { padding-left: calc(2 * var(--tap)); }
    /* A trip from Review keeps its return target on the left. */
    :global(body:has(.board-screen > .board-layout)) .top.visiting :global(.review-return) {
      position: absolute; left: 0; bottom: 100%; visibility: visible;
      width: var(--tap); justify-content: center; padding: 0; font-size: 0;
    }
    .top.open .end { display: contents; }
    .top.open .conn { grid-area: 1 / 2; margin: 0; }
    .top.open .conn-text { position: static; clip: auto; }
    .top.open .icon { grid-column: 1 / -1; justify-content: flex-start; gap: 0.8rem; text-decoration: none; color: var(--text); }
    .top.open .destination { display: inline; }
    :global(body:has(.board-screen > .board-layout)) .top:not(.open) { visibility: hidden; }
    :global(body:has(.board-screen > .board-layout)) .top:not(.open):not(.visiting) .conn {
      position: absolute; visibility: visible; pointer-events: none;
      left: 1.85rem; bottom: calc(100% + 1.6rem); font-size: 0.65rem;
    }
    :global(body:has(.board-screen > .board-layout)) .top:not(.open) .conn-text {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0);
    }
  }
</style>
