<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { otherSide, playLine, playUci, SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
  import { type Counterplay, type CounterplaySession } from '@chess-coach/shared/counterplay';
  import { checkedCounterplayFeedback, pawnAttackContrast } from '@chess-coach/shared/counterplay-feedback';
  import Board from '../components/Board.svelte';
  import Icon from '../components/StudyIcon.svelte';
  import { diagram, examples, name, rememberDecision, reviewLink, submit, suggestion, takeDecision, wording, type Retry, type Step, type View } from './decision.ts';
  import { router } from '../lib/router.svelte.ts';
  import Ledger from './Ledger.svelte';
  import Pages from './Pages.svelte';

  // The parent keys this page by its source. A new card always gets a fresh session.
  let { card, session, index, gameId, flipped = $bindable(false) }: {
    card: Counterplay;
    session: CounterplaySession;
    index: number;
    gameId?: number;
    flipped?: boolean;
  } = $props();

  let board: Board;
  let note: HTMLDivElement;
  let actions: HTMLDivElement;
  let step = $state.raw<Step>({ stage: 'setup' });
  let view = $state<View>('change');
  let failed = $state.raw<Retry>();
  let pending = $state(false);
  let expanded = $state(false);
  let hint = $state(false);
  let shown = $state(false);
  let request: AbortController | undefined;
  const message = $derived(wording(card, step, view));
  const position = $derived(diagram(step, view));
  const counter = $derived(view === 'change' ? failed?.counter : undefined);
  const after = $derived(counter ?? failed?.move ?? position.after);
  const fen = $derived(after?.fenAfter ?? card.fen);
  const turn = $derived(turnOf(fen));
  const example = $derived(suggestion(card, step));
  const mark = $derived(hint ? example?.slice(0, 2) : position.mark);
  const late = $derived(step.stage === 'proof' || step.stage === 'compare');
  const locked = $derived(pending || !!failed || late);
  const game = $derived(playLine(card.fen, [card.played, card.plan, ...(card.gameReply ? [card.gameReply] : [])]));
  const setup = $derived(!expanded && !locked && step.stage === 'setup');
  const pawnAttack = $derived(step.stage === 'reply' && failed?.counter
    ? pawnAttackContrast(card, step.first.uci, failed.move.uci, failed.counter.uci) : undefined);
  const triedGame = $derived(failed && step.stage === 'reply' && step.first.uci === card.played && failed.move.uci === card.gameReply);
  const follow = $derived(step.stage === 'compare' ? playLine(step.change.fenAfter, step.fact?.continuation ?? []) : []);
  const title = $derived.by(() => {
    if (counter && pawnAttack) return 'The pawn had no guard.';
    if (counter) return SIDE_NAMES[card.side] + ' has a choice.';
    if (failed) return failed.status === 'uncertain' ? 'Line left ungraded.' : name(failed.move);
    if ((view === 'answer' || view === 'follow') && after) return name(after);
    return message.title;
  });
  const question = $derived.by(() => {
    if (pending) return 'Checking the line…';
    if (pawnAttack && failed?.counter && step.stage === 'reply') {
      return counter
        ? `${counter.san} takes it. Can a protected pawn attack the ${pawnAttack.piece}?`
        : `After ${step.plan.san}, your pawn takes the ${pawnAttack.piece} on ${failed.move.uci.slice(2, 4)}.`;
    }
    if (counter && step.stage === 'reply') {
      const plan = step.plan.san === 'O-O' ? 'castling' : step.plan.san;
      return SIDE_NAMES[card.side] + ' can play ' + counter.san + ' instead of ' + plan + '.';
    }
    if (failed) return triedGame && failed.status === 'rejected' ? 'You found the game continuation. Can you improve on it?' : failed.message;
    if (hint) return mark ? 'Try the piece on ' + mark + '.' : 'Look at checks and captures first. What did the last move leave open?';
    return message.question;
  });

  function remember(): void {
    const key = history.state?.key;
    if (key) rememberDecision({ key, card: JSON.stringify(card), step, view, failed, expanded, shown, hint, flipped });
  }

  onMount(() => {
    const saved = takeDecision(history.state?.key, card);
    if (saved) {
      ({ step, view, failed, expanded, shown, hint, flipped } = saved);
    }
  });

  function stop(): void {
    request?.abort();
    pending = false;
  }
  onDestroy(stop);

  function open(next: Step, keepHelp = true): void {
    stop();
    step = next;
    hint = false;
    failed = undefined;
    expanded = false;
    view = 'change';
    if (!keepHelp) shown = false;
    if (note) note.scrollTop = 0;
  }

  // This second opinion can add a two-move illustration. The answer has
  // already passed. Neither a failed search nor a late reply changes that.
  async function illustrate(result: Step, signal: AbortSignal): Promise<void> {
    if (result.stage !== 'compare' || result.fact) return;
    try {
      const fact = await checkedCounterplayFeedback(card, result.first.uci, result.reply.uci, result.change.uci, session, signal);
      if (!signal.aborted && fact && step === result) step = { ...result, fact };
    } catch { /* The two scored lines are still available. */ }
  }

  async function play(uci: string): Promise<void> {
    if (locked) return;
    const before = playUci(fen, uci);
    if (!before) return;
    stop();
    const signal = (request = new AbortController()).signal;
    const keyboard = document.activeElement?.matches(':focus-visible');
    hint = false;
    expanded = false;
    pending = true;
    try {
      const next = await submit(card, step, uci, session, signal);
      if (signal.aborted) return;
      if ('stage' in next) {
        step = next;
        view = 'change';
        void illustrate(next, signal);
      } else {
        failed = next;
        view = 'change';
      }
    } catch {
      if (signal.aborted) return;
      failed = { move: before, status: 'uncertain', message: 'The Engine could not check the move. Try again or choose another example.' };
    } finally {
      if (!signal.aborted) pending = false;
    }
    await tick();
    if (signal.aborted) return;
    note.scrollTop = 0;
    if (keyboard && locked) (actions.querySelector<HTMLElement>('.primary') ?? actions.querySelector('button'))?.focus({ preventScroll: true });
    else if (keyboard) board.focus();
  }

  function start(next: Step, event: MouseEvent): void {
    open(next, next.stage !== 'setup');
    if (!event.detail) void tick().then(() => board.focus());
  }

  function show(): void {
    if (pending) return;
    if (example) {
      shown = true;
      void play(example);
    } else if (step.stage === 'reply') {
      // Label the switch. The known reply doesn't belong on the submitted board.
      open({ stage: 'setup' });
      shown = true;
      void play(card.stop);
    }
  }

  function inspect(target: View): void {
    view = target;
    expanded = false;
    note.scrollTop = 0;
  }

  function toggle(): void {
    expanded = !expanded;
    note.scrollTop = 0;
  }
</script>

<section class="exercise" class:expanded class:comparison={step.stage === 'compare'} aria-labelledby="book-title">
  <div class="page"><Pages {index} {gameId} {card} /></div>
  <h1 id="book-title" class:long={title.length > 25}>
    {#if setup && game[1]!.san === 'O-O'}
      <span class="full-title">{title}</span><span class="short-title">Keep castling legal.</span>
    {:else}{title}{/if}
  </h1>
  <div class="diagram">
    <div class="role">
      <span class="dot" class:black={turn === 'black'}></span>
      <span>{locked && !pending ? SIDE_NAMES[turn] + ' to move' : 'Play ' + SIDE_NAMES[turn]}</span>
      {#if setup}
        <span class="rule">Keep {game[1]!.san} legal.{#if game[1]!.san.length <= 3}<span>&nbsp;I’ll play it.</span>{/if}</span>
      {/if}
      {#if after && !pending && title !== name(after)}
        <span class="after">After {name(after)}</span>
      {/if}
      <button class="flip" type="button" aria-label="Flip board" onclick={() => (flipped = !flipped)}>
        <Icon name="flip" size={17} /> Flip<span> board</span>
      </button>
    </div>
    <div class="surface">
      <Board bind:this={board} {fen} orientation={flipped ? otherSide(card.side) : card.side}
        outside movable={locked ? 'none' : turn} onmove={play}
        lastMove={after && { from: after.uci.slice(0, 2), to: after.uci.slice(2, 4) }}
        highlights={mark ? [mark] : []}
        refusal={pending ? 'Checking your move.' : 'Use the actions below the position to continue.'} />
    </div>
  </div>

  <div class="lesson">
    <div class="record">
      <Ledger {card} {step} {view} {shown} {inspect} retry={failed} />
    </div>
    <div class="note" bind:this={note}>
      <button type="button" class="summary" onclick={toggle} aria-expanded={expanded} aria-controls="explanation">
        <span aria-live="polite" aria-atomic="true">{question}</span>
        <Icon name="right" size={17} />
      </button>
      {#if setup}
        {@const san = game[1]!.san}
        {@const side = SIDE_NAMES[card.side]}
        <p class="instruction">{san === 'O-O'
          ? 'Keep castling legal. Once you play, the board will castle for ' + side + '.'
          : 'Keep ' + san + ' legal. Once you play, the board will make that move for ' + side + '.'}</p>
      {/if}
      <div class="desktop-question" aria-live="polite" aria-atomic="true">{question}</div>
      <div id="explanation">
        {#if pawnAttack && failed?.counter && step.stage === 'reply'}
          <p>{SIDE_NAMES[card.side]} can play {failed.counter.san} instead of {step.plan.san === 'O-O' ? 'castling' : step.plan.san}.
            {SIDE_NAMES[otherSide(card.side)]} can’t take the {pawnAttack.piece} back.</p>
          <p>Which pawn can the {pawnAttack.guard} on {pawnAttack.from} protect?</p>
        {:else if failed}
          {#if counter || (triedGame && failed.status === 'rejected')}
            <p>{failed.message}</p>
          {/if}
          {#if failed.counter && step.stage === 'reply'}
            <p>Both lines start with {name(step.first)}. The Engine suggests {failed.counter.san} for {SIDE_NAMES[card.side]}.</p>
          {:else if step.stage === 'reply'}
            <p>Try another reply after {name(step.plan)} or change {step.first.san} and start again.</p>
          {:else if step.stage === 'repair'}
            <p>Try again from the position after {name(step.first)}. Find a different move for {SIDE_NAMES[card.side]}.</p>
          {:else}
            <p>Try again from the original position. Your move must leave {game[1]!.san} legal.</p>
          {/if}
        {:else}
          <p>{message.detail}</p>
          {#if late}
            <p><strong>In the game</strong> {game.map(name).join(' ')}</p>
          {/if}
        {/if}
        {#if !pending}
          {#if step.stage === 'compare'}
            <button class="restart" onclick={(e) => start({ stage: 'setup' }, e)}><Icon name="undo" size={16} /> Start over</button>
          {/if}
          <a href={'#/board?fen=' + encodeURIComponent(fen)} onclick={remember}>Explore this position <Icon name="arrow" size={16} /></a>
        {/if}
      </div>
    </div>
    <div class="actions" bind:this={actions}>
      {#if pending}
        <button onclick={stop}>Stop checking</button>
      {:else if failed}
        {#if step.stage === 'reply'}
          {#if failed.counter}
            <button onclick={() => inspect(counter ? 'reply' : 'change')}><Icon name="flip" size={16} /> {counter ? (shown ? 'Example' : 'Your line') : 'See ' + failed.counter.san}</button>
          {:else}
            <button onclick={(e) => start(step, e)}>Try a reply</button>
          {/if}
          <button class="primary" onclick={(e) => start({ stage: 'setup' }, e)}>Change {step.first.san} <Icon name="arrow" size={18} /></button>
        {:else}
          <button onclick={() => { open(step); hint = true; }}><Icon name="hint" size={18} /> Hint</button>
          <button class="primary" onclick={(e) => start(step, e)}>Try again <Icon name="arrow" size={18} /></button>
        {/if}
      {:else if step.stage === 'proof'}
        {@const proof = step}
        <button onclick={(e) => start({ stage: 'setup' }, e)}><Icon name="undo" size={17} /> Try again</button>
        <button class="primary" onclick={(e) => start({ ...proof, stage: 'repair' }, e)}>Play {SIDE_NAMES[card.side]} <Icon name="arrow" size={20} /></button>
      {:else if step.stage === 'compare'}
        <button onclick={() => inspect(view === 'plan' || view === 'reply' ? 'change' : 'plan')}><Icon name="flip" size={16} /> Compare</button>
        {#if follow[0] && view === 'change'}
          <button onclick={() => inspect('follow')}>If {follow[0].san}</button>
        {:else if follow[1] && view === 'follow'}
          <button onclick={() => inspect('answer')}>Play {follow[1].san}</button>
        {:else}
          <button onclick={(e) => start({ stage: 'setup' }, e)}>Try again</button>
        {/if}
        {#if gameId}
          <a class="primary" href={reviewLink(gameId, router.route.query.from, card)}>Back to game <Icon name="arrow" size={17} /></a>
        {:else}
          <a class="primary" href={'#/book/' + examples[(index + 1) % examples.length]!.name}>Next example <Icon name="arrow" size={17} /></a>
        {/if}
      {:else}
        <button aria-pressed={hint} onclick={() => { hint = !hint; expanded = false; }}><Icon name="hint" size={18} /> Hint</button>
        {#if step.stage !== 'setup'}
          {@const back: Step = step.stage === 'repair' ? { ...step, stage: 'proof' } : { stage: 'setup' }}
          <button onclick={(e) => start(back, e)}><Icon name="undo" size={17} /> Undo</button>
        {/if}
        {#if example || step.stage === 'reply'}
          <button class="show" onclick={show}>{example ? 'Show a move' : 'Use example'} <Icon name="arrow" size={18} /></button>
        {/if}
      {/if}
    </div>
  </div>
</section>

<style>
  .exercise {
    min-width: 0; height: 100%; min-height: 0;
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(18rem, 33%);
    grid-template-rows: var(--book-head) auto minmax(0, 1fr);
    column-gap: var(--book-gap);
    container: exercise / size;
    --coordinate-space: 1.375rem;
    --line-height: 2.625rem;
  }
  .page, h1, .lesson { grid-column: 2; min-width: 0; }
  .page { border-bottom: 1px solid var(--accent); }
  h1 {
    margin: 0; font-size: clamp(2rem, 3vw, 2.65rem); font-weight: 820;
    line-height: 1.04; letter-spacing: -0.059em; padding: 1.25rem 0;
    text-wrap: pretty;
  }
  .diagram { grid-area: 1 / 1 / 4 / 2; min-width: 0; display: flex; flex-direction: column; }
  .role {
    min-height: var(--book-head); font-size: 1.1rem; font-weight: 730; display: flex; align-items: center;
    gap: 0.45rem; letter-spacing: -0.033em; flex-wrap: wrap; line-height: 1.1;
  }
  .dot { height: 0.92rem; width: 0.92rem; flex: none; border-radius: 50%; border: 1.5px solid currentColor; }
  .black { background: currentColor; }
  .after { margin-left: auto; color: var(--accent); font-size: 0.92rem; }
  button, .actions a {
    background: none; border: 0; padding: 0; margin: 0; color: var(--text);
    display: flex; gap: 0.45rem; align-items: center; justify-content: center; letter-spacing: -0.03em;
    min-height: var(--tap); text-decoration: none; font-weight: 680; line-height: 1.14;
  }
  button:hover, button[aria-pressed='true'], .actions .primary { color: var(--accent); }
  .flip { margin-left: auto; font-size: 0.9rem; font-weight: 590; gap: 0; }
  .flip :global(svg) { margin-right: 0.38rem; }
  .flip span { margin-left: 0.24em; }
  .surface {
    container-type: size; flex: 1; min-height: 0; min-width: 0;
    padding: 1px 2px 0 calc(2px + var(--coordinate-space));
  }
  .surface :global(.wrap) { --board-max: min(100cqw, calc(100cqh - var(--coordinate-space) - 1.5rem)); }
  .surface :global(.outside .coord) { color: var(--text); font: 500 0.87rem/1 var(--mono); }
  .surface :global(.outside .sq.highlight) { box-shadow: inset 0 0 0 3px var(--board-mark); }
  .lesson {
    container-type: inline-size;
    display: grid; min-height: 0; grid-template-rows: auto minmax(0, 1fr) auto;
    padding-bottom: 1.5rem;
  }
  .note { overscroll-behavior-y: contain; overflow-y: auto; min-width: 0; }
  .summary, .instruction, .rule, .short-title { display: none; }
  .desktop-question { font-size: min(1.52rem, 7.6cqi); margin-top: 1rem; letter-spacing: -0.046em; font-weight: 765; line-height: 1.12; }
  .note p { margin-block: 0.95rem; line-height: 1.4; font-size: 1.02rem; letter-spacing: -0.021em; }
  .note .restart { display: inline-flex; margin-right: 1rem; font-size: 0.9375rem; }
  .note a { display: inline-flex; align-items: center; gap: 0.45rem; min-height: var(--tap); font-size: 0.9375rem; font-weight: 610; }
  .actions { display: flex; align-items: stretch; border-top: 1px solid var(--accent); min-height: 3.5rem; }
  .actions > * {
    flex: 1; min-width: 0; font-size: clamp(0.875rem, 4.45cqi, 1rem); position: relative;
    padding-block: 0.2rem; font-weight: 707;
  }
  .actions .show { flex: 1.45; }
  .actions > :not(:first-child)::before {
    content: ''; height: 1.5rem; position: absolute; left: 0; top: 50%; transform: translateY(-50%); border-left: 1px solid var(--line);
  }
  .actions .primary { flex: 1.16; }
  @container (max-width: 24rem) {
    .actions:has(> :nth-child(3)) > * { padding-inline: 0.25rem; }
    .actions:has(> :nth-child(3)) :global(svg) { display: none; }
    .actions .primary { flex: 1.28; }
  }
  @container (max-width: 19rem) { .actions > :global(*) :global(svg) { display: none; } }
  @media (max-width: 65em), (max-height: 35em) {
    .exercise { grid-template-rows: auto minmax(0, 1fr); grid-template-columns: minmax(0, 1fr) minmax(16rem, 38%); }
    .page, .flip { display: none; }
    .diagram { grid-area: 1 / 1 / 3 / 2; }
    .role { min-height: 2.2rem; }
    .lesson { padding-bottom: 0; }
    h1 { font-size: clamp(1.45rem, 3.9vw, 2rem); padding: 0.75rem 0; }
    .surface :global(.outside .coord) { font-size: 0.79rem; }
    .actions { min-height: var(--tap); }
    .exercise { --line-height: 1.875rem; --coordinate-space: 1.175rem; }
    .desktop-question { font-size: 1.21rem; margin-top: 0.6rem; }
    .note p { font-size: 1rem; line-height: 1.3; margin: 0.6rem 0; }
  }
  @media (max-width: 42em) and (orientation: portrait), (max-width: 32em), (max-width: 65em) and (max-aspect-ratio: 9/10) {
    .exercise {
      grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto;
      --line-height: clamp(1.7rem, 4.65dvh, 2.6rem);
    }
    h1, .lesson { grid-column: 1; }
    h1 {
      font-size: min(1.8rem, 7.2vw); letter-spacing: -0.055em; line-height: 1.06;
      padding: 0.3rem 0; display: flex; align-items: center; border-bottom: 1px solid var(--line);
      min-height: clamp(2.5rem, 7.6dvh, 4.3rem);
    }
    h1.long { font-size: min(1.65rem, 6.5vw); }
    .diagram { grid-area: 2 / 1 / 3 / 2; justify-content: center; }
    .role { min-height: clamp(1.9rem, 5.3dvh, 2.85rem); font-size: 1rem; }
    .surface { max-height: calc(100vw - 2 * var(--book-gutter) + 1px); }
    .surface :global(.wrap) { --board-max: min(100cqw, calc(100cqh - var(--coordinate-space) - 2px)); }
    .surface:has(:global(.keys.quiet)), .surface:has(:global(.squares:not(.by-pointer) .sq:focus-visible)) {
      padding-bottom: 1.45rem;
    }
    .surface :global(.keys), .surface :global(.board-status) { line-height: 1.08; }
    .lesson { max-height: 49cqh; }
    .actions { min-height: clamp(46px, 7.6dvh, 4rem); border-color: var(--line); }
    @media (min-height: 36.01em) {
      .rule {
        display: inline; padding-left: 0.5rem; border-left: 1px solid var(--line);
        color: var(--muted); font-weight: 525; font-size: clamp(0.8125rem, 3.86cqi, 0.875rem); letter-spacing: -0.02em;
      }
      @container exercise (max-width: 21rem) { .rule span { display: none; } }
      .flip {
        display: flex; align-self: stretch; position: relative;
        min-height: 0; min-width: 3.125rem; justify-content: flex-end;
      }
      .flip span { display: none; }
      .flip::after { content: ''; position: absolute; inset: auto 0 0; height: 44px; }
    }
    @media (min-height: 47rem) and (max-aspect-ratio: 1/2) {
      .role { min-height: 3.25rem; }
      .rule { display: none; }
      .note .instruction {
        display: block; margin-block: 0 1rem; font-size: 1.04rem; line-height: 1.31;
      }
      .summary { font-size: min(1.46rem, 5.9vw); }
    }
    .summary {
      display: flex; text-align: left; width: 100%; padding: 0.26rem 0;
      font-size: min(1.3rem, 5.25vw); font-weight: 764; letter-spacing: -0.044em; line-height: 1.11;
      min-height: clamp(var(--tap), 8.5dvh, 4.6rem);
    }
    .summary span { flex: 1; }
    .summary:focus-visible { outline-offset: -3px; }
    .expanded .summary :global(svg) { transform: rotate(-90deg); }
    .desktop-question, .expanded .record, .exercise:not(.expanded) #explanation { display: none; }
    .expanded .lesson { grid-template-rows: minmax(0, 1fr) auto; height: clamp(11rem, 33dvh, 16rem); border-top: 1px solid var(--accent); }
    .expanded .note p { margin: 0.18rem 0 0.65rem; line-height: 1.29; font-size: 1.03rem; }
    .expanded .note p:last-of-type { margin-bottom: 0.1rem; }
    .expanded .summary { min-height: var(--tap); padding-block: 0.375rem; }
    @media (max-height: 36em) {
      .short-title { display: inline; }
      .full-title { display: none; }
      .exercise { --line-height: 1.6rem; --coordinate-space: 1rem; grid-template-columns: minmax(0, 1fr) auto; }
      .diagram { display: contents; }
      .role {
        grid-area: 1 / 2; white-space: nowrap; font-size: 0.875rem; gap: 0.32rem;
        min-height: 2.44rem; padding-left: 0.375rem;
      }
      .dot { width: 0.75rem; height: 0.75rem; }
      .surface { grid-area: 2 / 1 / 3 / 3; }
      .lesson { grid-column: 1 / 3; }
      .after { display: none; }
      .summary { font-size: 1.12rem; }
      h1, h1.long { font-size: min(1.375rem, 6vw); min-height: 0; border: 0; }
    }
  }
  @media (max-height: 28rem) and (orientation: landscape) {
    .exercise { --line-height: 1.6rem; }
    h1 { font-size: 1.35rem; padding: 0.45rem 0; }
    .role { min-height: 1.65rem; font-size: 0.92rem; }
    .desktop-question { font-size: 1.1rem; }
  }
</style>
