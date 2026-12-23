<script lang="ts">
  // First run, in two steps on a desktop: first the phone, where most people play chess (its QR
  // code, which the Player can put off), then the Player's level, an optional Lichess or chess.com
  // username for their rating, and a few Goals. It points to the Lessons and the first one for the
  // chosen level, which the Player can skip. A phone or tablet, or a desktop with a phone paired,
  // starts at the second step.
  import { tick } from 'svelte';
  import { suggestNext } from '@chess-coach/shared/content/course';
  import { BANDS } from '@chess-coach/shared/content/lessons';
  import { PLAYER_LEVELS, type PlayerLevel, type RatingSite } from '@chess-coach/shared/protocol';
  import PhonePairing from '../components/PhonePairing.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { lessonCatalogue } from '../lib/content.ts';
  import { foldOpen, rememberFold } from '../lib/folds.ts';
  import { phone } from '../lib/phone.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { onPhoneOrTablet } from '../lib/this-device.ts';
  import Icon from '../score/Icon.svelte';

  const LEVEL_TEXT: Record<PlayerLevel, { name: string; description: string }> = {
    beginner: { name: 'Beginner', description: 'I know how the pieces move.' },
    casual: { name: 'Casual', description: 'I play now and then and know some basics.' },
    club: { name: 'Club', description: 'I play regularly and know some opening theory.' },
  };
  const SUGGESTED = ['Stop blundering pieces', 'Learn the Italian Game', 'Learn the Caro-Kann Defence'];
  const DRAFT_KEY = 'occ.firstRunDraft';

  interface FirstRunDraft {
    level?: PlayerLevel;
    site?: RatingSite | '';
    username?: string;
    goals?: string[];
  }

  function loadDraft(): FirstRunDraft {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as FirstRunDraft;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function clearDraft(): void {
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignore restricted storage.
    }
  }

  /** Set up already when this screen opened (`#/first-run` typed in): saving here is then the Player's own choice. */
  const setUpBefore = profile.profile?.onboarded === true;
  const draft = setUpBefore ? {} : loadDraft();

  let level = $state<PlayerLevel>(
    draft.level && (PLAYER_LEVELS as readonly string[]).includes(draft.level) ? draft.level : (profile.profile?.level ?? 'beginner'),
  );
  /**
   * Where the Lessons start for the level chosen above: a casual or club Player skips the beginner
   * ones, unless a rating linked before says otherwise (ADR 0012).
   */
  const firstLesson = $derived(suggestNext(lessonCatalogue, profile.profile?.lessons ?? [], { level, rating: profile.profile?.rating ?? null })?.lesson);
  let site = $state<RatingSite | ''>(draft.site === 'lichess' || draft.site === 'chesscom' ? draft.site : '');
  let username = $state(typeof draft.username === 'string' ? draft.username : '');
  let goals = $state<string[]>(
    Array.isArray(draft.goals) && draft.goals.length && draft.goals.every((g) => typeof g === 'string')
      ? [...draft.goals]
      : profile.profile?.goals.length
        ? [...profile.profile.goals]
        : [''],
  );
  let error = $state('');
  /** Why the site couldn't give a rating: shown beside the Username box, which it is about. */
  let ratingError = $state('');
  let account = $state<HTMLFieldSetElement>();
  let usernameBox = $state<HTMLInputElement>();
  let busy = $state(false);
  const ideas = $derived(SUGGESTED.filter((idea) => !goals.includes(idea)));
  let moreIdeas = $state(foldOpen('first-run-ideas', false));
  let goalFields = $state<HTMLFieldSetElement>();

  async function addGoal(): Promise<void> {
    goals = [...goals, ''];
    await tick();
    goalFields?.querySelectorAll('input')[goals.length - 1]?.focus();
  }

  $effect(() => {
    if (setUpBefore) return;
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ level, site, username, goals }));
    } catch {
      // Ignore restricted storage.
    }
  });

  /** Null until the desktop says whether to ask for the phone. */
  let step = $state<'phone' | 'about' | null>(onPhoneOrTablet ? 'about' : null);
  /** The phone step was shown, so the steps are numbered. */
  let askedPhone = $state(false);
  let aboutHeading = $state<HTMLHeadingElement>();
  let continueButton = $state<HTMLButtonElement>();

  // Asked afresh, not from an answer kept since before a dropped connection. Offline, the form
  // waits for the desktop anyway, and the main menu asks about the phone later.
  $effect(() => {
    if (step !== null) return;
    if (api.state === 'offline') step = 'about';
    else if (api.state === 'online') {
      void phone.load().then(() => {
        if (step !== null) return;
        askedPhone = phone.info?.phone.remind === true;
        step = askedPhone ? 'phone' : 'about';
      });
    }
  });

  // When the phone pairs, Continue here replaces the button that may have had the focus.
  $effect(() => {
    if (continueButton && (document.activeElement === document.body || document.activeElement === null)) continueButton.focus();
  });

  /** On to the Player's questions, with the focus on their heading rather than lost with the phone step. */
  async function toAbout(): Promise<void> {
    step = 'about';
    await tick();
    aboutHeading?.focus();
  }

  /** Puts the phone off for a few days; the main menu asks again then. */
  async function phoneLater(): Promise<void> {
    busy = true;
    await phone.later();
    busy = false;
    await toAbout();
  }

  /** Whether the Player finished setting up on another device, such as the phone, while this screen was open. */
  async function setUpElsewhere(): Promise<boolean> {
    if (setUpBefore) return false;
    await profile.load();
    return profile.profile?.onboarded === true;
  }

  /** The phone paired: if the Player set up there too, the main menu, rather than this form a second time. */
  async function continueHere(): Promise<void> {
    busy = true;
    const elsewhere = await setUpElsewhere();
    busy = false;
    if (elsewhere) router.go('menu');
    else await toAbout();
  }

  async function finish(next: 'lessons' | 'menu'): Promise<void> {
    error = '';
    ratingError = '';
    busy = true;
    try {
      // Both devices showed this form: the answers saved first stay, rather than these replacing them.
      if (await setUpElsewhere()) {
        router.go(next);
        return;
      }
      const cleanGoals = goals.map((g) => g.trim()).filter(Boolean);
      let updated = await api.request('profile.update', { level, goals: cleanGoals });
      if (site && username.trim()) {
        try {
          updated = await api.request('profile.update', { rating: { site, username: username.trim() } });
        } catch (err) {
          if (!(err instanceof ApiError) || err.code === 'offline') throw err;
          // Bring the optional field and its error into view together.
          ratingError = err.message;
          await tick();
          usernameBox?.focus({ preventScroll: true });
          account?.scrollIntoView({ block: 'center' });
          return;
        }
      }
      updated = await api.request('profile.update', { onboarded: true });
      clearDraft();
      profile.set(updated);
      router.go(next);
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Something went wrong. Try again.';
    } finally {
      busy = false;
    }
  }
