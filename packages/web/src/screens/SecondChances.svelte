<script lang="ts">
  // Second chances (ADR 0016): positions where the Player went wrong in their own games, one at a time.
  // The board never says what was played there until the Player asks or finds something better. A move
  // that fails shows the reply that refutes it, and the position comes back another day. Away from the
  // desktop it goes on with the positions this device keeps (lib/kept-chances.svelte.ts).
  import { onDestroy, tick } from 'svelte';
  import { moveLabel, moveNumberOf, otherSide, playLine, SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
  import { numberedMoves } from '@chess-coach/shared/engine-lines';
  import type { SecondChance, SecondChanceAnswer, SecondChances } from '@chess-coach/shared/protocol';
  import { habit } from '@chess-coach/shared/second-chance';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import GradeBadge from '../components/GradeBadge.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import type { BoardArrow } from '../lib/arrows.ts';
  import { askAbout } from '../lib/ask.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { answerChance, nextChance, sync, waitingTries } from '../lib/kept-chances.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { playOnLink, positionAfter, worthPlayingOn } from '../lib/play-on.ts';
  import { Variation, type Step } from '../lib/variation.svelte.ts';
  import { whyRight, whyWrong } from '../score/reasons.ts';

  /** Only this game's positions, in the order of the game, before its Review explains them (ADR 0017). */
  let { gameId, first }: {
    gameId?: number;
    /** The position the menu showed: it opens, whatever the desktop has found since. */
    first?: string;
  } = $props();

  let found = $state.raw<SecondChances>();
  let chance = $state.raw<SecondChance | null>(null);
  let answer = $state.raw<SecondChanceAnswer>();
  let status = $state<'loading' | 'solving' | 'checking' | 'wrong' | 'over' | 'none'>('loading');
  let error = $state('');
  /** Why another position is on the board than the one the Player was solving. */
  let notice = $state('');
  let flipped = $state(false);
  /** The day's share is done and the Player asked for more. */
  let more = $state(false);
  /** Tries on this device that the desktop doesn't have yet. */
  let waiting = $state(0);
  let screen = $state<HTMLElement>();
  /** The position the Coach's arrows belong to. */
  let explained = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  let started = false;

  /** The game up to the position, then whatever is shown from there. */
  const line = new Line();
  /** The Player's own moves once the position is over. */
  const variation = new Variation();
  const coach = new CoachThread();

  const root = $derived(chance?.moves.length ?? 0);
  const side = $derived(chance?.playerSide ?? 'white');
  const solution = $derived(answer?.solution ?? null);
  const rootFen = $derived(root ? line.moves[root - 1]?.fenAfter ?? line.startFen : line.startFen);
  const fen = $derived(variation.active ? variation.fen : line.fen);
  const last = $derived(variation.active ? variation.line.lastMove : line.lastMove);
  /** What the opponent does about a move that fails, drawn on the board and said in words. */
  const reply = $derived(answer?.replies[0]);
  const punished = $derived(status === 'wrong' && answer?.move ? whyWrong(answer.move, answer.replies, answer.chance, answer.further) : undefined);
  const inGame = $derived(solution ? whyWrong(solution.game.move, solution.game.replies, answer?.chance, solution.game.further) : undefined);
  const best = $derived(solution ? whyRight(rootFen, solution.best[0]!, solution.best.slice(1), solution.bestScore, solution.bestFurther) : undefined);
  /** The Player's own way of solving it, when it isn't the best move. */
  const own = $derived(solution && answer?.sound && answer.move && answer.move.uci !== solution.best[0] ? whyRight(rootFen, answer.move.uci, answer.replies, answer.move.playedScore, answer.further) : undefined);
  /** The move that failed is on the board, not one further into the line after it. */
  const onTry = $derived(line.cursor === root + 1);
  /** Found while winning: the rest of the game is practice too, against an opponent of the Player's level. */
  const playOn = $derived.by(() => {
    if (!chance || !answer?.sound || !answer.move || !worthPlayingOn(answer.move.playedScore)) return undefined;
    const game = { startFen: chance.startFen, moves: [...chance.moves, answer.move.uci] };
    return positionAfter(game) && playOnLink(game, side);
  });
  const arrows = $derived.by((): BoardArrow[] => {
    if (status !== 'wrong' || !reply || !onTry) return [];
    return [{ from: reply.slice(0, 2), to: reply.slice(2, 4), kind: 'reply', label: `Arrow ${reply.slice(0, 2)} to ${reply.slice(2, 4)} (reply)` }];
  });
  const where = $derived(chance ? moveNumberOf(rootFen) : '');
  /** One row of moves on a phone, or as many as it takes to see what the words say. */
  const plies = (needed = 0) => Math.min(10, Math.max(narrow.on ? 3 : 5, needed));
  const bestLine = $derived(solution ? playLine(rootFen, solution.best.slice(0, plies(best?.plies))) : []);
  const gameLine = $derived(solution ? playLine(rootFen, [solution.game.move.uci, ...solution.game.replies].slice(0, plies(inGame?.plies))) : []);
  const triedLine = $derived(status === 'wrong' && answer?.move ? playLine(rootFen, [answer.move.uci, ...answer.replies].slice(0, plies(punished?.plies))) : []);
  const alsoSound = $derived(solution ? solution.alsoSound.map((uci) => playLine(rootFen, [uci])[0]!).filter((m) => m && m.uci !== answer?.move?.uci) : []);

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
    answer = undefined;
    flipped = false;
    coach.reset();
    explained = null;
    variation.leave();
    line.reset(next.startFen, next.moves);
    status = 'solving';
  }

  async function nextOne(): Promise<void> {
    chance = null;
    status = 'loading';
    await load();
    await focusBoard();
  }

  async function askMore(): Promise<void> {
    more = true;
    await nextOne();
  }

  /** The button just pressed went away: the keyboard goes to the board, not to the top of the page. */
  async function focusBoard(): Promise<void> {
    await tick();
    if (document.activeElement === document.body) screen?.querySelector<HTMLElement>('.board [tabindex="0"]')?.focus({ preventScroll: true });
  }

  async function submit(uci: string | null): Promise<void> {
    const asked = chance;
    if (!asked || (status !== 'solving' && status !== 'wrong')) return;
    const before = status;
    error = '';
    notice = '';
    if (uci) line.play(uci);
    status = 'checking';
    try {
      const got = await answerChance(asked.position, uci);
      waiting = await waitingTries();
      if (gone || chance !== asked) return;
      answer = got;
      if (!got.solution) {
        status = 'wrong';
        return;
      }
      status = 'over';
      // The Engine's line is there to step through, whichever move solved it.
      const { best } = got.solution;
      show(uci && uci !== best[0] ? [uci, ...got.replies] : best, 1);
    } catch (err) {
      if (gone || chance !== asked) return;
      if (err instanceof ApiError && err.code === 'not-found') {
        // The game was deleted, or its side changed, while this was on the board.
        notice = 'That game has changed, so here is another position.';
        await nextOne();
        return;
      }
      status = before === 'wrong' ? 'wrong' : 'solving';
      if (uci) line.takeBack();
      error = err instanceof ApiError ? err.message : 'That move could not be checked. Try it again.';
    }
    await focusBoard();
  }

  async function again(): Promise<void> {
    line.reset(chance!.startFen, chance!.moves);
    answer = undefined;
    status = 'solving';
    await focusBoard();
  }

  /** Puts a line from the position on the board, `at` moves into it. */
  function show(ucis: readonly string[], at: number): void {
    variation.leave();
    line.reset(chance!.startFen, [...chance!.moves, ...ucis]);
    line.goTo(root + at);
  }

  function explore(uci: string): void {
    const to = variation.gameStep(uci, line.moves, line.cursor);
    if (to !== null) {
      variation.leave();
      line.goTo(to);
    } else variation.play(uci, { cursor: line.cursor, fen: line.fen });
  }

  function step(to: Step): void {
    const shown = variation.active ? variation.line : line;
    // The first step back is the position itself; from there the game's earlier moves are one at a time.
    const start = variation.active || line.cursor <= root ? 0 : root;
    shown.goTo({ first: start, previous: shown.cursor - 1, next: shown.cursor + 1, last: shown.moves.length }[to]);
  }

  async function why(question: string): Promise<void> {
    if (!chance) return;
    const { label, ...asked } = variation.active
      ? variation.question(line.moves)
      : last && line.cursor > root
        ? { fen: last.fenBefore, recentMoves: line.moves.slice(0, line.cursor - 1).map((m) => m.san), moveUci: last.uci, label: `Why ${last.san}?` }
        : { fen: line.fen, recentMoves: line.sansUntilCursor(), label: 'What are the options in this position?' };
    explained = fen;
    await coach.ask(
      { job: 'why', ...asked, playerSide: side, hideWinningChances: true, ...(chance.opening ? { opening: chance.opening } : {}), ...(question ? { question } : {}) },
      question || label,
    );
  }
