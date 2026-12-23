<script lang="ts">
  // The Player Profile: level, rating, how often they go wrong, Goals, Lesson progress and Coach notes.
  import { tick } from 'svelte';
  import { PLAYER_LEVELS, type PlayerLevel, type RatingSite } from '@chess-coach/shared/protocol';
  import { MOVE_GRADES } from '@chess-coach/shared/grader';
  import { decisionsMade } from '@chess-coach/shared/content/course';
  import { habit, RATE_GAMES, type MistakeTrend } from '@chess-coach/shared/second-chance';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { lessonCatalogue } from '../lib/content.ts';
  import PlayQuestions from '../components/PlayQuestions.svelte';
  import { GRADE_LOOK } from '../lib/grades.ts';
  import { profile } from '../lib/profile.svelte.ts';

  let editing = $state(false);
  let level = $state<PlayerLevel>('beginner');
  /** Whether a game's Review is pitched at the game's rating, when it has one (#33). */
  let levelFromGames = $state(false);
  let goals = $state<string[]>([]);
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
    void api.reconnects;
    if (api.state !== 'online') return;
    void profile.load();
    void api.request('chances.next', {}).then((r) => { rate = r.rate; look = habit(r.answered); }, () => undefined);
  });

  /** How often the Player goes wrong; null until the desktop has looked through enough games. */
  let rate = $state.raw<MistakeTrend | null>(null);
  /** What to look for before a move, once there are enough mistakes to say so. */
  let look = $state<string | null>(null);
  const RATE_AFTER = `Shows once your desktop has looked through ${RATE_GAMES} of your games.`;
  const perForty = (n: number): string => (Math.abs(n - 1) < 0.05 ? '1 mistake' : `${n.toFixed(1)} mistakes`);
  function trend({ before, change }: MistakeTrend): string {
    if (!before) return 'With 40 games it can say whether that is changing.';
    const then = `It was ${before.per40.toFixed(1)} over the ${before.games} games before.`;
    if (change === 'fewer') return `Fewer than before. ${then}`;
    if (change === 'more') return `More than before. ${then}`;
    return `${then} That difference is small enough to be chance.`;
  }

  /** Opens the form; from "Link an account" it starts at the Site, the part the Player came for. */
  async function startEdit(atAccount = false): Promise<void> {
    if (!p) return;
    level = p.level;
    levelFromGames = p.levelFromGames;
    goals = p.goals.length ? [...p.goals] : [''];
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
      profile.set(await api.request('profile.update', { level, levelFromGames, goals: goals.map((g) => g.trim()).filter(Boolean), ...account }));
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
    // The error sits under Save, which on a phone can be the bottom of the screen: bring it into view.
    if (saveError) {
      await tick();
      saveErrorLine?.scrollIntoView({ block: 'nearest' });
    }
  }

  async function deleteNote(id: number): Promise<void> {
    try {
      profile.set(await api.request('profile.deleteNote', { noteId: id }));
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Could not delete the note.';
    }
  }

  const LEVEL_NAME: Record<PlayerLevel, string> = { beginner: 'Beginner', casual: 'Casual', club: 'Club' };
  const SITE_NAME = { lichess: 'Lichess', chesscom: 'chess.com' };
</script>

