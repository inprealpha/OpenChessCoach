<script lang="ts">
  // One page, no install: where the Player plays, then one of their own mistakes on the board, then the
  // next. A second chance as the app has it (components/ChanceBoard.svelte), found and answered in this
  // browser. Nothing is kept: closing the page forgets the games.
  import { onMount, tick } from 'svelte';
  import { PgnImportError, parseSinglePgn, type ParsedGame } from '@chess-coach/shared/pgn';
  import type { Look, SecondChanceAnswer } from '@chess-coach/shared/protocol';
  import type { Side } from '@chess-coach/shared/chess';
  import ChanceBoard from '../components/ChanceBoard.svelte';
  import Mast from '../components/Mast.svelte';
  import Piece from '../components/Piece.svelte';
  import { answerHere } from '../lib/answer-here.ts';
  import { engineStatus, retryEngine } from '../lib/engine/engine.svelte.ts';
  import Icon from '../score/Icon.svelte';
  import { Finder, warmUp, type Found } from './finder.svelte.ts';
  import { newestGames, NoGames, usernameIn } from './lichess.ts';

  const FULL_APP = 'https://github.com/inprealpha/OpenChessCoach';
  /** The way back from the board is the browser's own, so a swipe leads to the first screen, not off the page. */
  const PLAYING = '#/play';

  let site = $state<'lichess' | 'chesscom'>('lichess');
  let username = $state('');
  let pasted = $state('');
  /** The pasted game, waiting for the Player to say which side was theirs. */
  let game = $state.raw<ParsedGame>();
  let error = $state('');
  let finder = $state.raw<Finder>();
  let now = $state.raw<Found>();
  let tried = $state(0);
  let board = $state<ReturnType<typeof ChanceBoard>>();
  let fetching: AbortController | undefined;
  let box = $state<HTMLInputElement>();

  onMount(() => {
    // A reload has nothing to go on with.
    if (location.hash === PLAYING) history.replaceState(null, '', ' ');
    warmUp();
  });

  function leave(): void {
    if (location.hash === PLAYING) return;
    fetching?.abort();
    finder?.stop();
    finder = undefined;
    now = undefined;
    game = undefined;
    // Back because the name led nowhere: the cursor is in it again.
    if (error) void tick().then(() => box?.focus());
  }

  function start(): Finder {
    error = '';
    tried = 0;
    finder = new Finder();
    location.hash = PLAYING;
    return finder;
  }

  async function fromLichess(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    try {
      const name = usernameIn(username);
      const mine = start();
      const abort = (fetching = new AbortController());
      let id = 0;
      await newestGames(name, ({ game, speed }) => {
        const side: Side | undefined = game.headers.White?.toLowerCase() === name.toLowerCase() ? 'white' : game.headers.Black?.toLowerCase() === name.toLowerCase() ? 'black' : undefined;
        if (side) mine.add({ id: ++id, game, side, speed });
      }, abort.signal);
      mine.complete();
    } catch (err) {
      error = err instanceof NoGames ? err.message : 'Something went wrong. Try again.';
      if (finder) history.back();
      else box?.focus();
    }
  }

  function readPasted(e: SubmitEvent): void {
    e.preventDefault();
    error = '';
    try {
      const read = parseSinglePgn(pasted);
      // No help with a game that is still being played.
      if (!read.finished) error = 'That game has no result yet. Come back with it once it is over.';
      else game = read;
    } catch (err) {
      error = err instanceof PgnImportError ? err.message : 'That game could not be read.';
    }
  }

  function fromPasted(side: Side): void {
    const mine = start();
    mine.add({ id: 1, game: game!, side });
    mine.complete();
  }

  // The next position goes on the board as soon as there is one.
  $effect(() => {
    if (finder && !now && finder.ready) {
      now = finder.take();
      // Go on a phone's keyboard is a key too, and there the board needs no arrow keys.
      if (!matchMedia('(hover: none)').matches) void tick().then(() => board?.focusBoard());
    }
  });

  async function answering(uci: string | null, look?: Look): Promise<SecondChanceAnswer> {
    // Tries aren't kept, so every one is the first.
    return (await finder!.first(answerHere([now!.mistake], [], Date.now(), uci, look))).answer;
  }

  function next(): void {
    tried++;
    now = undefined;
  }

  const games = (n: number) => (n === 1 ? 'your game' : `your last ${n} games`);
</script>

<svelte:window onhashchange={leave} />

