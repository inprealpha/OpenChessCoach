<script lang="ts">
  // Opening this page never starts or reruns a Review. The bounded comparison
  // uses the browser Engine on an immutable snapshot and writes nothing.
  import { onMount } from 'svelte';
  import { moveLabel, otherSide, playLine, SIDE_NAMES } from '@chess-coach/shared/chess';
  import { counterplaySession, findCounterplay, type Counterplay } from '@chess-coach/shared/counterplay';
  import type { GameDetail } from '@chess-coach/shared/protocol';
  import Board from '../components/Board.svelte';
  import Icon from '../components/StudyIcon.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { engine } from '../lib/engine/engine.svelte.ts';
  import Decision from './Decision.svelte';
  import Pages from './Pages.svelte';

  let { gameId, flipped = $bindable(false) }: { gameId: number; flipped?: boolean } = $props();
  let game = $state.raw<GameDetail>();
  let found = $state.raw<{ card: Counterplay; session: ReturnType<typeof counterplaySession> }>();
  let phase = $state<'search' | 'unreviewed' | 'offline' | 'error' | 'empty' | 'cancelled' | 'missing'>('search');
  let request: AbortController | undefined;
  let searches = $state(0);
  const last = $derived(game && playLine(game.startFen, game.moves.slice(0, 6)).at(-1));
  const headings = {
    search: 'Finding a decision…',
    unreviewed: 'Review this game first.',
    offline: 'Your desktop is offline.',
    error: 'The search stopped.',
    empty: 'No clear decision here.',
    cancelled: 'Search cancelled.',
    missing: 'Game unavailable.',
  };
  const reasons = {
    search: 'Checking the same plan after two different moves. This runs on your device.',
    unreviewed: 'Start a Review to find choices in this game. You can also play an example now.',
    offline: 'Your saved Review needs the desktop. The examples work offline.',
    error: 'The Engine couldn’t finish checking this line. Try again or play an example.',
    empty: 'The Engine couldn’t verify a move that works after one reply and fails after another. Try a different game or play an example.',
    cancelled: 'Your Review is unchanged. Try again or play an example.',
    missing: 'Choose another saved game or play an example.',
  };

  const analyse: Parameters<typeof counterplaySession>[0] = async (fen, options) => {
    const worker = await engine();
    if (!options.signal?.aborted) searches++;
    return worker.analyse(fen, options);
  };

  async function find() {
    request?.abort();
    const signal = (request = new AbortController()).signal;
    if (api.state !== 'online') { phase = 'offline'; return; }
    phase = 'search';
    searches = 0;
    const session = counterplaySession(analyse);
    try {
      const detail = await api.request('games.get', { gameId });
      if (signal.aborted) return;
      game = detail;
      const { review } = await api.request('review.get', { gameId });
      if (signal.aborted) return;
      if (!review) { phase = 'unreviewed'; return; }
      const card = await findCounterplay(review.moves, detail.playerSide, session, signal);
      if (signal.aborted) return;
      if (card) found = { card, session };
      else phase = 'empty';
    } catch {
      if (!signal.aborted) phase = api.state !== 'online' ? 'offline' : game ? 'error' : 'missing';
    }
  }

  onMount(() => {
    void find();
    return () => request?.abort();
  });
</script>

