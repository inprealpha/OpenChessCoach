<script module lang="ts">
  /** Where the list was when the Player opened a Review, so coming back shows the same games in the same place. */
  let returnTo = { shown: 0, scrollY: 0 };
</script>

<script lang="ts">
  // Imported Games and Engine Games in one list, with PGN paste and import by username.
  import { tick, untrack } from 'svelte';
  import { otherSide, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import { GAMES_LIST_MAX, GAMES_PAGE_SIZE, type GameChange, type GameDetail, type GameSummary, type PgnResolution, type PgnsImported, type RatingSite, type ResponseBody } from '@chess-coach/shared/protocol';
  import { splitPgn } from '@chess-coach/shared/pgn';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { forgetEngineGame, pendingGames, syncOfflineGames } from '../lib/offline.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { outcome, RESULT } from '../lib/game-words.ts';
  import { newGames } from '../lib/new-games.svelte.ts';
  import { keepGames, keptGames } from '../lib/kept-games.ts';
  import { forgetReview } from '../lib/kept-review.ts';
  import { router } from '../lib/router.svelte.ts';

  /** Opened from the main menu's Import your games or Import more (#/games/import): start at the username. */
  let { startImport = false }: { startImport?: boolean } = $props();
  let notation = $state<HTMLTextAreaElement>();
  let history = $state<HTMLDivElement>();
  let usernameInput = $state<HTMLInputElement | undefined>();
  $effect(() => {
    if (startImport && usernameInput) {
      usernameInput.focus();
      usernameInput.scrollIntoView({ block: 'center' });
    }
  });

  /** The games shown, newest first: a page at a time, so a whole history never comes at once. */
  let games = $state<GameSummary[]>([]);
  /** How many games the desktop has (or had, for the list this device kept). */
  let total = $state(0);
  let revision = 0;
  let request = 0;
  let loadingMore = $state(false);
  /** Where the list came from: the desktop, this device's copy while the desktop is away, or not loaded yet. */
  let listFrom = $state<'desktop' | 'device' | null>(null);
  let readable = $state<number[]>([]);
  let pending = $state(0);
  let pgn = $state('');
  /** How many games the pasted PGN holds. */
  const pasted = $derived(splitPgn(pgn).length);
  /** The players named in a PGN with several games, for the Player to pick their own names from. */
  let whose = $state<{ names: string[]; known: number } | null>(null);
  let yourNames = $state<string[]>([]);
  /** The pasted games that weren't imported, which stay in the box, and why. */
  let left = $state<PgnsImported['left']>([]);
  let needsSide = $state(false);
  /** The Player's side in the pasted game, once they pick it: never picked for them. */
  let side = $state<Side | null>(null);
  let sideQuestion = $state<HTMLFieldSetElement | undefined>();
  let site = $state<RatingSite>('lichess');
  let username = $state('');
  /** Set once the Player picks a Site or types a Username here: the linked account then stops filling them. */
  let accountTyped = false;
  // The linked account fills the import, also when the Player Profile arrives after the list opened.
  const linked = $derived(profile.profile?.ratingSource);
  const SITE_NAME = { lichess: 'Lichess', chesscom: 'chess.com' };
  $effect(() => {
    if (!linked || accountTyped) return;
    site = linked.site;
    username = linked.username;
  });
  let message = $state('');
  let receipt = $state<GameSummary | null>(null);
  /** The account just fetched from, while no account is linked: the Player may have its new games arrive by themselves. */
  let offered = $state<{ site: RatingSite; username: string } | null>(null);
  let linking = $state(false);
  type NoteChoice = { id: number; text: string; remove: boolean };
  const choices = (notes: GameDetail['reviewNotes']): NoteChoice[] => (notes ?? []).map((note) => ({ ...note, remove: true }));
  const decisions = (notes: NoteChoice[]) => notes.map(({ id, remove }) => ({ id, keep: !remove }));
  let match = $state<{ game: GameSummary; conflict: NonNullable<ResponseBody<'games.importPgn'>['conflict']>; notes: NoteChoice[] } | null>(null);
  let matchPanel = $state<HTMLDivElement>();
  let resolution = $state<PgnResolution>();
  let error = $state('');
  let busy = $state(false);
  /** Games fetched so far by the import by username that is running, or null when none is. */
  let fetching = $state<number | null>(null);
  /** Games of a long PGN imported so far, or null when none is being imported. */
  let importing = $state<number | null>(null);
  /** The game whose More menu is open. */
  let menuFor = $state<number | null>(null);
  /** Whether the open menu opens upwards, as on a phone's last row with no room below it. */
  let menuUp = $state(false);
  /** A change to a game that asks first: deleting it, or a side change that removes a Review. */
  let confirming = $state<{ game: GameSummary; action: 'delete' | 'side'; notes: NoteChoice[] } | null>(null);
  /** Why a change to a game was refused, shown by its row: the top of a long list is far off. */
  let refused = $state<{ gameId: number; text: string } | null>(null);
  let refusedLine = $state<HTMLParagraphElement | undefined>();
  let keepButton = $state<HTMLButtonElement | undefined>();

  /** Reuse a page only while it still belongs to this ordered list. A different total or
   * last allocated id means an offset would skip a game or retain a deleted one. */
  async function readList(wanted: number, ticket: number, append = false): Promise<void> {
    let list = append ? $state.snapshot(games) : [];
    let expected = append ? { total, revision } : undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      while (list.length < wanted) {
        const page = await api.request('games.list', { offset: list.length, limit: Math.min(GAMES_LIST_MAX, wanted - list.length) });
        if (ticket !== request) return;
        if (expected && (page.revision !== expected.revision || page.total !== expected.total)) break;
        expected = page;
        list.push(...page.games);
        if (list.length >= page.total || list.length >= wanted) {
          games = list;
          total = page.total;
          revision = page.revision;
          listFrom = 'desktop';
          await keepGames(list, total);
          return;
        }
      }
      list = [];
      expected = undefined;
    }
    error = 'Your game list changed while it was loading. Please try again.';
  }

  /** Back from a Review: scrolls to where the list was. Opened to import, it stays at the username. */
  async function restoreScroll(): Promise<void> {
    const y = returnTo.scrollY;
    returnTo = { shown: 0, scrollY: 0 };
    if (!y || startImport) return;
    await tick();
    window.scrollTo(0, y);
  }

  /** Rereads the games shown (at least a page), plus `added` new ones that join the top of the list. */
  async function refresh(added = 0): Promise<void> {
    const ticket = ++request;
    const wanted = Math.max(GAMES_PAGE_SIZE, untrack(() => games.length) + added, returnTo.shown);
    // A sleeping desktop must not hide an available list behind a network timeout.
    const cached = await keptGames();
    if (ticket !== request) return;
    readable = cached?.readable ?? [];
    if (!listFrom && cached) {
      games = cached.games;
      total = cached.total;
      listFrom = 'device';
    }
    if (api.state === 'online') await syncOfflineGames();
    if (ticket !== request) return;
    pending = (await pendingGames()).length;
    if (ticket !== request) return;
    if (api.state === 'online') {
      try {
        await readList(wanted, ticket);
        if (ticket === request) await restoreScroll();
        return;
      } catch {
        // fall back to the cached list
      }
    }
    if (ticket !== request || api.state === 'starting') return;
    games = cached?.games ?? [];
    total = cached?.total ?? 0;
    listFrom = 'device';
    await restoreScroll();
  }

  /** Appends the next page of older games. */
  async function showMore(): Promise<void> {
    error = '';
    loadingMore = true;
    try {
      await readList(games.length + GAMES_PAGE_SIZE, ++request, true);
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Couldn’t load more games.';
    } finally {
      loadingMore = false;
    }
  }

  let arrived = newGames.arrived;
  $effect(() => {
    void api.reconnects;
    void api.state;
    const added = newGames.arrived - arrived;
    arrived = newGames.arrived;
    void refresh(added);
  });
  // Back or Forward to the list puts back the Player's place once the list has loaded.
  const contentShown = router.loadsLater();
  $effect(() => {
    if (listFrom) contentShown();
  });

  /** The Player changed what to import, so the message about the last import, and its side question, no longer apply. */
  function edited(): void {
    message = '';
    receipt = null;
    offered = null;
    match = null;
    resolution = undefined;
    error = '';
    needsSide = false;
    side = null;
    whose = null;
    yourNames = [];
    left = [];
  }

  function typedAccount(): void {
    accountTyped = true;
    edited();
  }

  async function importPgn(e?: SubmitEvent): Promise<void> {
    e?.preventDefault();
    if (busy || match) return;
    if (pasted > 1) return importPgns();
    error = '';
    message = '';
    receipt = null;
    busy = true;
    importedFrom = document.activeElement;
    try {
      const r = await api.request('games.importPgn', { pgn, resolution, ...(needsSide && side ? { playerSide: side } : {}) });
      resolution = undefined;
      if (r.conflict) {
        match = { game: r.game, conflict: r.conflict, notes: choices(r.conflict.reviewNotes) };
        await tick();
        matchPanel?.focus();
        return;
      }
      if (r.corrected) {
        message = `Corrected the result to ${r.game.result}.`;
        await forgetReview(r.game.id);
        void profile.load();
      } else {
        message = r.duplicate ? 'You already imported that game.' : `Imported: ${r.game.white} vs ${r.game.black}.`;
      }
      receipt = r.game;
      if (!r.duplicate || r.corrected) pgn = '';
      needsSide = false;
      side = null;
      await refresh(r.duplicate ? 0 : 1);
      await showResult();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'needs-side') {
        // A question, not an error: neither name in the PGN is one the app knows as the Player's.
        needsSide = true;
        await tick();
        sideQuestion?.querySelector('input')?.focus();
      } else {
        resolution = undefined;
        error = err instanceof ApiError ? err.message : 'Import failed.';
        await showResult();
      }
    } finally {
      busy = false;
    }
  }

  const count = (n: number): string => `${n} ${n === 1 ? 'game' : 'games'}`;

  /** Imports every game of a PGN with several. The ones left to fix or decide on stay in the box. */
  async function importPgns(): Promise<void> {
    const text = pgn;
    const names = whose ? $state.snapshot(yourNames) : undefined;
    edited();
    busy = true;
    importing = 0;
    try {
      const r = await api.request('games.importPgns', { pgn: text, names }, undefined, (done) => (importing = done));
      if (r.ask) {
        whose = r.ask;
        await tick();
        sideQuestion?.querySelector('input')?.focus();
        return;
      }
      const parts = [`Imported ${count(r.imported)}`];
      if (r.duplicates) parts.push(`${r.duplicates} already in your list`);
      if (r.notYours) parts.push(`${r.notYours} without your name`);
      message = `${parts.join(', ')}.`;
      if (r.left.length) message += ` ${count(r.left.length)} ${r.left.length === 1 ? 'needs a look and stays' : 'need a look and stay'} in the PGN box:`;
      left = r.left;
      const texts = splitPgn(text);
      pgn = left.map((g) => texts[g.index]).join('\n\n');
      await refresh(r.imported);
      await showResult();
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Import failed.';
      await refresh();
      await showResult();
    } finally {
      busy = false;
      importing = null;
    }
  }

  function resolveMatch(action: PgnResolution['action']): void {
    if (!match) return;
    resolution = { action, gameId: match.game.id, previousResult: match.game.result, notes: decisions(match.notes) };
    match = null;
    void importPgn();
  }

  async function importUser(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    edited();
    error = '';
    message = '';
    busy = true;
    importedFrom = document.activeElement;
    fetching = 0;
    try {
      const from = { site, username: username.trim() };
      const r = await api.request('games.importUser', from, undefined, (done) => (fetching = done));
      if (!linked && r.imported + r.duplicates) offered = from;
      const parts = [`Imported ${r.imported} finished ${r.imported === 1 ? 'game' : 'games'}`];
      if (r.duplicates) parts.push(`${r.duplicates} already in your list`);
      if (r.skippedUnfinished) parts.push(`${r.skippedUnfinished} still in progress and skipped`);
      if (r.unreadable) parts.push(`${r.unreadable} that couldn’t be read`);
      message = `${parts.join(', ')}.`;
      await refresh();
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Import failed.';
      await refresh();
    } finally {
      busy = false;
      fetching = null;
      await showResult();
    }
  }

  /** Links the account just fetched from, so its new games arrive when the app opens, as after the first run. */
  async function keepComing(account: { site: RatingSite; username: string }): Promise<void> {
    linking = true;
    error = '';
    try {
      profile.set(await api.request('profile.update', { rating: account }));
      message = `New games by ${account.username} will arrive when you open the app.`;
      offered = null;
      await tick();
      history?.focus({ preventScroll: true });
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Couldn’t link the account.';
    } finally {
      linking = false;
    }
  }

  /** What had the focus when the running import began. */
  let importedFrom: Element | null = null;

  // The first game may have appeared above the form. Bring the outcome and list
  // back into view together, even after pasting beneath several pages of games.
  // A Player already in a field, on to the next import, keeps it: their typing would be lost.
  async function showResult(): Promise<void> {
    await tick();
    const at = document.activeElement;
    if ((!message && !error) || (at !== importedFrom && at?.matches('input, select, textarea'))) return;
    history?.focus({ preventScroll: true });
    history?.scrollIntoView({ block: 'start' });
  }

  const LEFT_SHOWN = 10;

  const dateOf = (g: GameSummary): string => (g.date ? g.date.slice(0, 10) : 'Unknown');
  const sourceOf = (g: GameSummary): string =>
    g.source === 'engine' ? '' : ` (${g.source === 'pgn' ? 'PGN' : g.source === 'sample' ? 'sample' : g.source === 'lichess' ? 'Lichess' : 'chess.com'})`;
  /** How a game is named to a screen reader: the opponent and the day. */
  const nameOf = (g: GameSummary): string => `${g.opponent}, ${g.date ? g.date.slice(0, 10) : 'date unknown'}`;
  /** The other player, were the Player on side `s`. */
  const opponentAs = (g: GameSummary, s: Side): string => (s === 'white' ? g.black : g.white);

  function rememberPlace(): void {
    returnTo = { shown: games.length, scrollY: window.scrollY };
  }

  function moreButton(gameId: number): HTMLButtonElement | null {
    return document.querySelector(`[data-more-for="${gameId}"]`);
  }

  /** Pressing anywhere outside the open menu closes it. */
  function closeMenuOutside(e: PointerEvent): void {
    if (menuFor !== null && !(e.target as Element).closest?.(`[data-menu-of="${menuFor}"]`)) menuFor = null;
  }

  function closeMenu(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || menuFor === null) return;
    const id = menuFor;
    menuFor = null;
    moreButton(id)?.focus();
  }

  /** Opens a menu upwards when the window has no room for it below its button, or else scrolls it into view. */
  function fitMenu(menu: HTMLElement): void {
    const cell = (menu.parentElement as HTMLElement).getBoundingClientRect();
    menuUp = cell.bottom + menu.offsetHeight > window.innerHeight && cell.top >= menu.offsetHeight;
    if (!menuUp) menu.scrollIntoView({ block: 'nearest' });
  }

  let confirmationRequest = 0;
  /** A stale list may miss a Review added on another device. Send
   * precisely what the Player confirms and ask afresh if it changes again. */
  async function ask(game: GameSummary, action: 'delete' | 'side', recheck = false): Promise<void> {
    const ticket = ++confirmationRequest;
    menuFor = null;
    refused = null;
    confirming = null;
    error = '';
    message = '';
    receipt = null;
    if (!recheck && action === 'side' && !game.hasReview) return change(game, action);
    try {
      const fresh = await api.request('games.get', { gameId: game.id, includeNotes: true });
      if (ticket !== confirmationRequest) return;
      const row = games.find((g) => g.id === game.id);
      if (!row) return;
      const oldSide = game.playerSide;
      Object.assign(row, {
        playerSide: fresh.playerSide, opponent: fresh.opponent, result: fresh.result,
        hasReview: fresh.hasReview, source: fresh.source, sourceId: fresh.sourceId,
      });
      if (action === 'side' && oldSide !== fresh.playerSide) {
        message = `This game already shows you played ${SIDE_NAMES[fresh.playerSide]}.`;
        return;
      }
      confirming = { game: $state.snapshot(row), action, notes: choices(fresh.reviewNotes) };
      await tick();
      keepButton?.focus();
    } catch (err) {
      if (ticket === confirmationRequest) await refuse(game, err, 'Couldn’t check the game.');
    }
  }

  async function cancel(): Promise<void> {
    const id = confirming?.game.id;
    confirming = null;
    await tick();
    if (id !== undefined) moreButton(id)?.focus();
  }

  async function change(game: GameSummary, action: 'side' | 'delete', confirmed?: NoteChoice[]): Promise<void> {
    const options: GameChange = {
      gameId: game.id, expectedSide: game.playerSide,
      ...(confirmed ? { dropReview: game.hasReview, notes: decisions(confirmed) } : {}),
    };
    confirming = null;
    refused = null;
    error = '';
    message = '';
    const playerSide = otherSide(game.playerSide);
    try {
      if (action === 'side') await api.request('games.setSide', { ...options, playerSide });
      else {
        await api.request('games.delete', options);
        if (game.source === 'engine') await forgetEngineGame(game.sourceId);
      }
      await forgetReview(game.id);
      void profile.load();
      await refresh();
      // Another device may already have changed or deleted the game.
      const saved = games.find((g) => g.id === game.id);
      if (action === 'delete') message = `Deleted the game against ${game.opponent}.`;
      else if (saved?.playerSide === playerSide) message = `Saved: you played ${SIDE_NAMES[playerSide]} against ${saved.opponent}.`;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'needs-confirm') {
        return ask(game, action, true);
      }
      await refuse(game, err, action === 'delete' ? 'Couldn’t delete the game.' : 'Couldn’t change the side.');
    }
  }

  /** Says by the game's row why a change was refused, or drops a game deleted from another device. */
  async function refuse(game: GameSummary, err: unknown, fallback: string): Promise<void> {
    const text = err instanceof ApiError ? err.message : fallback;
    if (!(err instanceof ApiError && err.code === 'not-found')) {
      refused = { gameId: game.id, text };
      await tick();
      refusedLine?.scrollIntoView({ block: 'nearest' });
      return;
    }
    // Gone either way: it leaves this list too.
    error = text;
    await forgetReview(game.id);
    await refresh();
  }
