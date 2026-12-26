<script lang="ts">
  // The Coach and, for Claude, its quality, Live Coaching, pairing (QR code, pairing code and reset)
  // and the away-from-home tunnel.
  import { tick } from 'svelte';
  import {
    COACH_QUALITIES,
    type CoachModels,
    type CoachProvider,
    type CoachProviderInfo,
    type CoachQuality,
    type PairingInfo,
    type Settings,
    type SettingsPatch,
    type TemptingMovesStatus,
  } from '@chess-coach/shared/protocol';
  import { MAX_WISH_LENGTH, MAX_WISHES, withWish } from '@chess-coach/shared/coach/wishes';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { pairingCode } from '../lib/pairing-code.ts';
  import { router } from '../lib/router.svelte.ts';
  import { onPhoneOrTablet, thisBrowser } from '../lib/this-device.ts';
  import { coachReason } from '../lib/try-again.ts';
  import CopyLine from '../components/CopyLine.svelte';
  import UsageShared from '../components/UsageShared.svelte';
  import { usage } from '../lib/usage.svelte.ts';

  /** A card on this screen, where the outcome of a change made in it is shown. */
  type Card = 'pairing' | 'tunnel' | 'provider' | 'quality' | 'usage' | 'wishes';

  let settings = $state<Settings | null>(null);
  let predictions = $state<TemptingMovesStatus | null>(null);
  let retrying = $state(false);
  let checking = $state(false);
  let stopped = $state(false);
  let pairing = $state<PairingInfo | null>(null);
  let message = $state('');
  /** What came of the last change, shown in the card where the Player made it rather than at the foot of the page. */
  let outcome = $state<{ card: Card; text: string; failed: boolean } | null>(null);
  let confirmReset = $state(false);
  let wish = $state('');
  let wishesHeading = $state<HTMLElement>();

  const code = $derived(pairing ? pairingCode(pairing.pairUrl) : '');
  /** What somebody who helps needs to know, and nothing that is the Player's own. */
  const about = $derived([api.about, api.state !== 'online' ? 'Desktop not reached' : settings && `Coach: ${settings.coachProvider}`, thisBrowser].filter(Boolean).join(' | '));
  const canCopy = typeof navigator !== 'undefined' && Boolean(navigator.clipboard);

  // The desktop owns which models each choice sets; this screen only names them and what they use.
  const QUALITY_TEXT: Record<CoachQuality, { name: string; usage: string; description: string }> = {
    thrifty: { name: 'Thrifty', usage: 'Low usage', description: 'Haiku for everything. Shorter, simpler explanations, and fewer in Lessons.' },
    balanced: { name: 'Balanced', usage: 'Medium', description: 'Sonnet for Reviews, Why Questions and Lessons.' },
    best: { name: 'Best (recommended)', usage: 'Highest', description: 'Opus for Reviews, Why Questions and Lessons. Sonnet checks its Reviews.' },
  };

  const activeProvider = $derived(
    settings && api.coachProviders
      ? api.coachProviders.find((p) => p.provider === settings?.coachProvider) ?? null
      : null,
  );
  /** The chosen Coach's models that stand in for Claude's three. Null when it has none, and for Claude, whose names are above. */
  let similar = $state<CoachModels | null>(null);
  const other = $derived(activeProvider?.available && activeProvider.provider !== 'claude' ? activeProvider.provider : null);
  $effect(() => {
    similar = null;
    if (api.state !== 'online' || !other) return;
    let gone = false;
    void api.request('coach.models', {}).then(({ models }) => { if (!gone) similar = models ?? null; }, () => {});
    return () => { gone = true; };
  });
  const activeProviderLabel = $derived(activeProvider?.label ?? 'Coach');

  const setup: Record<CoachProvider, string> = {
    claude: 'Install Claude Code on your desktop and sign in with Claude, then choose Check again.',
    codex: 'Install the Codex command-line program on your desktop, run codex login, then choose Check again.',
    pi: 'Connect a provider in Pi on your desktop, then choose Check again.',
    opencode: 'Install OpenCode on your desktop and choose a model, then choose Check again. Free models may have limits.',
  };

  async function retryPredictions(): Promise<void> {
    if (retrying) return;
    retrying = true;
    try {
      predictions = await api.request('tempting.retry', {});
    } catch {
      message = 'Could not reach the desktop. Try again when connected.';
    } finally {
      retrying = false;
    }
  }

  const usable = (providers: CoachProviderInfo[] | null) => (providers ?? []).filter((p) => p.available);

  async function stopApp(): Promise<void> {
    try {
      await api.request('app.stop', {});
      stopped = true;
    } catch (err) {
      message = err instanceof ApiError ? err.message : 'Could not stop the app.';
    }
  }

  async function checkCoach(): Promise<void> {
    if (checking) return;
    checking = true;
    outcome = null;
    try {
      const before = usable(api.coachProviders);
      const now = usable(await api.findCoaches());
      if (activeProvider?.available) await api.request('coach.retry', { provider: activeProvider.provider });
      outcome = { card: 'provider', text: now.length > before.length ? 'Found one more. Choose it above.' : 'Nothing new found on your desktop.', failed: false };
    } catch (err) {
      outcome = { card: 'provider', text: err instanceof ApiError ? err.message : 'Check the desktop connection.', failed: true };
    } finally {
      checking = false;
    }
  }

  async function load(): Promise<void> {
    try {
      settings = await api.request('settings.get', {});
      pairing = await api.request('pairing.info', {});
    } catch (err) {
      message = err instanceof ApiError ? err.message : 'Settings could not be loaded.';
    }
  }

  $effect(() => {
    void api.changes;
    void api.coach.provider;
    if (api.state === 'online') void load();
  });
  $effect(() => {
    // The download normally starts 30 seconds after launch. Report failures here even
    // if the Player already opened Settings, without polling while the screen is away.
    if (api.state !== 'online') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    async function check(): Promise<void> {
      const state = await api.request('tempting.status', {}).catch(() => null);
      if (stopped) return;
      if (state) predictions = state;
      if (state && state.model !== 'off' && state.model !== 'ready') timer = setTimeout(check, 5_000);
    }
    void check();
    return () => { stopped = true; clearTimeout(timer); };
  });
  // Back or Forward to Settings puts back the Player's place once the cards, or why they're missing, show.
  const contentShown = router.loadsLater();
  $effect(() => {
    if (api.state !== 'online' || (settings && pairing) || message) contentShown();
  });

  $effect(() => {
    // A new tunnel address means a new QR code.
    void api.tunnel?.url;
    void api.tunnel?.status;
    if (api.state === 'online' && api.tunnel) void api.request('pairing.info', {}).then((p) => (pairing = p));
  });

  /** The choice just made can be at the screen's edge, with what came of it still under it. */
  function showOutcome(line: HTMLElement): void {
    if (outcome) line.scrollIntoView({ block: 'nearest' });
  }

  async function update(card: Card, patch: SettingsPatch): Promise<void> {
    try {
      settings = await api.request('settings.update', patch);
      outcome = { card, text: 'Saved.', failed: false };
    } catch (err) {
      outcome = { card, text: err instanceof ApiError ? err.message : 'Could not save.', failed: true };
    }
  }

  /** Add and Delete go or are switched off once pressed: the keyboard's place moves to the card's name, and stays in the field. */
  async function keepWishes(wishes: string[]): Promise<boolean> {
    await update('wishes', { wishes });
    if (outcome?.failed) return false;
    await tick();
    if (document.activeElement?.id !== 'wish') wishesHeading?.focus({ preventScroll: true });
    return true;
  }

  async function addWish(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (settings && wish.trim() && (await keepWishes(withWish(settings.wishes, wish)))) wish = '';
  }

  async function shareUsage(yes: boolean): Promise<void> {
    try {
      await usage.share(yes);
      outcome = { card: 'usage', text: yes ? 'Saved. Thank you.' : 'Saved. Your desktop now asks for what you sent to be deleted.', failed: false };
    } catch (err) {
      outcome = { card: 'usage', text: err instanceof ApiError ? err.message : 'Could not save.', failed: true };
    }
  }

  async function resetPairing(): Promise<void> {
    try {
      const { token } = await api.request('pairing.reset', {});
      await api.adoptToken(token);
      confirmReset = false;
      pairing = await api.request('pairing.info', {});
      outcome = { card: 'pairing', text: 'Pairing reset. Every other device must scan the new QR code or type the new pairing code.', failed: false };
    } catch (err) {
      outcome = { card: 'pairing', text: err instanceof ApiError ? err.message : 'Could not reset pairing.', failed: true };
    }
  }

  async function copyLink(card: 'pairing' | 'tunnel', link: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      outcome = { card, text: 'Pairing link copied.', failed: false };
    } catch {
      outcome = { card, text: 'Could not copy the link. Select it and copy it instead.', failed: true };
    }
  }
