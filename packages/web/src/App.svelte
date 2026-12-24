<script lang="ts">
  import { untrack } from 'svelte';
  import { api } from './lib/api.svelte.ts';
  import { lessonCatalogue } from './lib/content.ts';
  import { pageTitle } from './lib/page-title.svelte.ts';
  import { phone } from './lib/phone.svelte.ts';
  import { playOnFrom } from './lib/play-on.ts';
  import { onPhoneOrTablet } from './lib/this-device.ts';
  import { profile } from './lib/profile.svelte.ts';
  import { router } from './lib/router.svelte.ts';
  import { focusScreen, keepPlace } from './lib/screen-focus.ts';
  import SecondChances from './screens/SecondChances.svelte';
  import Pair from './screens/Pair.svelte';
  import Piece from './components/Piece.svelte';
  import Places from './components/Places.svelte';
  import Icon from './score/Icon.svelte';
  import Menu from './screens/Menu.svelte';
  import BoardScreen from './screens/BoardScreen.svelte';
  import FirstRun from './screens/FirstRun.svelte';
  import Profile from './screens/Profile.svelte';
  import Settings from './screens/Settings.svelte';
  import Lessons from './screens/Lessons.svelte';
  import Lesson from './screens/Lesson.svelte';
  import Puzzles from './screens/Puzzles.svelte';
  import Games from './screens/Games.svelte';
  import Review from './screens/Review.svelte';
  import ReviewReturn from './components/ReviewReturn.svelte';
  import { Visit } from './lib/visit.svelte.ts';
  import { away as visit } from './lib/away.svelte.ts';
  import EngineGame from './screens/EngineGame.svelte';
  import PlayOut from './screens/PlayOut.svelte';
  import { newGames } from './lib/new-games.svelte.ts';
  import { syncOfflineGames } from './lib/offline.ts';
  import { isScreen } from '@chess-coach/shared/usage';
  import { usage } from './lib/usage.svelte.ts';
  import { syncChances } from './lib/kept-chances.svelte.ts';
  import { syncLessonProgress } from './lib/lesson-progress.svelte.ts';
  import { syncPuzzleProgress } from './lib/puzzle-progress.ts';
  import { engineStatus, retryEngine } from './lib/engine/engine.svelte.ts';

  let noticeHeight = $state(0);

  $effect(() => {
    void api.reconnects;
    if (api.state === 'online') {
      retryEngine();
      void usage.load();
      void syncOfflineGames();
      void syncLessonProgress();
      void syncChances();
    } else if (api.state === 'offline' && !profile.loaded) void profile.load();
  });

  $effect(() => {
    void api.changes;
    if (api.state !== 'online') return;
    // First run has saved its answers before its last step, and leads on by itself.
    if (!untrack(() => needsFirstRun)) void profile.load();
    void syncPuzzleProgress();
  });

  // Opening the app, or linking an account in it, brings in the games played on the site since.
  const account = $derived(profile.profile?.ratingSource);
  const linked = $derived(account ? `${account.site}:${account.username}` : '');
  $effect(() => {
    void api.reconnects;
    if (api.state === 'online' && linked) void newGames.look();
  });

  // A desktop browser asks the Player to pair their phone; a pairing reset unpairs it and makes a new
  // QR code. When a device pairs, the event says whether it was the phone (lib/phone.svelte.ts).
  $effect(() => {
    void api.reconnects;
    void api.pairingResets;
    if (api.state === 'online' && !onPhoneOrTablet) void phone.load();
  });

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
  const trip = new Visit<string>('away', true);
  const exit = $derived(route.name === '' || route.name === 'games' || route.name === 'review' || api.state === 'unpaired');
  const away = $derived(exit ? undefined : trip.shown);
  $effect(() => {
    visit.back = away && api.state !== 'unpaired' ? () => trip.close() : undefined;
  });
  const reviewId = $derived(route.name === 'review' ? route.params[0] : away);
  $effect(() => {
    if (exit && trip.shown) trip.forget();
  });

  function utility(e: MouseEvent, from?: Visit<unknown>): void {
    if (e.defaultPrevented || e.button || e.metaKey || e.altKey || e.shiftKey || e.ctrlKey) return;
    const href = (e.currentTarget as HTMLAnchorElement).getAttribute('href');
    if (!reviewId || !href || !/^#\/(board|settings|profile|second-chances|lessons|puzzles)$/.test(href)) return;
    e.preventDefault();
    if (from) {
      // A question already owns the step above the Review. Use that
      // step for the utility so both kinds of Back still reach the game.
      trip.takeOver(from, reviewId);
      router.replace(href.slice(2));
    } else trip.open(reviewId, href);
  }
  let main = $state<HTMLElement>();
  const address = $derived([route.name, ...route.params].join('/'));
  let opened: string | undefined;
  // The page's first screen keeps the browser's own start, and so does the same screen with another query.
  $effect(() => {
    const from = opened;
    opened = address;
    if (main && from !== undefined && from !== address) return focusScreen(main);
  });
  // The other board screens put the focus on their own next step.
  $effect(() => (main && reviewId && !away ? keepPlace(main) : undefined));
  const needsFirstRun = $derived(profile.loaded && profile.profile !== null && !profile.profile.onboarded);

  /** The screen showing, once it is known which: the address alone doesn't tell first run from the menu. */
  const screen = $derived(
    !profile.loaded ? undefined : route.name === '' && needsFirstRun ? 'first-run' : isScreen(route.name) ? route.name : 'menu',
  );
  let counted: typeof screen;
  $effect(() => {
    if (api.state !== 'online' || !screen || screen === counted) return;
    counted = screen;
    usage.opened(screen);
  });

  /** Each screen's name in the page title, so tabs, history and screen readers tell them apart. */
  const TITLES: Record<string, string> = {
    'first-run': 'Welcome',
    board: 'Board',
    profile: 'Player Profile',
    settings: 'Settings',
    lessons: 'Lessons',
    lesson: 'Lesson',
    'play-out': 'Play it out',
    puzzles: 'Puzzles',
    games: 'Your games',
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

<svelte:window onfocus={() => newGames.look()} />
<!-- Coming back from the site's own app or tab: the game just played there is what the Player wants to see. -->
<svelte:document onvisibilitychange={() => newGames.look()} />
<header class="top" class:visiting={!!away}>
  {#if away && api.state !== 'unpaired'}
    <ReviewReturn onback={() => trip.close()} />
  {:else}
    <a href="#/" class="brand"><span><Piece role="knight" /></span>OpenChessCoach</a>
  {/if}
  {#if api.state !== 'unpaired'}
    <!-- On a desktop the app's places are always in sight. On a phone the main menu holds them. -->
    <Places route={route.name} />
  {/if}
  <div class="end">
    <span class="conn {api.state}" role="status" aria-label="Connection">
      <span class="conn-text">{#if api.state === 'online'}Desktop connected{:else if api.state === 'offline'}Desktop offline{:else if api.state === 'unpaired'}Not paired{:else}Connecting…{/if}</span>
    </span>
    {#if api.state !== 'unpaired'}
      <a href="#/board" class="icon" aria-label="Board" title="Board" aria-current={route.name === 'board' ? 'page' : undefined}><Icon name="board" size={21} /></a>
      <a href="#/profile" class="icon" aria-label="Player Profile" title="Player Profile" aria-current={route.name === 'profile' ? 'page' : undefined}><Icon name="person" size={22} /></a>
      <a href="#/settings" class="icon" aria-label="Settings" title="Settings" aria-current={route.name === 'settings' ? 'page' : undefined}><Icon name="sliders" size={21} /></a>
    {/if}
  </div>
</header>

<div bind:offsetHeight={noticeHeight}>
  {#if api.updateRequired}
    <p class="notice" role="alert">Your desktop updated. Reload to sync.
      <button type="button" onclick={() => location.reload()}>Reload app</button>
    </p>
  {:else if engineStatus.error}
    <p class="notice error" role="alert">{engineStatus.error}
      <button type="button" class="secondary" onclick={retryEngine}>Retry Engine</button>
    </p>
  {/if}
</div>

<main bind:this={main} style:--notice-height="{noticeHeight}px">
  {#if reviewId && api.state !== 'unpaired' && api.state !== 'starting'}
    {#key reviewId}
      <Review gameId={Number(reviewId)} onutility={utility} paused={!!away} />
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
    {#key route.query.game}<SecondChances gameId={Number(route.query.game) || undefined} first={route.query.position} />{/key}
  {:else if route.name === 'review'}
    <!-- The Review above stays mounted during a trip to a utility. -->
  {:else if route.name === 'engine-game'}
    {#key route.query.moves}<EngineGame from={playOnFrom(route.query)} />{/key}
  {:else}
    <Menu />
  {/if}
</main>

<style>
  /* Hide the app's header only once the screen's own navigation is available. */
  :global(body:has(.folio, .timing, .frame-head:not(.mast) .review-return)) .top { display: none; }
  .top {
    height: var(--app-head);
    display: flex;
    align-items: center;
    padding: 0 clamp(0.75rem, 2vw, 1.5rem);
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
  .notice { display: flex; align-items: center; gap: .75rem; margin: 0; padding: .5rem .75rem; border-bottom: 1px solid var(--line); font-size: .92rem; }
  .notice button { flex: none; min-height: var(--tap); }
  .brand { display: flex; align-items: center; gap: 7px; min-height: var(--tap); min-width: 0; overflow: hidden; font-size: 20px; font-weight: 790; letter-spacing: -.06em; text-decoration: none; color: var(--text); white-space: nowrap; }
  .brand span { width: 30px; height: 30px; flex: none; }
  .brand:focus-visible { outline-offset: -2px; }
  .end { display: flex; flex-shrink: 0; align-items: center; margin-left: auto; }
  .icon { display: inline-flex; min-width: var(--tap); min-height: var(--tap); align-items: center; justify-content: center; border-radius: 8px; color: var(--text); }
  .icon:hover { background: var(--inset); }
  .icon[aria-current='page'] { color: var(--accent); }
  .conn { font-size: 0.8rem; color: var(--muted); margin-right: 0.6rem; white-space: nowrap; }
  .conn::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: var(--line); }
  .conn.online::before { background: #2e9b47; }
  /* A ring, not only another colour: on a phone the mark stands alone. */
  .conn.offline::before, .conn.unpaired::before { background: none; box-shadow: inset 0 0 0 2px #a86a00; }
  .conn.unpaired::before { box-shadow: inset 0 0 0 2px #a12020; }
  /* On a phone the dot alone says it; the words stay for screen readers. */
  @media (max-width: 820px) {
    .top { padding-inline: 12px 4px; }
    .conn { margin-right: 0; }
    /* A board screen has its own top line. The connection stays announced, and shows when it is lost. */
    :global(body:has(.mast.frame-head)) .top { position: absolute; top: var(--safe-top); right: var(--safe-right); z-index: 11; width: 0; height: 0; padding: 0; border: 0; overflow: visible; }
    :global(body:has(.mast.frame-head)) .top > :global(:not(.end)), :global(body:has(.mast.frame-head)) .icon { display: none; }
    :global(body:has(.mast.frame-head)) .conn { position: absolute; top: 6px; right: 6px; margin: 0; pointer-events: none; }
    :global(body:has(.mast.frame-head)) .conn::before { margin: 0; }
    :global(body:has(.mast.frame-head)) .conn.online::before { opacity: 0; }
  }
  /* Five places leave no room for the words between a phone and a full desktop: the dot stays. */
  @media (max-width: 1000px) { .conn-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; } }
  @media (max-width: 360px) { .brand { font-size: 16px; gap: 3px; } .brand span { width: 22px; height: 22px; } }
</style>