{#snippet fullApp()}
  <p class="muted">In the full app, a mistake comes back on later days until you find the better move. It’s free and runs on your own machine. <a href={FULL_APP} target="_blank" rel="noopener">OpenChessCoach on GitHub</a></p>
{/snippet}

{#snippet privacy()}
  <p class="muted small">Nothing to install, no account. Your games are looked through in this browser{site === 'lichess' ? '. The page asks Lichess for them, and sends nothing to anyone else.' : ' and sent to nobody.'}</p>
{/snippet}

{#if engineStatus.error}
  <p class="notice error" role="alert">{engineStatus.error} <button type="button" class="secondary" onclick={retryEngine}>Retry Engine</button></p>
{/if}

{#if now}
  {#key now}
    <ChanceBoard bind:this={board} chance={now.chance} {answering} onnext={next} noCoach question="Find a better move for {now.chance.playerSide === 'white' ? 'White' : 'Black'}.">
      {#snippet head({ flip, where, tools })}
        <Mast title="Second chance" back={{ href: '#/', text: 'Start' }} onflip={flip} {tools} alone>
          {#snippet line()}<p class="head-line">{now?.chance.opponent} · move {where}</p>{/snippet}
        </Mast>
      {/snippet}
      {#snippet about()}
        <p class="muted">You went wrong here in your game against {now?.chance.opponent}{now?.chance.opening ? `, ${now.chance.opening}` : ''}. More than one move may work.</p>
      {/snippet}
      {#snippet after()}{#if !tried}{@render fullApp()}{/if}{/snippet}
    </ChanceBoard>
  {/key}
{:else}
  <section class="screen door">
    <p class="brand"><span><Piece role="knight" /></span>OpenChessCoach</p>
    {#if finder}
      {#if finder.over}
        <h1>{tried ? 'That was the last one.' : 'Nothing to put right.'}</h1>
        <p>{tried ? `You have tried every Mistake and Blunder found in ${games(finder.games)}.` : `No Mistake or Blunder turned up in ${games(finder.games)} that is worth another try.`}</p>
        {@render fullApp()}
        <a class="button" href="#/">Try another name or game</a>
      {:else}
        <h1>Looking for a move worth another try</h1>
        <p role="status">
          {#if !engineStatus.ready}Getting the chess Engine, about 7 MB.
          {:else if !finder.games}Asking Lichess for your games.
          {:else}Looking through {games(finder.games)}{finder.looked ? `: ${finder.looked} done` : ''}.{/if}
        </p>
        <progress max={finder.games || 1} value={engineStatus.ready && finder.looked ? finder.looked : undefined}></progress>
        {@render privacy()}
      {/if}
    {:else}
      <h1>Try one of your own mistakes again</h1>
      <p>This page finds a move that went wrong in one of your last games. You look for a better one, then see why.</p>
      <fieldset>
        <legend>Where do you play?</legend>
        <div class="sites">
          <label><input type="radio" name="site" value="lichess" bind:group={site} onchange={() => (error = '')} /> Lichess</label>
          <label><input type="radio" name="site" value="chesscom" bind:group={site} onchange={() => (error = '')} /> chess.com</label>
        </div>
      </fieldset>
      {#if site === 'lichess'}
        <form onsubmit={fromLichess}>
          <label for="username">Your Lichess username</label>
          <div class="row">
            <input id="username" bind:this={box} bind:value={username} autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-describedby={error ? 'error' : undefined} />
            <button type="submit">Find one <Icon name="arrow" /></button>
          </div>
        </form>
      {:else if game}
        <p class="ask">Which side were you?</p>
        <div class="row sides">
          <button type="button" onclick={() => fromPasted('white')}>White{game.headers.White ? `: ${game.headers.White}` : ''}</button>
          <button type="button" onclick={() => fromPasted('black')}>Black{game.headers.Black ? `: ${game.headers.Black}` : ''}</button>
        </div>
        <button type="button" class="secondary" onclick={() => (game = undefined)}>Paste another game</button>
      {:else}
        <form onsubmit={readPasted}>
          <label for="pgn">This page doesn’t look up chess.com games by name yet. Paste one of yours instead: open it on chess.com, choose Share, and copy its PGN.</label>
          <textarea id="pgn" rows="4" bind:value={pasted} placeholder="1. e4 e5 2. Nf3 …" autocomplete="off" spellcheck="false" aria-describedby={error ? 'error' : undefined}></textarea>
          <button type="submit">Use this game <Icon name="arrow" /></button>
        </form>
      {/if}
      {#if error}<p id="error" class="error" role="alert">{error}</p>{/if}
      {@render privacy()}
    {/if}
  </section>
{/if}

<style>
  .door { max-width: 560px; padding: clamp(10px, 4dvh, 48px) max(4.1vw, 0.75rem) 1.5rem; }
  .brand { display: flex; align-items: center; gap: 7px; margin: 0 0 clamp(14px, 4dvh, 40px); padding-bottom: 8px; border-bottom: 1px solid var(--text); font-size: 20px; font-weight: 790; letter-spacing: -.06em; }
  .brand span { width: 30px; height: 30px; }
  h1 { margin: 0 0 0.7rem; font-size: clamp(1.9rem, 8.6vw, 2.7rem); font-weight: 780; line-height: 1.02; letter-spacing: -.055em; text-wrap: balance; }
  p { margin: 0 0 1rem; font-size: 1.06rem; line-height: 1.4; text-wrap: pretty; }
  .small { margin-top: 1.1rem; font-size: 0.92rem; }
  fieldset { margin: 1.3rem 0 1rem; padding: 0; border: 0; }
  legend, .ask { margin: 0; padding: 0 0 6px; font-size: 1.12rem; font-weight: 720; letter-spacing: -.035em; }
  .sites { display: grid; grid-template-columns: 1fr 1fr; border-block: 1px solid var(--text); }
  .sites label { display: flex; align-items: center; gap: 0.5rem; min-height: 48px; font-weight: 620; cursor: pointer; }
  .sites label + label { padding-left: 0.9rem; border-left: 1px solid var(--line); }
  input[type='radio'] { width: 1.15rem; height: 1.15rem; margin: 0; accent-color: var(--accent); }
  form { display: flex; flex-direction: column; gap: 0.45rem; }
  form > label { font-size: 0.95rem; line-height: 1.35; }
  .row { display: flex; gap: 8px; }
  .row input { flex: 1; min-width: 0; min-height: 48px; font-size: 1.06rem; }
  textarea { width: 100%; resize: vertical; font-family: var(--mono); font-size: 16px; }
  button, a.button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 6px 16px; border-radius: 13px; font-weight: 645; }
  .sides { margin-bottom: 8px; }
  .sides button { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .error { margin: 0.7rem 0 0; }
  .notice { margin: 0; padding: 0.5rem 0.75rem; border-bottom: 1px solid var(--line); }
  progress { width: 100%; accent-color: var(--accent); }
</style>