</script>

{#snippet playOnButton()}
  {#if playOn}<a class="button secondary" href={playOn}>Play on from here</a>{/if}
{/snippet}

{#snippet moves(played: typeof bestLine, ucis: readonly string[], name: string)}
  <span class="line" role="group" aria-label={name}>
    {#each played as m, i (i)}
      {@const label = moveLabel(m.fenBefore, m.san)}
      {@const here = !variation.active && line.cursor === root + i + 1 && line.moves.slice(root, root + i + 1).every((x, j) => x.uci === ucis[j])}
      <button type="button" class:current={here} aria-current={here ? 'step' : undefined} aria-label={`Move ${label}`} onclick={() => show(ucis, i + 1)}>
        {i === 0 || turnOf(m.fenBefore) === 'white' ? label : m.san}
      </button>
    {/each}
  </span>
{/snippet}

{#if chance}
  <section class="screen board-screen chances" bind:this={screen}>
    <header class="frame-head">
      <h1>Second chances</h1>
      <p class="head-line">{chance.opponent}, move {where}</p>
      <div class="frame-tools">
        {#if status === 'solving' || status === 'wrong'}<button type="button" class="secondary plain" onclick={() => submit(null)}>Show me</button>{/if}
        {#if status === 'over' && variation.active}<VariationBar place="header" back="Back to the position" onback={() => variation.leave()} />
        {:else if status === 'over' && narrow.on}<button type="button" onclick={nextOne}>Next</button>{/if}
        <FlipButton onflip={() => (flipped = !flipped)} />
      </div>
    </header>
    <div class="board-layout">
      <div class="board-col">
        <div class="board-and-bar">
          <Board
            {fen}
            orientation={flipped ? otherSide(side) : side}
            movable={status === 'solving' ? side : status === 'over' ? 'both' : 'none'}
            lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : undefined}
            arrows={explained === fen ? coach.arrows : arrows}
            highlights={explained === fen ? coach.highlights : []}
            gradeMark={variation.active ? variation.mark : status === 'wrong' && onTry ? gradeMark(answer?.move ?? undefined, answer?.move?.grade) : undefined}
            onmove={status === 'over' ? explore : submit}
            refusal={status === 'wrong' ? 'Press Try again to take the move back.' : 'One moment: your move is being checked.'}
            label="Second chance board"
          />
        </div>
      </div>
      <div class="side panel">
        {#if status === 'over' && variation.active}<VariationBar place="panel" back="Back to the position" onback={() => variation.leave()} />{/if}
        <div class="panel-body">
          <section class="card" aria-label="Second chance">
            {#if status === 'over' && solution}
              <p class="lead" role="status">
                {#if answer?.sound && answer.move}<strong>{answer.move.san} works.</strong> <GradeBadge grade={answer.move.grade} />{:else}<strong>{bestLine[0]?.san} was the move.</strong>{/if}
              </p>
              {#if own}<p>{[...own.why, own.now].join(' ')}</p>{/if}
              <p class="muted">{solution.fixed ? 'You found it at once on three different days. It won’t come back.' : whenBack(solution.backIn, 'This one')}
                {#if waiting && api.state === 'offline'}Saved on this device until your desktop is back.{/if}</p>
              {#if !narrow.on}
                <div class="row">
                  <button type="button" onclick={nextOne}>Next position</button>
                  {@render playOnButton()}
                </div>
              {/if}
              <dl>
                <dt>You played <GradeBadge grade={solution.game.move.grade} /></dt>
                <dd>{@render moves(gameLine, [solution.game.move.uci, ...solution.game.replies], 'The game’s move')}
                  {#if solution.explained}<p>{solution.explained}</p>
                  {:else if inGame}<p>{[...inGame.why, inGame.now].join(' ')}</p>{/if}
                </dd>
                <dt>Best</dt>
                <dd>{@render moves(bestLine, solution.best, 'The best line')}
                  {#if best && !solution.explained}<p>{[...best.why, best.now].join(' ')}</p>{/if}
                  {#if alsoSound.length}<p class="muted">Also fine: {alsoSound.map((m) => m.san).join(', ')}.</p>{/if}
                </dd>
              </dl>
              <!-- On a phone the reasons come first: they are what the small panel has room for. -->
              {#if narrow.on && playOn}<div class="row">{@render playOnButton()}</div>{/if}
              <!-- The Review would give away the moves still to try. -->
              {#if !gameId && api.state !== 'offline'}<a class="whole" href={`#/review/${chance.gameId}?view=score`}>Open the whole game</a>{/if}
            {:else}
              {#if status !== 'wrong'}
                <p class="lead"><strong>Find a better move for {SIDE_NAMES[side]} than the one you played.</strong></p>
              {/if}
              {#if status === 'wrong' && answer?.move}
                <p role="status">
                  <b>{answer.move.san}</b> <GradeBadge grade={answer.move.grade} />
                  {#if answer.repeated}You played this in the game too.{/if}
                  {punished?.why.join(' ') || (punished && reply ? `The Engine answers ${numberedMoves(answer.move.fenAfter, answer.replies.slice(0, 1))[0]?.label}.` : '')}
                  {punished?.now}
                </p>
                <div class="row"><button type="button" onclick={again}>Try again</button></div>
                {#if triedLine.length > 1}{@render moves(triedLine, [answer.move.uci, ...answer.replies], 'What happens next')}{/if}
              {:else if status === 'checking'}
                <p role="status">Checking your move…</p>
              {:else}
                {#if notice}<p role="status">{notice}</p>{/if}
                <p class="muted">
                  {#if chance.games > 1}You went wrong in this position in {chance.games} games.{:else if chance.tried}You have tried this one before.{:else if gameId && found}{found.fresh > 1 ? `${found.fresh} moves to try in this game.` : 'The last one in this game.'}{:else}From your game against {chance.opponent}{chance.opening ? `, ${chance.opening}` : ''}.{/if}
                  More than one move may work.
                </p>
              {/if}
            {/if}
            {#if error}<p class="error" role="alert">{error}</p>{/if}
          </section>
        </div>
        {#if status === 'over'}
          <CoachPanel thread={coach} onwhy={why} placeholder={askAbout(last, narrow.on)}>
            {#snippet steps(part: 'back' | 'on')}
              <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
            {/snippet}
          </CoachPanel>
        {/if}
      </div>
    </div>
  </section>
{:else}
  <section class="screen">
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
      <div class="row"><a class="button" href="#/games/import">Import your games</a><a class="button secondary" href="#/engine-game">Play a game</a></div>
    {:else if found.scan.failed && !found.scan.running && !found.fresh && found.backIn === null}
      <p class="error" role="alert">The Engine on your desktop couldn’t look through {found.scan.failed} of your {found.scan.total} games. Restart OpenChessCoach there and try again.</p>
      <button type="button" onclick={load}>Try again</button>
    {:else if found.scan.running && !found.fresh}
      <p role="status">Your desktop is looking through your games for positions worth another try: {found.scan.done} of {found.scan.total} done. This doesn’t use the Coach.</p>
      <progress max={found.scan.total} value={found.scan.done}></progress>
    {:else if found.fresh}
      <p>{today} That’s enough new positions for today. {found.backIn !== null ? 'The ones you have tried come back over the next days.' : ''}</p>
      <div class="row"><button type="button" onclick={askMore}>Keep going</button><a class="button secondary" href="#/learn">Back to Learn</a></div>
    {:else}
      {#if found.backIn !== null && look}<p>{look}</p>{/if}
      <p>{found.backIn !== null ? `${today} Nothing left for today. ${whenBack(found.backIn, 'The next one')}` : 'No Mistakes or Blunders are waiting in your last games. New ones appear as you play.'}</p>
      <a class="button" href="#/engine-game">Play a game</a>
    {/if}
    {#if waiting && !error}<p class="muted">Saved on this device: {waiting} {waiting === 1 ? 'try' : 'tries'}, for your desktop when it’s back.</p>{/if}
  </section>
{/if}

<style>
  .chances { --panel-room: 11.5rem; }
  .chances .plain { background: transparent; color: var(--accent); border: 0; }
  .card p { margin: 0 0 0.5rem; }
  .lead { font-size: 1rem; letter-spacing: -.02em; }
  .row { display: flex; gap: 0.5rem; flex-wrap: wrap; margin: 0.25rem 0 0.75rem; }
  dl { margin: 0.25rem 0 0.75rem; }
  dt { color: var(--muted); font-size: 0.85rem; margin-bottom: 0.25rem; }
  dd { margin: 0 0 0.75rem; }
  dd p { margin: 0.3rem 0 0; }
  .line { display: inline-flex; flex-wrap: wrap; gap: 0.25rem; }
  .line button { border: 1px solid var(--line); background: var(--panel); color: inherit; border-radius: 6px; padding: 0.15rem 0.4rem; font-size: 0.85rem; font-weight: 600; }
  .line button.current { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  @media (pointer: coarse) {
    .line button { min-width: 44px; }
    .whole { display: inline-flex; align-items: center; min-height: 44px; }
  }
  progress { width: min(100%, 24rem); accent-color: var(--accent); }
</style>