{#if found}
  <Decision {...found} index={-1} {gameId} bind:flipped />
{:else}
  <section class="finding" aria-labelledby="decision-phase">
    <div class="heading"><Pages index={-1} {gameId} /></div>
    <h1>{game?.opening || 'From your games'}</h1>
    {#if game}
      {@const fen = last?.fenAfter ?? game.startFen}
      <div class="opening">
        <div class="line">{SIDE_NAMES[game.playerSide]} · {game.result}
          <span>{last ? 'After ' + moveLabel(last.fenBefore, last.san) : 'Start of game'}</span>
        </div>
        <div class="board-wrap">
          <Board {fen} outside orientation={flipped ? otherSide(game.playerSide) : game.playerSide} movable="none"
            label="Opening position" refusal="Choose Explore to make moves here."
            lastMove={last && { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) }} />
        </div>
      </div>
    {/if}
    <div class="explanation">
      <div role="status">
        <h2 id="decision-phase">{headings[phase]}</h2>
        <p>{reasons[phase]}</p>
      </div>
      {#if phase === 'search' && searches}<p class="muted">{searches} {searches === 1 ? 'position' : 'positions'} checked or in progress</p>{/if}
      {#if game}
        <a class="explore" href={'#/board?fen=' + encodeURIComponent(last?.fenAfter ?? game.startFen)}>Explore position <Icon name="arrow" size={17} /></a>
      {/if}
    </div>
    <div class="choices">
      {#if phase === 'search'}
        <button onclick={() => { request?.abort(); phase = 'cancelled'; }}>Cancel search</button>
      {:else if phase === 'unreviewed'}
        <a href={`#/review/${gameId}`}>Open Review</a>
      {:else if phase === 'cancelled' || phase === 'error' || phase === 'offline'}
        <button onclick={find} disabled={api.state !== 'online'}>Try again</button>
      {:else}
        <a href="#/games">Other games</a>
      {/if}
      <a class="example" href="#/book/castle">Play an example <Icon name="arrow" size={18} /></a>
    </div>
  </section>
{/if}

<style>
  .finding {
    display: grid; gap: 0 var(--book-gap); grid-template-columns: minmax(0, 1fr) minmax(18rem, 33%);
    grid-template-rows: auto auto minmax(0, 1fr) auto; height: 100%; min-width: 0; padding-bottom: 1.5rem;
    --coordinate-space: 1.25rem;
  }
  .finding:not(:has(.opening)) { display: flex; flex-direction: column; max-width: 30rem; width: 100%; margin-inline: auto; }
  .heading, .explanation, h1, .choices { grid-column: 2; min-width: 0; }
  .heading { height: var(--book-head); border-bottom: 1px solid var(--accent); }
  h1 { font-size: 2.1rem; letter-spacing: -0.047em; font-weight: 810; padding: 1rem 0; margin: 0; }
  .opening { grid-area: 1 / 1 / 5 / 2; display: flex; flex-direction: column; min-width: 0; }
  .line { display: flex; align-items: center; min-height: var(--book-head); font-weight: 630; gap: 0.5rem; letter-spacing: -0.03em; }
  .line span { margin-left: auto; color: var(--muted); }
  .board-wrap { container-type: size; flex: 1; padding: 1px 2px 0 calc(var(--coordinate-space) + 2px); }
  .board-wrap :global(.wrap) { --board-max: min(100cqw, calc(100cqh - var(--coordinate-space) - 1.5rem)); }
  h2 { margin: 0; font-size: 1.4rem; line-height: 1.1; letter-spacing: -0.04em; }
  .explanation { overflow: auto; padding: 1rem 0; border-top: 1px solid var(--accent); }
  p { line-height: 1.35; margin: 0.65rem 0 0; }
  .choices { display: flex; align-items: center; border-top: 1px solid var(--accent); }
  a, button {
    flex: 1; display: flex; justify-content: center; align-items: center; gap: 0.4rem; background: none;
    min-height: var(--tap); padding: 0; text-decoration: none; color: var(--text); letter-spacing: -0.028em; font-weight: 680;
  }
  .example { color: var(--accent); flex: 1.28; }
  .explore { display: inline-flex; font-size: 0.9rem; text-decoration: underline; }
  a:hover, button:hover { color: var(--accent); }
  @media (max-width: 65em), (max-height: 35em) {
    .heading { display: none; }
    .finding { grid-template-columns: minmax(0, 1fr) minmax(15rem, 38%); padding-bottom: 0; }
    .line { min-height: 2.25rem; font-size: 0.95rem; }
    h1 { font-size: 1.7rem; padding-block: 0.5rem; grid-row: 2; }
  }
  @media (max-width: 42em) and (orientation: portrait), (max-width: 32em), (max-width: 65em) and (max-aspect-ratio: 9/10) {
    .finding { display: flex; flex-direction: column; }
    .opening { flex: 1; min-height: 9rem; border-top: 1px solid var(--accent); }
    .explanation { flex: none; max-height: 31dvh; padding: 0.7rem 0; }
    .choices { min-height: 3rem; }
    .board-wrap :global(.wrap) { --board-max: min(100cqw, calc(100cqh - var(--coordinate-space) - 3px)); }
    h1 { font-size: 1.55rem; }
    h2 { font-size: 1.28rem; }
    p { line-height: 1.27; }
  }
</style>