</script>

<section class="screen first-run">
  <header>
    <h1>Welcome to your chess Coach</h1>
    {#if step === 'phone'}
      <p class="muted">Play, learn and review your games with Stockfish. No account needed.</p>
    {:else if step === 'about'}
      <p class="muted">Pick a level. You can change it later.</p>
    {/if}
  </header>
  {#if step === 'phone' && phone.info}
    <section class="card phone-step" aria-labelledby="phone-step-title">
      <div class="step"><h2 id="phone-step-title">Play on your phone</h2><span class="meta">Step 1 of 2</span></div>
      <p>Use the same Wi-Fi as this desktop. Keep your pairing code private.</p>
      <PhonePairing info={phone.info} />
      <div class="next">
        {#if phone.info.phone.paired}
          <p>Carry on setting up on your phone, or here.</p>
          <button type="button" bind:this={continueButton} onclick={continueHere} disabled={busy}>Continue here</button>
        {:else}
          <button type="button" class="secondary" onclick={phoneLater} disabled={busy}>I’ll do it later</button>
        {/if}
      </div>
    </section>
  {:else if step === 'about'}
    {#if askedPhone}
      <div class="step">
        <h2 class="about" tabindex="-1" bind:this={aboutHeading}>About you</h2>
        <span class="meta">Step 2 of 2</span>
      </div>
    {/if}

    <fieldset class="card levels">
      <legend>Your level <span class="meta">Online play</span></legend>
      {#each PLAYER_LEVELS as l (l)}
        {@const { name, description } = LEVEL_TEXT[l]}
        <label class="option">
          <input type="radio" name="level" value={l} bind:group={level}
            aria-label={`${name}: ${description} Online: rated ${BANDS[l].label}.`} />
          <span class="choice">
            <span class="name">{name} <span class="meta">{BANDS[l].label}</span></span>
            <span class="muted">{description}</span>
          </span>
        </label>
      {/each}
    </fieldset>

    <div class="card suggest">
      {#if firstLesson}
        <p class="lesson" aria-live="polite">
          <span class="meta">Start here</span>
          <strong><span class="visually-hidden">At your level, the first Lesson is</span> {firstLesson.name}.</strong>
        </p>
      {/if}
      {#if api.state !== 'online'}
        <p class="muted" role="note">Connect to your desktop to save your answers and continue.</p>
      {/if}
      <div class="actions">
        <button type="button" class="secondary" onclick={() => finish('menu')} disabled={busy || api.state !== 'online'}>Skip to the main menu</button>
        <button type="button" onclick={() => finish('lessons')} disabled={busy || api.state !== 'online'}>Start with the Lessons</button>
      </div>
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}

    <p class="muted">Games and goals are saved on your desktop. If you turn on the Coach, your chosen service can process positions, moves, Engine lines, questions, goals and profile notes. Its rates and privacy terms apply.</p>
    <fieldset class="card account" bind:this={account} aria-label="Your online account (optional)">
      <legend>Your online account <span class="meta">Optional</span></legend>
      <p class="muted">With your public username, the app looks up your rating and brings in the games you finish there, starting with the last 30 days.</p>
      <div class="login">
        <label>
          Site
          <select bind:value={site} onchange={() => (ratingError = '')}>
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
            aria-describedby={ratingError ? 'rating-error' : undefined}
            oninput={() => (ratingError = '')}
          />
        </label>
      </div>
      {#if ratingError}
        <p class="error" id="rating-error" role="alert">{ratingError} Or set Site to None to carry on without an account.</p>
      {/if}
    </fieldset>

    <fieldset class="card goals" bind:this={goalFields}>
      <legend>Your Goals <span class="meta">Optional</span></legend>
      {#each goals as _, i (i)}
        <div class="row">
          <input bind:value={goals[i]} placeholder={i === 0 ? 'Learn the Italian Game' : `Goal ${i + 1}`} aria-label={`Goal ${i + 1}`} maxlength="100" />
          {#if goals.length === 1}
            <button type="button" class="secondary" onclick={addGoal}>Add a Goal</button>
          {:else}
            <button type="button" class="secondary remove" onclick={() => (goals = goals.filter((__, j) => j !== i))} aria-label={`Remove Goal ${i + 1}`}>
              <Icon name="close" />
            </button>
          {/if}
        </div>
      {/each}
      {#if goals.length < 5}
        <div class="ideas">
          {#if goals.length > 1}<button type="button" class="secondary" onclick={addGoal}>Add a Goal</button>{/if}
          {#each ideas as idea, i (idea)}
            {#if i === 1}
              <button type="button" class="link" aria-expanded={moreIdeas} onclick={() => {
                moreIdeas = !moreIdeas;
                rememberFold('first-run-ideas', moreIdeas);
              }}>{moreIdeas ? 'Fewer ideas' : '+ More ideas'}</button>
            {/if}
            {#if i === 0 || moreIdeas}
              <button type="button" class="link" onclick={() => (goals = [...goals.filter(Boolean), idea])}>+ {idea}</button>
            {/if}
          {/each}
        </div>
      {/if}
    </fieldset>
  {:else}
    <p class="muted">Loading…</p>
  {/if}
</section>

<style>
  .first-run {
    max-width: 45rem; padding: 16px clamp(16px, 4vw, 32px); display: flex; flex-direction: column; gap: 18px;
  }
  header { padding-bottom: 10px; border-bottom: 2px solid var(--text); }
  h1 { font-size: clamp(21px, 6.4vw, 32px); font-weight: 755; letter-spacing: -.049em; margin: 0; }
  p { margin: 0; }
  header p { margin-top: 5px; }
  .muted, .error { font-size: .9rem; line-height: 1.35; }
  .first-run .card { min-width: 0; margin: 0; padding: 0; background: none; border: 0; border-radius: 0; }
  legend, .step, .name, .lesson { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  legend, h2 { font-size: 1.25rem; font-weight: 680; letter-spacing: -.036em; line-height: 1.2; margin: 0; }
  legend, .phone-step .step { padding: 0 0 12px; border-bottom: 1px solid var(--text); }
  legend { float: left; width: 100%; }
  legend + * { clear: both; }
  .meta {
    color: var(--muted); font: 500 .6875rem/1.35 var(--mono); letter-spacing: .035em;
    text-transform: uppercase; flex: none;
  }
  .first-run label.option {
    display: flex; align-items: center; width: 100%; gap: 12px; padding: 9px 0;
    border-bottom: 1px solid var(--line); cursor: pointer;
  }
  input[type='radio'] {
    width: 20px; height: 20px; margin: 0; flex: none; accent-color: var(--text); cursor: pointer;
  }
  .choice { flex: 1; }
  .name { font-size: 1.0625rem; font-weight: 665; letter-spacing: -.025em; line-height: 1.24; }
  .choice .muted { display: block; margin-top: 1px; }
  .account p { padding-top: 10px; }
  .login { display: grid; grid-template-columns: minmax(7.6rem, 36%) minmax(0, 1fr); gap: 9px; margin-top: 10px; }
  .login label { display: grid; gap: 4px; min-width: 0; font-size: .875rem; font-weight: 570; }
  .login input, .row input, select {
    min-width: 0; width: 100%; min-height: var(--tap); font-size: 1rem; font-weight: 450;
    padding-inline: 11px;
  }
  input::placeholder { color: var(--muted); opacity: 1; }
  input[aria-invalid='true'] { border-color: var(--danger); }
  .row { display: flex; gap: 9px; padding-top: 9px; }
  .goals legend + .row { padding-top: 12px; }
  .row input { flex: 1; }
  button { border-radius: 13px; min-height: var(--tap); padding: 8px 13px; font-size: .9375rem; }
  .row button, .ideas button { font-size: .89rem; }
  button.remove { display: grid; place-items: center; width: var(--tap); padding: 0; }
  .ideas { display: flex; align-items: center; flex-wrap: wrap; column-gap: 16px; padding-top: 2px; }
  .ideas:has(.secondary) { padding-top: 9px; }
  button.link { background: none; color: var(--accent); border-radius: 0; padding: 0; }
  button.link:hover { text-decoration: underline; }
  .first-run .suggest { padding-top: 12px; border-top: 2px solid var(--text); display: grid; gap: 12px; }
  .first-run label.option:last-child { border-bottom: none; padding-bottom: 0; }
  .lesson strong { text-align: right; font-weight: 635; letter-spacing: -.025em; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .actions button { padding-inline: 6px; font-size: clamp(14px, 3.8vw, 16px); line-height: 1.2; }
  .about:focus { outline: none; }
  .phone-step > p { margin: 14px 0; }
  .next { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; margin-top: 16px; }
  @media (min-width: 680px) {
    .first-run { gap: 16px; }
    .first-run label.option { padding-block: 7px; }
    legend { padding-bottom: 8px; }
  }
  @media (max-width: 360px) {
    .first-run { padding-inline: 12px; }
    legend, h2 { font-size: 1.125rem; }
    .login { grid-template-columns: 7.35rem minmax(0, 1fr); }
    .actions button { padding-inline: 10px; text-wrap: balance; }
  }
</style>
