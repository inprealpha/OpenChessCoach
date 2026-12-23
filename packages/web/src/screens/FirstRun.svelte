<script lang="ts">
  // First run: where the Player plays online comes first, because their own games are the best thing
  // the app has to show them. A Lichess or chess.com username gives the rating, the rating gives the
  // level, and their games come in at once. "I don't play online" asks for a level instead, with a
  // few Goals. A desktop with no phone paired then asks for the phone, which the Player can put off,
  // while their games arrive.
  import { tick } from 'svelte';
  import { suggestNext } from '@chess-coach/shared/content/course';
  import { BANDS, bandFor } from '@chess-coach/shared/content/lessons';
  import { PLAYER_LEVELS, type CoachProviderInfo, type CoachSelection, type PlayerLevel, type PlayerProfile, type RatingSite } from '@chess-coach/shared/protocol';
  import ShareUsage from '../components/ShareUsage.svelte';
  import PhonePairing from '../components/PhonePairing.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { lessonCatalogue } from '../lib/content.ts';
  import { foldOpen, rememberFold } from '../lib/folds.ts';
  import { newGames } from '../lib/new-games.svelte.ts';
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
  const SITES: { site: RatingSite; name: string }[] = [
    { site: 'lichess', name: 'Lichess' },
    { site: 'chesscom', name: 'chess.com' },
  ];
  const DRAFT_KEY = 'occ.firstRunDraft';

  interface FirstRunDraft {
    level?: PlayerLevel;
    site?: RatingSite | '';
    username?: string;
    goals?: string[];
    step?: string;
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

  let step = $state<'where' | 'level' | 'coach' | 'phone'>(draft.step === 'level' ? 'level' : 'where');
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
  /** Why the site couldn't give a rating: shown under the Username box, which it is about. */
  let ratingError = $state('');
  /** The site can't be asked now: the Player goes on, and their rating and games come later by themselves. */
  let siteBusy = $state(false);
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
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ level, site, username, goals, step }));
    } catch {
      // Ignore restricted storage.
    }
  });

  /** Coaches signed in on the desktop, offered to a new Player: nobody else's choice is asked for again. */
  const signedIn = $derived(!setUpBefore && api.coach.provider === 'off' ? (api.coachProviders ?? []).filter((p) => p.available) : []);
  /** Those the Player was asked about, kept once one is chosen. */
  let coaches = $state<CoachProviderInfo[]>([]);
  const phoneAsked = $derived(!onPhoneOrTablet && (step === 'phone' || phone.info?.phone.remind === true));
  /** What is asked after the first questions, so the steps are numbered. */
  const later = $derived([...(coaches.length || signedIn.length ? ['coach'] : []), ...(phoneAsked ? ['phone'] : [])]);
  let coachHeading = $state<HTMLHeadingElement>();
  /** Where the Player goes once the phone has been asked for. */
  let destination = 'menu';
  let levels = $state<HTMLFieldSetElement>();
  let where = $state<HTMLFormElement>();
  let phoneHeading = $state<HTMLHeadingElement>();
  let continueButton = $state<HTMLButtonElement>();

  // Asked afresh, not from an answer kept since before a dropped connection.
  $effect(() => {
    if (!onPhoneOrTablet && api.state === 'online') void phone.load();
  });

  // When the phone pairs, Continue here replaces the button that may have had the focus.
  $effect(() => {
    if (continueButton && (document.activeElement === document.body || document.activeElement === null)) continueButton.focus();
  });

  /** The other question, with the focus on it rather than lost with the button that led there. */
  async function ask(next: 'where' | 'level'): Promise<void> {
    step = next;
    error = ratingError = '';
    siteBusy = next === 'level' && siteBusy;
    await tick();
    scrollTo(0, 0);
    const box = next === 'level' ? levels : where;
    (box?.querySelector<HTMLInputElement>('input:checked') ?? box?.querySelector('input'))?.focus({ preventScroll: true });
  }

  /**
   * Whether the Player finished setting up on another device, such as the phone, while this screen
   * was open. Only asked: the app would leave this screen the moment it read so in the Profile.
   */
  async function setUpElsewhere(): Promise<boolean> {
    return !setUpBefore && (await api.request('profile.get', {})).onboarded;
  }

  /** First run is done: the app behind it opens, with the Player Profile as the desktop has it now. */
  function leave(): void {
    clearDraft();
    router.go(destination);
    void profile.load();
  }

  async function putPhoneOff(): Promise<void> {
    busy = true;
    await phone.later();
    leave();
  }

  /**
   * Saves what the Player answered and goes on. The desktop counts them as set up before it asks for
   * the phone, so a phone that pairs opens the app rather than these questions again; this page
   * hears of it in `leave`, or it would be gone already.
   */
  async function save(answers: () => Promise<PlayerProfile>): Promise<void> {
    error = ratingError = '';
    busy = true;
    try {
      // Both devices showed this form: the answers saved first stay, rather than these replacing them.
      if (await setUpElsewhere()) return leave();
      profile.set(await answers());
      await api.request('profile.update', { onboarded: true });
      if (!onPhoneOrTablet) await phone.load();
      if (!signedIn.length) return await askForPhone();
      coaches = signedIn;
      step = 'coach';
      await tick();
      scrollTo(0, 0);
      coachHeading?.focus({ preventScroll: true });
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Something went wrong. Try again.';
    } finally {
      busy = false;
    }
  }

  async function askForPhone(): Promise<void> {
    if (!phoneAsked) return leave();
    step = 'phone';
    await tick();
    scrollTo(0, 0);
    phoneHeading?.focus({ preventScroll: true });
  }

  /** Nothing goes to a Coach before this choice. */
  async function chooseCoach(provider: CoachSelection): Promise<void> {
    busy = true;
    error = '';
    try {
      await api.request('settings.update', { coachProvider: provider });
      await askForPhone();
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Something went wrong. Try again.';
    } finally {
      busy = false;
    }
  }

  /** Another site or name: what the last one led to no longer holds. */
  function typedAgain(): void {
    ratingError = '';
    siteBusy = false;
  }

  /** Links the account, and takes the level from its rating. */
  async function link(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const name = username.trim();
    if (!site || !name) {
      ratingError = site ? 'Type your username there.' : 'Choose Lichess or chess.com first.';
      (site ? usernameBox : where?.querySelector('input'))?.focus();
      return;
    }
    const rating = { site, username: name };
    destination = 'menu';
    await save(async () => {
      try {
        const linked = await api.request('profile.update', { rating });
        return await api.request('profile.update', { level: bandFor(level, linked.rating) });
      } catch (err) {
        if (!(err instanceof ApiError) || err.code === 'offline') throw err;
        siteBusy = err.code === 'rate-limited' || err.code === 'site-unreachable';
        ratingError = siteBusy
          ? `${site === 'lichess' ? 'Lichess' : 'chess.com'} can’t answer right now. Carry on: your games come in by themselves once it can.`
          : err.message;
        await tick();
        if (!siteBusy) usernameBox?.focus();
        throw err;
      }
    });
    // Said once, under the box it is about.
    if (ratingError) error = '';
  }

  async function finish(next: string): Promise<void> {
    destination = next;
    const account = siteBusy && site ? { rating: { site, username: username.trim(), later: true } } : {};
    await save(() => api.request('profile.update', { level, goals: goals.map((g) => g.trim()).filter(Boolean), ...account }));
  }
