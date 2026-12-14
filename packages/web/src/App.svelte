<script lang="ts">
  import { api } from './lib/api.svelte.ts';
  import { lessonCatalogue } from './lib/content.ts';
  import { pageTitle } from './lib/page-title.svelte.ts';
  import { phone } from './lib/phone.svelte.ts';
  import { onPhoneOrTablet } from './lib/this-device.ts';
  import { profile } from './lib/profile.svelte.ts';
  import { router } from './lib/router.svelte.ts';
  import StudyIcon from './components/StudyIcon.svelte';
  import SecondLook from './screens/SecondLook.svelte';
  import Pair from './screens/Pair.svelte';
  import Menu from './screens/Menu.svelte';
  import BoardScreen from './screens/BoardScreen.svelte';
  import FirstRun from './screens/FirstRun.svelte';
  import Profile from './screens/Profile.svelte';
  import Settings from './screens/Settings.svelte';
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

  const links = [
    { name: 'board', label: 'Board' },
    { name: 'profile', label: 'Player Profile' },
    { name: 'settings', label: 'Settings' },
  ] as const;
  const activities = [
    { name: 'learn', label: 'Learn', icon: 'book' },
    { name: 'engine-game', label: 'Play a game', icon: 'play' },
    { name: 'games', label: 'Review your games', icon: 'review' },
  ] as const;
  let navigation: HTMLDialogElement;
  let menuButton: HTMLButtonElement;

  // Also close on browser Back or a rotation that restores the desktop shortcuts.
  $effect(() => {
    void router.route;
    navigation?.close();
  });
  function closeWideMenu(): void {
    if (navigation?.open && !menuButton?.getClientRects().length) navigation.close();
  }

  // A virtual keyboard can cover part of 100dvh. Leave pinch zoom to the browser.
  $effect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const size = () => {
      const root = document.documentElement.style;
      if (viewport.scale === 1) root.setProperty('--visible-height', Math.round(viewport.height) + 'px');
      else root.removeProperty('--visible-height');
    };
    size();
    viewport.addEventListener('resize', size);
    return () => viewport.removeEventListener('resize', size);
  });

  const connection = $derived(api.state === 'online' ? 'Desktop connected' : api.state === 'offline' ? 'Desktop offline' : api.state === 'unpaired' ? 'Not paired' : 'Connecting…');
  const route = $derived(router.route);
  const needsFirstRun = $derived(profile.loaded && profile.profile !== null && !profile.profile.onboarded);

  /** Each screen's name in the page title, so tabs, history and screen readers tell them apart. */
  const TITLES: Record<string, string> = {
    'first-run': 'Welcome',
    book: 'Decision Book',
    board: 'Board',
    profile: 'Player Profile',
    settings: 'Settings',
    learn: 'Learn',
    plan: 'Test a plan',
    'same-move': 'Would you still play it?',
    'change-one-clue': 'Change one clue',
    'move-order': 'Move order',
    lessons: 'Lessons',
    lesson: 'Lesson',
    'play-out': 'Play it out',
    puzzles: 'Puzzles',
    games: 'Your games',
    'second-look': 'Second look',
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

<svelte:window onresize={closeWideMenu} />

{#snippet wordmark()}
  <a href="#/" class="brand" aria-label="OpenChessCoach" onclick={() => navigation?.close()}>
    <svg class="mark" viewBox="0 0 180 180" aria-hidden="true" fill="currentColor" width="32" height="32">
      <path fill-rule="evenodd" d="M26 86 17 69l36-45 1-21 23 17C139 12 164 75 156 141h-14c7-54-10-94-52-104 35 20 46 53 35 104H43c1-30 46-42 43-76L47 92 26 86ZM68 46a5 5 0 1 0-10 0 5 5 0 1 0 10 0Z" />
      <path d="M39 149h109l11 19H28l11-19Z" />
    </svg>
    <span class="name">OpenChessCoach</span>
  </a>
{/snippet}
{#snippet shortcuts()}
  {#each links as link (link.name)}
    <a href={`#/${link.name}`} aria-label={link.label} title={link.label} aria-current={route.name === link.name ? 'page' : undefined} onclick={() => navigation?.close()}>
      <StudyIcon name={link.name} size={20} />
      <span>{link.label}</span>
    </a>
  {/each}
{/snippet}

<header class="top">
  <div class="bar">
    {@render wordmark()}
    {#if api.state !== 'unpaired' && !needsFirstRun}
      <nav class="activities" aria-label="Activities">
        <a href="#/book" aria-current={['', 'book', 'menu'].includes(route.name) ? 'page' : undefined}>
          <StudyIcon name="book" size={18} />Decision Book
        </a>
        {#each activities as link (link.name)}
          {@const current = route.name === link.name
            || (link.name === 'games' && ['review', 'second-look'].includes(route.name))
            || (link.name === 'learn' && ['lessons', 'lesson', 'puzzles', 'play-out', 'move-order', 'same-move', 'change-one-clue', 'plan'].includes(route.name))}
          <a href={`#/${link.name}`} aria-current={current ? 'page' : undefined}>
            <StudyIcon name={link.icon} size={18} />
            {link.name === 'games' ? 'Games' : link.name === 'learn' ? 'Learn' : 'Play'}
          </a>
        {/each}
      </nav>
    {/if}
    <span class="conn {api.state}" role="status" aria-label="Connection" title={connection}>
      <span class="conn-text">{connection}</span>
    </span>
    {#if api.state !== 'unpaired'}
      <nav aria-label="Shortcuts">{@render shortcuts()}</nav>
    {/if}
  </div>

  <!-- Phone board screens trade the shortcut row for a single button. The native dialog keeps
       Tab on the links, Escape returns to the button and the pieces behind it stay put. -->
  <button class="open-menu" type="button" aria-label="Navigation" title="Navigation" aria-haspopup="dialog"
    bind:this={menuButton} onclick={() => navigation.showModal()}>
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
    {#if api.state === 'offline'}<span class="offline-dot"></span>{/if}
  </button>
  <span class="visually-hidden compact-status" role="status" aria-label="Connection">{connection}</span>
  <dialog aria-label="Navigation" closedby="any" bind:this={navigation}>
    <div class="menu-brand">
      <button type="button" aria-label="Close navigation" onclick={() => navigation.close()}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="m5 5 14 14M5 19 19 5" />
        </svg>
      </button>
      {@render wordmark()}
      <span class="conn {api.state}">{connection}</span>
    </div>
    <nav aria-label="Activities">
      {#each activities as item (item.name)}
        <a href={`#/${item.name}`} onclick={() => navigation.close()}>
          <StudyIcon name={item.icon} size={20} />{item.label}
        </a>
      {/each}
    </nav>
    <nav aria-label="Shortcuts">{@render shortcuts()}</nav>
  </dialog>
</header>

{#if engineStatus.error}<p class="engine-error error" role="alert">{engineStatus.error}</p>{/if}

<main>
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
    <Learn />
  {:else if route.name === 'plan'}
    <TestPlan />
  {:else if route.name === 'same-move'}
    <SameMove />
  {:else if route.name === 'change-one-clue'}
    <ChangeOneClue />
  {:else if route.name === 'move-order'}
    <MoveOrder />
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
  {:else if route.name === 'second-look'}
    <SecondLook />
  {:else if route.name === 'review'}
    {#key route.params[0]}<Review gameId={Number(route.params[0])} />{/key}
  {:else if route.name === 'engine-game'}
    <EngineGame />
  {:else}
    <Menu />
  {/if}
</main>

<style>
  .top {
    height: var(--app-head);
    padding: var(--inset-t) var(--inset-r) 0 var(--inset-l);
    background: var(--bg);
    border-bottom: 1px solid var(--text);
  }
  .bar {
    container: shortcuts / inline-size;
    display: flex;
    align-items: center;
    height: 100%;
    gap: 1rem;
    max-width: calc(var(--page) + 2 * var(--gutter));
    margin-inline: auto;
    padding-inline: var(--gutter);
  }
  .engine-error { margin: 0; padding: 0.5rem var(--gutter); border-bottom: 1px solid var(--line); }
  .brand, nav a {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: var(--tap);
    text-decoration: none;
    color: var(--text);
    border-radius: var(--control);
  }
  .brand { margin-right: auto; min-width: 0; font: bold 1.45rem/1.1 var(--title); letter-spacing: -0.04em; }
  .mark { width: 1.9rem; height: auto; color: var(--accent); flex: none; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .conn { display: flex; align-items: center; gap: 0.45rem; color: var(--muted); font-size: 0.8rem; white-space: nowrap; }
  .conn::before { content: ''; background: currentColor; width: 0.5rem; height: 0.5rem; border-radius: 50%; }
  .conn.online::before { background: var(--accent); }
  .conn.offline::before { background: var(--gold); }
  .conn.unpaired::before { background: var(--danger); }
  nav { display: flex; align-items: center; gap: 0.5rem; margin-right: -0.65rem; }
  nav a { min-width: var(--tap); justify-content: center; padding-inline: 0.65rem; font-weight: 600; font-size: 0.9rem; }
  nav a[aria-current='page'], nav a:hover { background: var(--soft); color: var(--accent); }
  .bar nav a[aria-current='page'] {
    box-shadow: inset 0 -2px var(--accent); color: var(--accent); background: none; border-radius: 0;
  }
  :global(#app:has(.screen:is(.menu, .learn, .games))) .bar { --page: 70rem; }
  .activities { display: none; }
  @media (min-width: 65em) and (min-height: 560px) {
    .activities { display: flex; margin-right: auto; gap: 0.25rem; }
    .bar:has(.activities) .brand { margin-right: 0.2rem; }
    .bar nav { gap: 0.2rem; }
    .bar nav a { font-size: 0.825rem; padding-inline: 0.55rem; }
    .bar .brand { font-size: 1.35rem; }
    .bar .conn { font-size: 0.775rem; }
  }
  @container shortcuts (max-width: 63rem) {
    .bar nav[aria-label='Shortcuts'] a span { display: none; }
  }
  @container shortcuts (max-width: 48rem) {
    .bar .activities { display: none; }
    .bar:has(.activities) .brand { margin-right: auto; }
  }
  @media (max-width: 900px) {
    nav { gap: 0; }
    .bar nav a span { display: none; }
  }
  @media (max-width: 560px) {
    .bar { gap: 0.45rem; }
    .brand { font-size: 1.18rem; gap: 0.35rem; }
    .mark { width: 1.5rem; }
    .conn-text { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
  }
  @media (max-width: 360px) {
    .bar { padding-inline: 0.75rem; gap: 0.25rem; }
    .mark { display: none; }
    .brand { font-size: 1.1rem; }
  }
  @container shortcuts (max-width: 20rem) {
    .bar .mark { display: none; }
    .bar .brand { font-size: 1.05rem; }
    .bar nav { margin-right: -0.5rem; }
    .bar nav a { padding: 0; }
  }
  @container shortcuts (max-width: 15rem) {
    .bar .brand { font-size: 1rem; }
  }
  @container shortcuts (max-width: 14rem) {
    .bar .name { display: none; }
    .bar .mark { display: block; }
    .bar .brand { min-width: var(--tap); }
  }
  .open-menu, .compact-status { display: none; }
  dialog {
    position: fixed;
    inset: 0 0 auto;
    margin: 0 auto;
    border: 0;
    border-radius: 0 0 var(--radius) var(--radius);
    width: 100%;
    max-width: 36rem;
    max-height: calc(100dvh - 1.5rem);
    overflow-y: auto;
    padding: var(--inset-t) calc(var(--inset-r) + 1rem) 0.5rem calc(var(--inset-l) + 1rem);
    color: var(--text);
    background: var(--panel);
  }
  dialog::backdrop { background: rgb(5 29 24 / 50%); }
  dialog nav { flex-direction: column; align-items: stretch; margin: 0; gap: 0; border-top: var(--hair) solid var(--line); padding-block: 0.35rem; }
  dialog nav a { justify-content: flex-start; gap: 1rem; font-size: 1rem; padding-left: 0; }
  .menu-brand { display: flex; align-items: center; flex-wrap: wrap; padding-block: 0.4rem; gap: 0 0.4rem; }
  .menu-brand button, .open-menu { align-items: center; justify-content: center; width: var(--tap); height: var(--tap); padding: 0; }
  .menu-brand button { display: inline-flex; color: var(--text); margin-left: -0.6rem; background: none; }
  .menu-brand .conn { padding-block: 0.25rem; }

  :global(#app:has(.board-screen > .board-layout)) .top { border-width: min(1px, var(--app-head) - var(--inset-t)); }
  :global(#app:has(.board-screen > .board-layout)) .bar {
    max-width: var(--screen-max);
    padding-inline: var(--board-pad);
  }
  :global(#app:has(.board-screen.analysis)) .bar {
    max-width: 1680px;
    padding-inline: clamp(1rem, 1.5vw, 1.5rem);
  }
  dialog { --focus: var(--accent); }
  @media (max-width: 820px), (max-height: 559px) {
    :global(#app:has(.board-screen > .board-layout)) .bar { display: none; }
    :global(#app:has(.board-screen > .board-layout)) .compact-status { display: block; }
    :global(#app:has(.board-screen > .board-layout)) .open-menu {
      position: absolute;
      display: inline-flex;
      z-index: 3;
      left: var(--inset-l);
      top: var(--inset-t);
      background: transparent;
      color: var(--text);
      outline-offset: -4px;
    }
    .offline-dot { width: 0.55rem; height: 0.55rem; border-radius: 50%; background: var(--branch); position: absolute; top: 0.4rem; right: 0.35rem; }
  }
  .top { border-color: var(--accent); }
  .mark { display: none; }
  .brand { font-weight: 822; letter-spacing: -0.054em; }
  @media (min-width: 65em) and (min-height: 560px) {
    .bar nav a { font-size: 0.9125rem; min-height: calc(var(--app-head) - var(--inset-t) - 2px); }
    .bar .brand { font-size: 1.48rem; }
    .bar .conn-text { position: absolute; clip-path: inset(50%); height: 1px; width: 1px; }
    .conn.online::before { display: none; }
    :global(#app:has(.book)) .bar {
      max-width: 98rem;
      padding-inline: clamp(1rem, 1.72vw, 1.75rem);
    }
    .bar nav a[aria-current='page'] { box-shadow: inset 0 -4px var(--accent); }
  }
  :global(#app:has(.book.compact)) .top { display: none; }
</style>