</script>

{#snippet copyButton(card: 'pairing' | 'tunnel', link: string)}
  {#if canCopy}<button type="button" class="secondary copy" onclick={() => copyLink(card, link)}>Copy link</button>{/if}
{/snippet}

{#snippet said(card: Card)}
  {#if outcome?.card === card}
    <p {@attach showOutcome} class="small outcome" class:error={outcome.failed} role={outcome.failed ? 'alert' : 'status'}>{outcome.text}</p>
  {/if}
{/snippet}

<section class="screen settings">
  <header><h1>Settings</h1></header>
  {#if api.state !== 'online'}
    <p class="card" role="status">
      {#if stopped}OpenChessCoach has stopped. Open it again from its icon on your desktop. Your games are saved.
      {:else}Settings live on your desktop, which can’t be reached right now.{/if}
    </p>
  {:else if settings && pairing}
    <div class="column">
      {#if api.coachProviders?.length}
        <fieldset class="card" aria-label="Choose a Coach" data-testid="coach-backend-card">
          <legend>Choose a Coach</legend>
          <p class="small">The Engine works on your devices. Coaching can send positions, moves, questions and relevant Player Profile details to the provider you choose. Its prices, limits and privacy terms apply.</p>
          <label class="option">
            <input type="radio" name="coachProvider" value="off" checked={settings.coachProvider === 'off'}
              onchange={() => update('provider', { coachProvider: 'off' })} />
            <span>
              <strong>Coach off</strong>
              <span class="muted small cost">Play, learn and review moves with the Engine. No Coach calls.</span>
            </span>
          </label>
          {#each api.coachProviders as p (p.provider)}
            <label class="option">
              <input
                type="radio"
                name="coachProvider"
                value={p.provider}
                checked={settings.coachProvider === p.provider}
                disabled={!p.available}
                onchange={() => update('provider', { coachProvider: p.provider })}
              />
              <span>
                <strong>{p.label}</strong>
                {#if !p.available}
                  <span class="muted small cost">{setup[p.provider]}</span>
                {:else if p.provider === 'claude'}
                  <span class="muted small cost">Installed on your desktop.</span>
                {:else}
                  <span class="muted small cost">{similar && settings.coachProvider === p.provider ? '' : `Uses your ${p.label} default model. `}{p.supportsEngineTool ? '' : 'The Engine checks the position first. This Coach can’t ask it for more.'}</span>
                {/if}
              </span>
            </label>
          {/each}
          {#if settings.coachProvider !== 'off' && settings.coachProvider === api.coach.provider && !api.coachReady}
            <p class="small warning" role="status">
              Your choice of {activeProviderLabel} is saved. No other Coach will answer.
              {#if activeProvider?.available}{coachReason(api.coach)}{/if}
            </p>
          {/if}
          <button type="button" class="secondary" disabled={checking} onclick={checkCoach}>{checking ? 'Checking…' : 'Check again'}</button>
          {@render said('provider')}
        </fieldset>
      {:else if settings.coachProvider === 'off'}
        <section class="card">
          <h2>Coach off</h2>
          <p>Play, learn and review moves with the Engine. {api.coach.reason}</p>
        </section>
      {/if}
      {#if settings.coachProvider === 'claude'}
        <fieldset class="card" aria-label="Coach quality">
          <legend>Coach quality</legend>
          {#each COACH_QUALITIES as q (q)}
            <label class="option">
              <input type="radio" name="quality" value={q} checked={settings.quality === q} onchange={() => update('quality', { quality: q })} />
              <span>
                <strong>{QUALITY_TEXT[q].name} <span class="meta">{QUALITY_TEXT[q].usage}</span></strong>
                <span class="muted small cost">{QUALITY_TEXT[q].description}</span>
              </span>
            </label>
          {/each}
          {@render said('quality')}
          <p class="muted small">The Coach checks your Why Questions with the Engine, and on Balanced and Best its Reviews too.</p>
        </fieldset>
      {/if}

      {#if other && similar}
        <fieldset class="card" aria-label="Coach quality">
          <legend>Coach quality</legend>
          <label class="option">
            <input type="radio" name="otherQuality" value="own" checked={settings.otherQuality === 'own'} onchange={() => update('quality', { otherQuality: 'own' })} />
            <span>
              <strong>Your own default</strong>
              <span class="muted small cost">The model you set in {activeProviderLabel}.</span>
            </span>
          </label>
          {#each COACH_QUALITIES as q (q)}
            <label class="option">
              <input type="radio" name="otherQuality" value={q} checked={settings.otherQuality === q} onchange={() => update('quality', { otherQuality: q })} />
              <span>
                <strong>{QUALITY_TEXT[q].name} <span class="meta">{QUALITY_TEXT[q].usage}</span></strong>
                <span class="muted small cost">{similar[q]} for everything.</span>
              </span>
            </label>
          {/each}
          {@render said('quality')}
          <p class="muted small">In general tests these come closest to Claude’s Haiku, Sonnet and Opus. We haven’t tested them as your Coach.</p>
        </fieldset>
      {/if}

      {#if settings.coachProvider !== 'off' || settings.wishes.length}
        <section class="card" aria-label="How the Coach teaches you">
          <h2 tabindex="-1" bind:this={wishesHeading}>How the Coach teaches you</h2>
          <p class="small">Say it as you would to a person, such as “short answers please” or “show me the plan too”. The Coach goes by it in Reviews and when you ask.</p>
          {#if settings.wishes.length}
            <ul class="wishes">
              {#each settings.wishes as line (line)}
                <li>
                  <span>{line}</span>
                  <button type="button" class="secondary" aria-label="Delete “{line}”" onclick={() => keepWishes(settings!.wishes.filter((w) => w !== line))}>Delete</button>
                </li>
              {/each}
            </ul>
          {/if}
          {#if settings.wishes.length < MAX_WISHES}
            <form class="add" onsubmit={addWish}>
              <label class="visually-hidden" for="wish">How you want to be taught</label>
              <input id="wish" type="text" bind:value={wish} maxlength={MAX_WISH_LENGTH} autocomplete="off" placeholder="How you want to be taught" />
              <button type="submit" class="secondary" disabled={!wish.trim()}>Add</button>
            </form>
          {:else}
            <p class="muted small">{MAX_WISHES} lines is the most. Delete one to add another.</p>
          {/if}
          {@render said('wishes')}
        </section>
      {/if}

      {#if usage.sharing?.available}
        <section class="card" aria-label="Help make the app better">
          <h2>Help make the app better</h2>
          <label class="check">
            <input
              type="checkbox"
              checked={usage.sharing.share === true}
              onchange={(e) => shareUsage((e.currentTarget as HTMLInputElement).checked)}
            />
            Tell the people who make it how much I use each part
          </label>
          <p class="muted small">In numbers. Your games, your username and what you write are never sent.</p>
          <UsageShared />
          {@render said('usage')}
        </section>
      {/if}
      {#if predictions?.model === 'failed'}
        <section class="card" aria-label="Local move predictions">
          <h2>Local move predictions</h2>
          <p class="muted small">Maia-3 guesses the moves people play. It plays your rated opponents and tells the Coach what people play. It downloads once from GitHub (21 MB), and devices that can play offline keep a smaller copy (5 MB). No moves go to another provider.</p>
          <p class="small warning" role="status">Predictions are off, and the Engine plays your rated opponents. {predictions.detail}</p>
          <button type="button" class="secondary" disabled={retrying} onclick={retryPredictions}>{retrying ? 'Checking…' : 'Retry Maia-3'}</button>
        </section>
      {/if}
    </div>

    <div class="column">
      <section class="card" aria-label="Pairing">
        <h2>Pair another device</h2>
        <p>Scan this with a phone on the same Wi-Fi as your desktop. Keep the code, links and screenshots private.</p>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- the desktop draws this SVG from its own pairing URL -->
        <figure class="qr" aria-label="Pairing QR code">{@html pairing.qrSvg}</figure>
        <p>No camera? Open <span class="address">{pairing.lanUrl}</span> on the other device and type the pairing code below.</p>
        <p class="code" data-testid="pairing-code">{code}</p>
        <p class="muted small">
          Or open the pairing link there.
          <span class="address link" data-testid="pairing-link">{pairing.pairUrl}</span>
          {@render copyButton('pairing', pairing.pairUrl)}
        </p>
        {#if confirmReset}
          <p>Every other device will have to scan a new QR code. Resetting clears saved practice in this browser. Continue?</p>
          <button type="button" onclick={resetPairing}>Yes, reset pairing</button>
          <button type="button" class="secondary" onclick={() => (confirmReset = false)}>Cancel</button>
        {:else}
          <button type="button" class="secondary" onclick={() => (confirmReset = true)}>Reset pairing</button>
        {/if}
        {@render said('pairing')}
      </section>

      <section class="card" aria-label="Away from home">
        <h2>Away from home</h2>
        <label class="check">
          <input
            type="checkbox"
            checked={settings.tunnelEnabled}
            onchange={(e) => update('tunnel', { tunnelEnabled: (e.currentTarget as HTMLInputElement).checked })}
          />
          Make the app reachable away from home
        </label>
        <p class="muted small">
          Starts a free Cloudflare quick tunnel. Its address changes every time it starts, and it is for personal use with no uptime
          guarantee. Pairing is still required. For a stable private address, see the Tailscale guide in the README.
        </p>
        {#if pairing.tunnel.status === 'starting'}<p role="status">Starting the tunnel…</p>{/if}
        {#if pairing.tunnel.status === 'error'}<p class="error" role="alert">{pairing.tunnel.error}</p>{/if}
        {#if pairing.tunnelQrSvg && pairing.tunnel.url}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- the desktop draws this SVG from its own tunnel URL -->
          <figure class="qr" aria-label="Away-from-home QR code">{@html pairing.tunnelQrSvg}</figure>
          <p class="small">Away-from-home address: <span data-testid="tunnel-url">{pairing.tunnel.url}</span></p>
          {#if pairing.tunnelPairUrl}
            <p class="muted small">
              Or open the pairing link there.
              <span class="address link" data-testid="tunnel-pairing-link">{pairing.tunnelPairUrl}</span>
              {@render copyButton('tunnel', pairing.tunnelPairUrl)}
            </p>
          {/if}
        {/if}
        {@render said('tunnel')}
      </section>

      {#if api.canStop && !onPhoneOrTablet}
        <section class="card" aria-label="Stop the app">
          <h2>Stop the app</h2>
          <p class="muted small">OpenChessCoach keeps running after you close this tab, so your phone can reach it. Open it again from its icon.</p>
          <button type="button" class="secondary" onclick={stopApp}>Stop OpenChessCoach</button>
        </section>
      {/if}
    </div>
  {:else}
    <p class="muted">Loading…</p>
  {/if}
  {#if message}<p class="error" role="alert">{message}</p>{/if}
  <section class="card" aria-label="Something wrong?">
    <h2>Something wrong?</h2>
    <p class="small">Say what happened, and add this line. Reports on GitHub are public.</p>
    <CopyLine text={about} label="Copy the line" />
    <p class="small links"><a href={`https://github.com/inprealpha/OpenChessCoach/issues/new?template=bug.yml&version=${encodeURIComponent(about)}`} target="_blank" rel="noreferrer">Report it on GitHub</a></p>
  </section>
  <!-- Shown even when the desktop can't be reached: the AGPL asks that everyone using the app over
       a network, on the Wi-Fi or through the tunnel, is offered its source. -->
  <section class="card about" aria-label="About">
    <h2>About OpenChessCoach</h2>
    <p class="small">
      OpenChessCoach is free software. You can read, change and share its source code under the GNU GPL, version 3 or later.
      Maia-3, the model that suggests the moves a player would reach for, is shared under the GNU AGPL, version 3.
    </p>
    <p class="small links">
      <a href="https://github.com/inprealpha/OpenChessCoach" target="_blank" rel="noreferrer">Source code</a>
      <a href="https://github.com/inprealpha/OpenChessCoach/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noreferrer">Third-party notices</a>
    </p>
  </section>
</section>

<style>
  .settings {
    max-width: 45rem; padding: clamp(16px, 4vw, 32px); display: grid;
    grid-template-columns: minmax(0, 1fr); gap: 22px;
  }
  .column { display: flex; flex-direction: column; gap: 28px; min-width: 0; }
  .settings > :not(.column) { grid-column: 1 / -1; }
  .settings .card { min-width: 0; margin: 0; border: 0; padding: 0; background: none; border-radius: 0; }
  header, legend, .option strong { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  header { border-bottom: 2px solid var(--text); padding-bottom: 17px; }
  h1 { margin: 0; font-size: clamp(25px, 6.6vw, 32px); font-weight: 755; letter-spacing: -.049em; }
  h2, legend {
    font-size: 1.25rem; line-height: 1.2; font-weight: 680; letter-spacing: -.036em;
    padding: 0 0 12px; margin: 0; border-bottom: 1px solid var(--text);
  }
  legend { float: left; width: 100%; }
  legend + * { clear: both; }
  legend + p { margin-top: 0; padding-block: 10px 2px; }
  p, .settings .outcome { margin: 10px 0 0; }
  .small { font-size: .9rem; line-height: 1.32; }
  .meta { font: 500 .6875rem/1.35 var(--mono); letter-spacing: .035em; color: var(--muted); text-transform: uppercase; flex: none; }
  .settings label:is(.check, .option) {
    display: flex; width: 100%; gap: 12px; align-items: center; cursor: pointer; min-height: var(--tap);
  }
  label:has(input:disabled) { cursor: not-allowed; }
  input { cursor: inherit; accent-color: var(--text); margin: 0; width: 20px; height: 20px; flex: none; }
  .settings label.check {
    align-items: start; padding: 15px 0 6px;
    font-size: .96rem; font-weight: 600; line-height: 1.3; letter-spacing: -.022em; text-wrap: balance;
  }
  .check + .muted { margin: 0 0 0 32px; }
  .option { padding: 9px 0; border-bottom: 1px solid var(--line); }
  .option > span { flex: 1; }
  .option strong { font-size: 1.0625rem; line-height: 1.24; letter-spacing: -.025em; font-weight: 665; }
  h2:focus { outline: none; }
  .wishes { list-style: none; margin: 0; padding: 0; }
  .wishes li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 5px 0; border-bottom: 1px solid var(--line); }
  .wishes button, .add button { margin: 0; flex: none; }
  .add { display: flex; gap: 8px; margin-top: 12px; }
  .settings .add input { flex: 1; min-width: 0; width: auto; height: auto; min-height: var(--tap); cursor: text; }
  .cost { display: block; margin-top: 1px; }
  .outcome { font-weight: 630; scroll-margin-block: 1rem; }
  .warning {
    padding: 8px 10px; border-left: 3px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 7%, transparent);
  }
  .qr { width: min(220px, 100%); margin: 12px 0; background: white; padding: 4px; border-radius: 6px; }
  .qr :global(svg) { width: 100%; height: auto; display: block; }
  .address { font-family: var(--mono); }
  .card { overflow-wrap: anywhere; }
  .code { font: 500 1.4rem var(--mono); letter-spacing: .08em; margin: 4px 0 10px; }
  .link { display: block; margin: 4px 0; }
  button { min-height: var(--tap); border-radius: 13px; margin-top: 10px; font-size: .9375rem; }
  .links { display: flex; flex-wrap: wrap; column-gap: 20px; margin: 0; }
  a { min-height: var(--tap); display: inline-flex; align-items: center; font-weight: 620; }
  @media (max-width: 360px) {
    .settings { padding-inline: 12px; }
    h2, legend { font-size: 1.125rem; }
    .option strong { font-size: 1rem; }
  }
  @media (min-width: 920px) {
    .settings { max-width: 72rem; grid-template-columns: 1fr 1fr; column-gap: clamp(40px, 5vw, 72px); }
    .about .small { max-width: 80ch; }
  }
</style>
