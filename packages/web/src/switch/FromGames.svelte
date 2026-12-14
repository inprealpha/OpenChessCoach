<script module lang="ts">
  import type { Side } from '@chess-coach/shared/chess';

  /** Held by OpeningSwitch only until the Player leaves personal practice. */
  export interface Practice {
    game?: { id: number; side: Side };
    dismissed: string[];
  }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import { GAMES_PAGE_SIZE, type GameSummary, type OpeningCutoff } from '@chess-coach/shared/protocol';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import type { Decision } from './cards.ts';
  import { notation, score, title } from './comparison.ts';
  import { evidence, evidenceKey, previous } from './evidence.ts';
  import { selectedGame, suggestions, type Visit } from './history.ts';
  import SwitchHeader from './SwitchHeader.svelte';

  let { back, choose, practice = $bindable() }: {
    back: () => void;
    choose: (decision: Decision) => void;
    practice: Practice;
  } = $props();

  const day = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const year = String(new Date().getUTCFullYear());
  function dateOf(date: string | null) {
    const value = date?.slice(0, 10);
    return value && Number.isFinite(Date.parse(value)) ? day.format(new Date(value)) : 'Date unknown';
  }
  const sources = { pgn: 'PGN', engine: 'Engine Game', lichess: 'Lichess', chesscom: 'chess.com', sample: 'Sample' };
  const dateWarning = 'Tied or missing dates at the limit make the order uncertain.';

  function summary(game: GameSummary) {
    // A site game can be listed under its import date. Confirm it from the selected PGN.
    const site = game.source === 'lichess' || game.source === 'chesscom';
    const label = site && game.date ? 'List date ' + dateOf(game.date) : dateOf(game.date);
    return [sources[game.source], label, game.result, site && game.opening].filter(Boolean).join(' · ');
  }

  function scope(count: number, cutoff?: OpeningCutoff) {
    const games = count === 1 ? 'one game' : `${count} games`;
    if (cutoff?.limit === 'games') return `This check stops at ${games} from your linked account.`;
    if (cutoff?.limit === 'list') return `Checked ${games} from your linked account among the first 2,000 saved games.`;
    return `Checked ${games} from your linked account.`;
  }

  let root = $state<HTMLElement>();
  let offset = $state<number>();
  let confirming = $state<number>();
  let refreshes = $state(0);
  let result = $state.raw<Awaited<ReturnType<typeof load>>>();
  let opened = $state.raw<Visit>();
  let showAll = $state(false);

  async function load(start: number | undefined, selected: Practice['game']) {
    try {
      if (start !== undefined) {
        const { games, total } = await api.request('games.list', { offset: start });
        const list = games.filter(g => g.source !== 'sample' && ['1-0', '0-1', '1/2-1/2'].includes(g.result));
        return { list, total };
      }
      if (selected) {
        const game = await api.request('games.get', { gameId: selected.id });
        const one = selectedGame(game, selected.side);
        if (!one) return { error: 'Choose a finished game from the normal starting position.' };
        return { picks: suggestions([one]) };
      }
      const { linked, games, cutoff } = await api.request('games.openingHistory', {});
      return { linked, cutoff, scope: scope(games.length, cutoff), count: games.length, picks: suggestions(games, cutoff) };
    } catch (err) {
      return { error: err instanceof ApiError && err.code === 'not-found'
        ? 'That game is no longer in your game list.' : 'Couldn’t check your games. Try Refresh.' };
    }
  }

  // Only one read may supply the screen, even if a previous reply arrives after Refresh.
  // Remove evidence as soon as the connection goes away. It never enters offline storage.
  $effect(() => {
    void api.reconnects;
    void refreshes;
    result = undefined;
    opened = undefined;
    showAll = false;
    let current = true;
    if (api.state === 'online') {
      void load(offset, practice.game).then(fresh => {
        if (!current) return;
        // A later deletion may restore an older set of games. Don't revive a stale dismissal.
        if (fresh.picks && practice.dismissed.length) {
          const valid = new Set(fresh.picks.map(evidenceKey));
          practice.dismissed = practice.dismissed.filter(key => valid.has(key));
        }
        result = fresh;
      });
    }
    return () => { current = false; };
  });

  const pick = $derived(result?.picks?.find(p => !practice.dismissed.includes(evidenceKey(p))));
  const offer = $derived(pick && evidence(pick));
  const candidate = $derived(result?.list?.find(g => g.id === confirming));

  function refresh() {
    if (document.visibilityState === 'visible') refreshes++;
  }

  async function top() {
    window.scrollTo(0, 0);
    await tick();
    root?.querySelector<HTMLButtonElement>('h1 button')?.focus({ preventScroll: true });
  }

  function page(start?: number, game?: GameSummary) {
    offset = start;
    confirming = game?.id;
    void top();
  }

  function use(game?: Practice['game']) {
    practice = { game, dismissed: [] };
    page();
  }

  function setAside() {
    if (pick) practice.dismissed.push(evidenceKey(pick));
    opened = undefined;
    showAll = false;
    void top();
  }