</script>

{#snippet connect()}
  {#if api.state !== 'online'}
    <p class="muted" role="note">Connect to your desktop to save your answers and continue.</p>
  {/if}
{/snippet}

{#snippet privacy()}
  <p class="muted">Your games stay on your desktop.</p>
  <ShareUsage />
{/snippet}

<section class="screen first-run">
  <header>
    <h1>Welcome to OpenChessCoach</h1>
    <div class="lead">
      <p class="muted">
        {#if step === 'where'}It works on its own, and gets a Coach you can talk to if you have Claude or Codex.
        {:else if step === 'level'}Pick a level. You can change it later.
        {:else if step === 'coach'}You can change this in Settings.
        {:else}Most people play chess on their phone.{/if}
      </p>
      {#if later.length}<span class="meta">Step {later.indexOf(step) + 2} of {later.length + 1}</span>{/if}
    </div>
  </header>
  {#if step === 'phone' && phone.info}
    {@const linked = profile.profile?.ratingSource}
    {#if linked && profile.profile?.rating}
      {@const { rating, level } = profile.profile}
      <div class="found" role="status">
        <p><strong>Rated {rating} on {linked.site === 'lichess' ? 'Lichess' : 'chess.com'}.</strong> The app starts you at {LEVEL_TEXT[level].name}.</p>
        <p class="muted">
          {#if newGames.found.count}{newGames.found.count} {newGames.found.count === 1 ? 'game is' : 'games are'} in. The app is looking for moves worth another try.
          {:else if newGames.looking}Bringing in your games from the last 30 days…
          {:else}No games from the last 30 days came in. You can import older ones later.{/if}
        </p>
      </div>
    {/if}
    <section class="card phone-step" aria-labelledby="phone-step-title">
      <h2 id="phone-step-title" tabindex="-1" bind:this={phoneHeading}>Play on your phone</h2>
      <p>Use the same Wi-Fi as this desktop. Keep your pairing code private.</p>
      <PhonePairing info={phone.info} />
      <div class="next">
        {#if phone.info.phone.paired}
          <p>Carry on there, or here.</p>
          <button type="button" bind:this={continueButton} onclick={leave} disabled={busy}>Continue here</button>
        {:else}
          <button type="button" class="secondary" onclick={putPhoneOff} disabled={busy}>I’ll do it later</button>
        {/if}
      </div>
    </section>
  {:else if step === 'coach'}
    <section class="card coach-step" aria-labelledby="coach-step-title">
      <h2 id="coach-step-title" tabindex="-1" bind:this={coachHeading}>Talk to a Coach</h2>
      <p>Ask why about any move, and have your games explained in words.</p>
      <p class="muted">Its answers count towards your plan’s limits or your API key. It is sent positions, moves, your questions and parts of your Player Profile, also as you play.</p>
      <div class="next">
        {#each coaches as c, i (c.provider)}
          <button type="button" class:secondary={i > 0} onclick={() => chooseCoach(c.provider)} disabled={busy}>Use {c.label}</button>
        {/each}
        <button type="button" class="secondary" onclick={() => chooseCoach('off')} disabled={busy}>Not now</button>
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </section>
  {:else if step === 'where'}
    <form class="card where" onsubmit={link} bind:this={where}>
      <fieldset class="card">
        <legend>Where do you play?</legend>
        {#each SITES as s (s.site)}
          <label class="option">
            <input type="radio" name="site" value={s.site} bind:group={site} onchange={typedAgain} />
            <span class="choice name">{s.name}</span>
          </label>
        {/each}
      </fieldset>
      <label class="username">
        Your username there
        <input
          bind:this={usernameBox}
          bind:value={username}
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          aria-invalid={ratingError && site && !siteBusy ? 'true' : undefined}
          aria-describedby={ratingError ? 'rating-error' : 'why-username'}
          oninput={typedAgain}
        />
      </label>
      {#if ratingError}
        <p class="error" id="rating-error" role="alert">{ratingError}</p>
      {:else}
        <p class="muted" id="why-username">With your public username, the app looks up your rating and finds the moves in your games worth another try.</p>
      {/if}
      {@render connect()}
      <div class="actions">
        <button type="button" class="secondary" onclick={() => { siteBusy = false; void ask('level'); }} disabled={busy}>I don’t play online</button>
        {#if siteBusy}
          <button type="button" onclick={() => ask('level')}>Carry on</button>
        {:else}
          <button disabled={busy || api.state !== 'online'}>{busy ? 'Looking…' : 'Find my games'}</button>
        {/if}
      </div>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {@render privacy()}
  {:else}
    <fieldset class="card levels" bind:this={levels}>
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
      {@render connect()}
      <div class="actions">
        <button type="button" class="secondary" onclick={() => finish('menu')} disabled={busy || api.state !== 'online'}>Skip to the main menu</button>
        <button type="button" onclick={() => finish(firstLesson ? `lesson/${firstLesson.id}` : 'lessons')} disabled={busy || api.state !== 'online'}>Start with this Lesson</button>
      </div>
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}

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
    {#if !siteBusy}<button type="button" class="link back" onclick={() => ask('where')}>I play on Lichess or chess.com</button>{/if}
    {@render privacy()}
  {/if}
</section>

<style>
  .first-run {
    max-width: 45rem; padding: 16px clamp(16px, 4vw, 32px); display: flex; flex-direction: column; gap: 18px;
  }
  header { padding-bottom: 10px; border-bottom: 2px solid var(--text); }
  h1 { font-size: clamp(21px, 6.4vw, 32px); font-weight: 755; letter-spacing: -.049em; margin: 0; }
  p { margin: 0; }
  .lead { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-top: 5px; }
  .muted, .error { font-size: .9rem; line-height: 1.35; }
  .first-run .card { min-width: 0; margin: 0; padding: 0; background: none; border: 0; border-radius: 0; }
  legend, .name, .lesson { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  legend, h2 { font-size: 1.25rem; font-weight: 680; letter-spacing: -.036em; line-height: 1.2; margin: 0; }
  legend, h2 { padding: 0 0 12px; border-bottom: 1px solid var(--text); }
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
  .where { display: grid; gap: 12px; }
  .where .option { min-height: 58px; }
  .username { display: grid; gap: 6px; font-size: .9rem; font-weight: 600; }
  .username input, .row input {
    min-width: 0; width: 100%; min-height: var(--tap); font-size: 1rem; font-weight: 450;
    padding-inline: 11px;
  }
  .where .actions { margin-top: 4px; }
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
  .back { justify-self: start; align-self: start; }
  .first-run .suggest { padding-top: 12px; border-top: 2px solid var(--text); display: grid; gap: 12px; }
  .levels .option:last-child { border-bottom: none; padding-bottom: 0; }
  .lesson strong { text-align: right; font-weight: 635; letter-spacing: -.025em; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .actions button { padding-inline: 6px; font-size: clamp(14px, 3.8vw, 16px); line-height: 1.2; }
  h2:focus { outline: none; }
  .found { display: grid; gap: 4px; }
  .phone-step > p, .coach-step > p { margin: 14px 0; }
  .next { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; margin-top: 16px; }
  @media (min-width: 680px) {
    .first-run { gap: 16px; }
    .first-run label.option { padding-block: 7px; }
    legend { padding-bottom: 8px; }
  }
  @media (max-width: 360px) {
    .first-run { padding-inline: 12px; }
    legend, h2 { font-size: 1.125rem; }
    .actions button { padding-inline: 10px; text-wrap: balance; }
  }
</style>
