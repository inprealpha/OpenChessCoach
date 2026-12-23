<script lang="ts">
  // Second chances (ADR 0016): positions where the Player went wrong in their own games, one at a time
  // (components/ChanceBoard.svelte). A position that fails comes back another day. Away from the desktop
  // it goes on with the positions this device keeps (lib/kept-chances.svelte.ts).
  import { onDestroy, tick } from 'svelte';
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import type { Look, SecondChance, SecondChanceAnswer, SecondChances } from '@chess-coach/shared/protocol';
  import { habit } from '@chess-coach/shared/second-chance';
  import ChanceBoard from '../components/ChanceBoard.svelte';
  import Mast from '../components/Mast.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { answerChance, nextChance, sync, waitingTries } from '../lib/kept-chances.svelte.ts';
  import { playOnLink, positionAfter, worthPlayingOn } from '../lib/play-on.ts';
  import Icon from '../score/Icon.svelte';
  import Piece from '../components/Piece.svelte';

  /** Only this game's positions, in the order of the game, before its Review explains them (ADR 0017). */
  let { gameId, first }: {
    gameId?: number;
    /** The position the menu showed: it opens, whatever the desktop has found since. */
    first?: string;
  } = $props();

  let found = $state.raw<SecondChances>();
  let chance = $state.raw<SecondChance | null>(null);
  let status = $state<'loading' | 'none'>('loading');
  let error = $state('');
  /** Why another position is on the board than the one the Player was solving. */
  let notice = $state('');
  /** The day's share is done and the Player asked for more. */
  let more = $state(false);
  /** Tries on this device that the desktop doesn't have yet. */
  let waiting = $state(0);
  let board = $state<ReturnType<typeof ChanceBoard>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  let started = false;

  /** Found while winning: the rest of the game is practice too, against an opponent of the Player's level. */
  function playOn(answer: SecondChanceAnswer): string | false {
    if (!chance || !answer.sound || !answer.move || !worthPlayingOn(answer.move.playedScore)) return false;
    const game = { startFen: chance.startFen, moves: [...chance.moves, answer.move.uci] };
    return !!positionAfter(game) && playOnLink(game, chance.playerSide);
  }

  $effect(() => {
    void api.reconnects;
    void sync.count;
    if ((api.state === 'online' || api.state === 'offline') && !chance) void load();
  });
  onDestroy(() => {
    gone = true;
    clearTimeout(timer);
  });

  async function load(): Promise<void> {
    clearTimeout(timer);
    error = '';
    try {
      const next = await nextChance(gameId ? { gameId } : { more, ...(first && !started ? { position: first } : {}) });
      waiting = await waitingTries();
      if (gone || chance) return;
      if (!next.chance) notice = '';
      found = next;
      if (next.chance) begin(next.chance);
      else {
        status = 'none';
        // The desktop is still looking through games: the first mistake may turn up any second.
        if (next.scan.running) timer = setTimeout(load, 1500);
      }
    } catch (err) {
      status = 'none';
      error = err instanceof ApiError ? err.message : 'Your second chances could not be loaded.';
    }
  }

  /** Where to go once today's positions are done, as Learn and the main menu name them. */
  const WAYS = [
    { href: '#/engine-game', role: 'king', name: 'Play a game', text: 'Play the Engine at your level.' },
    { href: '#/puzzles', role: 'knight', name: 'Puzzles', text: 'Find a move in a real game, near your level.' },
    { href: '#/lessons', role: 'rook', name: 'Lessons', text: 'Study a theme, an opening or an endgame.' },
  ] as const;

  /** What today came to: a count of first tries, and no judgement. */
  const today = $derived.by(() => {
    const { tried, found: right } = found?.today ?? { tried: 0, found: 0 };
    if (!tried) return '';
    if (tried === 1) return right ? 'You found today’s position at the first try.' : 'You tried one position today, and it will be back.';
    return `You found ${right || 'none'} of today’s ${tried} positions at the first try.`;
  });

  const look = $derived(found ? habit(found.answered) : null);

  /** The same for one game: what is left goes into the Player's second chances. */
  const ofGame = $derived.by(() => {
    const { tried, found: right } = found?.today ?? { tried: 0, found: 0 };
    if (!tried) return 'No move of yours in this game is waiting for another try.';
    const score = tried === 1 ? (right ? 'You found it at the first try.' : 'You will get another go at that one.') : `You found ${right || 'none'} of ${tried} at the first try.`;
    return `${score} ${tried === 1 ? whenBack(found!.backIn, 'It') : whenBack(found!.backIn, 'The next one')} Now see what the Review says about the game.`;
  });

  function whenBack(days: number | null, what: string): string {
    return days === null ? '' : `${what} comes back ${days === 0 ? 'later today' : days === 1 ? 'tomorrow' : `in ${days} days`}.`;
  }

  function begin(next: SecondChance): void {
    started = true;
    chance = next;
  }

  async function answering(uci: string | null, look?: Look): Promise<SecondChanceAnswer> {
    const got = await answerChance(chance!.position, uci, look);
    notice = '';
    waiting = await waitingTries();
    return got;
  }

  /** The game was deleted, or its side changed, while this was on the board. */
  async function lost(): Promise<void> {
    notice = 'That game has changed, so here is another position.';
    await nextOne();
  }

  async function nextOne(): Promise<void> {
    chance = null;
    status = 'loading';
    // The position the menu asked for is behind the Player: opening the page again mustn't bring it back.
    if (first) history.replaceState(history.state, '', '#/second-chances');
    await load();
    await tick();
    await board?.focusBoard();
  }

  async function askMore(): Promise<void> {
    more = true;
    await nextOne();
  }