</script>

<svelte:window onfocus={refresh} />
<svelte:document onvisibilitychange={refresh} />

<div class="os-index" bind:this={root}>
  <SwitchHeader title="From your games" label="Refresh" action={refresh}
    previous={offset === undefined ? 'Pairs' : candidate ? 'List' : 'Games'}
    back={offset === undefined ? back : () => page(candidate ? offset : undefined)} />
  <div class="os-index-body">
    <section class="os-lead" aria-live="polite">
      {#if api.state !== 'online'}
        <h2>Desktop offline</h2>
        <p>Your games stay on your desktop. We’ll check again when it reconnects. Every pair works offline.</p>
      {:else if !result}
        <p>Checking your games…</p>
      {:else if result.error}
        <h2>Game unavailable</h2>
        <p>{result.error}</p>
      {:else if candidate}
        <span class="os-code names">{summary(candidate)}</span>
        <h2>Which side did you play?</h2>
        <p class="names">White · {candidate.white}<br/>Black · {candidate.black}</p>
        <p>This choice is just for practice. It won’t change the game or its Review.</p>
        <div class="os-actions">
          {#each (['white', 'black'] as const) as side (side)}
            {#if candidate.source !== 'engine' || candidate.playerSide === side}
              <button onclick={() => use({ id: candidate.id, side })}>I played {SIDE_NAMES[side]}</button>
            {/if}
          {/each}
        </div>
      {:else if result.list}
        <h2>Choose one finished game</h2>
        {#if confirming}
          <p>That game is no longer on this page.</p>
        {:else if result.list.length}
          <p>Choose a game you played, then confirm your side.</p>
        {:else if offset || result.total > GAMES_PAGE_SIZE}
          <p>No eligible games on this page.</p>
        {:else}
          <p>No finished games to choose from yet. The sample game never counts as yours.</p>
        {/if}
      {:else if offer && pick}
        <span class="os-code">{title(pick.decision).toUpperCase()} &nbsp; · &nbsp; {SIDE_NAMES[pick.decision.side].toUpperCase()}</span>
        <h2>{offer.headline}</h2>
        <p>{result.cutoff?.uncertain ? `${dateWarning} ${pick.decision.question}` : offer.detail}</p>
        <div class="os-actions">
          <button onclick={setAside}>Set aside</button>
          <button class="os-cta" onclick={() => choose(pick!.decision)}>Compare <span aria-hidden="true">→</span></button>
        </div>
      {:else if result.picks?.length}
        <h2>Pairs set aside</h2>
        <p>This only hides pairs for this visit. Your games stay as they are.</p>
      {:else if practice.game || result.count || result.cutoff}
        <h2>{practice.game ? 'No pair to recommend for this game' : 'No pair to recommend for these games'}</h2>
        <p>We look for a move you played that you can try after both replies. You can still practise any pair.</p>
        {#if result.scope}<p>{result.scope}{result.cutoff?.uncertain ? ' ' + dateWarning : ''}</p>{/if}
      {:else if result.linked}
        <h2>No games to compare yet</h2>
        <p>We couldn’t find a finished game from your linked account with a matching side. Try importing your games.</p>
      {:else}
        <h2>No account linked</h2>
        <p>Choose a game and confirm your side, or link an account in your Player Profile to use games you’ve imported.</p>
      {/if}
    </section>

    <section class="os-list">
      {#if offer}
        <div class="os-row"><h2>Your moves</h2><span class="os-code">{offer.count} {offer.count === 1 ? 'game' : 'games'}</span></div>
        {#each (showAll ? offer.rows : offer.preview) as visit (visit.game.id + '-' + visit.path.length)}
          {@const date = dateOf(visit.game.date)}
          <button class="os-item played" aria-label={`${date}, after ${notation(previous(visit))} you played ${notation(visit.move)}`}
            aria-expanded={opened === visit} onclick={() => opened = opened === visit ? undefined : visit}>
            <span>{date.replace(' ' + year, '')}</span>
            <span class="os-code">{notation(previous(visit))}</span>
            <strong>{notation(visit.move)}</strong><span aria-hidden="true">›</span>
          </button>
          {#if opened === visit}
            <div class="path">
              <span class="os-code">{score([...visit.path, visit.move, ...(visit.next ? [visit.next] : [])])}</span>
              <a class="os-link" href={'#/review/' + visit.game.id}>Open full game</a>
            </div>
          {/if}
        {/each}
        {#if offer.rows.length > offer.preview.length}
          <button class="os-link" aria-expanded={showAll} onclick={() => showAll = !showAll}>{showAll ? 'Show fewer moves' : 'Show all moves'}</button>
        {/if}
        <p class="origin">{practice.game ? 'From your chosen game.' : result?.scope} Open a row to see the moves in order.</p>
      {:else if offset !== undefined && result?.list && !candidate}
        {#each result.list as game (game.id)}
          <button class="os-item" onclick={() => page(offset, game)}>
            <span class="names">{game.white} vs {game.black}<small>{summary(game)}</small></span>
            <span aria-hidden="true">›</span>
          </button>
        {/each}
        {#if offset > 0}<button class="os-link" onclick={() => page(offset! - GAMES_PAGE_SIZE)}>Newer games</button>{/if}
        {#if offset + GAMES_PAGE_SIZE < result.total!}<button class="os-link" onclick={() => page(offset! + GAMES_PAGE_SIZE)}>Older games</button>{/if}
      {/if}
      <div class:options={offer || result?.list?.length}>
        {#if api.state === 'online'}
          {#if offset === undefined}
            {#if result?.picks && practice.dismissed.length}
              <button class="os-item" onclick={() => use(practice.game)}><span>Show set-aside pairs</span><span aria-hidden="true">→</span></button>
            {/if}
            <button class="os-item" onclick={() => page(0)}><span>Choose one finished game</span><span aria-hidden="true">→</span></button>
            {#if practice.game}
              <button class="os-item" onclick={() => use()}><span>Check linked account</span><span aria-hidden="true">→</span></button>
            {:else if result?.linked === false}
              <a class="os-item" href="#/profile"><span>Player Profile</span><span aria-hidden="true">→</span></a>
            {/if}
          {/if}
          {#if result && !offer && !candidate && !result.list?.length}
            <a class="os-item" href="#/games/import"><span>Import games</span><span aria-hidden="true">→</span></a>
          {/if}
        {/if}
        <button class="os-item" onclick={back}><span>Practise without my games</span><span aria-hidden="true">→</span></button>
      </div>
    </section>
  </div>
</div>

<style>
  .names { overflow-wrap: anywhere; }
  .os-actions button:only-child { grid-column: 1 / -1; }
  .os-item.played { font-weight: 450; padding-block: 0; }
  .played .os-code { font-size: .875rem; }
  .played .os-code, .played strong { min-width: 4.5ch; text-align: right; }
  .names small { display: block; margin-left: 0; }
  .played strong, .played span:last-child { color: var(--pencil); font-weight: 650; }
  .played[aria-expanded='true'] span:last-child { transform: rotate(90deg); }
  .path { background: var(--chalk); padding: 12px 12px 0; }
  .path a { display: flex; align-items: center; min-height: var(--tap); }
  .origin { margin: 10px 0 14px; font-size: 14px; }
  .options { border-top: var(--ink-rule); }
  .options .os-item:first-child { border-top: 0; }
</style>