</script>

<svelte:window onpointerdown={closeMenuOutside} onkeydown={closeMenu} />

{#snippet noteChoices(notes: NoteChoice[])}
  {#each notes as note (note.id)}
    <label class="note-choice">
      <input type="checkbox" bind:checked={note.remove} />
      <span><strong>Remove this Coach note</strong><br />{note.text}</span>
    </label>
  {/each}
{/snippet}

<section class="screen games" class:startImport>
  <h1>Imported Games and Reviews</h1>

  <div class="shelf">
    <div class="history" bind:this={history} tabindex="-1">
      {#if fetching !== null}<p class="muted" aria-live="polite">Fetching games… {fetching} so far.</p>{/if}
      {#if importing}<p class="muted" aria-live="polite">Importing games… {importing} so far.</p>{/if}
      {#if message}
        <p class="status" role="status">
          <span>{message}</span>
          {#if receipt}<a href={`#/review/${receipt.id}?view=score`} onclick={rememberPlace}>Go to Review for {receipt.opponent}</a>{/if}
        </p>
      {/if}
      {#if offered && !linked}
        {@const account = offered}
        <p class="status">
          <button type="button" class="secondary" disabled={linking || api.state !== 'online'} onclick={() => keepComing(account)}>Bring in new games by {account.username} from now on</button>
        </p>
      {/if}
      {#if left.length}
        <ul class="left" aria-label="Games not imported">
          {#each left.slice(0, LEFT_SHOWN) as g (g.index)}<li><strong>{g.white} vs {g.black}</strong>: {g.reason}</li>{/each}
          {#if left.length > LEFT_SHOWN}<li>And {left.length - LEFT_SHOWN} more.</li>{/if}
        </ul>
      {/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      {#if pending}<p class="muted">{pending} Engine {pending === 1 ? 'Game' : 'Games'} played offline will be saved when your desktop is reachable.</p>{/if}
      <div class="heading">
        <h2>Your games</h2>
        {#if games.length > 3 && api.state === 'online'}
          <button class="jump" type="button" onclick={() => usernameInput?.focus()}>Fetch</button>
          <button class="jump" type="button" onclick={() => notation?.focus()}>Paste a PGN</button>
        {/if}
      </div>
      {#if listFrom === 'device'}
        <p class="card muted" role="note">
          {#if api.state === 'online' || api.state === 'starting'}
            Showing this device’s last game list while the desktop reconnects.
          {:else if readable.length}
            Your desktop can’t be reached. Open a saved copy to study on this device.
          {:else}
            Your games live on your desktop, which can’t be reached right now.{games.length ? ' This is the list from the last time it could.' : ''}
          {/if}
        </p>
      {/if}
      {#if games.length === 0}
        {#if listFrom === 'desktop'}<p class="muted">No games yet. Import one or play an Engine Game.</p>{/if}
      {:else}
        <p class="muted small summary">
          {#if games.length < total}Showing {games.length.toLocaleString()} of {total.toLocaleString()} games.{:else if total === 1}Showing your one game.{:else}Showing all {total.toLocaleString()} games.{/if}
        </p>
        <table aria-label="Game list">
          <thead><tr><th class="wide-only">Date</th><th>Opponent</th><th>Result</th><th class="wide-only">Opening</th><th>Review</th></tr></thead>
          <tbody>
            {#each games as g (g.id)}
              {@const saved = listFrom === 'device' && readable.includes(g.id)}
              <tr data-game-id={g.id}>
                <td class="wide-only date">{dateOf(g)}</td>
                <td class="opponent">
                  {g.opponent}{sourceOf(g)}
                  <span class="narrow-only muted">{dateOf(g)} · {g.opening}</span>
                </td>
                <td class={outcome(g).split(' ')[0]?.toLowerCase()}>{outcome(g)}</td>
                <td class="wide-only">{g.opening}</td>
                <td class="actions" data-menu-of={g.id}>
                  <a href={`#/review/${g.id}?view=score`} onclick={rememberPlace} aria-label={`${saved ? 'Open saved copy' : g.hasReview ? 'Open Review' : 'Review'}: ${nameOf(g)}`}>{#if saved}Saved copy{:else if g.hasReview}Open<span class="wide-only">&nbsp;Review</span>{:else}Review{/if}</a>
                  {#if listFrom === 'desktop' && api.state === 'online'}
                    <button
                      type="button"
                      class="secondary more"
                      data-more-for={g.id}
                      aria-label={`More: ${nameOf(g)}`}
                      aria-expanded={menuFor === g.id}
                      onclick={() => (menuFor = menuFor === g.id ? null : g.id)}>⋯</button
                    >
                    {#if menuFor === g.id}
                      <div class="menu card" class:up={menuUp} use:fitMenu>
                        {#if g.source !== 'engine'}
                          <button type="button" class="secondary" onclick={() => ask(g, 'side')}>I played {SIDE_NAMES[otherSide(g.playerSide)]}</button>
                        {/if}
                        <button type="button" class="secondary" onclick={() => ask(g, 'delete')}>Delete game</button>
                      </div>
                    {/if}
                  {/if}
                </td>
              </tr>
              {#if refused?.gameId === g.id}
                <tr class="confirm-row">
                  <td colspan="5"><p class="error refused" role="alert" bind:this={refusedLine}>{refused.text}</p></td>
                </tr>
              {/if}
              {#if confirming && confirming.game.id === g.id}
                {@const current = confirming.game}
                {@const notes = confirming.notes}
                {@const to = otherSide(current.playerSide)}
                <tr class="confirm-row">
                  <td colspan="5">
                    <div
                      class="card confirm"
                      role="alertdialog"
                      aria-labelledby="confirm-title"
                      aria-describedby="confirm-detail"
                      tabindex="-1"
                      onkeydown={(e) => {
                        if (e.key === 'Escape') void cancel();
                      }}
                    >
                      {#if confirming.action === 'delete'}
                        <p id="confirm-title"><strong>Delete the game against {current.opponent}?</strong></p>
                        <p id="confirm-detail" class="muted">
                          {current.hasReview ? 'Its Review goes too, and its Move Grades leave your Player Profile.' : 'It leaves your game list.'}
                          {#if current.source === 'lichess' || current.source === 'chesscom'}
                            Fetching by username won’t bring it back. You can paste its PGN to restore the game.
                          {/if}
                        </p>
                        {@render noteChoices(notes)}
                        {#if current.hasReview}<p class="muted small">Other Coach notes stay in your <a href="#/profile">Player Profile</a>.</p>{/if}
                        <div class="row">
                          <button type="button" onclick={cancel} bind:this={keepButton}>Keep the game</button>
                          <button type="button" class="secondary" onclick={() => change(current, 'delete', notes)}>Yes, delete it</button>
                        </div>
                      {:else}
                        <p id="confirm-title"><strong>Did you play {SIDE_NAMES[to]} against {opponentAs(current, to)}?</strong></p>
                        <p id="confirm-detail" class="muted">
                          {#if current.hasReview}
                            Its Review is about {SIDE_NAMES[current.playerSide]}’s moves, so it goes, and its Move Grades leave your Player Profile. You can then
                            start a Review of {SIDE_NAMES[to]}’s moves.
                          {/if}
                        </p>
                        {@render noteChoices(notes)}
                        {#if current.hasReview}<p class="muted small">Other Coach notes stay in your <a href="#/profile">Player Profile</a>.</p>{/if}
                        <div class="row">
                          <button type="button" onclick={cancel} bind:this={keepButton}>Cancel</button>
                          <button type="button" class="secondary" onclick={() => change(current, 'side', notes)}>Yes, I played {SIDE_NAMES[to]}</button>
                        </div>
                      {/if}
                    </div>
                  </td>
                </tr>
              {/if}
            {/each}
          </tbody>
        </table>
        {#if games.length < total && listFrom === 'desktop'}
          <button type="button" class="more-games" onclick={showMore} disabled={loadingMore || api.state !== 'online'}>Show more</button>
        {/if}
      {/if}
    </div>
    <div class="imports">
      <form onsubmit={importUser} aria-label="Import by username">
        <div class="heading">
          <h2>Fetch your games</h2>
          {#if api.state === 'online'}
            <button class="jump" type="button" onclick={() => notation?.focus()}>Paste a PGN</button>
          {/if}
        </div>
        <p class="muted small">
          {#if linked}New games by {linked.username} on {SITE_NAME[linked.site]} arrive when you open the app. Fetch here for the whole history, which can take a few minutes the first time.
          {:else}Import finished games. The first fetch can take a few minutes. After that, only new games are added.{/if}
        </p>
        <div class="row">
          <select bind:value={site} onchange={typedAccount} aria-label="Site">
            <option value="lichess">Lichess</option>
            <option value="chesscom">chess.com</option>
          </select>
          <input bind:this={usernameInput} bind:value={username} oninput={typedAccount} aria-label="Username" placeholder="Username" autocomplete="username" spellcheck="false" />
        </div>
        <button type="submit" disabled={busy || !username.trim() || api.state !== 'online'}>Fetch finished games</button>
      </form>
      <form onsubmit={importPgn} aria-label="Import a PGN">
        <div class="heading"><h2>Paste a PGN</h2></div>
        <label class="visually-hidden" for="pgn">PGN</label>
        <textarea id="pgn" bind:this={notation} bind:value={pgn} oninput={edited} rows="5" placeholder={'[Event "…"]\n1. e4 e5 2. Nf3 …'} readonly={busy} disabled={api.state !== 'online'}></textarea>
        {#if needsSide}
          <fieldset bind:this={sideQuestion}>
            <legend>Which side did you play?</legend>
            <label><input type="radio" bind:group={side} value="white" /> White</label>
            <label><input type="radio" bind:group={side} value="black" /> Black</label>
          </fieldset>
        {/if}
        {#if whose}
          <fieldset class="names" bind:this={sideQuestion}>
            <legend>Which names are yours?</legend>
            <p class="muted small">
              {whose.known ? `${count(whose.known)} already ${whose.known === 1 ? 'has' : 'have'} a name we know as yours. ` : ''}Games without your name are skipped.
            </p>
            <div class="list">
              {#each whose.names as name (name)}<label><input type="checkbox" bind:group={yourNames} value={name} /> {name}</label>{/each}
            </div>
          </fieldset>
        {/if}
        {#if match}
          {@const saved = match.game}
          <div class="card match" bind:this={matchPanel} role="group" aria-labelledby="same-line" tabindex="-1">
            <strong id="same-line">Same moves, different details</strong>
            <p>
              <a href={`#/review/${saved.id}?view=score`} onclick={rememberPlace}>{saved.white} vs {saved.black}</a>
              {saved.date ? ` (${dateOf(saved)})` : ''} is already saved.
              {RESULT[saved.result]} ({saved.result}).
            </p>
            {#if match.conflict.canCorrect}
              <p>
                This PGN says {match.conflict.result}.
                {#if saved.hasReview}Correcting the result keeps the Move Grades and removes the old explanations.{/if}
              </p>
              {@render noteChoices(match.notes)}
              <button type="button" disabled={busy || api.state !== 'online'} onclick={() => resolveMatch('correct')}>Correct result to {match.conflict.result}</button>
            {/if}
            {#if match.conflict.canSeparate}
              <button type="button" class="secondary" disabled={busy || api.state !== 'online'} onclick={() => resolveMatch('separate')}>Import as a separate game</button>
            {/if}
            <button class="secondary" type="button" onclick={() => { match = null; notation?.focus(); }}>Cancel</button>
          </div>
        {:else}
          <button type="submit" disabled={busy || !pgn.trim() || api.state !== 'online' || (needsSide && !side) || (whose !== null && !whose.known && !yourNames.length)}>{pasted > 1 ? `Import ${count(pasted)}` : 'Import PGN'}</button>
        {/if}
      </form>
    </div>
  </div>
</section>

<style>
  .games { max-width: 1300px; padding: clamp(15px, 3vw, 32px) clamp(12px, 3.5vw, 38px); }
  h1 { font-size: clamp(20px, 6.1vw, 32px); font-weight: 740; letter-spacing: -.045em; line-height: 1.15; margin: 0 0 16px; }
  .shelf { display: grid; gap: clamp(28px, 4vw, 60px); grid-template-columns: minmax(0, 1fr) minmax(320px, 30%); }
  .history { min-width: 0; scroll-margin-top: var(--app-head); }
  .history:focus { outline: none; }
  .status { display: flex; flex-wrap: wrap; gap: 6px 14px; overflow-wrap: anywhere; }
  .status a { font-weight: 650; }
  .match { display: grid; gap: 10px; overflow-wrap: anywhere; }
  .match p { margin: 0; }
  .note-choice { display: flex; align-items: start; gap: 8px; min-height: 44px; margin-bottom: 6px; }
  .note-choice input { min-height: unset; width: 18px; height: 18px; flex: none; margin: 2px 0; }
  .imports, form { display: flex; flex-direction: column; gap: 28px; min-width: 0; }
  form { gap: 10px; }
  .heading { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid var(--text); min-height: 46px; }
  h2 { flex: 1; font-size: 20px; font-weight: 700; letter-spacing: -.035em; line-height: 1.18; margin: 0; }
  .jump { background: none; border: 0; min-height: 44px; padding: 4px 0 4px 5px; color: var(--accent); font-size: 14px; font-weight: 650; }
  .jump:hover { text-decoration: underline; }
  textarea { width: 100%; font: 16px/1.4 var(--mono); }
  input, select, form button:not(.jump) { min-height: 44px; font-size: 16px; }
  .row { display: flex; gap: 0.4rem; flex-wrap: wrap; }
  .row input { flex: 1; min-width: 0; }
  .small { font-size: 14px; margin: 0; }
  .summary { margin-block: 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 15px; font-variant-numeric: tabular-nums; }
  th, td { text-align: left; padding: 7px 6px; border-bottom: 1px solid var(--line); }
  th { font: 500 11.5px var(--mono); letter-spacing: .035em; color: var(--muted); text-transform: uppercase; border-color: var(--text); }
  :is(th,td):first-child { padding-left: 0; }
  :is(th,td):last-child { padding-right: 0; }
  .date { white-space: nowrap; }
  td { overflow-wrap: anywhere; }
  .opponent { font-weight: 685; }
  .won { font-weight: 685; }
  .lost { color: var(--danger); font-weight: 465; }
  .drew { color: var(--muted); }
  .actions { position: relative; white-space: nowrap; text-align: right; overflow-wrap: normal; }
  .actions a { font-weight: 635; text-decoration: none; }
  .actions a:hover { text-decoration: underline; }
  .actions .more { margin-left: 5px; padding: 0 4px; line-height: 1.2; min-width: 36px; min-height: 36px; font-size: 22px; color: var(--text); border: none; }
  .menu {
    position: absolute;
    right: 0;
    top: calc(100% - 0.2rem);
    z-index: 5;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.5rem;
    box-shadow: 0 4px 16px rgb(0 0 0 / 15%);
  }
  .menu.up { top: auto; bottom: calc(100% - 0.2rem); }
  .confirm-row td { border-bottom: 0; }
  .confirm { margin: 0.2rem 0 0.4rem; }
  .confirm p { margin: 0 0 0.4rem; }
  .refused { margin: 0.2rem 0 0.4rem; }
  .more-games { align-self: center; }
  fieldset { display: flex; gap: 1rem; border: 1px solid var(--line); border-radius: 8px; }
  .names { display: block; min-width: 0; }
  .names .list { display: grid; max-height: 240px; overflow-y: auto; }
  .names label { display: flex; align-items: center; gap: 8px; min-height: 44px; overflow-wrap: anywhere; }
  .names input { min-height: unset; width: 18px; height: 18px; flex: none; margin: 2px; }
  .left { margin: 0 0 12px; padding-left: 20px; font-size: 14px; overflow-wrap: anywhere; }
  .narrow-only { display: none; }
  @media (min-width: 961px) {
    .history .jump { display: none; }
  }
  @media (max-width: 960px) {
    .games { max-width: 760px; }
    .shelf { grid-template-columns: minmax(0, 1fr); }
    .startImport .imports { grid-row: 1; }
  }
  /* A phone: the date and opening go under the opponent, so the list never scrolls sideways. */
  @media (max-width: 660px) {
    .wide-only { display: none; }
    .narrow-only { display: block; font-size: 13px; margin-top: 3px; line-height: 1.24; font-weight: 465; }
    h2 { font-size: 19px; }
    table { font-size: 14px; }
    .actions a { min-height: 44px; display: inline-flex; align-items: center; }
    .actions .more { min-width: 44px; min-height: 44px; }
    .actions:last-child { width: 105px; }
    .actions:has(.more) { white-space: nowrap; }
    .menu { white-space: normal; width: max-content; max-width: 85vw; }
    .row input { max-width: 100%; }
    td { padding: 10px 3px; }
    .heading { gap: 6px; }
    .jump { font-size: 13px; }
    .actions { padding-right: 0; white-space: normal; }
    .more { margin-left: 0.15rem; }
  }
</style>