</script>

{#if chance}
  {#key chance}
    <ChanceBoard bind:this={board} {chance} {answering} question={gameId ? `Find a better move for ${SIDE_NAMES[chance.playerSide]}.` : undefined} onnext={nextOne} onlost={lost}>
      {#snippet head({ flip, where, tools })}
        <Mast title="Second chances" back={gameId ? { href: '#/games', text: 'Games' } : { href: '#/learn', text: 'Learn' }} menu={{ label: 'More', text: '⋯' }} onflip={flip} {tools}>
          {#snippet line()}<p class="head-line">{chance?.opponent} · move {where}</p>{/snippet}
        </Mast>
      {/snippet}
      {#snippet about()}
        {#if notice}<p role="status">{notice}</p>{/if}
        <p class="muted">
          {#if chance?.tried}You have tried this one before.{:else if gameId && found}{found.fresh > 1 ? `${found.fresh} moves to try in this game.` : 'The last one in this game.'}{:else}From your game against {chance?.opponent}{chance?.opening ? `, ${chance.opening}` : ''}.{/if}
          {gameId || chance?.tried ? 'More than one move may work.' : 'You may have played it well, or gone wrong.'}
        </p>
      {/snippet}
      {#snippet after(answer)}
        {@const solution = answer.solution!}
        {@const on = playOn(answer)}
        <p class="muted">{solution.fixed ? (solution.held ? 'You got it right in the game and again now. It won’t come back.' : 'You found it at once on three different days. It won’t come back.') : whenBack(solution.backIn, 'This one')}
          {#if waiting && api.state === 'offline'}Saved on this device until your desktop is back.{/if}</p>
        {#if on}<div class="button-row"><a class="button secondary" href={on}>Play on from here</a></div>{/if}
        <!-- The Review would give away the moves still to try. -->
        {#if !gameId && api.state !== 'offline'}<a class="whole" href={`#/review/${chance?.gameId}?view=score`}>Open the whole game <Icon name="right" size={15} /></a>{/if}
      {/snippet}
    </ChanceBoard>
  {/key}
{:else}
  <section class="screen rest">
    <h1>Second chances</h1>
    {#if error && api.state === 'offline'}
      {#if gameId}
        <p role="status">This game is on your desktop, which can’t be reached right now.</p>
        <a class="button" href="#/second-chances">Try your other positions</a>
      {:else}
        <p role="status">Your games are on the desktop. Open the app once while it’s on, and your next positions stay on this device for when it isn’t.</p>
        <a class="button" href="#/puzzles">Try Puzzles instead</a>
      {/if}
    {:else if error}
      <p class="error" role="alert">{error}</p>
      <button type="button" onclick={load}>Try again</button>
    {:else if status === 'loading' || !found}
      <p role="status">Finding a position…</p>
    {:else if gameId && found.scan.running}
      <p role="status">Your desktop is looking through this game for moves worth another try. This doesn’t use the Coach.</p>
    {:else if gameId}
      <p>{ofGame}</p>
      <a class="button" href={`#/review/${gameId}?view=score`}>Open the Review</a>
    {:else if !found.scan.total}
      <p>Positions where you went wrong in your own games come back here until you get them right. Import a game or play one first.</p>
      <div class="button-row"><a class="button" href="#/games/import">Import your games</a><a class="button secondary" href="#/engine-game">Play a game</a></div>
    {:else if found.scan.failed && !found.scan.running && !found.fresh && found.backIn === null}
      <p class="error" role="alert">The Engine on your desktop couldn’t look through {found.scan.failed} of your {found.scan.total} games. Restart OpenChessCoach there and try again.</p>
      <button type="button" onclick={load}>Try again</button>
    {:else if found.scan.running && !found.fresh}
      <p role="status">Your desktop is looking through your games for positions worth another try: {found.scan.done} of {found.scan.total} done. This doesn’t use the Coach.</p>
      <progress max={found.scan.total} value={found.scan.done}></progress>
    {:else if found.fresh}
      <p>{today} That’s enough new positions for today. {found.backIn !== null ? 'The ones you have tried come back over the next days.' : ''}</p>
      <div class="button-row"><button type="button" onclick={askMore}>Keep going</button><a class="button secondary" href="#/learn">Back to Learn</a></div>
    {:else}
      {#if found.backIn !== null && look}<p>{look}</p>{/if}
      <p>{found.backIn !== null ? `${today} Nothing left for today. ${whenBack(found.backIn, 'The next one')}` : 'No Mistakes or Blunders are waiting in your last games. New ones appear as you play.'}</p>
      <ul class="ways">
        {#each WAYS as way (way.href)}
          <li><a href={way.href}><span class="piece"><Piece role={way.role} /></span><span><b>{way.name}</b><span class="muted">{way.text}</span></span><Icon name="right" size={19} /></a></li>
        {/each}
      </ul>
    {/if}
    {#if waiting && !error}<p class="muted">Saved on this device: {waiting} {waiting === 1 ? 'try' : 'tries'}, for your desktop when it’s back.</p>{/if}
  </section>
{/if}

<style>
  /* Without a position, a page like Learn's. */
  .rest { max-width: 680px; padding-top: clamp(10px, 4vh, 42px); }
  .rest h1 { margin: 0 0 1rem; padding-bottom: 10px; border-bottom: 2px solid var(--text); font-size: 27px; font-weight: 725; line-height: 1.16; letter-spacing: -.04em; }
  .rest > p { margin: 0 0 1rem; font-size: 1.12rem; line-height: 1.4; text-wrap: pretty; }
  .ways { list-style: none; margin: 1.25rem 0 0; padding: 0; border-top: 1px solid var(--text); }
  .ways li { border-bottom: 1px solid var(--line); }
  .ways a { display: flex; align-items: center; gap: 14px; min-height: 72px; padding: 10px 0; color: var(--text); text-decoration: none; }
  @media (hover: hover) { .ways a:hover { color: var(--accent); } }
  .ways a > span:nth-child(2) { flex: 1; }
  .ways b { display: block; margin-bottom: 2px; font-size: 1.12rem; font-weight: 725; letter-spacing: -.04em; }
  .ways .muted { font-size: 15px; line-height: 1.3; }
  .piece { width: 36px; flex: none; aspect-ratio: 1; }
  .whole { display: inline-flex; align-items: center; gap: 0.3rem; min-height: 44px; color: var(--text); font-weight: 620; text-decoration: none; }
  .whole:hover { text-decoration: underline; text-underline-offset: 3px; }
  .button-row { display: flex; gap: 0.5rem; flex-wrap: wrap; margin: 0.25rem 0 0.75rem; }
  progress { width: min(100%, 24rem); accent-color: var(--accent); }
</style>