<section class="screen profile">
  <h1>Player Profile</h1>
  {#if !p}
    <p class="muted">Your Player Profile lives on your desktop, which hasn’t been reached yet.</p>
  {:else}
    {#if api.state === 'offline'}
      <!-- Says why the buttons below are greyed out. -->
      <p class="card muted" role="note">Your Player Profile lives on your desktop, which can’t be reached right now. You can change it once it’s back.</p>
    {/if}
    <div class="column">
      <section class="card details" aria-label="Level, account and Goals">
        {#if editing}
          <form onsubmit={(event) => { event.preventDefault(); void save(); }}>
            <label class="level">
              Level
              <select bind:value={level} aria-label="Level">
                {#each PLAYER_LEVELS as l (l)}<option value={l}>{LEVEL_NAME[l]}</option>{/each}
              </select>
            </label>
            <label class="check">
              <input type="checkbox" bind:checked={levelFromGames} aria-describedby="profile-game-level" />
              Pitch each Review at the game’s rating
            </label>
            <p class="muted small" id="profile-game-level">
              Lichess and chess.com games record the players’ ratings. With this on, new Reviews of those games, and your Why Questions about them,
              follow the game’s rating instead of your level.
            </p>
            <fieldset class="account">
              <legend>Your online account</legend>
              <p class="muted small">The Coach uses your rating to compare your moves with other players at your level. Games you finish there arrive when you open the app, starting with the last 30 days.</p>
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
            <fieldset class="goals">
              <legend>Goals</legend>
              {#each goals as _, i (i)}
                <div class="row">
                  <input bind:value={goals[i]} aria-label={`Goal ${i + 1}`} maxlength="100" />
                  {#if i === goals.length - 1 && goals.length < 5}
                    <button type="button" class="secondary" onclick={() => (goals = [...goals, ''])}>Add a Goal</button>
                  {/if}
                </div>
              {/each}
            </fieldset>
            <div class="actions">
              <button type="button" class="secondary" onclick={() => (editing = false)} disabled={!!saving}>Cancel</button>
              <button type="submit" disabled={!!saving}>{saving || 'Save'}</button>
            </div>
            {#if saveError}<p bind:this={saveErrorLine} class="error small save-error" role="alert">{saveError}</p>{/if}
          </form>
        {:else}
          <p class="fact">
            <strong>Level:</strong> <span data-testid="profile-level">{LEVEL_NAME[p.level]}</span>
            {#if p.levelFromGames}<span class="muted small">(Reviews follow the game’s rating when it has one)</span>{/if}
          </p>
          <p class="fact">
            <strong>Rating:</strong>
            {#if p.rating && p.ratingSource}{p.rating} ({SITE_NAME[p.ratingSource.site]}, {p.ratingSource.username}){:else if p.ratingSource}<span class="muted">not looked up yet</span> ({SITE_NAME[p.ratingSource.site]}, {p.ratingSource.username}){:else}<span class="muted">not linked</span>
              <button type="button" class="link" onclick={() => startEdit(true)} disabled={api.state !== 'online'}>Link an account</button>{/if}
          </p>
          <h2>Goals</h2>
          {#if p.goals.length}
            <ul aria-label="Goals">{#each p.goals as g (g)}<li>{g}</li>{/each}</ul>
          {:else}<p class="muted">No Goals yet.</p>{/if}
          <button type="button" class="secondary edit" onclick={() => startEdit()} disabled={api.state !== 'online'}>Edit level, account and Goals</button>
        {/if}
      </section>

      <!-- One number over many games, and a change only when chance doesn't explain it (ADR 0016). A
           few games can't show in which opening, or against which kind of move, a Player is weak. -->
      <section class="card" aria-label="Your mistakes">
        <h2>Your mistakes</h2>
        {#if rate}
          <p class="rate"><strong data-testid="mistake-rate">{perForty(rate.recent.per40)}</strong> in every 40 moves, over your last {rate.recent.games} games.</p>
          <p class="muted small">{trend(rate)}</p>
        {:else}
          <p class="muted">{RATE_AFTER}</p>
        {/if}
        {#if look}<p>{look}</p>{/if}
        <p class="browse"><a href="#/second-chances">Try your mistakes again</a></p>
      </section>
    </div>

    <div class="column">
      <PlayQuestions />
      <section class="card" aria-label="Lesson progress">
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
          <p class="muted browse">No Lessons started yet. <a href="#/lessons">Browse the Lessons</a></p>
        {/if}
        {#if p.puzzles.attempted}
          <p>Puzzles: {p.puzzles.solved} solved first time out of {p.puzzles.attempted}.</p>
        {:else}
          <p class="muted">No Puzzles tried yet.</p>
        {/if}
      </section>

      {#if Object.keys(p.gradeCounts).length}
        <section class="card grades" aria-label="Move Grades by opening">
          <h2>Move Grades by opening</h2>
          <!-- In a narrow column use the board's symbols and a legend, keeping each name for screen readers. -->
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Opening</th>
                  {#each MOVE_GRADES as g (g)}
                    <th scope="col" class="grade">
                      <span class="name">{g}</span>
                      <span class="symbol" aria-hidden="true" style:background={GRADE_LOOK[g].light} style:color={GRADE_LOOK[g].dark}>{GRADE_LOOK[g].symbol}</span>
                    </th>
                  {/each}
                </tr>
              </thead>
              <tbody>
                {#each Object.entries(p.gradeCounts) as [opening, counts] (opening)}
                  <tr><td>{opening}</td>{#each MOVE_GRADES as g (g)}<td>{counts[g] ?? 0}</td>{/each}</tr>
                {/each}
              </tbody>
            </table>
          </div>
          <!-- Non-breaking spaces keep each symbol with its name, so lines break only between entries. -->
          <p class="legend muted small" aria-hidden="true">{MOVE_GRADES.map((g) => `${GRADE_LOOK[g].symbol}\u00a0${g}`).join('\u00a0· ')}</p>
        </section>
      {/if}

      <section class="card" aria-label="Coach notes">
        <h2>Coach notes</h2>
        <p class="muted small">Short notes the Coach added when it noticed something new. Delete any that are wrong.</p>
        {#if p.notes.length}
          <ul class="notes">
            {#each p.notes as n (n.id)}
              <li>
                <span>{n.text}</span>
                <button type="button" class="secondary" onclick={() => deleteNote(n.id)} aria-label={`Delete note: ${n.text}`} disabled={api.state !== 'online'}>Delete</button>
              </li>
            {/each}
          </ul>
        {:else}<p class="muted">No notes yet.</p>{/if}
      </section>
    </div>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .profile {
    max-width: 45rem; padding: clamp(16px, 4vw, 32px); display: grid;
    grid-template-columns: minmax(0, 1fr); gap: 22px;
  }
  .column { min-width: 0; display: flex; flex-direction: column; gap: 24px; }
  .profile > :not(.column) { grid-column: 1 / -1; }
  .profile .card { min-width: 0; margin: 0; padding: 0; background: none; border: 0; border-radius: 0; overflow-wrap: anywhere; }
  h1 {
    margin: 0; padding-bottom: 17px; border-bottom: 2px solid var(--text);
    font-size: clamp(25px, 6.6vw, 32px); font-weight: 755; letter-spacing: -.049em;
  }
  h2, legend, .level {
    font-size: 1.25rem; line-height: 1.2; font-weight: 680; letter-spacing: -.036em;
    margin: 0; padding: 0 0 10px; border-bottom: 1px solid var(--text);
  }
  h2:not(:first-child) { margin-top: 22px; }
  p, ul { font-size: .96rem; margin: 10px 0 0; }
  .small, .muted { font-size: .9rem; line-height: 1.35; }
  .fact, .browse, .level, .notes li { display: flex; align-items: center; flex-wrap: wrap; gap: 0 8px; }
  .fact { margin: 0; min-height: var(--tap); border-bottom: 1px solid var(--line); font-size: 1rem; }
  .fact > strong {
    font: 500 .75rem var(--mono); color: var(--muted); letter-spacing: .04em;
    text-transform: uppercase; min-width: 4rem;
  }
  .fact .small { flex-basis: 100%; padding-bottom: 10px; }
  .rate strong { font-size: 1.15rem; }
  .browse { margin-top: 0; }
  .browse + p { margin-top: 0; }
  a, .link { display: inline-flex; align-items: center; margin-left: auto; min-height: var(--tap); font-size: .9rem; font-weight: 620; color: var(--accent); text-decoration: none; }
  .link { background: none; padding: 0; border: 0; border-radius: 0; }
  a:hover, .link:hover { text-decoration: underline; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 10px 0; border-bottom: 1px solid var(--line); }
  .notes li { flex-wrap: nowrap; justify-content: space-between; gap: 12px; }
  .notes button { flex: none; }
  button { min-height: var(--tap); border-radius: 13px; padding-inline: 13px; font-size: .9375rem; }
  .edit { width: 100%; margin-top: 14px; }
  .level { justify-content: space-between; }
  .profile label.check {
    display: flex; align-items: start; gap: 12px; min-height: var(--tap); cursor: pointer;
    font-weight: 600; line-height: 1.24; letter-spacing: -.022em; padding: 15px 0 6px;
  }
  .check input { width: 20px; height: 20px; flex: none; margin: 0; accent-color: var(--text); cursor: pointer; }
  .check + .muted { margin: 0 0 0 32px; }
  fieldset { min-width: 0; border: 0; padding: 0; margin: 22px 0 0; }
  legend { float: left; width: 100%; }
  legend + * { clear: both; }
  .account .muted { padding-top: 10px; margin: 0; }
  .login { display: grid; grid-template-columns: minmax(7.6rem, 36%) minmax(0, 1fr); gap: 9px; margin-top: 10px; }
  .login label { display: grid; gap: 4px; min-width: 0; font-size: .875rem; font-weight: 570; }
  .login input, .row input, select { min-height: var(--tap); min-width: 0; font-size: 1rem; font-weight: 450; letter-spacing: -.015em; }
  .login input, .login select { width: 100%; }
  input[aria-invalid='true'] { border-color: var(--danger); }
  .row, .actions { display: flex; gap: 9px; padding-top: 10px; }
  .row input, .actions button { flex: 1; }
  .row button { font-size: .89rem; }
  .actions { margin-top: 18px; border-top: 2px solid var(--text); padding-top: 14px; }
  /* Wrap the opening, keeping grade names and counts intact. A profile column can be narrower
     on a small laptop than on a tablet. Only very large counts should need to scroll. */
  .grades { container-type: inline-size; }
  .table-scroll { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-size: .875rem; }
  th, td { border-bottom: 1px solid var(--line); padding: 8px 5px; text-align: center; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; padding-left: 0; }
  td:first-child { white-space: normal; }
  th { font-weight: 610; }
  td:not(:first-child) { font: 500 .875rem var(--mono); }
  .symbol, .legend { display: none; }
  @container (max-width: 28rem) {
    th.grade, td:not(:first-child) { width: 2.4rem; }
    th.grade { position: relative; }
    .grade .name {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
    }
    .symbol { display: inline-block; min-width: 1.6rem; padding: 1px 4px; border-radius: 4px; font-weight: 700; }
    .legend { display: block; font-size: .8125rem; line-height: 1.55; }
  }
  @media (max-width: 360px) {
    .profile { padding-inline: 12px; }
    h2, legend, .level { font-size: 1.125rem; }
    .login { grid-template-columns: 7.35rem minmax(0, 1fr); }
    .fact > strong { min-width: 3.4rem; }
    .browse { margin-top: 10px; }
    .browse a { margin-left: 0; }
  }
  @media (min-width: 920px) {
    .profile { max-width: 72rem; grid-template-columns: 1fr 1fr; column-gap: clamp(40px, 5vw, 72px); }
  }
</style>
