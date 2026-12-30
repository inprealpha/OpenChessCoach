<script lang="ts">
  // The Player Profile: how they play, what the Coach remembers, account and rating (YourRating). How far they are with the
  // Lessons and Puzzles stands there.
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { PLAYER_LEVELS, type PlayerLevel, type RatingSite } from '@chess-coach/shared/protocol';
  import { SITE_NAME } from '@chess-coach/shared/rating';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import PlayerPicture from '../components/PlayerPicture.svelte';
  import TalkBoard from '../components/TalkBoard.svelte';
  import YourRating from '../components/YourRating.svelte';
  import { talkBoard } from '../lib/talk-board.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';

  /** Where the page has two columns (.page.columns). */
  const wide = new MediaQuery('min-width: 920px');

  let picture = $state<PlayerPicture>();
  let editing = $state(false);
  let level = $state<PlayerLevel>('beginner');
  let site = $state<RatingSite | ''>('');
  let username = $state('');
  let error = $state('');
  /** Why the form wasn't saved, shown beside Save; a refused username goes under its box instead. */
  let saveError = $state('');
  /** Why the site couldn't give a rating: shown beside the Username box, which it is about. */
  let ratingError = $state('');
  let siteSelect = $state<HTMLSelectElement>();
  let usernameBox = $state<HTMLInputElement>();
  let saveErrorLine = $state<HTMLParagraphElement>();
  /**
   * What Save says while the desktop works on a save, such as "Checking Lichess…"; empty when idle.
   * Save and Cancel both wait: once asked, the desktop can't be called back, so a save the Player
   * cancelled would still land.
   */
  let saving = $state('');

  const p = $derived(profile.profile);
  // Fetched fresh on every visit: another device may have changed it.
  $effect(() => {
    void api.changes;
    if (api.state !== 'online') return;
    void profile.load();
  });

  /** Opens the form; from "Link an account" it starts at the Site, the part the Player came for. */
  async function startEdit(atAccount = false): Promise<void> {
    if (!p) return;
    level = p.level;
    site = p.ratingSource?.site ?? '';
    username = p.ratingSource?.username ?? '';
    ratingError = '';
    saveError = '';
    editing = true;
    if (atAccount) {
      await tick();
      siteSelect?.focus();
    }
  }

  /** The account part of the update: unchanged accounts aren't looked up again, None removes one. */
  function accountChange(): { rating?: { site: RatingSite; username: string } | null } {
    const linked = p?.ratingSource ?? null;
    if (!site) return linked ? { rating: null } : {};
    const name = username.trim();
    if (!name || (linked?.site === site && linked.username === name)) return {};
    return { rating: { site, username: name } };
  }

  async function save(): Promise<void> {
    if (saving) return;
    saveError = '';
    ratingError = '';
    if (site && !username.trim()) {
      ratingError = 'Type your username.';
      usernameBox?.focus();
      return;
    }
    const account = accountChange();
    // Asking the site can take a while; until the answer, Save waits so it's never sent twice.
    saving = account.rating ? `Checking ${SITE_NAME[account.rating.site]}…` : 'Saving…';
    try {
      // One update: the desktop reads the rating before it saves anything, so an unknown
      // username leaves the whole Player Profile as it was.
      profile.set(await api.request('profile.update', { level, ...account }));
      editing = false;
    } catch (err) {
      if (!(err instanceof ApiError)) saveError = 'Could not save. Try again.';
      // The desktop drops a lookup whose connection closed, so the account isn't linked later.
      else if (err.code === 'offline') saveError = 'Not saved: your desktop can’t be reached right now. Save again once it’s back.';
      // A username the site refused, or one in a format no site allows, is shown under its box.
      else if (account.rating) {
        ratingError = err.message;
        await tick();
        usernameBox?.focus();
      } else saveError = err.message;
    } finally {
      saving = '';
    }
  }

  // The error sits under Save, which on a phone can be the bottom of the screen: bring it into view, and again whenever
  // something comes in above and pushes it down, as the note that the desktop is gone does. The Player's own touch ends it.
  $effect(() => {
    const line = saveErrorLine;
    if (!line) return;
    const above = new ResizeObserver(() => line.scrollIntoView({ block: 'nearest' }));
    above.observe(document.body);
    const stop = () => above.disconnect();
    const theirs = ['pointerdown', 'wheel', 'keydown'] as const;
    for (const way of theirs) addEventListener(way, stop, { passive: true });
    return () => {
      stop();
      for (const way of theirs) removeEventListener(way, stop);
    };
  });

  const LEVEL_NAME: Record<PlayerLevel, string> = { beginner: 'Beginner', casual: 'Casual', club: 'Club' };
</script>

