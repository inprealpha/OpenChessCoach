<script lang="ts">
  // Pairing (QR code, pairing code and reset), the away-from-home tunnel, Live Coaching, Reviews' overview,
  // the Coach quality and, under Advanced, the model per Coach job, and Think deeper.
  import {
    COACH_QUALITIES,
    MODEL_JOBS,
    type CoachProvider,
    type CoachQuality,
    type ModelJob,
    type PairingInfo,
    type Settings,
    type SettingsPatch,
    type TemptingMovesStatus,
  } from '@chess-coach/shared/protocol';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { foldOpen, rememberFold } from '../lib/folds.ts';
  import { pairingCode } from '../lib/pairing-code.ts';
  import { router } from '../lib/router.svelte.ts';
  import Icon from '../score/Icon.svelte';

  /** A card on this screen, where the outcome of a change made in it is shown. */
  type Card = 'pairing' | 'tunnel' | 'live' | 'review' | 'provider' | 'quality' | 'deeper';

  let settings = $state<Settings | null>(null);
  let predictions = $state<TemptingMovesStatus | null>(null);
  let retrying = $state(false);
  let checking = $state(false);
  let pairing = $state<PairingInfo | null>(null);
  let message = $state('');
  /** What came of the last change, shown in the card where the Player made it rather than at the foot of the page. */
  let outcome = $state<{ card: Card; text: string; failed: boolean } | null>(null);
  let confirmReset = $state(false);
  let advancedOpen = $state(foldOpen('coach-models', false));

  const code = $derived(pairing ? pairingCode(pairing.pairUrl) : '');
  const canCopy = typeof navigator !== 'undefined' && Boolean(navigator.clipboard);

  // A Review's overview has no model of its own: it runs on the Reviews model.
  const JOB_NAMES: Record<ModelJob, string> = {
    'review-moment': 'Reviews',
    why: 'Why Questions',
    'lesson-turn': 'Lessons',
    hint: 'Hints',
    live: 'Live Coaching',
  };

  // The desktop owns which models each preset sets; this screen only names them and what they cost.
  const CLAUDE_QUALITY_TEXT: Record<CoachQuality, { name: string; usage: string; description: string; cost: string }> = {
    thrifty: {
      name: 'Thrifty',
      usage: 'Low usage',
      description: 'Haiku for every job.',
      cost: 'Haiku for every job. Uses the least of your Claude limits. Explanations are shorter and simpler.',
    },
    balanced: {
      name: 'Balanced',
      usage: 'Medium',
      description: 'Sonnet for longer explanations.',
      cost: 'Sonnet for Reviews, Why Questions and Lessons. Haiku for Hints and Live Coaching. Uses a moderate share of your Claude limits.',
    },
    best: {
      name: 'Best (recommended)',
      usage: 'Highest',
      description: 'Opus for longer explanations.',
      cost: 'Opus for Reviews, Why Questions and Lessons. Haiku for Hints and Live Coaching. Uses your Claude limits fastest.',
    },
  };

  const SINGLE_DEFAULT_TEXT: Record<Exclude<CoachProvider, 'claude'>, string> = {
    codex: 'Uses your configured Codex default model for every job.',
    pi: 'Uses your configured Pi default model for every job.',
    opencode: 'Uses your OpenCode default model. Check its price and limits in OpenCode before asking.',
  };

  /**
   * Whether a Coach job that can ask the Engine runs on Haiku: there Think deeper makes answers fuller
   * but added false claims in the off/on comparison (ADR 0010), so the card says so.
   */
  const haikuThinksDeeper = $derived(
    settings !== null &&
      settings.coachProvider === 'claude' &&
      (['why', 'review-moment'] as const).some((job) => settings?.models[job].toLowerCase().includes('haiku')),
  );

  const MODEL_NAMES: Record<CoachProvider, Record<string, string>> = {
    claude: {
      haiku: 'Fastest, latest Haiku',
      sonnet: 'Balanced, latest Sonnet',
      opus: 'Strongest, latest Opus',
    },
    codex: {
      default: 'Codex default',
    },
    pi: {
      default: 'Pi default',
    },
    opencode: {
      default: 'OpenCode default',
    },
  };

  const activeProvider = $derived(
    settings && api.coachProviders
      ? api.coachProviders.find((p) => p.provider === settings?.coachProvider) ?? null
      : null,
  );
  const activeProviderLabel = $derived(activeProvider?.label ?? 'Coach');
  const currentModelNames = $derived(MODEL_NAMES[settings && settings.coachProvider !== 'off' ? settings.coachProvider : 'claude']);

  const setup: Record<CoachProvider, string> = {
    claude: 'Install Claude Code and sign in with Claude, then restart OpenChessCoach.',
    codex: 'Install the Codex command-line program, run codex login, then restart OpenChessCoach.',
    pi: 'Connect a provider in Pi on this desktop, then restart OpenChessCoach.',
    opencode: 'Install OpenCode on this desktop, choose a model and restart OpenChessCoach. Free models may have limits.',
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

  async function checkCoach(): Promise<void> {
    if (!activeProvider || checking) return;
    checking = true;
    try {
      await api.request('coach.retry', { provider: activeProvider.provider });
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
    void api.reconnects;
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

  // Send only what changed: the desktop merges each Coach job's model into the saved settings, so two
  // changes in flight at once both land. A whole models map built from this screen's copy would undo the other.
  async function update(card: Card, patch: SettingsPatch): Promise<void> {
    try {
      settings = await api.request('settings.update', card === 'quality' ? { ...patch, forProvider: settings?.coachProvider } : patch);
      outcome = { card, text: 'Saved.', failed: false };
    } catch (err) {
      outcome = { card, text: err instanceof ApiError ? err.message : 'Could not save.', failed: true };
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
    <p class="small outcome" class:error={outcome.failed} role={outcome.failed ? 'alert' : 'status'}>{outcome.text}</p>
  {/if}
{/snippet}

<section class="screen settings">
  <header><h1>Settings</h1><span class="meta">Coach</span></header>
  {#if api.state !== 'online'}
    <p class="card">Settings live on your desktop, which can’t be reached right now.</p>
  {:else if settings && pairing}
    <div class="column">
      {#if api.coachProviders?.length}
        <fieldset class="card" aria-label="Coach backend" data-testid="coach-backend-card">
          <legend>Coach backend</legend>
          <p class="small">The Engine works on your devices. Coaching can send positions, moves, questions and relevant Player Profile details to the provider you choose. Its prices, limits and privacy terms apply.</p>
          <p class="muted small">This choice applies to all paired devices. Live Coaching can send moves automatically during a game.</p>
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
                {:else if !p.supportsEngineTool}
                  <span class="muted small cost">Installed without Think deeper support.</span>
                {:else}
                  <span class="muted small cost">Installed on your desktop.</span>
                {/if}
              </span>
            </label>
          {/each}
          {#if settings.coachProvider !== 'off' && settings.coachProvider === api.coach.provider && !api.coachReady}
            <p class="small warning" role="status">
              Your choice of {activeProviderLabel} is saved. No other Coach will answer.
              {#if activeProvider?.available}{api.coach.reason}{/if}
            </p>
            {#if activeProvider?.available}
              <button type="button" class="secondary" disabled={checking} onclick={checkCoach}>{checking ? 'Checking…' : 'Check again'}</button>
            {/if}
          {/if}
          {@render said('provider')}
        </fieldset>
      {:else if settings.coachProvider === 'off'}
        <section class="card">
          <h2>Coach off</h2>
          <p>Play, learn and review moves with the Engine. {api.coach.reason}</p>
        </section>
      {/if}
      {#if settings.coachProvider !== 'off'}
      <section class="card" aria-label="Reviews">
        <h2>Reviews</h2>
        <label class="check">
          <input
            type="checkbox"
            checked={settings.reviewOverview}
            aria-describedby="review-help"
            onchange={(e) => update('review', { reviewOverview: (e.currentTarget as HTMLInputElement).checked })}
          />
          <span>Open each Review with the Coach’s overview <span class="visually-hidden">of the whole game</span></span>
        </label>
        <p id="review-help" class="muted small">
          How the game went and the moves that stood out. Turn this off to save one Coach call per game. Existing Reviews stay as they are.
        </p>
        {@render said('review')}
      </section>

      <fieldset class="card quality" aria-label="Coach quality">
        <legend>Coach quality <span class="meta">{activeProviderLabel}</span></legend>
        {#if settings.coachProvider === 'claude'}
          {#each COACH_QUALITIES as q (q)}
            {@const preset = CLAUDE_QUALITY_TEXT[q]}
            <label class="option">
              <input type="radio" name="quality" value={q} checked={settings.quality === q} onchange={() => update('quality', { quality: q })} />
              <span>
                <strong>{preset.name} <span class="meta">{preset.usage}</span></strong>
                <span class="muted small cost">{preset.description}</span>
              </span>
            </label>
          {/each}
        {:else}
          <label class="option">
            <input
              type="radio"
              name="quality"
              value="best"
              checked={settings.quality !== 'custom'}
              onchange={() => update('quality', { quality: 'best' })}
            />
            <span>
              <strong>Default</strong>
              <span class="muted small cost">{SINGLE_DEFAULT_TEXT[settings.coachProvider]}</span>
            </span>
          </label>
        {/if}
        {#if settings.quality === 'custom'}
          <label class="option">
            <input type="radio" name="quality" value="custom" checked disabled />
            <span>
              <strong>Custom</strong>
              <span class="muted small cost">Your own model for each job, chosen under Advanced. Pick a preset above to replace them.</span>
            </span>
          </label>
        {/if}
        {@render said('quality')}

        <details class="advanced" bind:open={advancedOpen} ontoggle={(e) => rememberFold('coach-models', e.currentTarget.open)}>
          <summary><Icon name="right" size={16} /><span>Advanced</span><span class="meta">Models by job</span></summary>
          <p class="muted small">The model for each Coach job. A Review’s overview uses the model for Reviews.</p>
          {#each MODEL_JOBS as job (job)}
            <label class="model">
              <span>{JOB_NAMES[job]}</span>
              <select
                aria-label={`Model for ${JOB_NAMES[job]}`}
                value={settings.models[job]}
                onchange={(e) => update('quality', { models: { [job]: (e.currentTarget as HTMLSelectElement).value } })}
              >
                {#each Object.keys(currentModelNames) as m (m)}
                  <option value={m}>{currentModelNames[m]}</option>
                {/each}
                {#if !Object.hasOwn(currentModelNames, settings.models[job])}
                  <option value={settings.models[job]}>{settings.models[job]}</option>
                {/if}
              </select>
            </label>
          {/each}
          {#if settings.coachProvider === 'claude'}
            {#each COACH_QUALITIES as q (q)}
              <p class="small explanation"><strong>{CLAUDE_QUALITY_TEXT[q].name}</strong> {CLAUDE_QUALITY_TEXT[q].cost}</p>
            {/each}
          {/if}
        </details>
      </fieldset>

      <section class="card" aria-label="Think deeper">
        <h2>Think deeper</h2>
        <label class="check">
          <input
            type="checkbox"
            checked={settings.thinkDeeper}
            aria-describedby="deeper-help"
            onchange={(e) => update('deeper', { thinkDeeper: (e.currentTarget as HTMLInputElement).checked })}
          />
          <span>Let the Coach check its explanations <span class="visually-hidden">with the Engine</span></span>
        </label>
        {#if activeProvider && !activeProvider.supportsEngineTool}
          <p id="deeper-help" class="small warning" data-testid="think-deeper-unsupported">
            {activeProvider.label} does not support Think deeper Engine questions yet, so replies use only the initial Engine brief.
          </p>
        {:else}
          <p id="deeper-help" class="muted small">
            The Coach can ask the Engine about other moves. Answers take a little longer and use a little more of your {activeProviderLabel} limits. Turn it off for quicker answers.
          </p>
          <p class="muted small limits">
            The Coach can ask up to three times per Why Question and twice per key moment in a Review. Hints, Live Coaching and Lessons stay as they are.
          </p>
        {/if}
        {#if haikuThinksDeeper}
          <p class="small warning" data-testid="think-deeper-haiku">
            Your Coach uses Haiku for Why Questions or Reviews.
            On Haiku, Think deeper makes answers fuller but can add mistakes.
            A stronger Coach quality, Balanced or Best, gets the most from it.
          </p>
        {/if}
        {@render said('deeper')}
      </section>

      {/if}

      <section class="card" aria-label="Live Coaching">
        <h2>Live Coaching</h2>
        <label class="check">
          <input
            type="checkbox"
            checked={settings.liveCoachingDefault}
            onchange={(e) => update('live', { liveCoachingDefault: (e.currentTarget as HTMLInputElement).checked })}
          />
          Live Coaching on by default in Engine Games
        </label>
        <p class="muted small">After a Mistake or Blunder you can take the move back.{settings.coachProvider === 'off' ? ' With the Coach off, the Engine says what it allows.' : ''}</p>
        {@render said('live')}
      </section>
      {#if predictions && predictions.model !== 'off'}
        <section class="card" aria-label="Local move predictions">
          <h2>Local move predictions</h2>
          <p class="muted small">Maia-3 guesses the moves people play. It plays your rated opponents and tells the Coach which moves are tempting. It downloads once from GitHub (21 MB), and devices that can play offline keep a smaller copy (5 MB). No moves go to another provider.</p>
          {#if predictions.model === 'failed'}
            <p class="small warning" role="status">Predictions are off, and the Engine plays your rated opponents. {predictions.detail}</p>
            <button type="button" class="secondary" disabled={retrying} onclick={retryPredictions}>{retrying ? 'Checking…' : 'Retry Maia-3'}</button>
          {:else}
            <p class="small" role="status">{predictions.model === 'ready' ? 'Ready on this desktop.' : 'Waiting for the model download.'}</p>
          {/if}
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
    </div>
  {:else}
    <p class="muted">Loading…</p>
  {/if}
  {#if message}<p class="error" role="alert">{message}</p>{/if}
  <!-- Shown even when the desktop can't be reached: the AGPL asks that everyone using the app over
       a network, on the Wi-Fi or through the tunnel, is offered its source (ADR 0011). -->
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
  .check + .muted, .limits { margin: 0 0 0 32px; }
  .limits { margin-top: 8px; }
  .option { padding: 9px 0; border-bottom: 1px solid var(--line); }
  .option > span { flex: 1; }
  .option strong { font-size: 1.0625rem; line-height: 1.24; letter-spacing: -.025em; font-weight: 665; }
  .cost { display: block; margin-top: 1px; }
  .advanced summary {
    display: flex; align-items: center; gap: 7px; cursor: pointer; min-height: var(--tap);
    font-size: .95rem; font-weight: 600; list-style: none;
  }
  .advanced summary::-webkit-details-marker { display: none; }
  .advanced[open] summary :global(svg) { transform: rotate(90deg); }
  summary .meta { margin-left: auto; }
  .advanced .muted { margin: 0 0 10px; }
  .model {
    display: grid; align-items: center; grid-template-columns: minmax(0, 1fr) 62%;
    gap: 8px; margin-top: 8px; font-weight: 570; font-size: .9rem;
  }
  select { min-width: 0; min-height: var(--tap); font-size: 1rem; font-weight: 440; }
  .explanation { color: var(--muted); }
  .explanation strong { display: block; color: var(--text); }
  .quality:not(:has([open])) + section { margin-top: -20px; }
  .outcome { font-weight: 630; }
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
    .model { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  }
  @media (min-width: 920px) {
    .settings { max-width: 72rem; grid-template-columns: 1fr 1fr; column-gap: clamp(40px, 5vw, 72px); }
    .about .small { max-width: 80ch; }
  }
</style>
