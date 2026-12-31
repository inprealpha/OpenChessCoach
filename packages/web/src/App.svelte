<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { api } from './lib/api.svelte.ts';
  import { lessonCatalogue } from './lib/content.ts';
  import { clearOfAddress, followKeyboard } from './lib/keyboard.ts';
  import { lossNotice } from './lib/loss-notice.svelte.ts';
  import { narrow } from './lib/narrow.svelte.ts';
  import { pageTitle } from './lib/page-title.svelte.ts';
  import { phone } from './lib/phone.svelte.ts';
  import { openingAsked, playOnFrom } from './lib/play-on.ts';
  import { onPhoneOrTablet } from './lib/this-device.ts';
  import { profile } from './lib/profile.svelte.ts';
  import { router } from './lib/router.svelte.ts';
  import { screenOf } from './lib/route.ts';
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
  import SignsDialog from './components/SignsDialog.svelte';
  import ReviewReturn from './components/ReviewReturn.svelte';
  import { Visit } from './lib/visit.svelte.ts';
  import { away as visit } from './lib/away.svelte.ts';
  import EngineGame from './screens/EngineGame.svelte';
  import PlayOut from './screens/PlayOut.svelte';
  import PupilScreen from './screens/Pupil.svelte';
  import { newGames } from './lib/new-games.svelte.ts';
  import { lostOnClosing } from './lib/in-memory.ts';
  import { syncOfflineGames } from './lib/offline.ts';
  import { isScreen, SCREENS } from '@chess-coach/shared/usage';
  import { usage } from './lib/usage.svelte.ts';
  import { syncChances } from './lib/kept-chances.svelte.ts';
  import { syncLessonProgress } from './lib/lesson-progress.svelte.ts';
  import { syncPuzzleProgress } from './lib/puzzle-progress.ts';
  import { puzzleSets, SAFE_MOVES } from './lib/puzzle-sets.ts';
  import { engineStatus, retryEngine } from './lib/engine/engine.svelte.ts';

  let noticeHeight = $state(0);

  /** The desktop takes the Player's work as soon as it is there: only without it can closing the tab lose some. */
  const losing = $derived(api.state === 'offline' && lostOnClosing());
  function warn(event: BeforeUnloadEvent): void {
    if (losing) event.preventDefault();
  }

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
    untrack(() => {
      if (!needsFirstRun) void profile.load();
    });
    void syncPuzzleProgress();
  });

  // Opening the app, or linking an account in it, brings in the games played on the site since.
  const account = $derived(profile.profile?.ratingSource);
  const linked = $derived(account ? `${account.site}:${account.username}` : '');
  $effect(() => {
    void api.reconnects;
    if ((api.state === 'online' || api.state === 'offline') && linked) void untrack(() => newGames.look(true));
  });

  $effect(() => lossNotice.watch());

  // A desktop browser asks the Player to pair their phone; a pairing reset unpairs it and makes a new
  // QR code. When a device pairs, the event says whether it was the phone (lib/phone.svelte.ts).
  $effect(() => {
    void api.reconnects;
    void api.pairingResets;
    if (api.state === 'online' && !onPhoneOrTablet) void phone.load();
  });

  // Safari resizes the visual viewport, not dvh, when the keyboard opens. A board screen then fits
  // above the keyboard, but Safari has already scrolled the page to the box that was tapped, which
  // would leave the board off the top of the screen: scroll back.
  $effect(() => followKeyboard((viewport, opening) => {
    const fits = narrow.on && !document.documentElement.classList.contains('page-scrolls') && document.querySelector('.board-screen > .board-layout');
    if (fits && viewport.pageTop) requestAnimationFrame(() => window.scrollTo(0, 0));
    const field = document.activeElement;
    if (!fits && opening) clearOfAddress(viewport, field);
    if (field instanceof HTMLTextAreaElement) void tick().then(() => field.scrollIntoView({ block: 'nearest' }));
  }));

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
    if (!reviewId || !href || !/^#\/(settings|profile|second-chances|lessons|puzzles)$/.test(href)) return;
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
  let started = false;
  $effect(() => {
    if (started || !(screen || api.state === 'unpaired')) return;
    started = true;
    void router.start();
  });
  let counted: typeof screen;
  $effect(() => {
    if (api.state !== 'online' || !screen || screen === counted) return;
    counted = screen;
    usage.opened(screen);
  });

  /** The screen's name, or what it shows: "Lesson: Italian Game", or a Review's game (`titleFrom`). */
  function screenTitle(): string | undefined {
    if (api.state === 'unpaired') return 'Pair this device';
    if (needsFirstRun && route.name === '') return SCREENS['first-run'];
    if (pageTitle.text) return pageTitle.text;
    const name = isScreen(route.name) && route.name !== 'menu' ? SCREENS[route.name] : undefined;
    const topic = route.name === 'puzzles' ? [SAFE_MOVES, ...puzzleSets].find((s) => s.id === route.params[0]) : route.name === 'lesson' ? lessonCatalogue.find((l) => l.id === route.params[0]) : undefined;
    return topic ? `${name}: ${topic.name}` : name;
  }
  $effect(() => {
    const name = screenTitle();
    document.title = name ? `${name} · OpenChessCoach` : 'OpenChessCoach';
  });
</script>

<svelte:window onfocus={() => newGames.look()} onbeforeunload={warn} />
<!-- Coming back from the site's own app or tab: the game just played there is what the Player wants to see. -->
<svelte:document onvisibilitychange={() => newGames.look(true)} />
<header class="top" class:visiting={!!away} class:opening={router.opening}>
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
      <a href="#/profile" class="icon" aria-label="How you play: Player Profile" title="Player Profile" aria-current={route.name === 'profile' ? 'page' : undefined}><Icon name="person" size={22} /><span class="word">How you play</span></a>
      <a href="#/settings" class="icon" aria-label="Settings" title="Settings" aria-current={route.name === 'settings' ? 'page' : undefined}><Icon name="sliders" size={21} /></a>
    {/if}
  </div>
</header>

<div bind:offsetHeight={noticeHeight}>
  {#if api.updateRequired}
    <p class="notice" role="alert">Your desktop updated. Reload to sync.
      <button type="button" onclick={() => location.reload()}>Reload app</button>
    </p>
  {:else if losing}
    <p class="notice error" role="alert">This device can’t save what you do now: its storage is full, turned off or in use by another tab. Keep this tab open until your desktop is back.</p>
  {:else if engineStatus.error}
    <p class="notice error" role="alert">{engineStatus.error}
      <button type="button" class="secondary" onclick={retryEngine}>Retry Engine</button>
    </p>
  {/if}
</div>

<main bind:this={main} class:opening={router.opening} style:--notice-height="{noticeHeight}px">
  {#if reviewId && profile.loaded && api.state !== 'unpaired' && api.state !== 'starting'}
    {#key reviewId}
      <Review gameId={Number(reviewId)} onutility={utility} paused={!!away} />
    {/key}
  {/if}
  {#if api.state === 'unpaired'}
    <Pair />
  {:else if api.state === 'starting' || !profile.loaded}
    <p class="screen page muted">Connecting to your desktop…</p>
  {:else if route.name === 'first-run' || (needsFirstRun && route.name === '')}
    <FirstRun />
  {:else if route.name === 'board'}
    <BoardScreen />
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
  {:else if route.name === 'pupil'}
    <PupilScreen />
  {:else if route.name === 'puzzles'}
    {#if route.params[0] === SAFE_MOVES.id}<SecondChances safeMoves />{:else}{#key route.params.join('/')}<Puzzles opening={route.params[0]} />{/key}{/if}
  {:else if route.name === 'games'}
    {#key route.params[0]}<Games startImport={route.params[0] === 'import' || route.params[0] === 'paste'} paste={route.params[0] === 'paste'} />{/key}
  {:else if route.name === 'second-chances'}
    {#key screenOf(route)}<SecondChances gameId={Number(route.query.game) || undefined} first={route.query.position} />{/key}
  {:else if route.name === 'review'}
    <!-- The Review above stays mounted during a trip to a utility. -->
  {:else if route.name === 'engine-game'}
    {#key screenOf(route)}<EngineGame from={playOnFrom(route.query)} asked={openingAsked(route.query)} />{/key}
  {:else}
    <Menu />
  {/if}
</main>
<SignsDialog />

<style>
  /* The app appears once, whole. When that takes longer, what there is so far shows. */
  .opening { animation: appear 0s 0.6s both; }
  /* Hide the app's header only once the screen's own navigation is available. */
  :global(body:has(.folio)) .top { display: none; }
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
  .notice { display: flex; align-items: center; gap: .75rem; margin: 0; padding: .5rem .75rem; border-bottom: 1px solid var(--line); font-size: var(--type-15); }
  .notice button { flex: none; min-height: var(--tap); }
  .brand { display: flex; align-items: center; gap: 7px; min-height: var(--tap); min-width: 0; overflow: hidden; font-size: min(var(--type-20), 5.2vw); font-weight: var(--weight-heavy); letter-spacing: var(--space-tightest); text-decoration: none; color: var(--text); white-space: nowrap; }
  .brand span { width: 30px; height: 30px; flex: none; }
  .brand:focus-visible { outline-offset: -2px; }
  .end { display: flex; flex-shrink: 0; align-items: center; margin-left: auto; }
  .icon { display: inline-flex; min-width: var(--tap); min-height: var(--tap); align-items: center; justify-content: center; border-radius: var(--round-field); color: var(--text); text-decoration: none; }
  .icon:hover { background: var(--inset); }
  /* The person alone led nobody to it. Where the word has no room, "Your games" leads there. */
  .icon:has(.word) { gap: 6px; padding-inline: 8px; }
  .word { font-size: var(--type-15); font-weight: var(--weight-medium); white-space: nowrap; }
  .icon[aria-current='page'] { font-weight: var(--weight-bold); border-radius: 0; box-shadow: inset 0 -3px var(--text); }
  .conn { font-size: var(--type-13); color: var(--muted); margin-right: 0.6rem; white-space: nowrap; }
  .conn::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: var(--line); }
  .conn.online::before { background: #2e9b47; }
  /* A ring, not only another colour: on a phone the mark stands alone. */
  .conn.offline::before, .conn.unpaired::before { background: none; box-shadow: inset 0 0 0 2px #a86a00; }
  .conn.unpaired::before { box-shadow: inset 0 0 0 2px #a12020; }
  /* That all is well the dot says alone: the words are for screen readers, and for when it is lost. */
  .conn.online .conn-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  @media (max-width: 820px) {
    .top { padding-inline: 12px 4px; }
    .conn { margin-right: 0; }
    /* A board screen has its own top line. The connection stays announced, and shows when it is lost. */
    :global(body:has(.frame-head)) .top { position: absolute; top: var(--safe-top); right: var(--safe-right); z-index: 11; width: 0; height: 0; padding: 0; border: 0; overflow: visible; }
    :global(body:has(.frame-head)) .top > :global(:not(.end)), :global(body:has(.frame-head)) .icon { display: none; }
    :global(body:has(.frame-head)) .conn { position: absolute; top: 6px; right: 6px; margin: 0; pointer-events: none; }
    :global(body:has(.frame-head)) .conn::before { margin: 0; }
    :global(body:has(.frame-head)) .conn.online::before { opacity: 0; }
  }
  /* Five places leave no room for the words between a phone and a full desktop: the dot stays. */
  @media (max-width: 1060px) { .conn-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; } }
  @media (max-width: 940px) { .word { display: none; } .icon:has(.word) { padding: 0; } }
  @media (max-width: 360px) { .brand { font-size: min(var(--type-16), 5vw); gap: 3px; } .brand span { width: 22px; height: 22px; } }
</style>
