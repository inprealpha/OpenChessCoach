<script lang="ts">
  // The Player Profile: level, account, rating (YourRating), how often they go wrong, how they play and Lesson progress.
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { PLAYER_LEVELS, type PlayerLevel, type RatingSite } from '@chess-coach/shared/protocol';
  import { decisionsMade } from '@chess-coach/shared/content/course';
  import { SITE_NAME } from '@chess-coach/shared/rating';
  import { RATE_GAMES, type MistakeRate } from '@chess-coach/shared/second-chance';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { lessonCatalogue } from '../lib/content.ts';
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
  /** The Lessons the Player has started or finished; the rest are summed up in one line. */
  const begun = $derived(lessonCatalogue.flatMap((l) => {
    const prog = p?.lessons.find((x) => x.lessonId === l.id);
    return prog ? [{ lesson: l, prog }] : [];
  }));

  // Reviews, Lessons and Puzzles change the Player Profile, so fetch it fresh on every visit.
  $effect(() => {
    void api.changes;
    if (api.state !== 'online') return;
    void profile.load();
  });

  // The rate counts the games Second chances has looked through, so it is asked again while that goes on,
  // and when games come in: they are looked through from then on.
  $effect(() => {
    void api.changes;
    void api.playerPicture;
    if (api.state !== 'online') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    const ask = async () => {
      const r = await api.request('chances.next', {}).catch(() => null);
      if (left) return;
      if (r) rate = r.rate;
      if (r?.scan.running) timer = setTimeout(() => void ask(), 3000);
    };
    void ask();
    return () => { left = true; clearTimeout(timer); };
  });

  /** How often the Player goes wrong; null until the desktop has looked through enough games. */
  let rate = $state.raw<MistakeRate | null>(null);
  const RATE_AFTER = `Shows once your desktop has looked closely at ${RATE_GAMES} of your games. The quicker look for “How you play” goes first.`;
  const perForty = (n: number): string => (Math.abs(n - 1) < 0.05 ? '1 mistake' : `${n.toFixed(1)} mistakes`);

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
      <section aria-label="Lesson progress">
        <h2>Lesson progress</h2>
        {#if begun.length}
          <ul>
            {#each begun as { lesson: l, prog } (l.id)}
              <li>{l.name}: {prog.completed ? 'complete' : `${decisionsMade(prog.step, l.decisions)} of ${l.decisions} decisions`}</li>
            {/each}
          </ul>
          {#if begun.length < lessonCatalogue.length}
            {@const left = lessonCatalogue.length - begun.length}
            <p class="muted browse">{left} more {left === 1 ? 'Lesson' : 'Lessons'} to try. <a href="#/lessons">Browse the Lessons</a></p>
          {/if}
        {:else}
          <p class="muted browse">No Lesson move found yet. <a href="#/lessons">Browse the Lessons</a></p>
        {/if}
        {#if p.puzzles.attempted}
          <p>Puzzles: {p.puzzles.solved} of {p.puzzles.attempted} solved at the first try, without a Hint.</p>
        {:else}
          <p class="muted">No Puzzle finished yet.</p>
        {/if}
      </section>
    </div>

    <div class="column">
      {#if talkBoard.shown && wide.current}<TalkBoard board={talkBoard} onclose={() => picture?.closeBoard()} onanother={picture?.canAsk() ? picture.another : undefined} />{/if}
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
          <!-- With a rating known, the level only repeats it in a word: somebody rated 1614 read "Casual". -->
          {#if p.rating === null}
            <p class="fact"><strong>Level:</strong> <span data-testid="profile-level">{LEVEL_NAME[p.level]}</span></p>
          {/if}
          <p class="fact">
            <strong>Account:</strong>
            {#if p.ratingSource}{p.ratingSource.username} ({SITE_NAME[p.ratingSource.site]}){:else}<span class="muted">not linked</span>
              <button type="button" class="link" onclick={() => startEdit(true)} disabled={api.state !== 'online'}>Link an account</button>{/if}
          </p>
          <button type="button" class="secondary edit" onclick={() => startEdit()} disabled={api.state !== 'online'}>{p.rating === null ? 'Edit level and account' : 'Edit account'}</button>
        {/if}
      </section>

      <YourRating account={p.ratingSource} rating={p.rating} />

      <!-- One number over many games, and nothing about change: the rating above notices that sooner. A
           few games can't show in which opening, or against which kind of move, a Player is weak. -->
      <section aria-label="Your mistakes">
        <h2>Your mistakes</h2>
        {#if rate}
          <p class="rate"><strong data-testid="mistake-rate">{perForty(rate.per40)}</strong> in every 40 moves while the game was open, over your last {rate.games} games.</p>
        {:else}
          <p class="muted">{RATE_AFTER}</p>
        {/if}
        <p class="browse"><a href="#/second-chances">Try your mistakes again</a></p>
      </section>
    </div>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  h2:not(:first-child) { margin-top: 22px; }
  p, ul { font-size: var(--type-15); margin: 10px 0 0; }
  .small, .muted { font-size: var(--type-14); line-height: 1.35; }
  .fact, .browse, .level { display: flex; align-items: center; flex-wrap: wrap; gap: 0 8px; }
  .fact { margin: 0; min-height: var(--tap); border-bottom: 1px solid var(--line); font-size: var(--type-16); }
  .fact > strong {
    font: 500 var(--type-12) var(--mono); color: var(--muted); letter-spacing: var(--space-wide);
    text-transform: uppercase; min-width: 4rem;
  }
  .rate strong { font-size: var(--type-18); }
  .browse { margin-top: 0; }
  .browse + p { margin-top: 0; }
  a, .link { display: inline-flex; align-items: center; margin-left: auto; min-height: var(--tap); font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  .link { background: none; padding: 0; border: 0; border-radius: 0; }
  a:hover, .link:hover { text-decoration: underline; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 10px 0; border-bottom: 1px solid var(--line); }
  .edit { width: 100%; margin-top: 14px; }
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
    .browse { margin-top: 10px; }
    .browse a { margin-left: 0; }
  }
</style>