<section class="screen page columns">
  <header><h1>Player Profile</h1></header>
  {#if !p}
    <p class="muted">Your Player Profile lives on your desktop, which hasn’t been reached yet.</p>
  {:else}
    {#if api.state === 'offline'}
      <!-- Says why the buttons below are greyed out. -->
      <p class="muted" role="note">Your Player Profile lives on your desktop, which can’t be reached right now. You can change it once it’s back.</p>
    {/if}
    <div class="column">
      <PlayerPicture bind:this={picture} boardBeside={wide.current} />
    </div>

    <div class="column">
      {#if talkBoard.shown && wide.current}<TalkBoard board={talkBoard} onclose={() => picture?.closeBoard()} onanother={picture?.canAsk() ? picture.another : undefined} fetching={picture?.asking()} />{/if}
      <section aria-label="Level and account">
        {#if editing}
          <form onsubmit={(event) => { event.preventDefault(); void save(); }}>
            {#if !site || p.rating === null}
              <label class="level as-heading">
                Level
                <select bind:value={level} aria-label="Level">
                  {#each PLAYER_LEVELS as l (l)}<option value={l}>{LEVEL_NAME[l]}</option>{/each}
                </select>
              </label>
            {/if}
            <fieldset class="account">
              <legend>Your online account</legend>
              <p class="muted small">The Coach uses your rating to compare your moves with other players at your level. Games you finish there arrive when you open the app.</p>
              <div class="login">
                <label>
                  Site
                  <select bind:this={siteSelect} bind:value={site} onchange={() => (ratingError = '')}>
                    <option value="">None</option>
                    <option value="lichess">Lichess</option>
                    <option value="chesscom">chess.com</option>
                  </select>
                </label>
                <label>
                  Username
                  <input
                    bind:this={usernameBox}
                    bind:value={username}
                    disabled={!site}
                    autocomplete="username"
                    spellcheck="false"
                    aria-invalid={ratingError ? 'true' : undefined}
                    aria-describedby={ratingError ? 'profile-rating-error' : undefined}
                    oninput={() => (ratingError = '')}
                  />
                </label>
              </div>
              {#if ratingError}
                <p class="error small" id="profile-rating-error" role="alert">{ratingError} Or set Site to None to save without an account.</p>
              {/if}
            </fieldset>
            <div class="actions">
              <button type="button" class="secondary" onclick={() => (editing = false)} disabled={!!saving}>Cancel</button>
              <button type="submit" disabled={!!saving}>{saving || 'Save'}</button>
            </div>
            {#if saveError}<p bind:this={saveErrorLine} class="error small save-error" role="alert">{saveError}</p>{/if}
          </form>
        {:else}
          {#snippet edit(what: string)}<button type="button" class="link" onclick={() => startEdit()} disabled={api.state !== 'online'}>{what}</button>{/snippet}
          <!-- With a rating known, the level only repeats it in a word: somebody rated 1614 read "Casual". -->
          {#if p.rating === null}
            <p class="fact"><strong>Level:</strong> <span data-testid="profile-level">{LEVEL_NAME[p.level]}</span> {@render edit('Edit level and account')}</p>
          {/if}
          <p class="fact">
            <strong>Account:</strong>
            {#if p.ratingSource}{p.ratingSource.username} ({SITE_NAME[p.ratingSource.site]}){#if p.rating !== null}{@render edit('Edit account')}{/if}{:else}<span class="muted">not linked</span>
              <button type="button" class="link" onclick={() => startEdit(true)} disabled={api.state !== 'online'}>Link an account</button>{/if}
          </p>
        {/if}
      </section>

      <YourRating account={p.ratingSource} rating={p.rating} />
    </div>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .page { align-content: start; }
  p { font-size: var(--type-15); margin: 10px 0 0; }
  .small, .muted { font-size: var(--type-14); line-height: 1.35; }
  .fact, .level { display: flex; align-items: center; flex-wrap: wrap; gap: 0 8px; }
  .fact { margin: 0; min-height: var(--tap); border-bottom: 1px solid var(--line); font-size: var(--type-16); }
  .fact > strong {
    font: 500 var(--type-12) var(--mono); color: var(--muted); letter-spacing: var(--space-wide);
    text-transform: uppercase; min-width: 4rem;
  }
  .link { display: inline-flex; align-items: center; margin-left: auto; min-height: var(--tap); font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  .link { background: none; padding: 0; border: 0; border-radius: 0; }
  .link:hover { text-decoration: underline; }
  .level { justify-content: space-between; }
  fieldset:not(:first-child) { margin-top: 22px; }
  .account .muted { padding-top: 10px; margin: 0; }
  .login { display: grid; grid-template-columns: minmax(7.6rem, 36%) minmax(0, 1fr); gap: 9px; margin-top: 10px; }
  .login label { display: grid; gap: 4px; min-width: 0; font-size: var(--type-14); font-weight: var(--weight-strong); }
  .login input, select { min-height: var(--tap); min-width: 0; font-size: var(--type-16); font-weight: var(--weight-text); letter-spacing: var(--space-text); }
  .login input, .login select { width: 100%; }
  input[aria-invalid='true'] { border-color: var(--danger); }
  .actions { display: flex; gap: 9px; margin-top: 18px; border-top: 2px solid var(--text); padding-top: 14px; }
  .actions button { flex: 1; }
  @media (max-width: 360px) {
    .login { grid-template-columns: 7.35rem minmax(0, 1fr); }
    .fact > strong { min-width: 3.4rem; }
  }
</style>
